import {
  OVERVIEW_SITUATION_TEMPLATE_ID,
  TIANJIAO_HEAT_PUMP_TEMPLATE_ID,
  applyScreenTemplate,
  getBuiltinScreenTemplate,
  getConnectedGuardClient,
  listCustomerPlatformDevices,
  writeDefaultSceneDraft,
  writeSceneWidgetDraft,
  type SceneWidgetsDocument,
} from "@idt/data-adapter";
import type { Device, SceneDocument } from "@idt/shared-types";
import { SCHEMA_VERSION } from "@idt/scene-schema";
import {
  BASELINE_GLB_ASSET_ID,
  BASELINE_GSPLAT_CHILLER_ASSET_ID,
  ensureBaselineModelAssets,
} from "../asset/assetService";
import { db } from "../storage/db";

const SEEDED_STORAGE_PREFIX = "idt-3d-ngx-baseline-scenes-v1:";

function buildWidgetsForCustomer(
  templateId: string,
  siteName: string,
  devices: Device[],
): SceneWidgetsDocument {
  const tpl = getBuiltinScreenTemplate(templateId) ?? getBuiltinScreenTemplate(OVERVIEW_SITUATION_TEMPLATE_ID);
  if (!tpl) {
    return {
      schemaVersion: "1.0.0",
      templateId,
      templateVersion: 1,
      widgets: [],
    };
  }
  const layout = applyScreenTemplate(null, tpl, `${siteName} · 风冷热泵运行监控`);

  // Dynamically wire available customer devices without hardcoding any concrete device ID
  const firstMeter = devices.find((d) => /电表|meter|进线/i.test(`${d.name} ${d.type || ""}`)) ?? devices[0];
  const heatPumps = devices.filter((d) => /热泵|模块机|冷水|主机|heat|pump/i.test(`${d.name} ${d.type || ""}`));
  const primaryUnit = heatPumps[0] ?? devices[0];

  const wiredWidgets = layout.widgets.map((w) => {
    if (!primaryUnit) return w;
    if (w.type === "stat" || w.type === "gauge" || w.type === "line-trend") {
      const targetDev = w.title?.includes("电") && firstMeter ? firstMeter : primaryUnit;
      return {
        ...w,
        scope: w.scope?.kind ? w.scope : { kind: "device" as const, deviceId: targetDev.id, label: targetDev.name },
      };
    }
    return w;
  });

  return {
    ...layout,
    schemaVersion: "1.0.0",
    templateId: tpl.id,
    templateVersion: tpl.version,
    widgets: wiredWidgets,
  };
}

/**
 * Ensure a customer has out-of-the-box instantiated 3D screens (1 GLB mesh twin + 1 3DGS Gaussian Splatting twin)
 * whenever the connected platform currently returns zero 3D scenes for this customer.
 *
 * Uses dynamic ThingsBoard customer asset/device discovery (`GET /api/customer/{id}/assets` & `/devices`)
 * with zero hardcoded device IDs, and records a per-customer localStorage marker so user-deleted scenes stay deleted.
 */
export async function ensureBaselineCustomerScenes(customerId: string): Promise<SceneDocument[]> {
  if (!customerId || typeof window === "undefined") return [];
  const markerKey = `${SEEDED_STORAGE_PREFIX}${customerId}`;
  try {
    if (window.localStorage.getItem(markerKey) === "1") {
      return [];
    }
  } catch {
    // Ignore storage read restrictions
  }

  await ensureBaselineModelAssets();

  const client = getConnectedGuardClient();
  let devices: Device[] = [];
  let siteId = `site-${customerId.slice(0, 8)}`;
  let siteName = "综合冷热源站";
  let rootName = "风冷热泵冷热机房";

  if (client) {
    const [devList, assetPage] = await Promise.all([
      listCustomerPlatformDevices(client, customerId).catch(() => [] as Device[]),
      client
        .requestJson<{
          data?: Array<{ id?: { id?: string } | string; name?: string; label?: string; type?: string }>;
        }>("GET", `/api/customer/${encodeURIComponent(customerId)}/assets?pageSize=50&page=0`)
        .catch(() => null),
    ]);
    devices = devList;
    const assets = assetPage?.data ?? [];
    const siteAsset =
      assets.find((a) => /园区|场站|总站|site/i.test(`${a.type || ""} ${a.label || ""} ${a.name || ""}`)) ?? assets[0];
    if (siteAsset) {
      const aid = typeof siteAsset.id === "string" ? siteAsset.id : siteAsset.id?.id;
      if (aid) siteId = aid;
      siteName = (siteAsset.label || siteAsset.name || siteName).trim();
    }
    const roomAsset = assets.find((a) => /热泵|机房|水力|冷热/i.test(`${a.type || ""} ${a.label || ""} ${a.name || ""}`));
    if (roomAsset) {
      rootName = (roomAsset.label || roomAsset.name || rootName).trim();
    }
  }

  const now = new Date().toISOString();
  const shortCid = customerId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 12) || "cust";
  const glbTopoId = `scene-inst-glb-${shortCid}`;
  const gsplatTopoId = `scene-inst-gsplat-${shortCid}`;

  const glbDoc: SceneDocument = {
    schemaVersion: SCHEMA_VERSION,
    rootAssetId: BASELINE_GLB_ASSET_ID,
    scene: {
      id: `local-${glbTopoId}`,
      name: `${siteName} · 风冷热泵三维运行总览大屏`,
      description: "基于 GLB 三维网格基准模型与客户实有设备拓扑自动实例化的冷热站运行大屏",
      createdAt: now,
      updatedAt: now,
      publishedAt: now,
      publishedVersion: 1,
    },
    settings: {
      background: "#071324",
      environment: null,
      gridEnabled: true,
      snapEnabled: false,
      snapSize: 0.1,
      coordinateSpace: "world",
      stylePack: "hvac-hud-v1@1.0.0",
    },
    entities: [],
    bindings: [],
    platform: {
      customerId,
      siteId,
      siteName,
      topologyId: glbTopoId,
      topologyName: `${siteName} · 风冷热泵三维运行总览大屏`,
      viewType: "area",
      roots: [siteId],
      rootNames: [rootName],
      packId: "hvac-hud-v1",
      packVersion: "1.0.0",
      stylePack: "hvac-hud-v1@1.0.0",
      sceneInstance: true,
      publishState: "published",
      glb: {
        objectKey: "builtin-model:/models/tianjiao.glb",
        fileName: "tianjiao.glb",
      },
    },
  };

  const gsplatDoc: SceneDocument = {
    schemaVersion: SCHEMA_VERSION,
    rootAssetId: BASELINE_GSPLAT_CHILLER_ASSET_ID,
    scene: {
      id: `local-${gsplatTopoId}`,
      name: `${siteName} · 风冷热泵机房高斯泼溅实景大屏`,
      description: "基于 3DGS 高斯泼溅实景基准模型自动实例化的冷热源机房巡检大屏",
      createdAt: now,
      updatedAt: now,
      publishedAt: now,
      publishedVersion: 1,
    },
    settings: {
      background: "#06101e",
      environment: null,
      gridEnabled: false,
      snapEnabled: false,
      snapSize: 0.1,
      coordinateSpace: "world",
      stylePack: "hvac-hud-v1@1.0.0",
    },
    entities: [],
    bindings: [],
    platform: {
      customerId,
      siteId,
      siteName,
      topologyId: gsplatTopoId,
      topologyName: `${siteName} · 风冷热泵机房高斯泼溅实景大屏`,
      viewType: "space",
      roots: [siteId],
      rootNames: [`${rootName}（3DGS）`],
      packId: "hvac-hud-v1",
      packVersion: "1.0.0",
      stylePack: "hvac-hud-v1@1.0.0",
      sceneInstance: true,
      publishState: "published",
      glb: {
        objectKey: "builtin-model:/models/chiller_module.ply",
        fileName: "chiller_module.ply",
      },
    },
  };

  await db.scenes.bulkPut([glbDoc, gsplatDoc]);

  const glbWidgets = buildWidgetsForCustomer(TIANJIAO_HEAT_PUMP_TEMPLATE_ID, siteId, siteName, devices);
  const gsplatWidgets = buildWidgetsForCustomer(OVERVIEW_SITUATION_TEMPLATE_ID, siteId, siteName, devices);

  writeSceneWidgetDraft({ topologyId: glbTopoId, sceneId: glbDoc.scene.id, document: glbWidgets });
  writeSceneWidgetDraft({ topologyId: gsplatTopoId, sceneId: gsplatDoc.scene.id, document: gsplatWidgets });
  writeDefaultSceneDraft(customerId, glbTopoId);

  try {
    window.localStorage.setItem(markerKey, "1");
  } catch {
    // Ignore storage write errors
  }

  return [glbDoc, gsplatDoc];
}
