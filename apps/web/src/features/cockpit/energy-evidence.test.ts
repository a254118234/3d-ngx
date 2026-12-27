// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CockpitEmcPanel, CockpitEnergyPanel } from "./CockpitPanelsAdmin";
import { CockpitFlowProvider, type CockpitFlow } from "./CockpitFlow";
import {
  checkedRollup, chinaDate, electricBills, evidenceCsv, inletTotal, meterPairs, numberOf, periodWindow,
  recentPoints, shares, trial, verificationWindows, verifiedAmounts, verifiedRows,
} from "./energy-evidence";

const site = "10000000-1111-1111-1111-111111111111";
const customer = "client";
const hour = 3600000;
const dates = { baselineFrom:"2024-02-28", baselineTo:"2024-02-29", verifyFrom:"2024-03-01", verifyTo:"2024-03-01" };
const meter = {id:"A", label:"机房电表", virtual:false, kind:"elec", unit:"kW·h", site, counted:true, points:48, hours:48, usage:100};
const range = verificationWindows(dates);
const baseline = { ...range.baseline, granularity:"day", includeDescendants:true, breakdown:[{assetId:site}], devices:[meter] };
const verify = { ...range.verify, devices:[{...meter, usage:60, hours:24}] };

describe("项目空间实测与合同节能", () => {
  it("按北京时间计算闭合自然日，拒绝空日期、无效日期、重叠和未结束时段", () => {
    expect(chinaDate(0,Date.parse("2024-02-29T16:05Z"))).toBe("2024-03-01");
    expect(periodWindow("day", Date.parse("2024-02-29T16:05Z")).from).toBe(Date.parse("2024-02-29T16:00Z"));
    expect(range.baseline.to-range.baseline.from).toBe(48*hour);
    for (const date of ["", "2024-02-30", "2024-03-01"]) expect(() => verificationWindows({...dates,baselineTo:date})).toThrow();
    expect(() => verificationWindows({...dates, verifyFrom:chinaDate(), verifyTo:chinaDate()})).toThrow();
  });
  it("核对范围和时间，拒绝无授权、跨站及部分返回", () => {
    expect(checkedRollup(baseline,site,range.baseline)).toBe(baseline);
    for (const bad of [{forbidden:true},{siteId:"other"},{breakdown:[]},{from:0},{coverage:{truncated:true}},
      {devices:[{...meter,site:"other"}]}]) {
      expect(() => checkedRollup({...baseline,...bad},site,range.baseline)).toThrow();
    }
  });
  it("同表、同归属、完整时段才试算。负节费保留，分成按分对齐", () => {
    const [pair] = meterPairs(baseline, verify);
    expect(trial(pair!,0.807,35)).toEqual({equivalent:50,delta:-10,fee:-8.07,split:{service:-2.82,owner:-5.25}});
    expect(shares(-1.01,50)).toEqual({service:-0.51,owner:-0.5});
    expect(trial(pair!,null,null)?.fee).toBeNull();
    expect(shares(100,101)).toBeNull();
    for (const bad of [{id:"B"},{site:"elsewhere"},{kind:"water"},{unit:"kW"},{virtual:true},{counted:false}]) {
      expect(meterPairs(baseline,{...verify,devices:[{...meter,...bad}]})).toHaveLength(0);
    }
    for (const bad of [{hours:23},{usage:null},{points:0}]) {
      const [sparse] = meterPairs(baseline,{...verify,devices:[{...verify.devices[0],...bad}]});
      expect(trial(sparse!,0.8,30)).toBeNull();
    }
  });
  it("保留实测零值，空值及真假值不冒充读数，CSV 文本不会变为公式", () => {
    for (const value of [undefined, null, false, true, " ", "NaN", "0x12"]) expect(numberOf(value)).toBeNull();
    expect(numberOf("0.00")).toBe(0);
    const [pair] = meterPairs(baseline, {...verify, devices:[{...verify.devices[0],usage:0}]});
    expect(trial(pair!,0,0)?.delta).toBe(50);
    expect(evidenceCsv([["=SUM(1)", "ab\"cd", -1, null]])).toContain("\"'=SUM(1)\",\"ab\"\"cd\",-1,\"\"");
  });
  it("处方只用同站同项目的已核验字段，避免前端用影子值或占位零分成", () => {
    const r = {id:"r", siteId:site,customerId:customer,status:"verified",verifiedSavingYuan:-6,verifiedSavingKwh:-10};
    const snap = {readOnly:true,verifiedRecords:[r,{...r,siteId:"other"},{...r,customerId:"other"},{...r,status:"pending"}]};
    expect(verifiedRows(snap,site,customer)).toEqual([r]);
    expect(verifiedRows({...snap,readOnly:false},site)).toHaveLength(0);
    expect(verifiedAmounts(r).yuan).toBe(-6);
    expect(verifiedAmounts({verifiedSavingKwh:0,verifiedSavingYuan:0}).yuan).toBeNull();
    expect(verifiedAmounts({estSavingYuanMonth:100,deltaSavingYuan:100}).yuan).toBeNull();
  });
  it("拒绝跨月、跨站混账，草稿、作废及分表不进入一级表总额", () => {
    const r = {siteId:site,customerId:customer,energy:"elec",deviceId:"d1",meterLevel:1,status:"issued",amount:"12.30"};
    const data = {period:"2026-01",items:[r,{...r,siteId:"other"},{...r,customerId:"other"},{...r,energy:"gas"},
      {...r,status:"draft"},{...r,status:"void"},{...r,meterLevel:2}]};
    expect(electricBills(data,site,customer,"2026-03")).toHaveLength(0);
    expect(inletTotal(electricBills(data,site,customer,"2026-01"),"amount")).toBe(12.30);
    expect(inletTotal([r,r],"amount")).toBeNull();
    expect(inletTotal([],"amount")).toBeNull();
  });
  it("按时间去重、排序、过滤过期或异常记录", () => {
    const p = {siteId:site, dqFlag:0, tsMs:99*hour};
    const items = [p,p,{...p,tsMs:98*hour},{...p,tsMs:76*hour},{...p,dqFlag:1},{...p,siteId:"other"},{...p, tsMs:101*hour}];
    expect(recentPoints({items},site,24,100*hour).map(p => p.ts)).toEqual([98*hour,99*hour]);
  });
});

afterEach(()=>vi.unstubAllGlobals());
describe("驾驶舱只读入口", () => {
  it("逐页打开不触发补采、影子补算、试算 POST 或账单生成，资产视角不借用上级", async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);
    const requests:string[] = [];
    vi.stubGlobal("fetch",async(url:string,init?:RequestInit) => {
      requests.push(String(init?.method)+" "+url);
      return Response.json({siteId:site, readOnly:true, items:[]});
    });
    const el = document.createElement("div");
    const root = createRoot(el);
    const flow: CockpitFlow = {go:vi.fn(),clearFocus:vi.fn(),focus:{},scopeType:"site",canVisit:()=>true};
    try {
      for (const role of ["viewer","tenant"] as const) {
        for (const tab of ["ledger","billing","demand","saving","overview","subitem","tou","efficiency","boards"]) {
          const panel = ["ledger","billing","demand","saving"].includes(tab) ? CockpitEmcPanel : CockpitEnergyPanel;
          await act(async()=>root.render(createElement(CockpitFlowProvider,{value:flow},
            createElement(panel,{l2Key:tab,siteId:site,customerId:customer,role,allowEnergyControl:false}))));
          if (role === "viewer") expect(el.textContent).not.toContain("空时补算");
        }
      }
      expect(requests.join(" ")).toContain("/features-15m/rl-dataset");
      expect(requests.join(" ")).not.toMatch(/health-audit|shadow-ledger|POST|PUT|DELETE|\/generate|\/adopt/);
      requests.length = 0;
      await act(async()=>root.render(createElement(CockpitFlowProvider,{value:{...flow,scopeType:"asset"}},
        createElement(CockpitEnergyPanel,{l2Key:"overview",siteId:site,role:"viewer",allowEnergyControl:false}))));
      expect(requests).toHaveLength(1);
      expect(requests[0]).toContain("scopeType=asset");
    } finally { await act(async()=>root.unmount()); }
  });

  it("能耗汇总请求超时后显示可重试状态，不永久停留在加载中", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => undefined)));
    const el = document.createElement("div");
    const root = createRoot(el);
    const flow: CockpitFlow = {go:vi.fn(),clearFocus:vi.fn(),focus:{},scopeType:"site",canVisit:()=>true};
    try {
      await act(async()=>root.render(createElement(CockpitFlowProvider,{value:flow},
        createElement(CockpitEnergyPanel,{l2Key:"overview",siteId:site,customerId:customer,role:"viewer",allowEnergyControl:false}))));
      await act(async()=>{ await vi.advanceTimersByTimeAsync(10_000); });
      expect(el.textContent).toContain("超时");
      expect(Array.from(el.querySelectorAll("button")).some((button) => button.textContent?.includes("重试"))).toBe(true);
    } finally {
      await act(async()=>root.unmount());
      vi.useRealTimers();
    }
  });
});
