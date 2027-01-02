import type { SceneOwnerRef } from "@idt/shared-types";
import type { GuardClient } from "./guard-client";
import { parseSceneOwner } from "./scene-assignment";

/**
 * 平台节点与独立 2D HMI 大屏（VisualHmi）的入口关联适配器。
 *
 * 与 3D VisualScene 保持独立数据契约，不触碰 hmiProject 画布 JSON 或 hmiBindings。
 */

export interface HmiScreenSummary {
  hmiId: string;
  name: string;
  publishState?: string;
  siteId?: string;
  groupId?: string;
  groupName?: string;
  viewType?: string;
}

export interface HmiAssignmentContext {
  owner?: SceneOwnerRef;
  directScreen?: HmiScreenSummary;
  resolvedScreen?: HmiScreenSummary;
  source: "direct" | "inherited" | "none";
  inheritedFrom?: SceneOwnerRef;
  permissions?: {
    canView?: boolean;
    canDesign?: boolean;
    canAssign?: boolean;
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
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

export function parseHmiScreenSummary(value: unknown): HmiScreenSummary | undefined {
  const row = asRecord(value);
  const screen = asRecord(first(row, ["screen", "directScreen", "resolvedScreen", "hmi"]) ?? row);
  const hmiId = text(first(screen, ["hmiId", "screenId", "id"]));
  if (!hmiId) return undefined;
  const name = text(first(screen, ["label", "name", "screenName", "title"])) || "二维工艺组态";
  return {
    hmiId,
    name,
    publishState: text(first(screen, ["publishState", "state"])) || undefined,
    siteId: text(first(screen, ["siteId"])) || undefined,
    groupId: text(first(screen, ["groupId"])) || undefined,
    groupName: text(first(screen, ["groupName"])) || undefined,
    viewType: text(first(screen, ["viewType"])) || undefined,
  };
}

export function parseHmiAssignmentContext(payload: unknown): HmiAssignmentContext {
  const root = asRecord(payload);
  const row = asRecord(first(root, ["data", "context"]) ?? root);
  const owner = parseSceneOwner(first(row, ["owner", "sceneOwner", "node"]));
  const directScreen = parseHmiScreenSummary(first(row, ["directScreen", "assignment"]));
  const resolvedScreen = parseHmiScreenSummary(first(row, ["resolvedScreen", "resolution"])) ?? directScreen;
  const inheritanceRow = asRecord(first(row, ["inheritance", "inheritanceInfo"]));
  const inheritedFrom =
    parseSceneOwner(first(inheritanceRow, ["source", "from", "owner"])) ??
    parseSceneOwner({
      ownerType: first(inheritanceRow, ["sourceType", "ownerType"]),
      ownerId: first(inheritanceRow, ["sourceId", "ownerId"]),
    });
  const applied = inheritanceRow.applied === true;
  const source: HmiAssignmentContext["source"] = directScreen
    ? "direct"
    : resolvedScreen
      ? applied || inheritedFrom
        ? "inherited"
        : "direct"
      : "none";
  const permissionsRow = asRecord(first(row, ["permissions", "access"]));
  return {
    source,
    ...(owner ? { owner } : {}),
    ...(directScreen ? { directScreen } : {}),
    ...(resolvedScreen ? { resolvedScreen } : {}),
    ...(inheritedFrom && source === "inherited" ? { inheritedFrom } : {}),
    ...(Object.keys(permissionsRow).length
      ? {
          permissions: {
            ...(typeof (permissionsRow.canView ?? permissionsRow.canRead) === "boolean"
              ? { canView: Boolean(permissionsRow.canView ?? permissionsRow.canRead) }
              : {}),
            ...(typeof (permissionsRow.canDesign ?? permissionsRow.canEditScreen) === "boolean"
              ? { canDesign: Boolean(permissionsRow.canDesign ?? permissionsRow.canEditScreen) }
              : {}),
            ...(typeof permissionsRow.canAssign === "boolean"
              ? { canAssign: Boolean(permissionsRow.canAssign) }
              : {}),
          },
        }
      : {}),
  };
}

export class HmiAssignmentApi {
  constructor(private readonly client: GuardClient) {}

  async context(owner: SceneOwnerRef, siteId?: string): Promise<HmiAssignmentContext> {
    const query = new URLSearchParams({ ownerType: owner.type, ownerId: owner.id });
    if (siteId) query.set("siteId", siteId);
    const payload = await this.client.requestJson<unknown>("GET", `/api/energy/hmi-scenes/context?${query.toString()}`);
    const parsed = parseHmiAssignmentContext(payload);
    return parsed.owner ? parsed : { ...parsed, owner };
  }
}
