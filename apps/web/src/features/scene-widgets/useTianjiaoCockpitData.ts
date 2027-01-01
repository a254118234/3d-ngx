import { useEffect, useState } from "react";
import { fetchAiPatrolConfig, fetchAiPatrolOverview, fetchAlarmEvents, fetchPatrolProgress, fetchScopeSummary, fetchSiteDevices, fetchSiteMode } from "../cockpit/cockpit-api";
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
  patrolProgress: { active: boolean; phase: string; current: number; total: number; startedAt?: number } | null;
}

const EMPTY: TianjiaoCockpitData = {
  loading: true,
  scopeSummary: null,
  controlMode: null,
  patrolConfig: null,
  patrolItems: [],
  patrolNote: "正在读取项目空间记录…",
  patrolComplete: false,
  patrolProgress: null,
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
      // Keep an in-flight patrol progress snapshot while the slower cockpit
      // inventory refresh completes. The progress poll owns this field and
      // clearing it here made the card briefly jump back to its idle state.
      setState((previous) => ({
        loading: false,
        scopeSummary: summary.ok ? summary.data : null,
        controlMode: mode.ok ? mode.data : null,
        patrolConfig: config.ok ? config.data : null,
        patrolItems: items,
        patrolNote: items.length && items.length !== snapshot.items.length ? `已匹配 ${items.length} 台开利机组` : snapshot.note,
        patrolComplete: snapshot.inventoryComplete === true,
        patrolProgress: previous.patrolProgress,
      }));
    };
    void load();
    const timer = window.setInterval(() => void load(), 60_000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [customerId, enabled, siteId]);
  useEffect(() => {
    if (!enabled || !siteId) return undefined;
    let cancelled = false;
    let observedActive = false;
    const onPatrolStarted = (event: Event) => {
      const detail = (event as CustomEvent<{ siteId?: string }>).detail;
      if (detail?.siteId === siteId) observedActive = true;
    };
    window.addEventListener("ngx-tianjiao-patrol-started", onPatrolStarted);
    const poll = async () => {
      const response = await fetchPatrolProgress(siteId);
      if (cancelled) return;
      // A transient API failure is not a completed patrol. Keep the last
      // server snapshot until a successful poll can confirm it is idle.
      if (!response.ok) return;
      const stages = Array.isArray(response.data?.activePatrolStages)
        ? response.data.activePatrolStages as Array<Record<string, unknown>>
        : [];
      const task = stages.find((item) => String(item.siteId || "") === siteId);
      if (!task) {
        if (observedActive) {
          window.dispatchEvent(new CustomEvent("ngx-tianjiao-patrol-progress", {
            detail: { siteId, active: false, done: true, phase: "巡检完成", current: 3, total: 3 },
          }));
          observedActive = false;
        }
        setState((current) => ({ ...current, patrolProgress: null }));
        return;
      }
      observedActive = true;
      const phase = String(task.phase || "INSPECTING").toUpperCase();
      const current = phase === "ANALYZING" ? 2 : phase === "THINKING" ? 3 : 1;
      const phaseLabel = phase === "ANALYZING" ? "结果分析" : phase === "THINKING" ? "建议归档" : "采集核验";
      window.dispatchEvent(new CustomEvent("ngx-tianjiao-patrol-progress", {
        detail: {
          siteId,
          active: true,
          done: false,
          phase: phaseLabel,
          current,
          total: 3,
          startedAt: typeof task.startedAt === "number" ? task.startedAt : undefined,
        },
      }));
      setState((previous) => ({
        ...previous,
        patrolProgress: {
          active: true,
          phase: phaseLabel,
          current,
          total: 3,
          startedAt: typeof task.startedAt === "number" ? task.startedAt : undefined,
        },
      }));
    };
    void poll();
    const timer = window.setInterval(() => void poll(), 6_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener("ngx-tianjiao-patrol-started", onPatrolStarted);
    };
  }, [enabled, siteId]);
  return state;
}
