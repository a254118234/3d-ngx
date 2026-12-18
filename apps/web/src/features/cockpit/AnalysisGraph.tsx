import { useEffect, useMemo, useState } from "react";
import { EnergyIcon } from "./EnergyIcon";
import { dataGaps, inspectCoverage, type AnalysisSource, type Coverage } from "./analysis-evidence";
import type { PatrolItem } from "./patrol-matching";

const categories = {
  alert: ["未解除告警", "核查告警"], advice: ["巡检建议", "复核建议"],
  unknown: ["资料不全", "核对上报"], clear: ["无待办", "继续观察"],
} as const;
const priority = { alert:0, unknown:1, advice:2, clear:3 };

// These are observed device-to-record links. Matching descriptions do not establish a common cause.
export function analyzeRecords(items: PatrolItem[]) {
  const devices = new Map<string,PatrolItem>();
  for (const item of items) {
    const prior = devices.get(item.id);
    if (item.id && (!prior || priority[item.kind] < priority[prior.kind])) devices.set(item.id, item);
  }
  const links = new Map<string, PatrolItem[]>();
  for (const row of devices.values()) {
    const key = JSON.stringify([row.kind, row.reason.trim()]);
    const group = links.get(key) ?? [];
    group.push(row);
    links.set(key, group);
  }
  const groups = [...links.values()].sort((a,b)=>
    priority[a[0]!.kind]-priority[b[0]!.kind] || b.length-a.length);
  return {total:devices.size,groups};
}

const shortTime=(ms:number)=>new Date(ms).toLocaleTimeString("zh-CN",{hour12:false,timeZone:"Asia/Shanghai"});

function Readiness({source}:{source:AnalysisSource}) {
  const [result,setResult]=useState<{source:AnalysisSource;coverage:Coverage|null}>();
  useEffect(()=>{
    let stopped=false;
    let expiry:number | undefined;
    const timeout=window.setTimeout(()=>{
      stopped=true;
      setResult({source,coverage:null});
    },12000);
    const receive=(doc:unknown)=>{
      if(stopped)return;
      clearTimeout(timeout);
      const now=Date.now();
      const coverage=inspectCoverage(source.scope,doc,now);
      setResult({source,coverage});
      if(coverage) expiry=window.setTimeout(()=>setResult({source,coverage:null}),coverage.asOfTs+120000-now);
    };
    void source.readSummary().then(receive,()=>receive(null));
    return ()=>{stopped=true;clearTimeout(timeout);clearTimeout(expiry);};
  },[source]);
  if (result?.source!==source) return <li><b>核对数据来源</b><span>读取中</span></li>;
  const {coverage}=result;
  const issues=dataGaps(source,coverage);
  return <li className="sa-readiness">
    <b>数据核验</b><span>{issues.length?"待核实":"待模型校验"}</span>
    {coverage && <p>{source.scope.type==="asset"?"当前资产":"全站"}含下级 · 近期上报 {coverage.recent} / {coverage.total} 台</p>}
    <p>{issues.length ? issues.join("。")+"。" : "仍需核对历史可比样本、运行限制和模型版本。"}</p>
    <p className="sa-stamps">
      {source.snapshotAt && "巡检快照 "+shortTime(source.snapshotAt)+"　"}
      {coverage && "汇总 "+shortTime(coverage.asOfTs)}
      {coverage?.powerTs && "　功率采样 "+shortTime(coverage.powerTs)}
    </p>
  </li>;
}

export function AnalysisGraph({items,live,onInspect,onDone,close,source}:{
  items:PatrolItem[];source?:AnalysisSource;live:boolean;onInspect?:(id:string)=>void;onDone?:()=>void;close?:()=>void;
}) {
  const {total,groups}=useMemo(()=>analyzeRecords(items),[items]);
  const [index,setIndex]=useState(0);
  const [panel,setPanel]=useState<"links"|"path"|"group">("links");
  const [part,setPart]=useState(0);
  const selected=groups[index] || groups[0] || [];
  const first=selected[0];
  const samples=selected.slice(0,3);
  const [kind,action]=first ? categories[first.kind] : ["等待记录","待核实"];
  const recordType=live ? "上次记录" : "巡检记录";
  const stages = [
    ["统计分析",total ? "已分组" : "待采集",total ? recordType+"共 "+total+" 台，按设备去重，优先列出未解除告警。" : "等待当前项目空间的设备和巡检记录。"],
    ["知识图谱",total ? "仅设备关联" : "待关联",total ? "按设备编号关联告警和建议。水路和服务区域待核实。" : "先核对设备、测点与所属系统的关系。"],
    ["机器学习预测","待接入","缺少经校验的历史样本或模型版本时暂停预测。"],
    ["多目标自动寻优","待验证","先满足供能和设备限制，再比较电费、需量和启停次数。"],
    ["效果复核","待实测","对照实测电量和室温，确认收益与服务质量。"],
  ];
  useEffect(()=>{
    if (panel!=="links") return;
    setPart(0);
    const a=window.setTimeout(()=>setPart(1),1800);
    const b=window.setTimeout(()=>setPart(2),4200);
    const end=!live && !close && onDone ? window.setTimeout(onDone,8500) : undefined;
    return ()=>{clearTimeout(a);clearTimeout(b);clearTimeout(end);};
  },[panel,index,live,close,onDone]);
  return <section className="sa-analysis" data-review={!!close}
    onKeyDown={e=>{if(e.key==="Escape"){if(panel!=="links")setPanel("links");else close?.()}}}>
    <header>
      <span>{live && "上次记录 · "}{total ? total+" 台" : "暂无记录"}</span>
      <button type="button" data-analysis-path="" onClick={()=>setPanel(panel==="links"?"path":"links")}>{panel==="links"?"分析路径":"查看关联"}</button>
      {close && <button type="button" onClick={close}>返回</button>}
    </header>
    {panel==="group" && first ? <div className="sa-methods sa-related" onWheel={e=>e.stopPropagation()}>
      <b>{kind} · 共 {selected.length} 台</b>
      <p>{first.reason}</p>
      {selected.map(row=><button type="button" key={row.id} disabled={!onInspect}
        onClick={()=>onInspect?.(row.id)}>{row.name}{onInspect && <EnergyIcon name="next" size={13}/>}</button>)}
    </div> : panel==="path" ? <ol tabIndex={0} className="sa-methods" onWheel={e=>e.stopPropagation()}>
      {source && <Readiness source={source}/>}
      {stages.map(([name,state,description],i)=><li key={name} data-ready={i<2 && !!total}>
        <b>{name}</b><span>{state}</span><p>{description}</p>
        {i===3 && <p className="sa-candidate">SAC 候选策略 · 待接入，仅做离线对照</p>}
      </li>)}
    </ol> : !first ? <div className="sa-await">等待本项目空间的设备与巡检记录</div> : <>
      <div className="sa-route">{["分类统计","关联设备","核对建议"].map((title,i)=>
        <span key={title} data-lit={i===part}>{i===2?action:title}</span>)}</div>
      <div className="sa-graph" key={first.id} data-part={part}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {samples.map((row,i)=>{
            const y=100*(i+.5)/samples.length;
            return <path key={row.id} pathLength="100" d={"M25 "+y+" C39 "+y+" 36 50 54 50"}/>;
          })}
          <path d="M54 50H83" pathLength="100"/>
        </svg>
        <div className="sa-entities">
          {samples.map(row=><button type="button" key={row.id} disabled={!onInspect} title={row.name}
            aria-label={"查看"+row.name} onClick={()=>onInspect?.(row.id)}>
            <span>{row.name.replace(/^(\d+)#\s*开利风冷热泵$/, "$1 号开利")}</span>{onInspect && <EnergyIcon name="next" size={11}/>}
          </button>)}
        </div>
        <button type="button" className="sa-junction" title="查看这组设备" onClick={()=>setPanel("group")}>
          <EnergyIcon name="diagram" size={22}/><b>关联 {selected.length} 台</b>
        </button>
        <div className="sa-decision" data-kind={first.kind}><EnergyIcon name={first.kind==="alert"?"alarm":"inspect"} size={20}/>{action}</div>
      </div>
      <div className="sa-evidence">
        <div><b>{kind}</b>{groups.length>1 && <button type="button" onClick={()=>setIndex((index+1)%groups.length)}>
          {index<groups.length ? index+1 : 1} / {groups.length}　下一组 →</button>}</div>
        <p title={first.reason}>{first.reason}</p>
      </div>
    </>}
  </section>;
}
