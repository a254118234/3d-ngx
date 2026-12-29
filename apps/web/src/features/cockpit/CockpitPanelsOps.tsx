import { rowAction, TbDetailRow } from "../../components/TbListRow";
import { TbInput, TbSelect } from "@/components/TbFields";
import { useCallback, useEffect, useRef, useState } from "react";
import type { EnergyBusinessRole } from "@/auth/adopt-session-from-url";
import {
  actOnAiPrescription,
  actOnAlarmEvents,
  alarmEventTotal,
  fetchAiPatrolOverview,
  fetchTrendPatrolEvidence,
  fetchAlarmAssignees,
  fetchAlarmDetail,
  fetchAlarmEvents,
  fetchAlarmRules,
  cockpitRequest,
  fetchSiteMode,
  fetchScopeSummary,
  fetchShadowLedger,
  fetchSiteDevices,
  fetchTuningSpecs,
  previewRlShield,
  switchSiteMode,
  triggerAiPatrolRun,
  triggerControlEStop,
} from "./cockpit-api";
import {
  AreaLineChart,
  BarTrendChart,
  GaugeChart,
  HudPanel,
  RingChart,
} from "./CockpitCharts";
import {
  canControlEquipment,
  canDismissOrVerifyPrescription,
  canManageAlarmRules,
   type CockpitMenuKey,
} from "./cockpit-role";
import { patrolSnapshot } from "./PatrolPlayback";
import { PatrolFlow } from "./PatrolFlow";
import { PatrolStreamSummary } from "./PatrolStreamSummary";
import { useCockpitFlow } from "./CockpitFlow";
import { fetchRollup, periodWindow } from "./energy-evidence";
import { inspectCoverage } from "./analysis-evidence";
import { inventory, isUuid, matchesDevice, readOpsTelemetry, deviceEvidence, siteCapability, shadowData } from "./OpsEvidence";
import { OpsControls } from "./OpsControls";
import { isCarrierUnit, isTianjiao } from "./plant-inventory";
import ops from "./OpsPanels.module.css";
import { CockpitAiHarnessWorkbench } from "./CockpitAiHarnessWorkbench";
import {
  DeviceDiagnosticTracePanel,
  TechHelpIcon,
  resolveAlarmDualCopy,
  resolvePatrolDualCopy,
} from "./DeviceDiagnosticTracePanel";
import styles from "./CockpitBigScreenHud.module.css";

export interface CockpitSharedPanelProps {
  l2Key: string;
  role: EnergyBusinessRole;
  allowEnergyControl: boolean;
  siteId?: string;
  siteName?: string;
  sceneId?: string;
  sceneReadonly?: boolean;
  customerId?: string | null;
  onRefreshBadges?: () => void;
  onFocus3dDevice?: (deviceId: string, deviceName?: string) => void;
  onOpen2d?: () => void;
  patrolReplaySeq?: number;
}

function asArray(val: unknown): Record<string, unknown>[] {
  return Array.isArray(val) ? (val as Record<string, unknown>[]) : [];
}

function asObj(val: unknown): Record<string, unknown> {
  return val && typeof val === "object" && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : {};
}

function fmtNum(val: unknown, digits = 1): string {
  const n = typeof val === "number" ? val : Number(val);
  if (val === null || val === undefined || val === "" || !Number.isFinite(n)) return "--";
  return n.toFixed(digits);
}

function fmtTime(val: unknown): string {
  const n = typeof val === "number" ? val : Number(val);
  if (!Number.isFinite(n) || n <= 0) return typeof val === "string" && val ? val : "--";
  return new Date(n).toLocaleString("zh-CN", { hour12: false });
}

function MonitorTimestamp({ ts }: { ts: number }) {
  const date = new Date(ts);
  if (ts <= 0 || !Number.isFinite(date.getTime())) return <>--</>;
  return (
    <time className={ops.measureGroup} dateTime={date.toISOString()}>
      <span>{date.toLocaleDateString("zh-CN")}</span>{" "}
      <span>{date.toLocaleTimeString("zh-CN", { hour12: false })}</span>
    </time>
  );
}

const BUILTIN_ALARM_FAULT_GUIDE: Record<string, { desc: string; analysis: string; solution: string; source: string }> = {
  PLC_FLT_2: {
    desc: "开利热泵外机综合保护报警（PLC 采集故障等级=2）",
    analysis: "西门子 S7-200 SMART 仅采集开利 30005+100×address 故障等级字(=2)，未读取 30044 具体 ASCII 故障码；关机态(unit_switch=0)属备机断电或水路未导通常态信号，开机运行触发多为水流开关(SW753)、高压(SW754)或从机通讯(CM001~016)保护。",
    solution: "关机备机态无需排障；开机运行触发时请核查循环水流量、支路蝶阀开度及机组线控器具体报警号，排除后执行 40057 故障复位。",
    source: "开利 30RQ / 西门子 S7-200 SMART",
  },
  CARRIER_ALM_L2: {
    desc: "开利热泵外机综合保护报警（PLC 采集故障等级=2）",
    analysis: "PLC 采集到开机运行中的开利外机 30005+100×address 故障等级=2，常见为靶式水流开关断开(SW753)、冷凝高压(SW754)或出水防冻(TH702)保护。",
    solution: "核查一次泵流量、电动蝶阀开度与现场机组 Pro-Dialog 控制器报警号，排除后执行 40057 故障复位。",
    source: "开利 30RQ 运行维护手册 §17/§18",
  },
  PLC_FLT_1: {
    desc: "开利热泵外机一般运行警告（PLC 采集故障等级=1）",
    analysis: "PLC 采集到开利外机 30005+100×address 故障等级=1（轻微警告/限载运行，未停机）。",
    solution: "巡检风侧翅片换热器、控制箱散热及进出水温差，现场核对线控器警告码。",
    source: "开利 30RQ 运行维护手册 §17/§18",
  },
  CARRIER_WARN_L1: {
    desc: "开利热泵外机一般运行警告（PLC 采集故障等级=1）",
    analysis: "PLC 采集到开利外机 30005+100×address 故障等级=1（轻微警告/限载运行，未停机）。",
    solution: "巡检风侧翅片换热器、控制箱散热及进出水温差，现场核对线控器警告码。",
    source: "开利 30RQ 运行维护手册 §17/§18",
  },
  VFD_FAULT: {
    desc: "西门子 SINAMICS G120C 水泵变频器综合故障",
    analysis: "PLC 监测到循环水泵变频器故障反馈位触发，常见为电机过流(F07801)、直流母线过欠压(F30002/F30003)或过温/堵转(F30004/F07900)。",
    solution: "查看变频柜 BOP-2 面板具体 F 故障号，核查三相供电与水泵叶轮阻力，排除后执行水泵故障复位。",
    source: "西门子 G120C 参数手册",
  },
};

function resolveAlarmFaultExplanation(
  alarmDetail: Record<string, unknown> | null,
  selectedAlarm: Record<string, unknown> | undefined,
): { code: string; desc: string; analysis: string; solution: string; source: string } | null {
  const fi = asObj(alarmDetail?.faultInfo ?? selectedAlarm?.faultInfo);
  if (typeof fi.desc === "string" && fi.desc.trim()) {
    return {
      code: String(fi.code ?? alarmDetail?.faultCode ?? selectedAlarm?.faultCode ?? ""),
      desc: fi.desc.trim(),
      analysis: String(fi.analysis ?? ""),
      solution: String(fi.solution ?? ""),
      source: String(fi.source ?? "厂商型号故障码字典"),
    };
  }
  const blob = [
    alarmDetail?.faultCode,
    selectedAlarm?.faultCode,
    selectedAlarm?.type,
    alarmDetail?.message,
    selectedAlarm?.message,
  ]
    .map((v) => String(v ?? ""))
    .join(" ");
  const m = blob.match(/\b(PLC_FLT_\d+|CARRIER_(?:ALM|WARN)_L\d+|VFD_FAULT|MBUS_ERR_\d+)\b/i);
  if (!m?.[1]) return null;
  const code = m[1].toUpperCase();
  if (code.startsWith("MBUS_ERR_")) {
    return {
      code,
      desc: `西门子 S7-200 SMART Modbus RTU 主站轮询通讯异常 (${code})`,
      analysis: "依据 S7-200 SMART 系统手册 §9.3.2.4：3/105=从站超时无响应，1/8=奇偶或CRC干扰，6=轮询忙冲突，101/102=寄存器地址越界。",
      solution: "检查 RS485 A/B 屏蔽双绞线、从站供电与 9600-8-N-1 串口参数配置。",
      source: "西门子 S7-200 SMART 系统手册 §9.3.2.4",
    };
  }
  const hit = BUILTIN_ALARM_FAULT_GUIDE[code] ?? (code.startsWith("PLC_FLT_") ? BUILTIN_ALARM_FAULT_GUIDE.PLC_FLT_2 : null);
  return hit ? { code, ...hit } : null;
}

/* ==================== 1. 首页（左右双翼悬浮 HUD 玻璃速览，中间留空 3D 实景） ==================== */
export function CockpitHomeKpiCard({
  siteId,
  scopeType = "site",
  customerId,
  onClose,
  onNavigateMenu,
  onFocus3dDevice,
}: {
  siteId?: string;
  scopeType?: "site" | "asset";
  customerId?: string | null;
  onClose: () => void;
  onNavigateMenu?: (menu: CockpitMenuKey) => void;
  onFocus3dDevice?: (deviceId: string, deviceName?: string) => void;
}) {
  const scopeKey = JSON.stringify([siteId, scopeType, customerId]);
  const [last, setLast] = useState<{ key: string; summary: Record<string, unknown> | null;
    comp: Record<string, unknown> | null; alarms: Record<string, unknown>[] | null }>();
  useEffect(() => {
    if (!isUuid(siteId)) return;
    let cancelled = false;
    void Promise.all([
      fetchScopeSummary(siteId, customerId, scopeType),
      scopeType === "site" && !isTianjiao(siteId) ? fetchRollup(siteId, periodWindow("week")).catch(() => null) : null,
      scopeType === "site" ? fetchAlarmEvents({ siteId, customerId, tab: "active", pageSize: 5 }) : null,
    ]).then(([summary, comp, alarm]) => {
      if (cancelled) return;
      const rows = asArray(alarm?.data?.data);
      const valid = alarm && alarmEventTotal(alarm) !== null && rows.every(r => r.siteId === siteId && r.cleared === false);
      setLast({ key: scopeKey, summary: summary.ok ? summary.data : null, comp,
        alarms: valid && (rows.length || alarmEventTotal(alarm) === 0) ? rows : null });
    });
    return () => { cancelled = true; };
  }, [siteId, customerId, scopeType, scopeKey]);

  const data = last?.key === scopeKey ? last : null;
  const summary = data?.summary;
  const coverage = siteId ? inspectCoverage({ id: siteId, type: scopeType }, summary, Date.now()) : null;
  const metric = (name: string) => {
    if (isTianjiao(siteId) && name !== "outdoorTempC") return null;
    const point = asObj(asObj(summary?.instant)[name]);
    return coverage?.recent && point.freshness === "FRESH" && typeof point.ts === "number" &&
      point.ts <= coverage.asOfTs + 5000 && typeof point.value === "number" && Number.isFinite(point.value)
      ? point.value : null;
  };
  const inletPower = coverage?.powerTs ? metric("inletActivePowerKw") : null;
  const onlinePct = coverage?.total ? coverage.recent / coverage.total * 100 : null;
  const copVal = inletPower != null && inletPower > 0 && (metric("coolingPowerKw") || metric("heatingPowerKw"))
    ? metric("systemScop") : null;
  const alarms = data?.alarms;
  const weekBars = asArray(data?.comp?.series).flatMap(b => {
    const value = asObj(b.byKind).elec;
    return typeof value === "number" && Number.isFinite(value) ? [{ label: String(b.bucket).slice(-5), value }] : [];
  });
  const kpi = asObj(data?.comp?.kpi);
  const withMeters = Number(asObj(data?.comp?.coverage).metersCounted) > 0;
  return (
    <div className={styles.homeDualFloat} data-testid="cockpit-home-kpi-card">
      <div className={styles.homeCol}>
        <HudPanel
          title="运行与用能速览"
          rightSlot={
            <button type="button" className={`${styles.btn} ${styles.btnSm}`} onClick={onClose}>
              收起速览
            </button>
          }
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 10 }}>
            {onlinePct == null ? <span className={ops.note}>上报率待核实</span> : <RingChart
              percent={onlinePct}
              mainText={`${onlinePct.toFixed(0)}%`}
              subText="近期上报率"
              size={98}
              color="#38bdf8"
            />}
            <div className={styles.triGrid} style={{ flex: 1 }}>
              <div className={styles.kpiBox}>
                <div className={styles.kpiLabel}>近期上报 / 设备总数</div>
                <div className={styles.kpiVal}>
                  {String(coverage?.recent ?? "--")} / {String(coverage?.total ?? "--")}
                </div>
              </div>
              <div className={styles.kpiBox}>
                <div className={styles.kpiLabel}>进线有功功率</div>
                <div className={styles.kpiVal}>
                  {fmtNum(inletPower, 1)}
                  <span className={styles.kpiUnit}>kW</span>
                </div>
              </div>
              <div className={styles.kpiBox}>
                <div className={styles.kpiLabel}>近 7 日已计量用电</div>
                <div className={styles.kpiVal} style={{ color: "#6ee7b7" }}>
                  {fmtNum(withMeters && weekBars.length ? weekBars.reduce((sum, r) => sum + r.value, 0) : null, 1)}
                  <span className={styles.kpiUnit}>kWh</span>
                </div>
              </div>
              <div className={styles.kpiBox}>
                <div className={styles.kpiLabel}>近 7 日综合用能费用</div>
                <div className={styles.kpiVal} style={{ color: "#7dd3fc" }}>
                  ¥{fmtNum(withMeters ? kpi.cost : null, 1)}
                </div>
              </div>
            </div>
          </div>
          <div className={styles.triGrid}>
            <div className={styles.kpiBox}>
              <div className={styles.kpiLabel}>室外环境温度</div>
              <div className={styles.kpiVal}>
                {fmtNum(metric("outdoorTempC"), 1)}
                <span className={styles.kpiUnit}>°C</span>
              </div>
            </div>
            <div className={styles.kpiBox}>
              <div className={styles.kpiLabel}>实测冷量 / 热量功率</div>
              <div className={styles.kpiVal}>
                {fmtNum(metric("coolingPowerKw"), 1)} /{" "}
                {fmtNum(metric("heatingPowerKw"), 1)}
                <span className={styles.kpiUnit}>kW</span>
              </div>
            </div>
          </div>
        </HudPanel>

        <HudPanel title="近 7 日用电趋势" subText="kWh · 仅有读数的日期">
          {withMeters && weekBars.length ? <BarTrendChart data={weekBars} unit="kWh" height={148} /> :
            isTianjiao(siteId) ? "关口电表待核实，联调数据不计入实测节费" : "暂无可核实的电表读数"}
        </HudPanel>
      </div>

      <div className={styles.homeCol}>
        <HudPanel
          title="冷热源群控能效表盘"
          rightSlot={
            onNavigateMenu ? (
              <button
                type="button"
                className={`${styles.btn} ${styles.btnSm}`}
                onClick={() => onNavigateMenu("monitor")}
              >
                进入监控
              </button>
            ) : null
          }
        >
          <div style={{ display: "flex", justifyContent: "space-around", alignItems: "center", gap: 8 }}>
            {copVal != null ? <GaugeChart value={copVal} max={Math.max(7, copVal)} label="系统瞬时能效" unit="SCOP" color="#34d399" /> : "能效待核实，请核对热量与用电计量"}
          </div>
        </HudPanel>

        <HudPanel
          title="直属设备未解除告警"
          rightSlot={
            onNavigateMenu ? (
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnSm}`}
                  onClick={() => onNavigateMenu("alarm")}
                >
                  全部告警
                </button>
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnSm}`}
                  onClick={() => onNavigateMenu("log")}
                >
                  事件日志
                </button>
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnSm}`}
                  onClick={() => onNavigateMenu("ai")}
                >
                  AI巡检
                </button>
              </div>
            ) : null
          }
        >
          {!alarms ? <div className={ops.note}>{scopeType === "asset" ? "请在设备详情查看告警" : "告警清单待核实"}</div> : alarms.length === 0 ? (
            <div style={{ color: "#86efac", padding: "10px 0", fontSize: 12.5 }}>
              当前直属设备暂无未解除告警
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
              {alarms.slice(0, 4).map((a, idx) => {
                const devId = String(a.originatorId ?? a.deviceId ?? "");
                const devName = String(a.deviceName ?? a.originatorLabel ?? "现场设备");
                const sev = String(a.severity ?? "WARNING").toUpperCase();
                return (
                  <div
                    key={String(a.id ?? idx)}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      padding: "6px 8px",
                      borderRadius: 4,
                      background: "rgba(15, 52, 118, 0.48)",
                      border: "1px solid rgba(96, 184, 255, 0.24)",
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <span
                          className={`${styles.statusCell} ${
                            sev === "CRITICAL" || sev === "MAJOR" ? styles.stErr : styles.stWarn
                          }`}
                        >
                          {String(a.severityText ?? sev)}
                        </span>
                        <strong style={{ fontSize: 12.5, color: "#f0f8ff" }}>
                          {String(a.type ?? a.ruleName ?? "遥测越限")}
                        </strong>
                      </div>
                      <div style={{ fontSize: 11.5, color: "#93c5fd", marginTop: 2 }}>
                        {devName} · {fmtTime(a.startTs ?? a.createdTime)}
                      </div>
                    </div>
                    {devId && onFocus3dDevice ? (
                      <button
                        type="button"
                        className={`${styles.btn} ${styles.btnSm}`}
                        onClick={() => onFocus3dDevice(devId, devName)}
                      >
                        3D定位
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </HudPanel>
      </div>
    </div>
  );
}

/* ==================== 2. 运行监控（五类子系统台账 + 三级五重护栏受控调优工作台） ==================== */
const categories: Record<string, RegExp> = {
  hvac: /模块机|开利|热泵|冷机|冷水|磁悬浮|离心|螺杆|主机|水泵|循环泵|冷却塔|末端|风盘|新风|空调|阀门|chiller|pump|tower|hvac|fcu|ahu|vav|valve/i,
  steam_air: /空压|压缩空气|干燥机|储气|蒸汽|锅炉|热力|换热|板换|分汽缸|燃气|compressor|steam|boiler|exchanger|gas/i,
  power: /电表|表计|配电|变配电|进线|馈线|变压器|开关柜|电容|水表|气表|流量计|热量表|能量表|meter|power|elec|breaker|transformer|flow/i,
  production: /产线|车间|拉丝|成缆|挤塑|机台|工艺|变频|电机|风机|水处理|网关|群控|控制柜|plc|gateway|line|motor|inverter|fan/i,
  env: /温湿度|温度|压力|压差|露点|液位|传感|气象|环境|sensor|temp|humidity|pressure|weather|env/i,
};

function useOpsScope(props: CockpitSharedPanelProps) {
  const { scopeType, sceneReadonly, sceneMatches, focus, authority } = useCockpitFlow();
  const readonly = !!(sceneReadonly || props.sceneReadonly || sceneMatches === false || props.role === "viewer");
  return { readonly, key: JSON.stringify([props.siteId, props.customerId, props.sceneId, props.l2Key, scopeType,
    props.role, props.allowEnergyControl, authority, readonly, focus.deviceId, focus.alarmId, focus.prescriptionId]) };
}

function OpsLinks({ deviceId, from, commandId, alarmId }: {
  deviceId: string; from: "monitor" | "alarm" | "ai"; commandId?: string; alarmId?: string;
}) {
  const { go, canVisit } = useCockpitFlow();
  if (!isUuid(deviceId)) return null;
  return <div className={ops.actions}>
    {from !== "monitor" && canVisit("monitor") && <button type="button" className={styles.btn}
      onClick={() => go("monitor", "all", { deviceId })}>设备工况</button>}
    {from !== "alarm" && canVisit("alarm") && <button type="button" className={styles.btn}
      onClick={() => go("alarm", "active", { deviceId })}>设备告警</button>}
    {from !== "ai" && canVisit("ai") && <button type="button" className={styles.btn}
      onClick={() => go("ai", "prescriptions", { deviceId })}>AI 建议</button>}
    {canVisit("log") && <button type="button" className={styles.btn}
      onClick={() => go("log", "events", { deviceId })}>工况事件</button>}
    {canVisit("log") && (alarmId ?
      <button type="button" className={styles.btn} onClick={() => go("log", "alarm", { deviceId, alarmId })}>处置记录</button> :
      <button type="button" className={styles.btn} onClick={() => go("log", "control",
        commandId ? { deviceId, commandId } : { deviceId })}>控制轨迹</button>)}
  </div>;
}

function OpsFocus({ label }: { label?: string }) {
  const { clearFocus, focus } = useCockpitFlow();
  const id = focus.alarmId || focus.prescriptionId || focus.deviceId;
  return id ? <div className={ops.actions}>
    <span className={ops.note}>仅看 {label || id}</span>
    <button type="button" className={styles.btn} onClick={clearFocus}>清除筛选</button>
  </div> : null;
}

export function CockpitMonitorPanel(props: CockpitSharedPanelProps) {
  const { key, readonly } = useOpsScope(props);
  return <MonitorWorkspace key={key} {...props} sceneReadonly={readonly} />;
}

async function monitorSnapshot(siteId: string, scopeType: "site" | "asset", customerId?: string | null) {
  const [sum, devices, settings, control, alarms] = await Promise.all([
    fetchScopeSummary(siteId, customerId, scopeType),
    fetchSiteDevices(siteId, customerId),
    fetchTuningSpecs(),
    scopeType === "site" ? fetchSiteMode(siteId) : null,
    fetchAlarmEvents({ customerId, tab: "active", pageSize: 200 }),
  ]);
  const list = inventory(siteId, devices);
  const latest = await readOpsTelemetry(list?.rows ?? []);
  const events = asArray(alarms.data?.data);
  const alerts = new Map<string, number>();
  let alarmsComplete = alarmEventTotal(alarms) === events.length && !alarms.data?.hasNext;
  if (alarms.ok && alarms.data?.tab === "all") for (const row of events) {
    const id = String(row.originatorId ?? row.deviceId);
    if (!list?.byId.has(id)) continue;
    if (row.cleared !== false || !matchesDevice(row, list.byId.get(id))) { alarmsComplete = false; continue; }
    alerts.set(id, (alerts.get(id) ?? 0) + 1);
  }
  return {
    list, alerts, alarmsComplete, latest, summary: sum.ok ? sum.data : null,
    specs: settings.ok ? asArray(settings.data?.specs).filter(s => typeof s?.key === "string" && s.key &&
      Number.isFinite(s.safeMin) && Number.isFinite(s.safeMax)) : [],
    mode: control?.ok && siteCapability(control.data, siteId).valid ? control.data : null,
    now: Date.now(),
  };
}

function MonitorWorkspace({
  siteId, siteName, sceneId, sceneReadonly, role, allowEnergyControl, customerId, l2Key, onFocus3dDevice, onOpen2d,
}: CockpitSharedPanelProps) {
  const { scopeType, focus } = useCockpitFlow();
  const [snapshot, setSnapshot] = useState<Awaited<ReturnType<typeof monitorSnapshot>>>();
  const [refresh, setRefresh] = useState(0);
  const [selected, setSelected] = useState("");
  const [filter, setFilter] = useState("全部");
  const [search, setSearch] = useState("");
  const [traceOpen, setTraceOpen] = useState(false);
  useEffect(() => {
    if (!isUuid(siteId)) return;
    let stale = false;
    let timer: number;
    const load = async () => {
      const next = await monitorSnapshot(siteId, scopeType, customerId);
      if (stale) return;
      setSnapshot(next);
      timer = window.setTimeout(() => void load(), 60000);
    };
    void load();
    return () => { stale = true; window.clearTimeout(timer); };
  }, [siteId, scopeType, customerId, refresh]);

  const list = snapshot?.list;
  const now = Date.now();
  const summary = snapshot?.summary;
  const coverage = siteId && inspectCoverage({ id: siteId, type: scopeType }, summary, now);
  const instant = asObj(summary?.instant);
  const mode = snapshot?.mode;
  const category = categories[l2Key];
  const tianjiao = isTianjiao(siteId);
  const unitsOnly = tianjiao && l2Key === "hvac" && !focus.deviceId;
  const inventoryRows = (list?.rows ?? []).map(device => {
    const id = String(device.id);
    const evidence = deviceEvidence(device, snapshot?.latest.get(id), now);
    const count = snapshot?.alerts.get(id);
    const abnormal = !!count || evidence.fault || evidence.warning;
    const name = String(device.label || device.name || id);
    const text = [name, device.name, device.type].join(" ");
    return { device, id, name, text, evidence, count, abnormal };
  });
  const units = tianjiao ? inventoryRows.filter(item => isCarrierUnit(item.id)) : [];
  const rows = unitsOnly ? units : inventoryRows.filter(item => focus.deviceId ?
    item.id === focus.deviceId : !category || category.test(item.text));
  const unitPower = units.filter(row => row.evidence.power !== null && row.evidence.power >= 0);
  const completePower = list?.complete && units.length === 9 && unitPower.length === 9;
  const display = rows.filter(row => (row.text + " " + row.id).toLowerCase().includes(search.trim().toLowerCase()) &&
    (filter === "全部" || (filter === "异常" && row.abnormal) || (filter === "缺报或过期" && row.evidence.gap) ||
      (filter === "待核实" && row.evidence.state === "待核实") || row.evidence.state === filter));
  const current = display.find(row => row.id === selected) ?? display[0];
  const error = !isUuid(siteId) ? "请先选择项目空间或机房" : !snapshot ? "正在读取设备与测点…" :
    !list ? "无法核实当前范围的设备清单，请检查授权后重试" : "";
  const recent = coverage && coverage.recent;
  const count = (n: number) => list ? n : "—";
  const stats = [
    unitsOnly ? ["机组近期上报", list ? units.filter(row => row.evidence.fresh).length + " / 9" : "—",
      "仅统计绑定的开利机组"] :
      ["范围内近期上报", coverage ? recent + " / " + coverage.total : "—", scopeType === "asset" ? "本机房及下级" : "本项目空间及下级"],
    tianjiao ? ["9 台机组功率", completePower ? fmtNum(unitPower.reduce((total, row) =>
      total + Number(row.evidence.power), 0)) + " kW" : "待核实",
      "有效 " + unitPower.length + " / 9 · 非关口功率"] :
      ["近期进线功率", coverage && coverage.powerTs ? fmtNum(asObj(instant.inletActivePowerKw).value) + " kW" : "—",
      coverage && coverage.powerTs ? fmtTime(coverage.powerTs) : "无有效进线读数"],
    ["分类内运行中", count(rows.filter(r => r.evidence.state === "运行中").length), "仅统计有效运行信号"],
    ["分类内异常", count(rows.filter(r => r.abnormal).length), snapshot?.alarmsComplete ? "未解除告警或异常信号" : "告警清单未核全"],
    ["分类内缺报或过期", count(rows.filter(r => r.evidence.gap).length), "仅核对所查测点"],
    ["项目空间控制模式", mode?.eStopActive ? "急停锁定" : siteModeNames[String(mode?.effectiveMode)] ?? "—",
      sceneReadonly || scopeType === "asset" ? "当前范围只读" : mode?.canSwitch === true ? "已核对项目空间权限" : "未确认控制权限"],
  ];
  return <div className={styles.workspaceBody}>
    <div className={styles.metricGrid6}>{stats.map(([label, value, note]) => <div className={styles.kpiBox} key={label}>
      <div className={styles.kpiLabel}>{label}</div>
      <div className={styles.kpiVal}>{value}</div><div className={styles.kpiMeta}>{note}</div>
    </div>)}</div>
    <div className={styles.splitGrid}>
      <HudPanel title="设备运行监控" subText={siteName}
        rightSlot={<div className={ops.actions}>
          {onOpen2d && <button type="button" className={styles.btn} onClick={onOpen2d}>2D 工艺图</button>}
          <button type="button" className={styles.btn} onClick={() => { setSnapshot(undefined); setRefresh(n => n + 1); }}>刷新工况</button>
        </div>}>
        <div className={ops.stack}>
          <OpsFocus label={focus.deviceId && rows[0]?.name} />
          <div className={ops.actions}>
            <TbInput type="search" className={styles.inputField} value={search} placeholder="查设备名称、类型或编号"
              aria-label="查设备" onChange={e => setSearch(e.target.value)} />
            {["全部", "异常", "缺报或过期", "待核实", "运行中", "已停机"].map(key =>
              <button type="button" key={key} className={`${styles.btn} ${styles.btnSm} ${filter === key ? styles.btnPrimary : ""}`}
                aria-pressed={filter === key} onClick={() => setFilter(key)}>{key}</button>)}
          </div>
          {list && <div className={ops.note}>显示 {display.length} / {rows.length} 台 · {fmtTime(snapshot?.now)} 更新
            {unitsOnly && units.length !== 9 && " · 9 台机组档案未核全"}
            {!list.complete && " · 清单未取全，仅展示已核对设备"}
            {rows.some(row => row.evidence.state === "待核实") && " · 部分测点读取失败"}
            {!snapshot?.alarmsComplete && " · 告警未取全，请按设备查看"}</div>}
          <table className={styles.dataTable + " " + ops.monitorTable}>
            <thead><tr>
              <th>设备名称</th><th>状态</th><th className="tb-number">功率 / 出水</th><th className="tb-number">最新测点时间</th>
            </tr></thead>
            <tbody>{!display.length ? <tr><td colSpan={4}>{error || (focus.deviceId && !rows.length ?
              "此设备不在当前清单内" : "当前分类与筛选下没有设备")}</td></tr> :
              display.map(({ id, device, name, evidence, count, abnormal }) => <tr key={id}
                className={current?.id === id ? styles.rowSelected : undefined}
                {...rowAction(() => setSelected(id), true)}>
                <td><button type="button" className={ops.rowButton} onClick={() => setSelected(id)}>{name}</button>
                  <div className={ops.note}>{String(device.type || "")}</div></td>
                <td>
                  <div className={ops.deviceStatus}>
                    <span className={styles.statusCell + " " + (abnormal ? styles.stErr : evidence.fresh ? styles.stInfo : styles.stWarn)}>
                      {evidence.state}
                    </span>
                    {count && <span className={styles.statusCell + " " + styles.stErr}>{count} 条告警</span>}
                  </div>
                </td>
                <td className="tb-number">
                  <div className={ops.measureGroup}>
                    <span>{fmtNum(evidence.power)} kW</span>
                    <span className={ops.measureDivider} aria-hidden="true"> / </span>
                    <span>{fmtNum(evidence.supply)} °C</span>
                  </div>
                </td>
                <td className="tb-number"><MonitorTimestamp ts={evidence.lastTs} /></td>
              </tr>)}</tbody>
          </table>
        </div>
      </HudPanel>
      <HudPanel title="设备详情与受控操作">
        {!current || !siteId ? <div className={ops.note}>{error || "请选择设备"}</div> :
          <div className={ops.stack}>
            <div className={ops.detail}>
              <div className={ops.heading}>{current.name} · {current.evidence.state}</div>
              <div className={ops.note}>{current.id}</div>
              <div>进水 {fmtNum(current.evidence.returnTemp)} °C　出水 {fmtNum(current.evidence.supply)} °C　
                功率 {fmtNum(current.evidence.power)} kW</div>
              <div>环境 {fmtNum(current.evidence.ambient)} °C　泵频 {fmtNum(current.evidence.frequency)} Hz</div>
              <div className={ops.note}>{current.evidence.gap ? "请先核对测点、网关和采集时间。缺报无法判断启停。" :
                current.abnormal ? "请结合告警详情、故障信号和现场反馈核实。" : "未上报或过期的测点显示为 --"}</div>
            </div>
            <div className={ops.actions}>
              {onFocus3dDevice && isUuid(current.id) && <button type="button" className={styles.btn}
                onClick={() => onFocus3dDevice(current.id, current.name)}>3D 定位</button>}
              {isUuid(current.id) && (
                <button
                  type="button"
                  data-testid="monitor-open-trace-btn"
                  className={`${styles.btn} ${traceOpen ? styles.btnPrimary : ""}`}
                  onClick={() => setTraceOpen(v => !v)}
                >
                  {traceOpen ? "收起测点与事件深查" : "追踪测点与事件细节"}
                </button>
              )}
              <OpsLinks from="monitor" deviceId={current.id} />
            </div>
            {traceOpen && isUuid(current.id) && (
              <DeviceDiagnosticTracePanel siteId={scopeType === "site" ? siteId : undefined}
                key={`trace:${current.id}`}
                deviceId={current.id}
                deviceName={current.name}
                customerId={customerId}
                onFocus3dDevice={onFocus3dDevice}
                onClose={() => setTraceOpen(false)}
              />
            )}
            <OpsControls key={current.id} deviceId={current.id} siteId={siteId} sceneId={sceneId} name={current.name}
              specs={snapshot?.specs ?? []} mode={mode ?? null} recent={current.evidence.fresh}
              enabled={!sceneReadonly && scopeType === "site" && !!list?.complete && (!tianjiao || isCarrierUnit(current.id)) &&
                current.device.siteId === siteId && canControlEquipment(role, allowEnergyControl)} />
          </div>}
      </HudPanel>
    </div>
  </div>;
}

const siteModeNames: Record<string, string> = {
  MONITOR_ONLY: "仅监测", SHADOW: "影子评估", ADVISORY: "人工确认", AUTO: "自动智控",
};

function isControlSite(id?: string): id is string {
  return Boolean(id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id));
}

function SiteAuthorityCard({ siteId, siteName, sceneId, writable }: {
  siteId?: string; siteName?: string; sceneId?: string; writable: boolean;
}) {
  const [mode, setMode] = useState<Record<string, unknown> | null>(null);
  const [notice, setNotice] = useState("");
  const [readError, setReadError] = useState("");
  const [busy, setBusy] = useState(false);
  const reading = useRef(0);
  const changing = useRef(false);

  const refresh = useCallback(async () => {
    if (!isControlSite(siteId)) return null;
    const request = ++reading.current;
    const result = await fetchSiteMode(siteId);
    if (request !== reading.current) return null;
    const m = result.data;
    const valid = result.ok && m?.ok === true && m.siteId === siteId &&
      Object.hasOwn(siteModeNames, String(m.configuredMode)) && Object.hasOwn(siteModeNames, String(m.effectiveMode)) &&
      typeof m.eStopActive === "boolean" && typeof m.canSwitch === "boolean";
    setMode(valid ? m : null);
    setReadError(valid ? "" : result.error || "无法确认当前项目空间智控状态，请稍后重试");
    return valid ? m : null;
  }, [siteId]);

  useEffect(() => {
    if (!isControlSite(siteId)) return;
    const read = () => {
      if (!changing.current && !document.hidden) void refresh();
    };
    void refresh();
    const timer = window.setInterval(read, 10000);
    document.addEventListener("visibilitychange", read);
    return () => {
      reading.current++;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", read);
    };
  }, [siteId, refresh]);

  // 断联时实际已降为仅监测，仍保留关闭入口，防止心跳恢复后自动接管。
  const configured = mode?.configuredMode === "AUTO";
  const running = mode?.effectiveMode === "AUTO" && mode.edgeHeartbeatFresh === true;
  const locked = mode?.eStopActive === true;
  const authorized = writable && mode?.canSwitch === true;
  const canChange = authorized && (configured || (
    !locked && mode?.canEnable === true && mode.edgeHeartbeatFresh === true
  ));
  const change = async (action: "mode" | "stop" | "release") => {
    if (!isControlSite(siteId) || !authorized || changing.current || (action === "mode" && !canChange)) return;
    if ((action === "release" && !locked) || (action === "stop" && locked)) return;
    changing.current = true;
    reading.current++;
    setBusy(true);
    setNotice("");
    try {
      const result = action === "mode"
        ? await switchSiteMode(siteId, sceneId ?? "", !configured)
        : await triggerControlEStop(siteId, action === "stop");
      const next = await refresh();
      if (!result.ok || result.data?.ok !== true || result.data.siteId !== siteId) {
        setNotice(String(result.error || result.data?.blockedReason || result.data?.message || "未收到有效操作回执"));
        return;
      }
      window.dispatchEvent(new CustomEvent("energy-site-mode-changed", { detail: { siteId } }));
      const expected = action === "mode" && !configured ? "AUTO" : "MONITOR_ONLY";
      const confirmed = next && next.configuredMode === expected && next.effectiveMode === expected &&
        next.eStopActive === (action === "mode" ? locked : action === "stop") &&
        (expected !== "AUTO" || next.edgeHeartbeatFresh === true);
      setNotice(!confirmed ? "未能确认目标状态，请核实项目空间反馈" :
        action === "stop" ? "急停已锁定" : action === "release" ? "已解除急停，仍为仅监测" :
          configured ? "智控已关闭，已切回仅监测" : "已开启智控，调节仍须通过安全检查");
    } finally {
      changing.current = false;
      setBusy(false);
    }
  };

  const status = !isControlSite(siteId) ? "请先选择项目空间" : !mode ? "状态待核实" :
    locked ? "急停锁定" : configured && !running ? "智控暂停 · 仅监测" : siteModeNames[String(mode.effectiveMode)];
  return (
    <HudPanel title="项目空间智控" subText={siteName} rightSlot={authorized &&
      <button type="button" className={`${styles.btn} ${styles.btnPrimary}`}
        disabled={busy || !canChange} onClick={() => void change("mode")}>
        {configured ? "关闭智控" : "开启智控"}
      </button>
    }>
      <div style={{ display: "grid", gap: 12 }}>
        <div className={styles.kpiBox} aria-live="polite">
          <strong className={locked ? styles.stErr : running ? styles.stOk : styles.stInfo}>{status}</strong>
          <div style={{ color: "#bdd6f4", marginTop: 6 }}>
            {mode && (!authorized ? "仅可查看当前项目空间" : String(mode.blockedReason || (mode.edgeHeartbeatFresh === true ? "网关心跳正常" : "网关心跳待核实")))}
          </div>
          {busy || readError || notice ? (
            <div className={styles.noticeBanner}>{busy ? "正在核对项目空间反馈…" : readError || notice}</div>
          ) : null}
        </div>
        <div style={{ fontSize: 13, lineHeight: 1.75, color: "#bdd6f4" }}>
          开启后，系统可在安全限制内自动调节。关闭后回到仅监测，设备不会因此停机。
          <br />影子评估仅测算效果。人工确认模式下，调节建议须先由值班员确认。
        </div>
        {authorized && (
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button type="button" className={`${styles.btn} ${styles.btnDanger}`}
              disabled={busy || !authorized || locked} onClick={() => void change("stop")}>
              🚨 一键急停 (E-STOP)
            </button>
            <button type="button" className={styles.btn}
              disabled={busy || !authorized || !locked} onClick={() => void change("release")}>
              人工解除急停
            </button>
          </div>
        )}
      </div>
    </HudPanel>
  );
}

/* ==================== 3. AI智控（六段闭环 + 处方工单 + 四态控制权/RL安全盾 + 24h电价沙箱 + Shadow账本） ==================== */
export function CockpitAiPanel(props: CockpitSharedPanelProps) {
  const { key, readonly } = useOpsScope(props);
  return <AiWorkspace key={key} {...props} sceneReadonly={readonly} />;
}

function AiWorkspace({
  l2Key,
  role,
  allowEnergyControl,
  siteId,
  siteName,
  sceneId,
  sceneReadonly = false,
  customerId,
  onRefreshBadges,
  onFocus3dDevice,
  patrolReplaySeq = 0,
}: CockpitSharedPanelProps) {
  const { scopeType, focus, go, canVisit, authority, sceneMatches } = useCockpitFlow();
  const [overview, setOverview] = useState<Record<string, unknown> | null>(null);
  const [trendEvidence, setTrendEvidence] = useState<import("./patrol-evidence").TrendPatrolEvidence | null>(null);
  const [batch, setBatch] = useState<ReturnType<typeof patrolSnapshot>>();
  const [list, setList] = useState<ReturnType<typeof inventory>>(null);
  const [preview, setPreview] = useState("");
  const [mode, setMode] = useState<Record<string, unknown> | null>(null);
  const request = useRef(0);
  const [sandboxNote, setSandboxNote] = useState("");
  const [selectedRxId, setSelectedRxId] = useState<string>("");
  const [rxTraceOpen, setRxTraceOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [sandboxPreset, setSandboxPreset] = useState("park_peak_shaving");
  const [sandbox, setSandbox] = useState<Record<string, unknown> | null>(null);
  const [ledger, setLedger] = useState<Record<string, unknown> | null>(null);
  const [rlForm, setRlForm] = useState({
    l2BaselineSetpointC: 8.0,
    currentSetpointC: 8.0,
    rawRlDeltaSetpointC: 1.6,
    dqFlag: 0,
    shadowWinDays: 9,
    hospitalDewpointGuard: false,
  });
  const [rlPreview, setRlPreview] = useState<Record<string, unknown> | null>(null);
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);

  const canCtrl = !sceneReadonly && scopeType === "site" && canControlEquipment(role, allowEnergyControl);
  const canVerify = !sceneReadonly && scopeType === "site" && canDismissOrVerifyPrescription(role) &&
    (!authority || authority === "TENANT_ADMIN" || authority === "SYS_ADMIN");
  const canOperate = canCtrl && isUuid(siteId) && !!list?.complete;
  const capability = siteCapability(mode, siteId);
  const reload = useCallback(() => {
    if (l2Key === "harness" && canCtrl && isUuid(siteId) && sceneMatches !== false) {
      const seq = ++request.current;
      void fetchSiteMode(siteId).then(res => {
        if (seq === request.current) setMode(res.ok && res.data ? res.data : {});
      });
      return;
    }
    if (l2Key !== "prescriptions") return;
    const seq = ++request.current;
    setPreview("");
    setOverview(null);
    setTrendEvidence(null);
    setBatch(undefined);
    if (isUuid(siteId)) {
      void fetchTrendPatrolEvidence(siteId, customerId).then((evidence) => {
        if (request.current === seq) setTrendEvidence(evidence.ok ? evidence.data : null);
      });
    }
    void Promise.all([
      fetchAiPatrolOverview(siteId, customerId),
      siteId ? fetchSiteDevices(siteId, customerId) : null,
      siteId ? fetchAlarmEvents({ customerId, tab: "active", pageSize: 200 }) : null,
      canCtrl && isUuid(siteId) ? fetchSiteMode(siteId) : null,
    ]).then(([oRes, devices, alarms, control]) => {
      if (request.current !== seq) return;
      const source = oRes.ok && oRes.data?.readOnly === true ? oRes.data : {};
      setOverview(source);
      setList(siteId && devices ? inventory(siteId, devices) : null);
      setMode(control?.ok ? control.data : null);
      if (siteId && devices && alarms) setBatch(patrolSnapshot(siteId, source, devices, alarms));
    });
  }, [siteId, customerId, l2Key, canCtrl, sceneMatches]);

  useEffect(() => {
    reload();
    return () => { request.current++; };
  }, [reload]);

  useEffect(() => {
    if (l2Key !== "sandbox" || scopeType !== "site" || !isUuid(siteId)) return;
    let cancelled = false;
    setSandbox(null);
    setSandboxNote("正在读取项目空间模拟结果…");
    const params = new URLSearchParams({ siteId, boundaryPreset: sandboxPreset, includeDemo: "false" });
    if (customerId) params.set("customerId", customerId);
    void cockpitRequest("GET", "/api/energy/hvac-sequence/sandbox?" + params).then(res => {
      if (cancelled) return;
      const data = res.data;
      const rows = asArray(data?.hourly);
      if (res.ok && data?.ok === true && data.siteId === siteId && asObj(data.summary).boundaryPreset === sandboxPreset &&
          rows.length === 24 && rows.every((r, i) => r?.hour === i && Number.isFinite(r.baselineElecKw) &&
            Number.isFinite(r.optimalElecKw))) {
        setSandbox(data);
        setSandboxNote("项目空间模拟结果，仅供比较，不计入实测节费。");
      } else setSandboxNote(res.error || "当前项目空间暂无可核实的 24 小时模拟结果");
    });
    return () => { cancelled = true; };
  }, [l2Key, siteId, customerId, scopeType, sandboxPreset]);

  const tianjiao = isTianjiao(siteId);
  const scopedFocus = !!(focus.deviceId || focus.prescriptionId);
  const unitsOnly = tianjiao && !showAll && !scopedFocus;
  const allowedTarget = (id: unknown) => !tianjiao || isCarrierUnit(id);
  const prescriptions = [...asArray(overview?.prescriptions), ...asArray(overview?.foundationIssues)].filter(rx =>
    !!rx?.id && (!siteId || (rx.deviceId ? matchesDevice(rx, list?.byId.get(String(rx.deviceId))) :
      rx.siteId === siteId && !!list)) && (!customerId || !rx.customerId || rx.customerId === customerId) &&
      (!unitsOnly || isCarrierUnit(rx.deviceId)) && (!focus.deviceId || rx.deviceId === focus.deviceId) &&
      (!focus.prescriptionId || rx.id === focus.prescriptionId));
  const selectedRx = prescriptions.find(r => r.id === selectedRxId) ?? prescriptions[0];
  const stages = asObj(overview?.stages);
  const sAcq = asObj(stages.acquisition);
  const sMet = asObj(stages.metering);
  const sAlm = asObj(stages.alarm);
  const sRem = asObj(stages.remoteControl);
  const sAi = asObj(stages.aiPatrol);
  const sSav = asObj(stages.scientificSaving);
  const hasStageValue = (value: unknown) => {
    if (typeof value === "number") return Number.isFinite(value);
    if (typeof value === "string" && value.trim() !== "") return Number.isFinite(Number(value));
    return false;
  };
  const stageCards = [
    {
      key: "acquisition",
      available: hasStageValue(sAcq.freshRatePct) || hasStageValue(sAcq.gatewayTotal),
      label: "① 采集感知底座",
      value: <>{fmtNum(sAcq.freshRatePct, 0)}<span className={styles.kpiUnit}>%鲜活</span></>,
      meta: <>网关 {String(sAcq.gatewayOnline ?? "--")}/{String(sAcq.gatewayTotal ?? "--")}</>,
    },
    {
      key: "metering",
      available: hasStageValue(sMet.accuracyScorePct) || hasStageValue(sMet.trustedMeters),
      label: "② 计量数据治理",
      value: <>{fmtNum(sMet.accuracyScorePct, 0)}<span className={styles.kpiUnit}>分</span></>,
      meta: <>可信表计 {String(sMet.trustedMeters ?? "--")} 块</>,
    },
    {
      key: "alarm",
      available: hasStageValue(sAlm.unackAlarms) || hasStageValue(sAlm.criticalAlarms),
      label: "③ 异常诊断告警",
      value: <>{String(sAlm.unackAlarms ?? "--")}</>,
      meta: <>严重告警 {String(sAlm.criticalAlarms ?? "--")} 条</>,
    },
    {
      key: "remoteControl",
      available: hasStageValue(sRem.remoteReadyDevices) || hasStageValue(sRem.tunableDevices)
        || hasStageValue(sRem.monitoredEquipments),
      label: "④ 远控白名单就绪",
      value: <>{String(sRem.remoteReadyDevices ?? "--")}/{String(sRem.tunableDevices ?? "--")}</>,
      meta: <>在监设备 {String(sRem.monitoredEquipments ?? "--")} 台</>,
    },
    {
      key: "aiPatrol",
      available: hasStageValue(sAi.pendingTuneCount) || hasStageValue(sAi.estSavingYuanMonth),
      label: "⑤ AI 巡检处方",
      value: <><span style={{ color: "#7dd3fc" }}>{String(sAi.pendingTuneCount ?? "--")}</span><span className={styles.kpiUnit}>待办</span></>,
      meta: <>预估月省 ¥{fmtNum(sAi.estSavingYuanMonth, 0)}</>,
    },
    {
      key: "scientificSaving",
      available: hasStageValue(sSav.verifiedYuanTotal) || hasStageValue(sSav.verifiedKwhTotal)
        || hasStageValue(sSav.verifiedCount),
      label: "⑥ 处方节费估算",
      value: <span style={{ color: "#6ee7b7" }}>¥{fmtNum(sSav.verifiedYuanTotal, 0)}</span>,
      meta: <>不计入合同签认金额</>,
    },
  ].filter(card => card.available);
  const visibleItems = (batch?.items ?? []).filter(item => (!unitsOnly || isCarrierUnit(item.id)) &&
    (!focus.deviceId || item.id === focus.deviceId) &&
    (!focus.prescriptionId || selectedRx?.deviceId === item.id));
  const mayPreview = (rx: Record<string, unknown>) => canCtrl && allowedTarget(rx.deviceId) && rx.status === "pending" &&
    !!rx.id && !!rx.deviceId && !!rx.paramKey && rx.remoteControllable === true &&
    Number.isFinite(rx.recommendedVal) && (!siteId || (canOperate && capability.preview && isUuid(rx.id) &&
      list?.byId.get(String(rx.deviceId))?.siteId === siteId));
  const handlePatrolRun = async () => {
    if (!canVerify || busy || !isUuid(siteId) || !isUuid(customerId) || !list?.complete) return;
    setBusy(true);
    const res = await triggerAiPatrolRun(siteId, customerId);
    setBusy(false);
    setFeedback(res.ok && res.data?.ok === true ? "项目巡检已完成，正在更新本站建议" :
      String(res.error || res.data?.blockedReason || "未收到有效的巡检回执"));
    reload();
    onRefreshBadges?.();
  };

  const handleRxAction = async (id: string, action: "execute" | "verify" | "dismiss", dryRun = false) => {
    const rx = prescriptions.find(row => row.id === id);
    if (!rx || !allowedTarget(rx.deviceId) || busy || (action === "execute" ? !mayPreview(rx) : !canVerify || !canOperate || !isUuid(id) ||
        rx.status !== (action === "verify" ? "tuning_applied" : "pending"))) return;
    if (action === "execute" && !dryRun && (!canOperate || !capability.send || preview !== id ||
      !window.confirm("确认对「" + String(rx.deviceName || rx.deviceId) + "」执行 " + String(rx.paramLabel || rx.paramKey) +
        " → " + String(rx.recommendedVal) + String(rx.unit || "") + "？"))) return;
    setSelectedRxId(id);
    setBusy(true);
    setPreview("");
    const seq = request.current;
    if (action === "execute" && isUuid(siteId)) {
      const check = await fetchSiteMode(siteId);
      const gate = siteCapability(check.data, siteId);
      if (seq !== request.current) return;
      setMode(check.ok ? check.data : null);
      if (!check.ok || !gate.preview || (!dryRun && !gate.send)) {
        setBusy(false);
        setFeedback("控制权限或项目空间模式已变化，请重新核实");
        return;
      }
    }
    const res = await actOnAiPrescription(id, action, dryRun);
    if (seq !== request.current) return;
    setBusy(false);
    const r = res.data;
    const label = String(rx.deviceName || rx.title || id) + " · ";
    if (!res.ok || r?.ok !== true || r.prescriptionId !== id) {
      setFeedback(label + String(res.error || r?.blockedReason || r?.message || "未收到有效的处方操作回执"));
    } else if (action === "execute") {
      const receipt = asObj(r.controlReceipt);
      const matched = receipt.ok === true && receipt.deviceId === rx.deviceId && receipt.paramKey === rx.paramKey &&
        receipt.targetValue === rx.recommendedVal;
      if (dryRun) {
        const passed = matched && receipt.dryRun === true && receipt.executedLive === false &&
          receipt.receiptState === "simulated" && r.dryRun === true;
        setPreview(passed ? id : "");
        setFeedback(label + (passed ? "已完成预演，未下发设备" : "未收到匹配的设备预演回执，禁止实发"));
        return;
      }
      const command = matched && r.commandId && r.commandId === receipt.commandId ? String(r.commandId) : "";
      setFeedback(label + (command && receipt.executedLive === true && receipt.receiptState === "transitioning"
        ? "指令已受理，等待设备反馈 · " + command : matched && receipt.receiptState === "planned_offline" ?
          "已记录离线计划，设备未下发" : "未确认设备下发，请核对轨迹"));
    } else {
      const confirmed = r.status === (action === "verify" ? "verified" : "dismissed");
      setFeedback(label + (!confirmed ? "未核实操作结果" : action === "verify" ?
        "核验记录已更新，请核对计量时段与读数" : "已驳回建议"));
    }
    reload();
    onRefreshBadges?.();
  };

  const handleRlPreview = async () => {
    if (!canCtrl || busy || !isControlSite(siteId)) return;
    setBusy(true);
    const res = await previewRlShield(rlForm);
    setBusy(false);
    setRlPreview(res.ok && res.data?.ok === true ? res.data : { reason: res.error || "无法核实模拟结果" });
  };

  if (l2Key === "harness") {
    // Listing sessions can create a pinned live feed on the server.
    if (!canCtrl || !isUuid(siteId) || sceneMatches === false || !capability.valid || mode?.canSwitch !== true)
      return <div className={styles.noticeBanner}>
      {canCtrl && isUuid(siteId) && !mode ? "正在核实项目空间授权…" :
        "读取会话时可能创建巡检频道。请在已授权的项目空间使用智控对话。"}
      {canVisit("ai") && <button type="button" className={styles.btn}
        onClick={() => go("ai", "prescriptions")}>查看巡检建议</button>}
    </div>;
    return (
      <div className={styles.harnessStageWrap}>
        <CockpitAiHarnessWorkbench
          role={role}
          allowEnergyControl={allowEnergyControl}
          siteId={siteId}
          siteName={siteName}
          sceneId={sceneId}
          customerId={customerId}
          layoutMode="stage"
          onRefreshBadges={onRefreshBadges}
          onFocus3dDevice={onFocus3dDevice}
        />
      </div>
    );
  }

  if (l2Key === "authority") {
    return (
      <div className={styles.workspaceBody}>
        <div className={canCtrl ? styles.splitGrid : undefined}>
          <SiteAuthorityCard key={JSON.stringify([siteId, sceneId, customerId, role, canCtrl])} siteId={scopeType === "site" ? siteId : undefined}
            siteName={siteName} sceneId={sceneId} writable={canCtrl} />

          {canCtrl && <HudPanel title="RL 残差安全盾仿真器 (L2 基线 + ±1.0°C 钳位验证)">
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div className={styles.formGrid}>
                <label className={styles.fieldLabel}>
                  L2 物理基线供水温 (°C)
                  <TbInput
                    type="number"
                    step="0.5"
                    className={styles.inputField}
                    value={rlForm.l2BaselineSetpointC}
                    onChange={(e) =>
                      setRlForm((p) => ({ ...p, l2BaselineSetpointC: Number(e.target.value) }))
                    }
                  />
                </label>
                <label className={styles.fieldLabel}>
                  RL 原始残差建议 ΔT (°C)
                  <TbInput
                    type="number"
                    step="0.2"
                    className={styles.inputField}
                    value={rlForm.rawRlDeltaSetpointC}
                    onChange={(e) =>
                      setRlForm((p) => ({ ...p, rawRlDeltaSetpointC: Number(e.target.value) }))
                    }
                  />
                </label>
                <label className={styles.fieldLabel}>
                  影子连续胜出天数 (≥7放行)
                  <TbInput
                    type="number"
                    className={styles.inputField}
                    value={rlForm.shadowWinDays}
                    onChange={(e) =>
                      setRlForm((p) => ({ ...p, shadowWinDays: Number(e.target.value) }))
                    }
                  />
                </label>
                <label className={styles.fieldLabel}>
                  15min 数据质量 dq_flag
                  <TbSelect
                    className={styles.inputField}
                    value={rlForm.dqFlag}
                    onChange={(e) => setRlForm((p) => ({ ...p, dqFlag: Number(e.target.value) }))}
                  >
                    <option value={0}>0 · 数据完整</option>
                    <option value={1}>1 · 数据异常</option>
                    <option value={2}>2 · 数据异常</option>
                  </TbSelect>
                </label>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5 }}>
                  <TbInput
                    type="checkbox"
                    checked={rlForm.hospitalDewpointGuard}
                    onChange={(e) =>
                      setRlForm((p) => ({ ...p, hospitalDewpointGuard: e.target.checked }))
                    }
                  />
                  启用医院洁净区防结露硬上限
                </label>
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnPrimary}`}
                  disabled={busy || !canCtrl || !isControlSite(siteId)}
                  onClick={() => void handleRlPreview()}
                >
                  运行安全盾校验
                </button>
              </div>

              {rlPreview ? (
                <div className={styles.kvGrid}>
                  <div className={styles.kvItem}>
                    <div className={styles.kpiLabel}>安全盾裁决输出设定点</div>
                    <div className={styles.kpiVal} style={{ color: "#6ee7b7" }}>
                      {fmtNum(rlPreview.finalSetpointC ?? rlPreview.clampedSetpointC, 2)} °C
                    </div>
                  </div>
                  <div className={styles.kvItem}>
                    <div className={styles.kpiLabel}>接纳残差 ΔT</div>
                    <div className={styles.kpiVal}>
                      {fmtNum(rlPreview.boundedDeltaSetpointC, 2)} °C
                    </div>
                  </div>
                  <div className={styles.kvItem}>
                    <div className={styles.kpiLabel}>安全盾拦截原因</div>
                    <div style={{ fontSize: 12, color: "#bae6fd", marginTop: 4 }}>
                      {String(rlPreview.reason || "未返回核验依据")}
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          </HudPanel>}
        </div>
      </div>
    );
  }

  if (l2Key === "sandbox") {
    const hours = asArray(sandbox?.hourly);
    const labels = hours.map((h, i) => `${String(h.hour ?? i).padStart(2, "0")}:00`);
    const baseKw = hours.map((h) => Number(h.baselineElecKw));
    const optKw = hours.map((h) => Number(h.optimalElecKw));
    const summaryObj = asObj(sandbox?.summary ?? sandbox);

    return (
      <div className={styles.workspaceBody}>
        <div className={ops.note}>{sandboxNote || "请选择项目空间进行模拟"}</div>
        <div className={styles.triGrid}>
          <div className={styles.kpiBox}>
            <div className={styles.kpiLabel}>沙箱预估单日节电</div>
            <div className={styles.kpiVal} style={{ color: "#6ee7b7" }}>
              {fmtNum(summaryObj.savingKwh, 1)}
              <span className={styles.kpiUnit}>kWh</span>
            </div>
          </div>
          <div className={styles.kpiBox}>
            <div className={styles.kpiLabel}>沙箱预估单日省电费</div>
            <div className={styles.kpiVal} style={{ color: "#7dd3fc" }}>
              ¥{fmtNum(summaryObj.savingYuan, 2)}
            </div>
          </div>
          <div className={styles.kpiBox}>
            <div className={styles.kpiLabel}>峰段转移电量</div>
            <div className={styles.kpiVal}>
              {fmtNum(summaryObj.peakShiftedKwh, 1)}
              <span className={styles.kpiUnit}>kWh</span>
            </div>
          </div>
        </div>

        <HudPanel
          title="24h 分时电价动态寻优功率包络曲线"
          subText="谷电蓄冷预冷 · 尖峰柔性卸载"
          rightSlot={
            <div className={styles.pillBar}>
              {[
                { k: "park_peak_shaving", label: "园区削峰填谷" },
                { k: "hospital_steady", label: "医院稳态防结露" },
                { k: "extreme_cold_guard", label: "严寒保护" },
              ].map((p) => (
                <button
                  key={p.k}
                  type="button"
                  className={`${styles.btn} ${styles.btnSm} ${
                    sandboxPreset === p.k ? styles.btnPrimary : ""
                  }`}
                  onClick={() => setSandboxPreset(p.k)}
                >
                  {p.label}
                </button>
              ))}
            </div>
          }
        >
          {hours.length > 0 && <AreaLineChart
            labels={labels}
            series={[
              { name: "基准负荷功率", color: "#94a3b8", values: baseKw, dashed: true },
              { name: "AI寻优目标功率", color: "#38bdf8", values: optKw },
            ]}
            unit="kW"
            height={210}
          />}
        </HudPanel>
      </div>
    );
  }

  if (l2Key === "shadow") {
    const checked = shadowData(ledger, siteId);
    const rows = checked?.rows ?? [];
    const run = async () => {
      if (!canVerify || busy || !isUuid(siteId)) return;
      setBusy(true);
      setLedger(null);
      const result = await fetchShadowLedger(siteId, customerId, 24);
      setBusy(false);
      setLedger(result.ok ? result.data : null);
      setFeedback(shadowData(result.data, siteId) ? "" : result.error || "近 24 小时暂无可核实的同站有效窗口");
    };
    return <div className={styles.workspaceBody}>
      <div className={ops.actions}>
        {canVerify && <button type="button" className={styles.btn} disabled={busy || !isUuid(siteId)}
          onClick={() => void run()}>查询影子账本（空时补算）</button>}
        <span className={ops.note}>{busy ? "正在核对同站记录…" : feedback ||
          (canVerify ? "仅汇总近 24 小时有效的 15 分钟窗口，模拟收益不计入合同结算。" :
            "查询可能生成新的评估记录，仅允许管理员在具体项目空间发起。")}</span>
      </div>
      <div className={styles.triGrid}>
        <div className={styles.kpiBox}><div className={styles.kpiLabel}>影子预估节电</div>
          <div className={styles.kpiVal}>{fmtNum(checked?.totalEstSavingKwh, 2)} kWh</div></div>
        <div className={styles.kpiBox}><div className={styles.kpiLabel}>影子预估节费</div>
          <div className={styles.kpiVal}>¥{fmtNum(checked?.totalSavedYuan, 2)}</div></div>
        <div className={styles.kpiBox}><div className={styles.kpiLabel}>有效窗口</div>
          <div className={styles.kpiVal}>{checked ? rows.length : "—"} / 96</div></div>
      </div>
      {checked && <HudPanel title="实测与影子方案功率" subText="仅展示有记录的窗口">
        <AreaLineChart labels={rows.map(r => new Date(Number(r.bucketTsMs))
          .toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false }))}
          series={[
            { name: "实际功率", color: "#fbbf24", values: rows.map(r => Number(r.actualPowerKw)), dashed: true },
            { name: "影子方案", color: "#34d399", values: rows.map(r => Number(r.shadowOptimalKw)) },
          ]} unit="kW" height={195} />
      </HudPanel>}
    </div>;
  }

  // Default L2: prescriptions + 6-stage closed-loop value chain
  return (
    <div className={styles.workspaceBody}>
      {feedback ? <div className={styles.noticeBanner}>{feedback}</div> : null}

      <OpsFocus label={String(selectedRx?.deviceName || visibleItems[0]?.name || "")} />
      {tianjiao && <div className={ops.inventory}>
        {!scopedFocus && <div className={ops.actions}>
          <button type="button" className={styles.btn} aria-pressed={!showAll} disabled={busy}
            onClick={() => { setShowAll(false); setSelectedRxId(""); setPreview(""); }}>开利机组</button>
          <button type="button" className={styles.btn} aria-pressed={showAll} disabled={busy}
            onClick={() => { setShowAll(true); setSelectedRxId(""); setPreview(""); }}>全站档案</button>
        </div>}
        <span>{unitsOnly && batch ? "已匹配 " + visibleItems.length + " / 9 台 · " : ""}
          联调数据，非实测节费{!unitsOnly && " · 其他设备仅可查阅"}</span>
      </div>}
      <div className={styles.patrolLayout}>
        <PatrolFlow key={String(request.current) + "/" + String(unitsOnly) + "/" + String(patrolReplaySeq)} siteId={siteId} trendEvidence={trendEvidence} overview={overview} prescriptions={prescriptions} items={visibleItems}
          scope={(siteName || "当前项目空间") + (unitsOnly ? " · 开利机组" : "")}
          note={!siteId ? "请先选择项目空间" : !batch ? "正在读取本批巡检记录…" :
            unitsOnly && !visibleItems.length ? "暂未匹配到已授权的开利机组" : batch.note}
          onSelect={item => {
            if (item.kind === "alert" && canVisit("alarm")) go("alarm", "active", { deviceId: item.id });
            else if (item.prescriptionId) setSelectedRxId(item.prescriptionId);
            else if (canVisit("monitor")) go("monitor", "all", { deviceId: item.id });
          }} />
        <div className={styles.patrolWork}>
        <PatrolStreamSummary items={visibleItems} prescriptions={prescriptions} loading={!overview} />
        <HudPanel
          title="巡检建议与采集问题"
          subText={unitsOnly ? "仅绑定机组" : siteId ? "按项目空间设备匹配" : "项目范围"}
          rightSlot={canVerify ? (
            <button
              type="button"
              className={`${styles.btn} ${styles.btnPrimary} ${styles.btnSm}`}
              disabled={busy || !isUuid(customerId) || !isUuid(siteId) || !list?.complete}
              title={customerId ? "按当前项目范围发起巡检" : "请先选择项目"}
              onClick={() => void handlePatrolRun()}
            >
              {busy ? "处理中…" : "发起项目巡检"}
            </button>
          ) : null}
        >
          <table className={styles.dataTable}>
            <thead>
              <tr>
                <th>处方建议</th>
                <th>目标设备</th>
                  <th>预计月节电</th>
                <th>状态</th>
                {(canCtrl || canVerify) && <th>闭环操作</th>}
              </tr>
            </thead>
            <tbody>
              {prescriptions.length === 0 ? (
                <tr>
                  <td colSpan={(canCtrl || canVerify) ? 5 : 4} style={{ textAlign: "center", padding: 24, color: "#9dc5f0" }}>
                    {!overview ? "正在读取建议…" : siteId && !list ? "项目空间设备范围待核实" : overview.snapshotComplete === true ? "当前范围未匹配到巡检建议" : "暂无完整巡检记录"}
                  </td>
                </tr>
              ) : (
                prescriptions.map((rx, idx) => {
                  const id = String(rx.id ?? idx);
                  const st = String(rx.status ?? "unknown");
                  const mayExecute = mayPreview(rx);
                  const isSel = String(selectedRx?.id) === id;
                  return (
                    <tr
                      key={id}
                      className={isSel ? styles.rowSelected : undefined}
                      {...rowAction(() => setSelectedRxId(id), true)}
                    >
                      <td>
                        <strong>{String(rx.title || rx.summary || "未命名建议")}</strong>
                      </td>
                      <td>{String(rx.deviceName ?? rx.targetLabel ?? "--")}</td>
                      <td className={styles.num}>
                        {fmtNum(rx.estSavingKwhMonth, 1)} 度
                      </td>
                      <td>
                        <span
                          className={`${styles.statusCell} ${
                            st === "verified" || st === "executed"
                              ? styles.stOk
                              : st === "dismissed"
                                ? styles.stWarn
                                : styles.stInfo
                          }`}
                        >
                          {st === "pending" ? "待确认" : st === "tuning_applied" ? "已记录调优" :
                            st === "verified" ? "已核验" : st === "dismissed" ? "已驳回" : "待核实"}
                        </span>
                      </td>
                      {(canCtrl || canVerify) && (
                        <td>
                          <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                            <button
                              type="button"
                              className={`${styles.btn} ${styles.btnSm}`}
                              disabled={busy || !mayExecute}
                              onClick={(ev) => {
                                ev.stopPropagation();
                                void handleRxAction(id, "execute", true);
                              }}
                            >
                              预演
                            </button>
                            <button
                              type="button"
                              className={`${styles.btn} ${styles.btnSm} ${styles.btnPrimary}`}
                              disabled={busy || !mayExecute || !canOperate || !capability.send || preview !== id}
                              title="须先通过同一设备、同一目标值的护栏预演"
                              onClick={(ev) => {
                                ev.stopPropagation();
                                void handleRxAction(id, "execute", false);
                              }}
                            >
                              受控执行
                            </button>
                            {canVerify ? (
                              <>
                                <button
                                  type="button"
                                  className={`${styles.btn} ${styles.btnSm}`}
                                  disabled={busy || !allowedTarget(rx.deviceId) || !canOperate || !isUuid(rx.id) || st !== "tuning_applied"}
                                  onClick={(ev) => {
                                    ev.stopPropagation();
                                    void handleRxAction(id, "verify", false);
                                  }}
                                >
                                  M&V核验
                                </button>
                                <button
                                  type="button"
                                  className={`${styles.btn} ${styles.btnSm} ${styles.btnWarn}`}
                                  disabled={busy || !allowedTarget(rx.deviceId) || !canOperate || !isUuid(rx.id) || st !== "pending"}
                                  onClick={(ev) => {
                                    ev.stopPropagation();
                                    void handleRxAction(id, "dismiss", false);
                                  }}
                                >
                                  驳回
                                </button>
                              </>
                            ) : null}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </HudPanel>

        <HudPanel title="建议依据与预计影响">
          {!selectedRx ? (
            <div style={{ color: "#9dc5f0", padding: 16 }}>选择上方的建议查看依据和预计影响</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ fontSize: 14, fontWeight: 700, color: "#ffffff" }}>
                {String(selectedRx.title || selectedRx.summary || "未命名建议")}
              </div>
              {(() => {
                const rxCopy = resolvePatrolDualCopy(selectedRx);
                return (
                  <div
                    data-testid="ai-patrol-plain-copy"
                    style={{
                      padding: "9px 11px",
                      borderRadius: 6,
                      background: "rgba(15, 38, 72, 0.52)",
                      border: "1px solid rgba(56, 189, 248, 0.24)",
                      fontSize: 12.5,
                      lineHeight: 1.55,
                    }}
                  >
                    <div style={{ color: "#f0f9ff", lineHeight: 1.55, wordBreak: "break-word" }}>
                      <span>{rxCopy.plainSummary}</span>
                      <TechHelpIcon text={rxCopy.techSummary} />
                    </div>
                    {rxCopy.plainAdvice ? (
                      <div style={{ color: "#a7f3d0", marginTop: 4, fontSize: 12, lineHeight: 1.5, wordBreak: "break-word" }}>
                        <span>{rxCopy.plainAdvice}</span>
                        <TechHelpIcon text={rxCopy.techAdvice} />
                      </div>
                    ) : null}
                  </div>
                );
              })()}
              <div className={styles.kvGrid}>
                <div className={styles.kvItem}>
                  <div className={styles.kpiLabel}>目标设备</div>
                  <strong>{String(selectedRx.deviceName ?? selectedRx.targetLabel ?? "--")}</strong>
                </div>
                <div className={styles.kvItem}>
                  <div className={styles.kpiLabel}>调优参数 / 目标值</div>
                  <strong>
                    {String(selectedRx.paramLabel || selectedRx.paramKey || "--")} →{" "}
                    {fmtNum(selectedRx.recommendedVal, 2)} {String(selectedRx.unit || "")}
                  </strong>
                </div>
                <div className={styles.kvItem}>
                  <div className={styles.kpiLabel}>预计每月节电 / 节费</div>
                  <strong style={{ color: "#6ee7b7" }}>
                    {fmtNum(selectedRx.estSavingKwhMonth, 1)} 度 / {fmtNum(selectedRx.estSavingYuanMonth, 2)} 元
                  </strong>
                </div>
              </div>
              <div className={ops.actions}>
                <OpsLinks from="ai" deviceId={String(selectedRx.deviceId)} commandId={String(selectedRx.commandId || "")} />
                {isUuid(selectedRx.deviceId) && (
                  <button
                    type="button"
                    data-testid="ai-open-trace-btn"
                    className={`${styles.btn} ${rxTraceOpen ? styles.btnPrimary : ""}`}
                    onClick={() => setRxTraceOpen(v => !v)}
                  >
                    {rxTraceOpen ? "收起设备测点与事件" : "追踪设备测点与工况事件"}
                  </button>
                )}
                {isUuid(selectedRx.deviceId) && onFocus3dDevice ? (
                  <button
                    type="button"
                    className={styles.btn}
                    onClick={() =>
                      onFocus3dDevice(
                        String(selectedRx.deviceId),
                        String(selectedRx.deviceName ?? selectedRx.deviceId),
                      )
                    }
                  >
                    3D 定位
                  </button>
                ) : null}
              </div>
              {!!selectedRx.commandId && <div className={ops.note}>指令号 {String(selectedRx.commandId)}
                {selectedRx.executionMode === "planned_offline" && " · 离线计划，未下发设备"}</div>}
              {rxTraceOpen && isUuid(selectedRx.deviceId) && (
                <DeviceDiagnosticTracePanel siteId={scopeType === "site" ? siteId : undefined}
                  key={String(selectedRx.deviceId)}
                  deviceId={String(selectedRx.deviceId)}
                  deviceName={String(selectedRx.deviceName ?? selectedRx.deviceId)}
                  customerId={customerId}
                  onFocus3dDevice={onFocus3dDevice}
                  onClose={() => setRxTraceOpen(false)}
                />
              )}
            </div>
          )}
        </HudPanel>
        </div>
      </div>
      {stageCards.length > 0 ? (
        <details className={styles.patrolMetrics}>
          <summary>项目范围 · 查看巡检指标（不随设备筛选变化）</summary>
          <div className={styles.chainGrid6}>
            {stageCards.map(card => (
              <div className={styles.kpiBox} key={card.key}>
                <div className={styles.kpiLabel}>{card.label}</div>
                <div className={styles.kpiVal}>{card.value}</div>
                <div className={styles.kpiMeta}>{card.meta}</div>
              </div>
            ))}
          </div>
        </details>
      ) : null}
    </div>
  );
}

/* ==================== 4. 报警管理（活跃/历史/规则 + 精确 ids[] 确认/派单/清除 + 三级诊断抽屉） ==================== */
export function CockpitAlarmPanel(props: CockpitSharedPanelProps) {
  const { key, readonly } = useOpsScope(props);
  return <AlarmWorkspace key={key} {...props} sceneReadonly={readonly} />;
}

function AlarmWorkspace({
  sceneReadonly,
  l2Key,
  role,
  siteId,
  customerId,
  onRefreshBadges,
  onFocus3dDevice,
}: CockpitSharedPanelProps) {
  const [page, setPage] = useState(0);
  const pageSize = 60;
  const request = useRef(0);
  const [result, setResult] = useState<{
    key: string; rows: Record<string, unknown>[]; total: number | null; next: boolean; error?: string;
  }>();
  const [rules, setRules] = useState<Record<string, unknown>[]>([]);
  const [assignees, setAssignees] = useState<Record<string, unknown>[]>([]);
  const [severityFilter, setSeverityFilter] = useState<string>("");
  const [selectedId, setSelectedId] = useState("");
  const [alarmTraceOpen, setAlarmTraceOpen] = useState(false);
  const [detail, setDetail] = useState<{ row: Record<string, unknown>; data: Record<string, unknown> }>();
  const [ackComment, setAckComment] = useState("");
  const [assigneeId, setAssigneeId] = useState("");
  const [feedback, setFeedback] = useState("");
  const [rulesNote, setRulesNote] = useState("正在读取规则…");
  const [busy, setBusy] = useState(false);
  const { focus, scopeType, authority } = useCockpitFlow();
  const { deviceId, alarmId } = focus;
  const query = JSON.stringify([siteId, customerId, l2Key, severityFilter, page, deviceId, alarmId, scopeType]);
  const current = result?.key === query ? result : null;
  const alarms = current?.rows ?? [];
  const selectedAlarm = alarms.find(row => row.id === selectedId) ?? alarms[0];
  const alarmDetail = detail && detail.row === selectedAlarm ? detail.data : null;
  const writable = !sceneReadonly && role !== "viewer" && l2Key === "active" && scopeType === "site";
  const canAct = writable && !!current && !current.error && isUuid(selectedAlarm?.id) &&
    !!alarmDetail && selectedAlarm?.siteId === siteId && alarmDetail.cleared === false;
  const canRule = !sceneReadonly && canManageAlarmRules(role) && scopeType === "site";

  const reload = useCallback(() => {
    const seq = ++request.current;
    const fail = (error: string) => {
      if (seq === request.current) setResult({ key: query, rows: [], total: null, next: false, error });
    };
    if (l2Key === "rules") {
      void fetchAlarmRules(customerId).then(res => {
        if (request.current !== seq) return;
        if (!res.ok || !Array.isArray(res.data?.data)) {
          setRulesNote("无法核实告警规则，请稍后重试");
          return;
        }
        const matching = asArray(res.data.data).filter(r => {
          if (!r || (r.customerId && customerId && r.customerId !== customerId)) return false;
          const sites = String(r.siteIds || "").match(/[0-9a-f-]{36}/gi);
          return !sites?.length || (!!siteId && sites.includes(siteId));
        });
        setRules(matching);
        setRulesNote("当前范围未匹配到规则");
      });
      return;
    }
    setResult(undefined);
    setDetail(undefined);
    setAssigneeId("");
    setAssignees([]);
    setAckComment("");
    if (!isUuid(siteId)) return fail("请先选择项目空间");
    if ((deviceId && !isUuid(deviceId)) || (alarmId && !isUuid(alarmId))) return fail("设备或告警编号无效");
    const tab = l2Key === "history" ? "history" : "active";
    const match = (row: Record<string, unknown>) => !!row?.id && row.cleared === (tab === "history") &&
      (!severityFilter || row.severity === severityFilter) && (!customerId || !row.customerId || row.customerId === customerId);
    void (async () => {
      // The siteId filter is direct membership only. A device link or an asset subtree
      // must first be checked against the authorized site-devices inventory.
      const byDevice = !!deviceId || !!alarmId || scopeType === "asset";
      const list = byDevice ? inventory(siteId, await fetchSiteDevices(siteId, customerId)) : null;
      if (seq !== request.current) return;
      if (byDevice && (!list || (deviceId && !list.byId.has(deviceId)))) return fail("无法核实目标设备属于当前范围");
      const accepts = (row: Record<string, unknown>) => {
        const id = String(row?.originatorId ?? row?.deviceId ?? "");
        return match(row) && (!deviceId || deviceId === id) && (list ? matchesDevice(row, list.byId.get(id)) : row.siteId === siteId);
      };
      let rows: Record<string, unknown>[] = [];
      let total: number;
      if (alarmId) {
        const detail = await fetchAlarmDetail(alarmId);
        if (!detail.ok || detail.data?.id !== alarmId || !accepts(detail.data)) {
          return fail("此告警不在当前筛选范围，请核对设备、级别及是否已清除");
        }
        rows = [detail.data];
        total = 1;
      } else if (scopeType === "asset" && !deviceId) {
        if (!list?.complete) return fail("机房设备清单未取全，请进入具体设备查看告警");
        for (let index = 0; ; index++) {
          const r = await fetchAlarmEvents({ customerId, tab, page: index, pageSize: 200,
            severity: severityFilter || undefined });
          if (request.current !== seq) return;
          const size = alarmEventTotal(r);
          const data = asArray(r.data?.data);
          if (size == null || r.data?.page !== index || !data.every(match)) return fail("机房告警清单无法核实");
          rows.push(...data.filter(accepts));
          if (!r.data.hasNext) break;
          if (!data.length || index >= 9) return fail("告警记录过多，请按设备或级别筛选");
        }
        total = rows.length;
        rows = rows.slice(page * pageSize, (page + 1) * pageSize);
      } else {
        const res = await fetchAlarmEvents({ siteId: deviceId ? undefined : siteId, deviceId, customerId,
          tab, severity: severityFilter || undefined, page, pageSize });
        const size = alarmEventTotal(res);
        rows = asArray(res.data?.data);
        if (size == null || (res.data?.page != null && res.data.page !== page) ||
            !rows.every(accepts) || (!rows.length && page * pageSize < size)) {
          return fail(res.error || "无法核实当前项目空间的告警清单，请重试");
        }
        total = size;
      }
      if (seq !== request.current) return;
      if (page > 0 && page * pageSize >= total) {
        setPage(Math.max(0, Math.ceil(total / pageSize) - 1));
        return;
      }
      setResult({ key: query, rows, total, next: (page + 1) * pageSize < total });
      if (!writable || authority === "SYS_ADMIN" || !rows.length) return;
      const users = await fetchAlarmAssignees(customerId);
      if (request.current === seq && users.ok) setAssignees(asArray(users.data?.data).filter(u => isUuid(u?.id)));
    })().catch(() => fail("告警读取失败，请重试"));
  }, [l2Key, siteId, customerId, severityFilter, page, query, deviceId, alarmId, scopeType, writable, authority]);

  useEffect(() => {
    reload();
    return () => { request.current++; };
  }, [reload]);

  const sameAlarm = (row: Record<string, unknown>, data: Record<string, unknown> | null) =>
    data?.id === row.id && isUuid(row.originatorId) && data?.originatorId === row.originatorId &&
    data.siteId === row.siteId && (!row.customerId || data.customerId === row.customerId);
  useEffect(() => {
    const id = selectedAlarm?.id;
    if (!selectedAlarm || l2Key === "rules" || !isUuid(id)) return;
    let cancelled = false;
    if (alarmId === id) setDetail({ row: selectedAlarm, data: selectedAlarm });
    else void fetchAlarmDetail(id).then(res => {
      if (!cancelled && res.ok && res.data && sameAlarm(selectedAlarm, res.data) &&
          res.data.cleared === selectedAlarm.cleared) setDetail({ row: selectedAlarm, data: res.data });
    });
    return () => { cancelled = true; };
  }, [selectedAlarm, l2Key, alarmId]);

  const permitted = (id: string, action: "ack" | "clear" | "assign") => {
    if (busy || !canAct || !selectedAlarm || id !== selectedAlarm.id || selectedAlarm.cleared !== false) return false;
    const actions = asObj(alarmDetail?.actions);
    if (action === "assign") return actions.canAssign === true && authority !== "SYS_ADMIN" &&
      assignees.some(user => user.id === assigneeId) && assigneeId !== alarmDetail?.assigneeId;
    if (action === "clear") return actions.canClear === true;
    return actions.canAck === true && alarmDetail?.acknowledged === false && selectedAlarm.acknowledged === false;
  };
  const choose = (id: string) => {
    if (busy || selectedAlarm?.id === id) return;
    setSelectedId(id);
    setFeedback("");
    setAssigneeId("");
    setAckComment("");
  };
  const handleAction = async (id: string, action: "ack" | "clear" | "assign") => {
    if (!selectedAlarm || !permitted(id, action)) return;
    const who = String(selectedAlarm.deviceName || selectedAlarm.originatorId);
    if (action === "clear" && !window.confirm(`确认手动清除「${who}」的${String(selectedAlarm.type || "告警")}？请先核实现场状态。`)) return;
    const seq = request.current;
    setBusy(true);
    const res = await actOnAlarmEvents(action, {
      ids: [id],
      comment: action === "ack" ? ackComment.trim() || undefined : undefined,
      assigneeId: action === "assign" ? assigneeId : undefined,
    });
    if (seq !== request.current) return;
    const field = action === "ack" ? "acknowledged" : action === "clear" ? "cleared" : "assigned";
    const accepted = res.ok && res.data?.[field] === 1 && !res.data?.skipped;
    const readback = accepted ? await fetchAlarmDetail(id) : null;
    if (seq !== request.current) return;
    const confirmed = readback?.ok && readback.data && sameAlarm(selectedAlarm, readback.data) &&
      (action === "assign" ? readback.data.assigneeId === assigneeId : readback.data[field] === true);
    const noteMissing = action === "ack" && ackComment.trim() && res.data?.commented !== 1;
    const message = confirmed ? (action === "ack" ? "告警已确认" : action === "clear" ? "告警已手动清除" : "已指派责任人") +
      (noteMissing ? "，备注未确认保存" : "") : res.error || "未确认处置结果，请核对记录";
    setFeedback(`${who} · ${message} · ${id}`);
    setBusy(false);
    reload();
    onRefreshBadges?.();
  };

  if (l2Key === "rules") {
    return (
      <div className={styles.workspaceBody}>
        <HudPanel
          title="项目空间遥测越限与离线告警规则库"
          subText={canRule ? "可配置告警策略" : "只读查阅"}
          rightSlot={
            canRule ? (
              <a
                href="/alarm-management/rules"
                target="_blank"
                rel="noreferrer"
                className={`${styles.btn} ${styles.btnSm}`}
                style={{ textDecoration: "none" }}
              >
                主站高级规则编排 ↗
              </a>
            ) : null
          }
        >
          <table className={styles.dataTable}>
            <thead>
              <tr>
                <th>规则名称</th>
                <th>监控遥测键</th>
                <th>严重级别</th>
                <th>越限判定条件</th>
                <th>启用状态</th>
              </tr>
            </thead>
            <tbody>
              {rules.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ textAlign: "center", padding: 24, color: "#9dc5f0" }}>
                    {rulesNote}
                  </td>
                </tr>
              ) : (
                rules.map((r, idx) => (
                  <TbDetailRow title="越限规则详情" key={String(r.id ?? idx)}>
                    <td>
                      <strong>{String(r.name ?? r.title ?? "越限规则")}</strong>
                    </td>
                    <td>{String(r.keyLabel || r.tsKey || "--")}</td>
                    <td>
                      <span className={`${styles.statusCell} ${styles.stWarn}`}>
                        {String(r.severity ?? "--")}
                      </span>
                    </td>
                    <td>{String(r.conditionText ?? r.threshold ?? r.operator ?? "--")}</td>
                    <td>
                      <span
                        className={`${styles.statusCell} ${
                          r.enabled === true ? styles.stOk : styles.stWarn
                        }`}
                      >
                        {r.enabled === true ? "启用中" : r.enabled === false ? "已停用" : "待核实"}
                      </span>
                    </td>
                  </TbDetailRow>
                ))
              )}
            </tbody>
          </table>
        </HudPanel>
      </div>
    );
  }

  const loaded = !!current && !current.error;
  const scopeLabel = alarmId ? "指定告警" : deviceId ? "指定设备" : scopeType === "asset" ? "当前机房" : "直属设备";
  const critCount = alarms.filter((a) => String(a.severity).toUpperCase() === "CRITICAL").length;
  const majorCount = alarms.filter((a) => String(a.severity).toUpperCase() === "MAJOR").length;
  const unackCount = alarms.filter(
    (a) => a.acknowledged === false || String(a.status ?? "").includes("UNACK"),
  ).length;

  return (
    <div className={styles.workspaceBody}>
      <div className={styles.triGrid}>
        <div className={styles.kpiBox}>
          <div className={styles.kpiLabel}>{scopeLabel} · {l2Key === "history" ? "已清除" : "未解除"}{severityFilter ? "（筛选后）" : ""}</div>
          <div className={styles.kpiVal}>{current?.total ?? "—"}</div>
        </div>
        <div className={styles.kpiBox}>
          <div className={styles.kpiLabel}>本页紧急 / 重要告警</div>
          <div className={styles.kpiVal} style={{ color: "#fca5a5" }}>
            {loaded ? `${critCount} / ${majorCount}` : "—"}
          </div>
        </div>
        <div className={styles.kpiBox}>
          <div className={styles.kpiLabel}>本页未确认</div>
          <div className={styles.kpiVal} style={{ color: "#fde68a" }}>
            {loaded ? unackCount : "—"}
          </div>
        </div>
      </div>

      {feedback ? <div className={styles.noticeBanner}>{feedback}</div> : null}

      <div className={styles.splitGrid}>
        <HudPanel
          title={l2Key === "history" ? "历史与已清除告警" : "实时未闭环告警监控"}
          rightSlot={
            <div className={styles.pillBar}>
              {[
                { k: "", label: "全部" },
                { k: "CRITICAL", label: "紧急" },
                { k: "MAJOR", label: "重要" },
                { k: "MINOR", label: "次要" },
                { k: "WARNING", label: "提示" },
              ].map((s) => (
                <button
                  key={s.k}
                  type="button"
                  className={`${styles.btn} ${styles.btnSm} ${
                    severityFilter === s.k ? styles.btnPrimary : ""
                  }`}
                  disabled={busy}
                  onClick={() => { setSeverityFilter(s.k); setPage(0); setFeedback(""); }}
                >
                  {s.label}
                </button>
              ))}
            </div>
          }
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
            <OpsFocus label={String(selectedAlarm?.deviceName || "")} />
            {!alarmId && !deviceId && <span className={ops.note}>{scopeType === "asset" ?
              "按机房授权设备匹配" : "仅项目空间直属设备，下级设备可从运行监控查看"}</span>}
            <button type="button" className={`${styles.btn} ${styles.btnSm}`} disabled={busy || !current}
              onClick={reload}>刷新</button>
          </div>
          <table className={styles.dataTable}>
            <thead>
              <tr>
                <th>级别</th>
                <th>告警类型</th>
                <th>关联设备 / 项目空间</th>
                <th>触发时间 / 持续时长</th>
                <th>状态</th>
                {writable && <th>快速处置</th>}
              </tr>
            </thead>
            <tbody>
              {alarms.length === 0 ? (
                <tr>
                  <td colSpan={writable ? 6 : 5} style={{ textAlign: "center", padding: 24, color: loaded ? "#86efac" : "#bdd6f4" }}>
                    {!current ? "正在读取告警…" : current.error || (current.total === 0 ? "当前筛选条件下无告警事件" : "告警清单已变化，请刷新")}
                  </td>
                </tr>
              ) : (
                alarms.map((a, idx) => {
                  const id = String(a.id ?? idx);
                  const sev = String(a.severity ?? "WARNING").toUpperCase();
                  const isSel = String(selectedAlarm?.id) === id;
                  const cleared = Boolean(a.cleared) || String(a.status ?? "").includes("CLEARED");
                  const acked = a.acknowledged === true || String(a.status ?? "").endsWith("_ACK");
                  return (
                    <tr
                      key={id}
                      className={isSel ? styles.rowSelected : undefined}
                      {...rowAction(() => choose(id), true)}
                    >
                      <td>
                        <span
                          className={`${styles.statusCell} ${
                            sev === "CRITICAL" || sev === "MAJOR" ? styles.stErr : styles.stWarn
                          }`}
                        >
                          {String(a.severityText ?? sev)}
                        </span>
                      </td>
                      <td>
                        <button type="button" className={ops.rowButton} onClick={() => choose(id)}>
                          {String(a.type ?? a.ruleName ?? "设备异常")}
                        </button>
                      </td>
                      <td>
                        {String(a.deviceName ?? a.originatorLabel ?? a.originatorName ?? "--")}
                        {a.siteName ? ` · ${String(a.siteName)}` : ""}
                      </td>
                      <td className={styles.num}>
                        <div>{fmtTime(a.startTs ?? a.createdTime)}</div>
                        {Boolean(a.durationText) && (
                          <div style={{ fontSize: 11, color: cleared ? "#86efac" : "#fcd34d", marginTop: 2 }}>
                            {cleared ? "已恢复 · 持续 " : "持续中 · "}{String(a.durationText)}
                          </div>
                        )}
                      </td>
                      <td>
                        <span className={`${styles.statusCell} ${cleared ? styles.stOk : styles.stInfo}`}>
                          {cleared ? "已清除" : acked || a.ackTs ? "已确认" : a.acknowledged === false ? "未确认" : "待核实"}
                        </span>
                      </td>
                      {writable && (
                        <td>
                          <div style={{ display: "flex", gap: 4 }}>
                            <button
                              type="button"
                              className={`${styles.btn} ${styles.btnSm}`}
                              disabled={!permitted(id, "ack")}
                              onClick={(ev) => {
                                ev.stopPropagation();
                                void handleAction(id, "ack");
                              }}
                            >
                              确认
                            </button>
                            <button
                              type="button"
                              className={`${styles.btn} ${styles.btnSm} ${styles.btnPrimary}`}
                              disabled={!permitted(id, "clear")}
                              onClick={(ev) => {
                                ev.stopPropagation();
                                void handleAction(id, "clear");
                              }}
                            >
                              清除
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
          <nav className={styles.pager} aria-label="告警分页">
            <button type="button" className={`${styles.btn} ${styles.btnSm}`} disabled={busy || !current || !page}
              onClick={() => { setPage(page - 1); setFeedback(""); }}>上一页</button>
            <span>{page + 1}{current?.total != null ? ` / ${Math.max(1, Math.ceil(current.total / pageSize))}` : ""}</span>
            <button type="button" className={`${styles.btn} ${styles.btnSm}`} disabled={busy || !current?.next}
              onClick={() => { setPage(page + 1); setFeedback(""); }}>下一页</button>
          </nav>
        </HudPanel>

        <HudPanel title="告警详情与处置记录" subText={!writable ? "只读查阅" : "选择记录后处置"}>
          {!selectedAlarm ? (
            <div style={{ color: "#9dc5f0", padding: 16 }}>选择左侧任一告警查看越限阈值溯源与三维设备定位</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 11 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: "#ffffff" }}>
                    {String(selectedAlarm.type ?? selectedAlarm.ruleName ?? "越限告警")}
                  </div>
                  <div style={{ fontSize: 11.5, color: "#93c5fd", marginTop: 2 }}>
                    设备：{String(selectedAlarm.deviceName ?? selectedAlarm.originatorLabel ?? "--")} · 责任人：
                    {String(alarmDetail?.assigneeName ?? selectedAlarm.assigneeName ?? "未指派")}
                  </div>
                </div>
                {Boolean(selectedAlarm.originatorId ?? selectedAlarm.deviceId) && onFocus3dDevice ? (
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.btnPrimary}`}
                    onClick={() =>
                      onFocus3dDevice(
                        String(selectedAlarm.originatorId ?? selectedAlarm.deviceId),
                        String(selectedAlarm.deviceName ?? selectedAlarm.originatorLabel ?? ""),
                      )
                    }
                  >
                    3D 定位
                  </button>
                ) : null}
              </div>

              <div className={styles.kvGrid}>
                <div className={styles.kvItem}>
                  <div className={styles.kpiLabel}>触发时间</div>
                  <strong>{fmtTime(selectedAlarm.startTs ?? selectedAlarm.createdTime)}</strong>
                </div>
                <div className={styles.kvItem}>
                  <div className={styles.kpiLabel}>确认 / 恢复(清除)时间</div>
                  <strong>
                    {fmtTime(alarmDetail?.ackTs ?? selectedAlarm.ackTs)} /{" "}
                    {fmtTime(alarmDetail?.clearTs ?? selectedAlarm.clearTs)}
                  </strong>
                </div>
                {Boolean(alarmDetail?.durationText ?? selectedAlarm.durationText) && (
                  <div className={styles.kvItem}>
                    <div className={styles.kpiLabel}>异常持续时长</div>
                    <strong style={{ color: "#fcd34d" }}>
                      {String(alarmDetail?.durationText ?? selectedAlarm.durationText)}
                    </strong>
                  </div>
                )}
                {Boolean(alarmDetail?.affectedKeys ?? selectedAlarm.affectedKeys) && (
                  <div className={styles.kvItem}>
                    <div className={styles.kpiLabel}>涉及测点</div>
                    <span>
                      {Array.isArray(alarmDetail?.affectedKeys ?? selectedAlarm.affectedKeys)
                        ? ((alarmDetail?.affectedKeys ?? selectedAlarm.affectedKeys) as unknown[]).map(String).join(", ")
                        : String(alarmDetail?.affectedKeys ?? selectedAlarm.affectedKeys)}
                    </span>
                  </div>
                )}
                <div className={styles.kvItem}>
                  <div className={styles.kpiLabel}>越限与状态说明</div>
                  <span>
                    {String(
                      alarmDetail?.message || asObj(alarmDetail?.details).message ||
                        selectedAlarm.message || selectedAlarm.ruleName || "暂无越限说明",
                    )}
                  </span>
                </div>
              </div>
              {(() => {
                const almCopy = resolveAlarmDualCopy(alarmDetail, selectedAlarm);
                const techTip = [
                  almCopy.techSummary ? `成因诊断：${almCopy.techSummary}` : "",
                  almCopy.techRecovery ? `恢复实证：${almCopy.techRecovery}` : "",
                ]
                  .filter(Boolean)
                  .join("\n");
                return (
                  <div
                    data-testid="alarm-plain-copy"
                    style={{
                      padding: "9px 12px",
                      borderRadius: 6,
                      background: "rgba(15, 38, 72, 0.52)",
                      border: "1px solid rgba(56, 189, 248, 0.24)",
                      display: "flex",
                      flexDirection: "column",
                      gap: 4,
                      fontSize: 12.5,
                      lineHeight: 1.55,
                    }}
                  >
                    <div style={{ color: "#f0f9ff", lineHeight: 1.55, wordBreak: "break-word" }}>
                      <span>{almCopy.plainSummary}</span>
                      <TechHelpIcon text={techTip} />
                    </div>
                    {almCopy.plainAdvice ? (
                      <div style={{ color: "#a7f3d0", fontSize: 12, lineHeight: 1.5, wordBreak: "break-word" }}>
                        {almCopy.plainAdvice}
                      </div>
                    ) : null}
                  </div>
                );
              })()}

              {(() => {
                const faultGuide = resolveAlarmFaultExplanation(alarmDetail, selectedAlarm);
                if (!faultGuide) return null;
                return (
                  <div
                    data-testid="alarm-fault-code-guide"
                    style={{
                      padding: "10px 12px",
                      borderRadius: 6,
                      background: "rgba(127, 29, 29, 0.24)",
                      border: "1px solid rgba(248, 113, 113, 0.44)",
                      display: "flex",
                      flexDirection: "column",
                      gap: 5,
                      fontSize: 12,
                      lineHeight: 1.55,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                      <strong style={{ color: "#fecaca" }}>
                        厂商故障码说明{faultGuide.code ? ` (${faultGuide.code})` : ""}：{faultGuide.desc}
                      </strong>
                      <span style={{ fontSize: 11, color: "#93c5fd", whiteSpace: "nowrap" }}>{faultGuide.source}</span>
                    </div>
                    {faultGuide.analysis ? (
                      <div style={{ color: "#e2e8f0" }}>
                        <strong style={{ color: "#fcd34d" }}>成因分析：</strong>
                        {faultGuide.analysis}
                      </div>
                    ) : null}
                    {faultGuide.solution ? (
                      <div style={{ color: "#d1fae5" }}>
                        <strong style={{ color: "#6ee7b7" }}>排查建议：</strong>
                        {faultGuide.solution}
                      </div>
                    ) : null}
                  </div>
                );
              })()}

              <div className={ops.actions}>
                {isUuid(selectedAlarm.id) && (
                  <a className={`${styles.btn} ${styles.btnSm}`} target="_blank" rel="noopener noreferrer"
                    href={`/alarm-management/events?alarmId=${encodeURIComponent(String(selectedAlarm.id))}`}>进入处置 ↗</a>
                )}
                <OpsLinks from="alarm" deviceId={String(selectedAlarm.originatorId ?? selectedAlarm.deviceId ?? "")}
                  alarmId={String(selectedAlarm.id)} />
                {isUuid(selectedAlarm.originatorId ?? selectedAlarm.deviceId) && (
                  <button
                    type="button"
                    data-testid="alarm-open-trace-btn"
                    className={`${styles.btn} ${alarmTraceOpen ? styles.btnPrimary : ""}`}
                    onClick={() => setAlarmTraceOpen(v => !v)}
                  >
                    {alarmTraceOpen ? "收起测点与事件深查" : "追踪测点与事件细节"}
                  </button>
                )}
              </div>
              {alarmTraceOpen && isUuid(selectedAlarm.originatorId ?? selectedAlarm.deviceId) && (
                <DeviceDiagnosticTracePanel siteId={scopeType === "site" ? siteId : undefined}
                  key={String(selectedAlarm.originatorId ?? selectedAlarm.deviceId)}
                  deviceId={String(selectedAlarm.originatorId ?? selectedAlarm.deviceId)}
                  deviceName={String(selectedAlarm.deviceName ?? selectedAlarm.originatorLabel ?? "")}
                  customerId={customerId}
                  onFocus3dDevice={onFocus3dDevice}
                  onClose={() => setAlarmTraceOpen(false)}
                />
              )}
              <div className={ops.detail}>
                <div className={ops.note}>告警编号 {String(selectedAlarm.id)}</div>
                {!alarmDetail ? <span className={ops.note}>详情待核实，暂不可处置</span> : <>
                  {!!alarmDetail.keyLabel && <div>{String(alarmDetail.keyLabel)} · 触发值 {fmtNum(alarmDetail.value, 2)}
                    ・{String(alarmDetail.directionText || "阈值")} {fmtNum(alarmDetail.threshold, 2)}</div>}
                  <ul className={ops.timeline}>
                    {Number(alarmDetail.assignTs) > 0 && <li>{fmtTime(alarmDetail.assignTs)} 分派给 {String(alarmDetail.assigneeName || "--")}</li>}
                    {Number(alarmDetail.ackTs) > 0 && <li>{fmtTime(alarmDetail.ackTs)} {String(selectedAlarm.ackUser || "")} 已确认</li>}
                    {asArray(alarmDetail.comments).map((comment, idx) => <li key={String(comment.id ?? idx)}>
                      {fmtTime(comment.createdTime)} {String(comment.userName || "")} {String(comment.comment || "")}</li>)}
                    {Number(alarmDetail.clearTs) > 0 && <li>{fmtTime(alarmDetail.clearTs)} 已清除</li>}
                  </ul>
                </>}
              </div>
              {writable && <>
                <label className={styles.fieldLabel}>
                  确认告警时附加备注

                  <TbInput
                    className={styles.inputField}
                    disabled={!permitted(String(selectedAlarm.id), "ack")}
                    value={ackComment}
                    onChange={(e) => setAckComment(e.target.value)}
                  />
                </label>

                {assignees.length > 0 ? (
                  <div style={{ display: "flex", gap: 6, alignItems: "flex-end" }}>
                    <label className={styles.fieldLabel} style={{ flex: 1 }}>
                      指派现场运维责任人
                      <TbSelect
                        className={styles.inputField}
                        disabled={busy || !canAct || asObj(alarmDetail?.actions).canAssign !== true}
                        value={assigneeId}
                        onChange={(e) => setAssigneeId(e.target.value)}
                      >
                        <option value="">请选择责任人</option>
                        {assignees.map((u, i) => {
                          const uid = String(u.id ?? u.userId ?? i);
                          return (
                            <option key={uid} value={uid}>
                              {String(u.name ?? u.title ?? u.email ?? uid)}
                            </option>
                          );
                        })}
                      </TbSelect>
                    </label>
                    <button
                      type="button"
                      className={styles.btn}
                      disabled={!permitted(String(selectedAlarm.id), "assign")}
                      onClick={() => void handleAction(String(selectedAlarm.id), "assign")}
                    >
                      派单指派
                    </button>
                  </div>
                ) : null}

                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    type="button"
                    className={styles.btn}
                    disabled={!permitted(String(selectedAlarm.id), "ack")}
                    onClick={() => void handleAction(String(selectedAlarm.id), "ack")}
                  >
                    确认告警
                  </button>
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.btnPrimary}`}
                    disabled={!permitted(String(selectedAlarm.id), "clear")}
                    onClick={() => void handleAction(String(selectedAlarm.id), "clear")}
                  >
                    手动清除
                  </button>
                </div>
              </>}
            </div>
          )}
        </HudPanel>
      </div>
    </div>
  );
}
