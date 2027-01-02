import { useEffect, useMemo, useState } from "react";
import type { LinkedScreenTarget } from "@idt/data-adapter";
import type { Device, TelemetryRecord } from "@idt/shared-types";
import { useDeviceHistory, type DeviceHistoryPoint, type DeviceHistoryWindow } from "../../hooks/useDeviceHistory";
import { useMetricDiagnoses } from "../../hooks/useMetricDiagnoses";
import { fetchAlarmEvents, fetchControlTrajectories, fetchDeviceFaultCodes, fetchVendorModels } from "../cockpit/cockpit-api";
import { isTianjiao } from "../cockpit/plant-inventory";
import { isStoppedPlcStandbyBucket } from "../hmi-editor/components/useHmiLiveTelemetry";
import { classifyRunStateFromTelemetry, FRESHNESS_TIER_SECONDS, hasStandbyInterlock } from "../../services/stats-bus/statsBus";
import { platformAuthedFetch } from "../../auth/platform-token-refresh";
import type { AuthHeadersConfig } from "../../core/vfsClient";
import { useStudioBusStore } from "../../stores/useStudioBusStore";
import styles from "./TianjiaoDeviceInspector.module.css";

export type LatestInput = Record<string, TelemetryRecord> | Map<string, TelemetryRecord>;
export type FaultRow = { code: string; title: string; desc: string; analysis: string; solution: string; source: string };
export type ManualRow = { title: string; model: string; modelId: string; manualId?: string; fileName?: string; isPdf?: boolean; download?: string };
export type PlcLedgerRow = [label: string, address: string, variable: string];
export type InspectorRunStatus = {
  tone: "running" | "fault" | "interlock" | "offline" | "idle";
  label: string;
  controlLabel?: string;
  offlineHint?: string;
};
export type DeviceActivityRow = { id: string; kind: "alarm" | "control"; title: string; detail: string; state: string; ts: number | null };

export const METRIC_LABELS: Record<string, [string, string]> = {
  power_total: ["总功率", "kW"], active_power_kw: ["有功功率", "kW"], power: ["功率", "kW"],
  water_out_temp: ["出水温度", "℃"], water_in_temp: ["回水温度", "℃"], temperature: ["温度", "℃"],
  outdoor_temp: ["室外温度", "℃"], load_rate: ["负荷率", "%"], cop_realtime: ["实时 COP", ""],
  active_energy_kwh: ["累计电量", "kWh"], heat_energy_total: ["累计热量", "kWh"], pump_freq: ["泵频率", "Hz"],
  current_a: ["运行电流", "A"], sys_run_state: ["运行状态", ""], alarm_code: ["故障码", ""],
};

export function readValuesAndTs(latest: LatestInput, deviceId: string): {
  values: Record<string, string | number | boolean>;
  lastTs: number | null;
} {
  const out: Record<string, string | number | boolean> = {};
  let lastTs: number | null = null;
  const noteTs = (rawTs: unknown) => {
    const n = Number(rawTs);
    if (!Number.isFinite(n) || n <= 0) return;
    const ms = n < 1_000_000_000_000 ? n * 1000 : n;
    if (lastTs === null || ms > lastTs) lastTs = ms;
  };
  const putPrimitive = (key: string, val: unknown) => {
    if (typeof val === "string" || typeof val === "number" || typeof val === "boolean") {
      out[key] = val;
    }
  };
  const put = (key: string, raw: unknown) => {
    if (raw && typeof raw === "object" && "value" in raw) {
      putPrimitive(key, (raw as { value: unknown }).value);
      noteTs((raw as { timestamp?: unknown; ts?: unknown }).timestamp ?? (raw as { ts?: unknown }).ts);
    } else {
      putPrimitive(key, raw);
    }
  };
  const prefix = `${deviceId}:`;
  if (latest instanceof Map) {
    const direct = latest.get(deviceId);
    if (direct && typeof direct === "object") Object.entries((direct as any).values ?? direct).forEach(([k, v]) => put(k, v));
    latest.forEach((v, k) => { if (k.startsWith(prefix)) put(k.slice(prefix.length), v); });
  } else {
    const direct = latest[deviceId];
    if (direct && typeof direct === "object") Object.entries((direct as any).values ?? direct).forEach(([k, v]) => put(k, v));
    Object.entries(latest).forEach(([k, v]) => { if (k.startsWith(prefix)) put(k.slice(prefix.length), v); });
  }
  return { values: out, lastTs };
}

export function resolveInspectorRunStatus(
  device: Pick<Device, "name" | "label" | "type">,
  values: Record<string, unknown>,
  lastTs: number | null,
  nowMs = Date.now(),
): InspectorRunStatus {
  const sig = `${device.name} ${device.label ?? ""} ${device.type}`;
  const thresholdSec = /电表|能量表|热量表|meter/i.test(sig)
    ? FRESHNESS_TIER_SECONDS.metering
    : /温湿度|传感|sensor/i.test(sig)
      ? FRESHNESS_TIER_SECONDS.sensor
      : FRESHNESS_TIER_SECONDS.realtime;
  if (lastTs !== null && nowMs - lastTs > thresholdSec * 1000) {
    const offlineMin = Math.max(1, Math.round((nowMs - lastTs) / 60_000));
    return {
      tone: "offline",
      label: "通讯离线",
      offlineHint: `数据已停报约 ${offlineMin} 分钟（阈值 ${thresholdSec}s），下方为停报前留存快照。`,
    };
  }
  const controlLabel =
    values.remote_mode === undefined || values.remote_mode === null
      ? undefined
      : Boolean(values.remote_mode) && String(values.remote_mode) !== "0" && String(values.remote_mode) !== "false"
        ? "可远控"
        : "就地手动";
  if (hasStandbyInterlock(values)) {
    return { tone: "interlock", label: "已停机 · 系统联锁", controlLabel: "系统联锁闭锁" };
  }
  const state = classifyRunStateFromTelemetry(values);
  if (state === "FAULT") return { tone: "fault", label: "故障保护", controlLabel };
  if (state === "RUNNING") return { tone: "running", label: "运行中", controlLabel };
  if (state === "STOPPED") return { tone: "idle", label: "已停机", controlLabel };
  return { tone: "idle", label: Object.keys(values).length ? "在线监测" : "待接网关", controlLabel };
}

export function metricDefs(device: Device, values: Record<string, unknown>): Array<{ key: string; label: string; unit: string }> {
  const sig = `${device.name} ${device.label ?? ""} ${device.type}`.toLowerCase();
  const preferred = /热泵|冷机|chiller|heat.?pump/.test(sig)
    ? ["power_total", "water_out_temp", "water_in_temp", "load_rate", "cop_realtime"]
    : /水泵|pump/.test(sig) ? ["power", "pump_freq", "water_out_temp", "current_a"]
      : /电表|能量表|meter/.test(sig) ? ["active_power_kw", "active_energy_kwh"]
        : ["power", "temperature", "water_out_temp", "water_in_temp"];
  const fromDevice = (device.points ?? []).map((point) => point.key);
  const keys = [...preferred, ...fromDevice, ...Object.keys(values)].filter((key, index, all) => all.indexOf(key) === index);
  return keys.slice(0, 6).map((key) => {
    const point = (device.points ?? []).find((item) => item.key === key);
    const [label, unit] = METRIC_LABELS[key] ?? [point?.label ?? key, point?.unit ?? ""];
    return { key, label, unit: point?.unit ?? unit };
  });
}

export function numberValue(value: unknown): number | null {
  const parsed = Number(value);
  return value === "" || value === null || value === undefined || !Number.isFinite(parsed) ? null : parsed;
}

export function formatValue(value: unknown, unit = "") {
  const n = numberValue(value);
  return n === null ? String(value ?? "—") : `${n.toFixed(Math.abs(n) >= 100 ? 0 : 1)}${unit ? ` ${unit}` : ""}`;
}

export function summarizeSeries(points: DeviceHistoryPoint[]) {
  const values = points.map((point) => point.value).filter(Number.isFinite);
  if (!values.length) return { current: null, mean: null, max: null, min: null };
  return {
    current: values[values.length - 1],
    mean: values.reduce((sum, value) => sum + value, 0) / values.length,
    max: Math.max(...values),
    min: Math.min(...values),
  };
}

export function normalizeFaultCodeRows(payload: unknown): FaultRow[] {
  if (Array.isArray(payload)) return normalizeFaultCodeRows({ data: payload });
  const object = payload && typeof payload === "object" ? payload as Record<string, unknown> : {};
  const source = Array.isArray(object.entries) ? object.entries : Array.isArray(object.items) ? object.items : Array.isArray(object.data) ? object.data : [];
  const rows: FaultRow[] = [];
  source.forEach((raw) => {
    if (!raw || typeof raw !== "object") return;
    const item = raw as Record<string, unknown>;
    const codes = Array.isArray(item.codes) ? item.codes : [item.code];
    codes.forEach((codeRaw) => {
      const code = String(codeRaw ?? "").trim().toUpperCase();
      if (!code || code === "NONE" || code === "0") return;
      rows.push({
        code,
        title: String(item.shortTitle ?? item.title ?? item.name ?? "设备保护告警"),
        desc: String(item.desc ?? item.description ?? item.meaning ?? "设备上报故障代码"),
        analysis: String(item.analysis ?? item.cause ?? "请结合厂家型号和运行测点核查"),
        solution: String(item.solution ?? item.action ?? "请参照原厂手册故障诊断章节处理"),
        source: String(item.modelName ?? item.source ?? item.docRef ?? "厂商故障码字典"),
      });
    });
  });
  return rows.filter((row, index, all) => all.findIndex((item) => item.code === row.code) === index);
}

function readActivityRows(payload: unknown): Record<string, unknown>[] {
  if (!payload || typeof payload !== "object") return [];
  const body = payload as Record<string, unknown>;
  const rows = Array.isArray(body.data) ? body.data : Array.isArray(body.items) ? body.items : [];
  return rows.filter((row): row is Record<string, unknown> => Boolean(row && typeof row === "object"));
}

function activityTimestamp(value: unknown): number | null {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return null;
  return number < 1_000_000_000_000 ? number * 1000 : number;
}

export function normalizeDeviceActivity(
  alarmsPayload: unknown,
  controlsPayload: unknown,
  deviceId: string,
  siteId?: string | null,
): DeviceActivityRow[] {
  const wantedDevice = deviceId.trim().toLowerCase();
  const wantedSite = String(siteId ?? "").trim().toLowerCase();
  const inScope = (row: Record<string, unknown>, id: unknown) => {
    const rowSite = String(row.siteId ?? "").trim().toLowerCase();
    return String(id ?? "").trim().toLowerCase() === wantedDevice && (!wantedSite || rowSite === wantedSite);
  };
  const alarms = readActivityRows(alarmsPayload).filter((row) => inScope(row, row.originatorId ?? row.deviceId));
  const controls = readActivityRows(controlsPayload).filter((row) => inScope(row, row.deviceId));
  const rows: DeviceActivityRow[] = [
    ...alarms.map((row) => ({
      id: String(row.id ?? `alarm-${row.createdTime ?? row.createdTs ?? "unknown"}`), kind: "alarm" as const,
      title: String(row.title ?? row.name ?? row.type ?? "设备告警"), detail: String(row.message ?? row.description ?? row.alarmCode ?? "告警记录"),
      state: row.cleared === true ? "已解除" : row.acknowledged === true ? "已确认" : "未解除",
      ts: activityTimestamp(row.createdTime ?? row.createdTs ?? row.ts),
    })),
    ...controls.map((row) => ({
      id: String(row.commandId ?? row.id ?? `control-${row.createdTime ?? row.createdTs ?? "unknown"}`), kind: "control" as const,
      title: String(row.actionLabel ?? row.action ?? row.kind ?? "受控操作"), detail: String(row.reason ?? row.paramKey ?? row.targetState ?? "控制轨迹"),
      state: String(row.receiptState ?? row.status ?? (row.ok === true ? "已受理" : "待核实")),
      ts: activityTimestamp(row.createdTime ?? row.createdTs ?? row.ts ?? row.commandTime),
    })),
  ];
  return rows.sort((a, b) => (b.ts ?? 0) - (a.ts ?? 0)).slice(0, 50);
}

function renderSparkline(points: DeviceHistoryPoint[]) {
  if (points.length < 2) return <div className={styles.emptyChart}>暂无足够的历史采样</div>;
  const width = 360;
  const height = 112;
  const min = Math.min(...points.map((point) => point.value));
  const max = Math.max(...points.map((point) => point.value));
  const range = max - min || 1;
  const path = points.map((point, index) => {
    const x = (index / (points.length - 1)) * width;
    const y = height - ((point.value - min) / range) * (height - 12) - 6;
    return `${index ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");
  return <svg className={styles.chart} viewBox={`0 0 ${width} ${height}`} role="img" aria-label="近24小时趋势"><path d={path} fill="none" stroke="#35d2ff" strokeWidth="2.5" /></svg>;
}

/**
 * 设备与厂商型号库的匹配依据（2027-01-03 去掉写死的「热泵|开利|水泵」）。
 *
 * <p>旧写法只要设备名里有「热泵」就把所有带手册的型号都配上去，
 * 水泵会看到热泵手册，换一个项目又全都配不上。现在只看数据：
 * 设备名、型号属性、铭牌里出现了型号名、型号编码或厂商名，才算匹配。
 */
export function deviceModelNeedle(device: Device): string {
  const attrs = (((device as unknown as { attributes?: Record<string, unknown> }).attributes) ?? {}) as Record<string, unknown>;
  const techSpec = (attrs.techSpec && typeof attrs.techSpec === "object" ? attrs.techSpec : {}) as Record<string, unknown>;
  return [
    device.name, device.label, device.type,
    attrs.model, attrs.modelName, attrs.modelSpec, attrs.vendor, attrs.vendorName, attrs.manufacturer,
    techSpec.model, techSpec.modelSpec, techSpec.vendor,
  ].filter((item) => typeof item === "string" && item.trim()).join(" ").toLowerCase();
}

export function vendorModelMatches(model: Record<string, unknown>, needle: string): boolean {
  const vendor = model.vendor && typeof model.vendor === "object" ? (model.vendor as Record<string, unknown>).name : model.vendor;
  return [model.name, model.code, model.vendorName, vendor, model.brand]
    .map((item) => (typeof item === "string" ? item.trim().toLowerCase() : ""))
    .some((item) => item.length >= 2 && needle.includes(item));
}

export function normalizeManualRows(payload: unknown, device: Device): ManualRow[] {
  const object = payload && typeof payload === "object" ? payload as Record<string, unknown> : {};
  const models = Array.isArray(object.models) ? object.models : [];
  const needle = deviceModelNeedle(device);
  return models.flatMap((raw) => {
    if (!raw || typeof raw !== "object") return [];
    const model = raw as Record<string, unknown>;
    const modelName = String(model.name ?? model.code ?? "原厂型号");
    const manuals = Array.isArray(model.manuals) ? model.manuals : [];
    if (!manuals.length || !vendorModelMatches(model, needle)) return [];
    return manuals.slice(0, 4).map((manual) => {
      const item = manual && typeof manual === "object" ? manual as Record<string, unknown> : {};
      const fileName = String(item.fileName ?? item.name ?? "manual.pdf");
      const contentType = String(item.contentType ?? "");
      return {
        title: String(item.title ?? item.name ?? "原厂手册"),
        model: modelName,
        modelId: String(model.id ?? ""),
        manualId: String(item.id ?? ""),
        fileName,
        isPdf: /\.pdf$/i.test(fileName) || contentType.includes("pdf") || !item.fileName,
        download: typeof item.downloadUrl === "string" ? item.downloadUrl : undefined,
      };
    });
  }).slice(0, 4);
}

export function extractVendorFaultRows(payload: unknown, device: Device): FaultRow[] {
  const object = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
  const models = Array.isArray(object.models) ? object.models : [];
  const needle = deviceModelNeedle(device);
  const entries = models.flatMap((raw) => {
    if (!raw || typeof raw !== "object") return [];
    const model = raw as Record<string, unknown>;
    const modelName = String(model.name ?? model.code ?? "");
    if (!vendorModelMatches(model, needle)) return [];
    const list = Array.isArray(model.faultCodes) ? model.faultCodes : [];
    return list.map((fc) => (fc && typeof fc === "object" ? { ...(fc as Record<string, unknown>), modelName } : fc));
  });
  return normalizeFaultCodeRows({ entries });
}

export function resolveDevicePlcLedger(
  device: Pick<Device, "name" | "label" | "type"> & { attributes?: Record<string, unknown> },
  siteId?: string | null,
): PlcLedgerRow[] {
  const explicit = device.attributes?.plcRegisters;
  if (Array.isArray(explicit)) {
    const configured = explicit
      .map((row): PlcLedgerRow | null => {
        if (Array.isArray(row) && row.length >= 3) {
          return [String(row[0]), String(row[1]), String(row[2])];
        }
        if (row && typeof row === "object") {
          const rec = row as Record<string, unknown>;
          if (rec.label && rec.address) return [String(rec.label), String(rec.address), String(rec.variable ?? "—")];
        }
        return null;
      })
      .filter((row): row is PlcLedgerRow => Boolean(row));
    if (configured.length) return configured;
  }

  const nm = `${device.name} ${device.label ?? ""} ${device.type}`;
  if (!isTianjiao(siteId ?? undefined) && !/开利|carrier|30rq|g120c|lf221|s7-200/i.test(nm)) return [];
  const numM = nm.match(/(\d+)\s*#/);
  const slot = numM ? Math.max(1, Number(numM[1])) : 1;

  if (/热泵|冷机|开利|carrier|chiller/i.test(nm)) {
    const uMap = [
      "11(一系统1#·139XMSA)", "12(一系统2#·139XMSA)", "13(一系统3#·139XMSA)",
      "14(一系统4#·139XMSA)", "15(一系统5#·139XMSA)", "21(二系统1#·065VHS)",
      "22(二系统2#·065VHS)", "23(二系统3#·065VHS)", "24(二系统4#·065VHS)",
    ];
    const swVd = 2600 + (slot - 1) * 6;
    const mdVd = 2602 + (slot - 1) * 6;
    const fltVd = 2604 + (slot - 1) * 6;
    const sysNo = slot <= 5 ? 1 : 2;
    const uTag = (uMap[slot - 1] || "11").slice(0, 2);
    const rstBit = sysNo === 1 ? slot - 1 : slot - 6;
    return [
      ["机组PLC映射槽位", uMap[slot - 1] || `${slot}#`, sysNo === 1 ? "1#进线柜供电" : "2#进线柜供电"],
      ["单机开关与模式字", `VW${swVd} / VW${mdVd}`, `u${uTag}_sw / u${uTag}_md`],
      ["单机故障与40057复位", `VW${fltVd} / ${sysNo === 1 ? "VW3028" : "VW3030"}.b${rstBit}`, `u${uTag}_flt / ${sysNo === 1 ? "s1" : "s2"}_rst_word`],
      [`${sysNo === 1 ? "一" : "二"}系统6时段计划/手动设定`, sysNo === 1 ? "VD114(自动) / VD124(手)" : "VD2224(自动) / VD128(手)", `per1~6_temp_sp / ${sysNo === 1 ? "s1" : "s2"}_temp_sp`],
      [`${sysNo === 1 ? "一" : "二"}系统进/出水温度实测`, sysNo === 1 ? "VD3020 / VD4168" : "VD3024 / VD4188", `${sysNo === 1 ? "s1" : "s2"}_out_temp (°C)`],
      ["系统手自动 / 夜间休眠", `V1004.${sysNo - 1} / V1006.0`, `${sysNo === 1 ? "s1" : "s2"}_auto_cmd / night_run_sel`],
    ];
  }
  if (/水泵|循环泵|pump/i.test(nm)) {
    const is2 = slot === 2;
    return [
      ["变频器就绪/运行/故障位", is2 ? "VB1100.3~5" : "VB1100.0~2", "pumps_stat_b (G120C)"],
      ["变频运行频率反馈", is2 ? "VD1136 (REAL)" : "VD1124 (REAL)", is2 ? "p2_freq_fb (Hz)" : "p1_freq_fb (Hz)"],
      ["变频目标频率给定", is2 ? "VD136 (REAL)" : "VD132 (REAL)", is2 ? "p2_freq_sp · 可读写" : "p1_freq_sp · 可读写"],
      ["PLC低频保护下限值", is2 ? "VD148 (REAL)" : "VD144 (REAL)", is2 ? "p2_min_freq (Hz)" : "p1_min_freq (Hz)"],
      ["水泵电流与恒压PID", is2 ? "VD1140 / VD312~320" : "VD1128 / VD300~308", is2 ? "p2_curr_fb / p2_pid_p,i,d" : "p1_curr_fb / p1_pid_p,i,d"],
      ["变频器故障远程复位", is2 ? "V1010.5 (Bit位)" : "V1010.4 (Bit位)", is2 ? "p2_rst_cmd · 脉冲写1" : "p1_rst_cmd · 脉冲写1"],
    ];
  }
  if (/蝶阀|阀门|valve/i.test(nm)) {
    const fbVd = 3046 + (slot - 1) * 4;
    const autoVd = slot <= 4 ? 184 + (slot - 1) * 4 : 278 + (slot - 5) * 4;
    const spVd = 152 + (slot - 1) * 4;
    return [
      ["海林EDF阀位开度反馈", `VD${fbVd} (REAL)`, `valv${slot}_fb (0~100%)`],
      ["自动/手动目标开度给定", `VD${autoVd}(自动) / VD${spVd}(手)`, `valv${slot}_auto_sp / valv${slot}_sp`],
      ["阀门回路PLC手自动位", "V1000.2 (VB1000.2)", "valv_auto_cmd · 可读写"],
    ];
  }
  if (/热量表/i.test(nm)) {
    return [
      ["超声波累计总供热量", "VD3078 (REAL)", "heat_total (GJ · ÷3.6=MWh)"],
      ["超声波直读瞬时热功率", "VD3162 (REAL)", "heat_power (kW)"],
      ["超声波直读瞬时总流量", "VD3082 (REAL)", "heat_flow (m³/h)"],
      ["热量表一次侧供/回水温", "VD3086 / VD3090 (REAL)", "heat_sup_temp / heat_ret_temp (°C)"],
    ];
  }
  if (/电表|进线|计量|meter/i.test(nm)) {
    const is2 = slot === 2;
    return is2
      ? [
          ["2#进线累计正向有功电能", "VD3154 (REAL)", "elec_kwh2 (kWh)"],
          ["2#进线直读瞬时有功功率", "VD3150 (REAL)", "elec_p2 (kW)"],
          ["供电承载主回路边界", "二系统6#~9#小热泵组", "4×开利30RQ065VHS独立计量"],
          ["全站双表合计功率/电能", "VD3166 / VD3158 (REAL)", "elec_total_kw / elec_total_kwh"],
        ]
      : [
          ["1#进线累计正向有功电能", "VD3122 (REAL)", "elec_kwh1 (kWh)"],
          ["1#进线直读瞬时有功功率", "VD3118 (REAL)", "elec_p1 (kW)"],
          ["供电承载主回路边界", "一系统1#~5#大热泵+双循环泵", "边缘自动扣减双泵辅机功率"],
          ["全站双表合计功率/电能", "VD3166 / VD3158 (REAL)", "elec_total_kw / elec_total_kwh"],
        ];
  }
  if (/网关|plc|控制柜|gateway/i.test(nm)) {
    return [
      ["蓝蜂工业边缘网关型号", "LF221 (v3.5.37)", "SN: 211126091085"],
      ["西门子S7-200 SMART地址", "192.168.2.1:102", "196/196点 AI_FULL_200 (20s)"],
      ["供回水恒压差目标设定", "VD140 (REAL)", "const_press_sp (kPa) · 可读写"],
      ["6时段供温曲线与PLC时钟", "VW48~VD82 / VW3032~3044", "per1~6_temp_sp / plc_rtc_str"],
      ["电源/高低温压12路报警字", "VB1072 / VB1070 / VB1071", "alm_pwr_b / alm_hi_b / alm_lo_b"],
    ];
  }
  return [];
}

export interface TianjiaoDeviceInspectorProps {
  device: Device;
  latest: LatestInput;
  siteId?: string | null;
  linkedScreens?: LinkedScreenTarget[];
  onOpenLinkedScreen?: (target: LinkedScreenTarget) => void;
  onClose: () => void;
}

export function TianjiaoDeviceInspector({
  device,
  latest,
  siteId,
  linkedScreens = [],
  onOpenLinkedScreen,
  onClose,
}: TianjiaoDeviceInspectorProps) {
  const auth = useStudioBusStore((state) => state.auth as AuthHeadersConfig);
  const [tab, setTab] = useState<"trend" | "health" | "activity">("trend");
  const [activeMetric, setActiveMetric] = useState("");
  const [historyWindow, setHistoryWindow] = useState<DeviceHistoryWindow>("24h");
  const [faultRows, setFaultRows] = useState<FaultRow[]>([]);
  const [faultQuery, setFaultQuery] = useState("");
  const [manualRows, setManualRows] = useState<ManualRow[]>([]);
  const [activityRowsState, setActivityRowsState] = useState<DeviceActivityRow[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const { values, lastTs } = useMemo(() => readValuesAndTs(latest, device.id), [latest, device.id]);
  const runStatus = useMemo(() => resolveInspectorRunStatus(device, values, lastTs), [device, values, lastTs]);
  const activeSiteId = String(siteId ?? "").trim().toLowerCase();
  const scopedDevice = device as Device & { siteId?: string | null; site?: { id?: string | null } | null; attributes?: Record<string, unknown> };
  const deviceSiteId = String(scopedDevice.siteId ?? scopedDevice.site?.id ?? "").trim().toLowerCase();
  const scopeMismatch = Boolean(activeSiteId && deviceSiteId && activeSiteId !== deviceSiteId);
  const defs = useMemo(() => metricDefs(device, values), [device, values]);
  const historyKeys = useMemo(() => defs.map((item) => item.key), [defs]);
  const history = useDeviceHistory(device.id, historyKeys, !scopeMismatch, historyWindow);
  const diagnoses = useMetricDiagnoses(true);
  const selectedMetric = activeMetric || historyKeys.find((key) => history.series[key]?.length) || historyKeys[0] || "";
  const points = history.series[selectedMetric] ?? [];
  const stats = summarizeSeries(points.length ? points : numberValue(values[selectedMetric]) === null ? [] : [{ ts: Date.now(), value: Number(values[selectedMetric]) }]);
  const stoppedStandby = isStoppedPlcStandbyBucket(values) || hasStandbyInterlock(values);
  const currentFault = stoppedStandby ? "" : String(values.alarm_code ?? values.fault_code ?? values.sys_fault_code ?? "").trim();
  const plcLedger = useMemo(() => resolveDevicePlcLedger(scopedDevice, siteId), [scopedDevice, siteId]);
  const metricSummaryRows = useMemo(
    () =>
      defs.map((def) => {
        const series = history.series[def.key] ?? [];
        const fallback = numberValue(values[def.key]);
        return {
          ...def,
          summary: summarizeSeries(series.length ? series : fallback === null ? [] : [{ ts: Date.now(), value: fallback }]),
        };
      }),
    [defs, history.series, values],
  );
  const filteredFaultRows = useMemo(() => {
    const q = faultQuery.trim().toLowerCase();
    if (!q) return faultRows;
    return faultRows.filter((row) => `${row.code} ${row.title} ${row.desc} ${row.analysis} ${row.solution}`.toLowerCase().includes(q));
  }, [faultQuery, faultRows]);
  const nameplate = useMemo(() => {
    const attrs = ((device as any).attributes ?? {}) as Record<string, unknown>;
    const rows: Array<[string, string]> = [];
    const push = (label: string, ...keys: string[]) => {
      const value = keys.map((key) => attrs[key] ?? (device as any)[key]).find((item) => item !== undefined && item !== null && String(item).trim() !== "");
      if (value !== undefined && value !== null && String(value).trim() !== "") rows.push([label, String(value)]);
    };
    push("设备型号", "model", "modelName", "modelSpec");
    push("厂商", "vendor", "vendorName", "manufacturer");
    push("设备编号", "serialNumber", "sn", "serialNo");
    push("额定功率", "ratedPower", "ratedPowerKw");
    push("通讯协议", "protocol", "gatewayProtocol");
    return rows.slice(0, 6);
  }, [device]);

  useEffect(() => {
    let alive = true;
    setCatalogLoading(true);
    if (scopeMismatch) {
      setCatalogLoading(false);
      setActivityRowsState([]);
      return () => { alive = false; };
    }
    const activity = siteId
      ? Promise.all([
          fetchAlarmEvents({ deviceId: device.id, siteId, tab: "all", pageSize: 50 }),
          fetchControlTrajectories(siteId, 100),
        ])
      : Promise.resolve([null, null] as const);
    setActivityRowsState([]);
    void Promise.all([fetchDeviceFaultCodes(device.id), fetchVendorModels(), activity]).then(([fault, models, records]) => {
      if (!alive) return;
      const mergedFaults = [...normalizeFaultCodeRows(fault.data), ...extractVendorFaultRows(models.data, device)]
        .filter((row, index, all) => all.findIndex((item) => item.code === row.code) === index);
      setFaultRows(mergedFaults);
      setManualRows(normalizeManualRows(models.data, device));
      setActivityRowsState(normalizeDeviceActivity(records[0]?.data, records[1]?.data, device.id, siteId));
      setCatalogLoading(false);
    }).catch(() => { if (alive) setCatalogLoading(false); });
    return () => { alive = false; };
  }, [device, scopeMismatch, siteId]);

  const metricJudgements = defs.map((def) => {
    const value = numberValue(values[def.key]);
    const diagnosis = diagnoses.byKey?.get(def.key);
    const range = diagnosis?.normalRange?.find((item) => (item.min === undefined || (value !== null && value >= item.min)) && (item.max === undefined || (value !== null && value <= item.max)));
    return { ...def, value, diagnosis, normal: !diagnosis || value === null || Boolean(range) };
  }).filter((item) => item.diagnosis && item.value !== null);
  const openManual = async (row: ManualRow, inline = true) => {
    if (row.download && inline) {
      window.open(row.download, "_blank", "noopener");
      return;
    }
    if (!row.modelId || !row.manualId) return;
    try {
      const response = await platformAuthedFetch(
        `/api/energy/vendor-models/models/${encodeURIComponent(row.modelId)}/manuals/${encodeURIComponent(row.manualId)}/download?inline=${inline ? "true" : "false"}`,
        {},
        auth,
        (effectiveAuth) => ({ Accept: "application/pdf,application/octet-stream", ...(effectiveAuth.token ? { "X-Authorization": `Bearer ${effectiveAuth.token}` } : {}) }),
      );
      if (!response.ok) return;
      const url = URL.createObjectURL(await response.blob());
      if (inline) {
        window.open(url, "_blank", "noopener");
      } else {
        const anchor = window.document.createElement("a");
        anchor.href = url;
        anchor.download = row.fileName || `${row.title}.pdf`;
        anchor.click();
      }
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch {
      /* 手册是增强入口，网络失败不应阻断设备详情。 */
    }
  };

  if (scopeMismatch) {
    return <aside className={styles.panel} data-testid="tianjiao-device-inspector" role="dialog" aria-label="设备详情检查器">
      <header className={styles.header}><div><strong>设备范围校验</strong><span>项目空间</span></div><button type="button" className={styles.close} onClick={onClose} aria-label="关闭">×</button></header>
      <section className={styles.content}><div className={styles.empty}>当前设备不属于此项目空间，已停止读取设备数据。</div></section>
    </aside>;
  }

  return <aside className={styles.panel} data-testid="tianjiao-device-inspector" role="dialog" aria-label="设备详情检查器">
    <header className={styles.header}>
      <div><strong>{device.label || device.name}</strong><span>{device.type || "现场设备"}</span></div>
      <button type="button" className={styles.close} onClick={onClose} aria-label="关闭">×</button>
    </header>
    <div className={styles.statusLine} data-testid="device-run-status" data-tone={runStatus.tone}>
      <span className={styles.statusBadge} data-tone={runStatus.tone}><i />{runStatus.label}</span>
      {runStatus.controlLabel ? <span className={styles.controlTag}>{runStatus.controlLabel}</span> : null}
      <small>{device.source === "guard" ? "平台数据" : "演示数据"}</small>
    </div>
    {runStatus.offlineHint ? <div className={styles.offlineBanner} role="alert">{runStatus.offlineHint}</div> : null}
    {linkedScreens.length > 0 && onOpenLinkedScreen ? (
      <section className={styles.linkedScreens} data-testid="device-linked-screens" aria-label="关联可视化大屏">
        <h3>关联可视化大屏</h3>
        {linkedScreens.map((target) => (
          <button
            key={`${target.kind}:${target.id}`}
            type="button"
            className={styles.linkedBtn}
            data-testid={`inspector-linked-screen-${target.kind}`}
            onClick={() => onOpenLinkedScreen(target)}
          >
            <span>
              <em>{target.kind === "2d" ? "2D 工艺组态" : "3D 孪生场景"} · {target.source === "direct" ? "直接绑定" : "空间关联"}</em>
              <b>{target.title}</b>
            </span>
            <strong>进入 →</strong>
          </button>
        ))}
      </section>
    ) : null}
    {nameplate.length ? <section className={styles.nameplate} aria-label="铭牌技术参数"><h3>铭牌技术参数</h3>{nameplate.map(([label, value]) => <div key={label}><span>{label}</span><b>{value}</b></div>)}</section> : null}
    <nav className={styles.tabs} aria-label="设备详情页签">
      <button type="button" className={tab === "trend" ? styles.activeTab : ""} onClick={() => setTab("trend")}>历史趋势</button>
      <button type="button" className={tab === "health" ? styles.activeTab : ""} onClick={() => setTab("health")}>手册 / 故障码 / 台账</button>
      <button type="button" className={tab === "activity" ? styles.activeTab : ""} onClick={() => setTab("activity")}>告警 / 轨迹</button>
    </nav>
    {tab === "trend" ? <section className={styles.content}>
      <h3>实时测点</h3>
      <div className={styles.metricGrid}>{defs.slice(0, 4).map((def) => <div className={styles.metric} key={def.key}><span>{def.label}</span><b>{formatValue(values[def.key], def.unit)}</b></div>)}</div>
      <h3>运行趋势 · {historyWindow === "1h" ? "近1小时" : historyWindow === "7d" ? "近7天" : "近24小时"}</h3>
      <div className={styles.metricPills} aria-label="趋势时间范围">
        {(["1h", "24h", "7d"] as const).map((windowKey) => (
          <button key={windowKey} type="button" className={historyWindow === windowKey ? styles.metricActive : ""} onClick={() => setHistoryWindow(windowKey)}>
            {windowKey === "1h" ? "1小时" : windowKey === "7d" ? "7天" : "24小时"}
          </button>
        ))}
      </div>
      <div className={styles.metricPills}>{defs.map((def) => <button key={def.key} type="button" className={selectedMetric === def.key ? styles.metricActive : ""} onClick={() => setActiveMetric(def.key)}>{def.label}</button>)}</div>
      <div className={styles.chartBox}>{history.loading ? <div className={styles.emptyChart}>正在读取历史采样…</div> : renderSparkline(points)}</div>
      <div className={styles.stats}><div><span>当前</span><b>{formatValue(stats.current, defs.find((d) => d.key === selectedMetric)?.unit)}</b></div><div><span>均值</span><b>{formatValue(stats.mean, defs.find((d) => d.key === selectedMetric)?.unit)}</b></div><div><span>最高</span><b>{formatValue(stats.max, defs.find((d) => d.key === selectedMetric)?.unit)}</b></div><div><span>最低</span><b>{formatValue(stats.min, defs.find((d) => d.key === selectedMetric)?.unit)}</b></div></div>
      {metricSummaryRows.length > 1 ? (
        <div className={styles.summaryTableWrap} aria-label="测点统计汇总">
          <h3>测点统计汇总</h3>
          <table className={styles.summaryTable}>
            <thead><tr><th>测点名称</th><th>当前</th><th>均值</th><th>最高</th><th>最低</th></tr></thead>
            <tbody>
              {metricSummaryRows.map((row) => (
                <tr key={row.key} onClick={() => setActiveMetric(row.key)} className={selectedMetric === row.key ? styles.summaryActiveRow : ""}>
                  <td>{row.label}{row.unit ? <small> ({row.unit})</small> : null}</td>
                  <td>{formatValue(row.summary.current)}</td>
                  <td>{formatValue(row.summary.mean)}</td>
                  <td>{formatValue(row.summary.max)}</td>
                  <td>{formatValue(row.summary.min)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {history.error ? <p className={styles.muted}>历史数据暂不可用，当前测点仍可查看。</p> : null}
    </section> : tab === "health" ? <section className={styles.content}>
      <h3>故障码评测</h3>
      {metricJudgements.length ? <div className={styles.diagnosis}>{metricJudgements.map((item) => <div key={item.key} className={item.normal ? styles.ok : styles.bad}><b>{item.label} {formatValue(item.value, item.unit)}</b><span>{item.normal ? "在标准范围内" : item.diagnosis?.faultMeaning || "超出标准范围"}</span></div>)}</div> : null}
      {faultRows.length > 2 ? (
        <input
          type="search"
          className={styles.faultSearch}
          value={faultQuery}
          onChange={(event) => setFaultQuery(event.target.value)}
          placeholder="输入故障码或关键字检索（如 TH702、水流、防冻）…"
          aria-label="检索故障码"
        />
      ) : null}
      {filteredFaultRows.length ? filteredFaultRows.map((row) => <article className={styles.fault} key={row.code}><b>{row.code} · {row.title}</b><p>{row.desc}</p><small>原因：{row.analysis}；处理：{row.solution}</small></article>) : <div className={styles.empty}>{faultRows.length ? "未找到匹配的故障码" : currentFault && !/^(none|0)$/i.test(currentFault) ? `当前故障码：${currentFault}` : "当前未发现设备故障码"}</div>}
      <h3>原厂手册</h3>
      {catalogLoading ? <div className={styles.muted}>正在读取厂商型号库…</div> : manualRows.length ? manualRows.map((row) => <div className={styles.manual} key={`${row.modelId}-${row.manualId}`}><span>{row.title}<small>{row.model}</small></span><div className={styles.manualActions}>{row.isPdf !== false ? <button type="button" onClick={() => void openManual(row, true)}>预览</button> : null}<button type="button" onClick={() => void openManual(row, false)}>下载</button></div></div>) : <div className={styles.empty}>暂无匹配手册，请在厂商型号库配置 COS 文件。</div>}
      {plcLedger.length > 0 ? (
        <details className={styles.plcLedger} data-testid="device-plc-ledger" open>
          <summary>工程调试台账（PLC寄存器映射）</summary>
          <table className={styles.plcTable}>
            <thead><tr><th>点位功能</th><th>PLC地址</th><th>网关变量</th></tr></thead>
            <tbody>
              {plcLedger.map(([label, addr, variable]) => (
                <tr key={`${label}-${addr}`}>
                  <td>{label}</td>
                  <td><code>{addr}</code></td>
                  <td><code>{variable}</code></td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      ) : null}
    </section> : <section className={styles.content}>
      <h3>只读记录</h3>
      <p className={styles.muted}>仅展示当前设备和项目空间范围内的告警与控制轨迹。</p>
      {activityRowsState.length ? activityRowsState.map((row) => <article className={styles.activity} key={`${row.kind}-${row.id}`}>
        <div><b>{row.kind === "alarm" ? "告警" : "控制"} · {row.title}</b><small>{row.ts ? new Date(row.ts).toLocaleString("zh-CN", { hour12: false }) : "时间待核实"}</small></div>
        <p>{row.detail}</p><span>{row.state}</span>
      </article>) : <div className={styles.empty}>当前设备暂无可展示的告警或控制轨迹</div>}
    </section>}
  </aside>;
}

