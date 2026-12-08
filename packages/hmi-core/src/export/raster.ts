"use client";

/**
 * Rasterisation primitives — the same chain the live app uses:
 *
 *   SVG string → Blob → URL.createObjectURL → new Image() → canvas.drawImage → toBlob
 *
 * Two details matter and are ports of the original:
 *
 *  · `keyOutTransparent()` is the live `Cc(ctx,w,h)`: it walks the 4×4 Bayer
 *    matrix `[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5]`, and every pixel whose
 *    alpha is at or below `(m+0.5)/16` is painted MAGENTA (255,0,255) with full
 *    alpha. Magenta becomes the GIF's transparent key colour, which is how a
 *    GIF — a format with no alpha channel — carries the transparent backdrop the
 *    guide asks for ("透明度拉到 100%").
 *  · `downloadBlob()` is the live `Dc(e,t)`: createObjectURL → <a download> →
 *    click → remove → revoke after 1 s. No server, no canvas.toDataURL.
 */

export const TRANSPARENT_KEY: readonly [number, number, number] = [255, 0, 255];

const BAYER_4X4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

export function isBrowser(): boolean {
  return typeof window !== "undefined" && typeof document !== "undefined";
}

/* ---------------------------------------------------------------- download */

/** Save a Blob under `filename` — the live `Dc(blob, name)`. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Save a text file (SVG / JSON) under `filename`. */
export function downloadText(text: string, filename: string, mime: string): void {
  downloadBlob(new Blob([text], { type: mime }), filename);
}

/* ------------------------------------------------------------- rasterising */

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (/^https?:\/\//i.test(src)) {
      img.crossOrigin = "anonymous";
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("图片读取失败"));
    img.src = src;
  });
}

/** SVG string → decoded `HTMLImageElement`. */
export async function svgToImage(svg: string): Promise<HTMLImageElement> {
  const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  try {
    return await loadImage(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export interface RasterOptions {
  /** Extra magnification applied on top of the SVG's own width/height. */
  scale?: number;
  background?: string;
  /**
   * Opt **in** to the CPU-backed 2d context hint (`willReadFrequently:true`).
   *
   * Defaults to `false` — no hint — which is what every live export frame canvas
   * does: `t.getContext('2d')` with no options (pipe sequence `mr()` @477359,
   * MP4 `yr()`, GIF `hr()`, layer PNG `gr()`).
   *
   * The hint is **not** a pure performance switch: it moves the canvas onto the
   * engine's CPU rasteriser, which changes the anti-aliased pixels of every
   * drawn SVG — and with them the exported PNG/GIF bytes. Measured against the
   * live site's own 30 sequence-frame SVGs (376×111, rendered offline and
   * byte-compared with the PNGs inside `液体铺设-管线序列帧.zip`):
   *
   *   no hint  → 31/31 frames byte-identical, Σ PNG 90,067 B, 29–35 colors
   *   hint     →  0/31 frames identical,    Σ PNG 108,520 B, 179–189 colors
   *
   * The hint also decides the pixel format of a `VideoFrame` built from the
   * canvas (BGRA with the hint, RGBA without — the value the live site shows),
   * which is why the panorama MP4 path used to pass `false` explicitly.
   *
   * See `review/VERIFY-E-mp4-体积.md` §10 (verdict) and §11 (fix).
   */
  readFrequently?: boolean;
}

/** SVG string → canvas of exactly `width × height × scale` pixels. */
export async function rasterizeSvg(
  svg: string,
  width: number,
  height: number,
  options: RasterOptions = {},
): Promise<HTMLCanvasElement> {
  const scale = options.scale ?? 1;
  const w = Math.max(1, Math.ceil(width * scale));
  const h = Math.max(1, Math.ceil(height * scale));
  const image = await svgToImage(svg);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext(
    "2d",
    options.readFrequently === true ? { willReadFrequently: true } : undefined,
  );
  if (!ctx) throw new Error("无法创建导出画布");
  ctx.clearRect(0, 0, w, h);
  if (options.background) {
    ctx.fillStyle = options.background;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.drawImage(image, 0, 0, w, h);
  return canvas;
}

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("PNG 序列帧生成失败"))),
      "image/png",
    );
  });
}

/* --------------------------------------------------------- transparent key */

/**
 * The live `Cc(ctx,w,h)`. Paints every (near-)transparent pixel magenta so a
 * GIF encoder can declare one palette index transparent.
 */
export function keyOutTransparent(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
): void {
  const frame = ctx.getImageData(0, 0, width, height);
  const data = frame.data;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      const threshold = (BAYER_4X4[((y % 4) * 4 + (x % 4))] + 0.5) / 16;
      if (data[i + 3] / 255 <= threshold) {
        data[i] = TRANSPARENT_KEY[0];
        data[i + 1] = TRANSPARENT_KEY[1];
        data[i + 2] = TRANSPARENT_KEY[2];
      }
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(frame, 0, 0);
}

/**
 * Alpha-composite `top` over `bottom` (the live `lc()`); used by the
 * 「带背景」 animation GIF so the animation lands on the rendered backdrop.
 */
export function compositeOver(
  target: CanvasRenderingContext2D,
  top: HTMLImageElement,
  bottom: HTMLImageElement,
  width: number,
  height: number,
): void {
  const topCanvas = document.createElement("canvas");
  topCanvas.width = width;
  topCanvas.height = height;
  const topCtx = topCanvas.getContext("2d", { willReadFrequently: true });
  const bottomCanvas = document.createElement("canvas");
  bottomCanvas.width = width;
  bottomCanvas.height = height;
  const bottomCtx = bottomCanvas.getContext("2d", { willReadFrequently: true });
  if (!topCtx || !bottomCtx) return;
  topCtx.drawImage(top, 0, 0);
  bottomCtx.drawImage(bottom, 0, 0);
  const a = topCtx.getImageData(0, 0, width, height).data;
  const b = bottomCtx.getImageData(0, 0, width, height).data;
  const out = target.createImageData(width, height);
  for (let i = 0; i < a.length; i += 4) {
    const alpha = a[i + 3] / 255;
    out.data[i] = Math.round(a[i] * alpha + b[i] * (1 - alpha));
    out.data[i + 1] = Math.round(a[i + 1] * alpha + b[i + 1] * (1 - alpha));
    out.data[i + 2] = Math.round(a[i + 2] * alpha + b[i + 2] * (1 - alpha));
    out.data[i + 3] = 255;
  }
  target.putImageData(out, 0, 0);
}
