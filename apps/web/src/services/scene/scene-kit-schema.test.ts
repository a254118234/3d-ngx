import { describe, expect, it } from "vitest";
import { safeParseSceneKit } from "@idt/scene-schema";

describe("scene-kit schema", () => {
  const kit = {
    schemaVersion: "1.0.0",
    id: "campus-overview",
    name: "园区总览",
    description: "园区外围布局",
    version: 1,
    supportedVisualTypes: ["3d", "gsplat"],
    widgets: [{ id: "title", type: "title", zone: "top", x: 22, y: 2, w: 56, h: 7, title: "园区运行总览" }],
  };

  it("accepts a reusable kit without instance bindings", () => {
    const result = safeParseSceneKit(kit);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.widgets[0]?.zone).toBe("top");
  });

  it("保留套件的数据口径、范围语义和初始槽位", () => {
    const result = safeParseSceneKit({
      ...kit,
      widgets: [{
        id: "energy",
        type: "trend-chart",
        variant: "tianjiao-energy-trend",
        zone: "left",
        x: 1,
        y: 2,
        w: 20,
        h: 20,
        dataSource: "energy",
        energyMetric: "trend",
        energyKind: "elec",
        scopeKind: "site",
        slots: [{
          key: "series-0",
          label: "总功率",
          telemetryKey: "power_total",
          aggregate: "sum",
          fallback: 0,
        }],
      }],
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.widgets[0]).toMatchObject({
      variant: "tianjiao-energy-trend",
      dataSource: "energy",
      energyMetric: "trend",
      energyKind: "elec",
      scopeKind: "site",
    });
    expect(result.data.widgets[0]?.slots?.[0]).toMatchObject({ telemetryKey: "power_total", aggregate: "sum", fallback: 0 });
  });

  it("rejects an unsupported visual type and invalid slot zone", () => {
    expect(safeParseSceneKit({ ...kit, supportedVisualTypes: ["webgl"] }).success).toBe(false);
    expect(safeParseSceneKit({ ...kit, supportedVisualTypes: ["2d"] }).success).toBe(false);
    expect(safeParseSceneKit({ ...kit, widgets: [{ ...kit.widgets[0], zone: "center" }] }).success).toBe(false);
  });
});
