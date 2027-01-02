import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SceneDocument } from "@idt/shared-types";

const mocks = vi.hoisted(() => ({
  getSceneByTopologyId: vi.fn(),
  getScene: vi.fn(),
  inspectTopologyScene: vi.fn(),
  saveScene: vi.fn(),
  getConnectedGuardClient: vi.fn(() => null),
  resolveSceneBindings: vi.fn(),
  resolveSceneWidgets: vi.fn(),
  saveSceneBindings: vi.fn(),
  saveSceneWidgets: vi.fn(),
  hydrateRootModelFromPlatform: vi.fn(async (document: SceneDocument) => document),
}));

vi.mock("../services/scene/sceneService", () => ({
  getSceneByTopologyId: mocks.getSceneByTopologyId,
  getScene: mocks.getScene,
  inspectTopologyScene: mocks.inspectTopologyScene,
  saveScene: mocks.saveScene,
}));

vi.mock("../services/scene/hydrate-platform-model", () => ({
  hydrateRootModelFromPlatform: mocks.hydrateRootModelFromPlatform,
}));

vi.mock("@idt/data-adapter", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@idt/data-adapter")>();
  return {
    ...actual,
    getConnectedGuardClient: mocks.getConnectedGuardClient,
    resolveSceneBindings: mocks.resolveSceneBindings,
    resolveSceneWidgets: mocks.resolveSceneWidgets,
    saveSceneBindings: mocks.saveSceneBindings,
    saveSceneWidgets: mocks.saveSceneWidgets,
  };
});

import { SCENE_OPEN_ERRORS } from "../services/scene/open-scene";
import { migrateSceneKitLayout, setSceneLoadTimeoutForTests, useSceneStore } from "./scene.store";

function doc(topologyId: string, name = "项目空间总览"): SceneDocument {
  return {
    schemaVersion: "1.0.0",
    scene: { id: `local-${topologyId}`, name, createdAt: "t", updatedAt: "t" },
    settings: { background: "#dce3ed", environment: null, gridEnabled: true },
    entities: [],
    bindings: [],
    platform: { customerId: "cust-1", siteId: "site-1", topologyId, topologyName: name, viewType: "space" },
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((next) => {
    resolve = next;
  });
  return { promise, resolve };
}

describe("scene store load cancellation", () => {
  beforeEach(() => {
    mocks.getSceneByTopologyId.mockReset();
    mocks.getScene.mockReset();
    mocks.inspectTopologyScene.mockReset();
    mocks.saveScene.mockReset();
    mocks.hydrateRootModelFromPlatform.mockReset();
    mocks.hydrateRootModelFromPlatform.mockImplementation(async (document: SceneDocument) => document);
    mocks.resolveSceneBindings.mockReset();
    mocks.resolveSceneWidgets.mockReset();
    mocks.resolveSceneBindings.mockResolvedValue({ source: "empty", document: { bindings: [] } });
    mocks.resolveSceneWidgets.mockResolvedValue({ source: "empty", document: { widgets: [] } });
    mocks.getConnectedGuardClient.mockReturnValue(null);
    setSceneLoadTimeoutForTests(40);
    useSceneStore.getState().reset();
  });

  afterEach(() => {
    setSceneLoadTimeoutForTests();
    useSceneStore.getState().reset();
  });

  it("does not write a late success back after the open timeout", async () => {
    const pending = deferred<SceneDocument | undefined>();
    mocks.getSceneByTopologyId.mockReturnValue(pending.promise);
    const done = useSceneStore.getState().load("topo-late", { role: "tenant" });
    await done;
    expect(useSceneStore.getState().error).toBe(SCENE_OPEN_ERRORS.timeout);
    expect(useSceneStore.getState().document).toBeNull();
    expect(useSceneStore.getState().loading).toBe(false);

    pending.resolve(doc("topo-late", "迟到的场景"));
    await Promise.resolve();
    await Promise.resolve();
    expect(useSceneStore.getState().document).toBeNull();
    expect(useSceneStore.getState().error).toBe(SCENE_OPEN_ERRORS.timeout);
  });

  it("does not write a stale request back after leaving the page", async () => {
    const pending = deferred<SceneDocument | undefined>();
    mocks.getSceneByTopologyId.mockReturnValue(pending.promise);
    setSceneLoadTimeoutForTests(5_000);
    const pendingLoad = useSceneStore.getState().load("topo-leave", { role: "tenant" });
    useSceneStore.getState().reset();
    expect(useSceneStore.getState().document).toBeNull();
    expect(useSceneStore.getState().loading).toBe(false);

    pending.resolve(doc("topo-leave", "离开后才回来的场景"));
    await Promise.resolve();
    await Promise.resolve();
    expect(useSceneStore.getState().document).toBeNull();
    expect(useSceneStore.getState().error).toBeNull();
    await pendingLoad;
    expect(useSceneStore.getState().document).toBeNull();
  });
});

describe("scene kit migration", () => {
  it("upgrades an old Tianjiao layout while retaining data sources and opacity", () => {
    const migrated = migrateSceneKitLayout({
      schemaVersion: "1.0.0",
      kitId: "tianjiao-cockpit",
      kitVersion: 1,
      glassOpacity: 0.72,
      dataSources: [{ id: "scope", name: "项目空间", kind: "scope", scope: { kind: "site", siteId: "site-1" } }],
      widgets: [{ id: "old-card", type: "summary-card", x: 2, y: 2, w: 20, h: 20 }],
    });
    expect(migrated.kitVersion).toBeGreaterThan(1);
    expect(migrated.widgets.map((widget) => widget.variant)).toContain("tianjiao-running");
    expect(migrated.glassOpacity).toBe(0.72);
    expect(migrated.dataSources).toHaveLength(1);
  });

  it("repairs an old Tianjiao layout and removes retired alarm card", () => {
    const migrated = migrateSceneKitLayout({
      schemaVersion: "1.0.0",
      kitId: "tianjiao-cockpit",
      kitVersion: 7,
      widgets: [
        { id: "old-efficiency", type: "gauge-ring", variant: "tianjiao-efficiency", x: 1, y: 1, w: 20, h: 20 },
        { id: "old-running", type: "summary-card", variant: "tianjiao-running", x: 1, y: 22, w: 20, h: 20 },
        { id: "old-trend", type: "trend-chart", variant: "tianjiao-energy-trend", x: 1, y: 44, w: 20, h: 20 },
        { id: "old-alarm", type: "alarm-ticker", title: "告警管理", x: 80, y: 50, w: 20, h: 30 },
        { id: "old-diagnostic", type: "fault-diagnostic", title: "故障诊断", x: 80, y: 80, w: 20, h: 20 },
      ],
    });
    expect(migrated.widgets.map((widget) => widget.variant).filter(Boolean)).toEqual([
      "tianjiao-efficiency",
      "tianjiao-running",
      "tianjiao-energy-trend",
      "tianjiao-usage",
      "tianjiao-ai",
    ]);
    expect(migrated.widgets.filter((widget) => widget.variant === "tianjiao-alarms")).toHaveLength(0);
    expect(migrated.widgets.some((widget) => widget.type === "fault-diagnostic")).toBe(false);
  });

  it("removes an optional alarm card from an otherwise current Tianjiao layout", () => {
    const current = migrateSceneKitLayout({
      schemaVersion: "1.0.0",
      kitId: "tianjiao-cockpit",
      kitVersion: 9,
      widgets: [
        ...["tianjiao-efficiency", "tianjiao-running", "tianjiao-energy-trend", "tianjiao-usage", "tianjiao-ai"].map((variant, index) => ({
          id: `current-${index}`,
          type: index === 0 ? "gauge-ring" : index === 2 ? "trend-chart" : "summary-card",
          variant,
          x: index,
          y: index,
          w: 20,
          h: 20,
        })),
        { id: "optional-alarm", type: "alarm-ticker", variant: "tianjiao-alarms", x: 80, y: 70, w: 20, h: 20 },
      ],
    });
    expect(current.widgets.map((widget) => widget.variant).filter(Boolean)).toEqual([
      "tianjiao-efficiency",
      "tianjiao-running",
      "tianjiao-energy-trend",
      "tianjiao-usage",
      "tianjiao-ai",
    ]);
  });

  it("removes a generic extra card from an otherwise current Tianjiao layout", () => {
    const migrated = migrateSceneKitLayout({
      schemaVersion: "1.0.0",
      kitId: "tianjiao-cockpit",
      kitVersion: 9,
      widgets: [
        ...["tianjiao-efficiency", "tianjiao-running", "tianjiao-energy-trend", "tianjiao-usage", "tianjiao-ai"].map((variant, index) => ({
          id: `current-${index}`,
          type: index === 0 ? "gauge-ring" : index === 2 ? "trend-chart" : "summary-card",
          variant,
          x: index,
          y: index,
          w: 20,
          h: 20,
        })),
        { id: "legacy-summary", type: "summary-card", title: "旧版统计卡", x: 40, y: 40, w: 20, h: 20 },
      ],
    });
    expect(migrated.widgets).toHaveLength(6);
    expect(migrated.widgets.some((widget) => widget.title === "旧版统计卡")).toBe(false);
    expect(migrated.widgets.map((widget) => widget.variant).filter(Boolean)).toEqual([
      "tianjiao-efficiency",
      "tianjiao-running",
      "tianjiao-energy-trend",
      "tianjiao-usage",
      "tianjiao-ai",
    ]);
  });
});

describe("scene store open path", () => {
  beforeEach(() => {
    mocks.getSceneByTopologyId.mockReset();
    mocks.getScene.mockReset();
    mocks.inspectTopologyScene.mockReset();
    mocks.hydrateRootModelFromPlatform.mockReset();
    mocks.hydrateRootModelFromPlatform.mockImplementation(async (document: SceneDocument) => document);
    mocks.resolveSceneBindings.mockResolvedValue({ source: "empty", document: { bindings: [] } });
    mocks.resolveSceneWidgets.mockResolvedValue({ source: "empty", document: { widgets: [] } });
    mocks.getConnectedGuardClient.mockReturnValue(null);
    setSceneLoadTimeoutForTests(40);
    useSceneStore.getState().reset();
  });

  afterEach(() => {
    setSceneLoadTimeoutForTests();
    useSceneStore.getState().reset();
  });

  it("opens a platform scene without a model instead of treating it as not found", async () => {
    const stub = doc("topo-open");
    mocks.getSceneByTopologyId.mockResolvedValue(undefined);
    mocks.getScene.mockResolvedValue(undefined);
    mocks.inspectTopologyScene.mockResolvedValue({ status: "ok", document: stub });
    await useSceneStore.getState().load("topo-open", { role: "tenant" });
    expect(useSceneStore.getState().error).toBeNull();
    expect(useSceneStore.getState().document?.platform?.topologyId).toBe("topo-open");
    expect(useSceneStore.getState().document?.rootAssetId).toBeUndefined();
    expect(mocks.hydrateRootModelFromPlatform).not.toHaveBeenCalled();
  });

  it("clears local device bindings when the platform returns an explicit empty set", async () => {
    const local = doc("topo-clear-bindings");
    local.bindings = [{
      id: "binding-local",
      sceneEntityId: "entity-1",
      deviceId: "device-1",
      deviceName: "旧设备",
      telemetryMappings: [],
      actionMappings: [],
    }];
    mocks.getSceneByTopologyId.mockResolvedValue(local);
    mocks.resolveSceneBindings.mockResolvedValue({ source: "platform", document: { bindings: [] } });
    await useSceneStore.getState().load("topo-clear-bindings", { role: "tenant" });
    expect(useSceneStore.getState().error).toBeNull();
    expect(useSceneStore.getState().document?.bindings).toEqual([]);
    expect(useSceneStore.getState().document?.platform?.bindingPolicy).toBe("explicit");
  });

  it("hydrates a platform glb when the browser has no local rootAssetId", async () => {
    const stub = doc("topo-glb");
    stub.platform = { ...stub.platform!, glb: { objectKey: "sites/site-1/topo-glb/model.glb", fileName: "天骄科技园.glb" } };
    mocks.getSceneByTopologyId.mockResolvedValue(undefined);
    mocks.getScene.mockResolvedValue(undefined);
    mocks.inspectTopologyScene.mockResolvedValue({ status: "ok", document: stub });
    mocks.hydrateRootModelFromPlatform.mockResolvedValue({ ...stub, rootAssetId: "asset-local-1" });
    await useSceneStore.getState().load("topo-glb", { role: "tenant" });
    expect(mocks.hydrateRootModelFromPlatform).toHaveBeenCalled();
    expect(useSceneStore.getState().error).toBeNull();
    expect(useSceneStore.getState().document?.rootAssetId).toBe("asset-local-1");
  });

  it("keeps an external COS key on the Tianjiao showcase topology", async () => {
    const topologyId = "e0fa36b0-04db-11f2-995e-4f5ac42be4fb";
    const stub = doc(topologyId, "天骄科技园 · 风冷热泵冷热机柜组");
    const objectKey = "topology/site-1/e0fa36b0/model.glb";
    stub.platform = {
      ...stub.platform!,
      siteName: "天骄科技园",
      glb: { objectKey, fileName: "model.glb" },
    };
    mocks.getSceneByTopologyId.mockResolvedValue(undefined);
    mocks.getScene.mockResolvedValue(undefined);
    mocks.inspectTopologyScene.mockResolvedValue({ status: "ok", document: stub });
    await useSceneStore.getState().load(topologyId, { role: "tenant" });
    expect(useSceneStore.getState().document?.platform?.glb?.objectKey).toBe(objectKey);
    expect(mocks.hydrateRootModelFromPlatform).toHaveBeenCalled();
  });

  it("passes the customer id into inspect", async () => {
    mocks.getSceneByTopologyId.mockResolvedValue(undefined);
    mocks.getScene.mockResolvedValue(undefined);
    mocks.inspectTopologyScene.mockResolvedValue({ status: "not-found" });
    await useSceneStore.getState().load("topo-hidden", { role: "customer", customerId: "cust-1" });
    expect(mocks.inspectTopologyScene).toHaveBeenCalledWith("topo-hidden", "cust-1");
    expect(useSceneStore.getState().error).toBe(SCENE_OPEN_ERRORS["not-found"]);
  });
});
