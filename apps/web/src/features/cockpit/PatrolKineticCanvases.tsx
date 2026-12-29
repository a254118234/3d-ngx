import { useEffect, useRef } from "react";
import type { PatrolAlgorithmArenaSnapshot } from "./patrol-algorithm-arena";

type DrawSubscriber = (nowSec: number, dt: number) => void;

const subscribers = new Set<DrawSubscriber>();
let sharedRaf = 0;
let sharedClock = 0;
let lastFrameMs = 0;

function tickSharedLoop(nowMs: number) {
  const dt = lastFrameMs ? Math.min(0.05, Math.max(0.001, (nowMs - lastFrameMs) / 1000)) : 0.016;
  lastFrameMs = nowMs;
  sharedClock += dt;
  subscribers.forEach((fn) => fn(sharedClock, dt));
  if (subscribers.size > 0) {
    sharedRaf = window.requestAnimationFrame(tickSharedLoop);
  } else {
    sharedRaf = 0;
    lastFrameMs = 0;
  }
}

function subscribeCanvas(fn: DrawSubscriber): () => void {
  subscribers.add(fn);
  if (!sharedRaf && typeof window !== "undefined") {
    sharedRaf = window.requestAnimationFrame(tickSharedLoop);
  }
  return () => {
    subscribers.delete(fn);
    if (subscribers.size === 0 && sharedRaf && typeof window !== "undefined") {
      window.cancelAnimationFrame(sharedRaf);
      sharedRaf = 0;
      lastFrameMs = 0;
    }
  };
}

function useHiDpiCanvas(
  reduced: boolean,
  paused: boolean,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number, t: number, dt: number) => void,
) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawRef = useRef(draw);
  const pausedRef = useRef(paused);
  const localTimeRef = useRef(0);

  useEffect(() => {
    drawRef.current = draw;
  }, [draw]);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let w = 180;
    let h = 68;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 6 && rect.height > 6) {
        w = rect.width;
        h = rect.height;
        dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
    };
    resize();

    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    ro?.observe(canvas);

    const renderOnce = (dt: number) => {
      if (!pausedRef.current) {
        localTimeRef.current += dt;
      }
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);
      drawRef.current(ctx, w, h, localTimeRef.current, pausedRef.current ? 0 : dt);
      ctx.restore();
    };

    renderOnce(0.016);
    if (reduced) {
      return () => ro?.disconnect();
    }

    const unsub = subscribeCanvas((_, dt) => renderOnce(dt));
    return () => {
      unsub();
      ro?.disconnect();
    };
  }, [reduced]);

  return canvasRef;
}

/**
 * 1A. 24h (64-bucket) Dual Load & Optimal Baseline Equalizer + Floating Peak-Hold Caps + Byte Sparks
 */
export function SpectrumEqualizerCanvas({
  bars,
  paused,
  reduced,
}: {
  bars: PatrolAlgorithmArenaSnapshot["trendIntent"]["bars"];
  paused: boolean;
  reduced: boolean;
}) {
  const peaksRef = useRef<number[]>([]);
  const sparksRef = useRef<Array<{ x: number; y: number; vy: number; life: number; txt: string; warm: boolean }>>([]);

  const ref = useHiDpiCanvas(reduced, paused, (ctx, w, h, t, dt) => {
    const n = bars.length || 48;
    if (peaksRef.current.length !== n) {
      peaksRef.current = new Array(n).fill(0);
    }

    // Subtle horizontal kW reference gridlines
    ctx.strokeStyle = "rgba(56, 152, 226, 0.11)";
    ctx.lineWidth = 0.7;
    for (let g = 1; g <= 3; g += 1) {
      const gy = (h * g) / 4;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }

    const scanPos = ((t * 0.14) % 1) * w;
    const colW = w / n;
    const barW = Math.max(1.8, colW - 1.5);
    const splinePts: Array<[number, number]> = [];

    for (let i = 0; i < n; i += 1) {
      const b = bars[i];
      if (!b) continue;
      const x = i * colW + 0.6;
      const distScan = Math.abs(x + barW * 0.5 - scanPos);
      const scanBoost = Math.max(0, 1 - distScan / 26) * 0.16;
      const jitter = Math.sin(t * 4.4 + i * 0.65) * 0.055 + Math.cos(t * 7.1 + i * 1.3) * 0.03;

      const steadyH = Math.max(2, ((b.steady / 100) * 0.58 + jitter * 0.4) * h);
      const rampH = Math.max(1.5, ((b.ramp / 100) * 0.36 + scanBoost * 0.6) * h);
      const infH = Math.max(1, ((b.inflection / 100) * 0.34 + (jitter > 0 ? jitter * 0.5 : 0)) * h);
      const totalH = Math.min(h - 4, steadyH + rampH + infH);

      // Peak-hold floating LED cap physics
      const prevPeak = peaksRef.current[i] ?? totalH;
      peaksRef.current[i] = totalH >= prevPeak ? totalH : Math.max(totalH, prevPeak - dt * 24);

      let yCursor = h;
      // Layer 1: Base steady load (Indigo-Sapphire)
      ctx.fillStyle = distScan < 14 ? "#818cf8" : "#4f46e5";
      ctx.fillRect(x, yCursor - steadyH, barW, steadyH);
      yCursor -= steadyH + 0.7;

      // Layer 2: Ramp / Dynamic optimal band (Electric Cyan)
      ctx.fillStyle = distScan < 14 ? "#7dd3fc" : "#0ea5e9";
      ctx.fillRect(x, yCursor - rampH, barW, rampH);
      yCursor -= rampH + 0.7;

      // Layer 3: Anomaly / Excess delta tip (Warm Amber-Coral)
      ctx.fillStyle = infH > h * 0.12 ? "#fb7185" : "#fb923c";
      ctx.fillRect(x, yCursor - infH, barW, infH);

      // Floating Peak-Hold Cap
      const capY = Math.max(1.5, h - (peaksRef.current[i] ?? totalH) - 2.2);
      ctx.fillStyle = infH > h * 0.12 ? "#ffe4e6" : "#bae6fd";
      ctx.fillRect(x, capY, barW, 1.3);

      // Optimal target envelope coordinate
      splinePts.push([x + barW * 0.5, Math.max(5, h - (steadyH + rampH * 0.82))]);

      // Spawn rising byte-sparks when laser scanner crosses inflection bars
      if (dt > 0 && distScan < 4 && infH > h * 0.08 && sparksRef.current.length < 18 && Math.random() < 0.28) {
        const hex = ((i * 13 + Math.floor(t * 10)) & 0xff).toString(16).toUpperCase().padStart(2, "0");
        sparksRef.current.push({
          x: x + barW * 0.5,
          y: capY,
          vy: 14 + Math.random() * 12,
          life: 0,
          txt: i % 2 === 0 ? `0x${hex}` : `-${(1.2 + (i % 5) * 0.7).toFixed(1)}kW`,
          warm: infH > h * 0.12,
        });
      }
    }

    // Silky glowing optimal baseline spline riding across all 24h columns
    if (splinePts.length > 2) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.beginPath();
      ctx.moveTo(splinePts[0]![0], splinePts[0]![1]);
      for (let i = 1; i < splinePts.length; i += 1) {
        const p0 = splinePts[i - 1]!;
        const p1 = splinePts[i]!;
        const mx = (p0[0] + p1[0]) * 0.5;
        ctx.bezierCurveTo(mx, p0[1], mx, p1[1], p1[0], p1[1]);
      }
      ctx.strokeStyle = "rgba(52, 211, 153, 0.72)";
      ctx.lineWidth = 1.35;
      ctx.stroke();
      ctx.restore();
    }

    // Gliding vertical time-scanner laser beam
    const scanGrad = ctx.createLinearGradient(scanPos - 14, 0, scanPos + 14, 0);
    scanGrad.addColorStop(0, "rgba(56, 189, 248, 0)");
    scanGrad.addColorStop(0.5, "rgba(125, 211, 252, 0.34)");
    scanGrad.addColorStop(1, "rgba(56, 189, 248, 0)");
    ctx.fillStyle = scanGrad;
    ctx.fillRect(scanPos - 14, 0, 28, h);

    // Floating micro hex/kW byte-sparks
    ctx.font = "600 7.5px ui-monospace, SFMono-Regular, Menlo, monospace";
    for (let i = sparksRef.current.length - 1; i >= 0; i -= 1) {
      const sp = sparksRef.current[i]!;
      sp.life += dt;
      sp.y -= sp.vy * dt;
      if (sp.life > 0.95) {
        sparksRef.current.splice(i, 1);
        continue;
      }
      const alpha = Math.sin((sp.life / 0.95) * Math.PI) * 0.92;
      ctx.fillStyle = sp.warm
        ? `rgba(253, 164, 175, ${alpha.toFixed(3)})`
        : `rgba(125, 211, 252, ${alpha.toFixed(3)})`;
      ctx.fillText(sp.txt, Math.min(w - 28, Math.max(2, sp.x - 8)), Math.max(8, sp.y));
    }
  });

  return <canvas ref={ref} style={{ width: "100%", height: "60px", display: "block" }} aria-hidden="true" />;
}

/**
 * 1B. Live Scrolling Z-Score Residual Oscilloscope with ±2σ Bollinger Confidence Band & Sonar Ripples
 */
export function ResidualConfidenceCanvas({
  curvePoints,
  tone,
  paused,
  reduced,
}: {
  curvePoints: readonly number[];
  tone: "coral" | "amber" | "emerald";
  paused: boolean;
  reduced: boolean;
}) {
  const ref = useHiDpiCanvas(reduced, paused, (ctx, w, h, t) => {
    const samples = 54;
    const padRight = 10;
    const plotW = w - padRight;
    const midY = h * 0.56;

    // +3σ alert threshold ceiling
    const threshY = h * 0.22;
    ctx.save();
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = "rgba(251, 113, 133, 0.34)";
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(0, threshY);
    ctx.lineTo(plotW, threshY);
    ctx.stroke();
    ctx.restore();

    const upperBand: Array<[number, number]> = [];
    const lowerBand: Array<[number, number]> = [];
    const trace: Array<[number, number]> = [];

    const baseLen = Math.max(1, curvePoints.length);
    for (let i = 0; i < samples; i += 1) {
      const frac = i / (samples - 1);
      const x = frac * plotW;
      const scrollIdx = (frac * (baseLen - 1) + t * 1.9) % baseLen;
      const i0 = Math.floor(scrollIdx);
      const i1 = (i0 + 1) % baseLen;
      const mix = scrollIdx - i0;
      const baseV = (curvePoints[i0] ?? 0.35) * (1 - mix) + (curvePoints[i1] ?? 0.35) * mix;

      const microWave = Math.sin(t * 5.2 + i * 0.38) * 0.065 + Math.cos(t * 8.4 - i * 0.22) * 0.032;
      const v = Math.max(0.08, Math.min(0.94, baseV + microWave));
      const y = h - 5 - v * (h - 11);

      const bandHalf = 6.5 + Math.sin(t * 2.1 + i * 0.18) * 2.4;
      upperBand.push([x, Math.max(2, y - bandHalf)]);
      lowerBand.push([x, Math.min(h - 2, y + bandHalf)]);
      trace.push([x, y]);
    }

    // Draw ±2σ translucent Kalman confidence ribbon
    ctx.beginPath();
    for (let i = 0; i < upperBand.length; i += 1) {
      const pt = upperBand[i]!;
      if (i === 0) ctx.moveTo(pt[0], pt[1]);
      else ctx.lineTo(pt[0], pt[1]);
    }
    for (let i = lowerBand.length - 1; i >= 0; i -= 1) {
      const pt = lowerBand[i]!;
      ctx.lineTo(pt[0], pt[1]);
    }
    ctx.closePath();
    ctx.fillStyle = tone === "emerald" ? "rgba(52, 211, 153, 0.14)" : "rgba(251, 113, 133, 0.15)";
    ctx.fill();

    // Fill area below main trace
    const mainRgb = tone === "emerald" ? "52, 211, 153" : tone === "amber" ? "251, 191, 36" : "251, 113, 133";
    const areaGrad = ctx.createLinearGradient(0, 4, 0, h);
    areaGrad.addColorStop(0, `rgba(${mainRgb}, 0.38)`);
    areaGrad.addColorStop(1, `rgba(${mainRgb}, 0.02)`);

    ctx.beginPath();
    trace.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(pt[0], pt[1]);
      else ctx.lineTo(pt[0], pt[1]);
    });
    ctx.lineTo(plotW, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fillStyle = areaGrad;
    ctx.fill();

    // Crisp live trace line
    ctx.beginPath();
    trace.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(pt[0], pt[1]);
      else ctx.lineTo(pt[0], pt[1]);
    });
    ctx.strokeStyle = `rgb(${mainRgb})`;
    ctx.lineWidth = 1.65;
    ctx.stroke();

    // Pulsing write-head beacon + expanding sonar ripple on the right tip
    const tip = trace[trace.length - 1] ?? [plotW, midY];
    const ripplePhase = (t * 1.4) % 1;
    ctx.strokeStyle = `rgba(${mainRgb}, ${(0.75 * (1 - ripplePhase)).toFixed(3)})`;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(tip[0], tip[1], 2.5 + ripplePhase * 10, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(tip[0], tip[1], 2.3, 0, Math.PI * 2);
    ctx.fill();
  });

  return <canvas ref={ref} style={{ width: "100%", height: "54px", display: "block" }} aria-hidden="true" />;
}

/**
 * 2A. Bipartite Causal Signal Flow Network with Racing Byte-Packets
 */
export function CausalNetworkCanvas({
  branches,
  paused,
  reduced,
}: {
  branches: PatrolAlgorithmArenaSnapshot["causal"]["branches"];
  paused: boolean;
  reduced: boolean;
}) {
  const ref = useHiDpiCanvas(reduced, paused, (ctx, w, h, t) => {
    const srcLabels = ["T_amb", "ΔT", "Hz", "kW"];
    const srcX = 24;
    const dstX = w - 2;
    const ys = [11, 30, 49, 68].map((v) => (v / 80) * h);

    ctx.save();
    ctx.globalCompositeOperation = "lighter";

    // Draw weighted bipartite synapses + racing byte beads
    for (let s = 0; s < 4; s += 1) {
      for (let d = 0; d < 4; d += 1) {
        if ((s + d) % 2 !== 0 && s !== d) continue;
        const sy = ys[s] ?? h * 0.5;
        const dy = ys[d] ?? h * 0.5;
        const br = branches[d];
        const weight = (br?.weightPct ?? 40) / 100;
        const dom = Boolean(br?.dominant && (s === d || s === 1));
        const rgb = dom ? "251, 113, 133" : s % 2 === 0 ? "56, 189, 248" : "52, 211, 153";

        const c1x = srcX + (dstX - srcX) * 0.44;
        const c2x = srcX + (dstX - srcX) * 0.62;

        ctx.beginPath();
        ctx.moveTo(srcX, sy);
        ctx.bezierCurveTo(c1x, sy, c2x, dy, dstX, dy);
        ctx.strokeStyle = `rgba(${rgb}, ${(0.14 + weight * 0.28).toFixed(3)})`;
        ctx.lineWidth = dom ? 1.35 : 0.85;
        ctx.stroke();

        // Racing byte packet along synapse (speed proportional to causal weight)
        const speed = 0.45 + weight * 0.75;
        const u = (t * speed + s * 0.27 + d * 0.19) % 1;
        const iu = 1 - u;
        const bx = iu * iu * iu * srcX + 3 * iu * iu * u * c1x + 3 * iu * u * u * c2x + u * u * u * dstX;
        const by = iu * iu * iu * sy + 3 * iu * iu * u * sy + 3 * iu * u * u * dy + u * u * u * dy;

        const halo = ctx.createRadialGradient(bx, by, 0, bx, by, 4.5);
        halo.addColorStop(0, "rgba(255, 255, 255, 0.95)");
        halo.addColorStop(0.45, `rgba(${rgb}, 0.75)`);
        halo.addColorStop(1, `rgba(${rgb}, 0)`);
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(bx, by, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // Source physical sensor nodes on the left
    ctx.font = "600 7.5px ui-monospace, SFMono-Regular, Menlo, monospace";
    for (let s = 0; s < 4; s += 1) {
      const sy = ys[s] ?? h * 0.5;
      ctx.fillStyle = "#08182e";
      ctx.strokeStyle = "rgba(56, 189, 248, 0.52)";
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.roundRect(0.5, sy - 6.5, 23, 13, 3);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#bae6fd";
      ctx.fillText(srcLabels[s] ?? "CH", 2.5, sy + 2.5);
    }
  });

  return <canvas ref={ref} style={{ width: "44%", height: "84px", display: "block", flexShrink: 0 }} aria-hidden="true" />;
}

/**
 * 2C. 3-Band Multi-Scale Wavelet & Phase-Locked FFT Spectrum Analyzer
 */
export function WaveletAnalyzerCanvas({
  tracks,
  paused,
  reduced,
}: {
  tracks: PatrolAlgorithmArenaSnapshot["deepLearning"]["tracks"];
  paused: boolean;
  reduced: boolean;
}) {
  const ref = useHiDpiCanvas(reduced, paused, (ctx, w, h, t) => {
    const palettes: ReadonlyArray<readonly [number, number, number]> = [
      [129, 140, 248], // violet 15m
      [56, 189, 248],  // cyan 1h
      [45, 212, 191],  // mint 4h
    ];

    const rowH = h / 3;
    for (let r = 0; r < 3; r += 1) {
      const tr = tracks[r];
      const cy = rowH * (r + 0.5);
      const rgb = tr?.flagged ? ([251, 113, 133] as const) : (palettes[r] ?? palettes[1]!);

      // Center zero-axis
      ctx.strokeStyle = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.18)`;
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(0, cy);
      ctx.lineTo(w, cy);
      ctx.stroke();

      // 30 high-resolution mirrored FFT needles + phase-locked envelope sine
      const bars = 30;
      const step = w / bars;
      ctx.fillStyle = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.72)`;
      for (let k = 0; k < bars; k += 1) {
        const packet = Math.pow(Math.sin(((k + 0.5) / bars) * Math.PI * 3), 1.6);
        const osc = 0.52 + 0.48 * Math.sin(t * (5.2 + r * 1.3) - k * 0.45 + r);
        const amp = Math.max(1.2, packet * osc * (rowH * 0.42));
        ctx.fillRect(k * step + 0.6, cy - amp, Math.max(1.1, step - 1.2), amp * 2);
      }

      // Smooth phase-locked continuous carrier wave overlaid
      ctx.beginPath();
      for (let x = 0; x <= w; x += 3) {
        const packet = Math.sin((x / w) * Math.PI * 3);
        const y = cy + Math.sin(x * 0.16 - t * (6 + r * 1.5)) * packet * (rowH * 0.34);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = `rgba(255, 255, 255, 0.58)`;
      ctx.lineWidth = 0.9;
      ctx.stroke();
    }
  });

  return <canvas ref={ref} style={{ width: "100%", height: "84px", display: "block" }} aria-hidden="true" />;
}

/**
 * 2D. 12x6 Device × Telemetry Residual Matrix with 60fps Sweeping Radar Scanner
 */
export function ResidualRadarMatrixCanvas({
  cells,
  paused,
  reduced,
}: {
  cells: PatrolAlgorithmArenaSnapshot["machineLearning"]["cells"];
  paused: boolean;
  reduced: boolean;
}) {
  const ref = useHiDpiCanvas(reduced, paused, (ctx, w, h, t) => {
    const cols = 11;
    const rows = 6;
    const gap = 2;
    const cw = (w - gap * (cols - 1)) / cols;
    const ch = (h - gap * (rows - 1)) / rows;
    const radarCol = ((t * 3.6) % (cols + 2)) - 1;

    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const cell = cells[r * cols + c];
        const st = cell?.state ?? "standby";
        const dist = Math.abs(c - radarCol);
        const radarBoost = Math.max(0, 1 - dist / 1.8);
        const pulse = 0.68 + 0.24 * Math.sin(t * 3.2 + c * 0.6 + r * 0.8) + radarBoost * 0.32;
        const a = Math.min(1, pulse);

        let fill = `rgba(49, 21, 52, ${(0.75 + radarBoost * 0.25).toFixed(3)})`;
        if (st === "normal") {
          fill = `rgba(45, 212, 191, ${(0.62 * a + radarBoost * 0.35).toFixed(3)})`;
        } else if (st === "outlier") {
          fill = `rgba(244, 63, 94, ${(0.74 * a + radarBoost * 0.26).toFixed(3)})`;
        } else if (st === "drift") {
          fill = `rgba(217, 70, 143, ${(0.55 * a + radarBoost * 0.3).toFixed(3)})`;
        }

        const x = c * (cw + gap);
        const y = r * (ch + gap);
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.roundRect(x, y, Math.max(2, cw), Math.max(2, ch), 1.6);
        ctx.fill();

        if (radarBoost > 0.45 && (st === "outlier" || st === "normal")) {
          ctx.strokeStyle = st === "outlier" ? "rgba(255, 228, 230, 0.75)" : "rgba(204, 251, 241, 0.75)";
          ctx.lineWidth = 0.75;
          ctx.stroke();
        }
      }
    }
  });

  return <canvas ref={ref} style={{ width: "100%", height: "84px", display: "block" }} aria-hidden="true" />;
}

/**
 * 3B. Safe-RL / MPC Horizon Rollout Fan with Guardrail Clamp Walls & Deflection Sparks
 */
export function SafeRlRolloutCanvas({
  branchPhase,
  paused,
  reduced,
}: {
  branchPhase: PatrolAlgorithmArenaSnapshot["reinforcement"]["branchPhase"];
  paused: boolean;
  reduced: boolean;
}) {
  const ref = useHiDpiCanvas(reduced, paused, (ctx, w, h, t) => {
    const topWall = 9;
    const botWall = h - 9;
    const startX = 9;
    const startY = h * 0.34;
    const endX = w - 8;
    const targetY = h * 0.36;

    // Upper & lower ±1.0℃ Guardrail Safety Walls
    ctx.save();
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = "rgba(251, 113, 133, 0.36)";
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(4, topWall);
    ctx.lineTo(w - 4, topWall);
    ctx.moveTo(4, botWall);
    ctx.lineTo(w - 4, botWall);
    ctx.stroke();
    ctx.restore();

    const trajectories = [
      { midY: topWall + 1.5, rgb: "251, 113, 133", clamped: true, width: 1.2 }, // hits upper guardrail & clamps!
      { midY: h * 0.25, rgb: "56, 189, 248", clamped: false, width: 1.2 },
      { midY: h * 0.44, rgb: "52, 211, 153", clamped: false, width: 1.85 }, // optimal safe policy!
      { midY: h * 0.64, rgb: "251, 191, 36", clamped: false, width: 1.2 },
      { midY: botWall - 3, rgb: "167, 139, 250", clamped: false, width: 1.15 },
    ];

    ctx.save();
    ctx.globalCompositeOperation = "lighter";

    trajectories.forEach((tr, idx) => {
      const wobble = Math.sin(t * 2.2 + idx * 1.1) * 2.2;
      const my = Math.max(topWall + 1, Math.min(botWall - 1, tr.midY + (tr.clamped ? 0 : wobble)));
      const c1x = startX + (endX - startX) * 0.32;
      const c2x = startX + (endX - startX) * 0.68;

      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.bezierCurveTo(c1x, my, c2x, my, endX, targetY);
      ctx.strokeStyle = `rgba(${tr.rgb}, ${tr.width > 1.5 ? 0.85 : 0.44})`;
      ctx.lineWidth = tr.width;
      ctx.stroke();

      // Traveling rollout state-action particle
      const u = (t * (0.52 + idx * 0.08) + idx * 0.21) % 1;
      const iu = 1 - u;
      const px = iu * iu * iu * startX + 3 * iu * iu * u * c1x + 3 * iu * u * u * c2x + u * u * u * endX;
      const py = iu * iu * iu * startY + 3 * iu * iu * u * my + 3 * iu * u * u * my + u * u * u * targetY;

      ctx.fillStyle = tr.clamped && branchPhase === "clip" ? "#ffe4e6" : `rgb(${tr.rgb})`;
      ctx.beginPath();
      ctx.arc(px, py, tr.width > 1.5 ? 2.3 : 1.6, 0, Math.PI * 2);
      ctx.fill();

      // Clamp deflection flash when exploratory branch touches safety wall
      if (tr.clamped && Math.abs(u - 0.48) < 0.12) {
        ctx.strokeStyle = "rgba(251, 113, 133, 0.85)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(px, topWall + 2, 4.5, 0, Math.PI);
        ctx.stroke();
      }
    });
    ctx.restore();

    // Live root state node & converged target node
    for (const [nx, ny, col] of [
      [startX, startY, "#7dd3fc"],
      [endX, targetY, "#34d399"],
    ] as const) {
      ctx.fillStyle = "#061325";
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(nx, ny, 2.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  });

  return <canvas ref={ref} style={{ width: "100%", height: "64px", display: "block" }} aria-hidden="true" />;
}

/**
 * 3D. COP × PLR Thermodynamic Phase-Space Scatter Ridge + 34-Bar Energy Density Spectrum
 */
export function PhaseRidgeSpectrumCanvas({
  bars,
  findingCount,
  deviceCount,
  paused,
  reduced,
}: {
  bars: readonly number[];
  findingCount: number;
  deviceCount: number;
  paused: boolean;
  reduced: boolean;
}) {
  const ref = useHiDpiCanvas(reduced, paused, (ctx, w, h, t) => {
    const n = bars.length || 34;
    const colW = w / n;
    const barW = Math.max(1.4, colW - 1);

    // Lower Twin-Peak Crimson-to-Gold Energy Density Histogram
    for (let i = 0; i < n; i += 1) {
      const base = bars[i] ?? 0.35;
      const wave = Math.sin(t * 4.2 + i * 0.45) * 0.06;
      const bh = Math.max(3, Math.min(h * 0.72, (base + wave) * h * 0.68));
      const x = i * colW;
      const y = h - bh;

      const grad = ctx.createLinearGradient(x, y, x, h);
      grad.addColorStop(0, "#fef08a");
      grad.addColorStop(0.26, "#fbbf24");
      grad.addColorStop(0.68, "#e11d48");
      grad.addColorStop(1, "rgba(136, 19, 55, 0.25)");
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, barW, bh);
    }

    // Upper Optimal COP Efficiency Ridge Curve + Orbiting Live Device Operating Points
    const ridgeY = (xFrac: number) => h * 0.44 - Math.sin(xFrac * Math.PI * 0.92) * (h * 0.28);

    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.beginPath();
    for (let x = 2; x <= w - 2; x += 3) {
      const yf = ridgeY(x / w);
      if (x === 2) ctx.moveTo(x, yf);
      else ctx.lineTo(x, yf);
    }
    ctx.strokeStyle = "rgba(56, 189, 248, 0.62)";
    ctx.lineWidth = 1.25;
    ctx.stroke();

    const dots = Math.min(10, Math.max(5, deviceCount || 7));
    for (let d = 0; d < dots; d += 1) {
      const xf = 0.1 + (d / (dots - 1)) * 0.8 + Math.sin(t * 1.8 + d * 1.7) * 0.025;
      const px = xf * w;
      const optY = ridgeY(xf);
      const isOutlier = d < Math.min(3, findingCount);
      const py = isOutlier
        ? optY + 9 + Math.sin(t * 3.4 + d) * 2.5
        : optY + Math.cos(t * 2.6 + d * 1.3) * 2.2;

      if (isOutlier) {
        // Residual drop-line from optimal COP curve to drifting equipment point
        ctx.strokeStyle = "rgba(251, 113, 133, 0.55)";
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(px, optY);
        ctx.lineTo(px, py);
        ctx.stroke();
      }

      ctx.fillStyle = isOutlier ? "#fb7185" : "#34d399";
      ctx.beginPath();
      ctx.arc(px, py, isOutlier ? 2.4 : 1.9, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  });

  return <canvas ref={ref} style={{ width: "100%", height: "54px", display: "block" }} aria-hidden="true" />;
}
