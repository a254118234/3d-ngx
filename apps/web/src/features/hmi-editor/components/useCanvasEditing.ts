"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  autoRoutePoints,
  nextObjectId,
  objectCentre,
  pipePath,
  SGUE_SAMPLE_PIPE_RADII,
  type SgueObject,
  type SguePoint,
  type SgueUiStyle,
} from "@idt/hmi-core/model";
import { marqueeHits } from "@idt/hmi-core/marquee";
import { pipeBounds } from "@idt/hmi-core/pipeline";
import { getPreviewSnapshot } from "@idt/hmi-core/preview";
import type { SgueStore } from "@idt/hmi-core/store";

export const CANVAS_WIDTH = 1400;
export const CANVAS_HEIGHT = 820;

export const SELECT_STROKE = "#20d7ff";
export const SELECT_FILL = "rgba(30,215,255,.14)";
export const HIT_STROKE = "transparent";
export const HIT_FILL = "transparent";
export const HIT_RX = 10;

export const HANDLE_SIZE = 16;
export const HANDLE_OUTER = 2;
export const HANDLE_INNER = HANDLE_SIZE - HANDLE_OUTER;
export const HANDLE_CENTRE = HANDLE_SIZE / 2 - HANDLE_OUTER; // 6
export const HANDLE_RX = 2;
export const HANDLE_FILL = "rgb(239,253,255)";
export const HANDLE_STROKE = "rgb(16,207,233)";
export const HANDLE_STROKE_WIDTH = 2.5;

export type AlignMode =
  | "left"
  | "centerX"
  | "right"
  | "top"
  | "centerY"
  | "bottom"
  | "spaceX"
  | "spaceY";

export const ALIGN_MODES: readonly AlignMode[] = [
  "left",
  "centerX",
  "right",
  "top",
  "centerY",
  "bottom",
  "spaceX",
  "spaceY",
];

/** Auto-arrange grid, measured: 3 columns from (120,120), 290 × 220 steps. */
export const ARRANGE_ORIGIN = { x: 120, y: 120 };
export const ARRANGE_COL_STEP = 290;
export const ARRANGE_ROW_STEP = 220;
export const ARRANGE_COLUMNS = 3;

export const DUPLICATE_OFFSET = 24;

function clampValue(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function clampPointShift(
  points: SguePoint[],
  dx: number,
  dy: number,
  canvas: { width: number; height: number },
): { dx: number; dy: number } {
  if (points.length === 0) return { dx: 0, dy: 0 };
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return {
    dx: clampValue(dx, -Math.min(...xs), canvas.width - Math.max(...xs)),
    dy: clampValue(dy, -Math.min(...ys), canvas.height - Math.max(...ys)),
  };
}

function copyIdPrefix(kind: SgueObject["kind"]): string {
  if (kind === "ui") return "device-copy";
  if (kind === "animation") return "effect-copy";
  return `${kind}-copy`;
}

function copySourceBounds(
  objects: SgueObject[],
  source: SgueObject[],
): { width: number; height: number } | null {
  const ordered: SgueObject[] = [];
  const queued = new Set<string>();
  const byId = new Map(objects.map((object) => [object.id, object]));
  const enqueue = (object: SgueObject) => {
    if (queued.has(object.id)) return;
    queued.add(object.id);
    ordered.push(object);
    if (object.kind !== "group") return;
    for (const childId of object.children) {
      const child = byId.get(childId);
      if (child) enqueue(child);
    }
  };
  source.forEach(enqueue);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const grow = (x: number, y: number, width: number, height: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x + (Number.isFinite(width) ? width : 0));
    maxY = Math.max(maxY, y + (Number.isFinite(height) ? height : 0));
  };
  for (const object of ordered) {
    if (object.kind === "pipe") {
      for (const point of object.points) grow(point.x, point.y, 0, 0);
    } else if (object.kind === "animation") {
      grow(object.region.x, object.region.y, object.region.width, object.region.height);
    } else if (object.kind !== "group") {
      grow(object.x, object.y, object.width, object.height);
    }
  }
  if (!Number.isFinite(minX) || !Number.isFinite(minY)) return null;
  return { width: maxX - minX, height: maxY - minY };
}

/** 复制步距（修复批 51）：外接矩形较长边向上取整 ＋ {@link DUPLICATE_OFFSET}。 */
function duplicateStep(objects: SgueObject[], source: SgueObject[]): number {
  const bounds = copySourceBounds(objects, source);
  if (!bounds) return DUPLICATE_OFFSET;
  return Math.ceil(Math.max(bounds.width, bounds.height)) + DUPLICATE_OFFSET;
}

/**
 * True for the ids that must NOT produce a status message on add.
 *
 * ① ids {@link copyIdPrefix} produces —— the live page never writes a status
 *    message when something is copied (bundle: `副本` has 0 hits).
 * ② NP-10 fix (W9): **drawn animations** (粒子效果 / 液体绘制 / 液面波动) are quiet
 *    on the live page too. Measured (MutationObserver, `svg.diagram` excluded):
 *    a successful animation create only mutates
 *    `LABEL.selection-background-toggle` + `SECTION` + `DIV.layer-row selected`
 *    (= the new animation gets auto-selected) and writes **no text at all**;
 *    a failed create mutates `[]`. The clone announced `已添加 <name>` for all
 *    three. Every animation object is minted by `nextEffectId()`
 *    (`effect-<ms>-<base36×5>`, e.g. `effect-1790951658738-4t31k`) and its only
 *    caller is `createAnimationObject()`, whose two call sites are both *drawn*
 *    animations (CanvasScene's draw path, StudioContext's liquid commit) — so
 *    this shape test is exactly "drawn animation", with no one-shot state to
 *    leak. ⛔ The liquid commit/fail messages (`液体区域已创建，可继续拖动每个控制点`
 *    / `请绘制有宽度和高度的液体区域`) are set explicitly by StudioContext and do
 *    NOT pass through here; they stay.
 *
 * `StudioStatus` uses this (via `!isCopyId(object.id)`) to keep an add quiet.
 * The name is now historical: it is "quiet on add", not only "copy".
 */
export function isCopyId(id: string): boolean {
  if (/^(device|pipe|effect|text|group|ui|animation)-copy-/.test(id)) return true;
  return /^effect-\d+-/.test(id);
}

/**
 * task-101 · 「本次新增不出声」登记表 —— 按**动作路径**标记，不按 id 形状猜。
 *
 * 原站有两条动作路径**不写状态栏**（两端各 2 遍实测、全量 `role=status` 快照、
 * 窗口 ≥6s）：`导入设备图片` 与 `提交手绘管线`。而这两条路径铸出来的 id 与「会
 * 出声」的动作**同形**——导入设备是 `device-<13位ms>-<n>-<i>`（`ProcessLibrary`
 * `:487`），从素材库拖一台设备上画布是 `device-<base36>-<n>`；手绘管线与出厂
 * 管线同为 `pipe-<base36>-<n>`（`model.ts:587`）。实测两端**拖入素材都打**
 * `已添加 主按钮` ⇒ ⛔ 形状判据（例如 `/^device-\d{10,}-\d+-\d+$/`）会顺手把
 * 「拖设备」也变哑，造出新缺陷。
 *
 * 因此由动作点显式登记、`StudioStatus` 只做查询：
 *   · `ProcessLibrary.tsx` 导入设备图片提交后对每个新 id 登记；
 *   · `PipelineDrawing.tsx` 手绘管线提交前对 `pipe.id` 登记。
 * 语义窄到「这一次新增」：撤销/重做、粘贴、导入含管线的工程都不会命中。
 *
 * ⛔ 不进 store、不进 wire、不进存档 ⇒ 不影响 E-1 导出金标；只活在内存里，
 * 条目数由用户动作次数决定（每次导入/手绘各 1 条，不随对象数增长）。
 */
const QUIET_ADD_IDS = new Set<string>();

/** 标记「这一个 id 的本次新增不要打状态栏回执」。 */
export function markQuietAdd(id: string): void {
  QUIET_ADD_IDS.add(id);
}

/** `StudioStatus` 用：这次新增是否已被动作点登记为「不出声」。 */
export function isQuietAddId(id: string): boolean {
  return QUIET_ADD_IDS.has(id);
}

/** Arrow-key nudge, measured: 1 unit, 10 with Shift. */
export const NUDGE_STEP = 1;
export const NUDGE_STEP_SHIFT = 10;

/** Marquee draft (`rect.layer-selection-draft`) — measured computed style. */
export const DRAFT_FILL = "rgba(40, 210, 255, 0.1)";
export const DRAFT_STROKE = "rgb(52, 221, 255)";
export const DRAFT_STROKE_WIDTH = 1.5;
export const DRAFT_DASH = "7 5";
export const DRAFT_RX = 3;

/** Group selection box + pipe edit nodes — measured computed style. */
export const GROUP_BOX_STROKE = "rgb(40, 223, 255)";
export const GROUP_BOX_FILL = "rgba(40, 210, 255, 0.06)";
export const GROUP_BOX_DASH = "7 6";
export const GROUP_BOX_FILTER = "drop-shadow(rgba(40, 223, 255, 0.55) 0 0 6px)";

export const NODE_HIT_R = 11.28;
export const NODE_MARKER_R = 7.28;
export const NODE_MARKER_FILL = "rgb(11, 24, 39)";
export const NODE_MARKER_STROKE = "rgb(121, 255, 69)";
export const NODE_MARKER_WIDTH = 3;
export const NODE_GUIDE_STROKE = "rgb(121, 255, 69)";
export const NODE_GUIDE_WIDTH = 1.5;
export const NODE_GUIDE_DASH = "4 4";
export const NODE_LABEL_DX = 10.28;
export const NODE_LABEL_DY = -9.28;
export const NODE_LABEL_FILL = "rgb(147,255,105)";

/**
 * The live page places the two inner pipe handles at `elbow + (-1.84r, -r)` and
 * `elbow + (+1.84r, +r)`. Back-solved from the one pipe whose handles were
 * captured WITH their guide lines: elbow (360,225) → handle (337,212.5) at
 * r = 12.5. Keeps the guides pointing out of the rounded corner.
 */
export const NODE_ELBOW_FACTOR = 1.84;

/** Fallback pipe corner radius when nothing else is known. */
export const DEFAULT_CORNER_RADIUS = 12.5;

/**
 * Pipe layer widths are all derived from one number, verified on all four
 * captured pipes (base 9/7/8 → fill 5.58/4.34/4.96, flow 4.95/3.85/4.4,
 * arrow 2.079/1.617/1.848):
 *   fill  = base × 0.62      (= the wire's `width × 0.62`)
 *   flow  = base × 0.55
 *   arrow = flow × 0.42
 */
export const PIPE_FILL_RATIO = 0.62;
export const PIPE_FLOW_RATIO = 0.55;
export const PIPE_ARROW_RATIO = 0.42;
export const PIPE_ARROW_OPACITY = 0.64;
export const PIPE_FILL_OPACITY = 0.44;
export const PIPE_FILL_PATH_LENGTH = 100;
/** Arrow dots march 1.3× slower than the flow layer (measured 1.3s vs 1s). */
export const PIPE_ARROW_DURATION_FACTOR = 1.3;
/** 状态系数 — from the live timing rule. */
export const PIPE_STATE_FACTOR: Record<string, number> = {
  running: 1,
  starting: 0.58,
  stopping: 0.34,
  paused: 1,
  stopped: 1,
};

/* ------------------------------------------------------- shipped-scene data */

/*
 * NOTE: this module deliberately keeps NO private copy of the shipped scene.
 * The loader (`parseProject`) already fills `contentBounds` and `fromId`/`toId`
 * from the real project file, and a cached table here would make those fields
 * impossible to CLEAR — a pipe whose end the user drags off its device must stop
 * snapping, which a `??` fallback would silently undo. Verified by the
 * acceptance ledger: every hit rect and every routed `d` matches the live page
 * with the loader's values alone.
 */

/**
 * Corner radius per shipped pipe. The project format carries no 拐角圆滑度, so
 * the model exposes the value we measured off the rendered `d` arcs; the id-keyed
 * table is re-exported here under its original name for convenience.
 */
export const MEASURED_PIPE_RADII: Record<string, number> = SGUE_SAMPLE_PIPE_RADII;

/** Padding the live page adds around an asset's content box to build its hit rect. */
export const HIT_PADDING = 6;

/** Ids of the shipped UI assets (the project file marks them all as `device`). */
export function isUiObject(object: SgueObject): boolean {
  if (object.kind === "ui") return true;
  if (object.kind !== "device") return false;
  return /^ui[-_]/i.test(object.id);
}

/** True for the six process devices — the only things 自动排布设备 moves. */
export function isProcessDevice(object: SgueObject): boolean {
  return object.kind === "device" && !isUiObject(object);
}

/* ------------------------------------------------------------------ extras */

/**
 * Fields the P0 model does not carry but the live rendering needs. They are
 * attached by the loader (or, until then, resolved from the shipped-scene tables
 * above). Optional, so a project without them still loads.
 */
export interface CanvasExtras {
  /** Normalised content box of the asset (the wire's `contentBounds`). */
  contentBounds?: { x: number; y: number; w: number; h: number };
  /** Explicit hit-rect inset; when present it wins over `contentBounds`. */
  hitInset?: { left: number; top: number; right: number; bottom: number };
  /** Corner radius of the hit rect. */
  hitRadius?: number;
  /** Pipe corner radius override. */
  cornerRadius?: number;
  /** Measured dash pattern / duration of the flowing layer (per pipe). */
  flowDash?: string;
  flowDuration?: string;
  arrowDash?: string;
  arrowDuration?: string;
}

export type CanvasObject = SgueObject & CanvasExtras;

export function asCanvasObject(object: SgueObject): CanvasObject {
  return object as CanvasObject;
}

/* ------------------------------------------------------------- primitives */

export interface CanvasRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type ResizeCorner = "nw" | "ne" | "sw" | "se";

export const RESIZE_CORNERS: readonly ResizeCorner[] = ["nw", "ne", "sw", "se"];

/** Image-box centre — also the rotation pivot used by `rotate(a cx cy)`. */
export function objectCenter(object: SgueObject): SguePoint {
  return objectCentre(object);
}

export function boundsOfPoints(points: SguePoint[]): CanvasRect {
  if (points.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** The asset's content box, in canvas units (absent ⇒ the full asset). */
export function contentBoxOf(object: SgueObject): CanvasRect {
  const cb = asCanvasObject(object).contentBounds ?? { x: 0, y: 0, w: 1, h: 1 };
  return {
    x: object.x + cb.x * object.width,
    y: object.y + cb.y * object.height,
    width: cb.w * object.width,
    height: cb.h * object.height,
  };
}

/** The hit rect the live page draws: content box grown by 6 on every side. */
export function hitBoxOf(object: SgueObject): CanvasRect {
  if (object.kind === "pipe") return boundsOf(object);
  const explicit = asCanvasObject(object).hitInset;
  if (explicit) {
    return {
      x: object.x + explicit.left,
      y: object.y + explicit.top,
      width: Math.max(1, object.width - explicit.left - explicit.right),
      height: Math.max(1, object.height - explicit.top - explicit.bottom),
    };
  }
  const box = contentBoxOf(object);
  return {
    x: box.x - HIT_PADDING,
    y: box.y - HIT_PADDING,
    width: Math.max(1, box.width + HIT_PADDING * 2),
    height: Math.max(1, box.height + HIT_PADDING * 2),
  };
}

/** Selection/group bounds: a pipe uses its points, everything else its hit rect. */
export function boundsOf(object: SgueObject): CanvasRect {
  if (object.kind === "pipe") {
    if (object.points.length === 0) {
      return { x: object.x, y: object.y, width: object.width, height: object.height };
    }
    return boundsOfPoints(object.points);
  }
  return hitBoxOf(object);
}

export function rectsIntersect(a: CanvasRect, b: CanvasRect): boolean {
  return !(
    a.x + a.width < b.x ||
    b.x + b.width < a.x ||
    a.y + a.height < b.y ||
    b.y + b.height < a.y
  );
}

/**
 * Containment test — kept for callers that genuinely want "is `inner` inside
 * `outer`", but **the marquee no longer uses it**.
 *
 * Marquee selection is an AREA-OVERLAP rule (≥ 60 % of the object's own box) and
 * lives in `@/lib/sgue/marquee`: the old "containment within a tolerance band"
 * reading fitted only 154 of 276 measured live readings, while the overlap rule
 * fits 275/276 (245/245 on the uncontaminated subset). See `review/VERIFY-D1-框高.md`.
 *
 * `tolerance` is in canvas units and expands the marquee on every side.
 */
export function rectContains(outer: CanvasRect, inner: CanvasRect, tolerance = 0): boolean {
  return (
    inner.x >= outer.x - tolerance &&
    inner.y >= outer.y - tolerance &&
    inner.x + inner.width <= outer.x + outer.width + tolerance &&
    inner.y + inner.height <= outer.y + outer.height + tolerance
  )
}

/*
 * `MARQUEE_TOLERANCE = 18` used to live here, together with a long note about a
 * measured band (17 ≤ t < 19) whose width depended on the marquee's own height.
 * That band was an ARTEFACT of the probe's fixed geometry: with the marquee's
 * right edge pinned at 915.5216 the x intersection is constant (135.5216), so
 * the overlap ratio grows linearly with the marquee height and the "band" was
 * just the 60 % contour crossing a fixed gap. The live rule is an area-overlap
 * ratio — see `@/lib/sgue/marquee` and `review/VERIFY-D1-框高.md` — and it
 * reproduces 275/276 measured live readings where the old model managed 154/276.
 *
 * The constant is deleted on purpose: keeping a knob nothing reads invites the
 * next reader to re-tune a model that is already falsified.
 */

export function rectContainsPoint(rect: CanvasRect, point: SguePoint): boolean {
  return (
    point.x >= rect.x &&
    point.x <= rect.x + rect.width &&
    point.y >= rect.y &&
    point.y <= rect.y + rect.height
  );
}

/** The corner radius a pipe should be drawn with. */
export function pipeRadiusOf(pipe: SgueObject): number {
  if (pipe.kind !== "pipe") return DEFAULT_CORNER_RADIUS;
  const extras = asCanvasObject(pipe);
  const styled = pipe.style.cornerRadius;
  if (extras.cornerRadius !== undefined) return extras.cornerRadius;
  const measured = MEASURED_PIPE_RADII[pipe.id];
  if (measured !== undefined && (styled === undefined || styled === 22)) return measured;
  return styled ?? measured ?? DEFAULT_CORNER_RADIUS;
}

/** `d` for a pipe, using its own measured corner radius. */
export function pathOfPipe(pipe: SgueObject): string {
  if (pipe.kind !== "pipe") return "";
  return pipePath(pipe.points, pipeRadiusOf(pipe));
}

/**
 * Two-elbow orthogonal routing — delegates to the model, so the loader, the
 * drawing tool and the canvas all route identically.
 */
export function routeElbows(first: SguePoint, last: SguePoint): [SguePoint, SguePoint] {
  const routed = autoRoutePoints(first, last);
  /* autoRoutePoints 契约上返回 4 个点（起 · 两个肘 · 终） */
  return [routed[1]!, routed[2]!];
}

/** Re-route a 4-point pipe after one of its endpoints moved. */
export function reroutePipePoints(points: SguePoint[], movedIndex: number): SguePoint[] {
  if (points.length !== 4 || (movedIndex !== 0 && movedIndex !== 3)) return points;
  /* 上方 length !== 4 已 return，此处必有 4 个点 */
  return autoRoutePoints(points[0]!, points[3]!);
}

/** Device ids a pipe is snapped to, or null when it is a free line. */
function pipeLinkOf(object: SgueObject): { fromId?: string; toId?: string } | null {
  if (object.kind !== "pipe") return null;
  const fromId = object.fromId;
  const toId = object.toId;
  if (!fromId && !toId) return null;
  return { fromId, toId };
}

/** Distance between two canvas points. */
function distance(a: SguePoint, b: SguePoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Keep snapped pipes attached to their devices.
 *
 * `fromId` / `toId` ARE the connection: while an end is linked it is re-routed
 * from that device's CURRENT centre on every render, so moving a device drags
 * its pipes along for free — the live 「自动吸附设备」 rule, measured when
 * aligning device-0 rewrote pipe#0's `d`.
 *
 * The link is dropped by the gesture layer the moment a user drags that end
 * (or when a copy is made), which reproduces the other measured rule: once an
 * endpoint leaves its device it stops snapping. Legacy projects that carry
 * neither field fall back to the shipped `SCENE_PIPE_LINKS` table, and a pipe
 * with no link at all is left exactly as the user left it.
 */
export function resolveSceneObjects(objects: SgueObject[]): SgueObject[] {
  let changed = false;
  const out = objects.map((object) => {
    if (object.kind !== "pipe") return object;
    /*
     * task-118（根因 2）：`autoRouted === false` 是「点即真值」的冻结开关。
     * 全项目读它的另外两处是渲染端 `pipeline.ts:619` 与保存端
     * `project-json.ts:236/262`（载入端 `:622` 给「文件里带真点」的管线打这个
     * 标记），这里原先**漏读** ⇒ 手势刚写进去的平移点会被本次重路由按设备中心
     * 算回原位，屏幕上于是纹丝不动。补上后：真点优先，`fromId`/`toId` 只对
     * 尚未冻结的管线生效。
     */
    if ((object as { autoRouted?: boolean }).autoRouted === false) return object;
    const link = pipeLinkOf(object);
    if (!link) return object;
    const from = link.fromId ? objects.find((o) => o.id === link.fromId) : undefined;
    const to = link.toId ? objects.find((o) => o.id === link.toId) : undefined;
    if (!from && !to) return object;

    const fromCentre = from ? objectCenter(from) : null;
    const toCentre = to ? objectCenter(to) : null;
    const points = object.points;
    const head = points.length >= 2 ? points[0] : null;
    const tail = points.length >= 2 ? points[points.length - 1] : null;

    // Which end is which: try both pairings and keep the cheaper one, so a pipe
    // stored back-to-front is not silently flipped.
    let reversed = false;
    if (head && tail && fromCentre && toCentre) {
      const straight = distance(head, fromCentre) + distance(tail, toCentre);
      const flipped = distance(head, toCentre) + distance(tail, fromCentre);
      reversed = flipped < straight;
    }

    const start = (reversed ? toCentre : fromCentre) ?? head;
    const end = (reversed ? fromCentre : toCentre) ?? tail;
    if (!start || !end) return object;

    const next = autoRoutePoints(start, end);
    changed = true;
    return { ...object, points: next, ...boundsOfPoints(next) } as SgueObject;
  });
  return changed ? out : objects;
}

export interface PipeNode {
  /** Index into `pipe.points` that this handle drives. */
  index: number;
  point: SguePoint;
  guide: { from: SguePoint; to: SguePoint } | null;
}

/** The 4 handles the live page renders for a selected pipe. */
export function pipeNodePositions(pipe: SgueObject): PipeNode[] {
  if (pipe.kind !== "pipe") return [];
  const points = pipe.points;
  if (points.length < 2) return [];
  if (points.length !== 4) {
    return points.map((point, index) => ({ index, point, guide: null }));
  }
  const radius = pipeRadiusOf(pipe);
  /* 上方 "points.length !== 4 → return" 已保证存在 */
  const elbowA = points[1]!;
  const elbowB = points[2]!;
  const innerA = { x: elbowA.x - radius * NODE_ELBOW_FACTOR, y: elbowA.y - radius };
  const innerB = { x: elbowB.x + radius * NODE_ELBOW_FACTOR, y: elbowB.y + radius };
  return [
    { index: 0, point: points[0]!, guide: null },
    { index: 1, point: innerA, guide: { from: elbowA, to: innerA } },
    { index: 2, point: innerB, guide: { from: elbowB, to: innerB } },
    { index: 3, point: points[3]!, guide: null },
  ];
}

/* ---------------------------------------------------------------- aligning */

/**
 * Alignment is computed on the IMAGE BOX — the one thing a naive implementation
 * gets wrong. Left-aligning two devices makes their `image.x` equal; the hit
 * rects land wherever their content boxes put them.
 *
 * The spacing modes move only the middle objects: the two ends keep their
 * position and the gaps between adjacent image boxes are equalised (measured).
 * Returns null when the mode is a no-op (spacing needs three objects).
 */
export function alignLayout(
  objects: SgueObject[],
  ids: string[],
  mode: AlignMode,
): Map<string, SguePoint> | null {
  /*
   * The reference box spans EVERY selected object — a pipe counts as a
   * reference — but a pipe is never MOVED by an alignment.
   *
   * Measured on the live page: device-0 + pipe-0 ⇒ 右对齐 moved device-0's image
   * from x=140 to x=398 (⇒ reference right edge 548) while pipe-0's `d` stayed
   * byte-identical. The clone used to drop pipes from the reference entirely,
   * which made "one device + one pipe" a silent no-op (1 object ⇒ below the
   * two-object minimum). See `review/FIX-D1-画布.md` §4.
   */
  const reference = objects.filter((o) => ids.includes(o.id));
  const picked = reference.filter((o) => o.kind !== "pipe");
  if (reference.length < 2 || picked.length === 0) return null;
  const out = new Map<string, SguePoint>();

  /** Devices align on their IMAGE box; a pipe contributes its point bbox. */
  const boxOf = (o: SgueObject) => {
    if (o.kind === "pipe") {
      const b = boundsOf(o);
      return { left: b.x, right: b.x + b.width, top: b.y, bottom: b.y + b.height };
    }
    return { left: o.x, right: o.x + o.width, top: o.y, bottom: o.y + o.height };
  };
  const boxes = reference.map(boxOf);

  if (mode === "spaceX" || mode === "spaceY") {
    if (picked.length < 3) return null;
    const horizontal = mode === "spaceX";
    const sorted = [...picked].sort((a, b) => (horizontal ? a.x - b.x : a.y - b.y));
    /* 上方 "picked.length < 3 → return null" 已保证至少 3 个 */
    const first = sorted[0]!;
    const last = sorted[sorted.length - 1]!;
    const start = horizontal ? first.x : first.y;
    const end = horizontal ? last.x + last.width : last.y + last.height;
    const total = sorted.reduce((sum, o) => sum + (horizontal ? o.width : o.height), 0);
    const gap = (end - start - total) / (sorted.length - 1);
    let cursor = start;
    for (const o of sorted) {
      out.set(o.id, horizontal ? { x: cursor, y: o.y } : { x: o.x, y: cursor });
      cursor += (horizontal ? o.width : o.height) + gap;
    }
    return out;
  }

  const minLeft = Math.min(...boxes.map((b) => b.left));
  const maxRight = Math.max(...boxes.map((b) => b.right));
  const minTop = Math.min(...boxes.map((b) => b.top));
  const maxBottom = Math.max(...boxes.map((b) => b.bottom));
  const centerX = (minLeft + maxRight) / 2;
  const centerY = (minTop + maxBottom) / 2;

  for (const o of picked) {
    switch (mode) {
      case "left":
        out.set(o.id, { x: minLeft, y: o.y });
        break;
      case "right":
        out.set(o.id, { x: maxRight - o.width, y: o.y });
        break;
      case "centerX":
        out.set(o.id, { x: centerX - o.width / 2, y: o.y });
        break;
      case "top":
        out.set(o.id, { x: o.x, y: minTop });
        break;
      case "bottom":
        out.set(o.id, { x: o.x, y: maxBottom - o.height });
        break;
      case "centerY":
        out.set(o.id, { x: o.x, y: centerY - o.height / 2 });
        break;
      default:
        break;
    }
  }
  return out;
}

/**
 * Pipes snap to the centre of the device their endpoint sits on, so moving a
 * device drags its pipes along — the live site rewrote pipe#0's `d` when
 * device-0 was aligned. `before` maps device id → its pre-move centre.
 */
export function pipeFollowLayout(
  objects: SgueObject[],
  next: Map<string, SguePoint>,
  before: Map<string, SguePoint>,
): Map<string, SguePoint[]> {
  const out = new Map<string, SguePoint[]>();
  const moves: Array<{ from: SguePoint; to: SguePoint }> = [];
  next.forEach((pos, id) => {
    const from = before.get(id);
    const object = objects.find((o) => o.id === id);
    if (!from || !object) return;
    moves.push({ from, to: { x: pos.x + object.width / 2, y: pos.y + object.height / 2 } });
  });
  if (moves.length === 0) return out;

  for (const object of objects) {
    if (object.kind !== "pipe") continue;
    const points = object.points;
    if (points.length < 2) continue;
    const ends = [0, points.length - 1];
    let touched = false;
    const updated = points.map((p) => ({ ...p }));
    for (const index of ends) {
      /* ends = [0, points.length-1]，且上方 length<2 已 continue */
      const end = points[index]!;
      for (const move of moves) {
        if (Math.hypot(end.x - move.from.x, end.y - move.from.y) < 0.5) {
          updated[index] = { ...move.to };
          touched = true;
        }
      }
    }
    if (touched) out.set(object.id, reroutePipePoints(updated, 0));
  }
  return out;
}

/**
 * Auto-arrange grid — PROCESS devices only, row-major, 3 columns.
 * Measured: the five UI assets never move, and the grid starts at (120,120)
 * with 290/220 steps.
 */
export function autoArrangeLayout(objects: SgueObject[]): Map<string, SguePoint> {
  const out = new Map<string, SguePoint>();
  objects
    .filter(isProcessDevice)
    .forEach((device, index) => {
      const column = index % ARRANGE_COLUMNS;
      const row = Math.floor(index / ARRANGE_COLUMNS);
      out.set(device.id, {
        x: ARRANGE_ORIGIN.x + column * ARRANGE_COL_STEP,
        y: ARRANGE_ORIGIN.y + row * ARRANGE_ROW_STEP,
      });
    });
  return out;
}

/**
 * Pipes whose endpoint sits on one of `deviceIds`, measured against the device
 * centre. Deleting a device deletes them too — measured on the live page.
 */
export function attachedPipeIds(objects: SgueObject[], deviceIds: string[]): string[] {
  const centres: SguePoint[] = [];
  for (const object of objects) {
    if (deviceIds.includes(object.id) && object.kind !== "pipe") {
      centres.push(objectCenter(object));
    }
  }
  if (centres.length === 0) return [];
  const out: string[] = [];
  for (const object of objects) {
    if (object.kind !== "pipe") continue;
    const points = object.points;
    if (points.length < 2) continue;
    const ends = [points[0]!, points[points.length - 1]!];
    if (ends.some((end) => centres.some((c) => Math.hypot(end.x - c.x, end.y - c.y) < 0.5))) {
      out.push(object.id);
    }
  }
  return out;
}

/* -------------------------------------------------------------- resize math */

/** Centre of each handle rect, in canvas units. */
export function handleCentres(object: SgueObject): Record<ResizeCorner, SguePoint> {
  const box = hitBoxOf(object);
  const left = box.x + HANDLE_CENTRE;
  const right = box.x + box.width - HANDLE_CENTRE;
  const top = box.y + HANDLE_CENTRE;
  const bottom = box.y + box.height - HANDLE_CENTRE;
  return {
    nw: { x: left, y: top },
    ne: { x: right, y: top },
    sw: { x: left, y: bottom },
    se: { x: right, y: bottom },
  };
}

/** Top-left corner of each handle rect, in canvas units. */
export function handleRects(object: SgueObject): Record<ResizeCorner, CanvasRect> {
  const box = hitBoxOf(object);
  const leftOuter = box.x - HANDLE_OUTER;
  const rightOuter = box.x + box.width - HANDLE_INNER;
  const topOuter = box.y - HANDLE_OUTER;
  const bottomOuter = box.y + box.height - HANDLE_INNER;
  const size = HANDLE_SIZE;
  return {
    nw: { x: leftOuter, y: topOuter, width: size, height: size },
    ne: { x: rightOuter, y: topOuter, width: size, height: size },
    sw: { x: leftOuter, y: bottomOuter, width: size, height: size },
    se: { x: rightOuter, y: bottomOuter, width: size, height: size },
  };
}

/**
 * Uniform, centre-anchored resize.
 *
 * `scale = |pointerNow − imageCentre| / |pointerDown − imageCentre|`
 *
 * The FIRST term of the ratio is the **actual grab point**, not the handle's
 * centre. That distinction is the whole 1.45% bug: T-B fed an identical drag
 * into both builds (grab `(265.43,280.83)`, end `(318.86,334.26)`, centre
 * `(215,225)`, all SVG units) —
 *
 *   live:  |(50.43,55.83)| = 75.24 → |(103.86,109.26)| = 150.75 → scale 2.0035 → w 300.52
 *   ours:  used the handle centre (267.5,282) ⇒ r0 = 77.49 ⇒ scale 1.9752 → w 296.28
 *
 * (live measured 300.563, old clone measured 296.212 — both reproduced.)
 * Passing a grab point is now what the pointer handler does; `corner` only
 * survives as the fallback anchor for callers that have no pointer position.
 */
export function resizeFromHandle(
  object: SgueObject,
  corner: ResizeCorner,
  delta: SguePoint,
  grab?: SguePoint,
): { x: number; y: number; width: number; height: number } {
  const centre = objectCenter(object);
  const anchor = grab ?? handleCentres(object)[corner];
  const startDistance = Math.hypot(anchor.x - centre.x, anchor.y - centre.y);
  if (startDistance < 0.001) {
    return { x: object.x, y: object.y, width: object.width, height: object.height };
  }
  const after = { x: anchor.x + delta.x, y: anchor.y + delta.y };
  const scale = Math.hypot(after.x - centre.x, after.y - centre.y) / startDistance;
  const width = Math.max(1, object.width * scale);
  const height = Math.max(1, object.height * scale);
  return { x: centre.x - width / 2, y: centre.y - height / 2, width, height };
}

/** Scale an object's geometry about an arbitrary pivot — used for groups. */
export function scaleAbout(
  object: SgueObject,
  pivot: SguePoint,
  scale: number,
): Partial<SgueObject> {
  const width = Math.max(1, object.width * scale);
  const height = Math.max(1, object.height * scale);
  const x = pivot.x + (object.x - pivot.x) * scale;
  const y = pivot.y + (object.y - pivot.y) * scale;
  const patch: Partial<SgueObject> = { x, y, width, height };
  if (object.kind === "pipe") {
    (patch as { points?: SguePoint[] }).points = object.points.map((p) => ({
      x: pivot.x + (p.x - pivot.x) * scale,
      y: pivot.y + (p.y - pivot.y) * scale,
    }));
  }
  return patch;
}

/* ------------------------------------------------------------- command bus */

/**
 * The alignment / arrange / history buttons live in `StudioToolbar.tsx`, which
 * is outside this file trio. Any panel can drive the canvas without importing
 * this hook:
 *
 * ```ts
 * dispatchCanvasCommand({ type: "align", mode: "left" });
 * ```
 */
/**
 * The two "selection is too small" messages, verbatim from the live page's
 * status bar (measured: a single unlocked object + 左对齐 renders
 * 「请选择至少 2 个未锁定的对象或编组；每个编组算一个整体」 in `.studio-status`).
 *
 * The canvas cannot render the status bar itself, so it publishes the message on
 * `SGUE_CANVAS_NOTICE` and lets the status bar subscribe. If those constants
 * belong in `model.ts`, move them — the wording is the part that must not drift.
 */
export const SGUE_CANVAS_NOTICE = "sgue:canvas-notice";

export const ALIGN_MIN_NOTICE = "请选择至少 2 个未锁定的对象或编组；每个编组算一个整体";
export const SPACING_MIN_NOTICE = "请选择至少 3 个未锁定的对象或编组；每个编组算一个整体";

/**
 * 生效分支的两条回执（N-2，2026-10-03 活原站逐键实测）。
 *
 * 原站把 8 个对齐键**全部**回执到 `.studio-status`，文案只有两种，按成对/等间距分：
 *   6 个成对键（左对齐 / 居中 / 右对齐 / 顶部对齐 / 垂直居中 / 底部对齐）
 *     → 「已按整体对齐，组内位置保持不变」
 *   2 个等间距键（水平等间距 / 垂直等间距）
 *     → 「已按整体等间距排列，组内位置保持不变」
 * 实测条件：图层行 Shift 多选「设备包装线 + 设备反应釜（+ 设备泵站）…」，每次点击前读
 * `svg.diagram` 指纹、点击后确认画布确有改动（8 键逐键 changed=true / SVG 长度或哈希
 * 变化），即「≥2 个未锁定对象被选中且对齐真的生效」；两对象与三对象两轮文案逐字相同。
 *
 * 注：原站并不派发 `sgue:canvas-notice`（探针在 window 上监听该事件，8 键 evN 全 0），
 * 那是克隆自己的状态栏通道；这里沿用克隆通道，只把**文案**对齐原站。
 */
export const ALIGN_APPLIED_NOTICE = "已按整体对齐，组内位置保持不变";
export const SPACING_APPLIED_NOTICE = "已按整体等间距排列，组内位置保持不变";

/**
 * 进入画布内联文字编辑时状态栏的文案（H128）。
 *
 * 逐字取自上游 `vendor/cjk-strings.txt:553`；上游在双击分支里把它交给状态栏
 * （`u(\`正在编辑文字：点击别处保存，Enter 换行，Esc 取消\`)`，见
 * `vendor/h-handlers.txt:1` 的 `Tn`）。`StudioStatus.tsx:200` 让这条提示一直显示
 * 到下一条状态栏消息写入为止 —— 与上游同口径。
 */
export const INLINE_TEXT_NOTICE = "正在编辑文字：点击别处保存，Enter 换行，Esc 取消";

export function dispatchCanvasNotice(message: string): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(SGUE_CANVAS_NOTICE, { detail: { message } }));
}

export const SGUE_CANVAS_COMMAND = "sgue:canvas-command";

export type CanvasCommand =
  | { type: "align"; mode: AlignMode }
  | { type: "auto-arrange" }
  | { type: "duplicate" }
  | { type: "remove" }
  | { type: "group" }
  | { type: "ungroup" }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "select-all" }
  | { type: "clear-selection" }
  | { type: "add-text" };

export function dispatchCanvasCommand(command: CanvasCommand): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<CanvasCommand>(SGUE_CANVAS_COMMAND, { detail: command }));
}

/* ------------------------------------------------------- UI asset creation */

/**
 * 工具栏「文本」 — the item the live toolbar button creates. The button builds it
 * inline (bundle @485733) instead of reading the asset library, and no library
 * entry is named 文本, so the asset lives here.
 *
 * 220×50 at 24px `#e1f2ff`, centred on the artboard — measured on the live page
 * (review/_t13-OR-after.json: x=590 y=385 for a 1400×820 canvas).
 */
const TOOLBAR_TEXT_ITEM = {
  name: "文本",
  width: 220,
  height: 50,
  text: "双击编辑文字",
  fontSize: 24,
  textColor: "#e1f2ff",
};

/**
 * The text tool's own `ui` model — the live `rn` (@485733) builds the object as
 * `{…, ui: o, src: Oo(o, w, h)}` where `o` is the four alpha defaults, then the
 * four typography defaults, then `ko(asset) = {kind, …props}`. The inspector
 * reads the OBJECT's `ui`, never its `src`, so a text object without one shows an
 * empty 文字内容, the `fontSize` fallback 20 and `UI_FALLBACK_COLOR` blue — all
 * three of which were measured as live divergences. Key order mirrors the live
 * spread so a saved `ui` block matches it.
 */
const TOOLBAR_TEXT_UI: SgueUiStyle = {
  opacity: 1,
  fillAlpha: 100,
  strokeAlpha: 100,
  textColorAlpha: 100,
  fontFamily: "Microsoft YaHei,Arial,sans-serif",
  fontWeight: 400,
  textAlign: "center",
  letterSpacing: 0,
  kind: "text",
  text: TOOLBAR_TEXT_ITEM.text,
  fontSize: TOOLBAR_TEXT_ITEM.fontSize,
  textColor: TOOLBAR_TEXT_ITEM.textColor,
  fill: "transparent",
  stroke: "transparent",
};

/**
 * `Oo(ui, w, h)` — the `data:` URI a UI asset keeps in its `src`. The live page
 * never stores a bitmap for a UI asset: it serialises the object's `ui`
 * sub-object into an inline SVG (bundle @416787) whose body `Eo(ui, w, h)`
 * (bundle @414040) draws one rounded rect plus one centred `<text>`.
 *
 * Only the branch the toolbar 「文本」 needs is ported — no shadow and no
 * multi-line wrap — but for that asset the output is byte-identical to the live
 * page's own (measured: review/_t13-OR-after.json, the added `<image>` href).
 */
function uiTextSrc(item: {
  text: string;
  fontSize: number;
  textColor: string;
  width: number;
  height: number;
}): string {
  const { width, height } = item;
  const strokeWidth = 1;
  const inset = Math.max(strokeWidth / 2, 1);
  const fontFamily = "Microsoft YaHei,Arial,sans-serif";
  const fontSize = Math.max(8, item.fontSize);

  const body =
    `<rect x="${inset}" y="${inset}" width="${Math.max(1, width - inset * 2)}" ` +
    `height="${Math.max(1, height - inset * 2)}" rx="6" fill="transparent" ` +
    `fill-opacity="1" stroke="transparent" stroke-opacity="1" stroke-width="${strokeWidth}"/>` +
    `<text x="${width / 2}" y="${height / 2}" text-anchor="middle" ` +
    `dominant-baseline="central" font-family="${fontFamily}" font-size="${fontSize}" ` +
    `font-weight="400" letter-spacing="0" fill="${item.textColor}" fill-opacity="1">` +
    `<tspan x="${width / 2}" dy="0">${item.text}</tspan></text>`;

  const defs =
    '<defs><linearGradient id="ui-gradient" gradientTransform="rotate(90,0.5,0.5)">' +
    '<stop stop-color="#1683ff" stop-opacity="1"/>' +
    '<stop offset="1" stop-color="#35d5ff" stop-opacity="1"/></linearGradient>' +
    '<filter id="ui-shadow" x="-50%" y="-50%" width="200%" height="200%">' +
    '<feDropShadow dx="0" dy="2" stdDeviation="4" flood-color="#35d5ff" flood-opacity="1"/>' +
    "</filter></defs>";

  return (
    "data:image/svg+xml;charset=utf-8," +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" ` +
        `viewBox="0 0 ${width} ${height}">${defs}<g opacity="1">${body}</g></svg>`,
    )
  );
}

/* --------------------------------------------------------------- keyboard */

/** True when the event came from somewhere that owns its own keystrokes. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (typeof HTMLElement === "undefined" || !(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return target.isContentEditable;
}

/** True when the user currently has highlighted DOM text to copy with Cmd/Ctrl+C. */
export function hasActiveDomTextSelection(): boolean {
  if (typeof window === "undefined" || typeof window.getSelection !== "function") return false;
  return Boolean(window.getSelection()?.toString().trim());
}

/** True when keyboard focus/event originates inside side panels, modals, topbar, or dropdowns. */
export function isOutsideCanvasUiTarget(target: EventTarget | null): boolean {
  if (typeof Element === "undefined" || !(target instanceof Element)) return false;
  return Boolean(
    target.closest(".inspector-panel, .topbar, .resource-panel, [role='dialog'], .ngx-select-popover"),
  );
}

/**
 * 「选择目标」的组提升梯（N-12 修复 · W5）。
 *
 * 原站实测（2026-10-03 W5 真鼠标，只读原站；脚本 `%TEMP%\leg-W5\n12d.cjs` /
 * `n12e.cjs`，读数 `n12d-orig-group.txt` / `n12e-orig-group2.txt`）：**编组内的成员
 * 一旦被命中，选择集里出现的是它所属的编组 id，与带不带 Shift 无关** ——
 *   · `E3` 普通点别处 `device-4` ⇒ `sel(1)=["device:device-4"]`；
 *   · `E4` **Shift+点组内成员**（组未选）⇒ `sel(2)=["device:device-4","group:…-lsgv"]`
 *     ⇒ 追加的是**整个组**，不是那个成员；
 *   · `E5` Shift+再点该成员（组已选）⇒ `sel(1)=["device:device-4"]` ⇒ 取消**整个组**；
 *   · `E6` 再 Shift+点 ⇒ 又回到 `sel(2)`（组加回）；
 *   · `D3` 普通点组内成员（组已选）⇒ `sel(1)=["group:…-vypf"]`；
 *   · `D4` Shift+点**另一个**成员（组已选）⇒ `sel(0)=[]` ⇒ 把组**取消**掉。
 * 克隆原先只有非 Shift 一支走这把梯子（`selectForHit`），Shift 那一支直接
 * `toggleSelect(hit.id)` ⇒ `D4` 场景得到 `["group:…","device:device-2"]`（组与其成员
 * 同时选中），既与原站不符，也让编组/导出/整组拖动各自读到自相矛盾的选择集。
 * 这里把梯子提成**模块级纯函数**，两支共用；⛔ 不改变非 Shift 一支的任何取值
 * （`owner ? owner.id : hit.id` ≡ `selectionOwnerOf(...).id`，见探针等同见证）。
 */
export function selectionOwnerOf(
  hit: SgueObject,
  groupByMember: Map<string, SgueObject>,
): SgueObject {
  if (hit.kind === "group") return hit;
  return groupByMember.get(hit.id) ?? hit;
}

/* -------------------------------------------------------------------- hook */

export interface RenderEntry {
  group: SgueObject | null;
  members: SgueObject[];
  object: SgueObject | null;
}

/**
 * Mirrors sgue.net `S(e, t)` (index-CqO-tucS.js @191835): identifies full-canvas
 * backdrop layers (`canvas-background`, `底层画布`, `ui.kind === "background"`,
 * or >=90% full-canvas anchored backdrop) so they always anchor at z-index 0
 * underneath every equipment item, pipe, animation, and group.
 */
export function isBackdropObject(
  obj: SgueObject,
  canvas?: { width: number; height: number },
): boolean {
  if (obj.kind !== "device" && obj.kind !== "ui") return false;
  if (
    obj.id === "canvas-background" ||
    obj.id.startsWith("canvas-background") ||
    /底层画布|画布背景|底图/.test(obj.name) ||
    ("ui" in obj && obj.ui?.kind === "background")
  ) {
    return true;
  }
  return Boolean(
    canvas &&
      obj.width >= canvas.width * 0.9 &&
      obj.height >= canvas.height * 0.9 &&
      Math.abs(obj.x) <= canvas.width * 0.05 &&
      Math.abs(obj.y) <= canvas.height * 0.05,
  );
}

/**
 * Mirrors sgue.net `w(k, E, J)` + `La(e)` (index-CqO-tucS.js @191835 & @1281486):
 * anchors full-canvas backdrop entries first, then emits every `group`, `device`,
 * `pipe`, `animation`, and `text` in its exact `layerOrder` (`objects`) position.
 */
export function buildRenderList(
  objects: readonly SgueObject[],
  canvas?: { width: number; height: number },
  precomputedMembers?: Map<string, SgueObject[]>,
  precomputedGroupedIds?: Set<string>,
): RenderEntry[] {
  const membersMap =
    precomputedMembers ??
    (() => {
      const m = new Map<string, SgueObject[]>();
      for (const obj of objects) {
        if (obj.kind !== "group") continue;
        m.set(
          obj.id,
          obj.children
            .map((id) => objects.find((o) => o.id === id))
            .filter((o): o is SgueObject => Boolean(o)),
        );
      }
      return m;
    })();

  const groupedSet =
    precomputedGroupedIds ??
    (() => {
      const s = new Set<string>();
      for (const obj of objects) {
        if (obj.kind !== "group") continue;
        for (const id of obj.children) s.add(id);
      }
      return s;
    })();

  const backdrops: RenderEntry[] = [];
  const foreground: RenderEntry[] = [];

  for (const obj of objects) {
    if (obj.kind === "group") {
      const rawMembers = membersMap.get(obj.id) ?? [];
      const bgMembers = rawMembers.filter((m) => isBackdropObject(m, canvas));
      const fgMembers = rawMembers.filter((m) => !isBackdropObject(m, canvas));
      const entry: RenderEntry = {
        group: obj,
        members: [...bgMembers, ...fgMembers],
        object: null,
      };
      if (bgMembers.length > 0) backdrops.push(entry);
      else foreground.push(entry);
      continue;
    }
    if (groupedSet.has(obj.id)) continue;
    const entry: RenderEntry = { group: null, members: [], object: obj };
    if (isBackdropObject(obj, canvas)) backdrops.push(entry);
    else foreground.push(entry);
  }

  return [...backdrops, ...foreground];
}

export interface CanvasEditingApi {
  /** `store.project.objects`, draft applied and linked pipes resolved. */
  objects: SgueObject[];
  /** group id → member objects (members are not rendered top-level). */
  groupMembers: Map<string, SgueObject[]>;
  /** Top-level render list; groups come first, i.e. below every pipe. */
  renderList: RenderEntry[];
  selectedIds: string[];
  selectedSet: Set<string>;
  /** The single selected object, or null when 0 / 2+ are selected. */
  soloSelected: SgueObject | null;
  groupOf: (id: string) => SgueObject | undefined;
  /** Live marquee rectangle in canvas units, or null. */
  draftRect: CanvasRect | null;
  activeCorner: ResizeCorner | null;
  interacting: boolean;

  onPointerDown: (event: React.PointerEvent<SVGSVGElement>) => void;
  onPointerMove: (event: React.PointerEvent<SVGSVGElement>) => void;
  onPointerUp: (event: React.PointerEvent<SVGSVGElement>) => void;
  onPointerCancel: (event: React.PointerEvent<SVGSVGElement>) => void;

  /**
   * 画布内联文字编辑（H128）：正在编辑的对象 id，或 null。
   *
   * 判据按 class/aria 取（Lead 2026-10-03 裁定 Q1）：编辑中的 `textarea` 带
   * `class="canvas-inline-text"` ＋ `aria-label="直接编辑画布文字"`，上游无 `id`，
   * 克隆也不补。
   */
  editingTextId: string | null;
  /** 双击画布上的对象：文本类对象进入内联编辑，其余按上游只选中。 */
  onDoubleClick: (event: React.MouseEvent<SVGSVGElement>) => void;
  /** 提交内联文字（blur / Ctrl+Enter）。 */
  commitInlineText: (value: string) => void;
  /**
   * 内联编辑框每次输入把草稿写回 `inlineDraftRef`（`H159` · V1 裁定）。
   *
   * 不依赖 DOM/焦点：`onPointerDown` 在编辑态下按这个 ref 的值提交，于是
   * 「空白框选分支 `preventDefault()` ⇒ 焦点不转移 ⇒ textarea 不 blur」这条链
   * 断掉也不影响提交。
   */
  reportInlineDraft: (value: string) => void;
  /** 取消内联文字（Esc）：只关闭，不提交。 */
  cancelInlineText: () => void;

  align: (mode: AlignMode) => void;
  autoArrange: () => void;
  duplicateSelection: () => void;
  removeSelection: () => void;
  groupSelection: () => void;
  ungroupSelection: () => void;
  selectAll: () => void;
  clearSelection: () => void;
  nudge: (dx: number, dy: number) => void;
  undo: () => void;
  redo: () => void;
  addTextObject: () => void;
}

interface MoveGesture {
  kind: "move";
  pointerId: number;
  start: SguePoint;
  ids: string[];
  origin: Map<string, SguePoint>;
  /**
   * task-118（拖管线中部 = 整条平移）：管线**没有** `x`/`y`，它的几何是
   * 「由 `fromId`/`toId` 现算的路由」或「已经烘焙的 `points`」二者之一，
   * 所以按下时要把**当前绘制用的那串点**（`objectsRef` 已过
   * `resolveSceneObjects`，即屏幕上真实的那条折线）快照下来，`move` 时整体
   * 加位移。⛔ 非管线对象不写这个表 ⇒ 那一支逐字不变。
   *
   * 原站读数（`mp.cjs --site orig --mode mid`，真鼠标 +40/+60 屏幕 px）：
   * bbox `[461,390,163,14] → [501,450,163,14]`，保存的 JSON 里 `pipe-0` 的
   * `points` 由 `[]` 变成 4 个绝对点
   * `[[286.25,331.87],[431.25,331.87],[431.25,306.87],[576.25,306.87]]`
   * = 未平移路由 `[[215,225],[360,225],[360,200],[505,200]]` 整体加
   * `(71.25,106.875)`（画布单位 = 屏幕 Δ / 0.5614035088），而 `from`/`to`
   * **保留**。⇒ 语义 = 把派生路由烘焙成绝对点并平移，链接字段不动。
   */
  pipePoints?: Map<string, SguePoint[]>;
}

interface MarqueeGesture {
  kind: "marquee";
  pointerId: number;
  start: SguePoint;
  additive: boolean;
  base: string[];
  /**
   * 预览态起的框选（H105/A1）。它只用于抬手提交的一处语义差：预览态不许在按下时
   * eager clear，所以「点空白 = 清选中」必须在提交时补（见 `onPointerUp`）。
   * 非预览路径不带这个字段 ⇒ 行为与改动前逐字相同。
   */
  preview?: boolean;
}

interface ResizeGesture {
  kind: "resize";
  pointerId: number;
  id: string;
  corner: ResizeCorner;
  start: SguePoint;
  origin: SgueObject;
}

interface PipeNodeGesture {
  kind: "pipe-node";
  pointerId: number;
  id: string;
  index: number;
  start: SguePoint;
  points: SguePoint[];
}

/**
 * 绘制动画 — an empty-canvas drag draws the effect region.
 *
 * On the live page, clicking an animation button only RECORDS the type and arms
 * 绘制动画 (the status bar's 动画 count stays 0); the object appears when the
 * region is dragged out. Creating it on the button click — which is what we did
 * — both contradicted our own hint text and made the count jump immediately.
 */
interface AnimateGesture {
  kind: "animate-region";
  pointerId: number;
  start: SguePoint;
}

type Gesture = MoveGesture | MarqueeGesture | ResizeGesture | PipeNodeGesture | AnimateGesture;

export function useCanvasEditing(
  store: SgueStore,
  svgRef: React.RefObject<SVGSVGElement | null>,
  /**
   * The active 编辑模式. Needed because an empty-canvas drag means different
   * things per mode: 绘制动画 draws an effect region, everywhere else it is a
   * marquee selection.
   */
  tool: string = "select",
  /** Called with the dragged rectangle when a 绘制动画 drag finishes. */
  onAnimateRegion?: (rect: CanvasRect) => void,
  /** false = JSON 渲染与数据绑定模式（允许点选任意元素，禁止拖拽移位/缩放/改节点） */
  allowGeometryMutation: boolean = true,
): CanvasEditingApi {
  const {
    project,
    selection,
    commit,
    updateObject,
    updateObjects,
    publishLive,
    rollbackLive,
    select,
    toggleSelect,
    clearSelection,
    undo,
    redo,
    canUndo,
    canRedo,
    setPrimary,
  } = store;

  /*
   * The live page DROPS the selection when history moves: undoing an alignment
   * leaves nothing selected and no handles on screen (measured both ways — the
   * clone used to keep its selection). See `review/FIX-D1-画布.md` §7.
   *
   * But the drop is a CONSEQUENCE of the history really moving, not an
   * unconditional side effect of the keystroke: the live keyboard handler's
   * Ctrl+Z branch calls `en()` and nothing else (bundle @443470–443560 — compare
   * the Escape branch, which does call `Ge([])`), and with both stacks empty the
   * live page is a complete no-op. Measured on the live site after an import
   * (which wipes both stacks — `zn()`, `store.setProject(…, {resetHistory:true})`):
   * `Ctrl+Z` leaves the project **and the selection** untouched, while the clone
   * used to clear the selection anyway. `canUndo`/`canRedo` are exactly "is there
   * anything to pop", so gating on them reproduces both observations.
   *
   * The same history apply also drops the PRIMARY selection (`F(null)`,
   * `I("")`, `L(null)`, `R(null)` next to `N([])` — bundle @445778 for undo,
   * @445956 for redo), so both scalars move together here as well.
   */
  const undoAndClear = useCallback(() => {
    const moved = canUndo;
    undo();
    if (moved) {
      clearSelection();
      setPrimary(null);
    }
  }, [canUndo, undo, clearSelection, setPrimary]);

  const redoAndClear = useCallback(() => {
    const moved = canRedo;
    redo();
    if (moved) {
      clearSelection();
      setPrimary(null);
    }
  }, [canRedo, redo, clearSelection, setPrimary]);

  const [draft, setDraft] = useState<Map<string, Partial<SgueObject>> | null>(null);
  const [draftRect, setDraftRect] = useState<CanvasRect | null>(null);
  const [activeCorner, setActiveCorner] = useState<ResizeCorner | null>(null);
  const [interacting, setInteracting] = useState(false);
  const [clipboard, setClipboard] = useState<SgueObject[]>([]);
  /**
   * 画布内联文字编辑（H128）中对象 id。上游用同一个状态既驱动检查器（编辑中不
   * 显示属性面）又驱动画布（对象换成 textarea）—— 克隆这一批只做画布这一半，
   * 编辑 id 也只服务于 `CanvasScene` 的渲染分支。
   */
  const [editingTextId, setEditingTextId] = useState<string | null>(null);

  const gestureRef = useRef<Gesture | null>(null);
  const draftRef = useRef<Map<string, Partial<SgueObject>> | null>(null);
  const draftRectRef = useRef<CanvasRect | null>(null);
  /**
   * These refs mirror render values so pointer/keyboard handlers can read them.
   * They are synced in an EFFECT rather than during render — assigning a ref
   * while rendering is a side effect React forbids (`react-hooks/refs`), and
   * under concurrent rendering the render can be thrown away. Handlers only ever
   * fire after paint, so the effect has already run by then.
   */
  const clipboardRef = useRef<SgueObject[]>([]);
  useEffect(() => {
    clipboardRef.current = clipboard;
  }, [clipboard]);

  /**
   * The live page's `pasteCount` (`Lt.current.pasteCount`, `tr()` @468197 /
   * `G()` @469039). It lives ON the clipboard entry on that side; here one ref
   * is enough because the clone has a single clipboard. Copying resets it to 0,
   * every paste bumps it, and the step used is `pasteCount * duplicateStep(…)`
   * —— 修复批 51：步距不再是常量 24，而是 {@link duplicateStep} 算出的
   * 「被复制集合的外接矩形较长边 + {@link DUPLICATE_OFFSET}」。
   */
  const pasteCountRef = useRef(0);

  /** `project.canvas`, so a paste can clamp without re-creating its callbacks. */
  const canvasRef = useRef(project.canvas);
  useEffect(() => {
    canvasRef.current = project.canvas;
  }, [project.canvas]);

  const objects = useMemo(() => {
    const base =
      !draft || draft.size === 0
        ? project.objects
        : project.objects.map((object) => {
            const patch = draft.get(object.id);
            return patch ? ({ ...object, ...patch } as SgueObject) : object;
          });
    return resolveSceneObjects(base);
  }, [project.objects, draft]);

  const objectsRef = useRef<SgueObject[]>(objects);
  const selectionRef = useRef<string[]>(selection);
  /** Mirrors {@link editingTextId} so the commit path can read it after unmount. */
  const editingTextIdRef = useRef<string | null>(null);
  /**
   * `H159`（V1 裁定）—— 内联编辑框的**草稿值**，编辑态下由编辑器每次输入写回。
   *
   * 为什么不读 DOM：编辑态下点画布空白会走下面第 5) 空白框选分支，那条分支要
   * `preventDefault()`（抑制兼容 `mousedown`）⇒ 焦点不转移 ⇒ textarea 不 blur，
   * 上游「blur ⇒ 提交」的语义被吞。`document.activeElement.blur()` 一类的隐式依赖
   * 一旦焦点不在该 textarea（窗口失焦／将来改动夺焦／浏览器差异）就**静默什么都不做**，
   * 现象与原 bug 不可区分且没有读数能抓住 —— 同族判据见 `H156` 主案 B（显式状态可
   * 静态审查，⛔ 不依赖隐式 DOM）。
   *
   * R1（承重）：进编辑态时用该对象**当前文本**初始化（见 `onDoubleClick` 里与
   * `editingTextIdRef.current = hit.id;` 同处），⛔ 不留 `null` —— 否则「双击后不改字、
   * 直接点空白」会拿 `null` 提交，等于**清空文字**（数据破坏）。R2：`null` 只表示
   * 「不在编辑态／未初始化」，与「用户把文字清空成空串」是两件事，提交路径按
   * `!== null` 分叉（未初始化不提交且在开发期可见）。
   */
  const inlineDraftRef = useRef<string | null>(null);
  /**
   * `H156`：`dblclick` 的命中原语。指针捕获（`capture()` →
   * `event.currentTarget.setPointerCapture`，`currentTarget` = `<svg>` 根）会把
   * 之后的 `pointerup/mouseup/click/dblclick` 的 `target` 全部重定向到根上，
   * 于是双击时 `event.target` 里**没有**对象 id。这里缓存「按下那一刻」已过门禁
   * 的对象 id：只在 `onPointerDown` 内按分支重写（函数开头清、第 3) 对象体分支写）。
   * ⛔ 不得在 `pointerup` / `finishGesture` / `releasePointerCapture` 处清空 ——
   * 双击时序是 `down→up→click→down→up→click→dblclick`，在 `up` 清空会让
   * `onDoubleClick` 读到 `null`，功能会以「看起来已修」的静默失效形式回归。
   */
  const lastObjectHitRef = useRef<string | null>(null);
  useEffect(() => {
    objectsRef.current = objects;
  }, [objects]);
  useEffect(() => {
    selectionRef.current = selection;
  }, [selection]);
  useEffect(() => {
    editingTextIdRef.current = editingTextId;
  }, [editingTextId]);
  useEffect(() => {
    draftRectRef.current = draftRect;
  }, [draftRect]);

  const selectedSet = useMemo(() => new Set(selection), [selection]);

  const groupMembers = useMemo(() => {
    const map = new Map<string, SgueObject[]>();
    for (const object of objects) {
      if (object.kind !== "group") continue;
      map.set(
        object.id,
        object.children
          .map((id) => objects.find((o) => o.id === id))
          .filter((o): o is SgueObject => Boolean(o)),
      );
    }
    return map;
  }, [objects]);

  const groupByMember = useMemo(() => {
    const map = new Map<string, SgueObject>();
    for (const object of objects) {
      if (object.kind !== "group") continue;
      for (const id of object.children) map.set(id, object);
    }
    return map;
  }, [objects]);

  const groupedIds = useMemo(() => new Set(groupByMember.keys()), [groupByMember]);

  /**
   * Exact parity with sgue.net `w(k, E, J)` + `La(e)` (index-CqO-tucS.js
   * @191835 & @1281486): full-canvas background layers (`canvas-background` /
   * `底层画布` / `ui.kind === 'background'`) ALWAYS anchor at the very bottom
   * (index 0), while every remaining `group`, `device`, `pipe`, and `effect`
   * renders in its exact `layerOrder` (`objects`) position — never hoisting a
   * `group` underneath `canvas-background`.
   */
  const renderList = useMemo<RenderEntry[]>(
    () => buildRenderList(objects, project.canvas, groupMembers, groupedIds),
    [objects, project.canvas, groupedIds, groupMembers],
  );

  const soloSelected = useMemo(() => {
    if (selection.length !== 1) return null;
    return objects.find((o) => o.id === selection[0]) ?? null;
  }, [objects, selection]);

  /* ------------------------------------------------------- coordinate maths */

  const toCanvas = useCallback(
    (clientX: number, clientY: number): SguePoint => {
      const svg = svgRef.current;
      if (!svg) return { x: 0, y: 0 };
      const box = svg.getBoundingClientRect();
      // Read the LIVE viewBox rather than the module-level CANVAS_WIDTH/HEIGHT
      // constants: 画布尺寸 is user-configurable, so those constants pinned the
      // mapping to the 1400×820 default and every pointer position was wrong on
      // any other canvas size.
      const live = svg.viewBox.baseVal;
      const width = live.width || CANVAS_WIDTH;
      const height = live.height || CANVAS_HEIGHT;
      const k = Math.min(box.width / width, box.height / height) || 1;
      // V-7（2026-10-03）：`xMidYMid meet` 是**等比装箱**，哪一轴受限取决于
      // 「盒比 vs viewBox 比」—— 原先只用 `box.width / width`，即假定**恒宽受限**。
      // 写死 786×681 时该假定侥幸成立（盒比 1.1542 < viewBox 比 1.70732），但盒改成
      // 视口内容盒后就不成立：2560×1240 盒比 1.8668、3440×1440 盒比 2.2818 都
      // > 1.70732 ⇒ **高受限**，k 与两轴的居中留边（letterbox）全变。
      // 判据（V-7 硬）：k 必须逐值等于 `svg.getScreenCTM().a`。
      const offsetX = box.x + (box.width - width * k) / 2;
      const offsetY = box.y + (box.height - height * k) / 2;
      return {
        x: (clientX - offsetX) / k,
        y: (clientY - offsetY) / k,
      };
    },
    [svgRef],
  );

  /* ------------------------------------------------------------ committing */

  /**
   * `H162` —— 手势草稿（拖拽 / 缩放 / pipe node 重连）的落盘点。
   *
   * 这段原先是**自己**在 `commit` 里铺 patch，于是绕过了 `store.withDerivedSrc`：手柄缩放
   * 只改 `{x, y, width, height}`、不重算 `src` ⇒ 画布（渲染期现算 `uiRenderHref`）看着是
   * 新的，导出/落盘（读对象自己的 `src`）却带旧尺寸载荷。现在改走 `store.updateObjects`：
   * 派生逻辑仍**只有一份**（`H143`：副本 = 版本漂移面），历史仍是一条，闭包语义与原先
   * 逐字相同（`draftRef` 先清、`setDraft(null)`、空草稿直接 return）。
   */
  const commitDraft = useCallback(() => {
    const changes = draftRef.current;
    draftRef.current = null;
    setDraft(null);
    if (!changes || changes.size === 0) return;
    updateObjects(changes);
  }, [updateObjects]);

  /*
   * NP-31（2026-10-04）：拖动几何时右栏「宽度 / 高度」面板必须**实时跟随**。
   *
   * 面板是 `store.project` 的纯投影（`InspectorControls.tsx:374` / `:379`），而拖动期间
   * 画布只写本地草稿 ⇒ 改前（b20）两端实测：面板全程冻结（device `150×150`、ui `590×58`），
   * 松手才一次性跳（`84` / `432×43`）。原站同场景是逐帧跟随
   * （ui `664.72262…→547.19289…`、device `150→123→97→72→50→36→40`）。
   *
   * 配方 A：草稿照旧（`applyPatch`，画布与手柄仍按草稿渲染），另外把**同一份草稿**按帧
   * 发布到 store 的 live 通道（`store.publishLive`：不可变更新对象，⛔ 不压 `past`、
   * ⛔ 不清 `future`）。手势结束仍走 `commitDraft → updateObjects` ⇒ **一个手势 = 恰好
   * 一条历史**（`store.commit` 用 `liveBase` 当撤销基线，见 `lib/sgue/store.ts`）。
   */
  const liveFrameRef = useRef<number | null>(null);

  const publishLiveDraft = useCallback(() => {
    liveFrameRef.current = null;
    const changes = draftRef.current;
    if (!changes || changes.size === 0) return;
    // 传副本：`applyPatch` 会原地复用同一个 Map（迟到帧读到后续改动就错了）。
    publishLive(new Map(changes));
  }, [publishLive]);

  /** 同一帧内的多次 `applyPatch`（例如按住 Shift 拖组）合并成一次发布。 */
  const scheduleLivePublish = useCallback(() => {
    if (liveFrameRef.current !== null) return;
    liveFrameRef.current = requestAnimationFrame(publishLiveDraft);
  }, [publishLiveDraft]);

  /** 手势收尾时撤掉挂起的那一帧（迟到帧会覆盖松手后写入的值）。 */
  const cancelLivePublish = useCallback(() => {
    if (liveFrameRef.current === null) return;
    cancelAnimationFrame(liveFrameRef.current);
    liveFrameRef.current = null;
  }, []);

  const applyPatch = useCallback(
    (id: string, patch: Partial<SgueObject>) => {
      const changes = draftRef.current ?? new Map<string, Partial<SgueObject>>();
      changes.set(id, { ...(changes.get(id) ?? {}), ...patch });
      draftRef.current = changes;
      setDraft(new Map(changes));
      /*
       * NP-31：草稿的每一帧都镜像进 store 的 live 通道，面板因此跟手。补丁全部由手势
       * 起点快照算出（绝对值）⇒ 重复发布幂等，与 `commit` 的落盘值逐值一致。
       */
      scheduleLivePublish(); // NP-31
    },
    [scheduleLivePublish],
  );

  /* ------------------------------------------------------------ selection */

  const selectForHit = useCallback(
    (hit: SgueObject) => {
      // 数据绑定模式（!allowGeometryMutation）下穿透 Ctrl+G 编组直接选中具体子图元，避免编组内设备/文本无法点选绑定
      const owner = allowGeometryMutation ? selectionOwnerOf(hit, groupByMember) : hit;
      const target = owner.id;
      const object = owner;
      setPrimary(object.kind === "group" ? null : object.id);
      const current = selectionRef.current;
      if (current.length === 1 && current[0] === target) return;
      select([target]);
    },
    [allowGeometryMutation, groupByMember, select, setPrimary],
  );

  /* --------------------------------------------------------- inline text */

  /**
   * 画布内联文字编辑（H128）—— 上游双击入口 `Tn(e,t)`
   * （`vendor/h-handlers.txt:1`）的克隆侧等价物。
   *
   * 上游四分支逐字语义：
   *  ① `p`（预览态）或 `n.locked` ⇒ 直接 return（既不选也不编辑）；
   *  ② 带 `ui` 且 `ui.kind === 'text' || typeof ui.text === 'string'` ⇒ 进内联编辑：
   *     先选中该对象，再置编辑 id（上游 `Mt(t)`），最后写状态栏提示；
   *  ③ 其它带 `ui` 的对象 ⇒ 只选中，不编辑；
   *  ④ 组成员 ⇒ 选中整个编组。
   * 预览态复用既有快照 `getPreviewSnapshot()`（H105/A1 那道门），⛔ 不另开门。
   *
   * 命中解析⛔ **不能**只看 `event.target`：按下时对象体分支会 `capture(event)`
   * （`setPointerCapture(event.pointerId)`，而 `event.currentTarget` 是 `<svg>`
   * 根），浏览器随后把 `pointerup/mouseup/click/dblclick` 的 `target` 全部重定向到
   * 根元素 —— 实测（`H156`，构建 #7 真鼠标双击 `(544.92,318.86)`）：`pointerdown`
   * 的 target 是 `rect[data-object-id]`，而同一位置的 `dblclick` target 是
   * `svg.diagram`，`closest('[data-object-id]')` 因而落空 ⇒ 编辑框永不出现。
   * 所以命中原语取「按下那一刻」缓存的 `lastObjectHitRef`（写点在
   * `onPointerDown` 第 3) 对象体分支，已过与按下完全相同的门禁，含覆盖层优先级）；
   * `target` 解析仍保留作交叉校验 —— 两条路任一命中都指向同一个对象。
   */
  const onDoubleClick = useCallback(
    (event: React.MouseEvent<SVGSVGElement>) => {
      if (getPreviewSnapshot() || !allowGeometryMutation) return;
      const target = event.target as Element | null;
      const targetHitId =
        target?.closest<SVGElement>("[data-object-id]")?.getAttribute("data-object-id") ?? null;
      const hitId = targetHitId ?? lastObjectHitRef.current;
      const raw = hitId ? (objectsRef.current.find((o) => o.id === hitId) ?? null) : null;
      const hit = raw && !raw.locked ? raw : null;
      if (!hit) return;

      // `"ui" in hit` is the same narrowing the renderer uses for `src`: only the
      // placed bitmap/SVG object (`kind: "device" | "ui"`) carries a `ui` sub-model.
      const ui = "ui" in hit ? hit.ui : undefined;
      const editable = Boolean(ui) && (ui?.kind === "text" || typeof ui?.text === "string");
      if (editable) {
        event.preventDefault();
        event.stopPropagation();
        selectForHit(hit);
        editingTextIdRef.current = hit.id;
        setEditingTextId(hit.id);
        /*
         * `H159` R1（承重）：草稿**必须**在进入编辑态的同一处用对象当前文本初始化，
         * ⛔ 不留 `null`。编辑器自己的 `useState(ui.text ?? "")` 是同一来源
         * （`CanvasScene.tsx`），所以两条路看到的首值逐字相同。
         */
        inlineDraftRef.current = ui?.text ?? "";
        dispatchCanvasNotice(INLINE_TEXT_NOTICE);
        return;
      }

      /*
       * 分支③/④：只选中，不编辑。走同一把梯子 `selectForHit`（含组提升）。
       * 管线与旧版 `kind:"text"` 对象在这里什么都不做：上游对既无 `ui` 又不在
       * 编组里的对象同样直接 return，而双击前的两次 click 早已把它们选好。
       */
      if (hit.kind === "device" || hit.kind === "ui" || hit.kind === "animation") {
        event.preventDefault();
        event.stopPropagation();
        selectForHit(hit);
      }
    },
    [allowGeometryMutation, selectForHit],
  );

  /**
   * 提交内联文字（blur / Ctrl+Enter）。上游组件 `ae` 的 `l(!0)`：先提交再关闭，
   * 整支只跑一次（`c.current` 一次性闸，见 `vendor/index-D5ygHA-v.js:16`）。
   *
   * 写的是 `ui.text`（⛔ 不直接改 `src`）：画布每次渲染走 `uiRenderHref`
   * （`ui-render.ts:173-181`）现算，而对象自己的 `src` 由 **store 层同步派生** ——
   * `H157`（b）落在 `store.ts` 的 `updateObject`/`withDerivedSrc`：`ui` 或宽高一变就
   * 重算 `src`（上游不变式与 bundle 指针见 `ui-render.ts:11-13`）。
   *
   * ★ 更正（`b8-③`，`H157`）：此处原写「`src` 只是落盘形态（`asset-object.ts:80` 注释
   * 同口径）」—— 那句是错的：导出与落盘读的**正是** `src`（`export/svg.ts:95-103`
   * `deviceInner` 的 `obj.src ?? ""`；`project-json.ts:499/:510`），在 (b) 落码之前
   * 它会停在旧串上（`#8` 实测：画布 `href` 863→867 而导出载荷仍 `len 863`，见
   * `review/VERIFY-H157-导出旧文案实测.md`）。
   */
  const commitInlineText = useCallback(
    (value: string) => {
      const id = editingTextIdRef.current;
      editingTextIdRef.current = null;
      /* `H159`：离开编辑态 ⇒ 草稿失效（`null` 只表示「不在编辑态」，见 R2）。 */
      inlineDraftRef.current = null;
      setEditingTextId(null);
      if (!id) return;
      const object = objectsRef.current.find((o) => o.id === id);
      if (!object || !("ui" in object) || !object.ui) return;
      updateObject(id, { ui: { ...object.ui, text: value } });
    },
    [updateObject],
  );

  /**
   * `H159`（V1）：内联编辑框每次输入把草稿写回 ref。
   *
   * 只写 ref、⛔ 不进 store（否则每敲一个字就压一次历史）；提交仍由
   * `commitInlineText` 走 `updateObject`，与上游「提交压一步」同口径。
   */
  const reportInlineDraft = useCallback((value: string) => {
    inlineDraftRef.current = value;
  }, []);

  /** 取消内联文字（Esc）：上游 `l(!1)` —— 只关闭，不提交。 */
  const cancelInlineText = useCallback(() => {
    editingTextIdRef.current = null;
    inlineDraftRef.current = null;
    setEditingTextId(null);
  }, []);

  /* -------------------------------------------------------------- gestures */

  const capture = (event: React.PointerEvent<SVGSVGElement>) => {
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* capture is best-effort; the gesture still works without it */
    }
  };

  const beginMove = (
    event: React.PointerEvent<SVGSVGElement>,
    hit: SgueObject,
    start: SguePoint,
  ) => {
    const owner = hit.kind === "group" ? hit : groupByMember.get(hit.id);
    let ids: string[];
    if (owner && owner.kind === "group") {
      ids = owner.children.filter((id: string) => objectsRef.current.some((o) => o.id === id));
    } else if (selectionRef.current.includes(hit.id) && selectionRef.current.length > 1) {
      // Dragging one member of a multi-selection collapses the selection to it.
      ids = [hit.id];
      select([hit.id]);
    } else {
      ids = [hit.id];
    }
    const origin = new Map<string, SguePoint>();
    /*
     * task-118：管线整条平移用的**点快照**（见 `MoveGesture.pipePoints`）。
     * 取 `objectsRef` 里已解析的 `points` —— 与 `CanvasScene` 画出来的那条折线
     * 同源（`pipeObjectPathD` → `resolvePipePoints` 的 from/to 分支，
     * `pipeline.ts:617-628`），所以「按下瞬间屏幕上的那条线」就是平移的基准。
     */
    const pipePoints = new Map<string, SguePoint[]>();
    for (const object of objectsRef.current) {
      if (!ids.includes(object.id)) continue;
      origin.set(object.id, { x: object.x, y: object.y });
      if (object.kind === "pipe") {
        pipePoints.set(object.id, object.points.map((point) => ({ ...point })));
      }
    }
    gestureRef.current = {
      kind: "move",
      pointerId: event.pointerId,
      start,
      ids,
      origin,
      pipePoints: pipePoints.size > 0 ? pipePoints : undefined,
    };
    setInteracting(true);
    capture(event);
  };

  const onPointerDown = useCallback(
    (event: React.PointerEvent<SVGSVGElement>) => {
      /*
       * 预览态 = 只读展示面（task-84/H77 ⑤ 的 JS 侧门；H105/A1 把它收窄成「只放行框选」）。
       *
       * 上游靠 CSS 把它做成只读：`vendor/index.css` @35280
       * `.is-preview .diagram{pointer-events:none}`（克隆在 `ExportMenu.tsx` 的
       * PREVIEW_CSS 里落了同一条）。但只靠 CSS 不够 —— 实测（构建
       * `wcbWuhQoVmf2VZ2dzpk_g`，tester ⓹-2）在预览态用真鼠标拖拽时，克隆端
       * 仍有一条命中路径改变了选中（检查器从「未选择对象」变成「储罐 设备对象」）。
       *
       * H105 真机复读（构建 #4，Lead 裁定）：原站预览态**不是**「一律不响应」，
       * 而是**照样框选** —— `.diagram` 上的 `pointer-events:none` 只挡对象命中，
       * 框选手势挂在 `<svg>` 根上，照样生效。所以预览态的 JS 门不该是「全挡」，
       * 而是**把命中（对象体/手柄/管节点）与拖拽、绘制动画全部关掉，只留框选**：
       *   · 门的位置在 `start = toCanvas(...)` **之后**（框选要真实起点）；
       *   · `additive: shift`、`base: selectionRef.current`（累加基准 = 当前选中）；
       *   · ⛔ 不把下面空白分支里的 eager clear（`if (!shift) { clearSelection(); setPrimary(null); }`）
       *     带进预览：那是非预览路径的「按下即清」语义，预览态靠抬手提交补
       *     同一效果（见 `onPointerUp` 的 `gesture.preview`）。
       * 右键仍按老口径在预览态直接返回（构建 #4 已测「预览态不选取」，一字不动）。
       */
      /*
       * 双击命中原语（`H156` · 主案 B）：每次按下**先清空**，只有下面的第 3)
       * 对象体分支会把已过门禁的对象 id 写回（其余分支＝保持清空）。
       * ⛔ 清空点只能在这里 —— 放进 `pointerup` / `finishGesture` /
       * `releasePointerCapture` 会让双击读到 `null`（时序见 `lastObjectHitRef`
       * 的声明注释），那是「看起来已修」的静默失效。
       */
      /*
       * `H159`（V1 裁定 + R1/R2）—— 编辑态下「按下即先提交草稿」，然后照常走下面的手势。
       *
       * 上游靠「焦点转移 ⇒ textarea blur ⇒ 提交」，而克隆的空白框选分支（下面第 5) 条）
       * 要 `preventDefault()` 抑制兼容 `mousedown` ⇒ 焦点不转移 ⇒ blur 不来，于是
       * 状态栏那句「点击别处保存」落空（`#8` J 腿观察项 1：`editingPresent` 仍 true、
       * 内联框仍在、对象未提交、选中反被清空）。把提交挂在**按下时刻**并读显式 ref，
       * 就不依赖焦点 —— 与 `H156` 主案 B（按下时刻缓存命中原语）同族判据：显式状态
       * 可静态审查，⛔ 不依赖隐式 DOM。⛔ 本卡**零删除/改写**既有 `preventDefault()`，
       * ⛔ 不动任何 `stopPropagation()` 位置、⛔ 不改分支顺序。
       *
       * 点自身 textarea 走不到这里：编辑器对指针/双击事件一律 `stopPropagation()`
       * （`CanvasScene.tsx`），事件到不了 `<svg>` 根 ⇒ 不提交（反例核 ⑧ 的机制）。
       * R2：`inlineDraftRef` 为 `null`（未初始化/不在编辑态）时**⛔ 不提交**，只在
       * 开发期留一条可见痕迹；用户把文字清空成 `""` 是**合法值**，照常提交。
       */
      if (editingTextIdRef.current) {
        const draft = inlineDraftRef.current;
        if (draft !== null) {
          commitInlineText(draft);
        } else if (process.env.NODE_ENV !== "production") {
          console.warn("[sgue] H159: 内联文字草稿未初始化，已跳过提交（R2）");
        }
      }

      lastObjectHitRef.current = null;

      // Right-click selects the object under the cursor and never starts a
      // gesture. Measured on the live page (tester-mouse right-button matrix,
      // `review/tester-shots/orig-t14-rmatrix.result.json` +
      // `orig-t16-rmatrix2.result.json`; task-34 case A `tools/tester-rm34a.json`
      // for the two extra classes — see `review/TESTER-鼠标点击验收.md` §4.7.2;
      // 0 step errors on both ends):
      //   · right press on a device     ⇒ selects it, replacing the selection;
      //   · right press on a UI asset   ⇒ selects it (原站读作「示例说明 设备对象」);
      //   · right press on an animation ⇒ selects it (原站读作「移动长条光 设备对象」);
      //   · right press on a pipe body ⇒ **no reaction at all** (a LEFT press at
      //     the very same point does select that pipe) ⇒ pipes must not be
      //     selected here, even though their `path` also carries
      //     `data-object-id`;
      //   · right press on empty canvas ⇒ keeps the current selection;
      //   · right press held and dragged ⇒ no marquee, no drag, no geometry
      //     change, no new DOM node (canvas childCount and `floating` constant).
      // Selection reuses the left-click path (`selectForHit`, i.e. group
      // promotion, and `toggleSelect` with shift).
      // Unmeasured, so they stay "do nothing": resize handles, pipe edit nodes,
      // and standalone `kind: "text"` / `"group"` objects.
      if (event.button === 2) {
        // 预览态（H105/A1）：预览只放行框选一条路 ⇒ 右键在这里同样什么都不选。
        if (getPreviewSnapshot()) return;
        const secondaryTarget = event.target as Element | null;
        const secondaryId =
          secondaryTarget?.closest<SVGElement>("[data-object-id]")?.getAttribute("data-object-id") ?? null;
        const secondaryRaw = secondaryId ? (objectsRef.current.find((o) => o.id === secondaryId) ?? null) : null;
        const secondaryKind = secondaryRaw?.kind;
        const secondarySelectable =
          secondaryKind === "device" || secondaryKind === "ui" || secondaryKind === "animation";
        const secondaryHit = secondaryRaw && secondarySelectable && !secondaryRaw.locked ? secondaryRaw : null;
        if (secondaryHit) {
          event.stopPropagation();
          if (event.shiftKey) {
            /*
             * Shift is additive on either button, and an additive click on the
             * canvas leaves the primary at "none" — same rule as the
             * left-button shift branch below (six-state matrix B/C are canvas
             * side and must stay at the placeholder).
             */
            toggleSelect(secondaryHit.id);
            setPrimary(null);
          } else selectForHit(secondaryHit);
        }
        return;
      }
      if (event.button !== 0) return;
      const target = event.target as Element | null;
      const start = toCanvas(event.clientX, event.clientY);
      const shift = event.shiftKey;

      /*
       * 预览态（H105/A1）：只放行框选。
       * 命中的三条路（resize handle / pipe node / object body）与 `tool === "animate"`
       * 都不进 —— 但框选照跑，而且**不看光标下面是什么**（预览态对象层已被 CSS
       * 关掉 `pointer-events`，上游也正是靠这个让框选与命中天然互斥；这里用 JS
       * 门把同一件事钉死，免得上游 CSS 万一没生效时又冒出命中路径）。
       * ⛔ 不带 eager clear（见 `onPointerDown` 头注释）：预览态的清选中在抬手提交补。
       */
      if (getPreviewSnapshot()) {
        event.preventDefault();
        gestureRef.current = {
          kind: "marquee",
          pointerId: event.pointerId,
          start,
          additive: shift,
          base: selectionRef.current,
          preview: true,
        };
        setDraftRect({ x: start.x, y: start.y, width: 0, height: 0 });
        setInteracting(true);
        capture(event);
        return;
      }

      // 1) resize handle
      const handleElement = allowGeometryMutation ? target?.closest<SVGElement>("[data-resize-handle]") : null;
      if (handleElement) {
        const id = handleElement.getAttribute("data-object-id");
        const corner = handleElement.getAttribute("data-resize-handle") as ResizeCorner | null;
        const object = objectsRef.current.find((o) => o.id === id);
        if (object && corner && !object.locked) {
          event.preventDefault();
          event.stopPropagation();
          gestureRef.current = {
            kind: "resize",
            pointerId: event.pointerId,
            id: object.id,
            corner,
            start,
            origin: object,
          };
          setActiveCorner(corner);
          setInteracting(true);
          capture(event);
          return;
        }
      }

      // 2) pipe edit node
      const nodeElement = allowGeometryMutation ? target?.closest<SVGElement>("[data-pipe-node]") : null;
      if (nodeElement) {
        const id = nodeElement.getAttribute("data-object-id");
        const index = Number(nodeElement.getAttribute("data-pipe-node"));
        const pipe = objectsRef.current.find((o) => o.id === id);
        if (pipe && pipe.kind === "pipe" && Number.isFinite(index) && !pipe.locked) {
          event.preventDefault();
          event.stopPropagation();
          gestureRef.current = {
            kind: "pipe-node",
            pointerId: event.pointerId,
            id: pipe.id,
            index,
            start,
            points: pipe.points.map((p) => ({ ...p })),
          };
          setInteracting(true);
          capture(event);
          return;
        }
      }

      // 3) 绘制动画 → the drag draws the effect region (the object is created on
      // release). NP-11 fix (W9): this branch MUST come before the object-body
      // branch below. Measured on the live page (drawing mode, five start points,
      // 2 runs each): ① bare device (850,250) ② bare animation (140,320)
      // ③ animation over a device (200,220) ④ animation region edge (410,330)
      // ⑤ blank (1000,700) — **all five create an animation, none moves an
      // object**. The clone put the object-body branch first, so ①–④ were eaten
      // by `selectForHit` + `beginMove` (⇒ `applyPatch(id,{x,y})` dragged the
      // object); only ⑤ drew. The `!raw.locked` half-condition inside the
      // object-body branch cannot produce the live behaviour by itself.
      if (allowGeometryMutation && tool === "animate" && onAnimateRegion) {
        event.preventDefault();
        gestureRef.current = {
          kind: "animate-region",
          pointerId: event.pointerId,
          start,
        };
        setDraftRect({ x: start.x, y: start.y, width: 0, height: 0 });
        setInteracting(true);
        capture(event);
        return;
      }

      // 4) object body
      const hitElement = target?.closest<SVGElement>("[data-object-id]");
      const hitId = hitElement?.getAttribute("data-object-id") ?? null;
      const raw = hitId ? (objectsRef.current.find((o) => o.id === hitId) ?? null) : null;
      const hit = allowGeometryMutation ? (raw && !raw.locked ? raw : null) : raw;

      if (hit) {
        event.stopPropagation();
        // `H156`：这里是唯一写回「双击命中原语」的地方 —— 它已经过与按下完全
        // 相同的门禁（覆盖层优先级 → `!locked` → 工具/preview 门），所以双击
        // 复用的就是「按下那一刻谁拿到对象」这个判定。
        lastObjectHitRef.current = hit.id;
        // Shift on any object toggles it, and never drags — measured: a
        // Shift-dragged member does not move, it just leaves the selection.
        if (shift) {
          /*
           * N-12 修复（W5）：Shift 这一支**必须走与非 Shift 同一把组提升梯**
           * （`selectionOwnerOf`，见其声明处的原站读数 D3/D4/E4/E5/E6）。
           * 原先这里是 `toggleSelect(hit.id)` ⇒ 命中组成员时切换的是**成员**，而
           * 非 Shift 一支提升成**组** ⇒ 「组已选 + Shift 点另一成员」会得到
           * `[group, member]`（原站 `D4` 实测 = `[]`，即把组取消）。
           */
          toggleSelect((allowGeometryMutation ? selectionOwnerOf(hit, groupByMember) : hit).id);
          // An additive CANVAS click leaves no primary behind (task-83 批次 2,
          // U2; measured as the B 态 of the six-state matrix: both ends show
          // 「未选择对象」). Only the layer-row path sets a primary on a
          // shift-click — that difference is the whole of H86.
          setPrimary(null);
          return;
        }
        // Ctrl+click REPLACES (measured); it is not additive.
        selectForHit(hit);
        if (allowGeometryMutation) {
          beginMove(event, hit, start);
        }
        return;
      }

      // 5) empty canvas → marquee
      event.preventDefault();
      if (!shift) {
        // A plain empty-canvas press clears BOTH selections (task-83 批次 2,
        // U4). A shift-drag is additive and resolves in the marquee commit.
        clearSelection();
        setPrimary(null);
      }
      gestureRef.current = {
        kind: "marquee",
        pointerId: event.pointerId,
        start,
        additive: shift,
        base: shift ? selectionRef.current : [],
      };
      setDraftRect({ x: start.x, y: start.y, width: 0, height: 0 });
      setInteracting(true);
      capture(event);
    },
    [allowGeometryMutation, clearSelection, commitInlineText, groupByMember, selectForHit, toCanvas, toggleSelect, tool, onAnimateRegion, setPrimary],
  );

  const onPointerMove = useCallback(
    (event: React.PointerEvent<SVGSVGElement>) => {
      const gesture = gestureRef.current;
      if (!gesture || gesture.pointerId !== event.pointerId) return;
      const now = toCanvas(event.clientX, event.clientY);
      const dx = now.x - gesture.start.x;
      const dy = now.y - gesture.start.y;

      if (gesture.kind === "move") {
        gesture.origin.forEach((origin, id) => {
          const pipePoints = gesture.pipePoints?.get(id);
          if (!pipePoints) {
            applyPatch(id, { x: origin.x + dx, y: origin.y + dy });
            return;
          }
          /*
           * task-118（L1「拖管线本体纹丝不动」根因 2）：管线没有 `x`/`y`，
           * 原先这一支对它写 `{x: undefined + dx, y: …}` = `NaN`，而折线由
           * `points`/`fromId`/`toId` 派生 ⇒ 写进去的几何对管线是**空操作**。
           * 现在按原站语义平移烘焙后的点，并置 `autoRouted: false`：
           *  · `resolveSceneObjects`（本文件）见该标记即不再按设备中心重路由；
           *  · `pipeline.ts:619` 渲染端同标记 ⇒ 直接画 `points`；
           *  · `project-json.ts:236/262` 保存端同标记 ⇒ 写 `points` 而不是 `[]`。
           * 三处读的是**同一个** `autoRouted`（载入端 `project-json.ts:622` 给
           * 「文件里带真点」的管线也打这个标记）⇒ 与保存后重开的语义自洽。
           * `fromId`/`toId` 保留，与原站保存值一致（原站 after JSON 仍带
           * `from`/`to`）。
           */
          applyPatch(id, {
            points: pipePoints.map((point) => ({ x: point.x + dx, y: point.y + dy })),
            autoRouted: false,
          } as Partial<SgueObject>);
        });
        return;
      }

      if (gesture.kind === "marquee" || gesture.kind === "animate-region") {
        setDraftRect({
          x: Math.min(gesture.start.x, now.x),
          y: Math.min(gesture.start.y, now.y),
          width: Math.abs(dx),
          height: Math.abs(dy),
        });
        return;
      }

      if (gesture.kind === "resize") {
        // The ratio's numerator/denominator BOTH start from the real grab point
        // (see resizeFromHandle) — using the handle centre here is the 1.45% bug.
        const resized = resizeFromHandle(gesture.origin, gesture.corner, { x: dx, y: dy }, gesture.start);
        if (gesture.origin.kind === "group") {
          const scale = gesture.origin.width === 0 ? 1 : resized.width / gesture.origin.width;
          const pivot = objectCenter(gesture.origin);
          for (const member of groupMembers.get(gesture.origin.id) ?? []) {
            applyPatch(member.id, scaleAbout(member, pivot, scale));
          }
        }
        // The hit rect needs no bookkeeping: it is derived from x/y/width/height.
        applyPatch(gesture.id, {
          x: resized.x,
          y: resized.y,
          width: resized.width,
          height: resized.height,
        });
        return;
      }

      if (gesture.kind === "pipe-node") {
        const points = gesture.points.map((p) => ({ ...p }));
        const index = Math.min(gesture.index, points.length - 1);
        /* index 由 Math.min 钳在 [.., length-1]，points 与 gesture.points 等长 */
        points[index] = {
          x: gesture.points[index]!.x + dx,
          y: gesture.points[index]!.y + dy,
        };
        const patch: Partial<SgueObject> = { points: reroutePipePoints(points, index) };
        // Dragging an end off its device UNLINKS that end — the live page stops
        // snapping it (measured), while the other end keeps following.
        const linked = patch as { fromId?: string; toId?: string };
        if (index === 0) linked.fromId = undefined;
        else if (index === 3) linked.toId = undefined;
        else {
          // An elbow edit makes the whole route hand-drawn.
          linked.fromId = undefined;
          linked.toId = undefined;
        }
        applyPatch(gesture.id, patch);
      }
    },
    [applyPatch, groupMembers, toCanvas],
  );

  const finishGesture = useCallback(
    (event: React.PointerEvent<SVGSVGElement>) => {
      const gesture = gestureRef.current;
      if (!gesture || gesture.pointerId !== event.pointerId) return;
      gestureRef.current = null;
      try {
        event.currentTarget.releasePointerCapture(event.pointerId);
      } catch {
        /* ignore */
      }

      if (gesture.kind === "animate-region") {
        const rect = draftRectRef.current;
        setDraftRect(null);
        setInteracting(false);
        setActiveCorner(null);
        // A click with no drag creates nothing: the live page needs a real
        // rectangle before an 动画 object appears.
        if (rect && rect.width > 1 && rect.height > 1) onAnimateRegion?.(rect);
        return;
      }

      if (gesture.kind === "marquee") {
        const rect = draftRectRef.current;
        setDraftRect(null);
        setInteracting(false);
        setActiveCorner(null);
        /*
         * 提交阈值（H105/A2）：**预览态起的框选盒再小也提交**。
         * 预览态的按下路径不许 eager clear，「点空白 = 清选中」只能由这次提交兜：
         * 小盒 ⇒ `marqueeHits` 返回空 ⇒ `select(additive ? base : [])` +
         * `setPrimary(null)`，正好就是一次点选的结果（点选语义不被「太小」吃掉）。
         * 非预览路径的 `> 0.5` 阈值连同它的按下期 eager clear 一字未动 ——
         * `preview` 只在预览分支里被置真，非预览的 gesture 没有这个字段。
         */
        if (rect && (rect.width > 0.5 || rect.height > 0.5 || gesture.preview)) {
          // The live rule is an AREA-OVERLAP ratio against the object's own
          // model box (≥ 60 %), not containment of its hit rect — see
          // `@/lib/sgue/marquee`. `marqueeHits` also filters `hidden` objects
          // and skips groups, which are never marquee candidates.
          const hits: string[] = [];
          for (const id of marqueeHits(rect, objectsRef.current)) {
            // A marquee that catches a member selects the whole group.
            const owner = groupByMember.get(id);
            hits.push(owner ? owner.id : id);
          }
          const merged = gesture.additive
            ? Array.from(new Set([...gesture.base, ...hits]))
            : Array.from(new Set(hits));
          select(merged);
          /*
           * The marquee resolves the primary as well (task-83 批次 2, U5): a
           * plain marquee that ends with EXACTLY one object promotes it to
           * primary, while several objects — or an additive (shift) marquee —
           * leave none. Measured as the C 态 of the six-state matrix (a 3+
           * marquee reads 「未选择对象」 on both ends).
           */
          setPrimary(!gesture.additive && merged.length === 1 ? merged[0]! : null);
        }
        return;
      }

      /*
       * NP-31：先撤掉挂起的那一帧预览再提交 —— 否则迟到帧会在 `updateObjects` 之后
       * 把 store 拉回旧草稿值（那时 `liveBase` 已清空，面板就会停在过期读数上）。
       */
      cancelLivePublish(); // NP-31
      commitDraft();
      setInteracting(false);
      setActiveCorner(null);
    },
    [cancelLivePublish, commitDraft, groupByMember, select, onAnimateRegion, setPrimary],
  );

  const onPointerCancel = useCallback((event: React.PointerEvent<SVGSVGElement>) => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    gestureRef.current = null;
    /*
     * NP-31：手势被取消（指针被浏览器抢走）时，store 里可能已经有一份按帧发布的预览值
     * —— 必须回滚到**手势前的基线**，否则面板会永远停在半途的尺寸上。
     * `store.rollbackLive` 只把 `project` 还原到基线，⛔ 不压历史、⛔ 不动 `future`；
     * 本手势一帧都没发布过（`liveBase === null`）时它是空操作。
     */
    cancelLivePublish(); // NP-31
    rollbackLive(); // NP-31
    draftRef.current = null;
    setDraft(null);
    setDraftRect(null);
    setInteracting(false);
    setActiveCorner(null);
  }, [cancelLivePublish, rollbackLive]);

  /* -------------------------------------------------------------- commands */

  const applyLayout = useCallback(
    (layout: Map<string, SguePoint>, withPipeFollow: boolean) => {
      if (layout.size === 0) return;
      commit((current) => {
        const before = new Map<string, SguePoint>();
        if (withPipeFollow) {
          current.objects.forEach((object) => {
            if (layout.has(object.id)) before.set(object.id, objectCenter(object));
          });
        }
        const follow = withPipeFollow
          ? pipeFollowLayout(current.objects, layout, before)
          : new Map<string, SguePoint[]>();
        return {
          ...current,
          objects: current.objects.map((object) => {
            const next = layout.get(object.id);
            if (next) return { ...object, x: next.x, y: next.y };
            const points = follow.get(object.id);
            if (points && object.kind === "pipe") {
              return { ...object, points } as SgueObject;
            }
            return object;
          }),
        };
      });
    },
    [commit],
  );

  const align = useCallback(
    (mode: AlignMode) => {
      const layout = alignLayout(objectsRef.current, selectionRef.current, mode);
      if (layout) {
        // N-2（2026-10-03）：生效分支也要回执 —— 原站 6 个成对键 / 2 个等间距键
        // 逐键实测都回执（文案见 ALIGN_APPLIED_NOTICE / SPACING_APPLIED_NOTICE），
        // 而克隆这里原先直接 return，状态栏停在上一条文案。几何一行未动。
        const spacing = mode === "spaceX" || mode === "spaceY";
        dispatchCanvasNotice(spacing ? SPACING_APPLIED_NOTICE : ALIGN_APPLIED_NOTICE);
        applyLayout(layout, true);
        return;
      }
      // Nothing to align — say why, the way the live page's status bar does.
      // (The clone used to fail silently.)
      const spacing = mode === "spaceX" || mode === "spaceY";
      const needed = spacing ? 3 : 2;
      const unlocked = objectsRef.current.filter(
        (o) => selectionRef.current.includes(o.id) && !o.locked,
      ).length;
      if (unlocked < needed) {
        dispatchCanvasNotice(spacing ? SPACING_MIN_NOTICE : ALIGN_MIN_NOTICE);
      }
    },
    [applyLayout],
  );

  const autoArrange = useCallback(() => {
    applyLayout(autoArrangeLayout(objectsRef.current), true);
  }, [applyLayout]);

  /**
   * Build the copies the live page's paste `G()` (@469039) builds.
   *
   * Differences from the live page, all deliberate:
   *  · the NAME is kept verbatim (`{...r}` in every branch — the clone used to
   *    append 「副本」, which also leaked into the layer row and the selection card)
   *  · ids come from `nextObjectId()` with the live prefix (`device-copy-…`), so
   *    the shape matches while the suffix generator stays the clone's own
   *    (`<base36 ms>-<counter>` vs `<decimal ms>-<5 random base36 chars>`)
   *  · a multi-object copy keeps the clone's ids too; the live `bundle` branch
   *    mints `crypto.randomUUID()` per member
   */
  const makeCopies = useCallback(
    (
      source: SgueObject[],
      offset: number,
      canvas: { width: number; height: number },
    ): SgueObject[] => {
      // `tr()` takes the `bundle` path for a multi-selection OR for anything
      // containing a group; that path is the only one that does NOT clamp.
      const bundle = source.length > 1 || source.some((object) => object.kind === "group");
      /*
       * 修复批 14：复制「组合」必须**深拷贝成员**。
       *
       * 原站粘贴组时给每个成员铸新 id、整体 +24 平移，组条目的 `members` 指向那批
       * 新 id（scout-a 三次独立实测的保存工程 `dl\231341-…json`：`ui-demo-3`
       * (1080,349)→(1104,373)、`ui-demo-4`(400,718)→(424,742)，新组 members 与源组
       * 交集为空、新组在 `layerOrder` 末位追加、组员顶层条目被组条目取代）。
       *
       * 克隆原先只复制组壳（新组 `children` 仍指向源成员 id）⇒ 同一批成员被画两遍、
       * 计数不变，且删除复制组时 `removeSelection` 对选中组展开 `children`，把源组
       * 成员一起删掉（`devices[] 11→9`）、无回执、源组 members 变悬空引用。
       *
       * 展开顺序＝源对象在前，其后按 `children` 顺序递归追加尚未出现的后代（嵌套组
       * 一并展开，每个后代只复制一次）。
       */
      const ordered: SgueObject[] = [];
      const queued = new Set<string>();
      const byId = new Map(objectsRef.current.map((object) => [object.id, object]));
      const enqueue = (object: SgueObject) => {
        if (queued.has(object.id)) return;
        queued.add(object.id);
        ordered.push(object);
        if (object.kind !== "group") return;
        for (const childId of object.children) {
          const child = byId.get(childId);
          if (child) enqueue(child);
        }
      };
      source.forEach(enqueue);
      const ids = new Map(
        ordered.map((object) => [object.id, nextObjectId(copyIdPrefix(object.kind))]),
      );
      const copied = new Set(ordered.map((object) => object.id));
      return ordered.map((object) => {
        const id = ids.get(object.id) ?? nextObjectId(copyIdPrefix(object.kind));
        if (object.kind === "pipe") {
          const shift = bundle
            ? { dx: offset, dy: offset }
            : clampPointShift(object.points, offset, offset, canvas);
          const points = object.points.map((p) => ({ x: p.x + shift.dx, y: p.y + shift.dy }));
          const box = pipeBounds(points);
          return {
            ...object,
            id,
            points,
            // The clone also keeps the polyline's box on the object (see
            // `pipeline.ts`'s routed-pipe branch); move it with the points so
            // the two never disagree. The live object has no x/y for pipes.
            x: box.x,
            y: box.y,
            width: box.width,
            height: box.height,
            /*
             * A copy is a free object: the live page clears `from`/`to` when the
             * pipe is COPIED (`tr()`: `from:void 0,to:void 0`, plus the
             * `manual:!0` flag added just below) — but
             * when the devices it points at are part of the same copy, the
             * bundle branch re-points the link at their new ids
             * (`from:e.from?r.get(e.from):void 0`), and that is the only case
             * where a copy stays connected.
             */
            fromId:
              object.fromId && copied.has(object.fromId) ? ids.get(object.fromId) : undefined,
            toId: object.toId && copied.has(object.toId) ? ids.get(object.toId) : undefined,
            /*
             * …and a copied pipe is marked MANUAL (`manual:!0`). Upstream sets
             * the flag on the COPY SNAPSHOT, not on the paste
             * (`Lt.current={kind:"pipe",item:{...V,from:void 0,to:void 0,
             * manual:!0,points:ks(V,E).map(…)}}` — bundle @468820ff), and the
             * paste branch then spreads it onto the copy. The bundle branch is
             * the exception: it spreads the pipe without `manual` (it only
             * re-points `from`/`to`), so the flag rides along the non-bundle
             * pipe path only. Measured on the live page: the saved copy carries
             * `manual:true` while the clone's used to carry `from:""`/`to:""`
             * instead (tester ⓷④, `review/TESTER-构建3复读.md`).
             */
            ...(bundle ? {} : { manual: true }),
          } as SgueObject;
        }
        if (object.kind === "text") {
          // The live text branch clamps x against the canvas width and y between
          // the font size and the canvas height (not against the object box).
          return {
            ...object,
            id,
            x: bundle ? object.x + offset : clampValue(object.x + offset, 0, canvas.width),
            y: bundle
              ? object.y + offset
              : clampValue(object.y + offset, object.fontSize, canvas.height),
          } as SgueObject;
        }
        if (bundle) {
          // Bundle devices are copied unlocked (`{...e,id,x,y,locked:!1}`), and
          // because the key is then present on the object it is written on save.
          const unlocked = object.kind === "device" || object.kind === "ui";
          return {
            ...object,
            id,
            x: object.x + offset,
            y: object.y + offset,
            ...(unlocked ? { locked: false, lockedOnWire: true } : {}),
            /*
             * 组壳必须指向**新成员**（原站粘贴出的新组 `members` 与源组成员交集为空）。
             * 缺这一步复制品就是「别名组」：画两遍 + 删除连坐源组。`ids` 已覆盖展开
             * 后的全部后代，所以嵌套组的 children 同样被重映射。
             */
            ...(object.kind === "group"
              ? { children: object.children.map((childId) => ids.get(childId) ?? childId) }
              : {}),
            ...(object.kind === "animation" && object.shapePoints
              ? { shapePoints: object.shapePoints.map((point) => ({ ...point })) }
              : {}),
            /*
             * 修复批 47 —— 动画的几何**真值在 `region`**：导出 `project-json.ts:402-426`
             * （`x: a.region.x, w: a.region.width`）与**整层**渲染 `AnimationLayer.tsx:1789-1823`
             * （`const region = o.region` ⇒ `x: region?.x ?? o.x`，而 `region` 是必填字段 ⇒ 实际永远取它）
             * 都只读它；studio 画布走 `CanvasScene.tsx:731-752` 的 `hitBoxOf(object)` ＋
             * `<AnimationEffectGroup effect={object} />`，其 `animations.ts:429-433` 是
             * `num(effect.x, num(region.x, 0))` ⇒ **顶层 x/y 优先**。两条路一旦分叉，画布与导出
             * 就各画各的：复制品原先只平移顶层 x/y，`region` 被上面的 `{...object}` 浅展开
             * **原样继承** —— 还与源**共用同一个 region 对象引用**（作者已经为动画深拷了
             * `shapePoints`，漏的正是 `region`）⇒ 实测画布四条分开了、导出四条 `region` 全同。
             * 用户实测（导出件 `…-140413.json`）：18 个「风机转动」的 region 全是
             * 148/320/41/36，导回来 18 个叠在同一个位置。
             * bundle 支的位移与顶层 x/y 同源 ⇒ dx = dy = offset；width/height 不变；
             * 位移为 0 时也产出**新对象**（⛔ 不与源共用引用）。
             */
            ...(object.kind === "animation"
              ? {
                  region: {
                    ...object.region,
                    x: object.region.x + offset,
                    y: object.region.y + offset,
                  },
                }
              : {}),
          } as SgueObject;
        }
        // Single device / animation: clamped into the canvas on both axes.
        const copyX = clampValue(object.x + offset, 0, canvas.width - object.width);
        const copyY = clampValue(object.y + offset, 0, canvas.height - object.height);
        return {
          ...object,
          id,
          x: copyX,
          y: copyY,
          ...(object.kind === "animation" && object.shapePoints
            ? { shapePoints: object.shapePoints.map((point) => ({ ...point })) }
            : {}),
          /*
           * 修复批 47（同 bundle 支）：`region` 才是动画的几何真值，必须跟着走。
           * 单件支的 x/y 会被 `clampValue` 夹住 ⇒ 位移取**实际发生的**新值减原值，
           * ⛔ 不照抄 `offset`：贴边复制时 clamp 会把位移吃掉，抄 offset 会让 region 与
           * 顶层 x/y 再次分叉（正是本 bug 的形态）。
           */
          ...(object.kind === "animation"
            ? {
                region: {
                  ...object.region,
                  x: object.region.x + (copyX - object.x),
                  y: object.region.y + (copyY - object.y),
                },
              }
            : {}),
        } as SgueObject;
      });
    },
    [],
  );

  const duplicateSelection = useCallback(() => {
    const source = objectsRef.current.filter((o) => selectionRef.current.includes(o.id));
    if (source.length === 0) return;
    /*
     * 工具栏「复制」is `tr() && G()` on the live page (@486130): copy to the
     * clipboard — which RESETS the paste counter — and paste once. The clipboard
     * keeps the ORIGINAL objects (upstream stores `{...Ht}`), so a later Ctrl+V
     * pastes the original again, one step further out.
     */
    pasteCountRef.current = 0;
    setClipboard(source.map((o) => ({ ...o })));
    pasteCountRef.current += 1;
    const copies = makeCopies(
      source,
      pasteCountRef.current * duplicateStep(objectsRef.current, source),
      canvasRef.current,
    );
    commit((current) => ({ ...current, objects: [...current.objects, ...copies] }));
    select(copies.map((c) => c.id));
    // 工具栏「复制」is `tr() && G()`: the same one-object promotion as a paste
    // (`F(i.id)` / `I(a.id)`; bundle @469039ff).
    setPrimary(copies.length === 1 && copies[0]!.kind !== "group" ? copies[0]!.id : null);
  }, [commit, makeCopies, select, setPrimary]);

  const removeSelection = useCallback(() => {
    const ids = selectionRef.current;
    if (ids.length === 0) return;
    const doomed = new Set<string>(ids);
    // Deleting a device also deletes the pipes that end on it (measured).
    for (const id of attachedPipeIds(objectsRef.current, ids)) doomed.add(id);
    for (const object of objectsRef.current) {
      if (object.kind === "group" && ids.includes(object.id)) {
        for (const child of object.children) doomed.add(child);
      }
    }
    commit((current) => ({
      ...current,
      objects: current.objects.filter((object) => !doomed.has(object.id)),
    }));
    clearSelection();
    // Deleting the selection drops the primary too (task-83 批次 2, U6 —
    // `N([])` walking together with `F(null)`/`I("")`/`L(null)`/`R(null)`,
    // cf. @467838 and the same shape @445778).
    setPrimary(null);
  }, [clearSelection, commit, setPrimary]);

  const groupSelection = useCallback(() => {
    const ids = selectionRef.current.filter((id: string) =>
      objectsRef.current.some((o) => o.id === id && o.kind !== "group"),
    );
    if (ids.length < 2) return;
    const members = objectsRef.current.filter((o) => ids.includes(o.id));
    const minX = Math.min(...members.map((m) => m.x));
    const minY = Math.min(...members.map((m) => m.y));
    const maxX = Math.max(...members.map((m) => m.x + m.width));
    const maxY = Math.max(...members.map((m) => m.y + m.height));
    const id = nextObjectId("group");
    const group = {
      id,
      kind: "group",
      name: `组合-${members.length}个图层`,
      x: minX,
      y: minY,
      width: maxX - minX,
      height: maxY - minY,
      rotation: 0,
      opacity: 1,
      locked: false,
      hidden: false,
      children: ids,
    } as SgueObject;
    commit((current) => {
      const idSet = new Set(ids);
      const firstIdx = current.objects.findIndex((o) => idSet.has(o.id));
      const insertAt = firstIdx >= 0 ? firstIdx : current.objects.length;
      const next = [...current.objects];
      next.splice(insertAt, 0, group);
      return { ...current, objects: next };
    });
    select([id]);
  }, [commit, select]);

  const ungroupSelection = useCallback(() => {
    const groups = objectsRef.current.filter(
      (o): o is SgueObject & { kind: "group"; children: string[] } =>
        o.kind === "group" && selectionRef.current.includes(o.id),
    );
    if (groups.length === 0) return;
    const ids = new Set(groups.map((g) => g.id));
    const restored = groups.flatMap((g) => g.children);
    commit((current) => ({
      ...current,
      objects: current.objects.filter((object) => !ids.has(object.id)),
    }));
    select(restored);
  }, [commit, select]);

  const selectAll = useCallback(() => {
    /*
     * Ctrl+A / 全选 selects every object but leaves NO primary behind
     * (task-83 批次 2, U7/U8 — the live select-all handler writes `N([...])`
     * with no `F`/`I`/`L`/`R` companion, so the panel stays on the
     * 「未选择对象」 placeholder for a multi-object selection). Both the
     * keyboard binding and the `select-all` command funnel through here, which
     * is why this is the only place that needs the reset.
     */
    select(objectsRef.current.map((o) => o.id));
    setPrimary(null);
  }, [select, setPrimary]);

  const nudge = useCallback(
    (dx: number, dy: number) => {
      const ids = selectionRef.current;
      if (ids.length === 0) return;
      const expanded = new Set<string>(ids);
      for (const object of objectsRef.current) {
        if (object.kind === "group" && ids.includes(object.id)) {
          for (const child of object.children) expanded.add(child);
        }
      }
      commit((current) => ({
        ...current,
        objects: current.objects.map((object) => {
          if (!expanded.has(object.id)) return object;
          if (object.kind === "pipe") {
            return {
              ...object,
              x: object.x + dx,
              y: object.y + dy,
              points: object.points.map((p) => ({ x: p.x + dx, y: p.y + dy })),
            } as SgueObject;
          }
          return { ...object, x: object.x + dx, y: object.y + dy };
        }),
      }));
    },
    [commit],
  );

  const pasteClipboard = useCallback(() => {
    const source = clipboardRef.current;
    if (source.length === 0) return;
    /*
     * Ctrl+V is `G()` alone (@469039): the clipboard entry — and therefore its
     * counter — survives, so the second paste of the same clipboard lands +48 and
     * the third +72. The clipboard itself is NOT rewritten with the copies (the
     * live page keeps pasting the original).
     */
    pasteCountRef.current += 1;
    const copies = makeCopies(
      source,
      pasteCountRef.current * duplicateStep(objectsRef.current, source),
      canvasRef.current,
    );
    commit((current) => ({ ...current, objects: [...current.objects, ...copies] }));
    select(copies.map((c) => c.id));
    /*
     * A paste of ONE object also promotes the copy to primary — upstream `G()`
     * writes `F(i.id)` for a device, `I(a.id)` for a pipe and `L(i.id)` /
     * `R(i.id)` for an effect / text (bundle @469039ff) — while the bundle
     * branch (several objects) writes `F(null),I("")`, i.e. none.
     */
    setPrimary(copies.length === 1 && copies[0]!.kind !== "group" ? copies[0]!.id : null);
  }, [commit, makeCopies, select, setPrimary]);

  /**
   * 工具栏「文本」is NOT a mode switch on the live page: pressing it immediately
   * creates a 220×50 object at the centre of the canvas and selects it.
   *
   * That object is a **UI asset**, not a legacy text object. The button calls
   * `rn({name:'文本',kind:'text',props:{…}})` (bundle @485733) and `rn` (bundle
   * @446131) pushes a `devices[]` entry that carries a `ui` sub-object — the
   * `devices` array is the one that also holds UI assets (`ui: true`), so the
   * live selection card reads 设备对象, the status bar counts it under 个 UI and
   * the property panel shows `UI 对象属性`. A `kind:"text"` object is the OTHER
   * entry point (工程库 → 添加旧版文本, {@link legacyTextObject}).
   *
   * Measured both ends (review/_t13-{OR,CL}-after.json):
   *   live  `6 台设备 · 6 个 UI · 0 个文本` · card `文本/设备对象` · eyebrow `UI 对象属性`
   *   clone `6 台设备 · 5 个 UI · 1 个文本` · card `文本框/文本对象` · eyebrow `当前文本`
   */
  const addTextObject = useCallback(() => {
    const id = nextObjectId("device");
    commit((current) => {
      const { width, height } = current.canvas;
      // The live `rn` centres the asset instead of nudging it from a corner.
      const object = {
        id,
        kind: "ui",
        role: "ui",
        name: TOOLBAR_TEXT_ITEM.name,
        ui: TOOLBAR_TEXT_UI,
        src: uiTextSrc(TOOLBAR_TEXT_ITEM),
        x: (width - TOOLBAR_TEXT_ITEM.width) / 2,
        y: (height - TOOLBAR_TEXT_ITEM.height) / 2,
        width: TOOLBAR_TEXT_ITEM.width,
        height: TOOLBAR_TEXT_ITEM.height,
        rotation: 0,
        opacity: 1,
        locked: false,
        /**
         * Wire-fidelity flag (task-56): `rn` (bundle @446131) builds its object
         * literal with a trailing `locked:!1`, so runtime-created objects DO
         * carry the `locked` key when saved, while factory objects loaded from a
         * project file that never had the key keep omitting it.
         * `writesLocked()` in `src/lib/sgue/project-json.ts` keys off this.
         */
        lockedOnWire: true,
        hidden: false,
      } as SgueObject;
      return { ...current, objects: [...current.objects, object] };
    });
    select([id]);
  }, [commit, select]);

  /* --------------------------------------------------------- command bridge */

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<CanvasCommand>).detail;
      if (!detail || typeof detail.type !== "string") return;
      switch (detail.type) {
        case "align":
          align(detail.mode);
          break;
        case "auto-arrange":
          autoArrange();
          break;
        case "duplicate":
          duplicateSelection();
          break;
        case "remove":
          removeSelection();
          break;
        case "group":
          groupSelection();
          break;
        case "ungroup":
          ungroupSelection();
          break;
        case "undo":
          undoAndClear();
          break;
        case "redo":
          redoAndClear();
          break;
        case "select-all":
          selectAll();
          break;
        case "clear-selection":
          /*
           * Escape (and anything else that raises 清空选择) clears the SET only:
           * the live key handler's Escape branch is `Ge([]),Ee("select")` with
           * no primary companion (bundle @443470–443560), unlike the history
           * apply and the delete paths, which do carry `F(null)`/`I("")`.
           * So the primary deliberately survives here (task-83 批次 2).
           */
          clearSelection();
          break;
        case "add-text":
          addTextObject();
          break;
        default:
          break;
      }
    };
    window.addEventListener(SGUE_CANVAS_COMMAND, handler);
    return () => window.removeEventListener(SGUE_CANVAS_COMMAND, handler);
  }, [
    addTextObject,
    align,
    autoArrange,
    clearSelection,
    duplicateSelection,
    groupSelection,
    redoAndClear,
    removeSelection,
    selectAll,
    undoAndClear,
    ungroupSelection,
  ]);

  /* ------------------------------------------------------------- keyboard */

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // Never steal keystrokes from a text field or a slider.
      if (isTypingTarget(event.target)) return;
      const ctrl = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();

      // Always let native browser copy/cut run when DOM text is selected.
      if (ctrl && (key === "c" || key === "x") && hasActiveDomTextSelection()) return;

      // Never hijack shortcuts in binding/preview mode or inside inspector/modal/topbar UI.
      if (
        !allowGeometryMutation ||
        getPreviewSnapshot() ||
        isOutsideCanvasUiTarget(event.target) ||
        (typeof document !== "undefined" && isOutsideCanvasUiTarget(document.activeElement))
      ) {
        return;
      }

      if (ctrl && key === "z") {
        event.preventDefault();
        if (event.shiftKey) redoAndClear();
        else undoAndClear();
        return;
      }
      if (ctrl && key === "y") {
        event.preventDefault();
        redoAndClear();
        return;
      }
      if (ctrl && key === "g") {
        event.preventDefault();
        if (event.shiftKey) ungroupSelection();
        else groupSelection();
        return;
      }
      if (ctrl && key === "c") {
        const source = objectsRef.current.filter((o) => selectionRef.current.includes(o.id));
        if (source.length > 0) {
          event.preventDefault();
          // `tr()` (@468197) resets the paste counter every time something is
          // copied, so the next paste is always the +24 step.
          pasteCountRef.current = 0;
          setClipboard(source.map((o) => ({ ...o })));
        }
        return;
      }
      if (ctrl && key === "v") {
        if (clipboardRef.current.length > 0) {
          event.preventDefault();
          pasteClipboard();
        }
        return;
      }
      if (ctrl && key === "a") {
        event.preventDefault();
        selectAll();
        return;
      }
      // The live page deletes on **Delete only**: measured (F 域 `--check-ref`
      // calibration, BUILD_ID `kBQpoSGY`) the original does NOTHING on Backspace
      // while the clone used to remove 1 device + 1 pipe; and Delete does delete
      // (tester t5 on the original: pipes 4→3, topLevel 20→18, svgNodes 95→68,
      // layerRows 15→14). 绘制管线's hook still owns Backspace for dropping its
      // last draft point, so this binding must simply not fire on Backspace in
      // any tool.
      if (event.key === "Delete") {
        if (selectionRef.current.length === 0) return;
        event.preventDefault();
        removeSelection();
        return;
      }
      // The live page does NOTHING on Escape (measured) — deliberately left
      // unimplemented so the clone does not "improve" on the original.
      if (event.key.startsWith("Arrow")) {
        if (selectionRef.current.length === 0) return;
        event.preventDefault();
        const step = event.shiftKey ? NUDGE_STEP_SHIFT : NUDGE_STEP;
        const dx = event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0;
        const dy = event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0;
        if (dx !== 0 || dy !== 0) nudge(dx, dy);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    allowGeometryMutation,
    groupSelection,
    nudge,
    pasteClipboard,
    redoAndClear,
    removeSelection,
    selectAll,
    tool,
    undoAndClear,
    ungroupSelection,
  ]);

  const groupOf = useCallback((id: string) => groupByMember.get(id), [groupByMember]);

  return {
    objects,
    groupMembers,
    renderList,
    selectedIds: selection,
    selectedSet,
    soloSelected,
    groupOf,
    draftRect,
    activeCorner,
    interacting,
    onPointerDown,
    onPointerMove,
    onPointerUp: finishGesture,
    onPointerCancel,
    editingTextId,
    onDoubleClick,
    commitInlineText,
    reportInlineDraft,
    cancelInlineText,
    align,
    autoArrange,
    duplicateSelection,
    removeSelection,
    groupSelection,
    ungroupSelection,
    selectAll,
    clearSelection,
    nudge,
    undo: undoAndClear,
    redo: redoAndClear,
    addTextObject,
  };
}
