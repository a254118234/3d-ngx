import { useEffect, useState } from "react";
import { fetchAlarmEvents, fetchSiteDevices } from "./cockpit-api";
import { PatrolFlow } from "./PatrolFlow";
import { matchPatrolItems, type PatrolItem } from "./patrol-matching";

interface Batch {
  items: PatrolItem[];
  note: string;
  version: number;
}

export function PatrolPlayback({ siteId, siteName, customerId, overview, selectRx }: {
  siteId?: string;
  siteName?: string;
  customerId?: string | null;
  overview: Record<string, unknown> | null;
  selectRx: (id: string) => void;
}) {
  const [batch, setBatch] = useState<Batch>({ items: [], note: "正在读取本次记录…", version: 0 });
  useEffect(() => {
    let cancelled = false;
    function show(items: PatrolItem[], note: string) {
      if (!cancelled) setBatch(prev => ({ items, note, version: prev.version + 1 }));
    }
    if (!siteId) {
      show([], "请先选择项目空间");
      return;
    }
    if (!overview) return;
    // Alarm siteId only covers direct members. Intersect the customer's permitted events
    // with the selected subtree instead of silently excluding its child assets.
    void Promise.all([
      fetchSiteDevices(siteId, customerId),
      fetchAlarmEvents({ customerId, tab: "active", pageSize: 200 }),
    ]).then(([devices, alarms]) => {
      const snapshot = patrolSnapshot(siteId, overview, devices, alarms);
      show(snapshot.items, snapshot.note);
    }).catch(() => show([], "暂时无法读取巡检记录"));
    return () => { cancelled = true; };
  }, [siteId, customerId, overview]);

  return <PatrolFlow key={batch.version} siteId={siteId} overview={overview}
    prescriptions={Array.isArray(overview?.prescriptions) ? (overview.prescriptions as Record<string, unknown>[]) : undefined}
    items={batch.items} scope={siteName || "当前项目空间"}
    note={batch.note} onSelect={item => {
      if (item.prescriptionId && Array.isArray(overview?.prescriptions) &&
          overview.prescriptions.some(p => p.id === item.prescriptionId)) selectRx(item.prescriptionId);
    }} />;
}

export function patrolSnapshot(siteId: string, overview: Record<string, unknown>,
  devices: Awaited<ReturnType<typeof fetchSiteDevices>>, alarms: Awaited<ReturnType<typeof fetchAlarmEvents>>) {
  const d = devices.data;
  if (!devices.ok || !d || d.siteId !== siteId || d.forbidden || !Array.isArray(d.data)) {
    return {items: [], note: "无法核实当前项目空间设备，请检查项目空间选择和设备权限" };
  }
  if (!d.data.length) {
    return {items: [], note: "当前项目空间尚无可核对的设备" };
  }
  const a = alarms.ok ? alarms.data : null;
  const rows = Array.isArray(a?.data) ? a.data : [];
  const records = [
    ...(Array.isArray(overview.prescriptions) ? overview.prescriptions : []),
    ...(Array.isArray(overview.foundationIssues) ? overview.foundationIssues : []),
  ];
  const sites = new Map(d.data.map(row => [row?.id, row?.siteId]));
  const local = records.some(r => r?.deviceId && sites.has(r.deviceId) &&
    (!r.siteId || !sites.get(r.deviceId) || r.siteId === sites.get(r.deviceId)));
  const truncated = d.hasNext || d.truncated || Number(d.totalElements) !== sites.size;
  const complete = Boolean(local && !truncated && overview.readOnly === true && overview.snapshotComplete === true &&
    Array.isArray(overview.prescriptions) && Array.isArray(overview.foundationIssues) &&
    a?.tab === "all" && Array.isArray(a.data) && !a.hasNext && !a.truncated && Number(a.totalElements) === rows.length);
  const items = matchPatrolItems(d.data, rows, records, complete);
  const scopeHint = truncated ? "仅展示已加载的 " + items.length + " 台。 " : "";
  const hint = complete ? "按本批告警和待办建议核对。无待办不代表设备运行正常。" :
    "记录未取全，缺少依据的设备列为待核实。";
  return { items, note: scopeHint + hint, recordsComplete:complete,
    inventoryComplete:!truncated && d.includeDescendants===true && sites.size===items.length && sites.size===d.data.length };
}
