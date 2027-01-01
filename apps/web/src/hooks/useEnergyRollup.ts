import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getDataProvider } from "@idt/data-adapter";
import { fetchPeriodComparison } from "../features/cockpit/cockpit-api";

/**
 * 今日 / 本月 / 本年的用电汇总（2026-11-23 客户要求）。
 *
 * <h2>为什么要单独一个 hook</h2>
 *
 * <p>`useSiteEnergyStats` 是「选一个粒度 + 一个窗口」的模型 —— 它服务趋势图
 * 和 KPI 大数字，同一时刻只有一个 `from/to`。而客户要在同一张卡里**同时**
 * 看到三个不同区间的汇总。硬塞进那个 hook 会让它变成「多窗口」的怪物，
 * 并且拖慢趋势图那条主链路。
 *
 * <h2>一次接口完成三行同期比较</h2>
 *
 * <p>原版已经提供 `GET /api/energy/period-comparison`，一次返回日、月、年
 * 的当前值、同期值和可比性。套件直接使用这条接口，避免设计器运行时重复发起
 * 六次窗口查询。页面每 60 秒刷新一次。
 *
 * <h2>★ 0 与「没有数据」必须分开</h2>
 *
 * <p>实测这个场站最近两天没有上报，于是「今日」「本周」的窗口内
 * 一个数据桶都没有。这时如果显示 `0 kW·h`，值班员会以为
 * 「今天到现在一度电都没用」—— 而实际是网关没上报。
 *
 * <p>所以每项的 `usage` 是 `number | null`：
 * `null` 表示**这个窗口里没有任何该品种的数据**，界面显示「—」并说明原因。
 */

export type RollupKey = "today" | "week" | "month" | "year";

export interface RollupItem {
  key: RollupKey;
  label: string;
  /**
   * 用电量（kW·h）。
   *
   * <p>`null` = 该窗口内没有任何电能数据（断档 / 未接入），
   * **不是** 0。界面必须区别对待，否则会把「没上报」渲染成「没用电」。
   */
  usage: number | null;
  /** 同期窗口用量。没有完整可比数据时为 null。 */
  previousUsage: number | null;
  /** 后端是否提供了完整可比的同期窗口。 */
  comparable: boolean;
  /** 窗口是否包含「今天」这种正在累积的区间 —— 界面上要说明「截至现在」 */
  partial: boolean;
}

export interface EnergyRollup {
  loading: boolean;
  error: string | null;
  items: RollupItem[];
}

const DAY_MS = 86_400_000;

/**
 * 四个区间的窗口。
 *
 * <h3>为什么本周从周一开始</h3>
 *
 * <p>中国现场口径的「本周」是周一到周日。`Date.getDay()` 周日返回 0，
 * 直接减会算成「上周一」—— 必须 `(day + 6) % 7` 换算。
 *
 * <h3>为什么 today 的 to 是明天 0 点而不是现在</h3>
 *
 * <p>平台按整天做桶。`to = now` 会让「今天」这个桶被截断在查询时刻，
 * 而同一份数据隔几分钟再查又变一次 —— 与 `windowFor` 里记录过的
 * 「数字自己会跳」是同一个坑。对齐到明天 0 点后，窗口在一天之内恒定。
 */
export function rollupWindows(now = new Date()): Record<RollupKey, { from: number; to: number }> {
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();
  const todayStart = new Date(y, m, d).getTime();
  const tomorrowStart = todayStart + DAY_MS;

  /* 周一为一周之始：周日 getDay()=0 → (0+6)%7 = 6 天前 */
  const weekdayOffset = (now.getDay() + 6) % 7;
  const weekStart = todayStart - weekdayOffset * DAY_MS;

  return {
    today: { from: todayStart, to: tomorrowStart },
    week: { from: weekStart, to: tomorrowStart },
    month: { from: new Date(y, m, 1).getTime(), to: tomorrowStart },
    year: { from: new Date(y, 0, 1).getTime(), to: tomorrowStart },
  };
}

const LABELS: Record<RollupKey, string> = {
  today: "今日",
  week: "本周",
  month: "本月",
  year: "本年",
};

function comparisonWindow(window: { currentKwh?: number | null; previousKwh?: number | null; metersCounted?: number; prevMetersCounted?: number } | undefined) {
  return {
    current: window?.currentKwh != null && Number.isFinite(Number(window.currentKwh)) ? Number(window.currentKwh) : null,
    previous: window?.previousKwh != null && Number.isFinite(Number(window.previousKwh)) ? Number(window.previousKwh) : null,
    comparable: Number(window?.metersCounted) > 0 && Number(window?.metersCounted) === Number(window?.prevMetersCounted),
  };
}

export function useEnergyRollup(
  target: { siteId?: string | null; topologyId?: string | null },
  enabled = true,
): EnergyRollup {
  const knownSiteId = target.siteId ?? null;
  const topologyId = target.topologyId ?? null;
  const [state, setState] = useState<EnergyRollup>({
    loading: true,
    error: null,
    items: [],
  });
  const seq = useRef(0);

  const load = useCallback(async () => {
    const mySeq = ++seq.current;
    if (!enabled || (!knownSiteId && !topologyId)) {
      setState({ loading: false, error: null, items: [] });
      return;
    }
    const provider = getDataProvider();
    if (!knownSiteId && topologyId && !provider.requestJson) {
      setState({ loading: false, error: "当前数据源不支持统计接口", items: [] });
      return;
    }
    setState((prev) => ({ ...prev, loading: true, error: null }));

    try {
      const siteId = knownSiteId ?? (await resolveSiteId(topologyId));
      if (mySeq !== seq.current) return;
      if (!siteId) {
        setState({ loading: false, error: "该场景没有关联项目空间", items: [] });
        return;
      }

      const comparison = await fetchPeriodComparison(siteId);
      const comparisonData = comparison.ok && comparison.data?.includeDescendants !== false
        ? comparison.data
        : null;
      const previousByKey: Record<"today" | "month" | "year", { usage: number | null; comparable: boolean }> = {
        today: comparisonData ? { usage: comparisonWindow(comparisonData.day).previous, comparable: comparisonWindow(comparisonData.day).comparable } : { usage: null, comparable: false },
        month: comparisonData ? { usage: comparisonWindow(comparisonData.month).previous, comparable: comparisonWindow(comparisonData.month).comparable } : { usage: null, comparable: false },
        year: comparisonData ? { usage: comparisonWindow(comparisonData.year).previous, comparable: comparisonWindow(comparisonData.year).comparable } : { usage: null, comparable: false },
      };
      const currentByKey: Record<"today" | "month" | "year", number | null> = {
        today: comparisonData ? comparisonWindow(comparisonData.day).current : null,
        month: comparisonData ? comparisonWindow(comparisonData.month).current : null,
        year: comparisonData ? comparisonWindow(comparisonData.year).current : null,
      };
      const keys: RollupKey[] = ["today", "month", "year"];
      if (mySeq !== seq.current) return;

      setState({
        loading: false,
        error: null,
        items: keys.map((key) => ({
          key,
          label: LABELS[key],
          usage: currentByKey[key as "today" | "month" | "year"],
          previousUsage: previousByKey[key as "today" | "month" | "year"].usage,
          comparable: previousByKey[key as "today" | "month" | "year"].comparable,
          /* 今日/本周/本月/本年都是「进行中」的区间，数字会继续增长 */
          partial: true,
        })),
      });
    } catch (error) {
      if (mySeq !== seq.current) return;
      setState({
        loading: false,
        error: error instanceof Error ? error.message : String(error),
        items: [],
      });
    }
    /*
     * 依赖必须写全（2026-11-23 实测踩过）。
     *
     * <p>第一版用了自制的 `useCallbackRef`：只在**首次渲染**跑一次。
     * 而大屏加载时 `platform.siteId` 还没解析出来（是 null），
     * 那一次直接走了「没有场站」早退 —— 之后再也不会重跑，
     * 四格永远是「—」。而 `useSiteEnergyStats` 有正确的依赖，
     * 所以 KPI 有数字、四格全空，看起来像「接口不通」。
     */
  }, [enabled, knownSiteId, topologyId]);

  useEffect(() => {
    void load();
  }, [load]);

  /*
   * 60 秒刷新，与 `useSiteEnergyStats` 同频。
   *
   * <p>更频没意义：这些是聚合量，平台侧也是按分钟级缓存的；
   * 而「今日」这一格本来就该缓慢增长。
   */
  useEffect(() => {
    if (!enabled || (!knownSiteId && !topologyId)) return undefined;
    const timer = setInterval(() => void load(), 60_000);
    return () => clearInterval(timer);
  }, [load, enabled, knownSiteId, topologyId]);

  return useMemo(() => state, [state]);
}

const siteIdCache = new Map<string, string | null>();

async function resolveSiteId(topologyId: string | null): Promise<string | null> {
  if (!topologyId) return null;
  if (siteIdCache.has(topologyId)) return siteIdCache.get(topologyId) ?? null;
  const provider = getDataProvider();
  if (!provider.requestJson) return null;
  try {
    const topo = await provider.requestJson<{ siteId?: string }>(
      "GET",
      `/api/energy/topologies/${encodeURIComponent(topologyId)}`,
    );
    const siteId = topo?.siteId ?? null;
    siteIdCache.set(topologyId, siteId);
    return siteId;
  } catch {
    return null;
  }
}
