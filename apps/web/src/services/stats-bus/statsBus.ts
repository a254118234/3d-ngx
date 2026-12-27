/**
 * WP2.3 · 前端唯一正交双统计总线（StatsBus）。
 *
 * <h3>设计职责</h3>
 * <ul>
 *   <li>以 {@code scopeType|scopeId|includeDescendants|channel|windowKey|groupBy} 为正交主键统一收口；</li>
 *   <li>并发请求去重（inflight 共享 Promise）+ 双档缓存 TTL：
 *       快通道 {@code /api/energy/scope-summary} 默认 {@code 5s}，
 *       慢通道 {@code /api/energy/comprehensive} 默认 {@code 60s}；</li>
 *   <li>严格执行铁律 D1 / WP2.2：
 *       {@code sys_run_state === 1} 为<b>停机（STOPPED）</b>，绝不用 {@code Boolean(1)} 误判为运行；
 *       分级新鲜度（实时工况 {@code 90s} / 环境传感 {@code 600s} / 计量表计 {@code 3600s}）；
 *       无分项表显式返回 {@code 待装分项表}，未接网关显式返回 {@code 待接网关}，零假数据兜底；</li>
 *   <li>切换大屏实例时调用 {@link TwinStatsBus#disposeScene} 自动注销该场景下全部定时器与订阅。</li>
 * </ul>
 */

import type { MetricFreshnessState, MetricFreshnessTier } from "@idt/shared-types";
import type { AuthHeadersConfig } from "@/core/vfsClient";

export interface ScopeSummaryResponse {
  scope: {
    type: "site" | "asset";
    id: string;
    label: string;
    includeDescendants: boolean;
  };
  asOfTs: number;
  counts: {
    total: number;
    reporting: number;
    unconnected: number;
    running: number;
    stopped: number;
    fault: number;
    stale: number;
  };
  instant: {
    inletActivePowerKw: {
      value: number | null;
      ts: number | null;
      freshness: "FRESH" | "STALE" | "UNREPORTED";
    };
    outdoorTempC: {
      value: number | null;
      ts: number | null;
      freshness: "FRESH" | "STALE" | "UNREPORTED";
    };
  };
  alarms: {
    activeTotal: number;
    critical: number;
    major: number;
    byGroup: Array<{ assetId: string; label: string; count: number }>;
  };
}

export interface ComprehensiveBreakdownRow {
  assetId: string;
  label: string;
  deviceCount: number;
  metersCounted: number;
  meterStatus: "METERED" | "UNMETERED";
  kwh: number | null;
}

export interface ComprehensiveEnergyResponse {
  from: number;
  to: number;
  granularity: string;
  asOfTs?: number;
  partial?: boolean;
  includeDescendants?: boolean;
  forbidden?: boolean;
  kpi: {
    tce: number;
    cost: number;
    co2: number;
    deviceCount: number;
    poolCount?: number;
  };
  byKind: Array<{
    code: string;
    name: string;
    unit: string;
    usage: number;
    tce: number;
    co2: number;
    cost: number;
    pct: number;
  }>;
  series: Array<{
    bucket: string;
    tce: number;
    byKind?: Record<string, number>;
  }>;
  breakdown?: ComprehensiveBreakdownRow[];
  coverage?: {
    devicesTotal: number;
    devicesReporting: number;
    metersCounted: number;
    unmeteredGroups: number;
    truncated: boolean;
  };
  warnings?: string[];
}

export const FRESHNESS_TIER_SECONDS: Record<MetricFreshnessTier, number> = {
  realtime: 90,
  sensor: 600,
  metering: 3600,
};

// 仅新版报文声明系统联锁时，停机备用机不计入单机故障。联锁仍由控制链校验。
export function hasStandbyInterlock(tele: Record<string, unknown>): boolean {
  return /^(1|true)$/i.test(String(tele.standby_fault_lock))
    && String(tele.unit_switch) === "0" && String(tele.sys_fault_level) === "0"
    && String(tele.alarm_code).trim().toUpperCase() === "NONE"
    && /^(0|false)$/i.test(String(tele.running ?? 0))
    && /^(0|false)$/i.test(String(tele.alarm_active ?? 0))
    && /^(0|1)$/.test(String(tele.sys_run_state ?? 1))
    && !/^(fault|alarm|running)$/i.test(String(tele.runtime_status ?? ""));
}

export type NormalizedRunState = "RUNNING" | "STOPPED" | "FAULT" | "UNCONNECTED";

/**
 * 统一运行态枚举映射（前后端同口径）：
 * - 空遥测 -> UNCONNECTED（待接网关）
 * - sys_fault_level >= 2 或 alarm_active === true 或 sys_run_state === 4 -> FAULT
 * - sys_run_state === 2 | 3 -> RUNNING
 * - sys_run_state === 1 | 0 -> STOPPED（严禁把 1 当作 true！）
 */
export function classifyRunStateFromTelemetry(
  kv: Record<string, unknown> | null | undefined,
): NormalizedRunState {
  if (!kv || Object.keys(kv).length === 0) {
    return "UNCONNECTED";
  }
  const normalizedFromServer = String(
    kv.runStateClass ?? kv.normalizedRunState ?? "",
  )
    .trim()
    .toUpperCase();
  if (
    normalizedFromServer === "UNCONNECTED" ||
    normalizedFromServer === "STOPPED" ||
    normalizedFromServer === "RUNNING" ||
    normalizedFromServer === "FAULT"
  ) {
    return normalizedFromServer as NormalizedRunState;
  }
  if (hasStandbyInterlock(kv)) return "STOPPED";
  const hasUnitSw = kv.unit_switch !== undefined && kv.unit_switch !== null && String(kv.unit_switch).trim() !== "";
  const acUpper = String(kv.alarm_code ?? "").trim().toUpperCase();
  const isStoppedPlcStandby =
    hasUnitSw &&
    Number(kv.unit_switch) === 0 &&
    !(kv.running === true || kv.running === "true" || Number(kv.running) === 1) &&
    !(kv.alarm_lock === true || kv.alarm_lock === "true" || Number(kv.alarm_lock) === 1) &&
    Number(kv.sys_run_state) !== 8 &&
    (!acUpper || acUpper === "0" || acUpper === "NONE" || acUpper.startsWith("PLC_FLT_") || acUpper.startsWith("CARRIER_"));
  if (isStoppedPlcStandby) {
    return "STOPPED";
  }
  const faultLevel = Number(kv.sys_fault_level ?? 0);
  if (Number.isFinite(faultLevel) && faultLevel >= 2) {
    return "FAULT";
  }
  if (
    kv.alarm_active === true ||
    kv.alarm_active === "true" ||
    kv.alarm_lock === true ||
    kv.alarm_lock === 1 ||
    kv.alarm_lock === "1" ||
    kv.runtime_status === "fault"
  ) {
    return "FAULT";
  }
  if (kv.sys_run_state !== undefined && kv.sys_run_state !== null && kv.sys_run_state !== "") {
    const num = Number(kv.sys_run_state);
    if (Number.isFinite(num)) {
      // 后端 classifyDeviceRunState & 开利 30RQ Modbus 口径统一：4/8=故障，2/3/5/6/7=运行/加载，0/1=停机
      if (num === 4 || num >= 8) return "FAULT";
      if (num === 2 || num === 3 || num === 5 || num === 6 || num === 7) return "RUNNING";
      if (num === 1 || num === 0) return "STOPPED";
    }
    const upper = String(kv.sys_run_state).trim().toUpperCase();
    if (upper === "FAULT" || upper === "ERROR") return "FAULT";
    if (upper === "RUNNING" || upper === "RUN") return "RUNNING";
    if (upper === "1" || upper === "0" || upper === "STOPPED" || upper === "IDLE") return "STOPPED";
  }
  if (kv.running !== undefined && kv.running !== null) {
    if (typeof kv.running === "boolean") return kv.running ? "RUNNING" : "STOPPED";
    const rNum = Number(kv.running);
    if (Number.isFinite(rNum)) return rNum > 0 ? "RUNNING" : "STOPPED";
  }
  const activeKw = Number(kv.active_power_kw ?? kv.power_total ?? NaN);
  if (Number.isFinite(activeKw)) {
    return activeKw > 0.2 ? "RUNNING" : "STOPPED";
  }
  if (kv.ambient_temp_c !== undefined || kv.ambient_temp !== undefined) {
    // 环境温度只说明传感器有数据，不能推断机组正在运行。
    // 没有运行态、功率或明确启停位时保持未接入语义，避免天骄项目把室外传感器
    // 的在线误报成热泵运行。
    return "UNCONNECTED";
  }
  return "STOPPED";
}

export interface HonestMetricEvaluation {
  value: number | null;
  state: MetricFreshnessState;
  displayLabel: string;
}

/**
 * O4 诚实读数评估器：严禁伪算假 COP，无遥测标「未接入」，缺分项表/热量表标「未装表」。
 */
export function evaluateMetricReading(
  rawValue: unknown,
  options: {
    hasTelemetryChannel?: boolean;
    hasPhysicalOrSoftMeter?: boolean;
    tsMs?: number | null;
    tier?: MetricFreshnessTier;
    nowMs?: number;
    decimals?: number;
    unit?: string;
  } = {},
): HonestMetricEvaluation {
  if (options.hasTelemetryChannel === false) {
    return { value: null, state: "UNCONNECTED", displayLabel: "未接入" };
  }
  if (options.hasPhysicalOrSoftMeter === false) {
    return { value: null, state: "UNMETERED", displayLabel: "未装表" };
  }
  const num = typeof rawValue === "number" ? rawValue : Number(rawValue);
  if (rawValue === undefined || rawValue === null || rawValue === "" || !Number.isFinite(num)) {
    return { value: null, state: "UNMETERED", displayLabel: "未装表" };
  }
  const state =
    options.tsMs !== undefined
      ? evaluateMetricFreshness(options.tsMs, options.tier ?? "realtime", options.nowMs)
      : "FRESH";
  const fixed = num.toFixed(options.decimals ?? 2);
  return {
    value: num,
    state,
    displayLabel: options.unit ? `${fixed} ${options.unit}` : fixed,
  };
}

/**
 * 按指标分级阈值判定数据新鲜度（杜绝全局一刀切 5 分钟）。
 */
export function evaluateMetricFreshness(
  tsMs: number | null | undefined,
  tier: MetricFreshnessTier,
  nowMs = Date.now(),
  isUnmetered = false,
): MetricFreshnessState {
  if (isUnmetered) return "UNMETERED";
  if (tsMs === null || tsMs === undefined || !Number.isFinite(tsMs) || tsMs <= 0) {
    return "UNCONNECTED";
  }
  const limitMs = (FRESHNESS_TIER_SECONDS[tier] ?? 90) * 1000;
  return nowMs - tsMs <= limitMs ? "FRESH" : "STALE";
}

/**
 * 诚实展示格式化（D1：不估算未装表分项，不伪造未接网关数值）。
 */
export function formatHonestMetricValue(
  value: number | null | undefined,
  options: {
    decimals?: number;
    unit?: string;
    state?: MetricFreshnessState;
  } = {},
): string {
  if (options.state === "UNMETERED") return "待装分项表";
  if (options.state === "UNCONNECTED") return "待接网关";
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "--";
  }
  const fixed = value.toFixed(options.decimals ?? 1);
  return options.unit ? `${fixed} ${options.unit}` : fixed;
}

export interface StatsBusFetchers {
  fetchJson?: <T>(url: string, auth?: AuthHeadersConfig) => Promise<T>;
  now?: () => number;
}

interface CacheSlot<T> {
  value: T;
  fetchedAtMs: number;
  ttlMs: number;
}

interface SceneSubscription {
  sceneId: string;
  timerId: ReturnType<typeof setInterval>;
}

function buildAuthHeaders(auth?: AuthHeadersConfig): Record<string, string> {
  const out: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (!auth) return out;
  if (auth.role) out["X-TB-Role"] = auth.role;
  if (auth.tenantId) out["X-TB-Tenant-Id"] = auth.tenantId;
  if (auth.actor) out["X-TB-Actor"] = auth.actor;
  if (auth.token) out["X-Authorization"] = `Bearer ${auth.token}`;
  if (auth.customerId) out["X-TB-Customer-Id"] = auth.customerId;
  return out;
}

async function defaultFetchJson<T>(url: string, auth?: AuthHeadersConfig): Promise<T> {
  const res = await fetch(url, {
    method: "GET",
    headers: buildAuthHeaders(auth),
    cache: "no-store",
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    throw new Error(`HTTP ${res.status}${txt ? `: ${txt.slice(0, 160)}` : ""}`);
  }
  return (await res.json()) as T;
}

export const FAST_SCOPE_SUMMARY_TTL_MS = 5_000;
export const SLOW_COMPREHENSIVE_TTL_MS = 60_000;

export class TwinStatsBus {
  private readonly cache = new Map<string, CacheSlot<unknown>>();
  private readonly inflight = new Map<string, Promise<unknown>>();
  private readonly sceneSubscriptions = new Map<string, Set<SceneSubscription>>();
  private readonly fetchJson: <T>(url: string, auth?: AuthHeadersConfig) => Promise<T>;
  private readonly now: () => number;

  constructor(deps: StatsBusFetchers = {}) {
    this.fetchJson = deps.fetchJson ?? defaultFetchJson;
    this.now = deps.now ?? (() => Date.now());
  }

  static makeScopeSummaryKey(params: {
    scopeType?: "site" | "asset";
    scopeId: string;
    includeDescendants?: boolean;
  }): string {
    const st = params.scopeType ?? "site";
    const inc = params.includeDescendants !== false;
    return `${st}|${params.scopeId}|inc:${inc}|scope-summary|latest|-`;
  }

  static makeComprehensiveKey(params: {
    siteId: string;
    includeDescendants?: boolean;
    granularity?: "hour" | "day" | "month";
    windowKey?: string;
    groupBy?: string;
  }): string {
    const inc = params.includeDescendants !== false;
    const gran = params.granularity ?? "day";
    const win = params.windowKey ?? "rolling-7d";
    const grp = params.groupBy ?? "-";
    return `site|${params.siteId}|inc:${inc}|comprehensive|${gran}:${win}|${grp}`;
  }

  async getScopeSummary(
    params: {
      scopeType?: "site" | "asset";
      scopeId: string;
      includeDescendants?: boolean;
      force?: boolean;
    },
    auth?: AuthHeadersConfig,
  ): Promise<ScopeSummaryResponse> {
    const key = TwinStatsBus.makeScopeSummaryKey(params);
    const qs = new URLSearchParams({
      scopeType: params.scopeType ?? "site",
      scopeId: params.scopeId,
      includeDescendants: String(params.includeDescendants !== false),
    });
    return this.resolveCached<ScopeSummaryResponse>(
      key,
      FAST_SCOPE_SUMMARY_TTL_MS,
      Boolean(params.force),
      () => this.fetchJson<ScopeSummaryResponse>(`/api/energy/scope-summary?${qs.toString()}`, auth),
    );
  }

  async getComprehensive(
    params: {
      siteId: string;
      from?: number;
      to?: number;
      granularity?: "hour" | "day" | "month";
      includeDescendants?: boolean;
      groupBy?: "childAsset";
      windowKey?: string;
      force?: boolean;
    },
    auth?: AuthHeadersConfig,
  ): Promise<ComprehensiveEnergyResponse> {
    const winKey =
      params.windowKey ??
      (params.from && params.to ? `${params.from}-${params.to}` : "default-7d");
    const key = TwinStatsBus.makeComprehensiveKey({
      siteId: params.siteId,
      includeDescendants: params.includeDescendants,
      granularity: params.granularity,
      windowKey: winKey,
      groupBy: params.groupBy,
    });
    const qs = new URLSearchParams({
      siteId: params.siteId,
      granularity: params.granularity ?? "day",
      includeDescendants: String(params.includeDescendants !== false),
    });
    if (params.from !== undefined) qs.set("from", String(params.from));
    if (params.to !== undefined) qs.set("to", String(params.to));
    if (params.groupBy) qs.set("groupBy", params.groupBy);
    return this.resolveCached<ComprehensiveEnergyResponse>(
      key,
      SLOW_COMPREHENSIVE_TTL_MS,
      Boolean(params.force),
      () =>
        this.fetchJson<ComprehensiveEnergyResponse>(
          `/api/energy/comprehensive?${qs.toString()}`,
          auth,
        ),
    );
  }

  /**
   * 绑定到大屏生命周期的周期订阅（切屏调用 disposeScene 时自动销毁，零孤儿定时器）。
   */
  subscribeScopeSummary(
    sceneId: string,
    params: {
      scopeType?: "site" | "asset";
      scopeId: string;
      includeDescendants?: boolean;
      intervalMs?: number;
    },
    onData: (summary: ScopeSummaryResponse) => void,
    auth?: AuthHeadersConfig,
  ): () => void {
    const pollMs = Math.max(2_000, params.intervalMs ?? FAST_SCOPE_SUMMARY_TTL_MS);
    let active = true;
    const tick = (force: boolean) => {
      if (!active) return;
      void this.getScopeSummary({ ...params, force }, auth)
        .then((res) => {
          if (active) onData(res);
        })
        .catch(() => {});
    };
    tick(false);
    const timerId = setInterval(() => tick(true), pollMs);
    const sub: SceneSubscription = { sceneId, timerId };
    const bucket = this.sceneSubscriptions.get(sceneId) ?? new Set<SceneSubscription>();
    bucket.add(sub);
    this.sceneSubscriptions.set(sceneId, bucket);
    return () => {
      active = false;
      clearInterval(timerId);
      bucket.delete(sub);
      if (bucket.size === 0) this.sceneSubscriptions.delete(sceneId);
    };
  }

  /**
   * 销毁指定大屏实例下的全部轮询订阅（切换大屏时必须调用）。
   */
  disposeScene(sceneId: string): number {
    const bucket = this.sceneSubscriptions.get(sceneId);
    if (!bucket) return 0;
    let count = 0;
    for (const sub of bucket) {
      clearInterval(sub.timerId);
      count += 1;
    }
    bucket.clear();
    this.sceneSubscriptions.delete(sceneId);
    return count;
  }

  activeSubscriptionCount(sceneId?: string): number {
    if (sceneId) return this.sceneSubscriptions.get(sceneId)?.size ?? 0;
    let sum = 0;
    for (const b of this.sceneSubscriptions.values()) sum += b.size;
    return sum;
  }

  invalidateScope(scopeId: string): void {
    for (const key of Array.from(this.cache.keys())) {
      if (key.includes(`|${scopeId}|`)) {
        this.cache.delete(key);
      }
    }
  }

  private async resolveCached<T>(
    key: string,
    ttlMs: number,
    force: boolean,
    loader: () => Promise<T>,
  ): Promise<T> {
    const nowMs = this.now();
    if (!force) {
      const hit = this.cache.get(key) as CacheSlot<T> | undefined;
      if (hit && nowMs - hit.fetchedAtMs < hit.ttlMs) {
        return hit.value;
      }
    }
    const existing = this.inflight.get(key) as Promise<T> | undefined;
    if (existing) return existing;

    const p = loader()
      .then((val) => {
        this.cache.set(key, {
          value: val,
          fetchedAtMs: this.now(),
          ttlMs,
        });
        return val;
      })
      .finally(() => {
        this.inflight.delete(key);
      });
    this.inflight.set(key, p);
    return p;
  }
}

export const twinStatsBus = new TwinStatsBus();
