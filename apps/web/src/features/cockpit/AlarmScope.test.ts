// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, it, expect, vi } from "vitest";
import { alarmEventTotal } from "./cockpit-api";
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
  it("翻页保留当前场站，切换等级后回到第一页", async () => {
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
