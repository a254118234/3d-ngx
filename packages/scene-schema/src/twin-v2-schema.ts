import { z } from "zod";
import {
  TWIN_BINDING_SCHEMA_V2,
  type AliasResolutionResult,
  type ControlledSwitchReceipt,
  type ControlledSwitchReceiptState,
  type MetricDictionaryEntry,
  type MetricFreshnessState,
  type SemanticEntityAlias,
  type TwinBindingDocumentV2,
} from "../../shared-types/src/twin-v2";

const UUID_EXACT_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UUID_ANYWHERE_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

const vec3Schema = z.tuple([z.number(), z.number(), z.number()]);

export const cameraViewSchema = z.object({
  position: vec3Schema,
  target: vec3Schema,
  fov: z.number().positive().max(160).optional(),
});

export const semanticAliasFilterSchema = z.object({
  kind: z.enum(["singleEntity", "entityList", "deviceType", "assetSubtree"]),
  entityType: z.enum(["DEVICE", "ASSET"]),
  entityId: z.string().optional(),
  entityIds: z.array(z.string()).optional(),
  deviceType: z.string().optional(),
  roleKey: z.string().optional(),
  namePattern: z.string().optional(),
});

/**
 * 语义槽位键禁止直接使用裸实例 UUID，否则模板导出剥离后会失去可读槽位名。
 */
export const aliasKeySchema = z
  .string()
  .min(1)
  .max(80)
  .refine((val) => !UUID_EXACT_RE.test(val.trim()), {
    message: "aliasKey 必须是语义化槽位标识（如 campus_main_meter），禁止直接使用实例 UUID",
  });

export const semanticEntityAliasSchema = z.object({
  aliasKey: aliasKeySchema,
  label: z.string().min(1),
  expectedCardinality: z.enum(["single", "multiple"]),
  filter: semanticAliasFilterSchema,
});

export const controlledSwitchActionSchema = z.object({
  kind: z.literal("controlled_switch"),
  aliasKey: aliasKeySchema,
  allowedOperations: z
    .array(z.enum(["START", "STOP"]))
    .min(1)
    .refine((ops) => ops.every((op) => op === "START" || op === "STOP"), {
      message: "首期受控动作仅允许 START / STOP",
    }),
  requireConfirm: z.boolean().default(true),
  transitionWindowSec: z.number().int().min(5).max(300).default(60),
});

export const hydronicRelationTypeSchema = z.enum([
  "Contains",
  "ChilledLoop",
  "CondenserLoop",
  "Actuates",
  "PoweredBy",
]);

export const siteControlAuthorityModeSchema = z.enum([
  "MONITOR_ONLY",
  "SHADOW",
  "ADVISORY",
  "AUTO",
]);

export const twinElementBindingV2Schema = z.object({
  targetId: z.string().min(1),
  targetKind: z.enum(["meshNode", "hitVolume", "hmiSymbol", "widgetSlot"]),
  aliasKey: aliasKeySchema,
  relationType: hydronicRelationTypeSchema.optional(),
  dataKeys: z.array(z.string().min(1)).default([]),
  action: controlledSwitchActionSchema.optional(),
  jumpTarget: z
    .object({
      screenKind: z.enum(["2d", "3d"]),
      targetScreenId: z.string().optional(),
      targetRole: z.string().optional(),
      label: z.string().min(1),
    })
    .optional(),
});

export const twinBindingDocumentV2Schema = z.object({
  schemaVersion: z.literal(TWIN_BINDING_SCHEMA_V2),
  aliases: z.record(z.string(), semanticEntityAliasSchema),
  bindings: z.array(twinElementBindingV2Schema),
});

export const viewProfileConfigSchema = z
  .object({
    id: z.enum(["leader", "duty"]),
    label: z.string().min(1),
    readonly: z.boolean(),
    refreshIntervalSec: z.number().int().min(3).max(3600),
    kpiMetricCodes: z.array(z.string().min(1)).min(1),
    showDeviceList: z.boolean(),
    showControlBar: z.boolean(),
    maxDrillLevel: z.enum(["group_topn", "single_device"]),
    linkedHmiScreenId: z.string().optional(),
    cameraView: cameraViewSchema.optional(),
  })
  .superRefine((val, ctx) => {
    if (val.id === "leader") {
      if (!val.readonly) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "领导视图（leader）必须强制 readonly=true",
          path: ["readonly"],
        });
      }
      if (val.showControlBar) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "领导视图禁止开启启停控制条（D5）",
          path: ["showControlBar"],
        });
      }
      if (val.showDeviceList) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "领导视图禁止铺放完整设备列表（D3）",
          path: ["showDeviceList"],
        });
      }
    }
  });

export const metricDictionaryEntrySchema = z.object({
  code: z.string().min(1),
  name: z.string().min(1),
  unit: z.string(),
  category: z.enum(["count", "instant", "cumulative", "event", "derived"]),
  agg: z.enum(["sum", "avg", "max", "min", "count", "latest"]),
  freshnessTier: z.enum(["realtime", "sensor", "metering"]),
  staleThresholdSec: z.number().int().min(15).max(86400),
  dataSource: z.enum(["comprehensive", "scope-summary", "ws-telemetry", "alarms"]),
  telemetryKey: z.string().optional(),
  computableInSx5h: z.enum(["computable", "campus_only", "unmetered", "pending_gateway"]),
  caliberNote: z.string().min(1),
});

export const metricsDictionarySchema = z.object({
  schemaVersion: z.literal("metrics-dict/2.0"),
  updatedAt: z.string().min(1),
  entries: z.array(metricDictionaryEntrySchema).min(1),
});

/* ==================== WP3.1 / WP3.2 别名三态解析与删除保护 ==================== */

export interface CandidatePlatformEntity {
  id: string;
  entityType: "DEVICE" | "ASSET";
  name: string;
  label?: string;
  deviceType?: string;
  roleKey?: string;
}

/**
 * 解析单个语义别名在当前场站+分组候选集中的命中结果（0 / 1 / 多 三态）。
 */
export function resolveSemanticAlias(
  alias: SemanticEntityAlias,
  candidates: ReadonlyArray<CandidatePlatformEntity>,
): AliasResolutionResult {
  const f = alias.filter;
  const typed = candidates.filter((c) => c.entityType === f.entityType);
  let matched: CandidatePlatformEntity[] = [];

  if (f.kind === "singleEntity") {
    const targetId = f.entityId?.trim();
    matched = targetId ? typed.filter((c) => c.id === targetId) : [];
  } else if (f.kind === "entityList") {
    const idSet = new Set((f.entityIds ?? []).map((x: string) => x.trim()).filter(Boolean));
    matched = idSet.size > 0 ? typed.filter((c) => idSet.has(c.id)) : [];
  } else if (f.kind === "deviceType") {
    matched = typed.filter((c) => {
      if (f.roleKey && c.roleKey && c.roleKey !== f.roleKey) return false;
      if (f.deviceType && c.deviceType && c.deviceType !== f.deviceType) return false;
      if (f.namePattern) {
        const needle = f.namePattern.trim().toLowerCase();
        const hay = `${c.label ?? ""} ${c.name}`.toLowerCase();
        if (needle && !hay.includes(needle)) return false;
      }
      return Boolean(f.roleKey || f.deviceType || f.namePattern);
    });
  } else if (f.kind === "assetSubtree") {
    matched = typed;
  }

  const ids = matched.map((m) => m.id);
  if (ids.length === 0) {
    return {
      aliasKey: alias.aliasKey,
      state: "ZERO",
      ok: false,
      matchedIds: [],
      diagnosticText: `别名「${alias.label}」未命中当前项目空间范围内的实体（0 台）`,
    };
  }
  if (ids.length === 1) {
    return {
      aliasKey: alias.aliasKey,
      state: "ONE",
      ok: true,
      matchedIds: ids,
      diagnosticText: `已绑定单实体（${matched[0]?.label || matched[0]?.name || ids[0]}）`,
    };
  }
  const ok = alias.expectedCardinality === "multiple";
  return {
    aliasKey: alias.aliasKey,
    state: "MANY",
    ok,
    matchedIds: ids,
    diagnosticText: ok
      ? `已匹配设备群（共 ${ids.length} 台）`
      : `别名「${alias.label}」期望唯一单机，实际命中 ${ids.length} 台，请收窄筛选条件`,
  };
}

/**
 * 反查某个语义别名被哪些图元/3D 构件/控制动作引用（用于删除保护，防止悬空绑定）。
 */
export function findAliasReferences(
  doc: Pick<TwinBindingDocumentV2, "bindings">,
  aliasKey: string,
): string[] {
  const refs: string[] = [];
  for (const b of doc.bindings) {
    if (b.aliasKey === aliasKey || b.action?.aliasKey === aliasKey) {
      refs.push(b.targetId);
    }
  }
  return refs;
}

export function canDeleteSemanticAlias(
  doc: Pick<TwinBindingDocumentV2, "bindings">,
  aliasKey: string,
): { allowed: boolean; referencedBy: string[]; reason?: string } {
  const referencedBy = findAliasReferences(doc, aliasKey);
  if (referencedBy.length > 0) {
    return {
      allowed: false,
      referencedBy,
      reason: `该别名仍被 ${referencedBy.length} 个图元/卡片引用（${referencedBy.slice(0, 3).join("、")}），请先解绑后再删除`,
    };
  }
  return { allowed: true, referencedBy: [] };
}

/* ==================== WP3.6 模板实例 UUID 剥离器（保留语义 aliasKey） ==================== */

const INSTANCE_ID_FIELD_NAMES = new Set([
  "deviceId",
  "assetId",
  "siteId",
  "topologyId",
  "customerId",
  "customer_id",
  "guardSiteId",
  "entityId",
  "rootAssetId",
  "parentDeviceId",
]);

/**
 * 升格母本或导出模板包时：深度剥离所有实例级 UUID（deviceId / siteId / entityId 等），
 * 同时完整保留语义化槽位键（aliasKey / entityAliasId / hmiRole / nodeName / dataKeys）。
 */
export function stripTemplateInstanceUuids<T>(input: T): T {
  if (input === null || input === undefined) return input;
  if (typeof input === "string") {
    return (UUID_EXACT_RE.test(input.trim()) ? "" : input) as unknown as T;
  }
  if (Array.isArray(input)) {
    const cleaned = input
      .map((item) => stripTemplateInstanceUuids(item))
      .filter((item) => !(typeof item === "string" && item === ""));
    return cleaned as unknown as T;
  }
  if (typeof input === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      if (UUID_EXACT_RE.test(k)) {
        continue;
      }
      if (INSTANCE_ID_FIELD_NAMES.has(k)) {
        if (typeof v === "string" && UUID_EXACT_RE.test(v.trim())) {
          continue;
        }
        if (typeof v === "string") {
          out[k] = "";
          continue;
        }
      }
      if (k === "entityIds" && Array.isArray(v)) {
        out[k] = [];
        continue;
      }
      if (k === "singleEntity" && v && typeof v === "object") {
        const se = v as { entityType?: string; id?: string };
        out[k] = { entityType: se.entityType || "DEVICE", id: "" };
        continue;
      }
      if (k === "targetScreenId" && typeof v === "string" && UUID_EXACT_RE.test(v.trim())) {
        continue;
      }
      if (k === "targetDashboardId" && typeof v === "string" && UUID_EXACT_RE.test(v.trim())) {
        continue;
      }
      out[k] = stripTemplateInstanceUuids(v);
    }
    return out as T;
  }
  return input;
}

/**
 * 断言序列化后的模板 JSON 字符串中不含任何平台实例 UUID。
 */
export function findLeakedInstanceUuids(serializedOrObj: unknown): string[] {
  const json = typeof serializedOrObj === "string" ? serializedOrObj : JSON.stringify(serializedOrObj);
  const hits = json.match(UUID_ANYWHERE_RE) ?? [];
  return Array.from(new Set(hits.map((h) => h.toLowerCase())));
}

/* ==================== WP0.2 / DoD-4 分级数据新鲜度与未装表/未接入判定 ==================== */

export interface MetricDisplayEvaluation {
  state: MetricFreshnessState;
  /** 仅 FRESH 时返回格式化数值；STALE / UNCONNECTED / UNMETERED 严禁伪造为 0 */
  numericValue: number | null;
  /** 给人看的权威状态文案 */
  displayText: string;
  /** 新鲜度提示副文案（如「更新于 8 分钟前」） */
  badgeText: string;
  ageSec: number | null;
}

export function formatAgeCn(ageSec: number): string {
  const s = Math.max(0, Math.round(ageSec));
  if (s < 60) return `${s}秒前`;
  if (s < 3600) return `${Math.floor(s / 60)}分钟前`;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return m > 0 ? `${h}小时${m}分前` : `${h}小时前`;
}

/**
 * 统一评估单个指标读数的四态结果（FRESH / STALE / UNCONNECTED / UNMETERED）。
 *
 * 铁律：
 *   1. 未装表（hasMeter === false 或 computableInSx5h === "unmetered" 且无实测点）→ UNMETERED（「未装表」），绝不估算或返回 0；
 *   2. 零遥测（value == null 或 ts == null）→ UNCONNECTED（「未接入」），绝不显示 0；
 *   3. 断报超过该指标专属 staleThresholdSec（实时 90s / 传感 600s / 表计与小时汇总 3600s）→ STALE（「陈旧（更新于 X 前）」）；
 *   4. 正常窗口内 → FRESH。
 */
export function evaluateMetricReading(
  entry: Pick<MetricDictionaryEntry, "staleThresholdSec" | "unit" | "computableInSx5h">,
  reading: { value?: number | null; ts?: number | null; hasMeter?: boolean },
  nowMs = Date.now(),
  digits = 1,
): MetricDisplayEvaluation {
  if (reading.hasMeter === false || (entry.computableInSx5h === "unmetered" && reading.value == null)) {
    return {
      state: "UNMETERED",
      numericValue: null,
      displayText: "未装表",
      badgeText: "待加装计量表",
      ageSec: null,
    };
  }
  if (reading.value === null || reading.value === undefined || !Number.isFinite(reading.value) || !reading.ts) {
    return {
      state: "UNCONNECTED",
      numericValue: null,
      displayText: "未接入",
      badgeText: "网关未上报",
      ageSec: null,
    };
  }
  const ageSec = Math.max(0, Math.floor((nowMs - reading.ts) / 1000));
  if (ageSec > entry.staleThresholdSec) {
    const ageLabel = formatAgeCn(ageSec);
    return {
      state: "STALE",
      numericValue: null,
      displayText: `陈旧（更新于 ${ageLabel}）`,
      badgeText: `超阈值 ${entry.staleThresholdSec}s`,
      ageSec,
    };
  }
  const formatted = Number.isInteger(reading.value) || digits === 0
    ? String(Math.round(reading.value))
    : reading.value.toFixed(digits);
  return {
    state: "FRESH",
    numericValue: reading.value,
    displayText: entry.unit ? `${formatted} ${entry.unit}` : formatted,
    badgeText: ageSec <= 5 ? "刚刚更新" : `${formatAgeCn(ageSec)}更新`,
    ageSec,
  };
}

/* ==================== WP3.3 / DoD-7 受控启停物理状态枚举与四态回执判据 ==================== */

/**
 * 统一解析工业冷热源设备运行态（严禁用 Boolean(val) 判断！sys_run_state 停机枚举为 1）。
 *   - sys_run_state 约定：0=待机/断电停，1=正常停机，2=正在启动/预开阀泵，3=正常运行，4=正在停机，5~9=故障/保护锁定
 */
export function classifySysRunState(
  rawVal: unknown,
): "RUNNING" | "STOPPED" | "TRANSITIONING" | "FAULT" | "UNKNOWN" {
  if (rawVal === null || rawVal === undefined || rawVal === "") return "UNKNOWN";
  if (typeof rawVal === "boolean") return rawVal ? "RUNNING" : "STOPPED";
  const str = String(rawVal).trim().toLowerCase();
  if (str === "running" || str === "run" || str === "on" || str === "运行") return "RUNNING";
  if (str === "stopped" || str === "stop" || str === "off" || str === "停机") return "STOPPED";
  if (str === "starting" || str === "stopping" || str === "transitioning") return "TRANSITIONING";
  if (str === "fault" || str === "alarm" || str === "故障") return "FAULT";

  const num = Number(rawVal);
  if (!Number.isFinite(num)) return "UNKNOWN";
  if (num === 0 || num === 1) return "STOPPED";
  if (num === 2 || num === 4) return "TRANSITIONING";
  if (num === 3) return "RUNNING";
  if (num >= 5) return "FAULT";
  return "UNKNOWN";
}

/**
 * 根据下发时刻、预期过渡窗口和最新回读的设备运行态，计算受控启停四态回执（绝不笼统写「已下发」）。
 */
export function evaluateSwitchReceiptState(params: {
  commandId: string;
  deviceId: string;
  targetState: "START" | "STOP";
  issuedAtMs: number;
  nowMs: number;
  transitionWindowSec: number;
  latestRunStateRaw: unknown;
  latestRunStateTs?: number | null;
}): ControlledSwitchReceipt {
  const {
    commandId,
    deviceId,
    targetState,
    issuedAtMs,
    nowMs,
    transitionWindowSec,
    latestRunStateRaw,
    latestRunStateTs,
  } = params;
  const elapsedSec = Math.max(0, (nowMs - issuedAtMs) / 1000);

  if (!latestRunStateTs || latestRunStateRaw === null || latestRunStateRaw === undefined) {
    const state: ControlledSwitchReceiptState = elapsedSec < 5 ? "accepted" : "unverifiable";
    return {
      commandId,
      deviceId,
      targetState,
      state,
      issuedAtMs,
      checkedAtMs: nowMs,
      transitionWindowSec,
      message:
        state === "accepted"
          ? "指令已送达网关，等待首次状态回读"
          : "设备无实时运行状态遥测回传，无法核实物理动作结果（unverifiable）",
    };
  }

  const runClass = classifySysRunState(latestRunStateRaw);
  const desiredClass = targetState === "START" ? "RUNNING" : "STOPPED";

  if (runClass === desiredClass && latestRunStateTs >= issuedAtMs - 1000) {
    return {
      commandId,
      deviceId,
      targetState,
      state: "confirmed",
      issuedAtMs,
      checkedAtMs: nowMs,
      transitionWindowSec,
      message:
        targetState === "START"
          ? `设备已确认进入运行态（耗时 ${Math.round(elapsedSec)} 秒）`
          : `设备已确认进入停机态（耗时 ${Math.round(elapsedSec)} 秒）`,
    };
  }

  if (runClass === "FAULT") {
    return {
      commandId,
      deviceId,
      targetState,
      state: "rejected",
      issuedAtMs,
      checkedAtMs: nowMs,
      transitionWindowSec,
      message: "设备回报保护/故障锁定状态，启停切换中止",
      blockReason: "DEVICE_FAULT_LOCKED",
    };
  }

  if (elapsedSec <= transitionWindowSec) {
    return {
      commandId,
      deviceId,
      targetState,
      state: "transitioning",
      issuedAtMs,
      checkedAtMs: nowMs,
      transitionWindowSec,
      message: `水路阀泵联锁过渡中（已等待 ${Math.round(elapsedSec)}s / 窗口 ${transitionWindowSec}s）`,
    };
  }

  return {
    commandId,
    deviceId,
    targetState,
    state: "timeout_unchanged",
    issuedAtMs,
    checkedAtMs: nowMs,
    transitionWindowSec,
    message: `超过 ${transitionWindowSec} 秒联锁窗口设备仍未切换至目标状态（timeout_unchanged），请核查现场手自动位与水流开关`,
  };
}
