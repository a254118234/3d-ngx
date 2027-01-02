import { describe, expect, it } from "vitest";
import { detailStatusKey, matchFaultRow, normalizeDeviceAlarms } from "./DeviceDetailView";
import { vendorModelMatches } from "./TianjiaoDeviceInspector";

describe("DeviceDetailView helpers", () => {
  it("keeps only this device's alarms and maps their handling state", () => {
    const rows = normalizeDeviceAlarms(
      {
        data: [
          { id: "a1", originatorId: "dev-1", severity: "CRITICAL", type: "高压保护", status: "ACTIVE_UNACK", startTs: 2000, alarmCode: "e01" },
          { id: "a2", originatorId: "dev-1", severity: "MINOR", type: "温度偏高", status: "ACTIVE_ACK", startTs: 3000 },
          { id: "a3", originatorId: "dev-1", severity: "MAJOR", type: "水流开关", cleared: true, startTs: 1000 },
          { id: "a4", originatorId: "dev-2", severity: "CRITICAL", type: "别的设备", startTs: 4000 },
        ],
      },
      "DEV-1",
    );
    expect(rows.map((r) => [r.id, r.state, r.severity])).toEqual([
      ["a2", "acked", "minor"],
      ["a1", "pending", "critical"],
      ["a3", "cleared", "major"],
    ]);
    expect(rows[1]?.code).toBe("E01");
  });

  it("colors the header with the same status set as the 3D scene", () => {
    expect(detailStatusKey({ tone: "offline", label: "通讯离线" }, 2)).toBe("offline");
    expect(detailStatusKey({ tone: "fault", label: "故障保护" }, 0)).toBe("fault");
    expect(detailStatusKey({ tone: "running", label: "运行中" }, 1)).toBe("alarm");
    expect(detailStatusKey({ tone: "running", label: "运行中" }, 0)).toBe("running");
    expect(detailStatusKey({ tone: "interlock", label: "已停机" }, 0)).toBe("standby");
    expect(detailStatusKey({ tone: "idle", label: "待接网关" }, 0)).toBe("unknown");
    expect(detailStatusKey({ tone: "idle", label: "已停机" }, 0)).toBe("idle");
  });

  it("matches a fault code only against the platform library and never invents a cause", () => {
    const rows = [{ code: "E01", title: "高压", desc: "", analysis: "冷凝器脏堵", solution: "清洗", source: "" }];
    expect(matchFaultRow(" e01 ", rows)?.solution).toBe("清洗");
    expect(matchFaultRow("E99", rows)).toBeNull();
    expect(matchFaultRow("0", rows)).toBeNull();
  });

  it("matches vendor models by data, not by hard-coded device words", () => {
    expect(vendorModelMatches({ name: "30RQ065VHS" }, "6# 热泵 30rq065vhs")).toBe(true);
    expect(vendorModelMatches({ name: "30RQ065VHS", vendorName: "开利" }, "开利热泵 1#")).toBe(true);
    expect(vendorModelMatches({ name: "30RQ065VHS", vendorName: "开利" }, "1# 循环水泵")).toBe(false);
  });
});

import { showValue } from "./DeviceDetailView";
describe("showValue", () => {
  it("drops the decimal for whole numbers only", () => {
    expect(showValue(2)).toBe("2");
    expect(showValue("1", "台")).toBe("1 台");
    expect(showValue(28.46, "℃")).toBe("28.5 ℃");
  });
});

import { stateText } from "./DeviceDetailView";
describe("stateText", () => {
  it("translates only documented state values", () => {
    expect(stateText("sys_mode", 1)).toBe("制热");
    expect(stateText("sys_mode", "2")).toBe("模式 2");
    expect(stateText("sys_fault_level", 0)).toBe("无故障");
    expect(stateText("sys_run_state", 1)).toBe("运行");
    expect(stateText("water_out_temp", 29.5)).toBeNull();
  });
});
