import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SceneDocument } from "@idt/shared-types";

const mocks = vi.hoisted(() => ({
  getTopologyApi: vi.fn(),
  downloadAsset: vi.fn(),
  parseHmiGlb: vi.fn(),
  importAssetFile: vi.fn(),
  uniqueEntitiesFromParsed: vi.fn(),
}));

vi.mock("@idt/data-adapter", () => ({
  getTopologyApi: mocks.getTopologyApi,
}));

vi.mock("@idt/engine-adapter", () => ({
  parseHmiGlb: mocks.parseHmiGlb,
}));

vi.mock("../asset/assetService", () => ({
  importAssetFile: mocks.importAssetFile,
}));

vi.mock("../../utils/hmi-entities", () => ({
  uniqueEntitiesFromParsed: mocks.uniqueEntitiesFromParsed,
}));

import { hydrateRootModelFromPlatform, SCENE_MODEL_LOAD_FAILED_MESSAGE } from "./hydrate-platform-model";

function stub(patch: Partial<SceneDocument> = {}): SceneDocument {
  return {
    schemaVersion: "1.0.0",
    scene: { id: "scene-1", name: "测试场景", createdAt: "t", updatedAt: "t" },
    settings: { background: "#dce3ed", environment: null, gridEnabled: true },
    entities: [],
    bindings: [],
    platform: { customerId: "cust-1", siteId: "site-1", topologyId: "topo-1", topologyName: "测试场景", viewType: "space" },
    ...patch,
  };
}

describe("hydrateRootModelFromPlatform", () => {
  beforeEach(() => {
    mocks.getTopologyApi.mockReset();
    mocks.downloadAsset.mockReset();
    mocks.parseHmiGlb.mockReset();
    mocks.importAssetFile.mockReset();
    mocks.uniqueEntitiesFromParsed.mockReset();
    mocks.getTopologyApi.mockReturnValue({ downloadAsset: mocks.downloadAsset });
  });

  it("leaves a document without objectKey unchanged", async () => {
    const doc = stub();
    await expect(hydrateRootModelFromPlatform(doc)).resolves.toBe(doc);
    expect(mocks.downloadAsset).not.toHaveBeenCalled();
  });

  it("imports the platform glb and attaches the parsed HMI snapshot", async () => {
    const doc = stub({
      platform: {
        customerId: "cust-1",
        siteId: "site-1",
        topologyId: "topo-1",
        topologyName: "测试场景",
        viewType: "space",
        glb: { objectKey: "sites/site-1/topo-1/model.glb", fileName: "天骄科技园.glb" },
      },
    });
    const buffer = new Uint8Array([103, 108, 84, 70]).buffer;
    mocks.downloadAsset.mockResolvedValue(buffer);
    mocks.parseHmiGlb.mockReturnValue({ source: "glb", name: "天骄科技园", bindables: [{ node: "AHU-1", name: "模块机1" }] });
    mocks.importAssetFile.mockResolvedValue({ id: "asset-local-1" });
    mocks.uniqueEntitiesFromParsed.mockReturnValue([{ node: "AHU-1", name: "模块机1" }]);

    const next = await hydrateRootModelFromPlatform(doc);
    expect(mocks.downloadAsset).toHaveBeenCalledWith("sites/site-1/topo-1/model.glb");
    expect(mocks.importAssetFile).toHaveBeenCalled();
    const file = mocks.importAssetFile.mock.calls[0]?.[0] as File;
    expect(file?.name).toBe("天骄科技园.glb");
    expect(next.rootAssetId).toBe("asset-local-1");
    expect(next.hmiSnapshot).toEqual({ source: "glb", name: "天骄科技园", bindableCount: 1 });
    expect(next.entities).toEqual([
      expect.objectContaining({ id: "AHU-1", name: "模块机1", nodeName: "AHU-1", assetId: "asset-local-1" }),
    ]);
  });

  it("downloads a new COS-backed Tianjiao key instead of using the static fallback", async () => {
    const doc = stub({
      platform: {
        customerId: "cust-1",
        siteId: "site-1",
        topologyId: "topology-new-tianjiao-copy",
        topologyName: "天骄科技园 · 新架构复刻样板",
        viewType: "space",
        glb: {
          objectKey: "topology/site-1/topology-new-tianjiao-copy/tianjiao.glb",
          fileName: "tianjiao.glb",
        },
      },
    });
    const buffer = new Uint8Array([103, 108, 84, 70]).buffer;
    mocks.downloadAsset.mockResolvedValue(buffer);
    mocks.parseHmiGlb.mockReturnValue({ source: "glb", name: "新架构天骄", bindables: [] });
    mocks.importAssetFile.mockResolvedValue({ id: "asset-local-new" });
    mocks.uniqueEntitiesFromParsed.mockReturnValue([]);

    const next = await hydrateRootModelFromPlatform(doc);
    expect(mocks.downloadAsset).toHaveBeenCalledWith("topology/site-1/topology-new-tianjiao-copy/tianjiao.glb");
    expect(next.rootAssetId).toBe("asset-local-new");
  });

  it("does not disguise a download failure as a missing scene", async () => {
    const doc = stub({
      platform: {
        customerId: "cust-1",
        siteId: "site-1",
        topologyId: "topo-1",
        topologyName: "测试场景",
        viewType: "space",
        glb: { objectKey: "sites/site-1/topo-1/model.glb" },
      },
    });
    mocks.downloadAsset.mockRejectedValue(new Error("请求失败 500"));
    await expect(hydrateRootModelFromPlatform(doc)).rejects.toThrow(SCENE_MODEL_LOAD_FAILED_MESSAGE);
  });

  it("loads builtin-model:/models/sx5h_basement_plant.glb directly from static server without calling topology-assets API", async () => {
    const buffer = new Uint8Array([103, 108, 84, 70]).buffer;
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(buffer, { status: 200 }),
    );
    mocks.parseHmiGlb.mockReturnValue({ source: "glb", name: "10楼冷热源机房", bindables: [{ node: "900冷吨", name: "900RT 磁悬浮主机" }] });
    mocks.importAssetFile.mockResolvedValue({ id: "asset-basement-1" });
    mocks.uniqueEntitiesFromParsed.mockReturnValue([{ node: "900冷吨", name: "900RT 磁悬浮主机" }]);

    const doc = stub({
      platform: {
        customerId: "cust-sx5h",
        siteId: "site-hvac",
        topologyId: "7b24b900-ef37-11f1-ab10-4ba0b32640cd",
        topologyName: "医院 · 冷热源机房",
        viewType: "space",
        glb: {
          objectKey: "builtin-model:/models/sx5h_basement_plant.glb",
          fileName: "sx5h_basement_plant.glb",
          url: "/models/sx5h_basement_plant.glb",
        },
      },
    });

    const next = await hydrateRootModelFromPlatform(doc);
    expect(mocks.downloadAsset).not.toHaveBeenCalled();
    expect(fetchSpy).toHaveBeenCalled();
    expect(next.rootAssetId).toBe("asset-basement-1");
    fetchSpy.mockRestore();
  });

  it("resolves semantic builtin-model and inst-demo gsplat keys to /models/demo_portalcam_exterior_gsplat.splat without 404", async () => {
    const splatBytes = new Uint8Array([1, 2, 3, 4]).buffer;
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(splatBytes, { status: 200 }));
    mocks.importAssetFile.mockResolvedValue({ id: "asset-gsplat-1" });
    mocks.uniqueEntitiesFromParsed.mockReturnValue([]);

    for (const glb of [
      { objectKey: "builtin-model:demo-portalcam-gsplat", fileName: "demo_portalcam_exterior_gsplat.splat" },
      {
        objectKey: "topology/tenant-001/inst-demo-portalcam-gsplat/demo_portalcam_exterior_gsplat.splat",
        fileName: "demo_portalcam_exterior_gsplat.splat",
        url: "/models/demo_portalcam_exterior_gsplat.splat",
      },
    ]) {
      const next = await hydrateRootModelFromPlatform(
        stub({
          platform: {
            customerId: "cust-demo",
            siteId: "site-demo",
            topologyId: "inst-demo-portalcam-gsplat",
            topologyName: "PortalCam 实景总览",
            viewType: "space",
            glb,
          },
        }),
      );
      expect(next.rootAssetId).toBe("asset-gsplat-1");
    }

    expect(mocks.downloadAsset).not.toHaveBeenCalled();
    for (const call of fetchSpy.mock.calls) {
      expect(String(call[0])).toContain("/models/demo_portalcam_exterior_gsplat.splat");
    }
    fetchSpy.mockRestore();
  });
});
