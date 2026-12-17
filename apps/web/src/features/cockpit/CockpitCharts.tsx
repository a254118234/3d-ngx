import { useId, type ReactNode } from "react";
import styles from "./CockpitBigScreenHud.module.css";

export function HudPanel({
  title,
  subText,
  rightSlot,
  children,
  className,
  bodyStyle,
}: {
  title: string;
  subText?: string;
  rightSlot?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyStyle?: React.CSSProperties;
}) {
  return (
    <section className={`${styles.panel} ${className ?? ""}`}>
      <div className={styles.panelHead}>
        <div className={styles.panelTitleGroup}>
          <span className={styles.panelDiamond} aria-hidden="true" />
          <h2 className={styles.panelTitle}>{title}</h2>
          {subText ? <span className={styles.panelSub}>{subText}</span> : null}
        </div>
        <div className={styles.panelHeadRight}>
          {rightSlot}
          <span className={styles.panelChev} aria-hidden="true">
            »»»
          </span>
        </div>
      </div>
      <div className={styles.panelBody} style={bodyStyle}>
        {children}
      </div>
    </section>
  );
}

export function RingChart({
  percent,
  mainText,
  subText,
  size = 116,
  color = "#38bdf8",
}: {
  percent: number;
  mainText: string;
  subText: string;
  size?: number;
  color?: string;
}) {
  const uid = useId().replace(/:/g, "");
  const safePct = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0));
  const stroke = 9;
  const r = (size - stroke * 2) / 2;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - safePct / 100);
  const cx = size / 2;

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ flexShrink: 0 }}>
      <defs>
        <linearGradient id={`ring-${uid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={color} />
          <stop offset="100%" stopColor="#34d399" />
        </linearGradient>
      </defs>
      <circle cx={cx} cy={cx} r={r} fill="none" stroke="rgba(56,189,248,0.16)" strokeWidth={stroke} />
      <circle
        cx={cx}
        cy={cx}
        r={r}
        fill="none"
        stroke={`url(#ring-${uid})`}
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={offset}
        transform={`rotate(-90 ${cx} ${cx})`}
      />
      <text
        x={cx}
        y={cx - 3}
        fill="#ffffff"
        fontSize="18"
        fontWeight="700"
        textAnchor="middle"
        style={{ fontVariantNumeric: "tabular-nums" }}
      >
        {mainText}
      </text>
      <text x={cx} y={cx + 15} fill="#9dc5f0" fontSize="11" textAnchor="middle">
        {subText}
      </text>
    </svg>
  );
}

export function GaugeChart({
  value,
  max = 6,
  label,
  unit = "",
  width = 180,
  color,
}: {
  value: number;
  max?: number;
  label: string;
  unit?: string;
  width?: number;
  color?: string;
}) {
  const uid = useId().replace(/:/g, "");
  const safeMax = Math.max(0.01, max);
  const safeVal = Number.isFinite(value) && value >= 0 ? value : 0;
  const ratio = Math.max(0, Math.min(1, safeVal / safeMax));
  const r = 62;
  const cx = 90;
  const cy = 78;
  const arcLen = Math.PI * r;
  const dashOffset = arcLen * (1 - ratio);

  return (
    <svg width={width} height={106} viewBox="0 0 180 106" style={{ flexShrink: 0 }}>
      <defs>
        <linearGradient id={`gauge-${uid}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor={color || "#38bdf8"} />
          <stop offset="65%" stopColor="#34d399" />
          <stop offset="100%" stopColor="#fbbf24" />
        </linearGradient>
      </defs>
      <path
        d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
        fill="none"
        stroke="rgba(56,189,248,0.16)"
        strokeWidth="11"
        strokeLinecap="round"
      />
      <path
        d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
        fill="none"
        stroke={`url(#gauge-${uid})`}
        strokeWidth="11"
        strokeLinecap="round"
        strokeDasharray={arcLen}
        strokeDashoffset={dashOffset}
      />
      <text
        x={cx}
        y={cy - 10}
        fill="#ffffff"
        fontSize="22"
        fontWeight="800"
        textAnchor="middle"
        style={{ fontVariantNumeric: "tabular-nums" }}
      >
        {safeVal > 0 ? safeVal.toFixed(2) : "--"}
        {unit ? (
          <tspan fontSize="11" fill="#9dc5f0" dx="3">
            {unit}
          </tspan>
        ) : null}
      </text>
      <text x={cx} y={cy + 14} fill="#9dc5f0" fontSize="11.5" textAnchor="middle">
        {label}
      </text>
    </svg>
  );
}

export function DonutChart({
  segments,
  centerTop,
  centerLabel,
  centerSub,
  size = 136,
}: {
  segments: Array<{ label?: string; name?: string; value: number; color: string }>;
  centerTop?: string;
  centerLabel?: string;
  centerSub: string;
  size?: number;
}) {
  const norm = segments.map((s) => ({
    label: s.label ?? s.name ?? "分项",
    value: s.value,
    color: s.color,
  }));
  const valid = norm.filter((s) => Number.isFinite(s.value) && s.value > 0);
  const total = Math.max(1e-6, valid.reduce((a, b) => a + b.value, 0));
  const stroke = 14;
  const r = (size - stroke * 2) / 2;
  const c = 2 * Math.PI * r;
  const cx = size / 2;
  let acc = 0;

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ flexShrink: 0 }}>
        <circle cx={cx} cy={cx} r={r} fill="none" stroke="rgba(56,189,248,0.14)" strokeWidth={stroke} />
        {valid.map((s, i) => {
          const frac = s.value / total;
          const len = frac * c;
          const rot = acc * 360 - 90;
          acc += frac;
          return (
            <circle
              key={i}
              cx={cx}
              cy={cx}
              r={r}
              fill="none"
              stroke={s.color}
              strokeWidth={stroke}
              strokeDasharray={`${Math.max(1, len - 2)} ${c}`}
              transform={`rotate(${rot} ${cx} ${cx})`}
            />
          );
        })}
        <text
          x={cx}
          y={cx - 2}
          fill="#ffffff"
          fontSize="16"
          fontWeight="700"
          textAnchor="middle"
          style={{ fontVariantNumeric: "tabular-nums" }}
        >
          {centerTop ?? centerLabel ?? "--"}
        </text>
        <text x={cx} y={cx + 14} fill="#9dc5f0" fontSize="10.5" textAnchor="middle">
          {centerSub}
        </text>
      </svg>

      <div style={{ flex: 1, minWidth: 150, display: "flex", flexDirection: "column", gap: 6 }}>
        {(valid.length > 0 ? valid : norm).map((s, i) => {
          const pct = valid.length > 0 ? ((s.value / total) * 100).toFixed(1) : "0.0";
          return (
            <div
              key={i}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                fontSize: 12.5,
                borderBottom: "1px dashed rgba(86,170,255,0.18)",
                paddingBottom: 4,
              }}
            >
              <span
                style={{
                  width: 9,
                  height: 9,
                  borderRadius: 2,
                  background: s.color,
                  flexShrink: 0,
                }}
              />
              <span style={{ flex: 1, color: "#d8ebff" }}>{s.label}</span>
              <strong className={styles.num} style={{ color: "#ffffff" }}>
                {pct}%
              </strong>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function BarTrendChart({
  items: itemsProp,
  data,
  height = 170,
  color = "#22d3ee",
  secondColor = "#34d399",
  unit = "",
}: {
  items?: Array<{ label: string; value: number; secondValue?: number; highlight?: boolean }>;
  data?: Array<{ label: string; value: number; secondValue?: number; highlight?: boolean }>;
  height?: number;
  color?: string;
  secondColor?: string;
  unit?: string;
}) {
  const uid = useId().replace(/:/g, "");
  const items = itemsProp ?? data ?? [];
  if (items.length === 0) {
    return <div style={{ color: "#9dc5f0", padding: "18px 0" }}>暂无该时段柱状趋势样本</div>;
  }
  const w = 520;
  const padL = 42;
  const padR = 12;
  const padT = 16;
  const padB = 26;
  const plotW = w - padL - padR;
  const plotH = height - padT - padB;
  const maxVal = Math.max(
    1,
    ...items.map((it) => Math.max(it.value || 0, it.secondValue || 0)),
  );
  const step = plotW / Math.max(1, items.length);
  const hasSecond = items.some((it) => typeof it.secondValue === "number");
  const barW = Math.max(5, Math.min(22, step * (hasSecond ? 0.34 : 0.56)));

  return (
    <svg width="100%" height={height} viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none">
      <defs>
        <linearGradient id={`bar1-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} />
          <stop offset="100%" stopColor="#1e64dc" stopOpacity="0.45" />
        </linearGradient>
        <linearGradient id={`bar2-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={secondColor} />
          <stop offset="100%" stopColor="#0f766e" stopOpacity="0.45" />
        </linearGradient>
      </defs>
      {[0, 0.5, 1].map((g, idx) => {
        const y = padT + plotH * (1 - g);
        const lbl = Math.round(maxVal * g);
        return (
          <g key={idx}>
            <line
              x1={padL}
              y1={y}
              x2={w - padR}
              y2={y}
              stroke="rgba(86,170,255,0.18)"
              strokeDasharray="3 3"
            />
            <text x={padL - 5} y={y + 4} fill="#89b4e5" fontSize="10" textAnchor="end">
              {lbl}
            </text>
          </g>
        );
      })}
      {items.map((it, i) => {
        const cx = padL + step * i + step / 2;
        const h1 = Math.max(2, ((it.value || 0) / maxVal) * plotH);
        const y1 = padT + plotH - h1;
        const showLabel = items.length <= 12 || i % Math.ceil(items.length / 10) === 0;
        return (
          <g key={i}>
            <rect
              x={hasSecond ? cx - barW - 1 : cx - barW / 2}
              y={y1}
              width={barW}
              height={h1}
              rx="2"
              fill={it.highlight ? `url(#bar2-${uid})` : `url(#bar1-${uid})`}
            >
              <title>{`${it.label}: ${(it.value || 0).toFixed(1)} ${unit}`}</title>
            </rect>
            {hasSecond && typeof it.secondValue === "number" ? (
              <rect
                x={cx + 1}
                y={padT + plotH - Math.max(2, (it.secondValue / maxVal) * plotH)}
                width={barW}
                height={Math.max(2, (it.secondValue / maxVal) * plotH)}
                rx="2"
                fill={`url(#bar2-${uid})`}
              >
                <title>{`${it.label}: ${it.secondValue.toFixed(1)} ${unit}`}</title>
              </rect>
            ) : null}
            {showLabel ? (
              <text x={cx} y={height - 7} fill="#9dc5f0" fontSize="10" textAnchor="middle">
                {it.label}
              </text>
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}

export function AreaLineChart({
  labels,
  series,
  height = 176,
  threshold,
  unit: _unit,
}: {
  labels: string[];
  series: Array<{ name: string; values: number[]; color: string; dashed?: boolean; fill?: boolean }>;
  height?: number;
  threshold?: { value: number; label: string; color?: string };
  unit?: string;
}) {
  const uid = useId().replace(/:/g, "");
  const nonEmpty = series.filter((s) => s.values.length > 0);
  if (nonEmpty.length === 0) {
    return <div style={{ color: "#9dc5f0", padding: "18px 0" }}>暂无连续曲线样本</div>;
  }
  const w = 560;
  const padL = 44;
  const padR = 14;
  const padT = 16;
  const padB = 26;
  const plotW = w - padL - padR;
  const plotH = height - padT - padB;

  const allVals = nonEmpty.flatMap((s) => s.values.filter((v) => Number.isFinite(v)));
  if (threshold && Number.isFinite(threshold.value)) allVals.push(threshold.value);
  const rawMin = allVals.length > 0 ? Math.min(...allVals) : 0;
  const rawMax = allVals.length > 0 ? Math.max(...allVals) : 100;
  const minV = Math.max(0, Math.floor(rawMin * 0.9));
  const span = Math.max(1e-3, rawMax * 1.06 - minV);

  const yOf = (v: number) => padT + plotH - ((v - minV) / span) * plotH;

  return (
    <div>
      <svg width="100%" height={height} viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none">
        <defs>
          {nonEmpty.map((s, idx) => (
            <linearGradient key={idx} id={`area-${uid}-${idx}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={s.color} stopOpacity="0.34" />
              <stop offset="100%" stopColor={s.color} stopOpacity="0.02" />
            </linearGradient>
          ))}
        </defs>
        {[0, 0.5, 1].map((g, idx) => {
          const y = padT + plotH * (1 - g);
          const v = minV + span * g;
          return (
            <g key={idx}>
              <line
                x1={padL}
                y1={y}
                x2={w - padR}
                y2={y}
                stroke="rgba(86,170,255,0.18)"
                strokeDasharray="3 3"
              />
              <text x={padL - 5} y={y + 4} fill="#89b4e5" fontSize="10" textAnchor="end">
                {v >= 100 ? Math.round(v) : v.toFixed(1)}
              </text>
            </g>
          );
        })}

        {threshold && Number.isFinite(threshold.value) ? (
          <line
            x1={padL}
            y1={yOf(threshold.value)}
            x2={w - padR}
            y2={yOf(threshold.value)}
            stroke={threshold.color || "#fbbf24"}
            strokeWidth="1.4"
            strokeDasharray="5 4"
          />
        ) : null}

        {nonEmpty.map((s, sIdx) => {
          const n = s.values.length;
          const xOf = (i: number) => (n <= 1 ? padL + plotW / 2 : padL + (i / (n - 1)) * plotW);
          const pts = s.values.map((v, i) => `${xOf(i).toFixed(1)},${yOf(Number.isFinite(v) ? v : minV).toFixed(1)}`);
          const areaPath =
            n >= 2
              ? `M ${xOf(0).toFixed(1)},${(padT + plotH).toFixed(1)} L ${pts.join(" L ")} L ${xOf(n - 1).toFixed(1)},${(padT + plotH).toFixed(1)} Z`
              : "";
          return (
            <g key={sIdx}>
              {s.fill && areaPath ? <path d={areaPath} fill={`url(#area-${uid}-${sIdx})`} /> : null}
              <polyline
                fill="none"
                stroke={s.color}
                strokeWidth="2.1"
                strokeDasharray={s.dashed ? "5 4" : undefined}
                points={pts.join(" ")}
              />
            </g>
          );
        })}

        {labels.map((lb, i) => {
          const n = labels.length;
          const show = n <= 10 || i % Math.ceil(n / 8) === 0 || i === n - 1;
          if (!show) return null;
          const x = n <= 1 ? padL + plotW / 2 : padL + (i / (n - 1)) * plotW;
          return (
            <text key={i} x={x} y={height - 7} fill="#9dc5f0" fontSize="10" textAnchor="middle">
              {lb}
            </text>
          );
        })}
      </svg>

      <div style={{ display: "flex", gap: 14, flexWrap: "wrap", fontSize: 12, marginTop: 4 }}>
        {nonEmpty.map((s, idx) => (
          <span key={idx} style={{ color: s.color, fontWeight: 600 }}>
            {s.dashed ? "┅ " : "━ "}
            {s.name}
          </span>
        ))}
        {threshold ? (
          <span style={{ color: threshold.color || "#fbbf24" }}>
            ┅ {threshold.label} ({threshold.value})
          </span>
        ) : null}
      </div>
    </div>
  );
}

export function HorizontalRankBars({
  rows,
  unit,
}: {
  rows: Array<{ label: string; value: number; sub?: string; highlight?: boolean }>;
  unit: string;
}) {
  if (rows.length === 0) {
    return <div style={{ color: "#9dc5f0", padding: "12px 0" }}>暂无分项排行数据</div>;
  }
  const maxV = Math.max(1e-3, ...rows.map((r) => r.value || 0));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
      {rows.map((r, i) => {
        const wPct = Math.max(3, Math.min(100, ((r.value || 0) / maxV) * 100));
        return (
          <div key={i} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5 }}>
              <span
                style={{
                  flex: 1,
                  color: r.highlight ? "#7dd3fc" : "#e2f0ff",
                  fontWeight: r.highlight ? 700 : 500,
                }}
              >
                {r.label}
              </span>
              {r.sub ? <span style={{ color: "#8fb4e3", fontSize: 11.5 }}>{r.sub}</span> : null}
              <strong className={styles.num} style={{ color: "#ffffff" }}>
                {(r.value || 0).toFixed(1)}
              </strong>
              <span style={{ color: "#8fb4e3", fontSize: 11.5 }}>{unit}</span>
            </div>
            <div className={styles.progressTrack}>
              <span className={styles.progressFill} style={{ width: `${wPct}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}
