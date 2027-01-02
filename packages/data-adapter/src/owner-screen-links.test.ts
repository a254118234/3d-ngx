import { describe, expect, it, vi } from "vitest";
import type { GuardClient } from "./guard-client";
import { HmiAssignmentApi, parseHmiAssignmentContext } from "./hmi-assignment";
import { ownersForSceneSelection, resolveOwnerLinkedScreens } from "./owner-screen-links";

describe("HmiAssignmentApi & owner-screen-links", () => {
  it("parses platform 2D VisualHmi direct and inherited context payloads", () => {
    const inherited = parseHmiAssignmentContext({
      owner: { ownerType: "DEVICE", id: "dev-1", name: "1# 开利热泵" },
      directScreen: null,
      resolvedScreen: { id: "hmi-tj-1", name: "2323", label: "天骄水力工艺组态", publishState: "published" },
      inheritance: { applied: true, sourceType: "PROJECT_SPACE", sourceId: "site-tj" },
      permissions: { canRead: true, canEditScreen: false, canAssign: false },
    });
    expect(inherited.source).toBe("inherited");
    expect(inherited.resolvedScreen).toMatchObject({ hmiId: "hmi-tj-1", name: "天骄水力工艺组态" });
    expect(inherited.inheritedFrom).toMatchObject({ type: "PROJECT_SPACE", id: "site-tj" });
    expect(inherited.permissions).toEqual({ canView: true, canDesign: false, canAssign: false });
  });

  it("extracts spatial/logical region and device owners from scene selection", () => {
    const owners = ownersForSceneSelection({
      document: {
        entities: [
          {
            id: "ent-bldg-10",
            name: "10号楼",
            nodeName: "Bldg_10",
            transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
          },
        ],
        spatialMappings: [
          {
            id: "sp-1",
            sceneEntityId: "ent-bldg-10",
            nodeName: "Bldg_10",
            scopeDimension: "physical",
            scopeId: "bldg-uuid-10",
            scopeName: "10号住院楼",
            scopeKind: "BUILDING",
            level: 1,
          },
        ],
      },
      bindings: [
        {
          id: "bind-1",
          sceneEntityId: "ent-bldg-10",
          deviceId: "dev-pump-1",
          deviceName: "1# 循环水泵",
          telemetryMappings: [],
          actionMappings: [],
        },
      ],
      devices: [
        {
          id: "dev-pump-1",
          name: "pump_1",
          label: "1# 循环水泵",
          type: "pump",
          points: [],
          source: "guard",
          createdAt: "2027-01-01T00:00:00Z",
          updatedAt: "2027-01-01T00:00:00Z",
        },
      ],
      selectedNode: "Bldg_10",
      selectedEntityId: "ent-bldg-10",
      siteId: "site-1",
    });

    expect(owners).toEqual([
      { type: "BUILDING", id: "bldg-uuid-10", name: "10号住院楼", dimension: "physical" },
      { type: "DEVICE", id: "dev-pump-1", name: "1# 循环水泵" },
    ]);
  });

  it("resolves linked 3D & 2D screens while filtering current-scene self-loops, archived screens, and customer drafts", async () => {
    const requestJson = vi.fn(async (_method: string, url: string) => {
      if (url.startsWith("/api/energy/scenes/context")) {
        if (url.includes("ownerType=BUILDING")) {
          return {
            owner: { ownerType: "BUILDING", id: "bldg-10", name: "10号楼" },
            directScene: { id: "scene-basement", name: "地下冷热源机房 3D", publishState: "published" },
          };
        }
        // 设备继承到了当前正在浏览的项目空间默认 3D 场景 -> 必须过滤掉防自环
        return {
          owner: { ownerType: "DEVICE", id: "dev-1", name: "1# 机组" },
          directScene: null,
          resolvedScene: { id: "scene-current", name: "当前园区总览", publishState: "published" },
          inheritance: { applied: true, sourceType: "PROJECT_SPACE", sourceId: "site-1" },
        };
      }
      if (url.startsWith("/api/energy/hmi-scenes/context")) {
        return {
          owner: { ownerType: "DEVICE", id: "dev-1", name: "1# 机组" },
          directScreen: null,
          resolvedScreen: { id: "hmi-2323", label: "天骄 2D 工艺组态", publishState: "" },
          inheritance: { applied: true, sourceType: "PROJECT_SPACE", sourceId: "site-1" },
        };
      }
      return {};
    });

    const client = { requestJson } as unknown as GuardClient;
    const hmiApi = new HmiAssignmentApi(client);
    const hmiCtx = await hmiApi.context({ type: "DEVICE", id: "dev-1" }, "site-1");
    expect(hmiCtx.resolvedScreen?.hmiId).toBe("hmi-2323");

    const targets = await resolveOwnerLinkedScreens(
      client,
      [
        { type: "BUILDING", id: "bldg-10", name: "10号楼" },
        { type: "DEVICE", id: "dev-1", name: "1# 机组" },
      ],
      { siteId: "site-1", currentSceneId: "scene-current", role: "customer" },
    );

    expect(targets).toEqual([
      expect.objectContaining({
        kind: "3d",
        id: "scene-basement",
        title: "地下冷热源机房 3D",
        source: "direct",
      }),
      expect.objectContaining({
        kind: "2d",
        id: "hmi-2323",
        title: "天骄 2D 工艺组态",
        source: "inherited",
      }),
    ]);
  });

  it("blocks draft 3D targets for customer role and archived 2D targets for all roles", async () => {
    const requestJson = vi.fn(async (_method: string, url: string) => {
      if (url.startsWith("/api/energy/scenes/context")) {
        return {
          owner: { ownerType: "ROOM", id: "room-1" },
          directScene: { id: "scene-draft", name: "未发布机房草稿", publishState: "draft" },
        };
      }
      return {
        owner: { ownerType: "ROOM", id: "room-1" },
        directScreen: { id: "hmi-archived", name: "已下线 2D", publishState: "archived" },
      };
    });
    const client = { requestJson } as unknown as GuardClient;

    const customerTargets = await resolveOwnerLinkedScreens(
      client,
      [{ type: "ROOM", id: "room-1" }],
      { currentSceneId: "scene-parent", role: "customer" },
    );
    expect(customerTargets).toEqual([]);

    const tenantTargets = await resolveOwnerLinkedScreens(
      client,
      [{ type: "ROOM", id: "room-1" }],
      { currentSceneId: "scene-parent", role: "tenant" },
    );
    expect(tenantTargets).toEqual([
      expect.objectContaining({ kind: "3d", id: "scene-draft", source: "direct" }),
    ]);
  });
});
