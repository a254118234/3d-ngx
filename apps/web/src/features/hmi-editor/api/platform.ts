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
  const res = await fetch(url, { headers: headers(auth), cache: "no-store" });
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

/** 某场站下的设备（单页）。 */
export function fetchPlatformDevices(
  auth: AuthHeadersConfig,
  siteId: string,
  options: { nameFilter?: string; pageSize?: number; page?: number } = {},
): Promise<TbSiteDevicesResponse> {
  const search = new URLSearchParams({ siteId });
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
export function fetchPlatformMetricParams(
  auth: AuthHeadersConfig,
  siteId: string,
): Promise<TbMetricParamsResponse> {
  const search = new URLSearchParams({ siteId, energyOnly: "true" });
  return getJson<TbMetricParamsResponse>(`/api/energy/metric-params?${search.toString()}`, auth);
}

/**
 * 场站下的分组清单。
 *
 * `viewType` 决定按哪个维度切：`item` 用能分项 / `area` 区域 /
 * `nature` 用能性质 / `space` 空间位置。物理结构视图没有分组维度，
 * 返回的 `dimension` 是 false 且 `options` 为空 —— 调用方据此隐藏分组下拉。
 */
export function fetchPlatformScopeOptions(
  auth: AuthHeadersConfig,
  siteId: string,
  viewType = "item",
): Promise<TbScopeOptionsResponse> {
  const search = new URLSearchParams({ siteId, viewType });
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
  if (!groupId) return candidates;
  const deviceIds = new Set<string>();
  const visitedAssets = new Set<string>();
  let frontier = [groupId];
  let depth = 0;

  while (frontier.length > 0 && depth < 8) {
    depth += 1;
    const batch = frontier.filter((id) => Boolean(id) && !visitedAssets.has(id));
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
        } else if (toType === "ASSET" && !visitedAssets.has(toId)) {
          frontier.push(toId);
        }
      }
    }
  }

  return candidates.filter((device) => deviceIds.has(device.id));
}

const UUID_CHECK_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-/i;
const resolvedSiteUuidCache = new Map<string, string>();

/** 将种子场站别名（如 asset-park-001）自动解析为 Guard 平台真实场站 UUID（如 mig-asset-park-001 -> ea4dfa00-...） */
export async function resolvePlatformSiteUuid(
  auth: AuthHeadersConfig,
  siteId: string,
  siteName?: string,
): Promise<string> {
  if (!siteId || UUID_CHECK_RE.test(siteId)) return siteId;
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
    if (hit?.id?.id) {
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
  const effectiveGroupId = !groupId || groupId === siteId ? "" : groupId;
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
  const effectiveGroupId = !groupId || groupId === siteId ? "" : groupId;
  try {
    const qs = new URLSearchParams({
      siteId: realSiteId,
      ...(effectiveGroupId ? { groupId: effectiveGroupId } : {}),
      viewType: viewType || "space",
    });
    const res = await getJson<{ data?: Array<{ id: string; name?: string; label?: string; type?: string }> }>(
      `/api/energy/scoped-assets?${qs.toString()}`,
      auth,
    );
    if (Array.isArray(res.data) && res.data.length > 0) {
      return res.data.map((a) => ({
        id: a.id,
        name: a.name || a.id,
        label: a.label || a.name || a.id,
        type: a.type || "ASSET",
        entityType: "ASSET",
      }));
    }
  } catch {
    /* 回退标准 scope-options 树筛选 */
  }

  try {
    const scope = await fetchPlatformScopeOptions(auth, realSiteId, viewType || "space");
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

/** 按大屏创建时选定的「场站 + 具体分组」严格拉取该范围内的活动告警列表。 */
export async function fetchScopedPlatformAlarms(
  auth: AuthHeadersConfig,
  siteId: string,
  groupId?: string,
  viewType = "space",
  candidateIds?: ReadonlySet<string>,
): Promise<TbPlatformAlarm[]> {
  if (!siteId) return [];
  try {
    const qs = new URLSearchParams({
      limit: "20",
      siteId,
      ...(groupId ? { groupId } : {}),
      viewType: viewType || "space",
    });
    const raw = await getJson<
      | Array<Record<string, unknown>>
      | { data?: Array<Record<string, unknown>> }
    >(`/api/alarms?${qs.toString()}`, auth);
    const list = Array.isArray(raw) ? raw : Array.isArray(raw?.data) ? raw.data : [];
    const normalized: TbPlatformAlarm[] = [];
    for (const item of list) {
      const rawId = item.id as string | { id?: string } | undefined;
      const id = typeof rawId === "string" ? rawId : rawId?.id || "";
      const origObj = item.originator as { entityType?: string; id?: string } | undefined;
      const origId = String(origObj?.id || item.originator_id || "");
      if (!origId) continue;
      if (candidateIds && candidateIds.size > 0 && !candidateIds.has(origId)) {
        continue;
      }
      const details = (item.details as Record<string, unknown> | undefined) ?? {};
      const typeStr = String(item.type || "运行告警");
      const msg = String(details.message || details.description || typeStr);
      normalized.push({
        id: id || `alm-${origId}-${normalized.length}`,
        originatorId: origId,
        originatorEntityType: origObj?.entityType === "ASSET" ? "ASSET" : "DEVICE",
        originatorName: String(item.originatorName || origId),
        type: typeStr,
        severity: String(item.severity || "MAJOR").toUpperCase(),
        status: String(item.status || "ACTIVE_UNACK"),
        startTs: Number(item.start_ts || item.startTs || item.createdTime || Date.now()),
        message: msg,
      });
    }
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

/** 按 ThingsBoard 标准 RPC 通道向目标设备（含网关代理子设备）下发控制指令 */
export async function executeTbDeviceRpc(
  auth: AuthHeadersConfig,
  deviceId: string,
  method: string,
  params: Record<string, unknown> = {},
  timeout = 5000,
): Promise<void> {
  const res = await fetch(`/api/plugins/rpc/oneway/${deviceId}`, {
    method: "POST",
    headers: headers(auth),
    body: JSON.stringify({ method, params, timeout }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`RPC 下发失败 HTTP ${res.status}${text ? `: ${text.slice(0, 160)}` : ""}`);
  }
}


/** 向 Guard 平台指定设备或资产写入服务端/共享属性（用于设定点、工艺参数下发） */
export async function writeTbEntityAttributes(
  auth: AuthHeadersConfig,
  entityType: "DEVICE" | "ASSET",
  entityId: string,
  scope: "SERVER_SCOPE" | "SHARED_SCOPE",
  payload: Record<string, unknown>,
): Promise<void> {
  const res = await fetch(`/api/plugins/telemetry/${entityType}/${entityId}/attributes/${scope}`, {
    method: "POST",
    headers: headers(auth),
    body: JSON.stringify(payload),
  });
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
  // Always ensure the baseline 3D & 2D companion screens are available for cross-dimensional jump
  const builtins: JumpableScreenOption[] = [
    { id: "7ab70310-ef37-11f1-ab10-4ba0b32640cd", title: "天骄科技园 · 9台开利风冷热泵群三维孪生", screenKind: "3d" },
    { id: "hmi-tianjiao-heatpump-2d", title: "天骄科技园 · 风冷热泵冷热机柜组（二维组态）", screenKind: "2d" },
    { id: "7eb44bf0-ef85-11f1-ab10-4ba0b32640cd", title: "山西省第五人民医院 · 全院区三维总览", screenKind: "3d" },
    { id: "7b24b900-ef37-11f1-ab10-4ba0b32640cd", title: "山西省第五人民医院 · 10号楼地下冷热源机房", screenKind: "3d" },
    { id: "hmi-sx5h-basement-2d", title: "山西省第五人民医院 · 10号楼地下冷热源机房（二维组态）", screenKind: "2d" },
  ];
  for (const b of builtins) {
    if (!seen.has(b.id)) {
      seen.add(b.id);
      out.push(b);
    }
  }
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
  return out;
}

export type ControlReceiptState =
  | "accepted"
  | "transitioning"
  | "confirmed"
  | "timeout_unchanged"
  | "unverifiable"
  | "rejected"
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
    telemetryAliases: ["chilled_water_setpoint", "chilled_supply_temp", "cool_setpoint_c", "supply_temp", "outlet_water_temp_c"],
  },
  {
    key: "heating_water_setpoint",
    label: "采暖热水供水设定温度",
    unit: "°C",
    safeMin: 36.0,
    safeMax: 58.0,
    maxStepDelta: 3.0,
    readbackTolerance: 0.8,
    rpcMethod: "setHeatingWaterSetpoint",
    physicsNote: "热泵/锅炉冷凝供水温度每合理降低 1°C，制热 COP 提升约 2.5%~3.2%",
    telemetryAliases: ["heating_water_setpoint", "hot_water_temp", "heat_setpoint_c", "supply_temp", "outlet_water_temp_c"],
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
    telemetryAliases: ["pump_freq_setpoint", "freq_setpoint", "frequency", "freq", "vfd_freq_hz"],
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

let cachedTuningSpecs: TuningParameterSpec[] | null = null;

/**
 * 加载五道护栏受控参数微调白名单规格（GET /api/energy/control/tuning-specs）。
 */
export async function fetchControlTuningSpecs(
  auth: AuthHeadersConfig,
): Promise<TuningParameterSpec[]> {
  if (cachedTuningSpecs && cachedTuningSpecs.length > 0) {
    return cachedTuningSpecs;
  }
  try {
    const doc = await getJson<{ specs?: TuningParameterSpec[] }>(
      "/api/energy/control/tuning-specs",
      auth,
    );
    if (Array.isArray(doc?.specs) && doc.specs.length > 0) {
      const aliasFallback = new Map(
        DEFAULT_CONTROL_TUNING_SPECS.map((s) => [s.key, s.telemetryAliases ?? [s.key]]),
      );
      cachedTuningSpecs = doc.specs.map((s) => ({
        ...s,
        telemetryAliases:
          Array.isArray(s.telemetryAliases) && s.telemetryAliases.length > 0
            ? s.telemetryAliases
            : aliasFallback.get(s.key) ?? [s.key],
      }));
      return cachedTuningSpecs;
    }
  } catch {
    // 离线或桥接模式回退至与后端 100% 同构的白名单契约
  }
  return [...DEFAULT_CONTROL_TUNING_SPECS];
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
  const res = await fetch("/api/energy/control/tune", {
    method: "POST",
    headers: headers(auth),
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
  });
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
      // 对供水温度类参数过滤明显不属于该季工况的读数（如用 45°C 热水读数去初始化 7°C 冷冻水）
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
 * 对纯计量表计/传感器返回空数组，避免给电表/温度计展示虚假调节滑块。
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

  const isPureMeterOrSensor =
    /(电表|电能表|水表|气表|燃气表|热量表|冷量表|蒸汽表|流量计|变送器|传感器|温度计|压力表|谐波|网关|meter|sensor|transmitter|gateway)/i.test(
      sig,
    ) && !/(泵|机|炉|塔|阀|变频|空调|新风|盘管|pump|chiller|boiler|vfd|ahu|fcu|pau)/i.test(sig);

  if (isPureMeterOrSensor) {
    return { applicable: [], primaryKey: null };
  }

  if (/(热泵|heat.?pump|30rq)/i.test(sig)) {
    const sup = Number(bucket?.supply_temp ?? bucket?.outlet_water_temp_c ?? NaN);
    const coolingNow = Number.isFinite(sup) && sup > 2 && sup < 20;
    const order = coolingNow
      ? ["chilled_water_setpoint", "heating_water_setpoint", "standby_eco_mode"]
      : ["heating_water_setpoint", "chilled_water_setpoint", "standby_eco_mode"];
    const list = pick(order);
    return { applicable: list, primaryKey: list[0]?.key ?? null };
  }
  if (/(泵|风机|冷却塔|变频|pump|fan|tower|vfd)/i.test(sig)) {
    const list = pick(["pump_freq_setpoint", "standby_eco_mode"]);
    return { applicable: list, primaryKey: list[0]?.key ?? null };
  }
  if (/(锅炉|换热|热力站|boiler|heat.?station|heat.?exchanger)/i.test(sig)) {
    const list = pick(["heating_water_setpoint", "standby_eco_mode"]);
    return { applicable: list, primaryKey: list[0]?.key ?? null };
  }
  if (/(冷机|冷水|离心机|螺杆机|磁悬浮|chiller|30rb)/i.test(sig)) {
    const list = pick(["chilled_water_setpoint", "standby_eco_mode"]);
    return { applicable: list, primaryKey: list[0]?.key ?? null };
  }
  if (/(空调|新风|盘管|多联机|ahu|fcu|pau|vav|hvac)/i.test(sig)) {
    const list = pick(["ac_temp_setpoint", "pump_freq_setpoint", "standby_eco_mode"]);
    return { applicable: list, primaryKey: list[0]?.key ?? null };
  }

  // 通用 PLC / 控制柜 / 未分类执行设备：开放全部白名单参数并优先匹配已有遥测的项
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
  const res = await fetch("/api/energy/control/switch", {
    method: "POST",
    headers: headers(auth),
    body: JSON.stringify({
      deviceId: input.deviceId,
      targetState: input.targetState,
      reason: input.reason || "值班受控启停",
      ...(input.sceneId ? { sceneId: input.sceneId } : {}),
    }),
  });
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
    const base = (import.meta.env.BASE_URL || "/").replace(/\/+$/, "");
    const res = await fetch(`${base}/dictionaries/metrics.dictionary.json`, { cache: "force-cache" });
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
