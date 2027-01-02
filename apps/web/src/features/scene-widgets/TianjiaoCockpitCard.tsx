import type { Device, DeviceBinding, TelemetryRecord } from "@idt/shared-types";
import type { SceneWidget as LayoutWidget } from "@idt/data-adapter";
import type { SiteEnergyStats } from "../../hooks/useSiteEnergyStats";
import type { EnergyRollup } from "../../hooks/useEnergyRollup";
import type { AssetAttributeLookup } from "./widget-values";
import {
  readScopedAggregate,
  readSlotValue,
  widgetScopeDeviceIds,
} from "./widget-values";
import { AlarmTickerCardBody } from "./AlarmTickerCard";
import { EnergyTrendBody } from "./EnergyCards";
import type { EnergyGranularity } from "../../hooks/useSiteEnergyStats";
import { AiActivity } from "../cockpit/AiActivity";
import type { PatrolReplayState } from "../cockpit/patrol-replay-types";
import siteAiCss from "../cockpit/SiteAiCard.css?inline";
import styles from "./WidgetOverlay.module.css";
import {
  compareTianjiaoUsage,
  formatTianjiaoUsage,
  prioritizeTianjiaoPatrolItems,
  resolveTianjiaoControlLabel,
  resolveTianjiaoPatrolModeState,
  resolveTianjiaoSettlement,
} from "./tianjiao-card-model";
import type { TianjiaoCockpitData } from "./useTianjiaoCockpitData";

type Props = {
  widget: LayoutWidget;
  bindings: DeviceBinding[];
  latest: Record<string, TelemetryRecord>;
  devices?: Device[] | null;
  scopeDeviceIds?: Record<string, string[]>;
  assetAttrs?: AssetAttributeLookup;
  assetError?: "forbidden" | "unreachable";
  energyStats?: SiteEnergyStats;
  energyRollup?: EnergyRollup;
  energyGran?: EnergyGranularity;
  onEnergyGranChange?: (next: EnergyGranularity) => void;
  /** 套件动作由运行时统一分发，卡片只声明动作意图。 */
  onAction?: (actionId: string) => void;
  pendingActionId?: string;
  actionMessage?: string;
  actionProgress?: { actionId: string; phase: string; current: number; total: number; done?: boolean };
  patrolPlayback?: PatrolReplayState;
  cockpitData?: TianjiaoCockpitData;
  scopeId?: string;
};

/** 天骄外围卡片的语义呈现层。基础卡片能力仍由 type 决定，套件只选择组合方式。 */
export function TianjiaoCockpitCard(props: Props) {
  const variant = props.widget.variant;
  if (variant === "tianjiao-efficiency") {
    return <EfficiencyPanel {...props} />;
  }
  if (variant === "tianjiao-running") {
    return <RunningPanel {...props} />;
  }
  if (variant === "tianjiao-usage") {
    return <UsagePanel rollup={props.energyRollup} />;
  }
  if (variant === "tianjiao-energy-trend") {
    if (!props.energyStats) {
      return (
        <div className={styles.pendingBlock}>
          <div className={styles.pendingTitle}>正在统计</div>
          <div className={styles.pendingDetail}>读取项目空间能耗汇总…</div>
        </div>
      );
    }
    return <EnergyTrendBody widget={props.widget} stats={props.energyStats} gran={props.energyGran ?? "day"} onGranChange={props.onEnergyGranChange ?? (() => undefined)} />;
  }
  if (variant === "tianjiao-ai") return <AiControlPanel
    widget={props.widget}
    bindings={props.bindings}
    latest={props.latest}
    devices={props.devices}
    assetAttrs={props.assetAttrs}
    assetError={props.assetError}
    onAction={props.onAction}
    pendingActionId={props.pendingActionId}
    actionMessage={props.actionMessage}
    actionProgress={props.actionProgress}
    patrolPlayback={props.patrolPlayback}
    cockpitData={props.cockpitData}
  />;
  if (variant === "tianjiao-alarms") return <AlarmTickerCardBody widget={props.widget} />;
  return null;
}

function EfficiencyPanel({ widget, bindings, latest, devices, scopeDeviceIds, assetAttrs, assetError, cockpitData, scopeId }: Props) {
  const scopeSummary = cockpitData?.scopeSummary as Record<string, any> | null | undefined;
  const summaryMetric = (key: string): number | undefined => {
    const candidates = [scopeSummary?.instant?.[key], scopeSummary?.metrics?.[key], scopeSummary?.[key]];
    const candidate = candidates.find((item) => item != null);
    const value = typeof candidate === "object" ? candidate?.value : candidate;
    return Number.isFinite(Number(value)) ? Number(value) : undefined;
  };
  const read = (key: string) => {
    const slot = widget.slots?.find((item) => item.key === key);
    if (!slot) return undefined;
    const ids = widgetScopeDeviceIds(widget, scopeDeviceIds) ?? [];
    if (!slot.aggregate) return readSlotValue(slot, bindings, latest, devices, assetAttrs, assetError);
    const aggregate = readScopedAggregate(slot, ids, latest);
    const slotValue = !aggregate || aggregate.missing
      ? readSlotValue(slot, bindings, latest, devices, assetAttrs, assetError)
      : aggregate;
    if (slotValue && !slotValue.missing) return slotValue;
    const summaryKey = key === "value-0" ? "systemScop" : key === "value-1" ? "savingRatePct" : "savingVerifiedKwh";
    const numeric = summaryMetric(summaryKey);
    return numeric == null ? slotValue : { text: String(numeric), numeric, unit: slot.unit, missing: false };
  };
  const first = read("value-0");
  const saved = read("value-2");
  const settlement = resolveTianjiaoSettlement(cockpitData?.scopeSummary as any, scopeId);
  const savedText = saved?.numeric == null ? "—" : formatTianjiaoUsage(saved.numeric);
  return (
    <div className={styles.tianjiaoEfficiency} data-testid="tianjiao-efficiency-panel">
      <div className={styles.tianjiaoEfficiencyRings}>
        <EfficiencyScopGauge value={first?.numeric} valueText={first?.missing ? undefined : first?.text} label="综合能效" />
      </div>
      <div className={styles.tianjiaoEfficiencyFoot}>
        <span>● {settlement.label} {savedText}</span>
        <b className={settlement.costTone === "good" ? styles.tianjiaoGood : settlement.costTone === "warning" ? styles.tianjiaoWarning : styles.tianjiaoMuted}>{settlement.costLabel}</b>
      </div>
    </div>
  );
}


/**
 * 天骄原版的综合能效是 1.2～6.8 的半圆刻度盘。
 * 这里保留槽位取数，只有视觉形状使用固定的业务量程。
 */
function EfficiencyScopGauge({ value, valueText, label }: { value?: number; valueText?: string; label: string }) {
  const ratio = value == null || !Number.isFinite(value) ? null : Math.max(0, Math.min(1, (value - 1.2) / 5.6));
  const ticks = Array.from({ length: 28 }, (_, index) => {
    const angle = ((-205 + (index / 27) * 230) * Math.PI) / 180;
    const inner = index % 4 === 0 ? 37 : 40;
    const outer = 43.5;
    return { key: index, x1: 54 + inner * Math.cos(angle), y1: 49 + inner * Math.sin(angle), x2: 54 + outer * Math.cos(angle), y2: 49 + outer * Math.sin(angle), active: ratio !== null && (1.2 + (index / 27) * 5.6) <= value! };
  });
  const needleAngle = ratio === null ? null : ((-205 + ratio * 230) * Math.PI) / 180;
  return (
    <div className={styles.tianjiaoEfficiencyRing}>
      <div className={styles.tianjiaoEfficiencyGauge}>
        <svg viewBox="0 0 108 96" aria-label={label}>
          <circle cx="54" cy="49" r="45" className={styles.gaugeDialBackground} />
          {ticks.map((tick) => <line key={tick.key} x1={tick.x1} y1={tick.y1} x2={tick.x2} y2={tick.y2} className={tick.active ? styles.gaugeTickActive : styles.gaugeTick} />)}
          {needleAngle !== null ? <line x1="54" y1="49" x2={54 + 21 * Math.cos(needleAngle)} y2={49 + 21 * Math.sin(needleAngle)} className={styles.gaugeNeedle} /> : null}
          <circle cx="54" cy="49" r="4" className={styles.gaugeNeedleDot} />
          <text x="54" y="73" textAnchor="middle" className={styles.gaugeValueText}>{valueText || "—"}</text>
          <text x="54" y="88" textAnchor="middle" className={styles.gaugeUnitText}>{label}</text>
        </svg>
      </div>
    </div>
  );
}

function RunningPanel({ widget, bindings, latest, devices, scopeDeviceIds, assetAttrs, assetError, cockpitData }: Props) {
  const ids = widgetScopeDeviceIds(widget, scopeDeviceIds) ?? [];
  const scopeSummary = cockpitData?.scopeSummary as Record<string, any> | null | undefined;
  const summaryMetric = (key: string): number | undefined => {
    const candidates = [scopeSummary?.instant?.[key], scopeSummary?.metrics?.[key], scopeSummary?.[key]];
    const candidate = candidates.find((item) => item != null);
    const value = typeof candidate === "object" ? candidate?.value : candidate;
    return Number.isFinite(Number(value)) ? Number(value) : undefined;
  };
  const counts = scopeSummary?.counts?.complete === true ? scopeSummary.counts : undefined;
  const readSlot = (key: string) => {
    const slot = widget.slots?.find((item) => item.key === key);
    if (!slot) return undefined;
    const aggregate = slot.aggregate ? readScopedAggregate(slot, ids, latest) : undefined;
    if (aggregate && !aggregate.missing) return aggregate;
    const fallback = readSlotValue(slot, bindings, latest, devices, assetAttrs, assetError);
    return fallback && !fallback.missing ? fallback : undefined;
  };
  const reading = (key: string) => {
    const value = readSlot(key);
    const slot = widget.slots?.find((item) => item.key === key);
    if (key === "reported" && (!value || !value.origin)) return counts?.total ? `${Math.max(0, Number(counts.reporting ?? 0) - Number(counts.stale ?? 0))} / ${counts.total}台` : "待核验";
    if (key === "online" && (!value || !value.origin)) return counts?.total ? `${Math.round((Math.max(0, Number(counts.reporting ?? 0) - Number(counts.stale ?? 0)) / Number(counts.total)) * 100)}%` : "待核验";
    if (value) return formatSlotReading(value, slot?.unit);
    const instantKey = key === "power" ? "inletActivePowerKw" : key === "load" ? "loadPct" : key === "ambient" ? "outdoorTempC" : key === "humidity" ? "outdoorRhPct" : undefined;
    const summaryValue = instantKey ? summaryMetric(instantKey) : undefined;
    if (summaryValue != null) return `${summaryValue.toFixed(key === "load" || key === "humidity" ? 0 : 1)} ${slot?.unit || ""}`.trim();
    return "—";
  };
  const water = readSlot("water");
  const waterReturn = readSlot("water-return");
  const waterText = water && waterReturn
    ? `${oneDecimal(water)} / ${oneDecimal(waterReturn)}${water.unit || waterReturn.unit ? ` ${water.unit || waterReturn.unit}` : ""}`
    : reading("water");
  const waterNumbers = [water?.numeric, waterReturn?.numeric].filter((value): value is number => value != null && Number.isFinite(value));
  const [supplyTemperature, returnTemperature] = waterNumbers;
  const dt = supplyTemperature != null && returnTemperature != null ? Math.abs(supplyTemperature - returnTemperature).toFixed(1) : null;
  const humidity = reading("humidity");
  const circuit = (key: string): [string, string] => {
    const slot = widget.slots?.find((item) => item.key === key);
    const label = slot?.label || key;
    if (!slot) return [label, "—"];
    const value = readCircuitPower(slot, ids, bindings, latest, devices, assetAttrs, assetError);
    const cacheKey = `${widget.id}:${key}`;
    if (value) {
      const text = formatSlotReading(value, slot.unit);
      CIRCUIT_LAST.set(cacheKey, { text, at: Date.now() });
      return [label, text];
    }
    // 电表每隔几分钟才上报一次，实时数据短暂缺一拍时沿用上一次读数，超过 10 分钟才显示「—」
    const last = CIRCUIT_LAST.get(cacheKey);
    return [label, last && Date.now() - last.at < 600_000 ? last.text : "—"];
  };
  const [circuit1Label, circuit1Text] = circuit("circuit-1");
  const [circuit2Label, circuit2Text] = circuit("circuit-2");
  // 主值和附加信息分两行，避免一行塞不下被截断成“…”。
  const cells: Array<[string, string, string, string]> = [
    ["♨", "供回水温度", waterText || "—", dt ? `温差 ΔT ${dt} °C` : ""],
    ["♧", "室外温度", reading("ambient") || "—", humidity && humidity !== "—" ? `湿度 ${humidity}` : ""],
    ["▣", circuit1Label, circuit1Text, "用电总功率"],
    ["▣", circuit2Label, circuit2Text, "用电总功率"],
  ];
  return (
    <div className={styles.tianjiaoRunning} data-testid="tianjiao-running-panel">
      <div className={styles.tianjiaoRunningMeters}>
        <MiniMeter label="实时用电总功率" reading={readSlot("power") || summaryReading(summaryMetric("inletActivePowerKw"), "kW")} />
        <MiniMeter label="实时用电负荷率" reading={readSlot("load") || summaryReading(summaryMetric("loadPct"), "%")} />
      </div>
      <div className={styles.tianjiaoRunningGrid}>
        {cells.map(([icon, label, value, sub]) => (
          <div className={styles.tianjiaoRunningCell} key={label} title={sub ? `${value} · ${sub}` : value}>
            <span><i aria-hidden>{icon}</i>{label}</span>
            <strong>{value}</strong>
            {sub ? <small className={styles.tianjiaoRunningSub}>{sub}</small> : null}
          </div>
        ))}
      </div>
    </div>
  );
}

function UsagePanel({ rollup }: { rollup?: EnergyRollup }) {
  const rows = [
    { key: "today" as const, label: "今日", compare: "昨日同期", icon: "日" },
    { key: "month" as const, label: "本月", compare: "上月同期", icon: "月" },
    { key: "year" as const, label: "本年", compare: "去年同期", icon: "年" },
  ];
  return (
    <div className={styles.tianjiaoUsage} data-testid="tianjiao-usage-panel">
      {rows.map((row) => {
        const item = rollup?.items.find((candidate) => candidate.key === row.key);
        const comparison = compareTianjiaoUsage(item?.usage, item?.previousUsage, item?.comparable);
        const toneClass = comparison.tone === "good"
          ? styles.tianjiaoUsageGood
          : comparison.tone === "bad"
            ? styles.tianjiaoUsageBad
            : styles.tianjiaoUsageMuted;
        return <div className={styles.tianjiaoUsageRow} key={row.key}>
          <span className={styles.tianjiaoUsageIcon}>{row.icon}</span>
          <div className={styles.tianjiaoUsagePrimary}><span>{row.label}</span><b>{formatTianjiaoUsage(item?.usage)}</b></div>
          <div className={styles.tianjiaoUsageCompare}><span>{row.compare}</span><b>{formatTianjiaoUsage(item?.previousUsage)}</b></div>
          <strong className={`${styles.tianjiaoUsageDelta} ${toneClass}`}>{comparison.text}</strong>
        </div>;
      })}
    </div>
  );
}

/** 「292.67 kW」拆成大号数字 + 小号单位。 */
function splitUnit(text: string) {
  const m = /^(-?[\d.,]+)\s*(.*)$/.exec(text.trim());
  if (!m) return text;
  return <>{m[1]}{m[2] ? <small>{m[2]}</small> : null}</>;
}

function MiniMeter({ label, reading }: { label: string; reading?: { text: string; numeric?: number; unit?: string } }) {
  const ratio = reading?.numeric == null ? 0 : Math.max(0, Math.min(1, reading.numeric / (label.endsWith("负荷率") ? 100 : Math.max(reading.numeric, 1))));
  const radius = 31;
  const arc = Math.PI * radius;
  return (
    <div className={styles.tianjiaoRunningMeter}>
      <svg viewBox="0 0 72 42" aria-hidden>
        <path d="M 5 36 A 31 31 0 0 1 67 36" className={styles.tianjiaoRunningMeterTrack} />
        <path d="M 5 36 A 31 31 0 0 1 67 36" className={styles.tianjiaoRunningMeterValue} strokeDasharray={`${arc * ratio} ${arc}`} />
      </svg>
      <strong>{reading ? splitUnit(formatSlotReading(reading)) : "—"}</strong>
      <span>{label}</span>
    </div>
  );
}

/**
 * 主控回路功率：槽位绑了具体电表就读那台；没绑时按「N# 进线/电表」命名找表，
 * N 取自槽位 key 末尾的数字。找不到就显示「—」，不拿别的表凑数。
 */
const CIRCUIT_LAST = new Map<string, { text: string; at: number }>();

function readCircuitPower(
  slot: NonNullable<LayoutWidget["slots"]>[number],
  scopeIds: string[],
  bindings: DeviceBinding[],
  latest: Props["latest"],
  devices: Props["devices"],
  assetAttrs: Props["assetAttrs"],
  assetError: Props["assetError"],
) {
  if (slot.deviceId || slot.sceneEntityId) {
    const value = readSlotValue(slot, bindings, latest, devices, assetAttrs, assetError);
    return value && !value.missing ? value : undefined;
  }
  const n = /(\d+)$/.exec(slot.key)?.[1];
  if (!n || !slot.telemetryKey) return undefined;
  const inScope = new Set(scopeIds);
  const meter = (devices ?? []).find((device) => {
    const name = `${device.label ?? ""} ${device.name ?? ""}`;
    return (!inScope.size || inScope.has(device.id)) && new RegExp(`(^|\\s)${n}#`).test(name) && /进线|电表|电能表|meter/i.test(`${name} ${device.type ?? ""}`);
  });
  if (!meter) return undefined;
  const value = readScopedAggregate({ ...slot, aggregate: "sum" }, [meter.id], latest);
  return value && !value.missing ? value : undefined;
}

function summaryReading(value: number | undefined, unit: string) {
  return value == null ? undefined : { text: `${value.toFixed(unit === "%" ? 0 : 1)} ${unit}`, numeric: value, unit };
}

/** 供回水两个温度并排显示，各保留一位小数，避免卡片宽度不够被截成「…」。 */
function oneDecimal(reading: { text: string; unit?: string; numeric?: number }): string {
  return reading.numeric != null && Number.isFinite(reading.numeric) ? reading.numeric.toFixed(1) : stripSlotUnit(reading);
}

function stripSlotUnit(reading: { text: string; unit?: string }): string {
  const text = reading.text.trim();
  const unit = reading.unit?.trim();
  if (!unit || !text.endsWith(unit)) return text;
  return text.slice(0, -unit.length).trim();
}

function formatSlotReading(reading: { text: string; unit?: string }, preferredUnit?: string): string {
  const text = reading.text.trim();
  const unit = (reading.unit || preferredUnit || "").trim();
  if (!unit || text.endsWith(unit)) return text;
  return `${text} ${unit}`;
}

function AiControlPanel({
  widget,
  bindings,
  latest,
  devices,
  assetAttrs,
  assetError,
  onAction,
  pendingActionId,
  actionMessage,
  actionProgress,
  patrolPlayback,
  cockpitData,
}: Pick<Props, "widget" | "bindings" | "latest" | "devices" | "assetAttrs" | "assetError" | "onAction" | "pendingActionId" | "actionMessage" | "actionProgress" | "patrolPlayback" | "cockpitData">) {
  const manualPatrolAction = "manual-patrol";
  const manualPatrolPending = pendingActionId === manualPatrolAction;
  const steps = [["⌁", "运行"], ["◌", "巡检"], ["⌂", "数据分析"], ["✧", "思考"], ["⌘", "智控调节"]] as const;
  const read = (key: string) => {
    const slot = widget.slots?.find((item) => item.key === key);
    return slot ? readSlotValue(slot, bindings, latest, devices, assetAttrs, assetError) : undefined;
  };
  const status = (key: string, fallback: number) => {
    const value = read(key);
    return value?.numeric == null || value.missing ? fallback : value.numeric;
  };
  const patrolItems = cockpitData?.patrolItems ?? [];
  const orderedPatrolItems = prioritizeTianjiaoPatrolItems(patrolItems);
  const hasPatrolData = Boolean(cockpitData && !cockpitData.loading);
  const patrolMode = resolveTianjiaoPatrolModeState(cockpitData?.patrolConfig, cockpitData?.controlMode);
  const aiMode = cockpitData?.controlMode?.eStopActive === true
    ? "急停锁定"
    : resolveTianjiaoControlLabel(cockpitData?.controlMode?.effectiveMode);
  const remoteProgress = cockpitData?.patrolProgress?.active
    ? { actionId: manualPatrolAction, phase: cockpitData.patrolProgress.phase, current: cockpitData.patrolProgress.current, total: cockpitData.patrolProgress.total, done: false }
    : undefined;
  const visibleProgress = actionProgress ?? remoteProgress;
  const statuses = [
    ["未解除", hasPatrolData ? patrolItems.filter((item) => item.kind === "alert").length : status("unresolved", 0)],
    ["有建议", hasPatrolData ? patrolItems.filter((item) => item.kind === "advice").length : status("suggestions", 0)],
    ["待核实", hasPatrolData ? patrolItems.filter((item) => item.kind === "unknown").length : status("pending", 0)],
    ["无待办", hasPatrolData ? patrolItems.filter((item) => item.kind === "clear").length : status("todo", 0)],
  ] as const;
  return (
    <div className={styles.tianjiaoAi} data-testid="tianjiao-ai-panel">
      <div className={styles.tianjiaoAiToolbar} role="group" aria-label="AI 巡检运行模式">
        <span
          className={patrolMode.known && patrolMode.autoEnabled ? styles.tianjiaoAiActive : undefined}
          data-active={patrolMode.known && patrolMode.autoEnabled ? "true" : "false"}
          title="运行模式由后台项目 AI 智控设置统一管控"
        >
          开启自动
        </span>
        <span
          className={!patrolMode.known || !patrolMode.autoEnabled ? styles.tianjiaoAiActive : undefined}
          data-active={!patrolMode.known || !patrolMode.autoEnabled ? "true" : "false"}
          title="运行模式由后台项目 AI 智控设置统一管控"
        >
          关闭自动
        </span>
        <button
          type="button"
          className={styles.tianjiaoAiManual}
          data-testid="tianjiao-manual-patrol"
          disabled={!onAction || manualPatrolPending || !patrolMode.canManualPatrol}
          aria-busy={manualPatrolPending}
          onClick={(event) => {
            event.stopPropagation();
            onAction?.(manualPatrolAction);
          }}
          title={!patrolMode.canManualPatrol ? "当前处于急停锁定或无手动巡检权限" : onAction ? "立即对当前项目空间发起一次 AI 巡检" : "运行态可用"}
        >
          {manualPatrolPending ? "巡检中…" : "手动巡检"}
        </button>
      </div>
      {patrolMode.autoEnabled && patrolMode.scheduleLabel ? (
        <div className={styles.tianjiaoAiSchedule} data-testid="tianjiao-patrol-schedule">
          <span>{patrolMode.isTimedTask ? "定时任务" : "巡检间隔"}</span>
          <strong>{patrolMode.scheduleLabel}</strong>
        </div>
      ) : null}
      {visibleProgress?.actionId === manualPatrolAction ? (
        <div className={styles.tianjiaoAiActionStatus} role="status" data-testid="tianjiao-patrol-progress">
          <div><strong>{visibleProgress.done ? "巡检完成" : "巡检进行中"}</strong><span>{visibleProgress.phase}</span><b>{visibleProgress.current}/{visibleProgress.total}</b></div>
          <div className={styles.tianjiaoAiProgressTrack}>
            <i style={{ width: `${Math.round((visibleProgress.current / Math.max(visibleProgress.total, 1)) * 100)}%` }} />
          </div>
        </div>
      ) : actionMessage ? <div className={styles.tianjiaoAiActionStatus} role="status">{actionMessage}</div> : null}
      {patrolPlayback ? (
        <div className={styles.tianjiaoAiPlayback} data-testid="tianjiao-patrol-replay">
          <style>{siteAiCss}</style>
          <div className="sa-card">
            <AiActivity
              phase={patrolPlayback.phase}
              items={patrolPlayback.items}
              auto={false}
              step={patrolPlayback.step}
              empty={patrolPlayback.note}
              finished={patrolPlayback.finished}
              reduced={false}
              live={false}
            />
          </div>
        </div>
      ) : (
        <div className={styles.tianjiaoAiSteps}>
          {steps.map(([icon, step]) => <div key={step} className={styles.tianjiaoAiStep}><i>{icon}</i><span>{step}</span></div>)}
        </div>
      )}
      <div className={styles.tianjiaoAiSummary}>
        <span>● {aiMode}</span>
        <em>关联分析</em>
      </div>
      {!patrolPlayback ? <div className={styles.tianjiaoAiDiagram}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <path d="M50 50 C39 49 31 39 24 26 C20 19 15 18 9 19" />
          <path d="M50 50 C61 49 69 39 76 26 C80 19 85 18 91 19" />
          <path d="M50 50 C39 51 31 61 24 74 C20 81 15 82 9 81" />
          <path d="M50 50 C61 51 69 61 76 74 C80 81 85 82 91 81" />
        </svg>
        <div className={styles.tianjiaoAiCore}><span>✦</span></div>
        <div className={`${styles.tianjiaoAiStatus} ${styles.tianjiaoAiStatusTopLeft}`}><span>{statuses[0][0]}</span><strong>{statuses[0][1]}</strong><small>台</small></div>
        <div className={`${styles.tianjiaoAiStatus} ${styles.tianjiaoAiStatusTopRight}`}><span>{statuses[1][0]}</span><strong>{statuses[1][1]}</strong><small>台</small></div>
        <div className={`${styles.tianjiaoAiStatus} ${styles.tianjiaoAiStatusBottomLeft}`}><span>{statuses[2][0]}</span><strong>{statuses[2][1]}</strong><small>台</small></div>
        <div className={`${styles.tianjiaoAiStatus} ${styles.tianjiaoAiStatusBottomRight}`}><span>{statuses[3][0]}</span><strong>{statuses[3][1]}</strong><small>台</small></div>
      </div> : null}
      {!patrolPlayback ? <>
        <div className={styles.tianjiaoAiCheckSummary}>本次核对 {patrolItems.length || "—"} 台开利机组</div>
        {orderedPatrolItems.length > 0 ? (
          <div className={styles.tianjiaoAiCheckList} role="list" aria-label="巡检机组列表">
            {orderedPatrolItems.map((item) => (
              <button
                key={item.id}
                type="button"
                className={styles.tianjiaoAiCheckRow}
                onClick={(event) => {
                  event.stopPropagation();
                  window.dispatchEvent(new CustomEvent("ngx-inspect-patrol-device", { detail: { id: item.id } }));
                }}
                title="打开设备详情"
              >
                {item.name} · {item.reason} <span>↗</span>
              </button>
            ))}
          </div>
        ) : <div className={styles.tianjiaoAiCheckRow}>{cockpitData?.patrolNote || "巡检记录待核实"}</div>}
      </> : null}
      <div className={styles.tianjiaoAiFoot}>{actionMessage || cockpitData?.patrolNote || "本次核对设备范围由项目空间绑定决定"}</div>
    </div>
  );
}
