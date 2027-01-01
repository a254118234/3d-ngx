import { describe, expect, it } from "vitest";
import { resolveSceneVisual } from "./scene-visual";

describe("resolveSceneVisual", () => {
  it("优先使用显式中央画面声明", () => {
    const result = resolveSceneVisual({
      visual: { type: "2d", assetId: "hmi-1", assetName: "工艺图" },
      rootAssetId: "old-3d",
      platform: { viewType: "space", siteId: "site-1" },
    });
    expect(result).toEqual({ type: "2d", assetId: "hmi-1", assetName: "工艺图", source: "document" });
  });

  it("二维声明缺少项目引用时不借用旧的三维 rootAssetId", () => {
    const result = resolveSceneVisual({
      visual: { type: "2d" },
      rootAssetId: "old-3d",
      platform: { viewType: "space", siteId: "site-1" },
    });
    expect(result).toMatchObject({ type: "2d", source: "document" });
    expect(result.assetId).toBeUndefined();
  });

  it("兼容旧的高斯泼溅文件名", () => {
    const result = resolveSceneVisual({ rootAssetId: "asset-1", platform: { viewType: "space", siteId: "site-1" } }, { modelName: "plant.ply" });
    expect(result.type).toBe("gsplat");
    expect(result.source).toBe("filename");
  });

  it("兼容旧的 rootAssetId 三维场景", () => {
    const result = resolveSceneVisual({ rootAssetId: "asset-1", platform: { viewType: "space", siteId: "site-1" } });
    expect(result).toMatchObject({ type: "3d", assetId: "asset-1", source: "root-asset" });
  });

  it("没有资产时按平台视图识别二维场景", () => {
    const result = resolveSceneVisual({ platform: { viewType: "hmi-2d", topologyName: "冷站工艺图", siteId: "site-1" } });
    expect(result).toMatchObject({ type: "2d", assetName: "冷站工艺图", source: "platform" });
  });
});
