export type TianjiaoSettlement = {
  source?: string;
  scopeId?: string;
  settlement?: {
    period?: string;
    scopeId?: string;
    savedYuan?: number;
    status?: string;
    receiptId?: string;
  };
};

export type UsageComparison = {
  text: string;
  tone: "muted" | "good" | "bad";
  delta: number | null;
};

export function formatTianjiaoUsage(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  if (Math.abs(value) >= 10000) return `${(value / 10000).toFixed(2).replace(/\.00$/, "")}万度`;
  return `${value.toFixed(1).replace(/\.0$/, "")}度`;
}

export function compareTianjiaoUsage(
  current: number | null | undefined,
  previous: number | null | undefined,
  comparable = true,
): UsageComparison {
  if (!comparable || current == null || previous == null || !Number.isFinite(current) || !Number.isFinite(previous)) {
    return { text: "待对比", tone: "muted", delta: null };
  }
  const delta = Math.round((current - previous) * 10) / 10;
  if (delta === 0) return { text: "持平", tone: "muted", delta };
  return {
    text: `${delta < 0 ? "少用 " : "多用 "}${formatTianjiaoUsage(Math.abs(delta))}`,
    tone: delta < 0 ? "good" : "bad",
    delta,
  };
}

export function resolveTianjiaoSettlement(
  input: TianjiaoSettlement | undefined,
  scopeId: string | undefined,
  now = new Date(),
) {
  const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const management = (input as (TianjiaoSettlement & { management?: TianjiaoSettlement }) | undefined)?.management;
  const source = management?.source ?? input?.source;
  const inputScopeId = management?.scopeId ?? input?.scopeId;
  const candidate = management?.settlement ?? input?.settlement;
  if (!candidate) {
    return {
      signed: false,
      label: "参考节电",
      costLabel: "本月节费待核验",
      costTone: "muted",
    } as const;
  }
  const bill = candidate;
  const signed = source === "FIELD" && Boolean(scopeId) && inputScopeId === scopeId &&
    bill.scopeId === scopeId && bill.status === "SIGNED" && bill.period === month &&
    Boolean(bill.receiptId?.trim()) && Number.isFinite(bill.savedYuan);
  const savedYuan = signed ? Number(bill.savedYuan) : null;
  return {
    signed,
    label: signed ? "累计节电" : "参考节电",
    costLabel: signed && savedYuan != null
      ? `${savedYuan < 0 ? "本月多支出 " : "本月节费 "}${Math.abs(savedYuan).toLocaleString("zh-CN", { maximumFractionDigits: 2 })} 元`
      : "本月节费待核验",
    costTone: signed && savedYuan != null && savedYuan < 0 ? "warning" : signed ? "good" : "muted",
  } as const;
}

export function resolveTianjiaoControlLabel(mode: unknown, readOnly = false): string {
  if (readOnly) return "只读查看";
  const normalized = String(mode ?? "").toUpperCase();
  if (normalized === "AUTO") return "自动智控";
  if (normalized === "SHADOW") return "模拟评估";
  if (normalized === "ADVISORY") return "建议模式";
  if (normalized === "MONITOR_ONLY") return "只监测";
  return "待确认";
}

export interface TianjiaoPatrolModeState {
  known: boolean;
  autoEnabled: boolean;
  isTimedTask: boolean;
  scheduleLabel: string;
  canManualPatrol: boolean;
}

function formatPatrolSchedule(cfg: Record<string, unknown> | null | undefined): string {
  if (typeof cfg?.scheduleLabel === "string" && cfg.scheduleLabel.trim()) return cfg.scheduleLabel.trim();
  if (cfg?.scheduleType === "DAILY_TIMES" && Array.isArray(cfg.dailyTimes) && cfg.dailyTimes.length > 0) {
    const times = cfg.dailyTimes.map(String).filter(Boolean);
    return times.length <= 3 ? `定时 ${times.join(" / ")}` : `定时 ${times[0]} 等 ${times.length} 次/日`;
  }
  const min = Number(cfg?.intervalMinutes);
  if (Number.isFinite(min) && min >= 5) {
    return min >= 60 && min % 60 === 0 ? `每 ${min / 60} 小时` : `每 ${min} 分钟`;
  }
  return "每 2 小时";
}

export function resolveTianjiaoPatrolModeState(
  patrolConfig?: Record<string, unknown> | null,
  controlMode?: Record<string, unknown> | null,
): TianjiaoPatrolModeState {
  const hasBackendCfg = patrolConfig?.ok === true && typeof patrolConfig.autoEnabled === "boolean";
  const autoEnabled = hasBackendCfg ? patrolConfig.autoEnabled === true : controlMode?.configuredMode === "AUTO";
  const known = hasBackendCfg || autoEnabled || controlMode?.configuredMode === "MONITOR_ONLY";
  const activeCfg = hasBackendCfg ? patrolConfig : controlMode;
  const isTimedTask = activeCfg?.scheduleType === "DAILY_TIMES";
  const scheduleLabel = autoEnabled ? formatPatrolSchedule(activeCfg) : "";
  const backendCanManual =
    hasBackendCfg && typeof patrolConfig?.canManualPatrol === "boolean" ? patrolConfig.canManualPatrol === true : true;
  const canManualPatrol = backendCanManual && controlMode?.eStopActive !== true;
  return { known, autoEnabled, isTimedTask, scheduleLabel, canManualPatrol };
}

const PATROL_KIND_ORDER: Record<string, number> = { alert: 0, advice: 1, unknown: 2, clear: 3 };

export function prioritizeTianjiaoPatrolItems<T extends { kind: string; name: string }>(items: readonly T[]): T[] {
  return [...items].sort((left, right) => {
    const rankDiff = (PATROL_KIND_ORDER[left.kind] ?? 9) - (PATROL_KIND_ORDER[right.kind] ?? 9);
    return rankDiff !== 0 ? rankDiff : left.name.localeCompare(right.name, "zh-CN", { numeric: true });
  });
}
