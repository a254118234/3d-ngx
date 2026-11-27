import type { ModelAsset, ModelAssetType } from "@idt/shared-types";
import { db, type StoredAsset } from "../storage/db";
import { createId } from "../../utils/id";

const URL_CACHE = new Map<string, string>();

export const BASELINE_GLB_ASSET_ID = "baseline-asset-glb-park";
export const BASELINE_GLB_SX5H_ASSET_ID = "baseline-asset-glb-sx5h";
export const BASELINE_GSPLAT_CHILLER_ASSET_ID = "baseline-asset-gsplat-chiller";
export const BASELINE_GSPLAT_PARK_ASSET_ID = "baseline-asset-gsplat-park";

export const BASELINE_MODEL_SPECS: ReadonlyArray<{
  id: string;
  name: string;
  type: ModelAssetType;
  url: string;
  fileName: string;
  fileSize: number;
}> = [
  {
    id: BASELINE_GLB_SX5H_ASSET_ID,
    name: "山西省第五人民医院全院区三维建模 (GLB)",
    type: "glb",
    url: "/models/shanxi_5th_hospital.glb",
    fileName: "shanxi_5th_hospital.glb",
    fileSize: 93000,
  },
  {
    id: BASELINE_GLB_ASSET_ID,
    name: "冷热源站三维网格基准模型 (GLB)",
    type: "glb",
    url: "/models/tianjiao.glb",
    fileName: "tianjiao.glb",
    fileSize: 10113456,
  },
  {
    id: BASELINE_GSPLAT_CHILLER_ASSET_ID,
    name: "风冷热泵机房高斯泼溅基准模型 (3DGS PLY)",
    type: "gsplat",
    url: "/models/chiller_module.ply",
    fileName: "chiller_module.ply",
    fileSize: 2897241,
  },
  {
    id: BASELINE_GSPLAT_PARK_ASSET_ID,
    name: "综合能源站全域高斯泼溅基准模型 (3DGS SPLAT)",
    type: "gsplat",
    url: "/models/park_overview.splat",
    fileName: "park_overview.splat",
    fileSize: 11046944,
  },
];

function inferType(file: File): ModelAssetType {
  const name = file.name.toLowerCase();
  if (name.endsWith(".glb")) return "glb";
  if (name.endsWith(".gltf")) return "gltf";
  if (name.endsWith(".sog") || name.endsWith(".ply") || name.endsWith(".splat") || name.endsWith(".ksplat")) {
    return "gsplat";
  }
  if (name.endsWith(".hdr") || name.endsWith(".exr")) return "environment";
  if (name.endsWith(".png") || name.endsWith(".jpg") || name.endsWith(".jpeg") || name.endsWith(".webp")) {
    return "texture";
  }
  throw new Error(`暂不支持的文件类型：${file.name}`);
}

/**
 * Idempotently register out-of-the-box GLB & 3DGS Gaussian Splatting baseline models
 * into the local Model Asset Library (`db.assets`).
 */
export async function ensureBaselineModelAssets(): Promise<void> {
  if (typeof window === "undefined" || import.meta.env?.MODE === "test") return;
  try {
    const now = "2026-11-27T00:00:00.000Z";
    for (const spec of BASELINE_MODEL_SPECS) {
      const existing = await db.assets.get(spec.id);
      if (!existing) {
        await db.assets.put({
          id: spec.id,
          name: spec.name,
          type: spec.type,
          url: spec.url,
          fileSize: spec.fileSize,
          status: "ready",
          createdAt: now,
          updatedAt: now,
          metadata: {
            baseline: true,
            fileName: spec.fileName,
            source: "baseline",
          },
        });
      }
    }
  } catch {
    // Ignore IndexedDB unavailability in restricted contexts
  }
}

export async function importAssetFile(file: File, metadata?: Record<string, unknown>): Promise<StoredAsset> {
  const type = inferType(file);
  const now = new Date().toISOString();
  const asset: StoredAsset = {
    id: createId("asset"),
    name: file.name.replace(/\.[^.]+$/, ""),
    type,
    url: "",
    fileSize: file.size,
    status: "ready",
    mimeType: file.type || undefined,
    createdAt: now,
    updatedAt: now,
    metadata: { ...metadata, fileName: file.name },
    blob: file,
  };
  await db.assets.put(asset);
  return asset;
}

export async function listAssets(): Promise<StoredAsset[]> {
  await ensureBaselineModelAssets();
  return db.assets.orderBy("updatedAt").reverse().toArray();
}

export async function getAsset(id: string): Promise<StoredAsset | undefined> {
  let found = await db.assets.get(id);
  if (!found && BASELINE_MODEL_SPECS.some((s) => s.id === id)) {
    await ensureBaselineModelAssets();
    found = await db.assets.get(id);
  }
  return found;
}

export async function deleteAsset(id: string): Promise<void> {
  const url = URL_CACHE.get(id);
  if (url) {
    URL.revokeObjectURL(url.split("#")[0] ?? url);
    URL_CACHE.delete(id);
  }
  await db.assets.delete(id);
}

function defaultExtForType(type: ModelAssetType): string {
  if (type === "gsplat") return ".ply";
  if (type === "gltf") return ".gltf";
  return ".glb";
}

function resolveHintFileName(asset: StoredAsset | ModelAsset): string {
  const metaName =
    "metadata" in asset && asset.metadata && typeof asset.metadata.fileName === "string"
      ? asset.metadata.fileName
      : undefined;
  if (metaName) return metaName;
  if ("blob" in asset && asset.blob instanceof File && asset.blob.name) {
    return asset.blob.name;
  }
  if (asset.url) {
    const clean = asset.url.split("#")[0]?.split("?")[0] ?? "";
    const last = clean.split("/").pop();
    if (last && last.includes(".")) return last;
  }
  return `${asset.name || "model"}${defaultExtForType(asset.type)}`;
}

export async function resolveAssetUrl(asset: StoredAsset | ModelAsset): Promise<string> {
  const stored = "blob" in asset && asset.blob ? (asset as StoredAsset) : await getAsset(asset.id);
  const target = stored ?? asset;
  const fileName = resolveHintFileName(target);
  const hashSuffix = `#filename=${encodeURIComponent(fileName)}`;

  if (stored?.url && !stored.blob) {
    return stored.url.includes("#filename=") ? stored.url : `${stored.url}${hashSuffix}`;
  }
  if (stored?.blob) {
    const cached = URL_CACHE.get(stored.id);
    if (cached) return cached;
    const rawUrl = URL.createObjectURL(stored.blob);
    const taggedUrl = `${rawUrl}${hashSuffix}`;
    URL_CACHE.set(stored.id, taggedUrl);
    return taggedUrl;
  }
  if (asset.url) {
    return asset.url.includes("#filename=") ? asset.url : `${asset.url}${hashSuffix}`;
  }
  throw new Error("模型文件不可用");
}

export async function readAssetBuffer(id: string): Promise<ArrayBuffer> {
  const stored = await getAsset(id);
  if (stored?.blob) return stored.blob.arrayBuffer();
  if (stored?.url) {
    const cleanUrl = stored.url.split("#")[0] ?? stored.url;
    const res = await fetch(cleanUrl);
    if (!res.ok) throw new Error("下载模型失败");
    return res.arrayBuffer();
  }
  throw new Error("找不到模型数据");
}

export async function importPublicModel(url: string, name: string): Promise<StoredAsset> {
  const cleanUrl = url.split("#")[0] ?? url;
  const res = await fetch(cleanUrl);
  if (!res.ok) throw new Error(`无法加载示例模型：${cleanUrl}`);
  const blob = await res.blob();
  const extMatch = /\.(glb|gltf|splat|ply|sog|ksplat)$/i.exec(cleanUrl);
  const ext = extMatch ? extMatch[0].toLowerCase() : ".glb";
  const mime = ext === ".glb" ? "model/gltf-binary" : "application/octet-stream";
  const file = new File([blob], `${name}${ext}`, { type: mime });
  return importAssetFile(file, { source: "public", url: cleanUrl, fileName: `${name}${ext}` });
}
