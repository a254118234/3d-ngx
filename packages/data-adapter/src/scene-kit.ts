import type { SceneVisualType } from "@idt/shared-types";
import {
  EMPTY_WIDGET_LAYOUT,
  parseSceneWidget,
  type SceneWidget,
  type SceneWidgetLayout,
  type SceneWidgetScope,
  type SceneWidgetSlot,
} from "./scene-widget-layout";

export const SCENE_KIT_SCHEMA = "1.0.0" as const;

/** 套件在中央画面周围占用的业务区域。 */
export type SceneKitZone = "top" | "left" | "right" | "bottom" | "floating";

export interface SceneKitWidgetPreset {
  id: string;
  type: string;
  /** 套件声明的呈现变体，不能用标题或场景名称推断。 */
  variant?: string;
  /** 套件提供的初始槽位，只能写测点语义，不能写设备实例 ID。 */
  slots?: ReadonlyArray<SceneWidgetSlot>;
  /** 可选的能源业务卡片预置。应用层据此填入项目空间推荐指标。 */
  presetId?: string;
  /** 卡片取数口径。能源套件的统计卡必须显式声明为 energy。 */
  dataSource?: "telemetry" | "energy";
  /** energy 口径下的统计维度。 */
  energyMetric?: "usage" | "cost" | "carbon" | "tce" | "trend" | "ranking";
  /** energy 口径下的品种编码，默认由应用层按 elec 处理。 */
  energyKind?: string;
  /** 套件声明的范围语义，应用时由当前场景上下文补齐实例 ID。 */
  scopeKind?: "site" | "topology" | "location" | "logical";
  zone: SceneKitZone;
  x: number;
  y: number;
  w: number;
  h: number;
  title?: string;
  subtitle?: string;
}

export interface SceneKit {
  schemaVersion: typeof SCENE_KIT_SCHEMA;
  id: string;
  name: string;
  description: string;
  version: number;
  supportedVisualTypes: ReadonlyArray<SceneKitVisualType>;
  widgets: ReadonlyArray<SceneKitWidgetPreset>;
}

export interface SceneKitApplyContext {
  siteId?: string;
  siteName?: string;
  topologyId?: string;
  topologyName?: string;
  scopeDimension?: "physical" | "logical";
  locationId?: string;
  locationName?: string;
  locationPath?: string;
  logicalGroupId?: string;
  logicalGroupName?: string;
  logicalGroupPath?: string;
}

/** 新版场景套件只服务 3D 与高斯泼溅设计器，二维工艺组态保持独立体系。 */
export type SceneKitVisualType = Exclude<SceneVisualType, "2d">;

const MODEL_VISUAL_TYPES: ReadonlyArray<SceneKitVisualType> = ["3d", "gsplat"];

const preset = (
  id: string,
  type: string,
  zone: SceneKitZone,
  rect: Pick<SceneKitWidgetPreset, "x" | "y" | "w" | "h">,
  title: string,
  subtitle?: string,
  presetId?: string,
  options?: Pick<SceneKitWidgetPreset, "variant" | "slots" | "dataSource" | "energyMetric" | "energyKind" | "scopeKind">,
): SceneKitWidgetPreset => ({ id, type, zone, ...rect, title, ...(subtitle ? { subtitle } : {}), ...(presetId ? { presetId } : {}), ...options });

/**
 * 首批能源场景套件。它们只声明外围布局和卡片类型，不写入客户、设备或测点 ID。
 * 这样套件可以在不同项目空间复用，实际绑定继续由场景数据源完成。
 */
export const SCENE_KIT_REGISTRY: ReadonlyArray<SceneKit> = [
  {
    schemaVersion: SCENE_KIT_SCHEMA,
    id: "tianjiao-cockpit",
    name: "冷热源监控",
    description: "天骄科技园式冷热源总览，包含固定菜单与中央画面周边的五个核心套件。",
    // v9 收口天骄外围卡片宽度与数据槽位。旧平台布局即使误写成旧版本，
    // 也必须再次进入迁移，避免旧几何继续覆盖当前套件声明。
    version: 10,
    supportedVisualTypes: MODEL_VISUAL_TYPES,
    widgets: [
      // 标题跟随场景名称。若在套件里写死项目名，左侧“项目名称”修改不会同步到画布。
      preset("title", "title", "top", { x: 22, y: 2, w: 56, h: 7 }, "", "SMART ENERGY DIGITAL TWIN PLATFORM"),
      preset("efficiency", "gauge-ring", "left", { x: 0.3, y: 6.8, w: 20, h: 31 }, "能效节能", "EFFICIENCY", "lib-load-gauge-ring", {
        variant: "tianjiao-efficiency",
        scopeKind: "site",
        slots: [
          { key: "value-0", label: "综合能效", telemetryKey: "sys_scop", aggregate: "avg" },
          { key: "max-0", label: "综合能效量程", constant: 10 },
          { key: "value-1", label: "参考节能率", telemetryKey: "saving_rate_pct", unit: "%", aggregate: "avg" },
          { key: "max-1", label: "参考节能率量程", constant: 100 },
          { key: "value-2", label: "累计节电", telemetryKey: "saving_verified_kwh", unit: "kWh", aggregate: "sum" },
        ],
      }),
      preset("monitor", "summary-card", "left", { x: 0.3, y: 38.5, w: 20, h: 38.5 }, "运行监控", "RUNNING MONITOR", "lib-plant-summary", {
        variant: "tianjiao-running",
        scopeKind: "site",
        slots: [
          { key: "power", label: "实时用电总功率", telemetryKey: "power_total", unit: "kW", aggregate: "sum" },
          { key: "load", label: "实时用电负荷率", telemetryKey: "load_rate", unit: "%", aggregate: "avg" },
          { key: "water", label: "供回水温度", telemetryKey: "water_out_temp", unit: "°C", aggregate: "avg" },
          { key: "water-return", label: "回水温", telemetryKey: "water_in_temp", unit: "°C", aggregate: "avg" },
          { key: "ambient", label: "室外温度", telemetryKey: "ambient_temp", unit: "°C", aggregate: "avg" },
          { key: "humidity", label: "室外湿度", telemetryKey: "ambient_rh", unit: "%", aggregate: "avg" },
          // 主控回路用电：标签里写回路名和带的台数，右侧「数据」里可改。
          // 没绑定具体电表时，按「N# 进线/电表」命名找本项目里对应的进线表。
          { key: "circuit-1", label: "1号主控回路 5台", telemetryKey: "active_power_kw", unit: "kW" },
          { key: "circuit-2", label: "2号主控回路 4台", telemetryKey: "active_power_kw", unit: "kW" },
        ],
      }),
      preset("energy", "trend-chart", "left", { x: 0.3, y: 77.7, w: 20, h: 21.2 }, "近7日能耗", "7-DAY ENERGY", "lib-site-energy-trend", {
        variant: "tianjiao-energy-trend",
        scopeKind: "site",
        dataSource: "energy",
        energyMetric: "trend",
        energyKind: "elec",
      }),
      preset("usage", "metric-card", "right", { x: 78.6, y: 6.8, w: 21.1, h: 21 }, "用能监测", "ENERGY MONITOR", "lib-site-elec-usage", {
        variant: "tianjiao-usage",
        scopeKind: "site",
        dataSource: "energy",
        energyMetric: "usage",
        energyKind: "elec",
      }),
      preset("ai", "summary-card", "right", { x: 78.6, y: 28.2, w: 21.1, h: 40.4 }, "AI智控", "AI CONTROL", "lib-plant-summary", {
        variant: "tianjiao-ai",
        scopeKind: "site",
        slots: [
          { key: "unresolved", label: "未解除", unit: "台" },
          { key: "suggestions", label: "有建议", unit: "台" },
          { key: "pending", label: "待核实", unit: "台" },
          { key: "todo", label: "无待办", unit: "台" },
        ],
      }),
    ],
  },
  {
    schemaVersion: SCENE_KIT_SCHEMA,
    id: "campus-overview",
    name: "园区总览",
    description: "适合天骄科技园这类项目的运行指标、告警和能耗外围布局。",
    version: 1,
    supportedVisualTypes: MODEL_VISUAL_TYPES,
    widgets: [
      preset("title", "title", "top", { x: 22, y: 2, w: 56, h: 7 }, "园区运行总览", "CAMPUS OVERVIEW"),
      preset("running", "metric-card", "left", { x: 2, y: 12, w: 20.4, h: 18 }, "运行设备", undefined, "lib-hydronic-header-kpi"),
      preset("energy", "trend-chart", "left", { x: 2, y: 32, w: 20.4, h: 23 }, "今日能耗", undefined, "lib-site-elec-usage"),
      preset("status", "summary-card", "right", { x: 77.6, y: 12, w: 20.4, h: 18 }, "设备状态", undefined, "lib-plant-summary"),
      preset("alarms", "alarm-ticker", "right", { x: 77.6, y: 32, w: 20.4, h: 23 }, "最新告警", undefined, "lib-manual-alarm-ticker"),
      preset("trend", "trend-chart", "bottom", { x: 23.8, y: 66, w: 52.4, h: 16 }, "运行趋势", undefined, "lib-cluster-power-trend"),
    ],
  },
  {
    schemaVersion: SCENE_KIT_SCHEMA,
    id: "plant-room",
    name: "机房监控",
    description: "适合冷热源机房的设备状态、参数和故障外围布局。",
    version: 1,
    supportedVisualTypes: MODEL_VISUAL_TYPES,
    widgets: [
      preset("title", "title", "top", { x: 22, y: 2, w: 56, h: 7 }, "冷热源机房", "PLANT ROOM"),
      preset("summary", "summary-card", "left", { x: 2, y: 12, w: 20.4, h: 18 }, "机房状态", undefined, "lib-plant-summary"),
      preset("devices", "device-list", "left", { x: 2, y: 32, w: 20.4, h: 30 }, "设备列表", undefined, "lib-module-queue"),
      preset("compare", "bar-compare", "right", { x: 77.6, y: 12, w: 20.4, h: 22 }, "设备负荷", undefined, "lib-module-power-bar"),
      preset("alarms", "alarm-ticker", "right", { x: 77.6, y: 36, w: 20.4, h: 23 }, "故障告警", undefined, "lib-manual-alarm-ticker"),
      preset("trend", "trend-chart", "bottom", { x: 23.8, y: 66, w: 52.4, h: 16 }, "温度与流量趋势", undefined, "lib-water-dual-trend"),
    ],
  },
  {
    schemaVersion: SCENE_KIT_SCHEMA,
    id: "equipment-ops",
    name: "设备运维",
    description: "适合围绕选中设备查看实时指标、趋势和操作入口。",
    version: 1,
    supportedVisualTypes: MODEL_VISUAL_TYPES,
    widgets: [
      preset("title", "title", "top", { x: 22, y: 2, w: 56, h: 7 }, "设备运维监控", "EQUIPMENT OPS"),
      preset("selected", "selection-card", "left", { x: 2, y: 12, w: 20.4, h: 22 }, "当前设备"),
      preset("status", "metric-card", "left", { x: 2, y: 36, w: 20.4, h: 18 }, "实时状态", undefined, "lib-hydronic-header-kpi"),
      preset("trend", "trend-chart", "right", { x: 77.6, y: 12, w: 20.4, h: 24 }, "运行趋势", undefined, "lib-cluster-power-trend"),
      preset("alarms", "alarm-ticker", "right", { x: 77.6, y: 38, w: 20.4, h: 22 }, "设备告警", undefined, "lib-manual-alarm-ticker"),
      preset("controls", "control-bar", "bottom", { x: 23.8, y: 66, w: 52.4, h: 12 }, "设备操作", undefined, "lib-modbus-rpc-bar"),
    ],
  },
];

export function listSceneKits(): SceneKit[] {
  return SCENE_KIT_REGISTRY.map((kit) => ({ ...kit, widgets: kit.widgets.map((widget) => ({ ...widget })) }));
}

export function getSceneKit(id: string | undefined | null): SceneKit | undefined {
  const needle = id?.trim();
  if (!needle) return undefined;
  return SCENE_KIT_REGISTRY.find((kit) => kit.id === needle);
}

export function sceneKitSupportsVisual(kit: SceneKit, visualType: SceneVisualType | undefined): boolean {
  return visualType !== "2d" && (!visualType || kit.supportedVisualTypes.includes(visualType));
}

/**
 * 用套件替换外围布局。
 *
 * 套件负责替换外围卡片的位置、类型和卡片模板。中央画面由 SceneDocument 管理，
 * 不会被这里改动。旧卡片模板的接口绑定不能直接复用到新布局，否则模板抽屉和
 * 画面会产生错配，因此这里有意清掉 templateId / interfaceBindings 等旧卡片配置，
 * 由应用层按当前项目空间重新生成或核对。
 */
export function applySceneKit(
  current: SceneWidgetLayout | null | undefined,
  kit: SceneKit,
  context?: SceneKitApplyContext,
): SceneWidgetLayout {
  const widgets = kit.widgets
    .map((item, index) => {
      const id = `${kit.id}:${item.id}`;
      const previous = current?.widgets.find((widget) => widget.id === id);
      const scope = scopeForKitWidget(item, context) ?? previous?.scope;
      return parseSceneWidget({
        ...item,
        id,
        ...(scope ? { scope } : {}),
      }, index);
    })
    .filter((item): item is SceneWidget => Boolean(item));
  const next: SceneWidgetLayout = {
    ...EMPTY_WIDGET_LAYOUT,
    kitId: kit.id,
    kitVersion: kit.version,
    widgets,
  };
  if (current?.glassOpacity != null) next.glassOpacity = current.glassOpacity;
  if (current?.dataSources !== undefined) next.dataSources = current.dataSources;
  if (current?.spatialMappings !== undefined) next.spatialMappings = current.spatialMappings;
  return next;
}

/** 给已存在的套件布局补齐当前场景范围，保留用户已经调整的卡片和槽位。 */
export function bindSceneKitScopes(
  layout: SceneWidgetLayout,
  kit: SceneKit,
  context?: SceneKitApplyContext,
): SceneWidgetLayout {
  if (!context || layout.kitId !== kit.id) return layout;
  const presets = new Map(kit.widgets.map((item) => [`${kit.id}:${item.id}`, item]));
  let changed = false;
  const widgets = layout.widgets.map((widget) => {
    if (widget.scope) return widget;
    const preset = presets.get(widget.id);
    const scope = preset ? scopeForKitWidget(preset, context) : undefined;
    if (!scope) return widget;
    changed = true;
    return { ...widget, scope };
  });
  return changed ? { ...layout, widgets } : layout;
}

function scopeForKitWidget(item: SceneKitWidgetPreset, context?: SceneKitApplyContext): SceneWidgetScope | undefined {
  if (!item.scopeKind || !context) return undefined;
  if (item.scopeKind === "site" && context.scopeDimension === "logical" && context.logicalGroupId) {
    return {
      kind: "logical",
      logicalGroupId: context.logicalGroupId,
      logicalGroupName: context.logicalGroupName,
      logicalGroupPath: context.logicalGroupPath,
      siteId: context.siteId,
      siteName: context.siteName,
      topologyId: context.topologyId,
      topologyName: context.topologyName,
    };
  }
  if (item.scopeKind === "site" && context.scopeDimension === "physical" && context.locationId) {
    return {
      kind: "location",
      locationId: context.locationId,
      ...(context.locationName ? { locationName: context.locationName } : {}),
      ...(context.locationPath ? { locationPath: context.locationPath } : {}),
      ...(context.topologyId ? { topologyId: context.topologyId } : {}),
      ...(context.topologyName ? { topologyName: context.topologyName } : {}),
      ...(context.siteId ? { siteId: context.siteId } : {}),
      ...(context.siteName ? { siteName: context.siteName } : {}),
    };
  }
  if (item.scopeKind === "site" && context.siteId) {
    return { kind: "site", siteId: context.siteId, ...(context.siteName ? { siteName: context.siteName } : {}) };
  }
  if (item.scopeKind === "topology" && context.topologyId) {
    return {
      kind: "topology",
      topologyId: context.topologyId,
      ...(context.topologyName ? { topologyName: context.topologyName } : {}),
      ...(context.siteId ? { siteId: context.siteId } : {}),
      ...(context.siteName ? { siteName: context.siteName } : {}),
    };
  }
  if (item.scopeKind === "location" && context.locationId) {
    return {
      kind: "location",
      locationId: context.locationId,
      ...(context.locationName ? { locationName: context.locationName } : {}),
      ...(context.locationPath ? { locationPath: context.locationPath } : {}),
      ...(context.topologyId ? { topologyId: context.topologyId } : {}),
      ...(context.topologyName ? { topologyName: context.topologyName } : {}),
      ...(context.siteId ? { siteId: context.siteId } : {}),
      ...(context.siteName ? { siteName: context.siteName } : {}),
    };
  }
  if (item.scopeKind === "logical" && context.logicalGroupId) {
    return {
      kind: "logical",
      logicalGroupId: context.logicalGroupId,
      logicalGroupName: context.logicalGroupName,
      logicalGroupPath: context.logicalGroupPath,
      siteId: context.siteId,
      siteName: context.siteName,
      topologyId: context.topologyId,
      topologyName: context.topologyName,
    };
  }
  return undefined;
}
