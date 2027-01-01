import { describe, expect, it } from "vitest";
import { safeParseSceneDocument } from "@idt/scene-schema";

/**
 * 回归测试：platformSchema 曾经漏了 customerId / sceneInstance / publishState。
 *
 * zod 对未声明字段是 strip 而不是报错，所以「导入场景 JSON」会把客户归属
 * 静默吞掉 —— 场景落到「无客户」下，租户列表看不到、客户按 customerId
 * 过滤也打不开，且全程没有报错。这类失效只能靠单测钉住。
 */
function baseDoc(platform: unknown) {
  return {
    schemaVersion: "1.0.0",
    scene: { id: "s1", name: "测试场景", createdAt: "t", updatedAt: "t" },
    settings: { background: "#dce3ed", environment: null, gridEnabled: true },
    entities: [],
    bindings: [],
    ...(platform === undefined ? {} : { platform }),
  };
}

describe("scene-schema / platform", () => {
  it("保留 customerId、sceneInstance、publishState", () => {
    const result = safeParseSceneDocument(baseDoc({
      siteId: "site-1",
      siteName: "科技园",
      customerId: "cust-1",
      topologyId: "topo-1",
      topologyName: "热泵系统 1",
      viewType: "physical",
      roots: ["asset-root"],
      rootNames: ["热泵系统 1"],
      scopeBindings: [{
        id: "room-1",
        name: "冷冻机房",
        kind: "room",
        path: "一号楼 / 一层 / 冷冻机房",
        parentId: "floor-1",
        level: 2,
      }],
      sceneInstance: true,
      publishState: "published",
      owner: { type: "ROOM", id: "room-1", name: "冷冻机房", dimension: "physical" },
    }));

    expect(result.success).toBe(true);
    if (!result.success) return;
    const platform = result.data.platform;
    expect(platform?.customerId).toBe("cust-1");
    expect(platform?.sceneInstance).toBe(true);
    expect(platform?.publishState).toBe("published");
    expect(platform?.roots).toEqual(["asset-root"]);
    expect(platform?.scopeBindings?.[0]).toMatchObject({ id: "room-1", kind: "room", parentId: "floor-1", level: 2 });
    expect(platform?.owner).toMatchObject({ type: "ROOM", id: "room-1" });
  });

  it("保留中央画面的统一渲染类型声明", () => {
    const result = safeParseSceneDocument({
      ...baseDoc({ siteId: "site-1", viewType: "physical" }),
      visual: { type: "gsplat", assetId: "asset-gsplat", assetName: "院区实景" },
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.visual).toEqual({ type: "gsplat", assetId: "asset-gsplat", assetName: "院区实景" });
  });

  it("缺 customerId 的旧文档仍能解析（不因缺少归属而拒绝）", () => {
    const result = safeParseSceneDocument(baseDoc({
      siteId: "site-1",
      viewType: "physical",
      topologyId: "topo-legacy",
    }));

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.platform?.customerId).toBeUndefined();
    expect(result.data.platform?.topologyId).toBe("topo-legacy");
  });

  it("完全不写 platform 仍能解析（本地未挂靠场景）", () => {
    const result = safeParseSceneDocument(baseDoc(undefined));
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.platform).toBeUndefined();
  });

  it("sceneInstance 必须是布尔，字符串不冒充", () => {
    const result = safeParseSceneDocument(baseDoc({
      siteId: "site-1",
      viewType: "physical",
      sceneInstance: "true",
    }));
    expect(result.success).toBe(false);
  });

  it("保留后台位置到模型节点的空间映射", () => {
    const result = safeParseSceneDocument({
      ...baseDoc({ siteId: "site-1", topologyId: "topo-1", viewType: "space" }),
      entities: [{
        id: "node-1",
        name: "一号机组",
        nodeName: "Chiller_01",
        assetId: "asset-1",
        transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      }],
      spatialMappings: [{
        id: "spatial-node-1",
        sceneEntityId: "node-1",
        nodeName: "Chiller_01",
        locationId: "location-1",
        locationName: "地下机房 / 冷源区",
        locationPath: "地下机房/冷源区",
        level: 2,
        source: "topology",
        status: "mapped",
      }],
    });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.spatialMappings?.[0]).toMatchObject({
      sceneEntityId: "node-1",
      locationId: "location-1",
      locationPath: "地下机房/冷源区",
    });
  });

  it("保留设备绑定的 target 和结构化 points", () => {
    const result = safeParseSceneDocument({
      ...baseDoc({ siteId: "site-1", topologyId: "topo-1", viewType: "space" }),
      bindings: [{
        id: "binding-1",
        sceneEntityId: "node-1",
        deviceName: "一号机组",
        telemetryMappings: [],
        actionMappings: [],
        target: { entityType: "DEVICE", entityId: "device-1", name: "一号机组" },
        points: [{ slot: "equipment.temperature", source: "telemetry", key: "supplyTemp", displayType: "number", unit: "℃" }],
      }],
    });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.bindings[0]).toMatchObject({
      target: { entityType: "DEVICE", entityId: "device-1" },
      points: [{ slot: "equipment.temperature", key: "supplyTemp" }],
    });
  });
});
