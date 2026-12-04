/**
 * Export geometry — direct ports of the live app's bounding-box math.
 *
 * Every formula here was read out of the original bundle (vendor/index-D5ygHA-v.js)
 * and then re-verified against real downloaded artefacts:
 *
 *   · `objectBox(obj, pad)`  ← the live `Js(e,t)`: the ROTATED axis-aligned box of
 *     {x,y,w,h} grown by `pad` on all four sides.
 *     Verified: a 150×150 device with pad 26 exports as 202×202 (设备-透明.png).
 *   · `pipeBox(pipe, devices)` ← the live `Ns(e,t)`: the routed polyline's own
 *     bounding box grown by `pipe.width + 34`, clamped into the canvas.
 *     Verified: pipe-0 (x 215..505, y 200..225, width 9) exports as
 *     viewBox "172 157 376 111" → 376×111 (液体铺设-透明.png).
 *   · `exportScale(w,h)`     ← the live `wc(e,t)`: clamp(1600 / max(w,h), 1, 2).
 *     Only the GIF family scales (376→752, 256→512); PNG/SVG/ZIP stay 1:1.
 *   · `routePipe(...)`       ← the live `ks → Os → x` chain: an orthogonal Z-route
 *     between two device centres with a rounded corner of `cornerRadius`
 *     (clamped to half of each adjacent segment).
 *     Verified byte-for-byte against all four shipped pipes, e.g. pipe-0:
 *       M 215 225 L 347.5 225 Q 360 225 360 212.5 L 360 212.5 Q 360 200 372.5 200 L 505 200
 */

import { pipePath, type SgueObject, type SguePipeObject, type SguePoint } from "../model";

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Vec2 {
  x: number;
  y: number;
}

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

/** The live `Js(e,t)` — rotated AABB of an object's rect, grown by `pad`. */
export function objectBox(
  obj: { x: number; y: number; width: number; height: number; rotation?: number },
  pad = 0,
): Box {
  const cx = obj.x + obj.width / 2;
  const cy = obj.y + obj.height / 2;
  const rad = ((obj.rotation ?? 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const corners: Vec2[] = [
    { x: obj.x, y: obj.y },
    { x: obj.x + obj.width, y: obj.y },
    { x: obj.x, y: obj.y + obj.height },
    { x: obj.x + obj.width, y: obj.y + obj.height },
  ].map((p) => {
    const dx = p.x - cx;
    const dy = p.y - cy;
    return { x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos };
  });
  const xs = corners.map((p) => p.x);
  const ys = corners.map((p) => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  return {
    x: minX - pad,
    y: minY - pad,
    width: Math.max(...xs) - minX + pad * 2,
    height: Math.max(...ys) - minY + pad * 2,
  };
}

/** Union of several boxes — used for groups and multi-object exports. */
export function unionBox(boxes: Box[]): Box | null {
  if (boxes.length === 0) return null;
  const minX = Math.min(...boxes.map((b) => b.x));
  const minY = Math.min(...boxes.map((b) => b.y));
  const maxX = Math.max(...boxes.map((b) => b.x + b.width));
  const maxY = Math.max(...boxes.map((b) => b.y + b.height));
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/* ------------------------------------------------------------ pipe routing */

function deviceCentre(device: SgueObject): Vec2 {
  return { x: device.x + device.width / 2, y: device.y + device.height / 2 };
}

/** Edges of a device, used to find the mid-line the Z-route bends around. */
function edges(device: SgueObject) {
  return {
    left: device.x,
    right: device.x + device.width,
    top: device.y,
    bottom: device.y + device.height,
  };
}

/**
 * The live router: `ks()` resolves the two endpoints (device centres when the
 * pipe has no free-drawn points) and `Os()` turns them into an orthogonal route.
 *
 * The shipped sample's four pipes all bend around the mid-line between the two
 * facing device edges, which is exactly what this reproduces. Obstacle
 * avoidance (the live router also pushes around other devices) is NOT
 * implemented — for the shipped scene it never changes the result.
 */
export function routePipe(pipe: SguePipeObject, devices: SgueObject[]): SguePoint[] {
  if (pipe.points.length >= 2) return pipe.points.map((p) => ({ ...p }));

  const link = pipe as SguePipeObject & { from?: string; to?: string };
  const from = devices.find((d) => d.id === link.from);
  const to = devices.find((d) => d.id === link.to);
  if (!from || !to) return pipe.points.map((p) => ({ ...p }));

  const a = deviceCentre(from);
  const b = deviceCentre(to);
  const ea = edges(from);
  const eb = edges(to);

  if (Math.abs(b.x - a.x) >= Math.abs(b.y - a.y)) {
    // Horizontal-dominant: go sideways to the mid-line, then vertically, then on.
    const mid = b.x >= a.x ? (ea.right + eb.left) / 2 : (ea.left + eb.right) / 2;
    return [
      { x: a.x, y: a.y },
      { x: mid, y: a.y },
      { x: mid, y: b.y },
      { x: b.x, y: b.y },
    ];
  }
  const mid = b.y >= a.y ? (ea.bottom + eb.top) / 2 : (ea.top + eb.bottom) / 2;
  return [
    { x: a.x, y: a.y },
    { x: a.x, y: mid },
    { x: b.x, y: mid },
    { x: b.x, y: b.y },
  ];
}

/** The pipe's `d` — `routePipe` + the model's rounded-corner path builder. */
export function pipePathOf(pipe: SguePipeObject, devices: SgueObject[]): string {
  const points = routePipe(pipe, devices);
  if (points.length === 0) return "";
  return pipePath(points, pipe.style.cornerRadius ?? 22);
}

/**
 * The live `Ns(e,t)`: pipe bbox from its routed points, grown by `width + 34`
 * and clamped into the canvas.
 */
export function pipeBox(
  pipe: SguePipeObject,
  devices: SgueObject[],
  canvas: { width: number; height: number },
): Box {
  const points = routePipe(pipe, devices);
  if (points.length === 0) return { x: 0, y: 0, width: canvas.width, height: canvas.height };
  const r = pipe.style.width + 34;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const x0 = Math.max(0, Math.min(...xs) - r);
  const y0 = Math.max(0, Math.min(...ys) - r);
  const x1 = Math.min(canvas.width, Math.max(...xs) + r);
  const y1 = Math.min(canvas.height, Math.max(...ys) + r);
  return {
    x: x0,
    y: y0,
    width: Math.max(1, x1 - x0),
    height: Math.max(1, y1 - y0),
  };
}

/* -------------------------------------------------------------- misc sizes */

/** The live `wc(e,t)` — export magnification, GIF family only. */
export function exportScale(width: number, height: number): number {
  const longest = Math.max(width, height);
  if (!longest) return 1;
  return clamp(1600 / longest, 1, 2);
}

/** Round a box out to whole pixels the way the live export does. */
export function pixelBox(box: Box): Box {
  return {
    x: Math.floor(box.x),
    y: Math.floor(box.y),
    width: Math.ceil(box.width),
    height: Math.ceil(box.height),
  };
}

/** Serialise a box as an SVG `viewBox` — raw values, matching the live files. */
export function viewBoxOf(box: Box): string {
  return `${box.x} ${box.y} ${box.width} ${box.height}`;
}
