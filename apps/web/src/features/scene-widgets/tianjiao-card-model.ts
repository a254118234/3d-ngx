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
