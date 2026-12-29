import { rowAction, TbDetailRow } from "../../components/TbListRow";
import { TbInput, TbSelect } from "@/components/TbFields";
import { useCockpitFlow } from "./CockpitFlow";
import {
  DeviceDiagnosticTracePanel,
  TechHelpIcon,
  incidentKindBadgeText,
  resolveIncidentDualCopy,
  type TelemetryIncidentItem,
} from "./DeviceDiagnosticTracePanel";
import { EmcTrial, EvidenceMetrics, evidenceValue as measure, exportEvidence } from "./EmcTrial";
import {
  chinaDate, chinaTime, electricBills, fetchCleanFeatures, fetchRollup, inletTotal, numberOf, periodWindow,
  recentPoints, rows as evidenceRows, shares, verifiedAmounts, verifiedRows, type Row as EnergyRow, type Period,
} from "./energy-evidence";
import evidence from "./EnergyEvidence.module.css";
import { useCallback, useEffect, useState, useLayoutEffect, useRef } from "react";
import {
  cockpitRequest,
  fetchScopeSummary,
  type CockpitCustomerOption,
  type CockpitSiteItem,
  type CockpitTeamMemberRow,
  evaluateDemandOptimization,
  fetchAiPatrolConfig,
  fetchFreshnessPolicyConfig,
  fetchProjectRemoteSwitchConfig,
  fetchAiPatrolOverview,
  fetchAlarmEvents,
  fetchTelemetryIncidents,
  fetchBillingSummary,
  fetchCockpitPlatformTitle,
  fetchControlTrajectories,
  fetchCustomerTeamMembers,
  fetchDemandWindow,
  fetchPlatformAuditLogs,
  fetchReportPushConfig,
  fetchReportPushHistory,
  fetchShadowLedger,
  fetchSitePolicy,
  fetchTenantCustomers,
  fetchTuningSpecs,
  readCachedCockpitPlatformTitle,
  saveAiPatrolConfig,
  saveFreshnessPolicyConfig,
  saveProjectRemoteSwitchConfig,
  saveCockpitPlatformTitle,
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
import {
  assignedRole, policyDiff, policyFields, policyLabels, profiles, receiptOf, sameMember,
  scheduleKeys, siteResponse, effectiveTariff, periodLabel, priceText, validAdminId, type AdminData, type CustomerRole,
} from "./admin-fields";
import admin from "./AdminPanels.module.css";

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

/* ==================== 5. 能耗能效（综合能耗 / 分项区域 / 峰谷需量 / 15m体检 / 同源主站看板） ==================== */
export function CockpitEnergyPanel(props: CockpitSharedPanelProps) {
  const flow = useCockpitFlow();
  const [period, setPeriod] = useState<Period>("month");
  const [revision, refresh] = useState(0);
  const { siteId: site, l2Key, role, customerId } = props;
  const [embedded, embed] = useState("");
  if (!site || site === "all") return <div className={styles.noticeBanner}>先选择具体项目空间或资产，避免合并不同计量边界。</div>;
  if (l2Key === "boards") {
    if (props.sceneReadonly || flow.sceneReadonly || flow.sceneMatches === false || role === "viewer" || flow.scopeType === "asset") {
      return <div className={styles.noticeBanner}>当前范围为只读或独立资产，主站看板可能切换范围或写入数据。
        <button className={styles.btn} onClick={() => flow.go("energy","overview")}>查看本范围能耗</button></div>;
    }
    const links = role === "tenant" ? [
      ["运营总览", "/ops-overview"], ["电费对账", "/billing-center"], ["告警诊断", "/alarm-center"], ["AI 巡检", "/ai-patrol"],
    ] as const : [["企业综合能耗", "/home"]] as const;
    const path = links.find(([, path]) => path === embedded)?.[1];
    return <div className={styles.workspaceBody}><HudPanel title="主站专业看板" subText="主站独立选择统计范围，打开后请核对项目空间"
      rightSlot={<div className={styles.pillBar}>{links.map(([title, url]) =>
        <button key={url} className={styles.btn} onClick={() => embed(url)}>{title}</button>)}
        {path && <a href={path} className={styles.btn} target="_blank" rel="noreferrer">新窗口打开 ↗</a>}</div>}>
      {path ? <iframe title="主站专业能源看板" src={path} style={{width:"100%", height:"calc(100vh - 210px)",border:0}}/> :
        "请选择要打开的专业模块。主站权限与数据范围由主站独立校验。"}
    </HudPanel></div>;
  }
  const scope = flow.scopeType;
  return <div className={styles.workspaceBody + " " + evidence.page}>
    <div className={evidence.toolbar}>
      <strong>{props.siteName || site} · {scope === "asset" ? "本资产及下级" :
        l2Key === "efficiency" ? "项目空间特征与实时能效" : "项目空间及下级"}</strong>
      {scope === "site" && ["overview","subitem"].includes(l2Key) && <div className={styles.pillBar}>
        {([["day","今日"],["week","近 7 日"],["month","近 30 日"],["year","近 365 日"]] as const).map(([key,label]) =>
          <button key={key} className={styles.btn + (period === key ? " " + styles.btnPrimary : "")}
            aria-pressed={period === key} onClick={() => setPeriod(key)}>{label}</button>)}
      </div>}
      <button className={styles.btn} onClick={() => refresh(n => n+1)}>刷新</button>
    </div>
    <EnergyDetail key={[site,customerId,scope,l2Key,period,revision].join("/")} site={site}
      customer={customerId} tab={l2Key} period={period}/>
  </div>;
}

function EnergyDetail({ site, customer, tab, period }: {
  site: string; customer?: string | null; tab: string; period: Period;
}) {
  const { scopeType, go, canVisit } = useCockpitFlow();
  const [comp, setComp] = useState<EnergyRow | null>(null);
  const [summary, setSummary] = useState<EnergyRow | null>(null);
  const [demand, setDemand] = useState<EnergyRow | null>(null);
  const [features, setFeatures] = useState<EnergyRow | null>(null);
  const [state, setState] = useState("正在核对计量范围…");
  useEffect(() => {
    let active = true;
    async function read() {
      if (scopeType === "asset" || tab === "efficiency" || tab === "tou") {
        const [summaryRes, dq, power] = await Promise.all([
          fetchScopeSummary(site, customer, scopeType),
          scopeType === "site" ? fetchCleanFeatures(site) : null,
          scopeType === "site" && tab === "tou" ? fetchDemandWindow(site) : null,
        ]);
        if (!active) return;
        const scope = asObj(summaryRes.data?.scope);
        if (summaryRes.ok && (scope.id === site || scope.requestedId === site) &&
            scope.type === scopeType && !summaryRes.data?.offlineFallback) {
          setSummary(summaryRes.data);
        }
        setFeatures(dq);
        if (power?.ok && power.data?.siteId === site && power.data.ok === true) setDemand(power.data);
      } else {
        const report = await fetchRollup(site, periodWindow(period));
        if (!active) return;
        setComp(report);
      }
      setState("");
    }
    void read().catch(e => { if (active) setState(e instanceof Error ? e.message : "计量读取失败，请重试。"); });
    return () => {active = false;};
  }, [site, customer, tab, scopeType, period]);
  if (state) return <div className={styles.noticeBanner} role="status">{state}</div>;

  const detail = asObj(summary?.instant);
  const instant = (key:string) => {
    const metric = asObj(detail[key]);
    const ts = numberOf(metric.ts);
    return metric.freshness === "FRESH" && ts != null && ts > 0 && ts <= (numberOf(summary?.asOfTs) ?? 0)
      ? numberOf(metric.value) : null;
  };
  const points = recentPoints(features, site, 24);
  const readings = points.filter(p => numberOf(p.row.inletPowerKw) != null);
  const fmtTs = (ts:number) => chinaTime(ts).slice(5);
  if (scopeType === "asset" || tab === "efficiency") {
    const validHeat = instant("coolingPowerKw") != null || instant("heatingPowerKw") != null;
    const scop = validHeat && instant("inletActivePowerKw") != null ? instant("systemScop") : null;
    return <>
      <HudPanel title="当前供能与用电" subText={summary ? "北京时间 " + chinaTime(summary.asOfTs) + " · 缺报或过期显示 —" : "未取得当前范围实时记录"}>
        <EvidenceMetrics values={[
          ["电功率", measure(instant("inletActivePowerKw")), "kW"],
          ["供冷功率", measure(instant("coolingPowerKw")), "kW"],
          ["供热功率", measure(instant("heatingPowerKw")), "kW"],
          ["即时能效比", measure(scop)],
        ]}/>
      </HudPanel>
      {scopeType === "asset" ? <div className={styles.noticeBanner}>当前为独立资产。历史用量、需量和特征记录仅支持项目空间查询，暂不引用上级项目空间。</div> :
        <HudPanel title="近 24 小时 · 15 分钟采集体检" subText="只读查询仅返回质量标记为 0 的样本，缺口可能是缺测或未通过检查">
          <div className={evidence.toolbar}>
            {features && <RingChart size={104} percent={points.length/96*100} mainText={points.length + " / 96"} subText="返回时段" color="#6ee7b7"/>}
            <div>{!features ? "特征记录暂不可用。" : points.length ? "最近合格记录 " + chinaTime(points.at(-1)?.ts) : "近 24 小时没有可用记录。"}
              <p>合格标记未排除所有默认值。特征表只供排查，不作合同计量。</p></div>
          </div>
          {points.length > 0 && <table className={styles.dataTable}>
            <thead><tr><th>北京时间</th><th className="tb-number">近期上报 / 设备</th><th className="tb-number">进线功率 kW</th><th className="tb-number">供回水温差 °C</th><th className="tb-number">总分表偏差</th></tr></thead>
            <tbody>{[...points].reverse().map(({ts,row:r}) => <TbDetailRow title="用能特征详情" key={ts}><td>{fmtTs(ts)}</td>
              <td className="tb-number">{measure(r.freshDevices,0)} / {measure(r.totalDevices,0)}</td><td className="tb-number">{measure(r.inletPowerKw)}</td><td className="tb-number">{measure(r.deltaTC)}</td>
              <td className="tb-number">{numberOf(r.inletPowerKw) != null && numberOf(r.subMetersPowerKw) != null && numberOf(r.meterImbalancePct) != null ? measure(r.meterImbalancePct)+"%" : "—"}</td>
            </TbDetailRow>)}</tbody></table>}
        </HudPanel>}
    </>;
  }
  if (tab === "tou") {
    const measured = ["TELEMETRY_15M","SITE_ASSET_15M"].includes(String(demand?.dataSource)) && (numberOf(demand?.meteredDeviceCount) ?? 0) > 0;
    const kw = measured ? numberOf(demand?.currentWindowAvgKw) : null;
    const predicted = measured ? numberOf(demand?.predictedWindowEndKw) : null;
    const limit = numberOf(demand?.contractDemandKw);
    const remaining = predicted != null && limit != null ? limit - predicted : null;
    const tips = demand?.dataSource === "TELEMETRY_LATEST" ? "只有最新点，窗口均值和预测暂缺。" : "缺少可核对的窗口样本。";
    return <>
      <EvidenceMetrics values={[
        ["本窗口均值",measure(kw),"kW"],["窗口末预测",measure(predicted),"kW"],
        ["策略需量上限",measure(limit),"kW"],["预测余量",measure(remaining),"kW"],
      ]}/>
      <div className={styles.noticeBanner}>{measured ? "15 分钟窗口按功率样本估计，负余量表示预测超限。" : tips}
        电价跟随费率方案，需量上限请与供电合同核对。
        {canVisit("config") && <button className={styles.btn} onClick={() => go("config","policy")}>核对策略</button>}</div>
      <div className={styles.splitGrid}>
        <HudPanel title="近 24 小时进线功率" subText="只展示有记录的合格时段，单位 kW">
          {readings.length ? <BarTrendChart data={readings.map(p => ({ label: fmtTs(p.ts).slice(-5), value: numberOf(p.row.inletPowerKw)! }))} unit="kW" height={210}/> : "暂无可用功率记录"}
        </HudPanel>
        <HudPanel title="当前策略" subText={priceText(demand?.tariffPriceCnyPerKwh) === "—" ? "当前电价不可用" :
          periodLabel(demand?.touPeriod) + " · " + priceText(demand?.tariffPriceCnyPerKwh) + " 元/kWh"}>
          {kw != null && limit != null && limit > 0 ? <GaugeChart value={kw} max={limit} unit="kW" label="窗口均值 / 策略上限" color={kw>limit ? "#ff9774" : "#58cfff"}/> : "缺少需量或策略记录"}
          {canVisit("emc") && <button className={styles.btn} onClick={() => go("emc","demand")}>比较基本电费</button>}
        </HudPanel>
      </div>
    </>;
  }
  const devices = evidenceRows(comp?.devices);
  const counted = devices.filter(d => d.counted === true && numberOf(d.usage) != null);
  const kpi = asObj(comp?.kpi);
  const kinds = evidenceRows(comp?.byKind);
  const electric = kinds.find(r => r.code === "elec" && (r.unit === "kW·h" || r.unit === "kWh"));
  const completedHours = Math.floor((Number(comp?.to) - Number(comp?.from))/3_600_000);
  const partial = counted.filter(d => d.virtual !== true && (numberOf(d.hours) ?? 0) < completedHours);
  const scopeLine = <div className={styles.noticeBanner}>
    {chinaTime(comp?.from)} 至 {chinaTime(comp?.to)} · 北京时间 · {counted.length} 块表计纳入汇总。
    {comp?.partial ? "今日尚未结束。" : ""} 总表和分表不重复相加，费用为品种单价估算。
    {!!partial.length && <div style={{color:"#ffcd88"}}>{partial.length} 块表的小时记录不足，合计仅代表已取得的用量。</div>}
    {Array.isArray(comp?.warnings) && comp.warnings.map((w,i) => <div key={i}>{String(w)}</div>)}
  </div>;
  if (!counted.length) return <>{scopeLine}<p>该时段未返回有效表计用量。接口可能略过零用量，无法据此判定没有用能。</p></>;
  if (tab === "subitem") {
    const dim = asObj(comp?.byDimension);
    const rank = (list: unknown) => evidenceRows(list).filter(r => numberOf(r.tce) != null).map(r =>
      ({label:String(r.name || "未命名"), value:numberOf(r.tce)!})).sort((a,b) => b.value-a.value);
    return <>{scopeLine}
      <div className={styles.splitGridEqual}>
        {([["分项",rank(dim.item)],["区域",rank(dim.area)]] as const).map(([name,items]) =>
          <HudPanel title={name+"能耗排名"} subText="折标煤 tce" key={name}>
            {items.length ? <HorizontalRankBars rows={items} unit="tce"/> : "暂无关联记录"}
          </HudPanel>)}
      </div>
      <HudPanel title="表计明细" subText="只对实物电表提供同期试算">
        <table className={styles.dataTable}><thead><tr><th>表计</th><th>口径</th><th>品种</th><th className="tb-number">用量</th><th className="tb-number">有效小时</th><th className="tb-number">标煤 tce</th><th className="tb-number">估算费用 元</th><th>操作</th></tr></thead>
          <tbody>{devices.map((d,i) => {
            const calculate = canVisit("emc") && d.counted && d.kind === "elec" && d.virtual === false && typeof d.id === "string" ?
              () => go("emc", "saving", { deviceId: String(d.id) }) : undefined;
            return <TbDetailRow key={String(d.id ?? i)} title="表计详情" onOpen={calculate}>
            <td>{String(d.label || d.name || d.id)}</td><td>{d.counted ? "计入" : "仅展示"}{d.virtual ? " · 填报" : ""}</td>
            <td>{String(d.kindName || d.kind || "—")}</td><td className="tb-number">{measure(d.usage,3)} {String(d.unit || "")}</td>
            <td className="tb-number">{d.virtual ? "—" : measure(d.hours,0)}</td><td className="tb-number">{measure(d.tce,4)}</td><td className="tb-number">{measure(d.cost)}</td>
            <td>{calculate ?
              <button className={styles.btn} onClick={calculate}>试算</button> : "—"}</td>
          </TbDetailRow>;
          })}</tbody>
        </table>
      </HudPanel>
    </>;
  }
  const trend = evidenceRows(comp?.series).flatMap(r => {
    const n = numberOf(asObj(r.byKind).elec);
    return n == null ? [] : [{label:String(r.bucket).slice(-5),value:n}];
  });
  const segments = kinds.filter(k => (numberOf(k.tce) ?? 0) > 0).map(k => ({
    name:String(k.name || k.code),value:numberOf(k.tce)!,color:String(k.color || "#38bdf8"),
  }));
  return <>{scopeLine}
    <EvidenceMetrics values={[
      ["区间用电",measure(electric?.usage),"kWh"], ["综合能源费用估算",measure(kpi.cost),"元"],
      ["折标煤",measure(kpi.tce,3),"tce"], ["折算碳排放",measure(kpi.co2,3),"tCO₂"],
    ]}/>
    <div className={styles.splitGrid}>
      <HudPanel title="用电量趋势" subText="仅展示有电量记录的时段" rightSlot={<button className={styles.btn} onClick={() => go("energy","subitem")}>表计明细</button>}>
        {trend.length ? <BarTrendChart data={trend} unit="kWh" height={210}/> : "暂无用电记录"}
        {counted.some(d => d.virtual) && <p>手工填报量按区间起始日展示，无法还原小时分布。</p>}
      </HudPanel>
      <HudPanel title="能源构成" subText="按折标煤占比">
        {segments.length ? <DonutChart segments={segments} centerLabel={measure(kpi.tce,2)} centerSub="总标煤 tce"/> : null}
        <table className={styles.dataTable}>
          <thead><tr><th>品种</th><th className="tb-number">用量</th><th className="tb-number">标煤 tce</th><th className="tb-number">估算费用 元</th></tr></thead>
          <tbody>{kinds.map((k,i) => <TbDetailRow title="分项用能详情" key={i}><td>{String(k.name || k.code)}</td><td className="tb-number">{measure(k.usage)} {String(k.unit || "")}</td><td className="tb-number">{measure(k.tce,3)}</td><td className="tb-number">{measure(k.cost)}</td></TbDetailRow>)}</tbody>
        </table>
      </HudPanel>
    </div>
  </>;
}

/* ==================== 6. EMC 节能 ==================== */
export function CockpitEmcPanel(props: CockpitSharedPanelProps) {
  const flow = useCockpitFlow();
  const { siteId: site, customerId, l2Key, role } = props;
  if (!site || site === "all" || flow.scopeType !== "site") {
    return <div className={styles.noticeBanner}>合同计量须绑定具体场站。本资产缺少独立核算范围，未引用上级节费或账单。
      <button className={styles.btn} onClick={() => flow.go("energy","overview")}>查看当前范围</button></div>;
  }
  const label = props.siteName || site;
  const readonly = !!(flow.sceneReadonly || flow.sceneMatches === false || props.sceneReadonly || role === "viewer" || role === "operator");
  return <div className={styles.workspaceBody + " " + evidence.page}
    key={[site,customerId,l2Key,role,readonly,flow.focus.prescriptionId].join("/")}>
    <div className={evidence.toolbar}><strong>{label} · {l2Key === "saving" ? "含下级，按选定电表" :
      l2Key === "demand" ? "独立参数试算" : "直属项目空间记录"}</strong>
      <button className={styles.btn} onClick={() => flow.go("energy","overview")}>查看能耗</button>
      {l2Key !== "saving" && <button className={styles.btn} onClick={() => flow.go("emc","saving")}>同表试算</button>}
    </div>
    {l2Key === "saving" ? <EmcTrial site={site} label={label} customer={customerId}/> :
      l2Key === "demand" ? <DemandTrial readonly={readonly}/> :
      l2Key === "billing" ? <SiteBills site={site} customer={customerId}/> :
      <EmcLedger site={site} label={label} customer={customerId} allowShadow={!readonly && role === "tenant" &&
        /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(site)}/>}
  </div>;
}

const demandFields = {
  transformerCapacityKva:"变压器容量（kVA）", capacityPrice:"容量电价（元/kVA·月）",
  demandPrice:"需量电价（元/kW·月）", ratifiedDemandKw:"申报需量（kW）", actualMaxDemandKw:"月实测最大需量（kW）",
  tolerance:"容差（%）", overPriceFactor:"超约计价倍数",
};

function DemandTrial({readonly}: {readonly:boolean}) {
  const [mode,setMode] = useState<"capacity" | "demand">("capacity");
  const [form,setForm] = useState<Partial<Record<keyof typeof demandFields,string>>>({});
  const [result,setResult] = useState<EnergyRow | null>(null);
  const [busy,setBusy] = useState(false);
  const [feedback,setFeedback] = useState("");
  const keys = Object.keys(demandFields) as (keyof typeof demandFields)[];
  const reset = () => {setResult(null); setFeedback("");};
  async function calculate() {
    if (readonly || busy) return;
    reset();
    if (keys.some(k => {
      const v = numberOf(form[k]);
      return v == null || v < 0 || (k === "overPriceFactor" ? v <= 1 : k === "tolerance" ? v > 100 :
        k !== "actualMaxDemandKw" && v === 0);
    })) {
      setFeedback("请填写全部合同参数，容差在 0 至 100 之间，超约倍数应大于 1。");return;
    }
    setBusy(true);
    try {
      const res = await evaluateDemandOptimization({
        currentMode: mode, transformerCapacityKva:Number(form.transformerCapacityKva), capacityPrice:Number(form.capacityPrice),
        demandPrice:Number(form.demandPrice), ratifiedDemandKw:Number(form.ratifiedDemandKw), actualMaxDemandKw:Number(form.actualMaxDemandKw),
        tolerance:Number(form.tolerance)/100, overPriceFactor:Number(form.overPriceFactor),
      });
      if (res.ok && res.data?.ok === true && res.data.currentMode === mode) setResult(res.data);
      else setFeedback("未取得基本电费比选结果，请检查参数重试。");
    } finally {setBusy(false);}
  }
  const plans = result ? ([
    ["按容量",result.capacityPlanYuan],["按最大需量",result.actualDemandPlanYuan],["按申报需量",result.ratifiedDemandPlanYuan],
  ] as const).flatMap(([label,value]) => numberOf(value) == null ? [] : [{label,value:numberOf(value)!}]) : [];
  return <div className={styles.splitGridEqual}>
    <HudPanel title="基本电费比选" subText="手工输入当月数据，不改计费方式">
      <div className={styles.formGrid}>
        <label className={styles.fieldLabel}>当前计费方式<TbSelect className={styles.inputField} disabled={busy || readonly} value={mode}
          onChange={e => {reset();setMode(e.target.value === "capacity" ? "capacity" : "demand");}}>
          <option value="capacity">按容量</option><option value="demand">按申报需量</option>
        </TbSelect></label>
        {keys.map(k => <label key={k} className={styles.fieldLabel}>{demandFields[k]}
          <TbInput type="number" step="any" min={0} className={styles.inputField} disabled={busy || readonly} value={form[k] ?? ""}
            onChange={e => {reset();setForm({...form,[k]:e.target.value});}}/></label>)}
      </div>
      {readonly ? <p>当前权限只读。</p> :
        <button className={styles.btn} style={{marginTop:12}} disabled={busy} onClick={() => void calculate()}>
          {busy ? "比选中…" : "计算三种方案"}</button>}
      {feedback && <p role="status">{feedback}</p>}
    </HudPanel>
    <HudPanel title="月基本电费试算" subText="单位为元，全年按相同工况外推">
      {plans.length === 3 && <BarTrendChart data={plans} unit="元/月" height={160}/>}
      <EvidenceMetrics values={[
        ["建议申报需量",measure(result?.recommendedRatifiedDemandKw),"kW"],
        ["预计月节费",measure(result?.monthlySavingYuan),"元"],["全年外推",measure(result?.annualSavingYuan),"元"],
      ]}/>
      <p>{String(result?.summary || "填写合同价格与实测最大需量后比选。")}</p>
    </HudPanel>
  </div>;
}

type SiteEvidenceProps = {site:string; customer?:string|null};
function SiteBills({site,customer}: SiteEvidenceProps) {
  const [month,setMonth] = useState(() => chinaDate().slice(0,7));
  const [billing,setBilling] = useState<EnergyRow | null>(null);
  const [note,setNote] = useState("");
  useEffect(() => {
    let active = true;
    if (!month) return;
    void fetchBillingSummary(customer,month).then(res => {
      if (!active) return;
      if (!res.ok || res.data?.period !== month || !Array.isArray(res.data.items)) {
        setNote("账单读取失败或账期不一致。");return;
      }
      setBilling(res.data);setNote("");
    });
    return () => {active=false;};
  }, [customer,month]);
  const items = electricBills(billing,site,customer,month);
  const states: Record<string,string> = { draft:"草稿", issued:"已发单", paid:"已支付", void:"已作废" };
  return <>
    <EvidenceMetrics values={[
      ["一级表账单合计",measure(inletTotal(items,"amount")),"元"],
      ["其中电度费",measure(inletTotal(items,"energyFee")),"元"],
      ["其中基本费",measure(inletTotal(items,"basicFee")),"元"],
    ]}/>
    <HudPanel title="用电账单" subText="仅查看已有账单，独立于合同分成"
      rightSlot={<TbInput type="month" aria-label="账期" className={styles.inputField} value={month}
        onChange={e => {setBilling(null);setNote("");setMonth(e.target.value);}}/>}>
      <p>只合计已发单或已支付的一级电表。缺少金额、一级表身份不明或同表重复时，合计显示 —。</p>
      {!items.length ? <div role="status">{note || (!month ? "请选择账期。" : billing ? "当前项目空间该账期未返回电费账单。" : "正在读取账单…")}</div> :
      <table className={styles.dataTable}><thead><tr><th>账单号</th><th>计量点</th><th>表级</th><th>计价</th><th className="tb-number">用量</th>
        <th className="tb-number">电度费</th><th className="tb-number">基本费</th><th className="tb-number">力调费</th><th className="tb-number">附加费</th><th className="tb-number">总额（元）</th><th>状态</th></tr></thead>
        <tbody>{items.map((r,i) => <TbDetailRow title="电费账单详情" key={String(r.id ?? i)}><td>{String(r.billingNo || r.id || "—")}</td>
          <td>{String(r.deviceName || r.deviceId || "—")}</td><td>{Number(r.meterLevel)>0 ? String(r.meterLevel) : "—"}</td>
          <td>{String(r.rateType || "—")}</td><td className="tb-number">{measure(r.usage)} {String(r.unit || "")}</td>
          <td className="tb-number">{measure(r.energyFee)}</td><td className="tb-number">{measure(r.basicFee)}</td><td className="tb-number">{measure(r.powerFactorFee)}</td><td className="tb-number">{measure(r.surchargeFee)}</td>
          <td className="tb-number">{measure(r.amount)}</td><td>{states[String(r.status)] || String(r.status || "—")}</td></TbDetailRow>)}</tbody>
      </table>}
    </HudPanel>
  </>;
}

function EmcLedger({site,customer,label,allowShadow}: SiteEvidenceProps & { label:string; allowShadow:boolean }) {
  const {focus,canVisit,go} = useCockpitFlow();
  const [patrol,setPatrol] = useState<EnergyRow | null>(null);
  const [note,setNote] = useState("正在读取处方核验记录…");
  const [ledger,setLedger] = useState<EnergyRow | null>(null);
  const [shadowNote,setShadowNote] = useState("");
  const [busy,setBusy] = useState(false);
  const [id,select] = useState(focus.prescriptionId || "");
  const [share,setShare] = useState("");
  useEffect(() => {
    let active = true;
    void fetchAiPatrolOverview(site,customer).then(r => {
      if (!active) return;
      if (r.ok && r.data?.readOnly === true) {setPatrol(r.data);setNote("");}
      else setNote("无法核实本项目空间的处方记录。");
    });
    return () => {active=false;};
  },[site,customer]);
  async function loadShadow() {
    if (!allowShadow || busy) return;
    setBusy(true);setLedger(null);setShadowNote("");
    const r = await fetchShadowLedger(site,customer,72);
    setBusy(false);
    if (r.ok && Array.isArray(r.data?.items)) setLedger(r.data);
    else setShadowNote("影子账本读取失败。");
  }
  const records = verifiedRows(patrol,site,customer);
  const selected = records.find(r => r.id === id);
  const { yuan, kwh } = verifiedAmounts(selected);
  const pct = numberOf(share);
  const split = shares(yuan,pct);
  const points = recentPoints(ledger,site,72).filter(({row}) => numberOf(row.actualPowerKw) != null &&
    numberOf(row.shadowOptimalKw) != null).slice(-24);
  const exportRow = () => {
    if (!selected) return;
    exportEvidence("处方核验记录",[
      ["状态","处方月等效 · 合同签认待核对 · 分成仅供试算"],["导出时间",chinaTime(Date.now())],
      ["项目空间",label,site],["项目",String(selected.customerId || customer || "")],["处方",id,String(selected.title || "")],
      ["设备",String(selected.deviceName || ""),String(selected.deviceId || "")],
      ["基线期",String(selected.baselineFrom || ""),String(selected.baselineTo || "")],
      ["核验期",String(selected.verifyFrom || ""),String(selected.verifyTo || "")],
      ["核验时间",chinaTime(selected.verifiedAt)],["30 天等效节电 kWh",kwh],
      ["30 天等效节费 元",yuan],["服务商比例 %",pct],["服务商试算 元",split?.service],["业主试算 元",split?.owner],
    ]);
  };
  return <>
    <HudPanel title="已核验处方" subText="仅直属项目空间 · 30 天等效值 · 核验时段可能重叠，按单条试算">
      <p>处方状态由巡检系统提供。缺测也可能记为零，电量与金额均为零时保留待核对。</p>
      {!records.length ? <div role="status">{note || "本项目空间暂无可核对的已验证处方。可先读取同表两期用量试算。"}</div> :
        <table className={styles.dataTable}><thead><tr><th>处方 / 设备</th><th>基线期</th><th>核验期</th>
          <th className="tb-number">月等效节电 kWh</th><th className="tb-number">月等效节费 元</th><th>核验时间</th><th>选择</th></tr></thead>
          <tbody>{records.map(r => <tr key={String(r.id)} {...rowAction(() => select(String(r.id)), true)}><td>{String(r.title || r.id)}{r.deviceName ? " · " + String(r.deviceName) : null}</td>
            <td>{String(r.baselineWindow || "—")}</td><td>{String(r.verifyWindow || "—")}</td>
            <td className="tb-number">{measure(verifiedAmounts(r).kwh)}</td><td className="tb-number">{measure(verifiedAmounts(r).yuan)}</td><td>{chinaTime(r.verifiedAt)}</td>
            <td><button className={styles.btn} aria-pressed={id === r.id} onClick={() => select(String(r.id))}>{r.id === id ? "已选" : "试算"}</button></td>
          </tr>)}</tbody>
        </table>}
      {selected && canVisit("ai") && <button className={styles.btn} onClick={() => go("ai","prescriptions",{prescriptionId:id})}>查看处方依据</button>}
    </HudPanel>
    <HudPanel title="分成试算" subText="未接入合同签认凭据，暂不显示签认金额"
      rightSlot={<button className={styles.btn} disabled={!selected || (!!share && !split)} onClick={exportRow}>导出所选记录 CSV</button>}>
      <div className={evidence.toolbar}>
        <label>服务商比例（%） <TbInput aria-label="服务商比例" type="number" min={0} max={100} step="any" value={share}
          className={styles.inputField} onChange={e => setShare(e.target.value)} placeholder="按合同填写"/></label>
        {[80,70,60,50].map(r => <button key={r} className={styles.btn} onClick={() => setShare(String(r))}>{r}%</button>)}
      </div>
      <p>{selected ? "已选 " + String(selected.title || id) : "请先选择一条已核验处方。"} 负值表示增支，按相同比例试分摊。比例必须在 0 至 100 之间。</p>
      <EvidenceMetrics values={[
        ["月等效节费",measure(yuan),"元"],["服务商试算",measure(split?.service),"元"],
        ["业主试算",measure(split?.owner),"元"],["合同已签认","待核对"],
      ]}/>
    </HudPanel>
    <HudPanel title="影子功率对比" subText="近 72 小时内最近 24 个合格记录，模型估算不计入分成"
      rightSlot={allowShadow && <button className={styles.btn} disabled={busy} onClick={() => void loadShadow()}>
        {busy ? "读取中…" : "查询影子账本（空时补算）"}</button>}>
      <p>{allowShadow ? "空账本会触发评估并保存记录。" : "账本查询可能触发补算，当前权限不发起请求。"}
        推荐功率可能受原功率封顶，请勿据此估算实际节费。</p>
      {points.length ? <AreaLineChart labels={points.map(p => chinaTime(p.ts).slice(5))} series={[
        {name:"记录功率",color:"#a1b7d5",values:points.map(p => numberOf(p.row.actualPowerKw)!),dashed:true},
        {name:"影子推荐",color:"#34d399",values:points.map(p => numberOf(p.row.shadowOptimalKw)!)},
      ]} unit="kW" height={180}/> : shadowNote || (ledger ? "当前范围没有合格的影子记录。" : null)}
    </HudPanel>
  </>;
}

/* ==================== 7. 参数配置（7项白名单 / 场站策略+24h电价带 / 结构化报表推送 / 主站物模型） ==================== */
function useAdminSession() {
  const alive = useRef(false);
  useLayoutEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);
  return alive;
}

function AdminNote({ children }: { children: string }) {
  return <div role="status" className={styles.noticeBanner}>{children}</div>;
}

function adminKey(props: CockpitSharedPanelProps, flow: ReturnType<typeof useCockpitFlow>) {
  return JSON.stringify([props.siteId, props.customerId, props.sceneId, props.l2Key, props.role,
    props.allowEnergyControl, props.sceneReadonly, flow.scopeType, flow.authority, flow.sceneReadonly, flow.sceneMatches]);
}

export function CockpitConfigPanel(props: CockpitSharedPanelProps) {
  const flow = useCockpitFlow();
  const { siteId, role, l2Key } = props;
  const canEdit = canEditSiteParameters(role) && props.allowEnergyControl && !props.sceneReadonly &&
    !flow.sceneReadonly && flow.sceneMatches !== false && flow.authority !== "SYS_ADMIN" && flow.authority !== "CUSTOMER_USER";
  if (l2Key === "policy" || l2Key === "push") {
    if (!validAdminId(siteId)) return <AdminNote>当前场景未绑定明确项目空间，无法加载配置。</AdminNote>;
    if (flow.authority === "SYS_ADMIN") return <AdminNote>请切换到目标企业后查看项目空间配置。</AdminNote>;
    if (l2Key === "push") {
      if (flow.scopeType !== "site") return <AdminNote>报表按项目空间投递，请在所属项目空间查看配置。</AdminNote>;
      return <ReportConfig key={adminKey(props, flow)} siteId={siteId} canEdit={canEdit} />;
    }
    return <SitePolicy key={adminKey(props, flow)} siteId={siteId} customerId={props.customerId} canEdit={canEdit} />;
  }
  return <AdminReference key={adminKey(props, flow)} l2Key={l2Key} canEdit={canEdit} />;
}

function CurrentTariff({ siteId, policy }: { siteId: string; policy: AdminData }) {
  const [current, setCurrent] = useState<AdminData | null>(policy);
  useEffect(() => {
    let seq = 0;
    setCurrent(policy);
    const refresh = async () => {
      if (document.hidden) return;
      const request = ++seq;
      const response = await fetchSitePolicy(siteId);
      if (request === seq) setCurrent(siteResponse(response, siteId));
    };
    const timer = window.setInterval(refresh, 60_000);
    window.addEventListener("focus", refresh);
    return () => {
      seq++;
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [siteId, policy]);
  const rate = effectiveTariff(current);
  return (
    <section aria-label="生效电价" className={admin.block}>
      <EvidenceMetrics values={[
        ["当前电价", priceText(rate.current), "元/kWh"],
        ["计价方式", rate.type],
        ["费率来源", rate.source],
      ]}/>
      {rate.message && <div className={admin.issue}>{rate.message}</div>}
      {rate.configured.length > 0 &&
        <div className={admin.hint}>当前时段 {rate.period} · 各档单价（元/kWh） {rate.configured.join("　")}</div>}
      <div className={admin.hint}>智控与新账单共用生效电价。调价请前往空间管理的「费率方案」。</div>
    </section>
  );
}

function SitePolicy({ siteId, customerId, canEdit }: {
  siteId: string; customerId?: string | null; canEdit: boolean;
}) {
  const alive = useAdminSession();
  const { canVisit, go } = useCockpitFlow();
  const [policy, setPolicy] = useState<AdminData | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [title, setTitle] = useState(() => readCachedCockpitPlatformTitle(siteId, customerId));
  const [titleReady, setTitleReady] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [review, setReview] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void fetchCockpitPlatformTitle(siteId, customerId).then(text => {
      if (cancelled) return;
      setTitle(text);
      setTitleReady(true);
    });
    return () => { cancelled = true; };
  }, [siteId, customerId]);

  useEffect(() => {
    let cancelled = false;
    void fetchSitePolicy(siteId).then(res => {
      if (cancelled) return;
      setPolicy(siteResponse(res, siteId));
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [siteId, revision]);

  const saveTitle = async () => {
    if (busy || !canEdit || !titleReady) return;
    setBusy(true);
    const res = await saveCockpitPlatformTitle({ siteId, customerId, platformTitle: title });
    if (!alive.current) return;
    setBusy(false);
    setFeedback(res.ok && res.data?.localOnly !== true && res.data?.ok !== false
      ? (title.trim() ? "已更新当前项目空间的大屏抬头" : "已清空抬头，恢复使用场景名称")
      : "抬头保存未确认，请重新打开核对");
  };

  const { patch, changes, issue } = policyDiff(policy ?? {}, draft);
  const edit = (key: string, value: string) => {
    setDraft(prev => ({ ...prev, [key]: value }));
    setReview(false);
    setFeedback("");
  };
  const save = async () => {
    if (!canEdit || !policy || !review || busy || issue || !changes.length) return;
    setBusy(true);
    setFeedback("");
    try {
      // The backend merges partial patches without a version precondition. Check for intervening edits.
      const current = siteResponse(await fetchSitePolicy(siteId), siteId);
      if (!alive.current) return;
      if (!current || current.version !== policy.version || current.source !== policy.source ||
          [...policyFields, "profileArchetype", "continuous24hOperation", "hospitalDewpointGuard"].some(k => current[k] !== policy[k])) {
        setFeedback("策略已变化或无法核对，未提交。请重新读取后再修改。");
        return;
      }
      const result = await saveSitePolicy(siteId, { policy: patch });
      if (!alive.current) return;
      if (!siteResponse(result, siteId) || result.data?.ok !== true) {
        setFeedback("策略保存未确认，请重新读取后核实。");
        return;
      }
      const verified = siteResponse(await fetchSitePolicy(siteId), siteId);
      if (!alive.current) return;
      if (!verified || verified.version !== result.data.version || verified.source !== "energy_site_policy" ||
          Object.entries(patch).some(([k, value]) => verified[k] !== value)) {
        setFeedback("已提交，回读结果不一致或暂时无法读取。请重新核对项目空间策略。");
        return;
      }
      setPolicy(verified);
      setDraft({});
      setFeedback("已回读确认 " + changes.length + " 项项目空间策略，版本 " + verified.version);
    } finally {
      if (alive.current) { setBusy(false); setReview(false); }
    }
  };

  const profile = String(policy?.profileArchetype ?? "");
  return (
    <div className={styles.workspaceBody}>
      {feedback && <AdminNote>{feedback}</AdminNote>}
      <HudPanel title="项目空间策略与电价"
        subText={policy ? [policy.siteName || siteId, policy.source === "industry_default" ? "行业默认值，待现场核对" :
          "策略版本 " + (policy.version ?? "--"), canEdit ? "" : "只读"].filter(Boolean).join(" · ") : ""}
        rightSlot={<button type="button" className={styles.btn} disabled={busy || loading}
          onClick={() => { setLoading(true); setDraft({}); setReview(false); setFeedback(""); setRevision(n => n + 1); }}>
          {changes.length ? "放弃修改并重读" : "重新读取"}
        </button>}>
        {loading ? <AdminNote>正在读取项目空间策略…</AdminNote> : !policy ?
          <AdminNote>未取得本站策略，请检查项目空间与权限后重新读取。</AdminNote> :
          <div className={admin.block}>
            <div className={styles.formGrid}>
              <label className={styles.fieldLabel}>项目空间业态
                <TbSelect className={styles.inputField} disabled={!canEdit || busy} value={draft.profileArchetype ?? profile}
                  onChange={e => edit("profileArchetype", e.target.value)}>
                  {!Object.hasOwn(profiles, profile) && <option value={profile}>{profile || "未设置"}</option>}
                  {Object.entries(profiles).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                </TbSelect>
              </label>
              {policyFields.map(key => (
                <label className={styles.fieldLabel} key={key}>
                  {policyLabels[key]}
                  <TbInput className={styles.inputField} type="number" name={key}
                    disabled={!canEdit || busy || (policy.continuous24hOperation === true && scheduleKeys.has(key))}
                    min={key === "dewpointCeilingC" && policy.hospitalDewpointGuard === true ? 5.8 : 0}
                    max={key === "workStartHour" ? 23 : key === "workEndHour" ? 24 :
                      key === "dewpointCeilingC" && policy.hospitalDewpointGuard === true ? 8.5 : undefined}
                    step={scheduleKeys.has(key) ? 1 : "any"} value={draft[key] ?? String(policy[key] ?? "")}
                    onChange={e => edit(key, e.target.value)} />
                </label>
              ))}
            </div>
            <div className={admin.hint}>
              业态标签不会自动切换运行保护。
              {policy.continuous24hOperation === true && " 本站连续供能，提前停机已禁用。"}
              {policy.hospitalDewpointGuard === true && " 医疗防结露上限 5.8 至 8.5 °C。"}
            </div>
            <CurrentTariff siteId={siteId} policy={policy} />
            {canEdit && (issue || changes.length > 0) && <div className={admin.review}>
              <div>{issue ? <span role="alert" className={admin.issue}>{issue}</span> :
                changes.map(line => <div key={line}>{line}</div>)}</div>
              <button type="button" className={styles.btn} disabled={busy}
                onClick={() => { setDraft({}); setFeedback(""); setReview(false); }}>撤销修改</button>
              <button type="button" className={styles.btn + " " + styles.btnPrimary} disabled={busy || Boolean(issue)}
                onClick={() => review ? void save() : setReview(true)}>
                {busy ? "核对中…" : review ? "确认保存并回读" : "核对 " + changes.length + " 项变更"}
              </button>
            </div>}
            {canVisit("ai") && <div><button type="button" className={styles.btn}
              onClick={() => go("ai", "authority")}>查看智控模式与急停状态</button></div>}
          </div>}
      </HudPanel>
      <HudPanel title="大屏抬头" subText="单独保存，留空使用场景名称"
        rightSlot={canEdit ? <button type="button" className={styles.btn + " " + styles.btnPrimary} disabled={busy || !titleReady}
          data-testid="cockpit-save-platform-title-btn" onClick={() => void saveTitle()}>应用抬头</button> : null}>
        <label className={styles.fieldLabel}>平台标题
          <TbInput type="text" data-testid="cockpit-platform-title-input" className={styles.inputField}
            value={title} disabled={!canEdit || busy || !titleReady} onChange={e => setTitle(e.target.value)}/>
        </label>
      </HudPanel>
      <ProjectRemoteSwitchPanel siteId={siteId} customerId={customerId} canEdit={canEdit} />
      <ProjectFreshnessPanel siteId={siteId} customerId={customerId} canEdit={canEdit} />
      <CustomerAiPatrolPlanPanel siteId={siteId} customerId={customerId} canEdit={canEdit} />
    </div>
  );
}

function ProjectRemoteSwitchPanel({ siteId, customerId, canEdit }: {
  siteId: string; customerId?: string | null; canEdit: boolean;
}) {
  const alive = useAdminSession();
  const adminEdit = useCockpitFlow().authority === "TENANT_ADMIN" && canEdit;
  const [current, setCurrent] = useState<Awaited<ReturnType<typeof fetchProjectRemoteSwitchConfig>>>(null);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState("");
  const [applyToAllSites, setApplyToAllSites] = useState(false);
  const [note, setNote] = useState("");
  const unset = current?.sourceScope === "default";
  const parentLocked = !applyToAllSites && current?.sourceScope === "customer" && !current.allowRemoteSwitch;
  const canSave = adminEdit && !saving && current && !parentLocked && (draft === "ON" || draft === "OFF") &&
    (unset || current.allowRemoteSwitch !== (draft === "ON"));

  useEffect(() => {
    let cancelled = false;
    setCurrent(null);
    setDraft("");
    setNote("");
    const fail = () => { if (!cancelled) setNote("无法核实远控授权或平台版本，保存已锁定。"); };
    const load = async () => {
      const space = await fetchProjectRemoteSwitchConfig({ siteId, customerId });
      if (!space || cancelled) return fail();
      const active = applyToAllSites ? await fetchProjectRemoteSwitchConfig({ customerId: space.customerId }) : space;
      if (!active || cancelled) return fail();
      setCurrent(active);
      setDraft(active.sourceScope === "default" ? "" : active.allowRemoteSwitch ? "ON" : "OFF");
    };
    void load().catch(fail);
    return () => { cancelled = true; };
  }, [siteId, customerId, applyToAllSites]);

  const handleSave = async () => {
    if (!canSave || !current) return;
    setSaving(true);
    setNote("");
    const confirmed = await saveProjectRemoteSwitchConfig(current, draft === "ON").catch(() => null);
    if (!alive.current) return;
    setSaving(false);
    setCurrent(confirmed);
    if (confirmed) {
      const { allowRemoteSwitch } = confirmed;
      setNote((applyToAllSites ? "项目远控总开关" : "项目空间远控授权") + (allowRemoteSwitch ? "已开启" : "已关闭"));
      window.dispatchEvent(new CustomEvent("energy-site-mode-changed", { detail: { siteId, allowRemoteSwitch } }));
    } else {
      setNote("未能确认授权范围与保存结果，请刷新后核对。");
    }
  };

  return (
    <HudPanel
      title="项目配置 · 远程操作授权"
      subText={!current ? (note || "正在核实远控授权…") :
        unset ? (applyToAllSites ? "尚未设置总开关，按各项目空间的独立授权执行" : "当前项目空间尚未授权，远控已锁定") :
        parentLocked ? "项目总开关已关闭，不可单独开启项目空间远控" :
        current.allowRemoteSwitch ? "当前范围已开启受控启停、微调与故障复位" : "当前范围已关闭远程操作"}
      rightSlot={adminEdit ? (
        <button type="button" className={styles.btn + " " + styles.btnPrimary}
          data-testid="cockpit-save-remote-switch-btn"
          disabled={!canSave}
          onClick={() => void handleSave()}>
          {saving ? "保存中…" : "保存远控授权"}
        </button>
      ) : null}
    >
      <div className={admin.block}>
        <div className={styles.formGrid}>
          <label className={styles.fieldLabel}>远程操作授权
            <TbSelect className={styles.inputField}
              data-testid="cockpit-remote-switch-select"
              disabled={!adminEdit || saving || !current || parentLocked}
              value={current ? draft : ""}
              onChange={e => setDraft(e.target.value)}>
              {!current && <option value="" disabled>授权待核实</option>}
              {unset && <option value="" disabled>{applyToAllSites ? "未设置，按项目空间授权" : "尚未授权"}</option>}
              <option value="ON" disabled={parentLocked}>开启受控远程操作</option>
              <option value="OFF">{applyToAllSites ? "全项目禁用远程操作" : "关闭远程操作，仅保留监测"}</option>
            </TbSelect>
          </label>
          <label className={styles.fieldLabel}>生效范围
            <TbSelect className={styles.inputField} disabled={!adminEdit || saving || !current}
              data-testid="cockpit-remote-switch-scope" value={applyToAllSites ? "customer" : "site"}
              onChange={e => { setCurrent(null); setApplyToAllSites(e.target.value === "customer"); }}>
              <option value="customer">项目总开关</option>
              <option value="site">仅应用至当前项目空间</option>
            </TbSelect>
          </label>
        </div>
        <div className={admin.hint}>
          项目总开关关闭后，所有项目空间禁止远控。重新开启总开关会保留各项目空间已有的禁用配置。
        </div>
        {note ? <AdminNote>{note}</AdminNote> : null}
      </div>
    </HudPanel>
  );
}

function ProjectFreshnessPanel({ siteId, customerId, canEdit }: {
  siteId: string; customerId?: string | null; canEdit: boolean;
}) {
  const alive = useAdminSession();
  const adminEdit = useCockpitFlow().authority === "TENANT_ADMIN" && canEdit;
  const [scope, setScope] = useState<"customer" | "site">("customer");
  const [current, setCurrent] = useState<Awaited<ReturnType<typeof fetchFreshnessPolicyConfig>>>(null);
  const [rt, setRt] = useState("90");
  const [env, setEnv] = useState("600");
  const [meter, setMeter] = useState("3600");
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState("");

  useEffect(() => {
    let cancelled = false;
    setCurrent(null);
    setNote("");
    const load = async () => {
      const base = await fetchFreshnessPolicyConfig({ siteId, customerId });
      if (cancelled || !base) {
        if (!cancelled) setNote("无法读取数据新鲜度策略，请稍后刷新核对。");
        return;
      }
      const target = scope === "customer" && base.customerId
        ? await fetchFreshnessPolicyConfig({ customerId: base.customerId }) : base;
      if (cancelled || !target) return;
      setCurrent(target);
      setRt(String(target.realtimeSec));
      setEnv(String(target.envSec));
      setMeter(String(target.meterSec));
    };
    void load().catch(() => { if (!cancelled) setNote("无法读取数据新鲜度策略。"); });
    return () => { cancelled = true; };
  }, [siteId, customerId, scope]);

  const rtNum = Number(rt), envNum = Number(env), meterNum = Number(meter);
  const validNums = Number.isInteger(rtNum) && rtNum >= 30 && rtNum <= 3600
    && Number.isInteger(envNum) && envNum >= 60 && envNum <= 7200
    && Number.isInteger(meterNum) && meterNum >= 60 && meterNum <= 86400;
  const dirty = Boolean(current && (rtNum !== current.realtimeSec || envNum !== current.envSec || meterNum !== current.meterSec));

  const save = async (clearOverride = false) => {
    if (!adminEdit || saving || !current) return;
    if (!clearOverride && !validNums) {
      setNote("阈值须为合法整数：实时设备 30~3600 秒、环境传感 60~7200 秒、计量表计 60~86400 秒。");
      return;
    }
    setSaving(true);
    setNote("");
    const payload = clearOverride
      ? { customerId: current.customerId, siteId, clearSiteOverride: true }
      : {
          customerId: current.customerId,
          ...(scope === "site" ? { siteId } : {}),
          realtimeSec: rtNum,
          envSec: envNum,
          meterSec: meterNum,
        };
    const saved = await saveFreshnessPolicyConfig(payload).catch(() => null);
    if (!alive.current) return;
    setSaving(false);
    if (!saved) {
      setNote("保存数据新鲜度策略失败，请检查权限或参数后重试。");
      return;
    }
    setCurrent(saved);
    setRt(String(saved.realtimeSec));
    setEnv(String(saved.envSec));
    setMeter(String(saved.meterSec));
    setNote(clearOverride
      ? `已恢复继承项目默认（${saved.realtimeSec} / ${saved.envSec} / ${saved.meterSec} 秒）`
      : `已保存并生效（实时 ${saved.realtimeSec} 秒 · 环境 ${saved.envSec} 秒 · 表计 ${saved.meterSec} 秒）`);
    window.dispatchEvent(new CustomEvent("energy-freshness-policy-changed", { detail: saved }));
  };

  return (
    <HudPanel
      title="项目配置 · 实时数据新鲜度"
      subText={!current ? (note || "正在读取新鲜度策略…") :
        current.sourceScope === "site" ? "当前项目空间独立覆盖阈值" :
        current.sourceScope === "customer" ? "当前使用本项目自定义阈值" : "当前使用平台默认阈值（90 / 600 / 3600 秒）"}
      rightSlot={adminEdit ? (
        <div style={{ display: "flex", gap: 6 }}>
          {scope === "site" && current?.sourceScope === "site" ? (
            <button type="button" className={styles.btn} disabled={saving} onClick={() => void save(true)}>
              恢复继承
            </button>
          ) : null}
          <button type="button" className={styles.btn + " " + styles.btnPrimary}
            data-testid="cockpit-save-freshness-btn"
            disabled={!current || saving || !dirty || !validNums}
            onClick={() => void save(false)}>
            {saving ? "保存中…" : "保存新鲜度"}
          </button>
        </div>
      ) : null}
    >
      <div className={admin.block}>
        <div className={styles.formGrid}>
          <label className={styles.fieldLabel}>生效范围
            <TbSelect className={styles.inputField} disabled={!adminEdit || saving || !current}
              value={scope} onChange={e => setScope(e.target.value === "site" ? "site" : "customer")}>
              <option value="customer">项目默认（全项目生效）</option>
              <option value="site">仅覆盖当前项目空间</option>
            </TbSelect>
          </label>
          <label className={styles.fieldLabel}>实时设备失联阈值（秒）
            <TbInput className={styles.inputField} type="number" min={30} max={3600} step={1}
              data-testid="cockpit-freshness-realtime-input"
              disabled={!adminEdit || saving || !current} value={rt} onChange={e => setRt(e.target.value)} />
          </label>
          <label className={styles.fieldLabel}>环境传感失联阈值（秒）
            <TbInput className={styles.inputField} type="number" min={60} max={7200} step={1}
              disabled={!adminEdit || saving || !current} value={env} onChange={e => setEnv(e.target.value)} />
          </label>
          <label className={styles.fieldLabel}>计量表计失联阈值（秒）
            <TbInput className={styles.inputField} type="number" min={60} max={86400} step={1}
              disabled={!adminEdit || saving || !current} value={meter} onChange={e => setMeter(e.target.value)} />
          </label>
        </div>
        {adminEdit ? (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {[{ l: "高频 90s", v: "90" }, { l: "100s网关推荐 300s", v: "300" }, { l: "省流 600s", v: "600" }].map(p => (
              <button key={p.v} type="button" className={styles.btn} disabled={saving || !current}
                onClick={() => setRt(p.v)}>{p.l}</button>
            ))}
          </div>
        ) : null}
        <div className={admin.hint}>
          建议设为网关上报周期的 2.5～3 倍；超时未更新后，3D 场景与大屏将自动停止运行动画并标为通讯离线。
        </div>
        {note ? <AdminNote>{note}</AdminNote> : null}
      </div>
    </HudPanel>
  );
}

function CustomerAiPatrolPlanPanel({ siteId, customerId, canEdit }: {
  siteId: string; customerId?: string | null; canEdit: boolean;
}) {
  const alive = useAdminSession();
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [resolvedCid, setResolvedCid] = useState(customerId || "");
  const [autoEnabled, setAutoEnabled] = useState(false);
  const [scheduleType, setScheduleType] = useState<"INTERVAL" | "DAILY_TIMES">("INTERVAL");
  const [intervalMinutes, setIntervalMinutes] = useState("120");
  const [dailyTimesText, setDailyTimesText] = useState("08:00, 14:00, 20:00");
  const [applyToAllSites, setApplyToAllSites] = useState(true);
  const [scheduleLabel, setScheduleLabel] = useState("");
  const [note, setNote] = useState("");

  useEffect(() => {
    let cancelled = false;
    setReady(false);
    void fetchAiPatrolConfig({ siteId, customerId }).then(res => {
      if (cancelled || !res.ok || !res.data || res.data.ok !== true) return;
      const d = res.data;
      setAutoEnabled(d.autoEnabled === true);
      setScheduleType(d.scheduleType === "DAILY_TIMES" ? "DAILY_TIMES" : "INTERVAL");
      setIntervalMinutes(String(Number(d.intervalMinutes) || 120));
      setDailyTimesText(Array.isArray(d.dailyTimes) && d.dailyTimes.length > 0 ? d.dailyTimes.map(String).join(", ") : "08:00, 14:00, 20:00");
      setScheduleLabel(typeof d.scheduleLabel === "string" ? d.scheduleLabel : "");
      if (typeof d.customerId === "string" && d.customerId) setResolvedCid(d.customerId);
      setReady(true);
    });
    return () => { cancelled = true; };
  }, [siteId, customerId]);

  const handleSave = async () => {
    if (!canEdit || saving || !ready) return;
    const mins = Number(intervalMinutes);
    if (scheduleType === "INTERVAL" && (!Number.isFinite(mins) || mins < 5 || mins > 1440)) {
      setNote("巡检间隔时间须在 5 ~ 1440 分钟之间");
      return;
    }
    setSaving(true);
    setNote("");
    const res = await saveAiPatrolConfig({
      customerId: resolvedCid || customerId || undefined,
      siteId,
      applyToAllSites,
      autoEnabled,
      scheduleType,
      intervalMinutes: scheduleType === "INTERVAL" ? Math.round(mins) : 120,
      dailyTimes: dailyTimesText,
    });
    if (!alive.current) return;
    setSaving(false);
    if (res.ok && res.data?.ok === true) {
      const nextLabel = typeof res.data.scheduleLabel === "string" ? res.data.scheduleLabel : "";
      setScheduleLabel(nextLabel);
      setNote(res.data.autoEnabled === true
        ? `已保存项目 AI 智控设置：开启自动（${nextLabel}）`
        : "已保存项目 AI 智控设置：已关闭自动巡检");
      window.dispatchEvent(new CustomEvent("energy-site-mode-changed", { detail: { siteId } }));
    } else {
      setNote(String(res.error || "保存 AI 智控设置未确认，请核对输入后重试"));
    }
  };

  return (
    <HudPanel
      title="项目 AI 智控与自动巡检设置"
      subText={ready ? (autoEnabled ? `当前生效：开启自动 · ${scheduleLabel || "定时巡检"}` : "当前生效：自动巡检已关闭") : "后台统一管控大屏右下角 AI 智控模式"}
      rightSlot={canEdit ? (
        <button type="button" className={styles.btn + " " + styles.btnPrimary}
          data-testid="cockpit-save-ai-patrol-config-btn"
          disabled={saving || !ready}
          onClick={() => void handleSave()}>
          {saving ? "保存中…" : "保存 AI 智控设置"}
        </button>
      ) : null}
    >
      <div className={admin.block}>
        <div className={styles.formGrid}>
          <label className={styles.fieldLabel}>AI 智控运行模式
            <TbSelect className={styles.inputField} disabled={!canEdit || saving || !ready}
              value={autoEnabled ? "AUTO" : "MONITOR_ONLY"}
              onChange={e => setAutoEnabled(e.target.value === "AUTO")}>
              <option value="AUTO">开启自动（大屏展示计划并定时巡检）</option>
              <option value="MONITOR_ONLY">关闭自动巡检</option>
            </TbSelect>
          </label>
          <label className={styles.fieldLabel}>生效范围
            <TbSelect className={styles.inputField} disabled={!canEdit || saving || !ready}
              value={applyToAllSites ? "customer" : "site"}
              onChange={e => { setReady(false); setApplyToAllSites(e.target.value === "customer"); }}>
              <option value="customer">同步至该项目全部项目空间（推荐）</option>
              <option value="site">仅应用至当前项目空间</option>
            </TbSelect>
          </label>
          {autoEnabled ? (
            <>
              <label className={styles.fieldLabel}>自动巡检触发方式
                <TbSelect className={styles.inputField} disabled={!canEdit || saving || !ready}
                  value={scheduleType}
                  onChange={e => setScheduleType(e.target.value === "DAILY_TIMES" ? "DAILY_TIMES" : "INTERVAL")}>
                  <option value="INTERVAL">按固定间隔时间</option>
                  <option value="DAILY_TIMES">按每日定时任务</option>
                </TbSelect>
              </label>
              {scheduleType === "INTERVAL" ? (
                <label className={styles.fieldLabel}>巡检间隔（分钟，5 ~ 1440）
                  <TbInput type="number" min={5} max={1440} step={5} className={styles.inputField}
                    disabled={!canEdit || saving || !ready}
                    value={intervalMinutes}
                    onChange={e => setIntervalMinutes(e.target.value)} />
                </label>
              ) : (
                <label className={styles.fieldLabel}>每日定时时刻（HH:mm，逗号分隔）
                  <TbInput type="text" className={styles.inputField} placeholder="08:00, 14:00, 20:00"
                    disabled={!canEdit || saving || !ready}
                    value={dailyTimesText}
                    onChange={e => setDailyTimesText(e.target.value)} />
                </label>
              )}
            </>
          ) : null}
        </div>
        <div className={admin.hint}>
          2D / 3D 大屏右下角「AI 智控」运行模式由后台统一管控，不在大屏端直接点击切换模式；开启自动时大屏将显示此处配置的间隔时间或定时任务。
        </div>
        {note ? <AdminNote>{note}</AdminNote> : null}
      </div>
    </HudPanel>
  );
}

function AdminReference({ l2Key, canEdit }: { l2Key: string; canEdit: boolean }) {
  const [specs, setSpecs] = useState<AdminData[]>();
  useEffect(() => {
    if (l2Key === "main") return;
    let cancelled = false;
    void fetchTuningSpecs().then(res => {
      if (!cancelled) setSpecs(res.ok ? asArray(res.data?.specs ?? res.data?.items ?? res.data) : []);
    });
    return () => { cancelled = true; };
  }, [l2Key]);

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
              {canEdit && <a
                href={c.href}
                target="_blank"
                rel="noreferrer"
                className={`${styles.btn} ${styles.btnPrimary}`}
                style={{ textDecoration: "none" }}
              >
                打开主站治理中心 ↗
              </a>}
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
        title="受控参数与安全边界"
        subText="以平台返回的受控参数为准，现场仍须通过联锁校核"
      >
        <table className={styles.dataTable}>
          <thead>
            <tr>
              <th>参数标识 (paramKey)</th>
              <th>控制项名称</th>
              <th>物理安全下限</th>
              <th>物理安全上限</th>
              <th>单步最大调幅</th>
              <th>回读允许偏差</th>
            </tr>
          </thead>
          <tbody>
            {!specs?.length ? (
              <tr>
                <td colSpan={6} style={{ textAlign: "center", padding: 24, color: "#9dc5f0" }}>
                  {specs ? "暂无可核对的受控参数，请检查服务或权限" : "正在读取安全边界…"}
                </td>
              </tr>
            ) : (
              specs.map((sp, idx) => (
                <TbDetailRow title="受控参数详情" key={String(sp.key ?? sp.paramKey ?? idx)}>
                  <td className={styles.num}>
                    <code>{String(sp.key ?? sp.paramKey)}</code>
                  </td>
                  <td>
                    <strong>{String(sp.label ?? sp.name ?? sp.key ?? sp.paramKey)}</strong>
                  </td>
                  <td className={styles.num}>
                    {fmtNum(sp.safeMin ?? sp.minValue ?? sp.min, 1)} {String(sp.unit ?? "")}
                  </td>
                  <td className={styles.num}>
                    {fmtNum(sp.safeMax ?? sp.maxValue ?? sp.max, 1)} {String(sp.unit ?? "")}
                  </td>
                  <td className={styles.num}>
                    ±{fmtNum(sp.maxStepDelta ?? sp.stepLimit, 1)} {String(sp.unit ?? "")}
                  </td>
                  <td className={styles.num}>{fmtNum(sp.readbackTolerance, 2)} {String(sp.unit ?? "")}</td>
                </TbDetailRow>
              ))
            )}
          </tbody>
        </table>
      </HudPanel>
    </div>
  );
}

function ReportConfig({ siteId, canEdit }: { siteId: string; canEdit: boolean }) {
  const alive = useAdminSession();
  const { go, canVisit } = useCockpitFlow();
  const [base, setBase] = useState<AdminData>();
  const [draft, setDraft] = useState<AdminData>({});
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const [review, setReview] = useState(false);
  const [revision, setRevision] = useState(0);
  const read = useCallback(async () => {
    const data = siteResponse(await fetchReportPushConfig(siteId), siteId);
    const cfg = asObj(data?.config);
    return typeof cfg.enabled === "boolean" && typeof cfg.sendHour === "number" &&
      ["daily", "weekly", "monthly"].includes(String(cfg.reportPeriod)) ? cfg : undefined;
  }, [siteId]);
  useEffect(() => {
    let cancelled = false;
    void read().then(config => {
      if (cancelled) return;
      setBase(config);
      setFeedback(config ? "" : "无法核对本站推送策略，请检查权限或重新读取。");
    });
    return () => { cancelled = true; };
  }, [read, revision]);

  const cfg = { ...base, ...draft };
  const checkboxes = { enabled: "启用自动推送", pushMonthlyBill: "月初推送账单", includeIdleInsight: "包含闲时用能分析" };
  const fields = { ...checkboxes, reportPeriod: "简报周期", sendHour: "整点投递", emailRecipients: "收件邮箱", webhookUrl: "回调地址" };
  const keys = (Object.keys(fields) as (keyof typeof fields)[]).filter(key => cfg[key] !== base?.[key]);
  const patch = Object.fromEntries(keys.map(k => [k, cfg[k]]));
  const emails = String(cfg.emailRecipients ?? "").trim();
  const webhook = String(cfg.webhookUrl ?? "").trim();
  const hour = Number(cfg.sendHour);
  const issue = !Number.isInteger(hour) || hour < 0 || hour > 23 || cfg.sendHour === "" ? "请输入 0 到 23 的整点。"
    : cfg.enabled && !emails && !webhook ? "启用推送前请设置投递渠道。"
    : draft.emailRecipients !== undefined && emails && emails.split(/[,;，；\s]+/).some(s => !/^[^@\s]+@[^@\s]+$/.test(s)) ? "请核对收件邮箱。"
    : draft.webhookUrl && !/^https:\/\/[^/\s]+/i.test(webhook) ? "回调地址请使用 HTTPS。" : "";
  const set = (key: string, value: unknown) => {
    setDraft(prev => ({ ...prev, [key]: value }));
    setFeedback("");
    setReview(false);
  };
  const save = async () => {
    if (!base || !canEdit || !review || busy || issue || !keys.length) return;
    setBusy(true);
    setFeedback("");
    try {
      const fresh = await read();
      if (!alive.current) return;
      if (!fresh || Object.keys(fields).some(k => base[k] !== fresh[k])) {
        setFeedback("服务端配置已变化或无法核对，本次未提交。请重新读取。");
        return;
      }
      const result = await saveReportPushConfig({ siteId, config: patch });
      if (!alive.current) return;
      const verified = siteResponse(result, siteId)?.ok === true ? await read() : undefined;
      if (!alive.current) return;
      if (!verified || keys.some(k => verified[k] !== patch[k])) {
        setFeedback("保存结果未确认，请重新读取配置。");
        return;
      }
      setBase(verified);
      setDraft({});
      setFeedback("本站推送策略已回读确认。投递情况请查看报表推送日志。");
    } finally {
      if (alive.current) { setBusy(false); setReview(false); }
    }
  };
  return <div className={styles.workspaceBody}>
    {feedback && <AdminNote>{feedback}</AdminNote>}
    <HudPanel title="项目空间报表自动推送" subText={canEdit ? "保存后按计划自动发送" : "只读"}
      rightSlot={<button className={styles.btn} disabled={busy} onClick={() => {
        setBase(undefined); setDraft({}); setFeedback(""); setReview(false); setRevision(v => v + 1);
      }}>重新读取</button>}>
      {!base ? (!feedback && <AdminNote>正在读取推送策略…</AdminNote>) :
        <div className={admin.block}>
          <div className={admin.tools}>
            {Object.entries(checkboxes).map(([key, label]) => <label key={key}>
              <TbInput type="checkbox" disabled={!canEdit || busy} checked={cfg[key] === true}
                onChange={e => set(key, e.target.checked)}/> {label}
            </label>)}
          </div>
          <div className={styles.formGrid}>
            <label className={styles.fieldLabel}>简报周期
              <TbSelect className={styles.inputField} value={String(cfg.reportPeriod)} disabled={!canEdit || busy}
                onChange={e => set("reportPeriod", e.target.value)}>
                <option value="daily">每日</option><option value="weekly">每周一</option><option value="monthly">每月一日</option>
              </TbSelect>
            </label>
            <label className={styles.fieldLabel}>整点投递（0 至 23 时）
              <TbInput className={styles.inputField} type="number" min={0} max={23} value={String(cfg.sendHour)}
                disabled={!canEdit || busy} onChange={e => set("sendHour", e.target.value ? Number(e.target.value) : "")}/>
            </label>
            <label className={styles.fieldLabel}>收件邮箱（逗号分隔）
              <TbInput className={styles.inputField} value={canEdit ? String(cfg.emailRecipients ?? "") : emails ? "已配置" : "未配置"}
                disabled={!canEdit || busy} onChange={e => set("emailRecipients", e.target.value)}/>
            </label>
            <label className={styles.fieldLabel}>回调地址
              <TbInput className={styles.inputField} type="password" autoComplete="new-password"
                value={draft.webhookUrl === base.webhookUrl ? "" : String(draft.webhookUrl ?? "")} placeholder={webhook ? "已配置，留空保留" : "未配置"}
                disabled={!canEdit || busy} onChange={e => set("webhookUrl", e.target.value || base.webhookUrl)}/>
            </label>
          </div>
          <div className={admin.tools}>
            {canEdit && Boolean(base.webhookUrl) && <button className={styles.btn} disabled={busy}
              onClick={() => set("webhookUrl", draft.webhookUrl === "" ? base.webhookUrl : "")}>
              {draft.webhookUrl === "" ? "撤销移除" : "移除回调地址"}
            </button>}
            {canVisit("log") && <button className={styles.btn} onClick={() => go("log", "push")}>查看推送日志</button>}
          </div>
          {canEdit && keys.length > 0 && <div className={admin.review}>
            <div>{issue || "将更新 " + keys.map(k => fields[k]).join("、")}</div>
            <button className={styles.btn} disabled={busy} onClick={() => { setDraft({}); setReview(false); }}>撤销修改</button>
            <button className={styles.btn + " " + styles.btnPrimary} disabled={busy || Boolean(issue)}
              onClick={() => review ? void save() : setReview(true)}>{review ? "确认保存并回读" : "核对推送策略"}</button>
          </div>}
        </div>}
    </HudPanel>
  </div>;
}

/* ==================== 8. 日志 ==================== */
export function CockpitLogPanel(props: CockpitSharedPanelProps) {
  const flow = useCockpitFlow();
  const { siteId, role, l2Key } = props;
  if (l2Key === "audit") {
    if (role !== "tenant" && role !== "manager") return <AdminNote>当前角色可查看项目空间指令和告警处置记录。</AdminNote>;
  } else {
    if (!validAdminId(siteId)) return <AdminNote>未绑定项目空间，无法查询本站日志。</AdminNote>;
    if (flow.authority === "SYS_ADMIN") return <AdminNote>请切换到目标企业后查看项目空间日志。</AdminNote>;
    if (l2Key === "push" && flow.scopeType === "asset") return <AdminNote>报表按项目空间投递，请在所属项目空间查看记录。</AdminNote>;
  }
  if (l2Key === "events") {
    return <OperationalEventsBook key={adminKey(props, flow) + JSON.stringify(flow.focus)} {...props} />;
  }
  return <LogBook key={adminKey(props, flow) + JSON.stringify(flow.focus)} {...props} />;
}

function OperationalEventsBook({ siteId = "", customerId, onFocus3dDevice }: CockpitSharedPanelProps) {
  const { focus, clearFocus, go, canVisit } = useCockpitFlow();
  const [hours, setHours] = useState<number>(72);
  const [catFilter, setCatFilter] = useState<"ALL" | "EVENT" | "ALARM">("ALL");
  const [search, setSearch] = useState("");
  const [items, setItems] = useState<TelemetryIncidentItem[]>([]);
  const [summary, setSummary] = useState<Record<string, unknown>>({});
  const [selectedId, setSelectedId] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [reloadSeq, setReloadSeq] = useState(0);

  useEffect(() => {
    if (!validAdminId(siteId)) return;
    let cancelled = false;
    setLoading(true);
    setError("");
    void fetchTelemetryIncidents({
      siteId,
      customerId,
      deviceId: validAdminId(focus.deviceId) ? focus.deviceId : undefined,
      hours,
    }).then((res) => {
      if (cancelled) return;
      setLoading(false);
      if (res.ok && res.data && Array.isArray(res.data.incidents)) {
        setItems(res.data.incidents as TelemetryIncidentItem[]);
        setSummary(asObj(res.data.summary));
      } else {
        setItems([]);
        setError(res.error || "未能读取本站工况事件与链路恢复记录");
      }
    });
    return () => {
      cancelled = true;
    };
  }, [siteId, customerId, focus.deviceId, hours, reloadSeq]);

  const kw = search.trim().toLowerCase();
  const filtered = items.filter((it) => {
    const isEvent = it.incidentType === "IDLE_GATED" || it.recordCategory === "EVENT";
    if (catFilter === "EVENT" && !isEvent) return false;
    if (catFilter === "ALARM" && isEvent) return false;
    if (focus.deviceId && it.deviceId !== focus.deviceId) return false;
    if (kw) {
      const hay = [
        it.deviceLabel,
        it.deviceCategory,
        it.gatewayLabel,
        it.affectedKeys,
        it.title,
        it.rootCause,
        it.recoveryEvidence,
        it.startedAtText,
        it.recoveredAtText,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!hay.includes(kw)) return false;
    }
    return true;
  });

  const selected = filtered.find((r) => String(r.id) === selectedId) ?? filtered[0];

  return (
    <div className={styles.workspaceBody} data-testid="cockpit-log-operational-events">
      <div className={styles.triGrid}>
        <div className={styles.kpiBox}>
          <div className={styles.kpiLabel}>工况事件（正常待机 · 能效暂停记录）</div>
          <div className={styles.kpiVal} style={{ color: "#7dd3fc" }}>{String(summary.eventCount ?? summary.idleGatedCount ?? 0)}</div>
        </div>
        <div className={styles.kpiBox}>
          <div className={styles.kpiLabel}>自动链路告警与恢复记录</div>
          <div className={styles.kpiVal} style={{ color: "#fcd34d" }}>{String(summary.alarmCount ?? 0)}</div>
        </div>
        <div className={styles.kpiBox}>
          <div className={styles.kpiLabel}>已恢复记录平均持续时长</div>
          <div className={styles.kpiVal} style={{ color: "#6ee7b7" }}>{String(summary.avgRecoveredDurationText ?? "—")}</div>
        </div>
      </div>

      <div className={admin.tools}>
        <TbInput
          className={styles.inputField}
          aria-label="查找工况与链路事件"
          value={search}
          placeholder="搜索设备名称、测点 Key（如 cop_realtime）或事件原因…"
          onChange={(e) => setSearch(e.target.value)}
        />
        {([
          ["ALL", "全部过程记录"],
          ["EVENT", "仅工况事件（正常待机）"],
          ["ALARM", "仅链路断流/局部断更"],
        ] as const).map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            className={`${styles.btn} ${styles.btnSm} ${catFilter === k ? styles.btnPrimary : ""}`}
            onClick={() => setCatFilter(k)}
          >
            {lbl}
          </button>
        ))}
        {([
          [24, "近24h"],
          [72, "近3天"],
          [168, "近7天"],
        ] as const).map(([h, lbl]) => (
          <button
            key={h}
            type="button"
            className={`${styles.btn} ${styles.btnSm} ${hours === h ? styles.btnPrimary : ""}`}
            onClick={() => setHours(h)}
          >
            {lbl}
          </button>
        ))}
        {focus.deviceId ? <span className={admin.hint}>已聚焦单台设备</span> : null}
        {(focus.deviceId || kw || catFilter !== "ALL") ? (
          <button
            type="button"
            className={styles.btn}
            onClick={() => {
              setSearch("");
              setCatFilter("ALL");
              setSelectedId("");
              clearFocus();
            }}
          >
            清除筛选
          </button>
        ) : null}
        <button type="button" className={styles.btn} disabled={loading} onClick={() => setReloadSeq((n) => n + 1)}>
          刷新
        </button>
      </div>

      <div className={styles.splitGrid}>
        <HudPanel
          title="工况事件与链路恢复过程清单"
          subText={loading ? "正在读取历史时序留痕…" : `共匹配 ${filtered.length} 条记录`}
        >
          {!filtered.length ? (
            <div role="status" className={admin.empty}>
              {loading ? "正在查询…" : error || "所选时间范围内无待机门控停更或通讯断流恢复记录。"}
            </div>
          ) : (
            <div className={admin.table}>
              <table className={styles.dataTable}>
                <thead>
                  <tr>
                    <th>分类 / 状态</th>
                    <th>设备名称</th>
                    <th>发生 → 恢复时间</th>
                    <th>持续时长</th>
                    <th>涉及测点</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((row, idx) => {
                    const id = String(row.id ?? idx);
                    const isSel = selected === row;
                    const isOpen = row.state === "OPEN";
                    const isEvent = row.incidentType === "IDLE_GATED" || row.recordCategory === "EVENT";
                    return (
                      <tr
                        key={id}
                        className={isSel ? styles.rowSelected : undefined}
                        {...rowAction(() => setSelectedId(id), true)}
                      >
                        <td>
                          <div style={{ display: "flex", flexDirection: "column", gap: 4, alignItems: "flex-start" }}>
                            <span className={`${styles.statusCell} ${isEvent ? styles.stInfo : styles.stWarn}`}>
                              {incidentKindBadgeText(row.incidentType)}
                            </span>
                            <span className={`${styles.statusCell} ${isOpen ? styles.stErr : styles.stOk}`}>
                              {String(row.stateLabel || (isOpen ? "持续发生中" : "已自动恢复"))}
                            </span>
                          </div>
                        </td>
                        <td>
                          <strong>{String(row.deviceLabel || "--")}</strong>
                          <div style={{ fontSize: 11, color: "#93c5fd" }}>{String(row.deviceCategory || "")}</div>
                        </td>
                        <td style={{ fontSize: 11.5, whiteSpace: "nowrap" }}>
                          <div>起：{String(row.startedAtText || "--")}</div>
                          <div style={{ color: isOpen ? "#fca5a5" : "#6ee7b7" }}>
                            复：{String(row.recoveredAtText || "尚未恢复")}
                          </div>
                        </td>
                        <td>
                          <strong style={{ color: isOpen ? "#fca5a5" : "#7dd3fc" }}>
                            {String(row.durationText || "--")}
                          </strong>
                        </td>
                        <td style={{ fontFamily: "monospace", fontSize: 11.5 }}>
                          {String(row.affectedKeys || "全量测点")}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </HudPanel>

        <HudPanel
          title="事件过程原因与测点细节追溯"
          subText={selected ? String(selected.deviceLabel || "已选事件") : "选择左侧任一记录追溯细节"}
        >
          {!selected ? (
            <div className={admin.empty}>点击左侧任一事件，查看发生原因、恢复实证及该设备全量测点变化细节。</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div className={styles.kvGrid}>
                <div className={styles.kvItem}>
                  <div className={styles.kpiLabel}>事件性质</div>
                  <strong>{incidentKindBadgeText(selected.incidentType)}</strong>
                </div>
                <div className={styles.kvItem}>
                  <div className={styles.kpiLabel}>持续总时长</div>
                  <strong style={{ color: selected.state === "OPEN" ? "#fca5a5" : "#6ee7b7" }}>
                    {String(selected.durationText || "--")}（{String(selected.stateLabel || "")})
                  </strong>
                </div>
                <div className={styles.kvItem}>
                  <div className={styles.kpiLabel}>发生时间 → 恢复时间</div>
                  <strong>
                    {String(selected.startedAtText || "--")} → {String(selected.recoveredAtText || "尚未恢复")}
                  </strong>
                </div>
                <div className={styles.kvItem}>
                  <div className={styles.kpiLabel}>涉及测点 / 上级网关</div>
                  <strong>
                    {String(selected.affectedKeys || "全量测点")} · {String(selected.gatewayLabel || "直连")}
                  </strong>
                </div>
              </div>

              {(() => {
                const dual = resolveIncidentDualCopy(selected);
                const techTip = [
                  dual.techSummary,
                  dual.techRecovery
                    ? `${selected.state === "OPEN" ? "当前状态" : "恢复证据"}：${dual.techRecovery}`
                    : "",
                ]
                  .filter(Boolean)
                  .join("\n");
                return (
                  <div
                    data-testid="operational-event-plain-copy"
                    style={{
                      padding: "10px 12px",
                      borderRadius: 7,
                      background: "rgba(15, 38, 72, 0.56)",
                      border: "1px solid rgba(56, 189, 248, 0.24)",
                      fontSize: 12.5,
                      lineHeight: 1.58,
                    }}
                  >
                    <div style={{ color: "#f0f9ff", lineHeight: 1.58, wordBreak: "break-word" }}>
                      <span>{dual.plainSummary}</span>
                      <TechHelpIcon text={techTip} />
                    </div>
                    {dual.plainAdvice ? (
                      <div style={{ color: "#a7f3d0", marginTop: 5, fontSize: 12, lineHeight: 1.5, wordBreak: "break-word" }}>
                        {dual.plainAdvice}
                      </div>
                    ) : null}
                  </div>
                );
              })()}

              <div className={admin.tools}>
                {canVisit("monitor") && validAdminId(String(selected.deviceId)) ? (
                  <button
                    type="button"
                    className={styles.btn}
                    onClick={() => go("monitor", "all", { deviceId: String(selected.deviceId) })}
                  >
                    设备工况与控制
                  </button>
                ) : null}
                {canVisit("alarm") && validAdminId(String(selected.deviceId)) ? (
                  <button
                    type="button"
                    className={styles.btn}
                    onClick={() => go("alarm", "history", { deviceId: String(selected.deviceId) })}
                  >
                    关联历史告警
                  </button>
                ) : null}
                {canVisit("ai") && validAdminId(String(selected.deviceId)) ? (
                  <button
                    type="button"
                    className={styles.btn}
                    onClick={() => go("ai", "prescriptions", { deviceId: String(selected.deviceId) })}
                  >
                    AI 巡检建议
                  </button>
                ) : null}
              </div>

              {validAdminId(String(selected.deviceId)) ? (
                <DeviceDiagnosticTracePanel
                  key={String(selected.deviceId)}
                  deviceId={String(selected.deviceId)}
                  deviceName={String(selected.deviceLabel || "")}
                  customerId={customerId}
                  onFocus3dDevice={onFocus3dDevice}
                  hideIncidents={true}
                />
              ) : null}
            </div>
          )}
        </HudPanel>
      </div>
    </div>
  );
}

const logTitles: Record<string, string> = {
  audit: "平台操作审计", alarm: "已恢复告警", push: "报表投递记录", control: "受控指令与护栏轨迹",
};
const columns: Record<string, string[]> = {
  audit: ["时间", "操作账号", "对象类型", "对象名称", "操作动作", "结果"],
  alarm: ["告警类型", "级别", "关联设备", "触发时间", "确认时间", "恢复时间", "处置人"],
  push: ["投递时间", "报表", "渠道", "成功渠道", "结果"],
};

const commandLabels: Record<string, string> = {
  START: "启动", STOP: "停止", TUNE: "调参", power_switch: "设备启停",
  chilled_water_setpoint: "冷冻水温度", heating_water_setpoint: "采暖水温度",
  condenser_water_setpoint: "冷却水温度", pump_freq_setpoint: "水泵或风机频率",
  dp_setpoint: "末端压差", ac_temp_setpoint: "室内温度", standby_eco_mode: "节能休眠",
  AUTO: "自动智控", MONITOR_ONLY: "仅监测", ADVISORY: "建议模式",
  MANUAL: "手动", ASSISTED: "辅助控制", LOCKED: "已锁定",
};

function commandLabel(value: unknown) {
  const key = String(value ?? "");
  return Object.hasOwn(commandLabels, key) ? commandLabels[key] : key || "--";
}

function commandAction(row: AdminData) {
  const action = asObj(row.action);
  const kind = row.kind ?? action.kind;
  if (kind === "START" || kind === "STOP") return commandLabel(kind);
  const value = row.targetValue ?? action.targetValue;
  return commandLabel(row.paramKey ?? action.paramKey ?? kind) + (value == null ? "" : " → " + value);
}

function logCells(tab: string, row: AdminData) {
  if (tab === "audit") return [fmtTime(row.createdTime), row.userName,
    asObj(row.entityId).entityType ?? row.entityType, row.entityName, row.actionType,
    row.actionStatus === "SUCCESS" ? "成功" : row.actionStatus === "FAILURE" ? "失败" : row.actionStatus];
  if (tab === "alarm") return [row.type ?? row.ruleName, row.severityText ?? row.severity,
    row.deviceName ?? row.originatorLabel, fmtTime(row.startTs ?? row.createdTime),
    fmtTime(row.ackTs), fmtTime(row.clearTs), row.assigneeName];
  const channels = asArray(row.channels);
  const delivered = channels.filter(ch => ch.ok === true).length;
  return [fmtTime(row.ts ?? row.createdTs), row.title ?? row.kind,
    [...new Set(channels.map(ch => ch.channel === "email" ? "邮件" : ch.channel === "webhook" ? "回调" : "--"))].join("、"),
    channels.length ? delivered + " / " + channels.length : "--",
    !channels.length ? "无渠道回执" : delivered === channels.length ? "全部已发送" :
      delivered ? "部分已发送" : channels.every(ch => ch.ok === false) ? "发送失败" : "待核实"];
}

function LogBook({ l2Key, siteId = "", customerId, role }: CockpitSharedPanelProps) {
  const { focus, clearFocus, go, canVisit } = useCockpitFlow();
  const [rows, setRows] = useState<AdminData[]>([]);
  const [filter, setFilter] = useState("");
  const [search, setSearch] = useState("");
  const [selection, setSelection] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [notice, setNotice] = useState("正在查询…");
  const isControl = l2Key === "control";
  const focused = isControl ? focus.commandId || focus.deviceId || focus.prescriptionId :
    l2Key === "alarm" ? focus.alarmId || focus.deviceId : undefined;
  useEffect(() => {
    let cancelled = false;
    const load = async (): Promise<AdminData[] | null> => {
      if (l2Key === "audit") {
        const audit = await fetchPlatformAuditLogs(100);
        return audit.ok && Array.isArray(audit.data?.data) ? asArray(audit.data.data) : null;
      }
      if (l2Key === "alarm") {
        const alarms = await fetchAlarmEvents({ siteId, customerId, tab: "history", pageSize: 100 });
        return alarms.ok && Array.isArray(alarms.data?.data)
          ? asArray(alarms.data.data).filter(a => a.siteId === siteId && a.cleared === true) : null;
      }
      if (l2Key === "push") {
        const history = siteResponse(await fetchReportPushHistory(siteId), siteId);
        return Array.isArray(history?.history) ? asArray(history.history) : null;
      }
      // Trajectory lists are tenant-scoped. Check user access and request direct devices only.
      const devices = siteResponse(await cockpitRequest("GET",
        "/api/energy/site-devices?includeDescendants=false&pageSize=200&siteId=" + siteId), siteId);
      if (cancelled || !devices || devices.forbidden !== false || devices.includeDescendants !== false ||
          !Array.isArray(devices.data)) return null;
      const names = new Map(asArray(devices.data).filter(d => d.siteId === siteId)
        .map(d => [String(d.id), String(d.label || d.name || d.id)]));
      const res = validAdminId(focus.deviceId)
        ? await cockpitRequest("GET", "/api/energy/control/trajectories?siteId=" + siteId + "&deviceId=" + focus.deviceId + "&limit=200")
        : await fetchControlTrajectories(siteId, 200);
      if (!res.ok || res.data?.ok === false || !Array.isArray(res.data?.items)) return null;
      return asArray(res.data.items).filter(row => row.siteId === siteId && Boolean(row.commandId))
        .map(row => ({ ...row, deviceName: names.get(String(row.deviceId)) || row.deviceName || row.deviceId }));
    };
    setRows([]);
    setNotice("正在查询…");
    void load().then(items => {
      if (cancelled) return;
      setRows(items ?? []);
      setNotice(items === null ? "未能核对日志或项目空间权限，请重新查询。" : "");
    });
    return () => { cancelled = true; };
  }, [l2Key, siteId, customerId, focus.deviceId, refresh]);

  const needle = search.trim().toLowerCase();
  const matches = rows.filter(row => {
    if (isControl) {
      if (focus.commandId && focus.commandId !== row.commandId) return false;
      if (focus.deviceId && focus.deviceId !== row.deviceId) return false;
      if (focus.prescriptionId && !focus.commandId && focus.prescriptionId !== row.prescriptionId) return false;
      if (filter && receiptOf(row).flag !== filter) return false;
    }
    if (l2Key === "alarm" && ((focus.alarmId && focus.alarmId !== row.id) ||
      (focus.deviceId && focus.deviceId !== row.originatorId))) return false;
    const haystack = isControl
      ? [row.commandId, row.deviceId, row.deviceName, row.paramKey, row.kind, commandAction(row),
          receiptOf(row).label, row.operatorEmail, row.reason, asObj(row.guardrail).blockedReason]
      : [...logCells(l2Key, row), asObj(row.id).id ?? row.id, row.originatorId];
    return !needle || haystack.some(value => String(value ?? "").toLowerCase().includes(needle));
  });
  const selected = matches.find(row => row.commandId === selection) ?? matches[0];
  const empty = notice || (focused || needle || filter ? "最近记录中未找到匹配项，可清除筛选后重查。" : "本次查询未返回记录。");
  const desc = l2Key === "audit" ? (role === "tenant" ? "企业范围" : "账号可见范围") + " · 最近 100 条" :
    isControl ? "本站直属指令 · 最近 200 条以内" : l2Key === "alarm" ? "本站直属告警 · 最近 100 条" : "本站最近 30 条";
  const details = selected && asObj(selected.guardrail);
  const state = selected && asObj(selected.state);
  const action = selected && asObj(selected.action);
  return <div className={styles.workspaceBody}>
    <div className={admin.tools}>
      <TbInput className={styles.inputField} aria-label="查找日志" value={search}
        placeholder={isControl ? "查找命令编号、设备、操作人或拦截原因" : "查找当前记录"}
        onChange={e => setSearch(e.target.value)}/>
      {isControl && <TbSelect className={styles.inputField} aria-label="筛选指令回执" value={filter} onChange={e => setFilter(e.target.value)}>
        <option value="">全部回执</option><option value="issue">失败、拦截或无法核实</option>
        <option value="pending">待确认</option><option value="confirmed">已确认</option><option value="simulation">仅预演</option>
      </TbSelect>}
      {focused && <span className={admin.hint}>已定位 {focused}</span>}
      {(focused || needle || filter) && <button type="button" className={styles.btn}
        onClick={() => { setSearch(""); setFilter(""); setSelection(""); clearFocus(); }}>清除筛选</button>}
      <button type="button" className={styles.btn} onClick={() => setRefresh(v => v + 1)}>重新查询</button>
    </div>
    <div className={isControl ? styles.splitGrid : undefined}>
      <HudPanel title={logTitles[l2Key] ?? "日志"} subText={desc + (notice ? "" : " · 匹配 " + matches.length + " 条")}>
        {!matches.length ? <div role="status" className={admin.empty}>{empty}</div> :
          <div className={admin.table}>
            <table className={styles.dataTable}>
              <thead><tr>{(columns[l2Key] ?? ["记录时间", "目标设备", "动作", "回执"]).map(label => <th key={label}>{label}</th>)}</tr></thead>
              <tbody>{matches.map((row, index) => {
                if (!isControl) return <TbDetailRow title="日志详情" key={index}>{logCells(l2Key, row).map((v, col) => <td key={col}
                  className={admin.cell}>{String(v || "--")}</td>)}</TbDetailRow>;
                const receipt = receiptOf(row);
                const id = String(row.commandId);
                return <tr key={id} className={row === selected ? styles.rowSelected : undefined}
                  {...rowAction(() => setSelection(id), true)}>
                  <td>{fmtTime(row.tsMs)}</td>
                  <td className={admin.cell}><strong>{String(row.deviceName || "--")}</strong><small>{id}</small></td>
                  <td className={admin.cell}>{commandAction(row)}<small>{commandLabel(row.controlMode)}</small></td>
                  <td><button type="button" aria-pressed={row === selected} aria-label={"查看回执 " + id}
                    className={styles.btn + " " + (receipt.flag === "issue" ? styles.stErr : receipt.flag === "confirmed" ? styles.stOk : styles.stInfo)}
                    onClick={() => setSelection(id)}>{receipt.label}</button></td>
                </tr>;
              })}</tbody>
            </table>
          </div>}
        {l2Key === "push" && canVisit("config") && <button className={styles.btn}
          onClick={() => go("config", "push")}>查看推送策略</button>}
      </HudPanel>
      {isControl && <HudPanel title="指令回执与护栏" subText={selected ? receiptOf(selected).label : "未选中指令"}>
        {selected ? <div className={admin.block}>
          <div className={styles.kvGrid}>
            {[
              ["命令编号", selected.commandId], ["目标设备", selected.deviceName], ["发起来源", commandLabel(selected.source)],
              ["操作人", selected.operatorEmail], ["动作", commandAction(selected)],
              ["原值 → 目标值", String(selected.beforeValue ?? action?.beforeValue ?? state?.currentValue ?? "--") +
                " → " + String(selected.targetValue ?? action?.targetValue ?? "--")],
              ["回读值", selected.readbackValue ?? "未记录"], ["操作原因", selected.reason || "未记录"],
            ].map(([key, value]) => <div key={String(key)} className={styles.kvItem}>
              <div className={styles.kpiLabel}>{String(key)}</div><strong>{String(value ?? "--")}</strong>
            </div>)}
          </div>
          <div className={styles.kvItem}>
            <div className={styles.kpiLabel}>护栏与回执说明</div>
            {String(details?.blockedReason || details?.reason || selected.guardrailReason || "未记录护栏原因")}
            <div className={admin.hint}>仅显示已记录的回执。重新查询不会向设备发送指令。</div>
          </div>
          <div className={admin.tools}>
            {canVisit("monitor") && validAdminId(String(selected.deviceId)) && <button type="button" className={styles.btn}
              onClick={() => go("monitor", "all", { deviceId: String(selected.deviceId) })}>查看设备</button>}
            {canVisit("ai") && <button type="button" className={styles.btn}
              onClick={() => go("ai", "authority")}>查看智控模式</button>}
          </div>
        </div> : <div className={admin.empty}>选择本站指令查看回执。</div>}
      </HudPanel>}
    </div>
  </div>;
}

/* ==================== 9. 用户管理（真实成员角色与远控开关 + 四角色×九菜单矩阵 + 授权场站范围） ==================== */
type TeamProps = CockpitSharedPanelProps & { sites: CockpitSiteItem[] };

export function CockpitUserPanel(props: TeamProps) {
  const flow = useCockpitFlow();
  return <TeamPanel key={adminKey(props, flow)} {...props}/>;
}

function TeamPanel({ role, customerId, sites, siteId, l2Key, sceneReadonly, allowEnergyControl }: TeamProps) {
  const { authority, sceneReadonly: sceneLocked, sceneMatches } = useCockpitFlow();
  const [customers, setCustomers] = useState<CockpitCustomerOption[]>([]);
  const [targetCid, setTargetCid] = useState(validAdminId(customerId) ? customerId : "");
  const [revision, setRevision] = useState(0);
  const administrator = role === "tenant" && authority !== "CUSTOMER_USER" && authority !== "SYS_ADMIN";
  const canChange = canManageTeamMembers(role) && (administrator || role === "manager") &&
    !sceneReadonly && !sceneLocked && sceneMatches !== false && allowEnergyControl && authority !== "SYS_ADMIN";
  useEffect(() => {
    if (!administrator || l2Key !== "members") return;
    let cancelled = false;
    void fetchTenantCustomers().then(list => {
      if (!cancelled) setCustomers(list.filter(c => validAdminId(c.id)));
    });
    return () => { cancelled = true; };
  }, [administrator, l2Key, revision]);

  if (l2Key === "matrix") {
    const roles = ["tenant", "manager", "operator", "viewer"] as const;
    return (
      <div className={styles.workspaceBody}>
        <HudPanel title="角色与菜单权限" subText="远控操作另需账号授权，场景只读时不能写入">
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
                <TbDetailRow title="功能权限" key={m.key}>
                  <td>
                    <strong>{m.label}</strong>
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
                          {acc === "full" ? "可用" : acc === "readonly" ? "只读" : "隐藏"}
                        </span>
                      </td>
                    );
                  })}
                </TbDetailRow>
              ))}
              <TbDetailRow title="核验权限">
                <td>
                  <strong>驳回处方或核验节能效果</strong>
                </td>
                <td>
                  <span className={`${styles.statusCell} ${styles.stOk}`}>允许</span>
                </td>
                <td>
                  <span className={`${styles.statusCell} ${styles.stErr}`}>无权限</span>
                </td>
                <td>
                  <span className={`${styles.statusCell} ${styles.stErr}`}>无权限</span>
                </td>
                <td>
                  <span className={`${styles.statusCell} ${styles.stErr}`}>无权限</span>
                </td>
              </TbDetailRow>
            </tbody>
          </table>
        </HudPanel>
      </div>
    );
  }

  if (authority === "SYS_ADMIN") return <AdminNote>请切换到目标企业后查看项目成员与项目空间授权。</AdminNote>;
  if (l2Key === "sites") {
    const visible = sites.filter(site => validAdminId(site.id) && (!customerId || !site.customerId || customerId === site.customerId));
    return <div className={styles.workspaceBody}>
      <HudPanel title="当前账号可见项目空间" subText="可见范围与远控授权分别核对">
        {!visible.length ? <AdminNote>未取得可见项目空间清单，请核实项目与项目空间授权。</AdminNote> :
          <table className={styles.dataTable}>
            <thead><tr><th>项目空间</th><th>资产编号</th><th>范围</th></tr></thead>
            <tbody>{visible.map(s => <TbDetailRow title="项目空间详情" key={s.id}>
              <td>{s.label || s.name}</td><td>{s.id}</td><td>{siteId === s.id ? "当前项目空间" : "可见"}</td>
            </TbDetailRow>)}</tbody>
          </table>}
      </HudPanel>
    </div>;
  }

  if (!canManageTeamMembers(role) || (role === "tenant" && !administrator)) {
    return <AdminNote>当前角色或场景不开放项目成员管理。</AdminNote>;
  }
  const title = customers.find(c => c.id === targetCid)?.title || targetCid;
  return <div className={styles.workspaceBody}>
    <HudPanel title="企业成员与远控授权" subText="远控开关影响该成员账号，实际设备权限仍受项目空间授权限制"
      rightSlot={<div className={admin.tools}>
        {administrator && <TbSelect aria-label="选择管理目标项目" className={styles.inputField} value={targetCid}
          onChange={event => setTargetCid(event.target.value)}>
          <option value="">选择项目</option>
          {targetCid && !customers.some(c => c.id === targetCid) && <option value={targetCid}>{title}</option>}
          {customers.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
        </TbSelect>}
        <button type="button" className={styles.btn} onClick={() => setRevision(v => v + 1)}>重新读取</button>
      </div>}>
      {validAdminId(targetCid) ?
        <CustomerTeam key={targetCid + ":" + revision} cid={targetCid} title={title}
          canChange={canChange} administrator={administrator}/> :
        <AdminNote>{administrator ? "请选择要管理的项目，未选项目时不会读取成员。" : "未绑定项目，无法核实成员范围。"}</AdminNote>}
    </HudPanel>
  </div>;
}

interface MembershipChange {
  row: CockpitTeamMemberRow;
  role: CustomerRole;
  control: boolean;
}

async function readTeamScope(cid: string) {
  const res = await cockpitRequest("GET", "/api/energy/visible-sites?customerId=" + cid);
  if (!res.ok || !Array.isArray(res.data?.assets) || typeof res.data.restricted !== "boolean") return null;
  const names = new Map<string, string>();
  for (const site of asArray(res.data.assets)) {
    const id = String(asObj(site.id).id ?? site.id);
    const owner = asObj(site.customerId).id ?? site.customerId;
    if (owner && owner !== cid) return null;
    if (validAdminId(id) && (site.energyIsSite === true || site.type === "项目空间")) {
      names.set(id, String(site.label || site.name || id));
    }
  }
  return { names, restricted: res.data.restricted };
}

function CustomerTeam({ cid, title, canChange, administrator }: {
  cid: string; title: string; canChange: boolean; administrator: boolean;
}) {
  const alive = useAdminSession();
  const [members, setMembers] = useState<CockpitTeamMemberRow[]>([]);
  const [scope, setScope] = useState<Awaited<ReturnType<typeof readTeamScope>>>(null);
  const [draft, setDraft] = useState<MembershipChange>();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("正在核对成员与授权范围…");
  const [search, setSearch] = useState("");
  const [onlyControl, setOnlyControl] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const current = await readTeamScope(cid);
      if (cancelled) return;
      if (!current || (!administrator && current.restricted)) {
        setFeedback(!current ? "项目范围核对失败，请重新读取。" : "当前账号仅管理指定项目空间，请联系项目主管核对成员授权。");
        return;
      }
      const rows = await fetchCustomerTeamMembers(cid);
      if (cancelled) return;
      setMembers(rows);
      setScope(current);
      setFeedback("");
    })().catch(() => { if (!cancelled) setFeedback("成员授权读取失败，请检查权限后重试。"); });
    return () => { cancelled = true; };
  }, [cid, administrator]);

  const editable = (row: CockpitTeamMemberRow) => Boolean(canChange && scope && validAdminId(row.userId) &&
    row.email !== row.userId && (!assignedRole(row) || assignedRole(row) === row.energyRole));
  const save = async () => {
    if (!draft || !editable(draft.row) || busy) return;
    const { row, role, control } = draft;
    const userId = row.userId;
    const allowed = role !== "viewer" && control;
    setBusy(true);
    setFeedback("");
    let submitted = false;
    try {
      const current = await readTeamScope(cid);
      if (!alive.current) return;
      if (!current || (!administrator && current.restricted)) throw new Error();
      const rows = await fetchCustomerTeamMembers(cid);
      if (!alive.current) return;
      if (!sameMember(row, rows.find(r => r.userId === userId))) {
        setMembers(rows);
        setFeedback("该成员授权或归属已发生变化，未提交。请核对最新名单。");
        return;
      }
      submitted = true;
      const result = await syncMemberRoleControl({ userId, roleKey: role, allowEnergyControl: allowed });
      if (!alive.current) return;
      const fresh = await fetchCustomerTeamMembers(cid);
      if (!alive.current) return;
      setMembers(fresh);
      const saved = fresh.find(r => r.userId === userId);
      const ok = result.ok && result.data?.ok === true && result.data.userId === userId &&
        result.data.energyRole === role && result.data.allowEnergyControl === allowed &&
        saved?.energyRole === role && saved.allowEnergyControl === allowed;
      setFeedback(ok ? "已回读确认 " + row.name + " 的角色与远控授权" : "权限变更未核对一致，请确认当前名单与项目空间角色。");
    } catch {
      if (alive.current) {
        setFeedback(submitted ? "未能回读权限，请重新读取后核对。" : "无法核对最新授权，未提交。请重新读取。");
        setScope(null);
        setMembers([]);
      }
    } finally {
      if (alive.current) { setBusy(false); setDraft(undefined); }
    }
  };
  const needle = search.trim().toLowerCase();
  const label = (role: CustomerRole, control: boolean) =>
    formatCockpitRoleLabel(role) + " · " + (control && role !== "viewer" ? "允许远控" : "禁止远控");
  const scopeText = (row: CockpitTeamMemberRow) => Object.entries(row.siteRoles).map(([id, r]) =>
    (scope?.names.get(id) || id) + " · " + (["manager", "operator", "viewer"].includes(r)
      ? formatCockpitRoleLabel(r as CustomerRole) : String(r))).join("、") || "未返回项目空间角色";
  const list = members.filter(m => (!onlyControl || m.allowEnergyControl) &&
    [m.name, m.email, scopeText(m)].some(v => v.toLowerCase().includes(needle)));
  return <div className={admin.block}>
    {feedback && <AdminNote>{feedback}</AdminNote>}
    {scope && <>
      <div className={admin.tools}>
        <TbInput className={styles.inputField} value={search} aria-label="查找成员" placeholder="搜索成员、邮箱或已分配项目空间"
          disabled={Boolean(draft)} onChange={e => setSearch(e.target.value)}/>
        <label><TbInput type="checkbox" checked={onlyControl} disabled={Boolean(draft)}
          onChange={e => setOnlyControl(e.target.checked)}/> 仅已授权远控</label>
        <span>已加载 {members.length} 人 · 远控授权 {members.filter(m => m.allowEnergyControl).length} 人</span>
      </div>
      <div className={admin.hint}>已分配项目空间角色的成员按最高角色生效。项目空间角色记录不代表完整可见范围。</div>
      {draft && <div className={admin.review} role="group" aria-label="确认权限变更">
        <div>项目 {title} · {draft.row.name}（{draft.row.email}）
          <div>{label(draft.row.energyRole, draft.row.allowEnergyControl)} → {label(draft.role, draft.control)}</div>
          <div className={admin.issue}>此变更针对整个成员账号，请核对其管辖项目空间。</div>
        </div>
        <button className={styles.btn} disabled={busy} onClick={() => setDraft(undefined)}>取消</button>
        <button className={styles.btn + " " + styles.btnPrimary} disabled={busy} onClick={() => void save()}>{busy ? "核对中…" : "确认变更并回读"}</button>
      </div>}
      {!list.length ? <div className={admin.empty}>{members.length ? "没有匹配成员" : "该项目暂无成员记录"}</div> :
        <div className={admin.table}><table className={styles.dataTable}>
          <thead><tr><th>成员及登录账号</th><th>项目空间角色记录</th><th>账号角色</th><th>设备远控</th><th>操作</th></tr></thead>
          <tbody>{list.map(row => {
            const locked = !editable(row) || Boolean(draft) || busy;
            return <TbDetailRow title="成员权限详情" key={row.userId} className={row === draft?.row ? styles.rowSelected : undefined}>
              <td className={admin.cell}><strong>{row.name}</strong><small>{row.email}</small></td>
              <td className={admin.cell}>{scopeText(row)}</td>
              <td>{!editable(row) ? formatCockpitRoleLabel(row.energyRole) : <TbSelect aria-label={row.name + " 的角色"} className={styles.inputField} value={row.energyRole}
                disabled={locked || Boolean(assignedRole(row))} onChange={e => {
                  const next = e.target.value as CustomerRole;
                  setFeedback("");
                  setDraft({ row, role: next, control: next !== "viewer" && row.allowEnergyControl });
                }}>
                <option value="manager">项目能源主管</option><option value="operator">项目空间值班员</option><option value="viewer">只读观察员</option>
              </TbSelect>}</td>
              <td><span className={row.allowEnergyControl ? styles.stOk : styles.stInfo}>
                {row.allowEnergyControl ? "已授权" : "未授权"}</span></td>
              <td>{editable(row) && row.energyRole !== "viewer" ?
                <button className={styles.btn} disabled={locked} onClick={() => {
                  setFeedback(""); setDraft({ row, role: row.energyRole, control: !row.allowEnergyControl });
                }}>{row.allowEnergyControl ? "撤销远控" : "授权远控"}</button> : "只读"}</td>
            </TbDetailRow>;
          })}</tbody>
        </table></div>}
    </>}
  </div>;
}
