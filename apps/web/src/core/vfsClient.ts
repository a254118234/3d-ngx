import type { DashboardConfig, DataMode, DiffEntry, JsonPatchOp, UserRole } from "./schema";

export interface AuthHeadersConfig {
  role: UserRole;
  tenantId: string;
  customerId?: string | null;
  actor: string;
  token?: string | null;
}

export interface LoginSession {
  token?: string;
  refreshToken?: string;
  username: string;
  role: UserRole;
  authority?: string;
  tenant_id: string;
  customer_id: string | null;
  actor: string;
  display_name: string;
  default_dashboard_id: string | null;
}

export interface DashboardSummary {
  id: string;
  tenant_id: string;
  customer_id: string | null;
  title: string;
  kind: "template" | "instance" | "mirror";
  readonly: boolean;
  source_template_id: string | null;
  revision: number;
  updated_time: number;
}

export interface DashboardDetail extends DashboardSummary {
  configuration: DashboardConfig;
}

export interface SiteRegionItem {
  id: string;
  name: string;
  regionLabel: string;
  isFullSite: boolean;
  deviceCount: number;
  defaultSceneId: string;
}

export interface CustomerSiteItem {
  id: string;
  name: string;
  type: string;
  deviceCount: number;
  defaultSceneId: string;
  regions: SiteRegionItem[];
}

export interface TenantCustomerCard {
  id: string;
  title: string;
  industry: string;
  default_dashboard_id: string | null;
  default_dashboard_title: string | null;
  dashboard_count: number;
  sites: CustomerSiteItem[];
}

export interface SceneCatalogItem {
  id: string;
  name: string;
  modelType: "splat" | "glb";
  splatUrl: string;
  modelUrl: string;
}

export interface TenantSettings {
  llm_base_url: string;
  llm_api_key: string;
  llm_model: string;
}

export interface NormalRangeSpec {
  min?: number;
  max?: number;
  unit?: string;
  when?: string;
}

export interface StandardKeyItem {
  code: string;
  name: string;
  unit?: string;
  precision?: number;
  modbusReg?: string;
  diagnosis?: {
    normalRange?: NormalRangeSpec[];
    faultMeaning?: string;
    actions?: string[];
    faultCodes?: string[];
    docRef?: string;
  } | null;
}

export interface FaultCodeEntry {
  code: string;
  codes?: string[];
  category?: string;
  severity?: string;
  desc: string;
  analysis: string;
  solution: string;
  docRef?: string;
  modbusResetReg?: string;
}

export interface RuntimeDeviceMeta {
  id: string;
  name: string;
  label?: string | null;
  displayName: string;
  specNote?: string;
  type: string;
  controllable: boolean;
  capabilities: string[];
  setpointConfig?: {
    key: string;
    step: number;
    coolRange: [number, number];
    heatRange: [number, number];
  } | null;
  primaryKeys: string[];
  rpcMethods?: unknown[];
  measurePoints?: unknown[];
  modelId?: string | null;
  attributes: Record<string, unknown>;
}

export interface DashboardRuntimeContext {
  dashboardId: string;
  kind: string;
  readonly: boolean;
  customerId: string | null;
  scope: {
    siteId?: string | null;
    siteName?: string | null;
    rootAssetId?: string | null;
    regionLabel?: string;
  };
  siteAttrs: Record<string, unknown>;
  roles: Record<string, RuntimeDeviceMeta[]>;
  devices: Record<string, RuntimeDeviceMeta>;
  telemetryDict: Record<string, { label: string; unit: string; precision: number; category: string }>;
  standardKeys?: StandardKeyItem[];
  faultCodes?: FaultCodeEntry[];
  alarmCatalog?: Record<string, FaultCodeEntry>;
  bindingGaps: Array<{ role: string; name: string; blocksCard: boolean }>;
}

export interface SandboxWidgetOverride {
  id: string;
  dashboard_id: string;
  slot: "left" | "right";
  file_path: string;
  title: string;
  manifest: {
    bundleAlias?: string;
    requiredRoles?: string[];
    usesSiteAttrs?: string[];
  };
  source_code: string;
  revision: number;
}

export interface WidgetLibraryItem {
  id: string;
  plugin_id: string;
  fqn?: string;
  title: string;
  slot: "left" | "right";
  description: string;
  manifest: {
    bundleAlias?: string;
    requiredRoles?: string[];
    usesSiteAttrs?: string[];
  };
  source_code: string;
}

export interface CodeRevisionItem {
  id: string;
  dashboard_id: string;
  file_path: string;
  revision: number;
  summary: string;
  created_time: number;
}

export interface AlarmRecord {
  id: string;
  originator: { id: string; entityType: string };
  originatorName: string;
  type: string;
  severity: string;
  status: string;
  details?: { message?: string; code?: string; modbusResetReg?: string };
}

export interface DualTrackBuildResult {
  track: "l1_patch" | "l2_widget";
  dashboard_id: string;
  valid: boolean;
  summary: string;
  errors: string[];
  rationale?: string;
  patch?: JsonPatchOp[];
  diff?: DiffEntry[] | string;
  preview_config?: DashboardConfig | null;
  slot?: "left" | "right";
  file_path?: string;
  title?: string;
  manifest?: Record<string, unknown>;
  source_code?: string;
}

export interface AssetTreeNode {
  id: string;
  entity_type: "ASSET" | "DEVICE";
  name: string;
  type: string;
  label?: string | null;
  customer_id?: string | null;
  attributes: Record<string, unknown>;
  children: AssetTreeNode[];
}

export interface VfsTreeNode {
  path: string;
  name: string;
  kind: "dir" | "file";
  children?: VfsTreeNode[];
}

export interface AiProposalResult {
  dashboard_id: string;
  summary: string;
  rationale: string;
  patch: JsonPatchOp[];
  valid: boolean;
  validation_errors: string[];
  diff: DiffEntry[];
  preview_config: DashboardConfig | null;
}

export interface RevisionItem {
  id: string;
  dashboard_id: string;
  revision: number;
  patch_json: JsonPatchOp[];
  actor: string;
  summary: string;
  created_time: number;
}

function buildHeaders(auth: AuthHeadersConfig): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "X-TB-Role": auth.role,
    "X-TB-Tenant-Id": auth.tenantId,
    "X-TB-Actor": auth.actor,
  };
  if (auth.token) {
    headers["X-Authorization"] = `Bearer ${auth.token}`;
  }
  if (auth.customerId) {
    headers["X-TB-Customer-Id"] = auth.customerId;
  }
  return headers;
}

async function apiJson<T>(url: string, auth: AuthHeadersConfig, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      ...buildHeaders(auth),
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`HTTP ${res.status}: ${text}`);
  }
  return (await res.json()) as T;
}

const DEFAULT_SCENE_CATALOG: SceneCatalogItem[] = [
  { id: "scene-glb-park-001", name: "园区综合能源站 GLB 孪生场景", modelType: "glb", splatUrl: "", modelUrl: "/assets/models/tianjiao_park.glb" },
  { id: "scene-park-001", name: "全园冷热源拓扑总览场景", modelType: "splat", splatUrl: "/assets/splats/park_overview.splat", modelUrl: "" },
  { id: "scene-hospital-001", name: "院区风冷热泵机房场景", modelType: "splat", splatUrl: "/assets/splats/hospital_campus.splat", modelUrl: "" },
  { id: "scene-chiller-001", name: "热泵水力与防冻环路场景", modelType: "splat", splatUrl: "/assets/splats/chiller_plant.splat", modelUrl: "" },
];

const FALLBACK_HEAT_PUMP_TEMPLATES: DashboardSummary[] = [
  {
    id: "dash-tpl-energy-001",
    tenant_id: "tenant-001",
    customer_id: null,
    title: "风冷热泵冷热站群控标准模板",
    kind: "template",
    readonly: true,
    source_template_id: null,
    revision: 1,
    updated_time: 1732700000000,
  },
  {
    id: "dash-tpl-hydronic-001",
    tenant_id: "tenant-001",
    customer_id: null,
    title: "风冷热泵水力温差与冬季乙二醇防冻模板",
    kind: "template",
    readonly: true,
    source_template_id: null,
    revision: 1,
    updated_time: 1732700000000,
  },
  {
    id: "dash-tpl-compressor-diag-001",
    tenant_id: "tenant-001",
    customer_id: null,
    title: "风冷热泵涡旋压缩机与变频驱动诊断模板",
    kind: "template",
    readonly: true,
    source_template_id: null,
    revision: 1,
    updated_time: 1732700000000,
  },
];

async function safeApiJson<T>(url: string, auth: AuthHeadersConfig, init?: RequestInit): Promise<T | null> {
  try {
    return await apiJson<T>(url, auth, init);
  } catch {
    return null;
  }
}

function unwrapTbId(raw: unknown): string {
  if (typeof raw === "string") return raw.trim();
  if (raw && typeof raw === "object" && "id" in raw && typeof (raw as { id?: unknown }).id === "string") {
    return ((raw as { id: string }).id || "").trim();
  }
  return "";
}

function isEmptyTbCustomerId(cid: string | null | undefined): boolean {
  return !cid || cid.startsWith("13814000-");
}

export const studioApi = {
  login: async (username: string, password: string): Promise<LoginSession> => {
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { detail?: string; message?: string };
      throw new Error(data.detail || data.message || `登录失败 (${res.status})`);
    }
    const raw = (await res.json()) as Partial<LoginSession> & { token?: string; refreshToken?: string };
    if (raw.role && raw.tenant_id) {
      return raw as LoginSession;
    }
    // Pure ThingsBoard `/api/auth/login` returns `{token, refreshToken}` -> enrich via `GET /api/auth/user`
    const userRes = await fetch("/api/auth/user", {
      headers: raw.token ? { "X-Authorization": `Bearer ${raw.token}` } : {},
    });
    if (!userRes.ok) {
      throw new Error(`获取用户信息失败 (${userRes.status})`);
    }
    const u = (await userRes.json()) as {
      email?: string;
      name?: string;
      firstName?: string;
      lastName?: string;
      authority?: string;
      tenantId?: unknown;
      customerId?: unknown;
    };
    const role: UserRole = u.authority === "CUSTOMER_USER" ? "CUSTOMER_USER" : "TENANT_ADMIN";
    const tenantId = unwrapTbId(u.tenantId) || "tenant-001";
    const rawCid = unwrapTbId(u.customerId);
    const customerId = isEmptyTbCustomerId(rawCid) ? null : rawCid;
    const displayName = [u.firstName, u.lastName].filter(Boolean).join(" ").trim() || u.name || u.email || username;
    let defaultDashId: string | null = null;
    if (customerId && raw.token) {
      const defRes = await fetch(`/api/energy/customers/${encodeURIComponent(customerId)}/default-scene`, {
        headers: { "X-Authorization": `Bearer ${raw.token}` },
      }).catch(() => null);
      if (defRes?.ok) {
        const defJson = (await defRes.json().catch(() => ({}))) as { topologyId?: string };
        defaultDashId = defJson.topologyId || null;
      }
    }
    return {
      token: raw.token,
      refreshToken: raw.refreshToken,
      username: u.email || username,
      role,
      authority: u.authority || role,
      tenant_id: tenantId,
      customer_id: customerId,
      actor: u.email || username,
      display_name: displayName,
      default_dashboard_id: defaultDashId,
    };
  },

  getCoreDictionaries: (auth: AuthHeadersConfig) =>
    apiJson<{ version: number; standardKeys: StandardKeyItem[] }>("/api/energy/core-dictionaries", auth),

  getFaultCodes: (auth: AuthHeadersConfig, code?: string, deviceId?: string) => {
    const q = new URLSearchParams();
    if (code) q.set("code", code);
    if (deviceId) q.set("deviceId", deviceId);
    const qs = q.toString();
    return apiJson<{ total: number; items: FaultCodeEntry[] }>(`/api/energy/fault-codes${qs ? `?${qs}` : ""}`, auth);
  },

  listWidgetsBundles: (auth: AuthHeadersConfig) =>
    apiJson<Array<{ alias: string; title: string }>>("/api/widgetsBundles", auth),

  listDashboards: async (auth: AuthHeadersConfig): Promise<DashboardSummary[]> => {
    const isTenant = auth.role === "TENANT_ADMIN";
    const out: DashboardSummary[] = [];
    const seen = new Set<string>();
    const pushRow = (row: DashboardSummary) => {
      if (!row.id || seen.has(row.id)) return;
      seen.add(row.id);
      out.push(row);
    };

    if (isTenant) {
      const tplRes =
        (await safeApiJson<unknown>("/api/energy/scene-templates", auth)) ??
        (await safeApiJson<unknown>("/api/energy/scene-template-options", auth));
      const tplObj = tplRes && typeof tplRes === "object" ? (tplRes as Record<string, unknown>) : {};
      const tplItems = Array.isArray(tplRes)
        ? tplRes
        : Array.isArray(tplObj.items)
          ? tplObj.items
          : Array.isArray(tplObj.data)
            ? tplObj.data
            : [];
      for (const raw of tplItems) {
        const r = raw as Record<string, unknown>;
        const id = String(r.id || r.templateId || "").trim();
        if (!id) continue;
        pushRow({
          id,
          tenant_id: auth.tenantId,
          customer_id: null,
          title: String(r.label || r.displayName || r.name || r.title || id),
          kind: "template",
          readonly: true,
          source_template_id: null,
          revision: Number(r.revision || 1),
          updated_time: Date.now(),
        });
      }
    }

    const topoUrl = isTenant
      ? "/api/energy/topologies?page=0&pageSize=100&sceneInstance=true"
      : `/api/energy/topologies?page=0&pageSize=100&sceneInstance=true${auth.customerId ? `&customerId=${encodeURIComponent(auth.customerId)}` : ""}`;
    const topoRes = await safeApiJson<unknown>(topoUrl, auth);
    const topoObj = topoRes && typeof topoRes === "object" ? (topoRes as Record<string, unknown>) : {};
    const topoItems = Array.isArray(topoRes)
      ? topoRes
      : Array.isArray(topoObj.items)
        ? topoObj.items
        : Array.isArray(topoObj.data)
          ? topoObj.data
          : [];
    for (const raw of topoItems) {
      const r = raw as Record<string, unknown>;
      const id = String(r.id || "").trim();
      if (!id) continue;
      pushRow({
        id,
        tenant_id: auth.tenantId,
        customer_id: (r.customerId as string | null) ?? auth.customerId ?? null,
        title: String(r.name || r.title || id),
        kind: "instance",
        readonly: false,
        source_template_id: (r.templateId as string | null) ?? null,
        revision: Number(r.revision || 1),
        updated_time: Date.now(),
      });
    }

    // Fallback to ThingsBoard native `/api/tenant/dashboards` or `/api/customer/{id}/dashboards`
    if (out.length === 0) {
      const tbUrl = isTenant
        ? "/api/tenant/dashboards?pageSize=100&page=0"
        : `/api/customer/${encodeURIComponent(auth.customerId || "customer-001")}/dashboards?pageSize=100&page=0`;
      const tbPage = await safeApiJson<{ data?: Array<Record<string, unknown>> }>(tbUrl, auth);
      for (const d of tbPage?.data ?? []) {
        const id = unwrapTbId(d.id);
        if (!id) continue;
        const assigned = Array.isArray(d.assignedCustomers) ? (d.assignedCustomers[0] as Record<string, unknown> | undefined) : undefined;
        const assignedCid = assigned ? unwrapTbId(assigned.customerId) : "";
        const title = String(d.title || d.name || id);
        const isTpl = d.kind === "template" || Boolean(d.readonly) || title.startsWith("[模板]");
        pushRow({
          id,
          tenant_id: auth.tenantId,
          customer_id: assignedCid || (isTenant ? null : auth.customerId ?? null),
          title,
          kind: isTpl ? "template" : "instance",
          readonly: isTpl,
          source_template_id: (d.sourceTemplateId as string | null) ?? null,
          revision: Number(d.revision || 1),
          updated_time: Number(d.createdTime || Date.now()),
        });
      }
    }

    // Ensure Tenant Template Library always has baseline heat-pump templates even on a fresh bare ThingsBoard instance
    if (isTenant && !out.some((d) => d.kind === "template")) {
      for (const tpl of FALLBACK_HEAT_PUMP_TEMPLATES) {
        pushRow({ ...tpl, tenant_id: auth.tenantId });
      }
    }
    return out;
  },

  listTenantCustomers: async (auth: AuthHeadersConfig): Promise<TenantCustomerCard[]> => {
    const [custPage, dashes] = await Promise.all([
      safeApiJson<{ data?: Array<Record<string, unknown>> } | Array<Record<string, unknown>>>("/api/customers?pageSize=100&page=0", auth).then(
        async (res) => res ?? (await safeApiJson<{ data?: Array<Record<string, unknown>> } | Array<Record<string, unknown>>>("/api/tenant/customers?pageSize=100&page=0", auth)),
      ),
      studioApi.listDashboards(auth),
    ]);
    const rawRows = Array.isArray(custPage) ? custPage : (custPage?.data ?? []);
    const dashById = Object.fromEntries(dashes.map((d) => [d.id, d]));

    return await Promise.all(
      rawRows
        .map((r) => ({
          id: unwrapTbId(r.id),
          title: String(r.title || r.name || "未命名客户"),
          info: ((r.additionalInfo ?? r.additional_info ?? {}) as Record<string, unknown>) || {},
        }))
        .filter((c) => !isEmptyTbCustomerId(c.id))
        .map(async (c) => {
          const [assetsPage, devsPage, defScene] = await Promise.all([
            safeApiJson<{ data?: Array<Record<string, unknown>> }>(`/api/customer/${encodeURIComponent(c.id)}/assets?pageSize=100&page=0`, auth),
            safeApiJson<{ data?: Array<Record<string, unknown>> }>(`/api/customer/${encodeURIComponent(c.id)}/devices?pageSize=100&page=0`, auth),
            safeApiJson<{ topologyId?: string; name?: string }>(`/api/energy/customers/${encodeURIComponent(c.id)}/default-scene`, auth),
          ]);
          const assets = assetsPage?.data ?? [];
          const devs = devsPage?.data ?? [];
          const siteAssets = assets.filter((a) => {
            const t = String(a.type || "");
            return t === "综合能源园区" || t === "场站分组" || t === "site";
          });
          const chosenSites = siteAssets.length > 0 ? siteAssets : assets.slice(0, 1);
          const chosenIds = new Set(chosenSites.map((s) => unwrapTbId(s.id)));
          const subAssets = assets.filter((a) => !chosenIds.has(unwrapTbId(a.id)));

          const sites: CustomerSiteItem[] = chosenSites.map((s) => {
            const sid = unwrapTbId(s.id);
            const sname = String(s.label || s.name || sid);
            const stype = String(s.type || "综合能源园区");
            const regions: SiteRegionItem[] = [
              { id: sid, name: `${sname} · 全区总览`, regionLabel: "全区总览", isFullSite: true, deviceCount: devs.length, defaultSceneId: "scene-glb-park-001" },
              ...subAssets.map((sub) => {
                const rid = unwrapTbId(sub.id);
                const rname = String(sub.label || sub.name || rid);
                return { id: rid, name: rname, regionLabel: rname, isFullSite: false, deviceCount: devs.length, defaultSceneId: "scene-glb-park-001" };
              }),
            ];
            return { id: sid, name: sname, type: stype, deviceCount: devs.length, defaultSceneId: "scene-glb-park-001", regions };
          });

          const cDashes = dashes.filter((d) => d.kind === "instance" && d.customer_id === c.id);
          const defId = defScene?.topologyId || (c.info.defaultDashboardId as string | undefined) || cDashes[0]?.id || null;
          const defTitle = defId ? (dashById[defId]?.title ?? defScene?.name ?? null) : null;
          return {
            id: c.id,
            title: c.title,
            industry: String(c.info.industry || "风冷热泵与冷热源"),
            default_dashboard_id: defId,
            default_dashboard_title: defTitle,
            dashboard_count: cDashes.length,
            sites,
          };
        }),
    );
  },

  listSceneCatalog: async (auth: AuthHeadersConfig): Promise<SceneCatalogItem[]> => {
    const packRes = await safeApiJson<{ packs?: Array<{ id?: string; name?: string }> }>("/api/energy/topology-style-packs", auth);
    if (packRes?.packs?.length) {
      return DEFAULT_SCENE_CATALOG;
    }
    return DEFAULT_SCENE_CATALOG;
  },

  getTenantSettings: async (auth: AuthHeadersConfig): Promise<TenantSettings> => {
    const tid = auth.tenantId || "tenant-001";
    const attrs = await safeApiJson<Array<{ key: string; value: unknown }>>(
      `/api/plugins/telemetry/TENANT/${encodeURIComponent(tid)}/values/attributes/SERVER_SCOPE?keys=llm_base_url,llm_api_key,llm_model`,
      auth,
    );
    const kv = Object.fromEntries((attrs ?? []).map((a) => [a.key, String(a.value ?? "")]));
    return {
      llm_base_url: kv.llm_base_url || "https://api.deepseek.com/v1",
      llm_api_key: kv.llm_api_key || "",
      llm_model: kv.llm_model || "deepseek-chat",
    };
  },

  updateTenantSettings: async (settings: TenantSettings, auth: AuthHeadersConfig): Promise<{ status: string; settings: TenantSettings }> => {
    const tid = auth.tenantId || "tenant-001";
    await apiJson<unknown>(
      `/api/plugins/telemetry/TENANT/${encodeURIComponent(tid)}/attributes/SERVER_SCOPE`,
      auth,
      {
        method: "POST",
        body: JSON.stringify(settings),
      },
    );
    return { status: "ok", settings };
  },

  createCustomerDashboard: async (
    payload: {
      customer_id: string;
      template_id: string;
      title: string;
      site_id: string;
      site_name: string;
      root_asset_id: string;
      region: string;
      active_scene_id: string;
    },
    auth: AuthHeadersConfig,
  ) => {
    const topoCreated = await safeApiJson<{
      id: string;
      name?: string;
      title?: string;
      auto_bind_report?: { boundDeviceCount: number; roleSummary: Record<string, number> };
    }>("/api/energy/topologies", auth, {
      method: "POST",
      body: JSON.stringify({
        customerId: payload.customer_id,
        templateId: payload.template_id,
        name: payload.title,
        siteId: payload.site_id,
        siteName: payload.site_name,
        roots: payload.root_asset_id ? [payload.root_asset_id] : [],
        regionLabel: payload.region,
        activeSceneId: payload.active_scene_id,
        sceneInstance: true,
      }),
    });
    if (topoCreated?.id) {
      return {
        id: topoCreated.id,
        title: topoCreated.title || topoCreated.name || payload.title,
        auto_bind_report: topoCreated.auto_bind_report ?? { boundDeviceCount: 0, roleSummary: {} },
      };
    }
    const tbSaved = await apiJson<{ id: unknown; title?: string }>("/api/dashboard", auth, {
      method: "POST",
      body: JSON.stringify({
        title: payload.title,
        sourceTemplateId: payload.template_id,
        assignedCustomers: [{ customerId: { id: payload.customer_id, entityType: "CUSTOMER" } }],
        configuration: {
          schemaVersion: "2.0.0",
          meta: { name: payload.title, kind: "instance", readonly: false, revision: 1, sourceTemplateId: payload.template_id },
          scope: { siteId: payload.site_id, siteName: payload.site_name, rootAssetId: payload.root_asset_id, regionLabel: payload.region },
          widgets: [],
        },
      }),
    });
    return {
      id: unwrapTbId(tbSaved.id),
      title: tbSaved.title || payload.title,
      auto_bind_report: { boundDeviceCount: 0, roleSummary: {} },
    };
  },

  deleteDashboard: async (dashboardId: string, auth: AuthHeadersConfig) => {
    const topoDel = await safeApiJson<{ deleted?: boolean; ok?: boolean }>(
      `/api/energy/topologies/${encodeURIComponent(dashboardId)}`,
      auth,
      { method: "DELETE" },
    );
    if (!topoDel) {
      await apiJson<unknown>(`/api/dashboard/${encodeURIComponent(dashboardId)}`, auth, { method: "DELETE" });
    }
    return { deleted: true, id: dashboardId };
  },

  setCustomerDefaultDashboard: async (customerId: string, dashboardId: string, auth: AuthHeadersConfig) => {
    const res = await safeApiJson<{ topologyId?: string }>(
      `/api/energy/customers/${encodeURIComponent(customerId)}/default-scene`,
      auth,
      {
        method: "PUT",
        body: JSON.stringify({ topologyId: dashboardId }),
      },
    );
    if (!res) {
      await apiJson<unknown>(
        `/api/plugins/telemetry/CUSTOMER/${encodeURIComponent(customerId)}/attributes/SERVER_SCOPE`,
        auth,
        {
          method: "POST",
          body: JSON.stringify({ defaultSceneTopologyId: dashboardId }),
        },
      );
    }
    return { customer_id: customerId, default_dashboard_id: dashboardId, dashboard_title: dashboardId };
  },

  getDashboard: (dashboardId: string, auth: AuthHeadersConfig) =>
    apiJson<DashboardDetail>(`/api/dashboard/${encodeURIComponent(dashboardId)}`, auth),

  getRuntimeContext: (dashboardId: string, auth: AuthHeadersConfig) =>
    apiJson<DashboardRuntimeContext>(`/api/dashboard/${encodeURIComponent(dashboardId)}/runtime-context`, auth),

  cloneDashboard: (templateId: string, title: string, customerId: string, auth: AuthHeadersConfig) =>
    apiJson<DashboardDetail>(`/api/dashboard/${encodeURIComponent(templateId)}/clone`, auth, {
      method: "POST",
      body: JSON.stringify({ title, customer_id: customerId }),
    }),

  promoteToTemplate: (dashboardId: string, title: string, description: string, auth: AuthHeadersConfig) =>
    apiJson<{ template_id: string; title: string; copied_widget_count: number; copied_l2_plugin_count: number }>(
      `/api/ai-studio/dashboards/${encodeURIComponent(dashboardId)}/promote-template`,
      auth,
      {
        method: "POST",
        body: JSON.stringify({ title, description }),
      },
    ),

  dualTrackBuild: (
    dashboardId: string,
    prompt: string,
    track: "auto" | "l1_patch" | "l2_widget",
    auth: AuthHeadersConfig,
  ) =>
    apiJson<DualTrackBuildResult>(
      `/api/ai-studio/dashboards/${encodeURIComponent(dashboardId)}/build`,
      auth,
      {
        method: "POST",
        body: JSON.stringify({ prompt, track, slot: "auto" }),
      },
    ),

  listCodeOverrides: (dashboardId: string, auth: AuthHeadersConfig) =>
    apiJson<SandboxWidgetOverride[]>(
      `/api/ai-studio/dashboards/${encodeURIComponent(dashboardId)}/code/overrides`,
      auth,
    ),

  listCodeRevisions: (dashboardId: string, auth: AuthHeadersConfig) =>
    apiJson<CodeRevisionItem[]>(
      `/api/ai-studio/dashboards/${encodeURIComponent(dashboardId)}/code/revisions`,
      auth,
    ),

  applyCodeOverride: (
    dashboardId: string,
    payload: { slot: string; file_path: string; title: string; source_code: string; summary: string; manifest?: Record<string, unknown> },
    auth: AuthHeadersConfig,
  ) =>
    apiJson<{ id: string; revision: number; title: string }>(
      `/api/ai-studio/dashboards/${encodeURIComponent(dashboardId)}/code/apply`,
      auth,
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
    ),

  rollbackCodeOverride: (dashboardId: string, filePath: string, targetRevision: number, auth: AuthHeadersConfig) =>
    apiJson<{ revision: number; rolled_back_to: number }>(
      `/api/ai-studio/dashboards/${encodeURIComponent(dashboardId)}/code/rollback`,
      auth,
      {
        method: "POST",
        body: JSON.stringify({ file_path: filePath, target_revision: targetRevision }),
      },
    ),

  deleteCodeOverride: (dashboardId: string, filePath: string, auth: AuthHeadersConfig) =>
    apiJson<{ deleted: boolean }>(
      `/api/ai-studio/dashboards/${encodeURIComponent(dashboardId)}/code/overrides?file_path=${encodeURIComponent(filePath)}`,
      auth,
      { method: "DELETE" },
    ),

  listWidgetLibrary: (auth: AuthHeadersConfig) =>
    apiJson<WidgetLibraryItem[]>("/api/ai-studio/widget-library", auth),

  publishWidgetToLibrary: (dashboardId: string, filePath: string, auth: AuthHeadersConfig) =>
    apiJson<{ id: string; plugin_id: string; fqn?: string; title: string }>("/api/ai-studio/widget-library/publish", auth, {
      method: "POST",
      body: JSON.stringify({ dashboard_id: dashboardId, file_path: filePath }),
    }),

  installLibraryWidget: (dashboardId: string, pluginId: string, auth: AuthHeadersConfig) =>
    apiJson<{ id: string; title: string; revision: number }>(
      `/api/ai-studio/dashboards/${encodeURIComponent(dashboardId)}/widget-library/install`,
      auth,
      {
        method: "POST",
        body: JSON.stringify({ plugin_id: pluginId }),
      },
    ),

  sendDeviceRpc: (deviceId: string, method: string, params: Record<string, unknown>, auth: AuthHeadersConfig) =>
    apiJson<{ status: string; running: boolean; latest: Record<string, unknown> }>(
      `/api/rpc/twoway/${encodeURIComponent(deviceId)}`,
      auth,
      {
        method: "POST",
        body: JSON.stringify({ method, params }),
      },
    ),

  simulateFaultAlarm: (code: string, auth: AuthHeadersConfig) =>
    apiJson<{ alarmId: string; code: string; message: string }>(
      `/api/alarm/simulate?code=${encodeURIComponent(code)}`,
      auth,
      { method: "POST" },
    ),

  listAlarms: (auth: AuthHeadersConfig, limit = 12) =>
    apiJson<AlarmRecord[]>(`/api/alarms?limit=${limit}`, auth),

  ackAlarm: (alarmId: string, auth: AuthHeadersConfig) =>
    apiJson<{ id: string; status: string }>(`/api/alarm/${encodeURIComponent(alarmId)}/ack`, auth, { method: "POST" }),

  clearAlarm: (alarmId: string, auth: AuthHeadersConfig) =>
    apiJson<{ id: string; status: string }>(`/api/alarm/${encodeURIComponent(alarmId)}/clear`, auth, { method: "POST" }),

  getSnapshot: (dashboardId: string, auth: AuthHeadersConfig) =>
    apiJson<{ id: string; payload: { entities: Record<string, { name: string; latest: Record<string, Array<{ ts: number; value: unknown }>> }> } }>(
      `/api/dashboard/${encodeURIComponent(dashboardId)}/snapshot`,
      auth,
    ),

  switchDataMode: (dashboardId: string, dataMode: DataMode, auth: AuthHeadersConfig) =>
    apiJson<{ dashboard_id: string; dataMode: DataMode; revision: number }>(
      `/api/dashboard/${encodeURIComponent(dashboardId)}/data-mode?dataMode=${dataMode}`,
      auth,
      { method: "POST" },
    ),

  getAssetTree: (auth: AuthHeadersConfig) => apiJson<AssetTreeNode[]>("/api/assets/tree", auth),

  getLatestTelemetry: (entityId: string, keys: string[], auth: AuthHeadersConfig) =>
    apiJson<Record<string, Array<{ ts: number; value: unknown }>>>(
      `/api/plugins/telemetry/DEVICE/${encodeURIComponent(entityId)}/values/timeseries?keys=${encodeURIComponent(keys.join(","))}`,
      auth,
    ),

  getHistoryTelemetry: (entityId: string, keys: string[], startTs: number, endTs: number, auth: AuthHeadersConfig) =>
    apiJson<Record<string, Array<{ ts: number; value: unknown }>>>(
      `/api/plugins/telemetry/DEVICE/${encodeURIComponent(entityId)}/values/timeseries?keys=${encodeURIComponent(keys.join(","))}&startTs=${startTs}&endTs=${endTs}`,
      auth,
    ),

  getVfsTree: (dashboardId: string, auth: AuthHeadersConfig) =>
    apiJson<VfsTreeNode>(`/api/ai-studio/dashboards/${encodeURIComponent(dashboardId)}/vfs/tree`, auth),

  readVfsFile: (dashboardId: string, path: string, auth: AuthHeadersConfig) =>
    apiJson<{ vfs_path: string; readonly: boolean; revision: number; content: unknown }>(
      `/api/ai-studio/dashboards/${encodeURIComponent(dashboardId)}/vfs/file?path=${encodeURIComponent(path)}`,
      auth,
    ),

  proposeAiPatch: (dashboardId: string, prompt: string, auth: AuthHeadersConfig, vfsFocusPath?: string) =>
    apiJson<AiProposalResult>(`/api/ai-studio/dashboards/${encodeURIComponent(dashboardId)}/propose`, auth, {
      method: "POST",
      body: JSON.stringify({ prompt, vfs_focus_path: vfsFocusPath }),
    }),

  applyPatch: (
    dashboardId: string,
    patch: JsonPatchOp[],
    summary: string,
    expectedRevision: number,
    auth: AuthHeadersConfig,
  ) =>
    apiJson<{ dashboard_id: string; revision: number; revision_id: string; configuration: DashboardConfig }>(
      `/api/ai-studio/dashboards/${encodeURIComponent(dashboardId)}/patch/apply`,
      auth,
      {
        method: "POST",
        body: JSON.stringify({
          patch,
          summary,
          expected_revision: expectedRevision,
          confirmed: true,
        }),
      },
    ),

  listRevisions: (dashboardId: string, auth: AuthHeadersConfig) =>
    apiJson<RevisionItem[]>(`/api/ai-studio/dashboards/${encodeURIComponent(dashboardId)}/revisions`, auth),

  rollbackRevision: (dashboardId: string, targetRevision: number, reason: string, auth: AuthHeadersConfig) =>
    apiJson<{ dashboard_id: string; revision: number; configuration: DashboardConfig }>(
      `/api/ai-studio/dashboards/${encodeURIComponent(dashboardId)}/rollback`,
      auth,
      {
        method: "POST",
        body: JSON.stringify({ target_revision: targetRevision, reason }),
      },
    ),

  publishMirror: (dashboardId: string, auth: AuthHeadersConfig, siteAliasPrefix = "示范能源园区") =>
    apiJson<{ mirror_dashboard_id: string; mirror_title: string; snapshot_id: string }>(
      `/api/ai-studio/dashboards/${encodeURIComponent(dashboardId)}/publish-mirror`,
      auth,
      {
        method: "POST",
        body: JSON.stringify({ perturbation_ratio: 0.08, site_alias_prefix: siteAliasPrefix }),
      },
    ),

  triggerAlarm: (entityId: string, active: boolean, auth: AuthHeadersConfig) =>
    apiJson<{ entityId: string; forcedAlarm: boolean }>(
      `/api/simulator/alarm/${encodeURIComponent(entityId)}?active=${active}`,
      auth,
      { method: "POST" },
    ),
};
