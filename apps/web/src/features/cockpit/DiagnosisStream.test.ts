// @vitest-environment jsdom
import { act, createElement, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DiagnosisStream } from "./DiagnosisStream";

describe("巡检诊断记录", () => {
  let element: HTMLDivElement;
  let root: Root;
  const lines = ["核对供水温度", "检查设备告警"];
  const render = async (props: Partial<ComponentProps<typeof DiagnosisStream>> = {}) => {
    await act(async () => root.render(createElement(DiagnosisStream, {
      active: true, idle: false, live: false, runId: 1, lines: [...lines], ...props,
    })));
  };
  const rows = () => [...element.querySelectorAll("[data-diagnosis-line]")].map(row => row.textContent);
  const next = async () => {
    await act(async () => { await vi.advanceTimersToNextTimerAsync(); });
  };
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    element = document.createElement("div");
    document.body.appendChild(element);
    root = createRoot(element);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    element.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("逐字输出，换行保留上一条，重复渲染同一批次不重播", async () => {
    const onDone = vi.fn();
    await render({ onDone });
    const text = lines.join("");
    for (let length = 1; length <= text.length; length++) {
      for (let n = 0; n < 100 && rows().join("").length < length; n++) await next();
      expect(rows().join("")).toBe(text.slice(0, length));
      if (length === 3) {
        const before = rows();
        await render({ onDone });
        expect(rows()).toEqual(before);
      }
      if (length === lines[0]!.length + 1) expect(rows()).toEqual([lines[0], "检"]);
    }
    for (let n = 0; n < 100 && !onDone.mock.calls.length; n++) await next();
    await render({ onDone });
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(rows()).toEqual(lines);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("减少动态效果时直接显示最新 500 行，丢弃最旧的 100 行", async () => {
    const entries = Array.from({ length: 600 }, (_, i) => "机组记录 " + (i + 1));
    await render({ reduced: true, lines: entries });
    expect(element.querySelectorAll(".sa-log-body [data-diagnosis-line]")).toHaveLength(500);
    expect(rows()).toEqual(entries.slice(-500));
  });

  it("回到监测状态可点击诊断记录查看已完成的正文", async () => {
    await render({ reduced: true });
    await render({ active: false, idle: true, reduced: true, lines: [] });
    const button = [...element.querySelectorAll("button")].find(b => b.textContent?.includes("诊断记录"));
    expect(button).toBeDefined();
    await act(async () => button!.click());
    expect(rows()).toEqual(lines);
  });

  it("跨任务连续输出时只移除最旧行，重复轮询不增加记录", async () => {
    const batch = Array.from({length:498}, (_,i)=>String(i));
    await render({ reduced:true, live:true, lines:batch });
    await render({ reduced:true, live:true, lines:[...batch,"新数据"] });
    await render({ reduced:true, live:true, lines:[...batch,"新数据"] });
    expect(rows()).toEqual([...batch,"新数据"]);
    await render({ reduced:true, live:true, runId:2, lines:["任务二","有新建议"] });
    expect(rows()).toEqual([...batch.slice(1),"新数据","任务二","有新建议"]);
  });

  it("上翻时保留阅读位置和回放，点击回到最新后再结束",async()=>{
    const onDone=vi.fn();
    await render({reduced:true,onDone});
    const box=element.querySelector<HTMLDivElement>(".sa-log-body")!;
    Object.defineProperties(box,{scrollHeight:{value:350},clientHeight:{value:120}});
    await act(async()=>{box.scrollTop=45;box.dispatchEvent(new Event("scroll"));});
    await render({reduced:true,onDone,lines:[...lines,"新建议"]});
    await act(async()=>{await vi.advanceTimersByTimeAsync(6500);});
    expect(box.scrollTop).toBe(45);
    expect(onDone).not.toHaveBeenCalled();
    const latest=[...element.querySelectorAll("button")].find(b=>b.textContent?.includes("回到最新"));
    await act(async()=>latest!.click());
    expect(box.scrollTop).toBeGreaterThanOrEqual(230);
    await act(async()=>{await vi.advanceTimersByTimeAsync(5000);});
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});
