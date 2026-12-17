import { isTianjiao } from "./plant-inventory";
import { inspectCoverage, type AnalysisScope } from "./analysis-evidence";
import { alarmEventTotal, fetchAlarmEvents, fetchControlTrajectories, fetchScopeSummary,
  fetchSiteDevices, type CockpitApiResult } from "./cockpit-api";
import { receiptOf } from "./admin-fields";
import type { FlowFocus } from "./CockpitFlow";

type Row = Record<string, unknown>;
const str = (v: unknown) => typeof v === "string" ? v.trim() : "";
const rows = (v: unknown): Row[] => Array.isArray(v)
  ? v.filter(r => !!r && typeof r === "object" && !Array.isArray(r)) : [];

export interface ShiftEntry extends FlowFocus {
  deviceId: string;
  name: string;
  alarms: number;
  unacknowledged: number;
  alarmName?: string;
  pending: number;
  advice?: string;
  receipt?: string;
  needsReview?: boolean;
  commandTime?: number;
}

export interface ShiftSources {
  inventory: CockpitApiResult;
  alerts: CockpitApiResult;
  overview: CockpitApiResult;
  summary: CockpitApiResult;
  commands: CockpitApiResult;
}

// Keep only events attributable to devices in the current inventory. A receipt is
// evidence of command state only. It cannot prove a change in energy consumption.
export function buildShiftReport(scope: AnalysisScope, data: ShiftSources, now: number) {
  const { inventory, alerts, overview, commands, summary } = data;
  const inv = inventory.ok ? inventory.data : null;
  const validInventory = inv?.siteId === scope.id && !inv?.forbidden && Array.isArray(inv?.data);
  const byId = new Map<string, ShiftEntry>();
  const owners = new Map<string, string>();
  const conflict = new Set<string>();
  if (validInventory) {
    for (const row of rows(inv.data)) {
      const id = str(row.id);
      if (!id || conflict.has(id)) continue;
      if (byId.has(id) && owners.get(id) !== str(row.siteId)) {
        byId.delete(id);
        conflict.add(id);
        continue;
      }
      owners.set(id, str(row.siteId));
      byId.set(id, { deviceId: id, name: str(row.label) || str(row.name) || "未命名设备",
        alarms: 0, unacknowledged: 0, pending: 0 });
    }
  }
  const inventoryComplete = validInventory && inv.includeDescendants === true && !inv.hasNext &&
    !inv.truncated && inv.totalElements === byId.size && (inv.data as unknown[]).length === byId.size;
  function resolve(row: Row) {
    const id = str(row.originatorId) || str(row.deviceId);
    const owner = owners.get(id);
    if (str(row.siteId) && (owner || scope.id) !== row.siteId) return;
    return byId.get(id);
  }
  const alarmRows = rows(alerts.data?.data);
  let alertsComplete = inventoryComplete && !alerts.data?.hasNext && !alerts.data?.truncated &&
    alarmEventTotal(alerts) === alarmRows.length;
  const seen = new Set<string>();
  for (const a of alerts.ok ? alarmRows : []) {
    const entry = resolve(a);
    const alarmId = str(a.id);
    if (!entry || a.cleared === true) continue;
    if (a.cleared !== false || !alarmId) { alertsComplete = false; continue; }
    if (seen.has(alarmId)) continue;
    seen.add(alarmId);
    entry.alarms++;
    if (!entry.alarmId || (a.acknowledged === false && !entry.unacknowledged)) {
      entry.alarmId = alarmId;
      entry.alarmName = str(a.type) || "设备报警";
    }
    if (a.acknowledged === false) entry.unacknowledged++;
  }
  const rx = overview.ok && overview.data?.readOnly === true ? overview.data : null;
  const rxRows = rows(rx?.prescriptions);
  let adviceComplete = inventoryComplete && rx?.readOnly === true && rx.snapshotComplete === true &&
    Array.isArray(rx.prescriptions) && rxRows.length === rx.prescriptions.length;
  const adviceIds = new Set<string>();
  for (const r of rxRows) {
    const entry = resolve(r);
    const id = str(r.id);
    if (!entry || r.status !== "pending") continue;
    if (!id) { adviceComplete = false; continue; }
    if (adviceIds.has(id)) continue;
    adviceIds.add(id);
    entry.pending++;
    entry.advice ||= str(r.title) || "待复核建议";
    entry.prescriptionId ||= id;
  }
  const commandRows = commands.ok ? rows(commands.data?.items) : [];
  for (const c of commandRows) {
    const entry = byId.get(str(c.deviceId));
    const time = c.tsMs;
    if (!entry || c.siteId !== scope.id || !str(c.commandId) ||
        typeof time !== "number" || !Number.isSafeInteger(time) || time <= (entry.commandTime || 0) ||
        time > now + 5000) continue;
    entry.commandId = str(c.commandId);
    entry.commandTime = time;
    const { label, flag } = receiptOf(c);
    entry.receipt = label;
    entry.needsReview = flag === "issue" || flag === "pending";
  }
  const entries = Array.from(byId.values()).sort((a, b) => b.unacknowledged - a.unacknowledged ||
    b.alarms - a.alarms || b.pending - a.pending || (b.commandTime || 0) - (a.commandTime || 0) ||
    a.name.localeCompare(b.name, "zh-CN", { numeric: true }));
  const latest = entries.reduce<ShiftEntry | undefined>((best, e) =>
    (e.commandTime || 0) > (best?.commandTime || 0) ? e : best, undefined);
  const coverage = inspectCoverage(scope, summary.ok ? summary.data : null, now);
  const metering = isTianjiao(scope.id)
    ? "水泵和关口电表待核实" : coverage?.powerTs ? "需核对基线和电价" : "关口计量待核对";
  return { scope, entries, coverage, updatedAt: now, metering, inventoryComplete, alertsComplete, adviceComplete,
    commandListAvailable: commands.ok && Array.isArray(commands.data?.items), latest,
    pending: adviceIds.size, active: seen.size };
}

export type ShiftReport = ReturnType<typeof buildShiftReport>;

export async function readShiftSources(scope: AnalysisScope, customerId?: string | null) {
  const [inventory, summary, alerts, commands] = await Promise.all([
    fetchSiteDevices(scope.id, customerId),
    fetchScopeSummary(scope.id, customerId, scope.type),
    fetchAlarmEvents({ customerId, tab: "active", pageSize: 200 }),
    fetchControlTrajectories(scope.id, 60),
  ]);
  return { inventory, summary, alerts, commands };
}

export function shiftCount(value: number, complete: boolean) {
  return complete ? String(value) : value ? "≥" + value : "待核对";
}

export function exportShiftCsv(report: ShiftReport, label: string) {
  const { scope, coverage, inventoryComplete, alertsComplete, adviceComplete } = report;
  const lines = [
    ["交接范围", label, scope.type, scope.id, "读取时间", new Date(report.updatedAt).toISOString()],
    ["近期上报/设备总数", coverage ? coverage.recent + "/" + coverage.total : "待核对",
      "计量", report.metering, "设备清单", inventoryComplete ? "已取全" : "未取全"],
    ["仅作交接，空白表示本批未匹配。回执只取最近 60 条中的每台最新记录，不作节能结算依据。"],
    ["设备", "设备ID", "未解除报警", "关联报警", "报警ID", "待复核建议", "关联建议", "处方ID", "指令状态", "指令ID", "指令时间"],
    ...report.entries.map(e => [e.name, e.deviceId, shiftCount(e.alarms, alertsComplete), e.alarmName,
      e.alarmId, shiftCount(e.pending, adviceComplete), e.advice, e.prescriptionId, e.receipt,
      e.commandId, e.commandTime ? new Date(e.commandTime).toISOString() : ""]),
  ];
  return "\ufeff" + lines.map(line => line.map(cell => {
    const raw = String(cell ?? "").replace(/[\r\n\t]/g, " ");
    const safe = /^\s*[=+@-]/.test(raw) ? "'" + raw : raw;
    return '"' + safe.replaceAll('"', '""') + '"';
  }).join(",")).join("\r\n");
}
