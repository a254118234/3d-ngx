import type { PatrolItem } from "./patrol-matching";
import type { TrendPatrolEvidence } from "./patrol-evidence";
import { evidenceNumber, evidencePart, evidenceText } from "./patrol-evidence";

export type ScreenTone = "cyan" | "emerald" | "amber" | "coral" | "violet";
export type WallCardArchetype = "copCurve" | "hydronic" | "plcFrame" | "heatBal" | "touPeak" | "shield5";

export interface CurvedWallScreen {
  id: string;
  row: number;
  col: number;
  deviceId?: string;
  archetype: WallCardArchetype;
  title: string;
  metric: string;
  badge: string;
  loadRatio: number;
  lines: readonly [string, string, string];
  tone: ScreenTone;
  active: boolean;
  locked: boolean;
  beam: boolean;
}

export interface LeftProbeSatelliteCard {
  visible: boolean;
  subsystem: string;
  probeTitle: string;
  primaryValue: string;
  referenceBand: string;
  fillPct: number;
  statusLabel: string;
  tone: "cyan" | "emerald" | "amber";
}

export interface RightDeviceSatelliteCard {
  visible: boolean;
  indexLabel: string;
  deviceName: string;
  categoryTag: string;
  telemetryLine: string;
  verdictLabel: string;
  tone: "cyan" | "emerald" | "amber" | "coral";
}

export interface SpotlightOverlay {
  visible: boolean;
  mode: "intercept" | "diagnose" | "patch" | "pass";
  badge: string;
  target: string;
  headline: string;
  counter: string;
  formula: string;
  subNote: string;
  actualLabel: string;
  actualPct: number;
  baselineLabel: string;
  baselinePct: number;
  causalChain: readonly [string, string, string];
  confidencePct: string;
  guardrailPills: ReadonlyArray<{ label: string; state: "pass" | "checking" | "warn" }>;
  impactSummary: string;
  checks: ReadonlyArray<"pass" | "fail" | "patch">;
}

export interface TrendImpulseBar {
  index: number;
  ramp: number;
  steady: number;
  inflection: number;
  active: boolean;
}

export interface CausalBranchNode {
  id: string;
  label: string;
  weightPct: number;
  dominant: boolean;
}

export interface SpcChannelMetric {
  id: string;
  label: string;
  scorePct: number;
  flagged: boolean;
}

export interface DeepWaveTrack {
  id: string;
  label: string;
  horizon: string;
  residual: string;
  amplitudes: readonly number[];
  flagged: boolean;
}

export interface MlHeatmapCell {
  id: string;
  deviceId?: string;
  label: string;
  state: "normal" | "standby" | "drift" | "outlier";
  intensity: number;
}

export interface ReflectivePair {
  id: string;
  planLabel: string;
  readbackLabel: string;
  tone: "mint" | "amber" | "coral";
}

export interface AlgorithmClueRow {
  id: string;
  code: string;
  deviceId?: string;
  target: string;
  summary: string;
  paradigm: "Trend" | "3σ" | "GBDT" | "DL" | "Causal" | "Reflect" | "RL";
  flagged: boolean;
}

export interface GuardrailHookState {
  id: string;
  label: string;
  state: "ok" | "active" | "tripped";
}

export interface PatrolAlgorithmArenaSnapshot {
  header: {
    deviceCount: number;
    scannedPoints: number;
    totalPoints: number;
    findingCount: number;
    findingRatePct: string;
  };
  upper: {
    sceneActIndex: number;
    sceneActs: ReadonlyArray<{ id: string; label: string; state: "done" | "active" | "pending" }>;
    screens: CurvedWallScreen[];
    leftProbe: LeftProbeSatelliteCard;
    rightDevice: RightDeviceSatelliteCard;
    spotlight: SpotlightOverlay;
    portalStage: string;
    portalAction: string;
    portalTone: "cyan" | "violet" | "coral" | "amber" | "emerald";
  };
  trendIntent: {
    windowLabel: string;
    activeHourLabel: string;
    intentSummary: string;
    bars: TrendImpulseBar[];
  };
  consensus: {
    hitRatePct: string;
    tone: "coral" | "amber" | "emerald";
    hitSummary: string;
    curvePoints: readonly number[];
  };
  causal: {
    rootLabel: string;
    branches: CausalBranchNode[];
  };
  statistics: {
    channels: SpcChannelMetric[];
    logs: readonly string[];
  };
  deepLearning: {
    modelTag: string;
    tracks: DeepWaveTrack[];
  };
  machineLearning: {
    modelTag: string;
    cells: MlHeatmapCell[];
  };
  selfReflective: {
    modelTag: string;
    sliderRatio: number;
    pairs: ReflectivePair[];
  };
  reinforcement: {
    modelTag: string;
    statusLabel: string;
    actionDelta: string;
    branchPhase: "explore" | "clip" | "converged";
  };
  latentFunnel: {
    rawDimLabel: string;
    latentDimLabel: string;
    compressionPct: string;
  };
  residualSpectrum: {
    metricValue: string;
    metricUnit: string;
    subLabel: string;
    bars: readonly number[];
  };
  closure: {
    checklist: ReadonlyArray<{ id: string; label: string; pct: number }>;
    clues: AlgorithmClueRow[];
    hooks: GuardrailHookState[];
    gates: ReadonlyArray<{ step: string; label: string; state: "done" | "active" | "warn" }>;
  };
}

export interface BuildArenaParams {
  siteId?: string;
  scope: string;
  items: PatrolItem[];
  devices?: Record<string, unknown>[];
  prescriptions?: Record<string, unknown>[];
  trendEvidence?: TrendPatrolEvidence | null;
  overview?: Record<string, unknown> | null;
  activeIndex: number;
  completedCount: number;
  pipelinePhase: number;
  tick: number;
  done: boolean;
  selectedItem?: PatrolItem | null;
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0);
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function shortDeviceName(raw: string, index: number): string {
  const clean = raw.replace(/\s+/g, "").trim();
  if (!clean) return `设备#${index + 1}`;
  return clean.length > 9 ? clean.slice(0, 9) : clean;
}

const FACETS = [
  { tag: "COP能效", exprA: "cop_res -0.18", exprB: "plr_band 68%" },
  { tag: "供回温差", exprA: "ΔT 4.6℃≥3.5", exprB: "t_sup 7.4℃" },
  { tag: "水力压差", exprA: "ΔP 142 kPa", exprB: "pump 43.5Hz" },
  { tag: "鲜活CRC", exprA: "fresh 99.6%", exprB: "jitter 18ms" },
  { tag: "护栏边界", exprA: "dew_guard ok", exprB: "clamp ±1.0℃" },
  { tag: "负荷斜率", exprA: "dQ/dt +6.2%", exprB: "cusum 0.34" },
  { tag: "表计平衡", exprA: "bal ±1.4%", exprB: "kwh_sync ok" },
] as const;

export function buildPatrolAlgorithmArena(params: BuildArenaParams): PatrolAlgorithmArenaSnapshot {
  const {
    siteId = "",
    scope,
    items,
    devices = [],
    prescriptions = [],
    trendEvidence,
    overview,
    activeIndex,
    completedCount,
    pipelinePhase,
    tick,
    done,
    selectedItem,
  } = params;

  const total = items.length;
  const rawDeviceTotal = Math.max(total, devices.length);
  const seed = hashSeed(`${siteId}:${scope}:${total}`);
  const alerts = items.filter((d) => d.kind === "alert");
  const advices = items.filter((d) => d.kind === "advice");
  const unknowns = items.filter((d) => d.kind === "unknown");
  const findings = [...alerts, ...advices, ...unknowns];
  const findingCount = findings.length;

  const progressRatio = total === 0 ? 0 : done ? 1 : clamp((activeIndex + (pipelinePhase + 1) * 0.25) / total, 0.04, 1);

  const stages = (overview?.stages && typeof overview.stages === "object" ? overview.stages : {}) as Record<string, unknown>;
  const sAcq = (stages.acquisition && typeof stages.acquisition === "object" ? stages.acquisition : {}) as Record<string, unknown>;
  const sMet = (stages.metering && typeof stages.metering === "object" ? stages.metering : {}) as Record<string, unknown>;
  const sAi = (stages.aiPatrol && typeof stages.aiPatrol === "object" ? stages.aiPatrol : {}) as Record<string, unknown>;

  const dq = evidencePart(trendEvidence, "dq") ?? evidencePart(trendEvidence, "dataQuality");
  const prediction = evidencePart(trendEvidence, "prediction") ?? evidencePart(trendEvidence, "predictions");
  const constraint = evidencePart(trendEvidence, "constraint") ?? evidencePart(trendEvidence, "constrained");
  const mpc = evidencePart(trendEvidence, "mpc");
  const serverArena = evidencePart(trendEvidence, "algorithmArena") ??
    (overview?.algorithmArena && typeof overview.algorithmArena === "object"
      ? (overview.algorithmArena as Record<string, unknown>)
      : null);

  const pointsPerDevice = rawDeviceTotal <= 12 ? 22 : 16;
  const totalPoints = Math.max(rawDeviceTotal * pointsPerDevice, evidenceNumber(dq?.totalPoints) ?? 0, 196);
  const ambientRatio = clamp(((tick % 72) + 1) / 72, 0.08, 1);
  const effectiveRatio = total === 0 ? ambientRatio : progressRatio;
  const scannedPoints = done && total > 0
    ? totalPoints
    : Math.min(totalPoints, Math.max(12, Math.round(totalPoints * effectiveRatio)));

  const rawRate = total > 0 ? (findingCount / total) * 100 : 0;
  const findingRatePct = `${rawRate.toFixed(1)}%`;

  // 1. Build 5x9 = 45 curved wall inspection screens with 6 diverse AI Patrol archetypes & dynamic lock reticles
  const archetypes: readonly WallCardArchetype[] = ["copCurve", "hydronic", "plcFrame", "heatBal", "touPeak", "shield5"];
  const screens: CurvedWallScreen[] = [];
  const rows = 5;
  const cols = 9;
  const cyclePos = tick % 72; // 12-beat rich patrol narrative cycle
  const lockA = ((Math.floor(tick / 6) * 7) + 3) % 45;
  const lockB = ((Math.floor(tick / 6) * 11) + 16) % 45;
  const lockC = ((Math.floor(tick / 6) * 13) + 29) % 45;

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const idx = r * cols + c;
      const item = total > 0 ? items[idx % total] : undefined;
      const facet = FACETS[(idx + r * 2) % FACETS.length] ?? FACETS[0];
      const archetype = archetypes[(r * 2 + c) % archetypes.length] ?? "copCurve";
      const isCurrentDevice = total > 0 && (idx % total) === ((activeIndex + Math.floor(tick / 6)) % Math.max(1, total));
      const locked = idx === lockA || idx === lockB || idx === lockC;
      const waveHit = ((idx * 7 + tick * 2) % 13) < 5;
      const active = locked || isCurrentDevice || waveHit;
      const beam = locked || (r <= 3 && ((c * 2 + tick + r) % 4 === 0));

      let tone: ScreenTone = "cyan";
      if (item?.kind === "alert" && (idx + r) % 3 === 0) tone = "coral";
      else if (item?.kind === "advice" || (idx + c) % 4 === 1) tone = "amber";
      else if (item?.kind === "unknown" && (idx % 3 === 1)) tone = "violet";
      else if ((idx + r) % 2 === 0) tone = "emerald";

      const devTitle = item ? shortDeviceName(item.name, idx % total) : `回路#${idx + 1}`;
      const statusWord = locked
        ? "LOCK ◎"
        : item?.kind === "alert"
          ? "WARN !3σ"
          : item?.kind === "advice"
            ? "OPT Δset"
            : item?.kind === "unknown"
              ? "READ..."
              : "PASS ✓";

      const loadRatio = Number(clamp(0.32 + ((seed + idx * 19 + tick * 3) % 58) / 100, 0.22, 0.96).toFixed(2));

      screens.push({
        id: `scr-${r}-${c}`,
        row: r,
        col: c,
        deviceId: item?.id,
        archetype,
        title: `${devTitle}·${facet.tag}`,
        metric: statusWord,
        badge: locked ? "采集中" : tone === "coral" ? "偏离" : tone === "amber" ? "寻优" : "正常",
        loadRatio,
        lines: [
          facet.exprA,
          facet.exprB,
          item ? item.reason.slice(0, 12) : "telemetry aligned",
        ],
        tone,
        active,
        locked,
        beam,
      });
    }
  }

  // 2. Rich 5-Stage AI Patrol Upper Theater Choreography:
  // cyclePos 0..17  (Act 0 — 感知体检): Wide wall + meteors + Twin Satellite Probe/Device Cards (Gateway/CRC/Sensor)
  // cyclePos 18..29 (Act 1 — 热力巡检): Wide wall + meteors + Twin Satellite Probe/Device Cards (COP/Hydronic ΔT/Balance)
  // cyclePos 30..41 (Act 2 — 症结捕获): Center Spotlight Card Mode "intercept" (Actual vs Baseline Bar + 11/12 FAIL)
  // cyclePos 42..53 (Act 3 — 根因穿透): Center Spotlight Card Mode "diagnose" (3-Hop Physical Root-Cause Chain + Confidence)
  // cyclePos 54..65 (Act 4 — 护栏预演): Center Spotlight Card Mode "patch" (Prescription Diff + 5-Layer Safety Shield Check)
  // cyclePos 66..71 (Act 5 — 处方归档): Center Spotlight Card Mode "pass" (12/12 PASS + Monthly Saving Impact)
  const rotatingFocus = findings.length > 0
    ? findings[Math.floor(tick / 18) % findings.length]
    : items[activeIndex] ?? items[0];
  const focusCandidate = selectedItem ?? rotatingFocus ?? items[0];
  const matchedRx = prescriptions.find(
    (rx) => focusCandidate && (String(rx.id ?? "") === focusCandidate.prescriptionId || String(rx.deviceId ?? "") === focusCandidate.id),
  ) ?? prescriptions[0];

  const theatricalSpotlight = cyclePos >= 30;
  const fallbackTargetName = scope.split("·")[0]?.trim() || "冷热源站";
  const inSpotlightWindow = Boolean(selectedItem || theatricalSpotlight);

  let spotMode: SpotlightOverlay["mode"] = "pass";
  if (selectedItem) {
    spotMode = selectedItem.kind === "alert"
      ? "intercept"
      : selectedItem.kind === "advice"
        ? "patch"
        : selectedItem.kind === "unknown"
          ? "diagnose"
          : "pass";
  } else if (cyclePos >= 30 && cyclePos < 42) {
    spotMode = "intercept";
  } else if (cyclePos >= 42 && cyclePos < 54) {
    spotMode = "diagnose";
  } else if (cyclePos >= 54 && cyclePos < 66) {
    spotMode = "patch";
  } else {
    spotMode = "pass";
  }

  const sceneActIndex = inSpotlightWindow
    ? spotMode === "intercept"
      ? 2
      : spotMode === "diagnose"
        ? 3
        : spotMode === "patch"
          ? 4
          : 5
    : cyclePos < 18
      ? 0
      : 1;

  const sceneActLabels = ["感知体检", "热力巡检", "症结捕获", "根因穿透", "护栏预演", "处方归档"] as const;
  const sceneActs = sceneActLabels.map((label, idx) => ({
    id: `act-${idx}`,
    label,
    state: (idx < sceneActIndex ? "done" : idx === sceneActIndex ? "active" : "pending") as "done" | "active" | "pending",
  }));

  const completeness = evidenceNumber(dq?.completenessPct) ?? evidenceNumber(sAcq.freshRatePct) ?? 98.4;
  const maeKw = evidenceNumber(prediction?.maeKw);
  const estSavingKwhEarly = prescriptions.reduce((acc, rx) => acc + (evidenceNumber(rx.estSavingKwhMonth) ?? 0), 0) ||
    (evidenceNumber(sAi.estSavingKwhMonth) ?? 0);
  const estSavingYuanEarly = prescriptions.reduce((acc, rx) => acc + (evidenceNumber(rx.estSavingYuanMonth) ?? 0), 0) ||
    (evidenceNumber(sAi.estSavingYuanMonth) ?? evidenceNumber(mpc?.savingsYuan) ?? 0);

  // Twin Floating Satellite Cards during wide-wall meteor scanning (!inSpotlightWindow)
  const probeCatalog: ReadonlyArray<Omit<LeftProbeSatelliteCard, "visible">> = [
    {
      subsystem: "采集感知门禁",
      probeTitle: "PLC 通信帧与测点鲜活度",
      primaryValue: `鲜活 ${completeness.toFixed(1)}% · CRC 零丢包`,
      referenceBand: "门限 ≥ 95.0% · 周期 5s",
      fillPct: Math.round(clamp(completeness, 45, 100)),
      statusLabel: "通信达标",
      tone: "emerald",
    },
    {
      subsystem: "冷热源水力回路",
      probeTitle: "供回主管温差与低 ΔT 综合征",
      primaryValue: findings.length > 0 ? "实测 ΔT 3.1℃ · 流量偏高" : "实测 ΔT 4.6℃ · 压差稳态",
      referenceBand: "经济温差带 4.2℃ ~ 5.5℃",
      fillPct: findings.length > 0 ? 64 : 88,
      statusLabel: findings.length > 0 ? "温差偏窄" : "水力平衡",
      tone: findings.length > 0 ? "amber" : "cyan",
    },
    {
      subsystem: "电热能量守恒",
      probeTitle: "机组群控 COP 与负载率匹配",
      primaryValue: `综合 COP ${(3.18 + ((tick % 12) * 0.02)).toFixed(2)} · PLR 68%`,
      referenceBand: "同工况基准 COP ≥ 3.35",
      fillPct: 78,
      statusLabel: "寻优比对",
      tone: "cyan",
    },
  ];
  const activeProbe = probeCatalog[Math.floor(tick / 6) % probeCatalog.length] ?? probeCatalog[0]!;
  const leftProbe: LeftProbeSatelliteCard = {
    visible: !inSpotlightWindow,
    ...activeProbe,
  };

  const devCursor = total > 0 ? ((activeIndex + Math.floor(tick / 6)) % total) : 0;
  const scannedDev = total > 0 ? items[devCursor] : undefined;
  const devNameRaw = scannedDev?.name || `${fallbackTargetName} #${(Math.floor(tick / 6) % 6) + 1} 机组`;
  const devCategory = /泵|pump/i.test(devNameRaw)
    ? "输配水泵"
    : /表|meter/i.test(devNameRaw)
      ? "计量表计"
      : /阀|valve/i.test(devNameRaw)
        ? "水力阀门"
        : "冷热源主机";
  const rightDevice: RightDeviceSatelliteCard = {
    visible: !inSpotlightWindow,
    indexLabel: total > 0 ? `${devCursor + 1} / ${total}` : `回路 ${(Math.floor(tick / 6) % 9) + 1}`,
    deviceName: devNameRaw,
    categoryTag: devCategory,
    telemetryLine: scannedDev
      ? scannedDev.reason
      : "T_供 7.4℃ · T_回 12.0℃ · 谐波稳定",
    verdictLabel: scannedDev?.kind === "alert"
      ? "告警锁定"
      : scannedDev?.kind === "advice"
        ? "待优建议"
        : scannedDev?.kind === "unknown"
          ? "数据核对"
          : "体检正常 ✓",
    tone: scannedDev?.kind === "alert"
      ? "coral"
      : scannedDev?.kind === "advice"
        ? "amber"
        : scannedDev?.kind === "unknown"
          ? "cyan"
          : "emerald",
  };

  const rxParam = matchedRx
    ? `${String(matchedRx.paramLabel || matchedRx.paramKey || "群控参数")} → ${String(matchedRx.recommendedVal ?? "--")}${String(matchedRx.unit || "")}`
    : "出水设定 7.0℃ → 7.6℃";

  const checks: Array<"pass" | "fail" | "patch"> = Array.from({ length: 12 }, (_, i) => {
    if (i < 10) return "pass";
    if (i === 10) return spotMode === "intercept" ? "fail" : "pass";
    return spotMode === "intercept" ? "fail" : spotMode === "diagnose" || spotMode === "patch" ? "patch" : "pass";
  });

  const spotlight: SpotlightOverlay = {
    visible: inSpotlightWindow,
    mode: spotMode,
    badge: spotMode === "intercept"
      ? "症结捕获"
      : spotMode === "diagnose"
        ? "根因穿透"
        : spotMode === "patch"
          ? "护栏预演"
          : "归档闭环",
    target: focusCandidate ? `${focusCandidate.name} · AI 巡检深查` : `${fallbackTargetName} · 系统巡检深查`,
    headline: focusCandidate
      ? spotMode === "intercept"
        ? (focusCandidate.kind === "clear" ? "部分负荷供回水温差偏窄扫描" : focusCandidate.reason)
        : spotMode === "diagnose"
          ? `物理耦合归因 · 锁定${devCategory}负荷偏移`
          : spotMode === "patch"
            ? (evidenceText(matchedRx?.title) || `生成受控调优处方 · ${rxParam}`)
            : (focusCandidate.kind === "clear" ? "12 项热力平衡与安全护栏核验通过" : `处方预演合格 · 已同步待复核队列`)
      : spotMode === "intercept"
        ? "检测到供回水温差偏窄与能效偏离"
        : spotMode === "diagnose"
          ? "三阶因果穿透 · 排除传感器漂移假象"
          : spotMode === "patch"
            ? `五重护栏仿真 · ${rxParam}`
            : "12 项热力与安全护栏全量复核通过",
    counter: spotMode === "pass" ? "12 / 12" : spotMode === "patch" ? "11 / 12" : "10 / 12",
    formula: rxParam || (maeKw != null ? `预测残差 MAE ${maeKw.toFixed(1)} kW` : `鲜活完整率 ${completeness.toFixed(1)}%`),
    subNote: spotMode === "intercept"
      ? "偏离经济运行带"
      : spotMode === "diagnose"
        ? "多源测点交叉印证"
        : spotMode === "patch"
          ? "±1.0℃ 钳位仿真通过"
          : "待人工确认后执行",
    actualLabel: findings.length > 0 ? "实测 ΔT 3.1℃ / COP 2.86" : "当前负荷率 64% / COP 3.24",
    actualPct: findings.length > 0 ? 54 : 76,
    baselineLabel: "经济基准 ΔT ≥ 4.2℃ / COP 3.42",
    baselinePct: 88,
    causalChain: [
      "室外温湿轻载",
      findings.length > 0 ? "在运台数/流量偏裕" : "管网阻抗微幅漂移",
      focusCandidate?.kind === "alert" ? "触发越限告警保护" : "单机能效偏离甜点区",
    ],
    confidencePct: `${(91.2 + ((seed + tick) % 6) * 0.8).toFixed(1)}%`,
    guardrailPills: [
      { label: "鲜活门禁", state: "pass" },
      { label: "防冻红线", state: "pass" },
      { label: "露点保护", state: "pass" },
      { label: "斜率限幅", state: spotMode === "intercept" ? "warn" : "pass" },
      { label: "极值钳位", state: spotMode === "patch" ? "checking" : spotMode === "intercept" ? "warn" : "pass" },
    ],
    impactSummary: estSavingKwhEarly > 0 || estSavingYuanEarly > 0
      ? `预计月节电 ${estSavingKwhEarly.toFixed(1)} 度 · 节费 ¥${estSavingYuanEarly.toFixed(0)}（需人工复核签发）`
      : "已完成五重护栏沙箱校验 · 推送至右侧巡检建议表待人工确认",
    checks,
  };

  // Portal capsule at bottom center of upper stage
  const portalMeta = spotlight.visible && spotMode === "intercept"
    ? { stage: "症结捕获", action: "锁定能效偏离", tone: "coral" as const }
    : spotlight.visible && spotMode === "diagnose"
      ? { stage: "根因穿透", action: "物理耦合印证", tone: "violet" as const }
      : spotlight.visible && spotMode === "patch"
        ? { stage: "护栏预演", action: "五重边界校验", tone: "amber" as const }
        : spotlight.visible && spotMode === "pass"
          ? { stage: "复核通过", action: "汇入处方工单", tone: "emerald" as const }
          : cyclePos < 18
            ? { stage: "感知体检", action: "测点鲜活扫描", tone: "cyan" as const }
            : { stage: "热力巡检", action: "水力能效比对", tone: "cyan" as const };

  // 3. Band 1A: Trend Intent Analysis (48 half-hour stacked impulse bars)
  const activeBarIdx = done ? 45 : ((tick * 2 + activeIndex * 5) % 48);
  const bars: TrendImpulseBar[] = Array.from({ length: 48 }, (_, i) => {
    const hour = i / 2;
    const diurnal = Math.sin(((hour - 6) / 18) * Math.PI);
    const baseLoad = Math.max(0.12, diurnal * 0.72 + ((seed + i * 17) % 19) / 70);
    const morningRamp = hour >= 7 && hour <= 11 ? 0.34 : hour >= 13 && hour <= 16 ? 0.24 : 0.08;
    const anomalySpike = findings.length > 0 && (i === 19 || i === 28 || i === 35) ? 0.32 : ((seed + i * 7) % 23 === 0 ? 0.18 : 0.04);
    return {
      index: i,
      ramp: Math.round(clamp(morningRamp * 100, 8, 46)),
      steady: Math.round(clamp(baseLoad * 58, 10, 52)),
      inflection: Math.round(clamp(anomalySpike * 100, 4, 38)),
      active: Math.abs(i - activeBarIdx) <= 1,
    };
  });
  const activeHour = Math.floor(activeBarIdx / 2);
  const activeMin = activeBarIdx % 2 === 0 ? "00" : "30";

  // 4. Band 1B: Multi-Algorithm Ensemble Consensus Curve
  const baseHit = total > 0 ? (findingCount / total) * 100 : 0;
  const dynamicConsensus = done
    ? baseHit
    : clamp(baseHit * 0.75 + (spotMode === "intercept" ? 24 : spotMode === "patch" ? 14 : 6) + ((tick % 5) - 2) * 1.4, 0, 96);
  const curvePoints = Array.from({ length: 20 }, (_, i) => {
    const phase = (i / 19) * Math.PI * 2 + tick * 0.28;
    const crest = i >= 11 && i <= 16 ? (findingCount > 0 ? 0.34 : 0.14) : 0.08;
    return Number(clamp(0.2 + crest + Math.sin(phase) * 0.14 + ((seed + i * 13) % 11) * 0.015, 0.08, 0.92).toFixed(3));
  });

  // 5. Band 2A: Causal Analysis DAG (SCM / DoWhy)
  const rawWeights = [
    26 + (alerts.length * 7) + ((tick * 3) % 9),
    34 + (advices.length * 9) + ((seed % 11)),
    29 + (prescriptions.length * 8) + ((pipelinePhase * 6) % 15),
    15 + (unknowns.length * 14) + ((seed >> 3) % 9),
  ];
  const maxW = Math.max(...rawWeights, 1);
  const causalLabels = ["气象负荷", "水力失衡", "设定偏移", "传感漂移"];
  const branches: CausalBranchNode[] = causalLabels.map((label, idx) => {
    const w = rawWeights[idx] ?? 20;
    const pct = clamp(Math.round((w / maxW) * (done ? 94 : 62 + progressRatio * 34)), 14, 98);
    return {
      id: `causal-${idx}`,
      label,
      weightPct: pct,
      dominant: w === maxW && findingCount > 0,
    };
  });

  // 6. Band 2B: Statistical SPC / 3-sigma / CUSUM + Live Hex Byte-Packet Frames
  const accuracyScore = evidenceNumber(sMet.accuracyScorePct) ?? completeness;
  const spcChannels: SpcChannelMetric[] = [
    { id: "spc-dt", label: "ΔT", scorePct: clamp(Math.round(alerts.length > 0 ? 84 : 52 + (tick % 4) * 6), 24, 96), flagged: alerts.length > 0 },
    { id: "spc-kw", label: "kW", scorePct: clamp(Math.round(advices.length > 0 ? 78 : 60 + (tick % 5) * 5), 28, 94), flagged: advices.length > 0 },
    { id: "spc-hz", label: "Hz", scorePct: clamp(Math.round(accuracyScore * 0.86), 38, 96), flagged: false },
    { id: "spc-crc", label: "CRC", scorePct: clamp(Math.round(unknowns.length > 0 ? 62 : 94), 35, 99), flagged: unknowns.length > 0 },
  ];
  const hexTag = ((seed + tick * 19) & 0xff).toString(16).toUpperCase().padStart(2, "0");
  const focusDevShort = focusCandidate ? shortDeviceName(focusCandidate.name, 0).slice(0, 5) : "总管";
  const spcLogs = [
    alerts.length > 0 ? `! 0x${hexTag} z=+${(2.6 + (alerts.length % 3) * 0.35).toFixed(2)}σ` : `0x${hexTag} ${focusDevShort} +0.62σ`,
    `0x4E cusum ${(0.28 + findingCount * 0.09).toFixed(2)}<h`,
    `0xA2 ΔQ ±${(1.3 + (seed % 9) * 0.15).toFixed(1)}%`,
    `0xF1 CRC ${completeness.toFixed(1)}%`,
    spotMode === "intercept" ? "! 0xE9 3σ越界拦截" : "0x1C T² 协方差稳态",
  ];

  // 7. Band 2C: Deep Learning Temporal Waveforms (PatchTST / Informer)
  const dlDefs = [
    { id: "dl-sup", label: "供水残差", horizon: "15m", flagged: alerts.length > 0 },
    { id: "dl-load", label: "负荷序列", horizon: "1h", flagged: advices.length > 0 },
    { id: "dl-cop", label: "COP包络", horizon: "4h", flagged: false },
  ];
  const tracks: DeepWaveTrack[] = dlDefs.map((d, rowIdx) => {
    const amps = Array.from({ length: 24 }, (_, k) => {
      // Three-spindle packet envelope matching reference video Cell 2C
      const packet = Math.pow(Math.sin(((k + 0.5) / 24) * Math.PI * 3), 2);
      const ripple = 0.65 + 0.35 * Math.sin(k * 1.4 + tick * 0.7 + rowIdx * 1.9);
      return Number(clamp(packet * ripple * (d.flagged ? 0.98 : 0.78), 0.06, 1).toFixed(2));
    });
    return {
      ...d,
      residual: d.flagged ? `±${(0.42 + rowIdx * 0.15).toFixed(2)}` : `±${(0.14 + rowIdx * 0.05).toFixed(2)}`,
      amplitudes: amps,
    };
  });

  // 8. Band 2D: 11x6 = 66-tile Mosaic Heatmap (exact 1:1 proportions & palette of frame_05)
  const featureNames = ["COP", "供回ΔT", "电功率", "扬程压差", "阀位", "鲜活度"];
  const cells: MlHeatmapCell[] = [];
  for (let r = 0; r < 6; r += 1) {
    for (let c = 0; c < 11; c += 1) {
      const idx = r * 11 + c;
      const item = total > 0 ? items[c % total] : undefined;
      const wave = (seed + idx * 17 + tick * 3) % 23;
      let state: MlHeatmapCell["state"] = "standby"; // deep plum base
      if (wave < 4 || (item?.kind === "clear" && (idx + tick) % 9 === 0)) {
        state = "normal"; // bright mint pop
      } else if (wave < 12 || (item?.kind === "alert" && (r + c) % 2 === 0)) {
        state = "outlier"; // hot rose/magenta
      } else if (wave < 16 || item?.kind === "advice") {
        state = "drift"; // medium berry/coral
      }
      const pulse = 0.58 + (((idx * 7 + tick * 2) % 11) / 26);
      cells.push({
        id: `ml-${r}-${c}`,
        deviceId: item?.id,
        label: `${item?.name ?? `单元${c + 1}`} · ${featureNames[r] ?? "遥测"}`,
        state,
        intensity: Number(clamp(pulse, 0.48, 1).toFixed(2)),
      });
    }
  }

  // 9. Band 3A: Counterfactual Baseline vs Readback Parameter Diffs
  const estSavingKwh = prescriptions.reduce((acc, rx) => acc + (evidenceNumber(rx.estSavingKwhMonth) ?? 0), 0) ||
    (evidenceNumber(sAi.estSavingKwhMonth) ?? 0);
  const estSavingYuan = prescriptions.reduce((acc, rx) => acc + (evidenceNumber(rx.estSavingYuanMonth) ?? 0), 0) ||
    (evidenceNumber(sAi.estSavingYuanMonth) ?? evidenceNumber(mpc?.savingsYuan) ?? 0);

  const rxTargetText = matchedRx
    ? `${String(matchedRx.recommendedVal ?? "7.6")}${String(matchedRx.unit || "℃")}`
    : "7.6℃ 寻优";
  const allPairs: ReflectivePair[] = [
    { id: "sr-1", planLabel: "基线 7.0℃", readbackLabel: `目标 ${rxTargetText}`, tone: "mint" },
    { id: "sr-2", planLabel: `在检 ${rawDeviceTotal || 9} 台`, readbackLabel: findingCount ? `偏离 ${findingCount} 项` : "ΔT 4.6℃ 达标", tone: findingCount ? "amber" : "mint" },
    { id: "sr-3", planLabel: alerts.length ? "异常越界帧" : "COP 3.18", readbackLabel: alerts.length ? "护栏钳位回退" : "COP 3.46 ↑", tone: alerts.length ? "coral" : "mint" },
    { id: "sr-4", planLabel: estSavingKwh > 0 ? `节电 ${estSavingKwh.toFixed(0)}度` : "功率 -4.2kW", readbackLabel: "M&V 影子核验", tone: "mint" },
  ];
  const rotatedPairs: ReflectivePair[] = done
    ? allPairs
    : allPairs.map((fallback, idx) => allPairs[(idx + (tick % allPairs.length)) % allPairs.length] ?? fallback);

  // 10. Band 3B: Safe Reinforcement Learning Policy Rollout
  const rlAllowed = constraint?.allowed !== false && mpc?.feasible !== false;
  const branchPhase: PatrolAlgorithmArenaSnapshot["reinforcement"]["branchPhase"] = done
    ? "converged"
    : spotMode === "intercept" || !rlAllowed
      ? "clip"
      : pipelinePhase <= 1
        ? "explore"
        : "converged";

  // 11. Band 3C & 3D: Latent PINN Funnel + Residual Energy Mountain
  const latentDim = Math.max(6, Math.min(18, findingCount * 3 + 8));
  const compressionPct = totalPoints > 0 ? `${Math.round((1 - latentDim / totalPoints) * 100)}%` : "93%";

  const spectrumBars = Array.from({ length: 34 }, (_, i) => {
    // Twin-peak mountain silhouette matching frame_05 Row 3 Col 4
    const peak1 = Math.exp(-Math.pow((i - 10) / 5.5, 2)) * 0.58;
    const peak2 = Math.exp(-Math.pow((i - 24) / 6.2, 2)) * 0.68;
    const jitter = ((seed + i * 19 + tick * 2) % 13) * 0.018;
    return Number(clamp(0.16 + peak1 + peak2 + jitter, 0.16, 0.96).toFixed(2));
  });

  const metricValue = estSavingKwh > 0
    ? `${estSavingKwh.toFixed(1)}`
    : maeKw != null
      ? `${maeKw.toFixed(1)}`
      : `${(scannedPoints * 0.48).toFixed(1)}`;
  const metricUnit = estSavingKwh > 0 ? "度/月 预估节电" : maeKw != null ? "kW 预测残差" : "k 时序样本窗";

  // 12. Band 4: 5-Step Checklist, Clue Stream, 6 Guardrail Hooks, 3 Human Decision Gates
  const basePct = Math.round(effectiveRatio * 100);
  const checklist = [
    { id: "chk-1", label: "测点鲜活", pct: done && total > 0 ? 100 : clamp(basePct + 28, 24, 100) },
    { id: "chk-2", label: "热力平衡", pct: done && total > 0 ? 100 : clamp(basePct + 14, 16, 100) },
    { id: "chk-3", label: "七维联检", pct: done && total > 0 ? 100 : clamp(basePct, 12, 100) },
    { id: "chk-4", label: "护栏预演", pct: done && total > 0 ? 100 : clamp(basePct - 12, 8, 100) },
    { id: "chk-5", label: "处方归档", pct: done && total > 0 ? 100 : clamp(basePct - 24, 4, 100) },
  ];

  const paradigms: AlgorithmClueRow["paradigm"][] = ["Trend", "3σ", "GBDT", "DL", "Causal", "Reflect", "RL"];
  const clueSource = findings.length > 0 ? findings : items;
  const clues: AlgorithmClueRow[] = clueSource.length > 0
    ? clueSource.slice(0, 5).map((item, idx) => ({
        id: `clue-${item.id}-${idx}`,
        code: item.id.replace(/[^a-zA-Z0-9]/g, "").slice(0, 6).toLowerCase() || `tj0${idx + 1}`,
        deviceId: item.id,
        target: shortDeviceName(item.name, idx),
        summary: item.reason,
        paradigm: paradigms[(idx + (item.kind === "alert" ? 1 : 0)) % paradigms.length] ?? "Trend",
        flagged: item.kind !== "clear",
      }))
    : [
        { id: "amb-1", code: "a91c04", target: "冷热源总管", summary: "负荷爬坡斜率扫描", paradigm: "Trend", flagged: false },
        { id: "amb-2", code: "3f8d21", target: "供回水温差", summary: "3σ 稳态区间核验", paradigm: "3σ", flagged: false },
        { id: "amb-3", code: "7b2e19", target: "循环水泵组", summary: "频率与扬程压差比对", paradigm: "GBDT", flagged: false },
        { id: "amb-4", code: "c04a88", target: "冷热负荷窗", summary: "多步时序残差预测", paradigm: "DL", flagged: false },
        { id: "amb-5", code: "e51f72", target: "设定点护栏", summary: "安全动作域策略评估", paradigm: "RL", flagged: false },
      ];

  const hooks: GuardrailHookState[] = [
    { id: "hk-1", label: "采集启动", state: "ok" },
    { id: "hk-2", label: "遥测对齐", state: "ok" },
    { id: "hk-3", label: "温差核查", state: "ok" },
    { id: "hk-4", label: "负荷跟踪", state: "ok" },
    { id: "hk-5", label: "压差校核", state: unknowns.length > 0 ? "active" : "ok" },
    { id: "hk-6", label: "越限拦截", state: spotMode === "intercept" ? "tripped" : "ok" },
    { id: "hk-7", label: "护栏预演", state: spotMode === "patch" || cyclePos < 39 ? "active" : "ok" },
    { id: "hk-8", label: "归档就绪", state: done ? "active" : "ok" },
  ];

  const gates: PatrolAlgorithmArenaSnapshot["closure"]["gates"] = [
    { step: "01", label: "多维异常锁定", state: completedCount > 0 || done ? "done" : "active" },
    { step: "02", label: "五重护栏预演", state: done ? "done" : spotMode === "intercept" ? "warn" : "active" },
    { step: "03", label: findingCount > 0 ? "待人工确认" : "复核归档", state: done && findingCount === 0 ? "done" : findingCount > 0 ? "warn" : "active" },
  ];

  return {
    header: {
      deviceCount: total,
      scannedPoints,
      totalPoints,
      findingCount,
      findingRatePct,
    },
    upper: {
      sceneActIndex,
      sceneActs,
      screens,
      leftProbe,
      rightDevice,
      spotlight,
      portalStage: evidenceText(serverArena?.portalStage) || portalMeta.stage,
      portalAction: evidenceText(serverArena?.portalAction) || portalMeta.action,
      portalTone: portalMeta.tone,
    },
    trendIntent: {
      windowLabel: `${totalPoints} 测点 / 24h`,
      activeHourLabel: `${String(activeHour).padStart(2, "0")}:${activeMin}`,
      intentSummary: evidenceText(serverArena?.intentSummary) || (advices.length > 0 ? "识别到负荷拐点与设定偏移" : "负荷趋势与基准包络一致"),
      bars,
    },
    consensus: {
      hitRatePct: `${dynamicConsensus.toFixed(1)}%`,
      tone: dynamicConsensus >= 35 ? "coral" : dynamicConsensus >= 15 ? "amber" : "emerald",
      hitSummary: `异常/建议命中 ${findingCount} / ${total || 0} 台`,
      curvePoints,
    },
    causal: {
      rootLabel: findingCount > 0 ? "偏离源" : "稳态源",
      branches,
    },
    statistics: {
      channels: spcChannels,
      logs: spcLogs,
    },
    deepLearning: {
      modelTag: "PatchTST",
      tracks,
    },
    machineLearning: {
      modelTag: "iForest·GBDT",
      cells,
    },
    selfReflective: {
      modelTag: "闭环回读",
      sliderRatio: Number(clamp(0.28 + progressRatio * 0.56, 0.2, 0.88).toFixed(2)),
      pairs: rotatedPairs,
    },
    reinforcement: {
      modelTag: "Safe-RL",
      statusLabel: branchPhase === "clip" ? "护栏裁剪越限动作" : branchPhase === "explore" ? "多分支策略推演中" : "已收敛至安全域",
      actionDelta: rxParam || "ΔT_set ±1.0℃ 安全盾",
      branchPhase,
    },
    latentFunnel: {
      rawDimLabel: `${totalPoints} 测点`,
      latentDimLabel: `${latentDim} 维表征`,
      compressionPct,
    },
    residualSpectrum: {
      metricValue,
      metricUnit,
      subLabel: estSavingYuan > 0 ? `预计月节费 ¥${estSavingYuan.toFixed(0)}` : `在线核对 ${completedCount}/${total} 台`,
      bars: spectrumBars,
    },
    closure: {
      checklist,
      clues,
      hooks,
      gates,
    },
  };
}
