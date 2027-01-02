/**
 * @vitest-environment jsdom
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import {
  normalizeDeviceActivity,
  normalizeFaultCodeRows,
  resolveDevicePlcLedger,
  resolveInspectorRunStatus,
  summarizeSeries,
  TianjiaoDeviceInspector,
} from "./TianjiaoDeviceInspector";

describe("TianjiaoDeviceInspector helpers", () => {
  it("normalizes legacy fault-code entries into one row per code", () => {
    const rows = normalizeFaultCodeRows({
      entries: [{ codes: [" plc_flt_2 ", "NONE"], title: "压缩机保护", desc: "保护动作" }],
    });
    expect(rows).toEqual([
      expect.objectContaining({ code: "PLC_FLT_2", title: "压缩机保护", desc: "保护动作" }),
    ]);
  });

  it("calculates current, mean, maximum and minimum from an ordered series", () => {
    expect(summarizeSeries([{ ts: 1, value: 4 }, { ts: 2, value: 8 }, { ts: 3, value: 2 }])).toEqual({
      current: 2,
      mean: 14 / 3,
      max: 8,
      min: 2,
    });
  });

  it("keeps only the selected device and project-space activity", () => {
    const rows = normalizeDeviceActivity(
      { data: [
        { id: "a1", originatorId: "d1", siteId: "s1", title: "高温", createdTime: 20 },
        { id: "a2", originatorId: "d2", siteId: "s1", title: "其他设备" },
        { id: "a3", originatorId: "d1", siteId: "s2", title: "越界告警" },
      ] },
      { items: [
        { commandId: "c1", deviceId: "d1", siteId: "s1", status: "已受理", commandTime: 30 },
        { commandId: "c2", deviceId: "d1", siteId: "s2", status: "越界" },
      ] },
      "d1",
      "s1",
    );
    expect(rows.map((row) => row.id)).toEqual(["c1", "a1"]);
  });

  it("classifies standby interlock, offline stale snapshot, and PLC register ledger accurately", () => {
    const now = 1_770_000_000_000;
    const interlockStatus = resolveInspectorRunStatus(
      { name: "1# 开利风冷热泵", type: "热泵" },
      { standby_fault_lock: 1, unit_switch: 0, sys_fault_level: 0, alarm_code: "NONE", running: false, alarm_active: 0, sys_run_state: 1 },
      now - 10_000,
      now,
    );
    expect(interlockStatus).toMatchObject({ tone: "interlock", label: "已停机 · 系统联锁" });

    const offlineStatus = resolveInspectorRunStatus(
      { name: "1# 开利风冷热泵", type: "热泵" },
      { running: true, sys_run_state: 5 },
      now - 180_000,
      now,
    );
    expect(offlineStatus.tone).toBe("offline");
    expect(offlineStatus.offlineHint).toContain("停报前留存快照");

    const customLedger = resolveDevicePlcLedger({
      name: "自定义冷机",
      type: "chiller",
      attributes: { plcRegisters: [["出水温度", "VD100", "ch1_out_t"]] },
    });
    expect(customLedger).toEqual([["出水温度", "VD100", "ch1_out_t"]]);

    const tianjiaoHpLedger = resolveDevicePlcLedger(
      { name: "6# 开利风冷热泵", type: "热泵" },
      "ea4dfa00-ef35-11f1-ab10-4ba0b32640cd",
    );
    expect(tianjiaoHpLedger[0]).toEqual(["机组PLC映射槽位", "21(二系统1#·065VHS)", "2#进线柜供电"]);
  });

  it("renders linked 2D/3D screens and triggers onOpenLinkedScreen on click", async () => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    const onOpenLinkedScreen = vi.fn();
    const target2d = {
      kind: "2d" as const,
      id: "hmi-tj-2323",
      title: "天骄水力工艺组态",
      source: "inherited" as const,
      owner: { type: "DEVICE" as const, id: "d1", name: "1# 机组" },
    };

    try {
      await act(async () => {
        root.render(
          createElement(TianjiaoDeviceInspector, {
            device: {
              id: "d1",
              name: "unit_1",
              label: "1# 开利热泵",
              type: "热泵",
              source: "mock",
              points: [],
              createdAt: "2027-01-01T00:00:00Z",
              updatedAt: "2027-01-01T00:00:00Z",
            },
            latest: {},
            siteId: "s1",
            linkedScreens: [target2d],
            onOpenLinkedScreen,
            onClose: () => undefined,
          }),
        );
      });
      const section = host.querySelector('[data-testid="device-linked-screens"]');
      expect(section).not.toBeNull();
      expect(section?.textContent).toContain("天骄水力工艺组态");
      expect(section?.textContent).toContain("2D 工艺组态 · 空间关联");
      const btn = host.querySelector<HTMLButtonElement>('[data-testid="inspector-linked-screen-2d"]');
      expect(btn).not.toBeNull();
      await act(async () => {
        btn!.click();
      });
      expect(onOpenLinkedScreen).toHaveBeenCalledWith(target2d);
    } finally {
      await act(async () => {
        root.unmount();
      });
      host.remove();
    }
  });
});
