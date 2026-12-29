import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import styles from "./PatrolFlow.module.css";
import type { PatrolItem } from "./patrol-matching";
import type { TrendPatrolEvidence } from "./patrol-evidence";
import { PatrolFunnelCanvas, PatrolStageCanvas } from "./PatrolStageCanvas";
import {
  CausalNetworkCanvas,
  PhaseRidgeSpectrumCanvas,
  ResidualConfidenceCanvas,
  ResidualRadarMatrixCanvas,
  SafeRlRolloutCanvas,
  SpectrumEqualizerCanvas,
  WaveletAnalyzerCanvas,
} from "./PatrolKineticCanvases";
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
  heightApprox: number;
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
    heightApprox: Math.max(22, bl[1] - tl[1]),
  };
}

const WALL_QUADS = Array.from({ length: 45 }, (_, idx) =>
  screenQuadPath(Math.floor(idx / 9), idx % 9),
);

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
    }, 20);
    return () => window.clearInterval(timer);
  }, [joined, paused, reduced]);
  return text.split("\n");
}

export function PatrolFlow({
  items,
  devices,
  siteId,
  trendEvidence,
  overview,
  prescriptions,
  scope,
  note,
  onSelect,
}: {
  items: PatrolItem[];
  devices?: Record<string, unknown>[];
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
        devices,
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
    [siteId, scope, items, devices, prescriptions, trendEvidence, overview, activeIndex, count, visiblePipelinePhase, beat, done, selection],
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
    const left = q.cx - barW * 0.46;
    const right = q.cx + barW * 0.46;
    const waveDelay = `${(-(scr.col * 0.34 + scr.row * 0.22)).toFixed(2)}s`;

    let interiorGraphic = null;
    if (scr.archetype === "copCurve") {
      // Mini COP efficiency curve + live operating dot
      const dotX = left + barW * (0.25 + scr.loadRatio * 0.55);
      const dotY = q.cy + 4 - scr.loadRatio * 8;
      interiorGraphic = (
        <>
          <path
            d={`M${left},${q.cy + 5} Q${q.cx},${q.cy - 8} ${right},${q.cy - 2}`}
            fill="none"
            stroke={palette.glow}
            strokeWidth="1.4"
          />
          <circle cx={dotX} cy={dotY} r="2" fill="#ffffff" />
          <line x1={left} y1={q.cy + 7} x2={left + barW * scr.loadRatio * 0.88} y2={q.cy + 7} stroke="#34d399" strokeWidth="1.6" />
        </>
      );
    } else if (scr.archetype === "hydronic") {
      // Supply / return dual hydronic bars + ΔT bridge
      interiorGraphic = (
        <>
          <line x1={left} y1={q.cy - 4} x2={left + barW * (0.45 + scr.loadRatio * 0.4)} y2={q.cy - 4} stroke="#38bdf8" strokeWidth="2.1" />
          <line x1={left} y1={q.cy + 1.5} x2={left + barW * (0.35 + scr.loadRatio * 0.5)} y2={q.cy + 1.5} stroke="#fb923c" strokeWidth="2.1" />
          <line x1={left} y1={q.cy + 6.5} x2={left + barW * 0.62} y2={q.cy + 6.5} stroke="#a78bfa" strokeWidth="1.3" />
        </>
      );
    } else if (scr.archetype === "heatBal") {
      // 5-column mini thermal balance histogram
      interiorGraphic = (
        <>
          {[0, 1, 2, 3, 4].map((bIdx) => {
            const bx = left + bIdx * (barW * 0.19);
            const bh = 4 + (((idx + bIdx * 3) % 5) + scr.loadRatio * 3);
            return (
              <rect
                key={bIdx}
                x={bx}
                y={q.cy + 7 - bh}
                width={Math.max(3, barW * 0.13)}
                height={bh}
                rx="0.8"
                fill={bIdx % 2 === 0 ? palette.stroke : "#34d399"}
                fillOpacity="0.85"
              />
            );
          })}
        </>
      );
    } else if (scr.archetype === "touPeak") {
      // Peak-flat-valley TOU tariff step skyline
      interiorGraphic = (
        <>
          <polyline
            points={`${left},${q.cy + 5} ${left + barW * 0.24},${q.cy + 5} ${left + barW * 0.24},${q.cy - 5} ${left + barW * 0.58},${q.cy - 5} ${left + barW * 0.58},${q.cy + 1} ${right},${q.cy + 1}`}
            fill="none"
            stroke="#fbbf24"
            strokeWidth="1.4"
          />
          <line x1={left} y1={q.cy - 2} x2={right} y2={q.cy - 2} stroke="#38bdf8" strokeOpacity="0.45" strokeDasharray="2 2" strokeWidth="0.9" />
        </>
      );
    } else if (scr.archetype === "shield5") {
      // 5-layer industrial guardrail status dots
      interiorGraphic = (
        <>
          {[0, 1, 2, 3, 4].map((dIdx) => (
            <circle
              key={dIdx}
              cx={left + 4 + dIdx * (barW * 0.2)}
              cy={q.cy - 1}
              r="2.1"
              fill={dIdx === 4 && scr.tone === "coral" ? "#fb7185" : "#34d399"}
            />
          ))}
          <line x1={left} y1={q.cy + 6} x2={right - barW * 0.15} y2={q.cy + 6} stroke={palette.glow} strokeWidth="1.4" />
        </>
      );
    } else {
      // PLC register hex frame micro-tokens
      interiorGraphic = (
        <>
          <line x1={left} y1={q.cy - 5} x2={q.cx - barW * 0.06} y2={q.cy - 5} stroke={palette.glow} strokeWidth={1.55} />
          <line x1={q.cx} y1={q.cy - 5} x2={right - 2} y2={q.cy - 5} stroke="#38bdf8" strokeWidth={1.45} strokeOpacity={0.75} />
          <line x1={left} y1={q.cy} x2={q.cx + barW * 0.16} y2={q.cy} stroke="#4ade80" strokeWidth={1.45} />
          <line x1={left} y1={q.cy + 5} x2={q.cx - barW * 0.04} y2={q.cy + 5} stroke="#fbbf24" strokeWidth={1.45} />
          <line x1={q.cx + 4} y1={q.cy + 5} x2={right - 3} y2={q.cy + 5} stroke="#fb7185" strokeWidth={1.4} />
        </>
      );
    }

    return (
      <g
        key={scr.id}
        className={styles.wallTile}
        data-locked={scr.locked}
        style={{ "--tile-delay": waveDelay } as CSSProperties}
      >
        <path
          d={q.d}
          fill={scr.locked ? "#0e2847" : "#081629"}
          fillOpacity={scr.locked ? 0.97 : 0.9}
          stroke={scr.locked ? "#ffffff" : palette.stroke}
          strokeOpacity={scr.locked ? 0.88 : 0.44}
          strokeWidth={scr.locked ? 1.35 : 0.9}
        />
        <line
          x1={left}
          y1={q.cy - 11}
          x2={right}
          y2={q.cy - 11}
          stroke={palette.head}
          strokeWidth={2.4}
          strokeOpacity={scr.locked ? 1 : 0.85}
        />
        {interiorGraphic}
        <text
          x={left}
          y={q.cy + 13}
          fill={scr.locked ? "#ffffff" : "#bcd9f2"}
          fontSize="5.8"
        >
          {scr.title.slice(0, 8)}
        </text>
        <text
          x={right}
          y={q.cy + 13}
          textAnchor="end"
          fill={palette.glow}
          fontSize="5.2"
        >
          {scr.badge}
        </text>
      </g>
    );
  }

  const spot = arena.upper.spotlight;
  const leftProbe = arena.upper.leftProbe;
  const rightDev = arena.upper.rightDevice;
  const lockedCoords = useMemo(
    () =>
      arena.upper.screens
        .map((s, idx) => ({ s, q: WALL_QUADS[idx] ?? screenQuadPath(s.row, s.col) }))
        .filter(({ s }) => s.locked)
        .map(({ s, q }) => ({
          nx: q.cx / 820,
          ny: q.cy / 256,
          nw: q.widthApprox / 820,
          nh: q.heightApprox / 256,
          tone: s.tone,
        })),
    [arena.upper.screens],
  );
  const activeHookIdx = Math.floor(beat / 6) % Math.max(1, arena.closure.hooks.length);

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

      {/* 2. UPPER SECTION: Multi-Scene AI Patrol Theater (6-Archetype Curved Wall + Twin Satellites + 4-Act Spotlight) */}
      <div
        className={styles.stage}
        data-paused={paused}
        data-done={done}
        data-spotlight={spot.visible}
        data-portal-tone={arena.upper.portalTone}
      >
        {/* Interactive 6-Stage AI Patrol Scene Strip */}
        <div className={styles.sceneStepper} role="group" aria-label="AI 巡检场景切换">
          {arena.upper.sceneActs.map((act, idx) => {
            const beatTargets = [0, 18, 30, 42, 54, 66] as const;
            return (
              <button
                key={act.id}
                type="button"
                className={styles.sceneStepPill}
                data-state={act.state}
                onClick={() => {
                  setSelection(null);
                  setBeat(beatTargets[idx] ?? 0);
                }}
              >
                <em>{act.state === "done" ? "✓" : idx + 1}</em>
                <span>{act.label}</span>
              </button>
            );
          })}
        </div>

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

        <PatrolStageCanvas
          paused={paused}
          reduced={reduced}
          spotlightVisible={spot.visible}
          spotlightMode={spot.mode}
          lockedCoords={lockedCoords}
        />

        {/* Left Floating Satellite Card: Live Subsystem Probe & Hydronic/Sensor Gauge */}
        <aside
          className={styles.satCardLeft}
          data-visible={leftProbe.visible}
          data-tone={leftProbe.tone}
          aria-hidden={!leftProbe.visible}
        >
          <div className={styles.satHead}>
            <span>
              <i />
              {leftProbe.subsystem}
            </span>
            <b>{leftProbe.statusLabel}</b>
          </div>
          <strong className={styles.satTitle}>{leftProbe.probeTitle}</strong>
          <div className={styles.satValue}>{leftProbe.primaryValue}</div>
          <div className={styles.satGauge}>
            <i style={{ transform: `scaleX(${(leftProbe.fillPct / 100).toFixed(2)})` }} />
          </div>
          <small className={styles.satSub}>{leftProbe.referenceBand}</small>
        </aside>

        {/* Right Floating Satellite Card: Per-Equipment Live Patrol Sign-Off */}
        <aside
          className={styles.satCardRight}
          data-visible={rightDev.visible}
          data-tone={rightDev.tone}
          aria-hidden={!rightDev.visible}
        >
          <div className={styles.satHead}>
            <span>
              <em className={styles.spinRing} />
              {rightDev.categoryTag} · {rightDev.indexLabel}
            </span>
            <b>{rightDev.verdictLabel}</b>
          </div>
          <strong className={styles.satTitle}>{rightDev.deviceName}</strong>
          <div className={styles.satTelemetry}>{rightDev.telemetryLine}</div>
        </aside>

        {/* Center-Stage 4-Act Dynamic AI Patrol Spotlight Card */}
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

          {/* Dynamic Mode-Specific AI Patrol Evidence Widget */}
          {spot.mode === "intercept" ? (
            <div className={styles.spotCompare}>
              <div>
                <span>当前实测</span>
                <div className={styles.compTrack}>
                  <i data-bar="actual" style={{ transform: `scaleX(${(spot.actualPct / 100).toFixed(2)})` }} />
                </div>
                <b>{spot.actualLabel}</b>
              </div>
              <div>
                <span>经济基准</span>
                <div className={styles.compTrack}>
                  <i data-bar="base" style={{ transform: `scaleX(${(spot.baselinePct / 100).toFixed(2)})` }} />
                </div>
                <b>{spot.baselineLabel}</b>
              </div>
            </div>
          ) : spot.mode === "diagnose" ? (
            <div className={styles.spotCausal}>
              <div className={styles.chainNodes}>
                <span>{spot.causalChain[0]}</span>
                <em>→</em>
                <span>{spot.causalChain[1]}</span>
                <em>→</em>
                <strong className={styles.chainHit}>{spot.causalChain[2]}</strong>
              </div>
              <div className={styles.spotMeta}>
                <code>耦合归因置信度 {spot.confidencePct}</code>
                <span>{spot.subNote}</span>
              </div>
            </div>
          ) : spot.mode === "patch" ? (
            <div className={styles.spotPatchWrap}>
              <div className={styles.spotMeta}>
                <code>{spot.formula}</code>
                <span>{spot.subNote}</span>
              </div>
              <div className={styles.guardStrip}>
                {spot.guardrailPills.map((gp) => (
                  <span key={gp.label} data-gstate={gp.state}>
                    {gp.state === "pass" ? "✓" : gp.state === "checking" ? "↻" : "!"} {gp.label}
                  </span>
                ))}
              </div>
            </div>
          ) : (
            <div className={styles.spotArchiveBanner}>
              <span>✓ {spot.impactSummary}</span>
            </div>
          )}

          <div className={styles.spotChecks} aria-hidden="true">
            {spot.checks.map((st, idx) => (
              <span key={idx} data-check={st}>
                {st === "pass" ? "✓" : st === "fail" ? "✕" : "↻"}
              </span>
            ))}
          </div>
        </div>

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

        <div className={styles.portalPill} data-tone={arena.upper.portalTone}>
          <i />
          <span>{arena.upper.portalStage}</span>
          <em>›</em>
          <strong>{arena.upper.portalAction}</strong>
        </div>
      </div>

      {/* 3. LOWER SECTION: 60/120fps Byte-Dancing Scientific Telemetry & Algorithm Matrix */}
      <div className={styles.arenaGrid} data-paused={paused} aria-label="巡检动态分析矩阵">
        {/* Row 1: 24h Dual-Envelope Peak-Hold Equalizer + Byte-Sparks (61%) | Live Z-Score Confidence Cone (39%) */}
        <div className={styles.band1}>
          <article className={styles.cell}>
            <div className={styles.inlineMetaRow}>
              <div className={styles.legendDots}>
                <span data-c="blue">基荷</span>
                <span data-c="cyan">寻优</span>
                <span data-c="amber">残差</span>
                <span data-c="mint">目标线</span>
              </div>
              <small>{arena.trendIntent.windowLabel} · 15m×96</small>
            </div>
            <div className={styles.trendChart}>
              <SpectrumEqualizerCanvas
                bars={arena.trendIntent.bars}
                paused={paused}
                reduced={reduced}
              />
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
              <span className={styles.subtleTag}>±2σ 置信包络 · 3σ 门限</span>
              <b className={styles.bigRate} data-tone={arena.consensus.tone}>
                {arena.consensus.hitRatePct}
              </b>
            </div>
            <div className={styles.consensusWrap}>
              <ResidualConfidenceCanvas
                curvePoints={arena.consensus.curvePoints}
                tone={arena.consensus.tone}
                paused={paused}
                reduced={reduced}
              />
              <div className={styles.consensusFoot}>
                <span>实时偏离包络</span>
                <b>{arena.consensus.hitSummary}</b>
              </div>
            </div>
          </article>
        </div>

        {/* Row 2: Bipartite Causal Byte Network | 4-LED VU Meters + Hex Byte Waterfall | 3-Band Wavelet FFT | 11x6 Radar Matrix */}
        <div className={styles.band4Col}>
          {/* 2A: Bipartite Causal Signal Flow Network with Racing Byte Packets */}
          <article className={styles.cell}>
            <div className={styles.causalBox}>
              <CausalNetworkCanvas
                branches={arena.causal.branches}
                paused={paused}
                reduced={reduced}
              />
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

          {/* 2B: 4 Vertical 8-Segment LED VU Telemetry Meters + Live Hex Byte-Frame Stream */}
          <article className={styles.cell} data-alert={spot.visible && spot.mode === "intercept"}>
            <div className={styles.spcSplit}>
              <div className={styles.vuRack} aria-hidden="true">
                {arena.statistics.channels.map((ch, cIdx) => {
                  const litCount = Math.max(2, Math.round((ch.scorePct / 100) * 7));
                  return (
                    <div key={ch.id} className={styles.vuCol} data-flag={ch.flagged}>
                      <div
                        className={styles.vuStack}
                        style={{ "--vu-delay": `${(cIdx * -0.28).toFixed(2)}s` } as CSSProperties}
                      >
                        {[6, 5, 4, 3, 2, 1, 0].map((seg) => (
                          <i
                            key={seg}
                            data-lit={seg < litCount}
                            data-tier={seg >= 5 ? "high" : seg >= 3 ? "mid" : "low"}
                          />
                        ))}
                      </div>
                      <span>{ch.label}</span>
                    </div>
                  );
                })}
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

          {/* 2C: 3-Band Multi-Scale Wavelet & Phase-Locked FFT Analyzer */}
          <article className={styles.cell}>
            <div className={styles.waveletWrap}>
              <div className={styles.waveletTags} aria-hidden="true">
                <span>15m</span>
                <span>1h</span>
                <span>4h</span>
              </div>
              <WaveletAnalyzerCanvas
                tracks={arena.deepLearning.tracks}
                paused={paused}
                reduced={reduced}
              />
            </div>
          </article>

          {/* 2D: 11x6 Device × Telemetry Residual Matrix with 60fps Sweeping Radar Beam */}
          <article className={styles.cell} title="设备 × 六维遥测残差矩阵（出水·回水·ΔT·功率·频率·鲜活）">
            <ResidualRadarMatrixCanvas
              cells={arena.machineLearning.cells}
              paused={paused}
              reduced={reduced}
            />
          </article>
        </div>

        {/* Row 3: Dual Sync Scopes + Flying Byte Bridge | Safe-RL Horizon Rollout Fan | 3D Gyroscopic Ring Funnel | COP×PLR Phase Ridge */}
        <div className={styles.band4Col}>
          {/* 3A: Dual Counterfactual Scopes with Bidirectional Flying Byte Packets */}
          <article className={styles.cell}>
            <div className={styles.dualWinWrap}>
              {[0, 1].map((colIdx) => (
                <div key={colIdx} className={styles.miniWin}>
                  <div className={styles.winHead}>
                    <div className={styles.winDots} aria-hidden="true">
                      <i /><i /><i />
                    </div>
                    <small>{colIdx === 0 ? "BASE" : "OPT"}</small>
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
              <div className={styles.byteBridge} aria-hidden="true">
                <i />
                <i />
              </div>
            </div>
          </article>

          {/* 3B: Safe-RL / MPC Horizon Rollout Fan with Guardrail Safety Walls */}
          <article className={styles.cell}>
            <div className={styles.rlBox}>
              <SafeRlRolloutCanvas
                branchPhase={arena.reinforcement.branchPhase}
                paused={paused}
                reduced={reduced}
              />
              <div className={styles.rlFoot} data-phase={arena.reinforcement.branchPhase}>
                <span>{arena.reinforcement.actionDelta}</span>
                <b>{arena.reinforcement.branchPhase === "clip" ? "钳位" : "收敛"}</b>
              </div>
            </div>
          </article>

          {/* 3C: 3D Gyroscopic Golden Rings & Particle Compression Accelerator */}
          <article className={styles.cell}>
            <div className={styles.funnelBox}>
              <PatrolFunnelCanvas paused={paused} reduced={reduced} />
              <div className={styles.funnelFoot}>
                <b>{arena.latentFunnel.rawDimLabel}</b>
                <span>-{arena.latentFunnel.compressionPct}</span>
                <em>{arena.latentFunnel.latentDimLabel}</em>
              </div>
            </div>
          </article>

          {/* 3D: COP × PLR Thermodynamic Phase-Space Scatter Ridge + 34-Bar Energy Spectrum */}
          <article className={styles.cell}>
            <div className={styles.spectrumBox}>
              <div className={styles.spectrumNum}>
                <strong>{arena.residualSpectrum.metricValue}</strong>
                <span>{arena.residualSpectrum.metricUnit}</span>
              </div>
              <PhaseRidgeSpectrumCanvas
                bars={arena.residualSpectrum.bars}
                findingCount={arena.header.findingCount}
                deviceCount={arena.header.deviceCount}
                paused={paused}
                reduced={reduced}
              />
            </div>
          </article>
        </div>

        {/* Row 4: 5 Shimmering Throughput Bars | Traveling Signal Bus | 8-Sensor Guardrail Scanner | 3-Tier Harmonic Gate */}
        <div className={styles.band4Col}>
          {/* 4A: 5 Circled Checkpoints + Specular Laser Sheen Progress Bars */}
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

          {/* 4B: Vertical Bus with Gliding Signal Bead + Hex Frame + Clickable Device */}
          <article className={styles.cell}>
            <div className={styles.clueList}>
              <span className={styles.busPulseBead} aria-hidden="true" />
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
                  <b>{cl.flagged ? "AI" : "OK"}</b>
                </button>
              ))}
            </div>
          </article>

          {/* 4C: 8-Channel Guardrail Sensor Matrix with Sequential Polling Ring */}
          <article className={styles.cell}>
            <div className={styles.hookGrid}>
              {arena.closure.hooks.map((hk, idx) => (
                <span
                  key={hk.id}
                  data-state={hk.state}
                  data-scan={idx === activeHookIdx}
                >
                  <i />
                  {hk.label}
                </span>
              ))}
            </div>
          </article>

          {/* 4D: 01 / 02 / 03 Closed-Loop Gate with Live Mini Harmonic Equalizer */}
          <article className={styles.cell}>
            <div className={styles.gateList}>
              {arena.closure.gates.map((g) => (
                <div key={g.step} className={styles.gateRow} data-state={g.state}>
                  <em>{g.step}</em>
                  <span>{g.label}</span>
                  {g.state === "done" ? (
                    <i className={styles.gateCheck}>✓</i>
                  ) : (
                    <span className={styles.gateEq} aria-hidden="true">
                      <b /><b /><b /><b /><b /><b />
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
