"use client";

/**
 * ai/AiPanel.tsx — 「AI 操作工作台」的面板（方案 §7）。
 *
 * 挂载方式（方案 §1 允许的最小接线）：`StudioShell.tsx` 里加一行 import + 一处 JSX。
 * 版式影响：**折叠时是一个 36×36 的浮层按钮、展开时是一块浮层右栏** ——
 * 一律 `position: fixed`，⛔ 不参与 `.sgue-workspace` 的 grid ⇒ 既有版式（46 例回归）
 * 不会被面板挤动。折叠开关的状态只活在浏览器里，不写工程、不进 undo。
 *
 * 本文件是**唯一**碰 React 的文件；命令层 / 意图层 / 语音层 / 优化层都是纯模块，
 * 所以它们能被离线探针真跑（见 tools/ai-probe/run.mjs）。
 */

import { TbInput, TbTextArea } from "@/components/TbFields";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from "react";

import { useStudio } from "../StudioContext";
import {
  AI_MAX_STEPS,
  executePlan,
  planTask,
  runAgentTask,
  type AiMessage,
  type AiModelCaller,
  type AiModelReply,
  type AiRunResult,
  type AiToolRun,
} from "./agent-runtime";
import {
  probeAsr,
  speak,
  startLiveRecognition,
  startRecording,
  transcribeAudio,
  ttsAvailable,
  TRANSCRIBE_FALLBACK_NOTE,
  type AsrAvailability,
  type LiveRecognitionHandle,
  type RecordingHandle,
} from "./asr";
import { cardToPlan, optimizePrompt, renderCardLines, type AiPromptCard } from "./prompt-optimizer";
import { SGUE_AI_SKILL_DATA } from "./skill-data";
import {
  AI_PLAN_MODE_MESSAGE,
  DISABLED_CAPABILITIES,
  dryRunAiTool,
  projectFingerprint,
  type AiDryRunPlan,
  type AiToolContext,
} from "./tools";

/* ------------------------------------------------------------------ 小样式 */

const PANEL =
  "fixed top-[70px] right-3 bottom-9 z-40 flex w-[352px] flex-col overflow-hidden rounded-lg border border-sgue-line-2 bg-sgue-panel text-[12px] text-sgue-fg shadow-[0_10px_30px_rgba(0,0,0,.5)]";
/* ★ task-176：折叠态那个右下角浮层按钮的样式字面量（原 `LAUNCHER`）已随入口搬去顶栏而删除；
   顶栏入口的样式在 `TopBar.tsx` 的 `TOP_ACTION`（与顶栏四键同一套）。 */
const BTN =
  "cursor-pointer rounded-[5px] border border-sgue-line-3 bg-[#182333] px-2.5 py-[3px] text-[12px] text-sgue-fg-btn transition-[background,border-color] duration-[120ms] disabled:cursor-not-allowed disabled:opacity-40";
const BTN_HOT =
  "cursor-pointer rounded-[5px] border border-[#3c5c82] bg-[#203653] px-2.5 py-[3px] text-[12px] text-sgue-fg transition-[background,border-color] duration-[120ms] disabled:cursor-not-allowed disabled:opacity-40";
const FIELD =
  "w-full rounded-[5px] border border-sgue-line-3 bg-[#0e1725] px-2 py-1 text-[12px] text-sgue-fg outline-none";
const SECTION = "border-t border-sgue-line-2 px-2.5 py-2";
const MUTED = "text-[11px] text-[#8fa6c0]";

/**
 * ★ task-176：面板入口搬到了顶栏（`TopBar.tsx` 的 `.ai-launcher`），而面板的
 * 展开/收起状态仍归本组件私有（`open` / `setOpen`，见下方 `useState`）。两者在 React 树上是
 * **平级远亲**（都挂在 `StudioShell.tsx`：`:251` TopBar、`:167` AiPanel），所以用这个最小注册表
 * 只把「打开」这一个动作接起来：顶栏调 `openAiPanel()` ⇒ 已挂载的 AiPanel 执行自己的 `setOpen(true)`。
 * ⛔ 不引入新的 context/provider（那要改 `StudioContext.tsx`，不在本卡写面内）、
 * ⛔ 不改 `open` 的归属 ⇒ 面板语义、撤销面、版式面（`position: fixed` 浮层）一律不变。
 */
const openers = new Set<() => void>();

/** 顶栏入口用：打开「AI 操作工作台」面板。 */
export function openAiPanel(): void {
  for (const fn of openers) fn();
}

/**
 * ★ task-188（`NP-97`）：计划卡尾注按「允许 AI 执行」闸门态**条件化**。
 *
 * 缺陷原状：尾注**无条件**写「（当前为计划模式，尚未开放执行：开关默认关闭，…）」，
 * 于是授权**已开**时依然显示，与随后真点「执行」落地 4 步**自相矛盾**。
 * ⛔ 授权关（OFF）时输出与历史**逐字节相同**（两个调用点的 `offTail` 分别给「、不落码」与空串）；
 * 授权开（ON）时⛔ 不得再出现「尚未开放执行」字样 —— 那份计划仍是待办清单，点「执行」才落码。
 */
function planModeFooter(allowed: boolean, offTail: string): string {
  return allowed
    ? "（「允许 AI 执行」已打开：这份计划只是待办清单，点「执行」才会真的改工程，每步可用 Ctrl+Z 单独撤销）"
    : `（${AI_PLAN_MODE_MESSAGE}：开关默认关闭，计划只展示${offTail}）`;
}

function loadSettings(): AiPanelSettings {
  if (typeof window === "undefined") return DEFAULT_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AiPanelSettings>;
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

/** 模型回复 → 我们自己的形状（`choices[0].message` + `tool_calls`，OpenAI 兼容）。 */
export function parseModelReply(payload: unknown): AiModelReply {
  const root = (payload ?? {}) as Record<string, unknown>;
  const choices = Array.isArray(root.choices) ? root.choices : [];
  const first = (choices[0] ?? {}) as Record<string, unknown>;
  const message = (first.message ?? {}) as Record<string, unknown>;
  const content = typeof message.content === "string" ? message.content : null;
  const rawCalls = Array.isArray(message.tool_calls) ? message.tool_calls : [];
  const toolCalls = rawCalls
    .map((call, index) => {
      const record = (call ?? {}) as Record<string, unknown>;
      const fn = (record.function ?? {}) as Record<string, unknown>;
      const rawArgs = fn.arguments;
      let args: Record<string, unknown> = {};
      if (typeof rawArgs === "string" && rawArgs.trim()) {
        try {
          const parsed = JSON.parse(rawArgs) as unknown;
          if (parsed && typeof parsed === "object") args = parsed as Record<string, unknown>;
        } catch {
          args = { _unparsed: rawArgs };
        }
      } else if (rawArgs && typeof rawArgs === "object") {
        args = rawArgs as Record<string, unknown>;
      }
      return {
        id: typeof record.id === "string" && record.id ? record.id : `call_${index}`,
        name: typeof fn.name === "string" ? fn.name : "",
        args,
      };
    })
    .filter((call) => call.name !== "");
  return { content, toolCalls };
}

/** 工具读回值压成一行（时间线里够看就行，⛔ 不堆全文）。 */
function summarize(data: unknown): string {
  if (data === undefined || data === null) return "(无返回)";
  try {
    const text = JSON.stringify(data);
    return text.length > 420 ? `${text.slice(0, 420)}…` : text;
  } catch {
    return String(data);
  }
}

function msgOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * 「模型代理端点不存在」。
 *
 * <p>合并进 3d-ngx 后不再有 Next 的 route handler，而 guard-server 也还没有
 * OpenAI 兼容的对话端点 ⇒ `/api/ai/chat` 会落到静态站点兜底（返回 index.html）
 * 或 404。这**不是用户操作错误**，不应该弹成红字错误 —— 面板应当整体降级成
 * 「AI 助手未启用」，并把原因说清楚。
 *
 * <p>识别依据：响应不是 JSON（SPA 兜底返回 HTML），或 404/405。
 */
class AiEndpointUnavailableError extends Error {
  constructor(detail: string) {
    super(detail);
    this.name = "AiEndpointUnavailableError";
  }
}


function planToNotes(plan: { steps: { tool: string }[] }): string[] {
  const devices = plan.steps.filter((step) => step.tool === "add_device").length;
  const pipes = plan.steps.filter((step) => step.tool === "add_pipe").length;
  const others = plan.steps.length - devices - pipes;
  if (plan.steps.length === 0) {
    return ["计划是空的：模型没给出可执行步骤（可以说得更具体一点，或直接点「发送」让它用工具直接做）。"];
  }
  return [
    `将新增 ${devices} 个设备 / ${pipes} 条管线${others > 0 ? ` / ${others} 个其它动作` : ""}（共 ${plan.steps.length} 步）`,
    "每一步都会是一次独立的 commit ⇒ 每步都能用 Ctrl+Z 单独撤销。",
  ];
}

/** DOM 实测视口读数（`read_canvas_metrics` 用）。选择器取自 `CanvasScene.tsx:738-741`。 */
function probeViewport(): { svgWidth: number; svgHeight: number; viewBox: string; zoom: number } | null {
  if (typeof document === "undefined") return null;
  const svg = document.querySelector<SVGSVGElement>("svg.diagram");
  if (!svg) return null;
  const box = svg.getBoundingClientRect();
  if (box.width <= 0 || box.height <= 0) return null;
  const viewBox = svg.getAttribute("viewBox") ?? "";
  const parts = viewBox.split(/\s+/).map(Number);
  /* 先落到局部变量再判，避免 parts[2] 的 undefined 顺着三元漏进类型 */
  const rawW = parts[2];
  const rawH = parts[3];
  const canvasWidth = rawW !== undefined && Number.isFinite(rawW) && rawW > 0 ? rawW : 0;
  const canvasHeight = rawH !== undefined && Number.isFinite(rawH) && rawH > 0 ? rawH : 0;
  return {
    svgWidth: Math.round(box.width),
    svgHeight: Math.round(box.height),
    viewBox,
    // ★ 两轴取小者 = 真实缩放比：V-7 修好画布自适应后盒可「高度受限」
    //（2560 档盒 1906×1021、viewBox 1400×820 ⇒ 只用宽度会给 136.1%，真值 124.5%）。
    zoom:
      canvasWidth > 0 && canvasHeight > 0
        ? Math.round(Math.min(box.width / canvasWidth, box.height / canvasHeight) * 1000) / 10
        : 0,
  };
}

export function AiPanel() {
  const { store, setStatusMessage } = useStudio();
  const [open, setOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  /** 把自己登记进顶栏入口的注册表（task-176）；卸载即摘除。 */
  useEffect(() => {
    const opener = () => setOpen(true);
    openers.add(opener);
    return () => {
      openers.delete(opener);
    };
  }, []);
  const [settings, setSettings] = useState<AiPanelSettings>(DEFAULT_SETTINGS);
  const [input, setInput] = useState("");
  const [timeline, setTimeline] = useState<TimelineItem[]>([]);
  const [busy, setBusy] = useState(false);
  /**
   * 后端缺 AI 端点时置为一段说明文字。非空 ⇒ 面板整体降级：
   * 禁用输入与所有执行按钮，顶部显示一条中性提示（不是错误红条）。
   */
  const [aiUnavailable, setAiUnavailable] = useState<string | null>(null);
  const [stepInfo, setStepInfo] = useState<{ step: number; max: number } | null>(null);
  const [card, setCard] = useState<AiPromptCard | null>(null);
  const [cardDraft, setCardDraft] = useState("");
  const [cardLines, setCardLines] = useState<string[]>([]);
  const [planNotes, setPlanNotes] = useState<string[]>([]);
  const [plannedCount, setPlannedCount] = useState<{ devices: number; pipes: number } | null>(null);
  /** ★ 动作清单（工具名 ＋ 参数 ＋ 影响对象），由 `dryRunAiTool` 生成，零副作用。 */
  const [planLines, setPlanLines] = useState<string[]>([]);
  const [toolRuns, setToolRuns] = useState<AiToolRun[]>([]);
  const [hasTask, setHasTask] = useState(false);
  const [asrInfo, setAsrInfo] = useState<AsrAvailability>({
    reason: "挂载后探测",
    secureContext: false,
    mediaRecorder: false,
    speechRecognition: false,
    transcribeConfigured: false,
    recordingUsable: false,
  });
  const [recording, setRecording] = useState(false);
  const [liveOn, setLiveOn] = useState(false);
  const [asrMessage, setAsrMessage] = useState("");

  const storeRef = useRef(store);
  const settingsRef = useRef(settings);
  /** ★ 执行闸门在面板里的**唯一真值来源**（默认 false = 计划模式）。 */
  const allowRef = useRef(false);
  const recorderRef = useRef<RecordingHandle | null>(null);
  const liveRef = useRef<LiveRecognitionHandle | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const historyRef = useRef<AiMessage[]>([]);
  const taskStartJson = useRef<string>("");
  const listRef = useRef<HTMLDivElement | null>(null);
  const timelineId = useRef(0);
  const planRef = useRef<{ summary: string; steps: { tool: string; args: Record<string, unknown>; why?: string }[]; questions: string[] } | null>(null);

  useEffect(() => {
    storeRef.current = store;
  }, [store]);
  useEffect(() => {
    settingsRef.current = settings;
    // ★ 闸门跟随开关（默认 false）：这一处是面板喂给命令层的**唯一**执行许可。
    allowRef.current = settings.allowExecution === true;
  }, [settings]);
  useEffect(() => {
    setSettings(loadSettings());
  }, []);
  /** 语音可用性：A 级要「用户显式启用 + 有 baseUrl」（§11.1 回退口径）。 */
  useEffect(() => {
    setAsrInfo(
      probeAsr({
        transcribeConfigured: settings.transcribeEnabled && settings.baseUrl.trim() !== "",
      }),
    );
  }, [settings.transcribeEnabled, settings.baseUrl]);

  const push = useCallback((kind: TimelineKind, title: string, body?: string, hint?: string) => {
    timelineId.current += 1;
    setTimeline((prev) => [...prev, { id: timelineId.current, kind, title, body, hint }]);
  }, []);

  useEffect(() => {
    const node = listRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [timeline]);

  const saveSettings = useCallback((patch: Partial<AiPanelSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      try {
        window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
      } catch {
        /* 隐私模式：内存里仍然生效 */
      }
      return next;
    });
  }, []);

  /** 等一次 React 提交 —— 工具在 await 之后读到的是**新** store（见 tools.ts 的 ctx 注释）。 */
  const settle = useCallback(async () => {
    await new Promise<void>((resolve) => {
      if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => resolve());
      else setTimeout(() => resolve(), 0);
    });
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }, []);

  /** ⛔ ctx 里没有 DOM 引用 —— 只有一个返回实测读数的函数（方案 §2）。 */
  const ctx = useMemo<AiToolContext>(
    () => ({
      get store() {
        return storeRef.current;
      },
      settle,
      viewport: probeViewport,
      /**
       * ★ 执行闸门（方案 §11.3）：**面板喂给命令层的唯一许可**。
       * 默认 false ⇒ 写类工具全部只回 dry-run；打开开关才真执行（且只在用户放行后）。
       */
      allowExecution: () => allowRef.current === true,
    }),
    [settle],
  );

  const callModel = useCallback<AiModelCaller>(async (messages, tools) => {
    const current = settingsRef.current;
    /**
     * ★ task-188（`NP-99`）：`baseUrl`／`model`／`apiKey` **留空即不带头**，交给服务端
     * `src/app/api/ai/chat/route.ts` 的「请求头 → env → 默认」回落（面板三个输入框的说明文字
     * 本来就写着「留空 = 默认 DeepSeek / deepseek-chat / 用服务端 env」，此前却被这里的两条
     * `throw` 挡在门外 ⇒ 服务端回落**永远够不到**）。⛔ 这里不回填任何值、不读 env。
     */
    const headers: Record<string, string> = { "content-type": "application/json" };
    const baseUrl = current.baseUrl.trim();
    const model = current.model.trim();
    const apiKey = current.apiKey.trim();
    if (baseUrl) headers["x-ai-base-url"] = baseUrl;
    if (model) headers["x-ai-model"] = model;
    if (apiKey) headers["x-ai-api-key"] = apiKey;
    const controller = new AbortController();
    abortRef.current = controller;
    /*
     * 端点用相对路径。
     *
     * ⛔ 原来写的是 `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/api/ai/chat` ——
     * 那是 Next.js 的写法。Vite 的浏览器产物里没有 `process` 对象，
     * 这一行会直接抛 ReferenceError，整个 AI 面板连同调它的按钮一起失效。
     * 用相对路径后由部署侧（dev 是 Vite proxy，生产是 nginx）统一转发。
     */
    const response = await fetch("/api/ai/chat", {
      method: "POST",
      headers,
      body: JSON.stringify({
        messages,
        ...(tools.length > 0 ? { tools, tool_choice: "auto" } : {}),
        temperature: 0.2,
      }),
      signal: controller.signal,
    });
    /*
     * 先看 content-type，再取 JSON。
     *
     * 没有后端路由时，Vite dev / nginx 会把未知路径兜底成 index.html ——
     * `response.json()` 直接抛错，用户看到的是「JSON 解析失败」这种毫无信息量的提示。
     * 这里先判类型，就能给出「AI 助手未启用」这种能指导下一步的结论。
     */
    const contentType = response.headers.get("content-type") ?? "";
    if (response.status === 404 || response.status === 405 || !contentType.includes("application/json")) {
      throw new AiEndpointUnavailableError(
        "AI 助手未启用：当前服务端未开启对话接口。" +
          "需在其侧提供该端点（或由 nginx 反代到 AI 网关）后此面板才会生效。",
      );
    }
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const upstream = (payload as { error?: string } | null)?.error;
      throw new Error(upstream ?? `模型代理返回 HTTP ${response.status}`);
    }
    return parseModelReply(payload);
  }, []);

  const hooks = useMemo(
    () => ({
      onStep: (step: number, max: number) => setStepInfo({ step, max }),
      onToolRun: (run: AiToolRun) => {
        setToolRuns((prev) => [...prev, run]);
        /**
         * ★ task-191（`NP-107`）：写后读回降级（`ok: true` ＋ `warning`，产生侧在
         * `ai/tools.ts` 的 `readBackSoft`）此前**只在步骤 data JSON 里** —— 面板上跟真成功
         * 长得一模一样。这里把 `warning` **原文**当成该步的浅色提示行显示出来。
         * ⛔ 只有 `run.ok && run.warning` 才有提示行；真成功（无 `warning`）一个字都不加。
         */
        const degraded = run.ok && typeof run.warning === "string" && run.warning.trim() !== "";
        push(
          run.ok ? "tool" : "error",
          `${run.ok ? "✓" : "✗"} ${run.name}`,
          summarize(run.ok ? run.data : run.error),
          degraded ? `⚠ 写入成功，读回值未取到（已按提交值回显）：${run.warning}` : undefined,
        );
      },
      onAssistantText: (text: string) => {
        push("assistant", "助手", text);
        if (settingsRef.current.tts) speak(text);
      },
    }),
    [push],
  );

  const beginTask = useCallback(() => {
    // 任务起点指纹：撤回时不断 undo 直到与它相同（⛔ 不靠猜步数）。
    // ⛔ 不能用 serializeProjectToJson —— 它每次带新 savedAt，永不相等。
    taskStartJson.current = projectFingerprint(storeRef.current.project);
    setHasTask(true);
    setToolRuns([]);
  }, []);

  /**
   * ★ task-188（`NP-100`）：`finish` 有两个调用方 ——
   * ① 代理循环（`runDirect` ⇒ `runAgentTask`）：结果**带** `text`，「没文字」是真异常；
   * ② 计划执行（`runPlan` ⇒ `executePlan`）：结果**本就不带** `text`（`agent-runtime.ts:359`／`:370`
   *    恒为 `text: ""`）⇒ 原来那条 `else if (!result.text)` 就成了**固定误报**。
   * 故加 `fromExecution` 开关关掉 ② 的该分支；⛔ 不吞掉真实的空返回 —— ① 仍原样报。
   */
  const finish = useCallback(
    (result: AiRunResult, fromExecution = false) => {
      setStepInfo(null);
      if (result.status === "error") push("error", "任务中断", result.error ?? "未知错误");
      else if (result.status === "max-steps") push("error", "到达步数上限", result.error ?? "");
      else if (!fromExecution && !result.text) {
        push("info", "模型没有返回文字", "检查模型名与协议是否 OpenAI 兼容（必须支持 tools/tool_calls）。");
      }
    },
    [push],
  );

  const runDirect = useCallback(
    async (prompt: string) => {
      // ★ 闸门（§11.3）：开关关着时**绝不进入执行循环** —— 连模型都不喊，改回只出计划。
      if (!allowRef.current) {
        push("user", "你", prompt);
        push("info", AI_PLAN_MODE_MESSAGE, "（面板开关默认关闭 ⇒ 不会真的改画布；已改为只出计划。）");
        return;
      }
      push("user", "你", prompt);
      setBusy(true);
      beginTask();
      try {
        const result = await runAgentTask({
          prompt,
          ctx,
          callModel,
          history: historyRef.current,
          skill: SGUE_AI_SKILL_DATA,
          maxSteps: AI_MAX_STEPS,
          hooks,
        });
        historyRef.current = [...historyRef.current, ...result.messages].slice(-40);
        finish(result);
        setStatusMessage(`AI 操作工作台：${result.status === "done" ? "任务完成" : result.status}`);
      } catch (error) {
        if (error instanceof AiEndpointUnavailableError) setAiUnavailable(error.message);
        push("error", "任务失败", msgOf(error));
      } finally {
        setBusy(false);
        abortRef.current = null;
        setInput("");
      }
    },
    [beginTask, callModel, ctx, finish, hooks, push, setStatusMessage],
  );

  /**
   * ★ 动作清单（§11.3 第 ⑤ 项）：**工具名 ＋ 参数 ＋ 影响对象**。
   * 走 `dryRunAiTool` —— 这条路在代码上够不到 `spec.run`，所以渲染清单**永远零副作用**。
   */
  const describeSteps = useCallback(
    (steps: readonly { tool: string; args: Record<string, unknown> }[]): string[] =>
      steps.map((step, index) => {
        const dry = dryRunAiTool(step.tool, step.args, ctx);
        if (!dry.ok) {
          return `${index + 1}. ${step.tool} ${JSON.stringify(step.args)}\n   ⛔ 参数不合法：${dry.error}`;
        }
        const plan = dry.data as AiDryRunPlan;
        const targets = plan.targets.length > 0 ? `；对象 ${plan.targets.join(", ")}` : "";
        return (
          `${index + 1}. ${step.tool} ${JSON.stringify(step.args)}` +
          `\n   将要：${plan.willDo}\n   影响：${plan.affects}${targets}`
        );
      }),
    [ctx],
  );

  const makePlan = useCallback(
    async (prompt: string) => {
      push("user", "你", prompt);
      setBusy(true);
      push("info", "正在生成计划…", "（人在环模式：先出计划，你点「执行」才动工程）");
      try {
        const result = await planTask({
          prompt,
          ctx,
          callModel,
          history: historyRef.current,
          skill: SGUE_AI_SKILL_DATA,
        });
        if (!result.ok) {
          push("error", "生成计划失败", result.error);
          return;
        }
        planRef.current = { summary: result.plan.summary, steps: result.plan.steps, questions: result.plan.questions };
        setPlannedCount({
          devices: result.plan.steps.filter((step) => step.tool === "add_device").length,
          pipes: result.plan.steps.filter((step) => step.tool === "add_pipe").length,
        });
        setPlanNotes(planToNotes(result.plan));
        const lines = describeSteps(result.plan.steps);
        setPlanLines(lines);
        push(
          "assistant",
          "计划（将要执行的动作清单）",
          [
            result.plan.summary,
            ...lines,
            ...(result.plan.questions.length > 0 ? [`需要确认：${result.plan.questions.join("；")}`] : []),
            planModeFooter(allowRef.current === true, "、不落码"),
          ].join("\n"),
        );
        const appended: AiMessage[] = [
          { role: "user", content: prompt },
          { role: "assistant", content: result.plan.raw },
        ];
        historyRef.current = [...historyRef.current, ...appended].slice(-40);
      } catch (error) {
        if (error instanceof AiEndpointUnavailableError) setAiUnavailable(error.message);
        push("error", "生成计划失败", msgOf(error));
      } finally {
        setBusy(false);
        setInput("");
      }
    },
    [callModel, ctx, describeSteps, push],
  );

  const runPlan = useCallback(async () => {
    const current = planRef.current;
    if (!current || current.steps.length === 0) {
      push("error", "没有可执行的计划", "先让 AI 出一份计划（输入要求后按 Ctrl+Enter），或直接切「直接执行」。");
      return;
    }
    // ★★ 闸门（§11.3）：OFF 时点「执行」**只回一句**并把计划留在时间线里；
    //    `executePlan` 根本不会被调用 ⇒ 不 commit、不改画布、不导出、不落任何模型变更。
    if (!allowRef.current) {
      push(
        "info",
        AI_PLAN_MODE_MESSAGE,
        `${current.steps.length} 步计划留在下面的清单里（可逐条看「将要做什么 / 影响谁」）。` +
          "开关在面板顶部的「允许 AI 执行」，默认关闭，待整体交付验收后由用户放行。",
      );
      setStatusMessage(`AI 操作工作台：${AI_PLAN_MODE_MESSAGE}`);
      return;
    }
    setBusy(true);
    beginTask();
    try {
      const result = await executePlan({ plan: current, ctx, maxSteps: AI_MAX_STEPS, hooks });
      finish(result, true);
      if (result.status === "done") {
        push("info", "计划执行完毕", `共 ${result.toolRuns.length} 步；每步都可用 Ctrl+Z 单独撤销。`);
      }
      planRef.current = null;
      setPlannedCount(null);
      setPlanNotes([]);
      setPlanLines([]);
    } catch (error) {
      push("error", "执行计划失败", msgOf(error));
    } finally {
      setBusy(false);
    }
  }, [beginTask, ctx, finish, hooks, push, setStatusMessage]);

  const dropPlan = useCallback(() => {
    planRef.current = null;
    setPlannedCount(null);
    setPlanNotes([]);
    setPlanLines([]);
    push("info", "已放弃计划", "工程没有任何改动。");
  }, [push]);

  /** 「撤回本次任务」—— 连按 undo 直到工程与任务起点逐字节相同（方案 §3）。 */
  const rollbackTask = useCallback(async () => {
    const target = taskStartJson.current;
    if (!target) {
      push("info", "没有可撤回的任务", "本次会话还没执行过任务。");
      return;
    }
    let undone = 0;
    let reached = projectFingerprint(storeRef.current.project) === target;
    while (!reached && undone < 60 && storeRef.current.canUndo) {
      storeRef.current.undo();
      undone += 1;
      await settle();
      reached = projectFingerprint(storeRef.current.project) === target;
    }
    if (reached) {
      push("info", `已撤回本次任务（${undone} 步）`, `对象数 ${storeRef.current.project.objects.length}`);
      setHasTask(false);
      taskStartJson.current = "";
      setToolRuns([]);
    } else {
      push("error", "撤回未能回到任务起点", `已撤销 ${undone} 步仍未与起点一致（可能中间夹了别处的改动），停在此处。`);
    }
  }, [push, settle]);

  const send = useCallback(() => {
    const text = input.trim();
    if (!text) {
      // 负例①：空输入不产生请求，只给提示。
      push("error", "输入是空的", "说点什么再发：例如「在画布中间放三台循环泵，用液体管线连起来」。");
      return;
    }
    if (busy) return;
    // ★ 闸门（§11.3）：开关关着时「直接执行」也必须降级为「只出计划」。
    if (settingsRef.current.directExecute && allowRef.current) void runDirect(text);
    else void makePlan(text);
  }, [busy, input, makePlan, push, runDirect]);

  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLTextAreaElement>) => {
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        send();
      }
    },
    [send],
  );

  const optimise = useCallback(async () => {
    const text = input.trim();
    if (!text) {
      push("error", "先写点什么再优化", "输入框是空的。");
      return;
    }
    setBusy(true);
    push("info", "正在优化提示词…", "把口语翻译成结构化卡片（⛔ 不会直接落码）。");
    try {
      const store0 = storeRef.current;
      const { runAiTool } = await import("./tools");
      const listed = await runAiTool("list_assets", { limit: 60 }, ctx);
      const result = await optimizePrompt({
        text,
        ctxSummary: {
          objectCount: store0.project.objects.length,
          canvas: { width: store0.project.canvas.width, height: store0.project.canvas.height },
          selection: store0.selection,
        },
        assetDigest: listed.ok ? listed.data : "(素材目录读取失败)",
        callModel,
        skill: SGUE_AI_SKILL_DATA,
      });
      if (!result.ok) {
        push("error", "优化失败", result.error);
        return;
      }
      const lines = renderCardLines(result.card);
      setCard(result.card);
      setCardDraft(JSON.stringify(result.card, null, 2));
      setCardLines(lines);
      push("assistant", "优化后的卡片", lines.join("\n"));
      if (result.card.questions.length > 0) push("info", "需要你确认", result.card.questions.join("；"));
    } catch (error) {
      push("error", "优化失败", msgOf(error));
    } finally {
      setBusy(false);
    }
  }, [callModel, ctx, input, push]);

  /** 卡片（可在 JSON 里逐条改）→ 计划。 */
  const useCard = useCallback(() => {
    let parsed: AiPromptCard;
    try {
      parsed = JSON.parse(cardDraft) as AiPromptCard;
    } catch (error) {
      push("error", "卡片 JSON 解析失败", msgOf(error));
      return;
    }
    const plan = cardToPlan(parsed);
    planRef.current = { summary: plan.summary, steps: plan.steps, questions: plan.questions };
    setPlannedCount({
      devices: plan.steps.filter((step) => step.tool === "add_device").length,
      pipes: plan.steps.filter((step) => step.tool === "add_pipe").length,
    });
    setPlanNotes([...planToNotes(plan), ...plan.notes]);
    const lines = describeSteps(plan.steps);
    setPlanLines(lines);
    push(
      "assistant",
      "由卡片生成的计划（将要执行的动作清单）",
      [plan.summary, ...lines, ...plan.notes, planModeFooter(allowRef.current === true, "")].join("\n"),
    );
  }, [cardDraft, describeSteps, push]);

  /** 🎤 录音 → 服务端转写（A 级）。结果只写进输入框，⛔ 不自动发送。 */
  const toggleRecording = useCallback(async () => {
    if (recording) {
      const handle = recorderRef.current;
      recorderRef.current = null;
      setRecording(false);
      if (!handle) return;
      const audio = await handle.stop();
      if (!audio) {
        push("error", "没有录到音频", "麦克风没送出数据，再试一次。");
        return;
      }
      setAsrMessage("正在转写…");
      const result = await transcribeAudio(audio.blob, "speech.webm", {
        baseUrl: settingsRef.current.baseUrl.trim(),
        apiKey: settingsRef.current.apiKey.trim(),
        model: settingsRef.current.transcribeModel.trim() || "whisper-1",
        language: "zh",
      });
      setAsrMessage("");
      if (!result.ok) {
        push("error", "转写失败", result.error);
        return;
      }
      setInput((prev) => (prev ? `${prev} ${result.text}` : result.text));
      push("info", "语音已转成文字", "已写进输入框，改好再发送。");
      return;
    }
    if (!asrInfo.recordingUsable) {
      push("error", "录音转写不可用", asrInfo.reason);
      return;
    }
    try {
      recorderRef.current = await startRecording();
      setRecording(true);
      setAsrMessage("正在录音…再点一次麦克风结束");
    } catch (error) {
      push("error", "打不开麦克风", msgOf(error));
    }
  }, [asrInfo.recordingUsable, asrInfo.reason, push, recording]);

  /** 内建识别（B 级、零配置）。 */
  const toggleLive = useCallback(() => {
    if (liveOn) {
      liveRef.current?.stop();
      liveRef.current = null;
      setLiveOn(false);
      setAsrMessage("");
      return;
    }
    const started = startLiveRecognition({
      onInterim: (text) => setAsrMessage(`听到：${text}`),
      onFinal: (text) => setInput((prev) => (prev ? `${prev} ${text}` : text)),
      onError: (message) => {
        push("error", "内建识别出错", message);
        setLiveOn(false);
        setAsrMessage("");
      },
      onEnd: () => {
        setLiveOn(false);
        liveRef.current = null;
        setAsrMessage("");
      },
    });
    if (!started.ok) {
      push("error", "内建识别不可用", started.error);
      return;
    }
    liveRef.current = started.handle;
    setLiveOn(true);
  }, [liveOn, push]);

  const bubble = (kind: TimelineKind): string => {
    if (kind === "user") return "border-[#3c5c82] bg-[#182333]";
    if (kind === "assistant") return "border-sgue-line-2 bg-[#101c2c]";
    if (kind === "tool") return "border-[#2b5a45] bg-[#101f18]";
    if (kind === "error") return "border-[#7a3a3a] bg-[#241414]";
    return "border-sgue-line-2 bg-[#0e1725]";
  };

  /* ★ task-176：折叠态**不再自己画右下角那个浮层按钮** —— 入口已搬到顶栏右上区
     （`TopBar.tsx` 的 `.ai-launcher`，同一个 `aria-label="打开 AI 操作工作台"`）。
     开关语义不变：顶栏入口只管开，关闭仍由面板自己的「收起」键负责。 */
  if (!open) return null;

  const submitted = toolRuns.filter((run) => run.ok).length;

  return (
    <div className={PANEL} role="complementary" aria-label="AI 操作工作台">
      <div className="flex shrink-0 items-center justify-between border-b border-sgue-line-2 px-2.5 py-1.5">
        <span>AI 操作工作台</span>
        <span className="flex items-center gap-1.5">
          <button type="button" className={BTN} onClick={() => setSettingsOpen((value) => !value)}>
            设置
          </button>
          <button type="button" className={BTN} onClick={() => setOpen(false)} aria-label="收起面板">
            收起
          </button>
        </span>
      </div>

      {/* ★★ 执行开关（方案 §11.3）—— 默认 OFF；OFF 时点「执行」只回计划模式提示 */}
      <div className="shrink-0 border-b border-sgue-line-2 bg-[#101c2c] px-2.5 py-1.5">
        <label className="flex cursor-pointer items-center gap-1.5">
          <TbInput
            type="checkbox"
            checked={settings.allowExecution}
            onChange={(event: ChangeEvent<HTMLInputElement>) =>
              saveSettings({ allowExecution: event.target.checked })
            }
          />
          <span>允许 AI 执行</span>
          <span className="text-[11px] text-[#8fa6c0]">
            {settings.allowExecution
              ? "（已放行：点「执行」会真的改画布）"
              : "（待整体交付验收后由用户放行）"}
          </span>
        </label>
        <p className={MUTED}>
          {settings.allowExecution
            ? "⚠ 已打开：写类动作会真实落到工程（每步一次撤销）。"
            : `${AI_PLAN_MODE_MESSAGE} —— 文字/语音/优化/出计划/看动作清单都正常，只是不落码。`}
        </p>
      </div>

      {/* ① 对话时间线 */}
      <div
        ref={listRef}
        className="sgue-scroll min-h-0 flex-1 overflow-auto px-2.5 py-2"
        role="log"
        aria-live="polite"
      >
        {timeline.length === 0 ? (
          <p className={MUTED}>说一句话就行，例如「在画布中间放两台循环泵，用液体管线连起来」。</p>
        ) : null}
        {timeline.map((item) => (
          <div key={item.id} className={`mb-1.5 rounded-[5px] border px-2 py-1.5 ${bubble(item.kind)}`}>
            <div className="text-[11px] opacity-80">{item.title}</div>
            {item.body ? <div className="mt-0.5 whitespace-pre-wrap break-words">{item.body}</div> : null}
            {item.hint ? <div className="mt-0.5 text-[11px] opacity-60">{item.hint}</div> : null}
          </div>
        ))}
        {stepInfo ? (
          <p className={MUTED}>
            正在执行第 {stepInfo.step}/{stepInfo.max} 步…
          </p>
        ) : null}
      </div>

      {/* ③ 计划卡 */}
      {plannedCount ? (
        <div className={SECTION}>
          <div className="mb-1">
            计划：将新增 {plannedCount.devices} 个设备 / {plannedCount.pipes} 条管线
          </div>
          {planLines.length > 0 ? (
            <div className="sgue-scroll mb-1 max-h-[150px] overflow-auto rounded-[5px] border border-sgue-line-2 bg-[#0e1725] px-1.5 py-1">
              <div className="text-[11px] opacity-80">将要执行的动作清单（工具名 ＋ 参数 ＋ 影响对象）</div>
              {planLines.map((line, index) => (
                <pre key={index} className="mt-0.5 whitespace-pre-wrap break-words font-sans text-[11px]">
                  {line}
                </pre>
              ))}
            </div>
          ) : null}
          {planNotes.map((note, index) => (
            <p key={index} className={MUTED}>
              {note}
            </p>
          ))}
          <div className="mt-1.5 flex gap-1.5">
            <button
              type="button"
              className={BTN_HOT}
              onClick={() => void runPlan()}
              disabled={busy}
              title={settings.allowExecution ? "真的执行这份计划（每步一次撤销）" : AI_PLAN_MODE_MESSAGE}
            >
              执行
            </button>
            <button type="button" className={BTN} onClick={dropPlan} disabled={busy}>
              放弃
            </button>
          </div>
        </div>
      ) : null}

      {/* 提示词卡片（优化结果，可逐条改） */}
      {card ? (
        <div className={SECTION}>
          <div className="mb-1">提示词卡片（改完再生成计划）</div>
          <ul className="mb-1 list-disc pl-4">
            {cardLines.map((line, index) => (
              <li key={index} className={MUTED}>
                {line}
              </li>
            ))}
          </ul>
          <TbTextArea
            className={`${FIELD} h-[88px] resize-y font-mono`}
            value={cardDraft}
            onChange={(event: ChangeEvent<HTMLTextAreaElement>) => setCardDraft(event.target.value)}
            aria-label="提示词卡片 JSON"
          />
          <div className="mt-1.5 flex gap-1.5">
            <button type="button" className={BTN} onClick={useCard} disabled={busy}>
              按卡片生成计划
            </button>
            <button
              type="button"
              className={BTN}
              onClick={() => {
                setCard(null);
                setCardLines([]);
              }}
            >
              关掉卡片
            </button>
          </div>
        </div>
      ) : null}

      {/* ④ 设置 */}
      {settingsOpen ? (
        <div className={SECTION}>
          <label className="mb-1 block">
            <span className={MUTED}>模型地址 baseUrl（留空 = 默认 DeepSeek）</span>
            <TbInput
              className={FIELD}
              value={settings.baseUrl}
              placeholder="https://api.deepseek.com"
              onChange={(event: ChangeEvent<HTMLInputElement>) => saveSettings({ baseUrl: event.target.value })}
            />
          </label>
          <label className="mb-1 block">
            <span className={MUTED}>模型名 model（留空 = deepseek-chat）</span>
            <TbInput
              className={FIELD}
              value={settings.model}
              placeholder="deepseek-chat"
              onChange={(event: ChangeEvent<HTMLInputElement>) => saveSettings({ model: event.target.value })}
            />
          </label>
          <label className="mb-1 block">
            <span className={MUTED}>API key（留空则用服务端 env）</span>
            <TbInput
              className={FIELD}
              type="password"
              value={settings.apiKey}
              placeholder="sk-…"
              onChange={(event: ChangeEvent<HTMLInputElement>) => saveSettings({ apiKey: event.target.value })}
            />
          </label>
          <label className="mb-1 block">
            <span className={MUTED}>转写模型</span>
            <TbInput
              className={FIELD}
              value={settings.transcribeModel}
              onChange={(event: ChangeEvent<HTMLInputElement>) =>
                saveSettings({ transcribeModel: event.target.value })
              }
            />
          </label>
          <label className="mb-1 flex items-center gap-1.5">
            <TbInput
              type="checkbox"
              checked={settings.tts}
              onChange={(event: ChangeEvent<HTMLInputElement>) => saveSettings({ tts: event.target.checked })}
            />
            <span>语音播报回复{ttsAvailable() ? "" : "（本环境没有 TTS）"}</span>
          </label>
          <label className="mb-1 flex items-center gap-1.5">
            <TbInput
              type="checkbox"
              checked={settings.directExecute}
              onChange={(event: ChangeEvent<HTMLInputElement>) =>
                saveSettings({ directExecute: event.target.checked })
              }
            />
            <span>直接执行（跳过计划卡；⚠ 仍受上面「允许 AI 执行」约束）</span>
          </label>
          <label className="mb-1 flex items-center gap-1.5">
            <TbInput
              type="checkbox"
              checked={settings.transcribeEnabled}
              onChange={(event: ChangeEvent<HTMLInputElement>) =>
                saveSettings({ transcribeEnabled: event.target.checked })
              }
            />
            <span>启用录音转写（A 级）</span>
          </label>
          <p className={MUTED}>
            语音：{TRANSCRIBE_FALLBACK_NOTE}所以默认请用「内建识别」；只有你把 baseUrl 换成确实提供该端点的服务商、并勾上上面这项，录音转写按钮才会亮。
          </p>
          <p className={MUTED}>{asrInfo.reason}</p>
          {settings.apiKey ? (
            <p className="text-[11px] text-[#ff9d9d]">
              密钥存在浏览器（localStorage）—— 公用电脑上别填；优先由服务端代理持有。
            </p>
          ) : (
            <p className={MUTED}>密钥优先放服务端（由后端代理持有），不要填在浏览器里。</p>
          )}
          <p className={MUTED}>暂不可用：{DISABLED_CAPABILITIES.map((item) => item.id).join(" / ")}</p>
        </div>
      ) : null}

      {/* ② 输入区 */}
      <div className={SECTION}>
        {aiUnavailable ? (
          /*
           * 中性提示，不用错误红条：这不是用户操作错了，是后端还没提供端点。
           * 措辞要能让运维一眼知道去哪儿补。
           */
          <p
            role="status"
            className="mb-2 rounded-sgue border border-sgue-line-5 bg-sgue-search px-2 py-1.5 text-[11px] leading-[1.5] text-[#9fb4cc]"
          >
            {aiUnavailable}
          </p>
        ) : null}
        <TbTextArea
          className={`${FIELD} h-[62px] resize-y disabled:opacity-50`}
          value={input}
          placeholder={
            aiUnavailable ? "AI 助手未启用（见上方说明）" : "用大白话说要做什么…（Ctrl+Enter 发送）"
          }
          onChange={(event: ChangeEvent<HTMLTextAreaElement>) => setInput(event.target.value)}
          onKeyDown={onKeyDown}
          aria-label="给 AI 的指令"
          disabled={busy || aiUnavailable !== null}
        />
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            className={recording ? BTN_HOT : BTN}
            onClick={() => void toggleRecording()}
            disabled={busy || !asrInfo.recordingUsable}
            title={asrInfo.recordingUsable ? "录音 → 服务端转写" : asrInfo.reason}
          >
            {recording ? "⏹ 停止录音" : "🎤 录音"}
          </button>
          <button
            type="button"
            className={liveOn ? BTN_HOT : BTN}
            onClick={toggleLive}
            disabled={busy || !asrInfo.speechRecognition}
            title={asrInfo.speechRecognition ? "浏览器内建识别（零配置）" : asrInfo.reason}
          >
            内建识别
          </button>
          <button type="button" className={BTN} onClick={() => void optimise()} disabled={busy}>
            优化
          </button>
          <button type="button" className={BTN_HOT} onClick={send} disabled={busy || aiUnavailable !== null}>
            {busy ? "运行中…" : "发送"}
          </button>
          {busy ? (
            <button type="button" className={BTN} onClick={() => abortRef.current?.abort()}>
              停止
            </button>
          ) : null}
        </div>
        {asrMessage ? <p className={MUTED}>{asrMessage}</p> : null}
        {asrInfo.speechRecognition || asrInfo.recordingUsable ? null : (
          <p className={MUTED}>
            本浏览器语音不可用（录音转写已按 §11.1 回退）：可以打字，或换 Chrome/Edge 用内建识别。
          </p>
        )}
      </div>

      {/* ⑤ 状态行 */}
      <div className="flex shrink-0 items-center justify-between border-t border-sgue-line-2 px-2.5 py-1.5">
        <span className={MUTED}>
          步骤 {stepInfo ? `${stepInfo.step}/${stepInfo.max}` : `0/${AI_MAX_STEPS}`} · 已提交 {submitted} 步
        </span>
        <button
          type="button"
          className={BTN}
          onClick={() => void rollbackTask()}
          disabled={busy || !hasTask}
          title="连按撤销直到回到本次任务开始前"
        >
          撤回本次任务
        </button>
      </div>
    </div>
  );
}

export default AiPanel;

export interface AiPanelSettings {
  baseUrl: string;
  model: string;
  apiKey: string;
  transcribeModel: string;
  /** 语音播报回复。 */
  tts: boolean;
  /** true = 跳过计划卡直接执行（方案 §3 设置项）。⚠ 仍受 `allowExecution` 闸门约束。 */
  directExecute: boolean;
  /** true = 用浏览器内建识别（B 级），false = 录音转写（A 级）。 */
  useBuiltinAsr: boolean;
  /**
   * ★★ 「允许 AI 执行」开关（方案 §11.3）—— **默认 false，且首次进入必须是 false**。
   *
   * OFF ⇒ 点「执行」只回一句计划模式提示，⛔ 绝不调用命令层（不 commit、不改画布、不导出）。
   * 开关可持久化（localStorage），但默认值就是关；⛔ 组件里不存在任何绕过它的执行路径。
   */
  allowExecution: boolean;
  /**
   * A 级录音转写是否启用（默认 false）。方案 §11.1：默认厂商 DeepSeek 未提供
   * `/audio/transcriptions` ⇒ 默认回退到 B 级内建识别，须用户换服务商后显式启用。
   */
  transcribeEnabled: boolean;
}

const DEFAULT_SETTINGS: AiPanelSettings = {
  baseUrl: "",
  model: "",
  apiKey: "${RUNTIME_SECRET}",
  transcribeModel: "whisper-1",
  tts: false,
  directExecute: false,
  useBuiltinAsr: false,
  allowExecution: false,
  transcribeEnabled: false,
};

const SETTINGS_KEY = "sgue-ai-settings";

type TimelineKind = "user" | "assistant" | "tool" | "error" | "info";

interface TimelineItem {
  id: number;
  kind: TimelineKind;
  title: string;
  body?: string;
  /**
   * ★ task-191（`NP-107`）：写后读回降级（`ok: true` ＋ `warning`）的**浅色提示行**。
   * ⛔ 只有真正带 `warning` 的步骤才有这一行；真成功（无 `warning`）时**不许**出现。
   */
  hint?: string;
}
