import { useEffect, useMemo, useRef, useState } from "react";
import type { PatrolItem } from "./patrol-matching";
import styles from "./CockpitBigScreenHud.module.css";

type StreamLine = { id: string; text: string; tone: "advice" | "issue" };

const glyphs = (text: string) => {
  const segmenter = typeof Intl.Segmenter === "function" ? new Intl.Segmenter("zh") : null;
  return segmenter ? Array.from(segmenter.segment(text), part => part.segment) : Array.from(text);
};

function useStreamLines(lines: StreamLine[], enabled: boolean, lineKey: string) {
  const [shown, setShown] = useState<Record<string, string>>({});
  const [activeId, setActiveId] = useState<string>();
  const serial = useRef(0);

  useEffect(() => {
    serial.current += 1;
    const token = serial.current;
    let timer: number | undefined;
    if (!enabled || !lines.length) {
      setShown({});
      setActiveId(undefined);
      return () => window.clearTimeout(timer);
    }
    setShown({});
    setActiveId(lines[0]?.id);
    let lineIndex = 0;
    let charIndex = 0;
    const print = () => {
      if (serial.current !== token) return;
      const line = lines[lineIndex];
      if (!line) {
        setActiveId(undefined);
        return;
      }
      const chars = glyphs(line.text);
      const next = chars.slice(0, charIndex + 1).join("");
      setShown(prev => ({ ...prev, [line.id]: next }));
      charIndex += 1;
      if (charIndex < chars.length) {
        timer = window.setTimeout(print, 28);
        return;
      }
      lineIndex += 1;
      charIndex = 0;
      if (lineIndex < lines.length) {
        setActiveId(lines[lineIndex]?.id);
        timer = window.setTimeout(print, 180);
      } else {
        setActiveId(undefined);
      }
    };
    timer = window.setTimeout(print, 80);
    return () => window.clearTimeout(timer);
  }, [enabled, lineKey]);

  return { shown, activeId };
}

export function PatrolStreamSummary({
  items,
  prescriptions,
  loading = false,
}: {
  items: PatrolItem[];
  prescriptions: Record<string, unknown>[];
  loading?: boolean;
}) {
  const lines = useMemo<StreamLine[]>(() => {
    const advice = prescriptions.slice(0, 3).map((rx, index) => {
      const title = String(rx.title || rx.summary || "巡检建议").trim();
      const device = String(rx.deviceName || rx.targetLabel || "目标设备").trim();
      return { id: `advice-${String(rx.id || index)}`, text: `${device} · ${title}`, tone: "advice" as const };
    });
    if (!advice.length) {
      advice.push(...items.filter(item => item.kind === "advice").slice(0, 3).map(item => ({
        id: `advice-${item.id}`,
        text: `${item.name} · ${item.reason}`,
        tone: "advice" as const,
      })));
    }
    const issues = items.filter(item => item.kind === "unknown").slice(0, 3).map(item => ({
      id: `issue-${item.id}`,
      text: `${item.name} · ${item.reason}`,
      tone: "issue" as const,
    }));
    return [...advice, ...issues];
  }, [items, prescriptions]);

  const adviceLines = lines.filter(line => line.tone === "advice");
  const issueLines = lines.filter(line => line.tone === "issue");
  const advice = useStreamLines(adviceLines, !loading, adviceLines.map(line => line.id + line.text).join("\u0001"));
  const issues = useStreamLines(issueLines, !loading, issueLines.map(line => line.id + line.text).join("\u0001"));
  const renderColumn = (title: string, tone: "advice" | "issue", columnLines: StreamLine[], state: ReturnType<typeof useStreamLines>) => (
    <section className={`${styles.patrolStreamColumn} ${tone === "issue" ? styles.patrolStreamIssue : ""}`} aria-label={title}>
      <div className={styles.patrolStreamColumnHead}>
        <span className={styles.patrolStreamDot} aria-hidden="true" />
        <strong>{title}</strong>
        <span className={styles.patrolStreamCount}>{columnLines.length}</span>
      </div>
      <div className={styles.patrolStreamBody} role="log" aria-live="polite">
        {loading ? <span className={styles.patrolStreamPlaceholder}>正在读取项目空间记录…</span> : null}
        {!loading && !columnLines.length ? <span className={styles.patrolStreamPlaceholder}>{tone === "advice" ? "当前没有待确认建议" : "当前没有待核实采集问题"}</span> : null}
        {columnLines.map(line => (
          <p key={line.id} className={state.activeId === line.id ? styles.patrolStreamWriting : undefined}>
            {state.shown[line.id] || ""}
            {state.activeId === line.id ? <i aria-hidden="true">▍</i> : null}
          </p>
        ))}
      </div>
    </section>
  );

  return (
    <section className={styles.patrolStreamCard} data-testid="patrol-stream-summary" aria-label="巡检建议与采集问题流式摘要">
      <header className={styles.patrolStreamHead}>
        <div>
          <span className={styles.patrolStreamKicker}>AI · LIVE STREAM</span>
          <h2>巡检建议与采集问题</h2>
        </div>
        <span className={styles.patrolStreamStatus}><i aria-hidden="true" />{loading ? "读取中" : "流式核对"}</span>
      </header>
      <div className={styles.patrolStreamGrid}>
        {renderColumn("巡检建议", "advice", adviceLines, advice)}
        {renderColumn("采集问题", "issue", issueLines, issues)}
      </div>
    </section>
  );
}
