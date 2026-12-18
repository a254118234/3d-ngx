// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, it, expect, vi } from "vitest";
import { AnalysisGraph, analyzeRecords } from "./AnalysisGraph";
import type { PatrolItem } from "./patrol-matching";

const records:PatrolItem[] = Array.from({length:9},(_,i)=>({
  id:"d"+i,name:(i+1)+"号机",kind:"advice",reason:"复核供水温度",
}));

describe("关联分析",()=>{
  it("按设备计数，告警优先，同文不同类别分组",()=>{
    const linked=analyzeRecords([...records,{ ...records[0]!,kind:"alert" }]);
    expect(linked.total).toBe(9);
    expect(linked.groups.map(g=>g.length)).toEqual([1,8]);
    expect(linked.groups[0]?.[0]?.kind).toBe("alert");
    expect(analyzeRecords([])).toEqual({total:0,groups:[]});
  });
  it("浏览分析路径时暂停回放，从完整分组点进第九台，并且不冒充预测已执行",async()=>{
    const container=document.createElement("div");
    const root=createRoot(container);
    vi.useFakeTimers();
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);
    const onInspect=vi.fn(),onDone=vi.fn();
    const click=async (selector:string)=>act(async()=>container.querySelector<HTMLButtonElement>(selector)!.click());
    try {
      await act(async()=>root.render(createElement(AnalysisGraph,{items:records,live:false,onDone,onInspect})));
      await click("[data-analysis-path]");
      expect(container.textContent).toContain("SAC 候选策略 · 待接入");
      expect(container.textContent).toContain("机器学习预测待接入");
      await act(async()=>{vi.advanceTimersByTime(11000)});
      expect(onDone).not.toHaveBeenCalled();
      await click("[data-analysis-path]");
      await click(".sa-junction");
      expect(container.querySelectorAll(".sa-related button")).toHaveLength(9);
      await click(".sa-related button:last-child");
      expect(onInspect).toHaveBeenCalledWith("d8");
      await click("[data-analysis-path]");
      await act(async()=>{vi.advanceTimersByTime(9000)});
      expect(onDone).toHaveBeenCalledOnce();
    } finally {
      await act(async()=>root.unmount());
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });
});

it("按需核对资料，项目空间切换丢弃旧请求，不能用上个园区的上报数",async()=>{
  const rootElement=document.createElement("div"),root=createRoot(rootElement);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);
  let release!:(v:unknown)=>void;
  const previous={id:"campus",type:"site"} as const;
  const next={id:"plant",type:"asset"} as const;
  const old=vi.fn(()=>new Promise<unknown>(done=>{release=done}));
  function response(scope:typeof previous | typeof next,n:number) {
    return {scope:{...scope,includeDescendants:true},asOfTs:Date.now(),
      counts:{complete:true,total:n,reporting:0,unconnected:n,stale:0}};
  }
  const render=async(scope:typeof next|typeof previous,readSummary:()=>Promise<unknown>)=>
    act(async()=>root.render(createElement(AnalysisGraph,{items:records,live:true,
      source:{scope,readSummary,inventoryComplete:true,recordsComplete:true}})));
  try {
    await render(previous,old);
    expect(old).not.toHaveBeenCalled();
    await act(async()=>rootElement.querySelector<HTMLButtonElement>("[data-analysis-path]")!.click());
    expect(old).toHaveBeenCalledOnce();
    await render(next,async()=>response(next,34));
    await act(async()=>release(response(previous,36)));
    expect(rootElement.textContent).toContain("当前资产含下级 · 近期上报 0 / 34 台");
    expect(rootElement.textContent).not.toContain("36 台");
  } finally {
    await act(async()=>root.unmount());
    vi.unstubAllGlobals();
  }
});
