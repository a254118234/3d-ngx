/**
 * 2D 工艺组态运行态实时引擎 —— 100% 复用 `@idt/data-adapter` 的 ThingsBoard WebSocket (`WsTelemetryChannel`
 * `/api/ws` ENTITY_DATA v2 协议) + 低频自愈 REST 快照兜底（支持 `timeseries` 与 `attribute` 双源）。
 *
 * 与 3D 数字孪生共用同一套 WebSocket 订阅协议与重连退避算法，不重复造轮子。
 */

import { useEffect } from "react";
import {
  WsTelemetryChannel,
  resolveTbTargetEntity,
  type TbDataKey,
  type TbEntityAlias,
  type TbGetValueSettings,
  type TbScadaSymbolBinding,
} from "@idt/data-adapter";
import type { AuthHeadersConfig } from "@/core/vfsClient";
import { useStudioBusStore } from "@/stores/useStudioBusStore";
import { fetchEntitiesLatestSnapshot } from "../api/platform";
import { useHmiBindingStore, type HmiLiveValueMap } from "../stores/binding.store";

const WS_OPEN_HEAL_MS = 20_000;
const WS_CLOSED_POLL_MS = 5_000;

const DEFAULT_STATUS_KEYS = ["sys_run_state", "sys_fault_level", "alarm_code"];

export function useHmiLiveTelemetry(): HmiLiveValueMap {
  const auth = useStudioBusStore((s) => s.auth as AuthHeadersConfig);
  const entityAliases = useHmiBindingStore((s) => s.entityAliases);
  const symbolBindings = useHmiBindingStore((s) => s.symbolBindings);
  const liveValues = useHmiBindingStore((s) => s.liveValues);
  const setLiveValues = useHmiBindingStore((s) => s.setLiveValues);
  const patchLiveValue = useHmiBindingStore((s) => s.patchLiveValue);
  const setWsStatus = useHmiBindingStore((s) => s.setWsStatus);

  useEffect(() => {
    if (!auth.token) return;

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
      const resolved = resolveTbTargetEntity(sym.targetDevice, entityAliases);
      if (!resolved?.id) continue;
      const entityType = resolved.entityType === "ASSET" ? "ASSET" : "DEVICE";
      const bucket = ensureBucket(entityType, resolved.id);
      if (entityType === "DEVICE") {
        for (const k of DEFAULT_STATUS_KEYS) bucket.tsKeys.add(k);
      }
      for (const dk of sym.dataKeys ?? []) {
        if (!dk.name) continue;
        if (dk.type === "attribute") bucket.attrKeys.add(dk.name);
        else if (dk.type === "timeseries") bucket.tsKeys.add(dk.name);
      }
      for (const getter of [
        sym.behavior?.runningState,
        sym.behavior?.warningState,
        sym.behavior?.criticalState,
      ]) {
        if (!getter) continue;
        if (getter.action === "GET_TIME_SERIES" && getter.getTimeSeries?.key) {
          bucket.tsKeys.add(getter.getTimeSeries.key);
        } else if (getter.action === "GET_ATTRIBUTE" && getter.getAttribute?.key) {
          bucket.attrKeys.add(getter.getAttribute.key);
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

    const pullSnapshot = async () => {
      try {
        const snap = await fetchEntitiesLatestSnapshot(auth, targets);
        if (!cancelled) {
          const prev = useHmiBindingStore.getState().liveValues;
          const merged: HmiLiveValueMap = { ...prev };
          for (const [eid, kv] of Object.entries(snap)) {
            merged[eid] = { ...(merged[eid] ?? {}), ...kv };
          }
          setLiveValues(merged);
        }
      } catch {
        /* 单轮失败保留已有快照 */
      }
    };

    const scheduleHealPoll = () => {
      if (cancelled) return;
      if (pollTimer !== null) window.clearTimeout(pollTimer);
      pollTimer = window.setTimeout(async () => {
        await pullSnapshot();
        scheduleHealPoll();
      }, wsOpen ? WS_OPEN_HEAL_MS : WS_CLOSED_POLL_MS);
    };

    void pullSnapshot();
    scheduleHealPoll();

    // 复用 @idt/data-adapter 的 ThingsBoard ENTITY_DATA v2 WebSocket 通道实时推送设备遥测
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
          wsOpen = status === "open";
          setWsStatus(status);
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
  }, [auth, entityAliases, symbolBindings, setLiveValues, patchLiveValue, setWsStatus]);

  return liveValues;
}

function formatTbDataKeyValue(
  raw: string | number | boolean | undefined,
  dk?: TbDataKey,
): string {
  if (raw === undefined || raw === null || raw === "") return "--";
  const key = dk?.name ?? "";
  if (key === "sys_mode") {
    const n = Number(raw);
    return n === 1 ? "制热" : n === 0 ? "制冷" : String(raw);
  }
  if (key === "sys_run_state") {
    const n = Number(raw);
    const map: Record<number, string> = {
      0: "停机",
      1: "运行",
      2: "启动中",
      3: "关机中",
      4: "待机",
      5: "运行",
      6: "水系统",
      7: "防冻",
      8: "故障",
      9: "测试",
    };
    return map[n] ?? String(raw);
  }
  const num = Number(raw);
  const decimals = dk?.decimals ?? 1;
  const valStr =
    typeof raw === "boolean"
      ? raw
        ? "开启"
        : "关闭"
      : Number.isFinite(num)
        ? Number.isInteger(num)
          ? String(num)
          : num.toFixed(decimals)
        : String(raw);
  return dk?.units ? `${valStr}${dk.units}` : valStr;
}

function readBehaviorValue(
  getter: TbGetValueSettings | undefined,
  entityData: Record<string, string | number | boolean> | undefined,
): string | number | boolean | undefined {
  if (!getter || !entityData) return undefined;
  if (getter.action === "GET_TIME_SERIES" && getter.getTimeSeries?.key) {
    return entityData[getter.getTimeSeries.key];
  }
  if (getter.action === "GET_ATTRIBUTE" && getter.getAttribute?.key) {
    return entityData[getter.getAttribute.key];
  }
  return getter.defaultValue;
}

function matchesCondition(
  val: string | number | boolean | undefined,
  getter?: TbGetValueSettings,
): boolean {
  if (val === undefined || !getter || getter.compareValue === undefined) return false;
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
}

export function evaluateScadaSymbolState(
  sym: TbScadaSymbolBinding,
  aliases: Record<string, TbEntityAlias>,
  liveValues: HmiLiveValueMap,
): DerivedScadaSymbolState {
  const resolved = resolveTbTargetEntity(sym.targetDevice, aliases);
  const entityData = resolved ? liveValues[resolved.id] : undefined;
  const resolvedLabel = sym.targetDevice.label || resolved?.label || resolved?.name || "";
  const isGateway = /网关|gateway/i.test(resolvedLabel);

  const dk0 = sym.dataKeys[0];
  const dk1 = sym.dataKeys[1];
  const pLabel = dk0?.label || (isGateway ? "总功率" : "出水");
  const sLabel = dk1?.label || "";

  if (!entityData || Object.keys(entityData).length === 0) {
    return {
      statusFilter: "original",
      stateText: "待接入",
      stateColor: "#38bdf8",
      primaryText: dk0 ? `${pLabel} --${dk0.units ?? ""}` : "",
      secondaryText: dk1 ? `${sLabel} --${dk1.units ?? ""}` : "",
      resolvedLabel,
    };
  }

  const faultVal = Number(entityData.sys_fault_level ?? 0);
  const alarmCode = String(entityData.alarm_code ?? "").trim();
  const runRaw =
    readBehaviorValue(sym.behavior?.runningState, entityData) ?? entityData.sys_run_state;
  const runNum = runRaw !== undefined ? Number(runRaw) : NaN;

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
  let stateColor = "#38bdf8";

  if (isCritical) {
    statusFilter = "red";
    stateText = alarmCode && alarmCode !== "0" ? `故障 ${alarmCode}` : "报警停机";
    stateColor = "#ff6b6b";
  } else if (isWarning) {
    statusFilter = "yellow";
    stateText = faultVal === 1 ? "警告" : runNum === 7 ? "防冻" : "待机";
    stateColor = "#fbbf24";
  } else if (isGateway) {
    if (runNum === 5 || runNum === 2 || runNum === 6) {
      statusFilter = "green";
      stateText = runNum === 2 ? "启动中" : "群控运行";
      stateColor = "#4ade80";
    } else if (runNum === 1 || runNum === 0 || runNum === 3) {
      statusFilter = "gray";
      stateText = runNum === 0 ? "初始化" : "系统停机";
      stateColor = "#94a3b8";
    }
  } else {
    if (runNum === 1 || runNum === 5 || runNum === 2) {
      statusFilter = "green";
      stateText = "运行";
      stateColor = "#4ade80";
    } else if (runNum === 0 || runNum === 3) {
      statusFilter = "gray";
      stateText = "停机";
      stateColor = "#94a3b8";
    }
  }

  return {
    statusFilter,
    stateText,
    stateColor,
    primaryText: dk0 ? `${pLabel} ${formatTbDataKeyValue(entityData[dk0.name], dk0)}` : "",
    secondaryText: dk1 ? `${sLabel} ${formatTbDataKeyValue(entityData[dk1.name], dk1)}` : "",
    resolvedLabel,
  };
}

export function formatScadaBoundText(
  fallbackContent: string,
  sym: TbScadaSymbolBinding,
  aliases: Record<string, TbEntityAlias>,
  liveValues: HmiLiveValueMap,
): string {
  const dk0 = sym.dataKeys[0];
  if (!dk0?.name) return fallbackContent;
  const resolved = resolveTbTargetEntity(sym.targetDevice, aliases);
  const entityData = resolved ? liveValues[resolved.id] : undefined;
  const prefix = dk0.label ? `${dk0.label} ` : "";
  if (!entityData || !(dk0.name in entityData)) {
    return `${prefix}--${dk0.units ? ` ${dk0.units}` : ""}`;
  }
  const valStr = formatTbDataKeyValue(entityData[dk0.name], { ...dk0, units: "" });
  return `${prefix}${valStr}${dk0.units ? ` ${dk0.units}` : ""}`;
}
