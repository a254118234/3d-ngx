"use client";

/**
 * MP4 export — WebCodecs + a hand-rolled ISO-BMFF muxer.
 *
 * The live app uses `mediabunny` (`Output` + `Mp4OutputFormat` + `CanvasSource`
 * + `BufferTarget`) on top of the browser's native `VideoEncoder` with
 * `codec: 'avc'`, 100 frames at 20 fps = 5 s, a keyframe every 40 frames, and a
 * background parallax of `-t * 92` units per second. There is NO `MediaRecorder`
 * and no `captureStream` anywhere in its bundle.
 *
 * We keep the same codec/rate/frame-count/parallax and replace mediabunny with
 * ~300 lines of box writer: WebCodecs already hands us length-prefixed AVC NAL
 * units (`avc: { format: 'avc' }`) plus the `avcC` description, which is exactly
 * what an `avc1` sample entry needs. No npm dependency, no wasm.
 */

import { sceneSvg } from "./svg";
import { rasterizeSvg } from "./raster";
import type { SgueProject } from "../model";

export interface Mp4Options {
  /** Frames per second — the live app uses 20. */
  fps?: number;
  /** Total frames — the live app uses 100 (= 5 s). */
  frames?: number;
  /**
   * Bitrate passed to the encoder. Omit to use the live app's own quality rule
   * (`videoBitrate(width, height)` below) — see the note on that function.
   */
  bitrate?: number;
  /** Horizontal parallax in canvas units per second (live: 92). */
  parallax?: number;
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
}

export const PANORAMA_FPS = 20;
export const PANORAMA_FRAMES = 100;
export const PANORAMA_DURATION_TEXT = "5 秒";

/**
 * The live app's bitrate rule, recovered from its bundle.
 *
 * `yr()` calls `new CanvasSource(canvas, { codec:'avc', bitrate: Mn })`, and `Mn`
 * is a mediabunny quality preset: `Mn = new jn(2)` — quality factor **2**. Its
 * `jn._toVideoBitrate()` computes (verbatim from the bundle):
 *
 *     let r = w * h, i = 3e6,
 *         a = i * (r / 2073600) ** .95
 *             * {avc:1, hevc:.6, vp9:.6, av1:.4, vp8:1.2, prores:22e7/i}[codec]
 *             * factor;
 *     return Math.ceil(a / 1e3) * 1e3;
 *
 * So the live bitrate is NOT a constant — it scales with the canvas area (^0.95).
 * For the default 1400×820 AVC panorama that is
 *   3e6 × (1148000/2073600)^0.95 × 1 × 2 = 3 421 293 → **3 422 000 bps**.
 * (Our earlier hard-coded 6 000 000 was ~1.75× that, which is why our mp4 came
 * out ~1.15 MB against the live app's 593 KB.)
 */
export const QUALITY_FACTOR = 2;
const CODEC_BITRATE_FACTOR: Record<string, number> = {
  avc: 1,
  hevc: 0.6,
  vp9: 0.6,
  av1: 0.4,
  vp8: 1.2,
  prores: 22e7 / 3e6,
};

/** Port of the live `jn._toVideoBitrate()` — same inputs, same rounding. */
export function videoBitrate(
  width: number,
  height: number,
  codec = "avc",
  factor = QUALITY_FACTOR,
): number {
  const pixels = width * height;
  const raw =
    3e6 * (pixels / 2073600) ** 0.95 * (CODEC_BITRATE_FACTOR[codec] ?? 1) * factor;
  return Math.ceil(raw / 1e3) * 1e3;
}

/**
 * The live app's AVC level table (`Qe`), copied verbatim from its bundle at
 * offset 223393: `{maxMacroblocks, maxBitrate, maxDpbMbs, level}`.
 */
export const AVC_LEVELS: readonly {
  maxMacroblocks: number;
  maxBitrate: number;
  maxDpbMbs: number;
  level: number;
}[] = [
  { maxMacroblocks: 99, maxBitrate: 64e3, maxDpbMbs: 396, level: 10 },
  { maxMacroblocks: 396, maxBitrate: 192e3, maxDpbMbs: 900, level: 11 },
  { maxMacroblocks: 396, maxBitrate: 384e3, maxDpbMbs: 2376, level: 12 },
  { maxMacroblocks: 396, maxBitrate: 768e3, maxDpbMbs: 2376, level: 13 },
  { maxMacroblocks: 396, maxBitrate: 2e6, maxDpbMbs: 2376, level: 20 },
  { maxMacroblocks: 792, maxBitrate: 4e6, maxDpbMbs: 4752, level: 21 },
  { maxMacroblocks: 1620, maxBitrate: 4e6, maxDpbMbs: 8100, level: 22 },
  { maxMacroblocks: 1620, maxBitrate: 1e7, maxDpbMbs: 8100, level: 30 },
  { maxMacroblocks: 3600, maxBitrate: 14e6, maxDpbMbs: 18e3, level: 31 },
  { maxMacroblocks: 5120, maxBitrate: 2e7, maxDpbMbs: 20480, level: 32 },
  { maxMacroblocks: 8192, maxBitrate: 2e7, maxDpbMbs: 32768, level: 40 },
  { maxMacroblocks: 8192, maxBitrate: 5e7, maxDpbMbs: 32768, level: 41 },
  { maxMacroblocks: 8704, maxBitrate: 5e7, maxDpbMbs: 34816, level: 42 },
  { maxMacroblocks: 22080, maxBitrate: 135e6, maxDpbMbs: 110400, level: 50 },
  { maxMacroblocks: 36864, maxBitrate: 24e7, maxDpbMbs: 184320, level: 51 },
  { maxMacroblocks: 36864, maxBitrate: 24e7, maxDpbMbs: 184320, level: 52 },
  { maxMacroblocks: 139264, maxBitrate: 24e7, maxDpbMbs: 696320, level: 60 },
  { maxMacroblocks: 139264, maxBitrate: 48e7, maxDpbMbs: 696320, level: 61 },
  { maxMacroblocks: 139264, maxBitrate: 8e8, maxDpbMbs: 696320, level: 62 },
];

/**
 * Port of the live `it(codec, width, height, bitrate, keepAlpha)` for AVC.
 *
 * The live app never hard-codes a profile/level: it counts 16×16 macroblocks,
 * picks the FIRST table row that fits both the macroblock count and the
 * bitrate, and prints `avc1.<profile>00<level>` with profile pinned to 0x64
 * (High). For the default 1400×820 @ 3 422 000 bps panorama:
 *   ceil(1400/16) × ceil(820/16) = 88 × 52 = 4576 macroblocks
 *   → level 31 caps at 3600 (no), level 32 caps at 5120 and 2e7 ≥ 3 422 000 (yes)
 *   → level 32 = 0x20 → **`avc1.640020`**.
 * (We used to hard-code `avc1.4d002a` — Main profile, level 4.2.)
 */
export function avcCodecString(width: number, height: number, bitrate: number): string {
  const macroblocks = Math.ceil(width / 16) * Math.ceil(height / 16);
  const row =
    AVC_LEVELS.find((l) => macroblocks <= l.maxMacroblocks && bitrate <= l.maxBitrate) ??
    AVC_LEVELS[AVC_LEVELS.length - 1];
  const level = row ? row.level : 0;
  return `avc1.${"64".padStart(2, "0")}00${level.toString(16).padStart(2, "0")}`;
}

interface Sample {
  data: Uint8Array;
  durationMs: number;
  isKey: boolean;
}

/* ------------------------------------------------------------------- boxes */

function u32(value: number): number[] {
  return [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];
}
function u16(value: number): number[] {
  return [(value >>> 8) & 255, value & 255];
}
function i32(value: number): number[] {
  return u32(value < 0 ? value + 0x100000000 : value);
}
function fourcc(name: string): number[] {
  return [name.charCodeAt(0), name.charCodeAt(1), name.charCodeAt(2), name.charCodeAt(3)];
}
function bytes(...parts: number[][]): number[] {
  return ([] as number[]).concat(...parts);
}

function box(type: string, ...payload: number[][]): number[] {
  const body = bytes(...payload);
  return bytes(u32(body.length + 8), fourcc(type), body);
}

function fullBox(type: string, version: number, flags: number, ...payload: number[][]): number[] {
  const body = bytes(...payload);
  return box(type, [version, (flags >> 16) & 255, (flags >> 8) & 255, flags & 255], body);
}

const UNITY_MATRIX = [
  0x00010000, 0, 0,
  0, 0x00010000, 0,
  0, 0, 0x40000000,
].flatMap((v) => i32(v));

/* -------------------------------------------------------------- muxing core */

interface MuxInput {
  width: number;
  height: number;
  timescale: number;
  samples: Sample[];
  /** `avcC` payload from the encoder's `decoderConfig.description`. */
  avcC: Uint8Array;
}

function buildMoov(input: MuxInput, mdatPayloadOffset: number): number[] {
  const { width, height, timescale, samples, avcC } = input;
  const totalDuration = samples.reduce((n, s) => n + s.durationMs, 0);
  const delta = samples[0]?.durationMs ?? 50;

  const avc1 = box(
    "avc1",
    new Array(6).fill(0),
    u16(1),
    new Array(16).fill(0),
    u16(width),
    u16(height),
    u32(0x00480000),
    u32(0x00480000),
    u32(0),
    u16(1),
    new Array(32).fill(0),
    u16(0x0018),
    u16(0xffff),
    box("avcC", Array.from(avcC)),
  );

  const stsd = fullBox("stsd", 0, 0, u32(1), avc1);
  const stts = fullBox("stts", 0, 0, u32(1), u32(samples.length), u32(delta));
  const syncSamples = samples
    .map((s, i) => (s.isKey ? i + 1 : 0))
    .filter((n) => n > 0);
  const stss = fullBox("stss", 0, 0, u32(syncSamples.length), ...syncSamples.map(u32));
  const stsc = fullBox("stsc", 0, 0, u32(1), u32(1), u32(samples.length), u32(1));
  const stsz = fullBox(
    "stsz",
    0,
    0,
    u32(0),
    u32(samples.length),
    ...samples.map((s) => u32(s.data.length)),
  );
  // NOTE: the chunk offset is known BEFORE moov is built (it only depends on the
  // ftyp + mdat header we already have), so it is written directly here. An
  // earlier version wrote a 0 placeholder and patched it afterwards by scanning
  // for the "stco" fourcc — that scan wrote at `typeIndex + 16` while the first
  // entry actually lives at `typeIndex + 12`, and because stco is the LAST box
  // in this moov the write landed 4 bytes past the buffer and threw
  // "Offset is outside the bounds of the DataView". No patching, no scan.
  const stco = fullBox("stco", 0, 0, u32(1), u32(mdatPayloadOffset));
  const stbl = box("stbl", stsd, stts, stss, stsc, stsz, stco);

  const vmhd = fullBox("vmhd", 0, 1, u16(0), u16(0), u16(0), u16(0));
  const url = fullBox("url ", 0, 1);
  const dref = fullBox("dref", 0, 0, u32(1), url);
  const dinf = box("dinf", dref);
  const minf = box("minf", vmhd, dinf, stbl);

  const hdlr = fullBox(
    "hdlr",
    0,
    0,
    u32(0),
    fourcc("vide"),
    u32(0),
    u32(0),
    u32(0),
    [0x56, 0x69, 0x64, 0x65, 0x6f, 0x48, 0x61, 0x6e, 0x64, 0x6c, 0x65, 0x72, 0x00],
  );
  const mdhd = fullBox(
    "mdhd",
    0,
    0,
    u32(0),
    u32(0),
    u32(timescale),
    u32(totalDuration),
    u16(0x55c4),
    u16(0),
  );
  const mdia = box("mdia", mdhd, hdlr, minf);

  const tkhd = fullBox(
    "tkhd",
    0,
    3,
    u32(0),
    u32(0),
    u32(1),
    u32(0),
    u32(totalDuration),
    u32(0),
    u32(0),
    u16(0),
    u16(0),
    u16(0),
    u16(0),
    UNITY_MATRIX,
    u32(width * 65536),
    u32(height * 65536),
  );
  const trak = box("trak", tkhd, mdia);

  const mvhd = fullBox(
    "mvhd",
    0,
    0,
    u32(0),
    u32(0),
    u32(timescale),
    u32(totalDuration),
    u32(0x00010000),
    u16(0x0100),
    u16(0),
    u32(0),
    u32(0),
    UNITY_MATRIX,
    new Array(6).fill(0).flatMap(() => u32(0)),
    u32(2),
  );

  return box("moov", mvhd, trak);
}

/** Assemble a single-track MP4 from encoded AVC samples. */
export function muxMp4(input: MuxInput): Uint8Array {
  if (input.samples.length === 0) throw new Error("视频编码没有生成文件");
  if (input.avcC.length === 0) throw new Error("视频编码没有生成文件");

  // Brand table of the live app's own muxer (non-fragmented branch, @301352):
  // `isom` + minor 512 + `isom`/`avc1`/`mp41` = 28 B, byte-identical to the
  // original's `headHex`. No `iso2`: that extra brand is Chrome's MediaRecorder
  // fingerprint and was the +4 B on our container.
  const ftyp = box(
    "ftyp",
    fourcc("isom"),
    u32(512),
    fourcc("isom"),
    fourcc("avc1"),
    fourcc("mp41"),
  );

  const payloadLength = input.samples.reduce((n, s) => n + s.data.length, 0);
  const mdatHeader = bytes(u32(payloadLength + 8), fourcc("mdat"));

  // faststart: the live muxer targets an in-memory buffer, so moov sits BEFORE
  // mdat and nothing rewrites the file afterwards (@322383: `fastStart =
  // _options.fastStart ?? (target instanceof BufferTarget && 'in-memory')`).
  // moov's length does not depend on the chunk offset (stco is a fixed-width
  // u32), so one build with a placeholder gives the real length; the second
  // build then carries the true offset of the first chunk's payload. Only that
  // one u32 differs between the two builds — the mdat payload is never touched.
  const moovLength = buildMoov(input, 0).length;
  const mdatPayloadOffset = ftyp.length + moovLength + mdatHeader.length;
  const moov = buildMoov(input, mdatPayloadOffset);

  const out = new Uint8Array(ftyp.length + moov.length + mdatHeader.length + payloadLength);
  let at = 0;
  out.set(ftyp, at);
  at += ftyp.length;
  out.set(moov, at);
  at += moov.length;
  out.set(mdatHeader, at);
  at += mdatHeader.length;
  for (const sample of input.samples) {
    out.set(sample.data, at);
    at += sample.data.length;
  }
  return out;
}

/* ------------------------------------------------------------------ encoder */

/** True when this browser can produce an MP4 at all. */
export function canExportMp4(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof (window as { VideoEncoder?: unknown }).VideoEncoder !== "undefined"
  );
}

/**
 * Encode-side probe. Instrumentation only — it changes NOTHING when absent.
 *
 * The declared size gap against the live app (1 038 259 B vs 593 034 B) is a
 * pure encoder-policy difference, and the only way to attribute it is to drive
 * the real `encodePanoramaMp4` through several `VideoEncoder` configs on one
 * machine and compare the raw byte counts. A test sets:
 *
 *   window.__sgueMp4 = { label, config, matrix: [{label, config}, …] }
 *
 * `config` is merged over the default encoder config and `null` REMOVES a key,
 * so a test can express "the live app never passes `framerate`". The first real
 * export (the one the UI triggers) records itself, then drains `matrix` on the
 * same page, reusing the same `project` — one click, N measurements.
 *
 * Results land in `window.__sgueMp4Runs`, failures in `window.__sgueMp4Errors`,
 * and `window.__sgueMp4.done === true` when the matrix is finished.
 */
export interface Mp4ProbeEntry {
  label?: string;
  /** Merged over the default config; `null` deletes the key. */
  config?: Record<string, unknown> | null;
}

export interface Mp4Probe {
  label?: string;
  config?: Record<string, unknown> | null;
  matrix?: Mp4ProbeEntry[];
  record?: boolean;
  done?: boolean;
}

const PROBE_KEY = "__sgueMp4";
const RUNS_KEY = "__sgueMp4Runs";
const ERRORS_KEY = "__sgueMp4Errors";
let probeMatrixDraining = false;

function probeStore(): Record<string, unknown> | null {
  if (typeof window === "undefined") return null;
  return window as unknown as Record<string, unknown>;
}

function readProbe(): Mp4Probe | null {
  const store = probeStore();
  const probe = store?.[PROBE_KEY];
  return probe && typeof probe === "object" ? (probe as Mp4Probe) : null;
}

function pushProbeRecord(key: string, record: Record<string, unknown>): void {
  const store = probeStore();
  if (!store) return;
  if (readProbe()?.record === false) return;
  const list = (store[key] as Record<string, unknown>[] | undefined) ?? [];
  list.push(record);
  store[key] = list;
}

/** The exact object handed to `encoder.configure`, probe overrides applied. */
function buildEncoderConfig(
  width: number,
  height: number,
  bitrate: number,
  probe: Mp4Probe | null,
): Record<string, unknown> {
  const config: Record<string, unknown> = {
    codec: avcCodecString(width, height, bitrate),
    width,
    height,
    bitrate,
    avc: { format: "avc" },
  };
  const override = probe?.config;
  if (override) {
    for (const [name, value] of Object.entries(override)) {
      if (value === null || value === undefined) delete config[name];
      else config[name] = value;
    }
  }
  return config;
}

function avcCProfile(avcC: Uint8Array | null): {
  length: number;
  head: number[];
  profileIdc: number | null;
  levelIdc: number | null;
} {
  if (!avcC) return { length: 0, head: [], profileIdc: null, levelIdc: null };
  return {
    length: avcC.length,
    head: Array.from(avcC.slice(0, 8)),
    profileIdc: avcC.length > 1 ? avcC[1] : null,
    levelIdc: avcC.length > 3 ? avcC[3] : null,
  };
}

/**
 * Re-run the encoder once per `probe.matrix` entry on the project the real
 * export was given. Fire-and-forget: the blob is already handed back to the UI
 * when this starts, so the modal is not blocked for the whole matrix.
 */
async function drainProbeMatrix(
  project: SgueProject,
  options: Mp4Options,
  carried: {
    fps: number;
    frames: number;
    parallax: number;
    signal?: AbortSignal;
  },
): Promise<void> {
  const probe = readProbe();
  const matrix = probe?.matrix;
  if (!probe || !Array.isArray(matrix) || matrix.length === 0) return;
  if (probeMatrixDraining) return;
  probeMatrixDraining = true;
  const savedConfig = probe.config;
  const savedLabel = probe.label;
  try {
    for (const entry of matrix) {
      probe.config = entry?.config ?? null;
      probe.label = entry?.label ?? "";
      try {
        await Promise.race([
          encodePanoramaMp4(project, {
            fps: carried.fps,
            frames: carried.frames,
            parallax: carried.parallax,
            signal: carried.signal,
          }),
          // A stalled `encoder.flush()` must not eat the whole page budget.
          new Promise((_resolve, reject) => {
            window.setTimeout(() => reject(new Error("探针用例超时 120 s")), 120_000);
          }),
        ]);
      } catch (error) {
        pushProbeRecord(ERRORS_KEY, {
          label: probe.label,
          message: error instanceof Error ? error.message : String(error),
        });
      }
    }
    probe.matrix = [];
    probe.done = true;
  } finally {
    probe.config = savedConfig;
    probe.label = savedLabel;
    probeMatrixDraining = false;
  }
}

/**
 * Render the whole scene as a 5 s panorama and encode it to MP4.
 *
 * `parallax` shifts the backdrop horizontally over time, which is what makes the
 * live export a 「全景」 rather than a static shot.
 */
export async function encodePanoramaMp4(
  project: SgueProject,
  options: Mp4Options = {},
): Promise<Blob> {
  const started = Date.now();
  const fps = options.fps ?? PANORAMA_FPS;
  const frameCount = options.frames ?? PANORAMA_FRAMES;
  const { width, height } = project.canvas;
  const probe = readProbe();
  const probeBitrate = probe?.config?.bitrate;
  // Default through the live app's own quality rule (see `videoBitrate`), so the
  // file size tracks the live export instead of a hard-coded 6 Mbps.
  const bitrate =
    (typeof probeBitrate === "number" ? probeBitrate : undefined) ??
    options.bitrate ??
    videoBitrate(width, height, "avc");
  const parallax = options.parallax ?? 92;
  const encoderConfig = buildEncoderConfig(width, height, bitrate, probe);

  if (!canExportMp4()) throw new Error("VideoEncoder is not supported by this browser.");

  const supportApi = (window as unknown as {
    VideoEncoder?: {
      isConfigSupported?: (config: unknown) => Promise<{ supported?: boolean; config?: unknown }>;
    };
  }).VideoEncoder;
  let support: Record<string, unknown> = { skipped: true };
  if (supportApi?.isConfigSupported) {
    try {
      const result = await supportApi.isConfigSupported(encoderConfig);
      support = { supported: result?.supported === true, resolved: result?.config ?? null };
    } catch (error) {
      support = {
        supported: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  const VideoEncoderCtor = (window as unknown as {
    VideoEncoder: new (init: {
      output: (chunk: { byteLength: number; copyTo: (b: Uint8Array) => void; type: string }, meta?: { decoderConfig?: { description?: Uint8Array; codec?: string } }) => void;
      error: (e: Error) => void;
    }) => {
      configure: (config: unknown) => void;
      encode: (frame: unknown, opts?: { keyFrame?: boolean }) => void;
      flush: () => Promise<void>;
      close: () => void;
    };
  }).VideoEncoder;
  const VideoFrameCtor = (window as unknown as {
    VideoFrame: new (source: CanvasImageSource, init: { timestamp: number; duration: number }) => { close: () => void };
  }).VideoFrame;

  const samples: Sample[] = [];
  const svgBytes: number[] = [];
  const sampleBytes: number[] = [];
  const keySampleBytes: number[] = [];
  const utf8 = new TextEncoder();
  let decodedCodec: string | null = null;
  let avcC: Uint8Array | null = null;
  let failure: Error | null = null;
  const frameDurationUs = Math.round(1_000_000 / fps);

  const encoder = new VideoEncoderCtor({
    output: (chunk, meta) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      samples.push({ data, durationMs: 1000 / fps, isKey: chunk.type === "key" });
      sampleBytes.push(data.length);
      if (chunk.type === "key") keySampleBytes.push(data.length);
      const description = meta?.decoderConfig?.description;
      if (!avcC && description) avcC = new Uint8Array(description);
      if (!decodedCodec && meta?.decoderConfig?.codec) decodedCodec = meta.decoderConfig.codec;
    },
    error: (error) => {
      failure = error;
    },
  });

  encoder.configure(encoderConfig);

  try {
    for (let index = 0; index < frameCount; index += 1) {
      if (options.signal?.aborted) throw new Error("MP4 导出失败：已中止");
      if (failure) throw failure;
      const time = index / fps;
      const svg = sceneSvg(project, "all", time, -time * parallax);
      svgBytes.push(utf8.encode(svg).length);
      // `readFrequently:false` mirrors the live `yr()` frame canvas
      // (`e.getContext('2d')`, no backing-store hint) → RGBA VideoFrame.
      const canvas = await rasterizeSvg(svg, width, height, { readFrequently: false });
      const frame = new VideoFrameCtor(canvas, {
        timestamp: index * frameDurationUs,
        duration: frameDurationUs,
      });
      encoder.encode(frame, { keyFrame: index % 40 === 0 });
      frame.close();
      canvas.width = 0;
      canvas.height = 0;
      if (index % 4 === 0 || index === frameCount - 1) {
        options.onProgress?.(Math.round(((index + 1) / frameCount) * 100));
        await new Promise((resolve) => window.requestAnimationFrame(() => resolve(null)));
      }
    }
    await encoder.flush();
  } finally {
    encoder.close();
  }

  if (failure) throw failure;
  if (samples.length === 0) throw new Error("视频编码没有生成文件");
  if (!avcC) throw new Error("视频编码没有生成文件");

  const mp4 = muxMp4({
    width,
    height,
    timescale: 1000,
    samples,
    avcC,
  });
  const blob = new Blob([mp4 as unknown as BlobPart], { type: "video/mp4" });

  pushProbeRecord(RUNS_KEY, {
    label: probe?.label ?? "",
    encoderConfig,
    support,
    width,
    height,
    fps,
    frameCount,
    parallax,
    bitrate,
    blobSize: blob.size,
    mdatBytes: sampleBytes.reduce((n, v) => n + v, 0),
    svgBytes,
    sampleBytes,
    keySampleBytes,
    decodedCodec,
    avcC: avcCProfile(avcC),
    elapsedMs: Date.now() - started,
  });

  // Each matrix entry re-runs on the SAME project, so one click measures N
  // encoder configs. Not awaited: the UI already has its blob.
  void drainProbeMatrix(project, options, { fps, frames: frameCount, parallax });

  return blob;
}
