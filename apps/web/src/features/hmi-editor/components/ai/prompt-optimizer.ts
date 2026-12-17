/**
 * ai/prompt-optimizer.ts — 「AI 操作工作台」的提示词优化（方案 §5「L3」）。
 *
 * 用户说一句口语（「画面上摆三台循环泵，再拉一条液体管线到水箱」），先把它
 * **翻译成结构化卡片**，让人在面板上逐条看/改，⛔ 绝不直接落码。
 *
 * 卡片 → 计划（`cardToPlan`）是**纯函数**，所以离线探针能真跑；
 * 翻译那一步要模型，用注入的 `AiModelCaller`，与 agent-runtime 同一个注入点。
 */

import { SGUE_ARRANGE } from "@idt/hmi-core/model";

import { AI_TOOL_NAMES } from "./tools";
import { buildSystemPrompt, type SgueAiSkillData } from "./skill-data";
import {
  extractJsonObject,
  type AiMessage,
  type AiModelCaller,
  type AiPlan,
  type AiPlanStep,
} from "./agent-runtime";

export interface AiPromptDevice {
  assetId?: string;
  assetQuery?: string;
  count?: number;
  layout?: { mode?: "grid" | "line" | "free"; at?: { x: number; y: number }; spacing?: number };
  name?: string;
}

export interface AiPromptPipe {
  from: string;
  to: string;
  medium?: string;
  style?: string;
}

export interface AiPromptCard {
  intent: string;
  devices: AiPromptDevice[];
  pipes: AiPromptPipe[];
  layers: { name: string; order?: number }[];
  questions: string[];
  confidence: number;
}

const CARD_SHAPE =
  '{"intent":"一句话意图","devices":[{"assetQuery":"素材名关键词","assetId":"有就填","count":3,"layout":{"mode":"grid|line|free","at":{"x":0,"y":0},"spacing":0},"name":"图层名"}],"pipes":[{"from":"起点图层名","to":"终点图层名","medium":"液体铺设","style":"经典发光"}],"layers":[{"name":"图层名","order":0}],"questions":["需要用户澄清的点"],"confidence":0.0}';

/** 口语 → 卡片。**只回卡片，不执行任何工具。** */
export async function optimizePrompt(input: {
  text: string;
  ctxSummary: unknown;
  assetDigest: unknown;
  callModel: AiModelCaller;
  skill?: SgueAiSkillData;
  history?: readonly AiMessage[];
}): Promise<{ ok: true; card: AiPromptCard } | { ok: false; error: string; raw?: string }> {
  const messages: AiMessage[] = [
    { role: "system", content: buildSystemPrompt(input.skill) },
    ...(input.history ?? []),
    {
      role: "user",
      content: [
        "把下面这句话翻译成一张结构化卡片（**只输出 JSON，不要调用工具**）。",
        `用户原话：「${input.text}」`,
        `当前工程摘要：${JSON.stringify(input.ctxSummary)}`,
        `可用素材摘要（名称/分类/id）：${JSON.stringify(input.assetDigest)}`,
        `输出形状：${CARD_SHAPE}`,
        "要求：devices 只填素材名能在摘要里对上的；对不上就写进 questions；",
        "不确定的数就写进 questions，⛔ 不要瞎猜数量；confidence 是 0–1 的自评。",
      ].join("\n"),
    },
  ];
  try {
    const reply = await input.callModel(messages, []);
    const raw = reply.content ?? "";
    if (!raw.trim()) return { ok: false, error: "模型没有返回卡片内容" };
    const parsed = extractJsonObject(raw) as Record<string, unknown>;
    return { ok: true, card: normaliseCard(parsed) };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

function asArray(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.filter((x): x is Record<string, unknown> => Boolean(x) && typeof x === "object")
    : [];
}

/** 容错归一：模型少字段/给错类型都不崩，缺的补默认值。 */
export function normaliseCard(parsed: Record<string, unknown>): AiPromptCard {
  const str = (v: unknown): string | undefined => (typeof v === "string" && v ? v : undefined);
  const num = (v: unknown): number | undefined =>
    typeof v === "number" && Number.isFinite(v) ? v : undefined;
  return {
    intent: str(parsed.intent) ?? "(模型未给出意图)",
    devices: asArray(parsed.devices).map((d) => {
      const layout = d.layout && typeof d.layout === "object" ? (d.layout as Record<string, unknown>) : {};
      const at = layout.at && typeof layout.at === "object" ? (layout.at as Record<string, unknown>) : undefined;
      const mode = str(layout.mode);
      return {
        assetId: str(d.assetId),
        assetQuery: str(d.assetQuery),
        count: num(d.count) ?? 1,
        layout: {
          mode: mode === "grid" || mode === "line" || mode === "free" ? mode : undefined,
          at: at && num(at.x) !== undefined && num(at.y) !== undefined
            ? { x: num(at.x) as number, y: num(at.y) as number }
            : undefined,
          spacing: num(layout.spacing),
        },
        name: str(d.name),
      };
    }),
    pipes: asArray(parsed.pipes)
      .map((p) => ({ from: str(p.from) ?? "", to: str(p.to) ?? "", medium: str(p.medium), style: str(p.style) }))
      .filter((p) => p.from && p.to),
    layers: asArray(parsed.layers).map((l) => ({ name: str(l.name) ?? "", order: num(l.order) })),
    questions: Array.isArray(parsed.questions)
      ? parsed.questions.filter((q): q is string => typeof q === "string")
      : [],
    confidence: Math.max(0, Math.min(1, num(parsed.confidence) ?? 0)),
  };
}

/** 人类可读卡片行（面板按行渲染并可逐条改）。 */
export function renderCardLines(card: AiPromptCard): string[] {
  const lines: string[] = [`意图：${card.intent}（置信度 ${Math.round(card.confidence * 100)}%）`];
  card.devices.forEach((device, index) => {
    const label = device.name ?? device.assetQuery ?? device.assetId ?? "(未指定素材)";
    const layout = device.layout?.mode ?? "grid";
    lines.push(
      `设备 ${index + 1}：${label} × ${device.count ?? 1} 个 · 排布 ${layout}` +
        (device.layout?.at ? ` · 起点 (${device.layout.at.x}, ${device.layout.at.y})` : ""),
    );
  });
  card.pipes.forEach((pipe, index) => {
    lines.push(`管线 ${index + 1}：${pipe.from} → ${pipe.to} · ${pipe.medium ?? "液体铺设"} · ${pipe.style ?? "经典发光"}`);
  });
  card.layers.forEach((layer, index) => {
    lines.push(`图层 ${index + 1}：${layer.name}${layer.order === undefined ? "" : `（顺序 ${layer.order}）`}`);
  });
  for (const question of card.questions) lines.push(`需要确认：${question}`);
  return lines;
}

/** 按排布模式算第 i 个设备的左上角坐标（grid 与产品的 SGUE_ARRANGE 同口径）。 */
export function layoutPosition(
  layout: AiPromptDevice["layout"],
  index: number,
): { x: number; y: number } | undefined {
  const mode = layout?.mode ?? "grid";
  const spacing = layout?.spacing;
  const base = layout?.at ?? { x: SGUE_ARRANGE.left, y: SGUE_ARRANGE.top };
  if (mode === "grid") {
    const stepX = spacing && spacing > 0 ? spacing : SGUE_ARRANGE.stepX;
    const stepY = spacing && spacing > 0 ? spacing : SGUE_ARRANGE.stepY;
    return {
      x: base.x + (index % SGUE_ARRANGE.columns) * stepX,
      y: base.y + Math.floor(index / SGUE_ARRANGE.columns) * stepY,
    };
  }
  if (mode === "line") {
    const stepX = spacing && spacing > 0 ? spacing : SGUE_ARRANGE.stepX;
    return { x: base.x + index * stepX, y: base.y };
  }
  return layout?.at ? { x: layout.at.x, y: layout.at.y } : undefined;
}

/**
 * 卡片 → 计划（纯函数）。面板把计划显示成「将新增 N 个设备 / M 条管线」，
 * 用户点「执行」才走 `executePlan`。
 *
 * 如实记 `notes`：本轮**不能**做的部分（按名称定位管线端点、按名称排图层）
 * 一律写进 notes，⛔ 不假装能做到。
 */
export interface AiCardPlan extends AiPlan {
  /** 本轮**做不到**的部分（如实列出，⛔ 不假装能生成）。 */
  notes: string[];
}

export function cardToPlan(card: AiPromptCard): AiCardPlan {
  const steps: AiPlanStep[] = [];
  const notes: string[] = [];
  /** 名称 → 已算出的中心点（管线端点用）。 */
  const centres = new Map<string, { x: number; y: number }>();
  let deviceIndex = 0;
  for (const device of card.devices) {
    const count = Math.max(1, Math.round(device.count ?? 1));
    for (let i = 0; i < count; i += 1) {
      const position = layoutPosition(device.layout, deviceIndex);
      const args: Record<string, unknown> = {};
      if (device.assetId) args.assetId = device.assetId;
      else if (device.assetQuery) args.assetQuery = device.assetQuery;
      if (device.name) args.name = device.name;
      if (position) {
        args.x = position.x;
        args.y = position.y;
      }
      steps.push({
        tool: "add_device",
        args,
        why: `放置 ${device.name ?? device.assetQuery ?? device.assetId ?? "素材"}（第 ${i + 1}/${count} 个）`,
      });
      if (position) {
        const key = device.name ?? device.assetQuery ?? device.assetId ?? "";
        if (key && !centres.has(key)) centres.set(key, position);
      }
      deviceIndex += 1;
    }
  }
  for (const pipe of card.pipes) {
    const from = centres.get(pipe.from);
    const to = centres.get(pipe.to);
    if (from && to) {
      steps.push({
        tool: "add_pipe",
        args: {
          from,
          to,
          ...(pipe.medium ? { medium: pipe.medium } : {}),
          ...(pipe.style ? { style: pipe.style } : {}),
        },
        why: `${pipe.from} → ${pipe.to} 的管线`,
      });
    } else {
      notes.push(
        `管线「${pipe.from} → ${pipe.to}」没生成步骤：两端要按**对象 id** 或坐标连，` +
          `而本轮计划只能从排布位置推出坐标（${from ? "起点有" : "起点缺"} / ${to ? "终点有" : "终点缺"}）。` +
          "请先放好设备，再说「把 A 和 B 连起来」——那时可以用 read_object 拿 id。",
      );
    }
  }
  for (const layer of card.layers) {
    notes.push(`图层「${layer.name}」暂未生成步骤：图层顺序要按对象 id 调（set_layer_order），计划阶段还拿不到 id。`);
  }
  const valid = steps.filter((step) => AI_TOOL_NAMES.includes(step.tool));
  if (valid.length !== steps.length) notes.push("计划里出现了不可用的工具名，已剔除。");
  return {
    summary: card.intent,
    steps: valid,
    questions: [...card.questions],
    raw: JSON.stringify(card),
    notes,
  };
}
