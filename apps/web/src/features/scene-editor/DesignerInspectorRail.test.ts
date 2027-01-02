/**
 * @vitest-environment jsdom
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { buildInspectorTelemetryOptions, DesignerInspectorRail } from "./DesignerInspectorRail";

describe("DesignerInspectorRail non-technical configuration UX", () => {
  it("merges project-space device points with standard business metrics in plain Chinese", () => {
    const options = buildInspectorTelemetryOptions(
      [
        {
          id: "d1",
          name: "unit_1",
          label: "1# 开利热泵",
          type: "热泵",
          source: "guard",
          points: [{ key: "supply_press_kpa", label: "供水压力", unit: "kPa", displayType: "number" }],
          createdAt: "2027-01-01T00:00:00Z",
          updatedAt: "2027-01-01T00:00:00Z",
        },
      ],
      ["legacy_custom_key"],
    );
    expect(options.find((item) => item.value === "supply_press_kpa")).toEqual({
      value: "supply_press_kpa",
      label: "供水压力 (kPa)",
      unit: "kPa",
    });
    expect(options.find((item) => item.value === "water_out_temp")?.unit).toBe("℃");
    expect(options.find((item) => item.value === "legacy_custom_key")?.label).toContain("legacy_custom_key");
  });

  it("renders business energy kind & metric dropdowns for energy cards instead of an empty-slot message", async () => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    const onChange = vi.fn();

    try {
      await act(async () => {
        root.render(
          createElement(DesignerInspectorRail, {
            widget: {
              id: "w-energy",
              type: "trend-chart",
              variant: "tianjiao-energy-trend",
              title: "近 7 日能耗",
              dataSource: "energy",
              energyKind: "elec",
              energyMetric: "trend",
              x: 2,
              y: 66,
              w: 22,
              h: 28,
            },
            siteName: "天骄科技园",
            onChange,
            onApplyRecommendation: () => undefined,
            onDuplicate: () => undefined,
            onDelete: () => undefined,
            onClose: () => undefined,
          }),
        );
      });

      const dataTab = [...host.querySelectorAll("button")].find((btn) => btn.textContent === "数据");
      expect(dataTab).toBeDefined();
      await act(async () => {
        dataTab!.click();
      });

      expect(host.querySelector('[data-testid="inspector-energy-settings"]')).not.toBeNull();
      expect(host.textContent).toContain("天骄科技园");
      expect(host.textContent).toContain("能源品种");
      expect(host.textContent).toContain("统计方式");
      expect(host.textContent).not.toContain("这类卡片暂无测点槽位");
    } finally {
      await act(async () => {
        root.unmount();
      });
      host.remove();
    }
  });
});
