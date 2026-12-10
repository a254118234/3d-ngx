"use client";

/**
 * pipeline.ts — the pipe (管路) engine: geometry, model operations and the
 * exact layer spec the canvas (and later the exporter) paints from.
 *
 * Everything here is derived from the live site's own bundle
 * (`vendor/index-D5ygHA-v.js`, which ships un-minified) and verified against
 * live DOM readings. Function comments cite the live function they mirror so a
 * reviewer can diff behaviour instead of guessing. Sources:
 *
 *   behavior/T4-pipeline.md        — the full reverse-engineering report
 *   behavior/T4-pipeline-raw.json  — every measurement behind it
 *
 * Design rules this module follows:
 *
 *  · PURE geometry + plain-data ops. No React, no DOM, no store. The React
 *    layer (PipelineDrawing.tsx) owns events; this file owns the maths, so the
 *    maths is unit-testable and reusable by the exporter.
 *  · The live app's numbers are used VERBATIM — including the odd ones
 *    (clamp(width*.72+.8, 2.5, 8); the −92px keyframe; the non-reverting
 *    metal side-effects). "Close enough" would fail a pixel diff.
 *  · The path `d` is always DERIVED from `points` — never stored. That is what
 *    makes snapping, re-routing and rotation possible, and it is why the live
 *    project file stores a point list rather than a path string.
 */

import {
  SGUE_FLOW_STATES,
  SGUE_PIPE_PRESET_TABLE,
  SGUE_PIPE_STYLES,
  SGUE_PIPE_STYLE_IDS,
  type SgueFlowStateId,
  type SgueLineCap,
  type SgueObject,
  type SguePipeFlowParams,
  type SguePipeObject,
  type SguePipePreset,
  type SguePipePresetEntry,
  type SguePipeStyle,
  type SguePipeStyleId,
  type SguePipeStyleParams,
  type SguePoint,
  nextObjectId,
} from "./model";

/* ==================================================================== math */

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Round to 1 decimal — the live inputs render `toFixed(precision)`. */
function r1(value: number): number {
  return Math.round(value * 10) / 10;
}

/* ============================================================== colour (jc) */

/** The live magic constant returned for near-white inputs. */
const GLOW_FALLBACK = "#20b8d8";

interface Rgb {
  r: number;
  g: number;
  b: number;
}

function parseHex(hex: string): Rgb | null {
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match) return null;
  const n = Number.parseInt(match[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function toHex({ r, g, b }: Rgb): string {
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

function mix(from: Rgb, into: Rgb, amount: number): Rgb {
  const t = clamp(amount, 0, 1);
  const at = (a: number, b: number) => Math.round(a + (b - a) * t);
  return { r: at(from.r, into.r), g: at(from.g, into.g), b: at(from.b, into.b) };
}

/**
 * `jc(hex)` — derive a pipe's glow colour from its base colour.
 * Verified against a real export: colour `#00d0ff` produced glow `#adf0ff`.
 *
 *   luminance > 225  → '#20b8d8'  (white-ish pipes get a cyan glow)
 *   otherwise        → each channel moves 68% of the way to 255
 *   unparseable      → '#ffffff'
 */
export function deriveGlow(hex: string): string {
  const rgb = parseHex(hex);
  if (!rgb) return "#ffffff";
  if (rgb.r * 0.299 + rgb.g * 0.587 + rgb.b * 0.114 > 225) return GLOW_FALLBACK;
  const lift = (v: number) => Math.round(v + (255 - v) * 0.68);
  return toHex({ r: lift(rgb.r), g: lift(rgb.g), b: lift(rgb.b) });
}

/** `Mc(color)` — the dark/mid/light triple the metal + arrow finishes need. */
export function metalShades(hex: string): { dark: string; mid: string; light: string } {
  const base = parseHex(hex) ?? { r: 255, g: 255, b: 255 };
  return {
    dark: toHex(mix(base, { r: 0x3d, g: 0x46, b: 0x50 }, 0.42)),
    mid: toHex(mix(base, { r: 255, g: 255, b: 255 }, 0.34)),
    light: toHex(mix(base, { r: 255, g: 255, b: 255 }, 0.72)),
  };
}

/* ==================================================== style-derived values */

/** `us(pipe)` — the inner-line colour. */
export function innerColorOf(style: SguePipeStyleParams): string {
  if (style.innerColor) return style.innerColor;
  if (style.styleId === "neon") return "#ffffff";
  return style.glow ?? style.innerColor ?? style.color;
}

/**
 * `ds(pipe)` — the inner-line width. `innerWidth` wins once the user touched
 * 「内部细线粗细」; otherwise it is derived per style (verbatim ratios).
 */
export function innerWidthOf(style: SguePipeStyleParams): number {
  const w = style.width;
  if (typeof style.innerWidth === "number") return style.innerWidth;
  switch (style.styleId) {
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
    case "fresnelArrow":
    case "frostedArrow":
    case "fresnelChevron":
      return Math.max(4, w * 0.56);
    case "glassBlock":
      return Math.max(3, w * 0.68);
    case "flat":
      return Math.max(1, w * 0.26);
    default:
      return Math.max(1, w * 0.55);
  }
}

/**
 * The inner width `ds()` derives for a given main width — used as the value the
 * 「内部细线粗细」 control shows and as the default written when 宽度 changes.
 */
export function derivedInnerWidth(styleId: SguePipeStyleId | undefined, width: number): number {
  return r1(innerWidthOf({ styleId, width } as SguePipeStyleParams));
}

/**
 * The flow-state factor `fs()` multiplies the speed by.
 * 启动 slows the flow to 58%, 停止过程 to 34%; 暂停 keeps the nominal duration
 * (the animation is paused, not slowed) and 停止 never paints a flow layer.
 */
export function stateFactor(stateId: SgueFlowStateId | undefined): number {
  if (stateId === "starting") return 0.58;
  if (stateId === "stopping") return 0.34;
  return 1;
}

/** `fs(pipe)` — effective speed. Never below 0.15. */
export function effectiveSpeed(flow: SguePipeFlowParams): number {
  return Math.max(0.15, flow.speed * (1 + flow.speedGradient / 100) * stateFactor(flow.stateId));
}

/** `ps(pipe, fallbackLength, fallbackDensity)` — the flow dash pair. */
export function flowDashPair(flow: SguePipeFlowParams, fallbackLength: number, fallbackDensity: number): string {
  const length = Math.max(2, flow.flowLength ?? fallbackLength);
  const density = Math.max(2, flow.flowDensity ?? fallbackDensity);
  return `${length} ${density}`;
}

/** The flow layer only paints when 流光效果 is on and the state is not 停止. */
export function flowAnimates(flow: SguePipeFlowParams): boolean {
  return flow.glow && (flow.stateId ?? "running") !== "stopped";
}

/* =============================================================== presets */

export function presetByLabel(label: SguePipePreset): SguePipePresetEntry | undefined {
  return SGUE_PIPE_PRESET_TABLE.find((entry) => entry.label === label);
}

export function presetById(id: string | undefined): SguePipePresetEntry | undefined {
  return SGUE_PIPE_PRESET_TABLE.find((entry) => entry.id === id);
}

export function styleIdAt(index: number): SguePipeStyleId {
  return SGUE_PIPE_STYLE_IDS[index] ?? "classic";
}

export function styleLabelById(id: SguePipeStyleId): SguePipeStyle {
  const index = SGUE_PIPE_STYLE_IDS.indexOf(id);
  return SGUE_PIPE_STYLES[index] ?? "经典发光";
}

/* ============================================================== geometry */

export interface SgueRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function pipeBounds(points: readonly SguePoint[]): { x: number; y: number; width: number; height: number } {
  if (!points.length) return { x: 0, y: 0, width: 0, height: 0 };
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/**
 * `kc(prev, cur)` — the Shift lock. Picks the axis with the LARGER travel as
 * the free one and pins the other to the previous point, so every Shift-click
 * is exactly horizontal or vertical relative to the point before it.
 * Measured three ways in T4-pipeline.md §3.4.
 */
export function orthoLock(prev: SguePoint, cur: SguePoint): SguePoint {
  const dx = cur.x - prev.x;
  const dy = cur.y - prev.y;
  return Math.abs(dx) >= Math.abs(dy) ? { x: cur.x, y: prev.y } : { x: prev.x, y: cur.y };
}

/** `Oc(p)` — the live app rounds every placed point to whole canvas units. */
export function roundPoint(p: SguePoint): SguePoint {
  return { x: Math.round(p.x), y: Math.round(p.y) };
}

/**
 * `Ts(points)` — the plain polyline used by the drawing preview and by SVG
 * export. Deliberately NOT rounded and NOT orthogonalised: the live preview
 * draws straight segments between the points the user actually clicked.
 */
export function previewPathD(points: readonly SguePoint[]): string {
  if (!points.length) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  return points.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ");
}

/**
 * `x(points, radius)` — the rounded polyline every painted pipe uses.
 *
 * Reproduces the live `d` of all four shipped sample pipes EXACTLY, e.g.
 *   points (215,225) (360,225) (360,200) (505,200), radius 22
 *   → "M 215 225 L 347.5 225 Q 360 225 360 212.5 L 360 212.5 Q 360 200 372.5 200 L 505 200"
 * Note the corner radius is clamped to half of the SHORTER neighbouring
 * segment, which is why the two 25px segments above only get 12.5.
 */
export function roundedPathD(points: readonly SguePoint[], radius: number): string {
  const pts = points.filter(
    (p, i) => i === 0 || Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y) > 0.001,
  );
  if (!pts.length) return "";
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 1; i < pts.length - 1; i += 1) {
    const prev = pts[i - 1];
    const cur = pts[i];
    const next = pts[i + 1];
    const inLen = Math.hypot(cur.x - prev.x, cur.y - prev.y);
    const outLen = Math.hypot(next.x - cur.x, next.y - cur.y);
    const r = Math.max(0, Math.min(radius, inLen / 2, outLen / 2));
    if (!r) {
      d += ` L ${cur.x} ${cur.y}`;
      continue;
    }
    const inX = cur.x + ((prev.x - cur.x) * r) / inLen;
    const inY = cur.y + ((prev.y - cur.y) * r) / inLen;
    const outX = cur.x + ((next.x - cur.x) * r) / outLen;
    const outY = cur.y + ((next.y - cur.y) * r) / outLen;
    d += ` L ${inX} ${inY} Q ${cur.x} ${cur.y} ${outX} ${outY}`;
  }
  if (pts.length > 1) {
    const last = pts[pts.length - 1];
    d += ` L ${last.x} ${last.y}`;
  }
  return d;
}

/**
 * `Ks(points, degrees, scale)` — rotate + scale a point list ABOUT ITS OWN
 * BOUNDING-BOX CENTRE. Both 「旋转角度」 and 「整体大小」 work this way: they
 * rewrite the point coordinates instead of adding an SVG `transform`, which is
 * why `rotation`/`scale` are also mirrored as fields on the wire.
 */
export function rotateScalePoints(points: readonly SguePoint[], degrees: number, scale: number): SguePoint[] {
  if (!points.length) return [];
  const box = pipeBounds(points);
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const rad = (degrees * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return points.map((p) => {
    const dx = (p.x - cx) * scale;
    const dy = (p.y - cy) * scale;
    return { x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos };
  });
}

/* ======================================================= orthogonal router */

function insideRect(p: SguePoint, r: SgueRect): boolean {
  return p.x > r.x + 0.001 && p.x < r.x + r.w - 0.001 && p.y > r.y + 0.001 && p.y < r.y + r.h - 0.001;
}

/** Does the axis-aligned segment a→b pass through the rect's interior? */
function segmentHitsRect(a: SguePoint, b: SguePoint, r: SgueRect): boolean {
  if (a.x === b.x) {
    if (!(a.x > r.x + 0.001 && a.x < r.x + r.w - 0.001)) return false;
    return Math.max(a.y, b.y) > r.y + 0.001 && Math.min(a.y, b.y) < r.y + r.h - 0.001;
  }
  if (!(a.y > r.y + 0.001 && a.y < r.y + r.h - 0.001)) return false;
  return Math.max(a.x, b.x) > r.x + 0.001 && Math.min(a.x, b.x) < r.x + r.w - 0.001;
}

function pathHitsAny(points: readonly SguePoint[], rects: readonly SgueRect[]): boolean {
  for (let i = 1; i < points.length; i += 1) {
    for (const r of rects) {
      if (segmentHitsRect(points[i - 1], points[i], r)) return true;
    }
  }
  return false;
}

/** Drop collinear midpoints so a route is the shortest expression of itself. */
function simplify(points: SguePoint[]): SguePoint[] {
  if (points.length <= 2) return points;
  const out: SguePoint[] = [points[0]];
  for (let i = 1; i < points.length - 1; i += 1) {
    const a = out[out.length - 1];
    const b = points[i];
    const c = points[i + 1];
    const collinear = (a.x === b.x && b.x === c.x) || (a.y === b.y && b.y === c.y);
    if (!collinear) out.push(b);
  }
  out.push(points[points.length - 1]);
  return out;
}

/**
 * `C(start, end, obstacles, margin)` — the orthogonal router behind every
 * device-to-device pipe.
 *
 * The live app builds its route on a grid of "candidate lines" (the start/end
 * coordinates plus every obstacle edge) and its first guess is the mid-point
 * Z-route. That guess is exactly what all four shipped sample pipes are:
 *
 *   pipe-0  (215,225) → (505,200)   vertical run at x=360 = (215+505)/2 ✔
 *   pipe-1  (505,200) → (855,255)   vertical run at x=680 = (505+855)/2 ✔
 *   pipe-2  (375,545) → (735,575)   vertical run at x=555 = (375+735)/2 ✔
 *   pipe-3  (735,575) → (1105,530)  vertical run at x=920 = (735+1105)/2 ✔
 *
 * so this implementation tries that first (both orientations), then falls back
 * to a Dijkstra search over the candidate grid when an obstacle is in the way.
 * The margin is the caller's `max(8, width/2+4) + cornerRadius`, applied as an
 * inflation of each obstacle rect.
 */
export function routeOrthogonal(
  start: SguePoint,
  end: SguePoint,
  obstacles: readonly SgueRect[] = [],
  margin = 0,
): SguePoint[] {
  const rects = obstacles
    .map((r) => ({ x: r.x - margin, y: r.y - margin, w: r.w + margin * 2, h: r.h + margin * 2 }))
    // Obstacles that already contain an endpoint cannot be avoided by routing.
    .filter((r) => !insideRect(start, r) && !insideRect(end, r));

  if (start.x === end.x || start.y === end.y) return [start, end];

  const midX: SguePoint[] = [start, { x: (start.x + end.x) / 2, y: start.y }, { x: (start.x + end.x) / 2, y: end.y }, end];
  if (!pathHitsAny(midX, rects)) return simplify(midX);

  const midY: SguePoint[] = [start, { x: start.x, y: (start.y + end.y) / 2 }, { x: end.x, y: (start.y + end.y) / 2 }, end];
  if (!pathHitsAny(midY, rects)) return simplify(midY);

  const grid = searchGrid(start, end, rects);
  return grid ?? simplify(midX);
}

/** Dijkstra over the candidate-line grid; `null` when no route exists. */
function searchGrid(start: SguePoint, end: SguePoint, rects: readonly SgueRect[]): SguePoint[] | null {
  const xs = [...new Set([start.x, end.x, ...rects.flatMap((r) => [r.x, r.x + r.w])])].sort((a, b) => a - b);
  const ys = [...new Set([start.y, end.y, ...rects.flatMap((r) => [r.y, r.y + r.h])])].sort((a, b) => a - b);

  const nodes: SguePoint[] = [];
  const index = new Map<string, number>();
  const add = (p: SguePoint) => {
    const key = `${p.x}|${p.y}`;
    const found = index.get(key);
    if (found !== undefined) return found;
    index.set(key, nodes.length);
    nodes.push(p);
    return nodes.length - 1;
  };

  const startIndex = add(start);
  const endIndex = add(end);
  for (const x of xs) for (const y of ys) add({ x, y });

  interface Edge {
    to: number;
    cost: number;
  }
  const adjacency: Edge[][] = nodes.map(() => []);

  const connect = (a: SguePoint, b: SguePoint) => {
    const ia = index.get(`${a.x}|${a.y}`);
    const ib = index.get(`${b.x}|${b.y}`);
    if (ia === undefined || ib === undefined) return;
    // Neither end may sit strictly inside an inflated obstacle, and the whole
    // segment must stay out of every obstacle.
    if (insidePoint(a, rects) || insidePoint(b, rects)) return;
    if (segmentHitsAny(a, b, rects)) return;
    const cost = Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
    adjacency[ia].push({ to: ib, cost });
    adjacency[ib].push({ to: ia, cost });
  };

  for (const x of xs) {
    const column = nodes.filter((p) => p.x === x).sort((a, b) => a.y - b.y);
    for (let i = 1; i < column.length; i += 1) connect(column[i - 1], column[i]);
  }
  for (const y of ys) {
    const row = nodes.filter((p) => p.y === y).sort((a, b) => a.x - b.x);
    for (let i = 1; i < row.length; i += 1) connect(row[i - 1], row[i]);
  }

  const dist = nodes.map(() => Infinity);
  const prev = nodes.map(() => -1);
  dist[startIndex] = 0;
  const visited = nodes.map(() => false);
  // Small graph (tens of nodes) — a linear scan beats pulling in a heap.
  for (let iter = 0; iter < nodes.length; iter += 1) {
    let current = -1;
    let best = Infinity;
    for (let i = 0; i < nodes.length; i += 1) {
      if (!visited[i] && dist[i] < best) {
        best = dist[i];
        current = i;
      }
    }
    if (current < 0 || current === endIndex) break;
    visited[current] = true;
    for (const edge of adjacency[current]) {
      // A turn costs a little extra so the result prefers few bends.
      const turn = prev[current] >= 0 && !isCollinear(nodes[prev[current]], nodes[current], nodes[edge.to]) ? 8 : 0;
      const next = dist[current] + edge.cost + turn;
      if (next < dist[edge.to]) {
        dist[edge.to] = next;
        prev[edge.to] = current;
      }
    }
  }

  if (!Number.isFinite(dist[endIndex])) return null;

  const route: SguePoint[] = [];
  for (let at = endIndex; at >= 0; at = prev[at]) {
    route.unshift(nodes[at]);
    if (at === startIndex) break;
  }
  return route.length >= 2 ? simplify(route) : null;
}

function insidePoint(p: SguePoint, rects: readonly SgueRect[]): boolean {
  return rects.some((r) => insideRect(p, r));
}

function segmentHitsAny(a: SguePoint, b: SguePoint, rects: readonly SgueRect[]): boolean {
  return rects.some((r) => segmentHitsRect(a, b, r));
}

function isCollinear(a: SguePoint, b: SguePoint, c: SguePoint): boolean {
  return (a.x === b.x && b.x === c.x) || (a.y === b.y && b.y === c.y);
}

/* ===================================================== anchorage + resolve */

/** A pipe endpoint pinned to a device, in that device's normalised local space. */
export interface SguePipeAnchor {
  deviceId: string;
  /** 0–1 across the device box (before rotation). */
  u: number;
  /** 0–1 down the device box (before rotation). */
  v: number;
}

export interface AnchorableDevice {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation?: number;
  hidden?: boolean;
}

const SNAP_TOLERANCE = 12;

/**
 * `Ds(pipe, devices)` — hit-test one endpoint against the devices.
 * The point is un-rotated into the device's local frame and normalised; a hit
 * needs to land within 12px of the box (hence the `-12/w … 1+12/w` range).
 * Returns null when nothing is close enough.
 */
export function deviceAnchorAt(point: SguePoint, devices: readonly AnchorableDevice[]): SguePipeAnchor | null {
  for (let i = devices.length - 1; i >= 0; i -= 1) {
    const device = devices[i];
    if (device.hidden) continue;
    const rad = -((device.rotation ?? 0) * Math.PI) / 180;
    const dx = point.x - device.x - device.width / 2;
    const dy = point.y - device.y - device.height / 2;
    const u = (dx * Math.cos(rad) - dy * Math.sin(rad)) / device.width + 0.5;
    const v = (dx * Math.sin(rad) + dy * Math.cos(rad)) / device.height + 0.5;
    if (
      u >= -SNAP_TOLERANCE / device.width &&
      u <= 1 + SNAP_TOLERANCE / device.width &&
      v >= -SNAP_TOLERANCE / device.height &&
      v <= 1 + SNAP_TOLERANCE / device.height
    ) {
      return { deviceId: device.id, u, v };
    }
  }
  return null;
}

/** The device-local `(u, v)` projected back to canvas coordinates. */
export function anchorPoint(anchor: SguePipeAnchor, device: AnchorableDevice): SguePoint {
  const rad = ((device.rotation ?? 0) * Math.PI) / 180;
  const dx = (anchor.u - 0.5) * device.width;
  const dy = (anchor.v - 0.5) * device.height;
  return {
    x: device.x + device.width / 2 + dx * Math.cos(rad) - dy * Math.sin(rad),
    y: device.y + device.height / 2 + dx * Math.sin(rad) + dy * Math.cos(rad),
  };
}

/**
 * `Ds(pipe, devices)` as a plain primitive: the anchors for a point list.
 *
 * Note that baking an anchor back into a point is the identity — `anchorPoint`
 * is the exact inverse of the hit test — so the anchors only ever change the
 * picture once the DEVICE moves. The live app keeps them on the pipe for that
 * reason; our model has no anchor field yet, so `createDrawnPipe` applies the
 * other, immediately visible half of `ks()` instead (see below).
 */
export function pipeAnchorsFor(
  points: readonly SguePoint[],
  devices: readonly AnchorableDevice[],
): PipeAnchors {
  if (points.length < 2) return {};
  return {
    start: deviceAnchorAt(points[0], devices),
    end: deviceAnchorAt(points[points.length - 1], devices),
  };
}

export interface PipeAnchors {
  start?: SguePipeAnchor | null;
  end?: SguePipeAnchor | null;
}

/**
 * `ks(pipe, devices)` — the resolved point list actually painted.
 *
 *  1. anchors win: the first/last point is replaced by the device-local point
 *     (so a pipe stays attached when its device moves);
 *  2. if EITHER end is anchored the whole route is re-routed orthogonally
 *     around the other devices;
 *  3. a `from`/`to` pipe (no points) routes between the two device centres;
 *  4. otherwise the stored points are used as-is — a free-drawn pipe keeps its
 *     diagonals, which is exactly what the live app does.
 */
export function resolvePipePoints(
  pipe: SguePipeObject,
  devices: readonly AnchorableDevice[] = [],
  anchors: PipeAnchors = {},
  fromTo?: { from?: string; to?: string },
): SguePoint[] {
  const margin = pipeMargin(pipe);

  if (pipe.points.length >= 2) {
    const points = pipe.points.map((p) => ({ ...p }));
    if (pipe.flow.snapToDevice === false) return points;

    const ends: [SguePipeAnchor | null | undefined, number][] = [
      [anchors.start, 0],
      [anchors.end, points.length - 1],
    ];
    for (const [anchor, index] of ends) {
      if (!anchor) continue;
      const device = devices.find((d) => d.id === anchor.deviceId);
      if (!device) continue;
      points[index] = anchorPoint(anchor, device);
    }
    if (anchors.start || anchors.end) {
      const rest = obstaclesFor(devices, anchors, pipe);
      return routeOrthogonal(points[0], points[points.length - 1], rest, margin);
    }
    /*
     * H79: a wire whose upstream file carried `points: []` + `from`/`to` gets
     * its polyline BAKED on load (`project-json.ts` `wireToPipe()`), so without
     * this branch it replays that dead snapshot forever — the imported pipe
     * never follows its devices. The live `ks()` re-routes such a wire from the
     * two device centres on every frame; do the same whenever both ends name
     * live devices. `autoRouted !== false` is the freeze switch: a pipe the
     * loader marked `autoRouted: false` (it imported REAL points) keeps them.
     */
    if (fromTo?.from && fromTo?.to) {
      const marked = pipe as SguePipeObject & { autoRouted?: boolean };
      if (marked.autoRouted !== false) {
        const from = devices.find((d) => d.id === fromTo.from);
        const to = devices.find((d) => d.id === fromTo.to);
        if (!from || !to) return [];
        const start = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
        const end = { x: to.x + to.width / 2, y: to.y + to.height / 2 };
        return routeOrthogonal(start, end, obstaclesFor(devices, {}, pipe, [fromTo.from, fromTo.to]), margin);
      }
    }
    return points;
  }

  if (!fromTo?.from || !fromTo?.to) return [];
  const from = devices.find((d) => d.id === fromTo.from);
  const to = devices.find((d) => d.id === fromTo.to);
  if (!from || !to) return [];
  const start = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
  const end = { x: to.x + to.width / 2, y: to.y + to.height / 2 };
  return routeOrthogonal(start, end, obstaclesFor(devices, {}, pipe, [fromTo.from, fromTo.to]), margin);
}

/** `Os()`'s margin: half the pipe plus 4, floored at 8, plus the corner radius. */
function pipeMargin(pipe: SguePipeObject): number {
  return Math.max(8, pipe.style.width / 2 + 4) + (pipe.style.cornerRadius ?? 22);
}

/** Devices that can actually push a route aside. */
function obstaclesFor(
  devices: readonly AnchorableDevice[],
  anchors: PipeAnchors,
  pipe: SguePipeObject,
  excludedIds: readonly string[] = [],
): SgueRect[] {
  const skip = new Set<string>([
    ...excludedIds,
    ...(anchors.start ? [anchors.start.deviceId] : []),
    ...(anchors.end ? [anchors.end.deviceId] : []),
  ]);
  return devices
    .filter((d) => !d.hidden && !skip.has(d.id))
    .map((d) => ({ x: d.x, y: d.y, w: d.width, h: d.height }));
}

/* ================================================================== layers */

/**
 * One `<path>` in a pipe. The React layer zips these straight onto elements, so
 * the canvas and (later) the SVG exporter share one definition of a pipe.
 */
export interface SguePipeLayer {
  key: string;
  d: string;
  /** CSS class hook — `flow` / `flow pipe-arrow-flow` drive the animation. */
  className?: string;
  stroke: string;
  strokeWidth: number;
  fill: "none";
  opacity?: number;
  strokeLinecap: SgueLineCap;
  strokeDasharray?: string;
  strokeDashoffset?: number;
  pathLength?: number;
  /** Per-element animation overrides; the name/timing/iteration come from CSS. */
  animation?: {
    duration: number;
    direction: "normal" | "reverse";
    playState: "running" | "paused";
  };
}

export interface SguePipeArrowSpec {
  key: string;
  /** The two icon outlines, scaled by `scale` and translated by −512,−512. */
  icons: readonly string[];
  count: number;
  scale: number;
  duration: number;
  /**
   * 白管箭头 walks the path on `1;0` while 蓝管白箭头 walks it on `0;1` — the
   * live `xs` is ``flowDirection==='reverse' ? '0;1' : '1;0'`` and `Ss` is its
   * mirror image, so 流动方向=反向 flips BOTH glyph sets.
   *
   * The earlier note here read "`1;0` flows forward, `0;1` reverse", i.e. it
   * took the BLUE pipe's forward sense for the generic one — which is exactly
   * how `arrowSpec`'s `reverse` parameter (really "is this the blue pipe") came
   * to be used as the flow-direction flag, painting both glyph sets backwards.
   */
  keyPoints: string;
  color: string;
}

/**
 * The four stops of the 首/尾端渐隐 mask, computed once here so the canvas, the
 * draft overlay and the exporter can never disagree.
 *
 * `ms()` in the live bundle is:
 *   `0%`                        → head > 0 ? 0 : 1
 *   `min(100, head + 8)%`       → 1
 *   `max(0, 100 − tail − 8)%`   → 1
 *   `100%`                      → tail > 0 ? 0 : 1
 *
 * Verified against three live readings (offsets only):
 *   head 5  → 0% / 13% / 92% / 100%      tail 5  → 0% / 8%  / 87% / 100%
 *   head 20 → 0% / 28% / 92% / 100%      tail 20 → 0% / 8%  / 72% / 100%
 *   head 30 → 0% / 38% / 92% / 100%      tail 30 → 0% / 8%  / 62% / 100%
 *   head = tail = 20 → 0% / 28% / 72% / 100%
 */
export interface SguePipeFadeStop {
  offset: string;
  opacity: number;
}

export function fadeStops(head: number, tail: number): SguePipeFadeStop[] {
  const h = clamp(head, 0, 45);
  const t = clamp(tail, 0, 45);
  return [
    { offset: "0%", opacity: h > 0 ? 0 : 1 },
    { offset: `${Math.min(100, h + 8)}%`, opacity: 1 },
    { offset: `${Math.max(0, 100 - t - 8)}%`, opacity: 1 },
    { offset: "100%", opacity: t > 0 ? 0 : 1 },
  ];
}

export interface SguePipeVisual {
  /** Set on the wrapper `<g>`; present only while 首/尾端渐隐 is non-zero. */
  maskId?: string;
  fade?: { id: string; head: number; tail: number; stops: SguePipeFadeStop[] };
  /** 管线底色透明度 — applied to the base group ONLY (measured). */
  baseOpacity: number;
  /** Painted inside `<g opacity={baseOpacity}>`. */
  base: SguePipeLayer[];
  /** A finished-metal pipe replaces `base` with raw markup. */
  baseRawHtml?: string;
  /** Painted after — NOT affected by 管线底色透明度 (measured). */
  overlay: SguePipeLayer[];
  arrows: SguePipeArrowSpec[];
  /**
   * 运行状态 is `paused`: the live arrow group keeps its glyphs but drops the
   * `<animateMotion>` child (`t.flowState !== 'paused' && <animateMotion/>`), so
   * the icons park where they are instead of travelling.
   */
  paused: boolean;
  /** Which overlay layers should sit above the base group. */
  hasFlow: boolean;
}

/**
 * Everything painted AFTER the base group: the flow layers (only while the pipe
 * flows) followed by the valve layers (only while 阀门关闭演示 is on). The live
 * `Cs` calls `vs(...)` and then `_s(...)` unconditionally — each returns null in
 * its own off state — so the valve layers survive a stopped pipe.
 */
function overlayLayers(pipe: SguePipeObject, d: string, flow: SguePipeLayer[] | null): SguePipeLayer[] {
  return [...(flow ?? []), ...valveLayers(pipe, d)];
}

/** `qo` / `Jo` — the live arrow glyphs, copied verbatim. */
export const PIPE_ARROW_BODY = "M834.617294 488.97823H143.964191v46.04354h690.653103z";
export const PIPE_ARROW_HEAD =
  "M696.695015 761.489318l173.340387-235.842929 10.000407-13.542218-10.000407-13.75056L696.695015 262.510682l-37.293184 27.292777L822.950153 512.104171l-163.548322 222.09237z";

function styleIdOf(pipe: SguePipeObject): SguePipeStyleId {
  return pipe.style.styleId ?? "classic";
}

function animOf(pipe: SguePipeObject, divisor: number): SguePipeLayer["animation"] {
  const state = pipe.flow.stateId ?? "running";
  return {
    duration: divisor / effectiveSpeed(pipe.flow),
    direction: pipe.flow.direction === "reverse" ? "reverse" : "normal",
    playState: state === "paused" ? "paused" : "running",
  };
}

/** Valve trimming shared by the fill layer and the two flow layers. */
function valveTrim(pipe: SguePipeObject): { dash?: string; pathLength?: number } {
  if (!pipe.flow.valveClosed) return {};
  const position = clamp(pipe.flow.valvePosition ?? 55, 0, 100);
  return { dash: `${position} ${Math.max(0, 100 - position)}`, pathLength: 100 };
}

/**
 * `hs(pipe)` — the fill-ratio layer.
 *
 * The live `hs()` is `strokeWidth: Math.max(1, t.width * 0.62)` evaluated on the
 * pipe object it was HANDED — and 气泡光柱 / 白管箭头 / 蓝管白箭头 call it as
 * `hs(e, {...t, width: <override>})`. So a style override is NOT the final width:
 * it replaces `width`, and the 0.62 factor still applies on top of it.
 *
 * Measured on the live page at width 28 (the value the metal finishes leave
 * behind), the three overridden fills land on:
 *   bubble     max(2, 28×0.7)  × 0.62 = 12.152    ✅
 *   whiteArrow max(2, 28×0.65) × 0.62 = 11.284    ✅
 *   blueArrow  max(2, 28×0.72) × 0.62 = 12.4992   ✅
 * Treating the override as final (our earlier behaviour) painted 19.6 / 18.2 /
 * 20.16 — the same 1/0.62 error three times over.
 */
function fillLayer(pipe: SguePipeObject, d: string, key: string, widthOverride?: number): SguePipeLayer | null {
  const limit = pipe.flow.valveClosed ? clamp(pipe.flow.valvePosition ?? 55, 0, 100) : 100;
  const filled = clamp(pipe.flow.fillRatio * limit, 0, 100);
  if (filled <= 0) return null;
  const source = widthOverride ?? pipe.style.width;
  return {
    key,
    d,
    stroke: pipe.style.color,
    strokeWidth: Math.max(1, source * 0.62),
    fill: "none",
    opacity: 0.44,
    strokeLinecap: pipe.style.cap,
    pathLength: 100,
    strokeDasharray: `${filled} ${Math.max(0, 100 - filled)}`,
  };
}

/** `gs(pipe)` — the colour-segment layer (only while 管线颜色分段 is on). */
function segmentLayer(pipe: SguePipeObject, d: string, key: string, widthOverride?: number): SguePipeLayer | null {
  if (!pipe.flow.colorSegments) return null;
  const split = clamp(pipe.flow.segmentSplit ?? 50, 0, 100);
  return {
    key,
    d,
    stroke: pipe.flow.segmentColor ?? "#79ff45",
    strokeWidth: widthOverride ?? pipe.style.width,
    fill: "none",
    opacity: 0.72,
    strokeLinecap: pipe.style.cap,
    pathLength: 100,
    strokeDasharray: `${Math.max(0, 100 - split)} ${split}`,
    strokeDashoffset: -split,
  };
}

/** `_s(pipe)` — the three 阀门关闭演示 layers. */
function valveLayers(pipe: SguePipeObject, d: string): SguePipeLayer[] {
  if (!pipe.flow.valveClosed) return [];
  const position = clamp(pipe.flow.valvePosition ?? 55, 4, 96);
  const w = pipe.style.width;
  const closed = `${Math.max(0, 100 - position)} ${position}`;
  return [
    {
      key: "valve-marker",
      d,
      stroke: "#ffcf5a",
      strokeWidth: Math.max(2, w * 0.34),
      fill: "none",
      opacity: 0.78,
      strokeLinecap: pipe.style.cap,
      pathLength: 100,
      strokeDasharray: "1.4 98.6",
      strokeDashoffset: -position,
    },
    {
      key: "valve-dark",
      d,
      stroke: "#24313b",
      strokeWidth: Math.max(1, w * 0.48),
      fill: "none",
      opacity: 0.66,
      strokeLinecap: pipe.style.cap,
      pathLength: 100,
      strokeDasharray: closed,
      strokeDashoffset: -position,
    },
    {
      key: "valve-body",
      d,
      stroke: pipe.style.color,
      strokeWidth: Math.max(1, w * 0.16),
      fill: "none",
      opacity: 0.32,
      strokeLinecap: pipe.style.cap,
      pathLength: 100,
      strokeDasharray: closed,
      strokeDashoffset: -position,
    },
  ];
}

/**
 * `vs(pipe, d, fallbackLength, fallbackDensity)` — the two flowing layers.
 *
 * While 阀门关闭演示 is on the live app only swaps in `pathLength="100"` plus
 * the valve split — it does NOT set a dash offset on these two layers (measured:
 * `stroke-dashoffset` stays null on the fill and both flow layers).
 */
function flowLayers(
  pipe: SguePipeObject,
  d: string,
  fallbackLength: number,
  fallbackDensity: number,
  overrides?: Partial<SguePipeFlowParams>,
): SguePipeLayer[] {
  const flow = { ...pipe.flow, ...overrides };
  const inner = innerColorOf(pipe.style);
  const innerWidth = innerWidthOf(pipe.style);
  const trim = valveTrim(pipe);
  const base = {
    d,
    fill: "none" as const,
    strokeLinecap: pipe.style.cap,
    ...(trim.pathLength ? { pathLength: trim.pathLength, strokeDasharray: trim.dash } : {}),
  };
  return [
    {
      ...base,
      key: "flow",
      className: "flow",
      stroke: inner,
      strokeWidth: innerWidth,
      opacity: pipe.style.innerOpacity,
      ...(trim.pathLength ? {} : { strokeDasharray: flowDashPair(flow, fallbackLength, fallbackDensity) }),
      animation: animOf(pipe, 1),
    },
    {
      ...base,
      key: "flow-arrow",
      className: "flow pipe-arrow-flow",
      stroke: inner,
      strokeWidth: Math.max(1, innerWidth * 0.42),
      opacity: pipe.style.innerOpacity * 0.64,
      ...(trim.pathLength ? {} : { strokeDasharray: `1 ${Math.max(8, flow.arrowSpacing ?? 32)}` }),
      animation: animOf(pipe, 1.3),
    },
  ];
}

/** `ys(pipe, d)` — 霓虹脉冲: a glow pulse plus a white core. */
function neonLayers(pipe: SguePipeObject, d: string): SguePipeLayer[] {
  const inner = pipe.style.innerOpacity;
  const trim = valveTrim(pipe);
  const base = {
    d,
    fill: "none" as const,
    strokeLinecap: pipe.style.cap,
    ...(trim.pathLength ? { pathLength: trim.pathLength, strokeDasharray: trim.dash } : {}),
  };
  return [
    {
      ...base,
      key: "neon-flow",
      className: "flow neon-pulse-flow",
      stroke: pipe.style.glow ?? pipe.style.color,
      strokeWidth: Math.max(3, pipe.style.width * 0.72),
      opacity: inner * 0.88,
      ...(trim.pathLength ? {} : { strokeDasharray: `${pipe.flow.flowLength ?? 18} ${pipe.flow.flowDensity ?? 22}` }),
      animation: animOf(pipe, 0.62),
    },
    {
      ...base,
      key: "neon-core",
      className: "flow neon-pulse-core",
      stroke: "#ffffff",
      strokeWidth: Math.max(1.5, pipe.style.width * 0.24),
      opacity: inner * 0.95,
      ...(trim.pathLength ? {} : { strokeDasharray: `4 ${Math.max(12, pipe.flow.arrowSpacing ?? 24)}` }),
      animation: animOf(pipe, 0.48),
    },
  ];
}

/** `bs(pipe, d)` — 气泡光柱: particles, a glow rail and sparkles. */
function bubbleLayers(pipe: SguePipeObject, d: string): SguePipeLayer[] {
  const inner = pipe.style.innerOpacity;
  const density = Math.max(5, pipe.flow.flowDensity ?? 10);
  const length = Math.max(0.1, pipe.flow.flowLength ?? 1.4);
  const core = Math.max(2, pipe.style.width * 0.34);
  const wide = Math.max(4, pipe.style.width * 0.58);
  const trim = valveTrim(pipe);
  const base = {
    d,
    fill: "none" as const,
    strokeLinecap: "round" as SgueLineCap,
    ...(trim.pathLength ? { pathLength: trim.pathLength, strokeDasharray: trim.dash } : {}),
  };
  return [
    {
      ...base,
      key: "bubble-particles",
      className: "flow bubble-pipe-particles",
      stroke: pipe.style.glow ?? pipe.style.color,
      strokeWidth: wide,
      opacity: inner * 0.52,
      ...(trim.pathLength ? {} : { strokeDasharray: `${length} ${density}` }),
      animation: animOf(pipe, 1.28),
    },
    {
      ...base,
      key: "bubble-core",
      className: "flow bubble-pipe-particles",
      stroke: innerColorOf(pipe.style),
      strokeWidth: core,
      opacity: inner * 0.9,
      ...(trim.pathLength
        ? {}
        : { strokeDasharray: `${length * 0.72} ${Math.max(3, density * 0.62)}`, strokeDashoffset: 11 }),
      animation: animOf(pipe, 0.86),
    },
    {
      ...base,
      key: "bubble-sparkles",
      className: "flow bubble-pipe-sparkles",
      stroke: "#eaffff",
      strokeWidth: Math.max(1.4, pipe.style.width * 0.16),
      opacity: inner * 0.86,
      ...(trim.pathLength
        ? {}
        : { strokeDasharray: `0.1 ${Math.max(4, density * 0.52)}`, strokeDashoffset: 23 }),
      animation: animOf(pipe, 0.64),
    },
  ];
}

/** `xs` / `Ss` — the travelling arrow group of 白管箭头 / 蓝管白箭头. */
function arrowSpec(pipe: SguePipeObject, blue: boolean): SguePipeArrowSpec {
  const spacing = Math.max(18, pipe.flow.arrowSpacing ?? pipe.flow.flowDensity ?? 34);
  const perTrip = Math.max(0.24, 1.45 / effectiveSpeed(pipe.flow));
  /** 流动方向=反向 flips both glyph sets; the FORWARD sense differs per pipe. */
  const backward = pipe.flow.direction === "reverse";
  return {
    key: `arrows-${blue ? "blue" : "white"}`,
    icons: [PIPE_ARROW_BODY, PIPE_ARROW_HEAD],
    count: Math.round(clamp(220 / spacing, 4, 11)),
    scale: Math.max(0.72, pipe.style.width / 9) * 0.024,
    duration: perTrip,
    keyPoints: blue ? (backward ? "1;0" : "0;1") : backward ? "0;1" : "1;0",
    color: innerColorOf(pipe.style),
  };
}

/** `b(pathD, pipe, isLight)` — the finished-metal material, copied verbatim. */
export function metalMaterialHtml(d: string, pipe: SguePipeObject, isLight: boolean): string {
  const escape = (value: string) =>
    value.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[ch] ?? ch);
  const width = Math.max(1, pipe.style.width);
  const numbers = (d.match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi) ?? []).map(Number);
  if (numbers.length < 4 || numbers.some((n) => !Number.isFinite(n))) return "";
  const xs = numbers.filter((_, i) => i % 2 === 0);
  const ys = numbers.filter((_, i) => i % 2 === 1);
  const pad = width * 1.5 + 4;
  const x = Math.min(...xs) - pad;
  const y = Math.min(...ys) - pad;
  const w = Math.max(...xs) - x + pad;
  const h = Math.max(...ys) - y + pad;
  const filterId = `steel-${escape(pipe.id)}`;
  const attrs = `d="${escape(d)}" fill="none" stroke-linecap="${
    pipe.style.cap === "round" ? "round" : "butt"
  }" stroke-linejoin="round"`;
  const opacity = clamp(pipe.style.baseOpacity ?? 1, 0, 1);
  return `<defs><filter id="${filterId}" filterUnits="userSpaceOnUse" x="${x}" y="${y}" width="${w}" height="${h}" color-interpolation-filters="sRGB">
    <feGaussianBlur in="SourceAlpha" stdDeviation="${width * 0.24}" result="bump"/>
    <feDiffuseLighting in="bump" surfaceScale="${width * 0.32}" diffuseConstant="${
      isLight ? 0.46 : 0.8
    }" lighting-color="#d6d6d6" result="diffuse"><feDistantLight azimuth="225" elevation="45"/></feDiffuseLighting>
    <feSpecularLighting in="bump" surfaceScale="${width * 0.32}" specularConstant="${
      isLight ? 0.32 : 0.7
    }" specularExponent="${isLight ? 6 : 9}" lighting-color="#ffffff" result="shine"><feDistantLight azimuth="225" elevation="55"/></feSpecularLighting>
    <feComposite in="diffuse" in2="shine" operator="arithmetic" k1="0" k2="1" k3="1" k4="${
      isLight ? 0.49 : 0.16
    }" result="metal"/>
    <feComposite in="metal" in2="SourceAlpha" operator="in"/>
  </filter></defs><g opacity="${opacity}"><path ${attrs} stroke="${
    isLight ? "#adb7bb" : "#505357"
  }" stroke-width="${width + 1}"/><path ${attrs} stroke="#a8aaac" stroke-width="${width}" filter="url(#${filterId})"/></g>`;
}

/**
 * `Cs(d, pipe)` — THE render spec: exactly which paths a pipe paints, in DOM
 * order, for all 11 styles.
 *
 * Layer order for 经典发光 (the shape every other style extends):
 *   ① base/core       stroke = color, width = width
 *   ② fill ratio      width*0.62, opacity .44, pathLength 100, dash = fillRatio
 *   ③ colour segment  only while 管线颜色分段 is on
 *   — then, OUTSIDE the base-opacity group —
 *   ④ .flow           stroke = inner, width = ds(), dash = flowLength flowDensity
 *   ⑤ .flow.pipe-arrow-flow   width = ds()*0.42, opacity = innerOpacity*.64
 *   ⑥–⑧ valve layers  only while 阀门关闭演示 is on
 * The selection outline is NOT part of this spec: the live app renders it only
 * in 选择 mode (behavior/T4-pipeline.md §7).
 */
export function buildPipeVisual(pipe: SguePipeObject, d: string): SguePipeVisual {
  const styleId = styleIdOf(pipe);
  const cap = pipe.style.cap;
  const baseOpacity = pipe.style.baseOpacity ?? 1;
  const fade = {
    id: pipe.id,
    head: clamp(pipe.flow.fadeStart ?? 0, 0, 45),
    tail: clamp(pipe.flow.fadeEnd ?? 0, 0, 45),
    stops: fadeStops(pipe.flow.fadeStart ?? 0, pipe.flow.fadeEnd ?? 0),
  };
  const fading = fade.head > 0 || fade.tail > 0;
  const animates = flowAnimates(pipe.flow);
  const paused = (pipe.flow.stateId ?? "running") === "paused";
  const w = pipe.style.width;
  const color = pipe.style.color;
  const glow = pipe.style.glow ?? pipe.style.color;
  const inner = innerColorOf(pipe.style);
  const innerWidth = innerWidthOf(pipe.style);
  const shades = metalShades(color);

  const shell: Pick<SguePipeVisual, "baseOpacity" | "maskId" | "fade" | "arrows" | "paused" | "hasFlow"> = {
    baseOpacity,
    ...(fading ? { maskId: `pipe-mask-${fade.id}`, fade } : {}),
    arrows: [],
    paused,
    hasFlow: false,
  };

  const plain = (key: string, stroke: string, strokeWidth: number, extra?: Partial<SguePipeLayer>): SguePipeLayer => ({
    key,
    d,
    stroke,
    strokeWidth,
    fill: "none",
    strokeLinecap: cap,
    ...extra,
  });

  switch (styleId) {
    case "realMetal":
    case "lightMetal":
      return { ...shell, base: [], baseRawHtml: metalMaterialHtml(d, pipe, styleId === "lightMetal"), overlay: [] };

    case "glass":
      return {
        ...shell,
        base: [
          plain("glass-shell", color, w, { opacity: 0.72 }),
          fillLayer(pipe, d, "fill")!,
          segmentLayer(pipe, d, "segment")!,
          plain("glass-highlight", "#e8fdff", Math.max(1, w * 0.18), { opacity: 0.72 }),
        ].filter(Boolean) as SguePipeLayer[],
        overlay: overlayLayers(pipe, d, animates ? flowLayers(pipe, d, Math.max(7, w * 1.4), Math.max(18, w * 3.2)) : null),
        hasFlow: animates,
      };

    case "metal":
      return {
        ...shell,
        base: [
          plain("metal-outer", "#111a20", Math.max(w * 2, w + 8)),
          plain("metal-mid", "#667985", Math.max(w * 1.55, w + 4)),
          plain("metal-face", "#d9e4e9", Math.max(2, w * 0.72)),
          fillLayer(pipe, d, "fill")!,
          plain("metal-tint", color, Math.max(1, w * 0.28), { opacity: 0.82 }),
          segmentLayer(pipe, d, "segment", Math.max(1, w * 0.28))!,
        ].filter(Boolean) as SguePipeLayer[],
        overlay: overlayLayers(pipe, d, animates ? flowLayers(pipe, d, 10, 24) : null),
        hasFlow: animates,
      };

    case "neon":
      return {
        ...shell,
        base: [
          plain("neon-shell", color, w, { opacity: 0.82 }),
          fillLayer(pipe, d, "fill")!,
          segmentLayer(pipe, d, "segment")!,
          plain("neon-glow", glow, Math.max(2, w * 0.48)),
        ].filter(Boolean) as SguePipeLayer[],
        overlay: overlayLayers(pipe, d, animates ? neonLayers(pipe, d) : null),
        hasFlow: animates,
      };

    case "bubble":
      return {
        ...shell,
        base: [
          plain("bubble-shell", color, Math.max(2, w * 0.18), { opacity: 0.92 }),
          plain("bubble-halo", glow, Math.max(2.5, w * 0.34), { opacity: 0.42 }),
          // `hs(e, {...t, width: Math.max(2, t.width * 0.7)})`
          fillLayer(pipe, d, "fill", Math.max(2, w * 0.7))!,
          segmentLayer(pipe, d, "segment")!,
        ].filter(Boolean) as SguePipeLayer[],
        overlay: overlayLayers(pipe, d, animates ? bubbleLayers(pipe, d) : null),
        hasFlow: animates,
      };

    case "whiteArrow":
    case "blueArrow": {
      const blue = styleId === "blueArrow";
      return {
        ...shell,
        base: [
          plain("arrow-outer", shades.dark, Math.max(w * 1.65, w + 6)),
          plain(
            blue ? "arrow-face" : "arrow-light",
            blue ? shades.mid : shades.light,
            Math.max(w * (blue ? 1.1 : 1.08), w + 1),
          ),
          plain("arrow-mid", blue ? shades.light : shades.mid, Math.max(blue ? 2 : 1, w * (blue ? 0.42 : 0.2)), {
            opacity: blue ? 0.55 : 0.7,
          }),
          // `hs(e, {...t, width: Math.max(2, t.width * 0.65 | 0.72)})`
          fillLayer(pipe, d, "fill", Math.max(2, w * (blue ? 0.72 : 0.65)))!,
          segmentLayer(pipe, d, "segment", Math.max(1, w * 0.28))!,
        ].filter(Boolean) as SguePipeLayer[],
        overlay: overlayLayers(pipe, d, null),
        arrows: animates ? [arrowSpec(pipe, blue)] : [],
        hasFlow: false,
      };
    }

    case "arrowline":
      return {
        ...shell,
        base: [
          plain("arrowline-outer", "#163944", Math.max(2, w * 0.68), { opacity: 0.9 }),
          fillLayer(pipe, d, "fill")!,
          segmentLayer(pipe, d, "segment")!,
        ].filter(Boolean) as SguePipeLayer[],
        overlay: overlayLayers(
          pipe,
          d,
          animates
            ? flowLayers(pipe, d, 10, 18, {
                flowLength: pipe.flow.flowLength ?? 10,
                flowDensity: pipe.flow.flowDensity ?? 18,
                arrowSpacing: pipe.flow.arrowSpacing ?? 18,
              })
            : null,
        ),
        hasFlow: animates,
      };

    case "flat":
      return {
        ...shell,
        base: [
          plain("flat-outer", "#172631", Math.max(w + 3, w * 1.35)),
          plain("flat-core", color, w),
          fillLayer(pipe, d, "fill")!,
          segmentLayer(pipe, d, "segment")!,
        ].filter(Boolean) as SguePipeLayer[],
        overlay: overlayLayers(pipe, d, animates ? flowLayers(pipe, d, 14, 22) : null),
        hasFlow: animates,
      };

    case "fresnelArrow":
      return {
        ...shell,
        base: [
          plain("fresnel-rim", glow, Math.max(w + 3, w * 1.34), { opacity: 0.42 }),
          plain("fresnel-shell", shades.dark, Math.max(w + 1, w * 1.12), { opacity: 0.88 }),
          plain("fresnel-core", color, Math.max(2, w * 0.78), { opacity: 0.68 }),
          fillLayer(pipe, d, "fill", Math.max(2, w * 0.72))!,
          segmentLayer(pipe, d, "segment", Math.max(1, w * 0.3))!,
          plain("fresnel-spec", "#e6fcff", Math.max(1, w * 0.16), { opacity: 0.65 }),
        ].filter(Boolean) as SguePipeLayer[],
        overlay: overlayLayers(pipe, d, animates ? flowLayers(pipe, d, 16, 26) : null),
        arrows: animates ? [arrowSpec(pipe, true)] : [],
        hasFlow: animates,
      };

    case "frostedArrow":
      return {
        ...shell,
        base: [
          plain("frosted-outer", shades.mid, Math.max(w + 2, w * 1.24), { opacity: 0.52 }),
          plain("frosted-matte", "#d8f3ff", Math.max(2, w * 0.92), { opacity: 0.28 }),
          plain("frosted-core", color, Math.max(2, w * 0.7), { opacity: 0.62 }),
          fillLayer(pipe, d, "fill", Math.max(2, w * 0.68))!,
          segmentLayer(pipe, d, "segment", Math.max(1, w * 0.28))!,
          plain("frosted-highlight", "#f4fcff", Math.max(1, w * 0.2), { opacity: 0.72 }),
        ].filter(Boolean) as SguePipeLayer[],
        overlay: overlayLayers(pipe, d, null),
        arrows: animates ? [arrowSpec(pipe, true)] : [],
        hasFlow: false,
      };

    case "glassBlock":
      return {
        ...shell,
        base: [
          plain("glassblock-rim", glow, Math.max(w + 2, w * 1.22), { opacity: 0.36 }),
          plain("glassblock-shell", color, w, { opacity: 0.56 }),
          fillLayer(pipe, d, "fill", Math.max(2, w * 0.74))!,
          segmentLayer(pipe, d, "segment")!,
          plain("glassblock-highlight", "#ecfeff", Math.max(1, w * 0.2), { opacity: 0.76 }),
        ].filter(Boolean) as SguePipeLayer[],
        overlay: overlayLayers(
          pipe,
          d,
          animates
            ? flowLayers(pipe, d, 22, 24, {
                flowLength: pipe.flow.flowLength ?? 22,
                flowDensity: pipe.flow.flowDensity ?? 24,
              })
            : null,
        ),
        hasFlow: animates,
      };

    case "fresnelChevron":
      return {
        ...shell,
        base: [
          plain("chevron-rim", glow, Math.max(w + 3, w * 1.36), { opacity: 0.46 }),
          plain("chevron-body", shades.dark, Math.max(w + 1, w * 1.1), { opacity: 0.9 }),
          plain("chevron-tint", color, Math.max(2, w * 0.72), { opacity: 0.72 }),
          fillLayer(pipe, d, "fill", Math.max(2, w * 0.7))!,
          segmentLayer(pipe, d, "segment", Math.max(1, w * 0.3))!,
          plain("chevron-spec", "#e0faff", Math.max(1, w * 0.18), { opacity: 0.7 }),
        ].filter(Boolean) as SguePipeLayer[],
        overlay: overlayLayers(
          pipe,
          d,
          animates
            ? flowLayers(pipe, d, 12, 20, {
                flowLength: pipe.flow.flowLength ?? 12,
                flowDensity: pipe.flow.flowDensity ?? 20,
              })
            : null,
        ),
        arrows: animates ? [arrowSpec(pipe, true)] : [],
        hasFlow: animates,
      };

    default:
      return {
        ...shell,
        base: [plain("core", color, w), fillLayer(pipe, d, "fill")!, segmentLayer(pipe, d, "segment")!].filter(
          Boolean,
        ) as SguePipeLayer[],
        overlay: overlayLayers(pipe, d, animates ? flowLayers(pipe, d, 22, 24) : null),
        hasFlow: animates,
      };
  }
}

/**
 * `ws(pipe, devices)` — the `d` every layer shares.
 *
 * `anchors` defaults to the pipe's OWN anchors (H79): the live renderer calls
 * `ws(e, E)` with a single argument and re-derives the path from
 * `e.startAnchor` / `e.endAnchor` on every render (bundle @441660, `Qt=useMemo(
 * () => O.map(e => ({pipe: e, d: ws(e, E)})))`) — which is exactly why a snapped
 * pipe follows its device without a single state write. Callers that want the
 * stored geometry only pass `{}` explicitly.
 */
export function pipePathD(
  pipe: SguePipeObject,
  devices: readonly AnchorableDevice[] = [],
  anchors: PipeAnchors = pipe.anchors ?? {},
  fromTo?: { from?: string; to?: string },
): string {
  const points = resolvePipePoints(pipe, devices, anchors, fromTo);
  if (points.length < 2) return points.length === 1 ? previewPathD(points) : "";
  return roundedPathD(points, pipe.style.cornerRadius ?? 22);
}

/** True when 旋转角度 / 整体大小 are off their defaults. */
export function hasRotationScale(pipe: SguePipeObject): boolean {
  return pipe.rotation !== 0 || (pipe.scale ?? 1) !== 1;
}

/**
 * The CANVAS entry point for a pipe's `d`: anchors + orthogonal route + rounded
 * corners + 旋转角度 / 整体大小.
 *
 * Both of those two controls are geometry rewrites in the live app, not a
 * `transform` on the group: `Hn()` does `points = Ks(ks(pipe), angle − rotation)`
 * and `U()` does `points = Ks(ks(pipe), 0, scale / scale)` — i.e. `Ks()` rotates
 * and scales the point list about its own bounding-box centre. Our inspector is a
 * pure field writer, so the same transform is applied here at render time
 * instead. It is idempotent because the two fields are absolute: re-rendering
 * never compounds them.
 *
 * ⚠️ A file whose `points` are ALREADY baked AND that carries a non-zero
 * `rotation`/`scale` would be transformed twice — that is exactly what the live
 * app's own exports contain. `project-json` should normalise on load by zeroing
 * the two fields (the geometry is already in the points).
 *
 *  `pipePathD` stays the "stored geometry only" variant **when you ask for it** —
 *  pass `{}` for `anchors`; by default both entry points read `pipe.anchors`,
 *  because that is the only way an imported snapped pipe can follow its device
 *  (H79: the live renderer always resolves through the anchors).
 */
export function pipeObjectPathD(
  pipe: SguePipeObject,
  devices: readonly AnchorableDevice[] = [],
  anchors: PipeAnchors = pipe.anchors ?? {},
  fromTo?: { from?: string; to?: string },
): string {
  // H79: the canvas calls this with two arguments only. An imported
  // `points: []` + `from`/`to` wire has NO anchors, so its follow-the-device
  // routing key is the pipe's OWN `fromId`/`toId` — default `fromTo` to those
  // when the caller (frozen canvas code) passes none.
  const ends = fromTo ?? (pipe.fromId || pipe.toId ? { from: pipe.fromId, to: pipe.toId } : undefined);
  const points = resolvePipePoints(pipe, devices, anchors, ends);
  if (points.length < 2) return points.length === 1 ? previewPathD(points) : "";
  const shaped = hasRotationScale(pipe)
    ? rotateScalePoints(points, pipe.rotation, pipe.scale ?? 1)
    : points;
  return roundedPathD(shaped, pipe.style.cornerRadius ?? 22);
}

/**
 * The draft pipe's paint spec: the real style layers with 流光效果 forced OFF
 * (`animated: false` in the live code), which is why a draft shows the base and
 * fill layers but no flowing overlay. The flow parameters still matter — a gas
 * draft paints its fill layer with the preset's own 72% dash (`72 28`).
 */
export function draftVisual(
  style: SguePipeStyleParams,
  flow: Partial<SguePipeFlowParams>,
  d: string,
): SguePipeVisual {
  const flowDefaults: SguePipeFlowParams = {
    direction: "forward",
    state: "运行",
    stateId: "running",
    speed: 1,
    speedGradient: 0,
    fillRatio: 1,
    arrowSpacing: 32,
    flowLength: 22,
    flowDensity: 24,
    fadeStart: 0,
    fadeEnd: 0,
    segmentColor: "#79ff45",
    segmentSplit: 50,
    valvePosition: 55,
    tailFade: 0,
    uniformSpeed: true,
    colorSegments: false,
    valveClosed: false,
    snapToDevice: false,
    // `animated: false` — the draft never flows.
    glow: false,
    ...flow,
  };
  const stub: SguePipeObject = {
    id: "draft",
    kind: "pipe",
    name: "草稿",
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    rotation: 0,
    opacity: 1,
    locked: false,
    hidden: false,
    points: [],
    style,
    flow: { ...flowDefaults, glow: false },
  };
  return buildPipeVisual(stub, d);
}

/* ============================================================= model ops */

export interface CreatePipeOptions {
  points: readonly SguePoint[];
  preset: SguePipePreset;
  styleId: SguePipeStyleId;
  /** The 工艺 library's 「新绘管线自动吸附设备」 switch (off by default). */
  autoSnap: boolean;
  devices?: readonly AnchorableDevice[];
}

/**
 * `os(points, kind, style)` + `Ds(...)` — the object Enter creates.
 * Field-for-field what a real 「保存工程 JSON」 download contains, plus our
 * nested style/flow split. `snapToDevice` carries the live `autoSnap` flag.
 */
export function createDrawnPipe(options: CreatePipeOptions): SguePipeObject {
  const preset = presetByLabel(options.preset) ?? SGUE_PIPE_PRESET_TABLE[0];
  const styleId = options.styleId;
  const metal = styleId === "realMetal" || styleId === "lightMetal";
  const width = metal ? 28 : preset.width;
  const cornerRadius = metal ? 40 : 22;
  /**
   * With 自动吸附 on, a SNAPPED run is routed, not drawn straight.
   *
   * The live page turns a snapped pair into a two-elbow orthogonal path —
   * measured `d = M 855 254 L 799.5 254 Q 777.5 254 777.5 276 L 777.5 578
   * Q 777.5 600 755.5 600 L 700 600`, i.e. elbows at the midpoint of x, which is
   * exactly `routeOrthogonal`'s `midX` branch ((855+700)/2 = 777.5).
   *
   * Crucially the routing is driven by the ANCHOR HIT, not by the point count.
   * `ks()` routes only when `startAnchor || endAnchor` is set; a two-point run
   * drawn in open space with 自动吸附 on stays a straight line (verified against
   * the live behaviour). So this is handled once, below, by the anchor branch of
   * `resolvePipePoints` — which also routes around the OTHER devices with the
   * live margin. Routing unconditionally here would turn every free two-point
   * line into a right-angle detour and drop the obstacle avoidance.
   */
  const points = options.points;
  const bounds = pipeBounds(points);

  const pipe: SguePipeObject = {
    id: nextObjectId("pipe"),
    kind: "pipe",
    name: preset.label,
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    rotation: 0,
    opacity: 1,
    locked: false,
    hidden: false,
    points: points.map((p) => ({ ...p })),
    /*
     * Two markers the live draw commit always carries (H94), written here for the
     * same reason `autoSnap`/`manual` survive an import: the file is the truth.
     *
     *   manual        — `os()` ends with `manual:!0` (@436754), and `_n()` hands
     *                   `Ds({...os(…), autoSnap: ge}, E)` to the store (@450833),
     *                   so a drawn pipe has `manual:true`.
     *   autoSnapOnWire— `_n()` passes the switch explicitly, so the key exists
     *                   even when it is false (form 3, `…231006`) and its VALUE
     *                   lives in `flow.snapToDevice`.
     *
     * `style.cornerRadius` above is the third one — set unconditionally here
     * because a drawn pipe really has it (`os()` writes 22 / 40), unlike an
     * imported device-to-device pipe, whose absence is what keeps the shipped
     * four at 30 keys / 21,504 B.
     */
    manual: true,
    autoSnapOnWire: true,
    style: {
      preset: preset.label,
      presetId: preset.id,
      style: styleLabelById(styleId),
      styleId,
      color: preset.color,
      glow: preset.glow,
      innerColor: preset.glow,
      /**
       * The EXACT value `ds()` derives — deliberately not rounded.
       *
       * `ds()` is `width * 0.55` for 经典发光 (9 → 4.95) and the arrow layer is
       * `innerWidth * 0.42` (→ 2.079). Writing a rounded 5 here made a freshly
       * drawn pipe paint 5 / 2.1 while the captured sample pipes painted
       * 4.95 / 2.079 — the same pipe, two different widths. The live `os()` does
       * not set `innerWidth` at all (the field only appears once 内部细线粗细 is
       * touched), so deriving it here without rounding is the faithful choice.
       */
      innerWidth: innerWidthOf({ styleId, width } as SguePipeStyleParams),
      width,
      cap: metal ? "butt" : "round",
      baseOpacity: 1,
      innerOpacity: 1,
      cornerRadius,
    },
    flow: {
      direction: "forward",
      state: metal ? "停止" : "运行",
      stateId: metal ? "stopped" : "running",
      speed: preset.speed,
      speedGradient: 0,
      fillRatio: preset.fillRatio,
      arrowSpacing: 32,
      flowLength: preset.flowLength,
      flowDensity: preset.flowDensity,
      fadeStart: 0,
      fadeEnd: 0,
      segmentColor: "#79ff45",
      segmentSplit: 50,
      valvePosition: 55,
      tailFade: 0,
      glow: !metal,
      uniformSpeed: true,
      colorSegments: false,
      valveClosed: false,
      snapToDevice: options.autoSnap,
    },
  };

  // `Ds(pipe, devices)` runs the moment the pipe is committed.
  //
  // Note what auto-snap does and does not change. Projecting an endpoint into
  // device-local space and back is the exact inverse of the hit test, so the
  // endpoint does not move — the VISIBLE effect is the second half of `ks()`:
  // once either end is anchored the whole route is rebuilt orthogonally around
  // the other devices. That is why the four shipped sample pipes are all right
  // angles, and why toggling 自动吸附设备 on a selected pipe changes its `d` on
  // the live page.
  if (options.autoSnap && options.devices?.length) {
    const anchors: PipeAnchors = {
      start: deviceAnchorAt(pipe.points[0], options.devices),
      end: deviceAnchorAt(pipe.points[pipe.points.length - 1], options.devices),
    };
    if (anchors.start || anchors.end) {
      /*
       * The anchors are STORED on the pipe, not merely used for today's route
       * (H79/H80 — previously the route was baked and the anchors thrown away,
       * so the pipe froze the moment its device moved).
       *
       * Measured, bundle @450833 — the draw commit is:
       *
       *   _n(){ … let e = Ds({...os(ke, ve, be), autoSnap: ge}, E); k(t => [...t, e]) … }
       *
       * i.e. the object that lands in state is `Ds`'s return value, which for
       * `points.length >= 2` is `{...e, autoSnap: true, startAnchor: hit(first),
       * endAnchor: hit(last)}` (@529658). The same pair is what the renderer
       * re-resolves every frame, so it has to survive on the object.
       *
       * The shipped four pipes are untouched by this branch: they are imported
       * (`points: []`), which short-circuits both here and in `Ds` — the byte
       * anchor stays at 30 keys / 494·497·499·494 B / 21,504 B.
       */
      pipe.anchors = {
        ...(anchors.start ? { start: anchors.start } : {}),
        ...(anchors.end ? { end: anchors.end } : {}),
      };
      /*
       * H80 form ③ — the routed polyline is NOT stored back into `points`.
       *
       * `Ds()` returns `{...e, autoSnap:!0, startAnchor, endAnchor}`: it keeps the
       * raw click points and only adds the anchors, and `ks()` re-routes from
       * those anchors on every frame. Measured on the same two-click draw with
       * 「新绘管线自动吸附设备」 on:
       *   live      pipe-1790956878253 → points [{215,225},{375,545}] (2 points) / 661 B
       *   ours (before this)            → points [{215,225},{295,225},{295,545},{375,545}] / 646 B
       * The rendered `d` was identical either way, which is exactly why this was
       * invisible until the file bytes were compared (H94 acceptance reads the
       * FILE, never the DOM — H95).
       *
       * So the routing result is used ONLY for the selection box below; the
       * stored geometry stays the user's two clicks, and re-saving writes them
       * back verbatim.
       */
      const routed = resolvePipePoints(pipe, options.devices, anchors);
      if (routed.length >= 2) {
        const box = pipeBounds(routed);
        pipe.x = box.x;
        pipe.y = box.y;
        pipe.width = box.width;
        pipe.height = box.height;
      }
    }
  }
  return pipe;
}

/** `pn(kind)` — apply a medium preset. Touches exactly these fields. */
export function applyPreset(pipe: SguePipeObject, label: SguePipePreset): SguePipeObject {
  const preset = presetByLabel(label);
  if (!preset) return pipe;
  const metal = pipe.style.styleId === "realMetal" || pipe.style.styleId === "lightMetal";
  return {
    ...pipe,
    name: preset.label,
    style: {
      ...pipe.style,
      preset: preset.label,
      presetId: preset.id,
      color: preset.color,
      glow: preset.glow,
      innerColor: preset.glow,
      width: metal ? Math.max(28, preset.width) : preset.width,
    },
    flow: {
      ...pipe.flow,
      speed: preset.speed,
      fillRatio: preset.fillRatio,
      flowLength: preset.flowLength,
      flowDensity: preset.flowDensity,
      glow: !metal,
    },
  };
}

/**
 * `gn(style)` — apply a pipe style.
 *
 * The two static metal finishes drag three more properties along with them, and
 * switching back to 经典发光 does NOT undo them (verified live: width stayed 28,
 * the cap stayed `butt`, the corner radius stayed 40). That asymmetry is
 * intentional here too — "fixing" it would diverge from the original.
 */
export function applyStyle(pipe: SguePipeObject, styleId: SguePipeStyleId): SguePipeObject {
  const metal = styleId === "realMetal" || styleId === "lightMetal";
  const preset = presetById(pipe.style.presetId) ?? SGUE_PIPE_PRESET_TABLE[0];
  const speed = styleId === "neon" ? Math.max(pipe.flow.speed, 1.35) : pipe.flow.speed;
  const flowLength =
    styleId === "neon"
      ? 18
      : styleId === "arrowline"
        ? 10
        : styleId === "bubble"
          ? 1.4
          : styleId === "whiteArrow" || styleId === "blueArrow"
            ? 7
            : pipe.flow.flowLength ?? preset.flowLength;
  const flowDensity =
    styleId === "neon"
      ? 22
      : styleId === "arrowline"
        ? 18
        : styleId === "bubble"
          ? 10
          : styleId === "whiteArrow" || styleId === "blueArrow"
            ? 34
            : pipe.flow.flowDensity ?? preset.flowDensity;
  const arrowSpacing =
    styleId === "arrowline" ? 18 : styleId === "whiteArrow" || styleId === "blueArrow" ? 34 : pipe.flow.arrowSpacing ?? 32;

  return {
    ...pipe,
    style: {
      ...pipe.style,
      style: styleLabelById(styleId),
      styleId,
      width: metal ? Math.max(28, pipe.style.width) : pipe.style.width,
      cap: metal ? "butt" : pipe.style.cap,
      cornerRadius: metal ? Math.max(40, pipe.style.cornerRadius ?? 22) : pipe.style.cornerRadius,
      innerOpacity: styleId === "neon" ? 1 : pipe.style.innerOpacity,
    },
    flow: {
      ...pipe.flow,
      stateId: metal ? "stopped" : "running",
      state: metal ? "停止" : "运行",
      glow: !metal,
      speed,
      flowLength,
      flowDensity,
      arrowSpacing,
    },
  };
}

/* ======================================================= NP-71 speed fanout */

/**
 * NP-71 — 样式卡／介质预设把**选中管线**的后置 `flow.speed` **写给全部管线**。
 *
 * 原站实测（`修复批40-行为面-样式卡速度广播-20261004.md` §1.A–§1.G）：`gn()`（管线
 * 样式）与 `fn()`（管线类型＝介质预设）两条路径收尾时，把选中管线的**后置** speed
 * 广播给全部管线；非选中管**只**换 `flow.speed` —— `dash`、`opacity`、`stroke-width`、
 * 层数与金属类的 `filter`／`animation-name` 一律保留各自的值。后置＝样式卡先算 neon 的
 * `max(own, 1.35)`、介质先取预设 `spec.speed`，广播的是这个算完的值。
 *
 * 广播必须与选中管自身的补丁**同一次提交**：原站一次 `Ctrl+Z` 就把几根管一起还原
 * （逐管 `updateObject` 会留下 N 条历史 ⇒ 撤销只能一根一根退）。所以调用方一律走
 * `store.updateObjects(speedFanout(...))`（批量入口见 `store.ts:146`）。
 *
 * 纯新增导出：不改任何既有函数体与调用点。
 */
export function speedFanout(
  objects: readonly SgueObject[],
  targetId: string,
  targetPatch: Partial<SgueObject>,
  speed: number,
): Map<string, Partial<SgueObject>> {
  const patches = new Map<string, Partial<SgueObject>>();
  for (const object of objects) {
    if (object.kind !== "pipe") continue;
    patches.set(
      object.id,
      object.id === targetId ? targetPatch : { flow: { ...object.flow, speed } },
    );
  }
  return patches;
}

/** `Vn(color)` — the base colour also re-derives the glow colour. */
export function applyColor(pipe: SguePipeObject, color: string): SguePipeObject {
  return {
    ...pipe,
    style: { ...pipe.style, color, glow: deriveGlow(color) },
    flow: { ...pipe.flow, glow: true },
  };
}

/* ========================================================== draft machine */

export interface SguePipeDraft {
  /** Placed path points, in canvas units. */
  points: SguePoint[];
  /** Where the rubber-band line currently ends (null before the first move). */
  preview: SguePoint | null;
}

export const EMPTY_PIPE_DRAFT: SguePipeDraft = { points: [], preview: null };

/** `Ae([...ke, shift && ke.length ? kc(last, p) : p])` */
export function draftAddPoint(draft: SguePipeDraft, point: SguePoint, shift: boolean): SguePipeDraft {
  const next = roundPoint(point);
  const placed =
    shift && draft.points.length ? orthoLock(draft.points[draft.points.length - 1], next) : next;
  return { points: [...draft.points, placed], preview: null };
}

/** `Me(dn(point, shiftKey))` — the preview point obeys Shift too. */
export function draftMovePreview(draft: SguePipeDraft, point: SguePoint, shift: boolean): SguePipeDraft {
  if (!draft.points.length) return draft;
  const next = roundPoint(point);
  const locked = shift ? orthoLock(draft.points[draft.points.length - 1], next) : next;
  return { ...draft, preview: locked };
}

/** Backspace — drop the most recent point. */
export function draftUndoPoint(draft: SguePipeDraft): SguePipeDraft {
  if (!draft.points.length) return draft;
  return { points: draft.points.slice(0, -1), preview: null };
}

/** `Ts([...ke, je])` — the green rubber-band polyline. */
export function draftPreviewPathD(draft: SguePipeDraft): string {
  if (!draft.points.length) return "";
  const points = draft.preview ? [...draft.points, draft.preview] : draft.points;
  return previewPathD(points);
}

/** `js(w)` — the draft node radius. Clamped, and driven by the PRESET width. */
export function draftNodeRadius(presetWidth: number): number {
  return clamp(presetWidth * 0.72 + 0.8, 2.5, 8);
}

/** `Ms(w)` — the draft node stroke width. */
export function draftNodeStroke(presetWidth: number): number {
  return clamp(presetWidth * 0.28 + 0.7, 1.2, 3);
}

/** The exact 绘制 hint the live page shows while points are being placed. */
export function drawingHint(pointCount: number): string {
  if (pointCount > 0) {
    return `正在绘制：已放置 ${pointCount} 个点，按住 Shift 锁定水平/垂直，右键或 Enter 完成，Backspace 撤销上一点`;
  }
  return "点击下方管线类型后，在画布单击添加路径点；按住 Shift 可画水平/垂直直线，右键或 Enter 完成";
}

/** The on-canvas tip next to the last draft node. */
export function draftTip(pointCount: number): string {
  return `${pointCount} 个点 · Shift锁直线 · 右键/Enter完成`;
}

/* ===================================================== shared draw settings */

/**
 * The two choices the 工艺 library owns but the canvas needs: which medium a
 * NEW pipe uses, and whether new pipes auto-snap to devices.
 *
 * The live app keeps them in one component (`ve` / `ge`) and both the library
 * and the canvas read that one place. Our library panel keeps them locally, so
 * this tiny external store is the shared home — ProcessLibrary and
 * InspectorControls only need:
 *
 *   const { setKind } = usePipeDrawSettingsActions();   // in handleMedium
 *   const { setAutoSnap } = usePipeDrawSettingsActions(); // in the checkbox
 *
 * Defaults mirror the live page exactly: 液体铺设, 经典发光, auto-snap OFF.
 */
export interface SguePipeDrawSettings {
  kind: SguePipePreset;
  styleId: SguePipeStyleId;
  autoSnap: boolean;
}

let drawSettings: SguePipeDrawSettings = {
  kind: "液体铺设",
  styleId: "classic",
  autoSnap: false,
};

const settingsListeners = new Set<() => void>();

export function getPipeDrawSettings(): SguePipeDrawSettings {
  return drawSettings;
}

export function setPipeDrawSettings(patch: Partial<SguePipeDrawSettings>): void {
  const next = { ...drawSettings, ...patch };
  if (next.kind === drawSettings.kind && next.styleId === drawSettings.styleId && next.autoSnap === drawSettings.autoSnap) {
    return;
  }
  drawSettings = next;
  for (const listener of settingsListeners) listener();
}

export function subscribePipeDrawSettings(listener: () => void): () => void {
  settingsListeners.add(listener);
  return () => {
    settingsListeners.delete(listener);
  };
}

export function getPipeDrawSettingsSnapshot(): SguePipeDrawSettings {
  return drawSettings;
}
