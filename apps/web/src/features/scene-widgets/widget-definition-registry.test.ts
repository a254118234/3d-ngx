import { describe, expect, it } from "vitest";
import { PRESET_SCENE_WIDGET_LIBRARY } from "./PresetWidgetLibraryDrawer";
import {
  designerWidgetDefinitions,
  designerCategoryLabelOf,
  legacyWidgetLabelOf,
  recommendedPresetForWidget,
  widgetLabelOf,
} from "./widget-definition-registry";

describe("widget-definition-registry", () => {
  it("从底层注册表提供业务卡片名称", () => {
    expect(widgetLabelOf("metric-card")).toBe("主指标");
    expect(widgetLabelOf("unknown-widget")).toBe("自定义卡片");
    expect(designerWidgetDefinitions().some((item) => item.type === "metric-card")).toBe(true);
    expect(designerCategoryLabelOf("energy")).toBe("能耗分析");
    expect(designerWidgetDefinitions().find((item) => item.type === "metric-card")?.categoryLabel).toBe("机房水力");
  });

  it("优先匹配当前标题对应的业务预置", () => {
    const preset = PRESET_SCENE_WIDGET_LIBRARY.find((item) => item.widgetType === "metric-card");
    expect(preset).toBeDefined();
    expect(recommendedPresetForWidget({ type: "metric-card", title: preset!.title })?.id).toBe(preset!.id);
  });

  it("优先使用卡片目录 ID，标题只作为存量兼容回退", () => {
    const presets = PRESET_SCENE_WIDGET_LIBRARY.filter((item) => item.widgetType === "metric-card");
    expect(presets.length).toBeGreaterThan(1);
    expect(recommendedPresetForWidget({ type: "metric-card", catalogId: presets[1]!.id, title: presets[0]!.title })?.id).toBe(presets[1]!.id);
  });

  it("没有标题匹配时回退到同类型预置", () => {
    const preset = PRESET_SCENE_WIDGET_LIBRARY.find((item) => item.widgetType === "trend-chart");
    expect(recommendedPresetForWidget({ type: "trend-chart", title: "自定义趋势" })?.widgetType).toBe(preset?.widgetType);
    expect(recommendedPresetForWidget({ type: "custom-widget", title: "自定义" })).toBeUndefined();
  });

  it("为历史卡片提供用户可读名称", () => {
    expect(legacyWidgetLabelOf("hospital-energy-overview-card")).toBe("能耗概览");
    expect(legacyWidgetLabelOf("unknown-widget")).toBeUndefined();
  });
});
