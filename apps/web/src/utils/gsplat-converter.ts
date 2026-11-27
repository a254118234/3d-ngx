import type { ParsedHmiScene } from "@idt/shared-types";

const GSPLAT_EXTENSIONS = [".splat", ".ply", ".sog", ".ksplat"] as const;
const SUPPORTED_MODEL_EXTENSIONS = [".glb", ".gltf", ...GSPLAT_EXTENSIONS] as const;
const SH_C0 = 0.28209479177387814;

/**
 * Extract filename hint from a URL (including `#filename=...` appended to `blob:` URLs).
 */
export function extractModelFileName(urlOrName: string): string {
  const hashIdx = urlOrName.indexOf("#");
  if (hashIdx >= 0) {
    const hash = urlOrName.slice(hashIdx + 1);
    const params = new URLSearchParams(hash);
    const fn = params.get("filename");
    if (fn) return fn.trim();
  }
  const clean = urlOrName.split("#")[0]?.split("?")[0] ?? "";
  const seg = clean.split("/").pop() ?? clean;
  try {
    return decodeURIComponent(seg);
  } catch {
    return seg;
  }
}

export function stripUrlHash(url: string): string {
  const idx = url.indexOf("#");
  return idx >= 0 ? url.slice(0, idx) : url;
}

export function isGsplatPathOrName(urlOrName: string | undefined | null): boolean {
  if (!urlOrName) return false;
  const lower = extractModelFileName(urlOrName).toLowerCase();
  return GSPLAT_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export function isSupportedModelFileName(fileName: string): boolean {
  const lower = fileName.trim().toLowerCase();
  return SUPPORTED_MODEL_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export function emptyGsplatHmiScene(name = "三维高斯泼溅实景场景"): ParsedHmiScene {
  return {
    source: "node-graph",
    name,
    devices: [],
    valves: [],
    instruments: [],
    pipes: [],
    fittings: [],
    rules: [],
    animations: [],
    bindables: [],
    nodeNames: [],
  };
}

/**
 * Convert standard 32-byte `.splat` Gaussian Splatting binary buffer
 * (`3*f32 xyz`, `3*f32 scale`, `4*u8 rgba`, `4*u8 rot`) into PlayCanvas-native
 * `binary_little_endian 1.0` 3DGS `.ply` buffer so `Asset("...", "gsplat", ...)`
 * renders both `.ply` and `.splat` models natively on WebGL2.
 */
export function convertSplatBufferToPlyBuffer(splatBuffer: ArrayBuffer): ArrayBuffer {
  const count = Math.floor(splatBuffer.byteLength / 32);
  const headerText =
    `ply\n` +
    `format binary_little_endian 1.0\n` +
    `element vertex ${count}\n` +
    `property float x\n` +
    `property float y\n` +
    `property float z\n` +
    `property float f_dc_0\n` +
    `property float f_dc_1\n` +
    `property float f_dc_2\n` +
    `property float opacity\n` +
    `property float scale_0\n` +
    `property float scale_1\n` +
    `property float scale_2\n` +
    `property float rot_0\n` +
    `property float rot_1\n` +
    `property float rot_2\n` +
    `property float rot_3\n` +
    `end_header\n`;

  const headerBytes = new TextEncoder().encode(headerText);
  const out = new ArrayBuffer(headerBytes.byteLength + count * 56);
  new Uint8Array(out, 0, headerBytes.byteLength).set(headerBytes);

  const srcView = new DataView(splatBuffer);
  const dstView = new DataView(out, headerBytes.byteLength);

  for (let i = 0; i < count; i += 1) {
    const sOff = i * 32;
    const dOff = i * 56;

    const x = srcView.getFloat32(sOff + 0, true);
    const y = srcView.getFloat32(sOff + 4, true);
    const z = srcView.getFloat32(sOff + 8, true);
    const sx = Math.max(srcView.getFloat32(sOff + 12, true), 1e-6);
    const sy = Math.max(srcView.getFloat32(sOff + 16, true), 1e-6);
    const sz = Math.max(srcView.getFloat32(sOff + 20, true), 1e-6);

    const r = srcView.getUint8(sOff + 24);
    const g = srcView.getUint8(sOff + 25);
    const b = srcView.getUint8(sOff + 26);
    const a = srcView.getUint8(sOff + 27);

    const rw = (srcView.getUint8(sOff + 28) - 128) / 128;
    const rx = (srcView.getUint8(sOff + 29) - 128) / 128;
    const ry = (srcView.getUint8(sOff + 30) - 128) / 128;
    const rz = (srcView.getUint8(sOff + 31) - 128) / 128;
    const qNorm = Math.hypot(rw, rx, ry, rz) || 1;

    const alpha = Math.min(Math.max(a / 255, 1e-4), 1 - 1e-4);
    const logitOpacity = Math.log(alpha / (1 - alpha));

    dstView.setFloat32(dOff + 0, x, true);
    dstView.setFloat32(dOff + 4, y, true);
    dstView.setFloat32(dOff + 8, z, true);
    dstView.setFloat32(dOff + 12, (r / 255 - 0.5) / SH_C0, true);
    dstView.setFloat32(dOff + 16, (g / 255 - 0.5) / SH_C0, true);
    dstView.setFloat32(dOff + 20, (b / 255 - 0.5) / SH_C0, true);
    dstView.setFloat32(dOff + 24, logitOpacity, true);
    dstView.setFloat32(dOff + 28, Math.log(sx), true);
    dstView.setFloat32(dOff + 32, Math.log(sy), true);
    dstView.setFloat32(dOff + 36, Math.log(sz), true);
    dstView.setFloat32(dOff + 40, rw / qNorm, true);
    dstView.setFloat32(dOff + 44, rx / qNorm, true);
    dstView.setFloat32(dOff + 48, ry / qNorm, true);
    dstView.setFloat32(dOff + 52, rz / qNorm, true);
  }

  return out;
}
