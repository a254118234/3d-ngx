import { TbSelect, TbTextArea, moveTab } from "@/components/TbFields";
import {
  Fragment,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { EnergyBusinessRole } from "@/auth/adopt-session-from-url";
import {
  type AiHarnessCapabilities,
  type AiHarnessPrescriptionItem,
  type AiHarnessProcessRow,
  type AiHarnessReasoningProcessRow,
  type AiHarnessSceneAction,
  type AiHarnessSessionItem,
  type AiHarnessToolProcessRow,
  type AiHarnessTurnItem,
  type AiHarnessUsage,
  type WorkDetailsMode,
  approveAiHarnessPrescription,
  createAiHarnessSession,
  deleteAiHarnessSession,
  fetchAiHarnessCapabilities,
  fetchAiHarnessSessionDetail,
  fetchAiHarnessSessions,
  rejectAiHarnessPrescription,
  streamAiHarnessTurn,
  triggerAiHarnessBackgroundTurn,
} from "./cockpit-ai-harness-api";
import { fetchSiteDevices, fetchSiteMode } from "./cockpit-api";
import { inventory, siteCapability } from "./OpsEvidence";
import { isCarrierUnit, isTianjiao } from "./plant-inventory";
import { receiptOf } from "./admin-fields";
import { canControlEquipment, canDismissOrVerifyPrescription } from "./cockpit-role";
import { RiskCalendarLink } from "../diagnosis/RiskCalendarLink";
import styles from "./CockpitAiHarnessWorkbench.module.css";

export interface CockpitAiHarnessWorkbenchProps {
  role: EnergyBusinessRole;
  allowEnergyControl: boolean;
  siteId?: string;
  siteName?: string;
  customerId?: string | null;
  sceneId?: string;
  layoutMode?: "stage" | "drawer";
  onCloseDrawer?: () => void;
  onRefreshBadges?: () => void;
  onFocus3dDevice?: (deviceId: string, deviceName?: string) => void;
}

type ToolInspectorTab = "summary" | "payload" | "result" | "schema" | "timing";

const INSPECTOR_TABS: ReadonlyArray<{ key: ToolInspectorTab; label: string }> = [
  { key: "summary", label: "Summary" },
  { key: "payload", label: "Payload" },
  { key: "result", label: "Result" },
  { key: "schema", label: "Schema" },
  { key: "timing", label: "Timing" },
];

const isVitestEnv =
  typeof process !== "undefined" &&
  Boolean((process as unknown as { env?: Record<string, string> }).env?.VITEST);

/** 独立轻量级 100ms 计时叶子组件，避免秒表跳动触发整个会话列表与滚动容器重渲染 */
function LiveStopwatch({ startMs }: { startMs: number }) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 100);
    return () => window.clearInterval(id);
  }, []);
  const sec = Math.max(0.1, (nowMs - startMs) / 1000).toFixed(1);
  return <>{sec}s</>;
}

/**
 * 流式容错行内解析：即使模型自回归吐字中途尚未闭合末尾的 `**` 或 `` ` ``，
 * 也平滑闭合渲染，消除流式吐字过程中裸语法符闪烁。
 */
function normalizeStreamingInline(line: string, isStreamingLine: boolean): string {
  if (!isStreamingLine) return line;
  let normalized = line;
  const boldCount = (normalized.match(/\*\*/g) ?? []).length;
  if (boldCount % 2 === 1) {
    if (normalized.endsWith("**")) {
      normalized = normalized.slice(0, -2);
    } else {
      normalized = `${normalized}**`;
    }
  }
  const tickCount = (normalized.match(/`/g) ?? []).length;
  if (tickCount % 2 === 1) {
    if (normalized.endsWith("`")) {
      normalized = normalized.slice(0, -1);
    } else {
      normalized = `${normalized}\``;
    }
  }
  return normalized;
}

function renderInlineSegments(line: string, isStreamingLine = false): ReactNode[] {
  const safeLine = normalizeStreamingInline(line, isStreamingLine);
  const parts = safeLine.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((seg, idx) => {
    if (seg.startsWith("**") && seg.endsWith("**") && seg.length > 4) {
      return <strong key={idx}>{seg.slice(2, -2)}</strong>;
    }
    if (seg.startsWith("`") && seg.endsWith("`") && seg.length > 2) {
      return (
        <code key={idx} className={styles.inlineCode}>
          {seg.slice(1, -1)}
        </code>
      );
    }
    return <span key={idx}>{seg}</span>;
  });
}

function parseTableCells(rawRow: string): string[] {
  const trimmed = rawRow.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((c) => c.trim());
}

function isTableSeparatorRow(rawRow: string): boolean {
  const trimmed = rawRow.trim();
  return /^\|?[\s:-]+(\|[\s:-]+)+\|?$/.test(trimmed);
}

/**
 * 工业级流式容错 Markdown 渲染器：
 * 支持 #~#### 标题、GFM 表格（含流式未完结表格行）、``` 代码块（绝不使用 <pre> 标签，统一 div.mdCodeFence）、
 * 嵌套无序/有序列表、引用块及流式光标 ▍ 精准跟随。
 */
function renderGroundedMarkdown(markdown: string, showCaret = false): ReactNode {
  const caretNode = (
    <span
      key="caret"
      className={styles.streamingCaret}
      data-testid="harness-answer-caret"
      aria-hidden="true"
    >
      ▍
    </span>
  );

  if (!markdown.trim()) {
    return showCaret ? caretNode : null;
  }

  const lines = markdown.split(/\r?\n/);
  let lastContentIdx = -1;
  for (let idx = lines.length - 1; idx >= 0; idx--) {
    const t = (lines[idx] ?? "").trim();
    if (t.length > 0 && !/^-{3,}$/.test(t)) {
      lastContentIdx = idx;
      break;
    }
  }

  const nodes: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i] ?? "";
    const trimmed = raw.trim();

    if (!trimmed || /^-{3,}$/.test(trimmed)) {
      i++;
      continue;
    }

    // 1) Fenced code block (rendered with div.mdCodeFence, zero <pre> tags)
    if (trimmed.startsWith("```")) {
      const codeLines: string[] = [];
      i++;
      let closed = false;
      while (i < lines.length) {
        const cl = lines[i] ?? "";
        if (cl.trim().startsWith("```")) {
          closed = true;
          i++;
          break;
        }
        codeLines.push(cl);
        i++;
      }
      const isLastBlock = showCaret && (!closed || i - 1 >= lastContentIdx);
      nodes.push(
        <div key={`code-${i}`} className={styles.mdCodeFence}>
          <span>{codeLines.join("\n")}</span>
          {isLastBlock ? caretNode : null}
        </div>,
      );
      continue;
    }

    // 2) GFM Markdown Table (supports live streaming table rows)
    if (trimmed.startsWith("|") && trimmed.includes("|", 1)) {
      const tableStart = i;
      const rawTableLines: Array<{ line: string; idx: number }> = [];
      while (i < lines.length) {
        const tl = (lines[i] ?? "").trim();
        if (!tl.startsWith("|")) break;
        rawTableLines.push({ line: tl, idx: i });
        i++;
      }
      const dataLines = rawTableLines.filter((r) => !isTableSeparatorRow(r.line));
      if (dataLines.length > 0) {
        const headerCells = parseTableCells(dataLines[0]!.line);
        const bodyRows = dataLines.slice(1);
        const tableContainsLast =
          showCaret &&
          rawTableLines[rawTableLines.length - 1]!.idx >= lastContentIdx;
        nodes.push(
          <div key={`tbl-${tableStart}`} className={styles.mdTableWrap}>
            <table className={styles.mdTable}>
              <thead>
                <tr>
                  {headerCells.map((hc, cIdx) => (
                    <th key={cIdx}>
                      {renderInlineSegments(hc, tableContainsLast && bodyRows.length === 0)}
                      {tableContainsLast &&
                      bodyRows.length === 0 &&
                      cIdx === headerCells.length - 1
                        ? caretNode
                        : null}
                    </th>
                  ))}
                </tr>
              </thead>
              {bodyRows.length > 0 ? (
                <tbody>
                  {bodyRows.map((br, rIdx) => {
                    const cells = parseTableCells(br.line);
                    const isFinalRow = tableContainsLast && rIdx === bodyRows.length - 1;
                    return (
                      <tr key={rIdx}>
                        {headerCells.map((_, cIdx) => {
                          const cellText = cells[cIdx] ?? "";
                          const isFinalCell =
                            isFinalRow && cIdx === Math.min(headerCells.length, Math.max(1, cells.length)) - 1;
                          return (
                            <td key={cIdx}>
                              {renderInlineSegments(cellText, isFinalCell)}
                              {isFinalCell ? caretNode : null}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              ) : null}
            </table>
          </div>,
        );
        continue;
      }
    }

    const isLast = showCaret && i === lastContentIdx;
    const caretEl = isLast ? caretNode : null;

    if (trimmed.startsWith("#### ")) {
      nodes.push(
        <h4 key={i} className={styles.mdH4}>
          {renderInlineSegments(trimmed.slice(5), isLast)}
          {caretEl}
        </h4>,
      );
    } else if (trimmed.startsWith("### ")) {
      nodes.push(
        <h3 key={i} className={styles.mdH3}>
          {renderInlineSegments(trimmed.slice(4), isLast)}
          {caretEl}
        </h3>,
      );
    } else if (trimmed.startsWith("## ")) {
      nodes.push(
        <h3 key={i} className={styles.mdH3}>
          {renderInlineSegments(trimmed.slice(3), isLast)}
          {caretEl}
        </h3>,
      );
    } else if (trimmed.startsWith("# ")) {
      nodes.push(
        <h3 key={i} className={styles.mdH3}>
          {renderInlineSegments(trimmed.slice(2), isLast)}
          {caretEl}
        </h3>,
      );
    } else if (trimmed.startsWith("> ")) {
      nodes.push(
        <div key={i} className={styles.mdQuote}>
          {renderInlineSegments(trimmed.slice(2), isLast)}
          {caretEl}
        </div>,
      );
    } else if (/^\s{2,}([-*]|\d+\.)\s+/.test(raw)) {
      nodes.push(
        <div key={i} className={styles.mdSubListItem}>
          {renderInlineSegments(trimmed, isLast)}
          {caretEl}
        </div>,
      );
    } else if (/^(\d+[.)]|[-*])\s+/.test(trimmed)) {
      nodes.push(
        <div key={i} className={styles.mdListItem}>
          {renderInlineSegments(trimmed, isLast)}
          {caretEl}
        </div>,
      );
    } else {
      nodes.push(
        <p key={i} className={styles.mdPara}>
          {renderInlineSegments(trimmed, isLast)}
          {caretEl}
        </p>,
      );
    }
    i++;
  }

  return nodes;
}

function formatTriggerBadge(src: string): string {
  switch (src) {
    case "CRON_PATROL":
      return "⚡ 定时自动化巡检触发 (CRON_PATROL)";
    case "FORECAST_ADVISORY":
      return "📈 分时负荷预测调控触发 (FORECAST_ADVISORY)";
    case "ALARM_DIAGNOSIS":
      return "🚨 异常告警联动归因触发 (ALARM_DIAGNOSIS)";
    default:
      return src;
  }
}

function formatJsonBlock(obj: unknown): string {
  if (obj === undefined || obj === null) return "{}";
  try {
    return JSON.stringify(obj, null, 2);
  } catch {
    return String(obj);
  }
}

export function CockpitAiHarnessWorkbench({
  role,
  allowEnergyControl,
  siteId,
  siteName,
  customerId,
  sceneId,
  layoutMode = "stage",
  onCloseDrawer,
  onRefreshBadges,
  onFocus3dDevice,
}: CockpitAiHarnessWorkbenchProps) {
  const [capabilities, setCapabilities] = useState<AiHarnessCapabilities | null>(null);
  const [selectedModelId, setSelectedModelId] = useState<string>("");
  const [thinkingEnabled, setThinkingEnabled] = useState<boolean>(true);
  const [workMode, setWorkMode] = useState<WorkDetailsMode>("verbose");

  const [resolvedSiteName, setResolvedSiteName] = useState<string>(siteName || "当前项目空间");
  const [sessions, setSessions] = useState<AiHarnessSessionItem[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>("");
  const [turns, setTurns] = useState<AiHarnessTurnItem[]>([]);
  const [railOpenInDrawer, setRailOpenInDrawer] = useState<boolean>(false);

  const [expandedCompactTurns, setExpandedCompactTurns] = useState<Record<string, boolean>>({});
  const [collapsedVerboseRows, setCollapsedVerboseRows] = useState<Record<string, boolean>>({});
  const [expandedToolRows, setExpandedToolRows] = useState<Record<string, boolean>>({});
  const [toolTabMap, setToolTabMap] = useState<Record<string, ToolInspectorTab>>({});
  const [expandedContextRows, setExpandedContextRows] = useState<Record<string, boolean>>({});

  const [inputText, setInputText] = useState<string>("");
  const [streaming, setStreaming] = useState<boolean>(false);
  const [showScrollFollowBtn, setShowScrollFollowBtn] = useState<boolean>(false);
  const [busyAction, setBusyAction] = useState<boolean>(false);
  const [bannerText, setBannerText] = useState<string>("");

  const abortRef = useRef<AbortController | null>(null);
  const streamPaneRef = useRef<HTMLDivElement | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  // 智能吸底自动跟随状态：默认自动跟随最新思考与自回归正文；用户主动向上滚轮浏览时自动暂停抢滚动条
  const autoFollowRef = useRef<boolean>(true);
  const programmaticScrollGuardRef = useRef<number>(0);

  const readOnly = role === "viewer";
  const canCtrl = canControlEquipment(role, allowEnergyControl);
  const canReject = canDismissOrVerifyPrescription(role);
  const scopeGeneration = useRef(0);
  useEffect(() => () => {
    scopeGeneration.current++;
    abortRef.current?.abort();
  }, [siteId, customerId, sceneId, role, allowEnergyControl]);

  useEffect(() => {
    if (siteName) setResolvedSiteName(siteName);
  }, [siteName]);

  const scrollStreamToBottom = useCallback(() => {
    const el = streamPaneRef.current;
    if (!el) {
      scrollEndRef.current?.scrollIntoView?.({ block: "end" });
      return;
    }
    programmaticScrollGuardRef.current = Date.now() + 80;
    el.scrollTop = el.scrollHeight;
  }, []);

  const handleStreamWheel = useCallback((ev: React.WheelEvent<HTMLDivElement>) => {
    if (ev.deltaY < -3) {
      autoFollowRef.current = false;
      setShowScrollFollowBtn(true);
    }
  }, []);

  const handleStreamScroll = useCallback(() => {
    if (Date.now() < programmaticScrollGuardRef.current) return;
    const el = streamPaneRef.current;
    if (!el) return;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (distFromBottom <= 44) {
      if (!autoFollowRef.current) {
        autoFollowRef.current = true;
      }
      setShowScrollFollowBtn(false);
    } else if (distFromBottom > 72) {
      autoFollowRef.current = false;
      setShowScrollFollowBtn(true);
    }
  }, []);

  const handleResumeAutoFollow = useCallback(() => {
    autoFollowRef.current = true;
    setShowScrollFollowBtn(false);
    scrollStreamToBottom();
  }, [scrollStreamToBottom]);

  const loadCapabilities = useCallback(async () => {
    const res = await fetchAiHarnessCapabilities();
    if (res.ok && res.data) {
      setCapabilities(res.data);
      const defId = res.data.defaultModelId || res.data.models?.[0]?.id || "";
      setSelectedModelId((prev) => prev || defId);
    }
  }, []);

  const loadSessionTurns = useCallback(async (sessId: string) => {
    if (!sessId) return;
    const res = await fetchAiHarnessSessionDetail(sessId);
    if (res.ok && res.data) {
      autoFollowRef.current = true;
      setShowScrollFollowBtn(false);
      setTurns(Array.isArray(res.data.turns) ? res.data.turns : []);
    }
  }, []);

  /** 仅刷新左侧会话列表元数据（不重置右侧当前 turns，防止流式结束瞬间重挂载导致滚动条跳变） */
  const refreshSessionListMetaOnly = useCallback(async () => {
    const res = await fetchAiHarnessSessions(siteId, customerId);
    if (res.ok && res.data) {
      if (res.data.siteName) setResolvedSiteName(res.data.siteName);
      const list = Array.isArray(res.data.sessions) ? res.data.sessions : [];
      setSessions(list);
    }
  }, [siteId, customerId]);

  const loadSessions = useCallback(
    async (preferLiveFeed = false) => {
      const res = await fetchAiHarnessSessions(siteId, customerId);
      if (!res.ok || !res.data || !Array.isArray(res.data.sessions) ||
          (siteId && res.data.siteId && res.data.siteId !== siteId)) {
        setSessions([]);
        setTurns([]);
        setActiveSessionId("");
        setBannerText("未能读取当前项目空间的 AI 会话，请核对站点和服务状态。");
        return;
      }
      if (res.ok && res.data) {
        if (res.data.siteName) setResolvedSiteName(res.data.siteName);
        const list = Array.isArray(res.data.sessions) ? res.data.sessions : [];
        setSessions(list);
        if (list.length > 0) {
          const liveFeed = list.find((s) => s.channel === "LIVE_FEED" || s.pinned);
          const nextId = preferLiveFeed && liveFeed ? liveFeed.id : list[0]!.id;
          setActiveSessionId((prev) => {
            const keep = !preferLiveFeed && prev && list.some((s) => s.id === prev) ? prev : nextId;
            void loadSessionTurns(keep);
            return keep;
          });
        } else {
          setActiveSessionId("");
          setTurns([]);
        }
      }
    },
    [siteId, customerId, loadSessionTurns],
  );

  useEffect(() => {
    void loadCapabilities();
  }, [loadCapabilities]);

  useEffect(() => {
    void loadSessions(false);
  }, [loadSessions]);

  // 跟踪最新一轮思维链字数、工具行数、处方数与正文字数变化，在 DOM 提交后同步平滑吸底跟随
  const lastTurnProgressKey = useMemo(() => {
    const last = turns[turns.length - 1];
    if (!last) return "0";
    const cotLen = last.processRows.reduce(
      (sum, r) => sum + (r.kind === "reasoning" ? r.text.length : 12),
      0,
    );
    return `${turns.length}:${cotLen}:${last.assistantMarkdown.length}:${last.prescriptions.length}:${last.sceneActions.length}:${last.status}`;
  }, [turns]);

  useLayoutEffect(() => {
    if (!autoFollowRef.current) return;
    scrollStreamToBottom();
  }, [lastTurnProgressKey, scrollStreamToBottom]);

  const handleSelectSession = async (sessId: string) => {
    setActiveSessionId(sessId);
    setRailOpenInDrawer(false);
    await loadSessionTurns(sessId);
  };

  const handleCreateNewSession = async () => {
    if (readOnly || busyAction || streaming) return;
    setBusyAction(true);
    const res = await createAiHarnessSession({ siteId, customerId });
    setBusyAction(false);
    if (res.ok && res.data) {
      setSessions((prev) => {
        const pinned = prev.filter((s) => s.pinned);
        const others = prev.filter((s) => !s.pinned && s.id !== res.data!.id);
        return [...pinned, res.data!, ...others];
      });
      setActiveSessionId(res.data.id);
      setTurns([]);
      setRailOpenInDrawer(false);
    }
  };

  const handleDeleteSession = async (sess: AiHarnessSessionItem) => {
    if (readOnly || busyAction || streaming) return;
    setBusyAction(true);
    const res = await deleteAiHarnessSession(sess.id);
    setBusyAction(false);
    if (res.ok) {
      if (sess.pinned) {
        if (activeSessionId === sess.id) setTurns([]);
      } else {
        await loadSessions(false);
      }
    }
  };

  const handleSendMessage = async (overridePrompt?: string) => {
    const prompt = (overridePrompt ?? inputText).trim();
    if (readOnly || !prompt || streaming || busyAction) return;

    let targetSessionId = activeSessionId;
    if (!targetSessionId) {
      const created = await createAiHarnessSession({ siteId, customerId });
      if (!created.ok || !created.data) {
        setBannerText(created.error || "创建诊断会话失败");
        return;
      }
      targetSessionId = created.data.id;
      setActiveSessionId(targetSessionId);
      setSessions((prev) => [created.data!, ...prev]);
    }

    if (!overridePrompt) setInputText("");
    setBannerText("");
    autoFollowRef.current = true;
    setShowScrollFollowBtn(false);
    setStreaming(true);
    const startTs = Date.now();

    const tempTurnId = `turn-live-${startTs}`;
    const liveTurn: AiHarnessTurnItem = {
      id: tempTurnId,
      turnSeq: turns.length + 1,
      triggerSource: "USER_CHAT",
      userPrompt: prompt,
      aiModelId: selectedModelId || undefined,
      modelName:
        capabilities?.models.find((m) => m.id === selectedModelId)?.modelId ||
        (thinkingEnabled ? "deepseek-reasoner" : "deepseek-chat"),
      thinkingEnabled,
      status: "STREAMING",
      streamPhase: thinkingEnabled ? "thinking" : "answering",
      processRows: [],
      assistantMarkdown: "",
      sceneActions: [],
      prescriptions: [],
      createdTime: startTs,
    };
    setTurns((prev) => [...prev, liveTurn]);

    const ctrl = new AbortController();
    abortRef.current = ctrl;

    const patchActiveTurn = (updater: (cur: AiHarnessTurnItem) => AiHarnessTurnItem) => {
      setTurns((prev) =>
        prev.map((t, idx) => (idx === prev.length - 1 ? updater(t) : t)),
      );
    };

    // 60fps requestAnimationFrame 增量合并缓冲器：高频 token 零丢失、零 DOM 抖动
    const pendingReasoningMap = new Map<
      string,
      { stepIndex: number; delta: string; elapsedMs: number }
    >();
    let pendingAnswerDelta = "";
    let rafHandle: number | null = null;

    const flushPendingDeltas = () => {
      if (rafHandle !== null && typeof window !== "undefined" && window.cancelAnimationFrame) {
        window.cancelAnimationFrame(rafHandle);
        rafHandle = null;
      }
      if (pendingReasoningMap.size === 0 && !pendingAnswerDelta) return;

      const rEntries = Array.from(pendingReasoningMap.entries());
      pendingReasoningMap.clear();
      const aDelta = pendingAnswerDelta;
      pendingAnswerDelta = "";

      patchActiveTurn((cur) => {
        let nextRows = cur.processRows;
        let nextPhase = cur.streamPhase;

        if (rEntries.length > 0) {
          nextRows = [...nextRows];
          for (const [rowId, item] of rEntries) {
            const existIdx = nextRows.findIndex(
              (r) => r.kind === "reasoning" && r.id === rowId,
            );
            if (existIdx >= 0) {
              const existing = nextRows[existIdx] as AiHarnessReasoningProcessRow;
              const nextText = existing.text + item.delta;
              nextRows[existIdx] = {
                ...existing,
                text: nextText,
                durationMs: item.elapsedMs,
                charCount: nextText.length,
                streaming: true,
              };
            } else {
              nextRows.push({
                id: rowId,
                kind: "reasoning",
                stepIndex: item.stepIndex,
                text: item.delta,
                durationMs: item.elapsedMs,
                charCount: item.delta.length,
                streaming: true,
              });
            }
          }
          nextPhase = "thinking";
        }

        let nextMd = cur.assistantMarkdown;
        if (aDelta) {
          nextMd += aDelta;
          nextPhase = "answering";
        }

        return {
          ...cur,
          streamPhase: nextPhase,
          processRows: nextRows,
          assistantMarkdown: nextMd,
        };
      });
    };

    const scheduleDeltaFlush = () => {
      if (isVitestEnv || typeof window === "undefined" || !window.requestAnimationFrame) {
        flushPendingDeltas();
        return;
      }
      if (rafHandle !== null) return;
      rafHandle = window.requestAnimationFrame(() => {
        rafHandle = null;
        flushPendingDeltas();
      });
    };

    try {
      await streamAiHarnessTurn(
        targetSessionId,
        {
          message: prompt,
          aiModelId: selectedModelId || undefined,
          thinkingEnabled,
          siteId,
          customerId,
          sceneId,
          triggerSource: "USER_CHAT",
        },
        {
          signal: ctrl.signal,
          onEvent: (evt, data) => {
            if (evt === "reasoning.delta") {
              const rowId = String(data.rowId || "think-1");
              const delta = String(data.delta || "");
              const stepIdx = Number(data.stepIndex || 1);
              const elapsed = Number(data.elapsedMs || 0);
              const prev = pendingReasoningMap.get(rowId);
              if (prev) {
                prev.delta += delta;
                prev.elapsedMs = elapsed;
              } else {
                pendingReasoningMap.set(rowId, {
                  stepIndex: stepIdx,
                  delta,
                  elapsedMs: elapsed,
                });
              }
              scheduleDeltaFlush();
              return;
            }

            if (evt === "assistant.delta") {
              pendingAnswerDelta += String(data.delta || "");
              scheduleDeltaFlush();
              return;
            }

            // 任何结构状态跃迁前先同步冲刷缓冲中的增量 token，保证时序严丝合缝
            flushPendingDeltas();

            if (evt === "turn.started") {
              patchActiveTurn((cur) => ({
                ...cur,
                id: String(data.turnId || cur.id),
                turnSeq: Number(data.turnSeq || cur.turnSeq),
                modelName: String(data.modelName || cur.modelName),
              }));
            } else if (evt === "context.injected") {
              const ctxRow: AiHarnessProcessRow = {
                id: String(data.id || `ctx-${Date.now()}`),
                kind: "context",
                title: String(data.title || "项目空间上下文已挂载"),
                snapshot: (data.snapshot as Record<string, unknown>) || {},
                timestamp: Number(data.timestamp || Date.now()),
              };
              patchActiveTurn((cur) => ({
                ...cur,
                contextSnapshot: ctxRow.snapshot,
                processRows: [...cur.processRows.filter((r) => r.id !== ctxRow.id), ctxRow],
              }));
            } else if (evt === "reasoning.done") {
              const rowId = String(data.id || "");
              patchActiveTurn((cur) => {
                const hasIt = cur.processRows.some((r) => r.id === rowId);
                const doneRow: AiHarnessReasoningProcessRow = {
                  id: rowId,
                  kind: "reasoning",
                  stepIndex: Number(data.stepIndex || 1),
                  text: String(data.text || ""),
                  durationMs: Number(data.durationMs || 0),
                  charCount: Number(data.charCount || String(data.text || "").length),
                  streaming: false,
                };
                return {
                  ...cur,
                  processRows: hasIt
                    ? cur.processRows.map((r) => (r.id === rowId ? doneRow : r))
                    : [...cur.processRows, doneRow],
                };
              });
            } else if (evt === "tool.requested") {
              const rowId = String(data.rowId || `tool-${data.callId}`);
              const reqRow: AiHarnessToolProcessRow = {
                id: rowId,
                kind: "tool",
                callId: String(data.callId || ""),
                pluginId: String(data.pluginId || ""),
                pluginName: String(data.pluginName || "业务技能"),
                toolName: String(data.toolName || ""),
                toolTitle: String(data.toolTitle || data.toolName || ""),
                status: "RUNNING",
                summary: "正在并发读取现场实测遥测...",
                payload: (data.payload as Record<string, unknown>) || {},
                schema: (data.schema as Record<string, unknown>) || {},
                startedAt: Number(data.startedAt || Date.now()),
              };
              patchActiveTurn((cur) => ({
                ...cur,
                streamPhase: "tooling",
                processRows: [...cur.processRows.filter((r) => r.id !== rowId), reqRow],
              }));
            } else if (evt === "tool.completed") {
              const rowId = String(data.id || `tool-${data.callId}`);
              const doneTool: AiHarnessToolProcessRow = {
                id: rowId,
                kind: "tool",
                callId: String(data.callId || ""),
                pluginId: String(data.pluginId || ""),
                pluginName: String(data.pluginName || "业务技能"),
                toolName: String(data.toolName || ""),
                toolTitle: String(data.toolTitle || data.toolName || ""),
                status: String(data.status || "SUCCESS"),
                summary: String(data.summary || "执行完成"),
                payload: (data.payload as Record<string, unknown>) || {},
                result: (data.result as Record<string, unknown>) || {},
                schema: (data.schema as Record<string, unknown>) || {},
                startedAt: Number(data.startedAt || Date.now()),
                durationMs: Number(data.durationMs || 1),
              };
              patchActiveTurn((cur) => {
                const nextRows = cur.processRows.some((r) => r.id === rowId)
                  ? cur.processRows.map((r) => (r.id === rowId ? doneTool : r))
                  : [...cur.processRows, doneTool];
                const anyStillRunning = nextRows.some(
                  (r) => r.kind === "tool" && r.status === "RUNNING",
                );
                return {
                  ...cur,
                  streamPhase: anyStillRunning
                    ? "tooling"
                    : thinkingEnabled
                      ? "thinking"
                      : "answering",
                  processRows: nextRows,
                };
              });
            } else if (evt === "scene.action") {
              const act = data as unknown as AiHarnessSceneAction;
              if (act?.deviceId) {
                patchActiveTurn((cur) => ({
                  ...cur,
                  sceneActions: cur.sceneActions.some((a) => a.deviceId === act.deviceId)
                    ? cur.sceneActions
                    : [...cur.sceneActions, act],
                }));
              }
            } else if (evt === "prescription.created") {
              const presc = data as unknown as AiHarnessPrescriptionItem;
              patchActiveTurn((cur) => ({
                ...cur,
                prescriptions: [
                  ...cur.prescriptions.filter((p) => p.id !== presc.id),
                  presc,
                ],
              }));
            } else if (evt === "turn.completed") {
              patchActiveTurn((cur) => ({
                ...cur,
                id: String(data.turnId || cur.id),
                status: "COMPLETED",
                streamPhase: "done",
                assistantMarkdown: String(data.assistantMarkdown || cur.assistantMarkdown),
                processRows: Array.isArray(data.processRows)
                  ? (data.processRows as AiHarnessProcessRow[])
                  : cur.processRows,
                sceneActions: Array.isArray(data.sceneActions)
                  ? (data.sceneActions as AiHarnessSceneAction[])
                  : cur.sceneActions,
                prescriptions: Array.isArray(data.prescriptions)
                  ? (data.prescriptions as AiHarnessPrescriptionItem[])
                  : cur.prescriptions,
                usage: (data.usage as AiHarnessUsage) || cur.usage,
                completedTime: Date.now(),
              }));
              onRefreshBadges?.();
            } else if (evt === "turn.error") {
              setBannerText(String(data.message || "推演中断"));
              patchActiveTurn((cur) => ({ ...cur, status: "ERROR", streamPhase: "done" }));
            }
          },
        },
      );
    } catch (err) {
      flushPendingDeltas();
      if ((err as Error)?.name !== "AbortError") {
        setBannerText(err instanceof Error ? err.message : "流式推演连接失败");
      }
    } finally {
      flushPendingDeltas();
      setStreaming(false);
      abortRef.current = null;
      void refreshSessionListMetaOnly();
    }
  };

  const handleRunNonHumanTrigger = async (
    triggerSource: "CRON_PATROL" | "FORECAST_ADVISORY",
  ) => {
    if (readOnly || busyAction || streaming) return;
    setBusyAction(true);
    setBannerText("");
    autoFollowRef.current = true;
    setShowScrollFollowBtn(false);
    const res = await triggerAiHarnessBackgroundTurn({
      siteId,
      customerId,
      triggerSource,
      aiModelId: selectedModelId || undefined,
    });
    setBusyAction(false);
    if (res.ok && res.data) {
      await loadSessions(true);
      if (res.data.sessionId) {
        setActiveSessionId(res.data.sessionId);
        await loadSessionTurns(res.data.sessionId);
      }
      onRefreshBadges?.();
    } else {
      setBannerText(res.error || "触发后台智能巡检/调控预演失败");
    }
  };

  const handlePrescriptionDecision = async (
    presc: AiHarnessPrescriptionItem,
    decision: "approve" | "reject",
  ) => {
    if (!siteId || readOnly || busyAction || streaming || presc.status !== "PENDING_APPROVAL" ||
        (decision === "approve" ? !canCtrl || !presc.guardrailPassed : !canReject)) return;
    if (decision === "approve" && !window.confirm("确认提交受控调节？\n" + resolvedSiteName + " · " +
        presc.deviceName + " · " + presc.paramLabel + " → " + presc.targetValue + presc.unit +
        "\n提交后请核对指令回执与设备工况。")) return;
    setBusyAction(true);
    setBannerText("");
    const generation = scopeGeneration.current;
    if (decision === "approve") {
      const [siteMode, devices] = await Promise.all([
        fetchSiteMode(siteId || ""), fetchSiteDevices(siteId, customerId),
      ]);
      if (generation !== scopeGeneration.current) return;
      const list = inventory(siteId || "", devices);
      if (!siteId || !siteMode.ok || !siteCapability(siteMode.data, siteId).send ||
          !list?.complete || list.byId.get(presc.deviceId)?.siteId !== siteId ||
          (isTianjiao(siteId) && !isCarrierUnit(presc.deviceId))) {
        setBusyAction(false);
        setBannerText("当前模式或设备归属未通过复核，未提交调节。请查看运行监控。");
        return;
      }
    }
    const res =
      decision === "approve"
        ? await approveAiHarnessPrescription(presc.id, sceneId)
        : await rejectAiHarnessPrescription(presc.id);
    if (generation !== scopeGeneration.current) return;
    setBusyAction(false);
    if (res.ok && res.data && res.data.id === presc.id && res.data.deviceId === presc.deviceId &&
        res.data.status === (decision === "approve" ? "APPROVED_EXECUTED" : "REJECTED")) {
      const updated = res.data;
      setTurns((prev) =>
        prev.map((t) => ({
          ...t,
          prescriptions: t.prescriptions.map((p) => (p.id === updated.id ? updated : p)),
        })),
      );
      setBannerText(
        decision === "approve"
          ? "审批已记录 · " + presc.deviceName + " · " + receiptOf(updated.executionReceipt || {}).label +
            "，请在日志核对指令和设备回读。"
          : "已驳回调控处方 · " + presc.deviceName,
      );
      onRefreshBadges?.();
    } else {
      setBannerText(res.error || "处方操作未通过护栏或权限校验");
    }
  };

  const quickPrompts = useMemo(() => {
    const label = resolvedSiteName || "当前项目空间";
    return [
      `诊断${label}主机群各台模块机的实时负载率、供回水温差与本征 COP`,
      `为什么${label}主机群 COP 高于全站综合 SCOP？请拆解水泵与输配能耗占比`,
      `结合当前分时电价、需量红线与影子节电账本，生成一套五道护栏干跑调控处方`,
      `核查${label}下属各楼栋用能分布与六阶巡检数据健康度`,
    ];
  }, [resolvedSiteName]);

  const showSessionRail = layoutMode === "stage" || railOpenInDrawer;

  return (
    <div
      className={`${styles.workbenchRoot} ${
        layoutMode === "drawer" ? styles.workbenchDrawer : ""
      }`}
      data-testid="ai-harness-verbose-workbench"
    >
      <div className={styles.topToolbar}>
        <div className={styles.toolbarGroup}>
          {layoutMode === "drawer" ? (
            <button
              type="button"
              className={styles.pillToggle}
              onClick={() => setRailOpenInDrawer((v) => !v)}
              title="展开或收起会话与主频道列表"
            >
              ☰ 会话 ({sessions.length})
            </button>
          ) : null}

          <span className={styles.brandChip}>
            <span className={styles.brandDot} />
            <span>DeepSeek Energy Harness</span>
          </span>

          <TbSelect
            aria-label="选择 ThingsBoard AI 模型"
            data-testid="harness-model-select"
            className={styles.modelSelect}
            value={selectedModelId}
            onChange={(e) => setSelectedModelId(e.target.value)}
          >
            {capabilities && capabilities.models.length > 0 ? (
              capabilities.models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.modelId})
                </option>
              ))
            ) : (
              <option value="">deepseek-reasoner (TB 实测算子机理引擎)</option>
            )}
          </TbSelect>

          <button
            type="button"
            data-testid="harness-thinking-toggle"
            className={`${styles.pillToggle} ${thinkingEnabled ? styles.pillToggleOn : ""}`}
            onClick={() => setThinkingEnabled((v) => !v)}
            title="开启或关闭 DeepSeek Thinking 思维链逐字自回归流式输出"
          >
            <span>🧠 深度思考 CoT</span>
            <span>{thinkingEnabled ? "ON" : "OFF"}</span>
          </button>

          <div className={styles.modeSegment} role="group" aria-label="Work-details 轨迹细节模式">
            <button
              type="button"
              data-testid="harness-mode-verbose"
              className={`${styles.modeBtn} ${workMode === "verbose" ? styles.modeBtnActive : ""}`}
              onClick={() => setWorkMode("verbose")}
            >
              Verbose 详尽轨迹
            </button>
            <button
              type="button"
              data-testid="harness-mode-compact"
              className={`${styles.modeBtn} ${workMode === "compact" ? styles.modeBtnActive : ""}`}
              onClick={() => setWorkMode("compact")}
            >
              Compact 紧凑
            </button>
          </div>
        </div>

        <div className={styles.toolbarGroup}>
          {!readOnly && (
            <button
              type="button"
              data-testid="harness-trigger-patrol"
              className={styles.triggerBtn}
              disabled={busyAction || streaming}
              onClick={() => void handleRunNonHumanTrigger("CRON_PATROL")}
              title="模拟定时自动化巡检触发一轮完整归因并写入项目空间主频道"
            >
              ⚡ 触发巡检归因
            </button>
          )}
          {!readOnly && (
            <button
              type="button"
              data-testid="harness-trigger-forecast"
              className={styles.triggerBtn}
              disabled={busyAction || streaming}
              onClick={() => void handleRunNonHumanTrigger("FORECAST_ADVISORY")}
              title="结合分时电价与未来气象负荷生成受控调控建议处方"
            >
              📈 分时调控建议
            </button>
          )}
          {role === "tenant" ? (
            <a
              href="/settings/ai-models"
              target="_blank"
              rel="noreferrer"
              className={styles.pillToggle}
              style={{ textDecoration: "none" }}
              title="前往 ThingsBoard AI 模型配置中心管理 DeepSeek API Key"
            >
              ⚙ TB模型配置 ↗
            </a>
          ) : null}
          {layoutMode === "drawer" && onCloseDrawer ? (
            <button
              type="button"
              data-testid="harness-drawer-close"
              className={styles.pillToggle}
              onClick={onCloseDrawer}
            >
              ✕ 收起
            </button>
          ) : null}
        </div>
      </div>

      {bannerText ? (
        <div
          style={{
            flexShrink: 0,
            padding: "6px 14px",
            background: "rgba(14, 64, 136, 0.72)",
            borderBottom: "1px solid rgba(96, 184, 255, 0.28)",
            fontSize: 12,
            color: "#e0f2fe",
          }}
        >
          {bannerText}
        </div>
      ) : null}

      <div className={styles.mainSplit}>
        {showSessionRail ? (
          <aside className={styles.sessionRail} data-testid="harness-session-rail">
            <div className={styles.railHead}>
              {!readOnly && (
                <button
                  type="button"
                  data-testid="harness-new-session-btn"
                  className={styles.newChatBtn}
                  disabled={busyAction || streaming}
                  onClick={() => void handleCreateNewSession()}
                >
                  + 新建项目空间诊断会话
                </button>
              )}
              {capabilities && capabilities.plugins.length > 0 ? (
                <div className={styles.pluginBadgeWrap}>
                  {capabilities.plugins.map((p) => (
                    <span key={p.pluginId} className={styles.pluginMiniTag} title={p.pluginId}>
                      🔌 {p.displayName}
                    </span>
                  ))}
                </div>
              ) : null}
            </div>

            <div className={styles.sessionList}>
              {sessions.map((s) => {
                const active = s.id === activeSessionId;
                const isLiveFeed = s.channel === "LIVE_FEED" || s.pinned;
                return (
                  <div
                    key={s.id}
                    data-testid={isLiveFeed ? "harness-live-feed-session" : "harness-chat-session"}
                    className={`${styles.sessionItem} ${active ? styles.sessionItemActive : ""}`}
                  >
                    <button type="button" className={styles.sessionAction} aria-pressed={active}
                      onClick={() => void handleSelectSession(s.id)}>
                      <span className={styles.sessionItemTitle}>
                        {isLiveFeed ? "⚡ " : "💬 "}
                        {s.title}
                      </span>
                      <span className={styles.sessionItemSub}>
                        {isLiveFeed ? "常驻巡检与调控主频道" : "交互诊断会话"}
                      </span>
                    </button>
                    {!readOnly && (
                      <button
                        type="button"
                        className={styles.delSessBtn}
                        aria-label={isLiveFeed ? "清空主频道历史轮次" : "删除该会话"}
                        disabled={busyAction || streaming}
                        title={isLiveFeed ? "清空主频道历史轮次" : "删除该会话"}
                        onClick={(ev) => {
                          ev.stopPropagation();
                          void handleDeleteSession(s);
                        }}
                      >
                        ✕
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </aside>
        ) : null}

        <section className={styles.chatPane}>
          <div
            ref={streamPaneRef}
            className={styles.streamScroll}
            data-testid="harness-turn-stream"
            onWheel={handleStreamWheel}
            onScroll={handleStreamScroll}
          >
            {turns.length === 0 ? (
              <div className={styles.emptyHero}>
                <div className={styles.emptyTitle}>
                  {resolvedSiteName} · 可插拔能源 AI 诊断与智能调控工作台
                </div>
                <div className={styles.emptySub}>
                  已挂载四大通用业务技能总线（拓扑遥测 / 六阶巡检与影子账本 / 气象负荷与分时账单 / 五道护栏受控调控处方）。
                  开启 <strong>深度思考 CoT</strong> 与 <strong>Verbose</strong> 模式后，单一主会话流实时逐字展示并自动吸底跟随 DeepSeek 自回归深度思考思维链（<code>reasoning_content</code>）、并发实测算子五页签检查器与逐字流式诊断结论。
                </div>
                {!readOnly && (
                  <div className={styles.quickChipRow}>
                    {quickPrompts.map((qp, idx) => (
                      <button
                        key={idx}
                        type="button"
                        data-testid={`harness-quick-prompt-${idx}`}
                        className={styles.quickChip}
                        disabled={busyAction || streaming}
                        onClick={() => void handleSendMessage(qp)}
                      >
                        {qp}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              turns.map((turn) => {
                const isHuman = turn.triggerSource === "USER_CHAT";
                const isStreamingTurn = turn.status === "STREAMING";
                const showProcessRows =
                  workMode === "verbose" ||
                  isStreamingTurn ||
                  Boolean(expandedCompactTurns[turn.id]);

                const reasoningCount = turn.processRows.filter((r) => r.kind === "reasoning").length;
                const toolCount = turn.processRows.filter((r) => r.kind === "tool").length;

                return (
                  <article
                    key={turn.id}
                    className={styles.turnBlock}
                    data-testid={`harness-turn-${turn.triggerSource.toLowerCase()}`}
                  >
                    {isHuman ? (
                      <div className={styles.humanPromptRow}>{turn.userPrompt}</div>
                    ) : (
                      <div
                        className={styles.nonHumanTriggerNotice}
                        data-testid="harness-nonhuman-notice"
                      >
                        <div className={styles.triggerNoticeHead}>
                          <span>{formatTriggerBadge(turn.triggerSource)}</span>
                          <span>{turn.triggerLabel || ""}</span>
                        </div>
                        <div className={styles.triggerNoticePrompt}>{turn.userPrompt}</div>
                      </div>
                    )}

                    {turn.processRows.length > 0 ? (
                      !showProcessRows ? (
                        <button
                          type="button"
                          data-testid="harness-compact-pill"
                          className={styles.compactSummaryBar}
                          onClick={() =>
                            setExpandedCompactTurns((prev) => ({ ...prev, [turn.id]: true }))
                          }
                        >
                          <span>
                            🧠 已完成 {reasoningCount} 步深度思考思维链 · 调用 {toolCount} 项现场实测算子
                          </span>
                          <span>点击展开轨迹 ▾</span>
                        </button>
                      ) : (
                        <div className={styles.processStack} data-testid="harness-process-stack">
                          {workMode === "compact" && !isStreamingTurn ? (
                            <button
                              type="button"
                              className={styles.compactSummaryBar}
                              onClick={() =>
                                setExpandedCompactTurns((prev) => ({ ...prev, [turn.id]: false }))
                              }
                            >
                              <span>收起本轮过程轨迹 ▴</span>
                            </button>
                          ) : null}

                          {turn.processRows.map((row) => {
                            if (row.kind === "context") {
                              const ctxOpen = Boolean(expandedContextRows[row.id]);
                              return (
                                <div
                                  key={row.id}
                                  className={styles.processRowCard}
                                  data-testid="harness-context-row"
                                >
                                  <button
                                    type="button"
                                    className={styles.processRowHeader}
                                    onClick={() =>
                                      setExpandedContextRows((p) => ({
                                        ...p,
                                        [row.id]: !ctxOpen,
                                      }))
                                    }
                                  >
                                    <span className={styles.processRowLeft}>
                                      <span className={`${styles.rowKindTag} ${styles.tagContext}`}>
                                        CONTEXT
                                      </span>
                                      <span className={styles.rowSummaryText}>{row.title}</span>
                                    </span>
                                    <span className={styles.rowMetaRight}>
                                      <span>{ctxOpen ? "收起 ▴" : "快照 ▾"}</span>
                                    </span>
                                  </button>
                                  {ctxOpen ? (
                                    <div className={styles.inspectorPanel}>
                                      <div className={styles.codeBlock}>
                                        {formatJsonBlock(row.snapshot)}
                                      </div>
                                    </div>
                                  ) : null}
                                </div>
                              );
                            }

                            if (row.kind === "reasoning") {
                              const isCollapsed = Boolean(collapsedVerboseRows[row.id]);
                              const sec = Math.max(0.1, row.durationMs / 1000).toFixed(1);
                              return (
                                <div
                                  key={row.id}
                                  className={`${styles.processRowCard} ${
                                    row.streaming ? styles.reasoningCardStreaming : ""
                                  }`}
                                  data-testid="harness-reasoning-row"
                                >
                                  <button
                                    type="button"
                                    className={styles.processRowHeader}
                                    onClick={() =>
                                      setCollapsedVerboseRows((p) => ({
                                        ...p,
                                        [row.id]: !isCollapsed,
                                      }))
                                    }
                                  >
                                    <span className={styles.processRowLeft}>
                                      {row.streaming ? (
                                        <span className={styles.cotPulseDot} />
                                      ) : null}
                                      <span
                                        className={`${styles.rowKindTag} ${styles.tagReasoning}`}
                                      >
                                        REASONING #{row.stepIndex} · 思维链
                                      </span>
                                      <span className={styles.rowSummaryText}>
                                        {row.streaming
                                          ? `自回归深度思考中... (${sec}s · 已推演 ${row.charCount} 字)`
                                          : `深度思考完成 (Thought for ${sec}s · ${row.charCount} 字)`}
                                      </span>
                                    </span>
                                    <span className={styles.rowMetaRight}>
                                      <span>{isCollapsed ? "展开思维链 ▾" : "收起 ▴"}</span>
                                    </span>
                                  </button>
                                  {!isCollapsed ? (
                                    <div
                                      className={styles.reasoningBody}
                                      data-testid="harness-reasoning-body"
                                    >
                                      <span>{row.text}</span>
                                      {row.streaming ? (
                                        <span
                                          className={`${styles.streamingCaret} ${styles.streamingCaretCot}`}
                                          data-testid="harness-cot-caret"
                                          aria-hidden="true"
                                        >
                                          ▍
                                        </span>
                                      ) : null}
                                    </div>
                                  ) : null}
                                </div>
                              );
                            }

                            const toolOpen = Boolean(expandedToolRows[row.id]);
                            const activeTab: ToolInspectorTab = toolTabMap[row.id] ?? "summary";
                            const stUpper = String(row.status || "SUCCESS").toUpperCase();
                            const stClass =
                              stUpper === "RUNNING"
                                ? styles.statusBadgeRun
                                : stUpper === "FAILURE"
                                  ? styles.statusBadgeErr
                                  : styles.statusBadgeOk;

                            return (
                              <div
                                key={row.id}
                                className={styles.processRowCard}
                                data-testid="harness-tool-row"
                              >
                                <button
                                  type="button"
                                  className={styles.processRowHeader}
                                  onClick={() =>
                                    setExpandedToolRows((p) => ({ ...p, [row.id]: !toolOpen }))
                                  }
                                >
                                  <span className={styles.processRowLeft}>
                                    <span className={`${styles.rowKindTag} ${styles.tagTool}`}>
                                      TOOL
                                    </span>
                                    <strong style={{ color: "#e0f2fe", flexShrink: 0 }}>
                                      [{row.pluginName}] {row.toolTitle}
                                    </strong>
                                    <span className={styles.rowSummaryText}>— {row.summary}</span>
                                  </span>
                                  <span className={styles.rowMetaRight}>
                                    <span className={stClass}>{stUpper}</span>
                                    {row.durationMs !== undefined ? (
                                      <span>{row.durationMs}ms</span>
                                    ) : null}
                                    <span>{toolOpen ? "▴" : "详情 ▾"}</span>
                                  </span>
                                </button>

                                {toolOpen ? (
                                  <div
                                    className={styles.toolInspector}
                                    data-testid="harness-tool-inspector"
                                  >
                                    <div className={styles.inspectorTabs} role="tablist" onKeyDown={moveTab}>
                                      {INSPECTOR_TABS.map((tb) => (
                                        <button
                                          key={tb.key}
                                          type="button"
                                          role="tab"
                                          aria-selected={activeTab === tb.key} tabIndex={activeTab === tb.key ? 0 : -1}
                                          data-testid={`harness-tool-tab-${tb.key}`}
                                          className={`${styles.inspectorTabBtn} ${
                                            activeTab === tb.key ? styles.inspectorTabBtnActive : ""
                                          }`}
                                          onClick={() =>
                                            setToolTabMap((p) => ({ ...p, [row.id]: tb.key }))
                                          }
                                        >
                                          {tb.label}
                                        </button>
                                      ))}
                                    </div>

                                    <div className={styles.inspectorPanel}>
                                      {activeTab === "summary" ? (
                                        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                                          <div>
                                            <strong>插件域：</strong>
                                            {row.pluginName} (<code>{row.pluginId}</code>)
                                          </div>
                                          <div>
                                            <strong>工具函数：</strong>
                                            <code>{row.toolName}</code>
                                          </div>
                                          <div>
                                            <strong>结果摘要：</strong>
                                            {row.summary}
                                          </div>
                                        </div>
                                      ) : null}
                                      {activeTab === "payload" ? (
                                        <div className={styles.codeBlock}>
                                          {formatJsonBlock(row.payload)}
                                        </div>
                                      ) : null}
                                      {activeTab === "result" ? (
                                        <div className={styles.codeBlock}>
                                          {formatJsonBlock(row.result)}
                                        </div>
                                      ) : null}
                                      {activeTab === "schema" ? (
                                        <div className={styles.codeBlock}>
                                          {formatJsonBlock(row.schema)}
                                        </div>
                                      ) : null}
                                      {activeTab === "timing" ? (
                                        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                                          <div>
                                            <strong>Call ID：</strong>
                                            <code>{row.callId}</code>
                                          </div>
                                          <div>
                                            <strong>发起时间：</strong>
                                            {new Date(row.startedAt).toLocaleString("zh-CN", {
                                              hour12: false,
                                            })}
                                          </div>
                                          <div>
                                            <strong>执行耗时：</strong>
                                            {row.durationMs ?? 0} ms · 状态 {stUpper}
                                          </div>
                                        </div>
                                      ) : null}
                                    </div>
                                  </div>
                                ) : null}
                              </div>
                            );
                          })}
                        </div>
                      )
                    ) : null}

                    {/* 最终自回归逐字流式回复（流式期间显示动态闪烁光标 ▍） */}
                    {turn.assistantMarkdown ||
                    (isStreamingTurn && turn.streamPhase === "answering") ? (
                      <div
                        className={styles.assistantReplyCard}
                        data-testid="harness-assistant-reply"
                      >
                        {renderGroundedMarkdown(
                          turn.assistantMarkdown,
                          isStreamingTurn && turn.streamPhase === "answering",
                        )}
                      </div>
                    ) : null}

                    {/* 锚定在当前活跃前沿底部的流式状态胶囊（无需滚回顶部即可实时看见推演阶段与独立秒表） */}
                    {isStreamingTurn ? (
                      <div className={styles.phaseLiveBar} data-testid="harness-live-phase-bar">
                        <span className={styles.cotPulseDot} />
                        <span>
                          {turn.streamPhase === "tooling"
                            ? "🔧 正在并发调用现场实测算子拉取遥测与干跑校验..."
                            : turn.streamPhase === "answering"
                              ? "✍️ 思维链推演完成 · 正在逐字自回归生成诊断结论与建议..."
                              : "🧠 DeepSeek 深度思考思维链自回归推理中..."}
                        </span>
                        <span>
                          (<LiveStopwatch startMs={turn.createdTime} />)
                        </span>
                      </div>
                    ) : null}

                    {turn.sceneActions && turn.sceneActions.length > 0 && onFocus3dDevice ? (
                      <div className={styles.sceneActionRow}>
                        {turn.sceneActions.map((act, idx) => (
                          <Fragment key={`${act.deviceId}-${idx}`}>
                            <button
                              type="button"
                              data-testid="harness-3d-focus-chip"
                              className={styles.sceneFocusBtn}
                              onClick={() => onFocus3dDevice(act.deviceId, act.deviceName)}
                            >
                              🎯 {act.label || `三维定位 · ${act.deviceName}`}
                            </button>
                            <RiskCalendarLink siteId={siteId} deviceId={act.deviceId} at={turn.createdTime} />
                          </Fragment>
                        ))}
                      </div>
                    ) : null}

                    {turn.prescriptions &&
                      turn.prescriptions.map((presc) => {
                        const isPending = presc.status === "PENDING_APPROVAL";
                        const isApproved = presc.status === "APPROVED_EXECUTED";
                        return (
                          <div
                            key={presc.id}
                            className={styles.prescriptionCard}
                            data-testid="harness-prescription-card"
                          >
                            <div className={styles.prescHead}>
                              <span className={styles.prescTitle}>
                                🛡️ 智能调控处方 · {presc.deviceName} · {presc.paramLabel}
                              </span>
                              <span className={styles.prescBadge}>
                                {isApproved
                                  ? "审批已记录 · " + receiptOf(presc.executionReceipt || {}).label
                                  : presc.status === "REJECTED"
                                    ? "✕ 已驳回"
                                    : presc.guardrailPassed
                                      ? "五道安全护栏干跑通过 · 待人工审批"
                                      : "护栏边界拦截"}
                              </span>
                            </div>

                            <div className={styles.prescMetricsRow}>
                              <span>
                                当前设定：
                                <strong>
                                  {presc.currentValue ?? "--"}
                                  {presc.unit}
                                </strong>{" "}
                                → 建议目标：
                                <strong style={{ color: "#6ee7b7" }}>
                                  {presc.targetValue}
                                  {presc.unit}
                                </strong>
                              </span>
                              {presc.expectedSavingKw !== undefined ? (
                                <span>
                                  预计降载：<strong>{presc.expectedSavingKw} kW</strong>
                                  {presc.expectedSavingYuanPerHour != null && Number.isFinite(presc.expectedSavingYuanPerHour)
                                    ? ` (约省 ¥${presc.expectedSavingYuanPerHour}/h)`
                                    : ""}
                                </span>
                              ) : null}
                            </div>

                            <div className={styles.prescReason}>{presc.reason}</div>

                            <div className={styles.prescActions}>
                              <RiskCalendarLink siteId={siteId} deviceId={presc.deviceId} at={turn.createdTime} />
                              {onFocus3dDevice ? (
                                <button
                                  type="button"
                                  data-testid="harness-presc-focus-3d"
                                  className={styles.sceneFocusBtn}
                                  onClick={() =>
                                    onFocus3dDevice(presc.deviceId, presc.deviceName)
                                  }
                                >
                                  🎯 三维定位设备
                                </button>
                              ) : null}

                              {isPending ? (
                                <>
                                  {canCtrl && (
                                    <button
                                      type="button"
                                      data-testid="harness-presc-approve"
                                      className={styles.approveBtn}
                                      disabled={busyAction || streaming || !canCtrl || !presc.guardrailPassed || (isTianjiao(siteId) && !isCarrierUnit(presc.deviceId))}
                                      title={
                                        canCtrl
                                          ? "经五道安全护栏正式下发并写入 energy_control_trajectory"
                                          : "当前只读角色无远程调控执行权限"
                                      }
                                      onClick={() =>
                                        void handlePrescriptionDecision(presc, "approve")
                                      }
                                    >
                                      ✅ 批准受控执行
                                    </button>
                                  )}
                                  {canReject && (
                                    <button
                                      type="button"
                                      data-testid="harness-presc-reject"
                                      className={styles.rejectBtn}
                                      disabled={busyAction || !canReject}
                                      onClick={() =>
                                        void handlePrescriptionDecision(presc, "reject")
                                      }
                                    >
                                      ✕ 驳回
                                    </button>
                                  )}
                                </>
                              ) : presc.decidedBy ? (
                                <span style={{ fontSize: 11.5, color: "#93c5fd" }}>
                                  决策人：{presc.decidedBy}
                                </span>
                              ) : null}
                            </div>
                          </div>
                        );
                      })}

                    {turn.usage ? (
                      <div className={styles.perfFooter} data-testid="harness-perf-footer">
                        <span>Model: {turn.modelName}</span>
                        <span>TTFT: {turn.usage.ttftMs ?? "--"}ms</span>
                        <span>Speed: {turn.usage.tokensPerSec ?? "--"} tok/s</span>
                        <span>
                          Tokens: {turn.usage.promptTokens ?? 0} in /{" "}
                          {turn.usage.reasoningTokens ?? 0} think /{" "}
                          {turn.usage.completionTokens ?? 0} out
                        </span>
                        <span>Cache Hit: {turn.usage.cacheHitPct ?? 0}%</span>
                      </div>
                    ) : null}
                  </article>
                );
              })
            )}
            <div ref={scrollEndRef} style={{ flexShrink: 0, height: 1 }} />
          </div>

          {showScrollFollowBtn ? (
            <button
              type="button"
              data-testid="harness-scroll-follow-btn"
              className={styles.scrollFollowBtn}
              onClick={handleResumeAutoFollow}
            >
              <span>⬇ 跟随最新思考与推演</span>
            </button>
          ) : null}

          {readOnly ? <div className={styles.composerBar}>只读查阅，可切换会话查看已有记录</div> : (
            <form
              className={styles.composerBar}
              onSubmit={(e) => {
                e.preventDefault();
                void handleSendMessage();
              }}
            >
              <TbTextArea
                aria-label="输入能源诊断或调控咨询问题"
                data-testid="harness-composer-input"
                className={styles.composerInput}
                rows={1}
                placeholder={`向 ${resolvedSiteName} AI 智控助手提问（实时流式展示 DeepSeek 思维链与多跳实测算子归因）...`}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void handleSendMessage();
                  }
                }}
              />
              {streaming ? (
                <button
                  type="button"
                  className={styles.rejectBtn}
                  style={{ height: 38 }}
                  onClick={() => abortRef.current?.abort()}
                >
                  停止生成
                </button>
              ) : (
                <button
                  type="submit"
                  data-testid="harness-send-btn"
                  className={styles.sendBtn}
                  disabled={!inputText.trim() || busyAction}
                >
                  发送推演 ↵
                </button>
              )}
            </form>
          )}
        </section>
      </div>
    </div>
  );
}
