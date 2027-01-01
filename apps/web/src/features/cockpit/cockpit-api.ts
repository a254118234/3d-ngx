import { validAdminId } from "./admin-fields";
import {
  isJwtExpiringSoon,
  readActivePlatformToken,
  refreshPlatformAccessToken,
} from "@/auth/platform-token-refresh";

export interface CockpitApiResult<T = Record<string, unknown>> {
  ok: boolean;
  status: number;
  data: T | null;
  error?: string;
}

export interface CockpitSiteItem {
  id: string;
  name: string;
  label: string;
  customerId?: string;
}

export interface CockpitCustomerOption {
  id: string;
  title: string;
}

export interface CockpitTeamMemberRow {
  userId: string;
  email: string;
  name: string;
  energyRole: "manager" | "operator" | "viewer";
  allowEnergyControl: boolean;
  siteRoles: Record<string, string>;
}

const PLATFORM_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * scope-summary 只接受 Guard 实体 UUID。大屏旧草稿里仍可能带有
 * `asset-park-001` 这类本地别名，因此在发请求前必须先解析，不把别名
 * 直接透传给后端造成 400。
 */
export function isCockpitScopeUuid(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const normalized = value.trim().toLowerCase();
  return PLATFORM_UUID_RE.test(normalized) && normalized !== "00000000-0000-0000-0000-000000000000";
}

function visibleAssetId(asset: {
  id?: { id?: string } | string;
}): string {
  return typeof asset.id === "string" ? asset.id.trim() : String(asset.id?.id || "").trim();
}

function matchesVisibleScope(
  requestedId: string,
  asset: { id?: { id?: string } | string; name?: string; label?: string },
): boolean {
  const requested = requestedId.trim().toLowerCase();
  const id = visibleAssetId(asset).toLowerCase();
  if (id === requested) return true;
  const names = [asset.name, asset.label]
    .filter((value): value is string => typeof value === "string")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  return names.some((name) => name === requested || name === `mig-${requested}` || name.replace(/^mig-/i, "") === requested);
}

/** 将旧场景草稿中的业务别名解析成当前账号可见的真实资产 UUID。 */
async function resolveVisibleScopeUuid(scopeId: string, customerId?: string | null): Promise<{
  id?: string;
  error?: string;
  status?: number;
}> {
  const qs = customerId ? `?customerId=${encodeURIComponent(customerId)}` : "";
  const visible = await cockpitRequest<{
    assets?: Array<{ id?: { id?: string } | string; name?: string; label?: string }>;
  }>("GET", `/api/energy/visible-sites${qs}`);
  if (!visible.ok) {
    return {
      error: `无法解析场景范围“${scopeId}”：${visible.error || `HTTP ${visible.status}`}`,
      status: visible.status || 400,
    };
  }
  const hit = (visible.data?.assets ?? []).find((asset) => matchesVisibleScope(scopeId, asset));
  const id = hit ? visibleAssetId(hit) : "";
  if (isCockpitScopeUuid(id)) return { id };
  return {
    error: `场景范围“${scopeId}”不是授权资产 UUID，请先重新选择项目空间或资产`,
    status: 400,
  };
}

function readSameOriginFallbackJwt(): string | null {
  if (typeof window === "undefined") return null;
  try {
    for (const k of ["jwt_token", "tb_jwt_token"]) {
      const raw = localStorage.getItem(k);
      if (!raw) continue;
      const clean = raw.trim().replace(/^['"]|['"]$/g, "").replace(/^bearer\s+/i, "").trim();
      if (clean && clean !== "null" && clean !== "undefined" && !clean.startsWith("local-")) {
        return clean;
      }
    }
  } catch {
    /* ignore storage error */
  }
  return null;
}

async function resolveBearerToken(): Promise<string | null> {
  let tok = readActivePlatformToken(readSameOriginFallbackJwt());
  if (tok && isJwtExpiringSoon(tok)) {
    const refreshed = await refreshPlatformAccessToken();
    if (refreshed) tok = refreshed;
  }
  return tok;
}

export async function cockpitRequest<T = Record<string, unknown>>(
  method: "GET" | "POST" | "PUT" | "DELETE",
  url: string,
  body?: unknown,
): Promise<CockpitApiResult<T>> {
  try {
    let tok = await resolveBearerToken();
    const doCall = (bearer: string | null) => {
      const headers: Record<string, string> = { Accept: "application/json" };
      if (bearer) headers["X-Authorization"] = `Bearer ${bearer}`;
      if (body !== undefined) headers["Content-Type"] = "application/json";
      return fetch(url, {
        method,
        ...(/^\/api\/energy\/(control\/(project-switch-config|tuning-specs)|site-policy(\/freshness)?|ai-patrol\/trend-evidence|power-load\/demand-window|hvac-sequence\/(overview|sandbox))(\?|$)/.test(url)
          ? { cache: "no-store" as const } : {}),
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    };

    let res = await doCall(tok);
    if (res.status === 401) {
      const refreshed = await refreshPlatformAccessToken();
      if (refreshed && refreshed !== tok) {
        tok = refreshed;
        res = await doCall(tok);
      }
    }

    const text = await res.text();
    let parsed: T | null = null;
    if (text) {
      try {
        parsed = JSON.parse(text) as T;
      } catch {
        parsed = null;
      }
    }

    if (!res.ok) {
      const msg =
        (parsed &&
          typeof parsed === "object" &&
          (((parsed as Record<string, unknown>).message as string | undefined) ||
            ((parsed as Record<string, unknown>).blockedReason as string | undefined) ||
            ((parsed as Record<string, unknown>).error as string | undefined))) ||
        `HTTP ${res.status}`;
      return { ok: false, status: res.status, data: parsed, error: msg };
    }
    return { ok: true, status: res.status, data: parsed };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: err instanceof Error ? err.message : "网络请求失败",
    };
  }
}

/** Tianjiao 设备检查器使用的原厂故障码查询。返回体兼容旧版 entries/items 两种形状。 */
export function fetchDeviceFaultCodes(deviceId: string) {
  return cockpitRequest<{
    total?: number;
    items?: Array<Record<string, unknown>>;
    entries?: Array<Record<string, unknown>>;
    data?: Array<Record<string, unknown>>;
  }>("GET", `/api/energy/fault-codes?deviceId=${encodeURIComponent(deviceId)}`);
}

/** 原厂型号及 COS 手册目录。下载动作仍由服务端按权限签发。 */
export function fetchVendorModels() {
  return cockpitRequest<{
    vendors?: Array<Record<string, unknown>>;
    models?: Array<Record<string, unknown>>;
  }>("GET", "/api/energy/vendor-models");
}

export async function fetchCockpitSites(customerId?: string | null): Promise<{
  restricted: boolean;
  sites: CockpitSiteItem[];
}> {
  const qs = customerId ? `?customerId=${encodeURIComponent(customerId)}` : "";
  const res = await cockpitRequest<{
    restricted?: boolean;
    assets?: Array<{
      id?: { id?: string } | string;
      name?: string;
      label?: string;
      customerId?: { id?: string } | string;
      energyIsSite?: boolean;
      type?: string;
    }>;
  }>("GET", `/api/energy/visible-sites${qs}`);

  const rawAssets = Array.isArray(res.data?.assets) ? res.data.assets : [];
  const sites: CockpitSiteItem[] = [];
  for (const a of rawAssets) {
    if (a?.energyIsSite === false && a?.type && a.type !== "项目空间") continue;
    const id = typeof a?.id === "string" ? a.id : a?.id?.id || "";
    if (!id) continue;
    const name = String(a?.name || a?.label || id).trim();
    const label = String(a?.label || a?.name || id).trim();
    const cid = typeof a?.customerId === "string" ? a.customerId : a?.customerId?.id;
    if (!sites.some((s) => s.id === id)) {
      sites.push({ id, name, label, customerId: cid });
    }
  }
  return { restricted: Boolean(res.data?.restricted), sites };
}

export async function fetchScopeSummary(
  siteId?: string,
  customerId?: string | null,
  scopeType: "site" | "asset" = "site",
): Promise<CockpitApiResult<Record<string, unknown>>> {
  const requestedSiteId = siteId?.trim();
  let resolvedSiteId = requestedSiteId;
  if (resolvedSiteId && !isCockpitScopeUuid(resolvedSiteId)) {
    const resolved = await resolveVisibleScopeUuid(resolvedSiteId, customerId);
    if (!resolved.id) {
      return {
        ok: false,
        status: resolved.status || 400,
        data: null,
        error: resolved.error || "场景范围不是有效的授权资产 UUID",
      };
    }
    resolvedSiteId = resolved.id;
  }
  const qs = new URLSearchParams();
  if (resolvedSiteId) {
    qs.set("scopeType", scopeType);
    qs.set("scopeId", resolvedSiteId);
    qs.set("includeDescendants", "true");
  }
  if (customerId) qs.set("customerId", customerId);
  const q = qs.toString();
  const response = await cockpitRequest<Record<string, unknown>>(
    "GET",
    `/api/energy/scope-summary${q ? `?${q}` : ""}`,
  );
  // Keep the server's canonical UUID in scope.id for all subsequent API calls,
  // while retaining the original scene alias for response identity checks.
  if (
    response.ok &&
    requestedSiteId &&
    resolvedSiteId &&
    requestedSiteId !== resolvedSiteId &&
    response.data &&
    typeof response.data.scope === "object" &&
    response.data.scope !== null &&
    !Array.isArray(response.data.scope)
  ) {
    return {
      ...response,
      data: {
        ...response.data,
        scope: {
          ...(response.data.scope as Record<string, unknown>),
          requestedId: requestedSiteId,
        },
      },
    };
  }
  return response;
}

export function fetchComprehensiveEnergy(
  siteId?: string,
  _customerId?: string | null,
  period: "day" | "week" | "month" | "year" = "month",
) {
  const now = Date.now();
  const dayMs = 86_400_000;
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  let from = startOfToday.getTime() - 6 * dayMs;
  let gran = "day";
  if (period === "day") {
    from = startOfToday.getTime();
    gran = "hour";
  } else if (period === "week") {
    from = startOfToday.getTime() - 6 * dayMs;
    gran = "day";
  } else if (period === "month") {
    from = startOfToday.getTime() - 29 * dayMs;
    gran = "day";
  } else {
    from = startOfToday.getTime() - 364 * dayMs;
    gran = "month";
  }
  const qs = new URLSearchParams({
    from: String(from),
    to: String(Math.max(from + 60_000, now)),
    gran,
    includeDescendants: "true",
  });
  if (siteId) qs.set("siteId", siteId);
  return cockpitRequest<Record<string, unknown>>("GET", `/api/energy/comprehensive?${qs.toString()}`);
}

export interface PeriodComparisonWindow {
  currentKwh?: number | null;
  previousKwh?: number | null;
  metersCounted?: number;
  prevMetersCounted?: number;
}

export interface PeriodComparisonResponse {
  ok?: boolean;
  siteId?: string;
  includeDescendants?: boolean;
  day?: PeriodComparisonWindow;
  month?: PeriodComparisonWindow;
  year?: PeriodComparisonWindow;
}

/** 天骄外围卡片使用的同期比较接口。一次请求返回日/月/年三组口径。 */
export function fetchPeriodComparison(siteId?: string, customerId?: string | null) {
  const qs = new URLSearchParams({ includeDescendants: "true" });
  if (siteId) qs.set("siteId", siteId);
  if (customerId) qs.set("customerId", customerId);
  return cockpitRequest<PeriodComparisonResponse>("GET", `/api/energy/period-comparison?${qs.toString()}`);
}

export function fetchSiteDevices(siteId?: string, customerId?: string | null) {
  const qs = new URLSearchParams({ includeDescendants: "true", pageSize: "200" });
  if (siteId) qs.set("siteId", siteId);
  if (customerId) qs.set("customerId", customerId);
  return cockpitRequest<Record<string, unknown>>("GET", `/api/energy/site-devices?${qs.toString()}`);
}

export function fetchHvacOverview(siteId?: string, customerId?: string | null) {
  const qs = new URLSearchParams();
  if (siteId) qs.set("siteId", siteId);
  if (customerId) qs.set("customerId", customerId);
  const q = qs.toString();
  return cockpitRequest<Record<string, unknown>>("GET", `/api/energy/hvac-sequence/overview${q ? `?${q}` : ""}`);
}

export function runHvacSandbox(siteId?: string, boundaryPreset = "park_peak_shaving") {
  return cockpitRequest<Record<string, unknown>>("POST", "/api/energy/hvac-sequence/sandbox", {
    siteId: siteId || undefined,
    boundaryPreset,
  });
}

export function previewRlShield(payload: {
  l2BaselineSetpointC: number;
  currentSetpointC: number;
  rawRlDeltaSetpointC: number;
  dqFlag: number;
  shadowWinDays: number;
  hospitalDewpointGuard: boolean;
}) {
  return cockpitRequest<Record<string, unknown>>(
    "POST",
    "/api/energy/hvac-sequence/rl-shield-preview",
    payload,
  );
}

export function fetchControlMode(siteId?: string) {
  const q = siteId ? `?siteId=${encodeURIComponent(siteId)}` : "";
  return cockpitRequest<Record<string, unknown>>("GET", `/api/energy/control/mode${q}`);
}

export function switchControlMode(siteId: string | undefined, mode: string, reason: string) {
  return cockpitRequest<Record<string, unknown>>("POST", "/api/energy/control/mode", {
    siteId: siteId || undefined,
    mode,
    reason,
  });
}

export function triggerControlEStop(siteId: string | undefined, active: boolean, reason?: string) {
  return cockpitRequest<Record<string, unknown>>("POST", "/api/energy/control/e-stop", {
    siteId: siteId || undefined,
    active,
    reason: reason || (active ? "可视化大屏一键急停" : "可视化大屏人工解除急停"),
  });
}

export function fetchTuningSpecs(deviceId?: string) {
  const query = deviceId?.trim()
    ? `?${new URLSearchParams({ deviceId: deviceId.trim() })}`
    : "";
  return cockpitRequest<Record<string, unknown>>("GET", `/api/energy/control/tuning-specs${query}`);
}

export function sendControlledSwitch(params: {
  sceneId?: string;
  deviceId: string;
  targetState: "START" | "STOP";
  dryRun: boolean;
  reason?: string;
}) {
  return cockpitRequest<Record<string, unknown>>("POST", "/api/energy/control/switch", {
    sceneId: params.sceneId || undefined,
    deviceId: params.deviceId,
    targetState: params.targetState,
    dryRun: params.dryRun,
    reason: params.reason || "可视化大屏运行监控受控启停",
    source: "MANUAL",
  });
}

export function sendControlledTune(params: {
  sceneId?: string;
  deviceId: string;
  paramKey: string;
  targetValue: number;
  dryRun: boolean;
  reason?: string;
}) {
  return cockpitRequest<Record<string, unknown>>("POST", "/api/energy/control/tune", {
    sceneId: params.sceneId || undefined,
    deviceId: params.deviceId,
    paramKey: params.paramKey,
    targetValue: params.targetValue,
    dryRun: params.dryRun,
    reason: params.reason || "可视化大屏运行监控受控微调",
    source: "MANUAL",
  });
}

export function fetchTrendPatrolEvidence(siteId: string, customerId?: string | null) {
  const qs = new URLSearchParams({ siteId });
  if (customerId) qs.set("customerId", customerId);
  return cockpitRequest<import("./patrol-evidence").TrendPatrolEvidence>(
    "GET",
    `/api/energy/ai-patrol/trend-evidence?${qs.toString()}`,
  );
}

export function fetchAiPatrolOverview(siteId?: string, customerId?: string | null) {
  const qs = new URLSearchParams();
  if (siteId) qs.set("siteId", siteId);
  if (customerId) qs.set("customerId", customerId);
  const q = qs.toString();
  return cockpitRequest<Record<string, unknown>>("GET", `/api/energy/ai-patrol/overview/read-only${q ? `?${q}` : ""}`);
}

export function triggerAiPatrolRun(siteId?: string, customerId?: string | null) {
  return cockpitRequest<Record<string, unknown>>("POST", "/api/energy/ai-patrol/run", {
    siteId: siteId || undefined,
    customerId: customerId || undefined,
    includeDemo: false,
  });
}

export function triggerSiteAiPatrolRun(siteId: string, customerId?: string | null) {
  return cockpitRequest<Record<string, unknown>>("POST", "/api/energy/ai-patrol/run/site", {
    siteId,
    customerId: customerId || undefined,
  });
}

export function fetchAiPatrolConfig(params: { siteId?: string; customerId?: string | null }) {
  const qs = new URLSearchParams();
  if (params.siteId) qs.set("siteId", params.siteId);
  if (params.customerId) qs.set("customerId", params.customerId);
  const q = qs.toString();
  return cockpitRequest<Record<string, unknown>>("GET", `/api/energy/ai-patrol/config${q ? `?${q}` : ""}`);
}

export function saveAiPatrolConfig(payload: Record<string, unknown>) {
  return cockpitRequest<Record<string, unknown>>("POST", "/api/energy/ai-patrol/config", payload);
}

type RemoteScope = { siteId?: string; customerId?: string | null };
interface RemoteSwitchState {
  customerId: string;
  siteId?: string;
  allowRemoteSwitch: boolean;
  sourceScope: "customer" | "site" | "default";
}

function checkedRemoteSwitch(res: CockpitApiResult, scope: RemoteScope, saved?: boolean): RemoteSwitchState | null {
  const d = res.data;
  if (!res.ok || d?.ok !== true || d.supportsSiteOverride !== true ||
      typeof d.customerId !== "string" || !validAdminId(d.customerId) ||
      (scope.customerId && scope.customerId !== d.customerId) || d.siteId !== scope.siteId ||
      typeof d.allowRemoteSwitch !== "boolean" ||
      (d.ALLOW_REMOTE_SWITCH !== undefined && d.ALLOW_REMOTE_SWITCH !== d.allowRemoteSwitch)) return null;
  const source = d.sourceScope;
  if (source !== "default" && source !== "customer" && source !== "site") return null;
  if ((source === "default" && d.allowRemoteSwitch) || (!scope.siteId && source === "site")) return null;
  if (saved !== undefined && (saved !== d.allowRemoteSwitch || source !== (scope.siteId ? "site" : "customer"))) return null;
  return { customerId: d.customerId, siteId: scope.siteId, allowRemoteSwitch: d.allowRemoteSwitch, sourceScope: source };
}

export interface FreshnessPolicyConfig {
  customerId?: string;
  siteId?: string;
  realtimeSec: number;
  envSec: number;
  meterSec: number;
  sourceScope: "site" | "customer" | "default";
  updatedBy?: string;
  updatedAtMs?: number;
}

export async function fetchFreshnessPolicyConfig(scope: RemoteScope): Promise<FreshnessPolicyConfig | null> {
  const qs = new URLSearchParams();
  if (scope.siteId) qs.set("siteId", scope.siteId);
  if (scope.customerId) qs.set("customerId", scope.customerId);
  if ((!scope.customerId && !scope.siteId) || (scope.siteId && !validAdminId(scope.siteId)) ||
      (scope.customerId && !validAdminId(scope.customerId))) return null;
  const res = await cockpitRequest("GET", "/api/energy/site-policy/freshness?" + qs);
  const d = res.ok ? res.data : null;
  if (!d || d.ok !== true || !Number.isFinite(Number(d.realtimeSec))) return null;
  return {
    customerId: typeof d.customerId === "string" ? d.customerId : scope.customerId ?? undefined,
    siteId: typeof d.siteId === "string" ? d.siteId : scope.siteId ?? undefined,
    realtimeSec: Math.round(Number(d.realtimeSec)),
    envSec: Math.round(Number(d.envSec ?? 600)),
    meterSec: Math.round(Number(d.meterSec ?? 3600)),
    sourceScope: d.sourceScope === "site" || d.sourceScope === "customer" ? d.sourceScope : "default",
    updatedBy: typeof d.updatedBy === "string" ? d.updatedBy : undefined,
    updatedAtMs: typeof d.updatedAtMs === "number" ? d.updatedAtMs : undefined,
  };
}

export async function saveFreshnessPolicyConfig(payload: {
  customerId?: string;
  siteId?: string;
  realtimeSec?: number;
  envSec?: number;
  meterSec?: number;
  clearSiteOverride?: boolean;
}): Promise<FreshnessPolicyConfig | null> {
  const res = await cockpitRequest("PUT", "/api/energy/site-policy/freshness", payload);
  const d = res.ok ? res.data : null;
  if (!d || d.ok !== true || !Number.isFinite(Number(d.realtimeSec))) return null;
  return {
    customerId: typeof d.customerId === "string" ? d.customerId : payload.customerId,
    siteId: typeof d.siteId === "string" ? d.siteId : payload.siteId,
    realtimeSec: Math.round(Number(d.realtimeSec)),
    envSec: Math.round(Number(d.envSec ?? 600)),
    meterSec: Math.round(Number(d.meterSec ?? 3600)),
    sourceScope: d.sourceScope === "site" || d.sourceScope === "customer" ? d.sourceScope : "default",
    updatedBy: typeof d.updatedBy === "string" ? d.updatedBy : undefined,
    updatedAtMs: typeof d.updatedAtMs === "number" ? d.updatedAtMs : undefined,
  };
}

export async function fetchProjectRemoteSwitchConfig(scope: RemoteScope) {
  const qs = new URLSearchParams();
  if (scope.siteId) qs.set("siteId", scope.siteId);
  if (scope.customerId) qs.set("customerId", scope.customerId);
  if ((!scope.customerId && !scope.siteId) || (scope.siteId && !validAdminId(scope.siteId)) ||
      (scope.customerId && !validAdminId(scope.customerId))) return null;
  const res = await cockpitRequest("GET", "/api/energy/control/project-switch-config?" + qs);
  return checkedRemoteSwitch(res, scope);
}

export async function saveProjectRemoteSwitchConfig(current: RemoteSwitchState, allow: boolean) {
  const { customerId, siteId } = current;
  // 写前重新核对目标和能力，避免切换项目、版本回退或并发编辑时覆盖其他授权。
  const fresh = await fetchProjectRemoteSwitchConfig({ customerId, siteId });
  if (!fresh || fresh.sourceScope !== current.sourceScope || fresh.allowRemoteSwitch !== current.allowRemoteSwitch ||
      (siteId && fresh.sourceScope === "customer" && !fresh.allowRemoteSwitch)) return null;
  const res = await cockpitRequest("POST", "/api/energy/control/project-switch-config", {
    customerId, ...(siteId ? { siteId } : {}), allowRemoteSwitch: allow, applyToAllSites: !siteId,
    reason: (siteId ? "项目空间" : "项目") + (allow ? "开启受控远程操作" : "关闭受控远程操作"),
  });
  return checkedRemoteSwitch(res, { customerId, siteId }, allow);
}

export function actOnAiPrescription(
  prescriptionId: string,
  action: "execute" | "verify" | "dismiss",
  dryRun = false,
) {
  return cockpitRequest<Record<string, unknown>>(
    "POST",
    `/api/energy/ai-patrol/prescriptions/${encodeURIComponent(prescriptionId)}/${action}`,
    { dryRun },
  );
}

export function fetchShadowLedger(siteId?: string, customerId?: string | null, hours = 24) {
  const qs = new URLSearchParams({ hours: String(hours) });
  if (siteId) qs.set("siteId", siteId);
  if (customerId) qs.set("customerId", customerId);
  return cockpitRequest<Record<string, unknown>>("GET", `/api/energy/ai-patrol/shadow-ledger?${qs.toString()}`);
}

export function fetchDemandWindow(siteId?: string) {
  const q = siteId ? `?siteId=${encodeURIComponent(siteId)}` : "";
  return cockpitRequest<Record<string, unknown>>("GET", `/api/energy/power-load/demand-window${q}`);
}

export function fetchFeature15mHealth(siteId?: string, hours = 24) {
  if (!siteId) {
    return Promise.resolve<CockpitApiResult<Record<string, unknown>>>({
      ok: false,
      status: 400,
      data: null,
      error: "当前场景未绑定项目空间",
    });
  }
  const qs = new URLSearchParams({ siteId, hours: String(hours) });
  return cockpitRequest<Record<string, unknown>>("GET", `/api/energy/features-15m/health-audit?${qs.toString()}`);
}

// The alarm menu requests tab=all with a status filter. Its total includes
// off-page rows, unlike the number of events returned on the current page.
export function alarmEventTotal(res: CockpitApiResult): number | null {
  const value = res.data?.totalElements;
  return res.ok && res.data?.tab === "all" && Array.isArray(res.data.data) &&
    typeof value === "number" && Number.isSafeInteger(value) && value >= res.data.data.length ? value : null;
}

export function fetchAlarmEvents(params: {
  deviceId?: string;
  siteId?: string;
  customerId?: string | null;
  tab?: "active" | "history" | "all";
  severity?: string;
  pageSize?: number;
  page?: number;
}) {
  const qs = new URLSearchParams({
    pageSize: String(params.pageSize ?? 50),
    page: String(params.page ?? 0),
    tab: "all",
  });
  if (params.tab !== "all") qs.set("statusList", params.tab === "history" ? "CLEARED" : "ACTIVE");
  if (params.siteId) qs.set("siteId", params.siteId);
  if (params.customerId) qs.set("customerId", params.customerId);
  if (params.deviceId) qs.set("deviceId", params.deviceId);
  if (params.severity) qs.set("severityList", params.severity);
  return cockpitRequest<Record<string, unknown>>("GET", `/api/energy/alarm-events?${qs.toString()}`);
}

export function fetchAlarmDetail(alarmId: string) {
  return cockpitRequest<Record<string, unknown>>(
    "GET",
    `/api/energy/alarm-events/${encodeURIComponent(alarmId)}`,
  );
}

export function fetchAlarmAssignees(customerId?: string | null) {
  const q = customerId ? `?customerId=${encodeURIComponent(customerId)}` : "";
  return cockpitRequest<Record<string, unknown>>("GET", `/api/energy/alarm-events/assignees${q}`);
}

export function actOnAlarmEvents(
  action: "ack" | "clear" | "assign",
  payload: { ids: string[]; comment?: string; assigneeId?: string | null },
) {
  return cockpitRequest<Record<string, unknown>>("POST", `/api/energy/alarm-events/${action}`, payload);
}

export function fetchAlarmRules(customerId?: string | null) {
  const q = customerId ? `?customerId=${encodeURIComponent(customerId)}` : "";
  return cockpitRequest<Record<string, unknown>>("GET", `/api/energy/alarm-rules${q}`);
}

export function computeSavingRecords(items: Array<{
  recordId: string;
  deviceId: string;
  baselineFrom: string;
  baselineTo: string;
  verifyFrom: string;
  verifyTo: string;
  energyKey?: string;
}>) {
  return cockpitRequest<Record<string, unknown>>("POST", "/api/energy/saving-records/compute", {
    items,
  });
}

export function evaluateDemandOptimization(params: {
  currentMode: "capacity" | "demand";
  transformerCapacityKva: number;
  capacityPrice: number;
  demandPrice: number;
  ratifiedDemandKw: number;
  actualMaxDemandKw: number;
  tolerance?: number;
  overPriceFactor?: number;
}) {
  return cockpitRequest<Record<string, unknown>>("POST", "/api/energy/billing/demand-optimization", params);
}

export function fetchBillingSummary(customerId?: string | null, period?: string) {
  const qs = new URLSearchParams();
  if (customerId) qs.set("customerId", customerId);
  if (period) qs.set("period", period);
  const q = qs.toString();
  return cockpitRequest<Record<string, unknown>>("GET", `/api/energy/billing/summary${q ? `?${q}` : ""}`);
}

export function fetchSitePolicy(siteId?: string) {
  const q = siteId ? `?siteId=${encodeURIComponent(siteId)}` : "";
  return cockpitRequest<Record<string, unknown>>("GET", `/api/energy/site-policy${q}`);
}

export function saveSitePolicy(siteId: string, patch: Record<string, unknown>) {
  return cockpitRequest<Record<string, unknown>>(
    "PUT",
    `/api/energy/site-policy?siteId=${encodeURIComponent(siteId)}`,
    { siteId, ...patch },
  );
}

export function fetchReportPushConfig(siteId?: string | null) {
  const q = siteId ? `?siteId=${encodeURIComponent(siteId)}` : "";
  return cockpitRequest<Record<string, unknown>>("GET", `/api/energy/report-push/config${q}`);
}

export function saveReportPushConfig(payload: Record<string, unknown>) {
  return cockpitRequest<Record<string, unknown>>("POST", "/api/energy/report-push/config", payload);
}

export function fetchReportPushHistory(siteId?: string | null) {
  const q = siteId ? `?siteId=${encodeURIComponent(siteId)}` : "";
  return cockpitRequest<Record<string, unknown>>("GET", `/api/energy/report-push/history${q}`);
}

export function fetchControlTrajectories(siteId?: string, limit = 50) {
  const qs = new URLSearchParams({ limit: String(limit) });
  if (siteId) qs.set("siteId", siteId);
  return cockpitRequest<Record<string, unknown>>("GET", `/api/energy/control/trajectories?${qs.toString()}`);
}

export function fetchPlatformAuditLogs(pageSize = 30) {
  return cockpitRequest<Record<string, unknown>>(
    "GET",
    `/api/audit/logs?pageSize=${pageSize}&page=0&sortProperty=createdTime&sortOrder=DESC`,
  );
}

export async function fetchTenantCustomers(): Promise<CockpitCustomerOption[]> {
  const res = await cockpitRequest<{
    data?: Array<{ id?: { id?: string } | string; title?: string; name?: string }>;
  }>("GET", "/api/user/customers?pageSize=100&page=0");
  const rows = Array.isArray(res.data?.data) ? res.data.data : [];
  return rows
    .map((c) => ({
      id: typeof c.id === "string" ? c.id : c.id?.id || "",
      title: String(c.title || c.name || "").trim(),
    }))
    .filter((c) => Boolean(c.id && c.title));
}

export async function fetchCustomerTeamMembers(
  customerId?: string | null,
): Promise<CockpitTeamMemberRow[]> {
  const q = customerId ? `?customerId=${encodeURIComponent(customerId)}` : "";
  const [mapRes, usersRes] = await Promise.all([
    cockpitRequest<{
      users?: Record<string, { allowEnergyControl?: boolean; energyRole?: string }>;
    }>("GET", `/api/energy/customer-team/control-map${q}`),
    customerId
      ? cockpitRequest<{
          data?: Array<{
            id?: { id?: string } | string;
            email?: string;
            firstName?: string;
            lastName?: string;
            additionalInfo?: Record<string, unknown> | null;
          }>;
        }>("GET", `/api/customer/${encodeURIComponent(customerId)}/users?pageSize=200&page=0`)
      : Promise.resolve<CockpitApiResult<{ data?: never[] }>>({ ok: false, status: 0, data: null }),
  ]);

  if (!mapRes.ok || !mapRes.data?.users || typeof mapRes.data.users !== "object" || Array.isArray(mapRes.data.users)) {
    throw new Error("读取成员授权失败，请核对企业范围和操作权限");
  }
  if (customerId && (!usersRes.ok || !Array.isArray(usersRes.data?.data))) {
    throw new Error("成员名单读取失败，请重试");
  }
  const roleMap = mapRes.data.users as Record<
    string,
    { allowEnergyControl?: boolean; energyRole?: string }
  >;
  const userRows = Array.isArray(usersRes.data?.data) ? usersRes.data.data : [];
  const out: CockpitTeamMemberRow[] = [];
  const seen = new Set<string>();

  for (const u of userRows) {
    const uid = typeof u.id === "string" ? u.id : u.id?.id || "";
    if (!uid) continue;
    seen.add(uid);
    const mapped = roleMap[uid];
    const ai = (u.additionalInfo ?? {}) as Record<string, unknown>;
    const rawRole = String(mapped?.energyRole ?? ai.energyRole ?? "viewer").toLowerCase();
    const energyRole: "manager" | "operator" | "viewer" =
      rawRole === "manager" ? "manager" : rawRole === "operator" ? "operator" : "viewer";
    const allowEnergyControl =
      energyRole === "viewer"
        ? false
        : Boolean(mapped?.allowEnergyControl ?? ai.allowEnergyControl ?? false);
    const fullName = `${String(u.firstName ?? "").trim()} ${String(u.lastName ?? "").trim()}`.trim();
    const siteRoles =
      ai.siteRoles && typeof ai.siteRoles === "object"
        ? (ai.siteRoles as Record<string, string>)
        : {};
    out.push({
      userId: uid,
      email: String(u.email || uid),
      name: fullName || String(u.email || "").split("@")[0] || "成员",
      energyRole,
      allowEnergyControl,
      siteRoles,
    });
  }

  for (const [uid, info] of Object.entries(roleMap)) {
    if (seen.has(uid)) continue;
    const rawRole = String(info?.energyRole ?? "viewer").toLowerCase();
    const energyRole: "manager" | "operator" | "viewer" =
      rawRole === "manager" ? "manager" : rawRole === "operator" ? "operator" : "viewer";
    out.push({
      userId: uid,
      email: uid,
      name: "授权成员",
      energyRole,
      allowEnergyControl: energyRole === "viewer" ? false : Boolean(info?.allowEnergyControl),
      siteRoles: {},
    });
  }

  return out;
}

export function syncMemberRoleControl(payload: {
  userId: string;
  roleKey: "manager" | "operator" | "viewer";
  allowEnergyControl: boolean;
  siteId?: string;
  removed?: boolean;
}) {
  return cockpitRequest<Record<string, unknown>>("POST", "/api/energy/customer-team/sync-role-control", {
    userId: payload.userId,
    roleKey: payload.roleKey,
    siteId: payload.siteId || undefined,
    removed: payload.removed ?? false,
    allowEnergyControlOverride: payload.roleKey === "viewer" ? false : payload.allowEnergyControl,
  });
}

const PLATFORM_TITLE_LS_KEY = "ngx.cockpit.platformTitles.v1";

function platformTitleScopeKey(siteId?: string | null, customerId?: string | null): string {
  const s = String(siteId || "").trim();
  const c = String(customerId || "").trim();
  return s ? `site:${s}` : c ? `cust:${c}` : "global";
}

export function readCachedCockpitPlatformTitle(
  siteId?: string | null,
  customerId?: string | null,
): string {
  if (typeof window === "undefined") return "";
  try {
    const raw = localStorage.getItem(PLATFORM_TITLE_LS_KEY);
    if (!raw) return "";
    const map = JSON.parse(raw) as Record<string, string>;
    if (siteId && map[`site:${siteId}`] !== undefined) return String(map[`site:${siteId}`] || "").trim();
    if (customerId && map[`cust:${customerId}`] !== undefined) return String(map[`cust:${customerId}`] || "").trim();
    return "";
  } catch {
    return "";
  }
}

function writeCachedCockpitPlatformTitle(
  siteId: string | null | undefined,
  customerId: string | null | undefined,
  title: string,
): void {
  if (typeof window === "undefined") return;
  try {
    const raw = localStorage.getItem(PLATFORM_TITLE_LS_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    const clean = title.trim();
    const key = platformTitleScopeKey(siteId, customerId);
    map[key] = clean;
    if (customerId) map[`cust:${customerId}`] = clean;
    localStorage.setItem(PLATFORM_TITLE_LS_KEY, JSON.stringify(map));
    window.dispatchEvent(
      new CustomEvent("ngx-cockpit-platform-title-changed", {
        detail: { siteId: siteId || "", customerId: customerId || "", platformTitle: clean },
      }),
    );
  } catch {
    /* ignore storage error */
  }
}

export async function fetchCockpitPlatformTitle(
  siteId?: string | null,
  customerId?: string | null,
): Promise<string> {
  const cached = readCachedCockpitPlatformTitle(siteId, customerId);
  const cleanSiteId = String(siteId || "").trim();
  if (!cleanSiteId || !/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(cleanSiteId)) {
    return cached;
  }
  const res = await cockpitRequest<Array<{ key?: string; value?: unknown }>>(
    "GET",
    `/api/plugins/telemetry/ASSET/${encodeURIComponent(cleanSiteId)}/values/attributes/SERVER_SCOPE?keys=cockpitPlatformTitle`,
  );
  if (res.ok && Array.isArray(res.data)) {
    const hit = res.data.find((r) => r && r.key === "cockpitPlatformTitle");
    if (hit && typeof hit.value === "string") {
      const remoteVal = hit.value.trim();
      writeCachedCockpitPlatformTitle(cleanSiteId, customerId, remoteVal);
      return remoteVal;
    }
  }
  return cached;
}

export async function saveCockpitPlatformTitle(params: {
  siteId?: string | null;
  customerId?: string | null;
  platformTitle: string;
}): Promise<CockpitApiResult<Record<string, unknown>>> {
  const clean = params.platformTitle.trim();
  const cleanSiteId = String(params.siteId || "").trim();
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(cleanSiteId)) {
    return { ok: false, status: 400, data: null, error: "请先选择有效项目空间" };
  }
  const result = await cockpitRequest<Record<string, unknown>>(
    "POST",
    `/api/plugins/telemetry/ASSET/${encodeURIComponent(cleanSiteId)}/attributes/SERVER_SCOPE`,
    { cockpitPlatformTitle: clean },
  );
  if (result.ok) writeCachedCockpitPlatformTitle(cleanSiteId, params.customerId, clean);
  return result;
}

export function fetchSiteMode(siteId: string) {
  return cockpitRequest("GET", "/api/energy/control/mode/site?siteId=" + encodeURIComponent(siteId));
}

export function switchSiteMode(siteId: string, sceneId: string, enabled: boolean) {
  return cockpitRequest("POST", "/api/energy/control/mode/site", {
    siteId, sceneId, mode: enabled ? "AUTO" : "MONITOR_ONLY",
    reason: enabled ? "驾驶舱开启项目空间智控" : "驾驶舱关闭智控，回到仅监测",
  });
}

export function fetchPatrolProgress(siteId: string) {
  return cockpitRequest("GET", "/api/energy/ai-patrol/progress?siteId=" + encodeURIComponent(siteId));
}

export function fetchTelemetryIncidents(params: {
  siteId?: string | null;
  customerId?: string | null;
  deviceId?: string | null;
  category?: "ALL" | "EVENT" | "ALARM";
  hours?: number;
  state?: string;
}) {
  const qs = new URLSearchParams();
  if (params.siteId && isCockpitScopeUuid(params.siteId)) qs.set("siteId", params.siteId);
  if (params.customerId && isCockpitScopeUuid(params.customerId)) qs.set("customerId", params.customerId);
  if (params.deviceId && isCockpitScopeUuid(params.deviceId)) qs.set("deviceId", params.deviceId);
  if (params.category) qs.set("category", params.category);
  qs.set("hours", String(params.hours ?? 72));
  if (params.state) qs.set("state", params.state);
  qs.set("includeDemo", "true");
  return cockpitRequest<Record<string, unknown>>("GET", `/api/energy/ai-patrol/diagnostics/incidents?${qs.toString()}`);
}

export function fetchDeviceTelemetryDiagnostic(deviceId: string, customerId?: string | null) {
  if (!isCockpitScopeUuid(deviceId)) {
    return Promise.resolve({ ok: false, status: 400, data: null, error: "设备编号无效" });
  }
  const qs = new URLSearchParams();
  if (customerId && isCockpitScopeUuid(customerId)) qs.set("customerId", customerId);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return cockpitRequest<Record<string, unknown>>(
    "GET",
    `/api/energy/ai-patrol/diagnostics/device/${encodeURIComponent(deviceId)}${suffix}`,
  );
}
