import { rowAction } from "../../components/TbListRow";
import { TbInput, moveRail } from "@/components/TbFields";
import { useEffect, useRef, useState } from "react";
import { type FlowFocus, useCockpitFlow } from "./CockpitFlow";
import { type CockpitMenuKey } from "./cockpit-role";
import { EnergyIcon, type EnergyIconName } from "./EnergyIcon";
import { exportShiftCsv, shiftCount, type ShiftEntry, type ShiftReport } from "./shift-report";
import css from "./ShiftBar.module.css";

type Step = [CockpitMenuKey, string, EnergyIconName, string, string, boolean?, FlowFocus?];

function download(report: ShiftReport, label: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([exportShiftCsv(report, label)], { type: "text/csv;charset=utf-8" }));
  a.download = "值班交接-" + report.scope.id.slice(0, 8) + "-" + report.updatedAt + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function clock(ts?: number) {
  return ts ? new Date(ts).toLocaleTimeString("zh-CN", { hour12: false }) : "读取中";
}

export function ShiftBar({ active, report, label, backLabel, onBack, refresh, loading }: {
  active: CockpitMenuKey;
  report?: ShiftReport;
  label: string;
  backLabel?: string;
  onBack: () => void;
  refresh: () => void;
  loading: boolean;
}) {
  const { go, canVisit, focus, clearFocus, sceneMatches, sceneReadonly, scopeType } = useCockpitFlow();
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [todo, setTodo] = useState(false);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(timer);
  }, []);
  const stale = report && now - report.updatedAt > 120000;
  const entries = report?.entries || [];
  const selected = entries.find(e => e.deviceId === focus.deviceId);
  const linked = !!(focus.deviceId || focus.commandId || focus.prescriptionId || focus.alarmId);
  const latest = report?.latest;
  const coverage = report?.coverage;
  const steps: Step[] = [
    ["monitor", "all", "running", "全范围上报", coverage ? coverage.recent + " / " + coverage.total : "待核对",
      !!coverage && coverage.total > coverage.recent],
    ["alarm", "active", "alarm", "未解除", report ? shiftCount(report.active, report.alertsComplete) : "", !!report?.active],
    ["ai", "prescriptions", "ai", "全范围待复核", report ? shiftCount(report.pending, report.adviceComplete) : ""],
    ["log", "control", "log", "最近回执", latest?.receipt || (report?.commandListAvailable ? "未匹配" : "待核对"),
      latest?.needsReview, latest && { deviceId: latest.deviceId, commandId: latest.commandId }],
    ["emc", "saving", "saving", "节能核算", report?.metering || ""],
  ];
  const rows = entries.filter(e => (!todo || e.alarms || e.pending || e.needsReview) &&
    [e.name, e.deviceId, e.alarmName, e.advice, e.commandId].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  const visit = (menu: CockpitMenuKey, tab: string, target?: FlowFocus) => {
    dialog.current?.close();
    go(menu, tab, target);
  };
  const action = (e: ShiftEntry, menu: CockpitMenuKey, tab: string, text: string, target?: FlowFocus) =>
    canVisit(menu) && <button type="button" onClick={() => visit(menu, tab, {deviceId: e.deviceId, ...target})}>{text}</button>;
  return <section className={css.wrap} aria-label="值班跟踪">
    <div className={css.rail} onKeyDown={moveRail}>
      {backLabel && <button type="button" onClick={onBack}>‹ 返回{backLabel}</button>}
      {linked && <button type="button" onClick={clearFocus} title="清除定位" className={css.linked}>
        {selected?.name || "已定位记录"} ×
      </button>}
      {sceneReadonly && <span className={css.lock}>{sceneMatches ? "只读" : "跨站只读"}</span>}
      <div className={css.track}>
        {steps.map(([menu, tab, icon, name, value, warn, target]) => canVisit(menu) &&
          <button type="button" key={menu} data-current={active === menu} data-warn={warn}
            title={name + " · " + (value || "读取中") + (menu === "log" && latest ? " · " + latest.name : "")}
            onClick={() => visit(menu, tab, target)}>
            <EnergyIcon name={icon} size={16}/>{name}
            <strong>{!report ? "…" : stale ? "待刷新" : value}</strong>
          </button>)}
      </div>
      <button type="button" className={css.open} onClick={() => dialog.current?.showModal()} data-testid="cockpit-shift-open">
        <EnergyIcon name="inspect" size={16}/>交接清单
      </button>
      <button type="button" title="刷新交接数据" disabled={loading} className={css.refresh} onClick={refresh}>
        {loading ? "读取中" : stale ? "刷新" : "↻ " + clock(report?.updatedAt)}
      </button>
    </div>
    {coverage && coverage.total > 0 && coverage.recent === 0 && !stale &&
      <div className={css.gap} role="status">
        <EnergyIcon name="running" size={15}/> 当前范围 {coverage.total} 台设备均缺少近期数据。先查网关通讯和最后上报时间，暂不能判定停机或节能。
        <button type="button" onClick={() => visit("monitor", "all")}>查看缺报设备 →</button>
      </div>}
    <dialog ref={dialog} className={css.dialog} aria-label="值班交接清单">
      <header>
        <div><small>{scopeType === "asset" ? "资产范围" : "项目空间范围"} · {label}</small>
          <h2>值班交接清单</h2></div>
        <button type="button" disabled={loading} onClick={refresh}>{loading ? "正在读取" : "刷新清单"}</button>
        <button type="button" disabled={!report || stale} onClick={() => report && download(report, label)}>导出全部 CSV</button>
        <button type="button" aria-label="关闭交接清单" onClick={() => dialog.current?.close()}>关闭 ×</button>
      </header>
      <div className={css.guide}>
        <div><b>采集与运行</b>
          <p>{coverage ? "近期上报 " + coverage.recent + " / " + coverage.total + " 台" : "设备上报情况待核对"}
          {coverage && coverage.recent < coverage.total ? "，先排查网关和缺报点位" : "，缺报不等于停机"}</p>
          <button type="button" onClick={() => visit("monitor", "all")}>查设备 →</button>
        </div>
        <div><b>处置与复查</b><p>确认报警后仍需跟进恢复，调节后核对回读与工况。</p>
          {canVisit("config") && <button type="button" onClick={() => visit("config", "whitelist")}>查控制边界 →</button>}
          {canVisit("user") && <button type="button" onClick={() => visit("user", "matrix")}>查角色权限 →</button>}
          {!canVisit("config") && <button type="button" onClick={() => visit("log", "control")}>查控制记录 →</button>}
        </div>
        <div><b>计量与节费</b><p>{report?.metering || "读取中"}。控制回执不能证明节能。</p>
          <button type="button" onClick={() => visit("energy", "overview")}>核对能耗 →</button>
          <button type="button" onClick={() => visit("emc", "saving")}>核算节费 →</button>
        </div>
      </div>
      <div className={css.filter}>
        <TbInput type="search" aria-label="筛选交接记录" value={query} placeholder="查设备、报警、处方或指令编号"
          onChange={e => setQuery(e.target.value)}/>
        <label><TbInput type="checkbox" checked={todo} onChange={e => setTodo(e.target.checked)}/> 只看待跟进</label>
        <span>{rows.length} / {entries.length} 台 · {clock(report?.updatedAt)} {stale ? "数据已过期" : ""}</span>
      </div>
      <div className={css.tableFrame}>
        <table>
          <thead><tr><th>设备与工况</th><th>未解除报警</th><th>待复核处方</th><th>最近控制回执</th></tr></thead>
          <tbody>{rows.map(e => <tr key={e.deviceId}
            {...(canVisit("monitor") ? rowAction(() => visit("monitor", "all", {deviceId: e.deviceId})) : {})}>
            <td>{action(e, "monitor", "all", e.name)}</td>
            <td>{e.alarms ? action(e, "alarm", "active", e.alarms + " 条 · " + e.alarmName, {alarmId:e.alarmId}) :
              shiftCount(0, !!report?.alertsComplete)}</td>
            <td>{e.pending ? action(e, "ai", "prescriptions", e.pending + " 条 · " + e.advice, {prescriptionId:e.prescriptionId}) :
              shiftCount(0, !!report?.adviceComplete)}</td>
            <td>{e.commandId ? action(e, "log", "control", e.receipt + " · " + new Date(e.commandTime!).toLocaleString("zh-CN"),
              {commandId:e.commandId}) : report?.commandListAvailable ? "—" : "待核对"}</td>
          </tr>)}</tbody>
        </table>
        {!rows.length && <p>{!report ? "读取中…" : entries.length ? "当前筛选下没有匹配项" :
          report.inventoryComplete ? "当前范围暂无设备" : "未获得完整设备清单，请检查范围与权限"}</p>}
      </div>
      <footer>按设备编号关联本次读取的记录。报警最多取 200 条，控制回执取本站最近 60 条。每类可点击查看关联明细。
        {report && !(report.alertsComplete && report.adviceComplete) && <strong> 部分记录未取全，仅显示已匹配项。</strong>}
      </footer>
    </dialog>
  </section>;
}
