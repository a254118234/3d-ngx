// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, it, expect, vi } from "vitest";
import { activeTune, confirmedTune, report, phases } from "./AiActivity";
import { SiteAiCard } from "./SiteAiCard";

describe("三维项目空间 AI 智控",()=>{
  it("调节必须同站、自动、未超时且在途，不能拿人工或历史动作点亮调控",()=>{
    const now=123456;
    const event={siteId:"a",controlMode:"AUTO",source:"AI",manualOverride:false,receiptState:"transitioning",tsMs:now-1000};
    expect(activeTune([event],"a",now)).toEqual(event);
    for(const other of [{siteId:"b"},{source:"MANUAL"},{source:""},{controlMode:"MONITOR_ONLY"},
      {manualOverride:true},{tsMs:now+1},{tsMs:now-61000},{receiptState:"confirmed"},{receiptState:"planned_offline"}]){
      expect(activeTune([{...event,...other}],"a",now)).toBeUndefined();
    }
    expect(Object.values(phases)).toEqual(["运行","巡检","数据分析","思考","智控调节"]);
  });
  it("只为最近在途且收到同一条回执的自动调节标完成",()=>{
    const prior = {commandId:"c1",deviceId:"d1",siteId:"s1",source:"AUTO",controlMode:"AUTO",
      receiptState:"accepted",tsMs:1000,manualOverride:false};
    const ok = {...prior,receiptState:"confirmed"};
    expect(confirmedTune([ok],prior,"s1",2000)).toEqual(ok);
    for(const change of [{siteId:"s2"},{commandId:"c2"},{deviceId:"d2"},{manualOverride:true},
      {receiptState:"timeout"},{receiptState:"accepted"},{tsMs:2000}]) {
      expect(confirmedTune([{...ok,...change}],prior,"s1",2000)).toBeUndefined();
    }
    expect(confirmedTune([ok],undefined,"s1",2000)).toBeUndefined();
    expect(confirmedTune([ok],prior,"s1",61000)).toBeUndefined();
  });
  it("摘要只对已匹配的异常给出核查建议，不代报执行",()=>{
    const text=report([{id:"a",name:"3号机",kind:"alert",reason:"2 条未解除"},{id:"b",name:"9号机",kind:"unknown",reason:"待核实"}]);
    expect(text).toContain("1 台待核实");
    expect(text).toContain("3号机");
    expect(text).not.toContain("已调节");
  });
  it("只读场景按分类查看设备，点击后只向三维检查器发送选中的设备和场景",async()=>{
    const site="f272f000-ef35-11f1-ab10-4ba0b32640cd";
    const scene="7b24b900-ef37-11f1-ab10-4ba0b32640cd";
    const id="00000000-1111-2222-3333-000000000003";
    const element=document.createElement("div");
    document.body.appendChild(element);
    const root=createRoot(document.createElement("div"));
    const events:unknown[]=[], methods:string[]=[];
    const inspect=(event:Event)=>events.push((event as CustomEvent).detail);
    document.addEventListener("ngx-inspect-patrol-device",inspect);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);
    vi.stubGlobal("fetch",async(url:string,init?:RequestInit)=>{
      methods.push(init?.method || "GET");
      return Response.json(url.includes("site-devices")
        ? {siteId:site,totalElements:2,data:[{id,name:"3号机"},{id:"other",name:"4号机"}]}
        : url.includes("alarm-events")
          ? {tab:"all",totalElements:1,data:[{originatorId:id,id:"alarm",cleared:false}]}
          : {readOnly:true,prescriptions:[],foundationIssues:[],activePatrolStages:[]});
    });
    try{
      await act(async()=>root.render(createElement(SiteAiCard,{slot:{site,scene,element,locked:true},readOnly:true,active:true})));
      await act(async()=>element.querySelector<HTMLElement>('.sa-node[data-kind="alert"]')!.click());
      const list=element.querySelectorAll<HTMLButtonElement>("[data-patrol-device]");
      expect(list).toHaveLength(1);
      expect(list[0]?.textContent).toContain("3号机");
      expect(events).toEqual([]);
      await act(async()=>list[0]!.click());
      expect(events).toEqual([{id,scene}]);
      expect(new Set(methods)).toEqual(new Set(["GET"]));
    } finally {
      document.removeEventListener("ngx-inspect-patrol-device",inspect);
      await act(async()=>root.unmount());
      element.remove();vi.unstubAllGlobals();
    }
  });
  it("模式由后台统一管控不可点击切换，关闭自动后紧跟手动巡检按钮，回放仅只读查询",async()=>{
    const site="ea4dfa00-ef35-11f1-ab10-4ba0b32640cd";
    const scene="7ab70310-ef37-11f1-ab10-4ba0b32640cd";
    const client="fd8adcb0-ef34-11f1-ab10-4ba0b32640cd";
    const element=document.createElement("div");
    document.body.appendChild(element);
    const methods:string[]=[];
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);
    vi.stubGlobal("fetch",async(url:string,init?:RequestInit)=>{
      methods.push(init?.method || "GET");
      const data=url.includes("ai-patrol/config")
        ? {ok:true,siteId:site,customerId:client,autoEnabled:false,configuredMode:"MONITOR_ONLY",scheduleType:"INTERVAL",intervalMinutes:30,scheduleLabel:"每 30 分钟",canManualPatrol:true}
        :url.includes("mode/site")?{ok:true,siteId:site,canSwitch:true,canEnable:false,configuredMode:"MONITOR_ONLY",effectiveMode:"MONITOR_ONLY",blockedReason:"缺少心跳"}
        :url.includes("site-devices")?{siteId:site,data:[{name:"3号机",id:"360e77c0-f2bb-11f1-bfd6-d7a5a824d1bc",siteId:site}],totalElements:1}
        :url.includes("alarm-events")?{tab:"all",totalElements:1,data:[{originatorId:"360e77c0-f2bb-11f1-bfd6-d7a5a824d1bc",id:"alarm",cleared:false}]}
        :{readOnly:true,prescriptions:[],foundationIssues:[],activePatrolStages:[]};
      return Response.json(data);
    });
    const root=createRoot(document.createElement("div"));
    try{
      await act(async()=>root.render(createElement(SiteAiCard,{slot:{site,scene,client,element,locked:false},readOnly:false,active:true})));
      const buttons=element.querySelectorAll<HTMLButtonElement>(".sa-head button");
      expect([...buttons].map(b=>b.textContent)).toEqual(["开启自动","关闭自动","手动巡检"]);
      expect(buttons[0]?.disabled).toBe(true);
      expect(buttons[1]?.disabled).toBe(true);
      expect(buttons[1]?.getAttribute("aria-pressed")).toBe("true");
      expect(buttons[2]?.disabled).toBe(false);
      expect(element.querySelector('[data-ai-patrol-schedule="1"]')).toBeNull();
      await act(async()=>element.querySelector<HTMLButtonElement>("[data-ai-patrol-run-once]")!.click());
      expect(element.querySelector("[data-phase=inspect]")).toBeTruthy();
      expect(element.querySelector(".sa-device")?.textContent).toContain("3号机");
      expect(methods.length).toBeGreaterThan(5);
      expect(new Set(methods)).toEqual(new Set(["GET"]));
    } finally{
      await act(async()=>root.unmount());
      element.remove();vi.unstubAllGlobals();
    }
  });

  it("自动模式展示后台配置的间隔时间或定时任务，手动巡检触发单站巡检且只读角色隐藏手动巡检",async()=>{
    const site="ea4dfa00-ef35-11f1-ab10-4ba0b32640cd";
    const scene="7ab70310-ef37-11f1-ab10-4ba0b32640cd";
    const client="fd8adcb0-ef34-11f1-ab10-4ba0b32640cd";
    const element=document.body.appendChild(document.createElement("div"));
    const root=createRoot(document.createElement("div"));
    let patrolCfg:Record<string,unknown>={
      ok:true,siteId:site,customerId:client,autoEnabled:true,configuredMode:"AUTO",
      scheduleType:"INTERVAL",intervalMinutes:30,scheduleLabel:"每 30 分钟",canManualPatrol:true,
    };
    const manualCalls:Array<{url:string;body:Record<string,unknown>}>=[];
    const render=(readOnly:boolean)=>act(async()=>root.render(createElement(SiteAiCard,{slot:{site,scene,client,element,locked:false},readOnly,active:true})));
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);
    vi.stubGlobal("fetch",async(url:string,init?:RequestInit)=>{
      if(init?.method==="POST"){
        manualCalls.push({url,body:JSON.parse(String(init.body || "{}"))});
        return Response.json({ok:true,siteId:site,totalFindings:2});
      }
      return Response.json(url.includes("ai-patrol/config")
        ? patrolCfg
        : url.includes("mode/site")
          ? {ok:true,siteId:site,canSwitch:true,canEnable:true,configuredMode:patrolCfg.configuredMode,effectiveMode:"MONITOR_ONLY"}
          : url.includes("site-devices")
            ? {siteId:site,data:[{name:"3号机",id:"360e77c0-f2bb-11f1-bfd6-d7a5a824d1bc",siteId:site}],totalElements:1}
            : url.includes("alarm-events")
              ? {tab:"all",totalElements:0,data:[]}
              : {siteId:site,data:[],readOnly:true,prescriptions:[],foundationIssues:[],activePatrolStages:[]});
    });
    try {
      // 1. 只读角色下模式不可点、隐藏手动巡检，自动模式下显示间隔时间
      await render(true);
      const [on,off,manualRo]=element.querySelectorAll<HTMLButtonElement>('.sa-head [aria-label="运行模式"] button');
      expect(on!.disabled && off!.disabled).toBe(true);
      expect(on!.getAttribute("aria-pressed")).toBe("true");
      expect(manualRo).toBeUndefined();
      expect(element.textContent).not.toContain("可点击手动巡检");
      expect(manualCalls).toEqual([]);
      const sched1=element.querySelector<HTMLElement>('[data-ai-patrol-schedule="1"]');
      expect(sched1?.textContent).toContain("巡检间隔");
      expect(sched1?.textContent).toContain("每 30 分钟");

      // 2. 切换为后台定时任务配置时展示定时任务，授权角色可点击手动巡检触发单站巡检
      patrolCfg={
        ...patrolCfg,
        scheduleType:"DAILY_TIMES",
        dailyTimes:["08:00","20:00"],
        scheduleLabel:"定时 08:00 / 20:00",
      };
      await render(false);
      await act(async()=>{window.dispatchEvent(new CustomEvent("energy-site-mode-changed"));});
      const sched2=element.querySelector<HTMLElement>('[data-ai-patrol-schedule="1"]');
      expect(sched2?.textContent).toContain("定时任务");
      expect(sched2?.textContent).toContain("定时 08:00 / 20:00");

      const [on2,off2,manualBtn]=element.querySelectorAll<HTMLButtonElement>('.sa-head [aria-label="运行模式"] button');
      expect(on2!.disabled && off2!.disabled).toBe(true);
      expect(manualBtn!.disabled).toBe(false);
      await act(async()=>manualBtn!.click());
      expect(manualCalls).toHaveLength(1);
      expect(manualCalls[0]?.url).toContain("/api/energy/ai-patrol/run/site");
      expect(manualCalls[0]?.body).toEqual({siteId:site,customerId:client});
    } finally {
      await act(async()=>root.unmount());
      element.remove();vi.unstubAllGlobals();
    }
  });

  it("完整回放才保留完成标记，中断和重播要清掉旧结果",async()=>{
    const site="ea4dfa00-ef35-11f1-ab10-4ba0b32640cd";
    const scene="7ab70310-ef37-11f1-ab10-4ba0b32640cd";
    const element=document.body.appendChild(document.createElement("div"));
    const root=createRoot(document.createElement("div"));
    vi.useFakeTimers();
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);
    vi.stubGlobal("fetch",async(url:string)=>Response.json(url.includes("site-devices")
      ? {siteId:site,data:[{name:"3号机",id:"360e77c0-f2bb-11f1-bfd6-d7a5a824d1bc",siteId:site}],totalElements:1}
      : url.includes("alarm-events") ? {tab:"all",totalElements:0,data:[]}
      : {readOnly:true,prescriptions:[],foundationIssues:[],activePatrolStages:[]}));
    const click=()=>act(async()=>element.querySelector<HTMLButtonElement>("[data-ai-patrol-run-once]")!.click());
    const advance=(ms:number)=>act(async()=>{await vi.advanceTimersByTimeAsync(ms)});
    const done=()=>Array.from(element.querySelectorAll<HTMLElement>('[data-state="done"]'),el=>el.dataset.step);
    try {
      await act(async()=>root.render(createElement(SiteAiCard,{slot:{site,scene,element,locked:true},readOnly:true,active:true})));
      await click();
      await advance(1300);
      expect(done()).toEqual(["inspect"]);
      await click();
      expect(done()).toEqual([]);
      await click();
      await advance(1300);
      await advance(8600);
      expect(done()).toEqual(["inspect","analyze"]);
      await advance(10000);
      await advance(5100);
      expect(done()).toEqual(["inspect","analyze","think"]);
      expect(element.querySelector('[aria-current="step"]')).toBeNull();
      expect(element.querySelector('[data-step="tune"]')?.textContent).toContain("未执行");
      await click();
      expect(done()).toEqual([]);
      expect(element.querySelector('[aria-current="step"]')?.textContent).toBe("巡检中");
    } finally {
      await act(async()=>root.unmount());
      vi.useRealTimers();
      vi.unstubAllGlobals();
      element.remove();
    }
  });
});
