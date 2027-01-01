import type {
  SceneAssignmentRole,
  SceneAssignmentState,
  SceneOwnerRef,
  SceneOwnerType,
  SceneResolution,
  SceneScopeDimension,
} from "@idt/shared-types";
import type { GuardClient } from "./guard-client";

/**
 * 平台节点与场景入口的关联适配器。
 *
 * 这个模块只处理“从哪个节点进入哪张场景”以及继承解析，
 * 不读取或写入场景里的设备绑定和部件布局。这样现有 3D 绑定能力继续复用，
 * 2D 编辑器也不会因为新增入口关系而被带入 3D 领域模型。
 */

export interface SceneAssignmentContext {
  owner?: SceneOwnerRef;
  directScene?: SceneAssignmentState;
  resolvedScene?: SceneResolution;
  inheritance?: {
    enabled?: boolean;
    source?: SceneOwnerRef;
    path?: SceneOwnerRef[];
  };
  permissions?: {
    canView?: boolean;
    canDesign?: boolean;
    canPublish?: boolean;
  };
}

export interface SceneAssignmentCoverageItem {
  owner: SceneOwnerRef;
  directScene?: SceneAssignmentState;
  resolvedScene?: SceneResolution;
  status?: "direct" | "inherited" | "unassigned" | "stale";
}

export interface SceneAssignmentCoverage {
  siteId?: string;
  items: SceneAssignmentCoverageItem[];
}

export interface SceneAssignmentWrite {
  ownerType: SceneOwnerType;
  ownerId: string;
  role?: SceneAssignmentRole;
  inheritDescendants?: boolean;
}

export interface SceneAssignmentResponse {
  owner: SceneOwnerRef;
  assignment?: SceneAssignmentState;
  context?: SceneAssignmentContext;
}

const OWNER_TYPES: Record<string, SceneOwnerType> = {
  PROJECT: "PROJECT_SPACE",
  SITE: "PROJECT_SPACE",
  SPACE: "PROJECT_SPACE",
  PROJECT_SPACE: "PROJECT_SPACE",
  BUILDING: "BUILDING",
  FLOOR: "ZONE",
  ZONE: "ZONE",
  AREA: "ZONE",
  ROOM: "ROOM",
  LOGICAL: "LOGICAL_REGION",
  LOGICAL_REGION: "LOGICAL_REGION",
  GROUP: "LOGICAL_REGION",
  DEVICE: "DEVICE",
};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function text(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}

function first(row: Record<string, unknown>, keys: string[]): unknown {
  for (const key of keys) {
    if (row[key] !== undefined && row[key] !== null && row[key] !== "") return row[key];
  }
  return undefined;
}

function ownerType(value: unknown): SceneOwnerType | undefined {
  const raw = text(value).toUpperCase();
  return OWNER_TYPES[raw];
}

export function parseSceneOwner(value: unknown): SceneOwnerRef | undefined {
  const row = asRecord(value);
  const type = ownerType(first(row, ["type", "ownerType", "kind", "nodeType"]));
  const id = text(first(row, ["id", "ownerId", "scopeId", "entityId", "nodeId"]));
  if (!type || !id) return undefined;
  const dimension = text(first(row, ["dimension", "scopeDimension"]));
  return {
    type,
    id,
    name: text(first(row, ["name", "ownerName", "label", "title"])) || undefined,
    path: text(first(row, ["path", "ownerPath", "fullName"])) || undefined,
    ...(dimension === "physical" || dimension === "logical" ? { dimension: dimension as SceneScopeDimension } : {}),
  };
}

export function parseSceneAssignment(value: unknown, owner?: SceneOwnerRef): SceneAssignmentState | undefined {
  const row = asRecord(value);
  const scene = asRecord(first(row, ["scene", "assignment", "directScene"]) ?? row);
  const sceneId = text(first(scene, ["sceneId", "topologyId", "id"]));
  if (!sceneId) return undefined;
  const role = text(first(scene, ["role", "assignmentRole"]));
  return {
    sceneId,
    sceneName: text(first(scene, ["sceneName", "topologyName", "name", "title"])) || undefined,
    publishState: text(first(scene, ["publishState", "state"])) || undefined,
    ...(role === "default" || role === "alternate" ? { role } : {}),
    ...(owner ? { owner } : {}),
  };
}

export function parseSceneResolution(value: unknown): SceneResolution | undefined {
  const row = asRecord(value);
  const source = text(first(row, ["source", "resolutionSource"])).toLowerCase();
  const normalized = source === "direct" || source === "inherited" || source === "none"
    ? source
    : text(first(row, ["sceneId", "topologyId", "id"])) ? "direct" : "none";
  const inheritedFrom = parseSceneOwner(first(row, ["inheritedFrom", "sourceOwner", "resolvedFrom"]));
  const scene = parseSceneAssignment(first(row, ["scene", "resolvedScene", "assignment"]));
  return {
    source: normalized,
    ...(scene ? { scene } : {}),
    ...(inheritedFrom ? { inheritedFrom } : {}),
  };
}

export function parseSceneAssignmentContext(payload: unknown): SceneAssignmentContext {
  const root = asRecord(payload);
  const row = asRecord(first(root, ["data", "context"]) ?? root);
  const owner = parseSceneOwner(first(row, ["owner", "sceneOwner", "node"]));
  const directScene = parseSceneAssignment(first(row, ["directScene", "assignment", "scene"]), owner);
  const resolvedRaw = first(row, ["resolvedScene", "resolution", "sceneResolution"]);
  let resolvedScene = resolvedRaw === undefined
    ? (directScene ? { source: "direct" as const, scene: directScene } : undefined)
    : parseSceneResolution(resolvedRaw);
  const inheritanceRow = asRecord(first(row, ["inheritance", "inheritanceInfo"]));
  const source = parseSceneOwner(first(inheritanceRow, ["source", "from", "owner"]));
  const inheritedType = ownerType(first(inheritanceRow, ["sourceType", "ownerType"]));
  const inheritedId = text(first(inheritanceRow, ["sourceId", "ownerId"]));
  const inheritedFrom = source ?? (inheritedType && inheritedId ? { type: inheritedType, id: inheritedId } : undefined);
  if (resolvedScene && inheritanceRow.applied === true && resolvedScene.source === "direct") {
    resolvedScene = { ...resolvedScene, source: "inherited", ...(inheritedFrom ? { inheritedFrom } : {}) };
  } else if (resolvedScene && inheritedFrom && !resolvedScene.inheritedFrom) {
    resolvedScene = { ...resolvedScene, inheritedFrom };
  }
  const path = asArray(first(inheritanceRow, ["path", "chain"])).map(parseSceneOwner).filter((item): item is SceneOwnerRef => Boolean(item));
  const permissionsRow = asRecord(first(row, ["permissions", "access"]));
  return {
    ...(owner ? { owner } : {}),
    ...(directScene ? { directScene } : {}),
    ...(resolvedScene ? { resolvedScene } : {}),
    ...(Object.keys(inheritanceRow).length || inheritedFrom || path.length ? {
      inheritance: {
        enabled: inheritanceRow.enabled === true || inheritanceRow.inheritDescendants === true || inheritanceRow.applied === true,
        ...(inheritedFrom ? { source: inheritedFrom } : {}),
        ...(path.length ? { path } : {}),
      },
    } : {}),
    ...(Object.keys(permissionsRow).length ? {
      permissions: {
        ...(typeof (permissionsRow.canView ?? permissionsRow.canRead) === "boolean" ? { canView: Boolean(permissionsRow.canView ?? permissionsRow.canRead) } : {}),
        ...(typeof (permissionsRow.canDesign ?? permissionsRow.canEditScene) === "boolean" ? { canDesign: Boolean(permissionsRow.canDesign ?? permissionsRow.canEditScene) } : {}),
        ...(typeof (permissionsRow.canPublish ?? permissionsRow.canAssign) === "boolean" ? { canPublish: Boolean(permissionsRow.canPublish ?? permissionsRow.canAssign) } : {}),
      },
    } : {}),
  };
}

function parseCoverageItem(value: unknown): SceneAssignmentCoverageItem | undefined {
  const row = asRecord(value);
  const context = asRecord(first(row, ["context", "data"]));
  const owner = parseSceneOwner(first(context, ["owner", "sceneOwner", "node"]) ?? first(row, ["owner", "sceneOwner", "node"]) ?? row);
  if (!owner) return undefined;
  const directScene = parseSceneAssignment(first(context, ["directScene", "assignment", "scene"]) ?? first(row, ["directScene", "assignment", "scene"]), owner);
  const resolvedScene = parseSceneResolution(first(context, ["resolvedScene", "resolution", "sceneResolution"]) ?? first(row, ["resolvedScene", "resolution", "sceneResolution"]));
  const contextResolution = context && Object.keys(context).length ? parseSceneAssignmentContext(context).resolvedScene : undefined;
  const resolved = contextResolution ?? resolvedScene;
  const rawStatus = text(first(row, ["status", "assignmentStatus"]) ?? first(context, ["status", "assignmentStatus"])).toLowerCase();
  const status = rawStatus === "direct" || rawStatus === "inherited" || rawStatus === "unassigned" || rawStatus === "stale"
    ? rawStatus
    : directScene ? "direct" : resolved?.source === "direct" ? "direct" : resolved?.source === "inherited" ? "inherited" : "unassigned";
  return { owner, ...(directScene ? { directScene } : {}), ...(resolved ? { resolvedScene: resolved } : {}), status };
}

export function parseSceneAssignmentCoverage(payload: unknown, siteId?: string): SceneAssignmentCoverage {
  const root = asRecord(payload);
  const row = asRecord(first(root, ["data", "coverage"]) ?? root);
  const values = first(row, ["items", "nodes", "rows", "data"]);
  return {
    siteId: text(first(row, ["siteId"])) || siteId,
    items: asArray(values ?? payload).map(parseCoverageItem).filter((item): item is SceneAssignmentCoverageItem => Boolean(item)),
  };
}

export class SceneAssignmentApi {
  constructor(private readonly client: GuardClient) {}

  async context(owner: SceneOwnerRef, siteId?: string): Promise<SceneAssignmentContext> {
    const query = new URLSearchParams({ ownerType: owner.type, ownerId: owner.id });
    if (siteId) query.set("siteId", siteId);
    const payload = await this.client.requestJson<unknown>("GET", `/api/energy/scenes/context?${query.toString()}`);
    const parsed = parseSceneAssignmentContext(payload);
    return parsed.owner ? parsed : { ...parsed, owner };
  }

  async coverage(siteId: string, nodeIds?: string[]): Promise<SceneAssignmentCoverage> {
    const query = new URLSearchParams({ siteId });
    for (const id of nodeIds ?? []) if (id) query.append("nodeIds", id);
    const payload = await this.client.requestJson<unknown>("GET", `/api/energy/scenes/coverage?${query.toString()}`);
    return parseSceneAssignmentCoverage(payload, siteId);
  }

  async assign(topologyId: string, input: SceneAssignmentWrite): Promise<SceneAssignmentResponse> {
    const payload = await this.client.requestJson<unknown>(
      "PUT",
      `/api/energy/topologies/${encodeURIComponent(topologyId)}/assignment`,
      input,
    );
    const root = asRecord(payload);
    const owner = parseSceneOwner(first(root, ["owner", "sceneOwner"])) ?? {
      type: input.ownerType,
      id: input.ownerId,
    };
    const assignment = parseSceneAssignment(first(root, ["assignment", "scene", "directScene"]), owner);
    const context = parseSceneAssignmentContext(payload);
    return { owner, ...(assignment ? { assignment } : {}), ...(Object.keys(context).length ? { context } : {}) };
  }
}
