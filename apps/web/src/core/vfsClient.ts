import type { DashboardConfig, DataMode, DiffEntry, JsonPatchOp, UserRole } from "./schema";

export interface AuthHeadersConfig {
  role: UserRole;
  tenantId: string;
  customerId?: string | null;
  actor: string;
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
  bindingGaps: Array<{ role: string; name: string; blocksCard: boolean }>;
}

export interface SandboxWidgetOverride {
  id: string;
  dashboard_id: string;
  slot: "left" | "right";
  file_path: string;
  title: string;
  manifest: {
    requiredRoles?: string[];
    usesSiteAttrs?: string[];
  };
  source_code: string;
  revision: number;
}

export interface DualTrackBuildResult {
  track: "l1_patch" | "l2_widget";
  dashboard_id: string;
  valid: boolean;
  summary: string;
  errors: string[];
  // L1 fields
  rationale?: string;
  patch?: JsonPatchOp[];
  diff?: DiffEntry[] | string;
  preview_config?: DashboardConfig | null;
  // L2 fields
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
      `/api/plugins/telemetry/DEVICE/${encodeURIComponent(entityId)}/values/timeseries/history?keys=${encodeURIComponent(keys.join(","))}&startTs=${startTs}&endTs=${endTs}`,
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
