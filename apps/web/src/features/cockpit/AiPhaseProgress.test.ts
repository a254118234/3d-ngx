// @vitest-environment jsdom
import { act, createElement, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AiActivity, phases, type Phase } from "./AiActivity";

describe("AI 智控工作阶段", () => {
  let element: HTMLDivElement;
  let root: Root;
  const render = async (props: Partial<ComponentProps<typeof AiActivity>>) => {
    await act(async () => root.render(createElement(AiActivity, {
      phase: null, auto: false, live: false, step: 0, empty: "", reduced: true,
      items: [{ id: "3", name: "3号机", kind: "alert", reason: "设备离线" }],
      ...props,
    })));
  };
  const steps = () => [...element.querySelectorAll<HTMLElement>(".sa-steps > span")];
  const step = (key: Phase) => steps().find(s => s.dataset.step === key)!;
  const current = (phase: Phase | null) => {
    expect(steps().map(s => s.dataset.step)).toEqual(["running", "inspect", "analyze", "think", "tune"]);
    for (const s of steps()) {
      const active = s.dataset.step === phase;
      expect(s.getAttribute("aria-current")).toBe(active ? "step" : null);
      expect(s.dataset.state === "current").toBe(active);
      expect(s.textContent?.includes("中")).toBe(active);
    }
    if (phase) expect(step(phase).textContent).toContain(phases[phase]);
  };
  const done = (phase: Phase) => {
    expect(step(phase).dataset.state).toBe("done");
    expect(step(phase).textContent).toContain(phases[phase]);
    expect(step(phase).textContent).toContain("已完成");
  };
  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    element = document.createElement("div");
    root = createRoot(element);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  });

  it("监测时没有虚构的当前阶段，智控运行时只点亮运行", async () => {
    await render({});
    current(null);
    expect(steps().every(s => s.dataset.state === "idle")).toBe(true);
    await render({ phase: "running", auto: true });
    current("running");
  });
  it("回放进入思考时已完成巡检和分析，结束后保留三步结果并注明调节未执行", async () => {
    await render({ phase: "think" });
    current("think");
    done("inspect");
    done("analyze");
    await render({ phase: null, finished: "playback" });
    current(null);
    done("inspect");
    done("analyze");
    done("think");
    expect(step("tune").dataset.state).toBe("skipped");
    expect(step("tune").textContent).toContain("未执行");
  });
  it("新一轮巡检清除上一轮结果", async () => {
    await render({ phase: null, finished: "playback", runId: 1 });
    await render({ phase: "inspect", runId: 2 });
    current("inspect");
    expect(step("analyze").dataset.state).toBe("idle");
    expect(step("think").dataset.state).toBe("idle");
  });
  it("在线调节只反映当前动作，不能推断之前的巡检、分析和思考均已完成", async () => {
    await render({ phase: "tune", live: true, auto: true });
    current("tune");
    for (const key of ["inspect", "analyze", "think"] as const) {
      expect(step(key).dataset.state).not.toBe("done");
      expect(step(key).textContent).not.toContain("已完成");
    }
    await render({ phase: null, finished: "tune", auto: true });
    current(null);
    done("tune");
    expect(steps().filter(s => s.dataset.state === "done")).toHaveLength(1);
  });
  it("演练模式进入调节时展示此前走过的环节", async () => {
    await render({ phase: "tune", simulation: true, auto: true });
    current("tune");
    done("inspect");
    done("analyze");
    done("think");
  });
});
