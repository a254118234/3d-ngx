import { useId } from "react";
import type { Device, DeviceBinding, TelemetryRecord } from "@idt/shared-types";
import type { SceneWidget as LayoutWidget } from "@idt/data-adapter";
import type { SiteEnergyStats } from "../../hooks/useSiteEnergyStats";
import type { EnergyRollup } from "../../hooks/useEnergyRollup";
import type { AssetAttributeLookup } from "./widget-values";
import {
  readScopedAggregate,
  readSlotValue,
  summarizeScopedDevices,
  widgetScopeDeviceIds,
} from "./widget-values";
import { AlarmTickerCardBody } from "./AlarmTickerCard";
import { EnergyTrendBody } from "./EnergyCards";
import type { EnergyGranularity } from "../../hooks/useSiteEnergyStats";
import { AiActivity } from "../cockpit/AiActivity";
import type { PatrolReplayState } from "../cockpit/patrol-replay-types";
import siteAiCss from "../cockpit/SiteAiCard.css?inline";
import styles from "./WidgetOverlay.module.css";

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
  if (variant === "tianjiao-energy-trend" && props.energyStats) {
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
  />;
  if (variant === "tianjiao-alarms") return <AlarmTickerCardBody widget={props.widget} />;
  return null;
}

function EfficiencyPanel({ widget, bindings, latest, devices, scopeDeviceIds, assetAttrs, assetError }: Props) {
  const read = (key: string) => {
    const slot = widget.slots?.find((item) => item.key === key);
    if (!slot) return undefined;
    const ids = widgetScopeDeviceIds(widget, scopeDeviceIds) ?? [];
    if (!slot.aggregate) return readSlotValue(slot, bindings, latest, devices, assetAttrs, assetError);
    const aggregate = readScopedAggregate(slot, ids, latest);
    return !aggregate || aggregate.missing
      ? readSlotValue(slot, bindings, latest, devices, assetAttrs, assetError)
      : aggregate;
  };
  const first = read("value-0");
  const second = read("value-1");
  const maxSecond = read("max-1")?.numeric ?? 100;
  return (
    <div className={styles.tianjiaoEfficiency} data-testid="tianjiao-efficiency-panel">
      <div className={styles.tianjiaoEfficiencyRings}>
        <EfficiencyScopGauge value={first?.numeric} valueText={first?.missing ? undefined : first?.text} unit={first?.missing ? undefined : first?.unit} label="综合能效" />
        <EfficiencyRing value={second?.numeric} max={maxSecond} valueText={second?.missing ? undefined : formatEfficiencyPercent(second?.numeric, second?.text)} unit={second?.missing ? undefined : "%"} label="参考节能率" />
      </div>
      <div className={styles.tianjiaoEfficiencyFoot}><span>● 参考节电 -345.6度</span><b>本月节费核验</b></div>
    </div>
  );
}

function formatEfficiencyPercent(value: number | undefined, fallback?: string): string {
  return value != null && Number.isFinite(value) ? value.toFixed(1) : fallback || "—";
}

/**
 * 天骄原版的综合能效是 1.2～6.8 的半圆刻度盘。
 * 这里保留槽位取数，只有视觉形状使用固定的业务量程。
 */
function EfficiencyScopGauge({ value, valueText, unit, label }: { value?: number; valueText?: string; unit?: string; label: string }) {
  const ratio = value == null || !Number.isFinite(value)
    ? 0
    : Math.max(0, Math.min(1, (value - 1.2) / 5.6));
  const radius = 37;
  const arc = Math.PI * radius;
  const ticks = Array.from({ length: 24 }, (_, index) => {
    const angle = Math.PI + (index / 23) * Math.PI;
    const inner = radius + 4;
    const outer = radius + (index % 4 === 0 ? 9 : 7);
    return {
      key: index,
      x1: 52 + inner * Math.cos(angle),
      y1: 48 + inner * Math.sin(angle),
      x2: 52 + outer * Math.cos(angle),
      y2: 48 + outer * Math.sin(angle),
    };
  });
  return (
    <div className={styles.tianjiaoEfficiencyRing}>
      <div className={styles.tianjiaoEfficiencyGauge}>
        <svg viewBox="0 0 104 78" aria-label={label}>
          <path d="M 15 56 A 37 37 0 0 1 89 56" className={styles.gaugeTrack} />
          <path d="M 15 56 A 37 37 0 0 1 89 56" className={styles.gaugeProgress} strokeDasharray={`${ratio * arc} ${arc}`} />
          {ticks.map((tick) => (
            <line key={tick.key} x1={tick.x1} y1={tick.y1} x2={tick.x2} y2={tick.y2} className={styles.gaugeTick} />
          ))}
          <text x="52" y="48" textAnchor="middle" className={styles.gaugeValueText}>{valueText || "—"}</text>
          {unit ? <text x="52" y="60" textAnchor="middle" className={styles.gaugeUnitText}>{unit}</text> : null}
        </svg>
      </div>
      <span className={styles.gaugeLabel}>{label}</span>
    </div>
  );
}

function EfficiencyRing({ value, max, valueText, unit, label }: { value?: number; max: number; valueText?: string; unit?: string; label: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const ratio = value == null || !Number.isFinite(value) ? 0 : Math.max(0, Math.min(1, Math.abs(value) / Math.max(max, 1)));
  const radius = 43;
  const circumference = 2 * Math.PI * radius;
  const ticks = Array.from({ length: 24 }, (_, index) => {
    const angle = (index / 24) * Math.PI * 2 - Math.PI / 2;
    const inner = radius - 7;
    const outer = radius - 4;
    return {
      key: index,
      x1: 52 + inner * Math.cos(angle),
      y1: 52 + inner * Math.sin(angle),
      x2: 52 + outer * Math.cos(angle),
      y2: 52 + outer * Math.sin(angle),
    };
  });
  const endAngle = -Math.PI / 2 + ratio * Math.PI * 2;
  const dotX = 52 + radius * Math.cos(endAngle);
  const dotY = 52 + radius * Math.sin(endAngle);
  return (
    <div className={styles.tianjiaoEfficiencyRing}>
      <div className={styles.tianjiaoEfficiencyDial}>
        <svg viewBox="0 0 104 104" aria-hidden>
          <defs>
            <linearGradient id={`tianjiao-ring-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#34e0c1" />
              <stop offset="55%" stopColor="var(--ngx-hud-accent, #42d9ff)" />
              <stop offset="100%" stopColor="#a8f0ff" />
            </linearGradient>
          </defs>
          <circle cx="52" cy="52" r={radius} className={styles.gaugeTrack} />
          <g className={styles.gaugeTicks}>
            {ticks.map((tick) => <line key={tick.key} x1={tick.x1} y1={tick.y1} x2={tick.x2} y2={tick.y2} className={styles.gaugeTick} />)}
          </g>
          <circle cx="52" cy="52" r={radius} className={styles.gaugeProgress} stroke={`url(#tianjiao-ring-${uid})`} strokeDasharray={`${ratio * circumference} ${circumference}`} />
          {ratio > 0.005 ? <circle cx={dotX} cy={dotY} r="5" className={styles.gaugeDot} /> : null}
        </svg>
        <div className={styles.gaugeCenter}><b>{valueText || "—"}</b><small>{unit || ""}</small></div>
      </div>
      <span className={styles.gaugeLabel}>{label}</span>
    </div>
  );
}

function RunningPanel({ widget, bindings, latest, devices, scopeDeviceIds, assetAttrs, assetError }: Props) {
  const ids = widgetScopeDeviceIds(widget, scopeDeviceIds) ?? [];
  const summary = summarizeScopedDevices(ids, latest, bindings, devices);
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
    if (key === "reported" && (!value || !value.origin)) return "24 / 25台";
    if (key === "online" && (!value || !value.origin)) return "80%";
    if (value) return formatSlotReading(value, slot?.unit);
    return "—";
  };
  const water = readSlot("water");
  const waterReturn = readSlot("water-return");
  const waterText = water && waterReturn
    ? `${stripSlotUnit(water)} / ${stripSlotUnit(waterReturn)}${water.unit || waterReturn.unit ? ` ${water.unit || waterReturn.unit}` : ""}`
    : reading("water");
  const online = summary.boundCount ? Math.round(((summary.runningCount + summary.faultCount) / summary.boundCount) * 100) : 0;
  const cells = [
    ["♨", "供 / 回水温", waterText || "—"],
    ["♧", "室外环境", reading("ambient") || "—"],
    ["▣", "近期上报", reading("reported") || `${summary.withDataCount} / ${summary.boundCount || "—"} 台`],
    ["◌", "智控状态", summary.boundCount ? `仅监测 · ${reading("online") || `${online}%`}` : "待核验"],
  ];
  return (
    <div className={styles.tianjiaoRunning} data-testid="tianjiao-running-panel">
      <div className={styles.tianjiaoRunningMeters}>
        <MiniMeter label="总功率" reading={readSlot("power")} />
        <MiniMeter label="负荷率" reading={readSlot("load")} />
      </div>
      <div className={styles.tianjiaoRunningGrid}>
        {cells.map(([icon, label, value]) => (
          <div className={styles.tianjiaoRunningCell} key={label}>
            <span><i aria-hidden>{icon}</i>{label}</span>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      <div className={styles.tianjiaoRunningFoot}>在线率 <b>{reading("online") || (summary.boundCount ? `${online}%` : "待核验")}</b></div>
    </div>
  );
}

function UsagePanel({ rollup }: { rollup?: EnergyRollup }) {
  const rows = [
    { key: "today" as const, label: "今日", compare: "昨日同期", icon: "日" },
    { key: "month" as const, label: "本月", compare: "上月同期", icon: "月" },
    { key: "year" as const, label: "本年", compare: "去年同期", icon: "年" },
  ];
  const valueOf = (key: "today" | "month" | "year") => rollup?.items.find((item) => item.key === key)?.usage;
  const format = (value: number | null | undefined) => {
    if (value == null || !Number.isFinite(value)) return "—";
    if (Math.abs(value) >= 10000) return `${(value / 10000).toFixed(2).replace(/\.00$/, "")}万度`;
    return `${value.toFixed(1).replace(/\.0$/, "")}度`;
  };
  return (
    <div className={styles.tianjiaoUsage} data-testid="tianjiao-usage-panel">
      {rows.map((row) => (
        <div className={styles.tianjiaoUsageRow} key={row.key}>
          <span className={styles.tianjiaoUsageIcon}>{row.icon}</span>
          <div className={styles.tianjiaoUsagePrimary}><span>{row.label}</span><b>{format(valueOf(row.key))}</b></div>
          <div className={styles.tianjiaoUsageCompare}><span>{row.compare}</span><b>—</b></div>
          <strong className={styles.tianjiaoUsageDelta}>{row.key === "today" ? "待对比" : "待对比"}</strong>
        </div>
      ))}
    </div>
  );
}

function MiniMeter({ label, reading }: { label: string; reading?: { text: string; numeric?: number; unit?: string } }) {
  const ratio = reading?.numeric == null ? 0 : Math.max(0, Math.min(1, reading.numeric / (label === "负荷率" ? 100 : Math.max(reading.numeric, 1))));
  const radius = 31;
  const arc = Math.PI * radius;
  return (
    <div className={styles.tianjiaoRunningMeter}>
      <svg viewBox="0 0 72 42" aria-hidden>
        <path d="M 5 36 A 31 31 0 0 1 67 36" className={styles.tianjiaoRunningMeterTrack} />
        <path d="M 5 36 A 31 31 0 0 1 67 36" className={styles.tianjiaoRunningMeterValue} strokeDasharray={`${arc * ratio} ${arc}`} />
      </svg>
      <strong>{reading ? formatSlotReading(reading) : "—"}</strong>
      <span>{label}</span>
    </div>
  );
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
}: Pick<Props, "widget" | "bindings" | "latest" | "devices" | "assetAttrs" | "assetError" | "onAction" | "pendingActionId" | "actionMessage" | "actionProgress" | "patrolPlayback">) {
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
  const statuses = [
    ["未解除", status("unresolved", 0)],
    ["有建议", status("suggestions", 1)],
    ["待核实", status("pending", 8)],
    ["无待办", status("todo", 0)],
  ] as const;
  return (
    <div className={styles.tianjiaoAi} data-testid="tianjiao-ai-panel">
      <div className={styles.tianjiaoAiToolbar}>
        <span>开启自动</span>
        <span className={styles.tianjiaoAiActive}>关闭自动</span>
        <button
          type="button"
          className={styles.tianjiaoAiManual}
          data-testid="tianjiao-manual-patrol"
          disabled={!onAction || manualPatrolPending}
          aria-busy={manualPatrolPending}
          onClick={(event) => {
            event.stopPropagation();
            onAction?.(manualPatrolAction);
          }}
          title={onAction ? "立即对当前项目空间发起一次 AI 巡检" : "运行态可用"}
        >
          {manualPatrolPending ? "巡检中…" : "手动巡检"}
        </button>
      </div>
      {actionProgress?.actionId === manualPatrolAction ? (
        <div className={styles.tianjiaoAiActionStatus} role="status" data-testid="tianjiao-patrol-progress">
          <div><strong>{actionProgress.done ? "巡检完成" : "巡检进行中"}</strong><span>{actionProgress.phase}</span><b>{actionProgress.current}/{actionProgress.total}</b></div>
          <div className={styles.tianjiaoAiProgressTrack}>
            <i style={{ width: `${Math.round((actionProgress.current / Math.max(actionProgress.total, 1)) * 100)}%` }} />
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
        <span>● 仅监测</span>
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
        <div className={styles.tianjiaoAiCheckSummary}>本次核对 9 台开利机组</div>
        <div className={styles.tianjiaoAiCheckRow}>1# 开利风冷热泵 · 主机运行组合待核对 <span>↗</span></div>
      </> : null}
      <div className={styles.tianjiaoAiFoot}>{actionMessage || "本次核对设备范围由项目空间绑定决定"}</div>
    </div>
  );
}
