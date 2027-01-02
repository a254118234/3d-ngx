import {
  filterCustomerSceneInstanceCards,
  filterTopologiesForCustomer,
  getConnectedGuardClient,
  getTopologyApi,
  isSceneInstanceCard,
  isSceneStorageUnmounted,
  probeSceneStorage,
  sceneRowMark,
  sceneRootIssueOf,
  type SceneRootIssue,
  type SceneRowMark,
  type TopologyCard,
} from "@idt/data-adapter";
import type { SceneDocument } from "@idt/shared-types";
import { ensureBaselineCustomerScenes, pruneLegacyLocalScenes } from "./baseline-customer-scenes";
import { listLocalScenesForCustomer } from "./sceneService";

export interface CustomerSceneRow {
  topologyId: string;
  name: string;
  screenKind: "3d" | "2d";
  viewType?: string;
  siteName?: string;
  rootNames?: string[];
  packVersion?: string;
  hasLocalDraft: boolean;
  fromPlatform: boolean;
  publishState?: string;
  modelObjectKey?: string;
  modelFileName?: string;
  mark: SceneRowMark;
  rootIssue: SceneRootIssue;
}

const OBSOLETE_INSTANCE_RE = /^(scene-inst-|dash-inst-|dash-tpl-|baseline-tpl-|mirror-)/i;
const GSPLAT_FILE_RE = /\.(splat|ply|sog|ksplat)$/i;
// This scene was created only for the Tianjiao acceptance pass. Keep it out of
// the normal project workflow without deleting a platform record or hiding
// unrelated user drafts.
const ACCEPTANCE_DRAFT_RE = /拖拽复刻验收/i;

const TIANJIAO_FAKE_CAMPUS_ID = "7a46dc20-ef37-11f1-ab10-4ba0b32640cd";

function isObsoleteOrGsplatCard(card: Pick<TopologyCard, "id" | "name" | "siteName" | "glb">): boolean {
  const cardName = card.name || "";
  const combined = `${cardName} ${card.siteName ?? ""}`;
  const isTianjiaoFakeCampus =
    card.id === TIANJIAO_FAKE_CAMPUS_ID ||
    (/天骄/.test(combined) &&
      (/园区冷热源总览|园区总览/.test(cardName) || /shanxi_5th_hospital/i.test(card.glb?.fileName ?? "")));
  return (
    isTianjiaoFakeCampus ||
    ACCEPTANCE_DRAFT_RE.test(combined) ||
    OBSOLETE_INSTANCE_RE.test(card.id) ||
    GSPLAT_FILE_RE.test(card.glb?.fileName ?? "") ||
    GSPLAT_FILE_RE.test(card.glb?.url ?? "") ||
    /高斯|泼溅|3dgs|gsplat/i.test(cardName)
  );
}

export function mergeCustomerSceneRows(
  cards: TopologyCard[],
  local: SceneDocument[],
  customerId: string,
  storageAvailable: boolean,
): CustomerSceneRow[] {
  const mine = filterCustomerSceneInstanceCards(cards, customerId).filter((c) => !isObsoleteOrGsplatCard(c));
  const byId = new Map<string, CustomerSceneRow>();
  for (const card of mine) {
    byId.set(card.id, makeRow({
      topologyId: card.id,
      name: card.name,
      screenKind: "3d",
      viewType: card.viewType,
      siteName: card.siteName,
      rootNames: card.rootNames,
      packVersion: card.packVersion,
      hasLocalDraft: false,
      fromPlatform: true,
      publishState: card.publishState,
      modelObjectKey: card.glb?.objectKey,
      modelFileName: card.glb?.fileName,
      rootIssue: sceneRootIssueOf({ roots: card.roots }),
      storageAvailable,
    }));
  }
  for (const doc of local) {
    if (doc.platform?.customerId && doc.platform.customerId !== customerId) continue;
    const id = doc.platform?.topologyId;
    const combinedLocal = `${doc.scene.name || ""} ${doc.platform?.topologyName || ""} ${doc.platform?.siteName || ""}`;
    const isTianjiaoFakeCampusLocal =
      id === TIANJIAO_FAKE_CAMPUS_ID ||
      (/天骄/.test(combinedLocal) &&
        (/园区冷热源总览|园区总览/.test(`${doc.scene.name || ""} ${doc.platform?.topologyName || ""}`) ||
          /shanxi_5th_hospital/i.test(doc.platform?.glb?.fileName ?? "")));
    if (
      !id ||
      isTianjiaoFakeCampusLocal ||
      ACCEPTANCE_DRAFT_RE.test(combinedLocal) ||
      OBSOLETE_INSTANCE_RE.test(id) ||
      GSPLAT_FILE_RE.test(doc.platform?.glb?.fileName ?? "") ||
      GSPLAT_FILE_RE.test(doc.platform?.glb?.url ?? "") ||
      /高斯|泼溅|3dgs|gsplat/i.test(doc.scene.name || "")
    ) {
      continue;
    }
    const prev = byId.get(id);
    byId.set(id, makeRow({
      topologyId: id,
      name: prev?.name || doc.platform?.topologyName || doc.scene.name,
      screenKind: prev?.screenKind || "3d",
      viewType: prev?.viewType || doc.platform?.viewType,
      siteName: prev?.siteName || doc.platform?.siteName,
      rootNames: prev?.rootNames || doc.platform?.rootNames,
      packVersion: prev?.packVersion || doc.platform?.packVersion,
      hasLocalDraft: true,
      fromPlatform: Boolean(prev?.fromPlatform),
      publishState: prev?.publishState || doc.platform?.publishState,
      modelObjectKey: prev?.modelObjectKey || doc.platform?.glb?.objectKey,
      modelFileName: prev?.modelFileName || doc.platform?.glb?.fileName,
      rootIssue: prev ? prev.rootIssue : sceneRootIssueOf({ roots: doc.platform?.roots }),
      storageAvailable,
    }));
  }
  return [...byId.values()];
}

function makeRow(input: Omit<CustomerSceneRow, "mark"> & { storageAvailable: boolean }): CustomerSceneRow {
  const { storageAvailable, ...row } = input;
  return {
    ...row,
    mark: sceneRowMark({
      storageAvailable,
      fromPlatform: row.fromPlatform,
      hasLocalDraft: row.hasLocalDraft,
      publishState: row.publishState,
    }),
  };
}

export interface CustomerSceneListStats {
  customerTotal: number;
  sceneTotal: number;
  twoDTotal: number;
  otherSceneTotal: number;
}

export interface CustomerSceneListResult {
  rows: CustomerSceneRow[];
  sourceError?: string;
  stats: CustomerSceneListStats;
}

export function customerCardHints(input: { count: number; defaultName?: string }): { defaultHint: string; countHint: string } {
  const name = input.defaultName?.trim();
  return {
    defaultHint: name ? `默认场景：${name}` : "还没有指定默认场景",
    countHint: `${input.count} 个可管理的三维场景`,
  };
}

export function defaultSceneBanner(input: { defaultId?: string; defaultName?: string }): string {
  if (!input.defaultId) return "还没有指定默认场景";
  const name = input.defaultName?.trim();
  return name ? `默认场景：${name}` : "还没有指定默认场景";
}

export function emptySceneListMessage(result: Pick<CustomerSceneListResult, "rows" | "sourceError" | "stats">): string | null {
  if (result.rows.length) return null;
  if (result.sourceError) {
    return "暂时无法读取平台上的场景列表（接口不可用或超时）。本地草稿若存在仍会列出，并标明未落库 / 本地草稿。";
  }
  if (result.stats.twoDTotal > 0) {
    return "该项目下有设备图，但它们是普通二维图，没有出现在这里。这里只列出三维场景。";
  }
  if (result.stats.otherSceneTotal > 0) {
    return "平台上能看到三维场景，但没有挂靠到这个项目。";
  }
  return "该项目还没有可管理的三维场景，可以新建一个。";
}

export async function listCustomerScenes(customerId: string): Promise<CustomerSceneListResult> {
  await pruneLegacyLocalScenes();
  let items: TopologyCard[] = [];
  let sourceError: string | undefined;
  let storageAvailable = false;
  const client = getConnectedGuardClient();
  let twoDItems: TopologyCard[] = [];
  try {
    const listed = await getTopologyApi().listAll({ customerId, sceneInstance: true });
    items = listed.items;
  } catch (error) {
    if (isSceneStorageUnmounted(error)) {
      items = [];
      sourceError = undefined;
    } else {
      items = [];
      sourceError = error instanceof Error && error.message ? error.message : "暂时无法读取平台上的场景列表";
    }
  }
  if (!sourceError) {
    try {
      const graphs = await getTopologyApi().listAll({ customerId, sceneInstance: false });
      twoDItems = graphs.items;
    } catch {
      twoDItems = [];
    }
  }
  try {
    storageAvailable = await probeSceneStorage(client, customerId);
  } catch {
    storageAvailable = false;
  }
  const forCustomer = filterTopologiesForCustomer(items, customerId).filter((c) => !isObsoleteOrGsplatCard(c));
  const sceneCards = forCustomer.filter(isSceneInstanceCard);
  const twoDForCustomer = filterTopologiesForCustomer(twoDItems, customerId).filter((item) => !isSceneInstanceCard(item));
  const stats: CustomerSceneListStats = {
    customerTotal: forCustomer.length + twoDForCustomer.length,
    sceneTotal: sceneCards.length,
    twoDTotal: twoDForCustomer.length,
    otherSceneTotal: items.filter((item) => item.customerId && item.customerId !== customerId && isSceneInstanceCard(item)).length,
  };
  let local = await listLocalScenesForCustomer(customerId);
  if (sceneCards.length === 0 && local.length === 0 && typeof window !== "undefined" && import.meta.env?.MODE !== "test") {
    const seeded = await ensureBaselineCustomerScenes(customerId);
    if (seeded.length > 0) {
      local = await listLocalScenesForCustomer(customerId);
    }
  }
  const rows = mergeCustomerSceneRows(items, local, customerId, storageAvailable);
  const twoDRows = twoDForCustomer.map((card) => makeRow({
    topologyId: card.id,
    name: card.name,
    screenKind: "2d" as const,
    viewType: card.viewType,
    siteName: card.siteName,
    rootNames: card.rootNames,
    packVersion: card.packVersion,
    hasLocalDraft: false,
    fromPlatform: true,
    publishState: card.publishState,
    modelObjectKey: card.glb?.objectKey,
    modelFileName: card.glb?.fileName,
    rootIssue: sceneRootIssueOf({ roots: card.roots }),
    storageAvailable,
  }));
  const allRows = [...rows, ...twoDRows];
  return sourceError ? { rows: allRows, sourceError, stats } : { rows: allRows, stats };
}
