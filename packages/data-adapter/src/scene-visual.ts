import type { SceneDocument, SceneVisualType } from "@idt/shared-types";

/**
 * 中央画面解析结果。
 *
 * 设计文档里的 visual 是权威来源。source 只用于兼容旧场景和诊断，页面不应
 * 再自行组合 rootAssetId、文件名和 viewType 判断画面类型。
 */
export interface ResolvedSceneVisual {
  type: SceneVisualType | "empty";
  assetId?: string;
  assetName?: string;
  source: "document" | "root-asset" | "platform" | "filename" | "empty";
}

export interface SceneVisualResolutionInput {
  modelUrl?: string;
  modelName?: string;
}

function isGsplatName(value?: string | null): boolean {
  return Boolean(value && /(^|[._-])(gsplat|splat|ply|sog|ksplat)([._-]|$)/i.test(value));
}

function isTwoDViewType(value?: string | null): boolean {
  return Boolean(value && /(^|[-_])(2d|hmi|scada)($|[-_])/i.test(value));
}

/**
 * 统一解析场景中央画面。
 *
 * 优先级固定为显式 visual > 资产类型/文件名 > 平台视图类型 > 空画面。
 * 旧场景没有 visual 时仍能打开，保存或切换模型后由调用方补齐 visual。
 */
export function resolveSceneVisual(
  document: Pick<SceneDocument, "visual" | "rootAssetId" | "platform"> | null | undefined,
  input: SceneVisualResolutionInput = {},
): ResolvedSceneVisual {
  const explicit = document?.visual;
  if (explicit?.type) {
    return {
      type: explicit.type,
      assetId: explicit.assetId || (explicit.type === "2d" ? undefined : document?.rootAssetId),
      assetName: explicit.assetName || input.modelName || document?.platform?.glb?.fileName,
      source: "document",
    };
  }

  const modelValue = input.modelUrl || input.modelName || document?.platform?.glb?.fileName;
  if (isGsplatName(modelValue)) {
    return {
      type: "gsplat",
      assetId: document?.rootAssetId,
      assetName: input.modelName || document?.platform?.glb?.fileName,
      source: "filename",
    };
  }

  if (document?.rootAssetId) {
    return {
      type: "3d",
      assetId: document.rootAssetId,
      assetName: input.modelName || document.platform?.glb?.fileName,
      source: "root-asset",
    };
  }

  if (isTwoDViewType(document?.platform?.viewType)) {
    return {
      type: "2d",
      assetName: document?.platform?.topologyName,
      source: "platform",
    };
  }

  if (document?.platform?.glb?.url || document?.platform?.glb?.objectKey) {
    return {
      type: "3d",
      assetName: document?.platform?.glb?.fileName,
      source: "platform",
    };
  }

  return { type: "empty", source: "empty" };
}
