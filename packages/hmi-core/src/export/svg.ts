/**
 * SVG string builders — the export side of the scene renderer.
 *
 * The live app never serialises its React tree: it builds SVG *strings* and
 * rasterises them through an `Image`. That is why its exports are pixel-exact
 * and free of editor chrome (no selection outline, no edit handles, no hit
 * rects). This module does the same.
 *
 * Structures below are copied from real downloaded artefacts:
 *
 *  单设备 SVG (2,129 B, 202×202) — HAS <defs>, one <image>:
 *    <svg …><defs>…grid + 4 device-status filters…</defs><image href="data:…"
 *      x y width height transform="rotate(0 855 255)" preserveAspectRatio="xMidYMid meet"/></svg>
 *
 *  单管线 SVG (1,013 B, 376×111) — NO <defs>, four stacked paths:
 *    <svg …><g><g opacity="1">            ← body + fill plate
 *      <path stroke="#18c7e8" stroke-width="9" …/>
 *      <path pathLength="100" stroke="#18c7e8" stroke-width="5.58" opacity=".44"
 *            stroke-dasharray="100 0"/></g>
 *      <path stroke="#64f0ff" stroke-width="4.95" stroke-dasharray="22 24"/>   ← 流光
 *      <path stroke="#64f0ff" stroke-width="2.079" opacity="0.64"
 *            stroke-dasharray="1 32"/></g></svg>                                ← 箭头点
 *
 *  全图 SVG (19,214 B, 1400×820):
 *    <svg …><defs>…</defs><rect width="1400" height="820" fill="#081225"/>
 *      <rect width="1400" height="820" fill="url(#grid)"/><g>…pipe…</g>…</svg>
 */

import type { SgueAnimationObject, SgueObject, SguePipeObject, SgueProject } from "../model";
import { objectBox, pipeBox, pipePathOf, pixelBox, viewBoxOf, type Box } from "./geometry";

/**
 * The `<defs>` block exactly as the live EXPORT writes it — 934 bytes,
 * pretty-printed, and byte-identical in 设备-透明.svg and 工业组态画面.svg.
 *
 * `scene.ts` carries the same defs as a single line because that is how the live
 * page serialises it into the DOM; the export path pretty-prints its own copy,
 * and matching it byte for byte is what makes our files interchangeable with
 * the originals.
 */
export const EXPORT_DEFS = `<defs>
    <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
      <path d="M 40 0 L 0 0 0 40" fill="none" stroke="rgba(93,157,193,.15)" stroke-width="1"/>
    </pattern>
    <filter id="device-status-red" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values=".45 .88 .17 0 .08 .10 .20 .04 0 0 .07 .14 .03 0 0 0 0 0 1 0"/></filter>
    <filter id="device-status-green" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values=".08 .16 .03 0 0 .32 .63 .12 0 .05 .08 .16 .03 0 0 0 0 0 1 0"/></filter>
    <filter id="device-status-yellow" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values=".32 .63 .12 0 .08 .28 .55 .10 0 .06 .03 .06 .01 0 0 0 0 0 1 0"/></filter>
    <filter id="device-status-gray" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values=".299 .587 .114 0 0 .299 .587 .114 0 0 .299 .587 .114 0 0 0 0 0 1 0"/></filter>
  </defs>`;

/* ------------------------------------------------------------------ escape */

export function escapeAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * Numbers go into the markup EXACTLY as JavaScript prints them — no rounding.
 * The live exporter interpolates raw values too, which is why its own files
 * contain `stroke-width="3.8500000000000005"`. Rounding here would look tidier
 * but would stop our files from being byte-identical to the originals.
 */
function num(n: number): string {
  return String(n);
}

/* --------------------------------------------------------------- fragments */

/**
 * Keyframes are identical in every animation subtree, so a scene with two
 * animations would carry the same `<style>` twice. Dropping exact duplicates is
 * a no-op for every other document: nothing outside the animation markup emits
 * a `<style>` at all, so those files stay byte-identical.
 */
function dedupeStyles(inner: string): string {
  const seen = new Set<string>();
  return inner.replace(/<style>[\s\S]*?<\/style>/g, (block) => {
    if (seen.has(block)) return "";
    seen.add(block);
    return block;
  });
}

/** Wraps inner markup in a standalone `<svg>` document. */
export function svgDocument(box: Box, inner: string, withDefs: boolean): string {
  const box_ = pixelBox(box);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${num(box_.width)}" height="${num(box_.height)}"` +
    ` viewBox="${viewBoxOf(box_)}">` +
    (withDefs ? EXPORT_DEFS : "") +
    dedupeStyles(inner) +
    `</svg>`
  );
}

/** The live `qs(e)` — always emitted, even at 0°, so files diff cleanly. */
function rotateTransform(obj: SgueObject): string {
  const cx = obj.x + obj.width / 2;
  const cy = obj.y + obj.height / 2;
  return ` transform="rotate(${num(obj.rotation ?? 0)} ${num(cx)} ${num(cy)})"`;
}

/* ------------------------------------------------------------------ device */

/** A device / UI object: a single inline `<image>`, exactly like the live export. */
export function deviceInner(obj: SgueObject & { src?: string }): string {
  const src = obj.src ?? "";
  if (!src) return "";
  return (
    `<image href="${escapeAttr(src)}" x="${num(obj.x)}" y="${num(obj.y)}"` +
    ` width="${num(obj.width)}" height="${num(obj.height)}"${rotateTransform(obj)}` +
    ` preserveAspectRatio="xMidYMid meet"/>`
  );
}

/* -------------------------------------------------------------------- pipe */

/** The live `us(e)`: the flow / arrow colour. */
function pipeInnerColor(pipe: SguePipeObject): string {
  const s = pipe.style;
  if (s.innerColor) return s.innerColor;
  return s.styleId === "neon" ? "#ffffff" : (s.glow ?? s.color);
}

/** The live `ds(e)`: the flow streak width for the chosen style. */
function pipeStreakWidth(pipe: SguePipeObject): number {
  const s = pipe.style;
  const w = s.width;
  switch (s.styleId) {
    case "glass":
      return Math.max(3, w * 0.72);
    case "metal":
    case "neon":
      return Math.max(1.5, w * 0.24);
    case "arrowline":
      return Math.max(2, w * 0.38);
    case "bubble":
      return Math.max(2, w * 0.42);
    case "whiteArrow":
    case "blueArrow":
      return Math.max(6, w * 0.56);
    case "flat":
      return Math.max(1, w * 0.26);
    case "fresnelArrow":
    case "frostedArrow":
    case "glassBlock":
    case "fresnelChevron":
    default:
      return Math.max(1, w * 0.55);
  }
}

/** The live `fs(e)`: the effective flow speed for the 运行状态. */
export function flowSpeed(pipe: SguePipeObject): number {
  const state = pipe.flow.stateId ?? "running";
  const factor = state === "starting" ? 0.58 : state === "stopping" ? 0.34 : 1;
  const raw = pipe.flow.speed * (1 + (pipe.flow.speedGradient ?? 0) / 100) * factor;
  return Math.max(0.15, state === "paused" || state === "stopped" ? 0 : raw);
}

/**
 * The four stacked paths the live pipe paints.
 *
 * `offset` is the scene-level flow phase in user units, already pre-scaled by
 * the pipe's own speed by the caller (the live `$s` passes `s * pipe.speed`).
 * `fs(pipe)` — our `flowSpeed` — is applied here, once.
 */
export function pipeInner(pipe: SguePipeObject, devices: SgueObject[], offset = 0): string {
  const d = pipePathOf(pipe, devices);
  if (!d) return "";

  const s = pipe.style;
  const f = pipe.flow;
  const cap = s.cap ?? "round";
  const common = `fill="none" stroke-linecap="${cap}" stroke-linejoin="round"`;
  const inner = pipeInnerColor(pipe);
  const streakWidth = pipeStreakWidth(pipe);

  const stopped = f.stateId === "paused" || f.stateId === "stopped";
  const phase = (f.direction === "reverse" ? -offset : offset) * (stopped ? 0 : flowSpeed(pipe));

  // The live flow/arrow paths carry no `stroke-linejoin` — only the base and the
  // plate do. Matching that keeps the exported bytes identical.
  const flowCommon = `fill="none" stroke-linecap="${cap}"`;

  const fillRatio = solvePercent((f.fillRatio ?? 1) * 100);
  const plate =
    fillRatio > 0
      ? `<path d="${d}" pathLength="100" stroke="${s.color}" stroke-width="${num(
          Math.max(1, s.width * 0.62),
        )}" opacity=".44" ${common} stroke-dasharray="${num(fillRatio)} ${num(
          Math.max(0, 100 - fillRatio),
        )}"/>`
      : "";

  const base = `<path d="${d}" stroke="${s.color}" stroke-width="${num(s.width)}" ${common}/>`;

  const showFlow = (f.glow ?? true) && f.stateId !== "stopped";
  const flow = showFlow
    ? `<path d="${d}" stroke="${inner}" stroke-width="${num(streakWidth)}" opacity="${num(
        s.innerOpacity ?? 1,
      )}" ${flowCommon} stroke-dasharray="${num(Math.max(2, f.flowLength ?? 22))} ${num(
        Math.max(2, f.flowDensity ?? 24),
      )}" stroke-dashoffset="${num(phase)}"/>`
    : "";
  const arrows = showFlow
    ? `<path d="${d}" stroke="${inner}" stroke-width="${num(
        Math.max(1, streakWidth * 0.42),
      )}" opacity="${num((s.innerOpacity ?? 1) * 0.64)}" ${flowCommon} stroke-dasharray="1 ${num(
        Math.max(8, f.arrowSpacing ?? 32),
      )}" stroke-dashoffset="${num(phase * 1.3)}"/>` // the live `C()` uses `m * 1.3`
    : "";

  return (
    `<g opacity="${num(s.baseOpacity ?? 1)}">${base}${plate}</g>` + flow + arrows
  );
}

function solvePercent(value: number): number {
  return Math.min(100, Math.max(0, value));
}

/* --------------------------------------------------------------- animation */

/**
 * The canvas paints every animation through `AnimationEffectGroup`, so the
 * mounted DOM already holds the real geometry, the inline `--sgue-*` values and
 * the `@keyframes` the subtree animates with. Instead of rendering a second
 * copy we reuse that markup, frozen at `time`: the file shows what the user
 * sees, and no headless browser or server renderer is needed.
 *
 * The subtree keeps its own `transform="translate(x y) …"` (canvas units), so
 * it lands exactly where the placeholder rect used to be drawn — adding the
 * region transform again would move every animation twice.
 */

/** The live subtree the canvas mounted for `anim`; `null` without a DOM. */
function canvasAnimationNode(anim: SgueAnimationObject): Element | null {
  if (typeof document === "undefined") return null;
  const nodes = document.querySelectorAll("g.sgue-anim");
  for (let i = 0; i < nodes.length; i += 1) {
    const node = nodes[i];
    if (node.getAttribute("data-anim-id") === anim.id) return node;
  }
  return null;
}

const ANIMATION_DELAY = /animation-delay:\s*(-?\d+(?:\.\d+)?)s/g;

/**
 * Freeze the live markup at `time`.
 *
 * `AnimationEffectGroup` runs every element at `delay - time` and pauses when
 * `time !== null`; the live markup runs at `delay` and never pauses, so the
 * frozen frame is `delay - time` with `animation-play-state: paused`. The
 * `.toFixed(3)` matches how the component prints the same numbers, and the
 * spacing matches how the browser serialises the `style` attribute.
 */
export function freezeAnimationMarkup(markup: string, time: number): string {
  return markup
    .replace(ANIMATION_DELAY, (_m, seconds: string) => {
      return `animation-delay: ${(Number(seconds) - time).toFixed(3)}s`;
    })
    .replace(/animation-play-state:\s*running/g, "animation-play-state: paused");
}

/**
 * Keep the picture, drop the editor: selection classes, `data-anim-*`
 * bookkeeping, `data-object-id` / `data-device-id` and the resize handles
 * belong to the canvas and must not reach the file. The `useId`-derived clip
 * ids are rewritten to stable ones (the `url(#…)` / `href="#…"` references
 * follow), so several animations in one document cannot collide.
 */
export function stripEditorChrome(markup: string, prefix: string): string {
  const ids = new Map<string, string>();
  const out = markup
    .replace(/<rect[^>]*class="[^"]*device-resize-handle[^"]*"[^>]*\/?>/g, "")
    .replace(/\s(?:data-anim-[a-z-]+|data-object-id|data-device-id)="[^"]*"/g, "")
    .replace(/\spointer-events="[^"]*"/g, "")
    .replace(/\sclass="[^"]*"/g, "")
    .replace(/\sid="([^"]+)"/g, (_m, id: string) => {
      const next = ids.get(id) ?? `${prefix}-${ids.size}`;
      ids.set(id, next);
      return ` id="${next}"`;
    });
  return out
    .replace(/url\(#([^)]+)\)/g, (_m, id: string) => `url(#${ids.get(id) ?? id})`)
    .replace(/href="#([^"]+)"/g, (_m, id: string) => `href="#${ids.get(id) ?? id}"`);
}

/** Frozen markup per object and second: a 46-frame GIF asks 46 times. */
const frozenMarkup = new WeakMap<SgueAnimationObject, Map<number, string>>();

function frozenAnimationInner(anim: SgueAnimationObject, time: number): string | null {
  const node = canvasAnimationNode(anim);
  if (!node) return null;
  const per = frozenMarkup.get(anim) ?? new Map<number, string>();
  frozenMarkup.set(anim, per);
  const hit = per.get(time);
  if (hit !== undefined) return hit;
  const prefix = `sgue-${anim.id.replace(/[^A-Za-z0-9_-]/g, "") || "anim"}`;
  const markup = stripEditorChrome(freezeAnimationMarkup(node.outerHTML, time), prefix);
  per.set(time, markup);
  return markup;
}

/**
 * An animation overlay: the canvas markup frozen at `time`, else the stored
 * markup when the object carries its own, else — with nothing mounted to read
 * (`no DOM`) — the dashed placeholder box, so the export pipeline
 * (bbox → scale → frames → GIF/ZIP) keeps working everywhere.
 */
export function animationInner(anim: SgueAnimationObject, time = 0): string {
  const r = anim.region;
  if (anim.svg) return `<g transform="translate(${num(r.x)} ${num(r.y)})">${anim.svg}</g>`;
  const live = frozenAnimationInner(anim, time);
  if (live) return live;
  return (
    `<rect x="${num(r.x)}" y="${num(r.y)}" width="${num(r.width)}" height="${num(
      r.height,
    )}" fill="none" stroke="#20cfff" stroke-width="1" stroke-dasharray="6 6" opacity=".55"/>` +
    `<text x="${num(r.x + 6)}" y="${num(r.y + 16)}" fill="#8fd7ff" font-size="12">${escapeAttr(
      anim.type,
    )}</text>`
  );
}

/**
 * Animation bbox for the GIF / 序列帧 paths: the live app pads the region by 8
 * (`Js(effect, 8)`). The single-animation SVG path uses `animationSvgBox` — the
 * live page pads that one by 24 instead, so the two are deliberately separate.
 */
export function animationBox(anim: SgueAnimationObject): Box {
  return objectBox(
    { x: anim.region.x, y: anim.region.y, width: anim.region.width, height: anim.region.height },
    8,
  );
}

/**
 * Animation bbox for the single-animation SVG export: the live page writes the
 * region grown by 24 on every side (`Js(effect, 24)`, measured 24 ± 6.1e-5 on
 * 9 samples across 3 sizes × 2 presets × 3 zooms), while the GIF and 序列帧
 * exports keep `animationBox`'s tighter 8.
 */
export function animationSvgBox(anim: SgueAnimationObject): Box {
  return objectBox(
    { x: anim.region.x, y: anim.region.y, width: anim.region.width, height: anim.region.height },
    24,
  );
}

/* ------------------------------------------------------------------ scenes */

export type SceneScope = "devices" | "pipes" | "all";

function visible(objects: SgueObject[]): SgueObject[] {
  return objects.filter((o) => !o.hidden);
}

function isExportBackdrop(obj: SgueObject, canvas: { width: number; height: number }): boolean {
  if (obj.kind !== "device" && obj.kind !== "ui") return false;
  if (
    obj.id === "canvas-background" ||
    obj.id.startsWith("canvas-background") ||
    /底层画布|画布背景|底图/.test(obj.name) ||
    ("ui" in obj && obj.ui?.kind === "background")
  ) {
    return true;
  }
  return (
    obj.width >= canvas.width * 0.9 &&
    obj.height >= canvas.height * 0.9 &&
    Math.abs(obj.x) <= canvas.width * 0.05 &&
    Math.abs(obj.y) <= canvas.height * 0.05
  );
}

function sceneBody(
  project: SgueProject,
  scope: SceneScope,
  time: number,
  pipeFlow: number,
): string {
  const objects = visible(project.objects);
  const byId = new Map(objects.map((o) => [o.id, o]));
  const groupedIds = new Set<string>();
  for (const obj of objects) {
    if (obj.kind === "group") {
      for (const cid of obj.children) groupedIds.add(cid);
    }
  }
  const renderLeaf = (obj: SgueObject): string => {
    if (obj.kind === "group") return "";
    if (obj.kind === "pipe") {
      if (scope === "devices") return "";
      return `<g>${pipeInner(obj, objects, pipeFlow * obj.flow.speed)}</g>`;
    }
    if (scope === "pipes") return "";
    if (obj.kind === "animation") return animationInner(obj, time);
    if (obj.kind === "text") return textInner(obj);
    return deviceInner(obj);
  };

  const topEntries: { backdrop: boolean; html: string }[] = [];
  for (const obj of objects) {
    if (obj.kind === "group") {
      const members = obj.children
        .map((cid) => byId.get(cid))
        .filter((m): m is SgueObject => m !== undefined);
      if (members.length === 0) continue;
      const backdrops = members.filter((m) => isExportBackdrop(m, project.canvas));
      const rest = members.filter((m) => !isExportBackdrop(m, project.canvas));
      const inner = [...backdrops, ...rest].map(renderLeaf).filter(Boolean).join("");
      if (inner) topEntries.push({ backdrop: backdrops.length > 0, html: `<g>${inner}</g>` });
      continue;
    }
    if (groupedIds.has(obj.id)) continue;
    const html = renderLeaf(obj);
    if (html) topEntries.push({ backdrop: isExportBackdrop(obj, project.canvas), html });
  }
  return [
    ...topEntries.filter((e) => e.backdrop).map((e) => e.html),
    ...topEntries.filter((e) => !e.backdrop).map((e) => e.html),
  ].join("");
}

/**
 * The live `rc(bg)`: base rect → optional background image → grid rect.
 *
 * It carries no `transform`: the backdrop never pans. The animated argument of
 * the live `$s(scope, …, time, -time * 92, bg)` call is the *pipe flow phase*
 * (`s * pipe.speed`), not a parallax offset on this layer.
 */
function backdrop(project: SgueProject, withBackdrop: boolean): string {
  const { width, height } = project.canvas;
  const base = `<rect width="${num(width)}" height="${num(height)}" fill="#081225"/>`;
  const grid = `<rect width="${num(width)}" height="${num(height)}" fill="url(#grid)"/>`;
  const image = project.canvas.background
    ? `<image href="${escapeAttr(project.canvas.background)}" x="0" y="0" width="${num(
        width,
      )}" height="${num(height)}" preserveAspectRatio="none"/>`
    : "";
  const body = (withBackdrop ? base + grid : "") + image;
  return body;
}

/**
 * A whole-scene SVG string (设备图层 / 管道图层 / 工业组态画面).
 *
 * `pipeFlow` is the 8th argument of the live
 * `$s(scope, objects, pipes, effects, texts, layers, time, -time * 92, bg)`
 * call — the pipe 流光 phase in user units, applied per pipe as
 * `pipeFlow * pipe.speed`. It is *not* a backdrop offset: the live `rc(bg)`
 * emits the backdrop without any transform.
 */
export function sceneSvg(
  project: SgueProject,
  scope: SceneScope,
  time = 0,
  pipeFlow = 0,
): string {
  const { width, height } = project.canvas;
  const inner =
    backdrop(project, scope === "all") + sceneBody(project, scope, time, pipeFlow);
  return svgDocument({ x: 0, y: 0, width, height }, inner, true);
}

/* ------------------------------------------------------------------- texts */

export function textInner(obj: SgueObject & { content?: string; fontSize?: number }): string {
  const size = obj.fontSize ?? 13;
  return (
    `<text x="${num(obj.x)}" y="${num(obj.y + obj.height)}" fill="#93ff69" font-size="${num(
      size,
    )}" font-weight="700">${escapeAttr(obj.content ?? "")}</text>`
  );
}

/* ----------------------------------------------------------- top-level APIs */

/**
 * A single object's standalone SVG, matching the live file shapes:
 *   device/ui → defs + image;  pipe → no defs;  animation → no defs.
 */
export function objectSvg(object: SgueObject, project: SgueProject): { svg: string; box: Box } {
  const objects = visible(project.objects);
  switch (object.kind) {
    case "pipe": {
      const box = pipeBox(object, objects, project.canvas);
      return { svg: svgDocument(box, `<g>${pipeInner(object, objects, 0)}</g>`, false), box };
    }
    case "animation": {
      const box = animationSvgBox(object);
      return { svg: svgDocument(box, animationInner(object, 0), false), box };
    }
    case "text": {
      const box = objectBox(object, 26);
      return { svg: svgDocument(box, textInner(object), true), box };
    }
    default: {
      const box = objectBox(object, 26);
      return { svg: svgDocument(box, deviceInner(object), true), box };
    }
  }
}

/** Canvas `viewBox` for the 1400×820 scene, exported for the canvas shell. */
export const SCENE_VIEWBOX = "0 0 1400 820";
