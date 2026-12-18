/**
 * 2D 工艺组态运行态实时引擎 —— 100% 复用 `@idt/data-adapter` 的 ThingsBoard WebSocket (`WsTelemetryChannel`
 * `/api/ws` ENTITY_DATA v2 协议) + 低频自愈 REST 快照兜底（支持 `timeseries` 与 `attribute` 双源）。
 *
 * 支持全类型图元（设备、UI 卡片/按钮、管线、动画、文本）的实时值映射、单槽位独立别名（`dk.entityAliasId`）、
 * 枚举字典翻译、阈值变色闪烁、启停状态驱动（管线停流 / 动画启停）与交互动作状态位订阅。
 */

import { useEffect } from "react";
import {
  WsTelemetryChannel,
  resolveTbTargetEntity,
  type TbDataKey,
  type TbEntityAlias,
  type TbGetValueSettings,
  type TbScadaSymbolBinding,
  type TbValueThresholdRule,
  type TbVisibilityRule,
} from "@idt/data-adapter";
import type { AuthHeadersConfig } from "@/core/vfsClient";
import { useStudioBusStore } from "@/stores/useStudioBusStore";
import {
  ALARM_SEVERITY_CN,
  fetchEntitiesLatestSnapshot,
  fetchScopedPlatformAlarms,
} from "../api/platform";
import { useHmiBindingStore, type HmiLiveValueMap } from "../stores/binding.store";
import {
  extractNumericSlotsFromText,
  replaceNumericSlotsInTemplate,
} from "./lightweightBindingHelper";

const WS_OPEN_HEAL_MS = 20_000;
const WS_CLOSED_POLL_MS = 5_000;

const DEFAULT_STATUS_KEYS = ["sys_run_state", "sys_fault_level", "alarm_code", "unit_switch", "running"];

export function isStoppedPlcStandbyBucket(
  bucket: Record<string, string | number | boolean> | undefined,
): boolean {
  if (!bucket) return false;
  const sw = bucket.unit_switch;
  if (sw === undefined || sw === null || String(sw).trim() === "" || Number(sw) !== 0) return false;
  if (bucket.running === true || bucket.running === "true" || Number(bucket.running) === 1) return false;
  if (bucket.alarm_lock === true || bucket.alarm_lock === "true" || Number(bucket.alarm_lock) === 1) return false;
  if (Number(bucket.sys_run_state) === 8) return false;
  const ac = String(bucket.alarm_code ?? "").trim().toUpperCase();
  return !ac || ac === "0" || ac === "NONE" || ac.startsWith("PLC_FLT_") || ac.startsWith("CARRIER_");
}

const CARRIER_TELEMETRY_KEY_ALIASES: Record<string, readonly string[]> = {
  outlet_water_temp_c: ["water_out_temp"],
  water_out_temp: ["outlet_water_temp_c"],
  inlet_water_temp_c: ["water_in_temp"],
  water_in_temp: ["inlet_water_temp_c"],
  system_power_kw: ["power_total", "power_kw", "active_power_kw"],
  active_power_kw: ["power_total", "system_power_kw"],
  active_power: ["power_total", "active_power_kw", "system_power_kw"],
  power_kw: ["power_total", "system_power_kw"],
  power_total: ["system_power_kw", "active_power_kw"],
  load_capacity_pct: ["load_rate"],
  load_rate: ["load_capacity_pct"],
  cop: ["cop_realtime", "cop_rt"],
  cop_rt: ["cop_realtime", "cop"],
  cop_realtime: ["cop", "cop_rt"],
  ambient_temp_c: ["ambient_temp", "outdoor_temp"],
  outdoor_temp: ["ambient_temp", "ambient_temp_c"],
  ambient_temp: ["ambient_temp_c"],
  cool_setpoint_c: ["sys_setpoint"],
  sys_setpoint: ["cool_setpoint_c"],
};

function addTsKeyWithCarrierAliases(targetSet: Set<string>, key: string) {
  if (!key) return;
  targetSet.add(key);
  for (const alt of CARRIER_TELEMETRY_KEY_ALIASES[key] ?? []) {
    targetSet.add(alt);
  }
  if (key === "water_delta_t_c") {
    targetSet.add("water_in_temp");
    targetSet.add("water_out_temp");
  } else if (key === "running") {
    targetSet.add("sys_run_state");
  } else if (key === "alarm_active") {
    targetSet.add("sys_fault_level");
    targetSet.add("alarm_code");
    targetSet.add("unit_switch");
    targetSet.add("running");
  }
}

export function readEntityMetricWithCarrierFallback(
  bucket: Record<string, string | number | boolean> | undefined,
  key: string,
): string | number | boolean | undefined {
  if (!bucket || !key) return undefined;
  if (key === "alarm_active" && isStoppedPlcStandbyBucket(bucket)) return 0;
  if (bucket[key] !== undefined) return bucket[key];
  for (const alt of CARRIER_TELEMETRY_KEY_ALIASES[key] ?? []) {
    if (bucket[alt] !== undefined) return bucket[alt];
  }
  if (key === "water_delta_t_c") {
    const tIn = Number(bucket.water_in_temp ?? bucket.inlet_water_temp_c);
    const tOut = Number(bucket.water_out_temp ?? bucket.outlet_water_temp_c);
    if (Number.isFinite(tIn) && Number.isFinite(tOut)) {
      return Number(Math.abs(tIn - tOut).toFixed(2));
    }
  } else if (key === "running" && bucket.sys_run_state !== undefined) {
    const rn = Number(bucket.sys_run_state);
    if (Number.isFinite(rn)) {
      return rn === 2 || rn === 5 || rn === 6 || rn === 9;
    }
  } else if (
    key === "alarm_active" &&
    (bucket.sys_fault_level !== undefined || bucket.alarm_code !== undefined)
  ) {
    const fl = Number(bucket.sys_fault_level ?? 0);
    const ac = String(bucket.alarm_code ?? "").trim();
    return fl >= 1 || (Boolean(ac) && ac !== "0" && ac !== "NONE") ? 1 : 0;
  }
  return undefined;
}

function resolveSlotEntity(
  dk: TbDataKey | undefined,
  sym: TbScadaSymbolBinding,
  aliases: Record<string, TbEntityAlias>,
) {
  if (dk?.entityAliasId) {
    const bySlot = resolveTbTargetEntity(
      { type: "entity", entityAliasId: dk.entityAliasId },
      aliases,
    );
    if (bySlot) return bySlot;
  }
  return resolveTbTargetEntity(sym.targetDevice, aliases);
}

function readSlotRawValue(
  dk: TbDataKey | undefined,
  sym: TbScadaSymbolBinding,
  aliases: Record<string, TbEntityAlias>,
  liveValues: HmiLiveValueMap,
): string | number | boolean | undefined {
  if (!dk?.name) return undefined;
  const ent = resolveSlotEntity(dk, sym, aliases);
  if (!ent?.id) return undefined;
  return readEntityMetricWithCarrierFallback(liveValues[ent.id], dk.name);
}

export function useHmiLiveTelemetry(): HmiLiveValueMap {
  const auth = useStudioBusStore((s) => s.auth as AuthHeadersConfig);
  const binding = useHmiBindingStore((s) => s.binding);
  const entityAliases = useHmiBindingStore((s) => s.entityAliases);
  const symbolBindings = useHmiBindingStore((s) => s.symbolBindings);
  const liveValues = useHmiBindingStore((s) => s.liveValues);
  const setLiveValues = useHmiBindingStore((s) => s.setLiveValues);
  const patchLiveValue = useHmiBindingStore((s) => s.patchLiveValue);
  const setWsStatus = useHmiBindingStore((s) => s.setWsStatus);

  useEffect(() => {
    if (!auth.token || auth.token === "local-preview-session") {
      setWsStatus("idle");
      return;
    }

    const byEntity = new Map<
      string,
      { entityType: "DEVICE" | "ASSET"; id: string; tsKeys: Set<string>; attrKeys: Set<string> }
    >();

    const ensureBucket = (entityType: "DEVICE" | "ASSET", id: string) => {
      let row = byEntity.get(id);
      if (!row) {
        row = { entityType, id, tsKeys: new Set<string>(), attrKeys: new Set<string>() };
        byEntity.set(id, row);
      }
      return row;
    };

    for (const sym of Object.values(symbolBindings)) {
      const resolved =
        resolveTbTargetEntity(sym.targetDevice, entityAliases) ??
        resolveSlotEntity(sym.dataKeys?.[0], sym, entityAliases);
      if (resolved?.id) {
        const entityType = resolved.entityType === "ASSET" ? "ASSET" : "DEVICE";
        const bucket = ensureBucket(entityType, resolved.id);
        if (entityType === "DEVICE") {
          for (const k of DEFAULT_STATUS_KEYS) bucket.tsKeys.add(k);
        }
        for (const getter of [
          sym.behavior?.runningState,
          sym.behavior?.warningState,
          sym.behavior?.criticalState,
        ]) {
          if (!getter) continue;
          if (getter.action === "GET_TIME_SERIES" && getter.getTimeSeries?.key) {
            addTsKeyWithCarrierAliases(bucket.tsKeys, getter.getTimeSeries.key);
          } else if (getter.action === "GET_ATTRIBUTE" && getter.getAttribute?.key) {
            bucket.attrKeys.add(getter.getAttribute.key);
          }
        }
        const visRule = sym.styleConfig?.visibilityRule;
        if (visRule?.key && visRule.sourceType !== "alarm") {
          if (visRule.sourceType === "attribute") bucket.attrKeys.add(visRule.key);
          else addTsKeyWithCarrierAliases(bucket.tsKeys, visRule.key);
        }
      }

      for (const dk of sym.dataKeys ?? []) {
        if (!dk.name) continue;
        const slotEnt = resolveSlotEntity(dk, sym, entityAliases);
        if (!slotEnt?.id) continue;
        const slotType = slotEnt.entityType === "ASSET" ? "ASSET" : "DEVICE";
        const slotBucket = ensureBucket(slotType, slotEnt.id);
        if (dk.type === "attribute") slotBucket.attrKeys.add(dk.name);
        else if (dk.type === "timeseries") addTsKeyWithCarrierAliases(slotBucket.tsKeys, dk.name);
      }

      for (const act of [sym.interactions?.onClick, sym.interactions?.onDoubleClick]) {
        if (!act || act.type === "NONE") continue;
        const target = act.targetDevice ?? sym.targetDevice;
        const actEntity = resolveTbTargetEntity(target, entityAliases);
        if (!actEntity?.id) continue;
        const entityType = actEntity.entityType === "ASSET" ? "ASSET" : "DEVICE";
        const bucket = ensureBucket(entityType, actEntity.id);
        if (act.toggleKey) {
          bucket.tsKeys.add(act.toggleKey);
          bucket.attrKeys.add(act.toggleKey);
        }
        if (act.attributeKey) {
          bucket.attrKeys.add(act.attributeKey);
        }
      }
    }

    const targets = Array.from(byEntity.values()).map((b) => ({
      entityType: b.entityType,
      id: b.id,
      tsKeys: Array.from(b.tsKeys),
      attrKeys: Array.from(b.attrKeys),
    }));

    if (targets.length === 0) {
      setWsStatus("idle");
      return;
    }

    let cancelled = false;
    let wsOpen = false;
    let pollTimer: number | null = null;
    let pollDueAtMs = 0;

    const pullSnapshot = async () => {
      try {
        const [snap, scopedAlarms] = await Promise.all([
          fetchEntitiesLatestSnapshot(auth, targets),
          binding.siteId
            ? fetchScopedPlatformAlarms(
                auth,
                binding.siteId,
                binding.groupId,
                binding.viewType || "space",
              )
            : Promise.resolve([]),
        ]);
        if (!cancelled) {
          const prev = useHmiBindingStore.getState().liveValues;
          const merged: HmiLiveValueMap = { ...prev };
          for (const [eid, kv] of Object.entries(snap)) {
            merged[eid] = { ...(merged[eid] ?? {}), ...kv };
          }
          const alarmSevRank: Record<string, number> = {
            CRITICAL: 5,
            MAJOR: 4,
            MINOR: 3,
            WARNING: 2,
            INDETERMINATE: 1,
          };
          for (const target of targets) {
            const entityAlarms = (
              target.entityType === "ASSET"
                ? [...scopedAlarms]
                : scopedAlarms.filter((a) => a.originatorId === target.id)
            ).sort(
              (a, b) =>
                (alarmSevRank[String(b.severity || "").toUpperCase()] ?? 0) -
                  (alarmSevRank[String(a.severity || "").toUpperCase()] ?? 0) ||
                (b.startTs ?? 0) - (a.startTs ?? 0),
            );
            const topAlarm = entityAlarms[0];
            merged[target.id] = {
              ...(merged[target.id] ?? {}),
              active_alarm_count: entityAlarms.length,
              latest_alarm_severity: topAlarm
                ? ALARM_SEVERITY_CN[topAlarm.severity] || topAlarm.severity
                : "正常",
              latest_alarm_title: topAlarm ? topAlarm.type : "无告警",
            };
          }
          setLiveValues(merged);
        }
      } catch {
        /* 单轮失败保留已有快照 */
      }
    };

    const scheduleHealPoll = (overrideDelayMs?: number) => {
      if (cancelled) return;
      if (pollTimer !== null) {
        window.clearTimeout(pollTimer);
        pollTimer = null;
      }
      const delayMs = overrideDelayMs ?? (wsOpen ? WS_OPEN_HEAL_MS : WS_CLOSED_POLL_MS);
      pollDueAtMs = Date.now() + delayMs;
      pollTimer = window.setTimeout(async () => {
        pollTimer = null;
        await pullSnapshot();
        scheduleHealPoll();
      }, delayMs);
    };

    void pullSnapshot();
    scheduleHealPoll();

    const wsDevices = targets
      .filter((t) => t.entityType === "DEVICE" && t.tsKeys.length > 0)
      .map((t) => ({ deviceId: t.id, keys: t.tsKeys }));

    let channel: WsTelemetryChannel | null = null;
    if (wsDevices.length > 0) {
      channel = new WsTelemetryChannel({
        baseUrl: "/api",
        token: auth.token,
        onStatus: (status) => {
          if (cancelled) return;
          const nextOpen = status === "open";
          wsOpen = nextOpen;
          setWsStatus(status);
          // O4 断线加速恢复：WS 掉线且当前低频 20s 定时器剩余 > 5s 时立即缩短重排为 5s，且始终保持单一定时器
          if (!nextOpen && pollTimer !== null && pollDueAtMs - Date.now() > WS_CLOSED_POLL_MS) {
            scheduleHealPoll(WS_CLOSED_POLL_MS);
          }
        },
        onValue: ({ deviceId, key, value }) => {
          if (cancelled) return;
          if (
            typeof value === "string" ||
            typeof value === "number" ||
            typeof value === "boolean"
          ) {
            patchLiveValue(deviceId, key, value);
          }
        },
      });
      channel.open(wsDevices);
    }

    return () => {
      cancelled = true;
      if (pollTimer !== null) window.clearTimeout(pollTimer);
      channel?.close();
    };
  }, [
    auth,
    binding.siteId,
    binding.groupId,
    binding.viewType,
    entityAliases,
    symbolBindings,
    setLiveValues,
    patchLiveValue,
    setWsStatus,
  ]);

  return liveValues;
}

/**
 * 多级阈值自动按严苛度排序：上限类（gt/gte）数值越大越优先命中，下限类（lt/lte）数值越小越优先命中。
 * 保证用户无论先加「≥12 预警橙」还是先加「≥15 告警红」，16℃ 永远优先命中红色告警。
 */
export function sortThresholdRulesForEval(
  rules: readonly TbValueThresholdRule[],
): TbValueThresholdRule[] {
  return [...rules].sort((a, b) => {
    const aUpper = a.operator === "gt" || a.operator === "gte";
    const bUpper = b.operator === "gt" || b.operator === "gte";
    const aLower = a.operator === "lt" || a.operator === "lte";
    const bLower = b.operator === "lt" || b.operator === "lte";
    const na = Number(a.value);
    const nb = Number(b.value);
    if (aUpper && bUpper && Number.isFinite(na) && Number.isFinite(nb) && na !== nb) {
      return nb - na;
    }
    if (aLower && bLower && Number.isFinite(na) && Number.isFinite(nb) && na !== nb) {
      return na - nb;
    }
    if (Boolean(a.blink) !== Boolean(b.blink)) {
      return a.blink ? -1 : 1;
    }
    return 0;
  });
}

/** 判断遥测原始值是否属于无效/异常占位（NaN/Infinity/null/--），防止渲染“NaN℃”或触发 ne 误报 */
function isInvalidTelemetryValue(
  raw: string | number | boolean | undefined | null,
): boolean {
  if (raw === undefined || raw === null) return true;
  if (typeof raw === "number") return !Number.isFinite(raw);
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return true;
    const lower = trimmed.toLowerCase();
    return (
      lower === "nan" ||
      lower === "infinity" ||
      lower === "-infinity" ||
      lower === "null" ||
      lower === "undefined" ||
      trimmed === "--"
    );
  }
  return false;
}

export function evaluateThresholdRules(
  raw: string | number | boolean | undefined,
  rules?: TbValueThresholdRule[],
): { color?: string; blink: boolean; badgeText?: string } {
  if (isInvalidTelemetryValue(raw) || !rules || rules.length === 0) {
    return { blink: false };
  }
  const orderedRules = sortThresholdRulesForEval(rules);
  const leftNum = Number(raw);
  for (const rule of orderedRules) {
    const rightNum = Number(rule.value);
    let hit = false;
    if (Number.isFinite(leftNum) && Number.isFinite(rightNum)) {
      if (rule.operator === "gt") hit = leftNum > rightNum;
      else if (rule.operator === "gte") hit = leftNum >= rightNum;
      else if (rule.operator === "lt") hit = leftNum < rightNum;
      else if (rule.operator === "lte") hit = leftNum <= rightNum;
      else if (rule.operator === "eq") hit = leftNum === rightNum;
      else if (rule.operator === "ne") hit = leftNum !== rightNum;
    } else {
      if (rule.operator === "eq") hit = String(raw) === String(rule.value);
      else if (rule.operator === "ne") hit = String(raw) !== String(rule.value);
    }
    if (hit) {
      return {
        color: rule.color,
        blink: Boolean(rule.blink),
        ...(rule.badgeText !== undefined ? { badgeText: rule.badgeText } : {}),
      };
    }
  }
  return { blink: false };
}

export function formatTbDataKeyValue(
  raw: string | number | boolean | undefined,
  dk?: TbDataKey,
): string {
  const pre = dk?.prefix ?? "";
  const suf = dk?.suffix ?? "";
  const unitStr = dk?.units ? ` ${dk.units}`.trimStart() : "";
  if (isInvalidTelemetryValue(raw)) {
    return `${pre}--${unitStr ? ` ${unitStr}` : ""}${suf}`;
  }

  if (dk?.valueMap) {
    const strKey = String(raw);
    if (strKey in dk.valueMap) {
      return `${pre}${dk.valueMap[strKey]}${suf}`;
    }
    if (typeof raw === "boolean") {
      const numKey = raw ? "1" : "0";
      if (numKey in dk.valueMap) {
        return `${pre}${dk.valueMap[numKey]}${suf}`;
      }
    }
  }

  const key = dk?.name ?? "";
  if (key === "sys_mode") {
    const n = Number(raw);
    const mapped = n === 1 ? "制热" : n === 0 ? "制冷" : String(raw);
    return `${pre}${mapped}${suf}`;
  }
  if (key === "sys_run_state") {
    const n = Number(raw);
    const map: Record<number, string> = {
      0: "初始化",
      1: "停机",
      2: "启动中",
      3: "关机中",
      4: "待机",
      5: "运行",
      6: "水系统",
      7: "防冻",
      8: "故障",
      9: "测试",
    };
    return `${pre}${map[n] ?? String(raw)}${suf}`;
  }
  const num = Number(raw);
  const decimals = dk?.decimals ?? 1;
  const valStr =
    typeof raw === "boolean"
      ? raw
        ? "开启"
        : "关闭"
      : Number.isFinite(num)
        ? Number.isInteger(num) && dk?.decimals === undefined
          ? String(num)
          : num.toFixed(decimals)
        : String(raw);
  return `${pre}${valStr}${dk?.units ? dk.units : ""}${suf}`;
}

function readBehaviorValue(
  getter: TbGetValueSettings | undefined,
  entityData: Record<string, string | number | boolean> | undefined,
): string | number | boolean | undefined {
  if (!getter || !entityData) return undefined;
  if (getter.action === "GET_TIME_SERIES" && getter.getTimeSeries?.key) {
    return (
      readEntityMetricWithCarrierFallback(entityData, getter.getTimeSeries.key) ??
      getter.defaultValue
    );
  }
  if (getter.action === "GET_ATTRIBUTE" && getter.getAttribute?.key) {
    return entityData[getter.getAttribute.key] ?? getter.defaultValue;
  }
  return getter.defaultValue;
}

function matchesCondition(
  val: string | number | boolean | undefined,
  getter?: TbGetValueSettings,
): boolean {
  if (val === undefined || val === null || !getter) return false;
  if (getter.compareValue === undefined) {
    if (typeof val === "boolean") return val;
    const s = String(val).trim().toLowerCase();
    if (!s || s === "false" || s === "0" || s === "off" || s === "idle" || s === "stopped") {
      return false;
    }
    if (s === "true" || s === "on" || s === "running") return true;
    if (getter.action === "GET_TIME_SERIES" && getter.getTimeSeries?.key === "sys_run_state") {
      const rn = Number(val);
      return rn === 2 || rn === 5 || rn === 6 || rn === 9;
    }
    const n = Number(val);
    return Number.isFinite(n) ? n > 0 : true;
  }
  const op = getter.operator ?? "eq";
  const left = Number(val);
  const right = Number(getter.compareValue);
  if (Number.isFinite(left) && Number.isFinite(right)) {
    if (op === "eq") return left === right;
    if (op === "ne") return left !== right;
    if (op === "gt") return left > right;
    if (op === "gte") return left >= right;
    if (op === "lt") return left < right;
    if (op === "lte") return left <= right;
  }
  return op === "ne"
    ? String(val) !== String(getter.compareValue)
    : String(val) === String(getter.compareValue);
}

export interface DerivedScadaSymbolState {
  statusFilter: "original" | "red" | "green" | "yellow" | "gray";
  stateText: string;
  stateColor: string;
  primaryText: string;
  secondaryText: string;
  resolvedLabel: string;
  blink: boolean;
  isRunning?: boolean;
}

/**
 * 根据主色调自动推导工艺管线的荧光辉光色（glow）与流芯亮色（innerColor），
 * 确保管线按制冷/制热模式或阈值动态换色时保持与 2d-ngx 原生发光管道一致的立体质感。
 */
export function derivePipeDynamicPalette(hexColor: string): {
  color: string;
  glow: string;
  innerColor: string;
} {
  const clean = hexColor.trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    return { color: hexColor, glow: hexColor, innerColor: "#f8fafc" };
  }
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const mixWhite = (ratio: number) => {
    const nr = Math.min(255, Math.round(r + (255 - r) * ratio));
    const ng = Math.min(255, Math.round(g + (255 - g) * ratio));
    const nb = Math.min(255, Math.round(b + (255 - b) * ratio));
    return `#${nr.toString(16).padStart(2, "0")}${ng.toString(16).padStart(2, "0")}${nb.toString(16).padStart(2, "0")}`;
  };
  return {
    color: `#${clean.toLowerCase()}`,
    glow: mixWhite(0.36),
    innerColor: mixWhite(0.68),
  };
}

export function evaluateVisibilityRule(
  rule: TbVisibilityRule | undefined,
  entityData: Record<string, string | number | boolean> | undefined,
): boolean {
  if (!rule || !rule.key) return true;
  const raw = readEntityMetricWithCarrierFallback(entityData, rule.key);
  if (raw === undefined || raw === null || raw === "") {
    // 「满足条件才显示」（如故障警示灯）在无数据时默认隐藏；「满足条件隐藏」在无数据时默认保持可见
    return rule.mode === "hide_when";
  }
  const op = rule.operator ?? "eq";
  const leftNum = Number(raw);
  const rightNum = Number(rule.value);
  let matched = false;
  if (Number.isFinite(leftNum) && Number.isFinite(rightNum)) {
    if (op === "eq") matched = leftNum === rightNum;
    else if (op === "ne") matched = leftNum !== rightNum;
    else if (op === "gt") matched = leftNum > rightNum;
    else if (op === "gte") matched = leftNum >= rightNum;
    else if (op === "lt") matched = leftNum < rightNum;
    else if (op === "lte") matched = leftNum <= rightNum;
  } else {
    matched = op === "ne" ? String(raw) !== String(rule.value) : String(raw) === String(rule.value);
  }
  return rule.mode === "show_when" ? matched : !matched;
}

export interface UniversalElementLiveRender {
  hasTargetOrAction: boolean;
  hasInteractiveAction: boolean;
  resolvedLabel: string;
  primaryLine: string;
  secondaryLine: string;
  accentColor: string;
  /** 当任意数据槽位命中阈值变色规则时返回命中颜色，未命中为 undefined */
  thresholdColor?: string;
  blink: boolean;
  isRunning?: boolean;
  /** 条件显隐评估结果（缺省为 true） */
  isVisible: boolean;
}

export function evaluateElementLiveRender(
  sym: TbScadaSymbolBinding | undefined,
  aliases: Record<string, TbEntityAlias>,
  liveValues: HmiLiveValueMap,
): UniversalElementLiveRender | null {
  if (!sym) return null;
  const onClickType = sym.interactions?.onClick?.type ?? "NONE";
  const onDblType = sym.interactions?.onDoubleClick?.type ?? "NONE";
  const hasInteractiveAction = onClickType !== "NONE" || onDblType !== "NONE";
  const dataKeys = Array.isArray(sym.dataKeys) ? sym.dataKeys : [];
  const targetDevice = sym.targetDevice;
  const resolved =
    resolveTbTargetEntity(targetDevice, aliases) ??
    resolveSlotEntity(dataKeys[0], sym, aliases);
  const hasSlotAlias = dataKeys.some((d) => Boolean(d?.entityAliasId));
  const hasTarget = Boolean(
    resolved?.id || targetDevice?.entityAliasId || targetDevice?.deviceId || hasSlotAlias,
  );
  if (!hasTarget && !hasInteractiveAction) return null;

  const entityData = resolved ? liveValues[resolved.id] : undefined;
  const resolvedLabel = targetDevice?.label || resolved?.label || resolved?.name || "";

  const dk0 = dataKeys[0];
  const dk1 = dataKeys[1];
  const raw0 = readSlotRawValue(dk0, sym, aliases, liveValues);
  const raw1 = readSlotRawValue(dk1, sym, aliases, liveValues);

  const slotThHits = dataKeys.map((dk) =>
    evaluateThresholdRules(readSlotRawValue(dk, sym, aliases, liveValues), dk?.thresholds),
  );
  const th0 = slotThHits[0] ?? { blink: false };
  const activeThreshold =
    slotThHits.find((t) => Boolean(t.color) && t.blink) ??
    slotThHits.find((t) => Boolean(t.color)) ??
    th0;

  const primaryPrefix = dk0?.label && dk0.label !== dk0.prefix ? `${dk0.label} ` : "";
  const secondaryPrefix = dk1?.label && dk1.label !== dk1.prefix ? `${dk1.label} ` : "";

  const primaryLine = dk0?.name
    ? th0.badgeText
      ? `${primaryPrefix}${th0.badgeText}`
      : `${primaryPrefix}${formatTbDataKeyValue(raw0, dk0)}`
    : "";
  const secondaryLine = dk1?.name
    ? `${secondaryPrefix}${formatTbDataKeyValue(raw1, dk1)}`
    : "";

  let isRunning: boolean | undefined;
  if (entityData) {
    if (sym.behavior?.runningState) {
      const rv = readBehaviorValue(sym.behavior.runningState, entityData);
      if (rv !== undefined) {
        isRunning = matchesCondition(rv, sym.behavior.runningState);
      }
    } else if ("sys_run_state" in entityData) {
      const rn = Number(entityData.sys_run_state);
      if (Number.isFinite(rn)) {
        isRunning = rn === 2 || rn === 5 || rn === 6 || rn === 9;
      } else if (typeof entityData.sys_run_state === "boolean") {
        isRunning = entityData.sys_run_state;
      }
    }
  }

  const accentColor =
    activeThreshold.color ||
    sym.styleConfig?.accentColor ||
    dk0?.color ||
    (isRunning === false ? "#94a3b8" : "#38bdf8");

  const isVisible = evaluateVisibilityRule(sym.styleConfig?.visibilityRule, entityData);

  return {
    hasTargetOrAction: true,
    hasInteractiveAction,
    resolvedLabel,
    primaryLine,
    secondaryLine,
    accentColor,
    ...(activeThreshold.color ? { thresholdColor: activeThreshold.color } : {}),
    blink: Boolean(activeThreshold.blink),
    ...(isRunning !== undefined ? { isRunning } : {}),
    isVisible,
  };
}

export function evaluateScadaSymbolState(
  sym: TbScadaSymbolBinding,
  aliases: Record<string, TbEntityAlias>,
  liveValues: HmiLiveValueMap,
): DerivedScadaSymbolState {
  const dataKeys = Array.isArray(sym.dataKeys) ? sym.dataKeys : [];
  const resolved = resolveTbTargetEntity(sym.targetDevice, aliases);
  const entityData = resolved ? liveValues[resolved.id] : undefined;
  const resolvedLabel = sym.targetDevice?.label || resolved?.label || resolved?.name || "";
  const isGateway = /网关|gateway/i.test(resolvedLabel);

  const dk0 = dataKeys[0];
  const dk1 = dataKeys[1];
  const raw0 = readSlotRawValue(dk0, sym, aliases, liveValues);
  const raw1 = readSlotRawValue(dk1, sym, aliases, liveValues);
  const pLabel = dk0?.label || (isGateway ? "总功率" : "出水");
  const sLabel = dk1?.label || "";

  if ((!entityData || Object.keys(entityData).length === 0) && raw0 === undefined && raw1 === undefined) {
    return {
      statusFilter: "original",
      stateText: "待接入",
      stateColor: sym.styleConfig?.accentColor || "#38bdf8",
      primaryText: dk0 ? `${pLabel} ${formatTbDataKeyValue(undefined, dk0)}` : "",
      secondaryText: dk1 ? `${sLabel} ${formatTbDataKeyValue(undefined, dk1)}` : "",
      resolvedLabel,
      blink: false,
    };
  }

  const stoppedStandby = isStoppedPlcStandbyBucket(entityData);
  const faultVal = stoppedStandby ? 0 : Number(entityData?.sys_fault_level ?? 0);
  const alarmCode = stoppedStandby ? "" : String(entityData?.alarm_code ?? "").trim();
  const runRaw =
    readBehaviorValue(sym.behavior?.runningState, entityData) ?? entityData?.sys_run_state;
  const runNum = runRaw !== undefined ? Number(runRaw) : NaN;
  const explicitRunMatch =
    sym.behavior?.runningState && runRaw !== undefined
      ? matchesCondition(runRaw, sym.behavior.runningState)
      : undefined;

  const isCritical =
    matchesCondition(readBehaviorValue(sym.behavior?.criticalState, entityData), sym.behavior?.criticalState) ||
    faultVal >= 2 ||
    runNum === 8 ||
    Boolean(alarmCode && alarmCode !== "0" && alarmCode !== "NONE");

  const isWarning =
    !isCritical &&
    (matchesCondition(readBehaviorValue(sym.behavior?.warningState, entityData), sym.behavior?.warningState) ||
      faultVal === 1 ||
      runNum === 4 ||
      runNum === 7);

  let statusFilter: DerivedScadaSymbolState["statusFilter"] = "original";
  let stateText = "在线";
  let stateColor = sym.styleConfig?.accentColor || "#38bdf8";
  let isRunning: boolean | undefined = explicitRunMatch;

  if (isCritical) {
    statusFilter = "red";
    stateText = alarmCode && alarmCode !== "0" ? `故障 ${alarmCode}` : "报警停机";
    stateColor = "#ff6b6b";
    isRunning = false;
  } else if (isWarning) {
    statusFilter = "yellow";
    stateText = faultVal === 1 ? "警告" : runNum === 7 ? "防冻" : "待机";
    stateColor = "#fbbf24";
  } else if (explicitRunMatch !== undefined) {
    statusFilter = explicitRunMatch ? "green" : "gray";
    stateText = explicitRunMatch ? "运行" : "停机";
    stateColor = explicitRunMatch ? "#4ade80" : "#94a3b8";
  } else if (isGateway) {
    if (runNum === 5 || runNum === 2 || runNum === 6) {
      statusFilter = "green";
      stateText = runNum === 2 ? "启动中" : "群控运行";
      stateColor = "#4ade80";
      isRunning = true;
    } else if (runNum === 1 || runNum === 0 || runNum === 3) {
      statusFilter = "gray";
      stateText = runNum === 0 ? "初始化" : "系统停机";
      stateColor = "#94a3b8";
      isRunning = false;
    }
  } else {
    if (runNum === 5 || runNum === 2 || runNum === 6 || runNum === 9) {
      statusFilter = "green";
      stateText = runNum === 2 ? "启动中" : "运行";
      stateColor = "#4ade80";
      isRunning = true;
    } else if (runNum === 1 || runNum === 0 || runNum === 3) {
      statusFilter = "gray";
      stateText = runNum === 0 ? "初始化" : runNum === 3 ? "关机中" : "停机";
      stateColor = "#94a3b8";
      isRunning = false;
    }
  }

  const allSlotTh = (sym.dataKeys ?? []).map((dk) =>
    evaluateThresholdRules(readSlotRawValue(dk, sym, aliases, liveValues), dk.thresholds),
  );
  const thHit =
    allSlotTh.find((t) => Boolean(t.color) && t.blink) ??
    allSlotTh.find((t) => Boolean(t.color)) ?? { blink: false };
  if (thHit.color && !isCritical) {
    stateColor = thHit.color;
    const cLower = thHit.color.toLowerCase();
    if (thHit.blink || cLower.includes("ef4444") || cLower.includes("dc2626") || cLower.includes("ff6b6b")) {
      statusFilter = "red";
    } else if (cLower.includes("f59e0b") || cLower.includes("eab308") || cLower.includes("fbbf24")) {
      statusFilter = "yellow";
    }
  }

  return {
    statusFilter,
    stateText: thHit.badgeText || stateText,
    stateColor,
    primaryText: dk0 ? `${pLabel} ${formatTbDataKeyValue(raw0, dk0)}` : "",
    secondaryText: dk1 ? `${sLabel} ${formatTbDataKeyValue(raw1, dk1)}` : "",
    resolvedLabel,
    blink: isCritical || Boolean(thHit.blink),
    ...(isRunning !== undefined ? { isRunning } : {}),
  };
}

export function readPrimarySlotNumericValue(
  sym: TbScadaSymbolBinding | undefined,
  aliases: Record<string, TbEntityAlias>,
  liveValues: HmiLiveValueMap,
): number | undefined {
  if (!sym || !Array.isArray(sym.dataKeys) || sym.dataKeys.length === 0) return undefined;
  const raw = readSlotRawValue(sym.dataKeys[0], sym, aliases, liveValues);
  if (raw === undefined || raw === null || raw === "") return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
}

export function formatScadaBoundText(
  fallbackContent: string,
  sym: TbScadaSymbolBinding,
  aliases: Record<string, TbEntityAlias>,
  liveValues: HmiLiveValueMap,
): string {
  const dataKeys = Array.isArray(sym.dataKeys) ? sym.dataKeys : [];
  const dk0 = dataKeys[0];
  if (!dk0?.name) return fallbackContent;

  const slots = extractNumericSlotsFromText(fallbackContent);
  if (slots.length > 0) {
    const formatted = slots.map((_, idx) => {
      const dk = dataKeys[idx];
      if (!dk?.name) return undefined;
      const raw = readSlotRawValue(dk, sym, aliases, liveValues);
      const th = evaluateThresholdRules(raw, dk.thresholds);
      const bareDk: TbDataKey = { ...dk, prefix: "" };
      return th.badgeText && raw !== undefined
        ? th.badgeText
        : formatTbDataKeyValue(raw, bareDk);
    });
    const baseReplaced = replaceNumericSlotsInTemplate(
      fallbackContent,
      formatted,
      dataKeys.length === 1 ? dk0.label : undefined,
    );
    if (dataKeys.length > slots.length) {
      const extraLines = dataKeys.slice(slots.length).map((dk) => {
        const raw = readSlotRawValue(dk, sym, aliases, liveValues);
        const pfx = dk.label && dk.label !== dk.prefix ? `${dk.label} ` : "";
        return `${pfx}${formatTbDataKeyValue(raw, dk)}`;
      });
      return [baseReplaced, ...extraLines].join("\n");
    }
    return baseReplaced;
  }

  const raw = readSlotRawValue(dk0, sym, aliases, liveValues);
  const trimmedFallback = fallbackContent.trim().replace(/[:：=\s]+$/, "");
  const effectiveLabel =
    dk0.label && dk0.label !== dk0.prefix
      ? dk0.label
      : trimmedFallback;
  const labelPrefix = effectiveLabel ? `${effectiveLabel} ` : "";
  const th0 = evaluateThresholdRules(raw, dk0.thresholds);
  if (th0.badgeText && raw !== undefined) {
    return `${labelPrefix}${th0.badgeText}`;
  }
  return `${labelPrefix}${formatTbDataKeyValue(raw, dk0)}`;
}
