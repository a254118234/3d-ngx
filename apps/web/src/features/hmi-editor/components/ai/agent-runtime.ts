/**
 * ai/agent-runtime.ts — 「AI 操作工作台」的意图层（方案 §3「L1」）。
 *
 * 循环：用户输入 → 组装 messages → 模型回 tool_calls → 执行工具 → 读回值回灌
 *       → 直到模型不再调工具（done）或到步数上限（max-steps）。
 *
 * ⛔ 本文件**不碰 React / DOM / fetch**：模型调用是**注入**的 `AiModelCaller`。
 *    这么写有两个好处：
 *      ① 客户端与服务端可以用同一个循环（面板直连代理，或将来服务端跑）；
 *      ② 离线探针可以注入假模型，把「步数超上限要停」「工具报错不能整轮崩」
 *         这类判据**真跑**出来，而不是靠嘴说。
 *
 * 人在环（方案 §3）：默认「先出计划卡、用户点执行才落码」⇒ 计划与执行拆成两支：
 *    · `planTask()`   只让模型**列步骤**（不执行任何工具）；
 *    · `executePlan()` 逐步执行计划，每步都记读回值；
 *    · `runAgentTask()` 是「直接执行」模式的循环。
 */

import {
  AI_TOOL_NAMES,
  dryRunAiTool,
  isExecutionAllowed,
  isMutatingTool,
  runAiTool,
  toOpenAiTools,
  planToolDigest,
  type AiToolContext,
  type AiToolResult,
} from "./tools";
import { buildSystemPrompt, type SgueAiSkillData } from "./skill-data";

export const AI_MAX_STEPS = 12;

/**
 * NP-95（task-179 · P3）：计划卡走**两段式** —— 模型可以先调只读工具把现状读清楚，
 * 再输出计划 JSON。只读工具名单由闸门表反向推出（⛔ 不硬编码、不靠前缀猜）。
 */
const PLAN_READ_TOOL_NAMES: string[] = AI_TOOL_NAMES.filter((name) => !isMutatingTool(name));

/** 计划路径最多几次模型调用（读现状 ＋ 出计划；正常用法 1–2 次）。 */
const PLAN_MAX_MODEL_CALLS = 3;

const PLAN_JSON_INSTRUCTION =
  "先用只读工具（read_project_summary / list_assets / list_layers / read_object / read_canvas_metrics）把现状读清楚（需要读就读，不需要就直接出计划），然后**只输出一个 JSON 对象**（不要调用写类工具、不要解释）：" +
  '{"summary":"一句话说明要做什么","steps":[{"tool":"工具名","args":{},"why":"为什么这一步"}],"questions":["需要用户澄清的点"]}。最多 12 步。工具名必须来自允许清单。' +
  "★ steps 里的 args 必须用**读回的真实 id / 名称 / 坐标**，⛔ 不许写「<水箱id>」「<上一步读回的 assetId>」这类占位符。";

const PLAN_RETRY_NOTE = "上一条不是合法 JSON 对象。请**只**输出那一个 JSON 对象，不要任何解释或代码围栏。";

export interface AiToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface AiWireToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}

export interface AiMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: AiWireToolCall[];
  tool_call_id?: string;
}

export interface AiModelReply {
  content: string | null;
  toolCalls: AiToolCall[];
  /** 原始 usage（有就带上，面板状态行显示；没有也不报错）。 */
  usage?: unknown;
}

export type AiModelCaller = (messages: AiMessage[], tools: unknown[]) => Promise<AiModelReply>;

export interface AiToolRun {
  step: number;
  name: string;
  args: Record<string, unknown>;
  ok: boolean;
  error?: string;
  /**
   * ★ task-181（`NP-87`）：工具**成功但有话说** —— 目前只有「写入已生效、读回值一时拿不到」这一种。
   * 带 `warning` 的 run `ok` 必为 `true`，执行器**照常继续**下一步（⛔ 不当中断理由）。
   */
  warning?: string;
  data?: unknown;
}

export interface AiRunHooks {
  onStep?(step: number, maxSteps: number): void;
  onAssistantText?(text: string): void;
  onToolRun?(run: AiToolRun): void;
}

export interface AiRunResult {
  status: "done" | "max-steps" | "error";
  steps: number;
  /** 本次任务新增的消息（不含 system）——面板据此重建时间线。 */
  messages: AiMessage[];
  toolRuns: AiToolRun[];
  text: string;
  error?: string;
}

/* ------------------------------------------------------------------ 消息组装 */

function toWireCalls(calls: readonly AiToolCall[]): AiWireToolCall[] {
  return calls.map((call) => ({
    id: call.id,
    type: "function",
    function: { name: call.name, arguments: JSON.stringify(call.args ?? {}) },
  }));
}

/**
 * 每一步之后附一份工程摘要（方案 §3「每步之间插一次 read_project_summary」）。
 *
 * 实现方式刻意选了「挂进 tool 回复的 `_project` 字段」而不是再发一条消息：
 * OpenAI 协议里一条 `tool_call` 只能有一条回复，凭空多插一条会**违反协议**
 * （重复 tool_call_id），而把摘要并进回复既能被模型读到，又不破坏消息结构。
 */
function withProjectEcho(result: AiToolResult, summary: unknown): string {
  return JSON.stringify({ ...result, _project: summary });
}

function msg(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** 「直接执行」模式的循环（人在环关闭时用）。 */
export async function runAgentTask(input: {
  prompt: string;
  ctx: AiToolContext;
  callModel: AiModelCaller;
  history?: readonly AiMessage[];
  skill?: SgueAiSkillData;
  maxSteps?: number;
  hooks?: AiRunHooks;
}): Promise<AiRunResult> {
  const maxSteps = Math.max(1, Math.min(48, input.maxSteps ?? AI_MAX_STEPS));
  const added: AiMessage[] = [];
  const toolRuns: AiToolRun[] = [];
  let text = "";
  let steps = 0;
  const messages: AiMessage[] = [
    {
      role: "system",
      // NP-94（P1）：提示词跟着**真实授权状态**走 —— 面板打开「允许 AI 执行」时，
      // 模型必须读到「可以直接写」，否则它会照旧拒绝（task-178 r4 的正控失败）。
      content: buildSystemPrompt(input.skill, { executionAllowed: isExecutionAllowed(input.ctx) }),
    },
    ...(input.history ?? []),
    { role: "user", content: input.prompt },
  ];
  added.push({ role: "user", content: input.prompt });
  try {
    for (let step = 1; step <= maxSteps; step += 1) {
      steps = step;
      input.hooks?.onStep?.(step, maxSteps);
      const reply = await input.callModel(messages, toOpenAiTools());
      const assistant: AiMessage = {
        role: "assistant",
        content: reply.content ?? null,
        ...(reply.toolCalls.length > 0 ? { tool_calls: toWireCalls(reply.toolCalls) } : {}),
      };
      messages.push(assistant);
      added.push(assistant);
      if (reply.content) {
        text = reply.content;
        input.hooks?.onAssistantText?.(reply.content);
      }
      if (reply.toolCalls.length === 0) {
        return { status: "done", steps, messages: added, toolRuns, text };
      }
      for (const call of reply.toolCalls) {
        const result = await runAiTool(call.name, call.args, input.ctx);
        const toolRun: AiToolRun = {
          step,
          name: call.name,
          args: call.args ?? {},
          ok: result.ok,
          error: result.error,
          // ★ task-181（`NP-87`）：成功但读回值一时拿不到 ⇒ 只在时间线上提示，⛔ 不影响 ok／后续步骤
          warning: result.warning,
          data: result.data,
        };
        toolRuns.push(toolRun);
        input.hooks?.onToolRun?.(toolRun);
        // 每步之后的工程摘要（方案 §3）—— 并进 tool 回复，见 withProjectEcho 的注释。
        const summary = await runAiTool("read_project_summary", {}, input.ctx);
        const toolMessage: AiMessage = {
          role: "tool",
          tool_call_id: call.id,
          content: withProjectEcho(result, summary.ok ? summary.data : { error: summary.error }),
        };
        messages.push(toolMessage);
        added.push(toolMessage);
      }
    }
    return {
      status: "max-steps",
      steps,
      messages: added,
      toolRuns,
      text,
      error: `已达步数上限 ${maxSteps}，停止；已完成的 ${toolRuns.length} 次工具调用仍留在工程里（可用「撤回本次任务」回退）。`,
    };
  } catch (error) {
    return { status: "error", steps, messages: added, toolRuns, text, error: msg(error) };
  }
}

/* ------------------------------------------------------------ 计划 → 执行 */

export interface AiPlanStep {
  tool: string;
  args: Record<string, unknown>;
  why?: string;
}

export interface AiPlan {
  summary: string;
  steps: AiPlanStep[];
  questions: string[];
  /** 模型原文（面板折叠显示，便于复盘）。 */
  raw: string;
}

/** 从模型文本里抠出第一个 JSON 对象（容忍 ```json 包裹与前后废话）。 */
export function extractJsonObject(text: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  /* 正则只有一个捕获组，命中时 fenced[1] 必然存在 */
  const body = fenced ? fenced[1]! : text;
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("模型回复里找不到 JSON 对象");
  return JSON.parse(body.slice(start, end + 1));
}

/** 从模型文本里抠出计划（容错解析；⛔ 不执行任何工具）。 */
function parsePlan(raw: string): AiPlan {
  const parsed = extractJsonObject(raw) as Record<string, unknown>;
  const rawSteps = Array.isArray(parsed.steps) ? parsed.steps : [];
  const steps: AiPlanStep[] = rawSteps
    .filter((s): s is Record<string, unknown> => Boolean(s) && typeof s === "object")
    .map((s) => ({
      tool: typeof s.tool === "string" ? s.tool : "",
      args: (s.args && typeof s.args === "object" ? s.args : {}) as Record<string, unknown>,
      why: typeof s.why === "string" ? s.why : undefined,
    }));
  const questions = Array.isArray(parsed.questions)
    ? parsed.questions.filter((q): q is string => typeof q === "string")
    : [];
  return {
    summary: typeof parsed.summary === "string" ? parsed.summary : "",
    steps,
    questions,
    raw,
  };
}

/**
 * 计划卡：模型**先读现状**（只读工具），**再列步骤**；一个写类工具都不执行。
 *
 * NP-95（task-179 · P3）两段式：发给模型的 `tools[]` 只含只读工具 ⇒ 计划模式也能
 * 拿到真实 id / 图层 / 画布尺寸，步骤因此**可直接执行**；此前是盲规划，计划里全是
 * 「<水箱id>」这类占位符，执行卡必在第 5 步前后中断（task-178 r1/r2 2/2 复现）。
 *
 * ⛔ 写权限没有放宽：写类工具在这里**既不暴露也不执行** —— 万一模型凭空调它们的
 *    名字，下面回一条拒绝消息，而不是 `runAiTool`（真闸门仍在 `runAiTool` 里）。
 */
export async function planTask(input: {
  prompt: string;
  ctx: AiToolContext;
  callModel: AiModelCaller;
  history?: readonly AiMessage[];
  skill?: SgueAiSkillData;
}): Promise<{ ok: true; plan: AiPlan } | { ok: false; error: string; raw?: string }> {
  const messages: AiMessage[] = [
    { role: "system", content: buildSystemPrompt(input.skill, { executionAllowed: false }) },
    ...(input.history ?? []),
    { role: "user", content: input.prompt },
    // NP-109（task-194）：计划阶段按 NP-95 契约**不发写类工具** ⇒ 它们的 paramsSchema 不在
    // 模型上下文里，模型只能猜参数形状（真 key 3/3 实撞：add_equipment{equipment:""}、
    // add_pipe{from:{id:"device-3"}}）。这里补一份**由 paramsSchema 自动生成**的参数速查。
    // ⛔ 请求里的 tools[] 仍是 5 个只读工具（契约不变），本条只是提示词文本。
    { role: "user", content: planToolDigest() },
    { role: "user", content: PLAN_JSON_INSTRUCTION },
  ];
  let lastRaw = "";
  try {
    for (let attempt = 0; attempt < PLAN_MAX_MODEL_CALLS; attempt += 1) {
      const reply = await input.callModel(messages, toOpenAiTools(PLAN_READ_TOOL_NAMES));
      const calls = reply.toolCalls ?? [];
      if (calls.length > 0) {
        messages.push({
          role: "assistant",
          content: reply.content ?? null,
          tool_calls: toWireCalls(calls),
        });
        for (const call of calls) {
          const result: AiToolResult = isMutatingTool(call.name)
            ? {
                ok: false,
                error: `计划模式下「${call.name}」是写类工具：不会执行，也没有读回值。请只调只读工具，或直接输出计划 JSON。`,
              }
            : await runAiTool(call.name, call.args, input.ctx);
          messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(result) });
        }
        continue;
      }
      const raw = reply.content ?? "";
      if (!raw.trim()) {
        if (attempt + 1 >= PLAN_MAX_MODEL_CALLS) return { ok: false, error: "模型没有返回计划文本" };
        messages.push({ role: "user", content: PLAN_RETRY_NOTE });
        continue;
      }
      lastRaw = raw;
      try {
        return { ok: true, plan: parsePlan(raw) };
      } catch (error) {
        if (attempt + 1 >= PLAN_MAX_MODEL_CALLS) return { ok: false, error: msg(error), raw };
        messages.push({ role: "assistant", content: raw });
        messages.push({ role: "user", content: PLAN_RETRY_NOTE });
      }
    }
    return {
      ok: false,
      error: `计划生成用了 ${PLAN_MAX_MODEL_CALLS} 次模型调用仍未拿到 JSON 计划`,
      raw: lastRaw,
    };
  } catch (error) {
    return { ok: false, error: msg(error) };
  }
}

/**
 * 执行计划卡 —— **先全量预检、再逐步跑**（人在环，宁可停下让用户看，不连锁）。
 *
 * NP-106（task-187）：开跑前用工具自己的 dry-run（`dryRunAiTool`，与面板计划卡同一入口）
 * 对每一步跑一遍；**任一步参数不合法 ⇒ 一步都不执行**（`steps: 0`／`toolRuns: []`），
 * 错误文案形如「计划未执行：第 N 步参数不合法：…」⇒ 不再把工程留成半成品。
 * 预检通过后逐步执行；**真写失败**仍遇错即停（不连锁），并把已提交步骤的对象 id 一并报出。
 * 超过步数上限时只跑前 N 步并返回 `max-steps`，⛔ 已跑完的步骤不会被撤销。
 */
export async function executePlan(input: {
  /** 只用到 `steps`（计划卡的 raw/summary 不参与执行）。 */
  plan: { steps: readonly AiPlanStep[] };
  ctx: AiToolContext;
  maxSteps?: number;
  hooks?: AiRunHooks;
}): Promise<AiRunResult> {
  const maxSteps = Math.max(1, Math.min(48, input.maxSteps ?? AI_MAX_STEPS));
  const toolRuns: AiToolRun[] = [];
  const steps = input.plan.steps.slice(0, maxSteps);
  // ★ task-187（NP-106）：**执行前全量预检** —— 只要任一步参数不合法，就**一步都不执行**。
  //
  // 事由（`task-184` 真 key 实测 ⑥/⑦）：计划卡在点「执行」**之前**就已经把第 4 步标成
  // 「⛔ 参数不合法：参数 type 必须是非空字符串（收到 undefined）」（面板 `describeSteps`
  // 用 dry-run 渲染），但 `executePlan` 照旧逐步往下跑 ⇒ 前 3 步**真落进工程**（水箱／水泵／
  // 管线进画布），第 4 步才中断，留下**半成品**（状态栏「0 个动画」），用户得自己回滚。
  //
  // 办法：复用**工具自己的 dry-run**（与面板计划卡同一个入口 `dryRunAiTool`，
  // ⛔ 不自造第二套校验器 —— 那会与真执行的校验漂移）。它跑的是与真执行同一份参数校验，
  // 但既不 commit、也不改画布、也不读授权开关。全部通过才进下面的执行循环。
  //
  // 副作用口径：预检失败 ⇒ `steps: 0` ＋ `toolRuns: []` ⇒ 面板时间线上**一个成功步骤都没有**，
  // 计划卡本身仍在（`AiPanel` 的状态不被清），用户可改参数后重发。
  const rejected = steps
    .map((step, index) => ({
      index,
      name: step.tool,
      dry: dryRunAiTool(step.tool, step.args, input.ctx),
    }))
    .find((entry) => !entry.dry.ok);
  if (rejected) {
    return {
      status: "error",
      steps: 0,
      messages: [],
      toolRuns: [],
      text: "",
      error:
        `计划未执行：第 ${rejected.index + 1} 步参数不合法：${rejected.dry.error ?? "未知原因"}` +
        `（工具「${rejected.name}」；一步都没落进工程，计划卡仍在，可改参数后重发）`,
    };
  }
  for (let index = 0; index < steps.length; index += 1) {
    /* index 受 steps.length 约束 */
    const step = steps[index]!;
    input.hooks?.onStep?.(index + 1, maxSteps);
    const result = await runAiTool(step.tool, step.args, input.ctx);
    const toolRun: AiToolRun = {
      step: index + 1,
      name: step.tool,
      args: step.args,
      ok: result.ok,
      error: result.error,
      // ★ task-181（`NP-87`）：`ok:true ＋ warning`（写入已生效、读回值一时拿不到）**不算失败**，
      // 只是把这句提示带到时间线上，⛔ 绝不走下面的中断分支。
      warning: result.warning,
      data: result.data,
    };
    toolRuns.push(toolRun);
    input.hooks?.onToolRun?.(toolRun);
    if (!result.ok) {
      // ★ task-187（NP-106）：预检已放行，所以这里是**真写失败**（不是参数不合法）⇒ 不做自动回滚
      //   （`undo` 语义风险大，需另卡裁定），但必须把「已经落了什么」讲清楚：列出已成功步骤的
      //   对象 id，用户才知道该撤哪些（原文案只说「前 N 步保留在工程里」，不知道撤什么）。
      const committed = toolRuns
        .filter((run) => run.ok)
        .map((run) => (run.data as { id?: unknown } | undefined)?.id)
        .filter((id): id is string => typeof id === "string");
      return {
        status: "error",
        steps: index + 1,
        messages: [],
        toolRuns,
        text: "",
        error:
          `第 ${index + 1} 步「${step.tool}」失败：${result.error ?? "未知原因"}` +
          `（已停在此处：已提交 ${index} 步、留在工程里` +
          (committed.length > 0 ? `：${committed.join("、")}` : "") +
          "；可点「撤回本次任务」回退）",
      };
    }
  }
  const truncated = input.plan.steps.length > maxSteps;
  return {
    status: truncated ? "max-steps" : "done",
    steps: steps.length,
    messages: [],
    toolRuns,
    text: "",
    error: truncated
      ? `计划共 ${input.plan.steps.length} 步，超过上限 ${maxSteps}：只执行了前 ${maxSteps} 步。`
      : undefined,
  };
}
