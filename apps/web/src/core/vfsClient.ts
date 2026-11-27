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

  cloneDashboard: (templateId: string, title: string, customerId: string, auth: AuthHeadersConfig) =>
    apiJson<DashboardDetail>(`/api/dashboard/${encodeURIComponent(templateId)}/clone`, auth, {
      method: "POST",
      body: JSON.stringify({ title, customer_id: customerId }),
    }),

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
