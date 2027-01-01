import { SCENE_WIDGET_TYPE_REGISTRY, type SceneWidget } from "@idt/data-adapter";
import {
  PRESET_SCENE_WIDGET_LIBRARY,
  type PresetWidgetCategory,
  type PresetWidgetLibraryEntry,
} from "./PresetWidgetLibraryDrawer";

export interface DesignerWidgetDefinition {
  type: string;
  label: string;
  /** 业务分类和缩略图由同一份定义驱动，新增组件沿用这份契约。 */
  category: Exclude<PresetWidgetCategory, "all"> | "basic";
  categoryLabel: string;
  defaultSize: { w: number; h: number };
  presets: ReadonlyArray<PresetWidgetLibraryEntry>;
}

const normalized = (value: string | undefined) => (value ?? "").trim().toLowerCase();

const DESIGNER_CATEGORY_LABELS: Readonly<Record<Exclude<PresetWidgetCategory, "all"> | "basic", string>> = {
  hydronics: "机房水力",
  compressor: "机房压缩机",
  cluster: "设备群控",
  energy: "能耗分析",
  control: "告警控制",
  basic: "基础组件",
};

export function designerCategoryLabelOf(category: Exclude<PresetWidgetCategory, "all"> | "basic"): string {
  return DESIGNER_CATEGORY_LABELS[category] ?? "业务组件";
}

/**
 * 旧版项目可能仍保存医院模板的卡片类型。设计器保留这些卡片的位置，
 * 但不再把内部类型名展示给用户，避免把历史数据误报成系统故障。
 */
const LEGACY_WIDGET_LABELS: Readonly<Record<string, string>> = {
  "hospital-energy-overview-card": "能耗概览",
  "hospital-zone-breakdown-card": "区域用能",
  "hospital-energy-trend-card": "能耗趋势",
  "hospital-assurance-posture-card": "能效保障",
  "hospital-safety-brief-card": "用能安全",
  "hospital-patrol-nav-card": "巡检概览",
};

export function widgetDefinitionOf(type: string): DesignerWidgetDefinition | undefined {
  const meta = SCENE_WIDGET_TYPE_REGISTRY.find((item) => item.type === type);
  if (!meta) return undefined;
  const firstPreset = PRESET_SCENE_WIDGET_LIBRARY.find((entry) => entry.widgetType === type);
  return {
    type: meta.type,
    label: meta.label,
    category: firstPreset?.category ?? "basic",
    categoryLabel: designerCategoryLabelOf(firstPreset?.category ?? "basic"),
    defaultSize: meta.defaultSize,
    presets: PRESET_SCENE_WIDGET_LIBRARY.filter((entry) => entry.widgetType === type),
  };
}

export function designerWidgetDefinitions(): DesignerWidgetDefinition[] {
  return SCENE_WIDGET_TYPE_REGISTRY.map((item) => widgetDefinitionOf(item.type)).filter(
    (item): item is DesignerWidgetDefinition => Boolean(item),
  );
}

export function widgetLabelOf(type: string): string {
  return widgetDefinitionOf(type)?.label || "自定义卡片";
}

export function legacyWidgetLabelOf(type: string): string | undefined {
  return LEGACY_WIDGET_LABELS[type];
}

/** 优先复用与当前标题相符的业务预置，避免推荐指标误套到另一类业务卡片。 */
export function recommendedPresetForWidget(widget: Pick<SceneWidget, "type" | "title" | "catalogId">): PresetWidgetLibraryEntry | undefined {
  const presets = widgetDefinitionOf(widget.type)?.presets ?? [];
  if (!presets.length) return undefined;
  if (widget.catalogId) {
    const catalogMatch = presets.find((entry) => entry.id === widget.catalogId);
    if (catalogMatch) return catalogMatch;
  }
  const title = normalized(widget.title);
  return presets.find((entry) => {
    const entryTitle = normalized(entry.title);
    return title && (title.includes(entryTitle) || entryTitle.includes(title));
  }) ?? presets[0];
}
