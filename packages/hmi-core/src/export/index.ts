"use client";


import { useCallback, useRef, useState } from "react";

import type {
  SgueAnimationObject,
  SgueGroupObject,
  SgueObject,
  SguePipeObject,
  SguePipeStyleId,
  SgueProject,
} from "../model";
import { SGUE_PIPE_STYLE_IDS, SGUE_PIPE_STYLES } from "../model";
import { parseProjectJson, projectFileName, serializeProjectToJson } from "../project-json";
import {
  canvasToPngBlob,
  downloadBlob,
  downloadText,
  isBrowser,
  keyOutTransparent,
  rasterizeSvg,
} from "./raster";
import {
  exportGroupPng,
  exportObjectPng,
  exportObjectSvg,
  exportScenePng,
  exportSceneSvg,
  groupLabel,
} from "./png";
import {
  animationLabel,
  exportAnimationFrames,
  exportAnimationGif,
  exportFlowGif,
  exportPipeFrames,
  exportPipeGif,
} from "./sequence";
import { encodePanoramaMp4 } from "./mp4";
import { exportScale, unionBox, type Box } from "./geometry";
import { encodeGif, frameFromCanvas, type GifFrame } from "./gif";
import { animationInner, deviceInner, objectSvg, pipeInner, svgDocument, textInner } from "./svg";
import { buildZip, frameName } from "./zip";

export const SELECTION_EXPORT_KEYS = [
  "device-png",
  "device-svg",
  "pipe-png",
  "pipe-svg",
  "pipe-gif",
  "pipe-sequence",
  "anim-gif",
  "anim-svg",
  "transparent-sequence",
  "group-png",
  "delete",
] as const;

export const OVERALL_EXPORT_KEYS = [
  "scene-device-png",
  "scene-device-svg",
  "scene-pipe-png",
  "scene-pipe-svg",
  "scene-flow-gif",
  "full-png",
  "full-svg",
  "panorama-mp4",
] as const;

export const PROJECT_FILE_KEYS = [
  "save-json",
  "open-json",
  "auto-arrange-devices",
  "add-legacy-text",
] as const;

export type SgueSelectionExportKey = (typeof SELECTION_EXPORT_KEYS)[number];
export type SgueOverallExportKey = (typeof OVERALL_EXPORT_KEYS)[number];
export type SgueProjectFileKey = (typeof PROJECT_FILE_KEYS)[number];
export type SgueExportKey =
  | SgueSelectionExportKey
  | SgueOverallExportKey
  | SgueProjectFileKey
  | (string & {});

export const PANORAMA_KEY = "panorama-mp4";

export const EXPORT_STATUS = {
  generated: "文件已生成，已发起浏览器下载",
  failed: "下载失败，请重试",
  pipeFramesDone: "管线序列帧已生成，已发起下载",
  generating: "生成序列帧…",
  saving: "正在保存…",
  savedLocal: "已保存到本机",
  saveFailed: "本机保存失败 · 请导出工程",
  openFailed: "工程文件打开失败，请确认选择的是本工具保存的 JSON 文件",
  busy: "正在生成，请稍候…",
  deleted: (n: number) => `已删除 ${n} 个所选对象`,
  pipeFramesProgress: (frame: number, total = 30) => `正在生成管线序列帧 ${frame}/${total}`,
  encoding: (percent: number) => `编码中 ${percent}%`,
} as const;

const SILENT_EXPORT_KEYS: readonly string[] = [
  "scene-device-png",
  "scene-device-svg",
  "scene-pipe-png",
  "scene-pipe-svg",
  "scene-flow-gif",
  "full-png",
  "full-svg",
  "transparent-sequence",
];
const PANEL_SILENT_EXPORT_KEYS: readonly string[] = [
  "device-png",
  "device-svg",
  "pipe-png",
  "pipe-svg",
  "pipe-gif",
  "anim-gif",
  "anim-svg",
  /* ⛔ `pipe-sequence` is ABSENT on purpose: the live panel DOES report its
     per-frame `正在生成管线序列帧 N/30` plus the final line. */
];

export type SgueSelectionKind = "none" | "device" | "pipe" | "animation" | "text" | "group";

function familyOfKind(kind: SgueObject["kind"]): SgueSelectionKind {
  if (kind === "ui") return "device";
  if (kind === "device" || kind === "pipe" || kind === "animation" || kind === "text") return kind;
  return "group";
}
export function selectionKindOf(
  objects: SgueObject[],
  primary?: SgueObject,
): SgueSelectionKind {
  if (objects.length === 0) return "none";
  if (objects.length > 1) {
    const main = primary && objects.some((object) => object.id === primary.id) ? primary : undefined;
    if (main) {
      const mainFamily = familyOfKind(main.kind);
      if (mainFamily === "device" || mainFamily === "pipe" || mainFamily === "animation") {
        return mainFamily;
      }
    }
    const first = objects[0].kind;
    if (!objects.every((object) => object.kind === first)) return "group";
    const family = familyOfKind(first);
    return family === "group" || family === "text" ? "group" : family;
  }
  return familyOfKind(objects[0].kind);
}

/**
 * The live enable matrix, measured by clicking every key in all three
 * selection states (11 disabled clicks produced no file, no error, no toast).
 */
const ENABLED_BY_KIND: Record<SgueSelectionKind, readonly string[]> = {
  none: [],
  pipe: ["pipe-png", "pipe-svg", "pipe-gif", "pipe-sequence", "delete"],
  device: ["device-png", "device-svg", "delete"],
  animation: ["anim-gif", "anim-svg", "transparent-sequence", "delete"],
  text: ["delete"],
  group: ["group-png", "delete"],
};

export function isSelectionExportEnabled(kind: SgueSelectionKind, key: string): boolean {
  return ENABLED_BY_KIND[kind].includes(key);
}

/* ---------------------------------------------------------------- context */

export interface SgueExportContext {
  project: SgueProject;
  selected: SgueObject[];
  primary?: SgueObject;
  animationBackground?: boolean;
  report?: (message: string) => void;
  selectionPanel?: boolean;
  replaceProject?: (project: SgueProject, text: string) => void;
  onPanoramaReady?: (blob: Blob, url: string) => void;
}

export interface SgueExportResult {
  ok: boolean;
  key: string;
  blob?: Blob;
  reason?: string;
}

function firstOf<T extends SgueObject>(objects: SgueObject[], kind: T["kind"]): T | undefined {
  return objects.find((o) => o.kind === kind) as T | undefined;
}

function isDeviceFamily(object: SgueObject): boolean {
  return familyOfKind(object.kind) === "device";
}

function primaryOf<T extends SgueObject>(
  ctx: SgueExportContext,
  accepts: (object: SgueObject) => boolean,
  fallback: () => T | undefined,
): T | undefined {
  const { primary, selected } = ctx;
  if (primary) {
    const target = selected.length === 1 ? selected[0] : primary;
    if (accepts(target)) return target as T;
  }
  return fallback();
}

function groupMembers(group: SgueGroupObject, project: SgueProject): SgueObject[] {
  const out: SgueObject[] = [];
  const seen = new Set<string>([group.id]);
  const walk = (ids: readonly string[]): void => {
    for (const id of ids) {
      if (seen.has(id)) continue;
      seen.add(id);
      const object = project.objects.find((o) => o.id === id);
      if (!object) continue;
      if (object.kind === "group") walk(object.children);
      else out.push(object);
    }
  };
  walk(group.children);
  return out;
}

export const GROUP_EXPORT_FORMATS = ["png", "gif", "frames"] as const;
export type SgueGroupExportFormat = (typeof GROUP_EXPORT_FORMATS)[number];
export const GROUP_EXPORT_DEFAULT_FORMAT: SgueGroupExportFormat = "gif";
export const GROUP_EXPORT_FORMAT_LABELS: Record<SgueGroupExportFormat, string> = {
  png: "PNG 静态图片",
  gif: "GIF 动图",
  frames: "PNG 序列帧（ZIP）",
};

const groupExportFormats = new Map<string, SgueGroupExportFormat>();

export function groupExportFormatOf(id: string): SgueGroupExportFormat {
  return groupExportFormats.get(id) ?? GROUP_EXPORT_DEFAULT_FORMAT;
}

export function setGroupExportFormat(id: string, format: SgueGroupExportFormat): void {
  groupExportFormats.set(id, format);
}
function pipeStyleIdOf(pipe: SguePipeObject): SguePipeStyleId {
  if (pipe.style.styleId) return pipe.style.styleId;
  const index = SGUE_PIPE_STYLES.indexOf(pipe.style.style);
  return SGUE_PIPE_STYLE_IDS[index >= 0 ? index : 0];
}

/** The live regex, verbatim: a `data:image/gif|apng` URI or an animated path. */
const ANIMATED_SRC = /^(data:image\/(gif|apng)[;,])|\.(gif|apng)(?:[?#]|$)/i;

export function groupHasAnimation(group: SgueGroupObject, project: SgueProject): boolean {
  return groupMembers(group, project).some((object) => {
    if (object.kind === "animation") return object.speed !== 0;
    if (object.kind === "pipe") {
      const styleId = pipeStyleIdOf(object);
      if (styleId === "realMetal" || styleId === "lightMetal") return false;
      if (!(object.flow.glow || object.flow.animated === true)) return false;
      const stateId = object.flow.stateId;
      return stateId !== "paused" && stateId !== "stopped";
    }
    if (object.kind === "device" || object.kind === "ui") {
      if (object.hidden) return false;
      return ANIMATED_SRC.test(object.ui?.src || object.src || "");
    }
    return false;
  });
}

export function resolveGroupExportFormat(
  animated: boolean,
  requested: SgueGroupExportFormat = GROUP_EXPORT_DEFAULT_FORMAT,
): SgueGroupExportFormat {
  return animated ? requested : "png";
}

const GROUP_ANIMATION_FRAMES = 30; // live `a < 30` (png = 1, gif/frames = 30)
const GROUP_FRAME_SECONDS = 0.065; // live `a * .065`
const GROUP_FRAME_DELAY_MS = 65; // live `addFrame(…, { delay: 65 })`
const GROUP_FLOW_SWING = 92; // live `Qs(…, c, -c * 92)`
const GROUP_FRAMES_NOTE = "PNG 透明序列帧，共 30 帧，每帧 65 毫秒。\n"; // live verbatim

function groupExportBox(objects: SgueObject[], project: SgueProject): Box {
  const union = unionBox(objects.map((object) => objectSvg(object, project).box));
  return union ?? { x: 0, y: 0, width: 1, height: 1 };
}

function groupFrameSize(
  objects: SgueObject[],
  project: SgueProject,
): { box: Box; width: number; height: number } {
  const box = groupExportBox(objects, project);
  const scale = exportScale(box.width, box.height);
  return { box, width: Math.ceil(box.width * scale), height: Math.ceil(box.height * scale) };
}

function groupFrameSvg(objects: SgueObject[], project: SgueProject, box: Box, time: number): string {
  const devices = project.objects.filter((object) => !object.hidden);
  const flow = -time * GROUP_FLOW_SWING;
  const inner = objects
    .map((object) => {
      switch (object.kind) {
        case "pipe":
          return pipeInner(object, devices, flow);
        case "animation":
          return animationInner(object, time);
        case "text":
          return textInner(object);
        default:
          return deviceInner(object);
      }
    })
    .join("");
  return svgDocument(box, inner, true);
}

export async function exportGroupAnimationGif(
  objects: SgueObject[],
  project: SgueProject,
): Promise<Blob> {
  const { box, width, height } = groupFrameSize(objects, project);
  const frames: GifFrame[] = [];
  for (let frame = 0; frame < GROUP_ANIMATION_FRAMES; frame += 1) {
    const svg = groupFrameSvg(objects, project, box, frame * GROUP_FRAME_SECONDS);
    const canvas = await rasterizeSvg(svg, width, height);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (ctx) keyOutTransparent(ctx, canvas.width, canvas.height);
    frames.push(frameFromCanvas(canvas, GROUP_FRAME_DELAY_MS));
    canvas.width = 0;
    canvas.height = 0;
  }
  const bytes = encodeGif(frames, { width, height, delay: GROUP_FRAME_DELAY_MS });
  const blob = new Blob([bytes as unknown as BlobPart], { type: "image/gif" });
  downloadBlob(blob, `${groupLabel(objects.length)}.gif`);
  return blob;
}

export async function exportGroupAnimationFrames(
  objects: SgueObject[],
  project: SgueProject,
): Promise<Blob> {
  const { box, width, height } = groupFrameSize(objects, project);
  const entries: { name: string; data: Uint8Array }[] = [];
  for (let frame = 0; frame < GROUP_ANIMATION_FRAMES; frame += 1) {
    const svg = groupFrameSvg(objects, project, box, frame * GROUP_FRAME_SECONDS);
    const canvas = await rasterizeSvg(svg, width, height);
    const blob = await canvasToPngBlob(canvas);
    entries.push({ name: frameName(frame + 1), data: new Uint8Array(await blob.arrayBuffer()) });
    canvas.width = 0;
    canvas.height = 0;
  }
  entries.push({ name: "说明.txt", data: new TextEncoder().encode(GROUP_FRAMES_NOTE) });
  const zip = await buildZip(entries);
  downloadBlob(zip, `${groupLabel(objects.length)}-序列帧.zip`);
  return zip;
}

let panoramaEncoding = false;

export type PanoramaProgress = number | null;

const panoramaProgressSubscribers = new Set<(percent: PanoramaProgress) => void>();

export function subscribePanoramaProgress(
  subscriber: (percent: PanoramaProgress) => void,
): () => void {
  panoramaProgressSubscribers.add(subscriber);
  return () => {
    panoramaProgressSubscribers.delete(subscriber);
  };
}

function publishPanoramaProgress(percent: PanoramaProgress): void {
  for (const subscriber of panoramaProgressSubscribers) subscriber(percent);
}

/* ------------------------------------------------ 「下载中…」行指示 (NP-7) */

/**
 * The live page's `ot` state — "which layer row is exporting right now". It drives
 * two things on that row (live `index-D5ygHA-v.js` row JSX, verbatim):
 *   · `SPAN.layer-download-status` (spinner + 「下载中…」) while `ot === row.id`
 *   · the download key's `disabled` (`disabled: ot !== null || it !== null`)
 *
 * The live keeps `ot` in the component that owns the rows and clears it in the
 * encoder's `finally` (`at(null)`). Here the ROW arms it and the ENCODER disarms
 * it, because `onExportLayer` (whose signature belongs to another write scope this
 * round) hands the encoder back as `void`, so the row cannot await it.
 */
const ROW_EXPORT_TIMEOUT_MS = 180_000; // the live gif encoder's own 180 s cap

let exportingRowId: string | null = null;
const rowExportSubscribers = new Set<() => void>();

/** The row id currently exporting, or null — the live `ot`. */
export function currentExportingRowId(): string | null {
  return exportingRowId;
}

/** Subscribe to the row-export indicator. Returns the unsubscribe function. */
export function subscribeRowExport(subscriber: () => void): () => void {
  rowExportSubscribers.add(subscriber);
  return () => {
    rowExportSubscribers.delete(subscriber);
  };
}

/**
 * Mark a row as exporting and kick off its download the way the live `sr()` does:
 * ONE macrotask of grace so React commits 「下载中…」 before the encoder starts
 * (the live `await new Promise(e => window.setTimeout(e, 0))`).
 *
 * The mark comes down in `runSgueExport`'s `finally`. The safety timer covers only
 * a caller whose `onExportLayer` never reaches the encoder at all (a harness with
 * no shell behind it) — the encoder's own cap is 180 s.
 */
export function runRowExport(id: string, start: () => void): void {
  if (exportingRowId === id) return;
  exportingRowId = id;
  for (const subscriber of rowExportSubscribers) subscriber();
  window.setTimeout(() => {
    try {
      start();
    } catch {
      endRowExport();
    }
  }, 0);
  window.setTimeout(endRowExport, ROW_EXPORT_TIMEOUT_MS);
}

/** Clear the indicator — the live `at(null)`. */
export function endRowExport(): void {
  if (exportingRowId === null) return;
  exportingRowId = null;
  for (const subscriber of rowExportSubscribers) subscriber();
}

/** Run one export key. Never throws — failures come back as `{ ok: false }`. */
export async function runSgueExport(
  key: string,
  ctx: SgueExportContext,
): Promise<SgueExportResult> {
  const { project, selected, primary, report, animationBackground, selectionPanel } = ctx;
  /*
   * F9b: the family gate follows the SAME 「主选」 the single-object branches
   * export through (`primaryOf`), so a mixed selection is judged by the object
   * the click would actually write — see `selectionKindOf`. With no `primary`
   * the call is byte-for-byte the pre-F9b one.
   */
  const kind = selectionKindOf(selected, primary);

  /**
   * 回执口径 (2026-10-03) — two ways of being silent on the live page:
   *   · `SILENT_EXPORT_KEYS`       — silent for EVERY caller (导出区 grid, 透明序列帧);
   *   · `PANEL_SILENT_EXPORT_KEYS` — silent only for the 当前选择 panel, i.e. the
   *     caller that passed no `override` (`selectionPanel`). The very same keys
   *     still report when a layer ROW sends them together with an `override`.
   * See both lists above; every other branch below keeps its receipt.
   */
  const silentExport =
    SILENT_EXPORT_KEYS.includes(key) ||
    (selectionPanel === true && PANEL_SILENT_EXPORT_KEYS.includes(key));

  // A greyed key must stay silent — no file, no error, no message.
  if ((SELECTION_EXPORT_KEYS as readonly string[]).includes(key)) {
    if (!isSelectionExportEnabled(kind, key)) return { ok: false, key, reason: "disabled" };
  }

  try {
    switch (key) {
      /* ---------------------------------------------------- single object */
      case "device-png":
      case "device-svg": {
        const object = primaryOf<SgueObject>(ctx, isDeviceFamily, () => selected[0]);
        if (!object) return { ok: false, key, reason: "disabled" };
        if (key === "device-png") await exportObjectPng(object, project);
        else exportObjectSvg(object, project);
        if (!silentExport) report?.(EXPORT_STATUS.generated);
        return { ok: true, key };
      }

      case "pipe-png":
      case "pipe-svg": {
        const pipe = primaryOf<SguePipeObject>(
          ctx,
          (object) => object.kind === "pipe",
          () => firstOf<SguePipeObject>(selected, "pipe"),
        );
        if (!pipe) return { ok: false, key, reason: "disabled" };
        if (key === "pipe-png") await exportObjectPng(pipe, project);
        else exportObjectSvg(pipe, project);
        if (!silentExport) report?.(EXPORT_STATUS.generated);
        return { ok: true, key };
      }

      case "pipe-gif": {
        const pipe = primaryOf<SguePipeObject>(
          ctx,
          (object) => object.kind === "pipe",
          () => firstOf<SguePipeObject>(selected, "pipe"),
        );
        if (!pipe) return { ok: false, key, reason: "disabled" };
        const blob = await exportPipeGif(pipe, project);
        if (!silentExport) report?.(EXPORT_STATUS.generated);
        return { ok: true, key, blob };
      }

      case "pipe-sequence": {
        const pipe = primaryOf<SguePipeObject>(
          ctx,
          (object) => object.kind === "pipe",
          () => firstOf<SguePipeObject>(selected, "pipe"),
        );
        if (!pipe) return { ok: false, key, reason: "disabled" };
        // 管线序列帧 is the ONE panel key that must keep talking (30 frames +
        // 「管线序列帧已生成，已发起下载」), so this branch deliberately never reads
        // `silentExport` and the key stays out of BOTH lists above. Sweeping it in
        // would need a guard here as well — the offline probe reds if that happens.
        const blob = await exportPipeFrames(pipe, project, report);
        report?.(EXPORT_STATUS.pipeFramesDone);
        return { ok: true, key, blob };
      }

      case "anim-gif": {
        const anim = primaryOf<SgueAnimationObject>(
          ctx,
          (object) => object.kind === "animation",
          () => firstOf<SgueAnimationObject>(selected, "animation"),
        );
        if (!anim) return { ok: false, key, reason: "disabled" };
        // The live button reads the 带背景 toggle for THIS key only
        // (`onClick:()=>void K(void 0,pt)`); 透明序列帧 below passes nothing.
        const blob = await exportAnimationGif(anim, project, animationBackground ?? false);
        if (!silentExport) report?.(EXPORT_STATUS.generated);
        return { ok: true, key, blob };
      }

      case "anim-svg": {
        const anim = primaryOf<SgueAnimationObject>(
          ctx,
          (object) => object.kind === "animation",
          () => firstOf<SgueAnimationObject>(selected, "animation"),
        );
        if (!anim) return { ok: false, key, reason: "disabled" };
        const { svg } = objectSvg(anim, project);
        downloadText(svg, `${animationLabel(anim)}-透明.svg`, "image/svg+xml;charset=utf-8");
        if (!silentExport) report?.(EXPORT_STATUS.generated);
        return { ok: true, key };
      }

      case "transparent-sequence": {
        const anim = primaryOf<SgueAnimationObject>(
          ctx,
          (object) => object.kind === "animation",
          () => firstOf<SgueAnimationObject>(selected, "animation"),
        );
        if (!anim) return { ok: false, key, reason: "disabled" };
        // 透明序列帧 is SILENT on the live page: neither the per-frame
        // `生成序列帧…` progress nor the closing line is written, so `report`
        // must not even travel down to the encoder here (器械红 16).
        const blob = await exportAnimationFrames(anim, project, silentExport ? undefined : report);
        if (!silentExport) report?.(EXPORT_STATUS.generated);
        return { ok: true, key, blob };
      }

      /* -------------------------------------------------------------- groups */
      /*
       * 下载编组 PNG/GIF/序列帧 — the layer list's group row sends the GROUP
       * object here (its members travel inside `children`). The live row keys this
       * behind 「按所选格式下载整个组」 + the `group-export-format` picker, so the
       * key name stays `group-png` (it is in the 9-key enable matrix) while the
       * FORMAT comes from that row's picker, defaulting to the live `?? 'gif'`.
       * A group with no animated member is forced back to `png` (live `nr()`).
       */
      case "group-png": {
        const group = firstOf<SgueGroupObject>(selected, "group");
        if (!group) return { ok: false, key, reason: "disabled" };
        const members = groupMembers(group, project);
        if (members.length === 0) return { ok: false, key, reason: "disabled" };
        const format = resolveGroupExportFormat(
          groupHasAnimation(group, project),
          groupExportFormatOf(group.id),
        );
        if (format === "gif") {
          const blob = await exportGroupAnimationGif(members, project);
          report?.(EXPORT_STATUS.generated);
          return { ok: true, key, blob };
        }
        if (format === "frames") {
          const blob = await exportGroupAnimationFrames(members, project);
          report?.(EXPORT_STATUS.generated);
          return { ok: true, key, blob };
        }
        await exportGroupPng(members, project);
        report?.(EXPORT_STATUS.generated);
        return { ok: true, key };
      }

      /* ------------------------------------------------------ whole scene */
      /*
       * 导出区 grid — SILENT on the live page (see `SILENT_EXPORT_KEYS`): the
       * download happens, the status line never moves. Measured 2026-10-03 in a
       * clean state, all seven keys: samples stay `[[0, 空闲提示]]`, evN 0–2.
       */
      case "scene-device-png":
        await exportScenePng(project, "devices");
        if (!silentExport) report?.(EXPORT_STATUS.generated);
        return { ok: true, key };
      case "scene-device-svg":
        exportSceneSvg(project, "devices");
        if (!silentExport) report?.(EXPORT_STATUS.generated);
        return { ok: true, key };
      case "scene-pipe-png":
        await exportScenePng(project, "pipes");
        if (!silentExport) report?.(EXPORT_STATUS.generated);
        return { ok: true, key };
      case "scene-pipe-svg":
        exportSceneSvg(project, "pipes");
        if (!silentExport) report?.(EXPORT_STATUS.generated);
        return { ok: true, key };
      case "full-png":
        await exportScenePng(project, "all");
        if (!silentExport) report?.(EXPORT_STATUS.generated);
        return { ok: true, key };
      case "full-svg":
        exportSceneSvg(project, "all");
        if (!silentExport) report?.(EXPORT_STATUS.generated);
        return { ok: true, key };

      case "scene-flow-gif": {
        const blob = await exportFlowGif(project);
        if (!silentExport) report?.(EXPORT_STATUS.generated);
        return { ok: true, key, blob };
      }

      /*
       * 全景 MP4 does NOT download straight away on the live site — it encodes
       * 100 frames, then opens a preview modal whose own button saves the file.
       *
       * It is also the only single-flight export (the live `if (!_t)` guard):
       * one VideoEncoder, one progress label. Every other key runs concurrently.
       */
      case PANORAMA_KEY: {
        if (panoramaEncoding) {
          report?.(EXPORT_STATUS.busy);
          return { ok: false, key, reason: "busy" };
        }
        panoramaEncoding = true;
        try {
          publishPanoramaProgress(0); // upstream `bt(0)` before frame 0
          const blob = await encodePanoramaMp4(project, {
            onProgress: publishPanoramaProgress,
          });
          const url = URL.createObjectURL(blob);
          ctx.onPanoramaReady?.(blob, url);
          return { ok: true, key, blob };
        } finally {
          panoramaEncoding = false;
          // Upstream's `finally { vt(!1) }`: success AND failure both land here.
          publishPanoramaProgress(null);
        }
      }

      /* --------------------------------------------------- project files */
      case "save-json": {
        downloadText(
          serializeProjectToJson(project),
          projectFileName(),
          "application/json;charset=utf-8",
        );
        return { ok: true, key };
      }

      case "open-json":
        // The caller owns the hidden <input type="file">; see `pickProjectFile`.
        return { ok: false, key, reason: "needs-file-input" };

      default:
        return { ok: false, key, reason: "unhandled" };
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : EXPORT_STATUS.failed;
    report?.(message || EXPORT_STATUS.failed);
    return { ok: false, key, reason: message };
  } finally {
    // 「下载中…」 comes down the moment the export settles, exactly like the live
    // `at(null)` — which lands in the same poll tick as the download counter.
    // No-op unless a row click armed the indicator (`runRowExport`).
    endRowExport();
  }
}

/* ------------------------------------------------------------ project file */

export const PROJECT_FILE_ACCEPT = "application/json,.json";

/**
 * Open the OS file picker for a project file and hand back BOTH the parsed
 * project and the raw text.
 *
 * The text is needed by the import entrances (`applyImportedProject` in
 * `ExportMenu.tsx`): the live `zn()` selects the file's first pipe, and that pipe
 * is the first entry of the WIRE's `pipes[]` — unrecoverable from the parsed
 * project.
 */
export function pickProjectFileText(): Promise<{ project: SgueProject; text: string } | null> {
  if (!isBrowser()) return Promise.resolve(null);
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = PROJECT_FILE_ACCEPT;
    input.hidden = true;
    input.onchange = () => {
      const file = input.files?.[0];
      input.remove();
      if (!file) {
        resolve(null);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const text = String(reader.result);
        try {
          resolve({ project: parseProjectJson(text), text });
        } catch {
          resolve(null);
        }
      };
      reader.onerror = () => resolve(null);
      reader.readAsText(file, "utf-8");
    };
    document.body.appendChild(input);
    input.click();
  });
}

/** Open the OS file picker for a project file and parse the result. */
export function pickProjectFile(): Promise<SgueProject | null> {
  return pickProjectFileText().then((picked) => picked?.project ?? null);
}

/* -------------------------------------------------------------- react glue */

export interface SgueExporter {
  busy: boolean;
  status: string;
  /** The MP4 preview modal's payload, once encoding finishes. */
  panorama: { blob: Blob; url: string } | null;
  /**
   * `override` exports a specific object instead of the current selection —
   * used by the layer list's per-row 下载透明 PNG / GIF buttons.
   */
  run: (key: string, override?: SgueObject[]) => Promise<SgueExportResult>;
  dismissPanorama: () => void;
  openProject: () => Promise<void>;
}

/**
 * React wrapper used by the panels: keeps the busy flag, the status line and the
 * MP4 preview modal in one place.
 */
export function useSgueExport(options: {
  project: SgueProject;
  selected: SgueObject[];
  /**
   * 「带背景」 for 单动画 GIF — the studio flag, forwarded verbatim into
   * `SgueExportContext`. The host that reads the store passes it here.
   */
  animationBackground?: boolean;
  /**
   * 「主选」 — forwarded verbatim into `SgueExportContext.primary` (F9). The host
   * that owns the store passes `store.primaryId` resolved to an object; callers
   * without a store omit it and keep the pre-F9 behaviour. An `override` export
   * (the layer rows' per-row keys) withholds `primary` — that path exports the
   * row's own object and must stay exactly as it was before F9.
   */
  primary?: SgueObject;
  onStatus?: (message: string) => void;
  replaceProject?: (project: SgueProject, text: string) => void;
}): SgueExporter {
  const [inFlightCount, setInFlight] = useState(0);
  const [status, setStatus] = useState("");
  const [panorama, setPanorama] = useState<{ blob: Blob; url: string } | null>(null);
  /** Keys currently running — only 全景 MP4 refuses a re-entry. */
  const inFlight = useRef<Set<string>>(new Set());

  const report = useCallback(
    (message: string) => {
      setStatus(message);
      options.onStatus?.(message);
    },
    [options],
  );

  const run = useCallback(
    /**
     * `override` exports a specific object that is NOT the current selection.
     * The layer list's per-row 下载透明 PNG/GIF buttons need this: they cannot
     * "select then export", because `selected` is captured by this closure
     * before the re-render that the selection change would cause.
     */
    async (key: string, override?: SgueObject[]): Promise<SgueExportResult> => {
      /*
       * CONCURRENCY — matching the live app matters more than being defensive.
       *
       * Measured on the live site (tools/flows/te-race-orig.json + te-race.js):
       * clicking 单动画 SVG and then 单动画 GIF inside the SAME task still
       * produces the GIF 10/12 times. The live app therefore does NOT hold a
       * global "one export at a time" lock — both handlers go straight to their
       * encoders. An earlier version of this hook refused any second export
       * while one was running, and refused it SILENTLY: measured 0/16 GIFs at
       * zero delay, which QA correctly reported as "the button is dead".
       *
       * Our exporters keep NO state across calls — every call owns its canvas,
       * its object URLs and its encoders — so concurrency is safe here. The
       * single-flight rule for 全景 MP4 lives in `runSgueExport` itself (see
       * PANORAMA_KEY), mirroring the live `if (!_t)` guard.
       */
      inFlight.current.add(key);
      setInFlight((n) => n + 1);
      try {
        return await runSgueExport(key, {
          project: options.project,
          selected: override ?? options.selected,
          primary: override ? undefined : options.primary,
          /* No `override` ⇒ this call exports the current selection ⇒ the 当前选择
             panel, the one caller `PANEL_SILENT_EXPORT_KEYS` is about. A layer row
             always passes one, so it keeps its receipt. */
          selectionPanel: override === undefined,
          animationBackground: options.animationBackground,
          report,
          replaceProject: options.replaceProject,
          onPanoramaReady: (blob, url) => setPanorama({ blob, url }),
        });
      } finally {
        inFlight.current.delete(key);
        setInFlight((n) => Math.max(0, n - 1));
      }
    },
    [options, report],
  );

  const openProject = useCallback(async () => {
    // The live import (`zn()` @461586) writes NO status message at all: its
    // success path has no status setter and it suppresses the derived text for
    // one tick (`Bt.current`). Two clone-only messages used to sit here —
    // `正在加载素材…` (which upstream uses as a BUTTON label elsewhere,
    // @516456) and `已恢复上次工程` (which upstream writes from the DRAFT
    // restore handler, @487875) — so the bar now keeps whatever it showed
    // before, exactly like the live page (N3, task-88).
    const picked = await pickProjectFileText();
    if (!picked) {
      report(EXPORT_STATUS.openFailed);
      return;
    }
    // The text travels with the project: the caller's `replaceProject` needs it
    // to select the file's first pipe (see `pickProjectFileText`).
    options.replaceProject?.(picked.project, picked.text);
  }, [options, report]);

  const dismissPanorama = useCallback(() => {
    setPanorama((current) => {
      if (current) URL.revokeObjectURL(current.url);
      return null;
    });
  }, []);

  return { busy: inFlightCount > 0, status, panorama, run, dismissPanorama, openProject };
}
