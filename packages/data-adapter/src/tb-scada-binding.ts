/**
 * ThingsBoard 4.4 标准 SCADA / Widget 实体别名与测点行为绑定契约（2D 工艺组态 & 3D 数字孪生共用）。
 *
 * 严格对齐 `iot-rule-engine/ui-ngx` 原生模型：
 *   - `alias.models.ts`：`EntityAlias` + `AliasFilterType`（singleEntity / entityList / relationsQuery / deviceType）
 *   - `widget.models.ts`：`TargetDevice`（type: 'device' | 'entity', deviceId, entityAliasId）+ `DataKey`
 *   - `action-widget-settings.models.ts`：`GetValueAction` / `GetValueSettings` / `SetValueAction` / `SetValueSettings`
 *   - `scada-symbol.models.ts`：`ScadaSymbolBehavior`（state / warning / critical / controlAction）
 *
 * 设计目标：
 *   1) 避免自造私有绑定轮子：2D 图元与 3D 节点统一通过 `TargetDevice`（直指设备或引用 `EntityAlias`）+ `DataKey[]` + `Behavior` 取数与控车；
 *   2) 模板可迁移：换场站或换硬件 UUID 时，只需改顶层 `entityAliases`，无需逐个修改画布图元；
 *   3) 零侵入工程线格式：2D 侧持久化在 `hmi_project` 资产的 `SERVER_SCOPE` 属性 `hmiBindings`，不污染 `hmiProject` 导出 JSON。
 */

import type {
  ActionMapping,
  AttributeScope,
  DeviceBinding,
  SceneDataSource,
  TelemetryMapping,
} from "@idt/shared-types";

export type TbEntityType = "DEVICE" | "ASSET" | "CUSTOMER" | "TENANT";

export type TbAliasFilterType =
  | "singleEntity"
  | "entityList"
  | "relationsQuery"
  | "deviceType";

export interface TbEntityRef {
  entityType: TbEntityType;
  id: string;
}

export interface TbRelationFilter {
  relationType?: string;
  entityTypes?: TbEntityType[];
}

export interface TbEntityAliasFilter {
  type: TbAliasFilterType;
  resolveMultiple?: boolean;
  /** type === 'singleEntity' */
  singleEntity?: TbEntityRef;
  /** type === 'entityList' */
  entityType?: TbEntityType;
  entityList?: string[];
  /** type === 'relationsQuery' */
  rootEntity?: TbEntityRef;
  direction?: "FROM" | "TO";
  maxLevel?: number;
  filters?: TbRelationFilter[];
  /** type === 'deviceType' */
  deviceTypes?: string[];
  deviceNameFilter?: string;
}

export interface TbEntityAlias {
  id: string;
  alias: string;
  filter: TbEntityAliasFilter;
  description?: string;
}

/** 对齐 ThingsBoard `TargetDevice` (`widget.models.ts:478`) */
export type TbTargetDeviceType = "device" | "entity";

export interface TbTargetDevice {
  type: TbTargetDeviceType;
  /** type === 'device' 时直接绑定设备 UUID */
  deviceId?: string;
  /** type === 'entity' 时引用顶层 EntityAlias ID */
  entityAliasId?: string;
  /** 缓存展示名称（离线/未解析时回显，不参与运行时寻址） */
  label?: string;
}

/** 对齐 ThingsBoard `DataKeyType` & `DataKey` */
export type TbDataKeyType = "timeseries" | "attribute" | "alarm" | "entityField";

export type TbAggregationType = "NONE" | "AVG" | "SUM" | "MIN" | "MAX" | "COUNT";

export interface TbValueThresholdRule {
  operator: "gte" | "gt" | "lte" | "lt" | "eq" | "ne";
  value: string | number;
  color: string;
  blink?: boolean;
  badgeText?: string;
}

export interface TbDataKey {
  /** 标准点位 key（如 water_out_temp / power_total / rated_cooling_capacity） */
  name: string;
  type: TbDataKeyType;
  label: string;
  /** 可选单槽位独立实体别名 ID（未设置时默认继承图元 targetDevice） */
  entityAliasId?: string;
  units?: string;
  decimals?: number;
  color?: string;
  scope?: AttributeScope;
  aggregationType?: TbAggregationType;
  /** 动态文本前缀（如 "供水温度："） */
  prefix?: string;
  /** 动态文本后缀 */
  suffix?: string;
  /** 离散枚举文本映射（如 {"0":"停机","1":"运行","2":"故障"}） */
  valueMap?: Record<string, string>;
  /** 阈值变色/闪烁规则 */
  thresholds?: TbValueThresholdRule[];
}

/** 对齐 ThingsBoard `GetValueAction` (`action-widget-settings.models.ts`) */
export type TbGetValueAction =
  | "DO_NOTHING"
  | "GET_TIME_SERIES"
  | "GET_ATTRIBUTE"
  | "GET_ALARM_STATUS"
  | "EXECUTE_RPC";

export interface TbGetValueSettings {
  action: TbGetValueAction;
  defaultValue?: string | number | boolean;
  getTimeSeries?: { key: string };
  getAttribute?: { key: string; scope?: AttributeScope | null };
  executeRpc?: { method: string; requestTimeout?: number };
  /** 匹配为激活/告警态的目标值或比较规则（缺省按开利/标准工业枚举自动判定） */
  compareValue?: string | number | boolean;
  operator?: "eq" | "ne" | "gt" | "gte" | "lt" | "lte";
}

/** 对齐 ThingsBoard `SetValueAction` (`action-widget-settings.models.ts`) */
export type TbSetValueAction = "EXECUTE_RPC" | "SET_ATTRIBUTE" | "ADD_TIME_SERIES";

export interface TbSetValueSettings {
  action: TbSetValueAction;
  actionLabel?: string;
  executeRpc?: {
    method: string;
    requestTimeout?: number;
    params?: Record<string, unknown>;
  };
  setAttribute?: {
    key: string;
    scope: "SERVER_SCOPE" | "SHARED_SCOPE";
    value?: unknown;
  };
  putTimeSeries?: {
    key: string;
    value?: unknown;
  };
}

/** 对齐 ThingsBoard SCADA Symbol 的 Behavior 四要素 */
export interface TbScadaBehaviorConfig {
  /** 运行状态来源（如 GET_TIME_SERIES sys_run_state） */
  runningState?: TbGetValueSettings;
  /** 警告状态来源（如 GET_TIME_SERIES sys_fault_level == 1） */
  warningState?: TbGetValueSettings;
  /** 严重故障状态来源（如 GET_TIME_SERIES sys_fault_level >= 2 或 alarm_code） */
  criticalState?: TbGetValueSettings;
  /** 控制下发动作（如 EXECUTE_RPC setSystemPower / resetAlarm） */
  controlAction?: TbSetValueSettings;
}

export type TbElementDisplayMode =
  | "auto"
  | "hud_card"
  | "replace_text"
  | "value_badge"
  | "pipe_flow"
  | "status_only";

export interface TbVisibilityRule {
  /** "show_when": 仅当满足条件时显示（如故障警示牌平时隐藏）；"hide_when": 满足条件时隐藏 */
  mode: "show_when" | "hide_when";
  /** 判定的遥测/属性/告警统计键（如 active_alarm_count / sys_run_state / sys_mode） */
  key: string;
  sourceType?: "timeseries" | "attribute" | "alarm";
  operator: "eq" | "ne" | "gt" | "gte" | "lt" | "lte";
  value: string | number | boolean;
}

export interface TbElementStyleBinding {
  displayMode?: TbElementDisplayMode;
  badgePosition?: "top" | "bottom" | "inside" | "right" | "hidden";
  fontSize?: number;
  accentColor?: string;
  blinkOnAlarm?: boolean;
  stopFlowWhenIdle?: boolean;
  hideWhenIdle?: boolean;
  /** 标记免绑/忽略：静态或无需绑数的图元移出 Tab 待绑流水线与待绑计数 */
  ignoreUnbound?: boolean;
  /** 元素条件显隐规则（运行态按条件显示/隐藏，编辑绑定态半透明防丢失） */
  visibilityRule?: TbVisibilityRule;
}

export type TbElementActionType =
  | "NONE"
  | "OPEN_DEVICE_DRAWER"
  | "EXECUTE_RPC"
  | "WRITE_ATTRIBUTE"
  | "NAVIGATE_SCREEN"
  | "OPEN_URL";

export interface TbElementInteraction {
  type: TbElementActionType;
  /** 可选独立动作目标别名（未填时默认复用元素数据区的 targetDevice） */
  targetDevice?: TbTargetDevice;
  /** EXECUTE_RPC 配置 */
  rpcMethod?: string;
  paramMode?: "fixed" | "toggle" | "prompt_input";
  rpcParamsJson?: string;
  toggleKey?: string;
  promptLabel?: string;
  promptUnit?: string;
  promptMin?: number;
  promptMax?: number;
  promptStep?: number;
  defaultValue?: string | number;
  /** WRITE_ATTRIBUTE 配置 */
  attributeScope?: "SERVER_SCOPE" | "SHARED_SCOPE";
  attributeKey?: string;
  attributeValue?: string;
  /** NAVIGATE_SCREEN 配置（支持 2D ↔ 3D 跨形态跳转） */
  targetScreenId?: string;
  targetScreenKind?: "2d" | "3d";
  targetScreenTitle?: string;
  openInNewTab?: boolean;
  /** OPEN_URL 配置 */
  url?: string;
  openUrlMode?: "modal" | "new_tab";
  /** 防误触二次确认提示语（留空则直接执行） */
  confirmText?: string;
}

export interface TbScadaSymbolBinding {
  targetDevice: TbTargetDevice;
  dataKeys: TbDataKey[];
  behavior?: TbScadaBehaviorConfig;
  styleConfig?: TbElementStyleBinding;
  interactions?: {
    onClick?: TbElementInteraction;
    onDoubleClick?: TbElementInteraction;
  };
}

export interface TbHmiBindingDocument {
  schemaVersion: "tb-scada/1.0";
  entityAliases: Record<string, TbEntityAlias>;
  symbolBindings: Record<string, TbScadaSymbolBinding>;
}

export const EMPTY_TB_HMI_BINDING_DOC: TbHmiBindingDocument = {
  schemaVersion: "tb-scada/1.0",
  entityAliases: {},
  symbolBindings: {},
};

export interface CandidatePlatformEntity {
  id: string;
  entityType: TbEntityType;
  name: string;
  label?: string;
  type?: string;
}

export function isTargetDeviceValid(target?: TbTargetDevice | null): boolean {
  if (!target || !target.type) return false;
  if (target.type === "device") return Boolean(target.deviceId?.trim());
  if (target.type === "entity") return Boolean(target.entityAliasId?.trim());
  return false;
}

function extractIndexToken(text: string): string | null {
  const m = text.match(/(\d+)\s*#|#\s*(\d+)|第?\s*(\d+)\s*[台号]/);
  const raw = m?.[1] || m?.[2] || m?.[3];
  return raw ? String(Number(raw)) : null;
}

const FAMILY_KEYWORDS: ReadonlyArray<readonly string[]> = [
  ["磁悬浮", "离心式冷水"],
  ["锅炉"],
  ["模块机", "热泵", "冷热源", "风冷冷水"],
  ["冷冻水泵", "循环水泵", "立式循环", "管道离心泵", "水泵"],
  ["群控主站", "水力联锁", "水处理联锁", "联锁柜", "控制柜", "plc"],
  ["总进线电表", "总电表", "电能表", "电表"],
  ["气象站", "室外气象", "温湿度", "环境"],
];

function matchCandidateByAliasSemantics(
  aliasText: string,
  nameHint: string | undefined,
  pool: CandidatePlatformEntity[],
): CandidatePlatformEntity | null {
  if (pool.length === 0) return null;
  const cleanAlias = aliasText.trim().toLowerCase();
  if (!cleanAlias) return null;

  const exact = pool.find((c) => {
    const n = c.name.trim().toLowerCase();
    const l = (c.label ?? "").trim().toLowerCase();
    return n === cleanAlias || l === cleanAlias;
  });
  if (exact) return exact;

  const idxToken = extractIndexToken(`${nameHint ?? ""} ${aliasText}`);
  const matchedFamily = FAMILY_KEYWORDS.find((kws) =>
    kws.some((kw) => cleanAlias.includes(kw)),
  );

  const familyPool = matchedFamily
    ? pool.filter((c) => {
        const hay = `${c.name} ${c.label ?? ""} ${c.type ?? ""}`.toLowerCase();
        return matchedFamily.some((kw) => hay.includes(kw));
      })
    : pool;

  if (idxToken) {
    const byIdx = familyPool.find((c) => extractIndexToken(`${c.name} ${c.label ?? ""}`) === idxToken);
    if (byIdx) return byIdx;
  }

  if (matchedFamily && !idxToken && familyPool.length > 0) {
    const subHit = familyPool.find((c) => {
      const hay = `${c.name} ${c.label ?? ""}`.toLowerCase();
      return (
        (cleanAlias.includes("群控") && hay.includes("群控")) ||
        (cleanAlias.includes("联锁") && hay.includes("联锁")) ||
        (cleanAlias.includes("总") && hay.includes("总")) ||
        (cleanAlias.includes("气象") && hay.includes("气象"))
      );
    });
    return subHit ?? familyPool[0] ?? null;
  }

  return null;
}

/**
 * 为单实体槽位别名解析当前场站候选列表中的具体设备/资产（支持种子语义 ID 与云端真实 UUID 自动对齐回显）。
 */
export function matchConcreteEntityForAlias(
  alias: TbEntityAlias | undefined,
  candidates: CandidatePlatformEntity[],
): CandidatePlatformEntity | null {
  if (!alias?.filter || candidates.length === 0) return null;
  const f = alias.filter;
  if (f.type === "singleEntity") {
    const ref = f.singleEntity;
    const targetType = ref?.entityType ?? "DEVICE";
    if (ref?.id) {
      const direct = candidates.find((c) => c.id === ref.id);
      if (direct) return direct;
    }
    const pool = candidates.filter((c) => c.entityType === targetType);
    return matchCandidateByAliasSemantics(alias.alias, f.deviceNameFilter, pool);
  }
  if (f.type === "deviceType" && f.resolveMultiple === false) {
    const pool = candidates.filter((c) => c.entityType === "DEVICE");
    const byRule = resolveTbEntityAlias(alias, candidates);
    if (byRule[0]) return byRule[0];
    return matchCandidateByAliasSemantics(alias.alias, f.deviceNameFilter, pool);
  }
  return null;
}

/** 解析 ThingsBoard EntityAlias 为匹配的平台实体列表 */
export function resolveTbEntityAlias(
  alias: TbEntityAlias | undefined,
  candidates: CandidatePlatformEntity[],
): CandidatePlatformEntity[] {
  if (!alias?.filter) return [];
  const f = alias.filter;
  switch (f.type) {
    case "singleEntity": {
      const ref = f.singleEntity;
      if (!ref?.id) return [];
      const hit = matchConcreteEntityForAlias(alias, candidates);
      if (hit) return [hit];
      if (candidates.length === 0) {
        return [{ id: ref.id, entityType: ref.entityType, name: alias.alias, label: alias.alias }];
      }
      return [];
    }
    case "entityList": {
      const ids = new Set(f.entityList ?? []);
      const hits = candidates.filter((c) => ids.has(c.id));
      if (hits.length > 0) return hits;
      if (candidates.length === 0) {
        return (f.entityList ?? []).map((id) => ({
          id,
          entityType: f.entityType ?? "DEVICE",
          name: id,
        }));
      }
      return [];
    }
    case "deviceType": {
      const types = new Set((f.deviceTypes ?? []).map((t) => t.toLowerCase()));
      const kw = (f.deviceNameFilter ?? "").trim().toLowerCase();
      const directHits = candidates.filter((c) => {
        if (c.entityType !== "DEVICE") return false;
        if (
          types.size > 0 &&
          !Array.from(types).some((t) => `${c.type ?? ""} ${c.name} ${c.label ?? ""}`.toLowerCase().includes(t))
        ) {
          return false;
        }
        if (kw && !`${c.name} ${c.label ?? ""}`.toLowerCase().includes(kw)) return false;
        return true;
      });
      if (directHits.length > 0) {
        return f.resolveMultiple === false ? [directHits[0]!] : directHits;
      }
      if (f.resolveMultiple === false && candidates.length > 0) {
        const fallback = matchCandidateByAliasSemantics(
          alias.alias,
          f.deviceNameFilter,
          candidates.filter((c) => c.entityType === "DEVICE"),
        );
        return fallback ? [fallback] : [];
      }
      return [];
    }
    case "relationsQuery": {
      const allowedTypes = new Set(
        (f.filters ?? []).flatMap((flt) => flt.entityTypes ?? []),
      );
      return candidates.filter(
        (c) => allowedTypes.size === 0 || allowedTypes.has(c.entityType),
      );
    }
    default:
      return [];
  }
}

/** 解析图元的 TargetDevice → 唯一主实体（Device 或 Asset） */
export function resolveTbTargetEntity(
  target: TbTargetDevice | undefined,
  aliases: Record<string, TbEntityAlias>,
  candidates: CandidatePlatformEntity[] = [],
): CandidatePlatformEntity | null {
  if (!isTargetDeviceValid(target) || !target) return null;
  if (target.type === "device" && target.deviceId) {
    const id = target.deviceId.trim();
    const hit = candidates.find((c) => c.id === id);
    return (
      hit ?? {
        id,
        entityType: "DEVICE",
        name: target.label || id,
        ...(target.label ? { label: target.label } : {}),
      }
    );
  }
  if (target.type === "entity" && target.entityAliasId) {
    const alias = aliases[target.entityAliasId];
    const resolved = resolveTbEntityAlias(alias, candidates);
    return resolved[0] ?? null;
  }
  return null;
}

/** 校验并归一化从平台读取的 `hmiBindings` 文档（兼容 tb-scada/1.0、tb-scada/2.0 与早期扁平结构自动升级） */
export function parseTbHmiBindingDocument(raw: unknown): TbHmiBindingDocument {
  if (!raw || typeof raw !== "object") {
    return { schemaVersion: "tb-scada/1.0", entityAliases: {}, symbolBindings: {} };
  }
  const obj = raw as Record<string, unknown>;
  if (
    (typeof obj.schemaVersion === "string" && obj.schemaVersion.startsWith("tb-scada/")) ||
    ("entityAliases" in obj && typeof obj.entityAliases === "object") ||
    ("symbolBindings" in obj && typeof obj.symbolBindings === "object")
  ) {
    const entityAliases =
      obj.entityAliases && typeof obj.entityAliases === "object"
        ? (obj.entityAliases as Record<string, TbEntityAlias>)
        : {};
    const rawSymbols =
      obj.symbolBindings && typeof obj.symbolBindings === "object"
        ? (obj.symbolBindings as Record<string, unknown>)
        : {};
    const symbolBindings: Record<string, TbScadaSymbolBinding> = {};
    for (const [key, value] of Object.entries(rawSymbols)) {
      if (!value || typeof value !== "object") continue;
      const rec = value as Record<string, unknown>;
      const td =
        rec.targetDevice && typeof rec.targetDevice === "object"
          ? (rec.targetDevice as TbScadaSymbolBinding["targetDevice"])
          : ({ type: "entity", entityAliasId: "" } as TbScadaSymbolBinding["targetDevice"]);
      const dataKeys = Array.isArray(rec.dataKeys) ? (rec.dataKeys as TbDataKey[]) : [];
      symbolBindings[key] = {
        ...(rec as unknown as TbScadaSymbolBinding),
        targetDevice: td,
        dataKeys,
      };
    }
    return { schemaVersion: "tb-scada/1.0", entityAliases, symbolBindings };
  }

  // 兼容扁平 objectId -> { deviceId, deviceName, telemetryKey, ... } 自动迁移为 TB 标准结构
  const symbolBindings: Record<string, TbScadaSymbolBinding> = {};
  for (const [objectId, item] of Object.entries(obj)) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const deviceId = typeof rec.deviceId === "string" ? rec.deviceId.trim() : "";
    if (!deviceId) continue;
    const dataKeys: TbDataKey[] = [];
    if (typeof rec.telemetryKey === "string" && rec.telemetryKey) {
      dataKeys.push({
        name: rec.telemetryKey,
        type: "timeseries",
        label: typeof rec.label === "string" ? rec.label : rec.telemetryKey,
        ...(typeof rec.unit === "string" && rec.unit ? { units: rec.unit } : {}),
        decimals: 1,
      });
    }
    if (typeof rec.secondaryKey === "string" && rec.secondaryKey) {
      dataKeys.push({
        name: rec.secondaryKey,
        type: "timeseries",
        label: typeof rec.secondaryLabel === "string" ? rec.secondaryLabel : rec.secondaryKey,
        ...(typeof rec.secondaryUnit === "string" && rec.secondaryUnit
          ? { units: rec.secondaryUnit }
          : {}),
        decimals: 1,
      });
    }
    const statusKey =
      typeof rec.statusKey === "string" && rec.statusKey ? rec.statusKey : "sys_run_state";
    symbolBindings[objectId] = {
      targetDevice: {
        type: "device",
        deviceId,
        ...(typeof rec.deviceName === "string" ? { label: rec.deviceName } : {}),
      },
      dataKeys,
      behavior: {
        runningState: { action: "GET_TIME_SERIES", getTimeSeries: { key: statusKey } },
        warningState: {
          action: "GET_TIME_SERIES",
          getTimeSeries: { key: "sys_fault_level" },
          operator: "eq",
          compareValue: 1,
        },
        criticalState: {
          action: "GET_TIME_SERIES",
          getTimeSeries: { key: "sys_fault_level" },
          operator: "gte",
          compareValue: 2,
        },
      },
    };
  }
  return { schemaVersion: "tb-scada/1.0", entityAliases: {}, symbolBindings };
}

/** 3D `SceneDataSource` ↔ ThingsBoard `TbEntityAlias` 双向无损桥接 */
export function sceneDataSourceToTbAlias(ds: SceneDataSource): TbEntityAlias {
  if (ds.kind === "device" && ds.deviceId) {
    return {
      id: ds.id,
      alias: ds.name,
      ...(ds.note ? { description: ds.note } : {}),
      filter: {
        type: "singleEntity",
        resolveMultiple: false,
        singleEntity: { entityType: "DEVICE", id: ds.deviceId },
      },
    };
  }
  if (ds.kind === "asset" && ds.assetId) {
    return {
      id: ds.id,
      alias: ds.name,
      ...(ds.note ? { description: ds.note } : {}),
      filter: {
        type: "singleEntity",
        resolveMultiple: false,
        singleEntity: { entityType: "ASSET", id: ds.assetId },
      },
    };
  }
  const rootId = ds.scope?.topologyId || ds.scope?.siteId || "";
  return {
    id: ds.id,
    alias: ds.name,
    ...(ds.note ? { description: ds.note } : {}),
    filter: {
      type: "relationsQuery",
      resolveMultiple: true,
      rootEntity: { entityType: "ASSET", id: rootId },
      direction: "FROM",
      maxLevel: 3,
      filters: [{ relationType: "Contains", entityTypes: ["DEVICE"] }],
    },
  };
}

/** 3D `DeviceBinding` ↔ ThingsBoard `TbScadaSymbolBinding` 转换桥接 */
export function deviceBindingToTbScada(binding: DeviceBinding): TbScadaSymbolBinding {
  const targetId = binding.target?.entityId || binding.deviceId || "";
  const isAsset = binding.target?.entityType === "ASSET";
  const dataKeys: TbDataKey[] =
    binding.points && binding.points.length > 0
      ? binding.points
          .filter((p) => p.source !== "derived")
          .map((p) => ({
            name: p.key,
            type: p.source === "attribute" ? "attribute" : "timeseries",
            label: p.slot,
            ...(p.unit ? { units: p.unit } : {}),
            ...(p.scope ? { scope: p.scope } : {}),
            decimals: 1,
          }))
      : binding.telemetryMappings.map((m) => ({
          name: m.telemetryKey,
          type: isAsset ? "attribute" : "timeseries",
          label: m.label || m.field,
          ...(m.unit ? { units: m.unit } : {}),
          decimals: 1,
        }));

  const stateKey = binding.statusMapping?.telemetryKey || "sys_run_state";
  const rpcAction = binding.actionMappings.find((a) => a.commandId);
  return {
    targetDevice: {
      type: "device",
      deviceId: targetId,
      label: binding.deviceName,
    },
    dataKeys,
    behavior: {
      runningState: {
        action: isAsset ? "DO_NOTHING" : "GET_TIME_SERIES",
        ...(isAsset ? {} : { getTimeSeries: { key: stateKey } }),
      },
      ...(rpcAction?.commandId
        ? {
            controlAction: {
              action: "EXECUTE_RPC",
              actionLabel: rpcAction.label,
              executeRpc: {
                method: rpcAction.commandId,
                ...(rpcAction.commandParams ? { params: rpcAction.commandParams } : {}),
              },
            },
          }
        : {}),
    },
  };
}

export function tbScadaToDeviceBinding(
  id: string,
  sceneEntityId: string,
  scada: TbScadaSymbolBinding,
  aliases: Record<string, TbEntityAlias>,
  candidates: CandidatePlatformEntity[] = [],
  defaultActions: ActionMapping[] = [],
): DeviceBinding | null {
  const resolved = resolveTbTargetEntity(scada.targetDevice, aliases, candidates);
  if (!resolved) return null;
  const telemetryMappings: TelemetryMapping[] = scada.dataKeys
    .filter((k) => k.type === "timeseries")
    .map((k) => ({
      field: k.name,
      telemetryKey: k.name,
      label: k.label || k.name,
      ...(k.units ? { unit: k.units } : {}),
      displayType: "number",
    }));

  const stateKey = scada.behavior?.runningState?.getTimeSeries?.key || "sys_run_state";
  return {
    id,
    sceneEntityId,
    ...(resolved.entityType === "DEVICE" ? { deviceId: resolved.id } : {}),
    deviceName: resolved.label || resolved.name,
    target: {
      entityType: resolved.entityType === "ASSET" ? "ASSET" : "DEVICE",
      entityId: resolved.id,
      name: resolved.label || resolved.name,
    },
    telemetryMappings,
    actionMappings: defaultActions,
    statusMapping: {
      telemetryKey: stateKey,
      rules: [
        { operator: "eq", value: 5, state: "normal" },
        { operator: "eq", value: 1, state: "normal" },
        { operator: "eq", value: 0, state: "offline" },
        { operator: "eq", value: 8, state: "alarm" },
      ],
    },
  };
}
