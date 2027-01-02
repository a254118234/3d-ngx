import {
  getConnectedGuardClient,
  listCustomerPlatformDevices,
  writeDefaultSceneDraft,
  writeSceneJumpDraft,
} from "@idt/data-adapter";
import { parseHmiGlb } from "@idt/engine-adapter";
import type { Device, SceneDocument } from "@idt/shared-types";
import { SCHEMA_VERSION } from "@idt/scene-schema";
import {
  BASELINE_GLB_ASSET_ID,
  BASELINE_GLB_SX5H_ASSET_ID,
  ensureBaselineModelAssets,
  readAssetBuffer,
} from "../asset/assetService";
import { attachHmiSnapshot } from "./sceneService";
import { autoBindHmiSchemaToDevices } from "./hmi-schema-binder";
import { uniqueEntitiesFromParsed } from "../../utils/hmi-entities";
import { db } from "../storage/db";

export const INDUSTRIAL_PARK_CAMPUS_TEMPLATE_ID = "tpl-industrial-park-campus";
export const SX5H_CAMPUS_TEMPLATE_ID = "tpl-sx5h-campus";
export const CHILLER_UNIT_TEMPLATE_ID = "tpl-chiller-unit";
export const SX5H_CAMPUS_INSTANCE_ID = "inst-sx5h-campus";
export const SX5H_CHILLER_INSTANCE_ID = "inst-sx5h-chiller";

export const KEPT_TEMPLATE_IDS = new Set([
  INDUSTRIAL_PARK_CAMPUS_TEMPLATE_ID,
  SX5H_CAMPUS_TEMPLATE_ID,
  CHILLER_UNIT_TEMPLATE_ID,
]);
export const KEPT_INSTANCE_IDS = new Set([SX5H_CAMPUS_INSTANCE_ID, SX5H_CHILLER_INSTANCE_ID]);

const SEEDED_STORAGE_PREFIX = "idt-3d-ngx-focused-2glb-v5:";
const PRUNED_STORAGE_KEY = "idt-3d-ngx-purged-2glb-v5";
const REMOTE_PURGED_STORAGE_KEY = "idt-3d-ngx-remote-purged-2glb-v5";

const LEGACY_TOPOLOGY_RE = /^(scene-inst-|dash-inst-|dash-tpl-|baseline-tpl-|mirror-)/i;
const GSPLAT_RE = /\.(splat|ply|sog|ksplat)$/i;

/**
 * 彻底清理遗留多余场景、高斯泼溅实例化场景与旧缓存，
 * 确保客户端与已连接服务端仅保留纯净 GLB 版的「医院 · 院区冷热源总览」与「风冷热泵冷热机柜组」。
 */
export async function pruneLegacyLocalScenes(): Promise<void> {
  if (typeof window === "undefined" || import.meta.env?.MODE === "test") return;
  try {
    const firstV4Purge = window.localStorage.getItem(PRUNED_STORAGE_KEY) !== "1";

    const allAssets = await db.assets.toArray();
    for (const asset of allAssets) {
      const metaName = typeof asset.metadata?.fileName === "string" ? asset.metadata.fileName : "";
      if (asset.type === "gsplat" || GSPLAT_RE.test(asset.url || "") || GSPLAT_RE.test(metaName)) {
        await db.assets.delete(asset.id);
      }
    }

    const allScenes = await db.scenes.toArray();
    for (const row of allScenes) {
      const tid = row.platform?.topologyId ?? "";
      const glbName = row.platform?.glb?.fileName ?? "";
      const glbUrl = row.platform?.glb?.url ?? "";
      const isGsplatScene =
        GSPLAT_RE.test(glbName) ||
        GSPLAT_RE.test(glbUrl) ||
        /高斯|泼溅|gsplat|3dgs/i.test(`${row.scene.name} ${row.scene.description ?? ""}`);
      const isObsoleteBaseline =
        LEGACY_TOPOLOGY_RE.test(tid) ||
        row.scene.id.startsWith("local-scene-inst-") ||
        (row.rootAssetId?.startsWith("baseline-asset-") &&
          row.rootAssetId !== BASELINE_GLB_SX5H_ASSET_ID &&
          row.rootAssetId !== BASELINE_GLB_ASSET_ID);
      /*
       * ⛔ 删掉了原来的 `isNonKeptOnMigration`（= 首次迁移时把本地草稿里
       * 「id 不在 KEPT_INSTANCE_IDS 中」的全部删掉）。理由同上：
       * 白名单是 `inst-sx5h-campus` 这类语义 id，而平台场景的 id 是 UUID，
       * 按它删等于「除两个不存在的 id，其余全清」——
       * 实测会把天骄/医院场景的本地草稿一并干掉，用户看到的是空列表。
       *
       * 现在只删两类真正确定的脏数据：
       *   • 高斯泼溅（gsplat）——业务已转向 GLB，不再用；
       *   • `isObsoleteBaseline` 里那几种旧前缀 / 旧 baseline 资产引用。
       * 这两类都是「旧版本遗留」，不是用户或迁移产生的新数据。
       */
      if (isGsplatScene || isObsoleteBaseline) {
        await db.scenes.delete(row.scene.id);
      }
    }

    if (firstV4Purge) {
      const keysToRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const k = window.localStorage.key(i);
        if (!k) continue;
        /*
         * 只清两个**确定过期的旧标记**。
         *
         * 原来这里还有一条：`idt-scene-widgets:` / `idt-scene-jumps:` 里
         * 不包含 `KEPT_INSTANCE_IDS` 的也删 —— 同样是按语义 id 白名单误杀
         * （平台场景 id 是 UUID），会把用户已摆好的微件/跳转草稿一并清掉。已移除。
         */
        if (
          k.startsWith("idt-3d-ngx-focused-2scenes-v2:") ||
          k.startsWith("idt-3d-ngx-seeded-baseline:")
        ) {
          keysToRemove.push(k);
        }
      }
      for (const k of keysToRemove) {
        window.localStorage.removeItem(k);
      }
      window.localStorage.setItem(PRUNED_STORAGE_KEY, "1");
    }

    const client = getConnectedGuardClient();
    if (client && window.localStorage.getItem(REMOTE_PURGED_STORAGE_KEY) !== "1") {
      window.localStorage.setItem(REMOTE_PURGED_STORAGE_KEY, "1");
      /*
       * ⛔ 这里原本有一段**破坏性**的远端清理，已于 2026-12-04 移除。
       *
       * 原实现（保留描述以便日后辨认，不要恢复）：
       *   const listed = await getTopologyApi().listAll({ sceneInstance: true });
       *   for (const item of listed.items)
       *     if (!KEPT_INSTANCE_IDS.has(item.id)) await getTopologyApi().delete(item.id);
       *   // 模板同理，只留 KEPT_TEMPLATE_IDS 两个
       *
       * 它干了什么：首次连上平台（localStorage 没标记）时，把**全租户**
       * 所有 `sceneInstance` 场景和模板里、id 不在那两个硬编码白名单中的
       * 全部删掉。`listAll` 还没带 customerId。
       *
       * 为什么必须移除：
       *   ① 它把「本地草稿迁移清理」错扩到了云端数据，是破坏性的；
       *   ② 白名单是 `inst-sx5h-campus` / `inst-sx5h-chiller` 这种**语义 id**，
       *      而平台上真实场景的 id 是 UUID —— 等于「除了两个不存在的 id，其余全删」；
       *   ③ 实测事故：刚为「天骄科技园区」「医院」建好的 3 个三维场景，
       *      打开一次前端后全部消失（POST 返回 200、3 秒内回查还在，随后被本段删除）。
       *
       * 现在的业务也不需要「只留两套纯净 GLB」了：多客户、多场景、2D 工艺图并存。
       * 标记保留不删，避免老的浏览器重跑旧逻辑；但不再做任何远端删除。
       */
    }
  } catch {
    // Ignore storage errors
  }
}

/**
 * 基线场景只负责提供模型和设备绑定。外围卡片由新版设计器套件管理，
 * 不再在播种阶段写入旧版微件布局。
 */

export async function ensureBaselineCustomerScenes(customerId: string): Promise<SceneDocument[]> {
  if (!customerId || typeof window === "undefined") return [];
  await pruneLegacyLocalScenes();
  /*
   * 连着平台时不再在本机造演示大屏（可用整改第三阶段）。
   * 真实项目没有大屏就该显示“新建”，而不是凭空冒出一套医院大屏；
   * 这些本机副本只在当前浏览器可见，换台电脑就没了，反而让人以为数据丢了。
   */
  if (getConnectedGuardClient()) return [];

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
  let siteId = "asset-park-001";
  let siteName = "医院";
  let hvacRootId = "asset-hvac-001";
  let hvacRootName = "风冷热泵冷热机柜组";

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
      assets.find((a) => /医院|园区|场站|总站|site/i.test(`${a.type || ""} ${a.label || ""} ${a.name || ""}`)) ?? assets[0];
    if (siteAsset) {
      const aid = typeof siteAsset.id === "string" ? siteAsset.id : siteAsset.id?.id;
      if (aid) siteId = aid;
      siteName = (siteAsset.label || siteAsset.name || siteName).trim();
    }
    const roomAsset = assets.find((a) => /热泵|机房|机柜|冷热/i.test(`${a.type || ""} ${a.label || ""} ${a.name || ""}`));
    if (roomAsset) {
      const rid = typeof roomAsset.id === "string" ? roomAsset.id : roomAsset.id?.id;
      if (rid) hvacRootId = rid;
      hvacRootName = (roomAsset.label || roomAsset.name || hvacRootName).trim();
    }
  }

  const [campusBuf, chillerBuf] = await Promise.all([
    readAssetBuffer(BASELINE_GLB_SX5H_ASSET_ID).catch(() => null),
    readAssetBuffer(BASELINE_GLB_ASSET_ID).catch(() => null),
  ]);
  const campusHmi = campusBuf ? parseHmiGlb(campusBuf) : null;
  const chillerHmi = chillerBuf ? parseHmiGlb(chillerBuf) : null;

  const campusBindings = autoBindHmiSchemaToDevices({ hmi: campusHmi, devices, siteAssetId: siteId });
  const chillerBindings = autoBindHmiSchemaToDevices({ hmi: chillerHmi, devices, siteAssetId: siteId });

  const now = new Date().toISOString();
  const campusName = `${siteName} · 院区冷热源总览`;
  const chillerName = `${siteName} · 风冷热泵冷热机柜组`;

  let campusDoc: SceneDocument = {
    schemaVersion: SCHEMA_VERSION,
    rootAssetId: BASELINE_GLB_SX5H_ASSET_ID,
    scene: {
      id: `local-${SX5H_CAMPUS_INSTANCE_ID}`,
      name: campusName,
      description: "全院区建筑群与室外空调供回水管网监控大屏（点击冷热源机房可科技感转场下钻至冷热机柜组）。",
      createdAt: now,
      updatedAt: now,
      publishedAt: now,
      publishedVersion: 1,
    },
    settings: {
      background: "#071324",
      environment: null,
      gridEnabled: false,
      snapEnabled: false,
      snapSize: 0.1,
      coordinateSpace: "world",
      stylePack: "campus-daynight-v1@1.0.0",
      /*
       * 默认相机视角（2026-12-04）。
       *
       * <p>值来自 3d-api 的 `scene3d.scenes[scene-sx5h-campus].camera`，
       * 迁成 3d-ngx 的 look-at 形式。运行时的优先级见
       * `RuntimeShell` 的相机恢复注释：用户导航记录 > 这里的默认值 > 自动取景。
       *
       * <p>⛔ 只给**新环境首次播种**用；已有场景不会被它覆盖（见下方 bulkPut
       * 前的 `preserveUserCameraView`）。
       */
      cameraView: { position: [0, 28, 52], target: [0, 1, 0], fov: 45 },
    },
    entities: campusHmi
      ? uniqueEntitiesFromParsed(campusHmi).map((item) => ({
          id: item.node,
          name: item.name,
          nodeName: item.node,
          assetId: BASELINE_GLB_SX5H_ASSET_ID,
          transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
          visible: true,
        }))
      : [],
    bindings: campusBindings,
    platform: {
      customerId,
      siteId,
      siteName,
      topologyId: SX5H_CAMPUS_INSTANCE_ID,
      topologyName: campusName,
      viewType: "area",
      roots: [siteId],
      rootNames: [siteName],
      packId: "campus-daynight-v1",
      packVersion: "1.0.0",
      stylePack: "campus-daynight-v1@1.0.0",
      sceneInstance: true,
      publishState: "published",
      glb: {
        objectKey: `topology/${customerId}/${SX5H_CAMPUS_INSTANCE_ID}/shanxi_5th_hospital.glb`,
        fileName: "shanxi_5th_hospital.glb",
        url: "/models/shanxi_5th_hospital.glb",
      },
    },
  };
  if (campusHmi) campusDoc = attachHmiSnapshot(campusDoc, campusHmi);

  let chillerDoc: SceneDocument = {
    schemaVersion: SCHEMA_VERSION,
    rootAssetId: BASELINE_GLB_ASSET_ID,
    scene: {
      id: `local-${SX5H_CHILLER_INSTANCE_ID}`,
      name: chillerName,
      description: "基于 hvac-3d-showcase 标准构建：含 1#~9# 双轴流风冷模块机(130kW)、立式管道离心泵(200m³/h)、供回水红蓝分色、管道三态与单体隔离。",
      createdAt: now,
      updatedAt: now,
      publishedAt: now,
      publishedVersion: 24,
    },
    settings: {
      background: "#0b1728",
      environment: null,
      gridEnabled: true,
      snapEnabled: false,
      snapSize: 0.1,
      coordinateSpace: "world",
      stylePack: "hvac-hud-v1@1.0.0",
      /* 来源与语义同 campus：3d-api 的 `scene-sx5h-chiller` 机位。 */
      cameraView: { position: [0, 12, 24], target: [0, 1.2, 0], fov: 45 },
    },
    entities: chillerHmi
      ? uniqueEntitiesFromParsed(chillerHmi).map((item) => ({
          id: item.node,
          name: item.name,
          nodeName: item.node,
          assetId: BASELINE_GLB_ASSET_ID,
          transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
          visible: true,
        }))
      : [],
    bindings: chillerBindings,
    platform: {
      customerId,
      siteId,
      siteName,
      topologyId: SX5H_CHILLER_INSTANCE_ID,
      topologyName: chillerName,
      viewType: "space",
      roots: [hvacRootId],
      rootNames: [hvacRootName],
      packId: "hvac-hud-v1",
      packVersion: "1.0.0",
      stylePack: "hvac-hud-v1@1.0.0",
      sceneInstance: true,
      publishState: "published",
      glb: {
        objectKey: `topology/${customerId}/${SX5H_CHILLER_INSTANCE_ID}/tianjiao.glb`,
        fileName: "tianjiao.glb",
        url: "/models/tianjiao.glb",
      },
    },
  };
  if (chillerHmi) chillerDoc = attachHmiSnapshot(chillerDoc, chillerHmi);

  /*
   * 保留用户已调好的机位（2026-12-04）。
   *
   * <p>`bulkPut` 按固定的 `scene.id` 覆盖。正常路径有 localStorage marker
   * 守着不会重跑，但 marker 一被清（换浏览器 / 换 profile / 隐私模式）
   * 而 IndexedDB 还在时就会重播 —— 那会把用户拖好的视角打回种子的默认值。
   * 视角是「他们的选择」，不该因为清了一次 localStorage 就丢。
   *
   * <p>只保留 `cameraView`：其余 settings（背景、网格、风格套装）仍以种子为准，
   * 那些是产品配置，不是用户偏好。
   */
  const previous = await db.scenes.bulkGet([campusDoc.scene.id, chillerDoc.scene.id]);
  const [prevCampus, prevChiller] = previous;
  if (prevCampus?.settings?.cameraView) {
    campusDoc = {
      ...campusDoc,
      settings: { ...campusDoc.settings, cameraView: prevCampus.settings.cameraView },
    };
  }
  if (prevChiller?.settings?.cameraView) {
    chillerDoc = {
      ...chillerDoc,
      settings: { ...chillerDoc.settings, cameraView: prevChiller.settings.cameraView },
    };
  }

  await db.scenes.bulkPut([campusDoc, chillerDoc]);

  // 新版外围布局由设计器中的 SceneKit 管理，基线播种不再生成旧微件。
  writeDefaultSceneDraft(customerId, SX5H_CAMPUS_INSTANCE_ID);

  writeSceneJumpDraft({
    customerId,
    fromTopologyId: SX5H_CAMPUS_INSTANCE_ID,
    links: [
      {
        objectId: "Bldg_HVAC_冷热源风冷热泵机房",
        targets: [{ topologyId: SX5H_CHILLER_INSTANCE_ID, label: chillerName }],
      },
      {
        objectId: "Bldg_HYD_板式换热与水力输配站",
        targets: [{ topologyId: SX5H_CHILLER_INSTANCE_ID, label: chillerName }],
      },
    ],
  });
  writeSceneJumpDraft({
    customerId,
    fromTopologyId: SX5H_CHILLER_INSTANCE_ID,
    links: [
      {
        objectId: "Portal_Campus_Overview",
        targets: [{ topologyId: SX5H_CAMPUS_INSTANCE_ID, label: campusName }],
      },
    ],
  });

  try {
    window.localStorage.setItem(markerKey, "1");
  } catch {
    // Ignore storage write errors
  }

  return [campusDoc, chillerDoc];
}
