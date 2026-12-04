/**
 * GIF89a encoder — a dependency-free replacement for the live app's `gif.js`.
 *
 * The live app pulls `gif.js` (UMD, inline in its bundle) and points it at
 * `gif.worker.js`; frame options measured from real artefacts are
 *
 *   管线 GIF  24 frames, addFrame(..., { delay: 60 })  → GCE delay 6 (60 ms)
 *   动画 GIF  30 frames, addFrame(..., { delay: 65 })  → GCE delay 7 (70 ms)
 *   流动 GIF  24 frames, delay 60
 *
 * gif.js rounds the millisecond delay to hundredths, which is why 65 ms lands
 * as 7 in the file. This encoder does the same.
 *
 * Transparency uses the magenta key colour the live app paints in
 * (`keyOutTransparent`), declared through the Graphic Control Extension — the
 * measured files carry `gcePacked = 0x09` (disposal 2 + transparent flag).
 *
 * No worker and no npm dependency: the encoder is a straight LZW writer, so it
 * runs synchronously in the page. Colours are quantised with median cut only
 * when an image needs more than 254 of them (neon line art almost never does).
 */

export interface GifFrame {
  /** RGBA pixels, already keyed out (magenta = transparent). */
  data: Uint8ClampedArray;
  width: number;
  height: number;
  /** Frame delay in milliseconds; the live app uses 60 / 65. */
  delay?: number;
}

export interface GifOptions {
  width: number;
  height: number;
  /** Default frame delay in milliseconds. */
  delay?: number;
  /** 0 = loop forever (gif.js default, and what the live app produces). */
  loop?: number;
  /** Palette slot declared transparent. Defaults to the magenta key. */
  transparent?: readonly [number, number, number];
}

const MAGENTA: readonly [number, number, number] = [255, 0, 255];
const MAX_COLORS = 254; // one slot reserved for the transparent key

/* ------------------------------------------------------------------ palette */

interface Palette {
  /** Flat RGB triplets. */
  table: Uint8Array;
  /** Number of usable entries (power of two ≥ 2). */
  size: number;
  transparentIndex: number;
  /** Packed-RGB → palette index cache. */
  cache: Map<number, number>;
}

function isKey(r: number, g: number, b: number, key: readonly [number, number, number]): boolean {
  return r === key[0] && g === key[1] && b === key[2];
}

/** Median-cut quantisation to at most `MAX_COLORS` entries. */
function medianCut(histogram: Map<number, number>, limit: number): number[][] {
  const unpack = (v: number): [number, number, number] => [(v >> 16) & 255, (v >> 8) & 255, v & 255];
  // A "box" is a bucket of packed RGB values; `boxes` is the list of buckets.
  let boxes: number[][] = [[...histogram.keys()]];

  const channelRange = (box: number[], ch: number): number => {
    let lo = 255;
    let hi = 0;
    for (const v of box) {
      const c = unpack(v)[ch];
      if (c < lo) lo = c;
      if (c > hi) hi = c;
    }
    return hi - lo;
  };

  while (boxes.length < limit) {
    let target = -1;
    let bestRange = 0;
    let bestChannel = 0;
    boxes.forEach((box, i) => {
      if (box.length < 2) return;
      for (let ch = 0; ch < 3; ch += 1) {
        const range = channelRange(box, ch);
        if (range > bestRange) {
          bestRange = range;
          target = i;
          bestChannel = ch;
        }
      }
    });
    if (target < 0 || bestRange === 0) break;
    const box = boxes[target];
    box.sort((a, b) => unpack(a)[bestChannel] - unpack(b)[bestChannel]);
    const mid = Math.floor(box.length / 2);
    boxes = [...boxes.slice(0, target), box.slice(0, mid), box.slice(mid), ...boxes.slice(target + 1)];
  }

  return boxes.filter((b) => b.length > 0).map((box) => {
    let r = 0;
    let g = 0;
    let b = 0;
    let weight = 0;
    for (const v of box) {
      const count = histogram.get(v) ?? 1;
      const [cr, cg, cb] = unpack(v);
      r += cr * count;
      g += cg * count;
      b += cb * count;
      weight += count;
    }
    return [Math.round(r / weight), Math.round(g / weight), Math.round(b / weight)];
  });
}

function buildPalette(frames: GifFrame[], key: readonly [number, number, number]): Palette {
  const histogram = new Map<number, number>();
  for (const frame of frames) {
    const { data } = frame;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      if (isKey(r, g, b, key)) continue;
      const packed = (r << 16) | (g << 8) | b;
      histogram.set(packed, (histogram.get(packed) ?? 0) + 1);
    }
  }

  let colors: number[][];
  if (histogram.size === 0) {
    colors = [[0, 0, 0]];
  } else if (histogram.size <= MAX_COLORS) {
    colors = [...histogram.keys()].map((v) => [(v >> 16) & 255, (v >> 8) & 255, v & 255]);
  } else {
    colors = medianCut(histogram, MAX_COLORS);
  }

  // The transparent key always owns index 0.
  const entries: number[][] = [[key[0], key[1], key[2]], ...colors];
  let size = 2;
  while (size < entries.length) size *= 2;
  const table = new Uint8Array(size * 3);
  entries.forEach((c, i) => {
    table[i * 3] = c[0];
    table[i * 3 + 1] = c[1];
    table[i * 3 + 2] = c[2];
  });

  return { table, size, transparentIndex: 0, cache: new Map() };
}

function nearestIndex(palette: Palette, r: number, g: number, b: number): number {
  let best = 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  const count = palette.size;
  for (let i = 0; i < count; i += 1) {
    const dr = palette.table[i * 3] - r;
    const dg = palette.table[i * 3 + 1] - g;
    const db = palette.table[i * 3 + 2] - b;
    const distance = dr * dr + dg * dg + db * db;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = i;
      if (distance === 0) break;
    }
  }
  return best;
}

/** RGBA pixels → palette indices, with a per-colour cache. */
function quantize(frame: GifFrame, palette: Palette, key: readonly [number, number, number]): Uint8Array {
  const { data, width, height } = frame;
  const out = new Uint8Array(width * height);
  for (let p = 0, i = 0; i < data.length; i += 4, p += 1) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    if (isKey(r, g, b, key)) {
      out[p] = palette.transparentIndex;
      continue;
    }
    const packed = (r << 16) | (g << 8) | b;
    let index = palette.cache.get(packed);
    if (index === undefined) {
      index = nearestIndex(palette, r, g, b);
      palette.cache.set(packed, index);
    }
    out[p] = index;
  }
  return out;
}

/* --------------------------------------------------------------------- LZW */

class BitWriter {
  private chunks: number[] = [];
  private current = 0;
  private bits = 0;

  write(code: number, length: number): void {
    this.current |= code << this.bits;
    this.bits += length;
    while (this.bits >= 8) {
      this.chunks.push(this.current & 255);
      this.current >>= 8;
      this.bits -= 8;
    }
  }

  flush(): number[] {
    if (this.bits > 0) {
      this.chunks.push(this.current & 255);
      this.current = 0;
      this.bits = 0;
    }
    return this.chunks;
  }
}

/** One frame's LZW-compressed index stream, wrapped in GIF sub-blocks. */
function lzwEncode(indices: Uint8Array, minCodeSize: number): number[] {
  const clearCode = 1 << minCodeSize;
  const endCode = clearCode + 1;
  let codeSize = minCodeSize + 1;
  let nextCode = endCode + 1;
  const dictionary = new Map<string, number>();
  const writer = new BitWriter();
  const out: number[] = [minCodeSize];

  writer.write(clearCode, codeSize);

  let prefix = indices.length > 0 ? indices[0] : -1;
  for (let i = 1; i < indices.length; i += 1) {
    const next = indices[i];
    const key = `${prefix},${next}`;
    const known = dictionary.get(key);
    if (known !== undefined) {
      prefix = known;
      continue;
    }
    writer.write(prefix, codeSize);
    dictionary.set(key, nextCode);
    nextCode += 1;
    if (nextCode > (1 << codeSize) && codeSize < 12) {
      codeSize += 1;
    } else if (nextCode > 4095) {
      writer.write(clearCode, codeSize);
      dictionary.clear();
      codeSize = minCodeSize + 1;
      nextCode = endCode + 1;
    }
    prefix = next;
  }
  if (prefix >= 0) writer.write(prefix, codeSize);
  writer.write(endCode, codeSize);

  const bytes = writer.flush();
  for (let i = 0; i < bytes.length; i += 255) {
    const block = bytes.slice(i, i + 255);
    out.push(block.length, ...block);
  }
  out.push(0);
  return out;
}

/* ------------------------------------------------------------------- writer */

function pushU16(out: number[], value: number): void {
  out.push(value & 255, (value >> 8) & 255);
}

/**
 * Encode RGBA frames into a GIF89a byte stream.
 * The caller supplies frames whose transparent pixels already carry the key colour.
 */
export function encodeGif(frames: GifFrame[], options: GifOptions): Uint8Array {
  if (frames.length === 0) throw new Error("GIF 生成已中止，请重试");
  const width = Math.max(1, Math.round(options.width));
  const height = Math.max(1, Math.round(options.height));
  const key = options.transparent ?? MAGENTA;
  const palette = buildPalette(frames, key);
  const minCodeSize = Math.max(2, Math.log2(palette.size));
  const loop = options.loop ?? 0;

  const out: number[] = [];
  // Header + logical screen descriptor
  for (const ch of "GIF89a") out.push(ch.charCodeAt(0));
  pushU16(out, width);
  pushU16(out, height);
  const sizeBits = Math.log2(palette.size) - 1;
  out.push(0x80 | (7 << 4) | sizeBits, palette.transparentIndex, 0);
  for (let i = 0; i < palette.table.length; i += 1) out.push(palette.table[i]);

  // Netscape looping extension
  out.push(0x21, 0xff, 0x0b);
  for (const ch of "NETSCAPE2.0") out.push(ch.charCodeAt(0));
  out.push(0x03, 0x01);
  pushU16(out, loop);
  out.push(0x00);

  for (const frame of frames) {
    const delayMs = frame.delay ?? options.delay ?? 65;
    // gif.js rounds milliseconds to hundredths — same rounding here.
    const delay = Math.max(1, Math.round(delayMs / 10));
    out.push(0x21, 0xf9, 0x04, 0x09); // disposal 2 + transparent flag
    pushU16(out, delay);
    out.push(palette.transparentIndex, 0x00);

    out.push(0x2c);
    pushU16(out, 0);
    pushU16(out, 0);
    pushU16(out, width);
    pushU16(out, height);
    out.push(0x00);

    out.push(...lzwEncode(quantize(frame, palette, key), minCodeSize));
  }

  out.push(0x3b);
  return new Uint8Array(out);
}

/** Read a canvas into a `GifFrame` (pixels must be keyed out first). */
export function frameFromCanvas(
  canvas: HTMLCanvasElement,
  delay?: number,
): GifFrame {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("无法创建导出画布");
  const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return { data: frame.data, width: canvas.width, height: canvas.height, delay };
}
