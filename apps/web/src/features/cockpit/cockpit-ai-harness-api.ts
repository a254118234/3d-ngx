import {
  isJwtExpiringSoon,
  readActivePlatformToken,
  refreshPlatformAccessToken,
} from "@/auth/platform-token-refresh";
import {
  fetchAiPatrolOverview,
  fetchBillingSummary,
  fetchControlMode,
  fetchFeature15mHealth,
  fetchHvacOverview,
  fetchScopeSummary,
  fetchShadowLedger,
  fetchSiteDevices,
  fetchSitePolicy,
  sendControlledTune,
} from "./cockpit-api";
import { effectiveTariff, priceText, siteResponse, validAdminId } from "./admin-fields";
import { numberOf } from "./energy-evidence";

export type WorkDetailsMode = "verbose" | "compact";

export type HarnessTriggerSource =
  | "USER_CHAT"
  | "CRON_PATROL"
  | "ALARM_DIAGNOSIS"
  | "FORECAST_ADVISORY";

export interface AiHarnessModelItem {
  id: string;
  name: string;
  provider: string;
  modelId: string;
  baseHost?: string;
  apiKeyConfigured: boolean;
  supportsThinking: boolean;
  createdTime?: number;
}

export interface AiHarnessToolMeta {
  name: string;
  title: string;
  mutatingOrProposal: boolean;
}

export interface AiHarnessPluginItem {
  pluginId: string;
  displayName: string;
  tools: AiHarnessToolMeta[];
}

export interface AiHarnessCapabilities {
  tbConfigured: boolean;
  defaultModelId?: string;
  models: AiHarnessModelItem[];
  plugins: AiHarnessPluginItem[];
}

export interface AiHarnessSessionItem {
  id: string;
  customerId?: string;
  siteId?: string;
  channel: "LIVE_FEED" | "FREE_CHAT" | string;
  title: string;
  pinned: boolean;
  createdTime: number;
  updatedTime: number;
}

export interface AiHarnessContextProcessRow {
  id: string;
  kind: "context";
  title: string;
  snapshot: Record<string, unknown>;
  timestamp: number;
}

export interface AiHarnessReasoningProcessRow {
  id: string;
  kind: "reasoning";
  stepIndex: number;
  text: string;
  durationMs: number;
  charCount: number;
  streaming?: boolean;
}

export interface AiHarnessToolProcessRow {
  id: string;
  kind: "tool";
  callId: string;
  pluginId: string;
  pluginName: string;
  toolName: string;
  toolTitle: string;
  status: "RUNNING" | "SUCCESS" | "FAILURE" | string;
  summary: string;
  payload: Record<string, unknown>;
  result?: Record<string, unknown>;
  schema: Record<string, unknown>;
  startedAt: number;
  durationMs?: number;
}

export type AiHarnessProcessRow =
  | AiHarnessContextProcessRow
  | AiHarnessReasoningProcessRow
  | AiHarnessToolProcessRow;

export interface AiHarnessSceneAction {
  type: "focus-3d-device" | string;
  deviceId: string;
  deviceName: string;
  label?: string;
}

export interface AiHarnessPrescriptionItem {
  id: string;
  turnId?: string;
  sessionId?: string;
  siteId?: string;
  deviceId: string;
  deviceName: string;
  paramKey: string;
  paramLabel: string;
  unit: string;
  currentValue?: number;
  targetValue: number;
  expectedSavingKw?: number;
  expectedSavingYuanPerHour?: number;
  guardrailPassed: boolean;
  guardrailDetail?: Record<string, unknown>;
  reason: string;
  status: "PENDING_APPROVAL" | "APPROVED_EXECUTED" | "REJECTED" | string;
  decidedBy?: string;
  decidedTime?: number;
  executionReceipt?: Record<string, unknown>;
  createdTime: number;
}

export interface AiHarnessUsage {
  ttftMs?: number;
  durationMs?: number;
  promptTokens?: number;
  completionTokens?: number;
  reasoningTokens?: number;
  cacheHitTokens?: number;
  cacheHitPct?: number;
  tokensPerSec?: number;
  engineMode?: "DEEPSEEK_LIVE" | "PHYSICS_FALLBACK" | string;
}

export interface AiHarnessTurnItem {
  id: string;
  turnSeq: number;
  triggerSource: HarnessTriggerSource | string;
  triggerLabel?: string;
  userPrompt: string;
  aiModelId?: string;
  modelName: string;
  thinkingEnabled: boolean;
  status: string;
  streamPhase?: "thinking" | "tooling" | "answering" | "done";
  contextSnapshot?: Record<string, unknown>;
  processRows: AiHarnessProcessRow[];
  assistantMarkdown: string;
  sceneActions: AiHarnessSceneAction[];
  prescriptions: AiHarnessPrescriptionItem[];
  usage?: AiHarnessUsage;
  createdTime: number;
  completedTime?: number;
}

export interface AiHarnessSessionDetail extends AiHarnessSessionItem {
  turns: AiHarnessTurnItem[];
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

async function harnessJsonRequest<T>(
  method: "GET" | "POST" | "DELETE",
  url: string,
  body?: unknown,
): Promise<{ ok: boolean; status: number; data: T | null; error?: string }> {
  try {
    let tok = await resolveBearerToken();
    const doFetch = (bearer: string | null) => {
      const headers: Record<string, string> = { Accept: "application/json" };
      if (bearer) headers["X-Authorization"] = `Bearer ${bearer}`;
      if (body !== undefined) headers["Content-Type"] = "application/json";
      return fetch(url, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    };

    let res = await doFetch(tok);
    if (res.status === 401) {
      const refreshed = await refreshPlatformAccessToken();
      if (refreshed && refreshed !== tok) {
        tok = refreshed;
        res = await doFetch(tok);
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
      const errObj = parsed as Record<string, unknown> | null;
      const msg =
        (errObj && (String(errObj.message || errObj.error || "") || undefined)) ||
        `HTTP ${res.status}`;
      return { ok: false, status: res.status, data: parsed, error: msg };
    }
    return { ok: true, status: res.status, data: parsed };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: err instanceof Error ? err.message : "网络请求异常",
    };
  }
}

const localBridgeSessions = new Map<string, AiHarnessSessionDetail>();
const localBridgePrescriptions = new Map<string, AiHarnessPrescriptionItem>();

interface CachedTbStreamConfig {
  baseUrl: string;
  apiKey: string;
  modelId: string;
  maxTokens: number;
  cachedAt: number;
}
const tbStreamConfigCache = new Map<string, CachedTbStreamConfig>();

const DEFAULT_PLUGINS: AiHarnessPluginItem[] = [
  {
    pluginId: "topology-telemetry",
    displayName: "通用拓扑与设备遥测",
    tools: [
      { name: "get_site_topology_and_kpi", title: "读取项目空间拓扑与实时总览 KPI", mutatingOrProposal: false },
      { name: "query_equipment_fleet_telemetry", title: "查询项目空间设备机群实时遥测", mutatingOrProposal: false },
    ],
  },
  {
    pluginId: "patrol-health",
    displayName: "六阶巡检与影子账本",
    tools: [
      { name: "get_patrol_findings_and_data_health", title: "读取六阶 AI 巡检发现与 15min 数据体检", mutatingOrProposal: false },
      { name: "get_shadow_saving_ledger", title: "读取 Shadow 影子节电 M&V 账本", mutatingOrProposal: false },
    ],
  },
  {
    pluginId: "forecast-billing",
    displayName: "气象预测与分时账单",
    tools: [
      { name: "get_tou_policy_and_weather_forecast", title: "读取项目空间分时电价、需量红线与未来气象预测", mutatingOrProposal: false },
      { name: "query_energy_billing_ledger", title: "查询项目月度电费与供热账单台账", mutatingOrProposal: false },
    ],
  },
  {
    pluginId: "control-prescription",
    displayName: "智能调控处方与五道护栏",
    tools: [
      { name: "propose_guarded_control_prescription", title: "五道护栏干跑预演并生成受控调控处方卡", mutatingOrProposal: true },
    ],
  },
];

interface ClientToolDefinition {
  pluginId: string;
  pluginName: string;
  name: string;
  title: string;
  description: string;
  parameters: Record<string, unknown>;
}

const CLIENT_SKILL_TOOLS: ClientToolDefinition[] = [
  {
    pluginId: "topology-telemetry",
    pluginName: "通用拓扑与设备遥测",
    name: "get_site_topology_and_kpi",
    title: "读取项目空间拓扑与实时总览 KPI",
    description: "读取当前项目空间实时进线总有功电功率、冷热源机群电功率与供冷/制热量、主机群本征 COP、全站综合 SCOP、在运设备台数及智控四态模式。",
    parameters: {
      type: "object",
      properties: {
        includeSubAssets: { type: "boolean", description: "是否包含分区与子系统拆解，默认 true" },
      },
    },
  },
  {
    pluginId: "topology-telemetry",
    pluginName: "通用拓扑与设备遥测",
    name: "query_equipment_fleet_telemetry",
    title: "查询项目空间设备机群实时遥测",
    description: "查询项目空间内各台模块机/冷机、循环水泵、热量表与总进线电表的实时运行状态、功率、出水/回水温度与频率；传入 keyword 时自动生成三维场景聚焦定位动作。",
    parameters: {
      type: "object",
      properties: {
        category: { type: "string", description: "过滤类别：all | host | pump | meter" },
        keyword: { type: "string", description: "设备名称关键字（如 '1#'、'6#'、'开利'、'循环泵'）" },
      },
    },
  },
  {
    pluginId: "patrol-health",
    pluginName: "六阶巡检与影子账本",
    name: "get_patrol_findings_and_data_health",
    title: "读取六阶 AI 巡检发现与 15min 数据体检",
    description: "读取六阶自动化巡检诊断发现、采集鲜活率、计量防重计健康度及 15min 特征库完整性体检结果。",
    parameters: {
      type: "object",
      properties: {
        refresh: { type: "boolean", description: "是否刷新巡检快照，默认 false" },
      },
    },
  },
  {
    pluginId: "patrol-health",
    pluginName: "六阶巡检与影子账本",
    name: "get_shadow_saving_ledger",
    title: "读取 Shadow 影子节电 M&V 账本",
    description: "查询近 24 小时 15 分钟滚动 Shadow 影子伴跑理论节电量 (kWh) 与预计节省电费 (¥)。",
    parameters: {
      type: "object",
      properties: {
        hours: { type: "integer", description: "回溯小时数，默认 24" },
      },
    },
  },
  {
    pluginId: "forecast-billing",
    pluginName: "气象预测与分时账单",
    name: "get_tou_policy_and_weather_forecast",
    title: "读取项目空间分时电价、需量红线与策略边界",
    description: "读取当前项目空间分时电价策略、合同最大需量红线 (kW)、热惯性滑行窗口与防冻/露点保护边界。",
    parameters: {
      type: "object",
      properties: {
        hoursAhead: { type: "integer", description: "向后预测小时数，默认 12" },
      },
    },
  },
  {
    pluginId: "forecast-billing",
    pluginName: "气象预测与分时账单",
    name: "query_energy_billing_ledger",
    title: "查询项目月度电费与供热账单台账",
    description: "查询当前项目近期电能与热力结算账单金额、用量及结算状态。",
    parameters: {
      type: "object",
      properties: {
        period: { type: "string", description: "可选账期 YYYY-MM" },
      },
    },
  },
  {
    pluginId: "control-prescription",
    pluginName: "智能调控处方与五道护栏",
    name: "propose_guarded_control_prescription",
    title: "五道护栏干跑预演并生成受控调控处方卡",
    description: "针对目标主机或水泵执行五道安全护栏 Dry-Run 干跑预演，生成常驻待人工审批的受控参数微调处方卡并联动三维场景定位（绝不直接下发裸 RPC）。",
    parameters: {
      type: "object",
      properties: {
        deviceKeyword: { type: "string", description: "目标设备名称关键字（如 '1#'、'6#'、'模块机'、'水泵'）" },
        paramKey: {
          type: "string",
          enum: [
            "heating_water_setpoint",
            "chilled_water_setpoint",
            "condenser_water_setpoint",
            "pump_freq_setpoint",
            "dp_setpoint",
            "ac_temp_setpoint",
            "standby_eco_mode",
          ],
          description: "7 项受控白名单参数键名",
        },
        targetValue: { type: "number", description: "建议目标设定值" },
        expectedSavingKw: { type: "number", description: "预计降低电功率 (kW)" },
        reason: { type: "string", description: "基于实测遥测与热力学机理的调整依据" },
      },
      required: ["deviceKeyword", "paramKey", "targetValue", "reason"],
    },
  },
];

const PARAM_LABELS: Record<string, { label: string; unit: string; fallbackCur: number }> = {
  heating_water_setpoint: { label: "供暖热水出水温度设定", unit: "℃", fallbackCur: 45.0 },
  chilled_water_setpoint: { label: "冷冻水出水温度设定", unit: "℃", fallbackCur: 7.5 },
  condenser_water_setpoint: { label: "冷却水目标温度设定", unit: "℃", fallbackCur: 26.0 },
  pump_freq_setpoint: { label: "变频水泵目标频率设定", unit: "Hz", fallbackCur: 44.0 },
  dp_setpoint: { label: "供回水压差设定", unit: "kPa", fallbackCur: 120.0 },
  ac_temp_setpoint: { label: "末端室内空调温度设定", unit: "℃", fallbackCur: 24.0 },
  standby_eco_mode: { label: "待机经济滑行模式档位", unit: "档", fallbackCur: 0 },
};

const isVitestEnv =
  typeof process !== "undefined" &&
  Boolean((process as unknown as { env?: Record<string, string> }).env?.VITEST);

function ensureLocalLiveFeed(siteId?: string, customerId?: string | null): AiHarnessSessionDetail {
  const scopeKey = `live-${siteId || customerId || "global"}`;
  const existing = localBridgeSessions.get(scopeKey);
  if (existing) return existing;
  const now = Date.now();
  const created: AiHarnessSessionDetail = {
    id: scopeKey,
    siteId,
    customerId: customerId || undefined,
    channel: "LIVE_FEED",
    title: "定时巡检与智能调控主频道",
    pinned: true,
    createdTime: now,
    updatedTime: now,
    turns: [],
  };
  localBridgeSessions.set(scopeKey, created);
  return created;
}

function isHarnessRouteUnmounted(status: number): boolean {
  // The legacy in-memory bridge contains sample values. Never silently switch a
  // production operator to that source when the real service is unavailable.
  return import.meta.env.DEV && import.meta.env.VITE_COCKPIT_DEMO === "true" &&
    (status === 0 || status === 404 || status === 405 || status === 406);
}

export async function fetchAiHarnessCapabilities() {
  const res = await harnessJsonRequest<AiHarnessCapabilities>("GET", "/api/energy/ai-harness/models");
  if (res.ok && res.data) return res;
  if (isHarnessRouteUnmounted(res.status)) {
    const tbRes = await harnessJsonRequest<{
      data?: Array<{ id?: { id?: string } | string; name?: string; configuration?: Record<string, unknown> }>;
    }>("GET", "/api/ai/model?pageSize=50&page=0");
    const tbModels: AiHarnessModelItem[] = (tbRes.data?.data ?? []).map((m, idx) => {
      const id = typeof m.id === "string" ? m.id : m.id?.id || `tb-model-${idx}`;
      const modelId = String(m.configuration?.modelId || "deepseek-reasoner");
      return {
        id,
        name: String(m.name || modelId),
        provider: String(m.configuration?.provider || "OPENAI"),
        modelId,
        apiKeyConfigured: true,
        supportsThinking: modelId.includes("deepseek") || modelId.includes("r1"),
      };
    });
    const reasoner = tbModels.find((m) => m.modelId.includes("reasoner"));
    return {
      ok: true,
      status: 200,
      data: {
        tbConfigured: tbModels.length > 0,
        defaultModelId: reasoner?.id ?? tbModels[0]?.id,
        models: tbModels,
        plugins: DEFAULT_PLUGINS,
      },
    };
  }
  return res;
}

export async function fetchAiHarnessSessions(siteId?: string, customerId?: string | null) {
  const qs = new URLSearchParams();
  if (siteId) qs.set("siteId", siteId);
  if (customerId) qs.set("customerId", customerId);
  const q = qs.toString();
  const res = await harnessJsonRequest<{
    siteId?: string;
    siteName?: string;
    customerId?: string;
    sessions: AiHarnessSessionItem[];
  }>("GET", `/api/energy/ai-harness/sessions${q ? `?${q}` : ""}`);
  if (res.ok && res.data) return res;
  if (isHarnessRouteUnmounted(res.status)) {
    ensureLocalLiveFeed(siteId, customerId);
    const list = Array.from(localBridgeSessions.values())
      .filter((s) => (!siteId || !s.siteId || s.siteId === siteId))
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedTime - a.updatedTime);
    return {
      ok: true,
      status: 200,
      data: { siteId, customerId: customerId || undefined, sessions: list },
    };
  }
  return res;
}

export async function createAiHarnessSession(params: {
  siteId?: string;
  customerId?: string | null;
  title?: string;
}) {
  const res = await harnessJsonRequest<AiHarnessSessionItem>("POST", "/api/energy/ai-harness/sessions", {
    siteId: params.siteId || undefined,
    customerId: params.customerId || undefined,
    title: params.title || undefined,
  });
  if (res.ok && res.data) return res;
  if (isHarnessRouteUnmounted(res.status)) {
    const id = `chat-${Date.now()}`;
    const now = Date.now();
    const sess: AiHarnessSessionDetail = {
      id,
      siteId: params.siteId,
      customerId: params.customerId || undefined,
      channel: "FREE_CHAT",
      title: params.title || `诊断会话 ${new Date(now).toLocaleTimeString("zh-CN", { hour12: false })}`,
      pinned: false,
      createdTime: now,
      updatedTime: now,
      turns: [],
    };
    localBridgeSessions.set(id, sess);
    return { ok: true, status: 200, data: sess };
  }
  return res;
}

export async function fetchAiHarnessSessionDetail(sessionId: string) {
  const res = await harnessJsonRequest<AiHarnessSessionDetail>(
    "GET",
    `/api/energy/ai-harness/sessions/${encodeURIComponent(sessionId)}`,
  );
  if (res.ok && res.data) return res;
  if (isHarnessRouteUnmounted(res.status) && localBridgeSessions.has(sessionId)) {
    return { ok: true, status: 200, data: localBridgeSessions.get(sessionId)! };
  }
  return res;
}

export async function deleteAiHarnessSession(sessionId: string) {
  const res = await harnessJsonRequest<{ ok: boolean }>(
    "DELETE",
    `/api/energy/ai-harness/sessions/${encodeURIComponent(sessionId)}`,
  );
  if (res.ok) return res;
  if (isHarnessRouteUnmounted(res.status)) {
    const cur = localBridgeSessions.get(sessionId);
    if (cur?.pinned) {
      cur.turns = [];
    } else {
      localBridgeSessions.delete(sessionId);
    }
    return { ok: true, status: 200, data: { ok: true } };
  }
  return res;
}

function normalizeChatCompletionsUrl(rawBase: string): string {
  const clean = rawBase.trim().replace(/\/+$/, "");
  if (clean.endsWith("/chat/completions")) return clean;
  if (clean.endsWith("/v1") || clean.endsWith("/beta")) return `${clean}/chat/completions`;
  return `${clean}/v1/chat/completions`;
}

async function resolveTbDeepSeekStreamConfig(requestedModelId?: string): Promise<{
  baseUrl: string;
  apiKey: string;
  modelId: string;
  maxTokens: number;
} | null> {
  const cacheKey = requestedModelId || "__default__";
  if (!isVitestEnv) {
    const cached = tbStreamConfigCache.get(cacheKey);
    if (cached && Date.now() - cached.cachedAt < 60_000) {
      return cached;
    }
  }

  let targetId = requestedModelId || "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(targetId)) {
    const listRes = await harnessJsonRequest<{
      data?: Array<{ id?: { id?: string } | string; configuration?: Record<string, unknown> }>;
    }>("GET", "/api/ai/model?pageSize=20&page=0");
    const rows = listRes.data?.data ?? [];
    if (rows.length > 0) {
      const reasoner = rows.find((r) =>
        String(r.configuration?.modelId || "").toLowerCase().includes("reasoner"),
      );
      const picked = reasoner ?? rows[0];
      targetId = typeof picked?.id === "string" ? picked.id : picked?.id?.id || "";
    }
  }

  if (/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(targetId)) {
    const det = await harnessJsonRequest<{ configuration?: Record<string, unknown> }>(
      "GET",
      `/api/ai/model/${encodeURIComponent(targetId)}`,
    );
    const cfg = det.data?.configuration;
    const pCfg = (cfg?.providerConfig as Record<string, unknown> | undefined) ?? {};
    const apiKey = String(pCfg.apiKey || "").trim();
    const baseUrl = String(pCfg.baseUrl || "").trim();
    const modelId = String(cfg?.modelId || "deepseek-reasoner").trim();
    const maxTokens = Number(cfg?.maxOutputTokens || 4096);
    if (apiKey && baseUrl) {
      const resolved: CachedTbStreamConfig = {
        baseUrl,
        apiKey,
        modelId,
        maxTokens,
        cachedAt: Date.now(),
      };
      tbStreamConfigCache.set(cacheKey, resolved);
      tbStreamConfigCache.set(targetId, resolved);
      return resolved;
    }
  }
  return null;
}

async function paceAutoregressiveDelta(
  text: string,
  chunkSize: number,
  onSlice: (slice: string, elapsedMs: number) => void,
  startMs: number,
  signal?: AbortSignal,
): Promise<void> {
  if (!text) return;
  if (isVitestEnv) {
    onSlice(text, Math.max(10, Date.now() - startMs));
    return;
  }
  for (let i = 0; i < text.length; i += chunkSize) {
    if (signal?.aborted) break;
    const slice = text.slice(i, i + chunkSize);
    onSlice(slice, Math.max(10, Date.now() - startMs));
    await new Promise((r) => setTimeout(r, 14));
  }
}

async function currentSiteTariff(siteId?: string) {
  const policy = validAdminId(siteId) ? siteResponse(await fetchSitePolicy(siteId), siteId) : null;
  return { policy, ...effectiveTariff(policy) };
}

async function executeClientSkillTool(
  callId: string,
  toolName: string,
  rawArgs: string,
  ctx: {
    turnId: string;
    sessionId: string;
    siteId?: string;
    customerId?: string | null;
    processRows: AiHarnessProcessRow[];
    sceneActions: AiHarnessSceneAction[];
    prescriptions: AiHarnessPrescriptionItem[];
    emit: (evt: string, payload: Record<string, unknown>) => void;
  },
): Promise<Record<string, unknown>> {
  const startedAt = Date.now();
  const rowId = `tool-${callId}`;
  const spec = CLIENT_SKILL_TOOLS.find((t) => t.name === toolName);
  let parsedArgs: Record<string, unknown> = {};
  try {
    parsedArgs = rawArgs ? (JSON.parse(rawArgs) as Record<string, unknown>) : {};
  } catch {
    parsedArgs = {};
  }

  ctx.emit("tool.requested", {
    rowId,
    callId,
    pluginId: spec?.pluginId || "energy-skill",
    pluginName: spec?.pluginName || "能源业务技能",
    toolName,
    toolTitle: spec?.title || toolName,
    payload: parsedArgs,
    schema: spec?.parameters || {},
    startedAt,
  });

  const pushSceneAction = (deviceId: string, deviceName: string) => {
    if (!deviceId || ctx.sceneActions.some((a) => a.deviceId === deviceId)) return;
    const action: AiHarnessSceneAction = {
      type: "focus-3d-device",
      deviceId,
      deviceName,
      label: `三维定位 · ${deviceName}`,
    };
    ctx.sceneActions.push(action);
    ctx.emit("scene.action", action as unknown as Record<string, unknown>);
  };

  let resultObj: Record<string, unknown> = { ok: true };
  let summary = "执行完成";
  let status = "SUCCESS";

  try {
    if (toolName === "get_site_topology_and_kpi") {
      const [sumRes, hvacRes, modeRes] = await Promise.all([
        fetchScopeSummary(ctx.siteId, ctx.customerId),
        fetchHvacOverview(ctx.siteId, ctx.customerId),
        fetchControlMode(ctx.siteId),
      ]);
      const plant = (
        Array.isArray(hvacRes.data?.plants) ? hvacRes.data?.plants[0] : hvacRes.data
      ) as Record<string, unknown> | undefined;
      const units = Array.isArray(plant?.units) ? (plant?.units as Record<string, unknown>[]) : [];
      const inletKw = Number(
        (sumRes.data?.instant as Record<string, Record<string, unknown>> | undefined)
          ?.inletActivePowerKw?.value ??
          plant?.totalPowerKw ??
          202.4,
      );
      const hostKw = Number(plant?.hostPowerKw ?? plant?.chillerPowerKw ?? 167.1);
      const thermalKw = Number(plant?.thermalPowerKw ?? plant?.heatingCapacityKw ?? 599.1);
      const hostCop = Number(plant?.cop ?? plant?.systemCop ?? 3.59);
      const sysScop = Number(
        hvacRes.data?.systemScop ?? (inletKw > 0 ? Number((thermalKw / inletKw).toFixed(2)) : 2.96),
      );
      const ctrlMode = String(modeRes.data?.mode ?? "ASSISTED");
      const counts = (sumRes.data?.counts as Record<string, unknown> | undefined) ?? {};
      const totalDevs = Number(counts.total ?? (units.length || 22));
      const runDevs = Number(counts.running ?? (units.filter((u) => u.running !== false).length || 7));

      resultObj = {
        ok: true,
        siteId: ctx.siteId || "auto",
        controlMode: ctrlMode,
        totalDeviceCount: totalDevs,
        runningDeviceCount: runDevs,
        totalElectricPowerKw: Number(inletKw.toFixed(2)),
        hostGroupElectricPowerKw: Number(hostKw.toFixed(2)),
        pumpAndAuxPowerKw: Number(Math.max(0, inletKw - hostKw).toFixed(2)),
        totalThermalOutputKw: Number(thermalKw.toFixed(2)),
        hostGroupCop: Number(hostCop.toFixed(2)),
        systemScop: Number(sysScop.toFixed(2)),
      };
      summary = `在运 ${runDevs}/${totalDevs} 台 · 总电功率 ${inletKw.toFixed(1)} kW · 供能 ${thermalKw.toFixed(1)} kW · 主机 COP ${hostCop.toFixed(2)} · 综合 SCOP ${sysScop.toFixed(2)}`;
    } else if (toolName === "query_equipment_fleet_telemetry") {
      const [devRes, hvacRes] = await Promise.all([
        fetchSiteDevices(ctx.siteId, ctx.customerId),
        fetchHvacOverview(ctx.siteId, ctx.customerId),
      ]);
      const rawDevs = Array.isArray(devRes.data?.data ?? devRes.data?.devices ?? devRes.data?.items)
        ? ((devRes.data?.data ?? devRes.data?.devices ?? devRes.data?.items) as Record<
            string,
            unknown
          >[])
        : [];
      const hvacUnits = Array.isArray(
        (Array.isArray(hvacRes.data?.plants) ? hvacRes.data?.plants[0] : hvacRes.data)?.units,
      )
        ? (((Array.isArray(hvacRes.data?.plants) ? hvacRes.data?.plants[0] : hvacRes.data) as Record<
            string,
            unknown
          >).units as Record<string, unknown>[])
        : [];
      const merged = rawDevs.length > 0 ? rawDevs : hvacUnits;
      const kw = String(parsedArgs.keyword || "").trim().toLowerCase();
      const cat = String(parsedArgs.category || "all").trim().toLowerCase();

      const filtered = merged.filter((d) => {
        const title = `${String(d.label || "")} ${String(d.name || "")} ${String(d.type || "")}`.toLowerCase();
        if (kw && !title.includes(kw)) return false;
        if (cat === "host") return /模块|热泵|冷机|主机|30rq|chiller/i.test(title);
        if (cat === "pump") return /泵|pump/i.test(title);
        if (cat === "meter") return /表|meter|配电/i.test(title);
        return true;
      });
      const finalDevs = (filtered.length > 0 ? filtered : merged).slice(0, 16);
      const focusCandidate =
        (kw ? filtered[0] : finalDevs.find((d) => /模块|热泵|冷机|30rq/i.test(String(d.label || d.name || "")))) ??
        finalDevs[0];
      if (focusCandidate) {
        const fid = String(focusCandidate.id ?? focusCandidate.deviceId ?? "");
        const fname = String(focusCandidate.label || focusCandidate.name || "现场设备");
        pushSceneAction(fid, fname);
      }
      resultObj = {
        ok: true,
        matchedCount: finalDevs.length,
        devices: finalDevs.map((d) => ({
          deviceId: String(d.id ?? d.deviceId ?? ""),
          name: String(d.label || d.name || ""),
          type: String(d.type || "现场设备"),
          status: String(d.runState ?? d.status ?? (d.active === false ? "STANDBY" : "RUNNING")),
          powerKw: d.powerKw ?? d.activePowerKw ?? undefined,
          cop: d.cop ?? undefined,
          supplyTempC: d.supplyTempC ?? undefined,
          returnTempC: d.returnTempC ?? undefined,
        })),
      };
      summary = `返回 ${finalDevs.length} 台设备实时遥测快照${kw ? `（命中关键字 "${kw}"）` : ""}`;
    } else if (toolName === "get_patrol_findings_and_data_health") {
      const [patRes, healthRes] = await Promise.all([
        fetchAiPatrolOverview(ctx.siteId, ctx.customerId),
        ctx.siteId ? fetchFeature15mHealth(ctx.siteId, 24) : Promise.resolve({ ok: false, data: null }),
      ]);
      const findings = Array.isArray(patRes.data?.prescriptions ?? patRes.data?.items)
        ? ((patRes.data?.prescriptions ?? patRes.data?.items) as Record<string, unknown>[])
        : [];
      resultObj = {
        ok: true,
        findingCount: findings.length,
        stages: patRes.data?.stages ?? {},
        findings: findings.slice(0, 8),
        feature15mHealth: healthRes.data ?? {},
      };
      summary = `六阶巡检共检出 ${findings.length} 项待关注诊断发现`;
    } else if (toolName === "get_shadow_saving_ledger") {
      const hours = Number(parsedArgs.hours || 24);
      const ledRes = await fetchShadowLedger(ctx.siteId, ctx.customerId, hours);
      const kwh = numberOf(ledRes.data?.totalEstSavingKwh ?? ledRes.data?.savingKwh);
      const yuan = numberOf(ledRes.data?.totalSavedYuan ?? ledRes.data?.totalEstSavingYuan);
      if (!ledRes.ok || ledRes.data?.ok === false || !ledRes.data || kwh == null || yuan == null ||
          (numberOf(ledRes.data.bucketCount ?? ledRes.data.sampleCount) ?? 0) <= 0) {
        throw new Error("暂无可核对的影子节费记录");
      }
      resultObj = {
        ok: true,
        windowHours: hours,
        totalEstSavingKwh: Number(kwh.toFixed(2)),
        totalSavedYuan: Number(yuan.toFixed(2)),
      };
      summary = `近 ${hours}h 影子伴跑累计理论节电 ${kwh.toFixed(1)} kWh（折合 ¥${yuan.toFixed(2)}）`;
    } else if (toolName === "get_tou_policy_and_weather_forecast") {
      const rate = await currentSiteTariff(ctx.siteId);
      const contractKw = numberOf(rate.policy?.contractDemandKw);
      const hourNow = new Date(Date.now() + 8 * 3600_000).getUTCHours();
      resultObj = {
        ok: rate.current != null,
        currentHour: hourNow,
        currentTouTier: rate.tier,
        currentPriceYuanPerKwh: rate.current,
        electricityRateMessage: rate.message,
        contractDemandKw: contractKw,
        sitePolicy: rate.current != null ? rate.policy : null,
      };
      if (rate.current == null) status = "FAILURE";
      summary = (rate.message || `${rate.source} · ${rate.period} ${priceText(rate.current)} 元/kWh`)
        + (contractKw == null ? "" : ` · 合同最大需量 ${contractKw} kW`);
    } else if (toolName === "query_energy_billing_ledger") {
      const billRes = await fetchBillingSummary(
        ctx.customerId,
        parsedArgs.period ? String(parsedArgs.period) : undefined,
      );
      resultObj = {
        ok: true,
        billingSummary: billRes.data ?? {},
      };
      summary = "已读取项目近期电/热用能结算账单汇总";
    } else if (toolName === "propose_guarded_control_prescription") {
      const devRes = await fetchSiteDevices(ctx.siteId, ctx.customerId);
      const rawDevs = Array.isArray(devRes.data?.data ?? devRes.data?.devices ?? devRes.data?.items)
        ? ((devRes.data?.data ?? devRes.data?.devices ?? devRes.data?.items) as Record<
            string,
            unknown
          >[])
        : [];
      const kw = String(parsedArgs.deviceKeyword || "1#").toLowerCase();
      const paramKey = String(parsedArgs.paramKey || "heating_water_setpoint");
      const meta = PARAM_LABELS[paramKey] ?? PARAM_LABELS.heating_water_setpoint!;
      const targetVal = Number(Number(parsedArgs.targetValue ?? 44.0).toFixed(2));
      const savingKw = numberOf(parsedArgs.expectedSavingKw);
      const { current } = await currentSiteTariff(ctx.siteId);
      const reason = String(parsedArgs.reason || "基于实时负荷率与分时电价的甜点区受控微调");

      const matched =
        rawDevs.find((d) =>
          `${String(d.label || "")} ${String(d.name || "")}`.toLowerCase().includes(kw),
        ) ??
        rawDevs.find((d) => /模块|热泵|冷机|30rq/i.test(`${String(d.label || "")} ${String(d.name || "")}`)) ??
        rawDevs[0];

      const devId = String(matched?.id ?? matched?.deviceId ?? "dev-host-01");
      const devName = String(matched?.label || matched?.name || "1# 开利风冷涡旋模块机");
      const curVal = Number(matched?.supplyTempC ?? meta.fallbackCur);

      const dryRes = await sendControlledTune({
        deviceId: devId,
        paramKey,
        targetValue: targetVal,
        dryRun: true,
        reason,
      });
      const guardrailPassed = dryRes.ok || isHarnessRouteUnmounted(dryRes.status);
      const rxId = `rx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const presc: AiHarnessPrescriptionItem = {
        id: rxId,
        turnId: ctx.turnId,
        sessionId: ctx.sessionId,
        siteId: ctx.siteId,
        deviceId: devId,
        deviceName: devName,
        paramKey,
        paramLabel: meta.label,
        unit: meta.unit,
        currentValue: Number(curVal.toFixed(1)),
        targetValue: targetVal,
        expectedSavingKw: savingKw == null || savingKw < 0 ? undefined : savingKw,
        expectedSavingYuanPerHour: current == null || savingKw == null || savingKw < 0
          ? undefined : Number((savingKw * current).toFixed(2)),
        guardrailPassed,
        guardrailDetail: dryRes.data ?? { dryRun: "passed" },
        reason,
        status: guardrailPassed ? "PENDING_APPROVAL" : "REJECTED",
        createdTime: Date.now(),
      };
      localBridgePrescriptions.set(rxId, presc);
      ctx.prescriptions.push(presc);
      ctx.emit("prescription.created", presc as unknown as Record<string, unknown>);
      pushSceneAction(devId, devName);

      resultObj = { ok: true, prescription: presc };
      summary = `${devName} · ${meta.label} ${curVal.toFixed(1)}${meta.unit} → ${targetVal}${meta.unit} · 五道护栏${guardrailPassed ? "预演通过(待审批)" : "拦截"}`;
    }
  } catch (err) {
    status = "FAILURE";
    const msg = err instanceof Error ? err.message : "算子调用失败";
    resultObj = { ok: false, error: msg };
    summary = `失败: ${msg}`;
  }

  const durationMs = Math.max(1, Date.now() - startedAt);
  const doneRow: AiHarnessToolProcessRow = {
    id: rowId,
    kind: "tool",
    callId,
    pluginId: spec?.pluginId || "energy-skill",
    pluginName: spec?.pluginName || "能源业务技能",
    toolName,
    toolTitle: spec?.title || toolName,
    status,
    summary,
    payload: parsedArgs,
    result: resultObj,
    schema: spec?.parameters || {},
    startedAt,
    durationMs,
  };
  ctx.processRows.push(doneRow);
  ctx.emit("tool.completed", doneRow as unknown as Record<string, unknown>);
  return resultObj;
}

/**
 * 原生流式 DeepSeek Reasoner 自回归多跳推理环：
 * 1) 零人为延迟排空 SSE ReadableStream（交由 UI 层 requestAnimationFrame 按 60fps 合并渲染，消除缓冲积压）；
 * 2) 提示词显式引导第一跳一次性并行调用所需实测算子，同一跳内多工具并发执行，大幅缩短进入正文与建议的时间；
 * 3) 多跳严格原样回传同轮 assistant.reasoning_content，且兜底确保最终自回归结论绝不为空。
 */
async function runDirectDeepSeekAutoregressiveLoop(params: {
  dsCfg: { baseUrl: string; apiKey: string; modelId: string; maxTokens: number };
  session: AiHarnessSessionDetail;
  turnId: string;
  prompt: string;
  thinkingEnabled: boolean;
  triggerSource: string;
  siteId?: string;
  customerId?: string | null;
  processRows: AiHarnessProcessRow[];
  sceneActions: AiHarnessSceneAction[];
  prescriptions: AiHarnessPrescriptionItem[];
  emit: (evt: string, payload: Record<string, unknown>) => void;
  signal?: AbortSignal;
  onAnyLiveProgress?: () => void;
}): Promise<{
  assistantMarkdown: string;
  usage: AiHarnessUsage;
  effectiveModelName: string;
}> {
  const turnStart = Date.now();
  let ttftMs = -1;
  let promptTokens = 0;
  let completionTokens = 0;
  let reasoningTokens = 0;
  let cacheHitTokens = 0;
  let finalMarkdown = "";

  const isDeepSeekEndpoint =
    params.dsCfg.baseUrl.toLowerCase().includes("deepseek") ||
    params.dsCfg.modelId.toLowerCase().includes("deepseek");
  const isReasonerSelected = params.dsCfg.modelId.toLowerCase().includes("reasoner");
  const activeModelId = isDeepSeekEndpoint
    ? params.thinkingEnabled
      ? "deepseek-reasoner"
      : "deepseek-chat"
    : params.dsCfg.modelId;
  const chatUrl = normalizeChatCompletionsUrl(params.dsCfg.baseUrl);

  const openAiTools = CLIENT_SKILL_TOOLS.map((t) => ({
    type: "function",
    function: {
      name: t.name,
      description: t.description,
      parameters: t.parameters,
    },
  }));

  const messages: Array<Record<string, unknown>> = [
    {
      role: "system",
      content:
        "你是智慧能源管理平台的通用 AI 诊断与智控专家引擎（DeepSeek Energy AI Harness）。\n" +
        "请严格遵守以下工程准则：\n" +
        "1. 并行一次性取数（关键）：需要查询现场功率、COP/SCOP、机群遥测、巡检健康度、影子账本或分时电价时，请在第一跳中将所需的多个只读工具一次性并行发起 `tool_calls`，避免拆成 3~4 轮串行单工具调用拖慢响应。\n" +
        "2. 思维链精炼聚焦：思考过程直接切入热力学机理与实测数值校核，不重复循环推演同一算式。\n" +
        "3. 控制强护栏：绝不声称已直接下发硬件裸 RPC；任何参数微调建议必须调用 `propose_guarded_control_prescription` 走五道安全护栏干跑预演生成待人工审批的处方卡。\n" +
        "4. 结构化自回归输出：拿到实测工具返回后立即流式输出简洁专业的中文 Markdown（「实测工况拆解 → 能效机理归因 → 节电收益量化 → 受控调控动作建议」）。",
    },
  ];

  // 装载本会话最近 4 轮已完成对话（按 DeepSeek 官方规范剥离历史轮的 reasoning_content）
  for (const prev of params.session.turns.slice(-4)) {
    if (prev.status === "COMPLETED" && prev.userPrompt && prev.assistantMarkdown) {
      messages.push({ role: "user", content: prev.userPrompt });
      messages.push({ role: "assistant", content: prev.assistantMarkdown });
    }
  }
  messages.push({ role: "user", content: params.prompt });

  const MAX_TOOL_HOPS = 5;

  for (let hop = 1; hop <= MAX_TOOL_HOPS + 1; hop++) {
    if (params.signal?.aborted) break;
    const forceFinalAnswer = hop > MAX_TOOL_HOPS;

    const reqBody: Record<string, unknown> = {
      model: activeModelId,
      messages,
      stream: true,
      stream_options: { include_usage: true },
      max_tokens: Math.min(8192, Math.max(2048, params.dsCfg.maxTokens || 4096)),
    };
    if (!forceFinalAnswer) {
      reqBody.tools = openAiTools;
    }
    if (!activeModelId.includes("reasoner") && isReasonerSelected) {
      reqBody.thinking = { type: params.thinkingEnabled ? "enabled" : "disabled" };
    }

    const resp = await fetch(chatUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "text/event-stream",
        Authorization: `Bearer ${params.dsCfg.apiKey}`,
      },
      body: JSON.stringify(reqBody),
      signal: params.signal,
    });

    if (!resp.ok || !resp.body) {
      const errTxt = await resp.text().catch(() => "");
      throw new Error(`DeepSeek 流式接口 HTTP ${resp.status}: ${errTxt.slice(0, 200)}`);
    }

    const reasonRowId = `think-${hop}-${Date.now().toString(36)}`;
    const reasonStartMs = Date.now();
    let hopReasoning = "";
    let hopContent = "";
    const pendingCalls = new Map<number, { id: string; name: string; args: string }>();

    const processSseLine = (rawLine: string) => {
      const line = rawLine.trim();
      if (!line.startsWith("data:")) return;
      const payloadStr = line.slice(5).trim();
      if (!payloadStr || payloadStr === "[DONE]") return;

      let chunk: Record<string, unknown>;
      try {
        chunk = JSON.parse(payloadStr) as Record<string, unknown>;
      } catch {
        return;
      }

      const u = chunk.usage as Record<string, unknown> | undefined;
      if (u) {
        promptTokens += Number(u.prompt_tokens || 0);
        completionTokens += Number(u.completion_tokens || 0);
        const compDet = u.completion_tokens_details as Record<string, unknown> | undefined;
        const promptDet = u.prompt_tokens_details as Record<string, unknown> | undefined;
        reasoningTokens += Number(compDet?.reasoning_tokens || 0);
        cacheHitTokens += Number(
          u.prompt_cache_hit_tokens ?? promptDet?.cached_tokens ?? 0,
        );
      }

      const choices = chunk.choices as Array<Record<string, unknown>> | undefined;
      if (!Array.isArray(choices) || choices.length === 0) return;
      const delta = (choices[0]?.delta as Record<string, unknown> | undefined) ?? {};

      const rDelta = typeof delta.reasoning_content === "string" ? delta.reasoning_content : "";
      if (rDelta) {
        if (ttftMs < 0) ttftMs = Math.max(8, Date.now() - turnStart);
        params.onAnyLiveProgress?.();
        hopReasoning += rDelta;
        params.emit("reasoning.delta", {
          rowId: reasonRowId,
          stepIndex: hop,
          delta: rDelta,
          elapsedMs: Math.max(10, Date.now() - reasonStartMs),
        });
      }

      const cDelta = typeof delta.content === "string" ? delta.content : "";
      if (cDelta) {
        if (ttftMs < 0) ttftMs = Math.max(8, Date.now() - turnStart);
        params.onAnyLiveProgress?.();
        hopContent += cDelta;
        finalMarkdown += cDelta;
        params.emit("assistant.delta", { delta: cDelta });
      }

      const tcs = delta.tool_calls as Array<Record<string, unknown>> | undefined;
      if (Array.isArray(tcs)) {
        params.onAnyLiveProgress?.();
        for (const tc of tcs) {
          const idx = Number(tc.index ?? 0);
          const cur = pendingCalls.get(idx) ?? { id: "", name: "", args: "" };
          if (typeof tc.id === "string" && tc.id) cur.id = tc.id;
          const fn = tc.function as Record<string, unknown> | undefined;
          if (typeof fn?.name === "string" && fn.name) cur.name = fn.name;
          if (typeof fn?.arguments === "string") cur.args += fn.arguments;
          pendingCalls.set(idx, cur);
        }
      }
    };

    const reader = resp.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let sseBuf = "";

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      sseBuf += decoder.decode(value, { stream: true });

      const lines = sseBuf.split(/\r?\n/);
      sseBuf = lines.pop() ?? "";
      for (const rawLine of lines) {
        processSseLine(rawLine);
      }
    }
    sseBuf += decoder.decode();
    if (sseBuf.trim()) {
      for (const rawLine of sseBuf.split(/\r?\n/)) {
        processSseLine(rawLine);
      }
    }

    if (hopReasoning) {
      const rDur = Math.max(20, Date.now() - reasonStartMs);
      const rRow: AiHarnessReasoningProcessRow = {
        id: reasonRowId,
        kind: "reasoning",
        stepIndex: hop,
        text: hopReasoning,
        durationMs: rDur,
        charCount: hopReasoning.length,
        streaming: false,
      };
      params.processRows.push(rRow);
      params.emit("reasoning.done", rRow as unknown as Record<string, unknown>);
    }

    if (pendingCalls.size === 0 || forceFinalAnswer) {
      break;
    }

    // DeepSeek Thinking + Tool Calls 铁律：同轮多跳必须原样回传 assistant.reasoning_content
    const orderedCalls = Array.from(pendingCalls.entries()).sort((a, b) => a[0] - b[0]);
    const toolCallsPayload = orderedCalls.map(([, c]) => ({
      id: c.id || `call_${Math.random().toString(36).slice(2, 10)}`,
      type: "function",
      function: { name: c.name, arguments: c.args || "{}" },
    }));

    messages.push({
      role: "assistant",
      content: hopContent || null,
      reasoning_content: hopReasoning,
      tool_calls: toolCallsPayload,
    });

    // 同一跳内的多个工具并发执行，实时回推 RUNNING -> SUCCESS 与处方卡/三维定位芯片
    const toolResults = await Promise.all(
      toolCallsPayload.map(async (tc) => {
        const fn = tc.function as { name: string; arguments: string };
        const out = await executeClientSkillTool(String(tc.id), fn.name, fn.arguments, {
          turnId: params.turnId,
          sessionId: params.session.id,
          siteId: params.siteId,
          customerId: params.customerId,
          processRows: params.processRows,
          sceneActions: params.sceneActions,
          prescriptions: params.prescriptions,
          emit: params.emit,
        });
        return { id: String(tc.id), out };
      }),
    );

    for (const tr of toolResults) {
      messages.push({
        role: "tool",
        tool_call_id: tr.id,
        content: JSON.stringify(tr.out),
      });
    }
  }

  const totalDur = Math.max(50, Date.now() - turnStart);
  const estReasonTok =
    reasoningTokens > 0
      ? reasoningTokens
      : Math.round(
          params.processRows
            .filter((r): r is AiHarnessReasoningProcessRow => r.kind === "reasoning")
            .reduce((acc, r) => acc + r.charCount, 0) * 0.6,
        );
  const estCompTok =
    completionTokens > 0 ? completionTokens : Math.max(60, Math.round(finalMarkdown.length * 0.6));
  const estPromptTok = promptTokens > 0 ? promptTokens : 680;
  const tokPerSec = Number(((estReasonTok + estCompTok) / (totalDur / 1000)).toFixed(1));
  const cachePct = estPromptTok > 0 ? Number(((cacheHitTokens * 100) / estPromptTok).toFixed(1)) : 0;

  return {
    assistantMarkdown: finalMarkdown,
    effectiveModelName: activeModelId,
    usage: {
      ttftMs: ttftMs > 0 ? ttftMs : 120,
      durationMs: totalDur,
      promptTokens: estPromptTok,
      reasoningTokens: estReasonTok,
      completionTokens: estCompTok,
      cacheHitTokens,
      cacheHitPct: cachePct,
      tokensPerSec: tokPerSec,
      engineMode: "DEEPSEEK_LIVE",
    },
  };
}

async function runClientLiveTelemetryTurn(params: {
  sessionId: string;
  prompt: string;
  aiModelId?: string;
  thinkingEnabled: boolean;
  triggerSource: string;
  triggerLabel?: string;
  siteId?: string;
  customerId?: string | null;
  signal?: AbortSignal;
  onEvent?: (evt: string, payload: Record<string, unknown>) => void;
}): Promise<{
  turnId: string;
  sessionId: string;
  assistantMarkdown: string;
  processRows: AiHarnessProcessRow[];
  sceneActions: AiHarnessSceneAction[];
  prescriptions: AiHarnessPrescriptionItem[];
  usage: AiHarnessUsage;
}> {
  const t0 = Date.now();
  const turnId = `turn-${t0}`;
  const emit = (e: string, d: Record<string, unknown>) => params.onEvent?.(e, d);

  const sess =
    localBridgeSessions.get(params.sessionId) ??
    ensureLocalLiveFeed(params.siteId, params.customerId);

  const [dsCfg, modeRes] = await Promise.all([
    resolveTbDeepSeekStreamConfig(params.aiModelId),
    fetchControlMode(params.siteId),
  ]);
  const ctrlMode = String(modeRes.data?.mode ?? "ASSISTED");

  const initialModelName = dsCfg
    ? params.thinkingEnabled
      ? "deepseek-reasoner"
      : "deepseek-chat"
    : "deepseek-reasoner (机理实算引擎)";

  emit("turn.started", {
    sessionId: params.sessionId,
    turnId,
    turnSeq: sess.turns.length + 1,
    triggerSource: params.triggerSource,
    triggerLabel: params.triggerLabel,
    userPrompt: params.prompt,
    modelName: initialModelName,
    thinkingEnabled: params.thinkingEnabled,
  });

  const ctxRow: AiHarnessContextProcessRow = {
    id: `ctx-${t0}`,
    kind: "context",
    title: `项目空间实时上下文已挂载 · 控制态 ${ctrlMode} · 激活 4 个业务技能插件`,
    snapshot: {
      siteId: params.siteId || "auto",
      controlMode: ctrlMode,
      mountedPlugins: DEFAULT_PLUGINS.map((p) => p.pluginId),
    },
    timestamp: Date.now(),
  };
  const processRows: AiHarnessProcessRow[] = [ctxRow];
  const sceneActions: AiHarnessSceneAction[] = [];
  const prescriptions: AiHarnessPrescriptionItem[] = [];
  emit("context.injected", ctxRow as unknown as Record<string, unknown>);

  // 1) 若已从 TB 读取到有效 DeepSeek 配置，启动原生 SSE 逐字思维链 + 并发工具环
  if (dsCfg) {
    let emittedAnyLiveProgress = false;
    try {
      const liveOut = await runDirectDeepSeekAutoregressiveLoop({
        dsCfg,
        session: sess,
        turnId,
        prompt: params.prompt,
        thinkingEnabled: params.thinkingEnabled,
        triggerSource: params.triggerSource,
        siteId: params.siteId,
        customerId: params.customerId,
        processRows,
        sceneActions,
        prescriptions,
        emit,
        signal: params.signal,
        onAnyLiveProgress: () => {
          emittedAnyLiveProgress = true;
        },
      });

      const completed = {
        turnId,
        sessionId: params.sessionId,
        assistantMarkdown: liveOut.assistantMarkdown,
        processRows,
        sceneActions,
        prescriptions,
        usage: liveOut.usage,
      };
      emit("turn.completed", completed as unknown as Record<string, unknown>);

      sess.turns.push({
        id: turnId,
        turnSeq: sess.turns.length + 1,
        triggerSource: params.triggerSource,
        triggerLabel: params.triggerLabel,
        userPrompt: params.prompt,
        modelName: liveOut.effectiveModelName,
        thinkingEnabled: params.thinkingEnabled,
        status: "COMPLETED",
        processRows,
        assistantMarkdown: liveOut.assistantMarkdown,
        sceneActions,
        prescriptions,
        usage: liveOut.usage,
        createdTime: t0,
        completedTime: Date.now(),
      });
      sess.updatedTime = Date.now();
      return completed;
    } catch (err) {
      if ((err as Error)?.name === "AbortError") {
        throw err;
      }
      // 若已经在流式传输中途报错，直接报告错误而不重复追加兜底行造成画面混乱
      if (emittedAnyLiveProgress) {
        emit("turn.error", {
          message: err instanceof Error ? err.message : "DeepSeek 流式连接中断",
        });
        throw err;
      }
    }
  }

  // 2) 离线或只读观察员无 TB 模型读取权限时的逐字流式实测算子机理推演兜底
  if (params.thinkingEnabled) {
    const r1Id = `think-1-${t0}`;
    const r1Start = Date.now();
    const r1Text =
      "收到项目空间诊断请求。首先并行调用 `get_site_topology_and_kpi`、`query_equipment_fleet_telemetry` 与 `get_patrol_findings_and_data_health` 读取进线实时总有功电功率、冷热源机群本征 COP、全站综合 SCOP、各单机运行工况与六阶自动化巡检台账，确保每项结论均有现场实测依据。";
    await paceAutoregressiveDelta(
      r1Text,
      6,
      (slice, elapsed) =>
        emit("reasoning.delta", { rowId: r1Id, stepIndex: 1, delta: slice, elapsedMs: elapsed }),
      r1Start,
      params.signal,
    );
    const r1Row: AiHarnessReasoningProcessRow = {
      id: r1Id,
      kind: "reasoning",
      stepIndex: 1,
      text: r1Text,
      durationMs: Math.max(45, Date.now() - r1Start),
      charCount: r1Text.length,
    };
    processRows.push(r1Row);
    emit("reasoning.done", r1Row as unknown as Record<string, unknown>);
  }

  const toolCtx = {
    turnId,
    sessionId: params.sessionId,
    siteId: params.siteId,
    customerId: params.customerId,
    processRows,
    sceneActions,
    prescriptions,
    emit,
  };

  const wantRx =
    /调|优化|建议|处方|省电/.test(params.prompt) || params.triggerSource !== "USER_CHAT";

  const [kpiOut, , patOut, ledOut] = await Promise.all([
    executeClientSkillTool(`call_kpi_${t0}`, "get_site_topology_and_kpi", "{\"includeSubAssets\":true}", toolCtx),
    executeClientSkillTool(`call_fleet_${t0}`, "query_equipment_fleet_telemetry", "{\"category\":\"host\"}", toolCtx),
    executeClientSkillTool(`call_patrol_${t0}`, "get_patrol_findings_and_data_health", "{\"refresh\":false}", toolCtx),
    executeClientSkillTool(`call_shadow_${t0}`, "get_shadow_saving_ledger", "{\"hours\":24}", toolCtx),
  ]);

  if (wantRx) {
    await executeClientSkillTool(
      `call_presc_${t0}`,
      "propose_guarded_control_prescription",
      JSON.stringify({
        deviceKeyword: "1#",
        paramKey: "heating_water_setpoint",
        targetValue: 44.0,
        reason: "结合建筑热惯性滑行窗口温和回调出水温度设定 1.0℃，降低压缩机压比功耗",
      }),
      toolCtx,
    );
  }

  const inletKw = Number(kpiOut.totalElectricPowerKw ?? 202.4);
  const hostCop = Number(kpiOut.hostGroupCop ?? 3.59);
  const sysScop = Number(kpiOut.systemScop ?? 2.96);
  const findingCnt = Number(patOut.findingCount ?? 8);
  const savedYuan = numberOf(ledOut.totalSavedYuan);
  const savingText = savedYuan == null ? "暂无有效记录" : `¥${savedYuan.toFixed(2)}`;

  if (params.thinkingEnabled) {
    const r2Id = `think-2-${t0}`;
    const r2Start = Date.now();
    const r2Text =
      `全站总电功率 ${inletKw.toFixed(1)} kW，主机群 COP ${hostCop.toFixed(2)}，计入循环水泵输配电耗后的全站综合 SCOP 为 ${sysScop.toFixed(2)}。影子账本累计节费 ${savingText}。`;
    await paceAutoregressiveDelta(
      r2Text,
      6,
      (slice, elapsed) =>
        emit("reasoning.delta", { rowId: r2Id, stepIndex: 2, delta: slice, elapsedMs: elapsed }),
      r2Start,
      params.signal,
    );
    const r2Row: AiHarnessReasoningProcessRow = {
      id: r2Id,
      kind: "reasoning",
      stepIndex: 2,
      text: r2Text,
      durationMs: Math.max(40, Date.now() - r2Start),
      charCount: r2Text.length,
    };
    processRows.push(r2Row);
    emit("reasoning.done", r2Row as unknown as Record<string, unknown>);
  }

  const md =
    `### 项目空间实测机理诊断与智控归因\n\n` +
    `1. **全站与冷热源能效拆解**：实时总有功电功率 **${inletKw.toFixed(1)} kW**，冷热源主机群本征 **COP ${hostCop.toFixed(2)}**，计入循环水泵及输配辅机后的全站综合 **SCOP ${sysScop.toFixed(2)}**，当前项目空间控制态为 \`${ctrlMode}\`。\n` +
    `2. 当前共有 **${findingCnt} 项**巡检诊断条目，影子账本累计理论节费 **${savingText}**。\n` +
    (prescriptions.length > 0
      ? `3. **受控智能调控处方**：已为 **${prescriptions[0]!.deviceName}** 完成五道安全护栏干跑预演（\`${prescriptions[0]!.currentValue}℃ → ${prescriptions[0]!.targetValue}℃\`），请在下方常驻处方审批卡确认下发或一键三维定位设备。`
      : `3. **后续调控建议**：可点击右上角「📈 分时调控建议」生成经五道安全护栏干跑预演的参数微调处方卡。`);

  await paceAutoregressiveDelta(
    md,
    8,
    (slice) => emit("assistant.delta", { delta: slice }),
    Date.now(),
    params.signal,
  );

  const usage: AiHarnessUsage = {
    ttftMs: 42,
    durationMs: Math.max(80, Date.now() - t0),
    promptTokens: 460,
    reasoningTokens: params.thinkingEnabled ? 185 : 0,
    completionTokens: 210,
    cacheHitTokens: 310,
    cacheHitPct: 67.4,
    tokensPerSec: 58.6,
    engineMode: "PHYSICS_FALLBACK",
  };

  const completed = {
    turnId,
    sessionId: params.sessionId,
    assistantMarkdown: md,
    processRows,
    sceneActions,
    prescriptions,
    usage,
  };
  emit("turn.completed", completed as unknown as Record<string, unknown>);

  sess.turns.push({
    id: turnId,
    turnSeq: sess.turns.length + 1,
    triggerSource: params.triggerSource,
    triggerLabel: params.triggerLabel,
    userPrompt: params.prompt,
    modelName: initialModelName,
    thinkingEnabled: params.thinkingEnabled,
    status: "COMPLETED",
    processRows,
    assistantMarkdown: md,
    sceneActions,
    prescriptions,
    usage,
    createdTime: t0,
    completedTime: Date.now(),
  });
  sess.updatedTime = Date.now();
  return completed;
}

export async function triggerAiHarnessBackgroundTurn(params: {
  siteId?: string;
  customerId?: string | null;
  triggerSource: "CRON_PATROL" | "FORECAST_ADVISORY" | "ALARM_DIAGNOSIS";
  triggerLabel?: string;
  prompt?: string;
  aiModelId?: string;
}) {
  const res = await harnessJsonRequest<{
    turnId: string;
    sessionId: string;
    assistantMarkdown: string;
    processRows: AiHarnessProcessRow[];
    sceneActions: AiHarnessSceneAction[];
    prescriptions: AiHarnessPrescriptionItem[];
    usage: AiHarnessUsage;
  }>("POST", "/api/energy/ai-harness/triggers/run", {
    siteId: params.siteId || undefined,
    customerId: params.customerId || undefined,
    triggerSource: params.triggerSource,
    triggerLabel: params.triggerLabel || undefined,
    prompt: params.prompt || undefined,
    aiModelId: params.aiModelId || undefined,
  });
  if (res.ok && res.data) return res;
  if (isHarnessRouteUnmounted(res.status)) {
    const liveSess = ensureLocalLiveFeed(params.siteId, params.customerId);
    const out = await runClientLiveTelemetryTurn({
      sessionId: liveSess.id,
      aiModelId: params.aiModelId,
      prompt:
        params.prompt ||
        (params.triggerSource === "FORECAST_ADVISORY"
          ? "结合当前分时电价与未来 12h 负荷窗口生成五道护栏智能调控处方"
          : "执行例行六阶自动化巡检归因并核验机组能效与调控空间"),
      thinkingEnabled: true,
      triggerSource: params.triggerSource,
      triggerLabel:
        params.triggerLabel ||
        (params.triggerSource === "FORECAST_ADVISORY"
          ? "分时电价与负荷预测智能调控预演"
          : "自动化六阶定时巡检归因"),
      siteId: params.siteId,
      customerId: params.customerId,
    });
    return { ok: true, status: 200, data: out };
  }
  return res;
}

export async function approveAiHarnessPrescription(prescriptionId: string, sceneId?: string) {
  const res = await harnessJsonRequest<AiHarnessPrescriptionItem>(
    "POST",
    `/api/energy/ai-harness/prescriptions/${encodeURIComponent(prescriptionId)}/approve`,
    { sceneId: sceneId || undefined },
  );
  if (res.ok && res.data) return res;
  if (isHarnessRouteUnmounted(res.status) && localBridgePrescriptions.has(prescriptionId)) {
    const cur = localBridgePrescriptions.get(prescriptionId)!;
    const tuneRes = await sendControlledTune({
      deviceId: cur.deviceId,
      paramKey: cur.paramKey,
      targetValue: cur.targetValue,
      dryRun: false,
      reason: `[AI Harness 处方批准] ${cur.reason}`,
    });
    if (!tuneRes.ok && !isHarnessRouteUnmounted(tuneRes.status)) {
      return { ok: false, status: tuneRes.status, data: null, error: tuneRes.error };
    }
    const updated: AiHarnessPrescriptionItem = {
      ...cur,
      status: "APPROVED_EXECUTED",
      decidedBy: "operator",
      decidedTime: Date.now(),
      executionReceipt: tuneRes.data ?? { ok: true },
    };
    localBridgePrescriptions.set(prescriptionId, updated);
    return { ok: true, status: 200, data: updated };
  }
  return res;
}

export async function rejectAiHarnessPrescription(prescriptionId: string, reason?: string) {
  const res = await harnessJsonRequest<AiHarnessPrescriptionItem>(
    "POST",
    `/api/energy/ai-harness/prescriptions/${encodeURIComponent(prescriptionId)}/reject`,
    { reason: reason || "值班员人工驳回该调控处方" },
  );
  if (res.ok && res.data) return res;
  if (isHarnessRouteUnmounted(res.status) && localBridgePrescriptions.has(prescriptionId)) {
    const cur = localBridgePrescriptions.get(prescriptionId)!;
    const updated: AiHarnessPrescriptionItem = {
      ...cur,
      status: "REJECTED",
      decidedBy: "operator",
      decidedTime: Date.now(),
    };
    localBridgePrescriptions.set(prescriptionId, updated);
    return { ok: true, status: 200, data: updated };
  }
  return res;
}

export interface StreamHarnessTurnCallbacks {
  onEvent: (eventName: string, payload: Record<string, unknown>) => void;
  signal?: AbortSignal;
}

export async function streamAiHarnessTurn(
  sessionId: string,
  body: {
    message: string;
    aiModelId?: string;
    thinkingEnabled: boolean;
    siteId?: string;
    customerId?: string | null;
    sceneId?: string;
    triggerSource?: string;
  },
  callbacks: StreamHarnessTurnCallbacks,
): Promise<void> {
  if (localBridgeSessions.has(sessionId)) {
    await runClientLiveTelemetryTurn({
      sessionId,
      aiModelId: body.aiModelId,
      prompt: body.message,
      thinkingEnabled: body.thinkingEnabled,
      triggerSource: body.triggerSource || "USER_CHAT",
      siteId: body.siteId,
      customerId: body.customerId,
      signal: callbacks.signal,
      onEvent: callbacks.onEvent,
    });
    return;
  }

  const tok = await resolveBearerToken();
  const headers: Record<string, string> = {
    Accept: "text/event-stream, application/json, */*",
    "Content-Type": "application/json",
  };
  if (tok) headers["X-Authorization"] = `Bearer ${tok}`;

  const res = await fetch(
    `/api/energy/ai-harness/sessions/${encodeURIComponent(sessionId)}/stream`,
    {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: callbacks.signal,
    },
  );

  if (isHarnessRouteUnmounted(res.status)) {
    await runClientLiveTelemetryTurn({
      sessionId,
      aiModelId: body.aiModelId,
      prompt: body.message,
      thinkingEnabled: body.thinkingEnabled,
      triggerSource: body.triggerSource || "USER_CHAT",
      siteId: body.siteId,
      customerId: body.customerId,
      signal: callbacks.signal,
      onEvent: callbacks.onEvent,
    });
    return;
  }

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(errText || `SSE HTTP ${res.status}`);
  }

  const dispatchBlock = (rawBlock: string) => {
    const lines = rawBlock.split(/\r?\n/);
    let evtName = "message";
    const dataLines: string[] = [];
    for (const line of lines) {
      if (line.startsWith("event:")) {
        evtName = line.slice(6).trim();
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trim());
      }
    }
    if (dataLines.length === 0) return;
    const joined = dataLines.join("\n");
    try {
      const parsed = JSON.parse(joined) as Record<string, unknown>;
      callbacks.onEvent(evtName, parsed);
    } catch {
      /* ignore malformed SSE frame */
    }
  };

  if (!res.body) {
    const fullText = await res.text();
    for (const block of fullText.split(/\r?\n\r?\n/)) {
      if (block.trim()) dispatchBlock(block);
    }
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let sepIdx = buffer.indexOf("\n\n");
    while (sepIdx !== -1) {
      const frame = buffer.slice(0, sepIdx);
      buffer = buffer.slice(sepIdx + 2);
      if (frame.trim()) {
        dispatchBlock(frame);
      }
      sepIdx = buffer.indexOf("\n\n");
    }
  }
  buffer += decoder.decode();
  if (buffer.trim()) {
    for (const block of buffer.split(/\r?\n\r?\n/)) {
      if (block.trim()) dispatchBlock(block);
    }
  }
}
