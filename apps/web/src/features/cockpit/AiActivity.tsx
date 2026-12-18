import { useEffect, useMemo, useState, type CSSProperties } from "react";
import type { AnalysisSource } from "./analysis-evidence";
import { AnalysisGraph } from "./AnalysisGraph";
import { DiagnosisStream } from "./DiagnosisStream";
import { diagnosisLines } from "./patrol-diagnosis";
import { EnergyIcon } from "./EnergyIcon";
import type { PatrolItem } from "./patrol-matching";

export const phases = {
  running: "运行", inspect: "巡检", analyze: "数据分析", think: "思考", tune: "智控调节",
} as const;
export type Phase = keyof typeof phases;
export type Row = Record<string, unknown>;
const order = Object.keys(phases) as Phase[];
type Progress = {
  phase: Phase | null;
  finished?: "playback" | "tune";
  live?: boolean;
  simulation?: boolean;
};

function stepState(key:Phase, {phase,finished,live,simulation}:Progress) {
  if (phase === key) return "current";
  if (finished === "tune" && key === "tune") return "done";
  // The live API identifies a stage, not a complete run. Device-level stages can repeat.
  if (live) return "idle";
  if (finished === "playback") {
    if (key === "tune") return "skipped";
    return key === "running" ? "idle" : "done";
  }
  if (simulation && phase && order.indexOf(key)<order.indexOf(phase)) return "done";
  if (key === "inspect" && (phase === "analyze" || phase === "think")) return "done";
  if (key === "analyze" && phase === "think") return "done";
  return "idle";
}

function PhaseProgress(props:Progress) {
  return <div className="sa-steps" role="list" aria-label="工作流程">
    {order.map(key=>{
      const state=stepState(key, props);
      const active=state==="current";
      const result=state==="done" ? "已完成" : state==="skipped" ? "未执行" : "";
      const name=phases[key]+(active?"中":"");
      return <span key={key} role="listitem" data-step={key} data-state={state}
        aria-label={result ? name+" · "+result : name} aria-current={active?"step":undefined}>
        <i>{result ? <>{state==="done" && <EnergyIcon name="check" size={12}/>}{result}</> :
          <EnergyIcon name={key} size={16}/>}</i>
        {name}
      </span>;
    })}
  </div>;
}
const types = {alert:"未解除",advice:"有建议",unknown:"待核实",clear:"无待办"} as const;
const resultIcons = {alert:"alarm",advice:"chat",unknown:"inspect",clear:"check"} as const;

function isRecentAutoTune(r:Row,site:string,now:number) {
  return r.siteId===site && r.controlMode==="AUTO" && r.manualOverride===false &&
    ["AI", "AUTO", "SCHEDULER", "AI_PATROL", "AI_TUNE", "RL"].includes(String(r.source)) &&
    typeof r.tsMs==="number" && now>=r.tsMs && now-r.tsMs<60000;
}

export function activeTune(rows:Row[], site:string, now:number) {
  return rows.find(r=>isRecentAutoTune(r,site,now) &&
    (r.receiptState==="transitioning" || r.receiptState==="accepted"));
}

export function confirmedTune(rows:Row[], prior:Row|undefined, site:string, now:number) {
  if (!prior || typeof prior.commandId!=="string" || !prior.commandId.trim() ||
      prior.commandId==="null" || !isRecentAutoTune(prior,site,now)) return;
  return rows.find(r=>isRecentAutoTune(r,site,now) && r.commandId===prior.commandId &&
    r.deviceId===prior.deviceId && r.tsMs===prior.tsMs && r.receiptState==="confirmed");
}

export function summarize(items: PatrolItem[]) {
  return Object.keys(types).map(k => {
    const kind = k as PatrolItem["kind"];
    const rows = items.filter(i => i.kind === kind);
    return { kind, label: types[kind], count: rows.length, rows };
  });
}

export function report(items: PatrolItem[]) {
  return diagnosisLines(items, false).join("\n");
}

export function AiActivity({phase,items,auto,step,tune,reduced=false,empty,live=false,onInspect,runId,onDiagnosisDone,onAnalysisDone,source,finished,simulation}: Progress & {
  items: PatrolItem[]; auto: boolean; step: number; tune?:Row; reduced?:boolean; empty:string; runId?:number; source?:AnalysisSource; onDiagnosisDone?:()=>void; onAnalysisDone?:()=>void; onInspect?:(id:string)=>void;
}) {
  const [analysisOpen,setAnalysisOpen]=useState(false);
  const [filter, setFilter] = useState<PatrolItem["kind"]>();
  const total=items.length;
  const sections=summarize(items);
  const focus=items.find(x=>x.kind==="alert")||items.find(x=>x.kind==="advice");
  const selected=sections.find(s=>s.kind===filter);
  const current=live ? undefined : items[step];
  useEffect(()=>{ setFilter(undefined); setAnalysisOpen(false); },[phase]);
  const clickable=(label:string, action?:()=>void) => !action ? {} : {
    role:"button", tabIndex:0, title:label, "aria-label":label, onClick:action,
    onKeyDown:(ev: React.KeyboardEvent) => {
      if (ev.key==="Enter" || ev.key===" ") {ev.preventDefault(); action();}
    },
  };
  const queued=live ? undefined : items[step+1];
  const lines = useMemo(()=>phase==="think" ? diagnosisLines(items, live) : [], [phase,items,live]);
  const status = finished==="playback" ? "回放完成" : finished==="tune" ? "调节完成" :
    !phase ? "仅监测" : phase==="running" ? "已开启" :
    simulation ? "模拟演练" : live ? "实时任务" : "记录回放";
  const indicator = phase || "running";
  return <div className="sa-activity" data-phase={phase || "off"}>
    <PhaseProgress phase={phase} finished={finished} live={live} simulation={simulation}/>
    <div className="sa-screen">
      <div className="sa-stage" role="status"><i/>{status}</div>
      <DiagnosisStream active={indicator==="think"} idle={indicator==="running" && !selected && !analysisOpen}
        live={live} lines={lines} runId={runId} reduced={reduced} onDone={onDiagnosisDone} />
      {indicator==="running" && analysisOpen ?
        <AnalysisGraph source={source} items={items} live={false} onInspect={onInspect} close={()=>setAnalysisOpen(false)}/> :
       indicator==="running" ? <>
        {!selected && <button type="button" className="sa-analyze-open" onClick={()=>setAnalysisOpen(true)}>关联分析</button>}
        <div className="sa-branches" aria-label="按设备去重">
          <svg className="sa-links" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <path d="M0 25C23 25 17 50 50 50S77 25 100 25 M0 75C23 75 17 50 50 50S77 75 100 75"
              vectorEffect="non-scaling-stroke"/>
            <path d="M0 25C23 25 17 50 50 50 M0 75C23 75 17 50 50 50 M100 25C77 25 83 50 50 50 M100 75C77 75 83 50 50 50"
              vectorEffect="non-scaling-stroke"/>
          </svg>
          <div className="sa-orbit" aria-hidden="true"><b/><i/><div><EnergyIcon name="ai" size={45}/></div></div>
          {sections.map(s=><div className="sa-node" key={s.kind} data-kind={s.kind}
            {...clickable("查看"+s.label+"设备",onInspect && s.count ? ()=>setFilter(s.kind) : undefined)}>
            <span><EnergyIcon name={resultIcons[s.kind]} size={16}/>{s.label}</span>
            <b>{total ? s.count : "—"}{total > 0 && <small>台</small>}</b>
          </div>)}
        </div>
        {selected && onInspect && <section className="sa-drill" aria-label="设备清单" onKeyDown={ev=>{if(ev.key==="Escape") setFilter(undefined)}}>
          <header>{selected.label} · {selected.count} 台<button type="button" onClick={()=>setFilter(undefined)}>返回</button></header>
          {selected.rows.map(row=><button type="button" key={row.id} data-patrol-device={row.id} onClick={()=>onInspect(row.id)}>
            <b>{row.name} ↗</b><span>{row.reason}</span>
          </button>)}
        </section>}
        <div className="sa-idle" title={empty}>{empty || (auto ? "智控已开启 · 等待任务" : "智控未接管设备")}</div>
      </> : indicator==="inspect" ?
        <div className="sa-funnel">
          <svg viewBox="0 0 360 220" preserveAspectRatio="none" aria-hidden="true">
            <path d="M8 4H352L254 111L208 215H152L106 111Z" stroke="#429cf6" fill="#007fff1e"/>
            <path d="M31 6L119 110L160 215 M329 6L241 110L200 215" stroke="#7bdcfc88" strokeDasharray="3 5" fill="none"/>
          </svg>
          <i className="sa-laser"/><small>扫描</small><em>跟进 →</em>
          {queued && <div className="sa-queue" aria-hidden="true">{queued.name}</div>}
          {current || live ? <div key={live?"live":step} className="sa-device" style={{"--sa-speed":live?"1.8s":total>20?".71s":"1.23s"} as CSSProperties}
            data-kind={current?.kind} data-live={live}
            {...clickable((current?.name || "")+" · 查看设备",onInspect && current ? ()=>onInspect(current.id) : undefined)}>
            <b>{current?.name ?? "项目空间数据"}</b><span>{current ? types[current.kind] : "正在核对"}</span>
          </div> : <span className="sa-collect">读取项目空间记录…</span>}
          <strong>{live ? "实时巡检" : Math.min(step+1,total)+" / "+total+" 台"}</strong>
          {current && <progress aria-label="已读设备" value={step+1} max={total}/>}
        </div>
        : indicator==="analyze" ?
        <AnalysisGraph source={source} items={items} live={live} onInspect={onInspect} onDone={onAnalysisDone}/>
        : indicator==="think" ? null
        : <div className="sa-control">
          <div><span>原值</span><b>{String(tune?.beforeValue ?? "—")}</b></div>
          <section><i/><EnergyIcon name="tune" size={32}/></section>
          <div><span>目标值</span><b>{String(tune?.targetValue ?? "—")}</b></div>
          <p>{String(tune?.paramKey || "调节指令")} · 等待设备回读</p>
        </div>}
    </div>
    {indicator!=="running" && <div className="sa-numbers" aria-label="按设备去重">{sections.map(s=><span data-kind={s.kind} key={s.kind}>
      <b>{total ? s.count : "—"}{total > 0 && <small>台</small>}</b>{s.label}</span>)}</div>}
    {(indicator!=="running" || total>0) && <div className="sa-focus" title={focus?.reason}
      {...clickable(focus?.name+" · "+focus?.reason+" · 查看设备",onInspect && focus ? ()=>onInspect(focus.id) : undefined)}>{focus ? focus.name+" · "+focus.reason :
      sections[2]!.count ? "有 "+sections[2]!.count+" 台需核对记录" : total ? "已核对 "+total+" 台 · 本批无待办" : empty || "正在读取巡检记录"}</div>}
  </div>;
}

