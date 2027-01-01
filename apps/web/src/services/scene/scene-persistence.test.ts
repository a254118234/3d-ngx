import { describe, expect, it, vi } from "vitest";
import type { SceneDocument } from "@idt/shared-types";
import { isLegacySceneWidgetsDocument, persistSceneAggregate } from "./scene-persistence";

vi.mock("./sceneService", () => ({
  saveScene: vi.fn(async (document: SceneDocument) => document),
}));

vi.mock("@idt/data-adapter", async () => {
  const actual = await vi.importActual<typeof import("@idt/data-adapter")>("@idt/data-adapter");
  return {
    ...actual,
    saveSceneBindings: vi.fn(async (_client: unknown, _topologyId: string, bindings: unknown[]) => ({
      document: { schemaVersion: "1.0.0", bindings },
      source: "platform",
    })),
    saveSceneWidgets: vi.fn(async (_client: unknown, _topologyId: string | null, document: unknown) => ({
      document,
      source: "platform",
    })),
  };
});

const document = {
  schemaVersion: "1.0.0",
  scene: { id: "scene-1", name: "测试场景", createdAt: "now", updatedAt: "now" },
  settings: { background: "#000", environment: null, gridEnabled: true },
  entities: [],
  bindings: [],
  dataSources: [{ id: "scope", name: "范围", kind: "scope", scope: { kind: "site", siteId: "site-1" } }],
  platform: { siteId: "site-1", topologyId: "topology-1", viewType: "space" },
} as unknown as SceneDocument;

describe("persistSceneAggregate", () => {
  it("只把无套件的旧模板布局判为兼容数据", () => {
    expect(isLegacySceneWidgetsDocument({
      schemaVersion: "1.0.0",
      templateId: "old-template",
      widgets: [{ id: "campus-title", type: "title", x: 1, y: 1, w: 10, h: 6 }],
    })).toBe(true);
    expect(isLegacySceneWidgetsDocument({
      schemaVersion: "1.0.0",
      kitId: "tianjiao-cockpit",
      kitVersion: 1,
      templateId: "old-template",
      widgets: [{ id: "tianjiao-cockpit:title", type: "title", x: 1, y: 1, w: 10, h: 6 }],
    })).toBe(false);
    expect(isLegacySceneWidgetsDocument({
      schemaVersion: "1.0.0",
      kitId: "tianjiao-cockpit",
      widgets: [{ id: "tianjiao-cockpit:title", type: "title", x: 1, y: 1, w: 10, h: 6 }],
    })).toBe(true);
    expect(isLegacySceneWidgetsDocument({
      schemaVersion: "1.0.0",
      kitId: "tianjiao-cockpit",
      kitVersion: 2,
      widgets: [{ id: "tianjiao-cockpit:title", type: "title", x: 1, y: 1, w: 10, h: 6 }],
    })).toBe(false);
    expect(isLegacySceneWidgetsDocument({
      schemaVersion: "1.0.0",
      widgets: [{ id: "chiller-alarms", type: "alarm-ticker", x: 1, y: 1, w: 10, h: 6 }],
    })).toBe(true);
  });

  it("统一保存场景、绑定和布局，并把数据源同步到布局", async () => {
    const result = await persistSceneAggregate({
      document,
      sceneWidgets: { schemaVersion: "1.0.0", widgets: [] },
      client: null,
      note: "测试保存",
    });
    expect(result.document).toBe(document);
    expect(result.sceneWidgets).toMatchObject({ dataSources: document.dataSources });
    expect(result.persistence.widgetsSource).toBe("platform");
  });

  it("用当前客户端同步物理或逻辑范围，不读取全局客户端", async () => {
    const requestJson = vi.fn(async () => ({ id: "topology-1", name: "测试场景" }));
    const scoped = {
      ...document,
      platform: {
        ...document.platform,
        scopeDimension: "physical" as const,
        scopeRoots: ["room-1"],
        scopeBindings: [{ id: "room-1", name: "冷冻机房", kind: "room", dimension: "physical" as const }],
      },
    } as SceneDocument;
    await persistSceneAggregate({
      document: scoped,
      sceneWidgets: { schemaVersion: "1.0.0", widgets: [] },
      client: { requestJson } as never,
    });
    expect(requestJson).toHaveBeenCalledWith(
      "POST",
      "/api/energy/topologies/topology-1",
      expect.objectContaining({
        roots: ["room-1"],
        scopeBindings: [expect.objectContaining({ id: "room-1", dimension: "physical" })],
      }),
    );
  });
});
