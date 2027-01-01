import { describe, expect, it } from "vitest";
import { normalizeDeviceActivity, normalizeFaultCodeRows, summarizeSeries } from "./TianjiaoDeviceInspector";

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
});
