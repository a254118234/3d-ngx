import { getConnectedGuardClient, TopologyApi } from "@idt/data-adapter";
import type { SceneAssetRef, ScenePlatformRef } from "@idt/shared-types";
import type { StoredAsset } from "../storage/db";
import { attachRemoteAsset, readAssetBuffer } from "../asset/assetService";

const MAX_GLB_BYTES = 48 * 1024 * 1024;

export const MODEL_UPLOAD_DEFERRED_MESSAGE = "模型暂存本机，上传平台失败，发布大屏时会再次上传";

/**
 * 把场景中央模型落到平台对象存储，返回应写入 `platform.glb` 的引用（可用整改 A3）。
 *
 * 返回 null 表示当前无法上传（未挂平台、未连接、上传失败）。调用方会清掉旧引用，
 * 发布时 publishSceneToPlatform 发现没有 objectKey 会再上传一次，不会继续指向旧模型。
 */
export async function ensurePlatformModel(
  asset: StoredAsset,
  platform: ScenePlatformRef | undefined,
  onWarn?: (message: string) => void,
  client = getConnectedGuardClient(),
): Promise<SceneAssetRef | null> {
  const meta = asset.metadata ?? {};
  const fileName = (typeof meta.fileName === "string" && meta.fileName) || asset.name;
  const existingKey = typeof meta.objectKey === "string" ? meta.objectKey.trim() : "";
  if (existingKey) return { objectKey: existingKey, fileName, size: asset.fileSize, url: asset.url };
  // 内置基准模型走站点静态资源，沿用 builtin-model 语义键。
  if (asset.url?.startsWith("/models/")) {
    return { objectKey: `builtin-model:${asset.url}`, fileName, url: asset.url };
  }
  const topologyId = platform?.topologyId?.trim();
  if (!topologyId || !client) return null;
  try {
    const buffer = await readAssetBuffer(asset.id);
    if (buffer.byteLength > MAX_GLB_BYTES) throw new Error("模型超过 48MB，无法上传平台");
    const name = fileName.toLowerCase().endsWith(".glb") ? fileName : `${fileName}.glb`;
    const uploaded = await new TopologyApi(client).uploadAsset(
      new File([buffer], name, { type: "model/gltf-binary" }),
      { kind: "glb", siteId: platform?.siteId, topologyId },
    );
    if (!uploaded?.objectKey) throw new Error("平台没有返回模型地址");
    await attachRemoteAsset(asset.id, uploaded);
    return {
      objectKey: uploaded.objectKey,
      fileName: uploaded.fileName || name,
      size: uploaded.size,
      url: uploaded.url,
    };
  } catch (error) {
    onWarn?.(`${MODEL_UPLOAD_DEFERRED_MESSAGE}（${error instanceof Error ? error.message : String(error)}）`);
    return null;
  }
}
