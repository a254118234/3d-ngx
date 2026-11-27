import { getTopologyApi } from "@idt/data-adapter";
import { parseHmiGlb } from "@idt/engine-adapter";
import type { SceneDocument } from "@idt/shared-types";
import { importAssetFile } from "../asset/assetService";
import { emptyGsplatHmiScene, isGsplatPathOrName } from "../../utils/gsplat-converter";
import { uniqueEntitiesFromParsed } from "../../utils/hmi-entities";
import { attachHmiSnapshot } from "./sceneService";

export const SCENE_NO_MODEL_MESSAGE = "还没有模型";
export const SCENE_MODEL_LOAD_FAILED_MESSAGE = "暂时无法加载三维模型，请稍后重试";

function inferBuiltinPublicModelUrl(objectKey: string, rawName: string, explicitUrl?: string): string | null {
  if (explicitUrl && explicitUrl.startsWith("/models/")) return explicitUrl;
  const hay = `${objectKey} ${rawName}`.toLowerCase();
  if (hay.includes("shanxi_5th_hospital") || hay.includes("sx5h-campus")) {
    return "/models/shanxi_5th_hospital.glb";
  }
  if (hay.includes("tianjiao") || hay.includes("sx5h-chiller") || hay.includes("chiller-unit")) {
    return "/models/tianjiao.glb";
  }
  if (hay.includes("chiller_module.ply")) {
    return "/models/chiller_module.ply";
  }
  return null;
}

/** 本地还没有 rootAssetId、平台或内置基准库已有模型引用时，拉取 GLB 或高斯泼溅模型并挂到场景文档。 */
export async function hydrateRootModelFromPlatform(doc: SceneDocument): Promise<SceneDocument> {
  if (doc.rootAssetId) return doc;
  const objectKey = doc.platform?.glb?.objectKey?.trim();
  if (!objectKey) return doc;

  try {
    let buffer: ArrayBuffer | null = null;
    let rawName = doc.platform?.glb?.fileName?.trim() || "";

    if (objectKey.startsWith("builtin-model:")) {
      const publicUrl = objectKey.slice("builtin-model:".length).trim();
      const res = await fetch(publicUrl);
      if (!res.ok) throw new Error(SCENE_MODEL_LOAD_FAILED_MESSAGE);
      buffer = await res.arrayBuffer();
      if (!rawName) rawName = publicUrl.split("/").pop() || "model.glb";
    } else {
      try {
        const api = getTopologyApi();
        buffer = await api.downloadAsset(objectKey);
        if (!rawName) rawName = objectKey.split("/").pop() || "model.glb";
      } catch (err) {
        const fallbackUrl = inferBuiltinPublicModelUrl(objectKey, rawName, doc.platform?.glb?.url);
        if (fallbackUrl) {
          const res = await fetch(fallbackUrl);
          if (res.ok) {
            buffer = await res.arrayBuffer();
            if (!rawName) rawName = fallbackUrl.split("/").pop() || "model.glb";
          }
        }
        if (!buffer) {
          if (!rawName && !(err instanceof Error)) return doc;
          throw err;
        }
      }
    }

    const isGsplat = isGsplatPathOrName(rawName) || isGsplatPathOrName(objectKey);
    const fileName = /\.(glb|gltf|splat|ply|sog|ksplat)$/i.test(rawName)
      ? rawName
      : `${rawName || "model"}${isGsplat ? ".ply" : ".glb"}`;
    const mime = isGsplat ? "application/octet-stream" : "model/gltf-binary";
    const file = new File([buffer], fileName, { type: mime });

    const parsed = isGsplat
      ? emptyGsplatHmiScene(doc.scene.name || fileName.replace(/\.[^.]+$/, ""))
      : parseHmiGlb(await file.arrayBuffer());

    const asset = await importAssetFile(file, {
      hmiName: parsed.name,
      bindables: parsed.bindables.length,
      objectKey,
      source: objectKey.startsWith("builtin-model:") ? "baseline" : "platform",
      fileName,
    });

    const entities = uniqueEntitiesFromParsed(parsed).map((item) => ({
      id: item.node,
      name: item.name,
      nodeName: item.node,
      assetId: asset.id,
      transform: {
        position: [0, 0, 0] as [number, number, number],
        rotation: [0, 0, 0] as [number, number, number],
        scale: [1, 1, 1] as [number, number, number],
      },
      visible: true,
    }));

    return attachHmiSnapshot(
      {
        ...doc,
        rootAssetId: asset.id,
        entities: entities.length ? entities : doc.entities,
        scene: { ...doc.scene, name: doc.scene.name || parsed.name || "未命名场景" },
      },
      parsed,
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("还没有模型") || message.includes("无法加载三维模型")) {
      throw new Error(message);
    }
    throw new Error(SCENE_MODEL_LOAD_FAILED_MESSAGE);
  }
}
