import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import styles from "./PatrolFlow.module.css";
import type { PatrolItem } from "./patrol-matching";
import type { TrendPatrolEvidence } from "./patrol-evidence";
import { PatrolFunnelCanvas, PatrolStageCanvas } from "./PatrolStageCanvas";
import {
  buildPatrolAlgorithmArena,
  type CurvedWallScreen,
  type ScreenTone,
} from "./patrol-algorithm-arena";

const labels = { alert: "有告警", advice: "有建议", clear: "已核对", unknown: "待核实" };

const TONE_HEX: Record<ScreenTone, { stroke: string; head: string; glow: string }> = {
  cyan: { stroke: "#38bdf8", head: "#0ea5e9", glow: "#7dd3fc" },
  emerald: { stroke: "#34d399", head: "#10b981", glow: "#6ee7b7" },
  amber: { stroke: "#fbbf24", head: "#f59e0b", glow: "#fde68a" },
  coral: { stroke: "#fb7185", head: "#f43f5e", glow: "#fda4af" },
  violet: { stroke: "#a78bfa", head: "#8b5cf6", glow: "#c4b5fd" },
};

function projectCurvedWallPoint(u: number, v: number): [number, number] {
  const theta = u * 0.78;
  const sinT = Math.sin(theta);
  const flare = 1 - Math.cos(theta);
  const x = 410 + sinT * 598;
  const yCenter = 12 + v * 176;
  const spread = 1 + flare * 0.36;
  const y = 98 + (yCenter - 98) * spread - flare * 28;
  return [Number(x.toFixed(1)), Number(y.toFixed(1))];
}

function screenQuadPath(row: number, col: number): {
  d: string;
  cx: number;
  cy: number;
  widthApprox: number;
} {
  const cols = 9;
  const rows = 5;
  const padU = 0.011;
  const padV = 0.018;
  const u0 = -1 + (col / cols) * 2 + padU;
  const u1 = -1 + ((col + 1) / cols) * 2 - padU;
  const v0 = row / rows + padV;
  const v1 = (row + 1) / rows - padV;

  const tl = projectCurvedWallPoint(u0, v0);
  const tr = projectCurvedWallPoint(u1, v0);
  const br = projectCurvedWallPoint(u1, v1);
  const bl = projectCurvedWallPoint(u0, v1);
  const cx = Number(((tl[0] + tr[0] + br[0] + bl[0]) / 4).toFixed(1));
  const cy = Number(((tl[1] + tr[1] + br[1] + bl[1]) / 4).toFixed(1));
  return {
    d: `M${tl[0]},${tl[1]} L${tr[0]},${tr[1]} L${br[0]},${br[1]} L${bl[0]},${bl[1]} Z`,
    cx,
    cy,
    widthApprox: Math.max(28, tr[0] - tl[0]),
  };
}

const WALL_QUADS = Array.from({ length: 45 }, (_, idx) =>
  screenQuadPath(Math.floor(idx / 9), idx % 9),
);

function buildSmoothAreaPath(
  points: readonly number[],
  w: number,
  h: number,
): { line: string; area: string; tipX: number; tipY: number } {
  if (!points.length) return { line: "", area: "", tipX: w, tipY: h * 0.5 };
  const step = w / Math.max(1, points.length - 1);
  const coords = points.map(
    (v, i) =>
      [
        Number((i * step).toFixed(1)),
        Number((h - v * (h - 10) - 5).toFixed(1)),
      ] as const,
  );
  const first = coords[0];
  if (!first) return { line: "", area: "", tipX: w, tipY: h * 0.5 };
  let d = `M${first[0]},${first[1]}`;
  for (let i = 1; i < coords.length; i += 1) {
    const prev = coords[i - 1];
    const cur = coords[i];
    if (!prev || !cur) continue;
    const midX = Number(((prev[0] + cur[0]) / 2).toFixed(1));
    d += ` C${midX},${prev[1]} ${midX},${cur[1]} ${cur[0]},${cur[1]}`;
  }
  const last = coords[coords.length - 1] ?? first;
  const area = `${d} L${w},${h} L0,${h} Z`;
  return { line: d, area, tipX: last[0], tipY: last[1] };
}

/** Smooth typewriter hook matching platform DiagnosisStream / PatrolStreamSummary feel */
function useTypewriterBlock(lines: readonly string[], paused: boolean, reduced: boolean) {
  const joined = lines.join("\n");
  const [text, setText] = useState(joined);
  useEffect(() => {
    if (reduced || paused) {
      setText(joined);
      return;
    }
    let idx = 0;
    setText("");
    const timer = window.setInterval(() => {
      idx += 1;
      setText(joined.slice(0, idx));
      if (idx >= joined.length) {
        window.clearInterval(timer);
      }
    }, 24);
    return () => window.clearInterval(timer);
  }, [joined, paused, reduced]);
  return text.split("\n");
}

export function PatrolFlow({
  items,
  siteId,
  trendEvidence,
  overview,
  prescriptions,
  scope,
  note,
  onSelect,
}: {
  items: PatrolItem[];
  siteId?: string;
  trendEvidence?: TrendPatrolEvidence | null;
  overview?: Record<string, unknown> | null;
  prescriptions?: Record<string, unknown>[];
  scope: string;
  note: string;
  onSelect?: (item: PatrolItem) => void;
}) {
  const [reduced, setReduced] = useState(
    () => typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches),
  );
  const [completed, setCompleted] = useState(0);
  const [finished, setFinished] = useState(false);
  const [paused, setPaused] = useState(false);
  const [turn, setTurn] = useState(0);
  const [activeIndex, setActiveIndex] = useState(0);
  const [pipelinePhase, setPipelinePhase] = useState(0);
  const [backendPhase, setBackendPhase] = useState<number | null>(null);
  // Calm 1.8s narrative beat (instead of 220ms jitter) — all fine motion runs at 60/120fps on GPU & Canvas!
  const [beat, setBeat] = useState(0);
  const [selection, setSelection] = useState<PatrolItem | null>(null);
  const pausedRef = useRef(false);

  const visiblePipelinePhase = Math.min(3, backendPhase ?? pipelinePhase);

  useEffect(() => {
    const receive = (event: Event) => {
      const detail = (event as CustomEvent<{ siteId?: string; phase?: string | null }>).detail;
      if (siteId && detail?.siteId !== siteId) return;
      const phase = detail?.phase;
      setBackendPhase(phase === "inspect" ? 0 : phase === "analyze" ? 1 : phase === "think" ? 2 : null);
    };
    window.addEventListener("ngx-patrol-phase", receive);
    return () => window.removeEventListener("ngx-patrol-phase", receive);
  }, [siteId]);

  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(Boolean(mq?.matches));
    mq?.addEventListener?.("change", update);
    return () => mq?.removeEventListener?.("change", update);
  }, []);

  const total = items.length;
  const count = reduced ? total : Math.min(completed, total);
  const done = reduced || finished;
  const shown = items.slice(0, count);
  const review = shown.filter((d) => d.kind !== "clear");
  const filed = shown.filter((d) => d.kind === "clear");
  const current = selection ?? review.at(-1) ?? shown.at(-1);

  const delay = total > 24 ? 850 : 2200;
  const duration = total > 24 ? 2000 : 2500;

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    if (reduced) return;
    const startedAt = performance.now();
    let pausedAt: number | undefined;
    let pausedTotal = 0;
    if (!finished && total > 0) {
      setActiveIndex(0);
      setPipelinePhase(0);
    }
    // Calm 1.5s narrative cadence so CSS cubic-bezier transitions glide to completion smoothly!
    const timer = window.setInterval(() => {
      const now = performance.now();
      if (pausedRef.current) {
        pausedAt ??= now;
        return;
      }
      if (pausedAt !== undefined) {
        pausedTotal += now - pausedAt;
        pausedAt = undefined;
      }
      setBeat((b) => (b + 6) % 72);
      if (finished || total === 0) return;
      const elapsed = Math.max(0, now - startedAt - pausedTotal);
      const index = Math.min(total - 1, Math.floor(elapsed / delay));
      const within = elapsed - index * delay;
      const ratio = duration ? within / duration : 1;
      const phase = ratio < 0.28 ? 0 : ratio < 0.54 ? 1 : ratio < 0.8 ? 2 : 3;
      setActiveIndex(index);
      setPipelinePhase(phase);
    }, 1500);
    return () => window.clearInterval(timer);
  }, [delay, duration, finished, reduced, total, turn]);

  const arena = useMemo(
    () =>
      buildPatrolAlgorithmArena({
        siteId,
        scope,
        items,
        prescriptions,
        trendEvidence,
        overview,
        activeIndex,
        completedCount: count,
        pipelinePhase: visiblePipelinePhase,
        tick: beat,
        done,
        selectedItem: selection,
      }),
    [siteId, scope, items, prescriptions, trendEvidence, overview, activeIndex, count, visiblePipelinePhase, beat, done, selection],
  );

  const consensusWave = useMemo(
    () => buildSmoothAreaPath(arena.consensus.curvePoints, 196, 62),
    [arena.consensus.curvePoints],
  );

  const typedTerminalLines = useTypewriterBlock(arena.statistics.logs, paused, reduced);

  function replay() {
    setSelection(null);
    setCompleted(0);
    setFinished(false);
    setPaused(false);
    setBeat(0);
    setTurn((t) => t + 1);
  }

  function renderDeviceButton(item: PatrolItem) {
    return (
      <button
        type="button"
        className={styles.result}
        data-kind={item.kind}
        key={item.id}
        title={`${item.name} · ${item.reason}`}
        aria-pressed={selection?.id === item.id}
        onClick={() => {
          setSelection((prev) => (prev?.id === item.id ? null : item));
          onSelect?.(item);
        }}
      >
        <b>{item.name}</b>
        <span>{labels[item.kind]}</span>
      </button>
    );
  }

  function renderWallTile(scr: CurvedWallScreen, idx: number) {
    const q = WALL_QUADS[idx] ?? screenQuadPath(scr.row, scr.col);
    const palette = TONE_HEX[scr.tone];
    const barW = Math.max(18, q.widthApprox - 10);
    const waveDelay = `${(-(scr.col * 0.34 + scr.row * 0.22)).toFixed(2)}s`;
    return (
      <g
        key={scr.id}
        className={styles.wallTile}
        style={{ "--tile-delay": waveDelay } as CSSProperties}
      >
        <path
          d={q.d}
          fill="#081629"
          fillOpacity={0.9}
          stroke={palette.stroke}
          strokeOpacity={0.42}
          strokeWidth={0.9}
        />
        <line
          x1={q.cx - barW * 0.47}
          y1={q.cy - 11}
          x2={q.cx + barW * 0.47}
          y2={q.cy - 11}
          stroke={palette.head}
          strokeWidth={2.4}
          strokeOpacity={0.85}
        />
        <line x1={q.cx - barW * 0.45} y1={q.cy - 6} x2={q.cx - barW * 0.08} y2={q.cy - 6} stroke={palette.glow} strokeWidth={1.55} strokeOpacity={0.88} />
        <line x1={q.cx - barW * 0.02} y1={q.cy - 6} x2={q.cx + barW * 0.38} y2={q.cy - 6} stroke="#38bdf8" strokeWidth={1.45} strokeOpacity={0.68} />
        <line x1={q.cx - barW * 0.45} y1={q.cy - 2} x2={q.cx + barW * 0.14} y2={q.cy - 2} stroke="#4ade80" strokeWidth={1.45} strokeOpacity={0.78} />
        <line x1={q.cx + barW * 0.2} y1={q.cy - 2} x2={q.cx + barW * 0.45} y2={q.cy - 2} stroke="#a78bfa" strokeWidth={1.45} strokeOpacity={0.7} />
        <line x1={q.cx - barW * 0.45} y1={q.cy + 2} x2={q.cx - barW * 0.12} y2={q.cy + 2} stroke="#fbbf24" strokeWidth={1.45} strokeOpacity={0.76} />
        <line x1={q.cx - barW * 0.05} y1={q.cy + 2} x2={q.cx + barW * 0.34} y2={q.cy + 2} stroke="#67e8f9" strokeWidth={1.35} strokeOpacity={0.66} />
        <line x1={q.cx - barW * 0.45} y1={q.cy + 6} x2={q.cx + barW * 0.04} y2={q.cy + 6} stroke="#fb7185" strokeWidth={1.45} strokeOpacity={0.74} />
        <line x1={q.cx + barW * 0.11} y1={q.cy + 6} x2={q.cx + barW * 0.44} y2={q.cy + 6} stroke="#34d399" strokeWidth={1.35} strokeOpacity={0.72} />
        <text
          x={q.cx - barW * 0.45}
          y={q.cy + 13}
          fill="#bcd9f2"
          fontSize="6"
        >
          {scr.title.slice(0, 10)}
        </text>
      </g>
    );
  }

  const spot = arena.upper.spotlight;

  return (
    <section className={styles.flow} aria-label="AI 巡检记录回放" data-testid="patrol-flow">
      {/* 1. Top Command Header Strip */}
      <header className={styles.head}>
        <div className={styles.brandBlock}>
          <div className={styles.titleRow}>
            <span className={styles.brandGlyph} aria-hidden="true">
              <svg viewBox="0 0 18 18" width="16" height="16">
                <path d="M9 2L2 6l7 4 7-4-7-4z" fill="#34d399" />
                <path d="M2 9.5l7 4 7-4" fill="none" stroke="#38bdf8" strokeWidth="1.8" strokeLinecap="round" />
                <path d="M2 13l7 4 7-4" fill="none" stroke="#2dd4bf" strokeWidth="1.8" strokeLinecap="round" strokeOpacity="0.7" />
              </svg>
            </span>
            <h3>AI 巡检</h3>
            <span className={styles.headSep}>|</span>
            <span className={styles.scopeInline} title={scope}>
              {scope}
            </span>
            {total > 0 && !reduced && (
              <div className={styles.actions}>
                <button type="button" onClick={done ? replay : () => setPaused((p) => !p)}>
                  {done ? "重播" : paused ? "继续" : "暂停"}
                </button>
                {!done && (
                  <button
                    type="button"
                    onClick={() => {
                      setCompleted(total);
                      setFinished(true);
                    }}
                  >
                    看结果
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        <div className={styles.topStats} aria-label="巡检实时统计">
          <div>
            <small>巡检设备</small>
            <strong>{arena.header.deviceCount}</strong>
          </div>
          <div>
            <small>已核测点</small>
            <strong>
              {arena.header.scannedPoints}
              <em> / {arena.header.totalPoints}</em>
            </strong>
          </div>
          <div data-tone="warn">
            <small>巡检线索</small>
            <strong>
              {arena.header.findingCount}
              <em> {arena.header.findingRatePct}</em>
            </strong>
          </div>
        </div>
      </header>

      {/* 2. UPPER SECTION: Curved 45-Screen IMAX Wall + 60/120fps Canvas Meteor Engine + Spotlight Card */}
      <div
        className={styles.stage}
        data-paused={paused}
        data-done={done}
        data-spotlight={spot.visible}
        data-portal-tone={arena.upper.portalTone}
      >
        <svg
          className={styles.wallSvg}
          viewBox="0 0 820 256"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <ellipse cx="410" cy="240" rx="276" ry="22" fill="none" stroke="#38bdf8" strokeOpacity="0.16" strokeDasharray="4 6" />
          <ellipse cx="410" cy="242" rx="164" ry="12" fill="none" stroke="#bae6fd" strokeOpacity="0.28" />
          <g className={styles.wallGroup}>
            {arena.upper.screens.map((scr, idx) => renderWallTile(scr, idx))}
          </g>
        </svg>

        {/* Native 60/120fps High-DPI Additive-Blend Meteor & S-Curve Plasma Vortex Canvas */}
        <PatrolStageCanvas
          paused={paused}
          reduced={reduced}
          spotlightVisible={spot.visible}
          spotlightMode={spot.mode}
        />

        {/* Center-Stage Floating Spotlight Diagnostic Card */}
        <div
          className={styles.spotlightCard}
          data-visible={spot.visible}
          data-mode={spot.mode}
          aria-hidden={!spot.visible}
        >
          <div className={styles.spotTop}>
            <span>
              <i />
              {spot.target}
            </span>
            <b>{spot.badge}</b>
          </div>
          <div className={styles.spotMain}>
            <strong>{spot.headline}</strong>
            <em>{spot.counter}</em>
          </div>
          <div className={styles.spotMeta}>
            <code>{spot.formula}</code>
            <span>{spot.subNote}</span>
          </div>
          <div className={styles.spotChecks} aria-hidden="true">
            {spot.checks.map((st, idx) => (
              <span key={idx} data-check={st}>
                {st === "pass" ? "✓" : st === "fail" ? "✕" : "↻"}
              </span>
            ))}
          </div>
        </div>

        {/* Sequential Device Inspection Stream (preserves playback progress & animationend contract) */}
        {total === 0 ? null : done ? (
          <div className={styles.finishedBadge} role="status">
            <strong>已核对 {total} 台</strong>
            <span>{review.length ? `${review.length} 台需跟进` : "本批未匹配到待办"}</span>
          </div>
        ) : (
          <div key={turn} className={styles.stream} aria-hidden="true">
            {items.map((d, i) => (
              <div
                className={styles.ticket}
                data-kind={d.kind}
                key={d.id}
                style={{ "--offset": `${i * delay}ms`, "--duration": `${duration}ms` } as CSSProperties}
                onAnimationEnd={(e) => {
                  if (e.target === e.currentTarget && i === total - 1) {
                    setCompleted(total);
                    setFinished(true);
                  }
                }}
              >
                <div>
                  <b>{d.name}</b>
                  <span onAnimationEnd={() => setCompleted((prev) => Math.max(prev, i + 1))}>
                    {labels[d.kind]}
                  </span>
                </div>
                <small>{d.reason}</small>
              </div>
            ))}
          </div>
        )}

        {/* Bottom-Center Glowing Portal Stage Pill */}
        <div className={styles.portalPill} data-tone={arena.upper.portalTone}>
          <i />
          <span>{arena.upper.portalStage}</span>
          <em>›</em>
          <strong>{arena.upper.portalAction}</strong>
        </div>
      </div>

      {/* 3. LOWER SECTION: 1:1 Untitled 14-Block Living Visual Matrix (60/120fps GPU & Canvas Motion) */}
      <div className={styles.arenaGrid} data-paused={paused} aria-label="巡检动态分析矩阵">
        {/* Row 1: 24h Multi-Color Stacked Impulse Spectrum (63%) + Glowing Rose Area Curve (37%) */}
        <div className={styles.band1}>
          <article className={styles.cell}>
            <div className={styles.inlineMetaRow}>
              <div className={styles.legendDots}>
                <span data-c="cyan">采集</span>
                <span data-c="blue">稳态</span>
                <span data-c="amber">偏离</span>
              </div>
              <small>{arena.trendIntent.windowLabel}</small>
            </div>
            <div className={styles.trendChart}>
              <div className={styles.trendBars}>
                <span className={styles.trendPlayhead} aria-hidden="true" />
                {arena.trendIntent.bars.map((b, i) => (
                  <div
                    key={b.index}
                    className={styles.trendCol}
                    style={{ "--bar-delay": `${(i * -0.09).toFixed(2)}s` } as CSSProperties}
                  >
                    <i style={{ height: `${b.inflection}%` }} data-layer="inflection" />
                    <i style={{ height: `${b.ramp}%` }} data-layer="ramp" />
                    <i style={{ height: `${b.steady}%` }} data-layer="steady" />
                  </div>
                ))}
              </div>
              <div className={styles.trendAxis}>
                <span>00:00</span>
                <span>06:00</span>
                <span>12:00</span>
                <span>18:00</span>
                <span>24:00</span>
              </div>
            </div>
          </article>

          <article className={styles.cell}>
            <div className={styles.inlineMetaRow}>
              <span className={styles.subtleTag}>近 40 窗联检</span>
              <b className={styles.bigRate} data-tone={arena.consensus.tone}>
                {arena.consensus.hitRatePct}
              </b>
            </div>
            <div className={styles.consensusWrap}>
              <svg viewBox="0 0 196 62" preserveAspectRatio="none" aria-hidden="true">
                <defs>
                  <linearGradient id="consensusAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#fb7185" stopOpacity="0.46" />
                    <stop offset="100%" stopColor="#fb7185" stopOpacity="0.02" />
                  </linearGradient>
                </defs>
                <line x1="0" y1="31" x2="196" y2="31" stroke="#334155" strokeOpacity="0.45" strokeDasharray="3 4" />
                <path d={consensusWave.area} fill="url(#consensusAreaGrad)" className={styles.morphPath} />
                <path d={consensusWave.line} fill="none" stroke="#fb7185" strokeWidth="1.7" pathLength="100" />
                <path
                  d={consensusWave.line}
                  fill="none"
                  stroke="#ffe4e6"
                  strokeWidth="2.1"
                  pathLength="100"
                  className={styles.curvePulse}
                />
                <circle cx={consensusWave.tipX} cy={consensusWave.tipY} r="4.8" fill="#fb7185" fillOpacity="0.35" className={styles.tipHalo} />
                <circle cx={consensusWave.tipX} cy={consensusWave.tipY} r="2.2" fill="#fff1f2" />
              </svg>
              <div className={styles.consensusFoot}>
                <span>命中窗口</span>
                <b>{arena.consensus.hitSummary}</b>
              </div>
            </div>
          </article>
        </div>

        {/* Row 2: Branching Dispatch | 4-Tab Mini Terminal | 3 Symmetric Spindle Oscilloscopes | 11x6 Mosaic */}
        <div className={styles.band4Col}>
          {/* 2A: Branching Node & 4 Flowing Pill Bars */}
          <article className={styles.cell}>
            <div className={styles.causalBox}>
              <svg className={styles.causalSvg} viewBox="0 0 132 82" preserveAspectRatio="none" aria-hidden="true">
                {[12, 31, 50, 69].map((y, idx) => {
                  const dom = arena.causal.branches[idx]?.dominant;
                  return (
                    <g key={idx}>
                      <path
                        d={`M26,41 C44,41 40,${y} 58,${y}`}
                        fill="none"
                        stroke={dom ? "#fb7185" : "#38bdf8"}
                        strokeWidth={dom ? "1.5" : "1.1"}
                        strokeOpacity={dom ? 0.55 : 0.25}
                      />
                      <path
                        d={`M26,41 C44,41 40,${y} 58,${y}`}
                        fill="none"
                        stroke={dom ? "#fda4af" : "#7dd3fc"}
                        strokeWidth="1.5"
                        pathLength="100"
                        className={styles.flowLink}
                        style={{ "--link-delay": `${idx * -0.45}s` } as CSSProperties}
                      />
                    </g>
                  );
                })}
              </svg>
              <span className={styles.causalRoot}>中枢</span>
              <div className={styles.causalList}>
                {arena.causal.branches.map((b) => (
                  <div key={b.id} className={styles.causalRow} data-dom={b.dominant}>
                    <i
                      className={styles.pillFill}
                      style={{ transform: `scaleX(${(b.weightPct / 100).toFixed(3)})` }}
                    />
                    <span>{b.label}</span>
                    <b>{b.weightPct}%</b>
                  </div>
                ))}
              </div>
            </div>
          </article>

          {/* 2B: 4 Channel Pills + Smooth Typewriter Terminal */}
          <article className={styles.cell} data-alert={spot.visible && spot.mode === "intercept"}>
            <div className={styles.spcSplit}>
              <div className={styles.spcTabs}>
                {arena.statistics.channels.map((ch) => (
                  <div key={ch.id} className={styles.spcTab} data-flag={ch.flagged}>
                    <i />
                    <span>{ch.label}</span>
                  </div>
                ))}
              </div>
              <div className={styles.spcLog}>
                {typedTerminalLines.map((line, i) => (
                  <code key={i} data-warn={line.startsWith("!")}>
                    {line}
                    {i === typedTerminalLines.length - 1 ? <em className={styles.caret}>▍</em> : null}
                  </code>
                ))}
              </div>
            </div>
          </article>

          {/* 2C: 3 Double-Ring Icons + Symmetric 28-Bar Centered Oscilloscope Spindles */}
          <article className={styles.cell}>
            <div className={styles.dlTracks}>
              {arena.deepLearning.tracks.map((tr, rowIdx) => (
                <div key={tr.id} className={styles.dlRow} data-tone={tr.flagged ? "coral" : rowIdx === 0 ? "violet" : rowIdx === 1 ? "cyan" : "mint"}>
                  <span className={styles.ringIcon} aria-hidden="true">
                    <i />
                  </span>
                  <span className={styles.dlLabel}>{tr.label}</span>
                  <div className={styles.spindle}>
                    {tr.amplitudes.map((amp, k) => (
                      <i
                        key={k}
                        style={{
                          "--amp": Math.max(0.14, amp).toFixed(2),
                          "--k-delay": `${((k * -0.07) + rowIdx * -0.35).toFixed(2)}s`,
                        } as CSSProperties}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </article>

          {/* 2D: 11x6 = 66-Tile Plum / Rose / Mint Shimmering Mosaic */}
          <article className={styles.cell}>
            <div className={styles.mlMatrix}>
              {arena.machineLearning.cells.map((c, idx) => (
                <i
                  key={c.id}
                  data-state={c.state}
                  title={c.label}
                  style={{
                    "--cell-delay": `${(((idx % 11) * -0.19) + Math.floor(idx / 11) * -0.27).toFixed(2)}s`,
                  } as CSSProperties}
                />
              ))}
            </div>
          </article>
        </div>

        {/* Row 3: Dual Mini-Windows Sync | 4-Color Branch Merge | Golden 3D Ring Funnel | 34-Bar Twin-Peak Mountain */}
        <div className={styles.band4Col}>
          {/* 3A: Dual Side-by-Side Mini Windows with Window Dots & Sync Arrow */}
          <article className={styles.cell}>
            <div className={styles.dualWinWrap}>
              {[0, 1].map((colIdx) => (
                <div key={colIdx} className={styles.miniWin}>
                  <div className={styles.winDots} aria-hidden="true">
                    <i /><i /><i />
                  </div>
                  <div className={styles.winPills}>
                    {arena.selfReflective.pairs.map((p, pIdx) => (
                      <span
                        key={p.id}
                        data-tone={p.tone}
                        data-indent={pIdx % 2 === 1}
                      >
                        {colIdx === 0 ? p.planLabel : p.readbackLabel}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
              <span className={styles.syncArrow} aria-hidden="true">→</span>
            </div>
          </article>

          {/* 3B: 4-Color Git-Flow Multi-Branch Merge Graph with Streaming Light Pulses */}
          <article className={styles.cell}>
            <div className={styles.rlBox}>
              <svg viewBox="0 0 144 68" preserveAspectRatio="none" aria-hidden="true">
                {/* Base rails */}
                <line x1="6" y1="12" x2="138" y2="12" stroke="#38bdf8" strokeOpacity="0.35" strokeWidth="1.3" />
                <path d="M16,12 C28,12 28,28 40,28 L104,28 C116,28 116,12 128,12" fill="none" stroke="#fb923c" strokeOpacity="0.4" strokeWidth="1.25" />
                <path d="M24,12 C36,12 38,44 52,44 L94,44 C106,44 108,28 118,28" fill="none" stroke="#38bdf8" strokeOpacity="0.4" strokeWidth="1.25" />
                <path d="M34,28 C44,28 46,58 60,58 L88,58 C102,58 108,12 124,12" fill="none" stroke="#a78bfa" strokeOpacity="0.4" strokeWidth="1.25" />

                {/* Silky streaming light packets along each branch */}
                <line x1="6" y1="12" x2="138" y2="12" stroke="#bae6fd" strokeWidth="1.5" pathLength="100" className={styles.branchPulse} />
                <path d="M16,12 C28,12 28,28 40,28 L104,28 C116,28 116,12 128,12" fill="none" stroke="#fed7aa" strokeWidth="1.5" pathLength="100" className={styles.branchPulse} style={{ "--link-delay": "-0.8s" } as CSSProperties} />
                <path d="M34,28 C44,28 46,58 60,58 L88,58 C102,58 108,12 124,12" fill="none" stroke="#ddd6fe" strokeWidth="1.5" pathLength="100" className={styles.branchPulse} style={{ "--link-delay": "-1.6s" } as CSSProperties} />

                {/* Glowing commit checkpoint nodes */}
                {[16, 46, 76, 106, 128].map((cx, i) => (
                  <circle key={`n1-${i}`} cx={cx} cy="12" r="2.2" fill="#061224" stroke="#7dd3fc" strokeWidth="1.2" />
                ))}
                {[44, 72, 100].map((cx, i) => (
                  <circle key={`n2-${i}`} cx={cx} cy="28" r="2.1" fill="#061224" stroke="#fb923c" strokeWidth="1.2" />
                ))}
                {[56, 86].map((cx, i) => (
                  <circle key={`n3-${i}`} cx={cx} cy="44" r="2.1" fill="#061224" stroke="#38bdf8" strokeWidth="1.2" />
                ))}
                {[64, 84].map((cx, i) => (
                  <circle key={`n4-${i}`} cx={cx} cy="58" r="2.1" fill="#061224" stroke="#a78bfa" strokeWidth="1.2" />
                ))}
              </svg>
            </div>
          </article>

          {/* 3C: 60/120fps Golden 3D Wireframe Rings & Particle Compression Beam */}
          <article className={styles.cell}>
            <div className={styles.funnelBox}>
              <PatrolFunnelCanvas paused={paused} reduced={reduced} />
              <div className={styles.funnelFoot}>
                <b>{arena.latentFunnel.rawDimLabel}</b>
                <span>→</span>
                <em>{arena.latentFunnel.latentDimLabel}</em>
              </div>
            </div>
          </article>

          {/* 3D: Bold Counter + 34-Bar Crimson-Base / Gold-Crest Twin-Peak Mountain */}
          <article className={styles.cell}>
            <div className={styles.spectrumBox}>
              <div className={styles.spectrumNum}>
                <strong>{arena.residualSpectrum.metricValue} k</strong>
                <span>SAMPLES</span>
              </div>
              <div className={styles.spectrumMount}>
                {arena.residualSpectrum.bars.map((h, i) => (
                  <i
                    key={i}
                    style={{
                      "--bar-h": `${Math.round(h * 100)}%`,
                      "--bar-delay": `${(i * -0.08).toFixed(2)}s`,
                    } as CSSProperties}
                  />
                ))}
              </div>
            </div>
          </article>
        </div>

        {/* Row 4: 5 Circled Progress Bars | Vertical Node Timeline | 2x4 Hook Capsules | 01/02/03 Decision Bars */}
        <div className={styles.band4Col}>
          {/* 4A: 5 Circled Steps + Silky Lime/Red Progress Bars */}
          <article className={styles.cell}>
            <div className={styles.checkRows}>
              {arena.closure.checklist.map((c, idx) => {
                const intercepted = idx === 3 && spot.visible && spot.mode === "intercept";
                const stepDone = c.pct >= 90 && !intercepted;
                return (
                  <div key={c.id} className={styles.checkRow} data-done={stepDone} data-err={intercepted}>
                    <em>{intercepted ? "!" : stepDone ? "✓" : idx + 1}</em>
                    <span>{c.label}</span>
                    <i>
                      <b style={{ transform: `scaleX(${(c.pct / 100).toFixed(3)})` }} />
                    </i>
                  </div>
                );
              })}
            </div>
          </article>

          {/* 4B: Vertical Node Timeline + Short Hash + Device + AI Pill */}
          <article className={styles.cell}>
            <div className={styles.clueList}>
              {arena.closure.clues.map((cl) => (
                <button
                  type="button"
                  key={cl.id}
                  className={styles.clueRow}
                  data-flag={cl.flagged}
                  title={`${cl.target} · ${cl.summary}`}
                  onClick={() => {
                    const hit = items.find((it) => it.id === cl.deviceId);
                    if (hit) {
                      setSelection(hit);
                      onSelect?.(hit);
                    }
                  }}
                >
                  <i className={styles.timelineNode} aria-hidden="true" />
                  <code>{cl.code}</code>
                  <span>{cl.target}</span>
                  <b>{cl.flagged ? "AI" : "核验"}</b>
                </button>
              ))}
            </div>
          </article>

          {/* 4C: 2x4 Bordered Event Hook Capsules */}
          <article className={styles.cell}>
            <div className={styles.hookGrid}>
              {arena.closure.hooks.map((hk) => (
                <span key={hk.id} data-state={hk.state}>
                  <i />
                  {hk.label}
                </span>
              ))}
            </div>
          </article>

          {/* 4D: 01 / 02 / 03 Decision Bars with Checkmarks & Rippling Dots */}
          <article className={styles.cell}>
            <div className={styles.gateList}>
              {arena.closure.gates.map((g) => (
                <div key={g.step} className={styles.gateRow} data-state={g.state}>
                  <em>{g.step}</em>
                  <span>{g.label}</span>
                  {g.state === "done" ? (
                    <i className={styles.gateCheck}>✓</i>
                  ) : (
                    <span className={styles.gateDots} aria-hidden="true">
                      <b /><b /><b /><b /><b />
                    </span>
                  )}
                </div>
              ))}
            </div>
          </article>
        </div>
      </div>

      {/* 4. Compact Interactive Patrol Triage & Progress Dock */}
      {total === 0 ? (
        <div className={styles.empty}>{note}</div>
      ) : (
        <div className={styles.dock}>
          <div className={styles.counter}>
            <span>
              回放进度　<b>{count} / {total}</b>
            </span>
            <progress value={count} max={total} aria-label="回放进度" />
            <span>
              需跟进　<b>{review.length} 台</b>
            </span>
          </div>
          {(filed.length > 0 || review.length > 0) && (
            <div className={styles.trays}>
              <section>
                <h4>本批无待办　{filed.length}</h4>
                <div>{filed.map(renderDeviceButton)}</div>
              </section>
              <section>
                <h4>需跟进　{review.length}</h4>
                <div>{review.map(renderDeviceButton)}</div>
              </section>
            </div>
          )}
          <div className={styles.reason}>
            {current ? (
              <>
                <b>{current.name}</b>　{current.reason}
              </>
            ) : (
              "正逐台核对现场遥测、未解除告警与待办建议"
            )}
          </div>
          {note ? <p className={styles.note}>{note}</p> : null}
        </div>
      )}
    </section>
  );
}
