import { describe, expect, it, vi } from "vitest";
import type { GuardClient } from "./guard-client";
import {
  SceneAssignmentApi,
  parseSceneAssignmentContext,
  parseSceneAssignmentCoverage,
  parseSceneOwner,
} from "./scene-assignment";

describe("scene assignment adapter", () => {
  it("normalizes platform node aliases without changing the stored id", () => {
    expect(parseSceneOwner({ ownerType: "site", ownerId: "site-1", ownerName: "天骄科技园", dimension: "physical" })).toEqual({
      type: "PROJECT_SPACE",
      id: "site-1",
      name: "天骄科技园",
      dimension: "physical",
    });
    expect(parseSceneOwner({ kind: "group", id: "group-1", name: "冷源组" })).toMatchObject({
      type: "LOGICAL_REGION",
      id: "group-1",
    });
  });

  it("keeps direct assignment separate from the resolved inherited scene", () => {
    const context = parseSceneAssignmentContext({
      owner: { type: "ROOM", id: "room-1", name: "冷冻机房" },
      directScene: { sceneId: "draft-1", sceneName: "机房草稿", publishState: "draft" },
      resolvedScene: {
        source: "inherited",
        scene: { topologyId: "published-1", name: "项目默认大屏", publishState: "published" },
        inheritedFrom: { type: "PROJECT_SPACE", id: "site-1", name: "天骄科技园" },
      },
      permissions: { canView: true, canDesign: false, canPublish: false },
    });
    expect(context.owner?.type).toBe("ROOM");
    expect(context.directScene?.sceneId).toBe("draft-1");
    expect(context.resolvedScene?.source).toBe("inherited");
    expect(context.resolvedScene?.scene?.sceneId).toBe("published-1");
    expect(context.permissions?.canDesign).toBe(false);
  });

  it("understands the platform relation response shape", () => {
    const context = parseSceneAssignmentContext({
      owner: { id: "room-1", ownerType: "ROOM", name: "冷冻机房" },
      directScene: null,
      resolvedScene: { id: "scene-1", name: "项目默认大屏", publishState: "published" },
      inheritance: { applied: true, sourceType: "SITE", sourceId: "site-1", chain: ["room-1", "site-1"] },
      permissions: { canRead: true, canEditScene: false, canAssign: false },
    });
    expect(context.resolvedScene?.source).toBe("inherited");
    expect(context.resolvedScene?.inheritedFrom).toMatchObject({ type: "PROJECT_SPACE", id: "site-1" });
    expect(context.permissions).toEqual({ canView: true, canDesign: false, canPublish: false });

    const coverage = parseSceneAssignmentCoverage({
      siteId: "site-1",
      items: [{ nodeId: "room-1", ownerType: "ROOM", context: {
        owner: { id: "room-1", ownerType: "ROOM", name: "冷冻机房" },
        directScene: null,
        resolvedScene: { id: "scene-1", name: "项目默认大屏" },
        inheritance: { applied: true, sourceType: "SITE", sourceId: "site-1" },
      } }],
    });
    expect(coverage.items[0]?.status).toBe("inherited");
  });

  it("parses coverage rows and derives unassigned status when no scene resolves", () => {
    const coverage = parseSceneAssignmentCoverage({
      siteId: "site-1",
      items: [
        { owner: { type: "BUILDING", id: "b-1", name: "一号楼" }, resolvedScene: { source: "none" } },
        { owner: { type: "DEVICE", id: "d-1", name: "一号机组" }, assignment: { topologyId: "s-1", name: "机组大屏" } },
      ],
    });
    expect(coverage.siteId).toBe("site-1");
    expect(coverage.items[0].status).toBe("unassigned");
    expect(coverage.items[1].status).toBe("direct");
    expect(coverage.items[1].directScene?.sceneId).toBe("s-1");
  });

  it("uses platform endpoints and sends the owner as a separate assignment payload", async () => {
    const requestJson = vi.fn()
      .mockResolvedValueOnce({ owner: { type: "ROOM", id: "room-1" }, resolvedScene: { source: "none" } })
      .mockResolvedValueOnce({ siteId: "site-1", items: [] })
      .mockResolvedValueOnce({ owner: { type: "ROOM", id: "room-1" }, assignment: { topologyId: "scene-1" } });
    const api = new SceneAssignmentApi({ requestJson } as unknown as GuardClient);
    await api.context({ type: "ROOM", id: "room-1" }, "site-1");
    await api.coverage("site-1", ["room-1"]);
    await api.assign("scene-1", { ownerType: "ROOM", ownerId: "room-1", role: "default" });
    expect(requestJson.mock.calls[0][1]).toContain("/api/energy/scenes/context?");
    expect(requestJson.mock.calls[1][1]).toContain("nodeIds=room-1");
    expect(requestJson.mock.calls[2][2]).toEqual({ ownerType: "ROOM", ownerId: "room-1", role: "default" });
  });
});
