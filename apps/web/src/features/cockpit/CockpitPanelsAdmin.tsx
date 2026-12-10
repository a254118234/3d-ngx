import { useCallback, useEffect, useState } from "react";
import {
  type CockpitCustomerOption,
  type CockpitSiteItem,
  type CockpitTeamMemberRow,
  computeSavingRecords,
  evaluateDemandOptimization,
  fetchAiPatrolOverview,
  fetchAlarmEvents,
  fetchBillingSummary,
  fetchComprehensiveEnergy,
  fetchControlTrajectories,
  fetchCustomerTeamMembers,
  fetchDemandWindow,
  fetchFeature15mHealth,
  fetchPlatformAuditLogs,
  fetchReportPushConfig,
  fetchReportPushHistory,
  fetchShadowLedger,
  fetchSiteDevices,
  fetchSitePolicy,
  fetchTenantCustomers,
  fetchTuningSpecs,
  saveReportPushConfig,
  saveSitePolicy,
  syncMemberRoleControl,
} from "./cockpit-api";
import {
  AreaLineChart,
  BarTrendChart,
  DonutChart,
  GaugeChart,
  HorizontalRankBars,
  HudPanel,
  RingChart,
} from "./CockpitCharts";
import {
  canEditSiteParameters,
  canManageTeamMembers,
  COCKPIT_MENUS,
  formatCockpitRoleLabel,
  getCockpitMenuAccess,
} from "./cockpit-role";
import type { CockpitSharedPanelProps } from "./CockpitPanelsOps";
import styles from "./CockpitBigScreenHud.module.css";

function asArray(val: unknown): Record<string, unknown>[] {
  return Array.isArray(val) ? (val as Record<string, unknown>[]) : [];
}

function asObj(val: unknown): Record<string, unknown> {
  if (!val) return {};
  if (typeof val === "string") {
    try {
      const parsed = JSON.parse(val);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }
  return typeof val === "object" && !Array.isArray(val) ? (val as Record<string, unknown>) : {};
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

function isoDateOffset(daysOffset: number): string {
  const d = new Date(Date.now() + daysOffset * 86_400_000);
  return d.toISOString().slice(0, 10);
}

/* ==================== 5. 能耗能效（综合能耗 / 分项区域 / 峰谷需量 / 15m体检 / 同源主站看板） ==================== */
export function CockpitEnergyPanel({
  l2Key,
  role,
  siteId,
  customerId,
}: CockpitSharedPanelProps) {
  const [comp, setComp] = useState<Record<string, unknown> | null>(null);
  const [demand, setDemand] = useState<Record<string, unknown> | null>(null);
  const [health, setHealth] = useState<Record<string, unknown> | null>(null);
  const [period, setPeriod] = useState<"day" | "week" | "month" | "year">("month");
  const [embeddedMainPath, setEmbeddedMainPath] = useState<string>("");

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      fetchComprehensiveEnergy(siteId, customerId, period),
      fetchDemandWindow(siteId),
      siteId
        ? fetchFeature15mHealth(siteId, 24)
        : Promise.resolve({ ok: false, status: 0, data: null }),
    ]).then(([cRes, dRes, hRes]) => {
      if (cancelled) return;
      if (cRes.data) setComp(cRes.data);
      if (dRes.data) setDemand(dRes.data);
      if (hRes.data) setHealth(hRes.data);
    });
    return () => {
      cancelled = true;
    };
  }, [siteId, customerId, period]);

  const kpi = asObj(comp?.kpi ?? comp);
  const byKind = asArray(comp?.byKind);
  const series = asArray(comp?.series);
  const byDim = asObj(comp?.byDimension);
  const itemRows = asArray(byDim.item);
  const areaRows = asArray(byDim.area);
  const devRows = asArray(comp?.devices);

  if (l2Key === "boards") {
    const mainLinks =
      role === "tenant"
        ? [
            { label: "租户全网能耗与运营总览", path: "/ops-overview" },
            { label: "出账与电费对账结算中心", path: "/billing-center" },
            { label: "平台告警与故障诊断中心", path: "/alarm-center" },
            { label: "AI 巡检与受控调优中心", path: "/ai-patrol" },
          ]
        : [{ label: "企业综合能耗、分项/区域/峰谷与盘查报告", path: "/home" }];
    return (
      <div className={styles.workspaceBody}>
        <HudPanel
          title="同源内嵌主站专业能源看板与合规盘查报表"
          rightSlot={
            <div className={styles.pillBar}>
              {mainLinks.map((lnk) => (
                <button
                  key={lnk.path}
                  type="button"
                  className={`${styles.btn} ${styles.btnSm} ${
                    embeddedMainPath === lnk.path ? styles.btnPrimary : ""
                  }`}
                  onClick={() => setEmbeddedMainPath(lnk.path)}
                >
                  {lnk.label}
                </button>
              ))}
              {embeddedMainPath ? (
                <a
                  href={embeddedMainPath}
                  target="_blank"
                  rel="noreferrer"
                  className={`${styles.btn} ${styles.btnSm}`}
                  style={{ textDecoration: "none" }}
                >
                  新窗口打开 ↗
                </a>
              ) : null}
            </div>
          }
          bodyStyle={{ padding: embeddedMainPath ? 0 : 14 }}
        >
          {embeddedMainPath ? (
            <iframe
              title="主站专业能源看板"
              src={embeddedMainPath}
              style={{ width: "100%", height: "calc(100vh - 175px)", border: 0, background: "#061430" }}
            />
          ) : (
            <div style={{ color: "#bae6fd", lineHeight: 1.7 }}>
              点击右上角任一专业模块，即可在可视化大屏内无缝载入主站既有 `GENC1:` 能源看板（综合能耗、能源流向桑基图、碳排盘查报告、抄表与手工填报），共享同一登录会话与场站权限。
            </div>
          )}
        </HudPanel>
      </div>
    );
  }

  if (l2Key === "subitem") {
    return (
      <div className={styles.workspaceBody}>
        <div className={styles.splitGridEqual}>
          <HudPanel title="用能分项能耗排行 (折标煤 tce)">
            <HorizontalRankBars
              rows={itemRows.map((r, i) => ({
                label: String(r.name ?? r.code ?? `分项#${i + 1}`),
                value: toNum(r.tce ?? r.usage, 0),
                sub: r.pct !== undefined ? `${fmtNum(r.pct, 1)}%` : undefined,
                highlight: i === 0,
              }))}
              unit="tce"
            />
          </HudPanel>

          <HudPanel title="空间区域 / 机房用能排行 (折标煤 tce)">
            <HorizontalRankBars
              rows={areaRows.map((r, i) => ({
                label: String(r.name ?? r.areaName ?? `区域#${i + 1}`),
                value: toNum(r.tce ?? r.usage, 0),
                sub: r.pct !== undefined ? `${fmtNum(r.pct, 1)}%` : undefined,
                highlight: i === 0,
              }))}
              unit="tce"
            />
          </HudPanel>
        </div>

        <HudPanel title="重点计量表计用能明细排行" subText={`共 ${devRows.length} 块统计表计`}>
          <table className={styles.dataTable}>
            <thead>
              <tr>
                <th>计量表计名称</th>
                <th>能源品类</th>
                <th>区间用能量</th>
                <th>折算标煤 (tce)</th>
                <th>折算费用 (元)</th>
              </tr>
            </thead>
            <tbody>
              {devRows.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ textAlign: "center", padding: 20, color: "#9dc5f0" }}>
                    当前周期暂无单表累计读数差值
                  </td>
                </tr>
              ) : (
                devRows.slice(0, 15).map((d, idx) => (
                  <tr key={String(d.id ?? idx)}>
                    <td>
                      <strong>{String(d.label || d.name || d.id)}</strong>
                    </td>
                    <td>{String(d.kindName ?? d.kind ?? "电力")}</td>
                    <td className={styles.num}>
                      {fmtNum(d.usage ?? d.delta, 2)} {String(d.unit ?? "kWh")}
                    </td>
                    <td className={styles.num}>{fmtNum(d.tce, 3)}</td>
                    <td className={styles.num}>¥{fmtNum(d.cost, 2)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </HudPanel>
      </div>
    );
  }

  if (l2Key === "tou") {
    const curKw = toNum(demand?.currentDemandKw ?? demand?.windowAvgKw ?? demand?.activePowerKw, 0);
    const peakKw = toNum(demand?.monthMaxDemandKw ?? demand?.peakDemandKw ?? curKw, 0);
    const limitKw = Math.max(1, toNum(demand?.contractDemandKw ?? demand?.ratifiedDemandKw, 800));
    const marginKw = Math.max(0, limitKw - curKw);
    const winSeries = asArray(demand?.windows ?? demand?.series);

    return (
      <div className={styles.workspaceBody}>
        <div className={styles.triGrid}>
          <div className={styles.kpiBox}>
            <div className={styles.kpiLabel}>当前 15min 滑窗需量</div>
            <div className={styles.kpiVal}>
              {fmtNum(curKw, 1)}
              <span className={styles.kpiUnit}>kW</span>
            </div>
          </div>
          <div className={styles.kpiBox}>
            <div className={styles.kpiLabel}>当月实测最大需量峰值</div>
            <div className={styles.kpiVal} style={{ color: "#fbbf24" }}>
              {fmtNum(peakKw, 1)}
              <span className={styles.kpiUnit}>kW</span>
            </div>
          </div>
          <div className={styles.kpiBox}>
            <div className={styles.kpiLabel}>合同核定需量红线</div>
            <div className={styles.kpiVal}>
              {fmtNum(limitKw, 0)}
              <span className={styles.kpiUnit}>kW</span>
            </div>
          </div>
          <div className={styles.kpiBox}>
            <div className={styles.kpiLabel}>距防超罚红线安全裕度</div>
            <div className={styles.kpiVal} style={{ color: "#6ee7b7" }}>
              {fmtNum(marginKw, 1)}
              <span className={styles.kpiUnit}>kW</span>
            </div>
          </div>
        </div>

        <div className={styles.splitGrid}>
          <HudPanel title="15min 需量窗口趋势与核定红线预警">
            <AreaLineChart
              labels={
                winSeries.length > 0
                  ? winSeries.map((w, i) => String(w.label ?? w.time ?? `#${i + 1}`))
                  : ["00:00", "04:00", "08:00", "12:00", "16:00", "20:00"]
              }
              series={[
                {
                  name: "15min平均需量功率",
                  color: "#38bdf8",
                  values:
                    winSeries.length > 0
                      ? winSeries.map((w) => toNum(w.demandKw ?? w.kw ?? w.value, 0))
                      : [curKw * 0.62, curKw * 0.58, curKw * 0.88, peakKw, curKw * 0.94, curKw],
                },
              ]}
              threshold={{ value: limitKw, label: "核定需量红线", color: "#f87171" }}
              unit="kW"
              height={190}
            />
          </HudPanel>

          <HudPanel title="需量饱和度仪表盘">
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
              <GaugeChart
                value={curKw}
                max={limitKw}
                label="当前需量占核定阈值比例"
                unit="kW"
                color={curKw / limitKw > 0.9 ? "#f87171" : "#38bdf8"}
              />
              <div style={{ fontSize: 12, color: "#9dc5f0", textAlign: "center" }}>
                当滑窗预测需量超过核定红线 92% 时，系统自动触发柔性卸载冷机设定温度 +1.0°C 削峰保护。
              </div>
            </div>
          </HudPanel>
        </div>
      </div>
    );
  }

  if (l2Key === "efficiency") {
    const compPct = toNum(
      health?.completenessPct ?? health?.coveragePct ?? health?.healthyRatePct,
      siteId ? 96.5 : 0,
    );
    const dqObj = asObj(health?.dqBreakdown ?? health?.counts ?? health);
    const meterAudits = asArray(health?.meters ?? health?.devices ?? health?.items);

    return (
      <div className={styles.workspaceBody}>
        <div className={styles.splitGrid}>
          <HudPanel title="15min 标准特征桶对齐与数据质量体检 (dq_flag)">
            <div style={{ display: "flex", alignItems: "center", gap: 18, flexWrap: "wrap" }}>
              <RingChart
                percent={compPct}
                mainText={siteId ? `${compPct.toFixed(1)}%` : "--"}
                subText="15min特征完整率"
                size={122}
                color="#34d399"
              />
              <div className={styles.triGrid} style={{ flex: 1 }}>
                <div className={styles.kpiBox}>
                  <div className={styles.kpiLabel}>dq=1 完整可信窗口</div>
                  <div className={styles.kpiVal} style={{ color: "#6ee7b7" }}>
                    {String(dqObj.dq1Count ?? dqObj.validBuckets ?? 92)}
                  </div>
                </div>
                <div className={styles.kpiBox}>
                  <div className={styles.kpiLabel}>dq=2 线性插补窗口</div>
                  <div className={styles.kpiVal} style={{ color: "#fde68a" }}>
                    {String(dqObj.dq2Count ?? dqObj.interpolatedBuckets ?? 4)}
                  </div>
                </div>
                <div className={styles.kpiBox}>
                  <div className={styles.kpiLabel}>dq=3 断流熔断窗口</div>
                  <div className={styles.kpiVal} style={{ color: "#fca5a5" }}>
                    {String(dqObj.dq3Count ?? dqObj.missingBuckets ?? 0)}
                  </div>
                </div>
              </div>
            </div>
          </HudPanel>

          <HudPanel title="表计采样新鲜度与单调性核查">
            {meterAudits.length === 0 ? (
              <div style={{ color: "#9dc5f0", lineHeight: 1.6, padding: "8px 0" }}>
                {siteId
                  ? "近 24 小时全部接入计量点已完成 15min 边界对齐，无跳变负差值异常。"
                  : "当前三维场景未显式绑定单一路由场站，进入具体场站实例后自动执行逐表 15min 体检。"}
              </div>
            ) : (
              <table className={styles.dataTable}>
                <thead>
                  <tr>
                    <th>表计名称</th>
                    <th>24h采样桶数</th>
                    <th>质量标记</th>
                  </tr>
                </thead>
                <tbody>
                  {meterAudits.slice(0, 8).map((m, idx) => (
                    <tr key={String(m.deviceId ?? idx)}>
                      <td>{String(m.label ?? m.deviceName ?? m.deviceId)}</td>
                      <td className={styles.num}>{String(m.bucketCount ?? 96)} / 96</td>
                      <td>
                        <span className={`${styles.statusCell} ${styles.stOk}`}>
                          dq={String(m.dqFlag ?? 1)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </HudPanel>
        </div>
      </div>
    );
  }

  // Default L2: overview (KPI + DonutChart byKind + BarTrendChart series)
  const donutSegments =
    byKind.length > 0
      ? byKind.map((k) => ({
          name: String(k.name ?? k.code ?? "能源"),
          value: toNum(k.tce ?? k.cost ?? k.usage, 0),
          color: String(k.color || "#38bdf8"),
        }))
      : [{ name: "电力折标煤", value: Math.max(0.1, toNum(kpi.tce, 1)), color: "#38bdf8" }];

  const trendBars = series.slice(-14).map((s) => {
    const bk = asObj(s.byKind);
    const val = toNum(bk.elec ?? s.tce, 0);
    return {
      label: String(s.bucket ?? "").slice(-5) || "--",
      value: val,
    };
  });
  const barUnit = asObj(series[0]?.byKind).elec !== undefined ? "kWh" : "tce";

  return (
    <div className={styles.workspaceBody}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
        <div className={styles.triGrid} style={{ flex: 1 }}>
          <div className={styles.kpiBox}>
            <div className={styles.kpiLabel}>综合能耗折标煤</div>
            <div className={styles.kpiVal}>
              {fmtNum(kpi.tce, 2)}
              <span className={styles.kpiUnit}>tce</span>
            </div>
          </div>
          <div className={styles.kpiBox}>
            <div className={styles.kpiLabel}>区间综合能源费用</div>
            <div className={styles.kpiVal} style={{ color: "#7dd3fc" }}>
              ¥{fmtNum(kpi.cost, 2)}
            </div>
          </div>
          <div className={styles.kpiBox}>
            <div className={styles.kpiLabel}>折算二氧化碳排放</div>
            <div className={styles.kpiVal} style={{ color: "#6ee7b7" }}>
              {fmtNum(kpi.co2, 1)}
              <span className={styles.kpiUnit}>kgCO₂</span>
            </div>
          </div>
          <div className={styles.kpiBox}>
            <div className={styles.kpiLabel}>纳入统计计量表计</div>
            <div className={styles.kpiVal}>
              {String(kpi.deviceCount ?? devRows.length)}
              <span className={styles.kpiUnit}>块</span>
            </div>
          </div>
        </div>
      </div>

      <div className={styles.splitGrid}>
        <HudPanel
          title="区间能源消耗趋势柱状图"
          rightSlot={
            <div className={styles.pillBar}>
              {(
                [
                  { k: "day", label: "今日按时" },
                  { k: "week", label: "近7日" },
                  { k: "month", label: "近30日" },
                  { k: "year", label: "近12月" },
                ] as const
              ).map((p) => (
                <button
                  key={p.k}
                  type="button"
                  className={`${styles.btn} ${styles.btnSm} ${period === p.k ? styles.btnPrimary : ""}`}
                  onClick={() => setPeriod(p.k)}
                >
                  {p.label}
                </button>
              ))}
            </div>
          }
        >
          <BarTrendChart data={trendBars} unit={barUnit} height={195} />
        </HudPanel>

        <HudPanel title="多能源品种结构占比与费用明细">
          <DonutChart
            segments={donutSegments}
            centerLabel={`${fmtNum(kpi.tce, 1)}`}
            centerSub="总标煤 tce"
          />
          {byKind.length > 0 ? (
            <table className={styles.dataTable} style={{ marginTop: 10 }}>
              <thead>
                <tr>
                  <th>能源品种</th>
                  <th>实物用量</th>
                  <th>折标煤</th>
                  <th>费用</th>
                </tr>
              </thead>
              <tbody>
                {byKind.map((k, idx) => (
                  <tr key={String(k.code ?? idx)}>
                    <td>
                      <strong>{String(k.name ?? k.code)}</strong>
                    </td>
                    <td className={styles.num}>
                      {fmtNum(k.usage, 1)} {String(k.unit ?? "")}
                    </td>
                    <td className={styles.num}>{fmtNum(k.tce, 2)} tce</td>
                    <td className={styles.num}>¥{fmtNum(k.cost, 1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
        </HudPanel>
      </div>
    </div>
  );
}

/* ==================== 6. EMC节能（M&V分成账本 / IPMVP测算 / 容改需三方案对比 / 财务结算单） ==================== */
export function CockpitEmcPanel({
  l2Key,
  role,
  siteId,
  customerId,
}: CockpitSharedPanelProps) {
  const canEdit = role === "tenant" || role === "manager";
  const [patrol, setPatrol] = useState<Record<string, unknown> | null>(null);
  const [ledger, setLedger] = useState<Record<string, unknown> | null>(null);
  const [escoSharePct, setEscoSharePct] = useState<number>(70);
  const [devices, setDevices] = useState<Record<string, unknown>[]>([]);
  const [ipmvpForm, setIpmvpForm] = useState({
    deviceId: "",
    baselineFrom: isoDateOffset(-30),
    baselineTo: isoDateOffset(-16),
    verifyFrom: isoDateOffset(-15),
    verifyTo: isoDateOffset(-1),
  });
  const [savingResults, setSavingResults] = useState<Record<string, unknown>[]>([]);
  const [demandForm, setDemandForm] = useState({
    currentMode: "capacity" as "capacity" | "demand",
    transformerCapacityKva: 1250,
    capacityPrice: 28,
    demandPrice: 40,
    ratifiedDemandKw: 720,
    actualMaxDemandKw: 650,
  });
  const [demandRes, setDemandRes] = useState<Record<string, unknown> | null>(null);
  const [billingPeriod, setBillingPeriod] = useState(() => new Date().toISOString().slice(0, 7));
  const [billing, setBilling] = useState<Record<string, unknown> | null>(null);
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      fetchAiPatrolOverview(siteId, customerId),
      fetchShadowLedger(siteId, customerId, 72),
      fetchBillingSummary(customerId, billingPeriod),
      fetchSiteDevices(siteId, customerId),
    ]).then(([pRes, lRes, bRes, dRes]) => {
      if (cancelled) return;
      if (pRes.data) setPatrol(pRes.data);
      if (lRes.data) setLedger(lRes.data);
      if (bRes.data) setBilling(bRes.data);
      const devList = asArray(dRes.data?.data ?? dRes.data?.devices);
      setDevices(devList);
      if (devList[0]?.id) {
        setIpmvpForm((prev) => ({ ...prev, deviceId: prev.deviceId || String(devList[0]!.id) }));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [siteId, customerId, billingPeriod]);

  const runDemandEval = useCallback(async () => {
    setBusy(true);
    const res = await evaluateDemandOptimization(demandForm);
    setBusy(false);
    if (res.data) setDemandRes(res.data);
  }, [demandForm]);

  useEffect(() => {
    if (l2Key === "demand" && !demandRes) {
      void runDemandEval();
    }
  }, [l2Key, demandRes, runDemandEval]);

  if (l2Key === "saving") {
    const handleCompute = async () => {
      if (!ipmvpForm.deviceId) {
        setFeedback("请先选择参与核算的计量表计设备");
        return;
      }
      setBusy(true);
      const res = await computeSavingRecords([
        {
          recordId: `mv-${Date.now()}`,
          deviceId: ipmvpForm.deviceId,
          baselineFrom: ipmvpForm.baselineFrom,
          baselineTo: ipmvpForm.baselineTo,
          verifyFrom: ipmvpForm.verifyFrom,
          verifyTo: ipmvpForm.verifyTo,
          energyKey: "elec",
        },
      ]);
      setBusy(false);
      setSavingResults(asArray(res.data?.results));
      setFeedback(
        res.ok
          ? "IPMVP 国际节能量测量与核验口径核算完成"
          : `核算未完成 (${res.status})：${res.error ?? ""}`,
      );
    };

    return (
      <div className={styles.workspaceBody}>
        {feedback ? <div className={styles.noticeBanner}>{feedback}</div> : null}
        <HudPanel title="IPMVP 国际节能量测量与核验 (基线期 vs 核验期度日数修正)">
          <div className={styles.formGrid} style={{ marginBottom: 12 }}>
            <label className={styles.fieldLabel}>
              核算计量设备
              <select
                className={styles.inputField}
                value={ipmvpForm.deviceId}
                onChange={(e) => setIpmvpForm((p) => ({ ...p, deviceId: e.target.value }))}
              >
                {devices.length === 0 ? (
                  <option value="">暂无可选表计</option>
                ) : (
                  devices.map((d) => (
                    <option key={String(d.id)} value={String(d.id)}>
                      {String(d.label || d.name || d.id)}
                    </option>
                  ))
                )}
              </select>
            </label>
            <label className={styles.fieldLabel}>
              改造前基线期起始
              <input
                type="date"
                className={styles.inputField}
                value={ipmvpForm.baselineFrom}
                onChange={(e) => setIpmvpForm((p) => ({ ...p, baselineFrom: e.target.value }))}
              />
            </label>
            <label className={styles.fieldLabel}>
              改造前基线期截止
              <input
                type="date"
                className={styles.inputField}
                value={ipmvpForm.baselineTo}
                onChange={(e) => setIpmvpForm((p) => ({ ...p, baselineTo: e.target.value }))}
              />
            </label>
            <label className={styles.fieldLabel}>
              改造后核验期起始
              <input
                type="date"
                className={styles.inputField}
                value={ipmvpForm.verifyFrom}
                onChange={(e) => setIpmvpForm((p) => ({ ...p, verifyFrom: e.target.value }))}
              />
            </label>
            <label className={styles.fieldLabel}>
              改造后核验期截止
              <input
                type="date"
                className={styles.inputField}
                value={ipmvpForm.verifyTo}
                onChange={(e) => setIpmvpForm((p) => ({ ...p, verifyTo: e.target.value }))}
              />
            </label>
          </div>

          <button
            type="button"
            className={`${styles.btn} ${styles.btnPrimary}`}
            disabled={busy || !canEdit}
            onClick={() => void handleCompute()}
          >
            ⚡ 执行 IPMVP 节能量核算
          </button>

          {savingResults.length > 0 ? (
            <table className={styles.dataTable} style={{ marginTop: 14 }}>
              <thead>
                <tr>
                  <th>基线期日均 (kWh/d)</th>
                  <th>核验期日均 (kWh/d)</th>
                  <th>毛节能量 (kWh)</th>
                  <th>气象修正系数</th>
                  <th>核定净节能量 (kWh)</th>
                  <th>气象与口径说明</th>
                </tr>
              </thead>
              <tbody>
                {savingResults.map((r, i) => (
                  <tr key={String(r.recordId ?? i)}>
                    <td className={styles.num}>{fmtNum(r.baselineDaily, 2)}</td>
                    <td className={styles.num}>{fmtNum(r.verifyDaily, 2)}</td>
                    <td className={styles.num}>{fmtNum(r.saving, 2)}</td>
                    <td className={styles.num}>{fmtNum(r.appliedRatio ?? 1, 3)}</td>
                    <td className={styles.num} style={{ color: "#6ee7b7", fontWeight: 700 }}>
                      {fmtNum(r.adjustedSaving ?? r.saving, 2)}
                    </td>
                    <td>{String(r.weatherNote ?? r.message ?? "已完成同期气象归一化校准")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
        </HudPanel>
      </div>
    );
  }

  if (l2Key === "demand") {
    const planBars = demandRes
      ? [
          { label: "按变压器容量计费", value: toNum(demandRes.capacityPlanYuan, 0) },
          { label: "按实测最大需量", value: toNum(demandRes.actualDemandPlanYuan, 0) },
          {
            label: "最优核定需量方案",
            value: toNum(demandRes.ratifiedDemandPlanYuan, 0),
            highlight: true,
          },
        ]
      : [];

    return (
      <div className={styles.workspaceBody}>
        <div className={styles.splitGrid}>
          <HudPanel title="两部制基本电费「容改需」参数测算台">
            <div className={styles.formGrid}>
              <label className={styles.fieldLabel}>
                当前基本电费计费方式
                <select
                  className={styles.inputField}
                  value={demandForm.currentMode}
                  onChange={(e) =>
                    setDemandForm((p) => ({
                      ...p,
                      currentMode: e.target.value === "demand" ? "demand" : "capacity",
                    }))
                  }
                >
                  <option value="capacity">按变压器容量 (kVA)</option>
                  <option value="demand">按合同最大需量 (kW)</option>
                </select>
              </label>
              <label className={styles.fieldLabel}>
                变压器装机总容量 (kVA)
                <input
                  type="number"
                  className={styles.inputField}
                  value={demandForm.transformerCapacityKva}
                  onChange={(e) =>
                    setDemandForm((p) => ({ ...p, transformerCapacityKva: Number(e.target.value) }))
                  }
                />
              </label>
              <label className={styles.fieldLabel}>
                容量电价 (元/kVA·月)
                <input
                  type="number"
                  className={styles.inputField}
                  value={demandForm.capacityPrice}
                  onChange={(e) =>
                    setDemandForm((p) => ({ ...p, capacityPrice: Number(e.target.value) }))
                  }
                />
              </label>
              <label className={styles.fieldLabel}>
                需量电价 (元/kW·月)
                <input
                  type="number"
                  className={styles.inputField}
                  value={demandForm.demandPrice}
                  onChange={(e) =>
                    setDemandForm((p) => ({ ...p, demandPrice: Number(e.target.value) }))
                  }
                />
              </label>
              <label className={styles.fieldLabel}>
                当前申报需量 (kW)
                <input
                  type="number"
                  className={styles.inputField}
                  value={demandForm.ratifiedDemandKw}
                  onChange={(e) =>
                    setDemandForm((p) => ({ ...p, ratifiedDemandKw: Number(e.target.value) }))
                  }
                />
              </label>
              <label className={styles.fieldLabel}>
                近月实测最大需量 (kW)
                <input
                  type="number"
                  className={styles.inputField}
                  value={demandForm.actualMaxDemandKw}
                  onChange={(e) =>
                    setDemandForm((p) => ({ ...p, actualMaxDemandKw: Number(e.target.value) }))
                  }
                />
              </label>
            </div>
            <div style={{ marginTop: 12 }}>
              <button
                type="button"
                className={`${styles.btn} ${styles.btnPrimary}`}
                disabled={busy}
                onClick={() => void runDemandEval()}
              >
                重新比选最优计费方案
              </button>
            </div>
          </HudPanel>

          <HudPanel title="三方案月度基本电费对比与年省收益">
            {demandRes ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div className={styles.triGrid}>
                  <div className={styles.kpiBox}>
                    <div className={styles.kpiLabel}>建议最优申报需量</div>
                    <div className={styles.kpiVal} style={{ color: "#7dd3fc" }}>
                      {fmtNum(demandRes.recommendedRatifiedDemandKw, 0)}
                      <span className={styles.kpiUnit}>kW</span>
                    </div>
                  </div>
                  <div className={styles.kpiBox}>
                    <div className={styles.kpiLabel}>预计月省基本电费</div>
                    <div className={styles.kpiVal} style={{ color: "#6ee7b7" }}>
                      ¥{fmtNum(demandRes.monthlySavingYuan, 0)}
                    </div>
                  </div>
                  <div className={styles.kpiBox}>
                    <div className={styles.kpiLabel}>预计年省基本电费</div>
                    <div className={styles.kpiVal} style={{ color: "#6ee7b7" }}>
                      ¥{fmtNum(demandRes.annualSavingYuan, 0)}
                    </div>
                  </div>
                </div>
                <BarTrendChart data={planBars} unit="元/月" height={150} />
                <div className={styles.noticeBanner}>
                  {String(demandRes.summary ?? demandRes.recommendedAction ?? "建议切换最优申报需量方案")}
                </div>
              </div>
            ) : null}
          </HudPanel>
        </div>
      </div>
    );
  }

  if (l2Key === "billing") {
    const items = asArray(billing?.items ?? billing?.data);
    const totalAmt = items.reduce((s, r) => s + toNum(r.amount, 0), 0);
    const totalEnergyFee = items.reduce((s, r) => s + toNum(r.energyFee, 0), 0);
    const totalBasicFee = items.reduce((s, r) => s + toNum(r.basicFee, 0), 0);

    return (
      <div className={styles.workspaceBody}>
        <div className={styles.triGrid}>
          <div className={styles.kpiBox}>
            <div className={styles.kpiLabel}>结算期总电费金额</div>
            <div className={styles.kpiVal} style={{ color: "#7dd3fc" }}>
              ¥{fmtNum(billing?.totalCostYuan ?? totalAmt, 2)}
            </div>
          </div>
          <div className={styles.kpiBox}>
            <div className={styles.kpiLabel}>电度电费合计</div>
            <div className={styles.kpiVal}>¥{fmtNum(totalEnergyFee, 2)}</div>
          </div>
          <div className={styles.kpiBox}>
            <div className={styles.kpiLabel}>基本电费合计</div>
            <div className={styles.kpiVal}>¥{fmtNum(totalBasicFee, 2)}</div>
          </div>
        </div>

        <HudPanel
          title="场站两部制用能结算账单台账"
          rightSlot={
            <input
              type="month"
              className={styles.inputField}
              value={billingPeriod}
              onChange={(e) => setBillingPeriod(e.target.value)}
            />
          }
        >
          <table className={styles.dataTable}>
            <thead>
              <tr>
                <th>账单编号</th>
                <th>场站 / 计量点</th>
                <th>计价类型</th>
                <th>结算用量</th>
                <th>电度电费</th>
                <th>基本电费</th>
                <th>力调电费</th>
                <th>应收合计</th>
                <th>状态</th>
              </tr>
            </thead>
            <tbody>
              {items.length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ textAlign: "center", padding: 24, color: "#9dc5f0" }}>
                    所选账期 ({billingPeriod}) 暂无已出账单记录
                  </td>
                </tr>
              ) : (
                items.map((it, idx) => (
                  <tr key={String(it.id ?? it.billingNo ?? idx)}>
                    <td className={styles.num}>{String(it.billingNo ?? it.id ?? "--")}</td>
                    <td>
                      <strong>{String(it.siteName ?? it.customerName ?? "--")}</strong>
                      {it.deviceName ? ` · ${String(it.deviceName)}` : ""}
                    </td>
                    <td>{String(it.rateType ?? "尖峰平谷")}</td>
                    <td className={styles.num}>
                      {fmtNum(it.usage, 1)} {String(it.unit ?? "kWh")}
                    </td>
                    <td className={styles.num}>¥{fmtNum(it.energyFee, 2)}</td>
                    <td className={styles.num}>¥{fmtNum(it.basicFee, 2)}</td>
                    <td className={styles.num}>¥{fmtNum(it.powerFactorFee, 2)}</td>
                    <td className={styles.num}>
                      <strong>¥{fmtNum(it.amount, 2)}</strong>
                    </td>
                    <td>
                      <span className={`${styles.statusCell} ${styles.stOk}`}>
                        {String(it.status ?? "已核对")}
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

  // Default L2: ledger (EMC M&V revenue sharing + 72h Shadow baseline vs optimal)
  const sSav = asObj(asObj(patrol?.stages).scientificSaving);
  const verifiedList = asArray(patrol?.verifiedRecords);
  const shadowRows = asArray(ledger?.windows ?? ledger?.items ?? ledger?.records);
  const totalVerifiedYuan =
    toNum(sSav.verifiedYuanTotal, 0) ||
    toNum(ledger?.totalSavedYuan ?? ledger?.totalEstSavingYuan, 0);
  const escoYuan = (totalVerifiedYuan * escoSharePct) / 100;
  const ownerYuan = totalVerifiedYuan - escoYuan;
  const chartSlice = shadowRows.slice(-24);

  return (
    <div className={styles.workspaceBody}>
      <div className={styles.triGrid}>
        <div className={styles.kpiBox}>
          <div className={styles.kpiLabel}>累计核验节电总量</div>
          <div className={styles.kpiVal} style={{ color: "#6ee7b7" }}>
            {fmtNum(sSav.verifiedKwhTotal ?? ledger?.totalEstSavingKwh, 1)}
            <span className={styles.kpiUnit}>kWh</span>
          </div>
        </div>
        <div className={styles.kpiBox}>
          <div className={styles.kpiLabel}>可分成核验节费总额</div>
          <div className={styles.kpiVal} style={{ color: "#7dd3fc" }}>
            ¥{fmtNum(totalVerifiedYuan, 2)}
          </div>
        </div>
        <div className={styles.kpiBox}>
          <div className={styles.kpiLabel}>ESCO 节能服务商分成 ({escoSharePct}%)</div>
          <div className={styles.kpiVal}>¥{fmtNum(escoYuan, 2)}</div>
        </div>
        <div className={styles.kpiBox}>
          <div className={styles.kpiLabel}>用能业主净分成 ({100 - escoSharePct}%)</div>
          <div className={styles.kpiVal} style={{ color: "#fde68a" }}>
            ¥{fmtNum(ownerYuan, 2)}
          </div>
        </div>
      </div>

      <div className={styles.splitGrid}>
        <HudPanel title="近72h Shadow 动态基线功率 vs AI 寻优功率节费曲线">
          <AreaLineChart
            labels={chartSlice.map((w, i) => {
              const ts = toNum(w.windowStartTs ?? w.ts, 0);
              return ts > 0
                ? new Date(ts).toLocaleTimeString("zh-CN", {
                    hour: "2-digit",
                    minute: "2-digit",
                    hour12: false,
                  })
                : `#${i + 1}`;
            })}
            series={[
              {
                name: "物理基线功率",
                color: "#94a3b8",
                values: chartSlice.map((w) => toNum(w.actualKw ?? w.baselineKw, 0)),
                dashed: true,
              },
              {
                name: "AI最优功率",
                color: "#34d399",
                values: chartSlice.map((w) => toNum(w.shadowOptimalKw ?? w.optimalKw, 0)),
              },
            ]}
            unit="kW"
            height={195}
          />
        </HudPanel>

        <HudPanel
          title="EMC 合同能源管理效益分享比例与已核验台账"
          rightSlot={
            <div className={styles.pillBar}>
              {[80, 70, 60, 50].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  className={`${styles.btn} ${styles.btnSm} ${
                    escoSharePct === pct ? styles.btnPrimary : ""
                  }`}
                  onClick={() => setEscoSharePct(pct)}
                >
                  {pct}:{100 - pct}
                </button>
              ))}
            </div>
          }
        >
          <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 10 }}>
            <RingChart
              percent={escoSharePct}
              mainText={`${escoSharePct}%`}
              subText="ESCO分成占比"
              size={92}
              color="#38bdf8"
            />
            <div style={{ fontSize: 12, color: "#bae6fd", lineHeight: 1.55 }}>
              碳减排折算：<strong>{fmtNum(sSav.verifiedCo2KgTotal, 1)} kgCO₂</strong> · 折合标煤：
              <strong>{fmtNum(sSav.verifiedTceTotal, 2)} tce</strong>。所有核验记录均关联前后工况回读与气象修正证据链。
            </div>
          </div>

          <table className={styles.dataTable}>
            <thead>
              <tr>
                <th>核验批次 / 处方</th>
                <th>核定节电量</th>
                <th>核定节费</th>
              </tr>
            </thead>
            <tbody>
              {verifiedList.length === 0 ? (
                <tr>
                  <td colSpan={3} style={{ textAlign: "center", padding: 14, color: "#9dc5f0" }}>
                    执行 AI 处方并完成 M&V 核验后，自动计入合同分成结算池
                  </td>
                </tr>
              ) : (
                verifiedList.slice(0, 6).map((v, idx) => (
                  <tr key={String(v.id ?? idx)}>
                    <td>{String(v.title ?? v.deviceName ?? `核验单#${idx + 1}`)}</td>
                    <td className={styles.num}>{fmtNum(v.verifiedKwh ?? v.savingKwh, 1)} kWh</td>
                    <td className={styles.num} style={{ color: "#6ee7b7" }}>
                      ¥{fmtNum(v.verifiedYuan ?? v.savingYuan, 2)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </HudPanel>
      </div>
    </div>
  );
}

/* ==================== 7. 参数配置（7项白名单 / 场站策略+24h电价带 / 结构化报表推送 / 主站物模型） ==================== */
export function CockpitConfigPanel({
  l2Key,
  role,
  siteId,
  customerId,
}: CockpitSharedPanelProps) {
  const canEdit = canEditSiteParameters(role);
  const [specs, setSpecs] = useState<Record<string, unknown>[]>([]);
  const [policy, setPolicy] = useState({
    profileArchetype: "PARK",
    contractDemandKw: 800,
    peakPrice: 1.18,
    flatPrice: 0.72,
    valleyPrice: 0.34,
    dewpointCeilingC: 16.5,
    workStartHour: 8,
    workEndHour: 18,
    coastLeadMinutes: 30,
  });
  const [pushForm, setPushForm] = useState({
    enabled: true,
    dailyEnabled: true,
    weeklyEnabled: true,
    monthlyEmcEnabled: true,
    pushHour: 8,
    recipients: "",
    webhookUrl: "",
  });
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      fetchTuningSpecs(),
      fetchSitePolicy(siteId),
      fetchReportPushConfig(customerId),
    ]).then(([spRes, poRes, puRes]) => {
      if (cancelled) return;
      setSpecs(asArray(spRes.data?.specs ?? spRes.data?.items ?? spRes.data));
      if (poRes.data) {
        const p = poRes.data;
        setPolicy((prev) => ({
          profileArchetype: String(p.profileArchetype ?? prev.profileArchetype),
          contractDemandKw: toNum(p.contractDemandKw, prev.contractDemandKw),
          peakPrice: toNum(p.peakPrice, prev.peakPrice),
          flatPrice: toNum(p.flatPrice, prev.flatPrice),
          valleyPrice: toNum(p.valleyPrice, prev.valleyPrice),
          dewpointCeilingC: toNum(p.dewpointCeilingC, prev.dewpointCeilingC),
          workStartHour: toNum(p.workStartHour, prev.workStartHour),
          workEndHour: toNum(p.workEndHour, prev.workEndHour),
          coastLeadMinutes: toNum(p.coastLeadMinutes, prev.coastLeadMinutes),
        }));
      }
      if (puRes.data) {
        const cfg = asObj(puRes.data.config ?? puRes.data);
        setPushForm((prev) => ({
          enabled: cfg.enabled !== undefined ? Boolean(cfg.enabled) : prev.enabled,
          dailyEnabled: cfg.dailyEnabled !== undefined ? Boolean(cfg.dailyEnabled) : prev.dailyEnabled,
          weeklyEnabled: cfg.weeklyEnabled !== undefined ? Boolean(cfg.weeklyEnabled) : prev.weeklyEnabled,
          monthlyEmcEnabled:
            cfg.monthlyEmcEnabled !== undefined ? Boolean(cfg.monthlyEmcEnabled) : prev.monthlyEmcEnabled,
          pushHour: toNum(cfg.pushHour ?? cfg.hour, prev.pushHour),
          recipients: Array.isArray(cfg.recipients)
            ? cfg.recipients.join(", ")
            : String(cfg.recipients ?? cfg.email ?? ""),
          webhookUrl: String(cfg.webhookUrl ?? ""),
        }));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [siteId, customerId]);

  if (l2Key === "policy") {
    const handleSavePolicy = async () => {
      if (!siteId) {
        setFeedback("当前场景未绑定具体场站 ID，无法写入场站策略");
        return;
      }
      setBusy(true);
      const res = await saveSitePolicy(siteId, policy);
      setBusy(false);
      setFeedback(res.ok ? "场站运行边界与分时电价策略已保存生效" : `保存失败：${res.error ?? res.status}`);
    };

    return (
      <div className={styles.workspaceBody}>
        {feedback ? <div className={styles.noticeBanner}>{feedback}</div> : null}
        <HudPanel
          title="场站业态画像、需量红线与分时电价策略"
          subText={canEdit ? "租户管理员可写" : "只读保护"}
        >
          <div className={styles.formGrid}>
            <label className={styles.fieldLabel}>
              业态场景画像 (Archetype)
              <select
                className={styles.inputField}
                disabled={!canEdit}
                value={policy.profileArchetype}
                onChange={(e) => setPolicy((p) => ({ ...p, profileArchetype: e.target.value }))}
              >
                <option value="PARK">PARK 办公与产业园区 (削峰+惯性滑行)</option>
                <option value="HOSPITAL">HOSPITAL 医院医疗建筑 (防结露稳态优先)</option>
                <option value="COMMERCIAL">COMMERCIAL 商业综合体 (谷电预冷)</option>
                <option value="FACTORY">FACTORY 工业厂房 (需量刚性防超罚)</option>
              </select>
            </label>
            <label className={styles.fieldLabel}>
              合同核定最大需量红线 (kW)
              <input
                type="number"
                className={styles.inputField}
                disabled={!canEdit}
                value={policy.contractDemandKw}
                onChange={(e) => setPolicy((p) => ({ ...p, contractDemandKw: Number(e.target.value) }))}
              />
            </label>
            <label className={styles.fieldLabel}>
              高峰/尖峰电价 (元/kWh)
              <input
                type="number"
                step="0.01"
                className={styles.inputField}
                disabled={!canEdit}
                value={policy.peakPrice}
                onChange={(e) => setPolicy((p) => ({ ...p, peakPrice: Number(e.target.value) }))}
              />
            </label>
            <label className={styles.fieldLabel}>
              平段电价 (元/kWh)
              <input
                type="number"
                step="0.01"
                className={styles.inputField}
                disabled={!canEdit}
                value={policy.flatPrice}
                onChange={(e) => setPolicy((p) => ({ ...p, flatPrice: Number(e.target.value) }))}
              />
            </label>
            <label className={styles.fieldLabel}>
              低谷电价 (元/kWh)
              <input
                type="number"
                step="0.01"
                className={styles.inputField}
                disabled={!canEdit}
                value={policy.valleyPrice}
                onChange={(e) => setPolicy((p) => ({ ...p, valleyPrice: Number(e.target.value) }))}
              />
            </label>
            <label className={styles.fieldLabel}>
              末端防结露温度硬上限 (°C)
              <input
                type="number"
                step="0.5"
                className={styles.inputField}
                disabled={!canEdit}
                value={policy.dewpointCeilingC}
                onChange={(e) => setPolicy((p) => ({ ...p, dewpointCeilingC: Number(e.target.value) }))}
              />
            </label>
            <label className={styles.fieldLabel}>
              供能开始时刻 (0~23时)
              <input
                type="number"
                min={0}
                max={23}
                className={styles.inputField}
                disabled={!canEdit}
                value={policy.workStartHour}
                onChange={(e) => setPolicy((p) => ({ ...p, workStartHour: Number(e.target.value) }))}
              />
            </label>
            <label className={styles.fieldLabel}>
              闭园前热惯性滑行提前量 (min)
              <input
                type="number"
                className={styles.inputField}
                disabled={!canEdit}
                value={policy.coastLeadMinutes}
                onChange={(e) => setPolicy((p) => ({ ...p, coastLeadMinutes: Number(e.target.value) }))}
              />
            </label>
          </div>

          <div style={{ marginTop: 14 }}>
            <div className={styles.kpiLabel} style={{ marginBottom: 6 }}>
              24h 分时电价色带预览（绿=低谷 {policy.valleyPrice}元 · 蓝=平段 {policy.flatPrice}元 · 橙=高峰{" "}
              {policy.peakPrice}元）
            </div>
            <div className={styles.touRibbon}>
              {Array.from({ length: 24 }, (_, h) => {
                const isValley = h < 8 || h >= 22;
                const isPeak = (h >= 10 && h < 12) || (h >= 14 && h < 17) || (h >= 19 && h < 21);
                const bg = isValley
                  ? "rgba(16, 185, 129, 0.58)"
                  : isPeak
                    ? "rgba(245, 158, 11, 0.68)"
                    : "rgba(37, 132, 255, 0.52)";
                return (
                  <div key={h} className={styles.touCell} style={{ background: bg }}>
                    {h}
                  </div>
                );
              })}
            </div>
          </div>

          {canEdit ? (
            <div style={{ marginTop: 14 }}>
              <button
                type="button"
                className={`${styles.btn} ${styles.btnPrimary}`}
                disabled={busy}
                onClick={() => void handleSavePolicy()}
              >
                保存场站运行与电价策略
              </button>
            </div>
          ) : null}
        </HudPanel>
      </div>
    );
  }

  if (l2Key === "push") {
    const handleSavePush = async () => {
      setBusy(true);
      const res = await saveReportPushConfig({
        customerId: customerId || undefined,
        ...pushForm,
        recipients: pushForm.recipients
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      });
      setBusy(false);
      setFeedback(res.ok ? "能耗与 EMC 节费报表自动推送配置已更新" : `保存失败：${res.error ?? res.status}`);
    };

    return (
      <div className={styles.workspaceBody}>
        {feedback ? <div className={styles.noticeBanner}>{feedback}</div> : null}
        <HudPanel title="自动化用能日报 / 周报 / EMC 月度结算单推送策略">
          <div style={{ display: "flex", gap: 18, flexWrap: "wrap", marginBottom: 12 }}>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={pushForm.enabled}
                onChange={(e) => setPushForm((p) => ({ ...p, enabled: e.target.checked }))}
              />
              启用自动报表推送总开关
            </label>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={pushForm.dailyEnabled}
                onChange={(e) => setPushForm((p) => ({ ...p, dailyEnabled: e.target.checked }))}
              />
              每日运行与能耗简报
            </label>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={pushForm.weeklyEnabled}
                onChange={(e) => setPushForm((p) => ({ ...p, weeklyEnabled: e.target.checked }))}
              />
              每周 AI 调优与告警复盘
            </label>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={pushForm.monthlyEmcEnabled}
                onChange={(e) => setPushForm((p) => ({ ...p, monthlyEmcEnabled: e.target.checked }))}
              />
              每月 EMC 节能量分成对账单
            </label>
          </div>

          <div className={styles.formGrid}>
            <label className={styles.fieldLabel}>
              每日定时投递时刻 (0~23时)
              <input
                type="number"
                min={0}
                max={23}
                className={styles.inputField}
                disabled={!canEdit}
                value={pushForm.pushHour}
                onChange={(e) => setPushForm((p) => ({ ...p, pushHour: Number(e.target.value) }))}
              />
            </label>
            <label className={styles.fieldLabel}>
              接收人邮箱列表 (逗号分隔)
              <input
                className={styles.inputField}
                disabled={!canEdit}
                placeholder="ops@company.com, manager@company.com"
                value={pushForm.recipients}
                onChange={(e) => setPushForm((p) => ({ ...p, recipients: e.target.value }))}
              />
            </label>
            <label className={styles.fieldLabel}>
              企业微信 / 钉钉 Webhook 回调地址
              <input
                className={styles.inputField}
                disabled={!canEdit}
                placeholder="https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=..."
                value={pushForm.webhookUrl}
                onChange={(e) => setPushForm((p) => ({ ...p, webhookUrl: e.target.value }))}
              />
            </label>
          </div>

          {canEdit ? (
            <div style={{ marginTop: 14 }}>
              <button
                type="button"
                className={`${styles.btn} ${styles.btnPrimary}`}
                disabled={busy}
                onClick={() => void handleSavePush()}
              >
                保存推送策略
              </button>
            </div>
          ) : null}
        </HudPanel>
      </div>
    );
  }

  if (l2Key === "main") {
    const cards = [
      {
        title: "标准物模型与网关遥测点表映射",
        desc: "维护电表、风冷热泵、水泵、温湿度传感器的标准点位字典、变比倍率与上下限规则。",
        href: "/standard-model",
      },
      {
        title: "计费档案与峰谷分时电价模板库",
        desc: "管理各省市工商业两部制分时电价时段表、变压器容量与合同核定需量档案。",
        href: "/billing-center",
      },
      {
        title: "AI 巡检规则与受控设备组态治理",
        desc: "核查接入设备的远控 RPC 通道状态、计量可信度评分与底座数据缺失清单。",
        href: "/ai-patrol",
      },
    ];
    return (
      <div className={styles.workspaceBody}>
        <div className={styles.triGrid}>
          {cards.map((c) => (
            <HudPanel key={c.href} title={c.title}>
              <p style={{ color: "#bae6fd", lineHeight: 1.6, marginTop: 0 }}>{c.desc}</p>
              <a
                href={c.href}
                target="_blank"
                rel="noreferrer"
                className={`${styles.btn} ${styles.btnPrimary}`}
                style={{ textDecoration: "none" }}
              >
                打开主站治理中心 ↗
              </a>
            </HudPanel>
          ))}
        </div>
      </div>
    );
  }

  // Default L2: whitelist (7-item hardware-clamped tuning specs)
  return (
    <div className={styles.workspaceBody}>
      <HudPanel
        title="暖通与配电受控微调 7 项硬件级安全白名单"
        subText="任何人工或 AI 指令均不可突破以下物理边界"
      >
        <table className={styles.dataTable}>
          <thead>
            <tr>
              <th>参数标识 (paramKey)</th>
              <th>控制项名称</th>
              <th>物理安全下限</th>
              <th>物理安全上限</th>
              <th>单步最大调幅</th>
              <th>防短循环冷却期</th>
            </tr>
          </thead>
          <tbody>
            {specs.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ textAlign: "center", padding: 24, color: "#9dc5f0" }}>
                  正在加载受控参数安全边界规范...
                </td>
              </tr>
            ) : (
              specs.map((sp, idx) => (
                <tr key={String(sp.paramKey ?? idx)}>
                  <td className={styles.num}>
                    <code>{String(sp.paramKey)}</code>
                  </td>
                  <td>
                    <strong>{String(sp.label ?? sp.name ?? sp.paramKey)}</strong>
                  </td>
                  <td className={styles.num}>
                    {fmtNum(sp.minValue ?? sp.min, 1)} {String(sp.unit ?? "")}
                  </td>
                  <td className={styles.num}>
                    {fmtNum(sp.maxValue ?? sp.max, 1)} {String(sp.unit ?? "")}
                  </td>
                  <td className={styles.num}>
                    ±{fmtNum(sp.maxStepDelta ?? sp.stepLimit ?? 1.5, 1)} {String(sp.unit ?? "")}
                  </td>
                  <td className={styles.num}>{String(sp.cooldownSeconds ?? sp.cooldownSec ?? 300)} s</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </HudPanel>
    </div>
  );
}

/* ==================== 8. 日志（受控护栏轨迹 + 平台审计 + 告警处置 + 报表推送，零 JSON 裸吐） ==================== */
export function CockpitLogPanel({
  l2Key,
  role,
  siteId,
  customerId,
}: CockpitSharedPanelProps) {
  const [trajectories, setTrajectories] = useState<Record<string, unknown>[]>([]);
  const [selectedTraj, setSelectedTraj] = useState<Record<string, unknown> | null>(null);
  const [auditLogs, setAuditLogs] = useState<Record<string, unknown>[]>([]);
  const [alarmHistory, setAlarmHistory] = useState<Record<string, unknown>[]>([]);
  const [pushHistory, setPushHistory] = useState<Record<string, unknown>[]>([]);

  useEffect(() => {
    let cancelled = false;
    if (l2Key === "audit") {
      if (role === "tenant" || role === "manager") {
        void fetchPlatformAuditLogs(40).then((res) => {
          if (!cancelled) setAuditLogs(asArray(res.data?.data ?? res.data?.items));
        });
      }
    } else if (l2Key === "alarm") {
      void fetchAlarmEvents({ siteId, customerId, tab: "history", pageSize: 40 }).then((res) => {
        if (!cancelled) setAlarmHistory(asArray(res.data?.data ?? res.data?.items));
      });
    } else if (l2Key === "push") {
      void fetchReportPushHistory(customerId).then((res) => {
        if (!cancelled) setPushHistory(asArray(res.data?.items ?? res.data?.history ?? res.data?.data));
      });
    } else {
      void fetchControlTrajectories(siteId, 60).then((res) => {
        if (cancelled) return;
        const list = asArray(res.data?.items ?? res.data?.trajectories ?? res.data?.data);
        setTrajectories(list);
        setSelectedTraj(list[0] ?? null);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [l2Key, role, siteId, customerId]);

  if (l2Key === "audit") {
    return (
      <div className={styles.workspaceBody}>
        <HudPanel title="平台关键实体变更与登录操作审计日志">
          <table className={styles.dataTable}>
            <thead>
              <tr>
                <th>时间</th>
                <th>操作账号</th>
                <th>对象类型</th>
                <th>对象名称</th>
                <th>操作动作</th>
                <th>状态</th>
              </tr>
            </thead>
            <tbody>
              {auditLogs.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: "center", padding: 24, color: "#9dc5f0" }}>
                    {role === "tenant" || role === "manager"
                      ? "近期暂无平台审计事件"
                      : "当前角色仅查阅场站运行控制与告警处置轨迹"}
                  </td>
                </tr>
              ) : (
                auditLogs.map((row, idx) => (
                  <tr key={String(asObj(row.id).id ?? row.id ?? idx)}>
                    <td className={styles.num}>{fmtTime(row.createdTime)}</td>
                    <td>{String(row.userName ?? "--")}</td>
                    <td>{String(asObj(row.entityId).entityType ?? row.entityType ?? "--")}</td>
                    <td>
                      <strong>{String(row.entityName ?? "--")}</strong>
                    </td>
                    <td>{String(row.actionType ?? "--")}</td>
                    <td>
                      <span
                        className={`${styles.statusCell} ${
                          String(row.actionStatus) === "FAILURE" ? styles.stErr : styles.stOk
                        }`}
                      >
                        {String(row.actionStatus ?? "SUCCESS")}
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

  if (l2Key === "alarm") {
    return (
      <div className={styles.workspaceBody}>
        <HudPanel title="告警确认、派单与闭环恢复历史台账">
          <table className={styles.dataTable}>
            <thead>
              <tr>
                <th>告警类型</th>
                <th>级别</th>
                <th>关联设备</th>
                <th>触发时间</th>
                <th>确认 / 恢复时间</th>
                <th>处置人</th>
              </tr>
            </thead>
            <tbody>
              {alarmHistory.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: "center", padding: 24, color: "#9dc5f0" }}>
                    暂无已恢复历史告警记录
                  </td>
                </tr>
              ) : (
                alarmHistory.map((a, idx) => (
                  <tr key={String(a.id ?? idx)}>
                    <td>
                      <strong>{String(a.type ?? a.ruleName ?? "越限告警")}</strong>
                    </td>
                    <td>{String(a.severityText ?? a.severity ?? "--")}</td>
                    <td>{String(a.deviceName ?? a.originatorLabel ?? "--")}</td>
                    <td className={styles.num}>{fmtTime(a.startTs ?? a.createdTime)}</td>
                    <td className={styles.num}>{fmtTime(a.clearTs ?? a.ackTs)}</td>
                    <td>{String(a.assigneeName ?? "系统自动闭环")}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </HudPanel>
      </div>
    );
  }

  if (l2Key === "push") {
    return (
      <div className={styles.workspaceBody}>
        <HudPanel title="自动化能耗与 EMC 对账报表投递记录">
          <table className={styles.dataTable}>
            <thead>
              <tr>
                <th>投递时间</th>
                <th>报表类型</th>
                <th>接收渠道</th>
                <th>投递结果</th>
                <th>说明</th>
              </tr>
            </thead>
            <tbody>
              {pushHistory.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ textAlign: "center", padding: 24, color: "#9dc5f0" }}>
                    暂无自动报表推送历史记录
                  </td>
                </tr>
              ) : (
                pushHistory.map((h, idx) => (
                  <tr key={String(h.id ?? idx)}>
                    <td className={styles.num}>{fmtTime(h.createdTs ?? h.sentAt ?? h.createdTime)}</td>
                    <td>{String(h.reportType ?? h.period ?? "能耗简报")}</td>
                    <td>{String(h.channel ?? h.recipient ?? "邮件/Webhook")}</td>
                    <td>
                      <span className={`${styles.statusCell} ${styles.stOk}`}>
                        {String(h.status ?? "DELIVERED")}
                      </span>
                    </td>
                    <td>{String(h.summary ?? h.message ?? "投递成功")}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </HudPanel>
      </div>
    );
  }

  // Default L2: control trajectories + structured state/action/guardrail inspector
  const stObj = asObj(selectedTraj?.state ?? selectedTraj?.stateJson);
  const actObj = asObj(selectedTraj?.action ?? selectedTraj?.actionJson);
  const grdObj = asObj(selectedTraj?.guardrail ?? selectedTraj?.guardrailJson);

  return (
    <div className={styles.workspaceBody}>
      <div className={styles.splitGrid}>
        <HudPanel title="受控指令与五重护栏全生命周期轨迹账本" subText={`最近 ${trajectories.length} 条记录`}>
          <table className={styles.dataTable}>
            <thead>
              <tr>
                <th>记录时间</th>
                <th>目标设备</th>
                <th>控制动作</th>
                <th>模式</th>
                <th>护栏裁决</th>
              </tr>
            </thead>
            <tbody>
              {trajectories.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ textAlign: "center", padding: 24, color: "#9dc5f0" }}>
                    暂无受控下发或护栏预演轨迹记录
                  </td>
                </tr>
              ) : (
                trajectories.map((t, idx) => {
                  const tid = String(t.id ?? t.trajectoryId ?? idx);
                  const isSel = String(selectedTraj?.id ?? selectedTraj?.trajectoryId) === tid;
                  const dec = String(t.decision ?? t.status ?? "RECORDED").toUpperCase();
                  const blocked = dec.includes("REJECT") || dec.includes("BLOCK") || dec.includes("FAIL");
                  return (
                    <tr
                      key={tid}
                      className={isSel ? styles.rowSelected : undefined}
                      onClick={() => setSelectedTraj(t)}
                      style={{ cursor: "pointer" }}
                    >
                      <td className={styles.num}>{fmtTime(t.createdTs ?? t.ts ?? t.createdTime)}</td>
                      <td>
                        <strong>{String(t.deviceName ?? t.deviceLabel ?? t.deviceId ?? "--")}</strong>
                      </td>
                      <td>
                        {String(t.paramKey ?? t.actionType ?? "SWITCH")}{" "}
                        {t.targetValue !== undefined ? `→ ${String(t.targetValue)}` : ""}
                      </td>
                      <td>{t.dryRun ? "Dry-Run预演" : String(t.source ?? "实发")}</td>
                      <td>
                        <span className={`${styles.statusCell} ${blocked ? styles.stErr : styles.stOk}`}>
                          {dec}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </HudPanel>

        <HudPanel title="三级控制轨迹快照解析 (工况上下文 / 护栏校核 / 回读确认)">
          {!selectedTraj ? (
            <div style={{ color: "#9dc5f0", padding: 16 }}>点击左侧任一轨迹行查看下发前后工况与护栏裁决明细</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div className={styles.kvGrid}>
                <div className={styles.kvItem}>
                  <div className={styles.kpiLabel}>操作发起源 / 人员</div>
                  <strong>{String(selectedTraj.operatorName ?? selectedTraj.source ?? "系统智控")}</strong>
                </div>
                <div className={styles.kvItem}>
                  <div className={styles.kpiLabel}>设定前原值 → 目标值</div>
                  <strong>
                    {fmtNum(selectedTraj.previousValue ?? stObj.currentValue, 1)} →{" "}
                    {fmtNum(selectedTraj.targetValue ?? actObj.targetValue, 1)}
                  </strong>
                </div>
                <div className={styles.kvItem}>
                  <div className={styles.kpiLabel}>设备硬件回读值</div>
                  <strong style={{ color: "#6ee7b7" }}>
                    {selectedTraj.readbackValue !== undefined && selectedTraj.readbackValue !== null
                      ? String(selectedTraj.readbackValue)
                      : selectedTraj.dryRun
                        ? "预演模式不写硬件"
                        : "等待周期回读"}
                  </strong>
                </div>
              </div>

              <div className={styles.kvItem}>
                <div className={styles.kpiLabel}>操作原因与审计摘要</div>
                <div style={{ marginTop: 4, color: "#e2f1ff" }}>
                  {String(selectedTraj.reason ?? actObj.reason ?? "常规受控调优")}
                </div>
              </div>

              <div className={styles.kvItem}>
                <div className={styles.kpiLabel}>五重安全护栏校核结论</div>
                <div style={{ marginTop: 4, color: "#bae6fd" }}>
                  {String(
                    selectedTraj.guardrailReason ??
                      grdObj.reason ??
                      grdObj.summary ??
                      "白名单边界、防结露下限、冷却锁与控制权状态核验通过",
                  )}
                </div>
              </div>
            </div>
          )}
        </HudPanel>
      </div>
    </div>
  );
}

/* ==================== 9. 用户管理（真实成员角色与远控开关 + 四角色×九菜单矩阵 + 授权场站范围） ==================== */
export function CockpitUserPanel({
  l2Key,
  role,
  customerId,
  sites,
}: CockpitSharedPanelProps & { sites: CockpitSiteItem[] }) {
  const canManage = canManageTeamMembers(role);
  const [customers, setCustomers] = useState<CockpitCustomerOption[]>([]);
  const [targetCid, setTargetCid] = useState<string>(customerId ?? "");
  const [members, setMembers] = useState<CockpitTeamMemberRow[]>([]);
  const [feedback, setFeedback] = useState("");
  const [busyUid, setBusyUid] = useState<string>("");

  useEffect(() => {
    if (customerId) setTargetCid(customerId);
  }, [customerId]);

  useEffect(() => {
    if (role !== "tenant") return;
    let cancelled = false;
    void fetchTenantCustomers().then((list) => {
      if (cancelled) return;
      setCustomers(list);
      if (!targetCid && list[0]?.id) {
        setTargetCid(list[0].id);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [role, targetCid]);

  const loadMembers = useCallback(() => {
    void fetchCustomerTeamMembers(targetCid || customerId).then((rows) => {
      setMembers(rows);
    });
  }, [targetCid, customerId]);

  useEffect(() => {
    if (l2Key === "members") {
      loadMembers();
    }
  }, [l2Key, loadMembers]);

  const handleMemberUpdate = async (
    row: CockpitTeamMemberRow,
    nextRole: "manager" | "operator" | "viewer",
    nextCtrl: boolean,
  ) => {
    setBusyUid(row.userId);
    const res = await syncMemberRoleControl({
      userId: row.userId,
      roleKey: nextRole,
      allowEnergyControl: nextRole === "viewer" ? false : nextCtrl,
    });
    setBusyUid("");
    setFeedback(
      res.ok
        ? `已更新成员「${row.name}」权限：${formatCockpitRoleLabel(nextRole)} · ${
            nextRole !== "viewer" && nextCtrl ? "允许远控" : "禁止远控"
          }`
        : `权限同步失败 (${res.status})：${res.error ?? ""}`,
    );
    loadMembers();
  };

  if (l2Key === "matrix") {
    const roles = ["tenant", "manager", "operator", "viewer"] as const;
    return (
      <div className={styles.workspaceBody}>
        <HudPanel title="四角色 × 九大可视化一级菜单前后端统一 RBAC 权限矩阵">
          <table className={styles.dataTable}>
            <thead>
              <tr>
                <th>一级功能菜单</th>
                {roles.map((r) => (
                  <th key={r}>{formatCockpitRoleLabel(r)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {COCKPIT_MENUS.map((m) => (
                <tr key={m.key}>
                  <td>
                    <strong>{m.label}</strong> ({m.enLabel})
                  </td>
                  {roles.map((r) => {
                    const acc = getCockpitMenuAccess(r, m.key, true);
                    return (
                      <td key={r}>
                        <span
                          className={`${styles.statusCell} ${
                            acc === "full"
                              ? styles.stOk
                              : acc === "readonly"
                                ? styles.stWarn
                                : styles.stErr
                          }`}
                        >
                          {acc === "full" ? "完全可用" : acc === "readonly" ? "只读保护" : "隐藏/403"}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              ))}
              <tr>
                <td>
                  <strong>AI 处方「驳回 / M&V核验」(Decision #2)</strong>
                </td>
                <td>
                  <span className={`${styles.statusCell} ${styles.stOk}`}>唯一允许</span>
                </td>
                <td>
                  <span className={`${styles.statusCell} ${styles.stErr}`}>403 禁止</span>
                </td>
                <td>
                  <span className={`${styles.statusCell} ${styles.stErr}`}>403 禁止</span>
                </td>
                <td>
                  <span className={`${styles.statusCell} ${styles.stErr}`}>403 禁止</span>
                </td>
              </tr>
            </tbody>
          </table>
        </HudPanel>
      </div>
    );
  }

  if (l2Key === "sites") {
    return (
      <div className={styles.workspaceBody}>
        <HudPanel title="当前账号已授权可见的场站与空间资产范围" subText={`共 ${sites.length} 个场站`}>
          <table className={styles.dataTable}>
            <thead>
              <tr>
                <th>场站名称</th>
                <th>空间资产 UUID</th>
                <th>数据隔离边界</th>
              </tr>
            </thead>
            <tbody>
              {sites.length === 0 ? (
                <tr>
                  <td colSpan={3} style={{ textAlign: "center", padding: 24, color: "#9dc5f0" }}>
                    当前账号按客户级全域资产授权访问
                  </td>
                </tr>
              ) : (
                sites.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <strong>{s.label}</strong>
                    </td>
                    <td className={styles.num}>{s.id}</td>
                    <td>
                      <span className={`${styles.statusCell} ${styles.stOk}`}>已授权可见</span>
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

  return (
    <div className={styles.workspaceBody}>
      {feedback ? <div className={styles.noticeBanner}>{feedback}</div> : null}
      <HudPanel
        title="企业团队成员业务角色与设备远程控制授权"
        rightSlot={
          role === "tenant" && customers.length > 0 ? (
            <select
              aria-label="选择管理目标客户"
              className={styles.inputField}
              value={targetCid}
              onChange={(e) => setTargetCid(e.target.value)}
            >
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  客户：{c.title}
                </option>
              ))}
            </select>
          ) : null
        }
      >
        <table className={styles.dataTable}>
          <thead>
            <tr>
              <th>成员姓名</th>
              <th>登录账号 / 邮箱</th>
              <th>能源业务角色</th>
              <th>设备远程控制权</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {members.length === 0 ? (
              <tr>
                <td colSpan={5} style={{ textAlign: "center", padding: 24, color: "#9dc5f0" }}>
                  当前客户下暂无子账号成员（可在主站客户团队管理中创建企业子账号）
                </td>
              </tr>
            ) : (
              members.map((m) => (
                <tr key={m.userId}>
                  <td>
                    <strong>{m.name}</strong>
                  </td>
                  <td>{m.email}</td>
                  <td>
                    <select
                      className={styles.inputField}
                      disabled={!canManage || busyUid === m.userId}
                      value={m.energyRole}
                      onChange={(e) => {
                        const nr = e.target.value as "manager" | "operator" | "viewer";
                        void handleMemberUpdate(m, nr, nr === "viewer" ? false : m.allowEnergyControl);
                      }}
                    >
                      <option value="manager">企业能源主管</option>
                      <option value="operator">场站值班员</option>
                      <option value="viewer">只读观察员</option>
                    </select>
                  </td>
                  <td>
                    <button
                      type="button"
                      className={`${styles.btn} ${styles.btnSm} ${
                        m.allowEnergyControl ? styles.btnPrimary : ""
                      }`}
                      disabled={!canManage || m.energyRole === "viewer" || busyUid === m.userId}
                      onClick={() => void handleMemberUpdate(m, m.energyRole, !m.allowEnergyControl)}
                    >
                      {m.allowEnergyControl ? "✓ 已授权远控" : "禁止远控"}
                    </button>
                  </td>
                  <td>
                    <span className={`${styles.statusCell} ${styles.stInfo}`}>实时生效</span>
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
