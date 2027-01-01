import { describe, expect, it } from "vitest";
import type { SceneDocument } from "@idt/shared-types";
import { resolveSceneScope, sceneScopeTopologyPatch, validateSceneScopeContext } from "./scene-scope-context";

function doc(patch: Partial<SceneDocument> = {}): SceneDocument {
  return {
    schemaVersion: "1.0.0",
    scene: { id: "s1", name: "测试", createdAt: "now", updatedAt: "now" },
    settings: { background: "#000", environment: null, gridEnabled: true },
    entities: [{ id: "entity-1", name: "机组", transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] } }],
    bindings: [{ id: "binding-1", sceneEntityId: "entity-1", deviceId: "device-1", deviceName: "机组 1", telemetryMappings: [], actionMappings: [] }],
    platform: { siteId: "site-1", topologyId: "topo-1", viewType: "space" },
    ...patch,
  };
}

describe("scene scope context", () => {
  it("keeps physical and logical references separate", () => {
    const result = resolveSceneScope(doc({
      platform: {
        siteId: "site-1",
        topologyId: "topo-1",
        viewType: "area",
        scopeDimension: "logical",
        scopeRoots: ["group-1"],
        scopeBindings: [{ id: "room-1", name: "机房", kind: "room", dimension: "physical" }],
        logicalScopeBindings: [{ id: "group-1", name: "冷源组", kind: "area", dimension: "logical" }],
      },
      spatialMappings: [
        { id: "map-1", sceneEntityId: "entity-1", scopeDimension: "logical", scopeId: "group-1", scopeName: "冷源组" },
      ],
    }));
    expect(result.dimension).toBe("logical");
    expect(result.physicalNodeIds).toEqual(["room-1"]);
    expect(result.logicalGroupIds).toEqual(["group-1"]);
    expect(result.deviceIds).toEqual(["device-1"]);
    expect(result.problems).toEqual([]);
  });

  it("migrates a legacy location mapping to physical scope", () => {
    const result = resolveSceneScope(doc({
      spatialMappings: [{ id: "map-1", sceneEntityId: "entity-1", locationId: "room-1", locationName: "机房" }],
    }));
    expect(result.physicalNodeIds).toEqual(["room-1"]);
    expect(result.logicalGroupIds).toEqual([]);
  });

  it("prioritizes explicit binding dimension over node kind and view type", () => {
    const result = resolveSceneScope(doc({
      platform: {
        siteId: "site-1",
        topologyId: "topo-1",
        viewType: "space",
        scopeBindings: [
          { id: "group-explicit-physical", name: "物理机房", kind: "logical-group", dimension: "physical" },
          { id: "room-explicit-logical", name: "逻辑组", kind: "room", scopeDimension: "logical" },
          { id: "group-by-kind", name: "逻辑组 2", kind: "logical-group" },
        ],
      },
    }));
    expect(result.physicalNodeIds).toEqual(["group-explicit-physical"]);
    expect(result.logicalGroupIds).toEqual(["room-explicit-logical", "group-by-kind"]);
  });

  it("falls back to view type when binding kind is ambiguous", () => {
    const result = resolveSceneScope(doc({
      platform: {
        siteId: "site-1",
        topologyId: "topo-1",
        viewType: "area",
        scopeBindings: [{ id: "area-1", name: "区域", kind: "area" }],
      },
    }));
    expect(result.logicalGroupIds).toEqual(["area-1"]);
    expect(result.physicalNodeIds).toEqual([]);
  });

  it("preserves explicit empty roots and bindings so the platform can clear old values", () => {
    const result = sceneScopeTopologyPatch(doc({
      platform: {
        siteId: "site-1",
        topologyId: "topo-1",
        viewType: "space",
        scopeRoots: [],
        scopeBindings: [],
      },
    }));
    expect(result).toEqual({ viewType: "space", roots: [], scopeBindings: [] });
  });

  it("fails closed for broken mappings and logical sources", () => {
    const problems = validateSceneScopeContext(doc({
      spatialMappings: [{ id: "map-1", sceneEntityId: "missing", scopeDimension: "logical", scopeName: "冷源组" }],
      dataSources: [{ id: "logical", name: "逻辑范围", kind: "scope", scope: { kind: "logical" } }],
    }));
    expect(problems.some((item) => item.includes("找不到模型节点"))).toBe(true);
    expect(problems.some((item) => item.includes("逻辑区域缺少分组 id"))).toBe(true);
  });
});
