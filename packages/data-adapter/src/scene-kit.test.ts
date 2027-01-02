import { describe, expect, it } from "vitest";
import {
  applySceneKit,
  bindSceneKitScopes,
  getSceneKit,
  listSceneKits,
  parseSceneWidgetLayout,
  sceneKitSupportsVisual,
} from "./index";

describe("scene kits", () => {
  it("lists the first energy scene kits without customer-specific bindings", () => {
    const kits = listSceneKits();
    expect(kits.map((kit) => kit.id)).toEqual(["tianjiao-cockpit", "campus-overview", "plant-room", "equipment-ops"]);
    expect(kits.every((kit) => kit.widgets.length >= 5)).toBe(true);
    expect(JSON.stringify(kits)).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
    const cockpit = kits[0]!;
    expect(cockpit.widgets).toHaveLength(6);
    expect(cockpit.widgets.some((widget) => widget.id === "alarms")).toBe(false);
    expect(cockpit.widgets.find((widget) => widget.id === "ai")?.type).toBe("summary-card");
    expect(cockpit.version).toBe(10);
    expect(cockpit.widgets.find((widget) => widget.id === "efficiency")?.variant).toBe("tianjiao-efficiency");
    expect(cockpit.widgets.find((widget) => widget.id === "efficiency")?.slots).toHaveLength(5);
    expect(cockpit.widgets.find((widget) => widget.id === "title")?.title).toBe("");
  });

  it("天骄套件保留语义变体与初始槽位", () => {
    const kit = getSceneKit("tianjiao-cockpit")!;
    const layout = applySceneKit(null, kit, { siteId: "site-tj", siteName: "天骄科技园", topologyId: "topo-tj", topologyName: "天骄科技园拓扑" });
    const ai = layout.widgets.find((widget) => widget.id === "tianjiao-cockpit:ai");
    const running = layout.widgets.find((widget) => widget.id === "tianjiao-cockpit:monitor");
    expect(ai?.variant).toBe("tianjiao-ai");
    expect(running?.variant).toBe("tianjiao-running");
    const usage = layout.widgets.find((widget) => widget.id === "tianjiao-cockpit:usage");
    expect(usage?.dataSource).toBe("energy");
    expect(usage?.energyMetric).toBe("usage");
    expect(usage?.scope).toEqual({ kind: "site", siteId: "site-tj", siteName: "天骄科技园" });
    expect(running?.scope).toEqual({ kind: "site", siteId: "site-tj", siteName: "天骄科技园" });
    expect(running?.slots?.map((slot) => slot.key)).toEqual(["power", "load", "water", "water-return", "ambient", "humidity", "circuit-1", "circuit-2"]);
  });

  it("套件卡片跟随物理或逻辑范围取数", () => {
    const kit = getSceneKit("tianjiao-cockpit")!;
    const physical = applySceneKit(null, kit, {
      siteId: "site-tj",
      siteName: "天骄科技园",
      scopeDimension: "physical",
      locationId: "room-1",
      locationName: "冷冻机房",
    });
    expect(physical.widgets.find((widget) => widget.id.endsWith(":monitor"))?.scope).toMatchObject({
      kind: "location",
      locationId: "room-1",
    });
    const logical = applySceneKit(null, kit, {
      siteId: "site-tj",
      siteName: "天骄科技园",
      scopeDimension: "logical",
      logicalGroupId: "group-hvac",
      logicalGroupName: "空调系统",
    });
    expect(logical.widgets.find((widget) => widget.id.endsWith(":monitor"))?.scope).toMatchObject({
      kind: "logical",
      logicalGroupId: "group-hvac",
    });
  });

  it("套件升级保留已有范围绑定", () => {
    const kit = getSceneKit("tianjiao-cockpit")!;
    const current = applySceneKit(null, kit, { siteId: "site-tj", siteName: "天骄科技园" });
    const upgraded = applySceneKit(current, { ...kit, version: kit.version + 1 }, {});
    expect(upgraded.widgets.find((widget) => widget.id.endsWith(":monitor"))?.scope).toEqual({
      kind: "site",
      siteId: "site-tj",
      siteName: "天骄科技园",
    });
  });

  it("已保存的天骄布局只补范围，不覆盖用户卡片配置", () => {
    const kit = getSceneKit("tianjiao-cockpit")!;
    const layout = applySceneKit(null, kit);
    const customized = {
      ...layout,
      widgets: layout.widgets.map((widget) => widget.id.endsWith(":monitor")
        ? { ...widget, x: 12, title: "自定义运行监控" }
        : widget),
    };
    const bound = bindSceneKitScopes(customized, kit, { siteId: "site-tj", siteName: "天骄科技园" });
    const monitor = bound.widgets.find((widget) => widget.id.endsWith(":monitor"));
    expect(monitor).toMatchObject({ x: 12, title: "自定义运行监控", scope: { kind: "site", siteId: "site-tj" } });
  });

  it("replaces the outer layout without carrying stale card-template bindings", () => {
    const kit = getSceneKit("campus-overview");
    expect(kit).toBeDefined();
    const layout = applySceneKit(
      {
        schemaVersion: "1.0.0",
        glassOpacity: 0.42,
        templateId: "tianjiao-heat-pump",
        templateVersion: 3,
        regionTitles: { title: "天骄科技园" },
        interfaceBindings: [{ regionId: "status", key: "scope", siteId: "site-1" }],
        dataSources: [{ id: "site", name: "园区", kind: "scope", scope: { kind: "site", siteId: "site-1" } }],
        widgets: [],
      },
      kit!,
    );
    expect(layout.kitId).toBe("campus-overview");
    expect(layout.kitVersion).toBe(1);
    expect(layout.glassOpacity).toBe(0.42);
    expect(layout.templateId).toBeUndefined();
    expect(layout.templateVersion).toBeUndefined();
    expect(layout.regionTitles).toBeUndefined();
    expect(layout.interfaceBindings).toBeUndefined();
    expect(layout.dataSources?.[0]?.id).toBe("site");
    expect(layout.widgets.map((widget) => widget.id)).toContain("campus-overview:title");
    expect(layout.widgets.every((widget) => widget.x >= 0 && widget.y >= 0)).toBe(true);
  });

  it("round-trips kit identity through the platform layout parser", () => {
    const kit = getSceneKit("plant-room")!;
    const layout = applySceneKit(null, kit);
    const parsed = parseSceneWidgetLayout(layout);
    expect(parsed.kitId).toBe("plant-room");
    expect(parsed.kitVersion).toBe(1);
    expect(parsed.widgets).toHaveLength(kit.widgets.length);
  });

  it("keeps a common central visual selection contract", () => {
    const kit = getSceneKit("equipment-ops")!;
    expect(sceneKitSupportsVisual(kit, "3d")).toBe(true);
    expect(sceneKitSupportsVisual(kit, "2d")).toBe(false);
    expect(sceneKitSupportsVisual(kit, "gsplat")).toBe(true);
  });
});
