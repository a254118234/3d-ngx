import type { ModelAsset, ModelAssetType } from "@idt/shared-types";
import { db, type StoredAsset } from "../storage/db";
import { createId } from "../../utils/id";
import { assetUrl } from "../../config/asset-base";

const URL_CACHE = new Map<string, string>();

export const BASELINE_GLB_SX5H_ASSET_ID = "baseline-asset-glb-sx5h";
export const BASELINE_GLB_SX5H_BASEMENT_ASSET_ID = "baseline-asset-glb-sx5h-basement";
export const BASELINE_GLB_ASSET_ID = "baseline-asset-glb-park";
/** Backward-compatible alias pointing to the Chiller Cabinet Group GLB model. */
export const BASELINE_GSPLAT_CHILLER_ASSET_ID = BASELINE_GLB_ASSET_ID;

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
    name: "医院 · 院区三维模型 (GLB)",
    type: "glb",
    url: "/models/shanxi_5th_hospital.glb",
    fileName: "shanxi_5th_hospital.glb",
    fileSize: 461396,
  },
  {
    id: BASELINE_GLB_SX5H_BASEMENT_ASSET_ID,
    name: "医院 · 10号楼地下冷热源机房 (GLB)",
    type: "glb",
    url: "/models/sx5h_basement_plant.glb",
    fileName: "sx5h_basement_plant.glb",
    fileSize: 37732024,
  },
  {
    id: BASELINE_GLB_ASSET_ID,
    name: "风冷热泵冷热机柜组 · 三维机理模型 (GLB · 含 HMI Schema)",
    type: "glb",
    url: "/models/tianjiao.glb",
    fileName: "tianjiao.glb",
    fileSize: 10113456,
  },
];

const KEPT_BASELINE_IDS = new Set(BASELINE_MODEL_SPECS.map((s) => s.id));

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
 * Idempotently sync the 2 focused baseline GLB models (`shanxi_5th_hospital.glb` + `tianjiao.glb`)
 * into `db.assets` and prune obsolete legacy baseline models.
 */
export async function ensureBaselineModelAssets(): Promise<void> {
  if (typeof window === "undefined" || import.meta.env?.MODE === "test") return;
  try {
    const all = await db.assets.toArray();
    for (const row of all) {
      const isBaseline = row.id.startsWith("baseline-asset-") || row.metadata?.baseline === true;
      const fileName = typeof row.metadata?.fileName === "string" ? row.metadata.fileName : "";
      const isLegacySplatOrObsolete =
        row.type === "gsplat" ||
        /\.(splat|ply|sog|ksplat)$/i.test(row.url || "") ||
        /\.(splat|ply|sog|ksplat)$/i.test(fileName) ||
        /tianjiao_park\.glb/i.test(row.url || "");
      if ((isBaseline && !KEPT_BASELINE_IDS.has(row.id)) || isLegacySplatOrObsolete) {
        await db.assets.delete(row.id);
      }
    }

    const now = "2026-11-27T12:00:00.000Z";
    for (const spec of BASELINE_MODEL_SPECS) {
      const existing = await db.assets.get(spec.id);
      if (!existing || existing.name !== spec.name || existing.url !== spec.url) {
        await db.assets.put({
          id: spec.id,
          name: spec.name,
          type: spec.type,
          url: spec.url,
          fileSize: spec.fileSize,
          status: "ready",
          createdAt: existing?.createdAt ?? now,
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

/** 将本地草稿关联到平台对象存储，保留 blob 作为离线回退。 */
export async function attachRemoteAsset(
  id: string,
  remote: { objectKey?: string; url?: string; fileName?: string; size?: number },
): Promise<StoredAsset | undefined> {
  const current = await db.assets.get(id);
  if (!current) return undefined;
  const objectKey = typeof remote.objectKey === "string" ? remote.objectKey : undefined;
  const url = remote.url || (objectKey ? assetUrl(objectKey) : current.url);
  await db.assets.update(id, {
    url,
    fileSize: remote.size ?? current.fileSize,
    updatedAt: new Date().toISOString(),
    metadata: {
      ...(current.metadata ?? {}),
      source: "tencent-cos",
      ...(objectKey ? { objectKey } : {}),
      ...(remote.fileName ? { fileName: remote.fileName } : {}),
    },
  });
  return db.assets.get(id);
}

export async function listAssets(): Promise<StoredAsset[]> {
  await ensureBaselineModelAssets();
  return db.assets.orderBy("updatedAt").reverse().toArray();
}

export async function getAsset(id: string): Promise<StoredAsset | undefined> {
  let found = await db.assets.get(id);
  if (!found && KEPT_BASELINE_IDS.has(id)) {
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
    /*
     * 基址只在这里拼（2026-12-04）。
     *
     * <p>`stored.url` 是存进 IndexedDB 的**站点相对路径**（可能是 /models/…，
     * 也可能是平台给的 /api/energy/topology-assets?…）。
     * 存储保持相对，fetch 时才基址 —— 这样搬去 COS 不用重写存量数据。
     * `assetUrl` 只改写白名单前缀，`/api/…` 原样返回。
     */
    const res = await fetch(assetUrl(cleanUrl));
    if (!res.ok) throw new Error("下载模型失败");
    return res.arrayBuffer();
  }
  throw new Error("找不到模型数据");
}

export async function importPublicModel(url: string, name: string): Promise<StoredAsset> {
  const cleanUrl = url.split("#")[0] ?? url;
  const res = await fetch(assetUrl(cleanUrl));
  if (!res.ok) throw new Error(`无法加载示例模型：${cleanUrl}`);
  const blob = await res.blob();
  const extMatch = /\.(glb|gltf|splat|ply|sog|ksplat)$/i.exec(cleanUrl);
  const ext = extMatch ? extMatch[0].toLowerCase() : ".glb";
  const mime = ext === ".glb" ? "model/gltf-binary" : "application/octet-stream";
  const file = new File([blob], `${name}${ext}`, { type: mime });
  return importAssetFile(file, { source: "public", url: cleanUrl, fileName: `${name}${ext}` });
}
