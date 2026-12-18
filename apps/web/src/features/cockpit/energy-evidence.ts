import { cockpitRequest } from "./cockpit-api";

export type Row = Record<string, unknown>;
export type Period = "day" | "week" | "month" | "year";
const day = 86_400_000;
const hour = 3_600_000;

export function numberOf(v: unknown): number | null {
  if (typeof v === "string" && /^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(v.trim())) v = Number(v);
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

export function rows(v: unknown): Row[] {
  return Array.isArray(v) ? v.filter(r => r && typeof r === "object" && !Array.isArray(r)) : [];
}

export function chinaDate(offset = 0, now = Date.now()) {
  return new Date(now + 8 * hour + offset * day).toISOString().slice(0, 10);
}

export function chinaTime(value: unknown) {
  const ts = numberOf(value);
  return ts && ts > 0 && ts < 8e15 ? new Date(ts + 8 * hour).toISOString().slice(0, 16).replace("T", " ") : "—";
}

function midnight(date: string) {
  const ts = Date.parse(date + "T00:00:00+08:00");
  return Number.isFinite(ts) && chinaDate(0, ts) === date ? ts : NaN;
}

export function periodWindow(period: Period, now = Date.now()) {
  const days = { day: 1, week: 7, month: 30, year: 365 }[period];
  return { from: midnight(chinaDate(1 - days, now)), to: now,
    gran: period === "day" ? "hour" : period === "year" ? "month" : "day" };
}

export function verificationWindows(dates: Record<"baselineFrom" | "baselineTo" | "verifyFrom" | "verifyTo", string>) {
  const baseline = { from: midnight(dates.baselineFrom), to: midnight(dates.baselineTo) + day, gran: "day" };
  const verify = { from: midnight(dates.verifyFrom), to: midnight(dates.verifyTo) + day, gran: "day" };
  if (![baseline, verify].every(w => w.to > w.from && w.to - w.from <= 366 * day)) {
    throw Error("请填写有效的起止日期，每段最多 366 天。");
  }
  if (baseline.to > verify.from) throw Error("基线期必须早于核验期，两个时段不可重叠。");
  if (verify.to > midnight(chinaDate())) throw Error("核验期请选择已结束的完整自然日。");
  return { baseline, verify };
}

type WindowRange = ReturnType<typeof periodWindow>;

// The comprehensive endpoint has no root siteId field. Ask for the authorized
// subtree and check both the response interval and the site of each meter.
export function checkedRollup(data: Row | null, site: string, range: WindowRange): Row {
  if (!site || !data || data.forbidden || data.error || data.ok === false || data.includeDescendants !== true ||
      data.from !== range.from || data.to !== range.to || data.granularity !== range.gran ||
      (data.siteId && data.siteId !== site) || !Array.isArray(data.devices)) {
    throw Error("未能核对当前项目空间和统计时段，请检查授权或重新加载。");
  }
  const scope = new Set(rows(data.breakdown).map(r => r.assetId).filter(Boolean));
  if (!scope.has(site) || rows(data.devices).some(r => !scope.has(r.site))) {
    throw Error("表计归属与项目空间范围不一致，已停止汇总。");
  }
  if ((data.coverage as Row | null)?.truncated) throw Error("项目空间记录未取全，已停止汇总。");
  return data;
}

export async function fetchRollup(siteId: string, range: WindowRange) {
  if (!siteId || siteId === "all" || !(range.to > range.from)) throw Error("请选择具体项目空间和有效时段。");
  const qs = new URLSearchParams({ siteId, from: String(range.from), to: String(range.to),
    gran: range.gran, includeDescendants: "true", groupBy: "childAsset" });
  const result = await cockpitRequest("GET", "/api/energy/comprehensive?" + qs);
  if (!result.ok) throw Error("项目空间计量读取失败，请检查权限或稍后重试。");
  return checkedRollup(result.data, siteId, range);
}

// /health-audit populates missing records. Only the clean-only endpoint avoids this write.
export async function fetchCleanFeatures(siteId: string) {
  const result = await cockpitRequest("GET", "/api/energy/features-15m/rl-dataset?" +
    new URLSearchParams({ siteId, limit: "96" }));
  return result.ok && result.data?.siteId === siteId ? result.data : null;
}

export function recentPoints(data: Row | null, site: string, hours: number, now = Date.now()) {
  const times = new Map<number, Row>();
  for (const r of rows(data?.items)) {
    const ts = numberOf(r.bucketTsMs ?? r.tsMs);
    if (ts == null || ts > now || ts <= now - hours * hour || r.dqFlag !== 0 || r.siteId !== site ||
        (r.windowMin != null && r.windowMin !== 15)) continue;
    times.set(ts, r);
  }
  return [...times].sort(([a], [b]) => a - b).map(([ts, row]) => ({ ts, row }));
}

export function scopedRecords(value: unknown, site: string, customer?: string | null) {
  return rows(value).filter(r => site && r.siteId === site && (!customer || r.customerId === customer));
}

export function verifiedRows(data: Row | null, site: string, customer?: string | null) {
  if (data?.readOnly !== true) return [];
  return scopedRecords(data.verifiedRecords, site, customer).filter(r => r.status === "verified" &&
    !!r.id && (numberOf(r.verifiedSavingKwh) != null || numberOf(r.verifiedSavingYuan) != null));
}

// verifyPrescriptionSaving stores 30-day equivalents and writes two zeroes when
// no actual usage was returned. Neither a zero nor signed savings can be inferred then.
export function verifiedAmounts(r?: Row) {
  const kwh = numberOf(r?.verifiedSavingKwh);
  const yuan = numberOf(r?.verifiedSavingYuan);
  if (kwh == null || (kwh === 0 && !yuan)) return { kwh: null, yuan: null };
  return { kwh, yuan };
}

export function electricBills(data: Row | null, site: string, customer: string | null | undefined, period: string) {
  if (!period || data?.period !== period) return [];
  return scopedRecords(data.items, site, customer).filter(r => r.energy === "elec");
}

export function inletTotal(items: Row[], key: string) {
  const bills = items.filter(r => r.status === "issued" || r.status === "paid");
  if (bills.some(r => (numberOf(r.meterLevel) ?? 0) < 1)) return null;
  const active = bills.filter(r => numberOf(r.meterLevel) === 1);
  if (!active.length || active.some(r => !r.deviceId || numberOf(r[key]) === null) ||
      new Set(active.map(r => r.deviceId)).size !== active.length) return null;
  return active.reduce((sum, r) => sum + cents(numberOf(r[key])!), 0) / 100;
}

export function meterPairs(baseline: Row, verify: Row) {
  const physical = (data: Row) => rows(data.devices).filter(r => r.id && r.site && r.virtual === false &&
    r.kind === "elec" && (r.unit === "kW·h" || r.unit === "kWh") && r.counted === true);
  const base = physical(baseline), actual = physical(verify);
  function reading(row: Row, data: Row) {
    const days = (Number(data.to) - Number(data.from)) / day;
    const kwh = numberOf(row.usage);
    const hours = numberOf(row.hours);
    const valid = days > 0 && Number.isInteger(days) && kwh != null && kwh >= 0 &&
      (numberOf(row.points) ?? 0) > 0 && hours === days * 24;
    return { days, hours, kwh: valid ? kwh : null };
  }
  return base.flatMap(r => {
    const found = actual.filter(other => other.id === r.id && other.site === r.site);
    if (found.length !== 1 || base.filter(other => other.id === r.id).length !== 1) return [];
    return [{ id: String(r.id), site: String(r.site), name: String(r.label || r.name || r.id),
      baseline: reading(r, baseline), verify: reading(found[0]!, verify) }];
  });
}

// Round ties away from zero for credits and debits, including binary drift
// introduced by multiplying a decimal tariff by a meter delta.
function rounded(value: number) {
  const magnitude = Math.abs(value);
  const integral = Math.round(magnitude + magnitude * Number.EPSILON);
  return integral ? Math.sign(value) * integral : 0;
}

function cents(yuan: number) {
  return rounded(yuan * 100);
}

export function shares(yuan: number | null, percent: number | null) {
  if (yuan == null || percent == null || !Number.isFinite(percent) || percent < 0 || percent > 100) return null;
  const total = cents(yuan);
  if (!Number.isSafeInteger(total)) return null;
  const service = rounded(total * percent / 100);
  return { service: service / 100, owner: (total - service) / 100 };
}

export function trial(meter: ReturnType<typeof meterPairs>[number], price: number | null, share: number | null) {
  const { baseline, verify } = meter;
  if (baseline.kwh == null || verify.kwh == null) return null;
  const equivalent = rounded(baseline.kwh * 1000 * verify.days / baseline.days) / 1000;
  const delta = rounded((equivalent - verify.kwh) * 1000) / 1000;
  if (!Number.isSafeInteger(rounded(delta * 1000))) return null;
  const fee = price != null && Number.isFinite(price) && price >= 0 ? cents(delta * price) / 100 : null;
  if (fee != null && !Number.isSafeInteger(cents(fee))) return null;
  return { equivalent, delta, fee, split: shares(fee, share) };
}

export function evidenceCsv(data: (string | number | null | undefined)[][]) {
  return "\ufeff" + data.map(line => line.map(value => {
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
    const text = String(value ?? "").replace(/[\r\n]+/g, " ");
    return '"' + (/^\s*[=+@-]/.test(text) ? "'" : "") + text.replaceAll('"', '""') + '"';
  }).join(",")).join("\r\n");
}
