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
  label?: string | null;
  createdTime?: number;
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
  const res = await fetch(url, {
    ...init,
    headers: { ...headers(auth, init.body !== undefined), ...(init.headers as Record<string, string>) },
    cache: "no-store",
  });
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

function writeLocalHmiStore(map: Record<string, LocalHmiScreenRecord>): void {
  try {
    localStorage.setItem(HMI_LOCAL_STORE_KEY, JSON.stringify(map));
  } catch {
    /* ignore quota errors */
  }
}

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
  /* 平台分页最大 1000；工艺图数量远小于此，但仍按 hasNext 循环以防万一。 */
  for (let page = 0; page < 10; page += 1) {
    const res = await call<TbAssetPage>(
      `/api/tenant/assets?pageSize=100&page=${page}`,
      { method: "GET" },
      auth,
    );
    for (const asset of res.data) {
      /* ★ 平台没有按 type 过滤的参数，只能客户端筛 —— 但不能因此假定
         「拿到的都是工艺图」，否则会把别的资产画进列表。 */
      if ((asset as unknown as { type?: string }).type !== HMI_PROJECT_ASSET_TYPE) continue;
      if (seen.has(asset.id.id)) continue;
      seen.add(asset.id.id);
      out.push({
        id: asset.id.id,
        name: asset.label || asset.name,
        technicalName: asset.name,
        updatedTs: asset.additionalInfo?.updatedTs ?? asset.createdTime ?? null,
        canvas: asset.additionalInfo?.canvas ?? null,
        description: asset.additionalInfo?.description ?? null,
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

async function fetchSeedJsonSafe(relPath: string): Promise<unknown | null> {
  try {
    const base = (import.meta.env.BASE_URL || "/").replace(/\/+$/, "");
    const res = await fetch(`${base}${relPath}`, { cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as unknown;
  } catch {
    return null;
  }
}

export async function loadHmiProject(auth: AuthHeadersConfig, assetId: string): Promise<unknown> {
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

/**
 * 只读一张图的绑定（不拉工程本体）。
 */
export async function loadHmiProjectBinding(
  auth: AuthHeadersConfig,
  assetId: string,
): Promise<NonNullable<HmiProjectSummary["binding"]> | null> {
  if (!UUID_RE.test(assetId)) {
    const hit = readLocalHmiStore()[assetId]?.binding ?? null;
    if (hit) return hit;
    if (assetId === TIANJIAO_BASELINE_2D_ID) {
      return {
        siteId: "asset-park-001",
        siteName: "天骄科技园",
        groupId: "asset-hvac-001",
        groupName: "风冷热泵冷热机柜组",
        viewType: "space",
      };
    }
    if (assetId === SX5H_BASEMENT_2D_ID) {
      return {
        siteId: "f25be590-ef35-11f1-ab10-4ba0b32640cd",
        siteName: "山西省第五人民医院",
        groupId: "f272f000-ef35-11f1-ab10-4ba0b32640cd",
        groupName: "10号楼地下冷热源机房",
        viewType: "space",
      };
    }
    return null;
  }
  try {
    const asset = await call<TbAsset>(`/api/asset/${assetId}`, { method: "GET" }, auth);
    const ai = asset.additionalInfo;
    if (!ai?.siteId) return null;
    return {
      siteId: ai.siteId,
      siteName: ai.siteName ?? "",
      groupId: ai.groupId ?? "",
      groupName: ai.groupName ?? "",
      viewType: ai.groupId ? (ai.viewType ?? "space") : (ai.viewType ?? "item"),
    };
  } catch {
    return readLocalHmiStore()[assetId]?.binding ?? null;
  }
}

/** 读取图纸关联的 ThingsBoard 标准 EntityAlias + ScadaSymbolBinding 配置文档。 */
export async function loadHmiProjectBindingDocument(
  auth: AuthHeadersConfig,
  assetId: string,
): Promise<TbHmiBindingDocument> {
  if (!UUID_RE.test(assetId)) {
    const localDoc = readLocalHmiStore()[assetId]?.bindingDocument;
    if (localDoc) return parseTbHmiBindingDocument(localDoc);
    if (assetId === TIANJIAO_BASELINE_2D_ID) {
      const seedDoc = await fetchSeedJsonSafe("/seed/tianjiao-heatpump-2d-bindings.json");
      if (seedDoc) return parseTbHmiBindingDocument(seedDoc);
    }
    if (assetId === SX5H_BASEMENT_2D_ID) {
      const seedDoc = await fetchSeedJsonSafe("/seed/sx5h-basement-2d-bindings.json");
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
}

/**
 * 保存工程。先写属性，再回填元信息（canvas / updatedTs）到 additionalInfo。
 */
export async function saveHmiProject(
  auth: AuthHeadersConfig,
  input: SaveHmiProjectInput,
): Promise<SaveHmiProjectResult> {
  const payload = JSON.stringify(input.project ?? {});
  const bytes = new TextEncoder().encode(payload).length;
  if (bytes > MAX_PROJECT_BYTES) {
    throw new Error(`工程太大（${(bytes / 1024 / 1024).toFixed(1)} MB），平台单属性上限 10 MB`);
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
      project: input.project,
      bindingDocument: input.bindingDocument ?? prev?.bindingDocument ?? EMPTY_TB_HMI_BINDING_DOC,
    };
    writeLocalHmiStore(localMap);
    // Sync title/updated_time in unified 3dvisual.savedConfigs.v1 if registered as a customer screen!
    try {
      const savedCfgs = JSON.parse(localStorage.getItem("3dvisual.savedConfigs.v1") || "{}");
      if (savedCfgs[finalId]) {
        savedCfgs[finalId].title = input.name;
        savedCfgs[finalId].updated_time = Date.now();
        localStorage.setItem("3dvisual.savedConfigs.v1", JSON.stringify(savedCfgs));
      }
    } catch { /* ignore */ }
  };

  const originalLocalId = assetId && !UUID_RE.test(assetId) ? assetId : "";
  try {
  if (!assetId || originalLocalId) {
    const asset = await call<TbAsset>(
      "/api/asset",
      {
        method: "POST",
        body: JSON.stringify({
          name: input.name,
          label: input.name,
          type: HMI_PROJECT_ASSET_TYPE,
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
        [PROJECT_ATTR]: input.project,
        ...(input.bindingDocument ? { [BINDINGS_ATTR]: input.bindingDocument } : {}),
      }),
    },
    auth,
  );

  /*
   * ② 元信息（画布尺寸 / 说明 / 更新时间）。
   *
   * ⚠ 平台的 `POST /api/asset` 是**全量覆盖**，不是 patch：
   * 只带 id+name+additionalInfo 会把 tenantId / assetProfileId / version
   * 一起清掉（实测会让资产从列表里消失）。所以必须先 GET 完整对象再合并。
   *
   * 这一步失败**不判为保存失败** —— 工程本体已经落库，用户重开就能看到内容；
   * 只是列表里少了更新时间而已。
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
  } catch {
    const fallbackId = assetId || `hmi-${Date.now().toString(36)}`;
    const wasNew = !localMap[fallbackId];
    saveLocalCopy(fallbackId);
    return { id: fallbackId, created: wasNew };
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
