"use client";

/**
 * PNG / SVG file exports for a single object, for a 组合, and for the whole scene.
 *
 * Sizes come straight from the geometry module and match the live artefacts:
 *   单设备 PNG   设备-透明.png       202×202   (objectBox(obj, 26), 1:1)
 *   单管线 PNG   液体铺设-透明.png   376×111   (pipeBox, 1:1)
 *   组合 PNG     组合-3个图层.png    1060×400  (成员 pad 10, 光栅 2×)
 *   全图 PNG     工业组态画面.png    1400×820
 *   单设备 SVG   设备-透明.svg       含 <defs>
 *   单管线 SVG   液体铺设-透明.svg   不含 <defs>
 *
 * Two different magnifications live here and they are NOT the same knob:
 *  · `exportScale` (1600/longest, clamped 1–2) is the GIF-family magnifier and is
 *    not used in this file — 376×111 stays 376×111 in the PNG/SVG but becomes
 *    752×222 in 单管线 GIF.
 *  · the 组合 PNG is the ONE PNG the live app rasterises at a hard 2× and pads its
 *    members by 10px instead of 26px (see `GROUP_PNG_SCALE` / `groupMemberBox`).
 *    That is the whole of NP-8: hard-coding the single-object 26px + 1:1 made
 *    组合-3个图层.png 562×232 instead of the live 1060×400.
 */

import type { SgueObject, SgueProject } from "../model";
import { SGUE_PIPE_PRESET_TABLE, type SguePipeObject } from "../model";
import { downloadText, downloadBlob, canvasToPngBlob, rasterizeSvg } from "./raster";
import { objectSvg, sceneSvg, type SceneScope } from "./svg";
import { objectBox, pixelBox, type Box } from "./geometry";

export const SVG_MIME = "image/svg+xml;charset=utf-8";

/* -------------------------------------------------------------- filenames */

/** `液体铺设` / `气体` … — the medium's label, used in every pipe filename. */
export function pipeLabel(pipe: SguePipeObject): string {
  const id = pipe.style.presetId;
  // `presetId` wins; `preset` (a label) is only the fallback for objects written
  // before the id field existed — same order as the Inspector / LayerLibrary chains.
  const entry =
    SGUE_PIPE_PRESET_TABLE.find((p) => p.id === id) ??
    SGUE_PIPE_PRESET_TABLE.find((p) => p.label === pipe.style.preset);
  return entry?.label ?? pipe.style.preset ?? "管线";
}

export function sceneFileName(scope: SceneScope, ext: "png" | "svg"): string {
  const stem =
    scope === "devices" ? "设备图层" : scope === "pipes" ? "管道图层" : "工业组态画面";
  return `${stem}.${ext}`;
}

/** The live names for a single object. */
export function objectFileNames(object: SgueObject): { png: string; svg: string } {
  if (object.kind === "pipe") {
    const label = pipeLabel(object);
    return { png: `${label}-透明.png`, svg: `${label}-透明.svg` };
  }
  if (object.kind === "animation") {
    const label = object.type || "动画";
    return { png: `${label}-透明.png`, svg: `${label}-透明.svg` };
  }
  return { png: "设备-透明.png", svg: "设备-透明.svg" };
}

/* ------------------------------------------------------------------- save */

/** Rasterise an SVG string and save it as a 1:1 PNG. */
export async function savePng(svg: string, box: Box, filename: string): Promise<Blob> {
  const box_ = pixelBox(box);
  const canvas = await rasterizeSvg(svg, box_.width, box_.height);
  const blob = await canvasToPngBlob(canvas);
  canvas.width = 0;
  canvas.height = 0;
  downloadBlob(blob, filename);
  return blob;
}

/** Save an already-built SVG string as a file. */
export function saveSvgText(svg: string, filename: string): void {
  downloadText(svg, filename, SVG_MIME);
}

/* ------------------------------------------------------------- single object */

export async function exportObjectPng(object: SgueObject, project: SgueProject): Promise<Blob> {
  const { svg, box } = objectSvg(object, project);
  return savePng(svg, box, objectFileNames(object).png);
}

export function exportObjectSvg(object: SgueObject, project: SgueProject): void {
  const { svg } = objectSvg(object, project);
  saveSvgText(svg, objectFileNames(object).svg);
}

/* ---------------------------------------------------------------- the scene */

export async function exportScenePng(
  project: SgueProject,
  scope: SceneScope,
): Promise<Blob> {
  const svg = sceneSvg(project, scope);
  const box: Box = { x: 0, y: 0, width: project.canvas.width, height: project.canvas.height };
  return savePng(svg, box, sceneFileName(scope, "png"));
}

export function exportSceneSvg(project: SgueProject, scope: SceneScope): void {
  saveSvgText(sceneSvg(project, scope), sceneFileName(scope, "svg"));
}

/* ------------------------------------------------------------------ groups */

export function groupLabel(count: number): string {
  return `组合-${count}个图层`;
}

export async function exportGroupPng(
  objects: SgueObject[],
  project: SgueProject,
): Promise<Blob> {
  const box = groupBox(objects, project);
  const inner = objects
    .map((o) => {
      const { svg } = objectSvg(o, project);
      return stripSvgWrapper(svg);
    })
    .join("");
  const svg = objectSvg(objects[0], project).svg.replace(
    /<svg[^>]*>[\s\S]*<\/svg>/,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.ceil(box.width)}" height="${Math.ceil(
      box.height,
    )}" viewBox="${box.x} ${box.y} ${box.width} ${box.height}">${inner}</svg>`,
  );
  /*
   * Deliberately NOT `savePng()`: that helper is the 1:1 path every other PNG in
   * this file uses (202×202, 376×111, 1400×820 are all 1:1 and stay 1:1). The
   * live group PNG is the one PNG drawn onto a canvas 2× the group box.
   */
  const box_ = pixelBox(box);
  const canvas = await rasterizeSvg(svg, box_.width, box_.height, { scale: GROUP_PNG_SCALE });
  const blob = await canvasToPngBlob(canvas);
  canvas.width = 0;
  canvas.height = 0;
  downloadBlob(blob, `${groupLabel(objects.length)}.png`);
  return blob;
}

function stripSvgWrapper(svg: string): string {
  const open = svg.indexOf(">");
  const close = svg.lastIndexOf("</svg>");
  return open < 0 || close < 0 ? "" : svg.slice(open + 1, close);
}

/** Live `Js(member, 10)` — the group box pads every member by 10, not by 26. */
const GROUP_MEMBER_PAD = 10;

/** The live 组合 PNG is the one PNG rasterised at 2× the group box (NP-8). */
const GROUP_PNG_SCALE = 2;

/**
 * The live `Zs(members, …)` group box: the union of the members' own boxes,
 * clipped to the canvas, 1px floor on both sides.
 *
 * Why the padding is 10 here and 26 everywhere else: the single-object export
 * calls `Js(obj, 26)`, while the live group walk calls `Js(member, 10)` for
 * device/effect members and `Ns(member)` for the rest, then clamps the union into
 * `X.width`/`X.height`. So 26 is right for 单设备 PNG (202×202) and wrong for the
 * group — the two must NOT be unified (unifying them was the NP-8 defect).
 */
function groupBox(objects: SgueObject[], project: SgueProject): Box {
  const boxes = objects.map((o) => groupMemberBox(o, project));
  const minX = Math.max(0, Math.min(...boxes.map((b) => b.x)));
  const minY = Math.max(0, Math.min(...boxes.map((b) => b.y)));
  const maxX = Math.min(project.canvas.width, Math.max(...boxes.map((b) => b.x + b.width)));
  const maxY = Math.min(project.canvas.height, Math.max(...boxes.map((b) => b.y + b.height)));
  return {
    x: minX,
    y: minY,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
  };
}

/**
 * One member's contribution to the group box.
 *  · pipe  → `pipeBox()`, the live `Ns(pipe)`: routed points grown by `width+34`,
 *            itself canvas-clamped and 1px-floored (geometry.ts:150).
 *  · effect→ our `animation` objects ARE the wire's `effects[]` entries
 *            (project-json.ts:369), so they take the same 10px a device takes —
 *            not the 8px `animationBox()` uses on the single-animation path.
 *  · text  → grouped with device/ui at 10px. The live `Ns(text)` box has no port
 *            in this repo and no text object exists in the shipped scene, so this
 *            is an unverified guess (report R6) rather than a copied formula.
 *  · rest  → device/ui rects grown by `GROUP_MEMBER_PAD`.
 */
function groupMemberBox(object: SgueObject, project: SgueProject): Box {
  if (object.kind === "pipe") return objectSvg(object, project).box;
  if (object.kind === "animation") {
    const region = object.region;
    return objectBox(
      { x: region.x, y: region.y, width: region.width, height: region.height },
      GROUP_MEMBER_PAD,
    );
  }
  return objectBox(object, GROUP_MEMBER_PAD);
}
