// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CockpitConfigPanel, CockpitLogPanel, CockpitUserPanel } from "./CockpitPanelsAdmin";
import { CockpitFlowProvider, type CockpitFlow } from "./CockpitFlow";
import { effectiveTariff, policyDiff, receiptOf, type AdminData } from "./admin-fields";
import type { CockpitSharedPanelProps } from "./CockpitPanelsOps";

const siteId = "11111111-1111-1111-1111-111111111111";
const customerId = "22222222-2222-2222-2222-222222222222";
const userId = "33333333-3333-3333-3333-333333333333";
const deviceId = "44444444-4444-4444-4444-444444444444";
const other = "55555555-5555-5555-5555-555555555555";
const defaults = {
  siteId, version: 1, ok: true, source: "industry_default", siteName: "机房甲", profileArchetype: "hospital_steady",
  hospitalDewpointGuard: true, continuous24hOperation: true, workStartHour: 0, workEndHour: 24, coastLeadMinutes: 0,
  contractDemandKw: 800, dewpointCeilingC: 8, electricityRateType: "flat", currentTouPrice: .6,
  touPeriod: "flat", tariffSource: "ORGANIZATION",
};

describe("配置、日志与成员授权", () => {
  let node: HTMLDivElement;
  let root: Root;
  let calls: string[];
  let writes: AdminData[];
  let policy: AdminData;
  let remoteConfig: AdminData;
  let remoteResult: AdminData;
  let report: AdminData;
  let flow: CockpitFlow;
  let member: AdminData;
  let restricted: boolean;
  let apply: boolean;
  let bySite: Record<string, string>;

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    node = document.createElement("div");
    document.body.appendChild(node);
    root = createRoot(node);
    calls = [];
    writes = [];
    policy = { ...defaults };
    remoteConfig = { ok: true, customerId, sourceScope: "default", allowRemoteSwitch: false, supportsSiteOverride: true };
    remoteResult = {};
    member = { energyRole: "operator", allowEnergyControl: false };
    bySite = {};
    restricted = false;
    apply = true;
    flow = { authority: "TENANT_ADMIN", canVisit: () => true, scopeType: "site",
      sceneMatches: true, focus: {}, clearFocus: vi.fn(), go: vi.fn() };
    report = { enabled: true, reportPeriod: "weekly", sendHour: 8, emailRecipients: "user@example.invalid",
      pushMonthlyBill: true, includeIdleInsight: false, webhookUrl: "https://example.invalid/hidden" };

    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), "https://example.invalid");
      const path = url.pathname;
      const body = init?.body ? JSON.parse(String(init.body)) : null;
      if (body) writes.push(body);
      calls.push((init?.method || "GET") + " " + path + url.search);
      if (path.endsWith("/project-switch-config")) {
        if (body) return Response.json({ ...remoteConfig, siteId: body.siteId, allowRemoteSwitch: body.allowRemoteSwitch,
          sourceScope: body.siteId ? "site" : "customer", ...remoteResult });
        return Response.json({ ...remoteConfig, siteId: url.searchParams.get("siteId") || undefined });
      }
      if (path.endsWith("/site-policy")) {
        if (body) {
          const next = { ...policy, ...body.policy, version: 2, source: "energy_site_policy" };
          if (apply) policy = next;
          return Response.json(next);
        }
        return Response.json(policy);
      }
      if (path.endsWith("/report-push/config")) {
        if (body) report = { ...report, ...body.config };
        return Response.json({ ok: true, siteId, config: report });
      }
      if (path.endsWith("/visible-sites")) return Response.json({ restricted,
        assets: [{ id: { id: siteId }, customerId: { id: customerId }, energyIsSite: true, label: "机房甲" }] });
      if (path.endsWith("/control-map")) return Response.json({ users: { [userId]: member } });
      if (path.endsWith("/users")) return Response.json({ data: [{
        id: { id: userId }, email: "team@example.invalid", additionalInfo: { siteRoles: bySite },
      }] });
      if (path.endsWith("/sync-role-control")) {
        const next = { energyRole: body.roleKey, allowEnergyControl: body.allowEnergyControlOverride };
        if (apply) member = next;
        return Response.json({ ok: true, userId, ...next });
      }
      if (path.endsWith("/site-devices")) return Response.json({
        siteId, forbidden: restricted, includeDescendants: false, data: [{ id: deviceId, label: "主机甲", siteId }],
      });
      if (path.endsWith("/trajectories")) return Response.json({ items: [
        { commandId: "cmd-1", siteId, deviceId, tsMs: 1765200000000, receiptState: "rejected_fault",
          action: { beforeValue: 0, targetValue: 1 }, guardrail: { blockedReason: "遥测过期" } },
        { commandId: "cmd-2", siteId, deviceId, tsMs: 1765200100000, receiptState: "confirmed", readbackValue: 0 },
        { commandId: "cmd-other", siteId: other, deviceId, receiptState: "confirmed" },
      ] });
      if (path.endsWith("/tuning-specs")) return Response.json({ specs: [{
        key: "setTemp", safeMin: 5, safeMax: 10, maxStepDelta: 0.5, readbackTolerance: 0.1,
      }] });
      return Response.json([]);
    });
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    node.remove();
    vi.unstubAllGlobals();
  });

  const render = async (l2Key: string, changes: Partial<CockpitSharedPanelProps> = {}) => {
    const params: CockpitSharedPanelProps = { l2Key, role: "tenant", allowEnergyControl: true, siteId, customerId, ...changes };
    const panel = l2Key === "members" || l2Key === "sites" ? createElement(CockpitUserPanel, { ...params, sites: [] }) :
      createElement(l2Key === "control" ? CockpitLogPanel : CockpitConfigPanel, params);
    await act(async () => root.render(createElement(CockpitFlowProvider, { value: flow }, panel)));
  };
  const button = (text: string) => [...node.querySelectorAll("button")].find(b => b.textContent?.includes(text));
  const click = async (text: string) => act(async () => button(text)!.click());
  const setInput = async (selector: string, value: string) => {
    const input = node.querySelector(selector) as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  };

  const remote = (part = "select") => node.querySelector<HTMLSelectElement>('[data-testid="cockpit-remote-switch-' + part + '"]')!;
  const selectRemote = async (value: string, part = "select") => act(async () => {
    remote(part).value = value;
    remote(part).dispatchEvent(new Event("change", { bubbles: true }));
  });

  it("项目未设总开关时可直接禁用全项目，提交不含项目空间 ID", async () => {
    await render("policy");
    await selectRemote("customer", "scope");
    expect(remote().value).toBe("");
    expect(button("保存远控授权")!.disabled).toBe(true);
    await selectRemote("OFF");
    await click("保存远控授权");
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({ customerId, applyToAllSites: true, allowRemoteSwitch: false });
    expect(writes[0]).not.toHaveProperty("siteId");
    expect(node.textContent).toContain("项目远控总开关已关闭");
  });

  it("项目明确关闭时不可提交单空间开启，仍可切换到项目总开关", async () => {
    remoteConfig.sourceScope = "customer";
    await render("policy");
    expect(remote().disabled).toBe(true);
    expect(remote("scope").disabled).toBe(false);
    await selectRemote("ON");
    await click("保存远控授权");
    expect(writes).toEqual([]);
  });

  it("旧版本查询和保存前服务版本回退都禁止写入", async () => {
    await render("policy");
    await selectRemote("ON");
    delete remoteConfig.supportsSiteOverride;
    await click("保存远控授权");
    expect(writes).toEqual([]);
    expect(remote().disabled).toBe(true);
    await render("push");
    await render("policy");
    expect(remote().disabled).toBe(true);
  });

  it.each([{ sourceScope: "customer" }, { supportsSiteOverride: false }])("单空间回包异常时锁定编辑并提示核对 %o", async result => {
    remoteResult = result;
    await render("policy");
    await selectRemote("ON");
    await click("保存远控授权");
    expect(writes[0]).toMatchObject({ customerId, siteId, applyToAllSites: false, allowRemoteSwitch: true });
    expect(remote().disabled).toBe(true);
    expect(node.textContent).toContain("未能确认授权范围");
  });

  it("没有明确项目空间、系统管理员、只读场景不能提交配置或盲查全企业", async () => {
    await render("control", { siteId: undefined });
    await render("policy", { siteId: "bad" });
    await render("push", { siteId: undefined });
    flow = { ...flow, authority: "SYS_ADMIN" };
    await render("members");
    await render("policy");
    expect(calls).toEqual([]);
    flow = { ...flow, authority: "TENANT_ADMIN", sceneReadonly: true };
    await render("policy");
    expect(node.querySelector<HTMLInputElement>('[name="contractDemandKw"]')!.disabled).toBe(true);
    expect(button("应用抬头")).toBeUndefined();
    expect(writes).toEqual([]);
  });
  it("医疗限值、提前停机与服务端一致，白名单只显示实际返回值", async () => {
    expect(policyDiff(defaults, { dewpointCeilingC: "9" }).issue).toContain("8.5");
    expect(policyDiff(defaults, { coastLeadMinutes: "10" }).patch).toEqual({});
    expect(policyDiff({ ...defaults, continuous24hOperation: false }, { workStartHour: "14", workEndHour: "12" }).issue).toContain("整点");
    await render("whitelist");
    expect(node.textContent).toContain("setTemp");
    expect(node.textContent).toContain("0.10");
    expect(node.textContent).not.toContain("300 s");
  });
  it("电价只读，切回页面后跟随费率调价，保留正在编辑的运行参数", async () => {
    await render("policy");
    const view = node.querySelector('[aria-label="生效电价"]')!;
    expect(view.textContent).toContain("继承组织费率");
    expect(view.textContent).toContain("0.60元/kWh");
    expect(node.querySelector('input[name$="Price"]')).toBeNull();
    expect(policyDiff(defaults, { peakPrice: "99", fixedPrice: "1" }).patch).toEqual({});
    await setInput('[name="contractDemandKw"]', "912");
    policy = { ...policy, tariffSource: "SITE_CUSTOM", electricityRateType: "tou", touPeriod: "deep",
      currentTouPrice: .0213, touPrices: { sharp: 1.38, deep: .0213 } };
    await act(async () => { window.dispatchEvent(new Event("focus")); });
    expect(view.textContent).toContain("项目空间自定义");
    expect(view.textContent).toContain("当前时段 深谷");
    expect(view.textContent).toContain("尖峰 1.38");
    expect(view.textContent).toContain("0.0213元/kWh");
    expect(node.textContent).toContain("800 → 912");
    expect(writes).toEqual([]);
  });
  it("区分显式零价和缺价，旧策略单价不会覆盖缺价提示，也不阻断其他设置", async () => {
    expect(effectiveTariff({ ...defaults, currentTouPrice: 0 }).current).toBe(0);
    expect(effectiveTariff({ flatPrice: .72, peakPrice: 1.2 }).current).toBeNull();
    policy = { ...policy, currentTouPrice: null, flatPrice: .72, electricityRateMessage: "电价未配置" };
    await render("policy");
    expect(node.textContent).toContain("电价未配置");
    expect(node.textContent).not.toContain("0.72");
    await setInput('[name="contractDemandKw"]', "910");
    await click("核对 1 项变更");
    await click("确认保存并回读");
    expect(writes).toEqual([{ siteId, policy: { contractDemandKw: 910 } }]);
  });
  it("只保存确认过的差异，回读版本和值，策略保存不连带写标题", async () => {
    await render("policy");
    await setInput('[name="contractDemandKw"]', "");
    expect(node.textContent).toContain("非负数");
    await setInput('[name="contractDemandKw"]', "900");
    expect(node.textContent).toContain("800 → 900");
    await click("核对 1 项变更");
    expect(writes).toEqual([]);
    await click("确认保存并回读");
    expect(writes).toEqual([{ siteId, policy: { contractDemandKw: 900 } }]);
    expect(node.textContent).toContain("已回读确认");
  });
  it("写前阻止版本冲突，写后不把 HTTP 成功当作回读确认", async () => {
    await render("policy");
    await setInput('[name="contractDemandKw"]', "920");
    await click("核对 1 项变更");
    policy.version = 3;
    await click("确认保存并回读");
    expect(writes).toEqual([]);
    expect(node.textContent).toContain("未提交");
    await click("放弃修改并重读");
    apply = false;
    await setInput('[name="contractDemandKw"]', "920");
    await click("核对 1 项变更");
    await click("确认保存并回读");
    expect(node.textContent).toContain("回读结果不一致");
  });
  it("报表按项目空间读写，未改的回调地址不出现在输入框和写入参数中", async () => {
    await render("push");
    expect(calls[0]).toContain("siteId=" + siteId);
    expect(node.querySelector<HTMLInputElement>('[type="password"]')!.value).toBe("");
    await setInput('[type="number"]', "9");
    await click("核对推送策略");
    await click("确认保存并回读");
    expect(writes).toEqual([{ siteId, config: { sendHour: 9 } }]);
    expect(node.textContent).toContain("已回读确认");
  });
  it("命令焦点精确匹配，不跨站，不伪造护栏结论，能清除并跳回设备", async () => {
    expect(receiptOf({ receiptState: "timeout" })).toEqual({ flag: "issue", label: "回读超时" });
    expect(receiptOf({ receiptState: "planned_offline" }).label).toContain("未实发");
    flow = { ...flow, focus: { commandId: "cmd-1", deviceId } };
    await render("control");
    expect(node.textContent).toContain("工况拦截");
    expect(node.textContent).toContain("遥测过期");
    expect(node.textContent).toContain("0 → 1");
    expect(node.textContent).not.toContain("cmd-2");
    expect(node.textContent).not.toContain("cmd-other");
    await click("查看设备");
    expect(flow.go).toHaveBeenCalledWith("monitor", "all", { deviceId });
    await click("清除筛选");
    expect(flow.clearFocus).toHaveBeenCalled();
    flow = { ...flow, focus: {} };
    await render("control");
    await setInput('[aria-label="查找日志"]', "cmd-2");
    expect(node.textContent).toContain("回执已确认");
    expect(node.textContent).toContain("未记录护栏原因");
    expect(node.textContent).not.toContain("工况拦截");
    expect(writes).toEqual([]);
  });
  it("项目空间权限未通过，不查询受控指令或受限主管的成员列表", async () => {
    restricted = true;
    flow = { ...flow, authority: "CUSTOMER_USER" };
    await render("control", { role: "manager" });
    await render("members", { role: "manager" });
    expect(calls.some(c => c.includes("trajectories") || c.includes("control-map"))).toBe(false);
    expect(node.textContent).toContain("指定项目空间");
  });
  it("显示项目空间角色并锁定已由项目空间决定的角色，远控变更须确认并回读", async () => {
    bySite = { [siteId]: "operator" };
    await render("members");
    expect(node.textContent).toContain("机房甲");
    expect(node.querySelector<HTMLSelectElement>('[aria-label$="的角色"]')!.disabled).toBe(true);
    await click("授权远控");
    expect(writes).toEqual([]);
    await click("取消");
    expect(writes).toEqual([]);
    await click("授权远控");
    await click("确认变更并回读");
    expect(writes).toEqual([{ userId, roleKey: "operator", allowEnergyControlOverride: true, removed: false }]);
    expect(node.textContent).toContain("已回读确认");
    expect(button("撤销远控")).toBeDefined();
  });
  it("变更前重新核对，另一人已修改则取消提交；项目空间清单为空不能推断全域可见", async () => {
    await render("members");
    await click("授权远控");
    member.energyRole = "viewer";
    await click("确认变更并回读");
    expect(node.textContent).toContain("未提交");
    expect(writes).toEqual([]);
    await render("sites");
    expect(node.textContent).toContain("未取得可见项目空间清单");
  });
});
