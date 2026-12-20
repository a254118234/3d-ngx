import { isCarrierUnit, isTianjiao } from "./plant-inventory";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AiActivity, activeTune, confirmedTune, type Phase, type Row } from "./AiActivity";
import { EnergyIcon } from "./EnergyIcon";
import { fetchSiteMode, fetchAiPatrolConfig, triggerSiteAiPatrolRun, fetchAiPatrolOverview, fetchPatrolProgress,
  fetchSiteDevices, fetchScopeSummary, fetchAlarmEvents, fetchControlTrajectories } from "./cockpit-api";
import { patrolSnapshot } from "./PatrolPlayback";
import type { AnalysisSource } from "./analysis-evidence";
import type { PatrolItem } from "./patrol-matching";
import css from "./SiteAiCard.css?inline";

export interface PatrolSlot {
  element: HTMLElement;
  site: string;
  scene: string;
  scopeType?: "asset" | "site";
  client?: string | null;
  locked: boolean;
}
const uid = (s?: string | null) => !!s && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(s);
const stageNames: Record<string,Phase> = {INSPECTING:"inspect", ANALYZING:"analyze", THINKING:"think"};
type Batch = {items:PatrolItem[]; note:string; source?:AnalysisSource};
const empty: Batch = {items:[],note:"正在读取项目空间记录…"};

function formatScheduleDisplay(cfg: Row | null): string {
  if (typeof cfg?.scheduleLabel === "string" && cfg.scheduleLabel.trim()) return cfg.scheduleLabel.trim();
  if (cfg?.scheduleType === "DAILY_TIMES" && Array.isArray(cfg.dailyTimes) && cfg.dailyTimes.length > 0) {
    const times = cfg.dailyTimes.map(String).filter(Boolean);
    if (times.length <= 3) return "定时 " + times.join(" / ");
    return "定时 " + times[0] + " 等 " + times.length + " 次/日";
  }
  const min = Number(cfg?.intervalMinutes);
  if (Number.isFinite(min) && min >= 5) {
    return min >= 60 && min % 60 === 0 ? `每 ${min / 60} 小时` : `每 ${min} 分钟`;
  }
  return "每 2 小时";
}

export function SiteAiCard({slot,readOnly,active,onReplay}: {slot:PatrolSlot;readOnly:boolean;active:boolean;onReplay?:()=>void}) {
  const {site, scene, client, element, scopeType} = slot;
  const customer = uid(client) ? client : undefined;
  const [batch,setBatch] = useState<Batch>(empty);
  const [mode,setMode] = useState<Row|null>(null);
  const [patrolCfg,setPatrolCfg] = useState<Row|null>(null);
  const [notice,setNotice] = useState("");
  const [manualPending,setManualPending] = useState(false);
  const [refresh,setRefresh] = useState(0);
  const [stage,setStage] = useState<Phase|null>(null);
  const [runId,setRunId] = useState<number>();
  const [playback,setPlayback] = useState<"inspect"|"analyze"|"think"|"done"|null>(null);
  const play=playback==="done"?null:playback;
  const [tune,setTune] = useState<Row>();
  const [step,setStep] = useState(0);
  const request = useRef(0);
  const generation = useRef(0);
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
  const hasBackendCfg = patrolCfg?.ok === true && typeof patrolCfg.autoEnabled === "boolean";
  const configured = hasBackendCfg ? patrolCfg.autoEnabled === true : mode?.configuredMode === "AUTO";
  const known = hasBackendCfg || configured || mode?.configuredMode === "MONITOR_ONLY";
  const scheduleLabel = configured ? formatScheduleDisplay(hasBackendCfg ? patrolCfg : mode) : "";
  const isTimedTask = (hasBackendCfg ? patrolCfg?.scheduleType : mode?.scheduleType) === "DAILY_TIMES";
  const running = configured && (hasBackendCfg ? mode?.eStopActive !== true :
    mode?.effectiveMode==="AUTO" && mode?.edgeHeartbeatFresh===true && mode.eStopActive===false);
  const resolvedCustomer = customer
    || (typeof patrolCfg?.customerId === "string" && uid(patrolCfg.customerId) ? patrolCfg.customerId : undefined);
  const backendCanManual = hasBackendCfg && typeof patrolCfg?.canManualPatrol === "boolean"
    ? patrolCfg.canManualPatrol === true : true;
  const showManual = !slot.locked && !readOnly && backendCanManual && uid(site);
  const canManual = active && showManual && !manualPending && !stage;
  const playing=useRef(false);
  playing.current=!!play;
  const reload=useCallback(async()=>{
    if(!uid(site)){setBatch({items:[],note:"此区域尚未绑定独立项目空间"});return;}
    const n=++request.current;
    const [o,d,a]=await Promise.all([fetchAiPatrolOverview(site,customer),fetchSiteDevices(site,customer),
      fetchAlarmEvents({tab:"active",customerId:customer,pageSize:200})]);
    if(n!==request.current) return;
    const data=patrolSnapshot(site,o.ok && o.data || {},d,a);
    if(isTianjiao(site)){
      const modules=data.items.filter(i=>isCarrierUnit(i.id));
      data.items=modules.sort((x,y)=>x.name.localeCompare(y.name,"zh-CN",{numeric:true}));
      if (modules.length!==9) {
        data.inventoryComplete=false;
        data.note="已匹配 "+modules.length+" / 9 台开利机组，请核对设备绑定。";
      }
    }
    const source:AnalysisSource|undefined = scopeType==="site" || scopeType==="asset" ? {
      scope:{id:site,type:scopeType},
      inventoryComplete:data.inventoryComplete===true,
      recordsComplete:data.recordsComplete===true,
      snapshotAt:o.ok && o.data?.readOnly===true && typeof o.data.generatedAt==="number" ? o.data.generatedAt : undefined,
      readSummary:async()=>{
        const response=await fetchScopeSummary(site,customer,scopeType);
        return response.ok ? response.data : null;
      },
    } : undefined;
    setBatch({...data,source});
    return data;
  },[site,customer,scopeType]);

  useEffect(()=>{
    if(!active || !uid(site) || manualPending) return;
    let stopped=false, busy=false, lastBatch=0, live=false;
    let expire: number | undefined;
    const expireStatus=()=>{
      stopped=true;
      setMode(null); setPatrolCfg(null); setStage(null); setTune(undefined);
      setRefresh(r=>r+1);
    };
    const tick=async()=>{
      if(stopped || busy || document.hidden) return;
      busy=true;
      // A stalled read must not leave a previous site mode or live task on screen.
      expire=window.setTimeout(expireStatus,12000);
      try {
        const [m,p,cfg]=await Promise.all([
          fetchSiteMode(site),
          fetchPatrolProgress(site),
          fetchAiPatrolConfig({ siteId: site, customerId: customer }),
        ]);
        if(stopped)return;
        const result=m.ok && m.data?.ok===true && m.data.siteId===site ? m.data:null;
        const cfgResult=cfg.ok && cfg.data?.ok===true ? cfg.data : null;
        const resolvedSiteId = typeof cfgResult?.resolvedSiteId === "string" ? cfgResult.resolvedSiteId : site;
        const all=p.ok && p.data?.readOnly===true && Array.isArray(p.data.activePatrolStages) ? p.data.activePatrolStages : [];
        const task=all.find(x=>x.siteId===site || x.siteId===resolvedSiteId);
        const stage=stageNames[String(task?.phase)] || null;
        window.dispatchEvent(new CustomEvent("ngx-patrol-phase", {
          detail: { siteId: site, phase: stage },
        }));
        let commands:Row[]=[];
        if(result?.configuredMode==="AUTO" && result.effectiveMode==="AUTO" &&
           result.edgeHeartbeatFresh===true && result.eStopActive===false) {
          const res=await fetchControlTrajectories(site,20);
          if(stopped)return;
          if(res.ok && Array.isArray(res.data?.items))commands=res.data.items;
        }
        const now=Date.now();
        const next=activeTune(commands,site,now);
        setRunId(typeof task?.startedAt === "number" ? task.startedAt : undefined);
        setMode(result);
        setPatrolCfg(cfgResult);
        setTune(prior=>next || (stage ? undefined : confirmedTune(commands,prior,site,now)));
        setStage(next?"tune":stage);
        const activeTask=!!(stage || next);
        if(activeTask){setPlayback(null);generation.current++;}
        if((live && !activeTask) || (!playing.current && Date.now()-lastBatch>60000)) {
          lastBatch=Date.now(); void reload();
        }
        live=activeTask;
      } finally {clearTimeout(expire);busy=false;}
    };
    void tick();
    const timer=window.setInterval(tick,6000);
    const onMode=()=>{if(!stopped)void tick()};
    window.addEventListener("energy-site-mode-changed",onMode);
    return ()=>{stopped=true;clearTimeout(expire);clearInterval(timer);window.removeEventListener("energy-site-mode-changed",onMode)};
  },[site,customer,active,manualPending,reload,refresh]);

  useEffect(()=>()=>{generation.current++;request.current++;},[]);
  useEffect(()=>{
    if(!active){ generation.current++;setPlayback(null);setNotice("");setStage(null);setTune(undefined);setMode(null);setPatrolCfg(null); }
  },[active]);
  // Return to ongoing monitoring once the operator has seen the replay outcome.
  useEffect(()=>{
    if (playback!=="done" || !running) return;
    const timer=window.setTimeout(()=>setPlayback(current=>current==="done"?null:current),8000);
    return ()=>window.clearTimeout(timer);
  },[playback,running]);
  const playRecords = async()=>{
    const n=++generation.current;
    if(play){setPlayback(null);return;}
    // The floating scene card and the AI menu use separate React subtrees. Notify
    // the parent HUD so the left-side PatrolFlow replays from the same click.
    window.dispatchEvent(new CustomEvent("ngx-patrol-replay", {
      detail: { siteId: site, sceneId: scene },
    }));
    onReplay?.();
    setNotice("");setTune(undefined);setStep(0);setBatch(empty);setPlayback("inspect");
    const data=await reload();
    if(n!==generation.current)return;
    if(!data?.items.length){setPlayback(null);return;}
    const wait=(ms:number)=>new Promise<void>(resolve=>window.setTimeout(resolve,ms));
    for(let k=0;k<data.items.length&&!reduced;k++){
      if(n!==generation.current)return;
      setStep(k);
      await wait(data.items.length>20?720:1250);
    }
    if(n!==generation.current)return;
    setPlayback("analyze");
  };
  const finishAnalysis=useCallback(()=>setPlayback(current=>current==="analyze"?"think":current),[]);
  const finishPlayback=useCallback(()=>setPlayback(current=>current==="think"?"done":current),[]);
  function inspect(id:string) {
    if (!active || !element.isConnected || !batch.items.some(item => item.id === id)) return;
    generation.current++;
    setPlayback(null);
    element.dispatchEvent(new CustomEvent("ngx-inspect-patrol-device",{bubbles:true,detail:{id,scene}}));
  }
  async function triggerManualPatrol(){
    if(!canManual || !element.isConnected)return;
    setManualPending(true);setNotice("");setPlayback(null);setTune(undefined);generation.current++;
    let ok = false;
    try{
      const res=await triggerSiteAiPatrolRun(site,resolvedCustomer);
      if(!res.ok || res.data?.ok!==true){
        setNotice(String(res.error || res.data?.blockedReason || "手动巡检触发失败，请核查项目空间绑定"));
        return;
      }
      ok = true;
    } finally {
      setManualPending(false);
      setRefresh(r=>r+1);
    }
    if(ok && element.isConnected){
      await playRecords();
    }
  }
  const finished=stage || play ? undefined : playback==="done" ? "playback" :
    running && tune?.receiptState==="confirmed" ? "tune" : undefined;
  const current=stage || play || (running && !finished?"running":null);
  const unavailable=!uid(site)?"本区域尚未绑定独立项目空间":!known?"控制状态待核实":mode?.eStopActive?"急停锁定":
    configured && !hasBackendCfg && !running?"网关心跳超时 · 已暂停智控":!showManual?"只读监测":
    configured?`自动巡检运行中 · ${scheduleLabel}`:String(mode?.blockedReason || (canManual ? "自动已关闭 · 可点击手动巡检" : "自动巡检已关闭"));
  const text=notice || unavailable;
  return createPortal(<>
    <style>{css}</style>
    <div className="sa-card">
      <div className="sx5h-hud-head card-title sa-head">
        <span className="sx5h-hud-title"><EnergyIcon name="ai" size={20}/> AI 智控</span>
        <div className="sa-mode" role="group" aria-label="运行模式" aria-busy={manualPending} title={text || undefined}>
          <div className="sa-options" data-ai-patrol-toggle="1">
            {[true,false].map(enable => (
              <button key={String(enable)} type="button" aria-pressed={known && configured===enable}
                disabled title="运行模式由后台项目 AI 智控设置统一管控">
                {enable?"开启自动":"关闭自动"}
              </button>
            ))}
          </div>
          {showManual && <button type="button" className="sa-manual-btn" data-ai-patrol-manual="1"
            disabled={!canManual} onClick={()=>void triggerManualPatrol()}
            title="立即对当前项目空间手动触发一次 AI 巡检">
            {manualPending?"巡检中…":"手动巡检"}
          </button>}
        </div>
      </div>
      {known && configured ? (
        <div className="sa-schedule" data-ai-patrol-schedule="1">
          <span className="sa-schedule-tag">{isTimedTask ? "定时任务" : "巡检间隔"}</span>
          <strong>{scheduleLabel}</strong>
        </div>
      ) : null}
      <AiActivity source={batch.source} onInspect={inspect} items={batch.items} phase={current} finished={finished} auto={Boolean(running)} step={step}
        live={!!stage} runId={stage ? runId : undefined} onDiagnosisDone={finishPlayback} onAnalysisDone={finishAnalysis} tune={tune} reduced={reduced} empty={!batch.items.length ? batch.note : "本次核对 " + batch.items.length + " 台" + (isTianjiao(site) && batch.items.length===9 ? "开利机组" : "设备")}/>
      <div className="sa-foot">
        <span role="status" title={text || batch.note}>{manualPending?"正在触发手动巡检…":stage?"实时任务":play?"巡检诊断中":text || "智控已开启"}</span>
        <div className="sa-links">
          <button type="button" data-ai-patrol-run-once="1" disabled={!!stage || manualPending || !uid(site)}
            onClick={playRecords} aria-label={play?"停止回放":"巡检回放"} title="核对本项目空间现有告警和巡检建议，不控制设备"><EnergyIcon name="inspect" size={15}/>{play?"停止":"回放"}</button>
          <button type="button" data-open-ai-drawer="1" aria-label="打开 AI 对话" title="AI 对话"><EnergyIcon name="chat" size={16}/></button>
          <button type="button" data-open-cockpit-menu="ai">巡检明细 ↗</button>
        </div>
      </div>
    </div>
  </>,element);
}

