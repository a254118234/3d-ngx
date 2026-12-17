import { useEffect, useState, type CSSProperties } from "react";
import styles from "./PatrolFlow.module.css";

import type { PatrolItem } from "./patrol-matching";

const labels = { alert: "有告警", advice: "有建议", clear: "已核对", unknown: "待核实" };

export function PatrolFlow({ items, scope, note, onSelect }: {
  items: PatrolItem[];
  scope: string;
  note: string;
  onSelect?: (item: PatrolItem) => void;
}) {
  const [reduced, setReduced] = useState(() => typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches));
  const [completed, setCompleted] = useState(0);
  const [finished, setFinished] = useState(false);
  const [paused, setPaused] = useState(false);
  const [turn, setTurn] = useState(0);
  const [selection, setSelection] = useState<PatrolItem | null>(null);
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(Boolean(mq?.matches));
    mq?.addEventListener?.("change", update);
    return () => mq?.removeEventListener?.("change", update);
  }, []);
  const total = items.length;
  const count = reduced ? total : Math.min(completed, total);
  const done = reduced || finished;
  const shown = items.slice(0, count);
  const review = shown.filter(d => d.kind !== "clear");
  const filed = shown.filter(d => d.kind === "clear");
  const current = selection ?? review.at(-1) ?? shown.at(-1);
  const delay = total > 40 ? 650 : 980;
  function replay() {
    setSelection(null);
    setCompleted(0);
    setFinished(false);
    setPaused(false);
    setTurn(t => t + 1);
  }
  function result(item: PatrolItem) {
    return (
      <button type="button" className={styles.result} data-kind={item.kind} key={item.id}
        title={item.name + " · " + item.reason} aria-pressed={selection?.id === item.id}
        onClick={() => { setSelection(item); onSelect?.(item); }}>
        <b>{item.name}</b><span>{labels[item.kind]}</span>
      </button>
    );
  }
  return (
    <section className={styles.flow} aria-label="AI 巡检记录回放" data-testid="patrol-flow">
      <header className={styles.head}>
        <div><h3>AI 巡检<span>记录回放</span></h3><p title={scope}>{scope}</p></div>
        {total > 0 && !reduced && (
          <div className={styles.actions}>
            <button type="button" onClick={done ? replay : () => setPaused(p => !p)}>
              {done ? "重播" : paused ? "继续" : "暂停"}
            </button>
            {!done && <button type="button" onClick={() => { setCompleted(total); setFinished(true); }}>看结果</button>}
          </div>
        )}
      </header>
      {total === 0 ? <div className={styles.empty}>{note}</div> : (
        <>
          <div className={styles.stage} data-paused={paused} data-done={done}>
            <svg className={styles.funnel} viewBox="0 0 600 300" preserveAspectRatio="none" aria-hidden="true">
              <defs>
                <linearGradient id="patrolConeFill" x1="0" x2="0" y1="0" y2="1">
                  <stop stopColor="#559efa" stopOpacity=".06" />
                  <stop offset=".52" stopColor="#2797ff" stopOpacity=".23" />
                  <stop offset="1" stopColor="#2acdf5" stopOpacity=".06" />
                </linearGradient>
              </defs>
              <path d="M22 4H578L418 158L357 294H243L182 158Z" fill="url(#patrolConeFill)" stroke="#499ceed1" strokeWidth="1.1" />
              <path d="M45 5L195 156L254 294M555 5L405 156L346 294" stroke="#6cd4ff58" strokeDasharray="3 8" fill="none" />
              <path d="M16 151H584" stroke="#89dcff" strokeOpacity=".55" strokeDasharray="5 4" />
            </svg>
            <span className={styles.scan}>核对记录</span>
            <span className={styles.exit}>需跟进 →</span>
            <span className={styles.down}>已核对 ↓</span>
            {done ? (
              <div className={styles.finished} role="status">
                <strong>已核对 {total} 台</strong>
                <span>{review.length ? review.length + " 台需跟进" : "本批未匹配到待办"}</span>
                <small>点选下方设备查看原因</small>
              </div>
            ) : (
              <div key={turn} className={styles.stream} aria-hidden="true">
                {items.map((d, i) => (
                  <div className={styles.ticket} data-kind={d.kind} key={d.id}
                    style={{ "--offset": i * delay + "ms", "--duration": 4 * delay + "ms" } as CSSProperties}
                    onAnimationEnd={e => {
                      if (e.target === e.currentTarget && i === total - 1) {
                        setCompleted(total);
                        setFinished(true);
                      }
                    }}>
                    <div><b>{d.name}</b><span onAnimationEnd={() => setCompleted(prev => Math.max(prev, i + 1))}>{labels[d.kind]}</span></div>
                    <small>{d.reason}</small>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className={styles.counter}>
            <span>回放进度　<b>{count} / {total}</b></span>
            <progress value={count} max={total} aria-label="回放进度" />
            <span>需跟进　<b>{review.length} 台</b></span>
          </div>
          <div className={styles.trays}>
            <section><h4>本批无待办　{filed.length}</h4><div>{filed.map(result)}</div></section>
            <section><h4>需跟进　{review.length}</h4><div>{review.map(result)}</div></section>
          </div>
          <div className={styles.reason}>
            {current ? <><b>{current.name}</b>　{current.reason}</> : "按设备逐台核对未解除告警和待办建议"}
          </div>
          <p className={styles.note}>{note}</p>
        </>
      )}
    </section>
  );
}
