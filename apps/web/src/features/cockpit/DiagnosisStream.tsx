import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

type Entry = { id:number; text:string; batch:string };
type Props = {
  active:boolean; idle:boolean; live:boolean; lines:string[]; runId?:number;
  reduced?:boolean; onDone?:()=>void;
};
const MAX_LINES = 500;
const segmenter = typeof Intl.Segmenter === "function" ? new Intl.Segmenter("zh") : null;
const glyphs = (s:string) => segmenter
  ? Array.from(segmenter.segment(s), part=>part.segment) : Array.from(s);

export function DiagnosisStream({active,idle,live,lines,runId,reduced,onDone}:Props) {
  const viewport = useRef<HTMLDivElement>(null);
  const serial = useRef(0);
  const [history, setHistory] = useState<Entry[]>([]);
  const [draft, setDraft] = useState<Entry>();
  const [following, setFollowing] = useState(true);
  const [review, setReview] = useState(false);
  const [complete, setComplete] = useState(false);
  const visible = active || (idle && review);
  // Keep a single queue per task. A repeated progress poll must not restart the printer.
  const queue = useRef<Entry[]>([]);
  const source = useRef<string[]>([]);
  const pump = useRef<()=>void>(()=>{});

  useLayoutEffect(()=>{
    if (!idle) setReview(false);
    setFollowing(true);
    setComplete(false);
    setDraft(undefined);
    source.current = [];
    queue.current = [];
    if (!active) return;

    let timer:number | undefined;
    function next() {
      timer = undefined;
      const entry = queue.current.shift();
      if (!entry) { setComplete(true); return; }
      const line = entry;
      const chars = glyphs(line.text);
      let index = 0, shown = "";
      setHistory(prev => prev.length >= MAX_LINES ? prev.slice(1) : prev);
      function print() {
        shown += chars[index++];
        if (index < chars.length) {
          setDraft({...line, text:shown});
          timer = window.setTimeout(print, 34);
        } else {
          setDraft(undefined);
          setHistory(prev => [...prev, line].slice(-MAX_LINES));
          timer = window.setTimeout(next, 210);
        }
      }
      print();
    }

    pump.current = () => {
      setComplete(false);
      if (reduced) {
        const incoming = queue.current.splice(0);
        setHistory(prev => [...prev,...incoming].slice(-MAX_LINES));
        setComplete(true);
      } else if (timer === undefined) {
        timer = window.setTimeout(next, 34);
      }
    };
    return () => { window.clearTimeout(timer); pump.current = ()=>{}; };
  },[active, idle, live, runId, reduced]);

  useLayoutEffect(()=>{
    if (!active) return;
    const batch = lines.flatMap(s=>s.split(/\r?\n/)).filter(Boolean).slice(-MAX_LINES);
    const previous = source.current;
    const stamp = (live ? "实时任务" : "记录回放") + "  " +
      new Date(live && runId ? runId : Date.now()).toLocaleTimeString("zh-CN",{hour12:false});
    const incoming = batch.flatMap((text,i)=> text === previous[i] ? [] :
      [{id:++serial.current, text, batch:stamp}]);
    if (!incoming.length) return;
    source.current = batch;
    queue.current = queue.current.concat(incoming).slice(-MAX_LINES);
    pump.current();
  },[active, idle, live, runId, reduced, lines]);

  useEffect(()=>{
    if (!active || live || !complete || !following || !onDone) return;
    const timer = window.setTimeout(onDone, 5000);
    return ()=>window.clearTimeout(timer);
  },[active,live,complete,following,onDone]);

  useLayoutEffect(()=>{
    const box = viewport.current;
    if (!box || !visible || !following) return;
    box.scrollTop = box.scrollHeight;
  },[visible,following,history,draft]);

  useEffect(()=>{
    const box = viewport.current;
    if (!box || !visible || !following || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(()=>{ box.scrollTop = box.scrollHeight; });
    observer.observe(box);
    return ()=>observer.disconnect();
  },[visible,following]);

  const finished = useMemo(()=>history.map((row,i)=>
    <p key={row.id} data-diagnosis-line="" data-batch={history[i-1]?.batch !== row.batch ? row.batch : undefined}>
      {row.text}
    </p>),[history]);
  if (!visible) return idle && history.length ?
    <button type="button" className="sa-log-open" onClick={()=>{setReview(true);setFollowing(true);}}>诊断记录</button> : null;
  const count = history.length + Number(!!draft);
  return <section className="sa-log" data-review={!active}
    onKeyDown={e=>{if(!active && e.key==="Escape")setReview(false);}}>
    <header>
      <span>{!active && "诊断记录 · "}{count === MAX_LINES ? "最近 500 行" : count+" 行"}</span>
      {!following && <button type="button" onClick={()=>setFollowing(true)}>↓ 回到最新</button>}
      {!active && <button type="button" onClick={()=>setReview(false)}>返回</button>}
    </header>
    <div className="sa-log-body" ref={viewport} tabIndex={0} role="log" aria-label="巡检诊断记录"
      aria-relevant="additions" onWheel={e=>e.stopPropagation()} onScroll={e=>{
        const box=e.currentTarget;
        setFollowing(box.scrollHeight-box.clientHeight-box.scrollTop <= 6);
      }}>
      {finished}
      {draft && <p data-diagnosis-line="" data-batch={history.at(-1)?.batch !== draft.batch ? draft.batch : undefined}
        className="sa-log-writing" aria-hidden="true">{draft.text}</p>}
    </div>
  </section>;
}
