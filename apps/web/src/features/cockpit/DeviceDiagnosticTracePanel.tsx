import { TbDetailRow } from "../../components/TbListRow";
import { useEffect, useState } from "react";
import { fetchDeviceTelemetryDiagnostic, isCockpitScopeUuid } from "./cockpit-api";
import { useCockpitFlow } from "./CockpitFlow";
import { RiskCalendarLink } from "../diagnosis/RiskCalendarLink";
import styles from "./CockpitBigScreenHud.module.css";

export type CopyViewMode = "both" | "plain" | "tech";

export interface TelemetryIncidentItem {
  id?: string;
  recordCategory?: string;
  recordCategoryLabel?: string;
  deviceId?: string;
  deviceLabel?: string;
  deviceCategory?: string;
  gatewayLabel?: string;
  incidentType?: string;
  state?: string;
  stateLabel?: string;
  startedAt?: number;
  startedAtText?: string;
  recoveredAt?: number | null;
  recoveredAtText?: string;
  durationSec?: number;
  durationText?: string;
  affectedKeys?: string;
  title?: string;
  rootCause?: string;
  recoveryEvidence?: string;
  plainTitle?: string;
  plainSummary?: string;
  plainAdvice?: string;
  plainRecovery?: string;
  techSummary?: string;
  techRecovery?: string;
}

interface ChainStepItem {
  step?: string;
  status?: string;
  summary?: string;
}

interface KeyDiagItem {
  key?: string;
  label?: string;
  value?: string;
  lastUpdateText?: string;
  lagSec?: number;
  lagText?: string;
  sampleCount2h?: number;
  range2h?: string;
  keyState?: string;
  keyStateLabel?: string;
  reason?: string;
}

function cleanText(val: unknown): string {
  return typeof val === "string" ? val.trim() : "";
}

function fmtOptNum(val: unknown, digits = 1): string {
  const n = typeof val === "number" ? val : Number(val);
  return val !== null && val !== undefined && val !== "" && Number.isFinite(n)
    ? n.toFixed(digits)
    : "";
}

export function incidentKindBadgeText(incidentType?: string): string {
  switch (String(incidentType || "").toUpperCase()) {
    case "IDLE_GATED":
      return "正常待机 · 能效暂停记录（非故障）";
    case "PARTIAL_KEY_STALE":
      return "数据预警 · 运行中测点异常断更";
    case "FAKE_ONLINE":
      return "链路告警 · 网关假在线断流";
    case "OFFLINE_STALE":
      return "链路告警 · 设备通讯离线";
    default:
      return "运行工况事件";
  }
}

export function resolveIncidentDualCopy(inc: TelemetryIncidentItem | Record<string, unknown>): {
  plainSummary: string;
  plainAdvice: string;
  techSummary: string;
  techRecovery: string;
} {
  const row = inc as Record<string, unknown>;
  const type = String(row.incidentType || "").toUpperCase();
  const isOpen = String(row.state || "").toUpperCase() === "OPEN";
  const devName = cleanText(row.deviceLabel) || "该设备";
  const dur = cleanText(row.durationText);

  let plainSummary = cleanText(row.plainSummary);
  let plainAdvice = cleanText(row.plainAdvice);

  if (!plainSummary) {
    if (type === "IDLE_GATED" || String(row.recordCategory || "").toUpperCase() === "EVENT") {
      plainSummary = `「${devName}」水温达标后处于正常保温待机状态（设备没坏、网络也没断）。待机没开压缩机时平台自动暂停记录实时能效，避免 0 值把全天平均能效拉低${dur ? `（本次持续 ${dur}）` : ""}。`;
    } else if (type === "PARTIAL_KEY_STALE") {
      plainSummary = `「${devName}」正在开机运转，但其中个别传感器数据（如供回水温或流量）卡住没刷新，会影响温控判断或能效核算。`;
    } else if (type === "FAKE_ONLINE") {
      plainSummary = `现场网关本身还连着网，但网关连到「${devName}」的通讯线没回话，导致这台设备的最新状态一度传不上来。`;
    } else {
      plainSummary = `「${devName}」与平台通讯连接中断，期间无法获取最新运行读数。`;
    }
  }

  if (!plainAdvice) {
    if (type === "IDLE_GATED" || String(row.recordCategory || "").toUpperCase() === "EVENT") {
      plainAdvice = isOpen
        ? "属于正常自动保温现象，无需人工干预或报修；水温回落后机组会自动重启恢复。"
        : "机组重新启动加载后，实时能效数据已自动恢复正常，无需任何人工处理。";
    } else if (type === "PARTIAL_KEY_STALE") {
      plainAdvice = isOpen
        ? "请安排运维检查对应温度/流量探头接线及 PLC 采集模块通道。"
        : "卡住的数据现已自动恢复更新；若近期反复出现，建议巡检传感器探头端子是否松动。";
    } else if (type === "FAKE_ONLINE") {
      plainAdvice = isOpen
        ? "请检查现场设备是否断电，以及设备到边缘网关的 RS485 通讯线是否松脱。"
        : "设备通讯现已自动恢复正常；若一天内多次闪断，建议紧固现场通讯屏蔽线端子。";
    } else {
      plainAdvice = isOpen
        ? "请核查现场网关供电、4G/网线网络状态或设备电源开关。"
        : "设备已重新联网并恢复实时数据上报，可继续观察运行稳定性。";
    }
  }

  const techSummary =
    cleanText(row.techSummary) ||
    cleanText(row.rootCause) ||
    cleanText(row.title) ||
    "未记录技术成因明细";
  const techRecovery = cleanText(row.techRecovery) || cleanText(row.recoveryEvidence);

  return { plainSummary, plainAdvice, techSummary, techRecovery };
}

export function resolveDiagDualCopy(diag: Record<string, unknown>): {
  plainExplanation: string;
  techExplanation: string;
} {
  const st = String(diag.diagStatus ?? diag.status ?? "HEALTHY").toUpperCase();
  let plainExplanation = cleanText(diag.plainExplanation);
  if (!plainExplanation) {
    if (st === "IDLE_GATED") {
      plainExplanation =
        "设备当前处于正常保温待机状态，网关通讯完全正常；仅实时能效指标因待机未开压缩机而自动暂停计入（非设备故障，无需报修）。";
    } else if (st === "PARTIAL_KEY_STALE") {
      plainExplanation =
        "设备正在运行，但个别传感器测点超时未刷新，建议检查对应探头接线与 PLC 采集点位。";
    } else if (st === "FAKE_ONLINE") {
      plainExplanation =
        "上级网关在线，但网关到本设备的串口通讯无响应，请排查设备电源与 RS485 通讯线。";
    } else if (st === "OFFLINE_STALE") {
      plainExplanation =
        "设备及通讯链路当前处于离线状态，请检查现场网关供电与网络连接。";
    } else {
      plainExplanation =
        "设备当前联网正常，各项运行数据与能效指标都在按时实时刷新，无需人工干预。";
    }
  }
  const techExplanation =
    cleanText(diag.techExplanation) ||
    cleanText(diag.diagExplanation) ||
    cleanText(diag.explanation) ||
    "各项核心遥测 Key 均在新鲜度窗口内正常刷新。";
  return { plainExplanation, techExplanation };
}

export function resolveAlarmDualCopy(
  alarmDetail: Record<string, unknown> | null | undefined,
  selectedAlarm: Record<string, unknown> | undefined,
): {
  plainSummary: string;
  plainAdvice: string;
  techSummary: string;
  techRecovery: string;
} {
  const d = alarmDetail ?? {};
  const s = selectedAlarm ?? {};
  const cleared =
    Boolean(d.cleared ?? s.cleared) || String(d.status ?? s.status ?? "").includes("CLEARED");
  const devName = cleanText(d.deviceName ?? s.deviceName ?? s.originatorLabel) || "现场设备";
  const typeText = cleanText(d.type ?? s.type ?? d.ruleName ?? s.ruleName) || "设备运行异常";
  const dur = cleanText(d.durationText ?? s.durationText);

  let plainSummary = cleanText(d.plainSummary ?? s.plainSummary);
  let plainAdvice = cleanText(d.plainAdvice ?? s.plainAdvice);

  if (!plainSummary) {
    if (/假在线|断流/.test(typeText)) {
      plainSummary = `网关还在线，但「${devName}」没有向网关返回新数据${dur ? `（持续 ${dur}）` : ""}，期间大屏无法看到该设备最新状态。`;
    } else if (/离线/.test(typeText)) {
      plainSummary = `「${devName}」通讯连接中断${dur ? `（持续 ${dur}）` : ""}，现场数据暂时无法上传。`;
    } else if (/局部测点|断更/.test(typeText)) {
      plainSummary = `「${devName}」主机仍在运转，但个别温度或状态传感器数据卡住未更新${dur ? `（持续 ${dur}）` : ""}。`;
    } else {
      plainSummary = `平台监测到「${devName}」触发了「${typeText}」告警${dur ? `（持续 ${dur}）` : ""}，可能影响供能稳定性或设备安全。`;
    }
  }

  if (!plainAdvice) {
    plainAdvice = cleared
      ? "该异常现已恢复解除，无需紧急抢修；若同一设备短期内重复告警，建议安排巡检排查传感器或通讯端子。"
      : "请值班人员核查现场设备运行工况、传感器读数或通讯供电，确认安全后再执行确认或现场消缺。";
  }

  const techSummary =
    cleanText(d.techSummary ?? s.techSummary) ||
    cleanText(d.rootCause ?? s.rootCause) ||
    cleanText(d.message ?? s.message);
  const techRecovery =
    cleanText(d.techRecovery ?? s.techRecovery) ||
    cleanText(d.recoveryEvidence ?? s.recoveryEvidence);

  return { plainSummary, plainAdvice, techSummary, techRecovery };
}

export function resolvePatrolDualCopy(rx: Record<string, unknown>): {
  plainSummary: string;
  plainAdvice: string;
  techSummary: string;
  techAdvice: string;
} {
  const devName = cleanText(rx.deviceName ?? rx.targetLabel ?? rx.siteName) || "目标设备";
  const title = cleanText(rx.title ?? rx.summary) || "运行节能优化";
  const paramLabel = cleanText(rx.paramLabel ?? rx.paramKey);
  const unit = cleanText(rx.unit);
  const curVal = fmtOptNum(rx.currentVal, 1);
  const recVal = fmtOptNum(rx.recommendedVal, 1);
  const kwh = fmtOptNum(rx.estSavingKwhMonth, 0);
  const yuan = fmtOptNum(rx.estSavingYuanMonth, 0);
  const stage = String(rx.stage ?? "").toUpperCase();
  const isFoundation = stage === "ACQUISITION" || stage === "METERING" || !paramLabel;

  const hasServerBasis = Boolean(
    cleanText(rx.techSummary) ||
      cleanText(rx.reason) ||
      cleanText(rx.diagnosis) ||
      cleanText(rx.physicsBasis),
  );
  let plainSummary = cleanText(rx.plainSummary);
  let plainAdvice = cleanText(rx.plainAdvice);

  if (!plainSummary) {
    if (!hasServerBasis) {
      plainSummary = "暂无建议依据，请核对巡检记录";
    } else if (isFoundation && !recVal) {
      plainSummary = `AI 巡检发现「${devName}」存在计量档案或电价配置不完整的情况（${title}），这不会让设备停机，但会导致电费账单或总分表统计算不准。`;
    } else {
      plainSummary = `「${devName}」目前运行正常（没坏），但当前${paramLabel || "运行参数"}${curVal ? `（${curVal}${unit}）` : ""}设定偏保守，存在“多出力、多费电”的省钱空间。`;
    }
  }

  if (!plainAdvice) {
    if (isFoundation && !recVal) {
      plainAdvice = "建议在台账配置中补齐主分表上下级关系或分时电价模板，核对无误后账单与能耗统计即可恢复精准。";
    } else {
      const saveTail =
        kwh && Number(kwh) > 0
          ? `，预计每月可省电约 ${kwh} 度${yuan && Number(yuan) > 0 ? `（约省电费 ¥${yuan}）` : ""}`
          : "";
      plainAdvice = recVal
        ? `建议在保证末端冷热舒适的前提下，将${paramLabel || "设定值"}微调至 ${recVal}${unit}${saveTail}。`
        : `建议按巡检推荐方案微调运行参数${saveTail}。`;
    }
  }

  const techSummary =
    cleanText(rx.techSummary) ||
    cleanText(rx.reason) ||
    cleanText(rx.diagnosis) ||
    cleanText(rx.physicsBasis) ||
    "暂无建议依据，请核对巡检记录";
  const techAdvice =
    cleanText(rx.techAdvice) ||
    cleanText(rx.actionSummary) ||
    (paramLabel && recVal
      ? `受控微调参数 ${paramLabel}：${curVal ? `${curVal}${unit} → ` : ""}${recVal}${unit}（须先执行安全护栏预演校核，通过后再下发 RPC 指令）。`
      : "请结合现场控制边界与计量拓扑完成核查治理。");

  return { plainSummary, plainAdvice, techSummary, techAdvice };
}

export function TechHelpIcon({ text }: { text?: string | null }) {
  const tip = typeof text === "string" ? text.trim() : "";
  if (!tip) return null;
  return (
    <span
      data-testid="tech-help-icon"
      title={tip}
      aria-label={tip}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: 15,
        height: 15,
        borderRadius: "50%",
        border: "1px solid rgba(148, 163, 184, 0.6)",
        color: "rgba(186, 230, 253, 0.85)",
        fontSize: 10,
        fontWeight: 700,
        lineHeight: 1,
        marginLeft: 5,
        verticalAlign: "middle",
        cursor: "help",
        flexShrink: 0,
      }}
    >
      ?
    </span>
  );
}

export function DeviceDiagnosticTracePanel({
  siteId,
  deviceId,
  deviceName,
  customerId,
  onFocus3dDevice,
  onClose,
  hideIncidents = false,
}: {
  siteId?: string;
  deviceId: string;
  deviceName?: string;
  customerId?: string | null;
  onFocus3dDevice?: (deviceId: string, deviceName?: string) => void;
  onClose?: () => void;
  hideIncidents?: boolean;
}) {
  const { go, canVisit } = useCockpitFlow();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [detail, setDetail] = useState<Record<string, unknown> | null>(null);
  const [keyFilter, setKeyFilter] = useState<"ALL" | "LAGGING" | "STATIC" | "DYNAMIC">("ALL");
  const [reloadSeq, setReloadSeq] = useState(0);

  useEffect(() => {
    if (!isCockpitScopeUuid(deviceId)) {
      setDetail(null);
      setError("设备编号不是有效平台 UUID");
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError("");
    void fetchDeviceTelemetryDiagnostic(deviceId, customerId).then((res) => {
      if (cancelled) return;
      setLoading(false);
      if (res.ok && res.data && res.data.ok === true) {
        setDetail(res.data);
      } else {
        setDetail(null);
        setError(res.error || "无法读取该设备的测点链路与事件详情");
      }
    });
    return () => {
      cancelled = true;
    };
  }, [deviceId, customerId, reloadSeq]);

  const diag = (detail?.diagnosis && typeof detail.diagnosis === "object"
    ? (detail.diagnosis as Record<string, unknown>)
    : {}) as Record<string, unknown>;
  const dev = (detail?.device && typeof detail.device === "object"
    ? (detail.device as Record<string, unknown>)
    : {}) as Record<string, unknown>;
  const gw = (detail?.gateway && typeof detail.gateway === "object"
    ? (detail.gateway as Record<string, unknown>)
    : {}) as Record<string, unknown>;
  const steps = Array.isArray(detail?.chainSteps) ? (detail?.chainSteps as ChainStepItem[]) : [];
  const incidents = Array.isArray(detail?.recentIncidents)
    ? (detail?.recentIncidents as TelemetryIncidentItem[])
    : [];
  const allKeys = Array.isArray(detail?.keys) ? (detail?.keys as KeyDiagItem[]) : [];

  const filteredKeys = allKeys.filter((k) => {
    if (keyFilter === "LAGGING") return k.keyState === "GATED_FROZEN" || k.keyState === "KEY_STALE";
    if (keyFilter === "STATIC") return k.keyState === "STATIC_UNCHANGED";
    if (keyFilter === "DYNAMIC") return k.keyState === "DYNAMIC_CHANGING";
    return true;
  });

  const resolvedName = String(dev.deviceLabel || (deviceName !== deviceId && deviceName) || "未命名设备");
  const laggingCount = Number(diag.gatedFrozenKeyCount || 0) + Number(diag.staleKeyCount || 0);
  const staticCount = Number(diag.staticValueKeyCount || 0);
  const dynamicCount = Number(diag.dynamicValueKeyCount || 0);
  const diagCopy = resolveDiagDualCopy(diag);

  return (
    <div
      data-testid="cockpit-device-diagnostic-trace"
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 10,
        padding: "12px 14px",
        borderRadius: 10,
        background: "rgba(9, 22, 42, 0.88)",
        border: "1px solid rgba(56, 189, 248, 0.32)",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <div>
          <strong style={{ fontSize: 13.5, color: "#f0f9ff" }}>
            测点链路与历史过程深查 · {resolvedName}
          </strong>
          {gw.gatewayLabel ? (
            <div style={{ fontSize: 11.5, color: "#93c5fd", marginTop: 2 }}>
              上级网关：{String(gw.gatewayLabel)}（{gw.online ? "在线" : "离线"}） · 当前工况：
              {String(diag.runningStateLabel || "--")}
              {diag.powerKw != null ? ` · 电功率 ${String(diag.powerKw)} kW` : ""}
            </div>
          ) : null}
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          <button
            type="button"
            className={`${styles.btn} ${styles.btnSm}`}
            disabled={loading}
            onClick={() => setReloadSeq((n) => n + 1)}
          >
            刷新深查
          </button>
          {onFocus3dDevice && isCockpitScopeUuid(deviceId) ? (
            <button
              type="button"
              className={`${styles.btn} ${styles.btnSm} ${styles.btnPrimary}`}
              onClick={() => onFocus3dDevice(deviceId, resolvedName)}
            >
              3D 定位
            </button>
          ) : null}
          <RiskCalendarLink siteId={siteId} deviceId={deviceId} />
          {canVisit("log") && isCockpitScopeUuid(deviceId) ? (
            <button
              type="button"
              className={`${styles.btn} ${styles.btnSm}`}
              onClick={() => go("log", "events", { deviceId })}
            >
              全部事件流水
            </button>
          ) : null}
          {onClose ? (
            <button type="button" className={`${styles.btn} ${styles.btnSm}`} onClick={onClose}>
              收起
            </button>
          ) : null}
        </div>
      </div>

      {loading ? (
        <div style={{ padding: "14px 4px", fontSize: 12.5, color: "#93c5fd" }}>
          正在读取设备五步链路体检、历史发生/恢复时间轴与近 2 小时测点变化…
        </div>
      ) : error ? (
        <div style={{ padding: "10px 12px", borderRadius: 6, background: "rgba(127, 29, 29, 0.28)", color: "#fecaca", fontSize: 12.5 }}>
          {error}
        </div>
      ) : detail ? (
        <>
          {/* 1. 当前诊断结论 */}
          <div
            style={{
              padding: "10px 12px",
              borderRadius: 8,
              background: "rgba(14, 165, 233, 0.12)",
              border: "1px solid rgba(56, 189, 248, 0.28)",
              fontSize: 12.5,
              lineHeight: 1.55,
              display: "flex",
              flexDirection: "column",
              gap: 5,
            }}
          >
            <div style={{ fontWeight: 700, color: "#e0f2fe" }}>
              当前结论：{String(diag.diagTitle || diag.title || "通讯鲜活正常")}
            </div>
            <div style={{ color: "#e0f2fe", lineHeight: 1.55, wordBreak: "break-word" }}>
              <span>{diagCopy.plainExplanation}</span>
              <TechHelpIcon text={diagCopy.techExplanation} />
            </div>
          </div>

          {/* 2. 近期工况事件与自动恢复记录时间轴 */}
          {!hideIncidents ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
              <div style={{ fontSize: 12.5, fontWeight: 600, color: "#e2e8f0" }}>
                近期工况事件与链路恢复记录（{incidents.length}）
              </div>
              {incidents.length === 0 ? (
                <div style={{ fontSize: 12, color: "#86efac", padding: "4px 0" }}>
                  近 3 天内该设备持续同步正常，无待机门控停更或通讯断流记录。
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                  {incidents.slice(0, 6).map((inc, idx) => {
                    const isOpen = inc.state === "OPEN";
                    const isEvent = inc.incidentType === "IDLE_GATED" || inc.recordCategory === "EVENT";
                    const copy = resolveIncidentDualCopy(inc);
                    return (
                      <div
                        key={String(inc.id ?? idx)}
                        style={{
                          padding: "9px 11px",
                          borderRadius: 7,
                          background: isOpen ? "rgba(127, 29, 29, 0.25)" : "rgba(15, 38, 72, 0.62)",
                          border: `1px solid ${isOpen ? "rgba(248, 113, 113, 0.45)" : isEvent ? "rgba(56, 189, 248, 0.28)" : "rgba(251, 191, 36, 0.32)"}`,
                          fontSize: 12,
                          lineHeight: 1.5,
                          display: "flex",
                          flexDirection: "column",
                          gap: 4,
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                            <span className={`${styles.statusCell} ${isEvent ? styles.stInfo : styles.stWarn}`}>
                              {incidentKindBadgeText(inc.incidentType)}
                            </span>
                            <span className={`${styles.statusCell} ${isOpen ? styles.stErr : styles.stOk}`}>
                              {String(inc.stateLabel || (isOpen ? "持续发生中" : "已自动恢复"))}
                            </span>
                            <span style={{ color: "#bae6fd", fontFamily: "monospace" }}>
                              测点: {String(inc.affectedKeys || "全量测点")}
                            </span>
                          </div>
                          <strong style={{ color: isOpen ? "#fca5a5" : "#7dd3fc" }}>
                            持续 {String(inc.durationText || "--")}
                          </strong>
                        </div>
                        <div style={{ color: "#e2e8f0" }}>
                          发生：{String(inc.startedAtText || "--")}　→　恢复：
                          <strong style={{ color: isOpen ? "#fca5a5" : "#6ee7b7" }}>
                            {String(inc.recoveredAtText || "尚未恢复")}
                          </strong>
                        </div>
                        <div style={{ color: "#e0f2fe", lineHeight: 1.5, wordBreak: "break-word" }}>
                          <span>{copy.plainSummary}</span>
                          <TechHelpIcon
                            text={[
                              copy.techSummary,
                              copy.techRecovery
                                ? `${isOpen ? "当前状态" : "恢复证据"}：${copy.techRecovery}`
                                : "",
                            ]
                              .filter(Boolean)
                              .join("\n")}
                          />
                        </div>
                        {copy.plainAdvice ? (
                          <div style={{ color: "#a7f3d0", fontSize: 11.5, lineHeight: 1.45, wordBreak: "break-word" }}>
                            {copy.plainAdvice}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : null}

          {/* 3. 五步链路逐层核验 */}
          {steps.length > 0 ? (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 7 }}>
              {steps.map((st, i) => (
                <div
                  key={String(st.step ?? i)}
                  style={{
                    padding: "7px 9px",
                    borderRadius: 6,
                    background: "rgba(15, 29, 53, 0.72)",
                    border: "1px solid rgba(96, 184, 255, 0.18)",
                    fontSize: 11.5,
                    lineHeight: 1.45,
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 6, fontWeight: 600, color: "#e0f2fe" }}>
                    <span>{String(st.step || "")}</span>
                    <span style={{ color: st.status === "bad" ? "#fca5a5" : st.status === "warn" ? "#fcd34d" : "#6ee7b7" }}>
                      {st.status === "bad" ? "异常" : st.status === "warn" ? "关注" : st.status === "info" ? "门控机制" : "正常"}
                    </span>
                  </div>
                  <div style={{ color: "#94a3b8", marginTop: 3 }}>{String(st.summary || "")}</div>
                </div>
              ))}
            </div>
          ) : null}

          {/* 4. 全量测点时间戳对齐与近 2h 数值变化表 */}
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontSize: 12.5, fontWeight: 600, color: "#e2e8f0" }}>
                测点时间戳与近 2h 数值变化（{filteredKeys.length}/{allKeys.length}）
              </span>
              <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                {([
                  ["ALL", `全部(${allKeys.length})`],
                  ["LAGGING", `停更/门控(${laggingCount})`],
                  ["STATIC", `刷帧值恒定(${staticCount})`],
                  ["DYNAMIC", `动态变化(${dynamicCount})`],
                ] as const).map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    className={`${styles.btn} ${styles.btnSm} ${keyFilter === k ? styles.btnPrimary : ""}`}
                    onClick={() => setKeyFilter(k)}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <table className={styles.dataTable}>
                <thead>
                  <tr>
                    <th>测点 Key / 名称</th>
                    <th>当前值 / 近2h区间</th>
                    <th>最后更新 / 帧差</th>
                    <th>状态与原因</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredKeys.length === 0 ? (
                    <tr>
                      <td colSpan={4} style={{ textAlign: "center", padding: 14, color: "#93c5fd" }}>
                        当前筛选下无匹配测点
                      </td>
                    </tr>
                  ) : (
                    filteredKeys.map((k, idx) => (
                      <TbDetailRow title="遥测诊断详情" key={String(k.key ?? idx)}>
                        <td>
                          <strong style={{ fontFamily: "monospace", fontSize: 12 }}>{String(k.key || "")}</strong>
                          <div style={{ fontSize: 11, color: "#93c5fd" }}>{String(k.label || "")}</div>
                        </td>
                        <td>
                          <strong>{String(k.value ?? "--")}</strong>
                          {Number(k.sampleCount2h || 0) > 1 ? (
                            <div style={{ fontSize: 11, color: "#94a3b8" }}>{String(k.range2h || "")}</div>
                          ) : null}
                        </td>
                        <td>
                          <div style={{ fontSize: 11.5 }}>{String(k.lastUpdateText || "--")}</div>
                          <div style={{ fontSize: 11, color: Number(k.lagSec || 0) >= 90 ? "#fcd34d" : "#6ee7b7" }}>
                            {String(k.lagText || "")}
                          </div>
                        </td>
                        <td style={{ fontSize: 11.5, lineHeight: 1.45, maxWidth: 260 }}>
                          <div style={{ fontWeight: 600, color: "#e0f2fe" }}>{String(k.keyStateLabel || "")}</div>
                          <div style={{ color: "#94a3b8" }}>{String(k.reason || "")}</div>
                        </td>
                      </TbDetailRow>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
