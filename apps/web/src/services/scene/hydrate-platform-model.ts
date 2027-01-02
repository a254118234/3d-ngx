import { getTopologyApi } from "@idt/data-adapter";
import { parseHmiGlb } from "@idt/engine-adapter";
import type { SceneDocument } from "@idt/shared-types";
import { importAssetFile } from "../asset/assetService";
import { emptyGsplatHmiScene, isGsplatPathOrName } from "../../utils/gsplat-converter";
import { uniqueEntitiesFromParsed } from "../../utils/hmi-entities";
import { attachHmiSnapshot } from "./sceneService";
import { assetUrl, isAbsoluteUrl } from "../../config/asset-base";

export const SCENE_NO_MODEL_MESSAGE = "还没有模型";
export const SCENE_MODEL_LOAD_FAILED_MESSAGE = "暂时无法加载三维模型，请稍后重试";

function inferBuiltinPublicModelUrl(objectKey: string, rawName: string, explicitUrl?: string): string | null {
  /*
   * 显式 URL 优先（2026-12-04 放宽）。
   *
   * <p>原来只认 `/models/` 开头的站点相对路径。但搬到 COS 之后，
   * 平台存下的 `glb.url` 可能是 `https://bucket/models/x.glb` ——
   * 那时这个判断会 false，流程转去按 objectKey 猜名字，
   * 可能猜到另一个模型。
   *
   * <p>绝对地址与站点相对路径都是「显式给出的模型地址」，都该直接用。
   * 仅 `/api/…`（需要鉴权的下载接口）不在此列 —— 它走上面 `downloadAsset`。
   */
  const normalizedKey = objectKey.trim().toLowerCase();
  const isBuiltinOrSeedDemoKey =
    normalizedKey.startsWith("builtin-model:") ||
    /^topology\/tenant-001\/inst-demo-/i.test(normalizedKey);
  if (explicitUrl) {
    const url = explicitUrl.trim();
    // 站点静态路径只有在 builtin-model 或平台内置 inst-demo 种子场景时才直出。
    // 真实客户新建拓扑即使返回同名 /models URL，也必须以自己的 COS objectKey 为准。
    if (url.startsWith("/models/")) {
      if (isBuiltinOrSeedDemoKey) return url;
    } else if (isAbsoluteUrl(url)) {
      return url;
    }
  }
  if (!isBuiltinOrSeedDemoKey) return null;
  const hay = `${objectKey} ${rawName}`.toLowerCase();
  if (hay.includes("sx5h_basement_plant") || hay.includes("basement_plant")) {
    return "/models/sx5h_basement_plant.glb";
  }
  if (hay.includes("sx5h_real_campus")) {
    return "/models/sx5h_real_campus.glb";
  }
  if (hay.includes("shanxi_5th_hospital") || hay.includes("sx5h-campus")) {
    return "/models/shanxi_5th_hospital.glb";
  }
  if (hay.includes("tianjiao") || hay.includes("sx5h-chiller") || hay.includes("chiller-unit")) {
    return "/models/tianjiao.glb";
  }
  if (hay.includes("demo_portalcam_exterior_gsplat") || hay.includes("demo-portalcam-gsplat")) {
    return "/models/demo_portalcam_exterior_gsplat.splat";
  }
  if (hay.includes("demo_portalcam_gsplat")) {
    return "/models/demo_portalcam_gsplat.splat";
  }
  if (hay.includes("demo_sx5h_campus_gsplat")) {
    return "/models/demo_sx5h_campus_gsplat.splat";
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

    const directPublicUrl = inferBuiltinPublicModelUrl(
      objectKey,
      rawName,
      doc.platform?.glb?.url,
    );

    if (objectKey.startsWith("builtin-model:")) {
      const rawBuiltinTarget = objectKey.slice("builtin-model:".length).trim();
      const publicUrl = directPublicUrl || rawBuiltinTarget;
      const res = await fetch(assetUrl(publicUrl));
      if (!res.ok) throw new Error(SCENE_MODEL_LOAD_FAILED_MESSAGE);
      buffer = await res.arrayBuffer();
      if (!rawName) rawName = publicUrl.split("/").pop() || "model.glb";
    } else if (directPublicUrl) {
      /*
       * 平台 `inbox` 种子场景与显式 `/models/*.glb` 引用直接从 `energy-static` 静态服务拉取，
       * 避免先打未挂载对象存储的 `/api/energy/topology-assets` 白等超时后再回退。
       */
      const res = await fetch(assetUrl(directPublicUrl));
      if (res.ok) {
        buffer = await res.arrayBuffer();
        if (!rawName) rawName = directPublicUrl.split("/").pop() || "model.glb";
      } else {
        const api = getTopologyApi();
        buffer = await api.downloadAsset(objectKey);
        if (!rawName) rawName = objectKey.split("/").pop() || "model.glb";
      }
    } else {
      try {
        const api = getTopologyApi();
        buffer = await api.downloadAsset(objectKey);
        if (!rawName) rawName = objectKey.split("/").pop() || "model.glb";
      } catch (err) {
        const fallbackUrl = inferBuiltinPublicModelUrl(objectKey, rawName, doc.platform?.glb?.url);
        if (fallbackUrl) {
          const res = await fetch(assetUrl(fallbackUrl));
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
    if (!buffer) {
      throw new Error(SCENE_MODEL_LOAD_FAILED_MESSAGE);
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
