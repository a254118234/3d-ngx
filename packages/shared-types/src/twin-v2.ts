/**
 * 五院双场景大屏 v2 统一声明式绑定契约、分级新鲜度字典、水力拓扑关系与暖通 EMC 智控驾驶舱类型定义。
 *
 * 对应《五院可视化大屏-开发计划方案-v2.md》WP0.1 / WP0.2 / WP3 / WP4 及《09-暖通EMC智控平台底座与降电费开发指南》。
 */

import type { SceneCameraView } from "./scene";

export const TWIN_BINDING_SCHEMA_V2 = "tb-twin-binding/2.0" as const;

/** 服务端 `/api/energy/topologies/{id}/scene-meta` 冻结契约版本号 */
export const TWIN_SCENE_BINDING_API_VERSION = "2.0.0" as const;

/** 暖通水力与供电拓扑五类有向边关系契约 */
export type HydronicRelationType =
  | "Contains"
  | "ChilledLoop"
  | "CondenserLoop"
  | "Actuates"
  | "PoweredBy";

/** 场站四态控制权状态机（加上独立 E_STOP 硬急停覆写） */
export type SiteControlAuthorityMode = "MONITOR_ONLY" | "SHADOW" | "ADVISORY" | "AUTO";

/** 2D/3D 省电诊断叠加图层枚举 */
export type DiagnosticOverlayLayer =
  | "none"
  | "cop_heatmap"
  | "low_delta_t"
  | "bypass_valve_leak";

export type MetricCategory = "count" | "instant" | "cumulative" | "event" | "derived";

export type MetricFreshnessTier = "realtime" | "sensor" | "metering";

export type MetricFreshnessState = "FRESH" | "STALE" | "UNCONNECTED" | "UNMETERED";

export interface MetricDictionaryEntry {
  /** 指标唯一编码，如 energy.elec.kwh / power.inlet.kw / count.running */
  code: string;
  /** 界面展示短名称（遵循中文极简规范） */
  name: string;
  /** 法定计量单位，如 kW·h / kW / ℃ / 台 / % */
  unit: string;
  /** 统计分类 */
  category: MetricCategory;
  /** 空间/时间聚合方式 */
  agg: "sum" | "avg" | "max" | "min" | "count" | "latest";
  /** 新鲜度分档：实时工况 90s / 常规传感 600s / 表计与整点汇总 3600s */
  freshnessTier: MetricFreshnessTier;
  /** 超期判陈旧阈值（秒），严禁全局写死 300s */
  staleThresholdSec: number;
  /** 权威数据源通道 */
  dataSource: "comprehensive" | "scope-summary" | "ws-telemetry" | "alarms";
  /** 对应设备测点标准字段（单机/瞬时类必填） */
  telemetryKey?: string;
  /** 五院首期现状是否具备计量/采集条件 */
  computableInSx5h: "computable" | "campus_only" | "unmetered" | "pending_gateway";
  /** 口径说明（供领导/值班点击 KPI 查看「怎么算的」） */
  caliberNote: string;
}

export interface MetricsDictionaryDocument {
  schemaVersion: "metrics-dict/2.0";
  updatedAt: string;
  entries: MetricDictionaryEntry[];
}

export type AliasFilterKind = "singleEntity" | "entityList" | "deviceType" | "assetSubtree";

export interface SemanticAliasFilter {
  kind: AliasFilterKind;
  entityType: "DEVICE" | "ASSET";
  /** 实例态才有具体 UUID；导出为母本模板时自动剥离 */
  entityId?: string;
  entityIds?: string[];
  deviceType?: string;
  roleKey?: string;
  namePattern?: string;
}

export interface SemanticEntityAlias {
  /** 稳定语义槽位键（模板内保留，如 campus_main_meter / chiller_01），禁止用随机实例 UUID 当键 */
  aliasKey: string;
  /** 中文短标签 */
  label: string;
  /** 期望命中的实体基数：single=唯一单台，multiple=设备群集合 */
  expectedCardinality: "single" | "multiple";
  filter: SemanticAliasFilter;
}

export type AliasResolutionState = "ZERO" | "ONE" | "MANY";

export interface AliasResolutionResult {
  aliasKey: string;
  state: AliasResolutionState;
  /** 是否与 expectedCardinality 冲突（例如期望 single 却命中多台，或命中 0 台） */
  ok: boolean;
  matchedIds: string[];
  /** 失败或冲突时的中文可视化诊断提示 */
  diagnosticText: string;
}

/**
 * 受控启停动作（D5：首期仅放行 START / STOP，关闭手填 RPC method 入口）。
 */
export interface ControlledSwitchActionSpec {
  kind: "controlled_switch";
  /** 引用语义槽位键，不直写设备 UUID */
  aliasKey: string;
  allowedOperations: Array<"START" | "STOP">;
  requireConfirm: boolean;
  /** 期望物理联锁过渡窗口（秒），如主机 60s、水泵 20s */
  transitionWindowSec: number;
}

export type ControlledSwitchReceiptState =
  | "accepted"
  | "transitioning"
  | "confirmed"
  | "timeout_unchanged"
  | "unverifiable"
  | "rejected"
  | "rejected_fault"
  | "simulated"
  | "planned_offline";

export interface ControlledSwitchReceipt {
  commandId: string;
  deviceId: string;
  targetState: "START" | "STOP";
  state: ControlledSwitchReceiptState;
  issuedAtMs: number;
  checkedAtMs: number;
  transitionWindowSec: number;
  /** 中文明确判据说明，禁止笼统写「已下发」 */
  message: string;
  blockReason?: string;
}

export interface TwinElementBindingV2 {
  /** 图元 ID / 3D 构件名 / 碰撞盒 ID */
  targetId: string;
  targetKind: "meshNode" | "hitVolume" | "hmiSymbol" | "widgetSlot";
  /** 必须指向语义别名槽位 */
  aliasKey: string;
  /** 可选水力/控制/供电拓扑关系类型（默认 Contains） */
  relationType?: HydronicRelationType;
  /** 平台枚举或指标字典中的标准键，禁止自由手填未登记字符串 */
  dataKeys: string[];
  action?: ControlledSwitchActionSpec;
  jumpTarget?: {
    screenKind: "2d" | "3d";
    /** 实例态目标大屏 ID；导出模板时剥离 UUID 保留 targetRole */
    targetScreenId?: string;
    targetRole?: string;
    label: string;
  };
}

export interface TwinBindingDocumentV2 {
  schemaVersion: typeof TWIN_BINDING_SCHEMA_V2;
  aliases: Record<string, SemanticEntityAlias>;
  bindings: TwinElementBindingV2[];
}

export type ViewProfilePresetId = "leader" | "duty";

export interface ViewProfileConfig {
  id: ViewProfilePresetId;
  /** 极简中文名：领导视图 / 值班视图 */
  label: string;
  /** 领导视图强制 true，服务端同步拦截控制下发 */
  readonly: boolean;
  /** 主数据刷新周期（秒）：领导 60s，值班 5s */
  refreshIntervalSec: number;
  /** 顶部/侧栏核心指标编码集合（全部引用 metrics.dictionary.json） */
  kpiMetricCodes: string[];
  /** 是否展示单机设备清单（D3：领导视图不放完整设备列表） */
  showDeviceList: boolean;
  /** 是否挂载受控启停控制条（D5：仅值班视图开启） */
  showControlBar: boolean;
  /** 下钻最深粒度 */
  maxDrillLevel: "group_topn" | "single_device";
  /** 协同联动的 2D 工艺组态大屏 ID（机房 3D ↔ 2D 流程图一键切换） */
  linkedHmiScreenId?: string;
  /** 默认相机视角（统一存服务端 twin-state，脱离本地 IndexedDB） */
  cameraView?: SceneCameraView;
}

/* ==================== 暖通 EMC 智控驾驶舱共享契约 ==================== */

export interface SiteControlModeSnapshot {
  siteId: string;
  mode: SiteControlAuthorityMode;
  estopActive: boolean;
  heartbeatAgeSec: number | null;
  autoDegraded: boolean;
  updatedAtMs: number;
  updatedBy?: string;
  reason?: string;
}

export interface ShadowPrescriptionCard {
  id: string;
  siteId: string;
  tsBucketMs: number;
  baselineKw: number;
  recommendedKw: number;
  deltaSavingKw: number;
  tariffPriceCnyPerKwh: number;
  estSavingYuan15m: number;
  actionCode: string;
  actionSummary: string;
  dataConfidence: "VERIFIED_TELEMETRY" | "SOFT_METER_CHECKED" | "INSUFFICIENT_TELEMETRY";
}

export interface ShadowLedgerSummary {
  siteId: string;
  windowHours: number;
  sampleCount: number;
  totalEstSavingKwh: number;
  totalEstSavingYuan: number;
  avgConfidencePct: number;
  latestCards: ShadowPrescriptionCard[];
}

export interface DemandWindowForecast {
  siteId: string;
  contractDemandKw: number;
  demandAlertThresholdKw: number;
  currentWindowAvgKw: number;
  projected15mDemandKw: number;
  headroomKw: number;
  overrunRisk: boolean;
  shedStage: "NORMAL" | "STAGE_1_TRIM" | "STAGE_2_UNLOAD" | "STAGE_3_HARD_CAP";
  recommendedAction: string;
}

export interface Feature15mHealthAudit {
  siteId: string;
  windowHours: number;
  expectedBuckets: number;
  actualBuckets: number;
  completenessPct: number;
  meterImbalancePct: number | null;
  meterBalanced: boolean;
  frozenSensorCount: number;
  outOfBoundsCount: number;
  thermalDriftCount: number;
  healthyForClosedLoop: boolean;
  summaryNote: string;
}
