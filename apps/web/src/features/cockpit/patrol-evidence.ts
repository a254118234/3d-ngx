export interface TrendPatrolEvidence {
  siteId?: string;
  status?: string;
  source?: string;
  fetchedAt?: string;
  requestId?: string;
  dq?: Record<string, unknown>;
  dataQuality?: Record<string, unknown>;
  prediction?: Record<string, unknown>;
  predictions?: Record<string, unknown>;
  constraint?: Record<string, unknown>;
  constrained?: Record<string, unknown>;
  mpc?: Record<string, unknown>;
  archive?: Record<string, unknown>;
  [key: string]: unknown;
}

export function evidencePart(evidence: TrendPatrolEvidence | null | undefined, ...keys: string[]) {
  let current: unknown = evidence;
  for (const key of keys) {
    if (!current || typeof current !== "object" || Array.isArray(current)) return null;
    current = (current as Record<string, unknown>)[key];
  }
  return current && typeof current === "object" && !Array.isArray(current)
    ? current as Record<string, unknown>
    : null;
}

export function evidenceNumber(value: unknown) {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}

export function evidenceText(value: unknown) {
  const text = String(value ?? "").trim();
  return text && text !== "null" && text !== "undefined" ? text : "";
}

export function evidenceStatus(value: unknown) {
  const text = evidenceText(value).toLowerCase();
  return ["ready", "ok", "available", "complete", "partial"].includes(text) ? "ready" : text;
}

export function formatEvidenceNumber(value: unknown, unit = "", digits = 1) {
  const number = evidenceNumber(value);
  return number == null ? "" : `${number.toFixed(digits)}${unit}`;
}
