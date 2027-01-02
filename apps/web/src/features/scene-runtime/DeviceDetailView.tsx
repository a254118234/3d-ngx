import { useEffect, useMemo, useState } from "react";
import type { LinkedScreenTarget, MetricDiagnosis } from "@idt/data-adapter";
import { inferWorkingMode, judgeMetric } from "@idt/data-adapter";
import type { Device } from "@idt/shared-types";
import { useDeviceHistory, type DeviceHistoryPoint, type DeviceHistoryWindow } from "../../hooks/useDeviceHistory";
import { useMetricDiagnoses } from "../../hooks/useMetricDiagnoses";
import {
  fetchAlarmEvents,
  fetchControlTrajectories,
  fetchDeviceFaultCodes,
  fetchVendorModels,
  sendControlledSwitch,
} from "../cockpit/cockpit-api";
import {
  executeControlledTune,
  fetchControlTuningSpecs,
  resolveLiveValueForTuningSpec,
  translateTelemetryKeyCn,
  type TuningParameterSpec,
} from "../hmi-editor/api/platform";
import { platformAuthedFetch } from "../../auth/platform-token-refresh";
import type { AuthHeadersConfig } from "../../core/vfsClient";
import { useStudioBusStore } from "../../stores/useStudioBusStore";
import { DEVICE_STATUS_STYLE, type DeviceStatusKey } from "../../engine/showcase/device-status-palette";
import {
  extractVendorFaultRows,
  formatValue,
  METRIC_LABELS,
  metricDefs,
  normalizeDeviceActivity,
  normalizeFaultCodeRows,
  normalizeManualRows,
  numberValue,
  readValuesAndTs,
  resolveDevicePlcLedger,
  resolveInspectorRunStatus,
  summarizeSeries,
  type DeviceActivityRow,
  type FaultRow,
  type InspectorRunStatus,
  type LatestInput,
  type ManualRow,
} from "./TianjiaoDeviceInspector";
import styles from "./DeviceDetailView.module.css";

/*
 * 设备详情视图（2027-01-03）。
 *
 * 点选三维里任何一台已绑定设备后，大屏切到这台设备的三栏详情：
 *   左栏  设备概况、实时参数、测点状态、设备档案（铭牌 / 手册 / 台账）
 *   中间  三维镜头仍对准该设备；底部是关键参数趋势，画出正常范围线
 *   右栏  当前告警、告警记录、故障码原因与处理、受控操作
 *
 * 内容全部来自平台数据：测点、判据字典、故障码库、厂商型号库、告警事件、
 * 控制规格。代码里不写任何项目名，换项目不用改代码。
 *
 * 操作区目前只开放「演练预检」：请求带 dryRun=true，平台按五道护栏校验后
 * 返回结论，不向现场下发。正式下发按钮可见但禁用，等用户验收后再打开。
 */

export const DEVICE_DETAIL_LIVE_CONTROL = false;

/** 状态码、台数这类整数不显示小数（「2」而不是「2.0」），其余沿用一位小数。 */
export function showValue(raw: unknown, unit = ""): string {
  const n = numberValue(raw);
  if (n !== null && Number.isInteger(n)) return `${n}${unit ? ` ${unit}` : ""}`;
  return formatValue(raw, unit);
}

/**
 * 状态类测点显示成文字，不显示裸数字「2」「0」「1」。
 * 只翻译手册里有约定的取值，其余原样显示「模式 2」，不猜。
 */
export function stateText(key: string, raw: unknown): string | null {
  const n = numberValue(raw);
  if (key === "sys_mode") return n === 0 ? "制冷" : n === 1 ? "制热" : n === null ? null : `模式 ${n}`;
  if (key === "sys_run_state" || key === "running") return n === null ? (typeof raw === "boolean" ? (raw ? "运行" : "停机") : null) : n > 0 ? "运行" : "停机";
  if (key === "sys_fault_level") return n === null ? null : n === 0 ? "无故障" : `${n} 级`;
  if (key === "remote_local" || key === "remote_mode") return n === null ? null : n > 0 ? "远控" : "就地";
  return null;
}

const STATE_KEYS = new Set(["sys_mode", "sys_run_state", "running", "sys_fault_level", "remote_local", "remote_mode"]);

/** 测点中文名：先用设备自带名称，再查平台词典，都没有才显示原始键。 */
function pointLabel(key: string, own?: string): string {
  if (own && /[\u4e00-\u9fa5]/.test(own)) return own;
  return METRIC_LABELS[key]?.[0] ?? translateTelemetryKeyCn(key, own).label ?? own ?? key;
}

type DetailTab = "live" | "alarm" | "trend" | "file" | "control";

type AlarmRow = {
  id: string;
  title: string;
  code: string;
  severity: "critical" | "major" | "minor";
  severityText: string;
  state: "pending" | "acked" | "cleared";
  ts: number | null;
  detail: string;
};

const ALARM_STATE_TEXT: Record<AlarmRow["state"], string> = {
  pending: "待确认",
  acked: "已确认",
  cleared: "已恢复",
};

function toMs(value: unknown): number | null {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n < 1_000_000_000_000 ? n * 1000 : n;
}

/** 把告警事件接口的返回体整理成告警行，只保留本台设备。 */
export function normalizeDeviceAlarms(payload: unknown, deviceId: string): AlarmRow[] {
  const body = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
  const list = Array.isArray(body.data) ? body.data : Array.isArray(body.items) ? body.items : [];
  const wanted = deviceId.trim().toLowerCase();
  return list
    .filter((raw): raw is Record<string, unknown> => Boolean(raw && typeof raw === "object"))
    .filter((row) => String(row.originatorId ?? row.deviceId ?? "").trim().toLowerCase() === wanted)
    .map((row) => {
      const sev = String(row.severity ?? "").toUpperCase();
      const severity: AlarmRow["severity"] =
        sev === "CRITICAL" ? "critical" : sev === "MAJOR" ? "major" : "minor";
      const status = String(row.status ?? "").toUpperCase();
      const cleared = row.cleared === true || status.startsWith("CLEARED");
      const acked = row.acknowledged === true || status.endsWith("_ACK");
      return {
        id: String(row.id ?? `${row.type ?? "alarm"}-${row.startTs ?? row.createdTime ?? ""}`),
        title: String(row.title ?? row.name ?? row.type ?? "设备告警"),
        code: String(row.alarmCode ?? row.faultCode ?? row.code ?? "").trim().toUpperCase(),
        severity,
        severityText: String(row.severityText ?? (severity === "critical" ? "严重" : severity === "major" ? "重要" : "一般")),
        state: cleared ? "cleared" : acked ? "acked" : "pending",
        ts: toMs(row.startTs ?? row.createdTime ?? row.createdTs ?? row.ts),
        detail: String(row.message ?? row.description ?? row.handledText ?? ""),
      } satisfies AlarmRow;
    })
    .sort((a, b) => (b.ts ?? 0) - (a.ts ?? 0));
}

/** 详情页头部的工况颜色，与三维里设备的着色同一套。 */
export function detailStatusKey(run: InspectorRunStatus, activeAlarms: number): DeviceStatusKey {
  if (run.tone === "offline") return "offline";
  if (run.tone === "fault") return "fault";
  if (activeAlarms > 0) return "alarm";
  if (run.tone === "running") return "running";
  if (run.tone === "interlock") return "standby";
  return run.label === "待接网关" ? "unknown" : "idle";
}

/** 当前故障码对应的故障库条目。平台没有条目时返回 null，不编造原因。 */
export function matchFaultRow(code: string, rows: FaultRow[]): FaultRow | null {
  const wanted = code.trim().toUpperCase();
  if (!wanted || wanted === "0" || wanted === "NONE") return null;
  return rows.find((row) => row.code === wanted) ?? null;
}

function fmtTime(ts: number | null) {
  if (!ts) return "时间待核实";
  return new Date(ts).toLocaleString("zh-CN", { hour12: false, month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
}

function Panel(props: { title: string; en: string; extra?: React.ReactNode; children: React.ReactNode; grow?: boolean }) {
  return (
    <section className={`${styles.panel} ${props.grow ? styles.grow : ""}`}>
      <header className={styles.panelHead}>
        <span className={styles.panelMark} aria-hidden />
        <b>{props.title}</b>
        <em>{props.en}</em>
        {props.extra ? <span className={styles.panelExtra}>{props.extra}</span> : null}
      </header>
      <div className={styles.panelBody}>{props.children}</div>
    </section>
  );
}

function TrendChart(props: { points: DeviceHistoryPoint[]; unit: string; low?: number; high?: number }) {
  const { points, unit, low, high } = props;
  if (points.length < 2) return <div className={styles.emptyLine}>暂无足够的历史采样</div>;
  const width = 600;
  const height = 150;
  const pad = { l: 38, r: 8, t: 8, b: 18 };
  const vals = points.map((p) => p.value);
  let min = Math.min(...vals, ...(low !== undefined ? [low] : []), ...(high !== undefined ? [high] : []));
  let max = Math.max(...vals, ...(low !== undefined ? [low] : []), ...(high !== undefined ? [high] : []));
  if (max === min) { max += 1; min -= 1; }
  const t0 = points[0]!.ts;
  const t1 = points[points.length - 1]!.ts || t0 + 1;
  const x = (ts: number) => pad.l + ((ts - t0) / Math.max(1, t1 - t0)) * (width - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - (v - min) / (max - min)) * (height - pad.t - pad.b);
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(p.ts).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  const area = `${line} L${x(t1).toFixed(1)},${height - pad.b} L${pad.l},${height - pad.b} Z`;
  const tick = (ts: number) => new Date(ts).toLocaleTimeString("zh-CN", { hour12: false, hour: "2-digit", minute: "2-digit" });
  const limitLine = (v: number, label: string, cls: string | undefined) => (
    <g className={cls}>
      <line x1={pad.l} x2={width - pad.r} y1={y(v)} y2={y(v)} />
      <text x={width - pad.r} y={y(v) - 3} textAnchor="end">{label} {v}{unit}</text>
    </g>
  );
  return (
    <svg className={styles.chart} viewBox={`0 0 ${width} ${height}`} role="img" aria-label="参数趋势" preserveAspectRatio="none">
      <defs>
        <linearGradient id="ddvArea" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="rgba(56,189,248,.35)" />
          <stop offset="100%" stopColor="rgba(56,189,248,0)" />
        </linearGradient>
      </defs>
      {[0, 0.5, 1].map((f) => {
        const v = min + (max - min) * f;
        return (
          <g key={f} className={styles.gridLine}>
            <line x1={pad.l} x2={width - pad.r} y1={y(v)} y2={y(v)} />
            <text x={pad.l - 4} y={y(v) + 3} textAnchor="end">{Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(1)}</text>
          </g>
        );
      })}
      <path d={area} fill="url(#ddvArea)" />
      <path d={line} fill="none" stroke="#38bdf8" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      {high !== undefined ? limitLine(high, "上限", styles.limitHigh) : null}
      {low !== undefined ? limitLine(low, "下限", styles.limitLow) : null}
      <text className={styles.axisText} x={pad.l} y={height - 4}>{tick(t0)}</text>
      <text className={styles.axisText} x={width - pad.r} y={height - 4} textAnchor="end">{tick(t1)}</text>
    </svg>
  );
}

export interface DeviceDetailViewProps {
  device: Device;
  latest: LatestInput;
  siteId?: string | null;
  sceneId?: string | null;
  linkedScreens?: LinkedScreenTarget[];
  onOpenLinkedScreen?: (target: LinkedScreenTarget) => void;
  onClose: () => void;
}

export function DeviceDetailView({
  device,
  latest,
  siteId,
  sceneId,
  linkedScreens = [],
  onOpenLinkedScreen,
  onClose,
}: DeviceDetailViewProps) {
  const auth = useStudioBusStore((state) => state.auth as AuthHeadersConfig);
  const { values, lastTs } = useMemo(() => readValuesAndTs(latest, device.id), [latest, device.id]);
  const run = useMemo(() => resolveInspectorRunStatus(device, values, lastTs), [device, values, lastTs]);
  const diagnoses = useMetricDiagnoses(true);
  const workingMode = inferWorkingMode(values.sys_mode);

  /* ---------- 平台数据：故障库、手册、告警、操作记录、控制规格 ---------- */
  const [faultRows, setFaultRows] = useState<FaultRow[]>([]);
  const [manualRows, setManualRows] = useState<ManualRow[]>([]);
  const [alarms, setAlarms] = useState<AlarmRow[] | null>(null);
  const [activity, setActivity] = useState<DeviceActivityRow[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [specs, setSpecs] = useState<{ loading: boolean; list: TuningParameterSpec[]; supportsSwitch: boolean; note: string }>({
    loading: true, list: [], supportsSwitch: false, note: "",
  });

  useEffect(() => {
    let alive = true;
    setCatalogLoading(true);
    setAlarms(null);
    setActivity([]);
    setFaultRows([]);
    setManualRows([]);
    const alarmReq = fetchAlarmEvents({ deviceId: device.id, siteId: siteId ?? "", tab: "all", pageSize: 50 });
    const trajReq = siteId ? fetchControlTrajectories(siteId, 100) : Promise.resolve(null);
    void Promise.all([fetchDeviceFaultCodes(device.id), fetchVendorModels(), alarmReq, trajReq])
      .then(([fault, models, alarmRes, traj]) => {
        if (!alive) return;
        const merged = [...normalizeFaultCodeRows(fault.data), ...extractVendorFaultRows(models.data, device)]
          .filter((row, index, all) => all.findIndex((item) => item.code === row.code) === index);
        setFaultRows(merged);
        setManualRows(normalizeManualRows(models.data, device));
        setAlarms(alarmRes.ok ? normalizeDeviceAlarms(alarmRes.data, device.id) : null);
        setActivity(normalizeDeviceActivity(null, traj?.data, device.id, siteId).filter((row) => row.kind === "control"));
        setCatalogLoading(false);
      })
      .catch(() => { if (alive) setCatalogLoading(false); });
    return () => { alive = false; };
  }, [device, siteId]);

  useEffect(() => {
    let alive = true;
    setSpecs({ loading: true, list: [], supportsSwitch: false, note: "" });
    void fetchControlTuningSpecs(auth, device.id).then((res) => {
      if (!alive) return;
      setSpecs({
        loading: false,
        list: res.ok ? res.specs : [],
        supportsSwitch: Boolean(res.supportsSwitch),
        note: res.ok ? res.blockedReason ?? "" : res.error ?? "读取设备控制规格失败",
      });
    });
    return () => { alive = false; };
  }, [auth, device.id]);

  /* ---------- 测点：判据字典决定正常/偏高/偏低 ---------- */
  const pointRows = useMemo(() => {
    const keys = [
      ...(device.points ?? []).map((p) => p.key),
      ...Object.keys(values),
    ].filter((key, i, all) => key && all.indexOf(key) === i);
    return keys
      .filter((key) => typeof values[key] === "number" || (typeof values[key] === "string" && numberValue(values[key]) !== null) || (device.points ?? []).some((p) => p.key === key))
      .map((key) => {
        const point = (device.points ?? []).find((p) => p.key === key);
        const cn = translateTelemetryKeyCn(key, point?.label);
        const [label, unit] = METRIC_LABELS[key] ?? [cn.label || point?.label || key, point?.unit ?? ""];
        const value = numberValue(values[key]);
        const diagnosis: MetricDiagnosis | undefined = diagnoses.byKey?.get(key);
        const judgement = diagnosis ? judgeMetric(diagnosis, value, workingMode) : null;
        return {
          key,
          label: point?.label || label,
          /* 没有中文名的内部变量排到后面，业务人员先看到看得懂的测点 */
          known: /[\u4e00-\u9fa5]/.test(point?.label || label),
          unit: point?.unit || unit,
          raw: values[key],
          value,
          verdict: judgement?.verdict ?? null,
          reason: judgement?.reason ?? "",
          range: judgement?.range,
        };
      })
      .sort((a, b) => Number(b.known) - Number(a.known) || Number(Boolean(b.verdict)) - Number(Boolean(a.verdict)))
      /* 同名测点（不同键映射到同一个中文名）只留第一条，避免表里出现两行一模一样的名字 */
      .filter((row, i, all) => all.findIndex((other) => other.label === row.label) === i);
  }, [device.points, values, diagnoses.byKey, workingMode]);

  const reported = pointRows.filter((row) => row.raw !== undefined);
  /* 顶部指标条只放模拟量（温度、功率…），状态类测点已在标题栏和测点表里 */
  const kpiRows = [...reported.filter((row) => !STATE_KEYS.has(row.key)), ...reported.filter((row) => STATE_KEYS.has(row.key))];
  const abnormal = reported.filter((row) => row.verdict === "high" || row.verdict === "low");

  /* ---------- 趋势 ---------- */
  const defs = useMemo(() => metricDefs(device, values), [device, values]);
  const trendKeys = useMemo(() => defs.map((d) => d.key), [defs]);
  const [trendWindow, setTrendWindow] = useState<DeviceHistoryWindow>("24h");
  const [trendKey, setTrendKey] = useState("");
  const history = useDeviceHistory(device.id, trendKeys, true, trendWindow);
  const activeKey = trendKey && trendKeys.includes(trendKey)
    ? trendKey
    : trendKeys.find((k) => history.series[k]?.length) ?? trendKeys[0] ?? "";
  const activeDef = defs.find((d) => d.key === activeKey);
  const activePoints = history.series[activeKey] ?? [];
  const activeStats = summarizeSeries(activePoints);
  const activeRange = pointRows.find((row) => row.key === activeKey)?.range;

  /* ---------- 告警与故障码 ---------- */
  const activeAlarms = (alarms ?? []).filter((a) => a.state !== "cleared");
  const statusKey = detailStatusKey(run, activeAlarms.length);
  const status = DEVICE_STATUS_STYLE[statusKey];
  const currentCode = String(values.alarm_code ?? values.fault_code ?? values.sys_fault_code ?? "").trim();
  const codeCandidates = [currentCode, ...activeAlarms.map((a) => a.code)]
    .filter((code) => code && !/^(none|0|null|undefined)$/i.test(code));
  const matchedFaults = codeCandidates
    .map((code) => ({ code, row: matchFaultRow(code, faultRows) }))
    .filter((item, i, all) => all.findIndex((x) => x.code.toUpperCase() === item.code.toUpperCase()) === i);
  const [faultQuery, setFaultQuery] = useState("");
  const searched = useMemo(() => {
    const q = faultQuery.trim().toLowerCase();
    if (!q) return [];
    return faultRows.filter((row) => `${row.code} ${row.title} ${row.desc} ${row.analysis} ${row.solution}`.toLowerCase().includes(q)).slice(0, 6);
  }, [faultQuery, faultRows]);

  /* ---------- 设备档案 ---------- */
  const attrs = ((device as unknown as { attributes?: Record<string, unknown> }).attributes ?? {}) as Record<string, unknown>;
  const nameplate = useMemo(() => {
    const rows: Array<[string, string]> = [];
    const push = (label: string, ...keys: string[]) => {
      const value = keys.map((key) => attrs[key] ?? (device as unknown as Record<string, unknown>)[key])
        .find((item) => item !== undefined && item !== null && String(item).trim() !== "");
      if (value !== undefined && value !== null) rows.push([label, String(value)]);
    };
    push("设备型号", "model", "modelName", "modelSpec");
    push("厂商", "vendor", "vendorName", "manufacturer");
    push("设备编号", "serialNumber", "sn", "serialNo");
    push("额定功率", "ratedPower", "ratedPowerKw");
    push("通讯协议", "protocol", "gatewayProtocol");
    push("安装位置", "location", "installLocation");
    return rows;
  }, [attrs, device]);
  const plcLedger = useMemo(
    () => resolveDevicePlcLedger(device as Device & { attributes?: Record<string, unknown> }, siteId),
    [device, siteId],
  );

  const openManual = async (row: ManualRow, inline: boolean) => {
    if (row.download && inline) { window.open(row.download, "_blank", "noopener"); return; }
    if (!row.modelId || !row.manualId) return;
    try {
      const response = await platformAuthedFetch(
        `/api/energy/vendor-models/models/${encodeURIComponent(row.modelId)}/manuals/${encodeURIComponent(row.manualId)}/download?inline=${inline}`,
        {},
        auth,
        (eff) => ({ Accept: "application/pdf,application/octet-stream", ...(eff.token ? { "X-Authorization": `Bearer ${eff.token}` } : {}) }),
      );
      if (!response.ok) return;
      const url = URL.createObjectURL(await response.blob());
      if (inline) window.open(url, "_blank", "noopener");
      else { const a = window.document.createElement("a"); a.href = url; a.download = row.fileName || `${row.title}.pdf`; a.click(); }
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch {
      /* 手册是补充信息，下载失败不影响详情页 */
    }
  };

  /* ---------- 受控操作（演练预检） ---------- */
  const [tuneKey, setTuneKey] = useState("");
  const [tuneTarget, setTuneTarget] = useState("");
  const [receipt, setReceipt] = useState<{ tone: "ok" | "warn" | "bad"; title: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const spec = specs.list.find((s) => s.key === tuneKey) ?? specs.list[0];
  const specCurrent = spec ? resolveLiveValueForTuningSpec(values, spec) : null;

  useEffect(() => { setReceipt(null); setTuneTarget(""); setTuneKey(""); }, [device.id]);

  const runTuneDrill = async () => {
    if (!spec) return;
    const target = Number(tuneTarget);
    if (!tuneTarget.trim() || !Number.isFinite(target)) {
      setReceipt({ tone: "warn", title: "请填写目标值", text: `安全范围 ${spec.safeMin}～${spec.safeMax}${spec.unit}` });
      return;
    }
    if (target < spec.safeMin || target > spec.safeMax) {
      setReceipt({ tone: "bad", title: "超出安全范围", text: `${spec.label} 只能设在 ${spec.safeMin}～${spec.safeMax}${spec.unit}` });
      return;
    }
    if (specCurrent !== null && Math.abs(target - specCurrent) > spec.maxStepDelta) {
      setReceipt({ tone: "bad", title: "单次调整幅度过大", text: `一次最多调整 ${spec.maxStepDelta}${spec.unit}，当前 ${specCurrent}${spec.unit}` });
      return;
    }
    setBusy(true);
    try {
      const res = await executeControlledTune(auth, {
        deviceId: device.id,
        paramKey: spec.key,
        targetValue: target,
        currentValue: specCurrent,
        dryRun: true,
        sceneId: sceneId ?? undefined,
        reason: `设备详情演练预检：${spec.label}`,
      });
      setReceipt(res.ok
        ? { tone: "ok", title: "演练预检通过", text: `${spec.label} 拟调至 ${target}${spec.unit}，护栏校验全部通过。未向现场下发。` }
        : { tone: "bad", title: "护栏拦截", text: res.blockedReason || "未通过平台护栏或联锁校验" });
    } catch (err) {
      setReceipt({ tone: "bad", title: "平台拒绝", text: err instanceof Error ? err.message : "预检请求失败" });
    } finally {
      setBusy(false);
    }
  };

  const runSwitchDrill = async (targetState: "START" | "STOP") => {
    setBusy(true);
    const res = await sendControlledSwitch({
      deviceId: device.id,
      targetState,
      dryRun: true,
      sceneId: sceneId ?? undefined,
      reason: `设备详情演练预检：${targetState === "START" ? "启动" : "停止"}`,
    });
    setBusy(false);
    const data = (res.data ?? {}) as Record<string, unknown>;
    const passed = res.ok && data.ok !== false;
    setReceipt(passed
      ? { tone: "ok", title: "演练预检通过", text: `${targetState === "START" ? "启动" : "停止"}指令校验通过。未向现场下发。` }
      : { tone: "bad", title: "护栏拦截", text: String(data.blockedReason ?? res.error ?? "未通过平台护栏校验") });
  };

  const hasControl = specs.list.length > 0 || specs.supportsSwitch;

  const defaultTab: DetailTab = activeAlarms.length || abnormal.length ? "alarm" : "live";
  const [tab, setTab] = useState<DetailTab | null>(null);
  useEffect(() => { setTab(null); }, [device.id]);
  const currentTab = tab ?? defaultTab;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const tabs: Array<[DetailTab, string, string | number | null]> = [
    ["live", "运行参数", reported.length || null],
    ["alarm", "告警诊断", activeAlarms.length || null],
    ["trend", "参数趋势", null],
    ["file", "设备档案", null],
    ["control", "设备操作", null],
  ];

  return (
    <div className={styles.root} data-testid="device-detail-view" role="dialog" aria-label={`${device.label || device.name} 设备详情`}>
      <div className={styles.modal}>
        {/* 标题栏：返回 + 设备名 + 工况，右上角关闭 */}
        <header className={styles.modalHead}>
          <button type="button" className={styles.back} onClick={onClose} data-testid="device-detail-back">‹ 返回总览</button>
          <span className={styles.headDots} aria-hidden>···</span>
          <div className={styles.topTitle}>
            <strong>{device.label || device.name}</strong>
            <span>{device.type || "现场设备"}</span>
          </div>
          <span className={styles.headDots} aria-hidden>···</span>
          <span
            className={`${styles.statusPill} ${status.blink ? styles.blink : ""}`}
            style={{ color: status.color, borderColor: status.color, background: status.bg }}
            data-testid="device-detail-status"
            data-status={statusKey}
          >
            <i style={{ background: status.color }} />
            {statusKey === "idle" || statusKey === "standby" || statusKey === "unknown" ? run.label : status.label}
          </span>
          {run.controlLabel ? <span className={styles.tag}>{run.controlLabel}</span> : null}
          <span className={styles.topMeta}>
            {lastTs ? `更新 ${new Date(lastTs).toLocaleTimeString("zh-CN", { hour12: false })}` : "尚未收到数据"}
          </span>
          <button type="button" className={styles.close} onClick={onClose} aria-label="关闭设备详情" title="关闭（Esc）">×</button>
        </header>

        {run.offlineHint ? <div className={styles.banner} role="alert">{run.offlineHint}</div> : null}

        {/* 关键指标条：始终可见 */}
        <div className={styles.kpiStrip}>
          {kpiRows.length ? kpiRows.slice(0, 6).map((row) => (
            <div key={row.key} className={styles.kpi} data-verdict={row.verdict ?? "none"}>
              <span>{row.label}</span>
              <b>{stateText(row.key, row.raw) ?? showValue(row.raw)}{stateText(row.key, row.raw) ? null : <small>{row.unit}</small>}</b>
            </div>
          )) : <div className={styles.emptyLine}>设备还没有上报数据</div>}
        </div>

        <nav className={styles.tabs} aria-label="设备详情分类">
          {tabs.map(([key, label, badge]) => (
            <button key={key} type="button" className={currentTab === key ? styles.tabOn : ""} onClick={() => setTab(key)} data-testid={`device-detail-tab-${key}`}>
              {label}{badge ? <em data-tone={key === "alarm" ? "bad" : "info"}>{badge}</em> : null}
            </button>
          ))}
        </nav>

        <div className={styles.modalBody}>
          {currentTab === "live" ? (
            <div className={styles.split}>
              <Panel title="测点状态" en="MEASURING POINTS" grow extra={abnormal.length ? <span className={styles.warnText}>{abnormal.length} 项异常</span> : `${pointRows.length} 项`}>
                {pointRows.length ? (
                  <table className={styles.table}>
                    <thead><tr><th>测点</th><th className={styles.num}>实时值</th><th>状态</th><th>判据</th></tr></thead>
                    <tbody>
                      {pointRows.map((row) => (
                        <tr key={row.key} onClick={() => { setTrendKey(row.key); setTab("trend"); }} className={row.key === activeKey ? styles.rowActive : undefined} title="点击查看趋势">
                          <td>{row.label}</td>
                          <td className={styles.num}>{row.raw === undefined ? "—" : stateText(row.key, row.raw) ?? showValue(row.raw, row.unit)}</td>
                          <td>
                            {row.raw === undefined ? <span className={styles.stMuted}>无数据</span>
                              : row.verdict === "high" ? <span className={styles.stBad}>偏高</span>
                              : row.verdict === "low" ? <span className={styles.stBad}>偏低</span>
                              : row.verdict === "ok" ? <span className={styles.stOk}>正常</span>
                              : <span className={styles.stMuted}>—</span>}
                          </td>
                          <td className={styles.reason}>{row.verdict && row.verdict !== "unknown" ? row.reason : ""}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : <div className={styles.emptyLine}>该设备没有登记测点</div>}
              </Panel>
            </div>
          ) : null}

          {currentTab === "alarm" ? (
            <div className={styles.cols3}>
              <Panel title="当前告警" en="ACTIVE ALARMS" grow
                extra={alarms === null ? undefined : activeAlarms.length ? <span className={styles.badText}>{activeAlarms.length} 条</span> : <span className={styles.okText}>无</span>}>
                {alarms === null ? (
                  <div className={styles.emptyLine}>{catalogLoading ? "正在核对设备告警…" : "告警数据暂不可用"}</div>
                ) : activeAlarms.length ? (
                  activeAlarms.slice(0, 6).map((a) => (
                    <div key={a.id} className={styles.alarm} data-sev={a.severity}>
                      <div><b>{a.title}</b><span>{a.severityText}</span></div>
                      <small>{a.code ? `${a.code} · ` : ""}{fmtTime(a.ts)} · {ALARM_STATE_TEXT[a.state]}</small>
                    </div>
                  ))
                ) : <div className={styles.emptyLine}>本机暂无未解除告警</div>}
                {abnormal.length ? (
                  <div className={styles.abnormal}>
                    {abnormal.slice(0, 4).map((row) => (<div key={row.key}><b>{row.label}</b>{row.reason}</div>))}
                  </div>
                ) : null}
              </Panel>

              <Panel title="故障诊断" en="FAULT GUIDE" grow extra={faultRows.length ? `故障库 ${faultRows.length} 条` : undefined}>
                {matchedFaults.length ? matchedFaults.map(({ code, row }) => (
                  row ? (
                    <article key={code} className={styles.fault}>
                      <b>{row.code} · {row.title}</b>
                      <p>{row.desc}</p>
                      <dl>
                        <div><dt>原因</dt><dd>{row.analysis}</dd></div>
                        <div><dt>处理</dt><dd>{row.solution}</dd></div>
                      </dl>
                    </article>
                  ) : (
                    <div key={code} className={styles.emptyLine}>故障码 {code} 未收录在故障库，请查阅原厂手册</div>
                  )
                )) : <div className={styles.emptyLine}>当前没有故障码</div>}
                {faultRows.length ? (
                  <>
                    <input type="search" className={styles.search} value={faultQuery} onChange={(e) => setFaultQuery(e.target.value)} placeholder="输入故障码或关键字查询" aria-label="查询故障码" />
                    {searched.map((row) => (
                      <article key={row.code} className={styles.fault}>
                        <b>{row.code} · {row.title}</b>
                        <dl>
                          <div><dt>原因</dt><dd>{row.analysis}</dd></div>
                          <div><dt>处理</dt><dd>{row.solution}</dd></div>
                        </dl>
                      </article>
                    ))}
                    {faultQuery.trim() && !searched.length ? <div className={styles.emptyLine}>没有匹配的故障码</div> : null}
                  </>
                ) : null}
              </Panel>

              <Panel title="告警记录" en="TIMELINE" grow>
                {(alarms ?? []).length || activity.length ? (
                  <ol className={styles.timeline}>
                    {[
                      ...(alarms ?? []).map((a) => ({ id: `a-${a.id}`, ts: a.ts, title: a.title, state: ALARM_STATE_TEXT[a.state], tone: a.state })),
                      ...activity.map((c) => ({ id: `c-${c.id}`, ts: c.ts, title: `操作 · ${c.title}`, state: c.state, tone: "control" as const })),
                    ]
                      .sort((x, y) => (y.ts ?? 0) - (x.ts ?? 0))
                      .slice(0, 20)
                      .map((item) => (
                        <li key={item.id} data-tone={item.tone}>
                          <span>{fmtTime(item.ts)}</span>
                          <b title={item.title}>{item.title}</b>
                          <em>{item.state}</em>
                        </li>
                      ))}
                  </ol>
                ) : <div className={styles.emptyLine}>暂无告警或操作记录</div>}
              </Panel>
            </div>
          ) : null}

          {currentTab === "trend" ? (
            <Panel
              title="参数趋势"
              en="TREND"
              grow
              extra={
                <span className={styles.seg}>
                  {(["1h", "24h", "7d"] as const).map((w) => (
                    <button key={w} type="button" className={w === trendWindow ? styles.segOn : ""} onClick={() => setTrendWindow(w)}>
                      {w === "1h" ? "1小时" : w === "24h" ? "24小时" : "7天"}
                    </button>
                  ))}
                </span>
              }
            >
              <div className={styles.pills}>
                {defs.map((d) => (
                  <button key={d.key} type="button" className={d.key === activeKey ? styles.pillOn : ""} onClick={() => setTrendKey(d.key)}>
                    {pointLabel(d.key, d.label)}
                  </button>
                ))}
                {activeStats.max !== null ? (
                  <span className={styles.stats}>
                    均值 <b>{formatValue(activeStats.mean, activeDef?.unit)}</b>
                    最高 <b>{formatValue(activeStats.max, activeDef?.unit)}</b>
                    最低 <b>{formatValue(activeStats.min, activeDef?.unit)}</b>
                  </span>
                ) : null}
              </div>
              <div className={styles.chartBox}>
                {history.loading ? <div className={styles.emptyLine}>正在读取历史数据…</div>
                  : history.error ? <div className={styles.emptyLine}>历史数据暂不可用</div>
                  : <TrendChart points={activePoints} unit={activeDef?.unit ?? ""} low={activeRange?.min} high={activeRange?.max} />}
              </div>
            </Panel>
          ) : null}

          {currentTab === "file" ? (
            <div className={styles.cols2}>
              <Panel title="铭牌参数" en="NAMEPLATE" grow>
                {nameplate.length ? (
                  <dl className={styles.plate}>
                    {nameplate.map(([k, v]) => (<div key={k}><dt>{k}</dt><dd>{v}</dd></div>))}
                  </dl>
                ) : <div className={styles.emptyLine}>暂未登记铭牌参数，可在平台设备属性里补充型号、厂商、额定功率</div>}
                {linkedScreens.length && onOpenLinkedScreen ? (
                  <div className={styles.linked}>
                    {linkedScreens.map((target) => (
                      <button key={`${target.kind}:${target.id}`} type="button" onClick={() => onOpenLinkedScreen(target)}>
                        <em>{target.kind === "2d" ? "2D 组态" : "3D 场景"}</em>{target.title}<b>进入 ›</b>
                      </button>
                    ))}
                  </div>
                ) : null}
              </Panel>
              <Panel title="手册与台账" en="MANUALS" grow>
                {catalogLoading ? <div className={styles.emptyLine}>正在读取厂商型号库…</div> : manualRows.length ? (
                  <div className={styles.manuals}>
                    {manualRows.map((row) => (
                      <div key={`${row.modelId}-${row.manualId}`} className={styles.manual}>
                        <span title={row.fileName}>{row.title}<small>{row.model}</small></span>
                        {row.isPdf !== false ? <button type="button" onClick={() => void openManual(row, true)}>预览</button> : null}
                        <button type="button" onClick={() => void openManual(row, false)}>下载</button>
                      </div>
                    ))}
                  </div>
                ) : <div className={styles.emptyLine}>厂商型号库里没有与本设备匹配的手册</div>}
                {plcLedger.length ? (
                  <table className={styles.table}>
                    <thead><tr><th>点位功能</th><th>PLC 地址</th><th>网关变量</th></tr></thead>
                    <tbody>{plcLedger.map(([label, addr, variable]) => (<tr key={`${label}-${addr}`}><td>{label}</td><td><code>{addr}</code></td><td><code>{variable}</code></td></tr>))}</tbody>
                  </table>
                ) : null}
              </Panel>
            </div>
          ) : null}

          {currentTab === "control" ? (
            <Panel title="设备操作" en="CONTROL" grow>
              {specs.loading ? <div className={styles.emptyLine}>正在读取控制规格…</div> : !hasControl ? (
                <div className={styles.emptyLine}>{specs.note || "该设备没有开放远程操作"}</div>
              ) : (
                <div className={styles.control}>
                  {specs.supportsSwitch ? (
                    <div className={styles.switchRow}>
                      <button type="button" disabled={busy} onClick={() => void runSwitchDrill("START")}>启动 · 预检</button>
                      <button type="button" disabled={busy} onClick={() => void runSwitchDrill("STOP")}>停止 · 预检</button>
                    </div>
                  ) : null}
                  {specs.list.length ? (
                    <>
                      <select value={spec?.key ?? ""} onChange={(e) => { setTuneKey(e.target.value); setTuneTarget(""); setReceipt(null); }} aria-label="调节参数">
                        {specs.list.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                      </select>
                      {spec ? (
                        <div className={styles.rangeLine}>
                          当前 <b>{specCurrent === null ? "—" : `${specCurrent}${spec.unit}`}</b>
                          安全范围 <b>{spec.safeMin}～{spec.safeMax}{spec.unit}</b>
                          单次 ≤ <b>{spec.maxStepDelta}{spec.unit}</b>
                        </div>
                      ) : null}
                      {spec?.physicsNote ? <div className={styles.emptyLine}>{spec.physicsNote}</div> : null}
                      <div className={styles.tuneRow}>
                        <input type="number" value={tuneTarget} step="any" min={spec?.safeMin} max={spec?.safeMax} placeholder="目标值" onChange={(e) => setTuneTarget(e.target.value)} aria-label="目标值" />
                        <button type="button" disabled={busy} onClick={() => void runTuneDrill()}>演练预检</button>
                      </div>
                    </>
                  ) : null}
                  <button type="button" className={styles.live} disabled={!DEVICE_DETAIL_LIVE_CONTROL} title="正式下发会真实改变现场设备，验收通过后开启">
                    正式下发（验收后开启）
                  </button>
                  {receipt ? (
                    <div className={styles.receipt} data-tone={receipt.tone} role="status"><b>{receipt.title}</b>{receipt.text}</div>
                  ) : null}
                  {specs.note ? <div className={styles.emptyLine}>{specs.note}</div> : null}
                </div>
              )}
            </Panel>
          ) : null}
        </div>
      </div>
    </div>
  );
}
