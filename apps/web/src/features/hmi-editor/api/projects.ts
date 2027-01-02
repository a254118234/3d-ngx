/**
 * 2D 工艺组态工程的平台存储。
 *
 * <h3>为什么用「资产 + 服务端属性」而不是新加后端端点</h3>
 * guard-server 的 TB 内核已经提供完整的通用资产 API：
 *
 *   POST   /api/asset                                           建资产
 *   GET    /api/tenant/assets?pageSize=&page=                   列资产
 *   POST   /api/plugins/telemetry/ASSET/{id}/attributes/...     写属性
 *   GET    /api/plugins/telemetry/ASSET/{id}/values/attributes  读属性
 *   DELETE /api/asset/{id}                                      删资产
 *
 * 工程 JSON 是「一张图 = 一个资产」，天然契合。走这条路**不需要改 Java**，
 * 也不必为 2D 单开一套表 —— 而且权限、租户隔离、客户可见性全部继承平台既有规则。
 *
 * <h3>为什么工程 JSON 放 SERVER_SCOPE 属性而不是 additionalInfo</h3>
 * `additionalInfo` 会随资产列表**全量返回**（列表页会拖到几十 MB）。
 * 属性可以按需单读（`?keys=hmiProject`），列表只拿名字与元信息。
 *
 * <h3>大小上限</h3>
 * 实测一张 1400×820 的工艺图工程 JSON 约 21KB。平台的单属性上限是
 * 10MB（见 guard-server `EnergySceneMeta.MAX_ATTR_CHARS`），余量充足；
 * 但仍在这里显式挡一道，避免超大工程悄悄写坏。
 */

import {
  EMPTY_TB_HMI_BINDING_DOC,
  parseTbHmiBindingDocument,
  type TbHmiBindingDocument,
} from "@idt/data-adapter";
import { resolveSyncedSgueAssetByDataUrl } from "@idt/hmi-core/assets";
import { platformAuthedFetch } from "@/auth/platform-token-refresh";
import { assetUrl } from "@/config/asset-base";
import type { AuthHeadersConfig } from "@/core/vfsClient";

/** 工程资产类型。与 guard-server 里其它自研资产用同一种命名风格。 */
export const HMI_PROJECT_ASSET_TYPE = "hmi_project";

/** 存工程 JSON 的属性键（SERVER_SCOPE）。 */
const PROJECT_ATTR = "hmiProject";

/** 存 ThingsBoard 标准 EntityAlias + ScadaSymbolBinding 的属性键（SERVER_SCOPE，零侵入工程 JSON）。 */
const BINDINGS_ATTR = "hmiBindings";

/** 单工程上限，与平台属性上限一致。 */
const MAX_PROJECT_BYTES = 10 * 1024 * 1024;

export interface HmiProjectSummary {
  id: string;
  /** 资产 label，即用户看到的图纸名。 */
  name: string;
  /** 资产 name（平台唯一名，可能带后缀）。 */
  technicalName: string;
  updatedTs: number | null;
  /** 画布尺寸，来自 additionalInfo，列表页不需要读工程本体。 */
  canvas?: { width: number; height: number } | null;
  description?: string | null;
  /**
   * 这张图绑定的场站与分组（来自 additionalInfo）。
   *
   * <p>绑定信息**不写进工程 JSON** —— 那份 JSON 的契约是「能被原工艺站打开」，
   * 加字段就破坏了。它跟着平台资产走。
   */
  binding?: {
    siteId: string;
    siteName: string;
    groupId: string;
    groupName: string;
    viewType: string;
  } | null;
  customerId?: string | null;
}

interface TbAsset {
  id: { id: string };
  name: string;
  type?: string;
  label?: string | null;
  createdTime?: number;
  customerId?: { entityType?: string; id?: string } | null;
  additionalInfo?: {
    canvas?: { width: number; height: number };
    description?: string;
    updatedTs?: number;
    customerId?: string;
    siteId?: string;
    siteName?: string;
    groupId?: string;
    groupName?: string;
    viewType?: string;
  } | null;
}

const TB_NULL_UUID_PREFIX = "13814000-";

function extractValidCustomerUuid(raw?: string | null): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith(TB_NULL_UUID_PREFIX)) return null;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(trimmed) ? trimmed : null;
}

function cleanAssetDisplayTitle(asset: Pick<TbAsset, "name" | "label">): string {
  const raw = (asset.label || asset.name || "").trim();
  return raw.replace(/__[a-z0-9]{5,}$/i, "") || "二维工艺组态";
}

interface TbAssetPage {
  data: TbAsset[];
  totalElements: number;
  hasNext: boolean;
}

function headers(auth: AuthHeadersConfig, json = false): Record<string, string> {
  const out: Record<string, string> = {
    "X-TB-Role": auth.role,
    "X-TB-Tenant-Id": auth.tenantId,
    "X-TB-Actor": auth.actor,
  };
  if (json) out["Content-Type"] = "application/json";
  let effToken = auth.token;
  if (!effToken) {
    try {
      const s = JSON.parse(sessionStorage.getItem("3dngx_session") || "{}");
      if (s?.token && s.token !== "local-seed-session" && s.token !== "local-preview-session") {
        effToken = s.token;
      }
    } catch { /* ignore */ }
  }
  if (effToken) out["X-Authorization"] = `Bearer ${effToken}`;
  if (auth.customerId) out["X-TB-Customer-Id"] = auth.customerId;
  return out;
}

async function call<T>(url: string, init: RequestInit, auth: AuthHeadersConfig): Promise<T> {
  const res = await platformAuthedFetch(
    url,
    { ...init, cache: "no-store" },
    auth,
    (effAuth) => headers(effAuth, init.body !== undefined),
  );
  const text = await res.text();
  if (!res.ok) {
    /* 不把平台原始报错直接抛给用户，但保留状态码便于定位。 */
    let detail = "";
    try {
      detail = (JSON.parse(text) as { message?: string }).message ?? "";
    } catch {
      /* 非 JSON 就不带细节 */
    }
    throw new Error(`平台返回 HTTP ${res.status}${detail ? `：${detail}` : ""}`);
  }
  return (text ? JSON.parse(text) : null) as T;
}


const HMI_LOCAL_STORE_KEY = "3dvisual.hmiScreens.v1";
const PENDING_2D_HANDOFF_TTL_MS = 15 * 60 * 1000;

export interface Pending2dHandoffRecord {
  id: string;
  title?: string | null;
  customerId?: string | null;
  canvas?: { width: number; height: number } | null;
  binding?: NonNullable<HmiProjectSummary["binding"]> | null;
  project?: unknown;
  bindingDocument?: unknown;
  hasImportedProject?: boolean;
  needsPlatformPersist?: boolean;
  createdAt?: number;
}

interface WindowWithPending2dHandoff extends Window {
  __NGX_PENDING_2D_HANDOFF?: Pending2dHandoffRecord | null;
}

function getHandoffWindows(): WindowWithPending2dHandoff[] {
  if (typeof window === "undefined") return [];
  const wins: WindowWithPending2dHandoff[] = [window as WindowWithPending2dHandoff];
  try {
    if (window.parent && window.parent !== window) {
      wins.unshift(window.parent as WindowWithPending2dHandoff);
    }
  } catch {
    /* ignore cross-origin parent */
  }
  return wins;
}

export function setPending2dHandoff(record: Pending2dHandoffRecord | null): void {
  for (const w of getHandoffWindows()) {
    try {
      w.__NGX_PENDING_2D_HANDOFF = record;
    } catch {
      /* ignore */
    }
  }
}

export function peekPending2dHandoff(assetId?: string | null): Pending2dHandoffRecord | null {
  if (!assetId) return null;
  const now = Date.now();
  for (const w of getHandoffWindows()) {
    try {
      const rec = w.__NGX_PENDING_2D_HANDOFF;
      if (!rec || rec.id !== assetId) continue;
      if (rec.createdAt && now - rec.createdAt > PENDING_2D_HANDOFF_TTL_MS) {
        w.__NGX_PENDING_2D_HANDOFF = null;
        continue;
      }
      return rec;
    } catch {
      /* ignore */
    }
  }
  return null;
}

export function markPending2dHandoffPersisted(
  assetId: string,
  compactedProject?: unknown,
): void {
  for (const w of getHandoffWindows()) {
    try {
      const rec = w.__NGX_PENDING_2D_HANDOFF;
      if (!rec || rec.id !== assetId) continue;
      w.__NGX_PENDING_2D_HANDOFF = {
        ...rec,
        needsPlatformPersist: false,
        ...(compactedProject !== undefined ? { project: compactedProject } : {}),
      };
    } catch {
      /* ignore */
    }
  }
}

interface LocalHmiScreenRecord {
  id: string;
  name: string;
  customerId?: string | null;
  description?: string;
  updatedTs: number;
  canvas: { width: number; height: number } | null;
  binding: NonNullable<HmiProjectSummary["binding"]> | null;
  project: unknown;
  bindingDocument: TbHmiBindingDocument;
}

function readLocalHmiStore(): Record<string, LocalHmiScreenRecord> {
  try {
    const raw = localStorage.getItem(HMI_LOCAL_STORE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, LocalHmiScreenRecord>) : {};
  } catch {
    return {};
  }
}

/**
 * 写本机镜像。返回 full=工程本体已存住；slim=配额不足只存了元信息；failed=什么都没存住。
 * 调用方必须据此判断“仅本机暂存”是否成立（可用整改 A5）。
 */
export type LocalHmiWriteResult = "full" | "slim" | "failed";

function writeLocalHmiStore(map: Record<string, LocalHmiScreenRecord>): LocalHmiWriteResult {
  try {
    localStorage.setItem(HMI_LOCAL_STORE_KEY, JSON.stringify(map));
    return "full";
  } catch {
    /* 超出 localStorage 配额时剥离大体积 project 本体，保住标题/customerId/绑定范围 */
    try {
      const slimMap: Record<string, LocalHmiScreenRecord> = {};
      for (const [k, rec] of Object.entries(map)) {
        slimMap[k] = { ...rec, project: null };
      }
      localStorage.setItem(HMI_LOCAL_STORE_KEY, JSON.stringify(slimMap));
      return "slim";
    } catch {
      return "failed";
    }
  }
}

export const HMI_LOCAL_SAVE_FAILED_MESSAGE =
  "平台保存失败，且本机浏览器存储空间不足，本次改动没有保存。请不要关闭页面，导出 JSON 备份后重试";

/** 列出本租户的全部工艺图工程（按更新时间倒序由平台保证）。 */
export async function listHmiProjects(auth: AuthHeadersConfig): Promise<HmiProjectSummary[]> {
  const out: HmiProjectSummary[] = [];
  const seen = new Set<string>();
  const localMap = readLocalHmiStore();
  for (const rec of Object.values(localMap)) {
    if (!rec?.id) continue;
    seen.add(rec.id);
    out.push({
      id: rec.id,
      name: rec.name,
      technicalName: rec.name,
      updatedTs: rec.updatedTs ?? Date.now(),
      canvas: rec.canvas ?? null,
      description: rec.description ?? null,
      binding: rec.binding ?? null,
      customerId: rec.customerId ?? null,
    });
  }
  try {
  const custEndpointUuid =
    auth.role === "CUSTOMER_USER" ? extractValidCustomerUuid(auth.customerId) : null;
  /* 平台分页最大 1000；服务端直传 type=hmi_project 精准过滤，同时保留客户端 type 兜底校验。 */
  for (let page = 0; page < 10; page += 1) {
    const listUrl = custEndpointUuid
      ? `/api/customer/${encodeURIComponent(custEndpointUuid)}/assets?pageSize=100&page=${page}&type=${HMI_PROJECT_ASSET_TYPE}`
      : auth.role === "CUSTOMER_USER"
        ? `/api/user/assets?pageSize=100&page=${page}&type=${HMI_PROJECT_ASSET_TYPE}`
        : `/api/tenant/assets?pageSize=100&page=${page}&type=${HMI_PROJECT_ASSET_TYPE}`;
    const res = await call<TbAssetPage>(
      listUrl,
      { method: "GET" },
      auth,
    );
    for (const asset of res.data) {
      if ((asset.type ?? (asset as unknown as { type?: string }).type) !== HMI_PROJECT_ASSET_TYPE) continue;
      if (seen.has(asset.id.id)) continue;
      seen.add(asset.id.id);
      const resolvedCustId =
        asset.additionalInfo?.customerId ||
        extractValidCustomerUuid(asset.customerId?.id) ||
        null;
      out.push({
        id: asset.id.id,
        name: cleanAssetDisplayTitle(asset),
        technicalName: asset.name,
        updatedTs: asset.additionalInfo?.updatedTs ?? asset.createdTime ?? null,
        canvas: asset.additionalInfo?.canvas ?? null,
        description: asset.additionalInfo?.description ?? null,
        customerId: resolvedCustId,
        binding: asset.additionalInfo?.siteId
          ? {
              siteId: asset.additionalInfo.siteId,
              siteName: asset.additionalInfo.siteName ?? "",
              groupId: asset.additionalInfo.groupId ?? "",
              groupName: asset.additionalInfo.groupName ?? "",
              viewType: asset.additionalInfo.viewType ?? "item",
            }
          : null,
      });
    }
    if (!res.hasNext) break;
  }
  } catch {
    /* 离线或仅本地模式时直接返回本地已导入的 2D 大屏列表 */
  }
  return out.sort((a, b) => (b.updatedTs ?? 0) - (a.updatedTs ?? 0));
}

/** 读一张图的工程 JSON。返回 `unknown` 由调用方的 `parseProject` 校验。 */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-/i;
export const TIANJIAO_BASELINE_2D_ID = "hmi-tianjiao-heatpump-2d";
export const SX5H_BASEMENT_2D_ID = "hmi-sx5h-basement-2d";
export const COOLING_WATER_2D_ID = "hmi-cooling-water-2d";
export const HVAC_LIGHT_2D_ID = "hmi-hvac-light-2d";

async function fetchSeedJsonSafe(relPath: string): Promise<unknown | null> {
  try {
    const res = await fetch(assetUrl(relPath), { cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as unknown;
  } catch {
    return null;
  }
}

export async function loadHmiProject(auth: AuthHeadersConfig, assetId: string): Promise<unknown> {
  const handoff = peekPending2dHandoff(assetId);
  if (handoff?.project && typeof handoff.project === "object") {
    return handoff.project;
  }
  const localHit = readLocalHmiStore()[assetId];
  if (!UUID_RE.test(assetId)) {
    if (localHit?.project) return localHit.project;
    if (assetId === TIANJIAO_BASELINE_2D_ID) {
      const seedProj = await fetchSeedJsonSafe("/seed/tianjiao-heatpump-2d.json");
      if (seedProj) return seedProj;
    }
    if (assetId === SX5H_BASEMENT_2D_ID) {
      const seedProj = await fetchSeedJsonSafe("/seed/sx5h-basement-2d.json");
      if (seedProj) return seedProj;
    }
    if (assetId === COOLING_WATER_2D_ID) {
      const seedProj = await fetchSeedJsonSafe("/seed/cooling-water-2d.json");
      if (seedProj) return seedProj;
    }
    if (assetId === HVAC_LIGHT_2D_ID) {
      const seedProj = await fetchSeedJsonSafe("/seed/hvac-light-2d.json");
      if (seedProj) return seedProj;
    }
    return { version: "1.0.0", canvas: { width: 1920, height: 1080, presetId: "1920x1080" }, devices: [], pipes: [], effects: [], texts: [], groups: [], layerOrder: [] };
  }
  try {
    const rows = await call<{ key: string; value: unknown }[]>(
      `/api/plugins/telemetry/ASSET/${assetId}/values/attributes/SERVER_SCOPE?keys=${PROJECT_ATTR}`,
      { method: "GET" },
      auth,
    );
    const found = rows.find((r) => r.key === PROJECT_ATTR);
    if (found && found.value !== undefined && found.value !== null) {
      if (typeof found.value === "string") {
        try { return JSON.parse(found.value); } catch { return found.value; }
      }
      return found.value;
    }
  } catch (err) {
    if (localHit?.project) return localHit.project;
    throw err;
  }
  if (localHit?.project) return localHit.project;
  return { version: "1.0.0", canvas: { width: 1920, height: 1080, presetId: "1920x1080" }, devices: [], pipes: [], effects: [], texts: [], groups: [], layerOrder: [] };
}

export interface LoadedHmiProjectMeta {
  title: string | null;
  customerId: string | null;
  binding: NonNullable<HmiProjectSummary["binding"]> | null;
}

/**
 * 读取图纸的平台资产元信息（标题、所属客户 ID 与场站/分组范围），确保换电脑/清缓存打开云端资产不丢标题与归属。
 */
export async function loadHmiProjectMeta(
  auth: AuthHeadersConfig,
  assetId: string,
): Promise<LoadedHmiProjectMeta> {
  const handoff = peekPending2dHandoff(assetId);
  if (!UUID_RE.test(assetId)) {
    const canonicalBaseline: LoadedHmiProjectMeta | null =
      assetId === TIANJIAO_BASELINE_2D_ID
        ? {
            title: "天骄科技园 · 风冷热泵冷热机柜组（二维组态）",
            customerId: "fd8adcb0-ef34-11f1-ab10-4ba0b32640cd",
            binding: {
              siteId: "ea4dfa00-ef35-11f1-ab10-4ba0b32640cd",
              siteName: "天骄科技园",
              groupId: "f0cedcf0-ef35-11f1-ab10-4ba0b32640cd",
              groupName: "风冷热泵冷热机柜组",
              viewType: "space",
            },
          }
        : assetId === SX5H_BASEMENT_2D_ID
          ? {
              title: "医院 · 10号楼地下冷热源机房（二维组态）",
              customerId: "customer-002",
              binding: {
                siteId: "f25be590-ef35-11f1-ab10-4ba0b32640cd",
                siteName: "医院",
                groupId: "f272f000-ef35-11f1-ab10-4ba0b32640cd",
                groupName: "10号楼地下冷热源机房",
                viewType: "space",
              },
            }
          : assetId === COOLING_WATER_2D_ID
            ? {
                title: "12号楼车间冷却水工艺系统（二维组态）",
                customerId: "fd8adcb0-ef34-11f1-ab10-4ba0b32640cd",
                binding: {
                  siteId: "ea4dfa00-ef35-11f1-ab10-4ba0b32640cd",
                  siteName: "天骄科技园",
                  groupId: "f0cedcf0-ef35-11f1-ab10-4ba0b32640cd",
                  groupName: "12号楼车间冷却水工艺系统",
                  viewType: "space",
                },
              }
            : assetId === HVAC_LIGHT_2D_ID
              ? {
                  title: "浅色暖通空调风柜工艺系统（二维组态）",
                  customerId: "fd8adcb0-ef34-11f1-ab10-4ba0b32640cd",
                  binding: {
                    siteId: "ea4dfa00-ef35-11f1-ab10-4ba0b32640cd",
                    siteName: "天骄科技园",
                    groupId: "f0cedcf0-ef35-11f1-ab10-4ba0b32640cd",
                    groupName: "浅色暖通空调风柜系统",
                    viewType: "space",
                  },
                }
              : null;

    const store = readLocalHmiStore();
    const rec = store[assetId];
    if (rec) {
      // 自愈旧版 localStorage 中残留的 asset-park-001 / asset-hvac-001 占位符，彻底清零 /api/relations HTTP 400
      if (
        canonicalBaseline?.binding &&
        (!rec.binding?.siteId ||
          !UUID_RE.test(rec.binding.siteId) ||
          (rec.binding.groupId && !UUID_RE.test(rec.binding.groupId)))
      ) {
        rec.binding = { ...canonicalBaseline.binding };
        if (!rec.customerId || !UUID_RE.test(rec.customerId)) {
          rec.customerId = canonicalBaseline.customerId ?? rec.customerId;
        }
        writeLocalHmiStore(store);
      }
      return {
        title: rec.name || handoff?.title || canonicalBaseline?.title || null,
        customerId: rec.customerId ?? handoff?.customerId ?? canonicalBaseline?.customerId ?? null,
        binding: rec.binding ?? handoff?.binding ?? canonicalBaseline?.binding ?? null,
      };
    }
    if (handoff) {
      return {
        title: handoff.title ?? canonicalBaseline?.title ?? null,
        customerId: handoff.customerId ?? canonicalBaseline?.customerId ?? null,
        binding: handoff.binding ?? canonicalBaseline?.binding ?? null,
      };
    }
    if (canonicalBaseline) return canonicalBaseline;
    return { title: null, customerId: null, binding: null };
  }
  try {
    const asset = await call<TbAsset>(`/api/asset/${assetId}`, { method: "GET" }, auth);
    const ai = asset.additionalInfo;
    const binding = ai?.siteId
      ? {
          siteId: ai.siteId,
          siteName: ai.siteName ?? "",
          groupId: ai.groupId ?? "",
          groupName: ai.groupName ?? "",
          viewType: ai.groupId ? (ai.viewType ?? "space") : (ai.viewType ?? "item"),
        }
      : handoff?.binding ?? null;
    const customerId =
      ai?.customerId || extractValidCustomerUuid(asset.customerId?.id) || handoff?.customerId || null;
    return {
      title: cleanAssetDisplayTitle(asset) || handoff?.title || null,
      customerId,
      binding,
    };
  } catch {
    const rec = readLocalHmiStore()[assetId];
    return {
      title: rec?.name ?? handoff?.title ?? null,
      customerId: rec?.customerId ?? handoff?.customerId ?? null,
      binding: rec?.binding ?? handoff?.binding ?? null,
    };
  }
}

/**
 * 只读一张图的绑定（不拉工程本体）。
 */
export async function loadHmiProjectBinding(
  auth: AuthHeadersConfig,
  assetId: string,
): Promise<NonNullable<HmiProjectSummary["binding"]> | null> {
  const meta = await loadHmiProjectMeta(auth, assetId);
  return meta.binding;
}

/** 读取图纸关联的 ThingsBoard 标准 EntityAlias + ScadaSymbolBinding 配置文档。 */
export async function loadHmiProjectBindingDocument(
  auth: AuthHeadersConfig,
  assetId: string,
): Promise<TbHmiBindingDocument> {
  const handoff = peekPending2dHandoff(assetId);
  if (handoff?.bindingDocument && typeof handoff.bindingDocument === "object") {
    return parseTbHmiBindingDocument(handoff.bindingDocument);
  }
  if (!UUID_RE.test(assetId)) {
    const localDoc = readLocalHmiStore()[assetId]?.bindingDocument;
    const isSeedScreen =
      assetId === TIANJIAO_BASELINE_2D_ID ||
      assetId === SX5H_BASEMENT_2D_ID ||
      assetId === COOLING_WATER_2D_ID ||
      assetId === HVAC_LIGHT_2D_ID;
    if (
      localDoc &&
      (!isSeedScreen || Object.keys(localDoc.symbolBindings ?? {}).length > 0)
    ) {
      return parseTbHmiBindingDocument(localDoc);
    }
    if (assetId === TIANJIAO_BASELINE_2D_ID) {
      const seedDoc = await fetchSeedJsonSafe("/seed/tianjiao-heatpump-2d-bindings.json");
      if (seedDoc) return parseTbHmiBindingDocument(seedDoc);
    }
    if (assetId === SX5H_BASEMENT_2D_ID) {
      const seedDoc = await fetchSeedJsonSafe("/seed/sx5h-basement-2d-bindings.json");
      if (seedDoc) return parseTbHmiBindingDocument(seedDoc);
    }
    if (assetId === COOLING_WATER_2D_ID) {
      const seedDoc = await fetchSeedJsonSafe("/seed/cooling-water-2d-bindings.json");
      if (seedDoc) return parseTbHmiBindingDocument(seedDoc);
    }
    if (assetId === HVAC_LIGHT_2D_ID) {
      const seedDoc = await fetchSeedJsonSafe("/seed/hvac-light-2d-bindings.json");
      if (seedDoc) return parseTbHmiBindingDocument(seedDoc);
    }
    return EMPTY_TB_HMI_BINDING_DOC;
  }
  try {
    const rows = await call<{ key: string; value: unknown }[]>(
      `/api/plugins/telemetry/ASSET/${assetId}/values/attributes/SERVER_SCOPE?keys=${BINDINGS_ATTR}`,
      { method: "GET" },
      auth,
    );
    const found = rows.find((r) => r.key === BINDINGS_ATTR);
    if (!found) {
      const localDoc = readLocalHmiStore()[assetId]?.bindingDocument;
      return localDoc ? parseTbHmiBindingDocument(localDoc) : EMPTY_TB_HMI_BINDING_DOC;
    }
    let raw = found.value;
    if (typeof raw === "string") {
      try {
        raw = JSON.parse(raw);
      } catch {
        raw = null;
      }
    }
    return parseTbHmiBindingDocument(raw);
  } catch {
    const localDoc = readLocalHmiStore()[assetId]?.bindingDocument;
    return localDoc ? parseTbHmiBindingDocument(localDoc) : EMPTY_TB_HMI_BINDING_DOC;
  }
}

export interface SaveHmiProjectInput {
  /** 已有资产 id；为空时新建。 */
  assetId?: string | null;
  customerId?: string | null;
  /** 用户可见的图纸名。 */
  name: string;
  description?: string;
  /** 序列化后的工程对象。 */
  project: unknown;
  canvas: { width: number; height: number };
  /** 这张图绑定的场站与分组。空串表示未绑定。 */
  binding?: {
    siteId: string;
    siteName: string;
    groupId: string;
    groupName: string;
    viewType: string;
  };
  /** ThingsBoard 标准图元绑定与实体别名池。 */
  bindingDocument?: TbHmiBindingDocument;
}

export interface SaveHmiProjectResult {
  id: string;
  /** true = 新建，false = 覆盖已有。 */
  created: boolean;
  /** true = 远端平台保存失败（如 401/500/断网），仅写入本机浏览器缓存，调用方不得清除 dirty 态。 */
  savedLocallyOnly?: boolean;
  /** 远端同步失败原因（仅 savedLocallyOnly=true 时返回）。 */
  syncError?: string;
}

async function downscaleBitmapDataUrlInBrowser(dataUrl: string, maxDim: number): Promise<string> {
  if (typeof document === "undefined" || typeof Image === "undefined") return dataUrl;
  if (!/^data:image\/(?:png|jpe?g|webp);base64,/i.test(dataUrl) || dataUrl.length < 32768) {
    return dataUrl;
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width || maxDim;
        const h = img.naturalHeight || img.height || maxDim;
        const ratio = Math.min(1, maxDim / Math.max(w, h, 1));
        const tw = Math.max(1, Math.round(w * ratio));
        const th = Math.max(1, Math.round(h * ratio));
        const canvas = document.createElement("canvas");
        canvas.width = tw;
        canvas.height = th;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, tw, th);
        const webp = canvas.toDataURL("image/webp", 0.84);
        resolve(webp.length < dataUrl.length ? webp : dataUrl);
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

/**
 * 当浏览器直接导入尚未离线跑 sync:2d-scene 的超大图纸（如 70MB+ 内嵌原图 JSON）并点击保存时：
 * 1) 优先按指纹对齐到已入库的 /sites/... 静态素材；
 * 2) 对尚未入库的全新内嵌位图按内容去重并转码为轻量 WebP，确保不触发平台 10MB 单属性限制。
 */
async function compactOversizedProjectPayload(rawProject: unknown): Promise<unknown> {
  if (!rawProject || typeof rawProject !== "object") return rawProject;
  const cloned = JSON.parse(JSON.stringify(rawProject)) as Record<string, unknown>;
  const bitmapTasks = new Map<string, Promise<string>>();

  const alignOrShrink = async (src: unknown, maxDim: number): Promise<unknown> => {
    if (typeof src !== "string" || !src.startsWith("data:image/")) return src;
    const synced = resolveSyncedSgueAssetByDataUrl(src);
    if (synced) return synced.src;
    const cacheKey = `${maxDim}:${src}`;
    let pending = bitmapTasks.get(cacheKey);
    if (!pending) {
      pending = downscaleBitmapDataUrlInBrowser(src, maxDim);
      bitmapTasks.set(cacheKey, pending);
    }
    return pending;
  };

  if (typeof cloned.backgroundSrc === "string") {
    cloned.backgroundSrc = await alignOrShrink(cloned.backgroundSrc, 1920);
  }
  if (cloned.canvas && typeof cloned.canvas === "object") {
    const c = cloned.canvas as Record<string, unknown>;
    if (typeof c.background === "string") {
      c.background = await alignOrShrink(c.background, 1920);
    }
  }
  for (const listKey of ["devices", "objects"] as const) {
    const arr = cloned[listKey];
    if (!Array.isArray(arr)) continue;
    for (const item of arr) {
      if (!item || typeof item !== "object") continue;
      const rec = item as Record<string, unknown>;
      const isBg = rec.role === "canvas-background" || Number(rec.width ?? 0) >= 1200;
      const maxDim = isBg ? 1920 : 640;
      if (typeof rec.src === "string") {
        rec.src = await alignOrShrink(rec.src, maxDim);
      }
      if (rec.ui && typeof rec.ui === "object") {
        const uiRec = rec.ui as Record<string, unknown>;
        if (typeof uiRec.src === "string") {
          uiRec.src = await alignOrShrink(uiRec.src, maxDim);
        }
      }
    }
  }
  return cloned;
}

const COMPACT_PROJECT_THRESHOLD_BYTES = Math.round(1.5 * 1024 * 1024);

/**
 * 保存工程。先写属性，再回填元信息（canvas / updatedTs）到 additionalInfo。
 */
export async function saveHmiProject(
  auth: AuthHeadersConfig,
  input: SaveHmiProjectInput,
): Promise<SaveHmiProjectResult> {
  let projectToSave: unknown = input.project ?? {};
  let payload = JSON.stringify(projectToSave);
  let bytes = new TextEncoder().encode(payload).length;
  if (bytes > COMPACT_PROJECT_THRESHOLD_BYTES) {
    projectToSave = await compactOversizedProjectPayload(projectToSave);
    payload = JSON.stringify(projectToSave);
    bytes = new TextEncoder().encode(payload).length;
  }
  if (bytes > MAX_PROJECT_BYTES) {
    throw new Error(`工程太大（${(bytes / 1024 / 1024).toFixed(1)} MB），平台单属性上限 10 MB；请先执行 pnpm sync:2d-scene 落盘静态素材`);
  }

  let assetId = input.assetId ?? "";
  let created = false;
  const localMap = readLocalHmiStore();
  const saveLocalCopy = (finalId: string) => {
    const prev = localMap[finalId];
    localMap[finalId] = {
      id: finalId,
      name: input.name,
      customerId: input.customerId ?? prev?.customerId ?? auth.customerId ?? null,
      description: input.description ?? prev?.description ?? "",
      updatedTs: Date.now(),
      canvas: input.canvas,
      binding: input.binding ?? prev?.binding ?? null,
      project: projectToSave,
      bindingDocument: input.bindingDocument ?? prev?.bindingDocument ?? EMPTY_TB_HMI_BINDING_DOC,
    };
    const written = writeLocalHmiStore(localMap);
    markPending2dHandoffPersisted(finalId, projectToSave);
    if (input.assetId && input.assetId !== finalId) {
      markPending2dHandoffPersisted(input.assetId, projectToSave);
    }
    // Sync title/updated_time in unified 3dvisual.savedConfigs.v1 if registered as a customer screen!
    try {
      const savedCfgs = JSON.parse(localStorage.getItem("3dvisual.savedConfigs.v1") || "{}");
      if (savedCfgs[finalId]) {
        savedCfgs[finalId].title = input.name;
        savedCfgs[finalId].updated_time = Date.now();
        localStorage.setItem("3dvisual.savedConfigs.v1", JSON.stringify(savedCfgs));
      }
    } catch { /* ignore */ }
    return written;
  };

  const originalLocalId = assetId && !UUID_RE.test(assetId) ? assetId : "";
  const validCustomerUuid =
    extractValidCustomerUuid(input.customerId) ??
    extractValidCustomerUuid(auth.customerId);
  try {
  if (!assetId || originalLocalId) {
    const uniqueTechName = `${input.name}__${Date.now().toString(36)}`;
    const asset = await call<TbAsset>(
      "/api/asset",
      {
        method: "POST",
        body: JSON.stringify({
          name: uniqueTechName,
          label: input.name,
          type: HMI_PROJECT_ASSET_TYPE,
          ...(validCustomerUuid
            ? { customerId: { entityType: "CUSTOMER", id: validCustomerUuid } }
            : {}),
        }),
      },
      auth,
    );
    assetId = asset.id.id;
    created = true;
  }

  /* ① 工程本体 + ThingsBoard 标准绑定文档同批写入 SERVER_SCOPE */
  await call<unknown>(
    `/api/plugins/telemetry/ASSET/${assetId}/attributes/SERVER_SCOPE`,
    {
      method: "POST",
      body: JSON.stringify({
        [PROJECT_ATTR]: projectToSave,
        ...(input.bindingDocument ? { [BINDINGS_ATTR]: input.bindingDocument } : {}),
      }),
    },
    auth,
  );

  /*
   * ② 元信息（画布尺寸 / 说明 / 更新时间）与客户归属（确保客户账号运行态有权限读取该 2D 大屏）。
   *
   * ⚠ 平台的 `POST /api/asset` 是**全量覆盖**，不是 patch：
   * 只带 id+name+additionalInfo 会把 tenantId / assetProfileId / version
   * 一起清掉（实测会让资产从列表里消失）。所以必须先 GET 完整对象再合并。
   */
  try {
    const current = await call<TbAsset>(`/api/asset/${assetId}`, { method: "GET" }, auth);
    await call<TbAsset>(
      "/api/asset",
      {
        method: "POST",
        body: JSON.stringify({
          ...current,
          label: input.name,
          ...(validCustomerUuid
            ? { customerId: { entityType: "CUSTOMER", id: validCustomerUuid } }
            : {}),
          additionalInfo: {
            ...(current.additionalInfo ?? {}),
            ...(input.customerId ? { customerId: input.customerId } : {}),
            canvas: input.canvas,
            description: input.description ?? current.additionalInfo?.description ?? "",
            updatedTs: Date.now(),
            /* 绑定信息：图纸画的是哪个场站/分组下的设备 */
            ...(input.binding
              ? {
                  siteId: input.binding.siteId,
                  siteName: input.binding.siteName,
                  groupId: input.binding.groupId,
                  groupName: input.binding.groupName,
                  viewType: input.binding.viewType,
                }
              : {}),
          },
        }),
      },
      auth,
    );
  } catch {
    /* 见上：不影响「工程已保存」这个结论 */
  }

  if (originalLocalId && originalLocalId !== assetId && localMap[originalLocalId]) {
    delete localMap[originalLocalId];
  }
  saveLocalCopy(assetId);
  return { id: assetId, created };
  } catch (err) {
    const fallbackId = assetId || `hmi-${Date.now().toString(36)}`;
    const wasNew = !localMap[fallbackId];
    const written = saveLocalCopy(fallbackId);
    if (written !== "full") {
      // 平台没存上、本机也没存住工程本体：不能再提示“已暂存本机”。
      const reason = err instanceof Error ? err.message : String(err);
      throw new Error(`${HMI_LOCAL_SAVE_FAILED_MESSAGE}（${reason}）`);
    }
    return {
      id: fallbackId,
      created: wasNew,
      savedLocallyOnly: true,
      syncError: err instanceof Error ? err.message : String(err),
    };
  }
}

/** 删除一张图（连同资产与属性一起）。 */
export async function deleteHmiProject(auth: AuthHeadersConfig, assetId: string): Promise<void> {
  const localMap = readLocalHmiStore();
  if (localMap[assetId]) {
    delete localMap[assetId];
    writeLocalHmiStore(localMap);
  }
  try {
    await call<unknown>(`/api/asset/${assetId}`, { method: "DELETE" }, auth);
  } catch {
    /* ignore if local-only */
  }
}
