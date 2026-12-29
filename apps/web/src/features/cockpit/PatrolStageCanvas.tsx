import { useEffect, useRef } from "react";

interface Meteor {
  sx: number; // normalized [0.03 .. 0.97]
  sy: number; // normalized [0.07 .. 0.72]
  txOffset: number; // offset around portal center [-0.08 .. 0.08]
  bend: number; // lateral curve [-0.14 .. 0.14]
  t: number; // progress [-0.25 .. 1.18]
  speed: number; // units per second
  tail: number; // tail length [0.24 .. 0.42]
  rgb: readonly [number, number, number];
  upward: boolean;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  rgb: readonly [number, number, number];
}

const PALETTE: ReadonlyArray<readonly [number, number, number]> = [
  [125, 211, 252], // ice cyan
  [56, 189, 248],  // sky cyan
  [251, 191, 36],  // warm gold
  [251, 113, 133], // rose coral
  [52, 211, 153],  // mint emerald
  [167, 139, 250], // soft violet
];

function cubicPoint(
  p0x: number,
  p0y: number,
  p1x: number,
  p1y: number,
  p2x: number,
  p2y: number,
  p3x: number,
  p3y: number,
  t: number,
): [number, number] {
  const u = 1 - t;
  const tt = t * t;
  const uu = u * u;
  const uuu = uu * u;
  const ttt = tt * t;
  return [
    uuu * p0x + 3 * uu * t * p1x + 3 * u * tt * p2x + ttt * p3x,
    uuu * p0y + 3 * uu * t * p1y + 3 * u * tt * p2y + ttt * p3y,
  ];
}

function easeMeteor(raw: number): number {
  const c = Math.max(0, Math.min(1, raw));
  // Smooth acceleration along curved gravity well without robotic constant velocity
  return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
}

function makeMeteor(index: number, seedOffset = 0): Meteor {
  const lane = (index + seedOffset) % 16;
  const sx = 0.04 + (lane / 15) * 0.92 + (Math.sin(index * 19.7) * 0.022);
  const rowBand = (index * 3 + seedOffset) % 5;
  const flareLift = Math.pow(Math.abs(sx - 0.5) * 2, 2) * 0.08;
  const sy = Math.max(0.06, 0.11 + rowBand * 0.135 - flareLift);
  const rgb = PALETTE[(index + seedOffset) % PALETTE.length] ?? [56, 189, 248];
  return {
    sx: Math.max(0.03, Math.min(0.97, sx)),
    sy,
    txOffset: ((lane - 7.5) / 7.5) * 0.085,
    bend: (0.5 - sx) * 0.16,
    t: -((index * 0.13) % 0.95),
    speed: 0.44 + ((index * 7) % 9) * 0.038,
    tail: 0.28 + ((index * 5) % 6) * 0.028,
    rgb,
    upward: index % 5 === 2,
  };
}

export function PatrolStageCanvas({
  paused,
  reduced,
  spotlightVisible,
  spotlightMode,
  lockedCoords = [],
}: {
  paused: boolean;
  reduced: boolean;
  spotlightVisible: boolean;
  spotlightMode: "intercept" | "diagnose" | "patch" | "pass";
  lockedCoords?: ReadonlyArray<{ nx: number; ny: number; nw: number; nh: number; tone: "cyan" | "amber" | "coral" | "emerald" | "violet" }>;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef({
    paused,
    spotlightVisible,
    spotlightMode,
    lockedCoords,
  });

  useEffect(() => {
    stateRef.current = { paused, spotlightVisible, spotlightMode, lockedCoords };
  }, [paused, spotlightVisible, spotlightMode, lockedCoords]);

  useEffect(() => {
    if (reduced) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = 604;
    let height = 256;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 10 && rect.height > 10) {
        width = rect.width;
        height = rect.height;
        dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }
    };
    resize();

    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    ro?.observe(canvas);

    const meteors: Meteor[] = Array.from({ length: 18 }, (_, i) => makeMeteor(i));
    const sparks: Spark[] = [];
    let cycleSeed = 1;
    let spotMix = stateRef.current.spotlightVisible ? 1 : 0;
    let clock = 0;
    let lastTs = performance.now();
    let rafId = 0;

    const spawnSpark = (x: number, y: number, rgb: readonly [number, number, number], vyBias = -14) => {
      if (sparks.length > 64) return;
      sparks.push({
        x,
        y,
        vx: (Math.random() - 0.5) * 26,
        vy: vyBias + (Math.random() - 0.5) * 18,
        life: 0,
        maxLife: 0.55 + Math.random() * 0.65,
        size: 1 + Math.random() * 1.8,
        rgb,
      });
    };

    const drawMeteor = (m: Meteor, visAlpha: number) => {
      if (m.t <= 0 || m.t - m.tail >= 1 || visAlpha <= 0.01) return;

      const portalX = width * (0.5 + m.txOffset);
      const portalY = height - 22;
      const wallX = width * m.sx;
      const wallY = height * m.sy;

      const p0x = m.upward ? portalX : wallX;
      const p0y = m.upward ? portalY : wallY;
      const p3x = m.upward ? wallX : portalX;
      const p3y = m.upward ? wallY : portalY;

      // Natural sweeping arc matching reference video's curved radial beams
      const p1x = p0x + (p3x - p0x) * 0.22 + width * m.bend * 0.45;
      const p1y = p0y + (p3y - p0y) * 0.46;
      const p2x = p0x + (p3x - p0x) * 0.64 + width * m.bend * 0.2;
      const p2y = p0y + (p3y - p0y) * 0.84;

      const rawHead = Math.min(1, m.t);
      const rawTail = Math.max(0, m.t - m.tail);
      if (rawHead - rawTail < 0.012) return;

      // Smooth fade-in at launch and smooth absorption into portal
      const birthFade = Math.min(1, m.t / 0.12);
      const endFade = Math.min(1, Math.max(0, (1.14 - m.t) / 0.22));
      const env = birthFade * endFade * visAlpha;
      if (env <= 0.01) return;

      const [r, g, b] = m.rgb;
      const steps = 28;
      let prev = cubicPoint(p0x, p0y, p1x, p1y, p2x, p2y, p3x, p3y, easeMeteor(rawTail));

      ctx.lineCap = "round";
      for (let i = 1; i <= steps; i += 1) {
        const frac = i / steps;
        const u = easeMeteor(rawTail + (rawHead - rawTail) * frac);
        const cur = cubicPoint(p0x, p0y, p1x, p1y, p2x, p2y, p3x, p3y, u);
        const taper = frac * frac;

        // 1) Wide atmospheric bloom
        ctx.beginPath();
        ctx.moveTo(prev[0], prev[1]);
        ctx.lineTo(cur[0], cur[1]);
        ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${(0.11 * taper * env).toFixed(4)})`;
        ctx.lineWidth = 8.5 * frac;
        ctx.stroke();

        // 2) Saturated plasma core
        ctx.beginPath();
        ctx.moveTo(prev[0], prev[1]);
        ctx.lineTo(cur[0], cur[1]);
        ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${(0.68 * Math.pow(frac, 1.65) * env).toFixed(4)})`;
        ctx.lineWidth = 0.6 + 2.4 * frac;
        ctx.stroke();

        // 3) Hot white inner spine near the head
        if (frac > 0.58) {
          const hot = (frac - 0.58) / 0.42;
          ctx.beginPath();
          ctx.moveTo(prev[0], prev[1]);
          ctx.lineTo(cur[0], cur[1]);
          ctx.strokeStyle = `rgba(255, 255, 255, ${(0.86 * hot * hot * env).toFixed(4)})`;
          ctx.lineWidth = 0.5 + 1.25 * hot;
          ctx.stroke();
        }

        prev = cur;
      }

      // 4) Luminous Comet Head Halo + Pinpoint White Star Core
      if (m.t <= 1.02) {
        const [hx, hy] = prev;
        const haloR = 13;
        const grad = ctx.createRadialGradient(hx, hy, 0, hx, hy, haloR);
        grad.addColorStop(0, `rgba(255, 255, 255, ${(0.96 * env).toFixed(3)})`);
        grad.addColorStop(0.2, `rgba(255, 255, 255, ${(0.75 * env).toFixed(3)})`);
        grad.addColorStop(0.45, `rgba(${r}, ${g}, ${b}, ${(0.45 * env).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(hx, hy, haloR, 0, Math.PI * 2);
        ctx.fill();

        if (Math.random() < 0.22) {
          spawnSpark(hx, hy, m.rgb, -6);
        }
      }
    };

    const drawSpotlightVortex = (mix: number, mode: "intercept" | "diagnose" | "patch" | "pass", time: number) => {
      if (mix <= 0.015) return;
      const toneRgb: readonly [number, number, number] =
        mode === "intercept"
          ? [251, 113, 133]
          : mode === "diagnose"
            ? [129, 140, 248]
            : mode === "patch"
              ? [251, 191, 36]
              : [52, 211, 153];
      const [r, g, b] = toneRgb;

      const startY = 172;
      const endX = width * 0.492;
      const endY = height - 25;

      // Swirling S-curve multi-filament energy ribbon matching frame_09_9.4s.jpg
      const strands = 13;
      for (let i = 0; i < strands; i += 1) {
        const norm = (i / (strands - 1)) * 2 - 1; // [-1 .. 1]
        const wave = Math.sin(time * 2.6 + i * 0.55) * 6;
        const sx = width * 0.51 + norm * 32;
        const c1x = width * 0.565 + norm * 18 + wave;
        const c1y = startY + (endY - startY) * 0.38;
        const c2x = width * 0.548 - norm * 10 - wave * 0.6;
        const c2y = startY + (endY - startY) * 0.78;
        const tx = endX + norm * 6;

        const centerWeight = 1 - Math.abs(norm) * 0.72;
        const grad = ctx.createLinearGradient(sx, startY, tx, endY);
        grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${(0.06 * mix).toFixed(3)})`);
        grad.addColorStop(0.45, `rgba(${r}, ${g}, ${b}, ${(0.42 * centerWeight * mix).toFixed(3)})`);
        grad.addColorStop(0.86, `rgba(255, 240, 235, ${(0.62 * centerWeight * mix).toFixed(3)})`);
        grad.addColorStop(1, `rgba(255, 255, 255, ${(0.85 * centerWeight * mix).toFixed(3)})`);

        ctx.beginPath();
        ctx.moveTo(sx, startY);
        ctx.bezierCurveTo(c1x, c1y, c2x, c2y, tx, endY);
        ctx.strokeStyle = grad;
        ctx.lineWidth = 0.9 + centerWeight * 1.6;
        ctx.stroke();

        // Traveling pulse bead down each filament
        const pulseT = (time * 0.85 + i * 0.14) % 1;
        const [px, py] = cubicPoint(sx, startY, c1x, c1y, c2x, c2y, tx, endY, pulseT);
        ctx.fillStyle = `rgba(255, 255, 255, ${(0.55 * pulseT * mix).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(px, py, 1.35, 0, Math.PI * 2);
        ctx.fill();
      }

      // Convergence flare on top edge of bottom capsule pill
      const flare = ctx.createRadialGradient(endX, endY, 0, endX, endY, 28);
      flare.addColorStop(0, `rgba(255, 255, 255, ${(0.85 * mix).toFixed(3)})`);
      flare.addColorStop(0.35, `rgba(${r}, ${g}, ${b}, ${(0.48 * mix).toFixed(3)})`);
      flare.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
      ctx.fillStyle = flare;
      ctx.beginPath();
      ctx.arc(endX, endY, 28, 0, Math.PI * 2);
      ctx.fill();
    };

    const renderFrame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const { paused: isPaused, spotlightVisible: spotVis, spotlightMode: spotMd, lockedCoords: locks } = stateRef.current;
      if (!isPaused) {
        clock += dt;
        const targetMix = spotVis ? 1 : 0;
        spotMix += (targetMix - spotMix) * (1 - Math.exp(-dt * 6.5));
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      ctx.globalCompositeOperation = "lighter";

      // Ambient portal floor caustic glow
      const floorX = width * 0.5;
      const floorY = height - 18;
      const floorGlow = ctx.createRadialGradient(floorX, floorY, 4, floorX, floorY, width * 0.36);
      if (spotMix > 0.45 && spotMd === "intercept") {
        floorGlow.addColorStop(0, "rgba(251, 113, 133, 0.24)");
        floorGlow.addColorStop(0.45, "rgba(244, 63, 94, 0.07)");
      } else {
        floorGlow.addColorStop(0, "rgba(56, 189, 248, 0.24)");
        floorGlow.addColorStop(0.45, "rgba(14, 165, 233, 0.07)");
      }
      floorGlow.addColorStop(1, "rgba(4, 9, 18, 0)");
      ctx.fillStyle = floorGlow;
      ctx.fillRect(0, height * 0.45, width, height * 0.55);

      // Subtle persistent curved fiber guide rails
      for (let g = 0; g < 12; g += 1) {
        const gx = width * (0.06 + (g / 11) * 0.88);
        const gy = height * (0.28 - Math.pow(Math.abs(g / 11 - 0.5) * 2, 2) * 0.08);
        const tx = width * (0.5 + ((g - 5.5) / 5.5) * 0.08);
        const ty = height - 22;
        ctx.beginPath();
        ctx.moveTo(gx, gy);
        ctx.quadraticCurveTo(gx * 0.45 + tx * 0.55, gy + (ty - gy) * 0.72, tx, ty);
        ctx.strokeStyle = `rgba(125, 211, 252, ${(0.045 * (1 - spotMix * 0.5)).toFixed(4)})`;
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }

      // Draw 60fps AI Patrol Target Lock Reticles + Internal Card Laser Scan Sweep on Locked Curved Monitors
      const lockVis = 1 - spotMix * 0.85;
      if (lockVis > 0.04 && locks.length > 0) {
        const pulse = 0.72 + 0.28 * Math.sin(clock * 5.4);
        const sweepFrac = (clock * 0.95) % 1;
        for (let l = 0; l < locks.length; l += 1) {
          const lk = locks[l]!;
          const cx = lk.nx * width;
          const cy = lk.ny * height;
          const hw = lk.nw * width * 0.52;
          const hh = lk.nh * height * 0.52;
          const rgb =
            lk.tone === "coral"
              ? "251, 113, 133"
              : lk.tone === "amber"
                ? "251, 191, 36"
                : lk.tone === "emerald"
                  ? "52, 211, 153"
                  : "56, 189, 248";

          // Vertical laser scanline sweeping inside the locked card
          const scanY = cy - hh + sweepFrac * (hh * 2);
          ctx.strokeStyle = `rgba(${rgb}, ${(0.58 * lockVis * pulse).toFixed(3)})`;
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.moveTo(cx - hw + 2, scanY);
          ctx.lineTo(cx + hw - 2, scanY);
          ctx.stroke();

          // Glowing corner lock brackets [ ⌜ ⌝ ⌞ ⌟ ]
          const arm = Math.min(7, hw * 0.34);
          ctx.strokeStyle = `rgba(255, 255, 255, ${(0.88 * lockVis * pulse).toFixed(3)})`;
          ctx.lineWidth = 1.35;
          ctx.beginPath();
          // Top-left
          ctx.moveTo(cx - hw, cy - hh + arm);
          ctx.lineTo(cx - hw, cy - hh);
          ctx.lineTo(cx - hw + arm, cy - hh);
          // Top-right
          ctx.moveTo(cx + hw - arm, cy - hh);
          ctx.lineTo(cx + hw, cy - hh);
          ctx.lineTo(cx + hw, cy - hh + arm);
          // Bottom-left
          ctx.moveTo(cx - hw, cy + hh - arm);
          ctx.lineTo(cx - hw, cy + hh);
          ctx.lineTo(cx - hw + arm, cy + hh);
          // Bottom-right
          ctx.moveTo(cx + hw - arm, cy + hh);
          ctx.lineTo(cx + hw, cy + hh);
          ctx.lineTo(cx + hw, cy + hh - arm);
          ctx.stroke();
        }
      }

      // Advance & render silky 60fps curved meteors
      const meteorVis = 1 - spotMix * 0.82;
      for (let i = 0; i < meteors.length; i += 1) {
        const m = meteors[i];
        if (!m) continue;
        if (!isPaused) {
          m.t += m.speed * dt;
          if (m.t - m.tail > 1.06) {
            cycleSeed += 1;
            meteors[i] = makeMeteor(i, cycleSeed);
            meteors[i]!.t = -0.04 - Math.random() * 0.32;
          }
        }
        drawMeteor(meteors[i]!, meteorVis);
      }

      // Spotlight swirling plasma vortex (frame_09 / 10 / 11)
      drawSpotlightVortex(spotMix, spotMd, clock);

      // Floating micro-sparks & bokeh particles
      for (let i = sparks.length - 1; i >= 0; i -= 1) {
        const sp = sparks[i];
        if (!sp) continue;
        if (!isPaused) {
          sp.life += dt;
          sp.x += sp.vx * dt;
          sp.y += sp.vy * dt;
        }
        if (sp.life >= sp.maxLife) {
          sparks.splice(i, 1);
          continue;
        }
        const a = Math.sin((sp.life / sp.maxLife) * Math.PI) * 0.65;
        ctx.fillStyle = `rgba(${sp.rgb[0]}, ${sp.rgb[1]}, ${sp.rgb[2]}, ${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.size, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
      rafId = window.requestAnimationFrame(renderFrame);
    };

    rafId = window.requestAnimationFrame(renderFrame);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro?.disconnect();
    };
  }, [reduced]);

  return <canvas ref={canvasRef} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none", zIndex: 2 }} aria-hidden="true" />;
}

/**
 * 60/120fps Golden 3D Wireframe Rings & Particle Compression Funnel Canvas
 * (1:1 replication of Row 3 Col 3 in reference recording).
 */
export function PatrolFunnelCanvas({
  paused,
  reduced,
}: {
  paused: boolean;
  reduced: boolean;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const pausedRef = useRef(paused);
  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    if (reduced) return;
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let w = 150;
    let h = 58;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      const r = canvas.getBoundingClientRect();
      if (r.width > 8 && r.height > 8) {
        w = r.width;
        h = r.height;
        dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
    };
    resize();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    ro?.observe(canvas);

    const particles = Array.from({ length: 44 }, (_, i) => ({
      u: (i / 44) % 1,
      lane: ((i * 7) % 19) / 9 - 1, // [-1 .. 1]
      speed: 0.34 + ((i * 5) % 7) * 0.045,
      warm: i % 3 !== 0,
    }));

    let time = 0;
    let last = performance.now();
    let raf = 0;

    const frame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      if (!pausedRef.current) time += dt;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = "lighter";

      const cy = h * 0.5;
      const neckX = w * 0.56;

      // Output compressed golden-lime laser core on the right
      const beamGrad = ctx.createLinearGradient(neckX, cy, w * 0.96, cy);
      beamGrad.addColorStop(0, "rgba(253, 224, 71, 0.72)");
      beamGrad.addColorStop(0.5, "rgba(163, 230, 53, 0.42)");
      beamGrad.addColorStop(1, "rgba(52, 211, 153, 0.06)");
      ctx.strokeStyle = beamGrad;
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(neckX, cy);
      ctx.lineTo(w * 0.96, cy);
      ctx.stroke();

      ctx.strokeStyle = "rgba(255, 255, 255, 0.78)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(neckX, cy);
      ctx.lineTo(w * 0.95, cy);
      ctx.stroke();

      // 3 Concentric 3D Gyroscopic Golden Wireframe Rings with axial precession
      const rings = [
        { x: w * 0.40, rx: 6.2, ry: h * 0.39, a: 0.44, tilt: Math.sin(time * 1.7) * 0.22 },
        { x: w * 0.48, rx: 4.6, ry: h * 0.26, a: 0.60, tilt: -Math.cos(time * 2.1) * 0.26 },
        { x: neckX, rx: 3.2, ry: h * 0.13, a: 0.88, tilt: Math.sin(time * 2.8) * 0.18 },
      ];
      for (let i = 0; i < rings.length; i += 1) {
        const rg = rings[i]!;
        const breathe = 1 + Math.sin(time * 2.8 + i) * 0.07;
        ctx.strokeStyle = `rgba(251, 191, 36, ${rg.a})`;
        ctx.lineWidth = 1.15;
        ctx.beginPath();
        ctx.ellipse(rg.x, cy, rg.rx, rg.ry * breathe, rg.tilt, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Streaming particles converging smoothly through the 3 rings into the laser core
      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i]!;
        if (!pausedRef.current) {
          p.u = (p.u + p.speed * dt) % 1;
        }
        const x = w * (0.04 + p.u * 0.9);
        const squeeze = p.u < 0.56
          ? Math.pow(1 - p.u / 0.56, 1.45)
          : 0.05;
        const y = cy + p.lane * (h * 0.4) * squeeze + Math.sin(time * 3 + i) * 0.8 * squeeze;
        const alpha = Math.sin(p.u * Math.PI) * 0.85;
        ctx.strokeStyle = p.warm
          ? `rgba(251, 191, 36, ${alpha.toFixed(3)})`
          : `rgba(125, 211, 252, ${(alpha * 0.8).toFixed(3)})`;
        ctx.lineWidth = p.u > 0.54 ? 1.5 : 1.15;
        ctx.beginPath();
        ctx.moveTo(Math.max(2, x - (p.u > 0.54 ? 9 : 5)), y);
        ctx.lineTo(x, y);
        ctx.stroke();
      }

      ctx.restore();
      raf = window.requestAnimationFrame(frame);
    };

    raf = window.requestAnimationFrame(frame);
    return () => {
      window.cancelAnimationFrame(raf);
      ro?.disconnect();
    };
  }, [reduced]);

  return <canvas ref={ref} style={{ width: "100%", height: "54px", display: "block" }} aria-hidden="true" />;
}
