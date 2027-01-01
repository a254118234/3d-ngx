import { useEffect, useState } from "react";
import { fetchAiPatrolConfig, fetchAiPatrolOverview, fetchAlarmEvents, fetchScopeSummary, fetchSiteDevices, fetchSiteMode } from "../cockpit/cockpit-api";
import { patrolSnapshot } from "../cockpit/PatrolPlayback";
import type { PatrolItem } from "../cockpit/patrol-matching";

export interface TianjiaoCockpitData {
  loading: boolean;
  scopeSummary: Record<string, unknown> | null;
  controlMode: Record<string, unknown> | null;
  patrolConfig: Record<string, unknown> | null;
  patrolItems: PatrolItem[];
  patrolNote: string;
  patrolComplete: boolean;
}

const EMPTY: TianjiaoCockpitData = {
  loading: true,
  scopeSummary: null,
  controlMode: null,
  patrolConfig: null,
  patrolItems: [],
  patrolNote: "正在读取项目空间记录…",
  patrolComplete: false,
};

function carrierOnly(items: PatrolItem[]): PatrolItem[] {
  const carrier = items.filter((item) => /开利|carrier|30rq|chiller|热泵/i.test(`${item.id} ${item.name}`));
  return carrier.length ? carrier.sort((left, right) => left.name.localeCompare(right.name, "zh-CN", { numeric: true })) : items;
}

export function useTianjiaoCockpitData({ siteId, customerId, enabled }: { siteId?: string | null; customerId?: string | null; enabled: boolean }): TianjiaoCockpitData {
  const [state, setState] = useState<TianjiaoCockpitData>(EMPTY);
  useEffect(() => {
    if (!enabled || !siteId) {
      setState({ ...EMPTY, loading: false, patrolNote: siteId ? EMPTY.patrolNote : "当前场景未绑定项目空间" });
      return undefined;
    }
    let cancelled = false;
    const load = async () => {
      const [summary, mode, config, overview, devices, alarms] = await Promise.all([
        fetchScopeSummary(siteId, customerId, "site"),
        fetchSiteMode(siteId),
        fetchAiPatrolConfig({ siteId, customerId }),
        fetchAiPatrolOverview(siteId, customerId),
        fetchSiteDevices(siteId, customerId),
        fetchAlarmEvents({ siteId, customerId, tab: "active", pageSize: 200 }),
      ]);
      if (cancelled) return;
      const snapshot = overview.ok && overview.data && devices.ok && alarms.ok
        ? patrolSnapshot(siteId, overview.data, devices, alarms)
        : { items: [], note: "巡检记录待核实", inventoryComplete: false };
      const items = carrierOnly(snapshot.items);
      setState({
        loading: false,
        scopeSummary: summary.ok ? summary.data : null,
        controlMode: mode.ok ? mode.data : null,
        patrolConfig: config.ok ? config.data : null,
        patrolItems: items,
        patrolNote: items.length && items.length !== snapshot.items.length ? `已匹配 ${items.length} 台开利机组` : snapshot.note,
        patrolComplete: snapshot.inventoryComplete === true,
      });
    };
    void load();
    const timer = window.setInterval(() => void load(), 60_000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [customerId, enabled, siteId]);
  return state;
}
