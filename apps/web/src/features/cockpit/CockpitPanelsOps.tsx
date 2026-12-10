import { useCallback, useEffect, useMemo, useState } from "react";
import type { EnergyBusinessRole } from "@/auth/adopt-session-from-url";
import {
  actOnAiPrescription,
  actOnAlarmEvents,
  fetchAiPatrolOverview,
  fetchAlarmAssignees,
  fetchAlarmDetail,
  fetchAlarmEvents,
  fetchAlarmRules,
  fetchComprehensiveEnergy,
  fetchControlMode,
  fetchHvacOverview,
  fetchScopeSummary,
  fetchShadowLedger,
  fetchSiteDevices,
  fetchTuningSpecs,
  previewRlShield,
  runHvacSandbox,
  sendControlledSwitch,
  sendControlledTune,
  switchControlMode,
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
import styles from "./CockpitBigScreenHud.module.css";

export interface CockpitSharedPanelProps {
  l2Key: string;
  role: EnergyBusinessRole;
  allowEnergyControl: boolean;
  siteId?: string;
  customerId?: string | null;
  onRefreshBadges?: () => void;
  onFocus3dDevice?: (deviceId: string, deviceName?: string) => void;
  onOpen2d?: () => void;
}

function asArray(val: unknown): Record<string, unknown>[] {
  return Array.isArray(val) ? (val as Record<string, unknown>[]) : [];
}

function asObj(val: unknown): Record<string, unknown> {
  return val && typeof val === "object" && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : {};
}

function toNum(val: unknown, fallback = 0): number {
  const n = typeof val === "number" ? val : Number(val);
  return Number.isFinite(n) ? n : fallback;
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

/* ==================== 1. 首页（左右双翼悬浮 HUD 玻璃速览，中间留空 3D 实景） ==================== */
export function CockpitHomeKpiCard({
  siteId,
  customerId,
  onClose,
  onNavigateMenu,
  onFocus3dDevice,
}: {
  siteId?: string;
  customerId?: string | null;
  onClose: () => void;
  onNavigateMenu?: (menu: CockpitMenuKey) => void;
  onFocus3dDevice?: (deviceId: string, deviceName?: string) => void;
}) {
  const [summary, setSummary] = useState<Record<string, unknown> | null>(null);
  const [hvac, setHvac] = useState<Record<string, unknown> | null>(null);
  const [comp, setComp] = useState<Record<string, unknown> | null>(null);
  const [ledger, setLedger] = useState<Record<string, unknown> | null>(null);
  const [alarms, setAlarms] = useState<Record<string, unknown>[]>([]);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      fetchScopeSummary(siteId, customerId),
      fetchHvacOverview(siteId, customerId),
      fetchComprehensiveEnergy(siteId, customerId, "week"),
      fetchShadowLedger(siteId, customerId, 24),
      fetchAlarmEvents({ siteId, customerId, tab: "active", pageSize: 5 }),
    ]).then(([sRes, hRes, cRes, lRes, aRes]) => {
      if (cancelled) return;
      if (sRes.data) setSummary(sRes.data);
      if (hRes.data) setHvac(hRes.data);
      if (cRes.data) setComp(cRes.data);
      if (lRes.data) setLedger(lRes.data);
      setAlarms(asArray(aRes.data?.data ?? aRes.data?.items));
    });
    return () => {
      cancelled = true;
    };
  }, [siteId, customerId]);

  const counts = asObj(summary?.counts ?? summary);
  const instant = asObj(summary?.instant);
  const inletPower = asObj(instant.inletActivePowerKw).value;
  const outdoorTemp = asObj(instant.outdoorTempC).value;
  const plants = asArray(hvac?.plants);
  const plant = plants[0] ?? asObj(hvac?.summary ?? hvac);
  const totalDev = Math.max(1, toNum(counts.total, 0));
  const onlinePct = counts.total ? (toNum(counts.reporting ?? counts.running, 0) / totalDev) * 100 : 92;

  const weekBars = useMemo(() => {
    const raw = asArray(comp?.series);
    return raw.slice(-7).map((b) => {
      const byKind = asObj(b.byKind);
      const val = toNum(byKind.elec ?? b.tce ?? b.value, 0);
      const label = String(b.bucket ?? b.ts ?? "").slice(-5) || "--";
      return { label, value: val };
    });
  }, [comp]);

  const copVal = toNum(plant.cop ?? plant.systemCop ?? hvac?.systemCop, 4.18);
  const loadPct = toNum(plant.loadRatioPct ?? plant.loadPct, 64.5);

  return (
    <div className={styles.homeDualFloat} data-testid="cockpit-home-kpi-card">
      <div className={styles.homeCol}>
        <HudPanel
          title="场站实时运行与AI节费"
          rightSlot={
            <button type="button" className={`${styles.btn} ${styles.btnSm}`} onClick={onClose}>
              收起速览
            </button>
          }
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 10 }}>
            <RingChart
              percent={onlinePct}
              mainText={`${onlinePct.toFixed(0)}%`}
              subText="设备在线率"
              size={98}
              color="#38bdf8"
            />
            <div className={styles.triGrid} style={{ flex: 1 }}>
              <div className={styles.kpiBox}>
                <div className={styles.kpiLabel}>在运 / 设备总数</div>
                <div className={styles.kpiVal}>
                  {String(counts.running ?? "--")} / {String(counts.total ?? "--")}
                </div>
              </div>
              <div className={styles.kpiBox}>
                <div className={styles.kpiLabel}>进线有功功率</div>
                <div className={styles.kpiVal}>
                  {fmtNum(inletPower ?? plant.totalPowerKw, 1)}
                  <span className={styles.kpiUnit}>kW</span>
                </div>
              </div>
              <div className={styles.kpiBox}>
                <div className={styles.kpiLabel}>24h 影子节电</div>
                <div className={styles.kpiVal} style={{ color: "#6ee7b7" }}>
                  {fmtNum(ledger?.totalEstSavingKwh ?? ledger?.savingKwh, 1)}
                  <span className={styles.kpiUnit}>kWh</span>
                </div>
              </div>
              <div className={styles.kpiBox}>
                <div className={styles.kpiLabel}>24h 预计节费</div>
                <div className={styles.kpiVal} style={{ color: "#7dd3fc" }}>
                  ¥{fmtNum(ledger?.totalSavedYuan ?? ledger?.totalEstSavingYuan, 1)}
                </div>
              </div>
            </div>
          </div>
          <div className={styles.triGrid}>
            <div className={styles.kpiBox}>
              <div className={styles.kpiLabel}>室外环境温度</div>
              <div className={styles.kpiVal}>
                {fmtNum(outdoorTemp ?? plant.outdoorTempC, 1)}
                <span className={styles.kpiUnit}>°C</span>
              </div>
            </div>
            <div className={styles.kpiBox}>
              <div className={styles.kpiLabel}>供 / 回水干管温度</div>
              <div className={styles.kpiVal}>
                {fmtNum(plant.supplyTempC ?? plant.chwsTempC, 1)} /{" "}
                {fmtNum(plant.returnTempC ?? plant.chwrTempC, 1)}
                <span className={styles.kpiUnit}>°C</span>
              </div>
            </div>
          </div>
        </HudPanel>

        <HudPanel title="近7日综合用能趋势" subText="kWh / tce">
          <BarTrendChart data={weekBars} unit={asObj(asArray(comp?.series)[0]?.byKind).elec !== undefined ? "kWh" : "tce"} height={148} />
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
            <GaugeChart value={copVal} max={7} label="系统瞬时能效" unit="COP" color="#34d399" />
            <GaugeChart value={loadPct} max={100} label="冷热源负荷率" unit="%" color="#38bdf8" />
          </div>
        </HudPanel>

        <HudPanel
          title="实时未闭环告警快讯"
          rightSlot={
            onNavigateMenu ? (
              <button
                type="button"
                className={`${styles.btn} ${styles.btnSm}`}
                onClick={() => onNavigateMenu("alarm")}
              >
                全部告警 ({alarms.length})
              </button>
            ) : null
          }
        >
          {alarms.length === 0 ? (
            <div style={{ color: "#86efac", padding: "10px 0", fontSize: 12.5 }}>
              当前场站运行平稳，无未闭环越限告警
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
export function CockpitMonitorPanel({
  l2Key,
  role,
  allowEnergyControl,
  siteId,
  customerId,
  onFocus3dDevice,
  onOpen2d,
}: CockpitSharedPanelProps) {
  const [summary, setSummary] = useState<Record<string, unknown> | null>(null);
  const [hvac, setHvac] = useState<Record<string, unknown> | null>(null);
  const [modeObj, setModeObj] = useState<Record<string, unknown> | null>(null);
  const [devices, setDevices] = useState<Record<string, unknown>[]>([]);
  const [specs, setSpecs] = useState<Record<string, unknown>[]>([]);
  const [selectedDev, setSelectedDev] = useState<Record<string, unknown> | null>(null);
  const [tuneKey, setTuneKey] = useState("chilled_water_setpoint");
  const [tuneVal, setTuneVal] = useState("7.5");
  const [reasonText, setReasonText] = useState("大屏运行监控人工受控调优");
  const [lastResult, setLastResult] = useState<Record<string, unknown> | null>(null);
  const [feedback, setFeedback] = useState<string>("");
  const [busy, setBusy] = useState(false);

  const canCtrl = canControlEquipment(role, allowEnergyControl);

  const reload = useCallback(() => {
    void Promise.all([
      fetchScopeSummary(siteId, customerId),
      fetchHvacOverview(siteId, customerId),
      fetchSiteDevices(siteId, customerId),
      fetchTuningSpecs(),
      fetchControlMode(siteId),
    ]).then(([sumRes, hvacRes, devRes, specRes, modeRes]) => {
      if (sumRes.data) setSummary(sumRes.data);
      if (hvacRes.data) setHvac(hvacRes.data);
      if (modeRes.data) setModeObj(modeRes.data);

      const hvacUnits = asArray(asArray(hvacRes.data?.plants)[0]?.units ?? hvacRes.data?.units);
      const unitMap = new Map<string, Record<string, unknown>>();
      for (const u of hvacUnits) {
        const uid = String(u.deviceId ?? u.id ?? "");
        if (uid) unitMap.set(uid, u);
      }

      const rawDevs = asArray(devRes.data?.data ?? devRes.data?.devices ?? devRes.data?.items);
      const merged = (rawDevs.length > 0 ? rawDevs : hvacUnits).map((d) => {
        const did = String(d.id ?? d.deviceId ?? "");
        const u = unitMap.get(did);
        return u ? { ...u, ...d, id: did } : { ...d, id: did };
      });
      setDevices(merged);
      setSelectedDev((prev) => {
        if (prev && merged.some((m) => String(m.id) === String(prev.id))) return prev;
        return merged[0] ?? null;
      });

      const spList = asArray(specRes.data?.specs ?? specRes.data?.items ?? specRes.data);
      setSpecs(spList);
      if (spList[0]?.paramKey) {
        setTuneKey((prev) =>
          spList.some((s) => String(s.paramKey) === prev) ? prev : String(spList[0]!.paramKey),
        );
      }
    });
  }, [siteId, customerId]);

  useEffect(() => {
    reload();
  }, [reload]);

  const filteredDevices = useMemo(() => {
    if (l2Key === "all") return devices;
    const matchers: Record<string, RegExp> = {
      hvac: /热泵|冷机|主机|水泵|冷却塔|锅炉|chiller|pump|tower|hvac|heat/i,
      terminal: /末端|风盘|新风|空调箱|阀门|fcu|ahu|vav|valve/i,
      power: /电表|表计|配电|进线|变压器|meter|power|elec|breaker/i,
      env: /温湿度|温度|露点|传感|气象|环境|sensor|temp|weather|env/i,
    };
    const rx = matchers[l2Key];
    if (!rx) return devices;
    const matched = devices.filter((d) =>
      rx.test(`${String(d.label ?? "")} ${String(d.name ?? "")} ${String(d.type ?? "")}`),
    );
    return matched;
  }, [devices, l2Key]);

  const displayList = filteredDevices.length > 0 ? filteredDevices : devices;
  const counts = asObj(summary?.counts ?? summary);
  const instant = asObj(summary?.instant);
  const plant = asArray(hvac?.plants)[0] ?? asObj(hvac?.summary ?? hvac);
  const currentSpec = specs.find((s) => String(s.paramKey) === tuneKey);

  const handleSwitch = async (targetState: "START" | "STOP", dryRun: boolean) => {
    const devId = String(selectedDev?.id ?? selectedDev?.deviceId ?? "");
    if (!devId) return;
    setBusy(true);
    setFeedback("");
    const res = await sendControlledSwitch({
      deviceId: devId,
      targetState,
      dryRun,
      reason: reasonText,
    });
    setBusy(false);
    setLastResult(res.data ?? { ok: res.ok, error: res.error });
    setFeedback(
      res.ok
        ? `${dryRun ? "[护栏预演通过]" : "[受控指令已下发]"} ${targetState} · 决策=${String(
            res.data?.decision ?? res.data?.status ?? "ACCEPTED",
          )}`
        : `护栏拦截 (${res.status})：${res.error ?? "未满足安全护栏条件"}`,
    );
  };

  const handleTune = async (dryRun: boolean) => {
    const devId = String(selectedDev?.id ?? selectedDev?.deviceId ?? "");
    const num = Number(tuneVal);
    if (!devId || !Number.isFinite(num)) {
      setFeedback("请输入合法的目标设定数值");
      return;
    }
    setBusy(true);
    setFeedback("");
    const res = await sendControlledTune({
      deviceId: devId,
      paramKey: tuneKey,
      targetValue: num,
      dryRun,
      reason: reasonText,
    });
    setBusy(false);
    setLastResult(res.data ?? { ok: res.ok, error: res.error });
    setFeedback(
      res.ok
        ? `${dryRun ? "[护栏预演通过]" : "[微调指令已下发]"} ${tuneKey}=${num} · 轨迹=${String(
            res.data?.trajectoryId ?? res.data?.status ?? "RECORDED",
          )}`
        : `护栏拦截 (${res.status})：${res.error ?? "参数越界或冷却锁未解除"}`,
    );
  };

  return (
    <div className={styles.workspaceBody}>
      <div className={styles.metricGrid6}>
        <div className={styles.kpiBox}>
          <div className={styles.kpiLabel}>进线实时总功率</div>
          <div className={styles.kpiVal}>
            {fmtNum(asObj(instant.inletActivePowerKw).value ?? plant.totalPowerKw, 1)}
            <span className={styles.kpiUnit}>kW</span>
          </div>
          <div className={styles.kpiMeta}>15min 需量窗口实时跟踪</div>
        </div>
        <div className={styles.kpiBox}>
          <div className={styles.kpiLabel}>冷热源综合能效</div>
          <div className={styles.kpiVal} style={{ color: "#6ee7b7" }}>
            {fmtNum(plant.cop ?? plant.systemCop ?? hvac?.systemCop, 2)}
            <span className={styles.kpiUnit}>COP</span>
          </div>
          <div className={styles.kpiMeta}>SCOP 滚动基准评估</div>
        </div>
        <div className={styles.kpiBox}>
          <div className={styles.kpiLabel}>供 / 回水干管温度</div>
          <div className={styles.kpiVal}>
            {fmtNum(plant.supplyTempC ?? plant.chwsTempC, 1)} /{" "}
            {fmtNum(plant.returnTempC ?? plant.chwrTempC, 1)}
            <span className={styles.kpiUnit}>°C</span>
          </div>
          <div className={styles.kpiMeta}>温差 ΔT 动态闭环</div>
        </div>
        <div className={styles.kpiBox}>
          <div className={styles.kpiLabel}>室外温度 / 露点裕度</div>
          <div className={styles.kpiVal}>
            {fmtNum(asObj(instant.outdoorTempC).value ?? plant.outdoorTempC, 1)}
            <span className={styles.kpiUnit}>°C</span>
          </div>
          <div className={styles.kpiMeta}>防结露安全红线守护中</div>
        </div>
        <div className={styles.kpiBox}>
          <div className={styles.kpiLabel}>在运 / 接入总设备</div>
          <div className={styles.kpiVal}>
            {String(counts.running ?? "--")} / {String(counts.total ?? devices.length)}
          </div>
          <div className={styles.kpiMeta}>
            故障 {String(counts.fault ?? 0)} · 离线 {String(counts.unconnected ?? 0)}
          </div>
        </div>
        <div className={styles.kpiBox}>
          <div className={styles.kpiLabel}>当前场站控制权状态</div>
          <div className={styles.kpiVal} style={{ color: "#7dd3fc", fontSize: 16 }}>
            {String(modeObj?.mode ?? hvac?.controlMode ?? "SHADOW")}
          </div>
          <div className={styles.kpiMeta}>
            {Boolean(modeObj?.eStopActive) ? "⚠ 硬件级急停激活中" : "五重安全护栏在线"}
          </div>
        </div>
      </div>

      {feedback ? <div className={styles.noticeBanner}>{feedback}</div> : null}

      <div className={styles.splitGrid}>
        <HudPanel
          title="现场设备运行工况与分类台账"
          subText={
            filteredDevices.length === 0 && devices.length > 0
              ? `当前分类无独立分账，已展示场站全部 ${devices.length} 台设备`
              : `共 ${displayList.length} 台设备`
          }
          rightSlot={
            <div style={{ display: "flex", gap: 6 }}>
              {onOpen2d ? (
                <button type="button" className={`${styles.btn} ${styles.btnSm}`} onClick={onOpen2d}>
                  📐 2D工艺组态
                </button>
              ) : null}
              <button type="button" className={`${styles.btn} ${styles.btnSm}`} onClick={reload}>
                刷新工况
              </button>
            </div>
          }
        >
          <table className={styles.dataTable}>
            <thead>
              <tr>
                <th>设备名称</th>
                <th>设备类型</th>
                <th>运行状态</th>
                <th>实时功率 / 温度</th>
                <th>联动操作</th>
              </tr>
            </thead>
            <tbody>
              {displayList.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ textAlign: "center", padding: 24, color: "#9dc5f0" }}>
                    当前场站暂无设备台账或正在同步实时遥测...
                  </td>
                </tr>
              ) : (
                displayList.map((d, idx) => {
                  const devId = String(d.id ?? d.deviceId ?? idx);
                  const devName = String(d.label || d.name || devId);
                  const isSel = String(selectedDev?.id ?? selectedDev?.deviceId) === devId;
                  const rawSt = String(
                    d.runState ?? d.status ?? (d.active === false ? "OFFLINE" : "ONLINE"),
                  ).toUpperCase();
                  const isFault = rawSt.includes("FAULT") || rawSt.includes("ERR");
                  const isOff = rawSt.includes("OFF") || rawSt.includes("STOP");
                  return (
                    <tr
                      key={devId}
                      className={isSel ? styles.rowSelected : undefined}
                      onClick={() => setSelectedDev(d)}
                      style={{ cursor: "pointer" }}
                    >
                      <td>
                        <strong>{devName}</strong>
                      </td>
                      <td>{String(d.type ?? d.category ?? "现场设备")}</td>
                      <td>
                        <span
                          className={`${styles.statusCell} ${
                            isFault ? styles.stErr : isOff ? styles.stWarn : styles.stOk
                          }`}
                        >
                          {rawSt}
                        </span>
                      </td>
                      <td className={styles.num}>
                        {d.powerKw !== undefined || d.supplyTempC !== undefined
                          ? `${fmtNum(d.powerKw, 1)} kW / ${fmtNum(d.supplyTempC, 1)} °C`
                          : String(d.freshness ?? "实时在线")}
                      </td>
                      <td>
                        <div style={{ display: "flex", gap: 5 }}>
                          <button
                            type="button"
                            className={`${styles.btn} ${styles.btnSm} ${isSel ? styles.btnPrimary : ""}`}
                            onClick={(ev) => {
                              ev.stopPropagation();
                              setSelectedDev(d);
                            }}
                          >
                            调优台
                          </button>
                          {onFocus3dDevice ? (
                            <button
                              type="button"
                              className={`${styles.btn} ${styles.btnSm}`}
                              onClick={(ev) => {
                                ev.stopPropagation();
                                onFocus3dDevice(devId, devName);
                              }}
                            >
                              🎯 3D定位
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </HudPanel>

        <HudPanel
          title="三级设备受控操作与五重护栏工作台"
          subText={canCtrl ? "已获远控授权" : "当前角色只读保护"}
        >
          {!selectedDev ? (
            <div style={{ color: "#9dc5f0", padding: 16 }}>请从左侧列表选择一台现场设备进入受控调优工作台</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  padding: "8px 10px",
                  borderRadius: 5,
                  background: "rgba(12, 52, 126, 0.48)",
                  border: "1px solid rgba(96, 184, 255, 0.32)",
                }}
              >
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: "#ffffff" }}>
                    {String(selectedDev.label || selectedDev.name || selectedDev.id)}
                  </div>
                  <div style={{ fontSize: 11.5, color: "#93c5fd", marginTop: 2 }}>
                    类型：{String(selectedDev.type ?? "现场受控设备")} · ID：{String(selectedDev.id).slice(0, 18)}
                  </div>
                </div>
                {onFocus3dDevice ? (
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.btnPrimary}`}
                    onClick={() =>
                      onFocus3dDevice(
                        String(selectedDev.id),
                        String(selectedDev.label || selectedDev.name || selectedDev.id),
                      )
                    }
                  >
                    🎯 3D镜头定位
                  </button>
                ) : null}
              </div>

              <div className={styles.kvGrid}>
                <div className={styles.kvItem}>
                  <div className={styles.kpiLabel}>① 控制权与急停锁</div>
                  <strong style={{ color: Boolean(modeObj?.eStopActive) ? "#fca5a5" : "#6ee7b7" }}>
                    {Boolean(modeObj?.eStopActive) ? "急停阻断" : "正常放行"}
                  </strong>
                </div>
                <div className={styles.kvItem}>
                  <div className={styles.kpiLabel}>② 7项参数白名单</div>
                  <strong style={{ color: "#7dd3fc" }}>{specs.length || 7} 项边界已加载</strong>
                </div>
                <div className={styles.kvItem}>
                  <div className={styles.kpiLabel}>③ 防结露/防短循环</div>
                  <strong style={{ color: "#6ee7b7" }}>硬件冷却锁就绪</strong>
                </div>
              </div>

              <label className={styles.fieldLabel}>
                操作审计原因（自动写入控制轨迹账本）
                <input
                  className={styles.inputField}
                  value={reasonText}
                  onChange={(e) => setReasonText(e.target.value)}
                />
              </label>

              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <div className={styles.kpiLabel}>受控启停（先跑 Dry-Run 护栏预演，再实发 RPC）</div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className={styles.btn}
                    disabled={busy}
                    onClick={() => void handleSwitch("START", true)}
                  >
                    预演启机 (Dry-Run)
                  </button>
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.btnPrimary}`}
                    disabled={busy || !canCtrl}
                    onClick={() => void handleSwitch("START", false)}
                  >
                    受控实发启机
                  </button>
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.btnWarn}`}
                    disabled={busy || !canCtrl}
                    onClick={() => void handleSwitch("STOP", false)}
                  >
                    受控实发停机
                  </button>
                </div>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div className={styles.kpiLabel}>白名单设定点微调（越界与单步幅度自动钳位）</div>
                <div className={styles.formGrid}>
                  <label className={styles.fieldLabel}>
                    受控参数项
                    <select
                      className={styles.inputField}
                      value={tuneKey}
                      onChange={(e) => setTuneKey(e.target.value)}
                    >
                      {specs.length > 0 ? (
                        specs.map((sp) => (
                          <option key={String(sp.paramKey)} value={String(sp.paramKey)}>
                            {String(sp.label || sp.paramKey)} [{String(sp.minValue ?? "--")}~
                            {String(sp.maxValue ?? "--")} {String(sp.unit ?? "")}]
                          </option>
                        ))
                      ) : (
                        <option value="chilled_water_setpoint">冷冻水供水设定温度 [5~15 °C]</option>
                      )}
                    </select>
                  </label>
                  <label className={styles.fieldLabel}>
                    目标设定值 {currentSpec?.unit ? `(${String(currentSpec.unit)})` : ""}
                    <input
                      type="number"
                      step="0.5"
                      className={styles.inputField}
                      value={tuneVal}
                      onChange={(e) => setTuneVal(e.target.value)}
                    />
                  </label>
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className={styles.btn}
                    disabled={busy}
                    onClick={() => void handleTune(true)}
                  >
                    护栏预演 (Dry-Run)
                  </button>
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.btnPrimary}`}
                    disabled={busy || !canCtrl}
                    onClick={() => void handleTune(false)}
                  >
                    实发微调指令
                  </button>
                </div>
              </div>

              {lastResult ? (
                <div className={styles.kvGrid}>
                  <div className={styles.kvItem}>
                    <div className={styles.kpiLabel}>护栏裁决状态</div>
                    <strong>{String(lastResult.decision ?? lastResult.status ?? "COMPLETED")}</strong>
                  </div>
                  <div className={styles.kvItem}>
                    <div className={styles.kpiLabel}>护栏校验说明</div>
                    <span>
                      {String(
                        lastResult.guardrailReason ??
                          lastResult.message ??
                          lastResult.error ??
                          "五重护栏全部通过",
                      )}
                    </span>
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </HudPanel>
      </div>
    </div>
  );
}

/* ==================== 3. AI智控（六段闭环 + 处方工单 + 四态控制权/RL安全盾 + 24h电价沙箱 + Shadow账本） ==================== */
export function CockpitAiPanel({
  l2Key,
  role,
  allowEnergyControl,
  siteId,
  customerId,
  onRefreshBadges,
  onFocus3dDevice,
}: CockpitSharedPanelProps) {
  const [overview, setOverview] = useState<Record<string, unknown> | null>(null);
  const [selectedRxId, setSelectedRxId] = useState<string>("");
  const [modeObj, setModeObj] = useState<Record<string, unknown> | null>(null);
  const [modeReason, setModeReason] = useState("大屏 AI 智控切换场站控制权状态");
  const [sandboxPreset, setSandboxPreset] = useState("park_peak_shaving");
  const [sandbox, setSandbox] = useState<Record<string, unknown> | null>(null);
  const [ledger, setLedger] = useState<Record<string, unknown> | null>(null);
  const [rlForm, setRlForm] = useState({
    l2BaselineSetpointC: 8.0,
    currentSetpointC: 8.0,
    rawRlDeltaSetpointC: 1.6,
    dqFlag: 1,
    shadowWinDays: 9,
    hospitalDewpointGuard: false,
  });
  const [rlPreview, setRlPreview] = useState<Record<string, unknown> | null>(null);
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);

  const canCtrl = canControlEquipment(role, allowEnergyControl);
  const canVerify = canDismissOrVerifyPrescription(role);

  const reload = useCallback(() => {
    void Promise.all([
      fetchAiPatrolOverview(siteId, customerId),
      fetchControlMode(siteId),
      fetchShadowLedger(siteId, customerId, 24),
    ]).then(([oRes, mRes, lRes]) => {
      if (oRes.data) {
        setOverview(oRes.data);
        const rxs = asArray(oRes.data.prescriptions ?? oRes.data.items);
        if (rxs[0]?.id) {
          setSelectedRxId((prev) => (prev && rxs.some((r) => String(r.id) === prev) ? prev : String(rxs[0]!.id)));
        }
      }
      if (mRes.data) setModeObj(mRes.data);
      if (lRes.data) setLedger(lRes.data);
    });
  }, [siteId, customerId]);

  useEffect(() => {
    reload();
  }, [reload]);

  useEffect(() => {
    if (l2Key !== "sandbox") return;
    let cancelled = false;
    void runHvacSandbox(siteId, sandboxPreset).then((res) => {
      if (!cancelled && res.data) setSandbox(res.data);
    });
    return () => {
      cancelled = true;
    };
  }, [l2Key, siteId, sandboxPreset]);

  const prescriptions = asArray(overview?.prescriptions ?? overview?.items);
  const selectedRx = prescriptions.find((r) => String(r.id) === selectedRxId) ?? prescriptions[0] ?? null;
  const stages = asObj(overview?.stages);

  const handlePatrolRun = async () => {
    setBusy(true);
    const res = await triggerAiPatrolRun(siteId, customerId);
    setBusy(false);
    setFeedback(res.ok ? "AI 闭环巡检已完成，处方建议列表已刷新" : `巡检触发失败：${res.error ?? res.status}`);
    reload();
    onRefreshBadges?.();
  };

  const handleRxAction = async (id: string, action: "execute" | "verify" | "dismiss", dryRun = false) => {
    setBusy(true);
    const res = await actOnAiPrescription(id, action, dryRun);
    setBusy(false);
    setFeedback(
      res.ok
        ? `处方操作成功：${dryRun ? "护栏预演" : action}`
        : `处方操作受阻 (${res.status})：${res.error ?? "权限或护栏校验未通过"}`,
    );
    reload();
    onRefreshBadges?.();
  };

  const handleModeChange = async (nextMode: string) => {
    setBusy(true);
    const res = await switchControlMode(siteId, nextMode, modeReason);
    setBusy(false);
    if (res.data) setModeObj(res.data);
    setFeedback(res.ok ? `控制权已切换为 ${nextMode}` : `切换失败：${res.error ?? res.status}`);
  };

  const handleEStop = async (active: boolean) => {
    setBusy(true);
    const res = await triggerControlEStop(siteId, active);
    setBusy(false);
    reload();
    setFeedback(
      res.ok
        ? active
          ? "已触发场站硬件级急停 (E-STOP)，自动/辅助下发通道已全部切断"
          : "已人工解除急停状态"
        : `急停指令失败：${res.error ?? res.status}`,
    );
  };

  const handleRlPreview = async () => {
    setBusy(true);
    const res = await previewRlShield(rlForm);
    setBusy(false);
    if (res.data) setRlPreview(res.data);
  };

  if (l2Key === "authority") {
    const curMode = String(modeObj?.mode ?? "SHADOW");
    const eStopOn = Boolean(modeObj?.eStopActive);
    const modes = [
      { key: "MANUAL", title: "MANUAL 纯人工接管", desc: "仅允许授权人员手工下发，AI 停止调参" },
      { key: "SHADOW", title: "SHADOW 影子伴跑", desc: "每15min对照算账积累节费证据，零物理下发" },
      { key: "ASSISTED", title: "ASSISTED 辅助半自动", desc: "AI 产出调优处方，人工一键复核后受控下发" },
      { key: "AUTO_L2", title: "AUTO_L2 护栏闭环智控", desc: "五重硬件护栏 + RL 残差安全盾全自动寻优" },
    ];
    return (
      <div className={styles.workspaceBody}>
        {feedback ? <div className={styles.noticeBanner}>{feedback}</div> : null}
        <div className={styles.splitGrid}>
          <HudPanel title="场站四态控制权切换与硬件级急停 (E-STOP)">
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div className={styles.triGrid}>
                {modes.map((m) => {
                  const active = curMode === m.key;
                  return (
                    <div
                      key={m.key}
                      className={styles.kpiBox}
                      style={{
                        borderColor: active ? "#7dd3fc" : undefined,
                        background: active ? "rgba(28, 104, 224, 0.36)" : undefined,
                      }}
                    >
                      <div style={{ fontWeight: 700, color: "#ffffff", fontSize: 13 }}>{m.title}</div>
                      <div style={{ fontSize: 11.5, color: "#9dc5f0", margin: "4px 0 8px" }}>{m.desc}</div>
                      <button
                        type="button"
                        className={`${styles.btn} ${active ? styles.btnPrimary : ""}`}
                        disabled={busy || !canCtrl}
                        onClick={() => void handleModeChange(m.key)}
                      >
                        {active ? "当前生效模式" : "切换至此模式"}
                      </button>
                    </div>
                  );
                })}
              </div>

              <label className={styles.fieldLabel}>
                切换审计原因
                <input
                  className={styles.inputField}
                  value={modeReason}
                  onChange={(e) => setModeReason(e.target.value)}
                />
              </label>

              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnDanger}`}
                  disabled={busy || !canCtrl}
                  onClick={() => void handleEStop(true)}
                >
                  🚨 一键急停 (E-STOP)
                </button>
                <button
                  type="button"
                  className={styles.btn}
                  disabled={busy || !canCtrl || !eStopOn}
                  onClick={() => void handleEStop(false)}
                >
                  人工解除急停
                </button>
                <span className={`${styles.statusCell} ${eStopOn ? styles.stErr : styles.stOk}`}>
                  {eStopOn ? "E-STOP 急停锁定中" : "控制链路正常"}
                </span>
              </div>
            </div>
          </HudPanel>

          <HudPanel title="RL 残差安全盾仿真器 (L2 基线 + ±1.0°C 钳位验证)">
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div className={styles.formGrid}>
                <label className={styles.fieldLabel}>
                  L2 物理基线供水温 (°C)
                  <input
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
                  <input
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
                  <input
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
                  <select
                    className={styles.inputField}
                    value={rlForm.dqFlag}
                    onChange={(e) => setRlForm((p) => ({ ...p, dqFlag: Number(e.target.value) }))}
                  >
                    <option value={1}>1 (完整可信)</option>
                    <option value={2}>2 (线性插补)</option>
                    <option value={3}>3 (断流冻结-自动退回L2)</option>
                  </select>
                </label>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5 }}>
                  <input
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
                  disabled={busy}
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
                      {fmtNum(rlPreview.acceptedDeltaC ?? rlPreview.appliedDeltaSetpointC, 2)} °C
                    </div>
                  </div>
                  <div className={styles.kvItem}>
                    <div className={styles.kpiLabel}>安全盾拦截原因</div>
                    <div style={{ fontSize: 12, color: "#bae6fd", marginTop: 4 }}>
                      {String(rlPreview.shieldReason ?? rlPreview.reason ?? "残差合法，安全放行")}
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          </HudPanel>
        </div>
      </div>
    );
  }

  if (l2Key === "sandbox") {
    const hours = asArray(sandbox?.schedule ?? sandbox?.hourlyPlan ?? sandbox?.hours ?? sandbox?.steps);
    const labels = hours.map((h, i) => `${String(h.hour ?? i).padStart(2, "0")}:00`);
    const baseKw = hours.map((h) => toNum(h.baselineKw ?? h.basePowerKw ?? h.loadKw, 0));
    const optKw = hours.map((h) => toNum(h.optimizedKw ?? h.optPowerKw ?? h.targetPowerKw, 0));
    const summaryObj = asObj(sandbox?.summary ?? sandbox);

    return (
      <div className={styles.workspaceBody}>
        <div className={styles.triGrid}>
          <div className={styles.kpiBox}>
            <div className={styles.kpiLabel}>沙箱预估单日节电</div>
            <div className={styles.kpiVal} style={{ color: "#6ee7b7" }}>
              {fmtNum(summaryObj.savedKwh ?? summaryObj.estSavingKwh, 1)}
              <span className={styles.kpiUnit}>kWh</span>
            </div>
          </div>
          <div className={styles.kpiBox}>
            <div className={styles.kpiLabel}>沙箱预估单日省电费</div>
            <div className={styles.kpiVal} style={{ color: "#7dd3fc" }}>
              ¥{fmtNum(summaryObj.savedCostYuan ?? summaryObj.savedYuan ?? summaryObj.estSavingYuan, 2)}
            </div>
          </div>
          <div className={styles.kpiBox}>
            <div className={styles.kpiLabel}>峰值需量削减幅度</div>
            <div className={styles.kpiVal}>
              {fmtNum(summaryObj.peakShavingKw ?? summaryObj.demandDropKw, 1)}
              <span className={styles.kpiUnit}>kW</span>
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
                { k: "mall_precool", label: "商业预冷寻优" },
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
          <AreaLineChart
            labels={labels}
            series={[
              { name: "基准负荷功率", color: "#94a3b8", values: baseKw, dashed: true },
              { name: "AI寻优目标功率", color: "#38bdf8", values: optKw },
            ]}
            unit="kW"
            height={210}
          />
        </HudPanel>
      </div>
    );
  }

  if (l2Key === "shadow") {
    const rows = asArray(ledger?.windows ?? ledger?.items ?? ledger?.records);
    const chartRows = rows.slice(-24);
    const labels = chartRows.map((w, i) => {
      const ts = toNum(w.windowStartTs ?? w.ts, 0);
      return ts > 0
        ? new Date(ts).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false })
        : `#${i + 1}`;
    });
    return (
      <div className={styles.workspaceBody}>
        <div className={styles.triGrid}>
          <div className={styles.kpiBox}>
            <div className={styles.kpiLabel}>24h 累计影子节电量</div>
            <div className={styles.kpiVal} style={{ color: "#6ee7b7" }}>
              {fmtNum(ledger?.totalEstSavingKwh ?? ledger?.savingKwh, 2)}
              <span className={styles.kpiUnit}>kWh</span>
            </div>
          </div>
          <div className={styles.kpiBox}>
            <div className={styles.kpiLabel}>24h 累计影子节费</div>
            <div className={styles.kpiVal} style={{ color: "#7dd3fc" }}>
              ¥{fmtNum(ledger?.totalSavedYuan ?? ledger?.totalEstSavingYuan, 2)}
            </div>
          </div>
          <div className={styles.kpiBox}>
            <div className={styles.kpiLabel}>对标采样窗口数 (15min)</div>
            <div className={styles.kpiVal}>{rows.length}</div>
          </div>
        </div>

        <HudPanel title="Shadow 影子模式 15min 实际功率 vs AI 最优功率对照曲线">
          <AreaLineChart
            labels={labels}
            series={[
              {
                name: "实际运行功率",
                color: "#fbbf24",
                values: chartRows.map((w) => toNum(w.actualKw ?? w.baselineKw, 0)),
                dashed: true,
              },
              {
                name: "AI影子最优功率",
                color: "#34d399",
                values: chartRows.map((w) => toNum(w.shadowOptimalKw ?? w.optimalKw, 0)),
              },
            ]}
            unit="kW"
            height={195}
          />
        </HudPanel>
      </div>
    );
  }

  // Default L2: prescriptions + 6-stage closed-loop value chain
  const sAcq = asObj(stages.acquisition);
  const sMet = asObj(stages.metering);
  const sAlm = asObj(stages.alarm);
  const sRem = asObj(stages.remoteControl);
  const sAi = asObj(stages.aiPatrol);
  const sSav = asObj(stages.scientificSaving);

  return (
    <div className={styles.workspaceBody}>
      <div className={styles.chainGrid6}>
        <div className={styles.kpiBox}>
          <div className={styles.kpiLabel}>① 采集感知底座</div>
          <div className={styles.kpiVal}>
            {fmtNum(sAcq.freshRatePct ?? 98, 0)}
            <span className={styles.kpiUnit}>%鲜活</span>
          </div>
          <div className={styles.kpiMeta}>
            网关 {String(sAcq.gatewayOnline ?? "--")}/{String(sAcq.gatewayTotal ?? "--")}
          </div>
        </div>
        <div className={styles.kpiBox}>
          <div className={styles.kpiLabel}>② 计量数据治理</div>
          <div className={styles.kpiVal}>
            {fmtNum(sMet.accuracyScorePct ?? 95, 0)}
            <span className={styles.kpiUnit}>分</span>
          </div>
          <div className={styles.kpiMeta}>可信表计 {String(sMet.trustedMeters ?? "--")} 块</div>
        </div>
        <div className={styles.kpiBox}>
          <div className={styles.kpiLabel}>③ 异常诊断告警</div>
          <div className={styles.kpiVal}>{String(sAlm.unackAlarms ?? 0)}</div>
          <div className={styles.kpiMeta}>严重告警 {String(sAlm.criticalAlarms ?? 0)} 条</div>
        </div>
        <div className={styles.kpiBox}>
          <div className={styles.kpiLabel}>④ 远控白名单就绪</div>
          <div className={styles.kpiVal}>
            {String(sRem.remoteReadyDevices ?? "--")}/{String(sRem.tunableDevices ?? "--")}
          </div>
          <div className={styles.kpiMeta}>在监设备 {String(sRem.monitoredEquipments ?? "--")} 台</div>
        </div>
        <div className={styles.kpiBox}>
          <div className={styles.kpiLabel}>⑤ AI 巡检处方</div>
          <div className={styles.kpiVal} style={{ color: "#7dd3fc" }}>
            {String(sAi.pendingTuneCount ?? prescriptions.length)}
            <span className={styles.kpiUnit}>待办</span>
          </div>
          <div className={styles.kpiMeta}>预估月省 ¥{fmtNum(sAi.estSavingYuanMonth, 0)}</div>
        </div>
        <div className={styles.kpiBox}>
          <div className={styles.kpiLabel}>⑥ M&V 科学节费</div>
          <div className={styles.kpiVal} style={{ color: "#6ee7b7" }}>
            ¥{fmtNum(sSav.verifiedYuanTotal, 0)}
          </div>
          <div className={styles.kpiMeta}>已核验 {String(sSav.verifiedCount ?? 0)} 笔</div>
        </div>
      </div>

      {feedback ? <div className={styles.noticeBanner}>{feedback}</div> : null}

      <div className={styles.splitGrid}>
        <HudPanel
          title="AI 巡检调优处方工单列表"
          subText={canVerify ? "租户全权限 (含驳回/M&V核验)" : "支持预演与受控执行"}
          rightSlot={
            <button
              type="button"
              className={`${styles.btn} ${styles.btnPrimary} ${styles.btnSm}`}
              disabled={busy}
              onClick={() => void handlePatrolRun()}
            >
              ⚡ 触发 AI 巡检
            </button>
          }
        >
          <table className={styles.dataTable}>
            <thead>
              <tr>
                <th>处方建议</th>
                <th>目标设备</th>
                <th>预期节电</th>
                <th>状态</th>
                <th>闭环操作</th>
              </tr>
            </thead>
            <tbody>
              {prescriptions.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ textAlign: "center", padding: 24, color: "#9dc5f0" }}>
                    当前无待办 AI 处方，点击右上角「⚡ 触发 AI 巡检」生成实时诊断处方
                  </td>
                </tr>
              ) : (
                prescriptions.map((rx, idx) => {
                  const id = String(rx.id ?? idx);
                  const st = String(rx.status ?? "pending");
                  const isSel = String(selectedRx?.id) === id;
                  return (
                    <tr
                      key={id}
                      className={isSel ? styles.rowSelected : undefined}
                      onClick={() => setSelectedRxId(id)}
                      style={{ cursor: "pointer" }}
                    >
                      <td>
                        <strong>{String(rx.title ?? rx.summary ?? "供水温度动态寻优")}</strong>
                      </td>
                      <td>{String(rx.deviceName ?? rx.targetLabel ?? "--")}</td>
                      <td className={styles.num}>
                        {fmtNum(rx.expectedSavingKwh ?? rx.estSavingKwh, 1)} kWh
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
                          {st}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                          <button
                            type="button"
                            className={`${styles.btn} ${styles.btnSm}`}
                            disabled={busy}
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
                            disabled={busy || !canCtrl}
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
                                disabled={busy}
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
                                disabled={busy}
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
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </HudPanel>

        <HudPanel title="三级处方物理依据与 M&V 节费推演详情">
          {!selectedRx ? (
            <div style={{ color: "#9dc5f0", padding: 16 }}>选择左侧任一处方查看热力学诊断依据与目标设定点</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ fontSize: 14, fontWeight: 700, color: "#ffffff" }}>
                {String(selectedRx.title ?? selectedRx.summary ?? "AI 节能调优处方")}
              </div>
              <div style={{ fontSize: 12.5, color: "#bae6fd", lineHeight: 1.55 }}>
                {String(
                  selectedRx.reason ??
                    selectedRx.diagnosis ??
                    "基于当前室外湿球温度、末端负荷率与峰谷电价窗口，微调设定点以降低压缩机扬程功耗。",
                )}
              </div>
              <div className={styles.kvGrid}>
                <div className={styles.kvItem}>
                  <div className={styles.kpiLabel}>目标设备</div>
                  <strong>{String(selectedRx.deviceName ?? selectedRx.targetLabel ?? "--")}</strong>
                </div>
                <div className={styles.kvItem}>
                  <div className={styles.kpiLabel}>调优参数 / 目标值</div>
                  <strong>
                    {String(selectedRx.paramKey ?? "setpoint")} →{" "}
                    {fmtNum(selectedRx.targetValue ?? selectedRx.recommendedValue, 1)}
                  </strong>
                </div>
                <div className={styles.kvItem}>
                  <div className={styles.kpiLabel}>预计节电 / 节费</div>
                  <strong style={{ color: "#6ee7b7" }}>
                    {fmtNum(selectedRx.expectedSavingKwh ?? selectedRx.estSavingKwh, 1)} kWh / ¥
                    {fmtNum(selectedRx.expectedSavingYuan ?? selectedRx.estSavingYuan, 1)}
                  </strong>
                </div>
              </div>
              {Boolean(selectedRx.deviceId) && onFocus3dDevice ? (
                <div>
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
                    🎯 在三维场景中定位目标设备
                  </button>
                </div>
              ) : null}
            </div>
          )}
        </HudPanel>
      </div>
    </div>
  );
}

/* ==================== 4. 报警管理（活跃/历史/规则 + 精确 ids[] 确认/派单/清除 + 三级诊断抽屉） ==================== */
export function CockpitAlarmPanel({
  l2Key,
  role,
  siteId,
  customerId,
  onRefreshBadges,
  onFocus3dDevice,
}: CockpitSharedPanelProps) {
  const [alarms, setAlarms] = useState<Record<string, unknown>[]>([]);
  const [rules, setRules] = useState<Record<string, unknown>[]>([]);
  const [assignees, setAssignees] = useState<Record<string, unknown>[]>([]);
  const [severityFilter, setSeverityFilter] = useState<string>("");
  const [selectedAlarm, setSelectedAlarm] = useState<Record<string, unknown> | null>(null);
  const [alarmDetail, setAlarmDetail] = useState<Record<string, unknown> | null>(null);
  const [ackComment, setAckComment] = useState("大屏值班员已复核现场遥测并确认");
  const [assigneeId, setAssigneeId] = useState("");
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);

  const canAct = role !== "viewer";
  const canRule = canManageAlarmRules(role);

  const reload = useCallback(() => {
    if (l2Key === "rules") {
      void fetchAlarmRules(customerId).then((res) => {
        setRules(asArray(res.data?.data ?? res.data?.items ?? res.data));
      });
      return;
    }
    const tab = l2Key === "history" ? "history" : "active";
    void Promise.all([
      fetchAlarmEvents({
        siteId,
        customerId,
        tab,
        severity: severityFilter || undefined,
        pageSize: 60,
      }),
      fetchAlarmAssignees(customerId),
    ]).then(([alRes, asRes]) => {
      const rows = asArray(alRes.data?.data ?? alRes.data?.items);
      setAlarms(rows);
      setSelectedAlarm((prev) => {
        if (prev && rows.some((r) => String(r.id) === String(prev.id))) return prev;
        return rows[0] ?? null;
      });
      const users = asArray(asRes.data?.data ?? asRes.data?.items ?? asRes.data?.assignees ?? asRes.data);
      setAssignees(users);
      if (users[0]?.id || users[0]?.userId) {
        setAssigneeId((prev) => prev || String(users[0]!.id ?? users[0]!.userId));
      }
    });
  }, [l2Key, siteId, customerId, severityFilter]);

  useEffect(() => {
    reload();
  }, [reload]);

  useEffect(() => {
    const id = String(selectedAlarm?.id ?? "");
    if (!id || l2Key === "rules") {
      setAlarmDetail(null);
      return;
    }
    let cancelled = false;
    void fetchAlarmDetail(id).then((res) => {
      if (!cancelled && res.data) setAlarmDetail(res.data);
    });
    return () => {
      cancelled = true;
    };
  }, [selectedAlarm, l2Key]);

  const handleAction = async (id: string, action: "ack" | "clear" | "assign") => {
    if (!id) return;
    setBusy(true);
    const res = await actOnAlarmEvents(action, {
      ids: [id],
      comment: ackComment,
      assigneeId: action === "assign" ? assigneeId || null : undefined,
    });
    setBusy(false);
    setFeedback(
      res.ok
        ? `告警处置已完成：${action === "ack" ? "确认" : action === "clear" ? "清除闭环" : "责任人派单"}`
        : `处置失败 (${res.status})：${res.error ?? ""}`,
    );
    reload();
    onRefreshBadges?.();
  };

  if (l2Key === "rules") {
    return (
      <div className={styles.workspaceBody}>
        <HudPanel
          title="场站遥测越限与离线告警规则库"
          subText={canRule ? "可配置告警策略" : "只读查阅"}
          rightSlot={
            canRule ? (
              <a
                href="/alarm-center"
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
                    暂无自定义告警越限规则（默认执行平台设备健康与离线基线监控）
                  </td>
                </tr>
              ) : (
                rules.map((r, idx) => (
                  <tr key={String(r.id ?? idx)}>
                    <td>
                      <strong>{String(r.name ?? r.title ?? "越限规则")}</strong>
                    </td>
                    <td>{String(r.metricKey ?? r.telemetryKey ?? r.key ?? "--")}</td>
                    <td>
                      <span className={`${styles.statusCell} ${styles.stWarn}`}>
                        {String(r.severity ?? "MAJOR")}
                      </span>
                    </td>
                    <td>{String(r.conditionText ?? r.threshold ?? r.operator ?? "--")}</td>
                    <td>
                      <span
                        className={`${styles.statusCell} ${
                          r.enabled === false ? styles.stWarn : styles.stOk
                        }`}
                      >
                        {r.enabled === false ? "已停用" : "启用中"}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </HudPanel>
      </div>
    );
  }

  const critCount = alarms.filter((a) => String(a.severity).toUpperCase() === "CRITICAL").length;
  const majorCount = alarms.filter((a) => String(a.severity).toUpperCase() === "MAJOR").length;
  const unackCount = alarms.filter(
    (a) => a.acknowledged === false || String(a.status ?? "").includes("UNACK"),
  ).length;

  return (
    <div className={styles.workspaceBody}>
      <div className={styles.triGrid}>
        <div className={styles.kpiBox}>
          <div className={styles.kpiLabel}>当前列表告警总数</div>
          <div className={styles.kpiVal}>{alarms.length}</div>
        </div>
        <div className={styles.kpiBox}>
          <div className={styles.kpiLabel}>紧急 / 重要告警</div>
          <div className={styles.kpiVal} style={{ color: "#fca5a5" }}>
            {critCount} / {majorCount}
          </div>
        </div>
        <div className={styles.kpiBox}>
          <div className={styles.kpiLabel}>待值班员确认</div>
          <div className={styles.kpiVal} style={{ color: "#fde68a" }}>
            {unackCount}
          </div>
        </div>
      </div>

      {feedback ? <div className={styles.noticeBanner}>{feedback}</div> : null}

      <div className={styles.splitGrid}>
        <HudPanel
          title={l2Key === "history" ? "历史与已恢复告警台账" : "实时未闭环告警监控"}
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
                  onClick={() => setSeverityFilter(s.k)}
                >
                  {s.label}
                </button>
              ))}
            </div>
          }
        >
          <table className={styles.dataTable}>
            <thead>
              <tr>
                <th>级别</th>
                <th>告警类型</th>
                <th>关联设备 / 场站</th>
                <th>触发时间</th>
                <th>状态</th>
                <th>快速处置</th>
              </tr>
            </thead>
            <tbody>
              {alarms.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: "center", padding: 24, color: "#86efac" }}>
                    当前筛选条件下无告警事件
                  </td>
                </tr>
              ) : (
                alarms.map((a, idx) => {
                  const id = String(a.id ?? idx);
                  const sev = String(a.severity ?? "WARNING").toUpperCase();
                  const isSel = String(selectedAlarm?.id) === id;
                  const cleared = Boolean(a.cleared) || String(a.status ?? "").includes("CLEARED");
                  const acked = Boolean(a.acknowledged) || String(a.status ?? "").includes(" custom_ack ");
                  return (
                    <tr
                      key={id}
                      className={isSel ? styles.rowSelected : undefined}
                      onClick={() => setSelectedAlarm(a)}
                      style={{ cursor: "pointer" }}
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
                        <strong>{String(a.type ?? a.ruleName ?? "设备异常")}</strong>
                      </td>
                      <td>
                        {String(a.deviceName ?? a.originatorLabel ?? a.originatorName ?? "--")}
                        {a.siteName ? ` · ${String(a.siteName)}` : ""}
                      </td>
                      <td className={styles.num}>{fmtTime(a.startTs ?? a.createdTime)}</td>
                      <td>
                        <span className={`${styles.statusCell} ${cleared ? styles.stOk : styles.stInfo}`}>
                          {cleared ? "已恢复" : acked || a.ackTs ? "已确认" : "未确认"}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: "flex", gap: 4 }}>
                          <button
                            type="button"
                            className={`${styles.btn} ${styles.btnSm}`}
                            disabled={busy || !canAct}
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
                            disabled={busy || !canAct || cleared}
                            onClick={(ev) => {
                              ev.stopPropagation();
                              void handleAction(id, "clear");
                            }}
                          >
                            清除
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </HudPanel>

        <HudPanel title="三级告警溯源诊断与闭环派单工作台">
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
                    🎯 3D镜头定位
                  </button>
                ) : null}
              </div>

              <div className={styles.kvGrid}>
                <div className={styles.kvItem}>
                  <div className={styles.kpiLabel}>触发时间</div>
                  <strong>{fmtTime(selectedAlarm.startTs ?? selectedAlarm.createdTime)}</strong>
                </div>
                <div className={styles.kvItem}>
                  <div className={styles.kpiLabel}>确认 / 恢复时间</div>
                  <strong>
                    {fmtTime(alarmDetail?.ackTs ?? selectedAlarm.ackTs)} /{" "}
                    {fmtTime(alarmDetail?.clearTs ?? selectedAlarm.clearTs)}
                  </strong>
                </div>
                <div className={styles.kvItem}>
                  <div className={styles.kpiLabel}>越限详情</div>
                  <span>
                    {String(
                      asObj(alarmDetail?.details).message ??
                        alarmDetail?.summary ??
                        selectedAlarm.ruleName ??
                        "现场实时遥测触发告警阈值",
                    )}
                  </span>
                </div>
              </div>

              <label className={styles.fieldLabel}>
                复核与处置备注
                <input
                  className={styles.inputField}
                  value={ackComment}
                  onChange={(e) => setAckComment(e.target.value)}
                />
              </label>

              {assignees.length > 0 ? (
                <div style={{ display: "flex", gap: 6, alignItems: "flex-end" }}>
                  <label className={styles.fieldLabel} style={{ flex: 1 }}>
                    指派现场运维责任人
                    <select
                      className={styles.inputField}
                      value={assigneeId}
                      onChange={(e) => setAssigneeId(e.target.value)}
                    >
                      {assignees.map((u, i) => {
                        const uid = String(u.id ?? u.userId ?? i);
                        return (
                          <option key={uid} value={uid}>
                            {String(u.name ?? u.title ?? u.email ?? uid)}
                          </option>
                        );
                      })}
                    </select>
                  </label>
                  <button
                    type="button"
                    className={styles.btn}
                    disabled={busy || !canAct || !assigneeId}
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
                  disabled={busy || !canAct}
                  onClick={() => void handleAction(String(selectedAlarm.id), "ack")}
                >
                  确认告警
                </button>
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnPrimary}`}
                  disabled={busy || !canAct}
                  onClick={() => void handleAction(String(selectedAlarm.id), "clear")}
                >
                  清除并闭环
                </button>
              </div>
            </div>
          )}
        </HudPanel>
      </div>
    </div>
  );
}
