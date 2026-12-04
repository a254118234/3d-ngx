"use client";

/**
 * AnimationLayer — the canvas layer that draws the 46 animation types.
 *
 * WHAT AN ANIMATION IS HERE (measured; see behavior/FACTS.md §C6 + §E4):
 *   The 工艺 library's 46 「动画组件」 buttons are a TYPE PICKER — T3 measured
 *   all 46: each is a static lucide icon, with no `<animate>` and no CSS
 *   animation. The animation itself is an **effect object** the user drags out
 *   as a rectangle; it is stored in `effects[]` and covers exactly that
 *   rectangle. The manufacturer's guide is explicit that an animation covers a
 *   part of the machine instead of replacing it — which is why every group
 *   below is clipped to its own region and is transparent by default.
 *
 * HOW IT IS DRAWN: procedurally, with CSS keyframes injected once by this
 * component, so all 46 stay crisp at any zoom and every stored parameter has a
 * visible effect:
 *
 *   speed                       → `animation-duration` (base 1.6 s ÷ speed)
 *   color / opacity             → stroke + fill + group opacity
 *   density                     → particle / lane / blade / ring / dot count
 *   amplitude                   → travel distance in canvas units
 *   liquidLevel (0–100)         → resting fill height (level & liquidBody)
 *   effectDirection (up/down)   → rise vs drain, and the arrow travel vector
 *   loop:false                  → plays once and holds the final frame
 *   rotation / hue / brightness → group rotate + CSS filter
 *   shapePoints                 → clip polygon (unit square by default)
 *   removeTranslucentBackground → opaque backdrop plate + no alpha fade
 *                                 (the touch-panel GIF workaround)
 *
 * `time` freezes every animation at an absolute second. That is what a
 * frame-by-frame GIF / 序列帧 exporter needs, and it is what makes the
 * "all 46 render" check deterministic instead of a race with the clock.
 *
 * Geometry note: effect coordinates are canvas units, and the layer renders as
 * a child of `svg.diagram` (viewBox 0 0 1400 820). Every group therefore starts
 * with `transform="translate(x y)"` and draws in LOCAL coordinates (0…w, 0…h);
 * elements that spin/flicker/hinge use `transform-box: fill-box` so their
 * rotation centre is their own box rather than the outer viewBox.
 */

import { useId, useMemo, type CSSProperties, type ReactElement, type ReactNode } from "react";

import {
  SGUE_ANIMATIONS,
  SGUE_ANIMATION_BASE_SECONDS,
  normalizeAnimationEffect,
  type SgueAnimationEffectInput,
  type SgueAnimationParams,
} from "@idt/hmi-core/animations";
import type { SgueAnimationObject, SgueObject } from "@idt/hmi-core/model";
import { useStudio } from "./StudioContext";

/* ------------------------------------------------------------- utilities */

/** `#rrggbb` / `#rgb` → `rgba(...)`; anything else is returned untouched. */
function withAlpha(color: string, alpha: number): string {
  const hex = color.trim();
  const a = Math.max(0, Math.min(1, alpha));
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(hex);
  if (short) {
    /* 正则三个捕获组在 if(short) 之后必然存在 */
    const [r, g, b] = [short[1]!, short[2]!, short[3]!].map((c) => parseInt(c + c, 16));
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  }
  const long = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (long) {
    const [r, g, b] = [long[1]!, long[2]!, long[3]!].map((c) => parseInt(c, 16));
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  }
  return hex;
}

/** Ids used inside `url(#…)` must survive React's `useId` colons. */
function safeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, "");
}

/**
 * CSS custom properties are how one keyframe serves 46 differently-tuned
 * effects; React's `CSSProperties` has no index signature for them, so they go
 * through this one cast instead of being sprinkled around.
 */
type CssVars = Record<`--${string}`, string | number>;
function vars(input: CssVars): CSSProperties {
  return input as CSSProperties;
}

/**
 * Round to 3 decimals for the DOM. A dragged rectangle can carry float noise
 * (the live app's own JSON had `y: 600.0000610351562`); emitting 17 digits into
 * `transform`/`width` is harmless but makes the markup and any later frame
 * comparison noisy.
 */
function px(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/** Per-element animation timing, ready to spread into a `style` object. */
interface Timing {
  name: string;
  duration: number;
  delay: number;
  paused: boolean;
  reverse: boolean;
  loop: boolean;
  timing?: string;
  origin?: string;
  extra?: CSSProperties;
}

function timingStyle(t: Timing): CSSProperties {
  return {
    animationName: t.name,
    animationDuration: `${t.duration.toFixed(3)}s`,
    animationDelay: `${t.delay.toFixed(3)}s`,
    animationTimingFunction: t.timing ?? "linear",
    animationIterationCount: t.loop ? "infinite" : "1",
    animationFillMode: t.loop ? "none" : "forwards",
    animationPlayState: t.paused ? "paused" : "running",
    animationDirection: t.reverse ? "reverse" : "normal",
    transformBox: "fill-box",
    transformOrigin: t.origin ?? "50% 50%",
    ...t.extra,
  };
}

/** Child `i` of `count` starts `i / count` of a loop in, then time-shifts. */
function stagger(t: Timing, i: number, count: number, time: number | null): Timing {
  const offset = count > 0 ? (i / count) * t.duration : 0;
  return { ...t, delay: t.delay - offset - (time ?? 0) };
}

export const ANIMATION_KEYFRAMES = `
@keyframes sgue-anim-rise {
  0%   { transform: translate(0px, 0px); opacity: 0; }
  12%  { opacity: var(--sgue-particle-opacity, 0.9); }
  25%  { transform: translate(calc(var(--sgue-amp, 4px) * 0.5), calc(var(--sgue-travel, 100px) * -0.25)); }
  50%  { transform: translate(0px, calc(var(--sgue-travel, 100px) * -0.5)); }
  75%  { transform: translate(calc(var(--sgue-amp, 4px) * -0.5), calc(var(--sgue-travel, 100px) * -0.75)); }
  100% { transform: translate(0px, calc(var(--sgue-travel, 100px) * -1)); opacity: 0; }
}
@keyframes sgue-anim-fall {
  0%   { transform: translate(0px, calc(var(--sgue-travel, 100px) * -1)); opacity: 0; }
  10%  { opacity: var(--sgue-particle-opacity, 0.9); }
  35%  { transform: translate(calc(var(--sgue-amp, 4px) * 0.35), calc(var(--sgue-travel, 100px) * -0.62)); }
  70%  { transform: translate(calc(var(--sgue-amp, 4px) * -0.35), calc(var(--sgue-travel, 100px) * -0.3)); }
  100% { transform: translate(0px, 0px); opacity: 0.15; }
}
@keyframes sgue-anim-travel {
  0%   { transform: translate(calc(var(--sgue-tx, 0px) * -1), calc(var(--sgue-ty, 0px) * -1)); opacity: 0; }
  18%  { opacity: 1; }
  82%  { opacity: 1; }
  100% { transform: translate(0px, 0px); opacity: 0; }
}
@keyframes sgue-anim-spin { 100% { transform: rotate(360deg); } }
@keyframes sgue-anim-spin-rev { 100% { transform: rotate(-360deg); } }
@keyframes sgue-anim-dash { 100% { stroke-dashoffset: calc(var(--sgue-dash, 24px) * -2); } }
@keyframes sgue-anim-slide-x {
  0%   { transform: translateX(calc(var(--sgue-travel, 100px) * -1)); opacity: 0; }
  15%  { opacity: 1; }
  85%  { opacity: 1; }
  100% { transform: translateX(0px); opacity: 0; }
}
@keyframes sgue-anim-surface {
  0%, 100% { transform: translateY(calc(var(--sgue-amp, 4px) * -0.5)); }
  50%      { transform: translateY(calc(var(--sgue-amp, 4px) * 0.5)); }
}
@keyframes sgue-anim-drain {
  0%, 100% { transform: translateY(0px); }
  55%      { transform: translateY(var(--sgue-drain, 100px)); }
}
@keyframes sgue-anim-ring {
  0%   { transform: scale(0.18); opacity: 0.85; }
  70%  { opacity: 0.28; }
  100% { transform: scale(1); opacity: 0; }
}
@keyframes sgue-anim-breathe {
  0%, 100% { transform: scale(1); opacity: 0.55; }
  50%      { transform: scale(var(--sgue-breathe, 1.12)); opacity: 1; }
}
@keyframes sgue-anim-haze {
  0%, 100% { opacity: 0.16; }
  50%      { opacity: 0.5; }
}
@keyframes sgue-anim-hue { 100% { filter: hue-rotate(360deg); } }
@keyframes sgue-anim-flicker {
  0%, 100% { transform: scaleY(1) translateY(0px); }
  40%      { transform: scaleY(1.16) translateY(-2px); }
  70%      { transform: scaleY(0.94) translateY(1px); }
}
@keyframes sgue-anim-leaf {
  0%, 100% { transform: rotate(calc(var(--sgue-open, 24deg) * -1)); }
  50%      { transform: rotate(var(--sgue-open, 24deg)); }
}
@keyframes sgue-anim-press {
  0%, 100% { transform: translateX(0px); }
  50%      { transform: translateX(var(--sgue-travel, 20px)); }
}
@keyframes sgue-anim-permeate {
  0%   { transform: translateY(0px); opacity: 0; }
  25%  { opacity: 0.95; }
  100% { transform: translateY(var(--sgue-travel, 24px)); opacity: 0; }
}
@keyframes sgue-anim-beam { 100% { transform: rotate(360deg); } }
@keyframes sgue-anim-bob {
  0%, 100% { transform: translateY(calc(var(--sgue-amp, 4px) * -0.35)); }
  50%      { transform: translateY(calc(var(--sgue-amp, 4px) * 0.35)); }
}
@keyframes sgue-anim-ripple {
  0%   { transform: scale(0.35); opacity: 0.32; }
  100% { transform: scale(1); opacity: 0.06; }
}
@keyframes sgue-anim-ladder {
  0%   { transform: translateY(0px); }
  100% { transform: translateY(calc(var(--sgue-step, 24px) * -1)); }
}
`;

/* --------------------------------------------------------- body renderers */

interface BodyCtx {
  p: SgueAnimationParams;
  w: number;
  h: number;
  color: string;
  /** Loop length in seconds. */
  dur: number;
  time: number | null;
  /** Unique prefix for gradient / clip ids. */
  uid: string;
}

type Body = (ctx: BodyCtx) => ReactNode;

const frac = (n: number) => Math.max(0, Math.min(1, n));

/* ---- 1. 液位类：liquidLevel 决定液面高度，effectDirection 决定升降 ----- */

const levelBody: Body = ({ p, w, h, color, dur, time, uid }) => {
  /* 修复批34 ⑦ — `液面波动`（liquid）原站本体是**纯正弦离散折线**，与同族
     `level`/`tankFill`/`overflow` 共用的「crests 段 Q 波 ＋ 竖直渐变」不同 ⇒ 按 key 早退
     隔离（`level`/`tankFill`/`overflow` 原路不动，须给逐值不变证据）。
     四容器 S280×260 / W420×260 / L420×420 / H280×420 实测（`F13 ⑧`）：
     **53 采样点／52 段 `L`（无 `Q`）**、x 步 `w/52`、周期 **16.64 采样点**（波长 `0.32w`，
     52/16.64 = 3.125 周期）、振幅 **A = 10.0000 px 绝对常数**（＝预设 amplitude）、
     基线 `c = 0.38h`（S 98.8 = 0.38×260、H 159.6 = 0.38×420）；`rect` = `w × 0.62h`
     @y `0.38h`、`fill #20cfff` **纯色（无渐变）** `opacity .42`；三条 path：
     ① `fill #20cfff` `opacity .82`（55 点 = 53 波点 ＋ 落到底边 ＋ 回到 x=0 闭合）
     ② 白描边 `stroke-opacity .72` `stroke-width 2.2`（绝对常数）53 点
     ③ `stroke #20cfff` `stroke-width 7`（绝对常数）`opacity .32` ＋ glow 53 点。
     相位是活体 ⇒ 取 `sin(0)` 起始的确定性相位（L2 残余）。 */
  if (p.key === "liquid") {
    const segs = 52;
    const base = px(h * 0.38);
    const ampl = 10;
    const wave = Array.from({ length: segs + 1 }, (_, k) => {
      const x = (k / segs) * w;
      const y = base + Math.sin((k / 16.64) * Math.PI * 2) * ampl;
      return `${k === 0 ? "M" : "L"} ${px(x)} ${px(y)}`;
    }).join(" ");
    const bob = timingStyle({
      name: "sgue-anim-surface",
      duration: dur,
      delay: -(time ?? 0),
      paused: time !== null || !p.playing,
      reverse: p.reverse,
      loop: p.loop,
      extra: vars({ "--sgue-amp": `${px(ampl)}px` }),
    });
    return (
      <g key="liquid-level">
        <defs>
          <filter id={`${uid}-levelglow`} x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="3" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        <rect x={0} y={base} width={w} height={px(h - base)} fill={color} opacity={0.42} />
        <g style={bob}>
          <path d={`${wave} L ${px(w)} ${px(h)} L 0 ${px(h)} Z`} fill={color} opacity={0.82} />
          <path d={wave} fill="none" stroke="#ffffff" strokeWidth={2.2} strokeOpacity={0.72} />
          <path
            d={wave}
            fill="none"
            stroke={color}
            strokeWidth={7}
            opacity={0.32}
            filter={`url(#${uid}-levelglow)`}
          />
        </g>
      </g>
    );
  }

  const level = frac(p.liquidLevel / 100);
  const restY = px(h - h * level);
  const fillH = px(h - restY);
  const amp = Math.max(1, p.amplitude);
  const drain = p.effectDirection === "down";
  const crests = Math.max(2, p.tuning.crests ?? 2);
  const seg = w / crests;
  let wave = "M 0 0";
  for (let i = 0; i < crests; i += 1) {
    wave += ` Q ${((i + 0.5) * seg).toFixed(1)} ${(-amp * 0.5).toFixed(1)} ${((i + 1) * seg).toFixed(1)} 0`;
  }
  return (
    <>
      <defs>
        <linearGradient id={`${uid}-liquid`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={withAlpha(color, 0.92)} />
          <stop offset="100%" stopColor={withAlpha(color, 0.42)} />
        </linearGradient>
      </defs>
      {/* The whole liquid body bobs (升/降) around the height liquidLevel asks for. */}
      <g
        style={timingStyle({
          name: drain ? "sgue-anim-drain" : "sgue-anim-surface",
          duration: dur,
          delay: -(time ?? 0),
          paused: time !== null || !p.playing,
          reverse: p.reverse,
          loop: p.loop,
          extra: vars({ "--sgue-amp": `${amp.toFixed(1)}px`, "--sgue-drain": `${fillH.toFixed(1)}px` }),
        })}
      >
        <rect x={0} y={restY} width={w} height={fillH} fill={`url(#${uid}-liquid)`} />
        <path d={`${wave} L ${w} 0 L 0 0 Z`} fill={withAlpha(color, 0.95)} transform={`translate(0 ${restY})`} />
        <path
          d={wave}
          fill="none"
          stroke={withAlpha("#ffffff", 0.5)}
          strokeWidth={Math.max(0.8, h * 0.012)}
          strokeLinecap="round"
          transform={`translate(0 ${restY})`}
        />
      </g>
      {p.tuning.stream ? (
        <rect
          x={w * 0.8}
          y={restY}
          width={Math.max(3, w * 0.07)}
          height={Math.max(6, fillH)}
          fill={withAlpha(color, 0.7)}
          style={timingStyle({
            name: "sgue-anim-haze",
            duration: Math.max(0.4, dur * 0.45),
            delay: -(time ?? 0),
            paused: time !== null || !p.playing,
            reverse: false,
            loop: p.loop,
          })}
        />
      ) : null}
    </>
  );
};

/* ---- 2. 液体体内运动类：旋涡 / 搅拌 / 沸腾 / 泡沫 / 浑浊 ---------------- */

const liquidBodyBody: Body = ({ p, w, h, color, dur, time, uid }) => {
  const level = frac(p.liquidLevel / 100);
  const bodyTop = px(h - h * level);
  const bodyH = px(Math.max(1, h - bodyTop));
  const cy = bodyTop + bodyH / 2;
  const swirl = p.tuning.swirl ?? 0;
  const base: Timing = { name: "sgue-anim-rise", duration: dur * 0.9, delay: 0, paused: time !== null || !p.playing, reverse: false, loop: p.loop };
  return (
    <>
      <defs>
        <linearGradient id={`${uid}-body`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={withAlpha(color, 0.85)} />
          <stop offset="100%" stopColor={withAlpha(color, 0.35)} />
        </linearGradient>
      </defs>
      <rect x={0} y={bodyTop} width={w} height={bodyH} fill={`url(#${uid}-body)`} />
      {p.tuning.haze ? (
        <rect
          x={0}
          y={bodyTop}
          width={w}
          height={bodyH}
          fill={withAlpha(color, 0.45)}
          style={timingStyle({
            name: "sgue-anim-haze",
            duration: dur * 1.8,
            delay: -(time ?? 0),
            paused: time !== null || !p.playing,
            reverse: false,
            loop: p.loop,
          })}
        />
      ) : null}
      {swirl > 0 ? (
        <g transform={`translate(${(w / 2).toFixed(1)} ${cy.toFixed(1)})`}>
          {Array.from({ length: swirl }, (_, i) => {
            const r = Math.max(4, (Math.min(w, bodyH) / 2) * (0.35 + i * 0.24));
            return (
              <ellipse
                key={`swirl-${i}`}
                cx={0}
                cy={0}
                rx={r}
                ry={r * 0.38}
                fill="none"
                stroke={withAlpha("#ffffff", 0.45 - i * 0.08)}
                strokeWidth={Math.max(0.8, bodyH * 0.014)}
                strokeDasharray={`${(r * 0.9).toFixed(1)} ${(r * 0.5).toFixed(1)}`}
                style={timingStyle({
                  name: "sgue-anim-spin",
                  duration: dur * (1.1 + i * 0.28),
                  delay: -(time ?? 0),
                  paused: time !== null || !p.playing,
                  reverse: !p.reverse,
                  loop: p.loop,
                })}
              />
            );
          })}
        </g>
      ) : null}
      {p.tuning.innerBubbles
        ? Array.from({ length: p.density }, (_, i) => {
            const x = ((i + 0.5) / p.density) * w;
            const r = Math.max(1.2, w * 0.016 * (0.6 + ((i * 7) % 5) / 5));
            return (
              <circle
                key={`inner-${i}`}
                cx={x}
                cy={h - r}
                r={r}
                fill={withAlpha("#ffffff", 0.6)}
                style={timingStyle({
                  ...stagger({ ...base, duration: dur * (0.7 + ((i * 5) % 4) / 8) }, i, p.density, time),
                  extra: vars({ "--sgue-travel": `${(bodyH * 0.85).toFixed(1)}px`, "--sgue-amp": `${(p.amplitude * 0.4).toFixed(1)}px` }),
                })}
              />
            );
          })
        : null}
      {p.tuning.foam
        ? Array.from({ length: p.density * 2 }, (_, i) => {
            const x = ((i + 0.5) / (p.density * 2)) * w;
            const r = Math.max(1.6, w * 0.02);
            return (
              <circle
                key={`foam-${i}`}
                cx={x}
                cy={bodyTop + r * 0.4}
                r={r}
                fill={withAlpha(color, 0.85)}
                stroke={withAlpha("#ffffff", 0.5)}
                strokeWidth={0.6}
                style={timingStyle({
                  ...stagger({ name: "sgue-anim-bob", duration: dur, delay: 0, paused: time !== null || !p.playing, reverse: false, loop: p.loop }, i, p.density * 2, time),
                  extra: vars({ "--sgue-amp": `${p.amplitude.toFixed(1)}px` }),
                })}
              />
            );
          })
        : null}
    </>
  );
};

/* ---- 3. 上升粒子类：气泡 / 粒子 / 蒸汽 / 烟气 / 喷雾 / 热气流 ----------- */

const bubblesBody: Body = ({ p, w, h, color, dur, time }) => {
  /* 修复批29 ① — 原站 `粒子效果`（particles）本体是 **56 个发射点**：每点 3 个同心圆
     （r 比 1 : 0.357 : 0.143）＋ 1 条从 `cy+0.0308m` 拉到 `cy` 的竖直尾迹（`m = min(w,h)`）。
     半径与尾迹线宽都是 **min(w,h) 基准**：280×260 实测 r 0.5498…10.0962、线宽
     1.2784…2.8846；420×420 整体 ×1.6154；420×260 与 280×260 逐值相同（⇒ 不是 w 基准）；
     280×420 是 ×1.0769（⇒ 不是 h 基准，是 min(w,h)）。旧实现只按 density 画 7 个圆。 */
  if (p.key === "particles") {
    const emitters = 56;
    const m = Math.min(w, h);
    return (
      <>
        {Array.from({ length: emitters }, (_, i) => {
          const cx = (((i * 97) % 1000) / 1000) * w;
          const cy = (((i * 61) % 1000) / 1000) * h;
          const size = m * (0.01479 + (((i * 37) % 168) / 167) * 0.02404);
          const style = timingStyle({
            ...stagger(
              { name: "sgue-anim-rise", duration: dur * (0.8 + ((i * 37) % 11) / 20), delay: 0, paused: time !== null || !p.playing, reverse: p.reverse, loop: p.loop },
              i,
              emitters,
              time,
            ),
            extra: vars({
              "--sgue-travel": `${(h + p.amplitude).toFixed(1)}px`,
              "--sgue-amp": `${Math.max(1, p.amplitude).toFixed(1)}px`,
              "--sgue-particle-opacity": "0.9",
            }),
          });
          return (
            <g key={`emitter-${i}`} style={style}>
              <circle cx={px(cx)} cy={px(cy)} r={px(size)} fill={withAlpha(color, 0.12)} />
              <circle cx={px(cx)} cy={px(cy)} r={px(size * 0.357)} fill={withAlpha("#ffffff", 0.12)} />
              <circle cx={px(cx)} cy={px(cy)} r={px(size * 0.143)} fill="#ffffff" />
              <path
                d={`M ${px(cx)} ${px(cy + m * 0.030769)} L ${px(cx)} ${px(cy)}`}
                fill="none"
                stroke={color}
                strokeOpacity={0.3}
                strokeWidth={px(m * (0.004917 + (((i * 53) % 56) / 55) * 0.006178))}
              />
            </g>
          );
        })}
      </>
    );
  }

  /* ---- 曝气池气泡 aeration（活站 @566738）----------------------------------
     活站元素顺序：水体 rect(fill=color opacity .13) → 水线 path(dasharray "10 9" / cap round /
     stroke-width max(3,.03h) / 带 filter) → n=clamp(5·density,28,90) 个圆
     （fill-opacity .08 / stroke #eafcff / stroke-opacity .68 / stroke-width 1.2 /
     opacity sin(o·π) / 带 filter）。density 10 ⇒ **50 圆**。
     `o=Q(g·(.22+i%5·.018)+i·.071)` ⇒ 替身 seed 97；
     横向摆动 `sin(g·2π+1.7i)·.12c` 里只有时间项随机 ⇒ 我方取确定性相位 `sin(1.7i)`。 */
  if (p.key === "aeration") {
    const gid = safeId(p.id);
    const top = h * 0.18;
    const line = h * 0.86;
    const n = Math.round(Math.min(90, Math.max(28, p.density * 5)));
    return (
      <>
        <rect x={0} y={px(top)} width={px(w)} height={px(h - top)} fill={color} opacity={0.13} />
        <path
          d={`M ${px(w * 0.08)} ${px(line)} H ${px(w * 0.92)}`}
          fill="none"
          stroke={color}
          strokeWidth={px(Math.max(3, h * 0.03))}
          strokeLinecap="round"
          strokeDasharray="10 9"
          filter={`url(#glow-${gid})`}
        />
        {Array.from({ length: n }, (_, i) => {
          const q = ((i * 97) % 1000) / 1000;
          const cx = w * (0.08 + (((i * 61) % 84) / 100)) + Math.sin(i * 1.7) * p.amplitude * 0.12;
          const cy = line - q * (line - top);
          const r = Math.max(1.5, 2 + q * 5 + (i % 3));
          const peak = Math.sin(q * Math.PI);
          const style = timingStyle({
            ...stagger(
              { name: "sgue-anim-rise", duration: dur, delay: 0, paused: time !== null || !p.playing, reverse: p.reverse, loop: p.loop },
              i,
              n,
              time,
            ),
            extra: vars({
              "--sgue-travel": `${px(line - top)}px`,
              "--sgue-amp": `${px(Math.max(1, p.amplitude))}px`,
              "--sgue-particle-opacity": peak.toFixed(3),
            }),
          });
          return (
            <circle
              key={`aeration-${i}`}
              cx={px(cx)}
              cy={px(cy)}
              r={px(r)}
              fill={color}
              fillOpacity={0.08}
              stroke="#eafcff"
              strokeOpacity={0.68}
              strokeWidth={1.2}
              opacity={px(peak)}
              filter={`url(#glow-${gid})`}
              style={style}
            />
          );
        })}
      </>
    );
  }

  /* ---- 蒸汽动画 steam（活站 @553920；该支在 bundle 里是逗号链写法
     `if(e.kind===\`steam\`&&(…)),e.kind===\`heat\`)` ⇒ ⛔ 不能用 slice-branch.cjs 切）-------
     活站：`Array.from({length:s})` ⇒ **6 条 path**（density 6），每条
     `M x (h+18-d) C (x-amp) (h·.72-d), (x+amp) (h·.4-d), x (-24-d)`
     （两端都**超出单元盒**，靠 wrapper 的 `clip-<gid>` 裁）。
     `o=Q(g·.24+i/s)` ⇒ 替身 seed 89；`d=o·.34h`；`amp=±amplitude`（奇偶交替）；
     `opacity=.28+sin(o·π)·.62`；`stroke-width=2.2+i%3`；`stroke-linecap="round"`（已逐字复核关闭）；
     `dasharray=max(18,.22h) max(14,.16h)`；`dashoffset=-g·48-i·11`。 */
  if (p.key === "steam") {
    const gid = safeId(p.id);
    const n = p.density;
    const dash = Math.max(18, h * 0.22);
    const gap = Math.max(14, h * 0.16);
    return (
      <>
        {Array.from({ length: n }, (_, i) => {
          const q = ((i * 89) % 1000) / 1000;
          const x = (w * (i + 1)) / (n + 1);
          const d = q * h * 0.34;
          const amp = p.amplitude * (i % 2 ? -1 : 1);
          const op = 0.28 + Math.sin(q * Math.PI) * 0.62;
          const style = timingStyle({
            ...stagger(
              { name: "sgue-anim-dash", duration: dur, delay: 0, paused: time !== null || !p.playing, reverse: p.reverse, loop: p.loop },
              i,
              n,
              time,
            ),
            extra: vars({ "--sgue-dash": `${px(dash)}px` }),
          });
          return (
            <path
              key={`steam-${i}`}
              d={`M ${px(x)} ${px(h + 18 - d)} C ${px(x - amp)} ${px(h * 0.72 - d)}, ${px(x + amp)} ${px(h * 0.4 - d)}, ${px(x)} ${px(-24 - d)}`}
              fill="none"
              stroke={color}
              strokeWidth={2.2 + (i % 3)}
              strokeLinecap="round"
              strokeDasharray={`${px(dash)} ${px(gap)}`}
              strokeDashoffset={px(-i * 11)}
              opacity={px(op)}
              filter={`url(#glow-${gid})`}
              style={style}
            />
          );
        })}
      </>
    );
  }

  /* ---- 喷雾动画 spray（活站 @577122）---------------------------------------
     活站顺序：锥形 path → n=clamp(9·density,30,120) 个圆（**圆无 filter**）。density 8 ⇒ **72 圆**。
     锥形：`M 0 (h/2-cap) Q .58w (h/2-.72t) w (h/2-t) L w (h/2+t) Q .58w (h/2+.72t) 0 (h/2+cap) Z`，
     `t=.45h`、`cap=max(3,.025h)`、`opacity=".2"`、`fill="url(#p)"`（= wrapper 的 `fade-<gid>` 渐变，
     属**段 2** ⇒ 段 1 中间态见下）＋ `filter`。
     ⚠ 段 1 中间态：锥形先写 `fill={color}` ＋ `opacity .2` —— 这**不是**对齐，段 2 会改成
       `fill={`url(#fade-${gid})`}`；期间按 lead B-4 如实记「**已知未对齐**」。
     圆：`o=Q(g·(.34+i%5·.018)+i·.618033)` ⇒ 替身 seed 97；`s=i·67%113/56-1`；
     `cx=o·w`；`cy=h/2+s·t·o^.72+sin(i·1.91)·.08c`；`r=.65+i·29%9·.18+o·.7`；
     `opacity=sin(o·π)·(.38+i·31%55/100)`。 */
  if (p.key === "spray") {
    const gid = safeId(p.id);
    const mid = h / 2;
    const t = h * 0.45;
    const cap = Math.max(3, h * 0.025);
    const n = Math.round(Math.min(120, Math.max(30, p.density * 9)));
    return (
      <>
        <path
          d={`M ${px(0)} ${px(mid - cap)} Q ${px(w * 0.58)} ${px(mid - t * 0.72)} ${px(w)} ${px(mid - t)} L ${px(w)} ${px(mid + t)} Q ${px(w * 0.58)} ${px(mid + t * 0.72)} ${px(0)} ${px(mid + cap)} Z`}
          fill={`url(#fade-${gid})`}
          opacity={0.2}
          filter={`url(#glow-${gid})`}
        />
        {Array.from({ length: n }, (_, i) => {
          const q = ((i * 97) % 1000) / 1000;
          const spread = ((i * 67) % 113) / 56 - 1;
          const cx = q * w;
          const cy = mid + spread * t * Math.pow(q, 0.72) + Math.sin(i * 1.91) * p.amplitude * 0.08;
          const r = 0.65 + ((i * 29) % 9) * 0.18 + q * 0.7;
          const op = Math.sin(q * Math.PI) * (0.38 + ((i * 31) % 55) / 100);
          return <circle key={`spray-${i}`} cx={px(cx)} cy={px(cy)} r={px(r)} fill={color} opacity={px(op)} />;
        })}
      </>
    );
  }

  /* ---- 烟气扩散 smoke（活站 @577696）---------------------------------------
     活站顺序：n=clamp(4·density,20,70) 个圆（density 7 ⇒ **28**，圆**带 filter**）
     → max(3,round(density/2)) 条汽缕 path（⇒ **4**，带 filter）。
     圆：`q=Q(g·(.12+n%4·.008)+n·.381966)` ⇒ 替身 seed 83；`off=n·73%109/54-1`；
       `cx=-.05w+q·1.1w`；`cy=.62h-q·.28h+off·h·(.04+q·.19)+sin(i·1.37)·q·.2c`；
       `r=max(3,min(w,h)·(.025+q·.075)+n%5·1.2)`；`opacity=sin(q·π)·(.2+n·29%48/100)`。
     汽缕：`q=Q(g·.14+n/max(3,density/2))` ⇒ 替身 seed 71；`x=q·w`、`y=.62h-q·.2h`；
       `M (x-.18w) (y+.2c) C (x-.08w) (y-c), (x+.06w) (y+.7c), (x+.18w) (y-.35c)`；
       `stroke-width=max(2,.025·min(w,h))`、cap round、`opacity=sin(q·π)·.24`。 */
  if (p.key === "smoke") {
    const gid = safeId(p.id);
    const n = Math.round(Math.min(70, Math.max(20, p.density * 4)));
    const wisps = Math.max(3, Math.round(p.density / 2));
    const base = h * 0.62;
    const m = Math.min(w, h);
    return (
      <>
        {Array.from({ length: n }, (_, i) => {
          const q = ((i * 83) % 1000) / 1000;
          const off = ((i * 73) % 109) / 54 - 1;
          const cx = -w * 0.05 + q * w * 1.1;
          const cy = base - q * h * 0.28 + off * h * (0.04 + q * 0.19) + Math.sin(i * 1.37) * q * p.amplitude * 0.2;
          const r = Math.max(3, m * (0.025 + q * 0.075) + (i % 5) * 1.2);
          const op = Math.sin(q * Math.PI) * (0.2 + ((i * 29) % 48) / 100);
          const style = timingStyle({
            ...stagger(
              { name: "sgue-anim-rise", duration: dur, delay: 0, paused: time !== null || !p.playing, reverse: p.reverse, loop: p.loop },
              i,
              n,
              time,
            ),
            extra: vars({
              "--sgue-travel": `${px(h * 0.28)}px`,
              "--sgue-amp": `${px(Math.max(1, p.amplitude))}px`,
              "--sgue-particle-opacity": op.toFixed(3),
            }),
          });
          return (
            <circle
              key={`smoke-${i}`}
              cx={px(cx)}
              cy={px(cy)}
              r={px(r)}
              fill={color}
              opacity={px(op)}
              filter={`url(#glow-${gid})`}
              style={style}
            />
          );
        })}
        {Array.from({ length: wisps }, (_, i) => {
          const q = ((i * 71) % 1000) / 1000;
          const x = q * w;
          const y = base - q * h * 0.2;
          const op = Math.sin(q * Math.PI) * 0.24;
          return (
            <path
              key={`wisp-${i}`}
              d={`M ${px(x - w * 0.18)} ${px(y + p.amplitude * 0.2)} C ${px(x - w * 0.08)} ${px(y - p.amplitude)}, ${px(x + w * 0.06)} ${px(y + p.amplitude * 0.7)}, ${px(x + w * 0.18)} ${px(y - p.amplitude * 0.35)}`}
              fill="none"
              stroke={color}
              strokeWidth={px(Math.max(2, m * 0.025))}
              strokeLinecap="round"
              opacity={px(op)}
              filter={`url(#glow-${gid})`}
            />
          );
        })}
      </>
    );
  }

  /* ---- 冷凝器热气流 condenserHeat（活站 @559949）-----------------------------
     两组 path：组1 = clamp(density,4,10) ⇒ **7** 条**静态**横向波纹
     （stroke #d9f5ff / stroke-opacity .58 / stroke-width max(2,.018h) / **无 filter、无时间项**）；
     组2 = clamp(density+2,6,14) ⇒ **9** 条上升汽缕（带 filter、cap round、
     dasharray max(16,.16h) max(12,.11h)、dashoffset=-g·46-t·9、opacity=sin(n·π)·.66）。
     组1 的 y 用**循环下标**（`a=.18h+n/(n1-1)·.64h`，非随机）；组2 的 `n=Q(g·.26+t/max(6,density+2))`
     ⇒ 替身 seed 97，**y 与 opacity 都依赖它**（所以替身必须进 y，否则 `sin(i·π)=0`）。
     两条 path 的纵向坐标都**超出单元盒**（组2 起点 `h+16`、终点 `-22-…`），靠 wrapper clip 裁。 */
  if (p.key === "condenserHeat") {
    const gid = safeId(p.id);
    const n1 = Math.round(Math.min(10, Math.max(4, p.density)));
    const n2 = Math.round(Math.min(14, Math.max(6, p.density + 2)));
    const dash = Math.max(16, h * 0.16);
    const gap = Math.max(12, h * 0.11);
    return (
      <>
        {Array.from({ length: n1 }, (_, i) => {
          const y = h * (0.18 + (i / Math.max(1, n1 - 1)) * 0.64);
          return (
            <path
              key={`ch-wave-${i}`}
              d={`M ${px(w * 0.08)} ${px(y)} C ${px(w * 0.22)} ${px(y - h * 0.08)}, ${px(w * 0.34)} ${px(y + h * 0.08)}, ${px(w * 0.48)} ${px(y)} S ${px(w * 0.74)} ${px(y - h * 0.08)}, ${px(w * 0.92)} ${px(y)}`}
              fill="none"
              stroke="#d9f5ff"
              strokeOpacity={0.58}
              strokeWidth={px(Math.max(2, h * 0.018))}
            />
          );
        })}
        {Array.from({ length: n2 }, (_, i) => {
          const q = ((i * 97) % 1000) / 1000;
          const x = (w * (i + 0.5)) / (p.density + 2);
          const d = Math.sin(i * 1.7) * p.amplitude;
          const style = timingStyle({
            ...stagger(
              { name: "sgue-anim-dash", duration: dur, delay: 0, paused: time !== null || !p.playing, reverse: p.reverse, loop: p.loop },
              i,
              n2,
              time,
            ),
            extra: vars({ "--sgue-dash": `${px(dash)}px` }),
          });
          return (
            <path
              key={`ch-rise-${i}`}
              d={`M ${px(x)} ${px(h + 16 - q * h * 0.28)} C ${px(x - d)} ${px(h * 0.72 - q * h * 0.18)}, ${px(x + d)} ${px(h * 0.42 - q * h * 0.12)}, ${px(x)} ${px(-22 - q * h * 0.12)}`}
              fill="none"
              stroke={color}
              strokeWidth={px(Math.max(1.8, h * 0.016))}
              strokeLinecap="round"
              strokeDasharray={`${px(dash)} ${px(gap)}`}
              strokeDashoffset={px(-i * 9)}
              opacity={px(Math.sin(q * Math.PI) * 0.66)}
              filter={`url(#glow-${gid})`}
              style={style}
            />
          );
        })}
      </>
    );
  }
  const soft = p.tuning.soft ?? false;
  const wisps = p.tuning.wisps ?? false;
  const count = p.key === "bubbles" ? Math.max(1, p.density * 4) : p.density;
  const travel = h + p.amplitude;
  return (
    <>
      {Array.from({ length: count }, (_, i) => {
        const x = ((i + 0.5) / count) * w;
        const phase = (i * 37) % 11;
        /* 修复批29 ④ — 原站 `气泡动画`（bubbles）是 **28 个独立圆、10 个半径值两类尺度**：
           大 = `0.008·min(w,h) + 2.5 + 1.3m`、小 = `max(1, 0.2×大)`。四容器实测逐值吻合：
           280×260 → 4.58/5.88/7.18/8.48/9.78；420×260 **同值**（⇒ 非 w 基准）；
           280×420 → 4.74/6.04/7.34/8.64/9.94；420×420 → 5.86/7.16/8.46/9.76/11.06
           （420×420 与 280×260 的差 1.28 = 0.008×160 ⇒ 基准是 min(w,h)）。 */
        const big = 0.008 * Math.min(w, h) + 2.5 + 1.3 * (Math.floor(i / 2) % 5);
        const size =
          p.key === "bubbles"
            ? i % 2 === 0
              ? big
              : Math.max(1, big * 0.2)
            : soft
              ? Math.max(3, w * 0.06 * (0.7 + phase / 22))
              : Math.max(1.6, w * 0.028 * (0.6 + phase / 18));
        const style = timingStyle({
          ...stagger(
            { name: "sgue-anim-rise", duration: dur * (0.8 + phase / 20), delay: 0, paused: time !== null || !p.playing, reverse: p.reverse, loop: p.loop },
            i,
            count,
            time,
          ),
          extra: {
            ...vars({
              "--sgue-travel": `${travel.toFixed(1)}px`,
              "--sgue-amp": `${Math.max(1, p.amplitude).toFixed(1)}px`,
              "--sgue-particle-opacity": soft ? "0.55" : "0.9",
            }),
            filter: soft ? `blur(${Math.max(1, size * 0.35).toFixed(1)}px)` : undefined,
          },
        });
        if (wisps) {
          return (
            <path
              key={`wisp-${i}`}
              d={`M ${x} ${h} C ${x + size} ${h * 0.66} ${x - size} ${h * 0.33} ${x} 0`}
              fill="none"
              stroke={withAlpha(color, soft ? 0.5 : 0.75)}
              strokeWidth={Math.max(1, size * 0.5)}
              strokeLinecap="round"
              style={style}
            />
          );
        }
        return (
          <circle
            key={`particle-${i}`}
            cx={x}
            cy={h}
            r={size}
            fill={withAlpha(color, soft ? 0.6 : 0.85)}
            stroke={soft ? undefined : withAlpha("#ffffff", 0.35)}
            strokeWidth={soft ? undefined : 0.7}
            style={style}
          />
        );
      })}
    </>
  );
};

/* ---- 4. 下落液滴类：液滴 / 喷淋 / 加药 / 反冲洗 ------------------------ */

const dropsBody: Body = ({ p, w, h, color, dur, time, uid }) => {
  /**
   * 修复批12 — 原站 `液滴下落` 的本体是**水滴形 path**（尖头圆底、白描边、每滴带辉光），
   * 尺寸四档循环且是**绝对 px（与区域 w/h 无关：300×280 与 200×210 两处实测逐值相同）**，
   * 个数 1.5×density（density 6 ⇒ 9），横向排成两条错列链。旧实现按 `p.density` 个数在
   * `w` 上等距排 `ellipse`（rx=w*0.012），形状/密度/布局三项都对不上。
   * 实测配方见 `_150交接\修复批12-画布动画形态保真-20261003.md`。
   */
  const stream = p.tuning.stream ?? false;
  const count = stream ? p.density : Math.max(2, Math.round(p.density * 1.5));
  /**
   * 修复批 8b — the fall keyframes lift every drop `travel` px ABOVE its own base
   * and only reach opacity 0.9 at 10%, so a base parked at the lane's TOP left the
   * whole opaque window above the clip box (`0..h`) and the family rendered empty.
   * The base therefore sits at the lane's END and `travel` is exactly the distance
   * the element sweeps inside the lane — that way the 10%..100% frames, opacity
   * 0.15 included, all land in `0..h` instead of sliding past the top edge.
   */
  const streamLen = Math.max(6, h * 0.35);
  /** 原站四档滴高（density 6 实测 11.6 / 15.1 / 18.6 / 22.1，按 `i%4` 循环）。 */
  const dropHeight = (i: number): number => 11.6 * (1 + 0.3017 * (i % 4));
  /** 原站水滴形路径：`M x y C (x-0.32H)(y+0.52H), (x-0.40H)(y+0.82H), x (y+H) C … Z`。 */
  const dropPath = (cx: number, y0: number, H: number): string =>
    `M ${px(cx)} ${px(y0)} C ${px(cx - H * 0.32)} ${px(y0 + H * 0.52)}, ${px(cx - H * 0.4)} ${px(y0 + H * 0.82)}, ${px(cx)} ${px(y0 + H)} C ${px(cx + H * 0.4)} ${px(y0 + H * 0.82)}, ${px(cx + H * 0.32)} ${px(y0 + H * 0.52)}, ${px(cx)} ${px(y0)} Z`;
  /** 原站布局：两条错列链，链内步长 0.07w，第 1 条链从 0.54w 起。 */
  const dropX = (i: number): number =>
    i % 2 === 0 ? w * 0.07 * (Math.floor(i / 2) + 1) : w * 0.54 + w * 0.07 * Math.floor(i / 2);
  return (
    <>
      <defs>
        <filter id={`${uid}-dropglow`} x="-60%" y="-60%" width="220%" height="220%">
          <feGaussianBlur stdDeviation="3" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      {p.tuning.nozzle ? (
        <path
          d={`M ${w * 0.38} 0 L ${w * 0.62} 0 L ${w * 0.55} ${h * 0.1} L ${w * 0.45} ${h * 0.1} Z`}
          fill={withAlpha(color, 0.8)}
        />
      ) : null}
      {Array.from({ length: count }, (_, i) => {
        const phase = (i * 29) % 7;
        const H = dropHeight(i);
        /* 落点约定照旧（修复批 8b）：base 落在车道末端，travel 是元素在 0..h 内的行程。 */
        const travel = stream ? h - streamLen : Math.max(2, h - H);
        const base = stream ? h - streamLen : Math.max(H / 2, h - H / 2);
        const x = stream ? ((i + 0.5) / count) * w : dropX(i);
        const style = timingStyle({
          ...stagger(
            { name: "sgue-anim-fall", duration: dur * (0.7 + phase / 14), delay: 0, paused: time !== null || !p.playing, reverse: p.reverse, loop: p.loop },
            i,
            count,
            time,
          ),
          extra: vars({
            "--sgue-travel": `${travel.toFixed(1)}px`,
            "--sgue-amp": `${Math.max(1, p.amplitude).toFixed(1)}px`,
            "--sgue-particle-opacity": "0.9",
          }),
        });
        if (stream) {
          /* 修复批29 ② — 原站 `液体流下`（liquidFall）每条车道 = **2 条 17 点折线流束**
             （strokeWidth 0.068w / 0.0306w，opacity .35 / .8）＋ **5 个水滴**
             （rx 0.01632w、ry 0.035h、fill #eaffff，cy 步长 0.2h）。旧实现只有 1 条 line。 */
          return (
            <g key={`stream-${i}`}>
              {[0, 1].map((s) => (
                <path
                  key={`stream-${i}-${s}`}
                  d={Array.from(
                    { length: 17 },
                    (_, k) => `${k === 0 ? "M" : "L"} ${px(x + Math.sin(k * 0.7 + s * 1.6) * w * 0.014)} ${px((h / 16) * k)}`,
                  ).join(" ")}
                  fill="none"
                  stroke={color}
                  strokeOpacity={s === 0 ? 0.35 : 0.8}
                  strokeWidth={s === 0 ? w * 0.068 : w * 0.0306}
                  strokeLinecap="round"
                  style={style}
                />
              ))}
              {Array.from({ length: 5 }, (_, k) => (
                <ellipse
                  key={`stream-drop-${i}-${k}`}
                  cx={x}
                  cy={(h * 0.2) * k}
                  rx={w * 0.01632}
                  ry={h * 0.035}
                  fill="#eaffff"
                  style={style}
                />
              ))}
            </g>
          );
        }
        return (
          <path
            key={`drop-${i}`}
            d={dropPath(x, base - H / 2, H)}
            fill={withAlpha(color, 0.9)}
            stroke="#ffffff"
            strokeOpacity={0.48}
            strokeWidth={1}
            filter={`url(#${uid}-dropglow)`}
            style={style}
          />
        );
      })}
    </>
  );
};

/* ---- 5. 旋转类：叶轮 / 风扇 / 齿轮 / 刮泥臂 ---------------------------- */

/**
 * 修复批60（task-32）— 七族逐条按**活站分支**对齐（克隆缺陷修复：活站本来就长这样）。
 *
 * 规格与自证出处：`_150交接\修复批60-旋转族七族对齐-20261004.md` §5/§6；活站源码从
 * `_150交接\_tmp\v20b\live-index-D5ygHA-v.js` 的 `Fs` 分支逐字抽取
 * （`_150交接\_tmp\w38\out\live-branch-<key>.txt`），并用 `live-derive.cjs` 复算过
 * 「美术件实例化计数」，与 05:16 规格的活站 DOM 基线逐项相符（`compressorRotor`
 * `path 24 / circle 16 / ellipse 2 / rect 4 / polygon 2 / linearGradient 2 / stop 8`）。
 *
 * 活站前导（`Fs`，本文件的 `p` 即活站的 `e`；活站坐标 `r=e.x`／`i=e.y` 在单元局部坐标里都是 0）：
 *   fanLike = [cloverFan, fan, coolingFan, ahuWheel, vortex, mixing, stirrer].includes(kind)
 *   l = w;  u = fanLike ? w : h        ← fan-like 族的纵向基准是 **w**（所以圆心在 `u/2`）
 *   down    = effectDirection === "down"
 *   density → 叶片数 / 圈数（**不是** `p.tuning.blades`，见 G-A3 新口径）
 *
 * 机制（队长 m05129 裁定二）：活站用**内联 `rotate(deg cx cy)` 逐帧数值**驱动；我方沿用
 * CSS keyframes（`sgue-anim-spin[-rev]`），本批**只对齐几何、不换机制**。逐族角度系数按
 * 活站 `deg = g × rate`（`g = t × speed`）折算成 CSS 周期（下面的 `turn()`）。
 * ⇒ 活站里**随相位移动**的东西（`compressorRotor` 的螺线相位、`coolingFan`/`ahuWheel` 的
 * 导流线相位、`stirrer` 的旋涡与气泡相位）一律取 `g = 0` 的**确定性静态相位**：这是机制差异，
 * 不是几何差异，报告 §12 已如实记录。
 *
 * 数值一律**全精度浮点**（不套本文件 house 的 `px()` 三位舍入）：活站 DOM 即全精度，且 `d`
 * 的字符长度（`dlen`）是本批判据之一（`compressorRotor` 须落 779–1093）。包装层
 * （`clip-path`／fade 渐变／glow 滤镜／fan-like 的 `scale(1 h/w)`）不属本批（裁定一 ⇒ 批62），
 * 因此活站分支里的 `filter="url(#…-glow)"` 引用**本批不落**（旧注「两边计数都为 0」不准确，见批62 §未补项）。
 */
const rotateBody: Body = ({ p, w, h, color, dur, time, uid }) => {
  /** 活站的 `$(e,t,n)`（clamp，bundle @595787）与 `Q(e)`（取小数，@583759）。 */
  const clampNum = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  const fracOf = (v: number) => v - Math.floor(v);
  // 活站 `n = [cloverFan, fan, coolingFan, ahuWheel, vortex, mixing, stirrer].includes(kind)`
  // ——七族里 `stirrer` **也在**此列（它的立轴纵向基准同样是 `w`，不是 `h`）。
  const fanLike =
    p.key === "cloverFan" ||
    p.key === "fan" ||
    p.key === "coolingFan" ||
    p.key === "ahuWheel" ||
    p.key === "stirrer";
  /** fan-like ⇒ 纵向基准 `u = w`；其余 `u = h`。七族的圆心都在 `u/2`。 */
  const u = fanLike ? w : h;
  const mid = u / 2;
  const centerX = w / 2;
  const down = (p.effectDirection ?? "up") === "down";
  /** `deg = g × rate`，`g = t × speed` ⇒ 周期 = `360 / (rate × speed)`；我方 `dur` = `1.6 / speed`。 */
  const turn = (rate: number) => 360 / (rate * SGUE_ANIMATION_BASE_SECONDS);
  const spin = (seconds: number, rev: boolean): CSSProperties =>
    timingStyle({
      name: rev ? "sgue-anim-spin-rev" : "sgue-anim-spin",
      duration: dur * seconds,
      delay: -(time ?? 0),
      paused: time !== null || !p.playing,
      reverse: rev ? !p.reverse : p.reverse,
      loop: p.loop,
    });
  const sid = safeId(uid);

  /* 5.1 空压齿轮转动：两条螺线槽带 ＋ 两枚齿轮（用户点名的「空压机齿轮」） ------- */
  if (p.key === "compressorRotor") {
    const metalId = `${sid}-rotor-metal`;
    const edgeId = `${sid}-rotor-edge`;
    const bandX = w * 0.12; // 活站 `o = r + l*.12`
    const bandW = w * 0.7; // 活站 `c = l*.7`
    const amp = u * 0.17; // 活站 `d = u*.17`
    const grooves = Math.round(clampNum(p.density, 3, 12));
    /* 齿廓（活站 `m`）：80 点 polygon，`n%4 ∈ {1,2}` 的 20 个点伸到 R，其余到 0.84R ⇒ 20 齿。 */
    const gear = (gx: number, gy: number, radius: number, rev: boolean, keyName: string) => (
      <g key={keyName} style={spin(turn(360), rev)}>
        <polygon
          points={Array.from({ length: 80 }, (_, k) => {
            const a = (k / 80) * Math.PI * 2;
            const rr = radius * (k % 4 === 1 || k % 4 === 2 ? 1 : 0.84);
            return `${gx + Math.cos(a) * rr},${gy + Math.sin(a) * rr}`;
          }).join(" ")}
          fill={`url(#${metalId})`}
          stroke="#e0eff8"
          strokeWidth={Math.max(0.6, w * 0.002)}
        />
        <circle cx={gx} cy={gy} r={radius * 0.62} fill="#34414e" stroke={color} strokeWidth={radius * 0.08} />
        {Array.from({ length: 6 }, (_, k) => {
          const a = (k * Math.PI) / 3;
          return (
            <circle
              key={`bolt-${k}`}
              cx={gx + Math.cos(a) * radius * 0.44}
              cy={gy + Math.sin(a) * radius * 0.44}
              r={radius * 0.09}
              fill="#0b1720"
              stroke="#aabac4"
              strokeWidth={0.8}
            />
          );
        })}
        <circle cx={gx} cy={gy} r={radius * 0.22} fill={`url(#${edgeId})`} />
      </g>
    );
    /* 螺线槽（活站 `h`）：每条槽 65 采样点，相位余弦 > 0 的点连成折线、其余断开。 */
    const band = (bandY: number, dirSign: 1 | -1, keyName: string) => {
      const coils = Array.from({ length: grooves }, (_, gi) => {
        const a0 = (gi / grooves) * Math.PI * 2;
        let d = "";
        let open = false;
        for (let k = 0; k < 65; k++) {
          const t = k / 64;
          const phase = a0 + t * Math.PI * 3.4;
          if (Math.cos(phase) > 0) {
            d += `${open ? " L " : " M "}${bandX + t * bandW} ${bandY + Math.sin(phase) * amp}`;
            open = true;
          } else {
            open = false;
          }
        }
        return d;
      });
      /* ⚠ 活站这条带**不套 `<g>`**（`g` 计数只有两枚齿轮那两个）⇒ 这里返回带 key 的元素数组。 */
      return [
        <rect key={`${keyName}-rail`} x={w * 0.02} y={bandY - amp * 0.3} width={w * 0.94} height={amp * 0.6} rx={amp * 0.15} fill={`url(#${metalId})`} stroke="#809aaa" strokeWidth={1} />,
        <rect key={`${keyName}-bed`} x={bandX} y={bandY - amp} width={bandW} height={amp * 2} rx={amp * 0.52} fill={`url(#${metalId})`} stroke="#d6e8f2" strokeWidth={Math.max(0.8, w * 0.002)} />,
        ...coils.flatMap((d, gi) => [
          <path key={`${keyName}-coil-dark-${gi}`} d={d} fill="none" stroke="#233440" strokeWidth={Math.max(2, u * 0.045)} strokeLinecap="round" />,
          <path key={`${keyName}-coil-edge-${gi}`} d={d} fill="none" stroke={`url(#${edgeId})`} strokeWidth={Math.max(1, u * 0.023)} strokeLinecap="round" />,
        ]),
        <ellipse key={`${keyName}-disc`} cx={bandX} cy={bandY} rx={amp * 0.28} ry={amp * 0.93} fill={`url(#${metalId})`} stroke="#c8dce9" />,
        gear(w * 0.86, bandY, u * 0.185, (down ? -1 : 1) * dirSign < 0, `${keyName}-gear`),
      ];
    };
    return (
      <>
        <defs>
          <linearGradient id={metalId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop stopColor="#26333f" />
            <stop offset=".22" stopColor={color} />
            <stop offset=".42" stopColor="#f4fbff" />
            <stop offset=".57" stopColor={color} />
            <stop offset="1" stopColor="#25333f" />
          </linearGradient>
          <linearGradient id={edgeId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop stopColor="#ffffff" />
            <stop offset=".35" stopColor={color} />
            <stop offset="1" stopColor="#344555" />
          </linearGradient>
        </defs>
        {band(u * 0.32, 1, "band-top")}
        {band(u * 0.68, -1, "band-bottom")}
      </>
    );
  }

  /* 5.2 风机动画：5 片弯叶（`clamp(density,3,8)`）＋ 内环 ＋ 轮毂 ---------------- */
  if (p.key === "fan") {
    const n = Math.max(12, Math.min(w, u) * 0.43);
    const hub = Math.max(5, n * 0.14);
    const blades = Math.round(clampNum(p.density, 3, 8));
    const bladeLen = Math.max(4, n * (0.22 + p.amplitude * 0.005));
    return (
      <>
        <circle cx={centerX} cy={mid} r={n} fill={color} fillOpacity={0.07} stroke={color} strokeWidth={Math.max(2, n * 0.045)} strokeOpacity={0.7} />
        <circle cx={centerX} cy={mid} r={n * 0.82} fill="none" stroke={color} strokeWidth={Math.max(1.5, n * 0.025)} strokeDasharray={`${n * 0.2} ${n * 0.12}`} strokeDashoffset={0} opacity={0.5} />
        <g style={spin(turn(210), down)}>
          {Array.from({ length: blades }, (_, i) => (
            <path
              key={`blade-${i}`}
              d={`M ${centerX} ${mid - hub * 0.5} C ${centerX + bladeLen} ${mid - n * 0.28}, ${centerX + bladeLen * 0.78} ${mid - n * 0.78}, ${centerX} ${mid - n} C ${centerX - bladeLen * 0.22} ${mid - n * 0.62}, ${centerX - bladeLen * 0.26} ${mid - n * 0.24}, ${centerX} ${mid - hub * 0.5} Z`}
              fill={color}
              fillOpacity={0.78}
              stroke="#ffffff"
              strokeOpacity={0.28}
              strokeWidth={1}
              transform={`rotate(${(360 / blades) * i} ${centerX} ${mid})`}
            />
          ))}
          <circle cx={centerX} cy={mid} r={hub} fill="#ecfbff" stroke={color} strokeWidth={Math.max(2, hub * 0.34)} />
        </g>
      </>
    );
  }

  /* 5.3 冷却塔风扇 ／ 5.4 AHU风轮旋转：同一支代码，`ahuWheel` 换外壳与角度系数 ---- */
  if (p.key === "coolingFan" || p.key === "ahuWheel") {
    const ahu = p.key === "ahuWheel";
    const o = Math.max(14, Math.min(w, u) * (ahu ? 0.44 : 0.38));
    const blades = ahu ? Math.round(clampNum(p.density + 2, 6, 12)) : Math.round(clampNum(p.density, 4, 8));
    const lines = Math.max(3, Math.round(p.density / 2));
    const halfBlade = Math.max(4, o * 0.2);
    const reach = o * 0.9;
    return (
      <>
        {ahu ? (
          <rect x={centerX - o * 1.28} y={mid - o * 0.72} width={o * 2.56} height={o * 1.44} rx={o * 0.18} fill={color} fillOpacity={0.06} stroke={color} strokeOpacity={0.42} strokeWidth={Math.max(2, o * 0.045)} />
        ) : (
          <path
            d={`M ${centerX - o * 1.28} ${mid + o * 0.9} L ${centerX - o * 0.9} ${mid - o * 1.05} L ${centerX + o * 0.9} ${mid - o * 1.05} L ${centerX + o * 1.28} ${mid + o * 0.9} Z`}
            fill={color}
            fillOpacity={0.05}
            stroke={color}
            strokeOpacity={0.32}
            strokeWidth={Math.max(1.5, o * 0.035)}
          />
        )}
        <circle cx={centerX} cy={mid} r={o} fill={color} fillOpacity={0.06} stroke={color} strokeOpacity={0.5} strokeWidth={Math.max(2, o * 0.04)} />
        <g style={spin(turn(ahu ? 260 : 210), down)}>
          {Array.from({ length: blades }, (_, i) => (
            <path
              key={`blade-${i}`}
              d={`M ${centerX + halfBlade * 0.2} ${mid - o * 0.12} C ${centerX + halfBlade} ${mid - reach * 0.38}, ${centerX + halfBlade * 0.66} ${mid - reach * 0.82}, ${centerX} ${mid - reach} C ${centerX - halfBlade * 0.18} ${mid - reach * 0.58}, ${centerX - halfBlade * 0.14} ${mid - o * 0.2}, ${centerX + halfBlade * 0.2} ${mid - o * 0.12} Z`}
              fill={color}
              fillOpacity={0.72}
              stroke="#ffffff"
              strokeOpacity={0.28}
              strokeWidth={1}
              transform={`rotate(${(360 / blades) * i} ${centerX} ${mid})`}
            />
          ))}
          <circle cx={centerX} cy={mid} r={Math.max(5, o * 0.14)} fill="#ecfbff" stroke={color} strokeWidth={Math.max(2, o * 0.045)} />
        </g>
        {Array.from({ length: lines }, (_, k) => {
          const phase = fracOf(k / lines); // 活站 `Q(g*.38 + k/lines)`，`g = 0`
          const y = mid - o * 1.1 + ((k + 1) / (lines + 1)) * o * 2.2;
          return (
            <path
              key={`flow-${k}`}
              d={`M ${-8 + phase * w} ${y} L ${phase * w + o * 0.42} ${y}`}
              stroke={color}
              strokeWidth={Math.max(1.2, o * 0.025)}
              strokeLinecap="round"
              opacity={Math.sin(phase * Math.PI) * 0.52}
            />
          );
        })}
      </>
    );
  }

  /* 5.5 四叶风机：写死 4 片（与 `density` 无关）＋ 双层轮辋 ＋ 渐变叶 -------------- */
  if (p.key === "cloverFan") {
    const o = Math.min(w, u) * 0.44;
    const blade = `M ${centerX - o * 0.1} ${mid - o * 0.12} C ${centerX - o * 0.39} ${mid - o * 0.36}, ${centerX - o * 0.4} ${mid - o * 0.86}, ${centerX - o * 0.14} ${mid - o * 0.93} C ${centerX + o * 0.18} ${mid - o * 1.02}, ${centerX + o * 0.39} ${mid - o * 0.79}, ${centerX + o * 0.27} ${mid - o * 0.49} C ${centerX + o * 0.19} ${mid - o * 0.27}, ${centerX + o * 0.08} ${mid - o * 0.14}, ${centerX - o * 0.1} ${mid - o * 0.12} Z`;
    const bladeId = `${sid}-clover-blade`;
    const hubId = `${sid}-clover-hub`;
    return (
      <>
        <defs>
          <linearGradient id={bladeId} x1="0" y1="0" x2="1" y2=".5">
            <stop stopColor="#ffffff" />
            <stop offset=".4" stopColor={color} />
            <stop offset="1" stopColor="#657d88" />
          </linearGradient>
          <radialGradient id={hubId}>
            <stop stopColor="#f5ffff" />
            <stop offset=".65" stopColor={color} />
            <stop offset="1" stopColor="#526b78" />
          </radialGradient>
        </defs>
        <circle cx={centerX} cy={mid} r={o} fill="#0c1720" fillOpacity={0.75} stroke="#708994" strokeWidth={o * 0.055} />
        <circle cx={centerX} cy={mid} r={o * 0.94} fill="none" stroke="#020a10" strokeOpacity={0.6} strokeWidth={o * 0.035} />
        <g style={spin(turn(210), down)}>
          {Array.from({ length: 4 }, (_, i) => (
            <path
              key={`clover-${i}`}
              d={blade}
              transform={`rotate(${i * 90} ${centerX} ${mid})`}
              fill={`url(#${bladeId})`}
              stroke="#eaf6f8"
              strokeOpacity={0.55}
              strokeWidth={Math.max(0.5, o * 0.012)}
            />
          ))}
        </g>
        <circle cx={centerX} cy={mid} r={o * 0.17} fill={`url(#${hubId})`} stroke="#edfaff" strokeOpacity={0.5} strokeWidth={o * 0.018} />
      </>
    );
  }

  /* 5.6 刮泥机旋转：写死 2 臂（与 `density` 无关）＋ 池底弧 ---------------------- */
  if (p.key === "scraper") {
    const n = Math.min(w, u) * 0.42;
    const arm = (i: number) => (
      <g key={`arm-${i}`} transform={`rotate(${i * 180} ${centerX} ${mid})`}>
        <line x1={centerX} y1={mid} x2={centerX + n} y2={mid} stroke={color} strokeWidth={Math.max(3, n * 0.055)} strokeLinecap="round" />
        <path d={`M ${centerX + n * 0.58} ${mid} L ${centerX + n * 0.94} ${mid + n * 0.12}`} stroke="#eafcff" strokeOpacity={0.42} strokeWidth={Math.max(2, n * 0.035)} strokeLinecap="round" />
      </g>
    );
    return (
      <>
        <circle cx={centerX} cy={mid} r={n} fill={color} fillOpacity={0.05} stroke={color} strokeOpacity={0.32} strokeWidth={2} />
        <circle cx={centerX} cy={mid} r={n * 0.18} fill="#5b4f39" opacity={0.45} />
        <g style={spin(turn(95), false)}>
          {arm(0)}
          {arm(1)}
        </g>
        <path d={`M ${centerX - n * 0.7} ${mid + n * 0.55} Q ${centerX} ${mid + n * 0.7} ${centerX + n * 0.7} ${mid + n * 0.55}`} fill="none" stroke="#6d5f43" strokeWidth={Math.max(4, n * 0.08)} opacity={0.55} />
      </>
    );
  }

  /* 5.7 搅拌动画：立轴 ＋ 两片桨叶 ＋ 6 圈旋涡 ＋ 6 个气泡（`density` 推出） ------ */
  if (p.key === "stirrer") {
    const shaftTop = u * 0.06;
    const hubY = u * 0.58;
    const baseY = u * 0.86;
    const bladeW = Math.max(18, w * 0.28);
    const shaftHalf = Math.max(5, u * 0.035);
    const hubR = Math.max(4, Math.min(w, u) * 0.055);
    const tilt = 10 + p.amplitude * 0.18;
    const leftBlade = `M ${centerX - bladeW} ${hubY - shaftHalf} C ${centerX - bladeW * 0.62} ${hubY - shaftHalf * 2.2}, ${centerX - bladeW * 0.24} ${hubY - shaftHalf * 1.3}, ${centerX - hubR} ${hubY - shaftHalf * 0.24} L ${centerX - hubR} ${hubY + shaftHalf * 0.58} C ${centerX - bladeW * 0.28} ${hubY + shaftHalf * 1.25}, ${centerX - bladeW * 0.68} ${hubY + shaftHalf * 0.96}, ${centerX - bladeW} ${hubY + shaftHalf * 0.1} Z`;
    const rightBlade = `M ${centerX + bladeW} ${hubY + shaftHalf} C ${centerX + bladeW * 0.62} ${hubY + shaftHalf * 2.2}, ${centerX + bladeW * 0.24} ${hubY + shaftHalf * 1.3}, ${centerX + hubR} ${hubY + shaftHalf * 0.24} L ${centerX + hubR} ${hubY - shaftHalf * 0.58} C ${centerX + bladeW * 0.28} ${hubY - shaftHalf * 1.25}, ${centerX + bladeW * 0.68} ${hubY - shaftHalf * 0.96}, ${centerX + bladeW} ${hubY - shaftHalf * 0.1} Z`;
    const swirls = Math.round(clampNum(p.density, 3, 10));
    const bubbles = Math.max(5, swirls);
    return (
      <>
        <path d={`M ${centerX} ${shaftTop} L ${centerX} ${hubY}`} stroke="#eafcff" strokeWidth={Math.max(3, w * 0.035)} strokeLinecap="round" opacity={0.82} />
        <path d={`M ${centerX} ${shaftTop} L ${centerX} ${hubY}`} stroke={color} strokeWidth={Math.max(1.2, w * 0.012)} strokeLinecap="round" opacity={0.9} />
        <ellipse cx={centerX} cy={baseY} rx={w * 0.42} ry={Math.max(6, u * 0.055)} fill={color} opacity={0.12} />
        {Array.from({ length: swirls }, (_, k) => {
          const phase = fracOf(k / swirls); // 活站 `Q(g*.32 + k/swirls)`，`g = 0`
          const rx = w * (0.16 + phase * 0.3);
          const dash = Math.max(10, rx * 0.34);
          return (
            <ellipse
              key={`swirl-${k}`}
              cx={centerX}
              cy={hubY + u * (0.08 + phase * 0.22)}
              rx={rx}
              ry={Math.max(4, u * (0.035 + phase * 0.04))}
              fill="none"
              stroke={color}
              strokeWidth={Math.max(1.2, u * 0.011)}
              strokeLinecap="round"
              strokeDasharray={`${dash} ${dash * 0.62}`}
              strokeDashoffset={0}
              opacity={Math.sin(phase * Math.PI) * 0.64}
            />
          );
        })}
        {Array.from({ length: bubbles }, (_, k) => {
          const phase = fracOf(k * 0.217); // 活站 `Q(g*(.18+n*.006) + n*.217)`，`g = 0`
          const offset = ((k * 53) % 101) / 100 - 0.5;
          return (
            <circle
              key={`bubble-${k}`}
              cx={centerX + offset * w * 0.38 * (1 - phase * 0.25)}
              cy={baseY - phase * u * 0.28}
              r={Math.max(1.1, Math.min(w, u) * 0.012 + (k % 3) * 0.5)}
              fill={color}
              opacity={Math.sin(phase * Math.PI) * 0.38}
            />
          );
        })}
        <g style={spin(turn(360), down)}>
          <path d={leftBlade} fill={color} fillOpacity={0.78} stroke="#ffffff" strokeOpacity={0.36} strokeWidth={1} transform={`rotate(${-tilt} ${centerX} ${hubY})`} />
          <path d={rightBlade} fill={color} fillOpacity={0.66} stroke="#ffffff" strokeOpacity={0.3} strokeWidth={1} transform={`rotate(${-tilt} ${centerX} ${hubY})`} />
          <circle cx={centerX} cy={hubY} r={hubR} fill="#ecfbff" stroke={color} strokeWidth={Math.max(2, hubR * 0.42)} />
        </g>
      </>
    );
  }

  /* 5.8 兜底：`family: "rotate"` 当前只有上面 7 个 key，此支只为「将来新增 key 时不空白」。
     ⛔ 任何一族都不许再走这里（`p.tuning` 不是活站口径，见 G-A3 新口径）。 */
  const blades = Math.max(2, p.tuning.blades ?? 6);
  const cx = w / 2;
  const cy = h / 2;
  const r = Math.min(w, h) * 0.42;
  return (
    <>
      <defs>
        <radialGradient id={`${uid}-hub`}>
          <stop offset="0%" stopColor={withAlpha("#ffffff", 0.9)} />
          <stop offset="100%" stopColor={withAlpha(color, 0.55)} />
        </radialGradient>
      </defs>
      {p.tuning.meshed ? (
        <>
          <circle
            cx={cx - r * 0.72}
            cy={cy}
            r={r * 0.6}
            fill="none"
            stroke={withAlpha(color, 0.6)}
            strokeWidth={Math.max(1, r * 0.1)}
            strokeDasharray={`${(r * 0.22).toFixed(1)} ${(r * 0.16).toFixed(1)}`}
            style={spin(1.6, false)}
          />
          <circle
            cx={cx + r * 0.72}
            cy={cy}
            r={r * 0.6}
            fill="none"
            stroke={withAlpha(color, 0.6)}
            strokeWidth={Math.max(1, r * 0.1)}
            strokeDasharray={`${(r * 0.22).toFixed(1)} ${(r * 0.16).toFixed(1)}`}
            style={spin(1.6, true)}
          />
        </>
      ) : null}
      {/* Blades are laid out symmetrically about the hub, so `fill-box` + 50%/50%
          rotates exactly about the hub — no magic transform-origin numbers. */}
      <g transform={`translate(${cx.toFixed(1)} ${cy.toFixed(1)})`}>
        <g style={spin(1, false)}>
          {Array.from({ length: blades }, (_, i) => {
            const a = (i / blades) * Math.PI * 2;
            const bx = Math.cos(a) * r;
            const by = Math.sin(a) * r;
            const tx = Math.cos(a + 0.55) * r * 0.7;
            const ty = Math.sin(a + 0.55) * r * 0.7;
            return (
              <path
                key={`blade-${i}`}
                d={`M 0 0 Q ${bx.toFixed(1)} ${by.toFixed(1)} ${tx.toFixed(1)} ${ty.toFixed(1)} Z`}
                fill={withAlpha(color, 0.8)}
                stroke={withAlpha("#ffffff", 0.25)}
                strokeWidth={Math.max(0.4, r * 0.02)}
              />
            );
          })}
          {p.tuning.arm
            ? Array.from({ length: Math.max(2, blades) }, (_, i) => (
                <rect
                  key={`arm-${i}`}
                  x={0}
                  y={-r * 0.06}
                  width={r * 0.95}
                  height={Math.max(2, r * 0.12)}
                  rx={r * 0.05}
                  fill={withAlpha(color, 0.75)}
                  transform={`rotate(${((i / Math.max(2, blades)) * 360).toFixed(1)})`}
                />
              ))
            : null}
          <circle cx={0} cy={0} r={Math.max(2.4, r * 0.16)} fill={`url(#${uid}-hub)`} />
        </g>
      </g>
    </>
  );
};

/* ---- 6. 流动类：流道上的虚线 / 箭头 / 物料 ---------------------------- */

const flowBody: Body = ({ p, w, h, color, dur, time, uid }) => {
  const lanes = Math.max(1, p.tuning.lanes ?? 2);
  const dashLen = Math.max(6, w / 18);
  const gap = Math.max(3, (w / Math.max(2, p.density)) * 0.45);
  /** 逐元素动画（linear + `stagger` 时间偏移，与原写法一致）。 */
  const loop = (name: string, i: number, n: number, extra: CSSProperties): CSSProperties =>
    timingStyle({
      ...stagger(
        { name, duration: dur, delay: 0, paused: time !== null || !p.playing, reverse: p.reverse, loop: p.loop },
        i,
        n,
        time,
      ),
      extra,
    });

  /* 修复批12 ① — `液体绘制` 是唯一带 `tuning.chevrons` 的预设。原站本体四件套实测为：
     渐变液带（color/.8 → color/.6 @45% → #032b46/.92 @100%，竖直渐变）＋ 上沿 25 点波浪
     ＋ 2×density 条涟漪弧（#d6ffff sw1.08、opacity .035–.098）＋ density 个空心圆环
     （#d5ffff sw0.8、r≈0.9–1.9）。原站**没有 chevron 链**——旧实现画的是车道箭头，
     并排图里只剩两段淡虚线。 */
  /* 修复批34 ① — `风速动画`（airflow）原站本体是「1 条斜向渐隐色带 ＋ 9 条弓形气流条
     ＋ 14 条短横线」（四容器 S280×260 / W420×260 / L420×420 / H280×420 实测 census
     恒 `path 10 ＋ line 14`），与共用 chevrons 分支的 `液体绘制`/`风管送风粒子`/`空调送风`
     完全不同 ⇒ 按 key 早退隔离，chevrons 分支原样留给其余三个 key（不越界）。 */
  if (p.key === "airflow") {
    const bars = 9;
    const ticks = 14;
    const x0 = -16;
    const x2 = w + 18;
    const barY0 = (i: number): number => h * 0.5 - 3 + 0.75 * i;
    const barY2 = (i: number): number => h * 0.07 + h * 0.1075 * i;
    const at = (i: number, t: number): [number, number] => {
      const mt = 1 - t;
      const y0 = barY0(i);
      const y2 = barY2(i);
      return [
        mt * mt * x0 + 2 * mt * t * (w * 0.48) + t * t * x2,
        mt * mt * y0 + 2 * mt * t * ((y0 + y2) / 2) + t * t * y2,
      ];
    };
    return (
      <g key="airflow">
        <defs>
          <linearGradient id={`${uid}-fade`} x1="0%" y1="50%" x2="100%" y2="50%">
            <stop offset="0%" stopColor={color} stopOpacity={0.78} />
            <stop offset="62%" stopColor={color} stopOpacity={0.26} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
          <filter id={`${uid}-airglow`} x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="3" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        <path
          d={`M 0 ${px(h * 0.465)} L ${px(w)} ${px(h * 0.07)} L ${px(w)} ${px(h * 0.93)} L 0 ${px(h * 0.535)} Z`}
          fill={`url(#${uid}-fade)`}
          opacity={0.3}
          filter={`url(#${uid}-airglow)`}
        />
        {Array.from({ length: bars }, (_, i) => {
          const edge = Math.min(i, bars - 1 - i);
          return (
            <path
              key={`blast-${i}`}
              d={`M ${px(x0)} ${px(barY0(i))} Q ${px(w * 0.48)} ${px((barY0(i) + barY2(i)) / 2)} ${px(x2)} ${px(barY2(i))}`}
              fill="none"
              stroke={color}
              strokeWidth={px(1.2 + 0.6 * edge)}
              opacity={px(0.34 + 0.105 * edge)}
              filter={`url(#${uid}-airglow)`}
            />
          );
        })}
        {Array.from({ length: ticks }, (_, i) => {
          const ray = i % 7;
          const tick = Math.floor(i / 7);
          const [gx, gy] = at(ray + 1, tick === 0 ? 0.35 : 0.62);
          const len = (0.028 + 0.0072 * tick) * w;
          const w3 = i % 3;
          return (
            <line
              key={`gust-${i}`}
              x1={px(gx - len / 2)}
              y1={px(gy)}
              x2={px(gx + len / 2)}
              y2={px(gy)}
              stroke={color}
              strokeWidth={px(w3 === 0 ? 1 : w3 === 1 ? 1.45 : 1.9)}
              strokeLinecap="round"
              opacity={px(0.16 + 0.06 * (i % 7))}
              style={loop("sgue-anim-travel", i, ticks, vars({ "--sgue-tx": `${px(w * 0.85)}px` }))}
            />
          );
        })}
      </g>
    );
  }

  if (p.tuning.chevrons) {
    const waveAmp = Math.max(1.5, p.amplitude * 0.4);
    const liquidLevel = p.key === "liquidDraw" && p.liquidLevel != null ? frac(p.liquidLevel / 100) : null;
    const topY = Math.max(waveAmp + 0.5, liquidLevel === null ? h * 0.06 : h * (1 - liquidLevel));
    const seg = 64;
    const surface = Array.from({ length: seg + 1 }, (_, k) => {
      const x = (k / seg) * w;
      const y = topY + Math.sin((k / seg) * Math.PI * 4) * waveAmp;
      return `${k === 0 ? "M" : "L"} ${px(x)} ${px(y)}`;
    }).join(" ");
    const outline = `${surface} L ${px(w)} ${px(h)} L 0 ${px(h)} Z`;
    const ripples = Math.max(2, Math.round(p.density * 2));
    const rings = Math.max(1, Math.round(p.density));
    const drain = p.key === "liquidDraw" && p.effectDirection === "down";
    const bob = loop(
      drain ? "sgue-anim-drain" : "sgue-anim-surface",
      0,
      1,
      drain
        ? vars({ "--sgue-amp": `${px(waveAmp)}px`, "--sgue-drain": `${px(h - topY)}px` })
        : vars({ "--sgue-amp": `${px(waveAmp)}px` }),
    );
    return (
      <g key="liquid">
        <defs>
          <linearGradient id={`${uid}-water`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={color} stopOpacity={0.8} />
            <stop offset="45%" stopColor={color} stopOpacity={0.6} />
            <stop offset="100%" stopColor="#032b46" stopOpacity={0.92} />
          </linearGradient>
          <clipPath id={`${uid}-waterclip`}>
            <path d={outline} />
          </clipPath>
        </defs>
        <path d={outline} fill={`url(#${uid}-water)`} style={bob} />
        <g clipPath={`url(#${uid}-waterclip)`}>
          {Array.from({ length: ripples }, (_, i) => {
            const dx = 8 + (i % 4) * 6;
            const span = Math.max(4, w * 0.9 - 2 * dx);
            const x0 = w * 0.05 + (((i * 37) % 89) / 100) * span;
            const y0 = topY + 8 + (((i * 53) % 83) / 100) * Math.max(4, h - topY - 16);
            return (
              <path
                key={`ripple-${i}`}
                d={`M ${px(x0)} ${px(y0)} Q ${px(x0 + dx)} ${px(y0 + (i % 3) - 1)} ${px(x0 + 2 * dx)} ${px(y0)}`}
                fill="none"
                stroke="#d6ffff"
                strokeWidth={1.08}
                opacity={0.035 + (i % 7) * 0.009}
              />
            );
          })}
          {Array.from({ length: rings }, (_, i) => {
            /* 修复批19 —— 圆环的纵向落点必须留在框内。旧式
               `topY + 10 + frac * max(4, h - topY - 20)` 的余量是硬编码的：在 h≈14 的细长条上
               span 被 Math.max 夹成 4，`cy` 落到 13.3…17.3（h = 14）⇒ 3 个圆环 8/8 相位整个落在
               框下沿之外；原站同参数导出里 6 环 cy ≤ 0.99h（相对框顶 6.89…13.84）⇒ 原站不会出框，
               属分叉。`sgue-anim-ripple` 只做 scale（圆心不动）⇒ 把 `cy` 夹进 `[topY + r, h - r]`
               即可保证任何相位都在框内。用「夹」而不用「重排」：其余三个走同一分支的 chevron 族
               （ductAir / hvacAir / airflow，h 远大于 14）算出的 `cy` 本来就落在夹取区间内 ⇒ 逐字节不变。 */
            /* 修复批34 ⑥ — 环基准与序列律按原站三区域实测校正（`F13 ⑧` 多尺寸判定）：
               区域 720×240 ⇒ `1.2/1.6464/2.0928/2.5392/1.5456/1.992`；区域 400×400 ⇒
               `2.0/2.744/3.488/4.232/2.576/3.32`；区域 200×600（min=200）⇒
               `1.0/1.372/1.744/2.116/1.288/1.66`。
               ⇒ 基准 = **`0.005·min(w, h)`**（1.2 / 2.0 / 1.0 三点吻合；若取 `0.005·h`
               则第三档应是 3.0，实测 1.0 ⇒ 排除 h 基准）；
               索引律 = `base·(1 + 0.372·(i%4) + 0.288·floor(i/4))`（i=0..5 六值逐个精确复现）。
               旧律 `0.9·(1+0.372·floor(i/2))·(i%2?1.288:1)` 第 4/5 项给出 2.1206/2.0215
               与原站 1.992/1.66 不符 ⇒ 只改基准常量是不够的，两处同时按实测落码。 */
            const ringBase = p.key === "liquidDraw" ? 0.005 * Math.min(w, h) : 0.9;
            const r =
              p.key === "liquidDraw"
                ? ringBase * (1 + 0.372 * (i % 4) + 0.288 * Math.floor(i / 4))
                : ringBase * (1 + 0.372 * Math.floor(i / 2)) * (i % 2 === 0 ? 1 : 1.288);
            const yLo = topY + r;
            const yHi = Math.max(yLo, h - r);
            const cy = Math.min(Math.max(topY + 10 + (((i * 47) % 83) / 100) * Math.max(4, h - topY - 20), yLo), yHi);
            return (
              <circle
                key={`ring-${i}`}
                cx={px(w * (0.06 + (((i * 29) % 88) / 100) * 0.88))}
                cy={px(cy)}
                r={px(r)}
                fill="none"
                stroke="#d5ffff"
                strokeWidth={0.8}
                style={loop("sgue-anim-ripple", i, rings, {})}
              />
            );
          })}
        </g>
        <path d={surface} fill="none" stroke="#d7ffff" strokeWidth={1.62} opacity={0.75} style={bob} />
      </g>
    );
  }

  /* 修复批12 ② — 原站 `格栅循环`（screenLoop）本体是「面板框 ＋ 2 条斜轨 ＋ density 条带
     辉光的斜条」交叉格栅网；同族的 `栅渣输送`（screenWaste）/`物料输送`（material）原站
     仍是传送带＋旋转料块风格，⛔ 不能一起改 ⇒ 只有 screenLoop 走这条分支。 */
  /* 修复批29 — 数值基准按原站两容器实测校正：`rx` 是**常数 8**（280×260 / 420×260 /
     280×420 / 420×420 四种容器实测全 8），面板框与斜条的 `stroke-width` 是 **w 基准**
     （0.018w / 0.02w），框描边另有 `stroke-opacity .34`。task-129 曾把这两行写成 h 基准
     ——当时容器 w=300，0.02×300 与其读数偶然同值，实际公式是 w 基准。 */
  if (p.tuning.pellets && p.key === "screenLoop") {
    const bars = Math.max(2, Math.round(p.density));
    const step = h / Math.max(1, p.density);
    const yAt = (k: number): number => -h * 0.048 + k * step;
    return (
      <g key="grille">
        <defs>
          <filter id={`${uid}-grilleglow`} x="-60%" y="-60%" width="220%" height="220%">
            <feGaussianBlur stdDeviation="3" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        <rect
          x={px(w * 0.1)}
          y={px(h * 0.08)}
          width={px(w * 0.8)}
          height={px(h * 0.84)}
          rx={8}
          fill={withAlpha(color, 0.05)}
          stroke={withAlpha(color, 0.018)}
          strokeWidth={2}
        />
        <path
          d={`M ${px(w * 0.18)} ${px(h * 0.1)} L ${px(w * 0.42)} ${px(h * 0.9)} M ${px(w * 0.58)} ${px(h * 0.1)} L ${px(w * 0.82)} ${px(h * 0.9)}`}
          fill="none"
          stroke="#eafcff"
          strokeOpacity={0.34}
          strokeWidth={w * 0.018}
        />
        {Array.from({ length: bars }, (_, k) => (
          <line
            key={`bar-${k}`}
            x1={px(w * 0.18)}
            y1={px(yAt(k))}
            x2={px(w * 0.82)}
            y2={px(yAt(k) - h * 0.12)}
            stroke={color}
            strokeWidth={w * 0.02}
            strokeLinecap="round"
            opacity={0.76}
            filter={`url(#${uid}-grilleglow)`}
            style={loop("sgue-anim-ladder", k, bars, vars({ "--sgue-step": `${px(step)}px` }))}
          />
        ))}
      </g>
    );
  }

  /* 修复批34 ② — `物料输送`（material）原站本体是「传送带上一排旋转方料块 ＋ 若干气泡」
     （两容器 S280×260 / L420×420 实测 census 恒 `rect 40 ＋ circle 8`、**无 line**），
     与 pellets 兜底（每 lane 一条横线 ＋ 宽扁料块）完全不同 ⇒ 按 key 早退隔离。 */
  if (p.key === "material") {
    const sizes = [4.4, 5.5, 6.6, 7.7, 8.8, 9.9, 11];
    const sizeOrder = [0, 2, 4, 6, 1, 3, 5];
    const laneCount = 5;
    const perLane = 8;
    return (
      <g key="material">
        {Array.from({ length: laneCount * perLane }, (_, i) => {
          const lane = Math.floor(i / perLane);
          const k = i % perLane;
          /* sizes / sizeOrder 长度均为 7，i%7 必命中 */
          const size = sizes[sizeOrder[i % 7]!]!;
          const cx = px(w * (0.86 - 0.038 * k));
          const cy = px(h * (0.2567 + 0.0912 * lane + 0.0057 * k));
          return (
            <g key={`grain-${i}`} transform={`translate(${cx} ${cy})`}>
              <g
                style={timingStyle({
                  ...stagger(
                    { name: "sgue-anim-spin", duration: dur, delay: 0, paused: time !== null || !p.playing, reverse: p.reverse, loop: p.loop },
                    i,
                    laneCount * perLane,
                    time,
                  ),
                  extra: vars({ "--sgue-open": `${(119.213 * i).toFixed(1)}deg` }),
                })}
              >
                <rect
                  x={px(-size / 2)}
                  y={px(-size / 2)}
                  width={size}
                  height={size}
                  rx={px(size * 0.175)}
                  fill={color}
                  stroke="#fff4d0"
                  strokeWidth={0.7}
                  strokeOpacity={0.42}
                  opacity={px(0.72 + 0.28 * (((i * 5) % 9) / 8))}
                />
              </g>
            </g>
          );
        })}
        {Array.from({ length: 8 }, (_, j) => (
          <circle
            key={`bubble-${j}`}
            cx={px(w * (0.0865 + 0.173 * j))}
            cy={px(h * 0.4)}
            r={[1, 2, 3][j % 3]}
            fill={color}
            opacity={px(0.08 + 0.22 * ((j % 4) / 3))}
          />
        ))}
      </g>
    );
  }

  /* 修复批34 ③ — `栅渣输送`（screenWaste）原站本体是「两条同轨横带 ＋ 一排旋转渣块」
     （两容器实测 census 恒 `path 2 ＋ rect 16`、**无 line/circle**），与 pellets 兜底不同
     ⇒ 亦按 key 早退隔离（与 material 互为探针：任一侧被带动即为红）。 */
  if (p.key === "screenWaste") {
    const rail = `M ${px(w * 0.06)} ${px(h * 0.58)} H ${px(w * 0.94)}`;
    const classes: [number, number][] = [
      [6, 4.2],
      [8, 5.6],
      [10, 7],
      [12, 8.4],
    ];
    return (
      <g key="screenWaste">
        <path d={rail} fill="none" stroke="#6c5f45" strokeWidth={px(h * 0.16)} strokeLinecap="round" opacity={0.7} />
        <path d={rail} fill="none" stroke={color} strokeWidth={px(h * 0.025)} strokeLinecap="round" opacity={0.8} />
        {Array.from({ length: 16 }, (_, i) => {
          /* classes 长度 4，i%4 必命中 */
          const [bw, bh] = classes[i % 4]!;
          const cx = px(w * (0.08 + 0.056 * i));
          const cy = px(h * (0.5 + 0.02 * (i % 4)));
          return (
            <g key={`slag-${i}`} transform={`translate(${cx} ${cy})`}>
              <g
                style={timingStyle({
                  ...stagger(
                    { name: "sgue-anim-spin", duration: dur, delay: 0, paused: time !== null || !p.playing, reverse: p.reverse, loop: p.loop },
                    i,
                    16,
                    time,
                  ),
                  extra: vars({ "--sgue-open": `${(31 * i).toFixed(1)}deg` }),
                })}
              >
                <rect
                  x={px(-bw / 2)}
                  y={px(-bh / 2)}
                  width={bw}
                  height={bh}
                  rx={1.5}
                  fill={color}
                  opacity={[0.55, 0.67, 0.79][i % 3]}
                />
              </g>
            </g>
          );
        })}
      </g>
    );
  }

  return (
    <>
      {Array.from({ length: lanes }, (_, i) => {
        const y = ((i + 0.5) / lanes) * h;
        const laneColor = withAlpha(color, 0.85 - i * 0.08);
        /* `sgue-anim-slide-x` runs from `base - travel` to `base`, so the base
           belongs at the lane end: the opaque window (15%..85%) then lands in
           0..w instead of sliding past the clip box. */
        if (p.tuning.pellets) {
          const pellets = Math.max(2, Math.round(p.density / lanes));
          return (
            <g key={`lane-${i}`}>
              <line x1={0} y1={y} x2={w} y2={y} stroke={withAlpha(color, 0.2)} strokeWidth={Math.max(1, h * 0.02)} />
              {Array.from({ length: pellets }, (_, k) => (
                <rect
                  key={`pellet-${i}-${k}`}
                  x={w}
                  y={y - Math.max(1.5, h * 0.03)}
                  width={Math.max(3, w * 0.05)}
                  height={Math.max(3, h * 0.06)}
                  rx={Math.max(1, h * 0.015)}
                  fill={laneColor}
                  style={timingStyle({
                    ...stagger(
                      { name: "sgue-anim-slide-x", duration: dur, delay: 0, paused: time !== null || !p.playing, reverse: p.reverse, loop: p.loop },
                      k,
                      pellets,
                      time,
                    ),
                    extra: vars({ "--sgue-travel": `${(w * 1.15).toFixed(1)}px` }),
                  })}
                />
              ))}
            </g>
          );
        }
        return (
          <line
            key={`lane-${i}`}
            x1={0}
            y1={y}
            x2={w}
            y2={y}
            stroke={laneColor}
            strokeWidth={Math.max(1.6, h * 0.05)}
            strokeLinecap="round"
            strokeDasharray={`${dashLen.toFixed(1)} ${gap.toFixed(1)}`}
            style={timingStyle({
              name: "sgue-anim-dash",
              duration: dur,
              delay: -(time ?? 0),
              paused: time !== null || !p.playing,
              reverse: p.reverse,
              loop: p.loop,
              extra: vars({ "--sgue-dash": `${(dashLen + gap).toFixed(1)}px` }),
            })}
          />
        );
      })}
    </>
  );
};

/* ---- 7. 脉动类：同心环 / 呼吸发光 / 旋转光束 / 色相循环 ---------------- */

const pulseBody: Body = ({ p, w, h, color, dur, time, uid }) => {
  const rings = p.tuning.rings ?? 0;
  const beams = p.tuning.beams ?? 0;
  const cx = w / 2;
  const cy = h / 2;
  const maxR = Math.min(w, h) * 0.48;
  const breathe = timingStyle({
    name: "sgue-anim-breathe",
    duration: dur,
    delay: -(time ?? 0),
    paused: time !== null || !p.playing,
    reverse: p.reverse,
    loop: p.loop,
    timing: "ease-in-out",
    extra: vars({ "--sgue-breathe": `${(1 + p.amplitude / 60).toFixed(3)}` }),
  });
  return (
    <>
      <defs>
        <radialGradient id={`${uid}-pulse`}>
          <stop offset="0%" stopColor={withAlpha(color, 0.85)} />
          <stop offset="70%" stopColor={withAlpha(color, 0.18)} />
          <stop offset="100%" stopColor={withAlpha(color, 0)} />
        </radialGradient>
      </defs>
      <g style={breathe}>
        <circle cx={cx} cy={cy} r={maxR} fill={`url(#${uid}-pulse)`} />
      </g>
      {p.tuning.hueCycle ? (
        <g style={{ ...breathe, animationName: "sgue-anim-hue", animationDuration: `${(dur * 3).toFixed(3)}s`, transformBox: "view-box" }}>
          <circle cx={cx} cy={cy} r={maxR * 0.78} fill="none" stroke={withAlpha(color, 0.55)} strokeWidth={Math.max(1.4, maxR * 0.1)} />
        </g>
      ) : null}
      {Array.from({ length: rings }, (_, i) => (
        <circle
          key={`ring-${i}`}
          cx={cx}
          cy={cy}
          r={maxR}
          fill="none"
          stroke={withAlpha(color, 0.7)}
          strokeWidth={Math.max(1, maxR * 0.06)}
          style={timingStyle(stagger({ name: "sgue-anim-ring", duration: dur, delay: 0, paused: time !== null || !p.playing, reverse: false, loop: p.loop }, i, rings, time))}
        />
      ))}
      {beams > 0 ? (
        <g transform={`translate(${cx.toFixed(1)} ${cy.toFixed(1)})`}>
          <g
            style={timingStyle({
              name: "sgue-anim-beam",
              duration: dur * 1.2,
              delay: -(time ?? 0),
              paused: time !== null || !p.playing,
              reverse: p.reverse,
              loop: p.loop,
            })}
          >
            {Array.from({ length: beams }, (_, i) => {
              const a = (i / beams) * Math.PI * 2;
              return (
                <line
                  key={`beam-${i}`}
                  x1={0}
                  y1={0}
                  x2={Math.cos(a) * maxR}
                  y2={Math.sin(a) * maxR}
                  stroke={withAlpha(color, 0.55)}
                  strokeWidth={Math.max(1, maxR * 0.05)}
                  strokeLinecap="round"
                />
              );
            })}
          </g>
        </g>
      ) : null}
    </>
  );
};

/* ---- 8. 火焰类 -------------------------------------------------------- */

const flameBody: Body = ({ p, w, h, color, dur, time, uid }) => {
  /* 修复批29 ③ — 原站 `火焰动画`（fire）是 **8 条舌** ＋ 1 个底面椭圆；底面
     `rx = 0.3872w`（280 容器实测 108.416）、`ry = 0.035h`（9.1）、`fill #fff3b0`。
     旧实现是 3 条舌、底面 `rx = 0.28w`／`ry = 0.06h`／`fill = withAlpha(color, .75)`。 */
  const isFire = p.key === "fire";
  const tongues = isFire ? 8 : Math.max(1, p.tuning.tongues ?? 3);
  return (
    <>
      <defs>
        <linearGradient id={`${uid}-flame`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0%" stopColor={withAlpha(color, 0.95)} />
          <stop offset="55%" stopColor={withAlpha(color, 0.6)} />
          <stop offset="100%" stopColor={withAlpha(color, 0)} />
        </linearGradient>
      </defs>
      {Array.from({ length: tongues }, (_, i) => {
        const cx = ((i + 0.5) / tongues) * w;
        const half = (w / tongues) * (isFire ? 1.8 : 0.44);
        const tongueH = h * (0.6 + ((i * 13) % 5) / 16);
        return (
          <path
            key={`tongue-${i}`}
            d={`M ${(cx - half).toFixed(1)} ${h} C ${(cx - half * 0.4).toFixed(1)} ${(h - tongueH * 0.45).toFixed(1)} ${(cx - half * 0.7).toFixed(1)} ${(h - tongueH * 0.8).toFixed(1)} ${cx.toFixed(1)} ${(h - tongueH).toFixed(1)} C ${(cx + half * 0.7).toFixed(1)} ${(h - tongueH * 0.8).toFixed(1)} ${(cx + half * 0.4).toFixed(1)} ${(h - tongueH * 0.45).toFixed(1)} ${(cx + half).toFixed(1)} ${h} Z`}
            fill={`url(#${uid}-flame)`}
            style={timingStyle({
              ...stagger(
                { name: "sgue-anim-flicker", duration: dur * (0.85 + ((i * 11) % 5) / 12), delay: 0, paused: time !== null || !p.playing, reverse: false, loop: p.loop },
                i,
                tongues,
                time,
              ),
              origin: "50% 100%",
              timing: "ease-in-out",
              extra: vars({ "--sgue-amp": `${p.amplitude.toFixed(1)}px` }),
            })}
          />
        );
      })}
      <ellipse
        cx={w / 2}
        cy={h}
        rx={isFire ? w * 0.3872 : w * 0.28}
        ry={isFire ? h * 0.035 : Math.max(1.5, h * 0.06)}
        fill={isFire ? "#fff3b0" : withAlpha(color, 0.75)}
      />
    </>
  );
};

/* ---- 9. 往复类：风阀开合 / 压滤机压紧松开 ------------------------------ */

const mechanicalBody: Body = ({ p, w, h, color, dur, time }) => {
  const leaves = Math.max(1, p.tuning.leaves ?? 2);
  const open = Math.max(4, p.amplitude);
  const pressing = p.key === "filterPress";
  const plateH = px(Math.max(3, h * 0.1));
  return (
    <>
      {Array.from({ length: leaves }, (_, i) => {
        const y = ((i + 0.5) / leaves) * h;
        if (pressing) {
          return (
            <g key={`plates-${i}`}>
              <rect x={w * 0.08} y={y - plateH * 1.4} width={w * 0.07} height={plateH * 2.8} fill={withAlpha(color, 0.5)} />
              <rect x={w * 0.86} y={y - plateH * 1.4} width={w * 0.07} height={plateH * 2.8} fill={withAlpha(color, 0.5)} />
              <rect
                x={w * 0.4}
                y={y - plateH / 2}
                width={w * 0.2}
                height={plateH}
                rx={Math.max(1, h * 0.02)}
                fill={withAlpha(color, 0.9)}
                style={timingStyle({
                  name: "sgue-anim-press",
                  duration: dur,
                  delay: -(time ?? 0),
                  paused: time !== null || !p.playing,
                  reverse: p.reverse,
                  loop: p.loop,
                  timing: "ease-in-out",
                  extra: vars({ "--sgue-travel": `${Math.min(w * 0.28, p.amplitude * 1.4).toFixed(1)}px` }),
                })}
              />
            </g>
          );
        }
        return (
          <g key={`leaves-${i}`}>
            <rect
              x={w * 0.04}
              y={y - plateH / 2}
              width={w * 0.4}
              height={plateH}
              rx={Math.max(1, h * 0.02)}
              fill={withAlpha(color, 0.9)}
              style={timingStyle({
                name: "sgue-anim-leaf",
                duration: dur,
                delay: -(time ?? 0),
                paused: time !== null || !p.playing,
                reverse: p.reverse,
                loop: p.loop,
                timing: "ease-in-out",
                origin: "0% 50%",
                extra: vars({ "--sgue-open": `${open.toFixed(1)}deg` }),
              })}
            />
            <rect
              x={w * 0.56}
              y={y - plateH / 2}
              width={w * 0.4}
              height={plateH}
              rx={Math.max(1, h * 0.02)}
              fill={withAlpha(color, 0.9)}
              style={timingStyle({
                name: "sgue-anim-leaf",
                duration: dur,
                delay: -(time ?? 0),
                paused: time !== null || !p.playing,
                reverse: p.reverse,
                loop: p.loop,
                timing: "ease-in-out",
                origin: "100% 50%",
                extra: vars({ "--sgue-open": `${(-open).toFixed(1)}deg` }),
              })}
            />
          </g>
        );
      })}
    </>
  );
};

/* ---- 10. 渗透类：膜层 + 穿过膜层的渗透点 ------------------------------ */

const filterBody: Body = ({ p, w, h, color, dur, time, uid }) => {
  /* 修复批34 ④ — `膜过滤渗透`（membraneFilter）原站本体是「1 个膜框 ＋ 8 条竖流线 ＋
     16 个斜向点链（r 为绝对常数 1.8/2.3/2.8）＋ 1 条渗透贝塞尔曲线」，与同族 `filterMix`
     共用的「横带 ＋ 横虚线 ＋ 均一点阵」完全不同 ⇒ 按 key 早退隔离
     （两容器 S280×260 / L420×420 实测 census 恒 `rect 1 ＋ line 8 ＋ circle 16 ＋ path 1`）。 */
  if (p.key === "membraneFilter") {
    const rSeeds = [1.8, 2.3, 2.8];
    return (
      <g key="membrane">
        <defs>
          <filter id={`${uid}-memglow`} x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="1.6" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        <rect
          x={px(w * 0.08)}
          y={px(h * 0.08)}
          width={px(w * 0.84)}
          height={px(h * 0.84)}
          rx={8}
          fill={color}
          stroke={color}
          strokeWidth={2}
          strokeOpacity={0.3}
          opacity={0.05}
        />
        {Array.from({ length: 8 }, (_, i) => (
          <line
            key={`seep-${i}`}
            x1={px(w * (0.16 + 0.097143 * i))}
            y1={px(h * 0.12)}
            x2={px(w * (0.16 + 0.097143 * i))}
            y2={px(h * 0.88)}
            stroke="#eafcff"
            strokeWidth={px(w * 0.012)}
            strokeOpacity={0.38}
          />
        ))}
        {Array.from({ length: 16 }, (_, i) => {
          const tri = (i % 8) / 7;
          return (
            <circle
              key={`drop-${i}`}
              cx={px(w * (0.16 + 0.14 * Math.floor(i / 4) + 0.01 * (i % 4)))}
              cy={px(h * (0.14 + 0.0996 * (i % 4)))}
              r={rSeeds[i % 3]}
              fill={color}
              opacity={px(0.077 + 0.5 * (tri <= 0.5 ? tri * 2 : (1 - tri) * 2))}
              filter={`url(#${uid}-memglow)`}
              style={timingStyle({
                ...stagger(
                  { name: "sgue-anim-permeate", duration: dur * 0.9, delay: 0, paused: time !== null || !p.playing, reverse: false, loop: p.loop },
                  i,
                  16,
                  time,
                ),
                extra: vars({ "--sgue-travel": `${px(h * 0.34).toFixed(1)}px` }),
              })}
            />
          );
        })}
        <path
          d={`M ${px(w * 0.78)} ${px(h * 0.18)} C ${px(w * 0.96)} ${px(h * 0.34)} ${px(w * 0.72)} ${px(h * 0.62)} ${px(w * 0.92)} ${px(h * 0.84)}`}
          fill="none"
          stroke={color}
          strokeWidth={px(h * 0.018)}
          opacity={0.62}
          strokeLinecap="round"
          filter={`url(#${uid}-memglow)`}
        />
      </g>
    );
  }

  const dots = Math.max(2, Math.round(p.density * (p.tuning.permeate ?? 1)));
  const membraneY = px(h * 0.42);
  const travel = Math.max(6, h * 0.34);
  const bandH = Math.max(4, h * 0.08);
  return (
    <>
      <rect x={0} y={membraneY - bandH / 2} width={w} height={bandH} fill={withAlpha(color, 0.45)} />
      <line
        x1={0}
        y1={membraneY}
        x2={w}
        y2={membraneY}
        stroke={withAlpha(color, 0.95)}
        strokeWidth={Math.max(1.2, h * 0.02)}
        strokeDasharray="6 4"
        style={timingStyle({
          name: "sgue-anim-dash",
          duration: dur,
          delay: -(time ?? 0),
          paused: time !== null || !p.playing,
          reverse: p.reverse,
          loop: p.loop,
          extra: vars({ "--sgue-dash": "10px" }),
        })}
      />
      {Array.from({ length: dots }, (_, i) => (
        <circle
          key={`permeate-${i}`}
          cx={((i + 0.5) / dots) * w}
          cy={membraneY}
          r={Math.max(1.2, w * 0.012)}
          fill={withAlpha(color, 0.9)}
          style={timingStyle({
            ...stagger(
              { name: "sgue-anim-permeate", duration: dur * 0.9, delay: 0, paused: time !== null || !p.playing, reverse: false, loop: p.loop },
              i,
              dots,
              time,
            ),
            extra: vars({ "--sgue-travel": `${travel.toFixed(1)}px` }),
          })}
        />
      ))}
    </>
  );
};

/* ---- 11. 箭头类：沿 effectDirection 移动的箭头链 ---------------------- */

const arrowBody: Body = ({ p, w, h, color, dur, time, uid }) => {
  const dir = p.effectDirection;
  const span = p.amplitude + Math.min(w, h) * 0.5;
  const tx = dir === "left" ? -span : dir === "right" ? span : 0;
  const ty = dir === "up" ? -span : dir === "down" ? span : 0;
  /* 修复批34 ⑤ — 原站 `箭头动画`（arrow）本体**只有一个箭头剪影 ＋ 一条白色尾线**
     （四容器 S280×260 / W420×260 / L420×420 / H280×420 实测 census 恒
     `defs 1 ＋ linearGradient 1 ＋ stop 3 ＋ path 2`，无 rect/circle/line），
     不是 density 个菱形箭头链 ⇒ 旧实现整段替换。归一后的形状常量：
     箭尖 x 0.5w、右肩 0.93w@0.39h、内肩 0.62w@0.39h、C1 0.58w@0.58h、
     C2 0.68w@0.78h、底缘 0.96h、左底 0.07w@0.39h；轮廓 `stroke-width = 0.012·min(w,h)`
     （S 3.12 / L 5.04 四容器吻合）、尾线 `0.035w`（S 9.8 / L 14.7）、尾线 x 0.5w、
     y 0.655h→0.895h（长 0.24h）；渐变三档 `0%/48%/100% → opacity 1/0.72/0.04`。
     箭尖 y（实测四档 0.0637–0.071h）与底部两点 x 是活体相位 ⇒ 取确定性静态近似。 */
  return (
    <>
      <defs>
        <linearGradient id={`${uid}-arrow`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={1} />
          <stop offset="48%" stopColor={color} stopOpacity={0.72} />
          <stop offset="100%" stopColor={color} stopOpacity={0.04} />
        </linearGradient>
        <filter id={`${uid}-arrowglow`} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="3" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <g
        style={timingStyle({
          name: "sgue-anim-travel",
          duration: dur,
          delay: -(time ?? 0),
          paused: time !== null || !p.playing,
          reverse: p.reverse,
          loop: p.loop,
          extra: vars({ "--sgue-tx": `${tx.toFixed(1)}px`, "--sgue-ty": `${ty.toFixed(1)}px` }),
        })}
      >
        <path
          d={`M ${px(w * 0.5)} ${px(h * 0.066)} L ${px(w * 0.93)} ${px(h * 0.39)} L ${px(w * 0.62)} ${px(
            h * 0.39,
          )} C ${px(w * 0.58)} ${px(h * 0.58)} ${px(w * 0.68)} ${px(h * 0.78)} ${px(w * 0.75)} ${px(
            h * 0.96,
          )} L ${px(w * 0.25)} ${px(h * 0.96)} C ${px(w * 0.32)} ${px(h * 0.78)} ${px(w * 0.42)} ${px(
            h * 0.58,
          )} ${px(w * 0.38)} ${px(h * 0.39)} L ${px(w * 0.07)} ${px(h * 0.39)} Z`}
          fill={`url(#${uid}-arrow)`}
          stroke={color}
          strokeWidth={px(0.012 * Math.min(w, h))}
          strokeOpacity={0.4009}
          filter={`url(#${uid}-arrowglow)`}
        />
        <path
          d={`M ${px(w * 0.5)} ${px(h * 0.895)} L ${px(w * 0.5)} ${px(h * 0.655)}`}
          fill="none"
          stroke="#ffffff"
          strokeWidth={px(w * 0.035)}
          strokeLinecap="round"
          opacity={0.43}
          filter={`url(#${uid}-arrowglow)`}
        />
      </g>
    </>
  );
};

const FAMILY_BODIES: Record<SgueAnimationParams["family"], Body> = {
  level: levelBody,
  liquidBody: liquidBodyBody,
  bubbles: bubblesBody,
  drops: dropsBody,
  rotate: rotateBody,
  flow: flowBody,
  pulse: pulseBody,
  flame: flameBody,
  mechanical: mechanicalBody,
  filter: filterBody,
  arrow: arrowBody,
};

/* --------------------------------------------------------------- one effect */

export interface AnimationEffectGroupProps {
  effect: SgueAnimationEffectInput;
  /** Freeze at this second (frame capture / tests). `null` = animate live. */
  time?: number | null;
  /** Draw a hit rect + selection frame (the canvas wires `onSelect`). */
  interactive?: boolean;
  selected?: boolean;
  onSelect?: (id: string) => void;
  /** Backdrop colour used when `removeTranslucentBackground` is on. */
  solidBackground?: string;
  /**
   * Inject the keyframe block. Default `true` so a standalone group animates on
   * its own (exporter / smoke test); `AnimationLayer` passes `false` because it
   * already injects the identical block once for all of its children.
   */
  withKeyframes?: boolean;
}

/**
 * One effect = one clipped group. Exported so a harness (or the GIF/序列帧
 * exporter) can render a single animation in isolation and at a fixed `time`.
 */
export function AnimationEffectGroup({
  effect,
  time = null,
  interactive = false,
  selected = false,
  onSelect,
  solidBackground = "#0b111c",
  withKeyframes = true,
}: AnimationEffectGroupProps): ReactElement {
  const rawId = useId();
  const p = useMemo(() => normalizeAnimationEffect(effect), [effect]);
  const uid = `${safeId(rawId)}-${safeId(p.id)}`;
  /* 批62：wrapper 侧 defs 的 id **按活站 `Fs` 同式**命名 ——  `clip-`/`fade-`/`glow-` 前缀 ＋ 消毒后的**单元 id**
     （活站：`clip-${e.id.replace(/[^a-zA-Z0-9_-]/g,``)}` 等）。`uid` 仍带 `useId()` 层前缀，只供族分支体内部
     那些 `-levelglow`/`-grilleglow`/… id 用（branch 层本批逐字节不变）。 */
  const gid = safeId(p.id);
  const Body = FAMILY_BODIES[p.family];
  const paused = time !== null || !p.playing;

  /* The default region is the unit square; a custom polygon switches the clip. */
  const isUnitSquare =
    p.shapePoints.length === 4 &&
    p.shapePoints.every((pt, i) =>
      Math.abs(pt.x - [0, 1, 1, 0][i]!) < 1e-6 && Math.abs(pt.y - [0, 0, 1, 1][i]!) < 1e-6,
    );

  /* 触摸屏兼容：不透明底板 + 动画本身按 100% 输出（不再叠加半透明）。 */
  const plateOpaque = p.removeTranslucentBackground;
  const bodyOpacity = plateOpaque ? 1 : p.opacity;

  const filter = [p.hue ? `hue-rotate(${p.hue}deg)` : "", p.brightness !== 1 ? `brightness(${p.brightness})` : ""]
    .filter(Boolean)
    .join(" ");

  return (
    <g
      className="sgue-anim"
      data-anim-id={p.id}
      data-anim-key={p.key}
      data-anim-family={p.family}
      data-anim-time={time === null ? "live" : time.toFixed(3)}
      data-anim-opaque={plateOpaque ? "1" : "0"}
      transform={`translate(${px(p.x)} ${px(p.y)}) rotate(${px(p.rotation)} ${px(p.width / 2)} ${px(p.height / 2)})`}
      clipPath={`url(#clip-${gid})`}
      opacity={bodyOpacity}
    >
      {/* 批62（包装层对齐）：wrapper 侧 defs 三件套按活站 `Fs` 逐字对齐 ——
          ① `clip-<id>` clipPath；② `fade-<id>` linearGradient（活站 `p`，三档 stop `.78`/`.26`/`0`，x1 0% y1 50% x2 100% y2 50%）；
          ③ `glow-<id>` filter（活站 `f`，`x/y -50%`＋`w/h 200%`，`feGaussianBlur stdDeviation="3" result="blur"` ＋ `blur`/`SourceGraphic` 两路 `feMerge`）。
          活站 defs 的第四件 `alpha-<id>`（`removeTranslucentBackground` 的 `feComponentTransfer`，slope 1.8 intercept -.38）
          **本批不落**：我方仍是「不透明底板 `rect` ＋ opacity 1」那套机制（队长裁定四 ⇒ 报告「已知未补」）。
          另：`clip-path`／`opacity` 由内层 body 容器**上移到本根 `g`**（活站两属性同挂根 `g`）。
          副效应如实登记：交互/选中框 `rect` 也落进裁剪区（活站把它们放在 wrapper 之外的兄弟 `g`），
          单位矩形（默认）下为 no-op，自定义多边形单元下选中框会被裁到多边形内 —— 见报告 §未补项。
          defs 的 id 一律「前缀 ＋ 消毒后**单元 id**」（`gid`），与活站 `clip-`/`glow-`/`fade-`/`alpha-` 同式；
          带 `useId()` 层前缀的 `uid` 只留给族分支体内部的 `-levelglow`/`-grilleglow`/… 那些 id（branch 层本批不动）。 */}
      <defs>
        <clipPath id={`clip-${gid}`}>
          {isUnitSquare ? (
            <rect x={0} y={0} width={px(p.width)} height={px(p.height)} />
          ) : (
            <polygon points={p.shapePoints.map((pt) => `${(pt.x * p.width).toFixed(2)},${(pt.y * p.height).toFixed(2)}`).join(" ")} />
          )}
        </clipPath>

        <linearGradient id={`fade-${gid}`} x1="0%" y1="50%" x2="100%" y2="50%">
          <stop offset="0%" stopColor={p.color} stopOpacity=".78" />
          <stop offset="62%" stopColor={p.color} stopOpacity=".26" />
          <stop offset="100%" stopColor={p.color} stopOpacity="0" />
        </linearGradient>

        {/* 活站 `Fs` 体内 `filter="url(#glow-<id>)"` 共 52 处引用（`stirrer` 4／`mixing` 2／`fan` 2／`chilledWater` 3／…）。
            本批**只补定义**：引用落在族分支标记里 ⇒ 属**族级批**（C/E/D/G/F/B），见报告 §未补项。 */}
        <filter id={`glow-${gid}`} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="3" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {withKeyframes ? <style>{ANIMATION_KEYFRAMES}</style> : null}

      {plateOpaque ? <rect x={0} y={0} width={px(p.width)} height={px(p.height)} fill={solidBackground} /> : null}

      <g
        style={{
          filter: filter || undefined,
          animationDuration: `${p.durationSeconds.toFixed(3)}s`,
          animationIterationCount: p.loop ? "infinite" : "1",
          animationDelay: `${(-(time ?? 0)).toFixed(3)}s`,
          animationPlayState: paused ? "paused" : "running",
          animationDirection: p.reverse ? "reverse" : "normal",
        }}
      >
        {p.svg ? (
          <g dangerouslySetInnerHTML={{ __html: p.svg }} />
        ) : (
          <Body p={p} w={px(p.width)} h={px(p.height)} color={p.color} dur={p.durationSeconds} time={time} uid={uid} />
        )}
      </g>

      {interactive ? (
        <g>
          <rect
            x={0}
            y={0}
            width={p.width}
            height={p.height}
            fill="transparent"
            pointerEvents="all"
            onClick={(e) => {
              e.stopPropagation();
              onSelect?.(p.id);
            }}
          />
          {selected ? (
            <rect x={0} y={0} width={p.width} height={p.height} fill="none" stroke="#28dfff" strokeWidth={2} strokeDasharray="7 6" pointerEvents="none" />
          ) : null}
        </g>
      ) : null}
    </g>
  );
}

/* ------------------------------------------------------------- whole layer */

export interface AnimationLayerProps {
  /** Explicit effects; omit to render the project's own animation objects. */
  effects?: SgueAnimationEffectInput[];
  /** Freeze every animation at this second. */
  time?: number | null;
  interactive?: boolean;
  selectedIds?: string[];
  onSelect?: (id: string) => void;
  solidBackground?: string;
}

/**
 * The animation objects of the current project, as render input.
 *
 * The model already carries every effect field (optional except `type` and
 * `region`), so this is a straight projection — typed against
 * `SgueAnimationObject`, so a rename in `model.ts` fails the build here instead
 * of silently falling back to a default at runtime.
 */
function projectAnimations(objects: SgueObject[]): SgueAnimationEffectInput[] {
  return objects
    .filter((o): o is SgueAnimationObject => o.kind === "animation")
    .map((o) => {
      const region = o.region;
      return {
        id: o.id,
        name: o.name,
        /** The wire's `kind` is our `type` — `kind` already means "object type". */
        kind: o.type,
        type: o.type,
        x: region?.x ?? o.x,
        y: region?.y ?? o.y,
        width: region?.width ?? o.width,
        height: region?.height ?? o.height,
        region,
        speed: o.speed,
        color: o.color,
        opacity: o.opacity,
        rotation: o.rotation,
        hue: o.hue,
        brightness: o.brightness,
        direction: o.direction,
        playing: o.playing,
        density: o.density,
        amplitude: o.amplitude,
        liquidLevel: o.liquidLevel,
        effectDirection: o.effectDirection,
        loop: o.loop,
        shapePoints: o.shapePoints,
        removeTranslucentBackground: o.removeTranslucentBackground,
        svg: o.svg,
      } satisfies SgueAnimationEffectInput;
    });
}

/**
 * Renders every animation effect of the current project (or the explicit
 * `effects` list). Draws nothing when there is neither, so it is safe to mount
 * unconditionally next to the scene.
 */
export function AnimationLayer({
  effects,
  time = null,
  interactive = false,
  selectedIds,
  onSelect,
  solidBackground,
}: AnimationLayerProps): ReactElement | null {
  const { store } = useStudio();
  const resolved = useMemo(() => effects ?? projectAnimations(store.project.objects), [effects, store.project.objects]);

  if (resolved.length === 0) return null;

  return (
    <g className="sgue-anim-layer" data-anim-count={resolved.length}>
      <style>{ANIMATION_KEYFRAMES}</style>
      {resolved.map((effect) => (
        <AnimationEffectGroup
          key={effect.id ?? `anim-${String(effect.kind ?? effect.type)}`}
          effect={effect}
          time={time}
          interactive={interactive}
          selected={Boolean(effect.id && selectedIds?.includes(effect.id))}
          onSelect={onSelect}
          solidBackground={solidBackground}
          withKeyframes={false}
        />
      ))}
    </g>
  );
}

/** The 46 type keys, in library order — handy for a showcase / smoke test. */
export const ANIMATION_SHOWCASE_KEYS: readonly string[] = SGUE_ANIMATIONS.map((a) => a.key);
