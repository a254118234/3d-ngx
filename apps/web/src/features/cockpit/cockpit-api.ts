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

async function cockpitRequest<T = Record<string, unknown>>(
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
    if (a?.energyIsSite === false && a?.type && a.type !== "场站") continue;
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

export function fetchScopeSummary(siteId?: string, customerId?: string | null) {
  const qs = new URLSearchParams();
  if (siteId) {
    qs.set("scopeType", "site");
    qs.set("scopeId", siteId);
    qs.set("includeDescendants", "true");
  }
  if (customerId) qs.set("customerId", customerId);
  const q = qs.toString();
  return cockpitRequest<Record<string, unknown>>("GET", `/api/energy/scope-summary${q ? `?${q}` : ""}`);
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

export function fetchTuningSpecs() {
  return cockpitRequest<Record<string, unknown>>("GET", "/api/energy/control/tuning-specs");
}

export function sendControlledSwitch(params: {
  deviceId: string;
  targetState: "START" | "STOP";
  dryRun: boolean;
  reason?: string;
}) {
  return cockpitRequest<Record<string, unknown>>("POST", "/api/energy/control/switch", {
    deviceId: params.deviceId,
    targetState: params.targetState,
    dryRun: params.dryRun,
    reason: params.reason || "可视化大屏运行监控受控启停",
    source: "MANUAL",
  });
}

export function sendControlledTune(params: {
  deviceId: string;
  paramKey: string;
  targetValue: number;
  dryRun: boolean;
  reason?: string;
}) {
  return cockpitRequest<Record<string, unknown>>("POST", "/api/energy/control/tune", {
    deviceId: params.deviceId,
    paramKey: params.paramKey,
    targetValue: params.targetValue,
    dryRun: params.dryRun,
    reason: params.reason || "可视化大屏运行监控受控微调",
    source: "MANUAL",
  });
}

export function fetchAiPatrolOverview(siteId?: string, customerId?: string | null) {
  const qs = new URLSearchParams();
  if (siteId) qs.set("siteId", siteId);
  if (customerId) qs.set("customerId", customerId);
  const q = qs.toString();
  return cockpitRequest<Record<string, unknown>>("GET", `/api/energy/ai-patrol/overview${q ? `?${q}` : ""}`);
}

export function triggerAiPatrolRun(siteId?: string, customerId?: string | null) {
  return cockpitRequest<Record<string, unknown>>("POST", "/api/energy/ai-patrol/run", {
    siteId: siteId || undefined,
    customerId: customerId || undefined,
    includeDemo: true,
  });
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
      error: "当前场景未绑定场站",
    });
  }
  const qs = new URLSearchParams({ siteId, hours: String(hours) });
  return cockpitRequest<Record<string, unknown>>("GET", `/api/energy/features-15m/health-audit?${qs.toString()}`);
}

export function fetchAlarmEvents(params: {
  siteId?: string;
  customerId?: string | null;
  tab?: "active" | "history" | "all";
  severity?: string;
  pageSize?: number;
}) {
  const qs = new URLSearchParams({
    pageSize: String(params.pageSize ?? 50),
    page: "0",
    tab: params.tab ?? "active",
  });
  if (params.siteId) qs.set("siteId", params.siteId);
  if (params.customerId) qs.set("customerId", params.customerId);
  if (params.severity) qs.set("severity", params.severity);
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

export function fetchReportPushConfig(customerId?: string | null) {
  const q = customerId ? `?customerId=${encodeURIComponent(customerId)}` : "";
  return cockpitRequest<Record<string, unknown>>("GET", `/api/energy/report-push/config${q}`);
}

export function saveReportPushConfig(payload: Record<string, unknown>) {
  return cockpitRequest<Record<string, unknown>>("POST", "/api/energy/report-push/config", payload);
}

export function fetchReportPushHistory(customerId?: string | null) {
  const q = customerId ? `?customerId=${encodeURIComponent(customerId)}` : "";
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
  }>("GET", "/api/customers?pageSize=100&page=0");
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

  const roleMap = (mapRes.data?.users ?? {}) as Record<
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
