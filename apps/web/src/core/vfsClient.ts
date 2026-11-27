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

export const studioApi = {
  login: async (username: string, password: string): Promise<LoginSession> => {
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { detail?: string };
      throw new Error(data.detail || `登录失败 (${res.status})`);
    }
    return (await res.json()) as LoginSession;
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

  listTenantCustomers: (auth: AuthHeadersConfig) =>
    apiJson<TenantCustomerCard[]>("/api/tenant/customers", auth),

  listSceneCatalog: (auth: AuthHeadersConfig) =>
    apiJson<SceneCatalogItem[]>("/api/tenant/scene-catalog", auth),

  getTenantSettings: (auth: AuthHeadersConfig) =>
    apiJson<TenantSettings>("/api/tenant/settings", auth),

  updateTenantSettings: (settings: TenantSettings, auth: AuthHeadersConfig) =>
    apiJson<{ status: string; settings: TenantSettings }>("/api/tenant/settings", auth, {
      method: "PUT",
      body: JSON.stringify(settings),
    }),

  createCustomerDashboard: (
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
  ) =>
    apiJson<{
      id: string;
      title: string;
      auto_bind_report: { boundDeviceCount: number; roleSummary: Record<string, number> };
    }>("/api/tenant/dashboards/create", auth, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  deleteDashboard: (dashboardId: string, auth: AuthHeadersConfig) =>
    apiJson<{ deleted: boolean; id: string }>(`/api/dashboard/${encodeURIComponent(dashboardId)}`, auth, {
      method: "DELETE",
    }),

  setCustomerDefaultDashboard: (customerId: string, dashboardId: string, auth: AuthHeadersConfig) =>
    apiJson<{ customer_id: string; default_dashboard_id: string; dashboard_title: string }>(
      `/api/customer/${encodeURIComponent(customerId)}/default-dashboard`,
      auth,
      {
        method: "PUT",
        body: JSON.stringify({ dashboard_id: dashboardId }),
      },
    ),

  listDashboards: (auth: AuthHeadersConfig) => apiJson<DashboardSummary[]>("/api/dashboards", auth),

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
