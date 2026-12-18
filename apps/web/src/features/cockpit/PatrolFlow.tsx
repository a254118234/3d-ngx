import { useEffect, useRef, useState, type CSSProperties } from "react";
import styles from "./PatrolFlow.module.css";

import type { PatrolItem } from "./patrol-matching";
import type { TrendPatrolEvidence } from "./patrol-evidence";
import { evidenceNumber, evidencePart, evidenceText, formatEvidenceNumber } from "./patrol-evidence";

const labels = { alert: "有告警", advice: "有建议", clear: "已核对", unknown: "待核实" };
const pipeline = [
  { id: "collect", label: "数据采集", detail: "吸收遥测 · 告警" },
  { id: "trend", label: "趋势识别", detail: "对齐趋势 · 偏差" },
  { id: "constraint", label: "物理约束", detail: "校验运行边界" },
  { id: "archive", label: "结果归档", detail: "沉淀巡检线索" },
] as const;

export function PatrolFlow({ items, siteId, trendEvidence, scope, note, onSelect }: {
  items: PatrolItem[];
  siteId?: string;
  trendEvidence?: TrendPatrolEvidence | null;
  scope: string;
  note: string;
  onSelect?: (item: PatrolItem) => void;
}) {
  const [reduced, setReduced] = useState(() => typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches));
  const [completed, setCompleted] = useState(0);
  const [finished, setFinished] = useState(false);
  const [paused, setPaused] = useState(false);
  const [turn, setTurn] = useState(0);
  const [activeIndex, setActiveIndex] = useState(0);
  const [pipelinePhase, setPipelinePhase] = useState(0);
  const [backendPhase, setBackendPhase] = useState<number | null>(null);
  const [selection, setSelection] = useState<PatrolItem | null>(null);
  const pausedRef = useRef(false);
  const visiblePipelinePhase = Math.min(pipeline.length - 1, backendPhase ?? pipelinePhase);
  const activePipeline = pipeline[visiblePipelinePhase] ?? pipeline[0];
  const dq = evidencePart(trendEvidence, "dq") ?? evidencePart(trendEvidence, "dataQuality");
  const prediction = evidencePart(trendEvidence, "prediction") ?? evidencePart(trendEvidence, "predictions");
  const constraint = evidencePart(trendEvidence, "constraint") ?? evidencePart(trendEvidence, "constrained");
  const mpc = evidencePart(trendEvidence, "mpc");
  const archive = evidencePart(trendEvidence, "archive");
  const evidenceReady = String(trendEvidence?.status ?? "").toLowerCase() === "ready" || String(trendEvidence?.status ?? "").toLowerCase() === "partial";
  const stageDetail = [
    dq ? `完整率 ${formatEvidenceNumber(dq.completenessPct, "%") || "暂无真实结果"}` : "暂无真实结果",
    prediction ? `MAE ${formatEvidenceNumber(prediction.maeKw, " kW") || "暂无真实结果"}` : "暂无真实结果",
    constraint || mpc ? ((constraint?.allowed === true || mpc?.feasible === true) ? "约束可行" : evidenceText(constraint?.reason) || evidenceText(mpc?.solver) || "暂无真实结果") : "暂无真实结果",
    mpc ? (evidenceNumber(mpc.savingsYuan) != null ? `MPC 节费 ¥${formatEvidenceNumber(mpc.savingsYuan, "", 2)}` : evidenceText(archive?.status) || "暂无真实结果") : evidenceText(archive?.status) || "暂无真实结果",
  ];
  const activePipelineWithEvidence = { ...activePipeline, detail: evidenceReady ? stageDetail[visiblePipelinePhase] : activePipeline.detail };
  useEffect(() => {
    const receive = (event: Event) => {
      const detail = (event as CustomEvent<{ siteId?: string; phase?: string | null }>).detail;
      if (siteId && detail?.siteId !== siteId) return;
      const phase = detail?.phase;
      setBackendPhase(phase === "inspect" ? 0 : phase === "analyze" ? 1 : phase === "think" ? 2 : null);
    };
    window.addEventListener("ngx-patrol-phase", receive);
    return () => window.removeEventListener("ngx-patrol-phase", receive);
  }, [siteId]);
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
  // Small site batches are read one by one so every device can be identified.
  // The Tianjiao 9-unit replay therefore takes about 50s instead of stacking
  // four tickets on top of each other in a fast 12s burst.
  const delay = total > 40 ? 1100 : 5600;
  const duration = total > 40 ? 3600 : 5600;
  useEffect(() => { pausedRef.current = paused; }, [paused]);
  useEffect(() => {
    if (reduced || total === 0 || finished) return;
    const startedAt = performance.now();
    let pausedAt: number | undefined;
    let pausedTotal = 0;
    setActiveIndex(0);
    setPipelinePhase(0);
    const timer = window.setInterval(() => {
      const now = performance.now();
      if (pausedRef.current) {
        pausedAt ??= now;
        return;
      }
      if (pausedAt !== undefined) {
        pausedTotal += now - pausedAt;
        pausedAt = undefined;
      }
      const elapsed = Math.max(0, now - startedAt - pausedTotal);
      const index = Math.min(total - 1, Math.floor(elapsed / delay));
      const within = elapsed - index * delay;
      const ratio = duration ? within / duration : 1;
      const phase = ratio < 0.3 ? 0 : ratio < 0.52 ? 1 : ratio < 0.78 ? 2 : 3;
      setActiveIndex(index);
      setPipelinePhase(phase);
    }, 160);
    return () => window.clearInterval(timer);
  }, [delay, duration, finished, reduced, total, turn]);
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
          <div className={styles.stage} data-paused={paused} data-done={done}
            data-phase={activePipeline.id}>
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
                    style={{ "--offset": i * delay + "ms", "--duration": duration + "ms" } as CSSProperties}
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
            {!done && <div className={styles.pipelineHud} aria-label="AI 巡检算法流程">
              <div className={styles.pipelineTitle}><span>AI 巡检引擎</span><b>{activePipelineWithEvidence.detail}</b></div>
              <div className={styles.pipelineSteps}>
                {pipeline.map((step, i) => <span key={step.id} data-active={i === visiblePipelinePhase} data-done={i < visiblePipelinePhase}>
                  <i>{i < visiblePipelinePhase ? "✓" : i + 1}</i>{step.label}
                </span>)}
              </div>
              <div className={styles.pipelineFeed}><i />{evidenceReady ? (visiblePipelinePhase === 0 ? `正在吸收第 ${activeIndex + 1} 台设备的现场数据 · ${stageDetail[0]}` : visiblePipelinePhase === 1 ? `正在分析趋势偏差 · ${stageDetail[1]}` : visiblePipelinePhase === 2 ? `正在推演约束与 MPC · ${stageDetail[2]}` : `正在归档巡检线索 · ${stageDetail[3]}`) : `正在吸收第 ${activeIndex + 1} 台设备的现场数据`}</div>
            </div>}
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
