import { cockpitRequest, type CockpitApiResult } from "./cockpit-api";
import { recentPoints } from "./energy-evidence";

export type OpsRow = Record<string, unknown>;
export const isUuid = (id: unknown): id is string =>
  typeof id === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id);
const record = (value: unknown): OpsRow =>
  value && typeof value === "object" && !Array.isArray(value) ? value as OpsRow : {};

export function inventory(siteId: string, result: CockpitApiResult) {
  const data = result.ok ? result.data : null;
  if (!data || data.siteId !== siteId || data.forbidden || data.includeDescendants === false ||
    !Array.isArray(data.data)) return null;
  const rows: OpsRow[] = data.data;
  const byId = new Map(rows.map(row => [String(row?.id ?? ""), row]));
  if (byId.has("") || byId.size !== rows.length) return null;
  const complete = data.includeDescendants === true && !data.hasNext && !data.truncated &&
    rows.length === data.totalElements && rows.every(row => isUuid(row.id));
  return { rows, byId, complete };
}

export function matchesDevice(row: OpsRow, device?: OpsRow) {
  return !!device && device.id === (row.originatorId ?? row.deviceId) &&
    (!row.siteId || row.siteId === device.siteId);
}

const powerKeys = ["active_power_kw", "power_total", "system_power_kw", "power_kw", "load_power_kw"];
const outKeys = ["outlet_water_temp_c", "water_out_temp", "supply_temp_c"];
const inKeys = ["inlet_water_temp_c", "water_in_temp", "return_temp_c"];
const keys = ["sys_run_state", "running", "sys_fault_level", "alarm_active", "alarm_code", "alarm_lock",
  ...Array.from({ length: 5 }, (_, i) => "alarm_code_" + (i + 1)),
  ...powerKeys, ...outKeys, ...inKeys, "ambient_temp_c", "ambient_temp", "pump_freq",
  "sys_setpoint", "compressors_running", "unit_switch", "sys_switch", "load_rate",
  "temperature", "humidity", "pressure", "flow_rate", "energy_total", "total_kwh"];

// The same read-only entityList query as the site editor. Request only authorized IDs,
// preserving each sample timestamp instead of using the fetch time as its reading time.
export async function readOpsTelemetry(rows: OpsRow[]) {
  const ids = rows.map(row => row.id).filter(isUuid);
  const latest = new Map<string, OpsRow>();
  if (!ids.length) return latest;
  const result = await cockpitRequest("POST", "/api/entitiesQuery/find", {
    entityFilter: { type: "entityList", entityType: "DEVICE", resolveMultiple: true, entityList: ids },
    pageLink: { page: 0, pageSize: ids.length }, entityFields: [], keyFilters: [],
    latestValues: keys.map(key => ({ type: "TIME_SERIES", key })),
  });
  if (result.ok && Array.isArray(result.data?.data)) {
    for (const row of result.data.data) {
      const id = row?.entityId?.id;
      if (row?.entityId?.entityType === "DEVICE" && ids.includes(id) && row.latest) {
        latest.set(id, record(row.latest.TIME_SERIES));
      }
    }
  }
  return latest;
}

function numeric(value: unknown) {
  if (typeof value !== "number" && !(typeof value === "string" && value.trim())) return null;
  return Number.isFinite(Number(value)) ? Number(value) : null;
}

export interface OpsFreshnessPolicy {
  realtimeSec?: number;
  envSec?: number;
  meterSec?: number;
}

// Age limits and sys_run_state codes follow EnergyScopeSummaryController.
// An empty selection of keys cannot prove the entire device is offline.
export function deviceEvidence(
  device: OpsRow,
  points: OpsRow | undefined,
  now: number,
  freshness?: OpsFreshnessPolicy | null,
) {
  const sig = String(device.type) + " " + String(device.name);
  const rtMs = Math.max(30, Number(freshness?.realtimeSec) || 90) * 1000;
  const envMs = Math.max(60, Number(freshness?.envSec) || 600) * 1000;
  const meterMs = Math.max(60, Number(freshness?.meterSec) || 3600) * 1000;
  const maxAge = /电表|电能|热量表|冷量表|能量表|meter/i.test(sig) ? meterMs :
    /气象|温湿度|环境|室外|sensor/i.test(sig) ? envMs : rtMs;
  let lastTs = 0;
  const values = new Map<string, unknown>();
  for (const [key, raw] of Object.entries(points ?? {})) {
    const { ts, value } = record(raw);
    if (typeof ts !== "number" || ts < 1 || !Number.isSafeInteger(ts) || ts > now + 5000 ||
      value == null || String(value).trim() === "") continue;
    lastTs = Math.max(lastTs, ts);
    if (now - ts <= maxAge) values.set(key, value);
  }
  function get(names: string[]) {
    for (const key of names) {
      const value = numeric(values.get(key));
      if (value !== null) return value;
    }
    return null;
  }
  const run = String(values.get("sys_run_state") ?? "").toUpperCase();
  const running = String(values.get("running") ?? "").toUpperCase();
  const unitSw = get(["unit_switch"]);
  const alarmCodeStr = String(values.get("alarm_code") ?? "").trim().toUpperCase();
  const alarmLocked = /^(?:true|1)$/i.test(String(values.get("alarm_lock") ?? ""));
  const stoppedPlcStandby = unitSw === 0 && !/^(?:1|TRUE)$/.test(running) && !alarmLocked &&
    !/^(?:FAULT|ERROR|[89]|4)$/.test(run) &&
    (!alarmCodeStr || alarmCodeStr === "NONE" || alarmCodeStr === "0" ||
      alarmCodeStr.startsWith("PLC_FLT_") || alarmCodeStr.startsWith("CARRIER_"));
  const fault = !stoppedPlcStandby && ((get(["sys_fault_level"]) ?? 0) >= 2 || /^(?:FAULT|ERROR|[89]|\d{2,}|4)$/.test(run)
    || /^(?:true|1)$/i.test(String(values.get("alarm_active"))));
  const warning = !stoppedPlcStandby && (get(["sys_fault_level"]) === 1 || [...values.keys()].some(key =>
    key.startsWith("alarm_code") && (get([key]) ?? 0) > 0));
  const state = fault ? "故障" : warning ? "告警" :
    /^(?:[23567]|RUNNING|RUN)$/.test(run) ? "运行中" : /^(?:[01]|STOPPED|IDLE)$/.test(run) ? "已停机" :
    !run && /^(?:1|TRUE)$/.test(running) ? "运行中" : !run && /^(?:0|FALSE)$/.test(running) ? "已停机" :
    values.size ? "有上报" : !points ? "待核实" : lastTs ? "已过期" : "测点缺报";
  return { lastTs, state, fault, warning, gap: !!points && values.size === 0, fresh: !!values.size,
    power: get(powerKeys), supply: get(outKeys), returnTemp: get(inKeys),
    ambient: get(["ambient_temp_c", "ambient_temp"]), frequency: get(["pump_freq"]) };
}

export function siteCapability(mode: OpsRow | null | undefined, siteId?: string) {
  const valid = isUuid(siteId) && mode?.siteId === siteId && mode.ok === true &&
    typeof mode.eStopActive === "boolean" && typeof mode.canSwitch === "boolean" &&
    ["MONITOR_ONLY", "SHADOW", "ADVISORY", "AUTO"].includes(String(mode.effectiveMode));
  const preview = !!valid && mode?.canSwitch === true && mode.eStopActive === false && mode.allowRemoteSwitch === true;
  return { valid, preview, send: preview && (mode.effectiveMode === "ADVISORY" ||
    (mode.effectiveMode === "AUTO" && mode.edgeHeartbeatFresh === true)) };
}

export function shadowData(data: OpsRow | null, siteId?: string, now = Date.now()) {
  if (!siteId || data?.ok !== true || !Array.isArray(data.items) || !data.items.length ||
      data.items.some(row => row?.siteId !== siteId)) return null;
  const rows = recentPoints(data, siteId, 24, now).map(({ ts, row }) => ({ ...row, bucketTsMs: ts } as OpsRow))
    .filter(row => Number.isFinite(row.actualPowerKw) && Number.isFinite(row.shadowOptimalKw) &&
      Number.isFinite(row.deltaSavingYuan));
  if (!rows.length) return null;
  return {
    rows,
    totalSavedYuan: rows.reduce((sum, r) => sum + Number(r.deltaSavingYuan), 0),
    totalEstSavingKwh: rows.reduce((sum, r) => sum + (Number(r.actualPowerKw) - Number(r.shadowOptimalKw)) / 4, 0),
  };
}
