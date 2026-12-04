"use client";

/**
 * Animated exports — GIF and PNG sequence frames.
 *
 * Frame counts, delays and phase formulas are taken from the live bundle and
 * confirmed against real artefacts:
 *
 *   单管线 GIF   液体铺设-透明流动.gif   752×222  24 frames, delay 60 ms, phase = frame * -10 * speed
 *   单动画 GIF   液位升降-透明.gif       512×352  30 frames, delay 65 ms, phase = frame * 0.065
 *   流动 GIF     管道流动路径.gif        1400×820 24 frames, delay 60 ms, whole scene
 *   管线序列帧   液体铺设-管线序列帧.zip 30 × PNG 376×111, step 0.065 s, 说明.txt
 *   透明序列帧   液位升降-透明序列帧.zip 30 × PNG 256×176, 说明.txt
 *
 * Only GIF magnifies (`exportScale`, clamp(1600/max,1,2)); the sequence-frame
 * ZIPs stay at 1:1 pixels, which is why 376×111 becomes 752×222 in the GIF but
 * stays 376×111 inside the ZIP.
 */

import type {
  SgueAnimationObject,
  SgueObject,
  SguePipeObject,
  SgueProject,
} from "../model";
import { findAnimationDef } from "../animations";
import { exportScale, objectBox, pipeBox, pixelBox } from "./geometry";
import { downloadBlob, keyOutTransparent, rasterizeSvg, canvasToPngBlob } from "./raster";
import { encodeGif, frameFromCanvas, type GifFrame } from "./gif";
import { buildZip, frameName } from "./zip";
import { animationInner, animationBox, pipeInner, sceneSvg, svgDocument } from "./svg";
import { groupLabel, pipeLabel, sceneFileName } from "./png";

export const SEQUENCE_FRAMES = 30;
export const SEQUENCE_STEP_SECONDS = 0.065;
export const PIPE_GIF_FRAMES = 24;
export const PIPE_GIF_DELAY_MS = 60;
export const ANIM_GIF_FRAMES = 30;
export const ANIM_GIF_DELAY_MS = 65;

export const PIPE_SEQUENCE_NOTE = "透明 PNG 序列帧，共 30 帧，每帧 65 毫秒。";
export const ANIM_SEQUENCE_NOTE = "PNG 透明序列帧，共 30 帧，每帧 65 毫秒。";

export interface ProgressReporter {
  (message: string): void;
}

/**
 * Download label for an animation — the live app names the file from
 * `Yo[kind].label`, i.e. the table label, never the raw stored string. A real
 * project file already stores the label (`effects[].kind: "液面波动"`), so those
 * come through unchanged; a code-shaped `type` (`level`, as our own showcase
 * scenes and older builds write) is normalised to its label (`液位升降`).
 * Unknown types keep the raw string so a newer project still downloads.
 */
export function animationLabel(anim: SgueAnimationObject): string {
  const raw = anim.type || "";
  return findAnimationDef(raw)?.name || raw || "动画";
}

/* --------------------------------------------------------------- pipe GIF */

function pipeFrame(
  pipe: SguePipeObject,
  devices: SgueObject[],
  box: ReturnType<typeof pipeBox>,
  size: { width: number; height: number },
  phase: number,
): string {
  return svgDocument(
    box,
    `<g>${pipeInner({ ...pipe, flow: { ...pipe.flow, stateId: "running" } }, devices, phase)}</g>`,
    false,
  ).replace(
    /width="[^"]*" height="[^"]*"/,
    `width="${size.width}" height="${size.height}"`,
  );
}

/**
 * 单管线 GIF → `${medium}-透明流动.gif`, 24 frames × 60 ms.
 * The live phase is `frame * -10 * speed`, which makes the flow travel one
 * dash period per ~10 frames.
 */
export async function exportPipeGif(pipe: SguePipeObject, project: SgueProject): Promise<Blob> {
  const devices = project.objects.filter((o) => !o.hidden);
  const box = pixelBox(pipeBox(pipe, devices, project.canvas));
  const scale = exportScale(box.width, box.height);
  const size = {
    width: Math.ceil(box.width * scale),
    height: Math.ceil(box.height * scale),
  };
  const frames: GifFrame[] = [];
  for (let frame = 0; frame < PIPE_GIF_FRAMES; frame += 1) {
    const phase = frame * -10 * pipe.flow.speed;
    const svg = pipeFrame(pipe, devices, box, size, phase);
    const canvas = await rasterizeSvg(svg, size.width, size.height);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (ctx) keyOutTransparent(ctx, canvas.width, canvas.height);
    frames.push(frameFromCanvas(canvas, PIPE_GIF_DELAY_MS));
    canvas.width = 0;
    canvas.height = 0;
  }
  const bytes = encodeGif(frames, { width: size.width, height: size.height, delay: PIPE_GIF_DELAY_MS });
  const blob = new Blob([bytes as unknown as BlobPart], { type: "image/gif" });
  downloadBlob(blob, `${pipeLabel(pipe)}-透明流动.gif`);
  return blob;
}

/* ---------------------------------------------------------- animation GIF */

/** 单动画 GIF → `${label}-透明.gif` (or `-带背景高清.gif`), 30 frames × 65 ms. */
export async function exportAnimationGif(
  anim: SgueAnimationObject,
  project: SgueProject,
  withBackground = false,
): Promise<Blob> {
  const box = pixelBox(animationBox(anim));
  const scale = exportScale(box.width, box.height);
  const size = {
    width: Math.ceil(box.width * scale),
    height: Math.ceil(box.height * scale),
  };

  let backdrop: HTMLImageElement | null = null;
  if (withBackground) {
    const sceneSvgText = sceneSvg(project, "all");
    backdrop = await import("./raster").then((m) => m.svgToImage(sceneSvgText));
  }

  const frames: GifFrame[] = [];
  for (let frame = 0; frame < ANIM_GIF_FRAMES; frame += 1) {
    const time = frame * SEQUENCE_STEP_SECONDS;
    const svg = svgDocument(box, animationInner(anim, time), false);
    const canvas = await rasterizeSvg(svg, size.width, size.height);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (ctx) {
      if (backdrop) {
        const { compositeOver } = await import("./raster");
        const overlay = await import("./raster").then((m) =>
          m.svgToImage(svgDocument(box, animationInner(anim, time), false)),
        );
        compositeOver(ctx, overlay, backdrop, canvas.width, canvas.height);
      }
      keyOutTransparent(ctx, canvas.width, canvas.height);
    }
    frames.push(frameFromCanvas(canvas, ANIM_GIF_DELAY_MS));
    canvas.width = 0;
    canvas.height = 0;
  }
  const bytes = encodeGif(frames, { width: size.width, height: size.height, delay: ANIM_GIF_DELAY_MS });
  const blob = new Blob([bytes as unknown as BlobPart], { type: "image/gif" });
  const label = animationLabel(anim);
  downloadBlob(blob, `${label}-${withBackground ? "带背景高清" : "透明"}.gif`);
  return blob;
}

/* ------------------------------------------------------------- flow GIF */

/** 流动 GIF → `管道流动路径.gif`: the whole pipe layer, 24 frames × 60 ms. */
export async function exportFlowGif(project: SgueProject): Promise<Blob> {
  const { width, height } = project.canvas;
  const frames: GifFrame[] = [];
  for (let frame = 0; frame < PIPE_GIF_FRAMES; frame += 1) {
    const svg = sceneSvg(project, "pipes", 0, frame * -10);
    const canvas = await rasterizeSvg(svg, width, height);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (ctx) keyOutTransparent(ctx, canvas.width, canvas.height);
    frames.push(frameFromCanvas(canvas, PIPE_GIF_DELAY_MS));
    canvas.width = 0;
    canvas.height = 0;
  }
  const bytes = encodeGif(frames, { width, height, delay: PIPE_GIF_DELAY_MS });
  const blob = new Blob([bytes as unknown as BlobPart], { type: "image/gif" });
  downloadBlob(blob, "管道流动路径.gif");
  return blob;
}

/* ------------------------------------------------------- sequence frames */

async function framesToZip(
  build: (frame: number) => string,
  size: { width: number; height: number },
  note: string,
  filename: string,
  onProgress?: ProgressReporter,
  progressLabel?: (frame: number, total: number) => string,
): Promise<Blob> {
  const entries: { name: string; data: Uint8Array }[] = [];
  for (let frame = 0; frame < SEQUENCE_FRAMES; frame += 1) {
    progressLabel?.(frame + 1, SEQUENCE_FRAMES);
    onProgress?.(progressLabel?.(frame + 1, SEQUENCE_FRAMES) ?? "生成序列帧…");
    const canvas = await rasterizeSvg(build(frame), size.width, size.height);
    const blob = await canvasToPngBlob(canvas);
    entries.push({ name: frameName(frame + 1), data: new Uint8Array(await blob.arrayBuffer()) });
    canvas.width = 0;
    canvas.height = 0;
  }
  entries.push({ name: "说明.txt", data: new TextEncoder().encode(note) });
  const zip = await buildZip(entries);
  downloadBlob(zip, filename);
  return zip;
}

/** 管线序列帧 → `${medium}-管线序列帧.zip`, 30 × PNG at 1:1 pixels. */
export async function exportPipeFrames(
  pipe: SguePipeObject,
  project: SgueProject,
  onProgress?: ProgressReporter,
): Promise<Blob> {
  const devices = project.objects.filter((o) => !o.hidden);
  const box = pixelBox(pipeBox(pipe, devices, project.canvas));
  const label = pipeLabel(pipe);
  return framesToZip(
    (frame) => {
      const phase = -frame * SEQUENCE_STEP_SECONDS * 92 * pipe.flow.speed;
      return svgDocument(
        box,
        `<g>${pipeInner({ ...pipe, flow: { ...pipe.flow, stateId: "running" } }, devices, phase)}</g>`,
        false,
      );
    },
    { width: box.width, height: box.height },
    PIPE_SEQUENCE_NOTE,
    `${label}-管线序列帧.zip`,
    onProgress,
    (frame) => `正在生成管线序列帧 ${frame}/${SEQUENCE_FRAMES}`,
  );
}

/** 透明序列帧 → `${label}-透明序列帧.zip`, 30 × PNG at 1:1 pixels. */
export async function exportAnimationFrames(
  anim: SgueAnimationObject,
  _project: SgueProject,
  onProgress?: ProgressReporter,
): Promise<Blob> {
  const box = pixelBox(animationBox(anim));
  return framesToZip(
    (frame) => svgDocument(box, animationInner(anim, frame * SEQUENCE_STEP_SECONDS), false),
    { width: box.width, height: box.height },
    ANIM_SEQUENCE_NOTE,
    `${animationLabel(anim)}-透明序列帧.zip`,
    onProgress,
    () => "生成序列帧…",
  );
}

/* ------------------------------------------------------------ group export */

export async function exportGroupGif(
  objects: SgueObject[],
  project: SgueProject,
): Promise<Blob> {
  const boxes = objects.map((o) => objectBox(o, 8));
  const minX = Math.min(...boxes.map((b) => b.x));
  const minY = Math.min(...boxes.map((b) => b.y));
  const maxX = Math.max(...boxes.map((b) => b.x + b.width));
  const maxY = Math.max(...boxes.map((b) => b.y + b.height));
  const box = pixelBox({ x: minX, y: minY, width: maxX - minX, height: maxY - minY });
  const scale = exportScale(box.width, box.height);
  const size = { width: Math.ceil(box.width * scale), height: Math.ceil(box.height * scale) };

  const frames: GifFrame[] = [];
  for (let frame = 0; frame < SEQUENCE_FRAMES; frame += 1) {
    const time = frame * SEQUENCE_STEP_SECONDS;
    const svg = sceneSvg(project, "all", time, -time * 92).replace(
      /<svg([^>]*)>/,
      `<svg$1 width="${size.width}" height="${size.height}">`,
    );
    const canvas = await rasterizeSvg(svg, size.width, size.height);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (ctx) keyOutTransparent(ctx, canvas.width, canvas.height);
    frames.push(frameFromCanvas(canvas, ANIM_GIF_DELAY_MS));
    canvas.width = 0;
    canvas.height = 0;
  }
  const bytes = encodeGif(frames, { width: size.width, height: size.height, delay: ANIM_GIF_DELAY_MS });
  const blob = new Blob([bytes as unknown as BlobPart], { type: "image/gif" });
  downloadBlob(blob, `${groupLabel(objects.length)}.gif`);
  return blob;
}

export { sceneFileName };
