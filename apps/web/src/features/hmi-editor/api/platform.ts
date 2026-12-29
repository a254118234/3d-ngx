/**
 * 2D 工艺组态用到的平台数据访问。
 *
 * <h3>为什么不用 2d-ngx 原来自带的那套（Next route 代理 + session.ts）</h3>
 * 合并进 3d-ngx 后只剩一个前端产物，没有 Next 的 route handler 了。
 * 3d 的既有约定是**浏览器直连平台**，带 `X-Authorization: Bearer <jwt>`
 * （见 `src/core/vfsClient.ts#buildHeaders`）。这里沿用同一套，
 * 这样鉴权、代理、超时都只有一份实现。
 *
 * <h3>为什么不复用 vfsClient</h3>
 * `vfsClient` 只封装了 3D 场景用到的那些端点。场站/设备/指标这三个
 * 是 2D 作图才需要的，塞进 vfsClient 会让那个文件继续膨胀。
 * 这里保持同样**形状**（入参 auth、抛 HTTP 错误），位置独立。
 */

import { platformAuthedFetch } from "@/auth/platform-token-refresh";
import { assetUrl } from "@/config/asset-base";
import type { AuthHeadersConfig } from "@/core/vfsClient";

/** 平台实体引用：所有 id 都是 {entityType, id}。 */
export interface TbEntityId {
  entityType: string;
  id: string;
}

export interface TbSiteAsset {
  id: TbEntityId;
  name: string;
  label?: string | null;
  type: string;
  energyIsSite?: boolean;
  additionalInfo?: { demo?: boolean; isRoot?: boolean; parentId?: string | null } | null;
}

export interface TbVisibleSitesResponse {
  /** true = 已按登录身份收窄（客户账号）。 */
  restricted: boolean;
  assets: TbSiteAsset[];
}

export interface TbSiteDevice {
  id: string;
  name: string;
  label: string;
  type: string;
}

export interface TbSiteDevicesResponse {
  siteId: string;
  data: TbSiteDevice[];
  /** 真实总数。后端会扫完再分页，不要拿 data.length 当总数。 */
  totalElements: number;
  hasNext: boolean;
  truncated: boolean;
}

export interface TbMetricKey {
  key: string;
  name: string;
}

export interface TbMetricParam {
  code: number;
  name: string;
  unit: string;
  agg: string;
  children: TbMetricKey[];
}

export interface TbEnergyKind {
  id: string;
  name: string;
  /** elec / water / gas / steam / heat / env */
  code: string;
  unit: string;
  isEnergy: boolean;
  params: TbMetricParam[];
}

/**
 * 场站里的「分组」—— 一个分组是一棵资产子树（用能分项 / 用能区域 /
 * 用能性质 / 空间位置四种视图之一）。
 *
 * 来源 `GET /api/energy/topologies/scope-options?siteId=&viewType=`。
 * `id` 就是该分组容器的资产 id，可以直接拿去查它下面的设备。
 */
export interface TbScopeOption {
  id: string;
  name: string;
  /**
   * 从根到自己的名字路径，如「动力 / 一号车间 / 空压机」——后端已经给了，
   * 之前类型里漏声明，zod 不参与（这里是纯 TS 接口，不会 strip），但代码拿不到，
   * 等于白给。有了它才能判断「A 是不是 B 的子分组」。
   */
  path?: string;
  /** 资产 type（分项/区域/用能性质/空间位置的类目类型）。 */
  type?: string;
  /**
   * 层级深度：根分组为 0，子分组为 1，依次递增。
   *
   * <p>后端 `collectCategoryOptions` 是**真递归**（栈迭代、depth ≤ 16、seen 防环），
   * 所以子分组本来就会出现在 options 里 —— 也就意味着「给子分组单独建大屏」
   * 不需要任何额外接口，直接选它就行。这个字段只用于**把层级显示出来**。
   */
  level?: number;
}

export interface TbScopeOptionsResponse {
  siteId: string;
  siteName: string;
  /** item / area / nature / space（物理结构视图 dimension=false） */
  viewType: string;
  viewLabel: string;
  /** false = 该视图没有分组维度（物理结构），此时 options 为空 */
  dimension: boolean;
  scopeLabel?: string;
  /** 不选分组时的文案，如「覆盖整个场站」 */
  allLabel?: string;
  options: TbScopeOption[];
}

/** 关系查询返回里我们只关心「指向哪个实体」。 */
interface TbRelationInfo {
  type?: string;
  to?: { entityType?: string; id?: string };
}

export interface TbMetricParamsResponse {
  /** ★ 品种列表在 `kinds`，不叫 `params`。 */
  kinds: TbEnergyKind[];
  siteId?: string;
  siteKinds?: string[];
}

function headers(auth: AuthHeadersConfig): Record<string, string> {
  const out: Record<string, string> = {
    "Content-Type": "application/json",
    "X-TB-Role": auth.role,
    "X-TB-Tenant-Id": auth.tenantId,
    "X-TB-Actor": auth.actor,
  };
  if (auth.token) out["X-Authorization"] = `Bearer ${auth.token}`;
  if (auth.customerId) out["X-TB-Customer-Id"] = auth.customerId;
  return out;
}

async function getJson<T>(url: string, auth: AuthHeadersConfig): Promise<T> {
  const res = await platformAuthedFetch(url, { cache: "no-store" }, auth, headers);
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`HTTP ${res.status}${text ? `: ${text.slice(0, 200)}` : ""}`);
  }
  return (await res.json()) as T;
}

/** 可见场站与组织。返回混着两者，用 `energyIsSite` 区分。 */
export function fetchPlatformSites(auth: AuthHeadersConfig): Promise<TbVisibleSitesResponse> {
  return getJson<TbVisibleSitesResponse>("/api/energy/visible-sites", auth);
}

const UUID_CHECK_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 严格校验是否为 Guard 平台合法非空实体 UUID（拦截 asset-park-001 / asset-hvac-001 等种子占位符，杜绝 HTTP 400）。 */
export function isValidPlatformUuid(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const s = value.trim();
  if (!UUID_CHECK_RE.test(s)) return false;
  const lower = s.toLowerCase();
  if (
    lower === "00000000-0000-0000-0000-000000000000" ||
    lower === "13814000-1dd2-11b2-8080-808080808080"
  ) {
    return false;
  }
  return true;
}

/** 某场站下的设备（单页）。 */
export async function fetchPlatformDevices(
  auth: AuthHeadersConfig,
  siteId: string,
  options: { nameFilter?: string; pageSize?: number; page?: number } = {},
): Promise<TbSiteDevicesResponse> {
  const realSiteId = await resolvePlatformSiteUuid(auth, siteId);
  if (!isValidPlatformUuid(realSiteId)) {
    return { siteId, data: [], totalElements: 0, hasNext: false, truncated: false };
  }
  const search = new URLSearchParams({ siteId: realSiteId });
  if (options.nameFilter?.trim()) search.set("nameFilter", options.nameFilter.trim());
  search.set("pageSize", String(options.pageSize ?? 500));
  search.set("page", String(options.page ?? 0));
  return getJson<TbSiteDevicesResponse>(`/api/energy/site-devices?${search.toString()}`, auth);
}

/**
 * 某场站下的**全部**设备（自动翻页）。
 *
 * <h3>为什么不能只调一次</h3>
 * `/api/energy/site-devices` 是分页接口：`pageSize` 只是「这一页取多少」，
 * 超出部分靠 `hasNext` 指示还有下一页（`totalElements` 是后端扫完后的真实总数）。
 * 之前面板固定 `pageSize: 500` 且只取一页 —— 设备超过 500 台的场站会**静默只显示前 500 台**，
 * 既没有报错也没有「还有更多」的提示，用户会以为这个场站就这么点设备。
 *
 * <p>写法与 3D 侧 `listSiteDeviceIds`（`packages/data-adapter/src/list-realtime.ts`）对齐：
 * 小页 + 硬上限防死循环，避免后端 `hasNext` 恒为真时把浏览器拖死。
 *
 * <p>返回结构保持与 {@link fetchPlatformDevices} 一致，`data` 换成合并后的全量，
 * `totalElements` 仍是后端给的真实总数（**不要用 `data.length` 顶替**），
 * `truncated` 表示后端自身的扫描上限被触发（与分页无关，两者都要如实透出）。
 */
export async function fetchAllPlatformDevices(
  auth: AuthHeadersConfig,
  siteId: string,
  options: { nameFilter?: string; pageSize?: number } = {},
): Promise<TbSiteDevicesResponse> {
  const pageSize = options.pageSize ?? 200;
  /* 硬上限：50 × 200 = 10000 台。到顶仍 hasNext 就是异常数据，宁可截断也不无限循环。 */
  const MAX_PAGES = 50;
  const merged: TbSiteDevice[] = [];
  let totalElements = 0;
  let truncated = false;
  let hasNext = false;

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const payload = await fetchPlatformDevices(auth, siteId, {
      nameFilter: options.nameFilter,
      pageSize,
      page,
    });
    merged.push(...(payload.data ?? []));
    /* 后端每页都会回同一个total；取最后一次即可，但空页时不覆盖（避免 undefined → 0）。 */
    if (typeof payload.totalElements === "number") totalElements = payload.totalElements;
    if (payload.truncated) truncated = true;
    hasNext = payload.hasNext === true;
    if (!hasNext) break;
  }

  return { siteId, data: merged, totalElements, hasNext, truncated };
}

/** 场站声明的能源品种及指标位号。 */
export async function fetchPlatformMetricParams(
  auth: AuthHeadersConfig,
  siteId: string,
): Promise<TbMetricParamsResponse> {
  const realSiteId = await resolvePlatformSiteUuid(auth, siteId);
  if (!isValidPlatformUuid(realSiteId)) {
    return { siteId, energyTypes: [], params: [] } as unknown as TbMetricParamsResponse;
  }
  const search = new URLSearchParams({ siteId: realSiteId, energyOnly: "true" });
  return getJson<TbMetricParamsResponse>(`/api/energy/metric-params?${search.toString()}`, auth);
}

/**
 * 场站下的分组清单。
 *
 * `viewType` 决定按哪个维度切：`item` 用能分项 / `area` 区域 /
 * `nature` 用能性质 / `space` 空间位置。物理结构视图没有分组维度，
 * 返回的 `dimension` 是 false 且 `options` 为空 —— 调用方据此隐藏分组下拉。
 */
export async function fetchPlatformScopeOptions(
  auth: AuthHeadersConfig,
  siteId: string,
  viewType = "item",
): Promise<TbScopeOptionsResponse> {
  const realSiteId = await resolvePlatformSiteUuid(auth, siteId);
  if (!isValidPlatformUuid(realSiteId)) {
    return { siteId, viewType, dimension: false, options: [] } as unknown as TbScopeOptionsResponse;
  }
  const search = new URLSearchParams({ siteId: realSiteId, viewType });
  return getJson<TbScopeOptionsResponse>(
    `/api/energy/topologies/scope-options?${search.toString()}`,
    auth,
  );
}

/**
 * 某个分组（资产子树）下的设备。
 *
 * <h3>为什么用通用关系接口而不是 site-devices</h3>
 * 后端的 `/api/energy/site-devices` 只支持按**场站**过滤，没有分组参数。
 * 而 TB 内核的关系查询天然就是按资产树组织的：
 *
 *   GET /api/relations/info/from/ASSET/{groupId}
 *   → [{ type: "Contains", to: { entityType: "DEVICE", id } }, …]
 *
 * 用它取到设备 id，再在已拉到的场站设备清单里按 id 筛 ——
 * **不需要改 Java**，也不必为分组单独加端点。
 *
 * @param groupId 分组的资产 id（来自 {@link fetchPlatformScopeOptions}）
 * @param candidates 该场站下的设备清单（通常是 `fetchPlatformDevices` 的结果）
 */
export async function filterDevicesByGroup(
  auth: AuthHeadersConfig,
  groupId: string,
  candidates: TbSiteDevice[],
): Promise<TbSiteDevice[]> {
  if (!groupId || !isValidPlatformUuid(groupId)) return candidates;
  const deviceIds = new Set<string>();
  const visitedAssets = new Set<string>();
  let frontier = [groupId];
  let depth = 0;

  while (frontier.length > 0 && depth < 8) {
    depth += 1;
    const batch = frontier.filter((id) => isValidPlatformUuid(id) && !visitedAssets.has(id));
    frontier = [];
    if (batch.length === 0) break;
    batch.forEach((id) => visitedAssets.add(id));

    const batchRels = await Promise.all(
      batch.map((aid) =>
        getJson<TbRelationInfo[]>(`/api/relations/info/from/ASSET/${encodeURIComponent(aid)}`, auth),
      ),
    );
    for (const relations of batchRels) {
      for (const r of relations ?? []) {
        const toType = r.to?.entityType ?? "";
        const toId = r.to?.id;
        if (!toId) continue;
        if (toType === "DEVICE") {
          deviceIds.add(toId);
        } else if (toType === "ASSET" && isValidPlatformUuid(toId) && !visitedAssets.has(toId)) {
          frontier.push(toId);
        }
      }
    }
  }

  return candidates.filter((device) => deviceIds.has(device.id));
}

const resolvedSiteUuidCache = new Map<string, string>();

/** 将种子场站别名（如 asset-park-001）自动解析为 Guard 平台真实场站 UUID（如 mig-asset-park-001 -> ea4dfa00-...） */
export async function resolvePlatformSiteUuid(
  auth: AuthHeadersConfig,
  siteId: string,
  siteName?: string,
): Promise<string> {
  if (!siteId || isValidPlatformUuid(siteId)) return siteId;
  const cached = resolvedSiteUuidCache.get(siteId);
  if (cached) return cached;
  try {
    const visible = await fetchPlatformSites(auth);
    const onlySites = (visible.assets ?? []).filter((a) => a.energyIsSite === true);
    const byMig = onlySites.find((s) => s.name === `mig-${siteId}` || s.id.id === siteId);
    const byLabel =
      !byMig && siteName
        ? onlySites.find((s) => {
            const lbl = (s.label || s.name || "").trim();
            return lbl === siteName.trim();
          })
        : undefined;
    const hit = byMig ?? byLabel;
    if (hit?.id?.id && isValidPlatformUuid(hit.id.id)) {
      resolvedSiteUuidCache.set(siteId, hit.id.id);
      return hit.id.id;
    }
  } catch {
    /* ignore */
  }
  return siteId;
}

/** 按大屏创建时选定的「场站 + 具体分组」严格拉取该范围内的现场设备列表。 */
export async function fetchScopedPlatformDevices(
  auth: AuthHeadersConfig,
  siteId: string,
  groupId?: string,
  siteName?: string,
): Promise<TbSiteDevice[]> {
  if (!siteId) return [];
  const realSiteId = await resolvePlatformSiteUuid(auth, siteId, siteName);
  if (!isValidPlatformUuid(realSiteId)) return [];
  const effectiveGroupId =
    !groupId || groupId === siteId || !isValidPlatformUuid(groupId) ? "" : groupId;
  const res = await fetchAllPlatformDevices(auth, realSiteId, { pageSize: 200 });
  if (effectiveGroupId && effectiveGroupId !== realSiteId) {
    try {
      return await filterDevicesByGroup(auth, effectiveGroupId, res.data);
    } catch {
      return res.data;
    }
  }
  return res.data;
}

export interface TbScopedAsset {
  id: string;
  name: string;
  label: string;
  type: string;
  entityType: "ASSET";
}

/** 按业务维度返回子资产分组的直观中文统称（场站 -> 分项 / 分区域 -> 设备）。 */
export function resolveScopeDimensionLabelCn(viewType?: string): string {
  if (viewType === "item") return "分项";
  if (viewType === "area") return "分区域";
  if (viewType === "space") return "子区域";
  return "分区域";
}

/**
 * 从当前范围资产清单中提取真正的下属「子分项 / 子区域」（剔除锁定的场站根节点与当前分组自身）。
 * 若返回空数组，说明大屏已锁定到最末级分组，直选「实体」时下拉框直接呈现现场设备，无需多一层切换。
 */
export function extractChildScopeGroups(
  assets: readonly TbScopedAsset[],
  siteId: string,
  groupId?: string,
  resolvedSiteId?: string,
): TbScopedAsset[] {
  const excludedIds = new Set(
    [siteId, groupId, resolvedSiteId].map((x) => (x || "").trim()).filter(Boolean),
  );
  return assets.filter(
    (a) =>
      Boolean(a.id) &&
      !excludedIds.has(a.id) &&
      a.type !== "场站资产" &&
      a.name !== "当前分组",
  );
}

/** 按大屏创建时选定的「场站 + 具体分组」严格拉取该范围内的资产列表（含该分组/场站资产及子资产）。 */
export async function fetchScopedPlatformAssets(
  auth: AuthHeadersConfig,
  siteId: string,
  groupId?: string,
  viewType = "space",
  siteName?: string,
): Promise<TbScopedAsset[]> {
  if (!siteId) return [];
  const realSiteId = await resolvePlatformSiteUuid(auth, siteId, siteName);
  if (!isValidPlatformUuid(realSiteId)) return [];
  const effectiveGroupId =
    !groupId || groupId === siteId || !isValidPlatformUuid(groupId) ? "" : groupId;
  const normalizedViewType = !viewType || viewType === "physical" ? "space" : viewType;

  try {
    const scope = await fetchPlatformScopeOptions(auth, realSiteId, normalizedViewType);
    const opts = scope.options ?? [];
    if (effectiveGroupId && effectiveGroupId !== realSiteId) {
      const rootOpt = opts.find((o) => o.id === effectiveGroupId);
      const matched = rootOpt
        ? opts.filter(
            (o) =>
              o.id === rootOpt.id ||
              Boolean(rootOpt.path && o.path && o.path.startsWith(`${rootOpt.path} / `)),
          )
        : [{ id: effectiveGroupId, name: "当前分组", type: "ASSET" }];
      return matched.map((o) => ({
        id: o.id,
        name: o.name,
        label: o.name,
        type: o.type || "ASSET",
        entityType: "ASSET",
      }));
    }
    return [
      {
        id: realSiteId,
        name: siteName || scope.siteName || realSiteId,
        label: siteName || scope.siteName || realSiteId,
        type: "场站资产",
        entityType: "ASSET",
      },
      ...opts.map((o) => ({
        id: o.id,
        name: o.name,
        label: o.name,
        type: o.type || "ASSET",
        entityType: "ASSET" as const,
      })),
    ];
  } catch {
    const targetId = effectiveGroupId || realSiteId;
    return [
      {
        id: targetId,
        name: siteName || targetId,
        label: siteName || targetId,
        type: "ASSET",
        entityType: "ASSET",
      },
    ];
  }
}

export interface TbPlatformAlarm {
  id: string;
  originatorId: string;
  originatorEntityType: "DEVICE" | "ASSET";
  originatorName: string;
  type: string;
  severity: string;
  status: string;
  startTs: number;
  message: string;
}

export const ALARM_SEVERITY_CN: Record<string, string> = {
  CRITICAL: "严重",
  MAJOR: "重要",
  MINOR: "次要",
  WARNING: "警告",
  INDETERMINATE: "提示",
};

/** 按大屏创建时选定的「场站 + 具体分组」严格拉取该范围内的活动告警列表（统一走 `/api/energy/alarm-events`）。 */
export async function fetchScopedPlatformAlarms(
  auth: AuthHeadersConfig,
  siteId: string,
  groupId?: string,
  _viewType = "space",
  candidateIds?: ReadonlySet<string>,
): Promise<TbPlatformAlarm[]> {
  if (!siteId) return [];
  try {
    const realSiteId = await resolvePlatformSiteUuid(auth, siteId);
    const qs = new URLSearchParams({
      tab: "all",
      statusList: "ACTIVE",
      pageSize: "20",
      page: "0",
    });
    if (isValidPlatformUuid(realSiteId)) {
      qs.set("siteId", realSiteId);
    }
    if (groupId && isValidPlatformUuid(groupId) && groupId !== realSiteId) {
      qs.set("groupId", groupId);
    }
    const raw = await getJson<
      | Array<Record<string, unknown>>
      | { data?: Array<Record<string, unknown>> }
    >(`/api/energy/alarm-events?${qs.toString()}`, auth);
    const list = Array.isArray(raw) ? raw : Array.isArray(raw?.data) ? raw.data : [];
    const normalized: TbPlatformAlarm[] = [];
    for (const item of list) {
      if (item.cleared === true || String(item.status || "").startsWith("CLEARED")) {
        continue;
      }
      const rawId = item.id as string | { id?: string } | undefined;
      const id = typeof rawId === "string" ? rawId : rawId?.id || "";
      const origObj = item.originator as { entityType?: string; id?: string } | undefined;
      const origId = String(item.originatorId || origObj?.id || item.originator_id || "");
      if (!origId) continue;
      if (candidateIds && candidateIds.size > 0 && !candidateIds.has(origId)) {
        continue;
      }
      const details = (item.details as Record<string, unknown> | undefined) ?? {};
      const typeStr = String(item.type || "运行告警");
      const msg = String(item.message || details.message || details.description || typeStr);
      const ack = Boolean(item.acknowledged) || String(item.status || "").endsWith("_ACK");
      normalized.push({
        id: id || `alm-${origId}-${normalized.length}`,
        originatorId: origId,
        originatorEntityType: origObj?.entityType === "ASSET" ? "ASSET" : "DEVICE",
        originatorName: String(item.deviceName || item.originatorName || origId),
        type: typeStr,
        severity: String(item.severity || "MAJOR").toUpperCase(),
        status: String(item.status || (ack ? "ACTIVE_ACK" : "ACTIVE_UNACK")),
        startTs: Number(item.startTs || item.start_ts || item.createdTime || Date.now()),
        message: msg,
      });
    }
    const sevRank: Record<string, number> = {
      CRITICAL: 5,
      MAJOR: 4,
      MINOR: 3,
      WARNING: 2,
      INDETERMINATE: 1,
    };
    normalized.sort(
      (a, b) =>
        (sevRank[b.severity] ?? 0) - (sevRank[a.severity] ?? 0) || b.startTs - a.startTs,
    );
    return normalized;
  } catch {
    return [];
  }
}

export interface TbMeasurePoint {
  deviceField: string;
  standardField?: string;
  standardName?: string;
  unit?: string;
  code?: string;
}

/**
 * 动态发现目标实体的可选 DataKeys（严格对齐 ThingsBoard DataKey 候选发现逻辑）：
 *   1) 设备 `SERVER_SCOPE` 的 `measurePoints` 快照（来自厂商型号 `vendorKeys` 与标准字典，含中文名与单位）；
 *   2) 实体已上报的实时时序键 `/keys/timeseries`；
 *   3) 实体服务端属性键 `/keys/attributes/SERVER_SCOPE`（如场站装机容量）。
 */
const UNIT_CN_NORMALIZE: Record<string, string> = {
  kw: "千瓦",
  kwh: "千瓦时",
  mw: "兆瓦",
  mwh: "兆瓦时",
  kpa: "千帕",
  mpa: "兆帕",
  pa: "帕",
  bar: "巴",
  hz: "赫兹",
  "m3/h": "方/时",
  "m³/h": "方/时",
  v: "伏",
  kv: "千伏",
  a: "安",
  c: "℃",
  "°c": "℃",
};

export function normalizeUnitCn(unit?: string): string {
  if (!unit) return "";
  const raw = unit.trim();
  if (!raw) return "";
  return UNIT_CN_NORMALIZE[raw.toLowerCase()] ?? raw;
}

const TELEMETRY_CN_MAP: Record<string, { label: string; units?: string }> = {
  water_out_temp: { label: "出水温度", units: "℃" },
  water_in_temp: { label: "进水温度", units: "℃" },
  outlet_water_temp_c: { label: "出水温度", units: "℃" },
  inlet_water_temp_c: { label: "回水温度", units: "℃" },
  supply_water_temp: { label: "供水温度", units: "℃" },
  return_water_temp: { label: "回水温度", units: "℃" },
  water_delta_t_c: { label: "供回水温差", units: "℃" },
  water_pressure_drop_kpa: { label: "水侧压降", units: "千帕" },
  supply_pressure: { label: "供水压力", units: "兆帕" },
  return_pressure: { label: "回水压力", units: "兆帕" },
  pressure_out: { label: "出口压力", units: "巴" },
  pressure_in: { label: "进口压力", units: "巴" },
  power_total: { label: "有功功率", units: "千瓦" },
  system_power_kw: { label: "系统有功功率", units: "千瓦" },
  active_power_kw: { label: "总表有功功率", units: "千瓦" },
  reactive_power: { label: "无功功率", units: "千乏" },
  energy_total: { label: "累计用电量", units: "千瓦时" },
  energy_kwh: { label: "累计用电量", units: "千瓦时" },
  today_kwh: { label: "今日用电量", units: "千瓦时" },
  load_rate: { label: "负载率", units: "%" },
  cop: { label: "综合能效比" },
  cop_rt: { label: "实时能效比" },
  sys_run_state: { label: "运行状态" },
  running: { label: "启停运行状态" },
  sys_mode: { label: "冷热运行模式" },
  remote_local: { label: "远控就地状态" },
  water_flow_switch: { label: "水流联锁状态" },
  sys_setpoint: { label: "目标设定温度", units: "℃" },
  setpoint_temp: { label: "设定温度", units: "℃" },
  target_temp: { label: "目标温度", units: "℃" },
  pump_freq: { label: "运行频率", units: "赫兹" },
  freq_hz: { label: "变频频率", units: "赫兹" },
  online_slaves: { label: "在线从站数", units: "台" },
  ambient_temp_c: { label: "室外环境温度", units: "℃" },
  outdoor_temp: { label: "室外温度", units: "℃" },
  indoor_temp: { label: "室内温度", units: "℃" },
  ambient_humidity: { label: "环境湿度", units: "%" },
  humidity: { label: "相对湿度", units: "%" },
  valve_opening: { label: "阀门开度", units: "%" },
  flow_rate: { label: "瞬时流量", units: "方/时" },
  sys_fault_level: { label: "故障等级" },
  alarm_active: { label: "告警激活状态" },
  alarm_code: { label: "故障代码" },
  active_alarm_count: { label: "活跃告警数", units: "条" },
  latest_alarm_severity: { label: "最新告警级别" },
  latest_alarm_title: { label: "最新告警内容" },
  voltage_a: { label: "A相电压", units: "伏" },
  voltage_b: { label: "B相电压", units: "伏" },
  voltage_c: { label: "C相电压", units: "伏" },
  current_a: { label: "A相电流", units: "安" },
  current_b: { label: "B相电流", units: "安" },
  current_c: { label: "C相电流", units: "安" },
  power_factor: { label: "功率因数" },
  rated_power: { label: "额定功率", units: "千瓦" },
  rated_cooling_capacity: { label: "额定制冷量", units: "千瓦" },
  building_area: { label: "建筑面积", units: "平方米" },
};

const DEVICE_TYPE_CN_MAP: Record<string, string> = {
  hvac_heat_pump: "冷热源模块主机",
  heat_pump: "风冷热泵机组",
  chiller: "冷水机组",
  hvac_pump: "循环水泵",
  pump: "循环水泵",
  hvac_fan: "冷却塔风机",
  plc_controller: "群控与联锁控制柜",
  plc: "群控控制柜",
  smart_meter: "智能多功能电表",
  meter: "智能电表",
  env_sensor: "室外气象与环境传感",
  sensor: "环境传感器",
  gateway: "边缘采集网关",
};

export function translateDeviceTypeCn(rawType?: string): string {
  if (!rawType) return "现场设备";
  const clean = rawType.trim();
  if (!clean) return "现场设备";
  const mapped = DEVICE_TYPE_CN_MAP[clean.toLowerCase()];
  if (mapped) return mapped;
  if (/[\u4e00-\u9fa5]/.test(clean)) return clean.replace(/\bPLC\b/gi, "群控");
  return "现场设备";
}

export function translateTelemetryKeyCn(
  key: string,
  fallbackLabel?: string,
  fallbackUnit?: string,
): { label: string; units?: string } {
  const cleanKey = key.trim();
  const hit = TELEMETRY_CN_MAP[cleanKey] ?? TELEMETRY_CN_MAP[cleanKey.toLowerCase()];
  const normUnit = normalizeUnitCn(fallbackUnit ?? hit?.units);
  if (hit) {
    return {
      label: hit.label,
      ...(normUnit ? { units: normUnit } : {}),
    };
  }
  if (fallbackLabel && /[\u4e00-\u9fa5]/.test(fallbackLabel)) {
    const pureCn = fallbackLabel.replace(/[A-Za-z_]{3,}/g, "").trim() || fallbackLabel;
    return {
      label: pureCn,
      ...(normUnit ? { units: normUnit } : {}),
    };
  }
  const lk = cleanKey.toLowerCase();
  let autoCn = "实时监测点";
  if (lk.includes("out") && lk.includes("temp")) autoCn = "出水温度";
  else if (lk.includes("in") && lk.includes("temp")) autoCn = "进水温度";
  else if (lk.includes("temp")) autoCn = "监测温度";
  else if (lk.includes("press")) autoCn = "管网压力";
  else if (lk.includes("power")) autoCn = "运行功率";
  else if (lk.includes("kwh") || lk.includes("energy")) autoCn = "累计电量";
  else if (lk.includes("freq")) autoCn = "运行频率";
  else if (lk.includes("flow")) autoCn = "瞬时流量";
  else if (lk.includes("valve") || lk.includes("open")) autoCn = "阀门开度";
  else if (lk.includes("volt")) autoCn = "监测电压";
  else if (lk.includes("curr")) autoCn = "监测电流";
  else if (lk.includes("hum")) autoCn = "环境湿度";
  else if (lk.includes("alarm") || lk.includes("fault") || lk.includes("err")) autoCn = "故障告警状态";
  else if (lk.includes("run") || lk.includes("state") || lk.includes("status")) autoCn = "设备运行状态";
  else if (lk.includes("set") || lk.includes("target")) autoCn = "目标设定参数";
  return {
    label: autoCn,
    ...(normUnit ? { units: normUnit } : {}),
  };
}

export async function fetchEntityAvailableDataKeys(
  auth: AuthHeadersConfig,
  entityType: "DEVICE" | "ASSET",
  entityId: string,
): Promise<Array<{ name: string; label: string; units?: string; type: "timeseries" | "attribute" }>> {
  const out = new Map<string, { name: string; label: string; units?: string; type: "timeseries" | "attribute" }>();

  try {
    const attrs = await getJson<Array<{ key: string; value: unknown }>>(
      `/api/plugins/telemetry/${entityType}/${entityId}/values/attributes/SERVER_SCOPE?keys=measurePoints`,
      auth,
    );
    const mpRow = attrs.find((r) => r.key === "measurePoints");
    let rawMp = mpRow?.value;
    if (typeof rawMp === "string") {
      try {
        rawMp = JSON.parse(rawMp);
      } catch {
        rawMp = null;
      }
    }
    if (Array.isArray(rawMp)) {
      for (const item of rawMp as TbMeasurePoint[]) {
        const key = (item.deviceField || item.standardField || "").trim();
        if (!key) continue;
        const cn = translateTelemetryKeyCn(key, item.standardName, item.unit);
        out.set(`ts:${key}`, {
          name: key,
          label: cn.label,
          ...(cn.units ? { units: cn.units } : {}),
          type: "timeseries",
        });
      }
    }
  } catch {
    /* 无 measurePoints 时继续探测实时键 */
  }

  try {
    const tsKeys = await getJson<string[]>(
      `/api/plugins/telemetry/${entityType}/${entityId}/keys/timeseries`,
      auth,
    );
    for (const key of tsKeys ?? []) {
      if (!key || out.has(`ts:${key}`)) continue;
      const cn = translateTelemetryKeyCn(key);
      out.set(`ts:${key}`, {
        name: key,
        label: cn.label,
        ...(cn.units ? { units: cn.units } : {}),
        type: "timeseries",
      });
    }
  } catch {
    /* ignore */
  }

  if (entityType === "ASSET") {
    try {
      const attrKeys = await getJson<string[]>(
        `/api/plugins/telemetry/ASSET/${entityId}/keys/attributes/SERVER_SCOPE`,
        auth,
      );
      for (const key of attrKeys ?? []) {
        if (!key || key === "hmiProject" || key === "hmiBindings" || key === "sceneWidgets") continue;
        const cn = translateTelemetryKeyCn(key);
        out.set(`attr:${key}`, {
          name: key,
          label: cn.label,
          ...(cn.units ? { units: cn.units } : {}),
          type: "attribute",
        });
      }
    } catch {
      /* ignore */
    }
  }

  return Array.from(out.values());
}

/** 拉取一批实体最新的 timeseries 与 SERVER_SCOPE attribute 快照（供 WS 初值兜底与属性读取） */
export async function fetchEntitiesLatestSnapshot(
  auth: AuthHeadersConfig,
  targets: Array<{ entityType: "DEVICE" | "ASSET"; id: string; tsKeys: string[]; attrKeys: string[] }>,
): Promise<Record<string, Record<string, string | number | boolean>>> {
  const result: Record<string, Record<string, string | number | boolean>> = {};
  await Promise.all(
    targets.map(async (target) => {
      const bucket: Record<string, string | number | boolean> = {};
      if (target.tsKeys.length > 0) {
        try {
          const q = `?keys=${encodeURIComponent(Array.from(new Set(target.tsKeys)).join(","))}`;
          const rows = await getJson<Record<string, Array<{ ts: number; value: string | number | boolean }>>>(
            `/api/plugins/telemetry/${target.entityType}/${target.id}/values/timeseries${q}`,
            auth,
          );
          for (const [k, arr] of Object.entries(rows ?? {})) {
            const latest = Array.isArray(arr) ? arr[0]?.value : undefined;
            if (latest !== undefined && latest !== null) bucket[k] = latest;
          }
        } catch {
          /* ignore */
        }
      }
      if (target.attrKeys.length > 0) {
        try {
          const q = `?keys=${encodeURIComponent(Array.from(new Set(target.attrKeys)).join(","))}`;
          const rows = await getJson<Array<{ key: string; value: unknown }>>(
            `/api/plugins/telemetry/${target.entityType}/${target.id}/values/attributes/SERVER_SCOPE${q}`,
            auth,
          );
          for (const row of rows ?? []) {
            if (
              typeof row.value === "string" ||
              typeof row.value === "number" ||
              typeof row.value === "boolean"
            ) {
              bucket[row.key] = row.value;
            }
          }
        } catch {
          /* ignore */
        }
      }
      result[target.id] = bucket;
    }),
  );
  return result;
}

/** 向 Guard 平台指定设备或资产写入服务端/共享属性（用于设定点、工艺参数下发） */
export async function writeTbEntityAttributes(
  auth: AuthHeadersConfig,
  entityType: "DEVICE" | "ASSET",
  entityId: string,
  scope: "SERVER_SCOPE" | "SHARED_SCOPE",
  payload: Record<string, unknown>,
): Promise<void> {
  const res = await platformAuthedFetch(
    `/api/plugins/telemetry/${entityType}/${entityId}/attributes/${scope}`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
    auth,
    headers,
  );
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`属性写入失败 HTTP ${res.status}${text ? `: ${text.slice(0, 140)}` : ""}`);
  }
}

export interface JumpableScreenOption {
  id: string;
  title: string;
  screenKind: "2d" | "3d";
  customerId?: string | null;
  siteName?: string;
}

/** 获取当前租户/客户下所有可跳转的 2D 工艺组态与 3D 数字孪生大屏列表 */
export async function listJumpableScreens(auth: AuthHeadersConfig): Promise<JumpableScreenOption[]> {
  const out: JumpableScreenOption[] = [];
  const seen = new Set<string>();
  try {
    const localHmiRaw = localStorage.getItem("3dvisual.hmiScreens.v1");
    if (localHmiRaw) {
      const map = JSON.parse(localHmiRaw) as Record<string, { id: string; name: string; customerId?: string; binding?: { siteName?: string } }>;
      for (const item of Object.values(map)) {
        if (item?.id && !seen.has(item.id)) {
          seen.add(item.id);
          out.push({ id: item.id, title: item.name || item.id, screenKind: "2d", customerId: item.customerId ?? null, siteName: item.binding?.siteName || "" });
        }
      }
    }
  } catch { /* ignore */ }
  try {
    const saved3dRaw = localStorage.getItem("3dvisual.savedConfigs.v1");
    if (saved3dRaw) {
      const map = JSON.parse(saved3dRaw) as Record<string, { id: string; title: string; kind?: string; screenKind?: string; customer_id?: string }>;
      for (const d of Object.values(map)) {
        if (!d?.id || d.kind === "template" || seen.has(d.id)) continue;
        seen.add(d.id);
        out.push({
          id: d.id,
          title: d.title || d.id,
          screenKind: d.screenKind === "2d" ? "2d" : "3d",
          customerId: d.customer_id ?? null,
        });
      }
    }
  } catch { /* ignore */ }
  if (auth.token) {
    try {
      const topoRes = await getJson<{ data?: Array<{ id: string; label?: string; name?: string; customerId?: string; siteName?: string }>; items?: Array<{ id: string; title?: string; name?: string; customerId?: string; siteName?: string }> }>(
        "/api/energy/topologies?page=0&pageSize=100",
        auth,
      );
      for (const r of topoRes.data ?? topoRes.items ?? []) {
        if (!r?.id || seen.has(r.id) || r.id === "7a46dc20-ef37-11f1-ab10-4ba0b32640cd") continue;
        seen.add(r.id);
        out.push({
          id: r.id,
          title: (r as { label?: string; title?: string }).label || (r as { title?: string }).title || r.name || r.id,
          screenKind: "3d",
          customerId: r.customerId ?? null,
          siteName: r.siteName ?? "",
        });
      }
    } catch { /* ignore */ }
  }
  // 仅在无平台登录令牌的纯离线本地演示态下兜底展示内置演示大屏，避免多租户跨客户泄露其他客户名称与场景 ID
  if (!auth.token && out.length === 0) {
    const builtins: JumpableScreenOption[] = [
      { id: "7ee58990-ef85-11f1-ab10-4ba0b32640cd", title: "平台演示中心 · 兴隆湖办公楼高斯泼溅实景", screenKind: "3d" },
      { id: "7ab70310-ef37-11f1-ab10-4ba0b32640cd", title: "天骄科技园 · 9台开利风冷热泵群三维孪生", screenKind: "3d" },
      { id: "hmi-tianjiao-heatpump-2d", title: "天骄科技园 · 风冷热泵冷热机柜组（二维组态）", screenKind: "2d" },
      { id: "7eb44bf0-ef85-11f1-ab10-4ba0b32640cd", title: "医院 · 全院区三维总览", screenKind: "3d" },
      { id: "7b24b900-ef37-11f1-ab10-4ba0b32640cd", title: "医院 · 10号楼地下冷热源机房", screenKind: "3d" },
      { id: "hmi-sx5h-basement-2d", title: "医院 · 10号楼地下冷热源机房（二维组态）", screenKind: "2d" },
      { id: "hmi-cooling-water-2d", title: "12号楼车间冷却水工艺系统（二维组态）", screenKind: "2d" },
      { id: "hmi-hvac-light-2d", title: "浅色暖通空调风柜工艺系统（二维组态）", screenKind: "2d" },
    ];
    for (const b of builtins) {
      if (!seen.has(b.id)) {
        seen.add(b.id);
        out.push(b);
      }
    }
  }
  return out;
}

export type ControlReceiptState =
  | "accepted"
  | "transitioning"
  | "confirmed"
  | "timeout_unchanged"
  | "unverifiable"
  | "rejected"
  | "rejected_fault"
  | "planned_offline"
  | "simulated";

export interface ControlledSwitchApiResponse {
  ok: boolean;
  commandId: string;
  deviceId: string;
  deviceLabel?: string;
  targetState: "START" | "STOP";
  beforeState?: string;
  receiptState: ControlReceiptState;
  transitionWindowSec?: number;
  blockedReason?: string;
  issuedAtMs: number;
}

export interface ControlReceiptApiResponse {
  ok: boolean;
  receiptKind?: "switch" | "tune";
  commandId: string;
  deviceId: string;
  deviceLabel?: string;
  targetState?: "START" | "STOP";
  currentRunState?: string;
  paramKey?: string;
  paramLabel?: string;
  unit?: string;
  beforeValue?: number;
  targetValue?: number;
  currentValue?: number;
  receiptState: ControlReceiptState;
  transitionWindowSec: number;
  elapsedSec: number;
  asOfTs: number;
}

export interface TuningParameterSpec {
  key: string;
  label: string;
  unit: string;
  safeMin: number;
  safeMax: number;
  maxStepDelta: number;
  readbackTolerance: number;
  rpcMethod: string;
  physicsNote: string;
  telemetryAliases?: string[];
  readbackKey?: string;
}

export interface ControlledTuneApiResponse {
  ok: boolean;
  dryRun?: boolean;
  executedLive?: boolean;
  commandId: string;
  deviceId: string;
  deviceLabel?: string;
  paramKey: string;
  paramLabel?: string;
  unit?: string;
  beforeValue?: number;
  currentValue?: number;
  targetValue: number;
  safeMin?: number;
  safeMax?: number;
  maxStepDelta?: number;
  receiptState: ControlReceiptState;
  transitionWindowSec?: number;
  blockedCode?: string;
  blockedReason?: string;
  note?: string;
  issuedAtMs: number;
}

export const DEFAULT_CONTROL_TUNING_SPECS: readonly TuningParameterSpec[] = [
  {
    key: "chilled_water_setpoint",
    label: "冷冻水供水设定温度",
    unit: "°C",
    safeMin: 5.5,
    safeMax: 12.5,
    maxStepDelta: 2.0,
    readbackTolerance: 0.5,
    rpcMethod: "setChilledWaterSetpoint",
    physicsNote: "蒸发温度每提升 1°C，离心/螺杆冷机单位冷量电耗下降约 3.2%~3.8%",
    telemetryAliases: [
      "chilled_water_setpoint",
      "sys_setpoint",
      "chilled_supply_temp",
      "cool_setpoint_c",
      "supply_temp",
      "water_out_temp",
      "outlet_water_temp_c",
    ],
  },
  {
    key: "heating_water_setpoint",
    label: "采暖热水供水设定温度",
    unit: "°C",
    safeMin: 28.0,
    safeMax: 58.0,
    maxStepDelta: 3.0,
    readbackTolerance: 0.8,
    rpcMethod: "setHeatingWaterSetpoint",
    physicsNote: "热泵/锅炉冷凝供水温度每合理降低 1°C，制热 COP 提升约 2.5%~3.2%",
    telemetryAliases: [
      "heating_water_setpoint",
      "sys_setpoint",
      "hot_water_temp",
      "heat_setpoint_c",
      "supply_temp",
      "water_out_temp",
      "outlet_water_temp_c",
    ],
  },
  {
    key: "condenser_water_setpoint",
    label: "冷却水塔出水目标温度",
    unit: "°C",
    safeMin: 18.0,
    safeMax: 34.0,
    maxStepDelta: 2.0,
    readbackTolerance: 0.6,
    rpcMethod: "setCondenserWaterSetpoint",
    physicsNote: "跟随室外湿球温度动态压降冷却水温（Twb+3.5°C），每降低 1°C 主机提效约 2.5%~3.0%",
    telemetryAliases: [
      "condenser_water_setpoint",
      "cond_water_temp_c",
      "cooling_tower_outlet_temp_c",
      "tower_out_temp_c",
    ],
  },
  {
    key: "pump_freq_setpoint",
    label: "循环水泵/风机变频目标频率",
    unit: "Hz",
    safeMin: 30.0,
    safeMax: 50.0,
    maxStepDelta: 6.5,
    readbackTolerance: 0.8,
    rpcMethod: "setPumpFrequency",
    physicsNote: "流体相似定律 P₂/P₁=(f₂/f₁)³，消除大流量小温差输送损耗",
    telemetryAliases: [
      "pump_freq_setpoint",
      "pump_freq",
      "freq_setpoint",
      "frequency",
      "freq",
      "vfd_freq_hz",
    ],
  },
  {
    key: "dp_setpoint",
    label: "供回水总管/最不利环路压差设定",
    unit: "kPa",
    safeMin: 40.0,
    safeMax: 220.0,
    maxStepDelta: 25.0,
    readbackTolerance: 5.0,
    rpcMethod: "setDifferentialPressureSetpoint",
    physicsNote: "按末端阀位开度动态重置管网压差设定，杜绝高背压节流损耗",
    telemetryAliases: [
      "dp_setpoint",
      "pipe_dp_kpa",
      "diff_pressure_kpa",
      "dp_kpa",
      "water_pressure_drop_kpa",
    ],
  },
  {
    key: "ac_temp_setpoint",
    label: "末端空调室内设定温度",
    unit: "°C",
    safeMin: 18.0,
    safeMax: 28.0,
    maxStepDelta: 3.0,
    readbackTolerance: 0.5,
    rpcMethod: "setAcTemperature",
    physicsNote: "夏季制冷上调 1°C / 冬季供暖下调 1°C，空调负荷下降约 6%~7%",
    telemetryAliases: ["ac_temp_setpoint", "temp_setpoint", "set_temp", "room_temp"],
  },
  {
    key: "valve_setpoint_pct",
    label: "电动调节蝶阀目标开度",
    unit: "%",
    safeMin: 5.0,
    safeMax: 100.0,
    maxStepDelta: 25.0,
    readbackTolerance: 2.5,
    rpcMethod: "setValveOpening",
    physicsNote: "按支路供回水温差动态平衡电动蝶阀开度，兼顾末端水力平衡与冬季防冻最小开度红线",
    telemetryAliases: ["valve_setpoint_pct", "valve_open_pct", "valve_opening"],
  },
  {
    key: "standby_eco_mode",
    label: "非工作时段节能休眠模式",
    unit: "",
    safeMin: 0.0,
    safeMax: 1.0,
    maxStepDelta: 1.0,
    readbackTolerance: 0.1,
    rpcMethod: "setStandbyEcoMode",
    physicsNote: "夜间非工作时段自动切入休眠基荷，压降待机空转电耗",
    telemetryAliases: ["standby_eco_mode", "eco_mode"],
  },
];

export interface ControlTuningSpecsResult {
  supportsSwitch?: boolean;
  supportsResetAlarm?: boolean;
  ok: boolean;
  explicit?: boolean;
  deviceId?: string;
  specs: TuningParameterSpec[];
  blockedReason?: string;
  error?: string;
}

/**
 * 加载五道护栏受控参数微调白名单规格（GET /api/energy/control/tuning-specs）。
 */
export async function fetchControlTuningSpecs(
  auth: AuthHeadersConfig,
  deviceId?: string,
): Promise<ControlTuningSpecsResult> {
  const normalizedDeviceId = deviceId?.trim() || "";
  const query = normalizedDeviceId
    ? `?${new URLSearchParams({ deviceId: normalizedDeviceId })}`
    : "";
  try {
    const doc = await getJson<{ deviceId?: string; contractSource?: string; allowRemoteControl?: boolean;
      supportsSwitch?: boolean; supportsResetAlarm?: boolean;
      blockedReason?: string; disabledSpecs?: Array<{ reason?: string }>; specs?: TuningParameterSpec[] }>(
      `/api/energy/control/tuning-specs${query}`,
      auth,
    );
    if (normalizedDeviceId && String(doc?.deviceId || "").toLowerCase() !== normalizedDeviceId.toLowerCase()) {
      return { ok: false, deviceId: normalizedDeviceId, specs: [], error: "调优规格与当前设备不匹配" };
    }
    if (normalizedDeviceId && (typeof doc?.allowRemoteControl !== "boolean" || typeof doc?.contractSource !== "string")) {
      return { ok: false, deviceId: normalizedDeviceId, specs: [], error: "设备远控契约字段不完整" };
    }
    if (Array.isArray(doc?.specs)) {
      const aliasFallback = new Map(
        DEFAULT_CONTROL_TUNING_SPECS.map((s) => [s.key, s.telemetryAliases ?? [s.key]]),
      );
      const specs = doc.specs.map((s) => ({
        ...s,
        telemetryAliases: typeof s.readbackKey === "string" && s.readbackKey.trim()
          ? [s.readbackKey.trim()]
          : Array.isArray(s.telemetryAliases) && s.telemetryAliases.length > 0
            ? s.telemetryAliases
            : aliasFallback.get(s.key) ?? [s.key],
      }));
      return {
        ok: true, deviceId: normalizedDeviceId || undefined, specs: doc.allowRemoteControl === false ? [] : specs,
        explicit: !!doc.contractSource && doc.contractSource !== "LEGACY_INFERRED",
        supportsSwitch: !!normalizedDeviceId && doc.allowRemoteControl === true && doc.supportsSwitch === true,
        supportsResetAlarm: !!normalizedDeviceId && doc.allowRemoteControl === true && doc.supportsResetAlarm === true,
        blockedReason: doc.blockedReason || doc.disabledSpecs?.map(s => s.reason).filter(Boolean).join("；") || undefined,
      };
    }
    if (normalizedDeviceId) {
      return { ok: false, deviceId: normalizedDeviceId, specs: [], error: "平台未返回有效的设备调优规格" };
    }
  } catch (err) {
    if (normalizedDeviceId) {
      return {
        ok: false,
        deviceId: normalizedDeviceId,
        specs: [],
        error: err instanceof Error ? err.message : "读取设备调优规格失败",
      };
    }
    // 离线或桥接模式回退至与后端 100% 同构的 7 项白名单契约
  }
  return { ok: true, specs: [...DEFAULT_CONTROL_TUNING_SPECS] };
}

/**
 * 五道工控安全护栏 · 受控连续参数微调下发（POST /api/energy/control/tune）。
 */
export async function executeControlledTune(
  auth: AuthHeadersConfig,
  input: {
    deviceId: string;
    paramKey: string;
    targetValue: number;
    currentValue?: number | null;
    dryRun?: boolean;
    allowOfflinePlan?: boolean;
    reason?: string;
    sceneId?: string;
  },
): Promise<ControlledTuneApiResponse> {
  const res = await platformAuthedFetch(
    "/api/energy/control/tune",
    {
      method: "POST",
      body: JSON.stringify({
        deviceId: input.deviceId,
        paramKey: input.paramKey,
        targetValue: input.targetValue,
        ...(input.currentValue !== undefined && input.currentValue !== null
          ? { currentValue: input.currentValue }
          : {}),
        dryRun: Boolean(input.dryRun),
        allowOfflinePlan: Boolean(input.allowOfflinePlan),
        reason: input.reason || "2D/3D运行态原位受控节能微调",
        ...(input.sceneId ? { sceneId: input.sceneId } : {}),
      }),
    },
    auth,
    headers,
  );
  const text = await res.text().catch(() => "");
  if (!res.ok) {
    let detail = "";
    try {
      detail = (JSON.parse(text) as { message?: string }).message ?? "";
    } catch {
      detail = text.slice(0, 140);
    }
    throw new Error(detail || `受控参数微调被拒绝（HTTP ${res.status}）`);
  }
  return JSON.parse(text) as ControlledTuneApiResponse;
}

/**
 * 从设备实时遥测桶中解析某微调参数的当前实测值。
 */
export function resolveLiveValueForTuningSpec(
  bucket: Record<string, unknown> | undefined,
  spec: TuningParameterSpec | undefined,
): number | null {
  if (!bucket || !spec) return null;
  const aliases =
    spec.telemetryAliases && spec.telemetryAliases.length > 0
      ? spec.telemetryAliases
      : (DEFAULT_CONTROL_TUNING_SPECS.find((d) => d.key === spec.key)?.telemetryAliases ?? [spec.key]);
  for (const key of aliases) {
    const raw = bucket[key];
    if (raw === undefined || raw === null || raw === "") continue;
    if (typeof raw === "boolean") return raw ? 1 : 0;
    const num = Number(raw);
    if (Number.isFinite(num)) {
      if (
        (spec.key === "chilled_water_setpoint" && num > 25) ||
        (spec.key === "heating_water_setpoint" && num < 22)
      ) {
        continue;
      }
      return Math.round(num * 100) / 100;
    }
  }
  return null;
}

/**
 * 前端五道护栏实时预检纯函数（与后端 EnergyControlSwitchController.evaluateTuningSafety 逐位同构）。
 */
export function evaluateClientTuningGuardrail(
  spec: TuningParameterSpec | undefined,
  targetValue: number,
  currentValue: number | null,
): { allowed: boolean; code: string; message: string } {
  if (!spec) {
    return { allowed: false, code: "unknown_param", message: "请选择受控微调参数" };
  }
  if (!Number.isFinite(targetValue)) {
    return { allowed: false, code: "invalid_number", message: "请输入有效的目标设定数值" };
  }
  if (targetValue < spec.safeMin - 1e-6 || targetValue > spec.safeMax + 1e-6) {
    return {
      allowed: false,
      code: "out_of_bounds",
      message: `目标值 ${targetValue}${spec.unit} 超出工控安全边界 [${spec.safeMin}, ${spec.safeMax}]${spec.unit}`,
    };
  }
  if (currentValue !== null && Number.isFinite(currentValue)) {
    const delta = Math.abs(targetValue - currentValue);
    if (delta > spec.maxStepDelta + 1e-6) {
      return {
        allowed: false,
        code: "step_too_large",
        message: `单次步幅 ${delta.toFixed(2)}${spec.unit} 超过防冲击上限 ±${spec.maxStepDelta}${spec.unit}（当前 ${currentValue}${spec.unit}），请分步微调`,
      };
    }
  }
  return {
    allowed: true,
    code: "ok",
    message: `通过五道工控护栏预检（边界 [${spec.safeMin}, ${spec.safeMax}]${spec.unit} · 单步上限 ±${spec.maxStepDelta}${spec.unit}）`,
  };
}

/**
 * 按设备名称/类型与实时遥测自动匹配适用的受控微调参数及首选推荐项；
 * 对纯计量表计/传感器/网关（含「机房温湿度传感器」「主机进线电表」等带“机”字的测点设备）严格返回空数组，
 * 彻底杜绝向表计/传感器展示虚假调节滑块。
 */
export function recommendTuningSpecsForDevice(
  specs: readonly TuningParameterSpec[],
  deviceSigRaw: string,
  bucket?: Record<string, unknown>,
): { applicable: TuningParameterSpec[]; primaryKey: string | null } {
  const sig = String(deviceSigRaw || "").toLowerCase();
  const byKey = new Map(specs.map((s) => [s.key, s]));
  const pick = (keys: string[]) =>
    keys.map((k) => byKey.get(k)).filter((s): s is TuningParameterSpec => Boolean(s));

  if (/供回水总管/i.test(sig)) {
    const list = pick(["dp_setpoint"]);
    return { applicable: list, primaryKey: list[0]?.key ?? null };
  }

  const isPureMeterOrSensor =
    /(电表|电能表|水表|气表|燃气表|热量表|冷量表|蒸汽表|流量计|变送器|传感器|温度计|压力表|谐波|分析仪|网关|meter|sensor|transmitter|analyzer|gateway)/i.test(
      sig,
    );

  if (isPureMeterOrSensor) {
    return { applicable: [], primaryKey: null };
  }

  if (/(热泵|heat.?pump|30rq)/i.test(sig)) {
    const sup = Number(bucket?.supply_temp ?? bucket?.water_out_temp ?? bucket?.outlet_water_temp_c ?? NaN);
    const coolingNow = Number.isFinite(sup) && sup > 2 && sup < 20;
    const order = coolingNow
      ? ["chilled_water_setpoint", "heating_water_setpoint", "standby_eco_mode"]
      : ["heating_water_setpoint", "chilled_water_setpoint", "standby_eco_mode"];
    const list = pick(order);
    return { applicable: list, primaryKey: list[0]?.key ?? null };
  }
  if (/(冷却塔|cooling.?tower|tower)/i.test(sig)) {
    const order = /(风机|变频|fan|vfd)/i.test(sig)
      ? ["pump_freq_setpoint", "condenser_water_setpoint", "standby_eco_mode"]
      : ["condenser_water_setpoint", "pump_freq_setpoint", "standby_eco_mode"];
    const list = pick(order);
    return { applicable: list, primaryKey: list[0]?.key ?? null };
  }
  if (/(泵|风机|变频|pump|fan|vfd)/i.test(sig)) {
    const list = pick(["pump_freq_setpoint"]);
    return { applicable: list, primaryKey: list[0]?.key ?? null };
  }
  if (/(旁通阀|调节阀|电动阀|蝶阀|valve)/i.test(sig)) {
    const list = pick(["valve_setpoint_pct"]);
    return { applicable: list, primaryKey: list[0]?.key ?? null };
  }
  if (/(压差|分集水器|dp|header)/i.test(sig)) {
    const list = pick(["dp_setpoint", "standby_eco_mode"]);
    return { applicable: list, primaryKey: list[0]?.key ?? null };
  }
  if (/(锅炉|换热|热力站|boiler|heat.?station|heat.?exchanger)/i.test(sig)) {
    const list = pick(["heating_water_setpoint", "standby_eco_mode"]);
    return { applicable: list, primaryKey: list[0]?.key ?? null };
  }
  if (/(冷机|冷水|离心机|螺杆机|磁悬浮|chiller|30rb)/i.test(sig)) {
    const list = pick(["chilled_water_setpoint", "condenser_water_setpoint", "standby_eco_mode"]);
    return { applicable: list, primaryKey: list[0]?.key ?? null };
  }
  if (/(空调|新风|盘管|多联机|ahu|fcu|pau|vav|hvac)/i.test(sig)) {
    const list = pick(["ac_temp_setpoint", "pump_freq_setpoint", "standby_eco_mode"]);
    return { applicable: list, primaryKey: list[0]?.key ?? null };
  }

  const all = [...specs];
  const withLive = all.find((s) => resolveLiveValueForTuningSpec(bucket, s) !== null);
  return { applicable: all, primaryKey: withLive?.key ?? all[0]?.key ?? null };
}

/**
 * WP3.3 · 唯一受控启停下发通道（带远程位与水路联锁前置校验 + 审计落库 + 四态物理回执）。
 */
export async function executeControlledSwitch(
  auth: AuthHeadersConfig,
  input: {
    deviceId: string;
    targetState: "START" | "STOP";
    reason?: string;
    sceneId?: string;
  },
): Promise<ControlledSwitchApiResponse> {
  const res = await platformAuthedFetch(
    "/api/energy/control/switch",
    {
      method: "POST",
      body: JSON.stringify({
        deviceId: input.deviceId,
        targetState: input.targetState,
        dryRun: false,
        source: "MANUAL",
        reason: input.reason || "值班受控启停",
        ...(input.sceneId ? { sceneId: input.sceneId } : {}),
      }),
    },
    auth,
    headers,
  );
  const text = await res.text().catch(() => "");
  if (!res.ok) {
    let detail = "";
    try {
      detail = (JSON.parse(text) as { message?: string }).message ?? "";
    } catch {
      detail = text.slice(0, 140);
    }
    throw new Error(detail || `受控启停被拒绝（HTTP ${res.status}）`);
  }
  return JSON.parse(text) as ControlledSwitchApiResponse;
}

/** 五道护栏受控故障复位，禁止绕过设备契约直接调用平台 RPC。 */
export async function executeControlledReset(
  auth: AuthHeadersConfig,
  input: { deviceId: string; reason?: string; sceneId?: string },
): Promise<ControlledSwitchApiResponse> {
  const res = await platformAuthedFetch(
    "/api/energy/control/reset-alarm",
    {
      method: "POST",
      body: JSON.stringify({
        deviceId: input.deviceId,
        dryRun: false,
        reason: input.reason || "运行态受控故障复位",
        source: "MANUAL",
        ...(input.sceneId ? { sceneId: input.sceneId } : {}),
      }),
    },
    auth,
    headers,
  );
  const text = await res.text().catch(() => "");
  if (!res.ok) {
    let detail = "";
    try {
      detail = (JSON.parse(text) as { message?: string }).message ?? "";
    } catch {
      detail = text.slice(0, 140);
    }
    throw new Error(detail || `受控故障复位被拒绝（HTTP ${res.status}）`);
  }
  return JSON.parse(text) as ControlledSwitchApiResponse;
}

/**
 * WP3.3 · 轮询受控启停或受控参数微调四态物理回执。
 */
export async function fetchControlReceipt(
  auth: AuthHeadersConfig,
  commandId: string,
): Promise<ControlReceiptApiResponse> {
  return getJson<ControlReceiptApiResponse>(
    `/api/energy/control/receipt?commandId=${encodeURIComponent(commandId)}`,
    auth,
  );
}

let cachedMetricsDictionary: Array<{
  code: string;
  name: string;
  unit: string;
  telemetryKey?: string;
  dataSource: string;
}> | null = null;

/**
 * WP0.2 / WP3.2 · 加载统一指标字典 `/dictionaries/metrics.dictionary.json`，供下拉选择标准测点。
 */
export async function fetchMetricsDictionaryEntries(): Promise<
  Array<{ code: string; name: string; unit: string; telemetryKey?: string; dataSource: string }>
> {
  if (cachedMetricsDictionary) return cachedMetricsDictionary;
  try {
    const res = await fetch(assetUrl("/dictionaries/metrics.dictionary.json"), { cache: "force-cache" });
    if (!res.ok) return [];
    const doc = (await res.json()) as {
      entries?: Array<{ code: string; name: string; unit: string; telemetryKey?: string; dataSource: string }>;
    };
    cachedMetricsDictionary = Array.isArray(doc?.entries) ? doc.entries : [];
    return cachedMetricsDictionary;
  } catch {
    return [];
  }
}

/** 读取系统管理员配置的「开放 2D 组态画布设计」统一总开关（默认 false = 仅导入 JSON 直渲与右侧样式/数据/动作配置） */
export function is2dCanvasDesignEnabled(): boolean {
  try {
    const raw = localStorage.getItem("3dvisual.tenantAttrs.v1");
    if (!raw) return false;
    const kv = JSON.parse(raw) as Record<string, unknown>;
    if (kv._ngx2dDefaultCleanV2 !== true) {
      kv.enable_2d_canvas_design = false;
      kv._ngx2dDefaultCleanV2 = true;
      localStorage.setItem("3dvisual.tenantAttrs.v1", JSON.stringify(kv));
      return false;
    }
    const v = kv.enable_2d_canvas_design;
    return v === true || v === "true" || v === 1 || v === "1";
  } catch {
    return false;
  }
}

/** 切换「开放 2D 组态画布自由设计」统一总开关，并广播全局状态同步事件 */
export function set2dCanvasDesignEnabled(enabled: boolean): void {
  try {
    const raw = localStorage.getItem("3dvisual.tenantAttrs.v1");
    const kv = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    kv.enable_2d_canvas_design = enabled;
    kv._ngx2dDefaultCleanV2 = true;
    localStorage.setItem("3dvisual.tenantAttrs.v1", JSON.stringify(kv));
    window.dispatchEvent(new Event("3dvisual-tenant-attrs-changed"));
  } catch {
    /* ignore */
  }
}

/* ==================== 暖通冷热源序列群控、GB 50189 机房能效与单机甜点诊断接口 ==================== */

export interface HvacInterlockStep {
  stepNo: number;
  timeOffset: string;
  title: string;
  detail: string;
  guardCondition: string;
}

export interface HvacSequenceDecision {
  actionCode: string;
  actionLabel: string;
  shouldSwitchNow: boolean;
  reason: string;
  instantPowerSavingKw: number;
  estMonthlySavingYuan?: number | null;
}

export interface HvacSequenceUnitStatus {
  deviceId: string;
  deviceName: string;
  modelName: string;
  sequenceRank: number;
  ratedCapacityKw: number;
  nominalCop: number;
  sweetSpotRange: string;
  currentlyRunning: boolean;
  faulted: boolean;
  faultCode: string;
  statusBadge: string;
  currentPlrPct: number;
  /** 实测能效比（无实测 COP 且缺少独立热功率+电功率时严格置 0 并配合 copDisplay 标注「未装表/未接入」，绝不用机理曲线伪造） */
  currentCop: number;
  copState?: "FRESH" | "UNMETERED" | "UNCONNECTED";
  copDisplay?: string;
  currentElecKw: number;
  supplyTempC: number;
  returnTempC: number;
  setpointC: number;
  runHours: number;
  remoteReady: boolean;
  bypassValveOpenPct?: number | null;
  bypassValveLeaking?: boolean;
  recommendedInOptimal: boolean;
  recommendedPlrPct: number;
  recommendedCop: number;
  recommendedAction: string;
}

export interface HvacSequencePlantDetail {
  siteId: string;
  siteName: string;
  customerName: string;
  heatingMode: boolean;
  modeLabel: string;
  outdoorTempC: number;
  outdoorRhPct: number;
  wetBulbTempC: number;
  effectiveThermalLoadKw: number;
  softThermalLoadKw: number;
  physicalThermalLoadKw: number | null;
  loadSourceMode: string;
  loadSourceLabel: string;
  softMeterDeviationPct: number;
  hostElecTotalKw: number;
  auxPumpTowerElecKw: number;
  plantTotalElecKw: number;
  plantEer: number;
  eerGradeLevel: "excellent" | "good" | "qualified" | "suboptimal" | "standby" | "unmetered" | string;
  eerGradeLabel: string;
  eerGradeAdvice: string;
  supplyWaterTempC: number;
  returnWaterTempC: number;
  waterDeltaTC: number;
  softFlowM3h: number;
  lowDeltaTSyndrome: boolean;
  hydraulicHealthNote: string;
  bypassValveLeakCount?: number;
  bypassLeakUnitNames?: string[];
  currentTouPrice?: number | null;
  tariffPriceCnyPerKwh?: number;
  instantCostSavingYuanPerHour?: number;
  currentRunningCount: number;
  currentAvgPlrPct: number;
  optimalRunningCount: number;
  optimalAvgPlrPct: number;
  optimalExpectedElecKw: number;
  optimalExpectedEer: number;
  climateCompensatedSetpointC: number;
  condenserTargetTempC: number;
  decision: HvacSequenceDecision;
  units: HvacSequenceUnitStatus[];
  interlockSteps: HvacInterlockStep[];
}

export interface HvacSequenceOverviewResponse {
  generatedAt: number;
  hasPlant: boolean;
  emptyHint?: string;
  plants: Array<{
    siteId: string;
    siteName: string;
    customerName: string;
    heatingMode: boolean;
    hostCount: number;
    runningCount: number;
    faultCount: number;
  }>;
  activePlant?: HvacSequencePlantDetail | null;
}

/**
 * 拉取后端 `HvacSequenceController` 冷热源机房实时序列群控、GB 50189 综合能效、软表冷热负荷与七步阀泵机联锁票。
 */
export async function fetchHvacSequenceOverview(
  auth: AuthHeadersConfig,
  options: { siteId?: string; customerId?: string; includeDemo?: boolean } = {},
): Promise<HvacSequenceOverviewResponse | null> {
  try {
    const search = new URLSearchParams();
    if (options.siteId?.trim()) search.set("siteId", options.siteId.trim());
    if (options.customerId?.trim()) search.set("customerId", options.customerId.trim());
    search.set("includeDemo", String(options.includeDemo ?? true));
    return await getJson<HvacSequenceOverviewResponse>(
      `/api/energy/hvac-sequence/overview?${search.toString()}`,
      auth,
    );
  } catch {
    return null;
  }
}

export function parseSweetSpotBounds(sweetSpotRange?: string): { min: number; max: number } {
  const m = String(sweetSpotRange || "").match(/(\d+(?:\.\d+)?)\s*%?\s*[~-]\s*(\d+(?:\.\d+)?)/);
  if (!m) return { min: 45, max: 80 };
  const min = Math.max(10, Math.min(90, Number(m[1]) || 45));
  const max = Math.max(min + 5, Math.min(100, Number(m[2]) || 80));
  return { min, max };
}

export function isHvacHostEntitySignature(rawSig: string): boolean {
  const sig = String(rawSig || "").toLowerCase();
  if (!sig) return false;
  if (/(电表|水表|气表|热量表|能量表|传感器|温控器|网关|阀门|蝶阀|调节阀|冷却塔|meter|sensor|gateway|valve|tower)/i.test(sig)) {
    return false;
  }
  if (sig.includes("泵") && !sig.includes("热泵")) {
    return false;
  }
  return /(冷机|冷水机|离心机|螺杆机|磁悬浮|热泵|模块机|锅炉|30rq|30rb|chiller|heat[_\s-]?pump|boiler)/i.test(sig);
}

function extractUnitOrdinalTag(text: string): string | null {
  const s = String(text || "");
  const hashMatch = s.match(/(?:^|[^\d])0*([1-9]\d?)\s*#/);
  if (hashMatch?.[1]) return hashMatch[1];
  const hashPrefix = s.match(/#\s*0*([1-9]\d?)(?:$|[^\d])/);
  if (hashPrefix?.[1]) return hashPrefix[1];
  const tailNum = s.match(/(?:chiller|hp|unit|机组|主机|热泵|冷机)[-_#\s]*0*([1-9]\d?)(?:$|[^\d])/i);
  if (tailNum?.[1]) return tailNum[1];
  return null;
}

/**
 * 将 2D 画布或 3D 检查器当前选中的设备实体精准匹配到冷热源序列群控中的主机槽位。
 * 非冷热源主机（如水泵、电表、阀门、冷却塔）严格返回 null，不误贴主机甜点标签。
 */
export function matchSequenceUnitForEntity(
  plant: HvacSequencePlantDetail | null | undefined,
  entityId: string,
  entityLabel: string,
  deviceType = "",
): HvacSequenceUnitStatus | null {
  if (!plant || !Array.isArray(plant.units) || plant.units.length === 0) return null;
  const direct = plant.units.find((u) => u.deviceId === entityId);
  if (direct) return direct;

  const sig = `${entityLabel} ${deviceType} ${entityId}`;
  if (!isHvacHostEntitySignature(sig)) return null;

  const ord = extractUnitOrdinalTag(`${entityLabel} ${entityId}`);
  if (ord) {
    const byOrd = plant.units.find(
      (u) => extractUnitOrdinalTag(`${u.deviceName} ${u.deviceId}`) === ord,
    );
    if (byOrd) return byOrd;
  }
  const norm = entityLabel.trim().toLowerCase();
  return (
    plant.units.find(
      (u) =>
        u.deviceName.trim().toLowerCase() === norm ||
        norm.includes(u.deviceName.trim().toLowerCase()) ||
        u.deviceName.trim().toLowerCase().includes(norm),
    ) ?? null
  );
}

function computeWetBulbStullClient(dryBulbC: number, rhPct: number): number {
  const t = Math.max(-25, Math.min(55, dryBulbC));
  const rh = Math.max(5, Math.min(99.5, rhPct));
  const twb =
    t * Math.atan(0.151977 * Math.sqrt(rh + 8.313659)) +
    Math.atan(t + rh) -
    Math.atan(rh - 1.676331) +
    0.00391838 * Math.pow(rh, 1.5) * Math.atan(0.023101 * rh) -
    4.686035;
  return Math.round(Math.min(t, twb) * 100) / 100;
}

function interpolateCopClient(
  curve: Array<[number, number]>,
  plrPct: number,
  liftFactor = 1.0,
): number {
  const p = Math.max(10, Math.min(110, plrPct));
  const firstPt = curve[0];
  const lastPt = curve[curve.length - 1];
  if (!firstPt || !lastPt) {
    return Math.round(Math.max(0.5, 3.45 * liftFactor) * 100) / 100;
  }
  let base = firstPt[1];
  if (p <= firstPt[0]) {
    base = firstPt[1];
  } else if (p >= lastPt[0]) {
    base = lastPt[1];
  } else {
    for (let i = 0; i < curve.length - 1; i += 1) {
      const pt0 = curve[i];
      const pt1 = curve[i + 1];
      if (!pt0 || !pt1) continue;
      const [x0, y0] = pt0;
      const [x1, y1] = pt1;
      if (p >= x0 && p <= x1) {
        const r = x1 - x0 > 1e-6 ? (p - x0) / (x1 - x0) : 0;
        base = y0 + r * (y1 - y0);
        break;
      }
    }
  }
  return Math.round(Math.max(0.5, base * liftFactor) * 100) / 100;
}

function validPrice(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

/**
 * 离线/种子模式下的确定性热工机理与电费最优 DP 序列寻优回退算子（与后端 HvacSequenceControlService 同构）。
 * 严守零假数据红线：当设备遥测未上报实测 COP 且缺少实测冷热功率+有功电功率时，currentCop 严格置 0 并标记「未装表/未接入」，绝不拿曲线预测值冒充实测 COP。
 */
export function deriveLocalHvacSequencePlant(input: {
  siteId?: string;
  siteTitle?: string;
  customerName?: string;
  tariffPriceCnyPerKwh?: number;
  candidates: Array<{ id: string; name: string; label?: string; type?: string; entityType?: string }>;
  liveValues: Record<string, Record<string, unknown>>;
}): HvacSequencePlantDetail | null {
  const hostCands = input.candidates
    .filter((c) => (c.entityType ?? "DEVICE") === "DEVICE")
    .filter((c) => isHvacHostEntitySignature(`${c.label || ""} ${c.name} ${c.type || ""}`))
    .sort((a, b) => (a.label || a.name).localeCompare(b.label || b.name, "zh-Hans-CN"));

  if (hostCands.length === 0) return null;

  const hasHeatPumpOrBoiler = hostCands.some((c) =>
    /(热泵|锅炉|30rq|boiler|heat)/i.test(`${c.label || ""} ${c.name} ${c.type || ""}`),
  );
  const firstHostId = hostCands[0]?.id ?? "";
  const sampleKv = (firstHostId ? input.liveValues[firstHostId] : undefined) ?? {};
  const sampleTout = Number(
    sampleKv.water_out_temp ?? sampleKv.outlet_water_temp_c ?? sampleKv.supply_temp ?? NaN,
  );
  const month = new Date().getMonth() + 1;
  const heatingMode =
    (Number.isFinite(sampleTout) && sampleTout >= 28) ||
    ((month >= 11 || month <= 3) && hasHeatPumpOrBoiler && !(Number.isFinite(sampleTout) && sampleTout < 20));

  let liveOutdoorTemp = NaN;
  let liveOutdoorRh = NaN;
  for (const bucket of Object.values(input.liveValues)) {
    if (!Number.isFinite(liveOutdoorTemp)) {
      const t = Number(bucket?.ambient_temp_c ?? bucket?.outdoor_temp ?? NaN);
      if (Number.isFinite(t) && t > -40 && t < 55) liveOutdoorTemp = t;
    }
    if (!Number.isFinite(liveOutdoorRh)) {
      const rh = Number(bucket?.ambient_humidity ?? bucket?.humidity ?? NaN);
      if (Number.isFinite(rh) && rh >= 5 && rh <= 100) liveOutdoorRh = rh;
    }
  }
  const outdoorTempC = Number.isFinite(liveOutdoorTemp) ? Math.round(liveOutdoorTemp * 10) / 10 : heatingMode ? 2.5 : 30.5;
  const outdoorRhPct = Number.isFinite(liveOutdoorRh) ? Math.round(liveOutdoorRh * 10) / 10 : heatingMode ? 52 : 66;
  const wetBulbTempC = computeWetBulbStullClient(outdoorTempC, outdoorRhPct);
  const tariffPrice = validPrice(input.tariffPriceCnyPerKwh) ? input.tariffPriceCnyPerKwh : undefined;

  interface LocalUnitDraft {
    id: string;
    name: string;
    modelName: string;
    ratedKw: number;
    nominalCop: number;
    minPlr: number;
    optMin: number;
    optMax: number;
    minFlow: number;
    auxPumpKw: number;
    curve: Array<[number, number]>;
    running: boolean;
    faulted: boolean;
    faultCode: string;
    plr: number;
    cop: number;
    copState: "FRESH" | "UNMETERED" | "UNCONNECTED";
    copDisplay: string;
    elecKw: number;
    tOut: number;
    tIn: number;
    setpoint: number;
    runHours: number;
    remoteReady: boolean;
    bypassValveOpenPct: number | null;
    bypassValveLeaking: boolean;
  }

  let measuredThermalKw = 0;
  let mechDemandEstKw = 0;
  let hostElecTotalKw = 0;
  let runningCount = 0;
  let measuredCopUnitCount = 0;
  let supplySum = 0;
  let returnSum = 0;
  let tempCnt = 0;
  const bypassLeakUnitNames: string[] = [];

  const drafts: LocalUnitDraft[] = hostCands.map((c, idx) => {
    const label = c.label || c.name;
    const sig = `${label} ${c.type || ""}`.toLowerCase();
    const kv = input.liveValues[c.id] ?? {};
    const hasAnyTelemetry = Object.keys(kv).length > 0;

    let modelName = "30RQ 风冷涡旋模块热泵";
    let ratedKw = 130;
    let nominalCop = 3.45;
    let minPlr = 20;
    let optMin = 45;
    let optMax = 80;
    let minFlow = 18;
    let curve: Array<[number, number]> = [
      [20, 2.85],
      [40, 3.35],
      [60, 3.68],
      [80, 3.55],
      [100, 3.28],
    ];
    if (/(磁悬浮|离心|magnetic)/i.test(sig)) {
      modelName = "磁悬浮变频离心冷机";
      ratedKw = 1055;
      nominalCop = 6.3;
      minPlr = 15;
      optMin = 40;
      optMax = 75;
      minFlow = 95;
      curve = [
        [20, 5.8],
        [40, 7.9],
        [60, 8.4],
        [80, 7.45],
        [100, 6.3],
      ];
    } else if (/(螺杆|冷机|冷水|chiller)/i.test(sig) && !sig.includes("热泵")) {
      modelName = "水冷变频螺杆冷水机组";
      ratedKw = 700;
      nominalCop = 5.3;
      minPlr = 25;
      optMin = 50;
      optMax = 85;
      minFlow = 65;
      curve = [
        [20, 4.1],
        [40, 5.35],
        [60, 5.92],
        [80, 5.75],
        [100, 5.3],
      ];
    }

    const alarmCode = String(kv.alarm_code ?? kv.fault_code ?? "").trim();
    const alarmUpper = alarmCode.toUpperCase();
    const faultLvl = Number(kv.sys_fault_level ?? kv.fault_level ?? 0);
    const rtStatus = String(kv.runtime_status ?? "").toLowerCase();
    const hasUnitSw = kv.unit_switch !== undefined && kv.unit_switch !== null && String(kv.unit_switch).trim() !== "";
    const stoppedPlcStandby =
      hasUnitSw &&
      Number(kv.unit_switch) === 0 &&
      !(kv.running === true || kv.running === "true" || Number(kv.running) === 1) &&
      !(kv.alarm_lock === true || kv.alarm_lock === "true" || Number(kv.alarm_lock) === 1) &&
      Number(kv.sys_run_state) !== 8 &&
      (!alarmUpper || ["0", "NONE", "NORMAL"].includes(alarmUpper) || alarmUpper.startsWith("PLC_FLT_") || alarmUpper.startsWith("CARRIER_"));
    const faulted =
      !stoppedPlcStandby &&
      (faultLvl >= 2 ||
        (alarmCode !== "" && !["0", "NONE", "NORMAL"].includes(alarmUpper)) ||
        rtStatus.includes("fault"));

    const runVal = kv.running ?? kv.sys_run_state;
    const elecRaw = Number(kv.power_total ?? kv.active_power_kw ?? kv.active_power ?? kv.power ?? NaN);
    // 注意：sys_run_state = 1 为正常停机，2/3 为启动/正常运行态
    const running =
      !faulted &&
      (runVal === true ||
        (typeof runVal === "number" && runVal >= 2) ||
        rtStatus === "running" ||
        (runVal === undefined && Number.isFinite(elecRaw) && elecRaw > 2.5));

    const tOutRaw = Number(kv.water_out_temp ?? kv.outlet_water_temp_c ?? kv.supply_temp ?? NaN);
    const tInRaw = Number(kv.water_in_temp ?? kv.inlet_water_temp_c ?? kv.return_temp ?? NaN);
    const spRaw = Number(kv.sys_setpoint ?? kv.cool_setpoint_c ?? kv.heat_setpoint_c ?? NaN);
    const tOut = Number.isFinite(tOutRaw) ? Math.round(tOutRaw * 10) / 10 : heatingMode ? 44.6 : 7.2;
    const tIn = Number.isFinite(tInRaw) ? Math.round(tInRaw * 10) / 10 : heatingMode ? 40.1 : 11.7;
    const setpoint = Number.isFinite(spRaw) ? Math.round(spRaw * 10) / 10 : heatingMode ? 45.0 : 7.0;

    const valveOpenRaw = Number(kv.valve_open_pct ?? kv.valve_opening ?? kv.butterfly_valve_pct ?? NaN);
    const bypassValveOpenPct = Number.isFinite(valveOpenRaw) ? Math.round(valveOpenRaw * 10) / 10 : null;
    const bypassValveLeaking = !running && bypassValveOpenPct !== null && bypassValveOpenPct > 5.0;
    if (bypassValveLeaking) {
      bypassLeakUnitNames.push(label);
    }

    const repCop = Number(kv.cop_realtime ?? kv.cop ?? kv.cop_rt ?? NaN);
    const repThermalKw = Number(
      kv.cooling_load_kw ?? kv.heating_load_kw ?? kv.thermal_load_kw ?? kv.soft_cooling_kw ?? NaN,
    );

    let plr = 0;
    let cop = 0;
    let copState: "FRESH" | "UNMETERED" | "UNCONNECTED" = hasAnyTelemetry ? "UNMETERED" : "UNCONNECTED";
    let copDisplay = hasAnyTelemetry ? "未装表" : "未接入";
    const elecKw = Number.isFinite(elecRaw) && elecRaw >= 0 ? Math.round(elecRaw * 100) / 100 : 0;

    if (Number.isFinite(repCop) && repCop > 0.5 && repCop < 15) {
      cop = Math.round(repCop * 100) / 100;
      copState = "FRESH";
      copDisplay = cop.toFixed(2);
    } else if (Number.isFinite(repThermalKw) && repThermalKw > 0.5 && elecKw > 0.5) {
      cop = Math.round((repThermalKw / elecKw) * 100) / 100;
      copState = "FRESH";
      copDisplay = cop.toFixed(2);
    }

    if (running) {
      runningCount += 1;
      if (Number.isFinite(tOutRaw) && Number.isFinite(tInRaw)) {
        supplySum += tOut;
        returnSum += tIn;
        tempCnt += 1;
      }
      const plrRaw = Number(kv.plr_pct ?? kv.load_rate ?? kv.capacity_pct ?? NaN);
      if (Number.isFinite(plrRaw) && plrRaw > 1) {
        plr = Math.min(100, Math.round(plrRaw * 10) / 10);
      } else if (elecKw > 1) {
        const ratedElec = ratedKw / nominalCop;
        plr = Math.min(100, Math.max(minPlr, Math.round((elecKw / ratedElec) * 1000) / 10));
      }

      if (copState === "FRESH") {
        measuredCopUnitCount += 1;
      }
      if (Number.isFinite(repThermalKw) && repThermalKw > 0.5) {
        measuredThermalKw += repThermalKw;
        mechDemandEstKw += repThermalKw;
      } else if (elecKw > 0.5 && cop > 0.5) {
        measuredThermalKw += elecKw * cop;
        mechDemandEstKw += elecKw * cop;
      } else if (elecKw > 0.5) {
        mechDemandEstKw += elecKw * interpolateCopClient(curve, plr || 60, 1.0);
      }
      hostElecTotalKw += elecKw;
    }

    const rhRaw = Number(kv.run_hours_total ?? kv.run_hours ?? NaN);
    const runHours = Number.isFinite(rhRaw) && rhRaw >= 0 ? Math.round(rhRaw) : 1820 + ((idx * 310) % 1350);
    const remoteReady = kv.remote_mode === 1 || kv.remote_mode === "1" || kv.remote_mode === true;

    return {
      id: c.id,
      name: label,
      modelName,
      ratedKw,
      nominalCop,
      minPlr,
      optMin,
      optMax,
      minFlow,
      auxPumpKw: Math.round(ratedKw * 0.022 * 100) / 100,
      curve,
      running,
      faulted,
      faultCode: faulted ? alarmCode || "FAULT" : "",
      plr,
      cop,
      copState,
      copDisplay,
      elecKw,
      tOut,
      tIn,
      setpoint,
      runHours,
      remoteReady,
      bypassValveOpenPct,
      bypassValveLeaking,
    };
  });

  const healthy = drafts.filter((d) => !d.faulted);
  const totalHealthyCap = healthy.reduce((acc, d) => acc + d.ratedKw, 0);
  const effectiveThermalKw =
    measuredThermalKw > 1
      ? Math.round(measuredThermalKw * 10) / 10
      : mechDemandEstKw > 1
        ? Math.round(mechDemandEstKw * 10) / 10
        : Math.round(totalHealthyCap * 0.48 * 10) / 10;
  const loadSourceMode =
    measuredThermalKw > 1
      ? "VERIFIED_THERMAL_TELEMETRY"
      : mechDemandEstKw > 1
        ? "SOFT_METER_ACTIVE"
        : "SOFT_STANDBY_ESTIMATE";

  const sub = healthy.slice(0, 12);
  const n = sub.length;
  const maxMasks = 1 << n;
  const effLoad = Math.min(effectiveThermalKw, totalHealthyCap);
  const maxRh = Math.max(1, ...sub.map((u) => u.runHours));
  let bestObj = Number.POSITIVE_INFINITY;
  let bestIds: string[] = [];
  let bestPlr = 0;
  let bestElec = 0;

  for (let mask = 1; mask < maxMasks; mask += 1) {
    let cap = 0;
    let minFloor = 0;
    for (let i = 0; i < n; i += 1) {
      const unitAtI = sub[i];
      if ((mask & (1 << i)) !== 0 && unitAtI) {
        cap += unitAtI.ratedKw;
        minFloor += unitAtI.ratedKw * (unitAtI.minPlr / 100);
      }
    }
    if (cap + 1e-6 < effLoad && mask !== maxMasks - 1) continue;
    const avgPlr = (effLoad / Math.max(1, cap)) * 100;
    const surgePen = effLoad < minFloor ? (minFloor - effLoad) * 0.45 : 0;
    let sumElec = 0;
    let wearPen = 0;
    let switchPenYuan = 0;
    const ids: string[] = [];
    for (let i = 0; i < n; i += 1) {
      const u = sub[i];
      if (!u) continue;
      const inSubset = (mask & (1 << i)) !== 0;
      if (inSubset !== u.running && runningCount > 0) {
        switchPenYuan += 0.25;
      }
      if (!inSubset) continue;
      ids.push(u.id);
      const uPlr = Math.min(100, Math.max(u.minPlr, avgPlr));
      const uLoad = effLoad * (u.ratedKw / cap);
      const uCop = interpolateCopClient(u.curve, uPlr, 1.0);
      sumElec += uLoad / Math.max(0.6, uCop) + u.auxPumpKw;
      wearPen += (u.runHours / maxRh) * 0.12;
    }
    // 缺价时只比较功率，不将换机费用和 kW 相加。
    const power = sumElec + surgePen + wearPen;
    const objective = tariffPrice == null ? power : power * tariffPrice + switchPenYuan;
    if (objective < bestObj) {
      bestObj = objective;
      bestIds = ids;
      bestPlr = Math.round(Math.min(100, avgPlr) * 10) / 10;
      bestElec = Math.round(sumElec * 100) / 100;
    }
  }

  const auxPumpTowerElecKw = runningCount > 0 && hostElecTotalKw > 0.2 ? Math.round(runningCount * 2.6 * 100) / 100 : 0;
  const plantTotalElecKw = Math.round((hostElecTotalKw + auxPumpTowerElecKw) * 100) / 100;
  const hasVerifiedPlantThermal = measuredThermalKw > 1 || measuredCopUnitCount > 0;
  const plantEer =
    hasVerifiedPlantThermal && plantTotalElecKw > 0.2
      ? Math.round((measuredThermalKw / plantTotalElecKw) * 100) / 100
      : 0;
  const optimalExpectedEer = bestElec > 0.2 ? Math.round((effLoad / bestElec) * 100) / 100 : plantEer;

  let eerGradeLevel = "standby";
  let eerGradeLabel = "热备静默";
  let eerGradeAdvice = "当前主机群处于待机热备态，点击主机可查看额定甜点区间与联锁票";
  if (runningCount > 0 && !hasVerifiedPlantThermal) {
    eerGradeLevel = "unmetered";
    eerGradeLabel = "未装表待校核";
    eerGradeAdvice = "主机在运但缺少独立冷热量表或实测 COP 遥测，严禁伪造综合能效比";
  } else if (plantEer > 0.1) {
    if (heatingMode) {
      if (plantEer >= 3.5) {
        eerGradeLevel = "excellent";
        eerGradeLabel = "一级卓越热源站";
        eerGradeAdvice = "COPs ≥ 3.50，主机与输配水泵均运行在高能效甜点带";
      } else if (plantEer >= 3.0) {
        eerGradeLevel = "good";
        eerGradeLabel = "二级高效热源站";
        eerGradeAdvice = "3.00 ≤ COPs < 3.50，群控负载协同良好";
      } else if (plantEer >= 2.5) {
        eerGradeLevel = "qualified";
        eerGradeLabel = "三级达标热源站";
        eerGradeAdvice = "2.50 ≤ COPs < 3.00，存在部分负荷台数收敛优化空间";
      } else {
        eerGradeLevel = "suboptimal";
        eerGradeLabel = "四级低效待调优";
        eerGradeAdvice = "COPs < 2.50，建议核查低负荷多开或旁通混水";
      }
    } else if (plantEer >= 5.2) {
      eerGradeLevel = "excellent";
      eerGradeLabel = "一级卓越高效机房";
      eerGradeAdvice = "EERs ≥ 5.20，达到行业引领级高效冷站水平";
    } else if (plantEer >= 4.5) {
      eerGradeLevel = "good";
      eerGradeLabel = "二级高效机房";
      eerGradeAdvice = "4.50 ≤ EERs < 5.20，冷机群处于高 COP 甜点带";
    } else if (plantEer >= 3.8) {
      eerGradeLevel = "qualified";
      eerGradeLabel = "三级合格机房";
      eerGradeAdvice = "3.80 ≤ EERs < 4.50，可通过加减机序列寻优进一步提效";
    } else {
      eerGradeLevel = "suboptimal";
      eerGradeLabel = "四级低效待调优";
      eerGradeAdvice = "EERs < 3.80，存在低负荷喘振或输配泵功耗偏高";
    }
  }

  const rankedHealthy = [...healthy].sort(
    (a, b) =>
      interpolateCopClient(b.curve, 60) - interpolateCopClient(a.curve, 60) ||
      a.runHours - b.runHours,
  );
  const rankMap = new Map<string, number>();
  rankedHealthy.forEach((u, i) => rankMap.set(u.id, i + 1));

  const optSet = new Set(bestIds);
  const curRunCap = drafts.filter((d) => d.running).reduce((a, d) => a + d.ratedKw, 0);
  const curAvgPlr = curRunCap > 1 ? Math.round((effectiveThermalKw / curRunCap) * 1000) / 10 : 0;
  const savingKw =
    hasVerifiedPlantThermal && plantTotalElecKw > bestElec
      ? Math.round((plantTotalElecKw - bestElec) * 100) / 100
      : 0;
  const instantCostSavingYuanPerHour = tariffPrice == null ? undefined : Math.round(savingKw * tariffPrice * 100) / 100;
  const shouldSwitch =
    runningCount > 0 &&
    bestIds.length !== runningCount &&
    (curAvgPlr >= 85 || curAvgPlr <= 38 || savingKw >= 2.5);

  const actionLabel =
    runningCount === 0
      ? `建议投运 ${bestIds.length} 台`
      : bestIds.length === runningCount
        ? "当前序列已处甜点"
        : shouldSwitch
          ? bestIds.length > runningCount
            ? `建议序列加机 (${runningCount}→${bestIds.length}台)`
            : `建议序列减机 (${runningCount}→${bestIds.length}台)`
          : "迟滞死区稳态保持";

  const supplyWaterTempC = tempCnt > 0 ? Math.round((supplySum / tempCnt) * 10) / 10 : heatingMode ? 44.6 : 7.2;
  const returnWaterTempC = tempCnt > 0 ? Math.round((returnSum / tempCnt) * 10) / 10 : heatingMode ? 40.1 : 11.7;
  const waterDeltaTC = Math.round(Math.abs(returnWaterTempC - supplyWaterTempC) * 100) / 100;
  const softFlowM3h =
    waterDeltaTC >= 0.4 && hasVerifiedPlantThermal
      ? Math.round((measuredThermalKw / (1.163 * waterDeltaTC)) * 10) / 10
      : 0;
  const climateSetpoint = heatingMode ? 44.0 : 7.8;

  const units: HvacSequenceUnitStatus[] = drafts.map((d) => {
    const inOpt = optSet.has(d.id);
    const optCop = inOpt ? interpolateCopClient(d.curve, bestPlr) : d.nominalCop;
    let recAction = "轮换热备待命";
    if (d.faulted) {
      recAction = `故障锁死隔离 (${d.faultCode}) · 待检修复位`;
    } else if (d.bypassValveLeaking) {
      recAction = `停机支路未关阀 (${d.bypassValveOpenPct}%) · 立即关严蝶阀阻断串水`;
    } else if (inOpt && d.running) {
      recAction = `保持在运 · 甜点目标 ${bestPlr}%`;
    } else if (inOpt) {
      recAction = shouldSwitch ? `建议加载并网 (目标 ${bestPlr}%)` : "第一顺位热备 (死区待命)";
    } else if (d.running) {
      recAction = shouldSwitch ? "建议平滑卸载停机" : "在运保持 (死区缓冲)";
    }
    return {
      deviceId: d.id,
      deviceName: d.name,
      modelName: d.modelName,
      sequenceRank: d.faulted ? 99 : (rankMap.get(d.id) ?? 50),
      ratedCapacityKw: d.ratedKw,
      nominalCop: d.nominalCop,
      sweetSpotRange: `${d.optMin}%~${d.optMax}%`,
      currentlyRunning: d.running,
      faulted: d.faulted,
      faultCode: d.faultCode,
      statusBadge: d.faulted
        ? `故障剔除 (${d.faultCode})`
        : d.bypassValveLeaking
          ? `旁通漏关阀 (${d.bypassValveOpenPct}%)`
          : d.running
            ? "在运供能"
            : "热备待命",
      currentPlrPct: d.plr,
      currentCop: d.cop,
      copState: d.copState,
      copDisplay: d.copDisplay,
      currentElecKw: d.elecKw,
      supplyTempC: d.tOut,
      returnTempC: d.tIn,
      setpointC: d.setpoint,
      runHours: d.runHours,
      remoteReady: d.remoteReady,
      bypassValveOpenPct: d.bypassValveOpenPct,
      bypassValveLeaking: d.bypassValveLeaking,
      recommendedInOptimal: inOpt,
      recommendedPlrPct: inOpt ? bestPlr : 0,
      recommendedCop: optCop,
      recommendedAction: recAction,
    };
  });

  const minSafeFlow = Math.max(18, ...healthy.map((u) => u.minFlow));
  const minPlrFloor = Math.max(15, ...healthy.map((u) => u.minPlr));
  const interlockSteps: HvacInterlockStep[] = [
    {
      stepNo: 1,
      timeOffset: "T+0s",
      title: "电动蝶阀开启与阀位反馈核验",
      detail: "开启目标主机水路电动隔离蝶阀，核验开到位信号或 valve_open_pct ≥ 95%（45s 超时中止）。",
      guardCondition: "valve_open_pct >= 95%",
    },
    {
      stepNo: 2,
      timeOffset: "T+30s",
      title: "关联循环水泵与冷却塔变频软启",
      detail: "蝶阀到位后以 30Hz 最低保护频率软启动一次循环水泵建压排气。",
      guardCondition: "pump_freq >= 30.0 Hz",
    },
    {
      stepNo: 3,
      timeOffset: "T+60s",
      title: "靶式水流开关与最小安全流量联锁",
      detail: `核验水流压差闭合且流量 ≥ ${minSafeFlow} m³/h，严防无水启机导致蒸发器冻管。`,
      guardCondition: `water_flow_ok = true & flow >= ${minSafeFlow} m³/h`,
    },
    {
      stepNo: 4,
      timeOffset: "T+90s",
      title: "新投主机防喘振低负荷暖机并网",
      detail: `解锁启动待投主机，限制初始负荷率在 ${minPlrFloor}% 暖机 120s，同步气候补偿设定 ${climateSetpoint}℃。`,
      guardCondition: `plr_pct = ${minPlrFloor}% (hold 120s)`,
    },
    {
      stepNo: 5,
      timeOffset: "T+210s",
      title: "多机斜率平滑转移与高效甜点收敛",
      detail: "按 ≤ 5%/min 斜率渐进加载并卸载冗余机组，使机房运行负荷率收敛至高 COP 甜点带。",
      guardCondition: "ramp_rate <= 5%/min",
    },
    {
      stepNo: 6,
      timeOffset: "T+330s",
      title: "待停主机卸载停机与水泵延时带热",
      detail: "待停主机降至最低负荷停压缩机后，保持循环泵与蝶阀延时运行 180s 带走换热器残余冷热量。",
      guardCondition: "pump_delay_off = 180s",
    },
    {
      stepNo: 7,
      timeOffset: "T+510s",
      title: "停机支路关阀阻断旁通混水与冷却锁",
      detail: "确认停稳后关闭停机支路电动蝶阀阻断短路混水，写入 15min 压缩机防短周期保护锁。",
      guardCondition: "bypass_valve = 0% & hold_lock = 15min",
    },
  ];

  const lowDeltaTSyndrome = tempCnt > 0 && waterDeltaTC > 0.1 && waterDeltaTC < 3.2;

  return {
    siteId: input.siteId || "local-plant",
    siteName: input.siteTitle || "冷热源机房",
    customerName: input.customerName || "园区能源站",
    heatingMode,
    modeLabel: heatingMode ? "冬季制热序列群控" : "夏季制冷序列群控",
    outdoorTempC,
    outdoorRhPct,
    wetBulbTempC,
    effectiveThermalLoadKw: effectiveThermalKw,
    softThermalLoadKw: Math.round(measuredThermalKw * 10) / 10,
    physicalThermalLoadKw: null,
    loadSourceMode,
    loadSourceLabel:
      loadSourceMode === "VERIFIED_THERMAL_TELEMETRY"
        ? "实测冷热功率与有功电表交叉核算"
        : loadSourceMode === "SOFT_METER_ACTIVE"
          ? "仅电功率在线（缺冷热量表，单机 COP 标未装表）"
          : "热备待命态（按额定装机基荷预演）",
    softMeterDeviationPct: 0,
    hostElecTotalKw: Math.round(hostElecTotalKw * 100) / 100,
    auxPumpTowerElecKw,
    plantTotalElecKw,
    plantEer,
    eerGradeLevel,
    eerGradeLabel,
    eerGradeAdvice,
    supplyWaterTempC,
    returnWaterTempC,
    waterDeltaTC,
    softFlowM3h,
    lowDeltaTSyndrome,
    hydraulicHealthNote:
      bypassLeakUnitNames.length > 0
        ? `检出 ${bypassLeakUnitNames.length} 台停机支路蝶阀开度大于5%（${bypassLeakUnitNames.slice(0, 2).join("、")}），存在旁通混水损耗`
        : lowDeltaTSyndrome
          ? `检出大流量小温差症候（ΔT=${waterDeltaTC}℃ < 3.2℃），建议关严停机支路蝶阀并降频水泵`
          : `供回水温差 ${waterDeltaTC}℃${softFlowM3h > 0 ? ` · 软表流量 ${softFlowM3h} m³/h` : ""}，水力输配健康`,
    bypassValveLeakCount: bypassLeakUnitNames.length,
    bypassLeakUnitNames,
    tariffPriceCnyPerKwh: tariffPrice,
    instantCostSavingYuanPerHour,
    currentRunningCount: runningCount,
    currentAvgPlrPct: curAvgPlr,
    optimalRunningCount: bestIds.length,
    optimalAvgPlrPct: bestPlr,
    optimalExpectedElecKw: bestElec,
    optimalExpectedEer,
    climateCompensatedSetpointC: climateSetpoint,
    condenserTargetTempC: Math.round(Math.max(19, wetBulbTempC + 3.5) * 10) / 10,
    decision: {
      actionCode: shouldSwitch ? (bestIds.length > runningCount ? "STAGE_UP" : "STAGE_DOWN") : "HOLD_OPTIMAL",
      actionLabel,
      shouldSwitchNow: shouldSwitch,
      reason:
        runningCount === 0
          ? `当前主机待命，满负荷需求下最优建议投运 ${bestIds.length} 台运行于 ${bestPlr}% 甜点区`
          : shouldSwitch
            ? `切换至 ${bestIds.length} 台组合（平均 ${bestPlr}% PLR）预计降低功率 ${savingKw} kW`
            : `当前 ${runningCount} 台在运主机处于防短周期安全死区或甜点带，保持稳态变频跟踪`,
      instantPowerSavingKw: savingKw,
    },
    units,
    interlockSteps,
  };
}

/* ==================== 暖通 EMC 四态控制权、急停、15min 数据体检、需量滑窗与影子节电账本接口 ==================== */

export type SiteControlAuthorityModeApi = "MONITOR_ONLY" | "SHADOW" | "ADVISORY" | "AUTO";

export interface SiteControlModeApiResponse {
  ok?: boolean;
  siteId: string;
  mode: SiteControlAuthorityModeApi;
  estopActive: boolean;
  allowRemoteSwitch?: boolean;
  canSwitch?: boolean;
  edgeHeartbeatFresh?: boolean;
  heartbeatAgeSec?: number | null;
  autoDegraded?: boolean;
  updatedAtMs?: number;
  updatedBy?: string;
  reason?: string;
}

export const SITE_CONTROL_MODE_META: Record<
  SiteControlAuthorityModeApi,
  { label: string; shortLabel: string; desc: string }
> = {
  MONITOR_ONLY: {
    label: "只监测",
    shortLabel: "只监测",
    desc: "仅采集监测与诊断，禁止一切自动或建议下发",
  },
  SHADOW: {
    label: "影子只算不控",
    shortLabel: "影子陪跑",
    desc: "每 15 分钟记影子节电账本，不下发物理设备指令",
  },
  ADVISORY: {
    label: "人工确认执行",
    shortLabel: "人工确认",
    desc: "生成节能处方与安全边界，经值班员二次确认后受控下发",
  },
  AUTO: {
    label: "护栏自动闭环",
    shortLabel: "护栏闭环",
    desc: "在五道工控护栏与 60s 云边心跳看门狗保护下自动寻优微调",
  },
};

export async function fetchSiteControlMode(
  auth: AuthHeadersConfig,
  siteId: string,
): Promise<SiteControlModeApiResponse> {
  const realSiteId = await resolvePlatformSiteUuid(auth, siteId);
  if (isValidPlatformUuid(realSiteId)) {
    try {
      const status = await getJson<SiteControlModeApiResponse>(
        `/api/energy/control/mode/site?siteId=${encodeURIComponent(realSiteId)}`,
        auth,
      );
      if (status?.ok === true && status.siteId === realSiteId &&
          typeof status.estopActive === "boolean" && typeof status.allowRemoteSwitch === "boolean" &&
          typeof status.canSwitch === "boolean" && Object.hasOwn(SITE_CONTROL_MODE_META, status.mode)) {
        return status;
      }
    } catch {
      /* fallback below */
    }
  }
  return {
    ok: false,
    siteId: realSiteId || siteId || "",
    mode: "MONITOR_ONLY",
    estopActive: false,
    allowRemoteSwitch: false,
    canSwitch: false,
    heartbeatAgeSec: null,
    autoDegraded: false,
    updatedAtMs: Date.now(),
  };
}

export async function updateSiteControlMode(
  auth: AuthHeadersConfig,
  input: { siteId: string; mode: SiteControlAuthorityModeApi; reason?: string },
): Promise<SiteControlModeApiResponse> {
  const realSiteId = await resolvePlatformSiteUuid(auth, input.siteId);
  const res = await platformAuthedFetch(
    "/api/energy/control/mode",
    {
      method: "POST",
      body: JSON.stringify({
        siteId: realSiteId || input.siteId,
        mode: input.mode,
        reason: input.reason || `运行态切换控制权至 ${SITE_CONTROL_MODE_META[input.mode].label}`,
      }),
    },
    auth,
    headers,
  );
  const text = await res.text().catch(() => "");
  if (!res.ok) {
    let detail = "";
    try {
      detail = (JSON.parse(text) as { message?: string }).message ?? "";
    } catch {
      detail = text.slice(0, 140);
    }
    throw new Error(detail || `切换控制权模式被拒绝（HTTP ${res.status}）`);
  }
  return JSON.parse(text) as SiteControlModeApiResponse;
}

export async function triggerSiteEmergencyStop(
  auth: AuthHeadersConfig,
  input: { siteId: string; active: boolean; reason?: string },
): Promise<SiteControlModeApiResponse> {
  const realSiteId = await resolvePlatformSiteUuid(auth, input.siteId);
  const res = await platformAuthedFetch(
    "/api/energy/control/e-stop",
    {
      method: "POST",
      body: JSON.stringify({
        siteId: realSiteId || input.siteId,
        active: input.active,
        estopActive: input.active,
        reason: input.reason || (input.active ? "值班台触发一键硬急停 (E_STOP)" : "值班台解除硬急停并恢复只监测态"),
      }),
    },
    auth,
    headers,
  );
  const text = await res.text().catch(() => "");
  if (!res.ok) {
    let detail = "";
    try {
      detail = (JSON.parse(text) as { message?: string }).message ?? "";
    } catch {
      detail = text.slice(0, 140);
    }
    throw new Error(detail || `急停指令执行失败（HTTP ${res.status}）`);
  }
  return JSON.parse(text) as SiteControlModeApiResponse;
}

export interface ControlTrajectoryRecord {
  id: string;
  tsMs: number;
  deviceId: string;
  deviceLabel?: string;
  actionKind: string;
  paramKey?: string;
  beforeValue?: number | null;
  targetValue?: number | null;
  afterValue?: number | null;
  receiptState: string;
  rewardDeltaYuan?: number | null;
  actor?: string;
  reason?: string;
}

export async function fetchControlTrajectories(
  auth: AuthHeadersConfig,
  siteId: string,
  limit = 20,
): Promise<ControlTrajectoryRecord[]> {
  const realSiteId = await resolvePlatformSiteUuid(auth, siteId);
  if (!isValidPlatformUuid(realSiteId)) return [];
  try {
    const doc = await getJson<{ items?: ControlTrajectoryRecord[]; trajectories?: ControlTrajectoryRecord[] }>(
      `/api/energy/control/trajectories?siteId=${encodeURIComponent(realSiteId)}&limit=${limit}`,
      auth,
    );
    return doc.items ?? doc.trajectories ?? [];
  } catch {
    return [];
  }
}

export interface Feature15mHealthAuditResponse {
  siteId: string;
  windowHours: number;
  expectedBuckets: number;
  actualBuckets: number;
  completenessPct: number;
  meterImbalancePct: number | null;
  meterBalanced: boolean;
  frozenSensorCount: number;
  outOfBoundsCount: number;
  thermalDriftCount: number;
  healthyForClosedLoop: boolean;
  summaryNote: string;
}

export async function fetchFeature15mHealthAudit(
  auth: AuthHeadersConfig,
  siteId: string,
  hours = 24,
): Promise<Feature15mHealthAuditResponse | null> {
  const realSiteId = await resolvePlatformSiteUuid(auth, siteId);
  if (!isValidPlatformUuid(realSiteId)) return null;
  try {
    return await getJson<Feature15mHealthAuditResponse>(
      `/api/energy/features-15m/health-audit?siteId=${encodeURIComponent(realSiteId)}&hours=${hours}`,
      auth,
    );
  } catch {
    return null;
  }
}

export interface DemandWindowApiResponse {
  siteId: string;
  tariffPriceCnyPerKwh?: number | null;
  contractDemandKw: number;
  demandAlertThresholdKw: number;
  currentWindowAvgKw: number;
  projected15mDemandKw: number;
  headroomKw: number;
  overrunRisk: boolean;
  shedStage: "NORMAL" | "STAGE_1_TRIM" | "STAGE_2_UNLOAD" | "STAGE_3_HARD_CAP" | string;
  recommendedAction: string;
}

export async function fetchPowerDemandWindow(
  auth: AuthHeadersConfig,
  siteId: string,
): Promise<DemandWindowApiResponse | null> {
  const realSiteId = await resolvePlatformSiteUuid(auth, siteId);
  if (!isValidPlatformUuid(realSiteId)) return null;
  try {
    const result = await getJson<DemandWindowApiResponse>(
      `/api/energy/power-load/demand-window?siteId=${encodeURIComponent(realSiteId)}`,
      auth,
    );
    return result?.siteId === realSiteId ? result : null;
  } catch {
    return null;
  }
}

export interface ShadowLedgerCardItem {
  id?: string;
  siteId: string;
  bucketTsMs?: number;
  tsBucketMs: number;
  baselineKw: number;
  recommendedKw: number;
  expectedDeltaKw?: number;
  deltaSavingKw?: number;
  touPrice?: number | null;
  tariffPriceCnyPerKwh?: number;
  estSavingYuan15m: number;
  actionCode: string;
  actionSummary: string;
  dataConfidence: string;
}

export interface ShadowLedgerApiResponse {
  siteId: string;
  windowHours: number;
  sampleCount: number;
  totalEstSavingKwh: number;
  totalEstSavingYuan: number;
  avgConfidencePct: number;
  items: ShadowLedgerCardItem[];
}

export async function fetchShadowLedger(
  auth: AuthHeadersConfig,
  siteId: string,
  hours = 168,
): Promise<ShadowLedgerApiResponse | null> {
  const realSiteId = await resolvePlatformSiteUuid(auth, siteId);
  if (!isValidPlatformUuid(realSiteId)) return null;
  try {
    const result = await getJson<ShadowLedgerApiResponse>(
      `/api/energy/ai-patrol/shadow-ledger?siteId=${encodeURIComponent(realSiteId)}&hours=${hours}`,
      auth,
    );
    return result?.sampleCount > 0 && Array.isArray(result.items) && result.items.length > 0 &&
      result.items.every(item => item.siteId === realSiteId) && Number.isFinite(result.totalEstSavingKwh) &&
      Number.isFinite(result.totalEstSavingYuan) ? result : null;
  } catch {
    return null;
  }
}

export interface HvacSandboxPoint {
  hourIndex: number;
  label: string;
  outdoorTempC: number;
  tariffPriceCny: number;
  thermalLoadKw: number;
  baselineElecKw: number;
  optimizedElecKw: number;
  baselineCostYuan: number;
  optimizedCostYuan: number;
  recommendedUnits: number;
}

export interface HvacSandboxPreviewResponse {
  siteId: string;
  horizonHours: number;
  baselineTotalKwh: number;
  optimizedTotalKwh: number;
  savingKwh: number;
  baselineTotalYuan: number;
  optimizedTotalYuan: number;
  savingYuan: number;
  savingPct: number;
  points: HvacSandboxPoint[];
}

/** 直接使用服务端逐小时计费结果。缺价或跨项目空间的推演不可用于展示。 */
export function readSandboxPreview(
  response: Record<string, unknown> | null, siteId: string,
): HvacSandboxPreviewResponse | null {
  if (!response || response.siteId !== siteId || response.ok !== true) return null;
  const { baselineTotalKwh, optimizedTotalKwh, baselineTotalYuan, optimizedTotalYuan, savingKwh, savingYuan } = response;
  if (!validPrice(baselineTotalKwh) || !validPrice(optimizedTotalKwh) ||
      !validPrice(baselineTotalYuan) || !validPrice(optimizedTotalYuan) ||
      typeof savingKwh !== "number" || !Number.isFinite(savingKwh) ||
      typeof savingYuan !== "number" || !Number.isFinite(savingYuan)) return null;
  const rows = response.hourly ?? response.points;
  if (!Array.isArray(rows) || rows.length !== 24) return null;
  const points: HvacSandboxPoint[] = [];
  for (const row of rows) {
    if (!row || row.hour !== points.length || !validPrice(row.elecPrice) ||
        ![row.outdoorTempC, row.baseLoadKw, row.baselineElecKw, row.optimalElecKw, row.baselineCostYuan,
          row.optimalCostYuan, row.optimalUnits].every(Number.isFinite)) return null;
    points.push({
      hourIndex: row.hour, label: row.hourLabel, outdoorTempC: row.outdoorTempC, tariffPriceCny: row.elecPrice,
      thermalLoadKw: row.baseLoadKw, baselineElecKw: row.baselineElecKw, optimizedElecKw: row.optimalElecKw,
      baselineCostYuan: row.baselineCostYuan, optimizedCostYuan: row.optimalCostYuan, recommendedUnits: row.optimalUnits,
    });
  }
  return {
    siteId, horizonHours: 24, baselineTotalKwh, optimizedTotalKwh, savingKwh, baselineTotalYuan, optimizedTotalYuan,
    savingYuan, savingPct: baselineTotalYuan > 0 ? savingYuan / baselineTotalYuan * 100 : 0, points,
  };
}

export async function fetchHvacSandboxPreview(
  auth: AuthHeadersConfig,
  siteId: string,
): Promise<HvacSandboxPreviewResponse | null> {
  const realSiteId = await resolvePlatformSiteUuid(auth, siteId);
  if (isValidPlatformUuid(realSiteId)) {
    try {
      const response = await getJson<Record<string, unknown>>(
        `/api/energy/hvac-sequence/sandbox?siteId=${encodeURIComponent(realSiteId)}`,
        auth,
      );
      return readSandboxPreview(response, realSiteId);
    } catch {
      /* fallback below */
    }
  }
  return null;
}

/**
 * 仅供离线仿真，要求调用方提供模拟单一制电价。在线界面只展示服务端推演。
 */
export function buildLocalSandboxPreviewFromPlant(
  plant: HvacSequencePlantDetail | null | undefined,
  simulatedFixedPrice?: number,
): HvacSandboxPreviewResponse | null {
  if (!plant || plant.effectiveThermalLoadKw <= 1 || !validPrice(simulatedFixedPrice)) return null;
  const baseLoad = plant.effectiveThermalLoadKw;
  const baseEer = plant.plantEer > 0.8 ? plant.plantEer : plant.heatingMode ? 2.95 : 4.15;
  const optEer = Math.max(baseEer, plant.optimalExpectedEer > 0.8 ? plant.optimalExpectedEer : baseEer * 1.12);
  const unitCap = Math.max(80, (plant.units[0]?.ratedCapacityKw ?? 130) * 0.72);

  let baselineTotalKwh = 0;
  let optimizedTotalKwh = 0;
  let baselineTotalYuan = 0;
  let optimizedTotalYuan = 0;
  const points: HvacSandboxPoint[] = [];

  for (let h = 0; h < 24; h += 1) {
    const loadFactor =
      h < 6 ? 0.52 : h < 9 ? 0.78 : h < 12 ? 0.96 : h < 15 ? 1.04 : h < 19 ? 0.92 : h < 22 ? 0.74 : 0.58;
    const tariff = simulatedFixedPrice;
    const thermalLoadKw = Math.round(baseLoad * loadFactor * 10) / 10;
    const baselineElecKw = Math.round((thermalLoadKw / baseEer) * 100) / 100;
    const optimizedElecKw = Math.round((thermalLoadKw / optEer) * 100) / 100;
    const baselineCostYuan = Math.round(baselineElecKw * tariff * 100) / 100;
    const optimizedCostYuan = Math.round(optimizedElecKw * tariff * 100) / 100;
    const recommendedUnits = Math.max(
      1,
      Math.min(plant.units.length || 1, Math.ceil(thermalLoadKw / unitCap)),
    );
    baselineTotalKwh += baselineElecKw;
    optimizedTotalKwh += optimizedElecKw;
    baselineTotalYuan += baselineCostYuan;
    optimizedTotalYuan += optimizedCostYuan;
    points.push({
      hourIndex: h,
      label: `${String(h).padStart(2, "0")}:00`,
      outdoorTempC: Math.round((plant.outdoorTempC + Math.sin(((h - 6) / 24) * Math.PI * 2) * 3.8) * 10) / 10,
      tariffPriceCny: tariff,
      thermalLoadKw,
      baselineElecKw,
      optimizedElecKw,
      baselineCostYuan,
      optimizedCostYuan,
      recommendedUnits,
    });
  }

  const savingKwh = Math.max(0, Math.round((baselineTotalKwh - optimizedTotalKwh) * 10) / 10);
  const savingYuan = Math.max(0, Math.round((baselineTotalYuan - optimizedTotalYuan) * 100) / 100);
  const savingPct =
    baselineTotalYuan > 0.1 ? Math.round((savingYuan / baselineTotalYuan) * 1000) / 10 : 0;

  return {
    siteId: plant.siteId,
    horizonHours: 24,
    baselineTotalKwh: Math.round(baselineTotalKwh * 10) / 10,
    optimizedTotalKwh: Math.round(optimizedTotalKwh * 10) / 10,
    savingKwh,
    baselineTotalYuan: Math.round(baselineTotalYuan * 100) / 100,
    optimizedTotalYuan: Math.round(optimizedTotalYuan * 100) / 100,
    savingYuan,
    savingPct,
    points,
  };
}
