import { describe, expect, it } from "vitest";
import {
  DEVICE_STATUS_ORDER,
  DEVICE_STATUS_STYLE,
  deviceStatusBodyTint,
  deviceStatusLed,
  deviceStatusStyle,
} from "./device-status-palette";

describe("设备工况配色", () => {
  it("停机和离线、告警和故障颜色不同", () => {
    expect(DEVICE_STATUS_STYLE.idle.color).not.toBe(DEVICE_STATUS_STYLE.offline.color);
    expect(DEVICE_STATUS_STYLE.alarm.color).not.toBe(DEVICE_STATUS_STYLE.fault.color);
    const colors = DEVICE_STATUS_ORDER.map((k) => DEVICE_STATUS_STYLE[k].color);
    expect(new Set(colors).size).toBe(colors.length);
  });

  it("只有告警和故障闪烁", () => {
    expect(DEVICE_STATUS_ORDER.filter((k) => DEVICE_STATUS_STYLE[k].blink)).toEqual(["alarm", "fault"]);
  });

  it("未知工况回退到待同步", () => {
    expect(deviceStatusStyle("weird").label).toBe("待同步");
    expect(deviceStatusStyle(undefined).label).toBe("待同步");
  });

  it("指示灯：离线不亮，故障随脉冲变亮", () => {
    expect(deviceStatusLed("offline", 1).emissive).toEqual([0, 0, 0]);
    const dim = deviceStatusLed("fault", 0).emissive[0];
    const bright = deviceStatusLed("fault", 1).emissive[0];
    expect(bright).toBeGreaterThan(dim);
  });

  it("机身：运行和待同步保持原色，故障偏红，离线变暗", () => {
    const base = [0.8, 0.8, 0.8, 1];
    expect(deviceStatusBodyTint("running", base, 1)).toBeNull();
    expect(deviceStatusBodyTint("unknown", base, 1)).toBeNull();
    const fault = deviceStatusBodyTint("fault", base, 1)!;
    expect(fault.base[0]).toBeGreaterThan(fault.base[1]);
    const off = deviceStatusBodyTint("offline", base, 1)!;
    expect(off.base[0]).toBeLessThan(0.6);
    expect(off.base[3]).toBe(1);
  });
});
