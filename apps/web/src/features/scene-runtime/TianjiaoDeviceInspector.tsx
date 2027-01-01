import { useEffect, useMemo, useState } from "react";
import type { Device, TelemetryRecord } from "@idt/shared-types";
import { useDeviceHistory, type DeviceHistoryPoint, type DeviceHistoryWindow } from "../../hooks/useDeviceHistory";
import { useMetricDiagnoses } from "../../hooks/useMetricDiagnoses";
import { fetchAlarmEvents, fetchControlTrajectories, fetchDeviceFaultCodes, fetchVendorModels } from "../cockpit/cockpit-api";
import { platformAuthedFetch } from "../../auth/platform-token-refresh";
import type { AuthHeadersConfig } from "../../core/vfsClient";
import { useStudioBusStore } from "../../stores/useStudioBusStore";
import styles from "./TianjiaoDeviceInspector.module.css";

type LatestInput = Record<string, TelemetryRecord> | Map<string, TelemetryRecord>;
type FaultRow = { code: string; title: string; desc: string; analysis: string; solution: string; source: string };
type ManualRow = { title: string; model: string; modelId: string; manualId?: string; download?: string };
export type DeviceActivityRow = { id: string; kind: "alarm" | "control"; title: string; detail: string; state: string; ts: number | null };

const METRIC_LABELS: Record<string, [string, string]> = {
  power_total: ["总功率", "kW"], active_power_kw: ["有功功率", "kW"], power: ["功率", "kW"],
  water_out_temp: ["出水温度", "℃"], water_in_temp: ["回水温度", "℃"], temperature: ["温度", "℃"],
  outdoor_temp: ["室外温度", "℃"], load_rate: ["负荷率", "%"], cop_realtime: ["实时 COP", ""],
  active_energy_kwh: ["累计电量", "kWh"], heat_energy_total: ["累计热量", "kWh"], pump_freq: ["泵频率", "Hz"],
  current_a: ["运行电流", "A"], sys_run_state: ["运行状态", ""], alarm_code: ["故障码", ""],
};

function readValues(latest: LatestInput, deviceId: string): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const put = (key: string, raw: unknown) => {
    if (raw && typeof raw === "object" && "value" in raw) out[key] = (raw as { value: unknown }).value;
    else if (raw !== undefined && raw !== null) out[key] = raw;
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
  return out;
}

function metricDefs(device: Device, values: Record<string, unknown>): Array<{ key: string; label: string; unit: string }> {
  const sig = `${device.name} ${device.label ?? ""} ${device.type}`.toLowerCase();
  const preferred = /热泵|冷机|chiller|heat.?pump/.test(sig)
    ? ["power_total", "water_out_temp", "water_in_temp", "load_rate", "cop_realtime"]
    : /水泵|pump/.test(sig) ? ["power", "pump_freq", "water_out_temp", "current_a"]
      : /电表|能量表|meter/.test(sig) ? ["active_power_kw", "active_energy_kwh"]
        : ["power", "temperature", "water_out_temp", "water_in_temp"];
  const fromDevice = device.points.map((point) => point.key);
  const keys = [...preferred, ...fromDevice, ...Object.keys(values)].filter((key, index, all) => all.indexOf(key) === index);
  return keys.slice(0, 6).map((key) => {
    const point = device.points.find((item) => item.key === key);
    const [label, unit] = METRIC_LABELS[key] ?? [point?.label ?? key, point?.unit ?? ""];
    return { key, label, unit: point?.unit ?? unit };
  });
}

function numberValue(value: unknown): number | null {
  const parsed = Number(value);
  return value === "" || value === null || value === undefined || !Number.isFinite(parsed) ? null : parsed;
}

function formatValue(value: unknown, unit = "") {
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

function normalizeManualRows(payload: unknown, device: Device): ManualRow[] {
  const object = payload && typeof payload === "object" ? payload as Record<string, unknown> : {};
  const models = Array.isArray(object.models) ? object.models : [];
  const needle = `${device.name} ${device.label ?? ""}`.toLowerCase();
  return models.flatMap((raw) => {
    if (!raw || typeof raw !== "object") return [];
    const model = raw as Record<string, unknown>;
    const modelName = String(model.name ?? model.code ?? "原厂型号");
    const manuals = Array.isArray(model.manuals) ? model.manuals : [];
    if (!manuals.length || !(needle.includes(modelName.toLowerCase()) || /热泵|开利|水泵|电表|热量表/.test(needle))) return [];
    return manuals.slice(0, 4).map((manual) => {
      const item = manual && typeof manual === "object" ? manual as Record<string, unknown> : {};
      return { title: String(item.title ?? item.name ?? "原厂手册"), model: modelName, modelId: String(model.id ?? ""), manualId: String(item.id ?? ""), download: typeof item.downloadUrl === "string" ? item.downloadUrl : undefined };
    });
  }).slice(0, 4);
}

export interface TianjiaoDeviceInspectorProps {
  device: Device;
  latest: LatestInput;
  siteId?: string | null;
  onClose: () => void;
}

export function TianjiaoDeviceInspector({ device, latest, siteId, onClose }: TianjiaoDeviceInspectorProps) {
  const auth = useStudioBusStore((state) => state.auth as AuthHeadersConfig);
  const [tab, setTab] = useState<"trend" | "health" | "activity">("trend");
  const [activeMetric, setActiveMetric] = useState("");
  const [historyWindow, setHistoryWindow] = useState<DeviceHistoryWindow>("24h");
  const [faultRows, setFaultRows] = useState<FaultRow[]>([]);
  const [manualRows, setManualRows] = useState<ManualRow[]>([]);
  const [activityRowsState, setActivityRowsState] = useState<DeviceActivityRow[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const values = useMemo(() => readValues(latest, device.id), [latest, device.id]);
  const activeSiteId = String(siteId ?? "").trim().toLowerCase();
  const scopedDevice = device as Device & { siteId?: string | null; site?: { id?: string | null } | null };
  const deviceSiteId = String(scopedDevice.siteId ?? scopedDevice.site?.id ?? "").trim().toLowerCase();
  const scopeMismatch = Boolean(activeSiteId && deviceSiteId && activeSiteId !== deviceSiteId);
  const defs = useMemo(() => metricDefs(device, values), [device, values]);
  const historyKeys = useMemo(() => defs.map((item) => item.key), [defs]);
  const history = useDeviceHistory(device.id, historyKeys, !scopeMismatch, historyWindow);
  const diagnoses = useMetricDiagnoses(true);
  const selectedMetric = activeMetric || historyKeys.find((key) => history.series[key]?.length) || historyKeys[0] || "";
  const points = history.series[selectedMetric] ?? [];
  const stats = summarizeSeries(points.length ? points : numberValue(values[selectedMetric]) === null ? [] : [{ ts: Date.now(), value: Number(values[selectedMetric]) }]);
  const currentFault = String(values.alarm_code ?? values.fault_code ?? values.sys_fault_code ?? "").trim();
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
      setFaultRows(normalizeFaultCodeRows(fault.data));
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
  const openManual = async (row: ManualRow) => {
    if (row.download) {
      window.open(row.download, "_blank", "noopener");
      return;
    }
    if (!row.modelId || !row.manualId) return;
    try {
      const response = await platformAuthedFetch(
        `/api/energy/vendor-models/models/${encodeURIComponent(row.modelId)}/manuals/${encodeURIComponent(row.manualId)}/download?inline=true`,
        {},
        auth,
        (effectiveAuth) => ({ Accept: "application/pdf", ...(effectiveAuth.token ? { "X-Authorization": `Bearer ${effectiveAuth.token}` } : {}) }),
      );
      if (!response.ok) return;
      const url = URL.createObjectURL(await response.blob());
      window.open(url, "_blank", "noopener");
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
    <div className={styles.statusLine}><i />实时设备 · {device.source === "guard" ? "平台数据" : "演示数据"}</div>
    {nameplate.length ? <section className={styles.nameplate} aria-label="铭牌技术参数"><h3>铭牌技术参数</h3>{nameplate.map(([label, value]) => <div key={label}><span>{label}</span><b>{value}</b></div>)}</section> : null}
    <nav className={styles.tabs} aria-label="设备详情页签">
      <button type="button" className={tab === "trend" ? styles.activeTab : ""} onClick={() => setTab("trend")}>历史趋势</button>
      <button type="button" className={tab === "health" ? styles.activeTab : ""} onClick={() => setTab("health")}>手册 / 故障码</button>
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
      {history.error ? <p className={styles.muted}>历史数据暂不可用，当前测点仍可查看。</p> : null}
    </section> : tab === "health" ? <section className={styles.content}>
      <h3>故障码评测</h3>
      {metricJudgements.length ? <div className={styles.diagnosis}>{metricJudgements.map((item) => <div key={item.key} className={item.normal ? styles.ok : styles.bad}><b>{item.label} {formatValue(item.value, item.unit)}</b><span>{item.normal ? "在标准范围内" : item.diagnosis?.faultMeaning || "超出标准范围"}</span></div>)}</div> : null}
      {faultRows.length ? faultRows.map((row) => <article className={styles.fault} key={row.code}><b>{row.code} · {row.title}</b><p>{row.desc}</p><small>{row.analysis}。{row.solution}</small></article>) : <div className={styles.empty}>{currentFault && !/^(none|0)$/i.test(currentFault) ? `当前故障码：${currentFault}` : "当前未发现设备故障码"}</div>}
      <h3>原厂手册</h3>
      {catalogLoading ? <div className={styles.muted}>正在读取厂商型号库…</div> : manualRows.length ? manualRows.map((row) => <div className={styles.manual} key={`${row.modelId}-${row.manualId}`}><span>{row.title}<small>{row.model}</small></span><button type="button" onClick={() => void openManual(row)}>查看入口</button></div>) : <div className={styles.empty}>暂无匹配手册，请在厂商型号库配置 COS 文件。</div>}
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

