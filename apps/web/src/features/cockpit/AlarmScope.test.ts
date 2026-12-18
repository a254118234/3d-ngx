// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, it, expect, vi } from "vitest";
import { alarmEventTotal, fetchScopeSummary, isCockpitScopeUuid } from "./cockpit-api";
import { CockpitAlarmPanel } from "./CockpitPanelsOps";

describe("告警角标和直属设备清单", () => {
  it("从状态过滤后的总数取值，不用当前页行数代替，接口失败和空响应不能报零", () => {
    const result = { ok: true, status: 200, data: { tab: "all", totalElements: 34, data: [{}] } };
    expect(alarmEventTotal(result)).toBe(34);
    expect(alarmEventTotal({ ...result, ok: false })).toBeNull();
    expect(alarmEventTotal({ ...result, data: null })).toBeNull();
    expect(alarmEventTotal({ ...result, data: { ...result.data, tab: "device" } })).toBeNull();
    expect(alarmEventTotal({ ...result, data: { ...result.data, totalElements: 0 } })).toBeNull();
    expect(alarmEventTotal({ ...result, data: { tab: "all", totalElements: 0, data: [] } })).toBe(0);
  });
  it("翻页保留当前项目空间，切换等级后回到第一页", async () => {
    const siteId = "dbf514ce-f818-4c24-a071-715fd4df3933";
    const calls: URLSearchParams[] = [];
    const node = document.createElement("div");
    const root = createRoot(node);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("fetch", async (url: string) => {
      const { pathname, searchParams: qs } = new URL(url, "https://example.invalid");
      if (!pathname.endsWith("/alarm-events")) return Response.json({});
      calls.push(qs);
      const page = Number(qs.get("page"));
      const severity = qs.get("severityList") || "MINOR";
      return Response.json({ tab: "all", totalElements: 63, page,
        data: [{ id: "id" + page, deviceName: "机组" + page, siteId, cleared: false, severity }] });
    });
    const click = async (label: string) => act(async () => {
      [...node.querySelectorAll("button")].find(b => b.textContent === label)!.click();
    });
    try {
      await act(async () => root.render(createElement(CockpitAlarmPanel, {
        siteId, role: "viewer", allowEnergyControl: false, l2Key: "active",
      })));
      expect(node.textContent).toContain("63");
      await click("下一页");
      expect(node.textContent).toContain("机组1");
      await click("重要");
      expect(calls.map(q => q.get("page"))).toEqual(["0", "1", "0"]);
      expect(calls[2]?.get("severityList")).toEqual("MAJOR");
      expect(calls.every(q => q.get("siteId") === siteId && q.get("statusList") === "ACTIVE")).toBe(true);
    } finally {
      await act(async () => root.unmount());
      vi.unstubAllGlobals();
    }
  });
});

describe("scope-summary 范围契约", () => {
  const uuid = "dbf514ce-f818-4c24-a071-715fd4df3933";

  it("把旧场景别名先解析为当前账号可见的 UUID，再请求 scope-summary", async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url.includes("/api/energy/visible-sites")) {
        return Response.json({
          restricted: true,
          assets: [{ id: { id: uuid }, name: "mig-asset-hvac-001", label: "风冷热泵机房" }],
        });
      }
      if (url.includes("/api/energy/scope-summary")) {
        return Response.json({
          scope: { type: "site", id: uuid, label: "风冷热泵机房", includeDescendants: true },
          counts: { total: 0, reporting: 0, unconnected: 0, running: 0, stopped: 0, fault: 0, stale: 0 },
        });
      }
      return Response.json({}, { status: 404 });
    });
    try {
      expect(isCockpitScopeUuid("asset-hvac-001")).toBe(false);
      const result = await fetchScopeSummary("asset-hvac-001", null, "site");
      expect(result.ok).toBe(true);
      expect(calls).toHaveLength(2);
      expect(calls[0]).toContain("/api/energy/visible-sites");
      expect(new URL(calls[1] || "", "https://example.invalid").searchParams.get("scopeId")).toBe(uuid);
      expect((result.data?.scope as Record<string, unknown>).id).toBe(uuid);
      expect((result.data?.scope as Record<string, unknown>).requestedId).toBe("asset-hvac-001");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("真实 UUID 直通 scope-summary，不额外访问 visible-sites", async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      return Response.json({ scope: { type: "site", id: uuid, includeDescendants: true } });
    });
    try {
      const result = await fetchScopeSummary(uuid);
      expect(result.ok).toBe(true);
      expect(calls).toHaveLength(1);
      expect(calls[0]).toContain("/api/energy/scope-summary");
      expect(calls[0]).toContain(`scopeId=${uuid}`);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("别名未匹配授权资产时不发送 scope-summary 请求，并返回可理解错误", async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      calls.push(String(input));
      return Response.json({ restricted: true, assets: [] });
    });
    try {
      const result = await fetchScopeSummary("asset-hvac-001");
      expect(result.ok).toBe(false);
      expect(result.status).toBe(400);
      expect(result.error).toContain("不是授权资产 UUID");
      expect(calls).toHaveLength(1);
      expect(calls[0]).toContain("/api/energy/visible-sites");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
