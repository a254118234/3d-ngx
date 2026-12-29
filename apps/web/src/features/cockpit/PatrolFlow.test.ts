// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { PatrolFlow } from "./PatrolFlow";
import { CockpitAiPanel } from "./CockpitPanelsOps";
import type { PatrolItem } from "./patrol-matching";

const items: PatrolItem[] = [
  { id: "a", name: "1 号机", kind: "clear", reason: "暂无待办" },
  { id: "b", name: "2 号机", kind: "alert", reason: "出水探头异常" },
];

describe("巡检记录分流回放", () => {
  let container: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });
  async function click(label: string) {
    const target = [...container.querySelectorAll("button")].find(el => el.textContent === label);
    expect(target).toBeTruthy();
    await act(async () => target!.click());
  }

  it("暂停和继续不清零，卡片分流后只计一次，可直接跳过与重播", async () => {
    const select = vi.fn();
    await act(async () => root.render(createElement(PatrolFlow, { scope: "测试机房", items, note: "", onSelect: select })));
    const count = () => container.querySelector("progress")?.value;
    expect(count()).toBe(0);
    await click("暂停");
    expect(container.querySelector('[data-paused="true"]')).toBeTruthy();
    await click("继续");
    const tag = container.querySelector("div[data-kind=clear] span")!;
    const emit = () => tag.dispatchEvent(new Event("animationend", { bubbles: true }));
    await act(async () => { emit(); emit(); });
    expect(count()).toBe(1);
    await click("看结果");
    expect(count()).toBe(2);
    expect(container.querySelector('[role="status"]')?.textContent).toContain("1 台需跟进");
    await act(async () => container.querySelector<HTMLButtonElement>("button[data-kind=alert]")!.click());
    expect(select).toHaveBeenCalledWith(items[1]);
    await click("重播");
    expect(count()).toBe(0);
    expect(container.querySelectorAll("button[data-kind]").length).toBe(0);
  });

  it("减弱动态效果直接展示结果，空清单不判通过", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    await act(async () => root.render(createElement(PatrolFlow, { scope: "测试机房", items, note: "" })));
    expect(container.querySelector("progress")?.value).toBe(2);
    expect(container.querySelectorAll("div[data-kind]")).toHaveLength(0);
    await act(async () => root.render(createElement(PatrolFlow, { scope: "无设备", items: [], note: "等待档案" })));
    expect(container.textContent).toContain("等待档案");
    expect(container.querySelector("progress")).toBeNull();
  });

  it("只读总览只取当前项目空间记录并按设备归并，重播没有额外请求", async () => {
    const requests: URL[] = [];
    const methods: string[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const u = new URL(String(input), "https://example.invalid");
      requests.push(u);
      methods.push(init?.method ?? "GET");
      const reply = (data: unknown) => new Response(JSON.stringify(data), { status: 200 });
      if (u.pathname.endsWith("/overview/read-only")) return reply({
        readOnly: true, snapshotComplete: true, foundationIssues: [],
        prescriptions: [{ id: "suggest", deviceId: "a", siteId: "site", status: "pending", title: "核对水温",
          paramLabel: "出水温度", paramKey: "setpoint", recommendedVal: 7.15, unit: "℃", remoteControllable: true,
          estSavingKwhMonth: 21, estSavingYuanMonth: 12.34 }],
      });
      if (u.pathname.endsWith("/site-devices")) return reply({
        siteId: "site", totalElements: 2, hasNext: false, data: items.map(d => ({ name: d.name, id: d.id, siteId: "site" })),
      });
      if (u.pathname.endsWith("/alarm-events")) return reply({
        tab: "all", totalElements: 2, hasNext: false, data: [
          { id: "alarm-1", originatorId: "b", cleared: false, type: "水温异常" },
          { id: "alarm-2", originatorId: "other", cleared: false, type: "其他项目" },
        ],
      });
      return reply({});
    });
    await act(async () => root.render(createElement(CockpitAiPanel, { l2Key: "prescriptions", role: "tenant",
      sceneReadonly: true, allowEnergyControl: true, siteId: "site", customerId: "c" })));
    expect(container.textContent).not.toContain("发起项目巡检");
    expect(container.textContent).toContain("21.0 度 / 12.34 元");
    expect(container.textContent).toContain("7.15 ℃");
    expect(container.textContent).toContain("暂无建议依据");
    for (const action of ["预演", "受控执行", "M&V核验", "驳回"]) {
      expect([...container.querySelectorAll("button")].find(b => b.textContent === action)).toBeUndefined();
    }
    expect(container.querySelector("tbody tr[data-row-action]")?.getAttribute("tabindex")).toBe("0");
    expect(requests.map(u => u.pathname).sort()).toEqual([
      "/api/energy/ai-patrol/overview/read-only", "/api/energy/alarm-events", "/api/energy/site-devices",
    ]);
    const alarms = requests.find(r => r.pathname.endsWith("alarm-events"))!;
    expect(alarms.searchParams.get("tab")).toBe("all");
    expect(alarms.searchParams.get("statusList")).toBe("ACTIVE");
    await click("看结果");
    expect(container.querySelectorAll("button[data-kind=alert]")).toHaveLength(1);
    expect(container.querySelectorAll("button[data-kind=advice]")).toHaveLength(1);
    expect(container.textContent).not.toContain("其他项目");
    await click("重播");
    expect(methods).toEqual(["GET", "GET", "GET"]);
  });

  it("只允许按所选项目巡检，护栏返回拒绝时即使 HTTP 成功也显示原因", async () => {
    const mutations: string[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(String(input), "https://example.invalid").pathname;
      if (init?.method === "POST") {
        mutations.push(path);
        return Response.json({ ok: false, blockedReason: "设备未就绪" });
      }
      return Response.json({ readOnly: true, snapshotComplete: true, foundationIssues: [], prescriptions: [
        { id: "r1", status: "pending", deviceId: "a", remoteControllable: true, paramKey: "setpoint", recommendedVal: 7 },
      ] });
    });
    await act(async () => root.render(createElement(CockpitAiPanel, {
      l2Key: "prescriptions", role: "tenant", allowEnergyControl: true,
    })));
    expect([...container.querySelectorAll("button")].find(b => b.textContent === "发起项目巡检")?.disabled).toBe(true);
    await click("预演");
    expect(mutations).toEqual(["/api/energy/ai-patrol/prescriptions/r1/execute"]);
    expect(container.textContent).toContain("设备未就绪");
    expect(container.textContent).not.toContain("已完成预演");
  });

  it("跨场景同步渲染曲面巡检大屏墙与无标题 1:1 动态视窗矩阵", async () => {
    const select = vi.fn();
    await act(async () =>
      root.render(
        createElement(PatrolFlow, {
          scope: "普陀中心医院 · 冷热源机房",
          items,
          note: "公用巡检视图校验",
          onSelect: select,
        }),
      ),
    );
    const arenaEl = container.querySelector('[aria-label="巡检动态分析矩阵"]');
    expect(arenaEl).toBeTruthy();
    const arenaText = arenaEl?.textContent || "";
    for (const unwantedTitle of [
      "Trend意图分析",
      "因果分析",
      "统计学",
      "深度学习",
      "机器学习",
      "自回顾优化",
      "强化学习",
    ]) {
      expect(arenaText).not.toContain(unwantedTitle);
    }
    expect(container.querySelector("canvas")).toBeTruthy();
    expect(container.querySelectorAll("svg path").length).toBeGreaterThan(40);
    // Upper 6-stage AI patrol scene stepper can jump 1:1 across all patrol card modes
    const stepper = container.querySelector('[aria-label="AI 巡检场景切换"]');
    expect(stepper?.textContent).toContain("感知体检");
    expect(stepper?.textContent).toContain("症结捕获");
    expect(stepper?.textContent).toContain("根因穿透");
    expect(stepper?.textContent).toContain("护栏预演");
    const stepBtns = stepper?.querySelectorAll<HTMLButtonElement>("button") ?? [];
    expect(stepBtns.length).toBe(6);
    await act(async () => stepBtns[2]!.click());
    expect(container.textContent).toContain("当前实测");
    await act(async () => stepBtns[3]!.click());
    expect(container.textContent).toContain("耦合归因置信度");
    await act(async () => stepBtns[4]!.click());
    expect(container.textContent).toContain("鲜活门禁");
    const clueBtn = arenaEl?.querySelector<HTMLButtonElement>("button");
    expect(clueBtn).toBeTruthy();
    await act(async () => clueBtn!.click());
    expect(select).toHaveBeenCalled();
  });
});
