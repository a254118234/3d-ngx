// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CockpitAiPanel, type CockpitSharedPanelProps } from "./CockpitPanelsOps";

const siteId = "dbf514ce-f818-4c24-a071-715fd4df3933";
const sceneId = "14eb8565-d679-4cd4-ab96-7713a82924c3";
const route = "/api/energy/control/mode/site";

describe("项目空间智控开关", () => {
  let node: HTMLDivElement;
  let root: Root;
  let calls: string[];
  let state: Record<string, unknown>;
  let writes: Record<string, unknown>[];
  let accept: boolean;
  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    node = document.createElement("div");
    document.body.appendChild(node);
    root = createRoot(node);
    calls = [];
    writes = [];
    accept = true;
    state = { ok: true, siteId, canEnable: true, canSwitch: true, eStopActive: false,
      edgeHeartbeatFresh: true, configuredMode: "ADVISORY", effectiveMode: "ADVISORY" };
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), "https://example.invalid");
      calls.push((init?.method ?? "GET") + " " + url.pathname + url.search);
      if (init?.method === "POST") {
        const body = JSON.parse(String(init.body));
        writes.push(body);
        if (url.pathname.endsWith("/e-stop")) {
          state = { ...state, eStopActive: body.active, configuredMode: "MONITOR_ONLY", effectiveMode: "MONITOR_ONLY" };
        } else if (accept) {
          state = { ...state, configuredMode: body.mode, effectiveMode: body.mode };
        }
      }
      return Response.json(state);
    });
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    node.remove();
    vi.unstubAllGlobals();
  });
  const render = async (overrides: Partial<CockpitSharedPanelProps> = {}) => {
    await act(async () => root.render(createElement(CockpitAiPanel, {
      l2Key: "authority", siteId, sceneId, role: "tenant", allowEnergyControl: true, ...overrides,
    })));
  };
  const button = (text: string) => [...node.querySelectorAll("button")].find(b => b.textContent?.includes(text))!;
  const click = async (text: string) => act(async () => button(text).click());

  it("没有明确项目空间时不查全局状态，只读场景和观察员不发写请求", async () => {
    await render({ siteId: undefined });
    await render({ siteId: "global" });
    expect(calls).toEqual([]);
    await render({ sceneReadonly: true });
    expect(button("开启智控")).toBeUndefined();
    expect(button("一键急停")).toBeUndefined();
    await render({ role: "viewer", sceneReadonly: false });
    expect(button("开启智控")).toBeUndefined();
    expect(button("一键急停")).toBeUndefined();
    expect(button("运行安全盾校验")).toBeUndefined();
    expect(writes).toEqual([]);
  });

  it("开启后按本站重新读取，关闭回到仅监测，全程不发心跳", async () => {
    await render();
    await click("开启智控");
    expect(node.textContent).toContain("已开启智控");
    await click("关闭智控");
    expect(node.textContent).toContain("已切回仅监测");
    expect(writes).toMatchObject([{ siteId, sceneId, mode: "AUTO" }, { siteId, sceneId, mode: "MONITOR_ONLY" }]);
    const read = "GET " + route + "?siteId=" + siteId;
    expect(calls).toEqual([read, "POST " + route, read, "POST " + route, read]);
  });

  it("开启须有网关心跳，已降级的自动模式仍可关闭", async () => {
    Object.assign(state, { canEnable: false, edgeHeartbeatFresh: false, blockedReason: "心跳超时" });
    await render();
    expect(button("开启智控").disabled).toBe(true);
    expect(node.textContent).toContain("心跳超时");
    Object.assign(state, { configuredMode: "AUTO", effectiveMode: "MONITOR_ONLY" });
    await render({ sceneId: "second" });
    expect(node.textContent).toContain("智控暂停");
    await click("关闭智控");
    expect(writes).toMatchObject([{ mode: "MONITOR_ONLY" }]);
  });

  it("拒绝错站回包，也不能凭企业前端角色覆盖后端本站只读标志", async () => {
    state.siteId = "other";
    await render();
    expect(button("开启智控")).toBeUndefined();
    expect(node.textContent).toContain("状态待核实");
    Object.assign(state, { siteId, canSwitch: false });
    await render({ sceneId: "second" });
    expect(button("开启智控")).toBeUndefined();
    expect(button("一键急停")).toBeUndefined();
    expect(writes).toEqual([]);
  });

  it("不能用写接口的 HTTP 200 代替目标状态回读，急停只能单独解除", async () => {
    accept = false;
    await render();
    await click("开启智控");
    expect(node.textContent).toContain("未能确认目标状态");
    await click("一键急停");
    expect(button("开启智控").disabled).toBe(true);
    await click("人工解除急停");
    expect(node.textContent).toContain("仍为仅监测");
    expect(writes.slice(1)).toMatchObject([{ siteId, active: true }, { siteId, active: false }]);
  });
});
