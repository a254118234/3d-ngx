import { describe, expect, it } from "vitest";
import { normalizeFaultCodeRows, summarizeSeries } from "./TianjiaoDeviceInspector";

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
});
