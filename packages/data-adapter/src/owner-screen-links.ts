import type {
  Device,
  DeviceBinding,
  SceneDocument,
  SceneOwnerRef,
  SceneOwnerType,
  SceneSpatialMapping,
} from "@idt/shared-types";
import type { GuardClient } from "./guard-client";
import { HmiAssignmentApi } from "./hmi-assignment";
import { parseSceneOwner, SceneAssignmentApi } from "./scene-assignment";

/**
 * 运行态跨屏下钻解析：按当前点选的「空间/逻辑区域节点」或「设备节点」，
 * 并行查询平台独立的 3D（VisualScene）与 2D（VisualHmi）归属关系，
 * 自动剔除当前同屏自环、已归档屏幕及越权草稿。
 */

export interface LinkedScreenTarget {
  kind: "3d" | "2d";
  id: string;
  title: string;
  source: "direct" | "inherited";
  owner: SceneOwnerRef;
  inheritedFrom?: SceneOwnerRef;
}

export interface SceneSelectionOwnerInput {
  document?: Pick<SceneDocument, "entities" | "spatialMappings"> | null;
  bindings?: DeviceBinding[];
  devices?: Device[];
  selectedEntityId?: string | null;
  selectedNode?: string | null;
  siteId?: string | null;
}

export interface OwnerScreenResolveOptions {
  siteId?: string;
  currentSceneId?: string;
  role?: string | null;
}

function inferSpatialOwnerType(mapping: SceneSpatialMapping): SceneOwnerType {
  if (mapping.scopeDimension === "logical") return "LOGICAL_REGION";
  const parsed = parseSceneOwner({ type: mapping.scopeKind, id: mapping.scopeId || mapping.locationId });
  if (parsed?.type) return parsed.type;
  if (mapping.level === 1) return "BUILDING";
  if (mapping.level === 2) return "ZONE";
  if ((mapping.level ?? 0) >= 3) return "ROOM";
  return "ZONE";
}

function sameSiteOrUnscoped(device: Device | undefined, siteId?: string | null): boolean {
  const active = (siteId ?? "").trim().toLowerCase();
  if (!active || !device) return true;
  const scoped = device as Device & { siteId?: string | null; site?: { id?: string | null } | null };
  const devSite = String(scoped.siteId ?? scoped.site?.id ?? "").trim().toLowerCase();
  return !devSite || devSite === active;
}

export function ownersForSceneSelection(input: SceneSelectionOwnerInput): SceneOwnerRef[] {
  const rawEntity = (input.selectedEntityId ?? "").trim();
  const rawNode = (input.selectedNode ?? "").trim();
  if (!rawEntity && !rawNode) return [];

  const entity = input.document?.entities?.find(
    (item) =>
      (rawEntity && (item.id === rawEntity || item.nodeName === rawEntity)) ||
      (rawNode && (item.nodeName === rawNode || item.id === rawNode)),
  );
  const entityId = entity?.id ?? rawEntity;
  const nodeName = entity?.nodeName ?? rawNode;

  const out: SceneOwnerRef[] = [];
  const seen = new Set<string>();
  const push = (owner: SceneOwnerRef | undefined) => {
    if (!owner?.id) return;
    const key = `${owner.type}:${owner.id}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(owner);
  };

  for (const mapping of input.document?.spatialMappings ?? []) {
    const matched =
      (entityId && mapping.sceneEntityId === entityId) ||
      (rawEntity && mapping.sceneEntityId === rawEntity) ||
      (nodeName && mapping.nodeName === nodeName) ||
      (rawNode && mapping.sceneEntityId === rawNode);
    const scopeId = (mapping.scopeId || mapping.locationId || "").trim();
    if (!matched || !scopeId) continue;
    push({
      type: inferSpatialOwnerType(mapping),
      id: scopeId,
      name: (mapping.scopeName || mapping.locationName || mapping.nodeName || nodeName || "").trim() || undefined,
      dimension: mapping.scopeDimension ?? "physical",
    });
  }

  const matchedBinding = input.bindings?.find(
    (item) =>
      (entityId && item.sceneEntityId === entityId) ||
      (rawEntity && item.sceneEntityId === rawEntity) ||
      (nodeName && item.sceneEntityId === nodeName),
  );

  if (matchedBinding?.target?.entityType === "ASSET" && matchedBinding.target.entityId) {
    push({
      type: "ZONE",
      id: matchedBinding.target.entityId,
      name: matchedBinding.target.name || matchedBinding.deviceName || undefined,
    });
  }

  const directDevice =
    input.devices?.find((item) => rawEntity && item.id === rawEntity) ??
    input.devices?.find((item) => rawNode && item.id === rawNode);
  const boundDeviceId =
    directDevice?.id ??
    matchedBinding?.deviceId ??
    (matchedBinding?.target?.entityType === "DEVICE" ? matchedBinding.target.entityId : undefined) ??
    entity?.binding?.deviceId;

  if (boundDeviceId) {
    const device = directDevice ?? input.devices?.find((item) => item.id === boundDeviceId);
    if (sameSiteOrUnscoped(device, input.siteId)) {
      push({
        type: "DEVICE",
        id: boundDeviceId,
        name: (device?.label || device?.name || matchedBinding?.deviceName || nodeName || "").trim() || undefined,
      });
    }
  }

  return out;
}

function usablePublishState(publishState: string | undefined, kind: "3d" | "2d", role?: string | null): boolean {
  const state = (publishState ?? "").trim().toLowerCase();
  if (state === "archived") return false;
  if (kind === "3d" && role === "customer" && state === "draft") return false;
  return true;
}

export async function resolveOwnerLinkedScreens(
  client: GuardClient | null | undefined,
  owners: SceneOwnerRef[],
  options: OwnerScreenResolveOptions = {},
): Promise<LinkedScreenTarget[]> {
  if (!client || !owners.length) return [];
  const sceneApi = new SceneAssignmentApi(client);
  const hmiApi = new HmiAssignmentApi(client);
  const siteId = options.siteId?.trim() || undefined;
  const currentSceneId = options.currentSceneId?.trim() || "";

  const pairs = await Promise.all(
    owners.map(async (owner) => {
      const [sceneCtx, hmiCtx] = await Promise.all([
        sceneApi.context(owner, siteId).catch(() => null),
        hmiApi.context(owner, siteId).catch(() => null),
      ]);
      return { owner, sceneCtx, hmiCtx };
    }),
  );

  const byKey = new Map<string, LinkedScreenTarget>();
  const upsert = (candidate: LinkedScreenTarget) => {
    const key = `${candidate.kind}:${candidate.id}`;
    const prev = byKey.get(key);
    if (!prev || (prev.source === "inherited" && candidate.source === "direct")) {
      byKey.set(key, candidate);
    }
  };

  for (const { owner, sceneCtx, hmiCtx } of pairs) {
    const resolvedOwner = sceneCtx?.owner ?? hmiCtx?.owner ?? owner;
    const direct3d =
      sceneCtx?.directScene?.sceneId && usablePublishState(sceneCtx.directScene.publishState, "3d", options.role)
        ? { scene: sceneCtx.directScene, source: "direct" as const, inheritedFrom: undefined }
        : undefined;
    const resolved3dRaw = sceneCtx?.resolvedScene?.scene;
    const inherited3d =
      !direct3d &&
      resolved3dRaw?.sceneId &&
      sceneCtx?.resolvedScene?.source !== "none" &&
      usablePublishState(resolved3dRaw.publishState, "3d", options.role)
        ? {
            scene: resolved3dRaw,
            source: (sceneCtx?.resolvedScene?.source === "inherited" ? "inherited" : "direct") as "direct" | "inherited",
            inheritedFrom: sceneCtx?.resolvedScene?.inheritedFrom,
          }
        : undefined;
    const chosen3d = direct3d ?? inherited3d;
    if (chosen3d?.scene.sceneId && chosen3d.scene.sceneId !== currentSceneId) {
      const upwardDeviceToProjectDefault =
        resolvedOwner.type === "DEVICE" &&
        chosen3d.source === "inherited" &&
        chosen3d.inheritedFrom?.type === "PROJECT_SPACE";
      if (!upwardDeviceToProjectDefault) {
        upsert({
          kind: "3d",
          id: chosen3d.scene.sceneId,
          title: chosen3d.scene.sceneName || "关联三维数字孪生大屏",
          source: chosen3d.source,
          owner: resolvedOwner,
          ...(chosen3d.inheritedFrom ? { inheritedFrom: chosen3d.inheritedFrom } : {}),
        });
      }
    }

    const direct2d =
      hmiCtx?.directScreen?.hmiId && usablePublishState(hmiCtx.directScreen.publishState, "2d", options.role)
        ? { screen: hmiCtx.directScreen, source: "direct" as const, inheritedFrom: undefined }
        : undefined;
    const inherited2d =
      !direct2d &&
      hmiCtx?.resolvedScreen?.hmiId &&
      hmiCtx.source !== "none" &&
      usablePublishState(hmiCtx.resolvedScreen.publishState, "2d", options.role)
        ? {
            screen: hmiCtx.resolvedScreen,
            source: (hmiCtx.source === "inherited" ? "inherited" : "direct") as "direct" | "inherited",
            inheritedFrom: hmiCtx.inheritedFrom,
          }
        : undefined;
    const chosen2d = direct2d ?? inherited2d;
    if (chosen2d?.screen.hmiId) {
      upsert({
        kind: "2d",
        id: chosen2d.screen.hmiId,
        title: chosen2d.screen.name || "二维工艺组态大屏",
        source: chosen2d.source,
        owner: resolvedOwner,
        ...(chosen2d.inheritedFrom ? { inheritedFrom: chosen2d.inheritedFrom } : {}),
      });
    }
  }

  return [...byKey.values()];
}
