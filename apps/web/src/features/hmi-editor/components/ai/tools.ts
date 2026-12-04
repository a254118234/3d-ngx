"use client";

/**
 * ai/tools.ts — 「AI 操作工作台」的命令层（方案 §2「L0」）。
 *
 * 三条铁律在本文件里逐条落地：
 *  1. 不合成鼠标/键盘事件 —— 每个工具只写数据；
 *  2. 不新建第二份实现 —— 加设备走 `assetObject`（素材条目的唯一构造点）、
 *     加管线走 `createDrawnPipe`、路径 `d` 走 `pipeObjectPathD`、编组走
 *     `store.group`、自动排布走 `arrangeDevices`，全是产品代码里那一条实现；
 *  3. 每个写操作只经 `store.commit`（或其封装 API）⇒ 一步一 undo，且
 *     **返回值一律是写后读回值**（对象数/坐标/层序），不是"我以为成功了"。
 *
 * 离线可测：本文件只依赖 `@/lib/sgue/{model,pipeline,assets,asset-object,project-json}`
 * —— 五者都不碰 React/DOM（`store` 只作 **类型** 引入）⇒ 探针可用 jiti 直接加载真源码。
 *
 * ⛔ 本文件不得 import `useCanvasEditing.ts` / `store.ts`（运行时）/ 任何 .tsx：
 *    那会把 React 与 window 拖进命令层，离线探针就没法跑真源码了。
 */

import {
  SGUE_ANIMATIONS,
  SGUE_EFFECT_DEFAULTS,
  SGUE_EFFECT_UNIT_SHAPE,
  findAnimationDef,
} from "@idt/hmi-core/animations";
import { SGUE_ASSETS, type SgueAsset } from "@idt/hmi-core/assets";
import initialProjectJson from "@idt/hmi-core/initial-project.json";
import { assetIntrinsicSize, assetObject, inlineAssetBitmap } from "@idt/hmi-core/asset-object";
import {
  SGUE_ARRANGE,
  SGUE_FLOW_STATES,
  SGUE_LINE_CAPS,
  SGUE_PIPE_PRESETS,
  SGUE_PIPE_STYLE_IDS,
  SGUE_PIPE_STYLES,
  SGUE_STATUS_LOCKED_DELETE,
  arrangeDevices as arrangeDevicesInModel,
  autoRoutePoints,
  nextObjectId,
  objectCentre,
  type SgueObject,
  type SguePipeObject,
  type SguePipePreset,
  type SguePipeStyleId,
  type SguePoint,
  type SgueProject,
} from "@idt/hmi-core/model";
import {
  createDrawnPipe,
  pipeObjectPathD,
  resolvePipePoints,
  type AnchorableDevice,
} from "@idt/hmi-core/pipeline";
import {
  importRepairNotice,
  nextEffectId,
  parseProject,
  projectFileName,
  serializeProjectToJson,
  validateImportedProjectShape,
} from "@idt/hmi-core/project-json";
import type { SgueStore } from "@idt/hmi-core/store";

/* ------------------------------------------------------------- 类型与上下文 */

export interface AiToolResult {
  ok: boolean;
  /** 写后读回值 / 读类结果。失败时省略。 */
  data?: unknown;
  /** 人可读的失败原因（面板把它显示在时间线里，⛔ 不静默）。 */
  error?: string;
  /**
   * ★ task-181（`NP-87`）：**写入已生效、只是读回值一时拿不到** —— 不是失败。
   *
   * 与 `error` 互斥：带 `warning` 的结果 `ok` 必为 `true`（面板照常打 ✓），
   * 执行器（`executePlan`）也**不得**因此中断后续步骤。
   */
  warning?: string;
}

/**
 * 工具的运行上下文。
 *
 * `store` 是**只读属性**，由调用方决定怎么给：
 *  · 面板：`get store() { return storeRef.current }` —— React 的渲染快照问题，
 *    工具在 await 之后必须读到**最新**的 store，闭包捕获的旧对象会读到旧 project；
 *  · 离线探针：直接放一个实现了 `SgueStore` 的内存 shim。
 *
 * `settle` 让写类工具在返回读回值之前等一次 React 提交（离线探针可不给）。
 * `viewport` 提供 DOM 实测的视口读数（`read_canvas_metrics` 用；⛔ 不写死尺寸）。
 */
export interface AiToolContext {
  readonly store: SgueStore;
  settle?: () => Promise<void>;
  viewport?: () => AiViewport | null;
  /**
   * **执行闸门**（方案 §11.3）——「允许 AI 执行」开关。
   *
   * 语义（刻意写成这样，⛔ 不要「顺手」改成默认放行）：
   *  · **不传这个字段 = 关闭**（`isExecutionAllowed` 直接返回 false）；
   *  · 只读工具不受影响；**写类工具（`mutating`）一律只回 dry-run 计划**；
   *  · 面板把它接到开关上（默认 OFF、可持久化），探针显式传 `() => true` 才真执行。
   *
   * ⛔ 不存在任何「绕过开关直接执行」的路径：`runAiTool` 是唯一执行入口，
   *    而它读的就是这里；`dryRunAiTool` 永远不执行（也不读开关）。
   */
  allowExecution?: () => boolean;
}

/**
 * 计划模式提示语 —— 方案 §11.3 指定的逐字文案。
 * OFF 时点「执行」只回这一句（⛔ 不得静默），并且**绝不调用命令层**。
 */
export const AI_PLAN_MODE_MESSAGE = "当前为计划模式，尚未开放执行";

/** 闸门判定：**缺省即关闭**（⛔ 不提供默认放行）。抛错也按关闭处理。 */
export function isExecutionAllowed(ctx: AiToolContext): boolean {
  if (!ctx.allowExecution) return false;
  try {
    return ctx.allowExecution() === true;
  } catch {
    return false;
  }
}

/**
 * 干跑计划（dry-run）的返回形状 —— 面板把它渲染成「将要执行的动作清单」
 * （工具名 ＋ 参数 ＋ 影响对象），全程零副作用。
 */
export interface AiDryRunPlan {
  dryRun: true;
  executed: false;
  tool: string;
  args: Record<string, unknown>;
  /** 人可读：将要做什么。 */
  willDo: string;
  /** 影响对象（对象 id 列表；新对象为「待生成」占位说明）。 */
  targets: string[];
  /** 影响面的一句话概括（对象数 +1 / 图层顺序变化 …）。 */
  affects: string;
  note: string;
}

/** DOM 实测读数 —— 面板注入；离线/无 DOM 时为 null（⛔ 不编造 786×681）。 */
export interface AiViewport {
  /** `<svg>` 的 clientWidth/clientHeight（CSS 像素）。 */
  svgWidth: number;
  svgHeight: number;
  /** 当前 viewBox 串（`CanvasScene` 实测）。 */
  viewBox: string;
  /** 屏幕像素 / viewBox 单位 × 100，两轴取小者 = 真实缩放比（`min(盒宽/视宽, 盒高/视高)`）。 */
  zoom: number;
}

/** 面板要如实告诉用户「哪几项现在不可用」—— 引自方案 §2 白名单机制。 */
export const DISABLED_CAPABILITIES = [
  { id: "F8", text: "背景素材放置（背景位图整张透明）暂不可用（正在修）" },
  { id: "F10", text: "94 条位图素材同机制缺陷（正在修）——放置后可能出现整张透明" },
  { id: "F11", text: "17 条素材缺件（正在修）——本工具按运行时探测：取不到图会报错而不是留白" },
  { id: "F9", text: "多选下导出 device-png（正在修）" },
  { id: "V-7", text: "大屏画布自适应未修：读数只反映当前视口，不代表大屏投放效果" },
] as const;

/** 写操作后取新 store 再读数 —— 面板的 live store 由 ref 提供。 */
async function afterWrite(ctx: AiToolContext): Promise<SgueStore> {
  if (ctx.settle) await ctx.settle();
  return ctx.store;
}

/**
 * 写后读回（`task-179` P4 真跑发现）：`afterWrite` 只是"等一帧"，而面板的 store 是
 * **每次渲染推过来的快照**。连续多步写操作时，某一步会读到**写之前**的那份快照 ——
 * 真机正例里 `add_animation` 与 `add_pipe` 都撞上了：对象已经在画布上、图层也多了一行，
 * 而 `store.project.objects` 还停在写前的那一份。
 * 这里按 ~16 ms 一档重试到 ~500 ms；仍读不到就如实返回 undefined（⛔ 不假装成功）。
 *
 * ⛔ 所有「写后读回」都必须走这里：直接用 `afterWrite(ctx).project.objects.find(...)`
 *    在连续写场景里会偶发读不到（`placeAsset` / `addPipe` 原写法即如此，P4 真跑抓到）。
 *
 * ★ task-181（`NP-87` A）：重试**有上界**——`READBACK_TRIES` 档 × `READBACK_INTERVAL_MS`
 *   ≈ 512 ms 封顶（每档还含一次 settle）。⛔ 不许改成 `while (true)`／无界等待：
 *   读不回来要让用户看见一句警告，而不是把面板卡住。
 */
const READBACK_TRIES = 32;
const READBACK_INTERVAL_MS = 16;

async function readBack(ctx: AiToolContext, id: string, tries = READBACK_TRIES): Promise<SgueObject | undefined> {
  let found: SgueObject | undefined;
  for (let i = 0; i < tries; i += 1) {
    const store = await afterWrite(ctx);
    found = store.project.objects.find((o) => o.id === id);
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, READBACK_INTERVAL_MS));
  }
  return found;
}

/**
 * ★ task-181（`NP-87` C）：写后读回的**软**版本。
 *
 * `store.addObject` / `store.updateObject` 同步改的是**真 store**；读回值拿不到只说明
 * React 的渲染快照还没推过来（`AiPanel` 的 store 是每次渲染递过来的快照）。
 * 也就是说「读不回」≠「没写进去」——把前者当失败报 ✗，就是在已经有图层行、工程 JSON
 * 也真落盘的情况下吓用户（`task-177`／`task-178` 5/5 复现的那条假警）。
 *
 * 因此这里**不返回失败**：拿到对象就正常回读回值；`READBACK_TRIES` 档都读不到就回一句
 * `warning`，由调用方放进 `ok:true` 的结果里（面板照常 ✓，执行器继续下一步）。
 */
async function readBackSoft(
  ctx: AiToolContext,
  id: string,
): Promise<{ object?: SgueObject; warning?: string }> {
  const found = await readBack(ctx, id, READBACK_TRIES);
  if (found) return { object: found };
  return {
    warning: `写入已生效，但一时读不回 ${id}（工程快照还没推过来；画布稍后会显示，未回滚、未丢弃）`,
  };
}

/**
 * 稳定的工程指纹 —— 用来做「这一步之后工程回到原样了吗」的等值比较。
 *
 * ⛔ 不能拿 `serializeProjectToJson(project)` 的字符串来比：它每次都会写一个新的
 * `savedAt`（`serializeProject` 生成 wire 时取当前时间）⇒ 同一个工程两次序列化
 * **永不相等**。这个坑在探针里先被 N3 抓到（判据红），随后在面板的「撤回本次任务」
 * 里也确认存在（用它做循环终止条件会一路 undo 到底）。所以等值比较一律走这里。
 */
export function projectFingerprint(project: SgueProject): string {
  return JSON.stringify(project);
}

/* ------------------------------------------------------------------ 参数读取 */

type Args = Record<string, unknown>;

function asString(args: Args, key: string, required = true): string {
  const raw = args[key];
  if (typeof raw === "string" && raw.length > 0) return raw;
  if (!required) return "";
  throw new Error(`参数 ${key} 必须是非空字符串（收到 ${JSON.stringify(raw)}）`);
}

function asNumber(args: Args, key: string, required = true): number | undefined {
  const raw = args[key];
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (raw === undefined || raw === null) {
    if (required) throw new Error(`参数 ${key} 必须是有限数字（未提供）`);
    return undefined;
  }
  throw new Error(`参数 ${key} 必须是有限数字（收到 ${JSON.stringify(raw)}）`);
}

function asStringArray(args: Args, key: string, required = true): string[] {
  const raw = args[key];
  if (Array.isArray(raw) && raw.every((x) => typeof x === "string")) {
    return raw as string[];
  }
  if (raw === undefined && !required) return [];
  throw new Error(`参数 ${key} 必须是字符串数组（收到 ${JSON.stringify(raw)}）`);
}

function asPoint(value: unknown, label: string): SguePoint | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "object") throw new Error(`${label} 必须是 {x,y}（收到 ${JSON.stringify(value)}）`);
  const rec = value as Args;
  const x = rec.x;
  const y = rec.y;
  if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y)) {
    throw new Error(`${label} 的 x/y 必须是有限数字（收到 ${JSON.stringify(value)}）`);
  }
  return { x, y };
}

/* -------------------------------------------------------------------- 小工具 */

/** 可参与吸附/绕障的设备（与 `parseProject` 建表口径一致：隐藏的不算）。 */
function anchorableDevices(objects: readonly SgueObject[]): AnchorableDevice[] {
  return objects
    .filter((o) => (o.kind === "device" || o.kind === "ui") && !o.hidden)
    .map((o) => ({
      id: o.id,
      x: o.x,
      y: o.y,
      width: o.width,
      height: o.height,
      rotation: o.rotation ?? 0,
    }));
}

/**
 * 素材条目查找：id 精确优先，否则按名称模糊，**再否则按分类名**（方案 §11.2：
 * 用户说的「文件夹」＝素材库分类 ⇒ 说「用锅炉」要能落到「锅炉」分类下的素材）。
 * `背景` 类条目另行拒绝（见 F8/F10）。
 */
export interface AssetHit {
  asset: SgueAsset;
  matchedBy: "id" | "name" | "category";
  /** 按名称/分类命中时，本次一共命中几条（面板与模型都能据此判断要不要澄清）。 */
  matchCount: number;
}

function findAsset(args: Args): AssetHit {
  const id = asString(args, "assetId", false);
  if (id) {
    const hit = SGUE_ASSETS.find((a) => a.id === id);
    if (!hit) throw new Error(`素材 id ${id} 不存在（用 list_assets 查可用 id）`);
    return { asset: hit, matchedBy: "id", matchCount: 1 };
  }
  const query = asString(args, "assetQuery", false);
  if (query) {
    const named = SGUE_ASSETS.filter((a) => a.name.includes(query) || a.title.includes(query));
    if (named.length > 0) {
      /* named.length > 0，故 named[0] 必然存在 */
      const preferred = named.find((a) => a.action !== "background") ?? named[0]!;
      return { asset: preferred, matchedBy: "name", matchCount: named.length };
    }
    const byCategory = SGUE_ASSETS.filter((a) => a.category.includes(query));
    if (byCategory.length > 0) {
      const preferred = byCategory.find((a) => a.action !== "background") ?? byCategory[0]!;
      return { asset: preferred, matchedBy: "category", matchCount: byCategory.length };
    }
    throw new Error(`没有名称或分类含「${query}」的素材（用 list_assets 查类别与名称）`);
  }
  throw new Error("必须提供 assetId 或 assetQuery 之一");
}

function layerRow(o: SgueObject, index: number) {
  return {
    index,
    id: o.id,
    name: o.name,
    kind: o.kind,
    hidden: o.hidden === true,
    locked: o.locked === true,
  };
}

function byKindOf(objects: readonly SgueObject[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const o of objects) out[o.kind] = (out[o.kind] ?? 0) + 1;
  return out;
}

/** 管线对象的路径 `d` —— 走画布同一条实现（`pipeObjectPathD`）。 */
function pathOf(pipe: SguePipeObject, devices: readonly AnchorableDevice[]): string {
  if (pipe.points.length < 2 && !pipe.fromId && !pipe.toId) return "";
  return pipeObjectPathD(pipe, devices);
}

/** 统一错误文案。 */
function msg(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/* ============================================================== 写类（9 个） */

/* ---------------------------------------- 工艺设备图元（NP-96 · task-179 P4） */

/**
 * 工艺设备的**图元兜底表** —— 直接复用初始工程自己的 6 台设备
 * （`initial-project.json` 的 `devices[]`，经 `parseProject` 还原成画布对象）。
 *
 * 为什么必须有它：素材库那 166 条**全是 UI 素材**，`findAsset` 找不到「水箱 / 水泵 /
 * 反应釜」这类工艺设备（全库 grep 工艺设备词只命中一条文字素材「循环水泵监控」）⇒
 * 用户说「放一个水箱」时 `add_device` 只能回「没有名称含「水箱」的素材」，
 * 「AI 真正生成一段画面」就等于做不到。
 *
 * ★ 模板就是**画布上那 6 台设备本尊的对象**（同一个 `parseProject` 构造路径）⇒
 *   新对象与它们**键集逐字相同**（含 `kind:"device"` / `role:"process"` /
 *   `contentBounds`），因此能被选中、进图层、进导出面，而不是"长得像设备的另一样东西"。
 */
const EQUIPMENT_ALIASES: Readonly<Record<string, readonly string[]>> = {
  储罐: ["水箱", "水罐", "储液罐", "罐体"],
  过滤器: ["滤器", "过滤罐", "过滤装置"],
  换热器: ["热交换器", "冷却器", "冷凝器"],
  泵站: ["水泵", "泵", "抽水泵", "循环泵"],
  反应釜: ["反应罐", "搅拌罐", "搅拌釜", "反应器"],
  包装线: ["包装机", "灌装线", "输送线", "产线"],
};

interface EquipmentBlueprint {
  name: string;
  aliases: readonly string[];
  /** 形状模板（浅拷贝后换 id / 名称 / 位置 / 尺寸）。 */
  template: SgueObject;
}

const EQUIPMENT_BLUEPRINTS: readonly EquipmentBlueprint[] = parseProject(initialProjectJson)
  .objects.filter((object) => object.kind === "device")
  .map((template) => ({
    name: template.name,
    aliases: EQUIPMENT_ALIASES[template.name] ?? [],
    template,
  }));

/** 按用户说法找工艺设备图元（规范名优先，其次别名，最后子串）。 */
function findEquipment(query: string | undefined): EquipmentBlueprint | null {
  const q = (query ?? "").trim();
  if (!q) return null;
  const exact = EQUIPMENT_BLUEPRINTS.find((b) => b.name === q);
  if (exact) return exact;
  const aliased = EQUIPMENT_BLUEPRINTS.find((b) => b.aliases.some((a) => a === q || q.includes(a)));
  if (aliased) return aliased;
  return EQUIPMENT_BLUEPRINTS.find((b) => b.name.includes(q) || q.includes(b.name)) ?? null;
}

/** 设备名从哪几个参数里取（模型可能写 name / assetQuery / equipment 之一）。 */
function equipmentQuery(args: Args): string {
  return (
    asString(args, "equipment", false) ||
    asString(args, "assetQuery", false) ||
    asString(args, "name", false) ||
    asString(args, "assetId", false) ||
    ""
  );
}

/** 设备目录的一句话清单（提示词与错误文案共用）。 */
function equipmentCatalogue(): string {
  return EQUIPMENT_BLUEPRINTS.map((b) =>
    b.aliases.length > 0 ? `${b.name}（${b.aliases.join("/")}）` : b.name,
  ).join(" / ");
}

/** 放置一个工艺设备图元（模板浅拷贝 ⇒ 键集与画布上那 6 台设备逐字相同）。 */
async function placeEquipment(
  ctx: AiToolContext,
  blueprint: EquipmentBlueprint,
  args: Args,
): Promise<AiToolResult> {
  const template = blueprint.template;
  const width = asNumber(args, "width", false) ?? template.width;
  const height = asNumber(args, "height", false) ?? template.height;
  const canvas = ctx.store.project.canvas;
  const x = asNumber(args, "x", false) ?? canvas.width / 2 - width / 2;
  const y = asNumber(args, "y", false) ?? canvas.height / 2 - height / 2;
  const id = nextObjectId("device");
  const object = {
    ...template,
    id,
    name: asString(args, "name", false) || blueprint.name,
    x,
    y,
    width,
    height,
  } as SgueObject;
  ctx.store.addObject(object);
  // ★ task-181（`NP-87` C）：读不回只是**快照没推过来**，写入是真的 ⇒ 降级成 warning，⛔ 不报 ✗
  const rb = await readBackSoft(ctx, id);
  const read = rb.object ?? object;
  const store = await afterWrite(ctx);
  store.select([id]);
  return {
    ok: true,
    warning: rb.warning,
    data: {
      id: read.id,
      name: read.name,
      kind: read.kind,
      warning: rb.warning,
      x: read.x,
      y: read.y,
      width: read.width,
      height: read.height,
      equipment: blueprint.name,
      /** 键集（升序）—— 供「与手工设备同形」的比对读数。 */
      keys: Object.keys(read).sort().join(","),
      objectCount: store.project.objects.length,
    },
  };
}

async function addEquipment(args: Args, ctx: AiToolContext): Promise<AiToolResult> {
  try {
    const query = equipmentQuery(args);
    const blueprint = findEquipment(query);
    if (!blueprint) {
      throw new Error(`没有名为「${query}」的工艺设备图元；可选：${equipmentCatalogue()}`);
    }
    return await placeEquipment(ctx, blueprint, args);
  } catch (error) {
    return { ok: false, error: msg(error) };
  }
}

/* ------------------------------------------ 动画效果对象（NP-96 · P4） */

/**
 * 造一个动画效果对象 —— 与「工艺库选动画类型 ＋ 在画布上拖出一个矩形」造出来的
 * 是**同一个形状**（逐键复刻 `StudioContext.tsx:158-183 createAnimationObject`）。
 *
 * ⛔ 不 import 那个文件：它是 `"use client"` 组件模块，而本命令层必须保持
 *    无 React / 无 DOM（见本文件头部注释，离线探针靠这一点跑真源码）。
 */
function animationObject(
  name: string,
  region: { x: number; y: number; width: number; height: number },
): SgueObject {
  const def = findAnimationDef(name);
  return {
    id: nextEffectId(),
    kind: "animation",
    name: def?.name ?? name,
    ...region,
    rotation: SGUE_EFFECT_DEFAULTS.rotation,
    opacity: SGUE_EFFECT_DEFAULTS.opacity,
    locked: false,
    hidden: false,
    type: def?.key ?? name,
    region,
    speed: def?.speed ?? 1,
    hue: 0,
    brightness: 1,
    direction: "forward",
    playing: true,
    color: def?.color,
    density: def?.density,
    amplitude: def?.amplitude,
    liquidLevel: SGUE_EFFECT_DEFAULTS.liquidLevel,
    effectDirection: SGUE_EFFECT_DEFAULTS.effectDirection,
    loop: SGUE_EFFECT_DEFAULTS.loop,
    shapePoints: [...SGUE_EFFECT_UNIT_SHAPE],
    removeTranslucentBackground: SGUE_EFFECT_DEFAULTS.removeTranslucentBackground,
  } as SgueObject;
}

/** 动画区域：给了 x/y/w/h 就用，否则画布居中（默认 420×260，与手拖一小块同量级）。 */
function effectRegion(args: Args, ctx: AiToolContext): { x: number; y: number; width: number; height: number } {
  const canvas = ctx.store.project.canvas;
  const width = asNumber(args, "width", false) ?? 420;
  const height = asNumber(args, "height", false) ?? 260;
  const x = asNumber(args, "x", false) ?? canvas.width / 2 - width / 2;
  const y = asNumber(args, "y", false) ?? canvas.height / 2 - height / 2;
  return { x, y, width, height };
}

/** 找动画效果定义（按显示名或 key；找不到给 46 种清单）。 */
function requireAnimation(name: string) {
  const def = findAnimationDef(name);
  if (!def) {
    throw new Error(
      `没有名为「${name}」的动画效果；可选（${SGUE_ANIMATIONS.length} 种）：${SGUE_ANIMATIONS.map((a) => a.name).join(" / ")}`,
    );
  }
  return def;
}

/**
 * ★ `NP-103`（真 key 真机实证）：真模型在同一套工具面里对 `add_equipment`／`add_pipe` 习惯给 `name`，
 * 而本工具原来只认 `type` ⇒ 它自然发 `{name:"液面波动"}` 就撞「参数 type 必须是非空字符串」。
 * 这里把同义参数名统一解析：`type` → `name` → `key` → `animation`，取第一个非空字符串。
 * ⛔ 只做「取值」——`requireAnimation`／`findAnimationDef`／`SGUE_ANIMATIONS` 的语义不动。
 */
function animationArg(args: Args): string {
  for (const key of ["type", "name", "key", "animation"]) {
    const raw = args[key];
    if (typeof raw === "string" && raw.trim().length > 0) return raw;
  }
  throw new Error(
    `参数 type 必须是非空字符串（也可用 name/key/animation 传动画名或 key；收到 ${JSON.stringify(args.type ?? args.name ?? null)}）`,
  );
}

async function addAnimation(args: Args, ctx: AiToolContext): Promise<AiToolResult> {
  try {
    const def = requireAnimation(animationArg(args));
    const region = effectRegion(args, ctx);
    const object = animationObject(def.name, region);
    const id = object.id;
    ctx.store.addObject(object);
    // ★ task-181（`NP-87` C）：读不回降级成 warning（原有的诊断信息并进同一句），⛔ 不报 ✗
    const rb = await readBackSoft(ctx, id);
    const read = rb.object ?? object;
    const seen = await afterWrite(ctx);
    const anims = seen.project.objects.filter((o) => o.kind === "animation");
    const warning = rb.warning
      ? `${rb.warning}；写入对象 id=${object.id} kind=${object.kind} type=${String((object as { type?: unknown }).type)}；` +
        `工程现有 ${seen.project.objects.length} 个对象，animation ${anims.length} 个 [${anims.map((a) => a.id).join(",") || "空"}]`
      : undefined;
    const store = seen;
    store.select([id]);
    return {
      ok: true,
      warning,
      data: {
        id: read.id,
        name: read.name,
        kind: read.kind,
        warning,
        type: def.key,
        family: def.family,
        x: read.x,
        y: read.y,
        width: read.width,
        height: read.height,
        speed: def.speed,
        playing: true,
        keys: Object.keys(read).sort().join(","),
        objectCount: store.project.objects.length,
      },
    };
  } catch (error) {
    return { ok: false, error: msg(error) };
  }
}

/**
 * 放置素材对象 —— `add_device` 与 `add_valve` 共用的核心。
 * 位置缺省时按产品既有行为**居中**（`ResourcePanel.handleActivate` 同口径）。
 */
async function placeAsset(
  ctx: AiToolContext,
  input: { asset: SgueAsset; x?: number; y?: number; width?: number; height?: number; name?: string },
): Promise<AiToolResult> {
  const asset = input.asset;
  const size = assetIntrinsicSize(asset) ?? { width: 160, height: 120 };
  const width = input.width ?? size.width;
  const height = input.height ?? size.height;
  const canvas = ctx.store.project.canvas;
  const x = input.x ?? canvas.width / 2 - width / 2;
  const y = input.y ?? canvas.height / 2 - height / 2;
  const id = nextObjectId("device");
  // 配方 B（F8/F10）：位图条目先内联成 data URL（失败回退原条目 + console.warn）。
  // `placeAsset` 本来就是 async，这一处 `await` 不改变调用契约。
  const created = assetObject({ asset: await inlineAssetBitmap(asset), id, x, y, width, height });
  const object = input.name ? ({ ...created, name: input.name } as SgueObject) : created;
  ctx.store.addObject(object);
  // ★ task-181（`NP-87` C）：同 placeEquipment —— 读不回降级成 warning，⛔ 不报 ✗
  const rb = await readBackSoft(ctx, id);
  const read = rb.object ?? object;
  const store = await afterWrite(ctx);
  store.select([id]);
  return {
    ok: true,
    warning: rb.warning,
    data: {
      id: read.id,
      x: read.x,
      y: read.y,
      width: read.width,
      height: read.height,
      name: read.name,
      assetId: asset.id,
      assetName: asset.name,
      warning: rb.warning,
      objectCount: store.project.objects.length,
    },
  };
}

function withHit(result: AiToolResult, hit: AssetHit): AiToolResult {
  if (!result.ok || !result.data || typeof result.data !== "object") return result;
  return {
    ...result,
    data: { ...(result.data as Record<string, unknown>), matchedBy: hit.matchedBy, matchCount: hit.matchCount },
  };
}

async function addDevice(args: Args, ctx: AiToolContext): Promise<AiToolResult> {
  try {
    let hit: ReturnType<typeof findAsset>;
    try {
      hit = findAsset(args);
    } catch (error) {
      // 素材库找不到 ⇒ 再看工艺设备图元（NP-96）。**素材优先**：素材命中时行为与从前逐字相同。
      const equipment = findEquipment(equipmentQuery(args));
      if (equipment) return await placeEquipment(ctx, equipment, args);
      throw error;
    }
    const asset = hit.asset;
    if (asset.action === "background") {
      return {
        ok: false,
        error: `「${asset.name}」是背景素材，背景放置当前不可用（F8/F10 正在修）。请换 add 类素材。`,
      };
    }
    const placed = await placeAsset(ctx, {
      asset,
      x: asNumber(args, "x", false),
      y: asNumber(args, "y", false),
      width: asNumber(args, "width", false),
      height: asNumber(args, "height", false),
      name: asString(args, "name", false) || undefined,
    });
    return withHit(placed, hit);
  } catch (error) {
    return { ok: false, error: msg(error) };
  }
}

/**
 * 解析 `add_pipe` 的参数（**参数校验的唯一一份**：真实执行与 dry-run 都走它）。
 * 抛错即参数不合法 —— 调用方统一转成 `{ok:false,error}`。
 */
interface PipeRequest {
  start: SguePoint;
  end: SguePoint;
  fromId: string;
  toId: string;
  preset: SguePipePreset;
  styleId: SguePipeStyleId;
  snapped: boolean;
}

function resolvePipeRequest(args: Args, ctx: AiToolContext): PipeRequest {
  const objects = ctx.store.project.objects;
  const fromId = asString(args, "fromId", false);
  const toId = asString(args, "toId", false);
  const fromPoint = asPoint(args.from, "from");
  const toPoint = asPoint(args.to, "to");
  const resolveEnd = (id: string, point: SguePoint | undefined, label: string): SguePoint => {
    if (id) {
      const device = objects.find((o) => o.id === id);
      if (!device) throw new Error(`${label} 的对象 id ${id} 不存在（用 list_layers 查）`);
      return objectCentre(device);
    }
    if (!point) throw new Error(`${label} 必须给 {x,y} 或 ${label}Id 之一`);
    return point;
  };
  const start = resolveEnd(fromId, fromPoint, "from");
  const end = resolveEnd(toId, toPoint, "to");
  // ★ NP-98（task-179 · P2）：零长度管线守卫。真跑与 dry-run **共用这一份校验**，
  //   所以干跑也如实拒绝（不是"永远绿"的假分支）。合法用法两端必然不同点 ⇒ 无条件判。
  const span = Math.hypot(end.x - start.x, end.y - start.y);
  if (span < 1) {
    throw new Error(
      `管线两端 (${start.x},${start.y}) → (${end.x},${end.y}) 重合（长度 ${span.toFixed(2)}，最小 1）：` +
        "这样的管线在画布上不可见、也点不中；请给不同坐标，或改用 fromId/toId 按设备中心走线。",
    );
  }

  const presetLabel = asString(args, "preset", false) || asString(args, "medium", false);
  let preset: SguePipePreset = "液体铺设";
  if (presetLabel) {
    if (!(SGUE_PIPE_PRESETS as readonly string[]).includes(presetLabel)) {
      throw new Error(`管线介质「${presetLabel}」不存在；可选：${SGUE_PIPE_PRESETS.join(" / ")}`);
    }
    preset = presetLabel as SguePipePreset;
  }

  const styleLabel = asString(args, "style", false);
  const styleIndex = styleLabel ? (SGUE_PIPE_STYLES as readonly string[]).indexOf(styleLabel) : -1;
  if (styleLabel && styleIndex < 0) {
    throw new Error(`管线样式「${styleLabel}」不存在；可选：${SGUE_PIPE_STYLES.join(" / ")}`);
  }
  return {
    start,
    end,
    fromId,
    toId,
    preset,
    styleId: styleIndex >= 0 ? SGUE_PIPE_STYLE_IDS[styleIndex]! : "classic",
    snapped: Boolean(fromId && toId),
  };
}

/** 管线参数的一句话人读描述（dry-run 与读回值共用同一套措辞）。 */
function describePipe(request: PipeRequest): string {
  const ends = request.snapped
    ? `${request.fromId} → ${request.toId}（按设备中心自动走线）`
    : `(${request.start.x},${request.start.y}) → (${request.end.x},${request.end.y})`;
  return `${ends}，介质「${request.preset}」，样式 ${request.styleId}`;
}

async function addPipe(args: Args, ctx: AiToolContext): Promise<AiToolResult> {
  try {
    const request = resolvePipeRequest(args, ctx);
    const { start, end, fromId, toId, preset, styleId, snapped } = request;
    const points = snapped ? autoRoutePoints(start, end) : [start, end];
    const pipe = createDrawnPipe({ points, preset, styleId, autoSnap: false });
    if (snapped) {
      pipe.fromId = fromId;
      pipe.toId = toId;
    }
    ctx.store.addObject(pipe);
    // ★ task-181（`NP-87` C）：管线同样 —— 读不回 ≠ 没写进去 ⇒ warning，⛔ 不报 ✗
    const rb = await readBackSoft(ctx, pipe.id);
    const read = (rb.object ?? pipe) as SguePipeObject;
    const store = await afterWrite(ctx);
    store.select([read.id]);
    return {
      ok: true,
      warning: rb.warning,
      data: {
        id: read.id,
        d: pathOf(read, anchorableDevices(store.project.objects)),
        points: read.points.map((p) => ({ x: p.x, y: p.y })),
        fromId: read.fromId ?? null,
        toId: read.toId ?? null,
        warning: rb.warning,
        preset: read.style.preset,
        styleId,
        objectCount: store.project.objects.length,
      },
    };
  } catch (error) {
    return { ok: false, error: msg(error) };
  }
}

/** `add_valve` 的素材查找（名称优先，**退到分类名**，见 §11.2）。 */
function findValveAsset(type: string): AssetHit {
  const usable = SGUE_ASSETS.filter((a) => a.action !== "background");
  const named = usable.filter((a) => a.name.includes(type) || a.title.includes(type));
  if (named.length > 0) return { asset: named[0]!, matchedBy: "name", matchCount: named.length };
  const byCategory = usable.filter((a) => a.category.includes(type));
  if (byCategory.length > 0) return { asset: byCategory[0]!, matchedBy: "category", matchCount: byCategory.length };
  throw new Error(`没有名称或分类含「${type}」的可用素材（用 list_assets 查类别与名称）`);
}

async function addValve(args: Args, ctx: AiToolContext): Promise<AiToolResult> {
  try {
    const type = asString(args, "type");
    const hit = findValveAsset(type);
    const placed = await placeAsset(ctx, {
      asset: hit.asset,
      x: asNumber(args, "x", false),
      y: asNumber(args, "y", false),
      width: asNumber(args, "width", false),
      height: asNumber(args, "height", false),
      name: asString(args, "name", false) || undefined,
    });
    return withHit(placed, hit);
  } catch (error) {
    return { ok: false, error: msg(error) };
  }
}

/* ============================================================== 读类（5 个） */

function readProjectSummary(_args: Args, ctx: AiToolContext): AiToolResult {
  const { project, selection } = ctx.store;
  return {
    ok: true,
    data: {
      objectCount: project.objects.length,
      byKind: byKindOf(project.objects),
      canvas: { w: project.canvas.width, h: project.canvas.height },
      layerOrder: project.objects.map((o, i) => layerRow(o, i)),
      selection: [...selection],
      historyEpoch: ctx.store.historyEpoch,
      canUndo: ctx.store.canUndo,
      canRedo: ctx.store.canRedo,
    },
  };
}

/** 全部类别名 + 条数（**类别＝用户说的「文件夹」**，方案 §11.2）。 */
export function assetCategorySummary(): { category: string; count: number }[] {
  const map = new Map<string, number>();
  for (const a of SGUE_ASSETS) map.set(a.category, (map.get(a.category) ?? 0) + 1);
  return [...map.entries()].map(([category, count]) => ({ category, count }));
}

/**
 * 按「分类名 / 关键词」检索素材（方案 §11.2 覆盖 §2 的 `list_assets`）。
 *
 * `query` 命中**类别名 或 素材名（含标题）**；`category` 仍是精确筛选。
 * 用户说「用锅炉」时，若库里有「锅炉」这个类别，这里就能返回该类别下的候选。
 */
function listAssets(args: Args): AiToolResult {
  const query = asString(args, "query", false);
  const category = asString(args, "category", false);
  const limitRaw = asNumber(args, "limit", false);
  const limit = Math.max(1, Math.min(200, limitRaw ?? 40));
  const nameHit = (a: SgueAsset) => a.name.includes(query) || a.title.includes(query);
  const categoryHit = (a: SgueAsset) => a.category.includes(query);
  const all = SGUE_ASSETS.filter((a) => {
    if (category && a.category !== category) return false;
    if (query && !(nameHit(a) || categoryHit(a))) return false;
    return true;
  });
  const items = all.slice(0, limit).map((a) => {
    const size = assetIntrinsicSize(a);
    return {
      id: a.id,
      name: a.name,
      category: a.category,
      action: a.action,
      kind: a.kind ?? null,
      w: size?.width ?? null,
      h: size?.height ?? null,
      /** `add` 才能放置；`background` 类条目本轮被白名单拒绝（F8/F10）。 */
      usable: a.action !== "background",
      /** 本次命中的是「素材名」还是「类别名」（AI 据此判断要不要澄清）。 */
      matchedBy: query ? (nameHit(a) ? "name" : "category") : null,
    };
  });
  return {
    ok: true,
    data: {
      total: all.length,
      returned: items.length,
      /** 命中「类别名」时把该类别也单列出来，供「用锅炉 ⇒ 锅炉分类」这类解析。 */
      matchedCategories: query && all.length > 0 && !all.some(nameHit)
        ? [...new Set(all.map((a) => a.category))]
        : [],
      categories: assetCategorySummary(),
      items,
    },
  };
}

function listLayers(_args: Args, ctx: AiToolContext): AiToolResult {
  const { project } = ctx.store;
  return {
    ok: true,
    data: {
      count: project.objects.length,
      /** 数组顺序 = 图层顺序，最后一项在最上层（与产品模型一致）。 */
      rows: project.objects.map((o, i) => ({
        ...layerRow(o, i),
        x: o.x,
        y: o.y,
        width: o.width,
        height: o.height,
      })),
    },
  };
}

function readObject(args: Args, ctx: AiToolContext): AiToolResult {
  const id = asString(args, "id");
  const object = ctx.store.project.objects.find((o) => o.id === id);
  if (!object) return { ok: false, error: `对象 ${id} 不存在（用 list_layers 查 id）` };
  const base = {
    id: object.id,
    kind: object.kind,
    name: object.name,
    x: object.x,
    y: object.y,
    width: object.width,
    height: object.height,
    rotation: object.rotation,
    opacity: object.opacity,
    locked: object.locked === true,
    hidden: object.hidden === true,
  };
  if (object.kind === "pipe") {
    const devices = anchorableDevices(ctx.store.project.objects);
    return {
      ok: true,
      data: {
        ...base,
        points: object.points.map((p) => ({ x: p.x, y: p.y })),
        resolvedPoints: resolvePipePoints(object, devices).map((p) => ({ x: p.x, y: p.y })),
        d: pathOf(object, devices),
        fromId: object.fromId ?? null,
        toId: object.toId ?? null,
        preset: object.style.preset,
        styleId: (object.style as { styleId?: string }).styleId ?? null,
        color: object.style.color,
        pipeWidth: object.style.width,
        cornerRadius: object.style.cornerRadius ?? 22,
      },
    };
  }
  if (object.kind === "group") {
    return { ok: true, data: { ...base, members: [...object.children] } };
  }
  if (object.kind === "text") {
    return {
      ok: true,
      data: {
        ...base,
        content: object.content,
        fontSize: object.fontSize,
        fontWeight: object.fontWeight,
        color: object.color,
        align: object.align,
      },
    };
  }
  const device = object as SgueObject & { src?: string; assetId?: string; status?: string };
  return {
    ok: true,
    data: {
      ...base,
      src: device.src ?? null,
      assetId: device.assetId ?? null,
      status: device.status ?? "original",
      role: (object as { role?: string }).role ?? null,
    },
  };
}

function readCanvasMetrics(_args: Args, ctx: AiToolContext): AiToolResult {
  const { canvas } = ctx.store.project;
  const viewport = ctx.viewport ? ctx.viewport() : null;
  return {
    ok: true,
    data: {
      /** 工程里真实的画布尺寸（坐标系的基准，模型值）。 */
      canvas: { width: canvas.width, height: canvas.height },
      presetId: canvas.presetId ?? null,
      background: canvas.background ?? null,
      /** DOM 实测读数 —— 未提供时是 null，⛔ 不填任何写死的默认尺寸。 */
      viewport,
      note: viewport
        ? "viewport 为 DOM 实测值；坐标写在 canvas 坐标系里，不要按 viewport 像素换算。"
        : "viewport 不可用（无 DOM）：只有 canvas 模型尺寸可信。",
      presetGrid: { ...SGUE_ARRANGE },
    },
  };
}

/** `set_object_props` 的白名单 —— 只放「已判绿且有实现」的字段。 */
const PROP_NUM = new Set([
  "x",
  "y",
  "width",
  "height",
  "rotation",
  "opacity",
  "ui.fontSize",
  "ui.fontWeight",
  "ui.letterSpacing",
  "ui.textColorAlpha",
  "ui.fillAlpha",
  "ui.strokeAlpha",
  "ui.strokeWidth",
  "ui.radius",
  "ui.opacity",
  "style.width",
  "style.innerWidth",
  "style.cornerRadius",
  "style.baseOpacity",
  "style.innerOpacity",
  "flow.speed",
  "flow.fillRatio",
]);
const PROP_STR = new Set([
  "name",
  "ui.text",
  "ui.fontFamily",
  "ui.textAlign",
  "ui.textColor",
  "ui.fill",
  "ui.stroke",
  "style.color",
  "style.innerColor",
  "style.cap",
  "flow.stateId",
  "content",
  "color",
  "align",
]);
const PROP_BOOL = new Set(["locked", "hidden"]);
const TEXT_ONLY = new Set(["content", "color", "align"]);
const ENUMS: Record<string, readonly string[]> = {
  "ui.textAlign": ["left", "center", "right"],
  align: ["start", "middle", "end"],
  "style.cap": SGUE_LINE_CAPS,
  "flow.stateId": SGUE_FLOW_STATES.map((s) => s.id),
};

/** `set_object_props` 的校验与归一（**唯一一份**：真实执行与 dry-run 共用）。抛错即不合法。 */
interface PropRequest {
  id: string;
  object: SgueObject;
  patch: Args;
  changed: string[];
}

function resolvePropRequest(args: Args, objects: readonly SgueObject[]): PropRequest {
  const id = asString(args, "id");
  const props = args.props;
  if (!props || typeof props !== "object" || Array.isArray(props)) {
    throw new Error('props 必须是对象（例：{"ui.text":"水泵"}）');
  }
  const object = objects.find((o) => o.id === id);
  if (!object) throw new Error(`对象 ${id} 不存在（用 list_layers 查 id）`);
  const entries = Object.entries(props as Args);
  if (entries.length === 0) throw new Error("props 是空对象，没有任何要改的字段");
  const patch: Args = {};
  const nestedUi: Args = { ...(object.kind === "device" || object.kind === "ui" ? object.ui ?? {} : {}) } as Args;
  const nestedStyle: Args = { ...(object.kind === "pipe" ? object.style : {}) } as Args;
  const nestedFlow: Args = { ...(object.kind === "pipe" ? object.flow : {}) } as Args;
  let touchedUi = false;
  let touchedStyle = false;
  let touchedFlow = false;
  for (const [key, value] of entries) {
    const enumValues = ENUMS[key];
    if (enumValues && (typeof value !== "string" || !enumValues.includes(value))) {
      throw new Error(`${key} 只能是 ${enumValues.join(" / ")}（收到 ${JSON.stringify(value)}）`);
    }
    if (PROP_BOOL.has(key)) {
      if (typeof value !== "boolean") throw new Error(`${key} 必须是布尔值`);
      patch[key] = value;
      continue;
    }
    if (PROP_NUM.has(key)) {
      if (typeof value !== "number" || !Number.isFinite(value)) {
        throw new Error(`${key} 必须是有限数字（收到 ${JSON.stringify(value)}）`);
      }
    } else if (PROP_STR.has(key)) {
      if (typeof value !== "string") {
        throw new Error(`${key} 必须是字符串（收到 ${JSON.stringify(value)}）`);
      }
    } else {
      throw new Error(`字段 ${key} 不在白名单内（本轮只放已判绿的字段；用 read_object 看待改对象的现状）`);
    }
    if (TEXT_ONLY.has(key) && object.kind !== "text") {
      throw new Error(`${key} 只适用于文本对象（当前对象 kind=${object.kind}）`);
    }
    if (key.startsWith("ui.")) {
      if (object.kind !== "device" && object.kind !== "ui") {
        throw new Error(`ui.* 只适用于素材/UI 对象（当前 kind=${object.kind}）`);
      }
      nestedUi[key.slice(3)] = value;
      touchedUi = true;
    } else if (key.startsWith("style.")) {
      if (object.kind !== "pipe") throw new Error(`style.* 只适用于管线（当前 kind=${object.kind}）`);
      nestedStyle[key.slice(6)] = value;
      touchedStyle = true;
    } else if (key.startsWith("flow.")) {
      if (object.kind !== "pipe") throw new Error(`flow.* 只适用于管线（当前 kind=${object.kind}）`);
      nestedFlow[key.slice(5)] = value;
      if (key === "flow.stateId") {
        const hit = SGUE_FLOW_STATES.find((s) => s.id === value);
        if (hit) nestedFlow.state = hit.label;
      }
      touchedFlow = true;
    } else {
      patch[key] = value;
    }
  }
  if (touchedUi) patch.ui = nestedUi;
  if (touchedStyle) patch.style = nestedStyle;
  if (touchedFlow) patch.flow = nestedFlow;
  return { id, object, patch, changed: entries.map(([k]) => k) };
}

async function setObjectProps(args: Args, ctx: AiToolContext): Promise<AiToolResult> {
  try {
    const request = resolvePropRequest(args, ctx.store.project.objects);
    const { id, patch, changed } = request;

    ctx.store.updateObject(id, patch as never);
    // ★ task-181（`NP-87` A＋C）：这里的读回原来只走 `afterWrite` 单次 + `find`（`task-179` P4 之前的口径）
    // ⇒ 补上**有界重试**的 `readBackSoft`；仍读不回时用「改前对象 + 本次 patch」兜底回读值 ——
    // 补丁已经落进真 store，⛔ 不能因为快照没推过来就把它报成失败。
    const rb = await readBackSoft(ctx, id);
    const read = rb.object ?? ({ ...request.object, ...patch } as SgueObject);
    const store = await afterWrite(ctx);
    return {
      ok: true,
      warning: rb.warning,
      data: {
        id,
        changed,
        warning: rb.warning,
        readBack: {
          x: read.x,
          y: read.y,
          width: read.width,
          height: read.height,
          name: read.name,
          opacity: read.opacity,
          locked: read.locked === true,
          hidden: read.hidden === true,
          ...((read.kind === "device" || read.kind === "ui") && read.ui ? { ui: read.ui } : {}),
          ...(read.kind === "text"
            ? { content: read.content, fontSize: read.fontSize, color: read.color, align: read.align }
            : {}),
          ...(read.kind === "pipe"
            ? { style: read.style, flow: read.flow, d: pathOf(read, anchorableDevices(store.project.objects)) }
            : {}),
        },
      },
    };
  } catch (error) {
    return { ok: false, error: msg(error) };
  }
}

const REORDER_WORDS = ["top", "bottom", "up", "down"] as const;

async function setLayerOrder(args: Args, ctx: AiToolContext): Promise<AiToolResult> {
  try {
    const id = asString(args, "id");
    const order = args.order;
    const before = ctx.store;
    if (!before.project.objects.some((o) => o.id === id)) {
      return { ok: false, error: `对象 ${id} 不存在（用 list_layers 查 id）` };
    }
    if (typeof order === "number" && Number.isFinite(order)) {
      const target = Math.max(0, Math.min(before.project.objects.length - 1, Math.round(order)));
      before.commit((p) => {
        const objects = [...p.objects];
        const index = objects.findIndex((o) => o.id === id);
        if (index < 0) return p;
        /* index >= 0 已判，splice 必返回 1 个元素 */
        const [item] = objects.splice(index, 1);
        objects.splice(target, 0, item!);
        return { ...p, objects };
      });
    } else if (typeof order === "string" && (REORDER_WORDS as readonly string[]).includes(order)) {
      before.reorder(id, order as (typeof REORDER_WORDS)[number]);
    } else {
      return {
        ok: false,
        error: `order 必须是数字索引或 ${REORDER_WORDS.join("/")}（收到 ${JSON.stringify(order)}）`,
      };
    }
    const store = await afterWrite(ctx);
    return {
      ok: true,
      data: {
        id,
        index: store.project.objects.findIndex((o) => o.id === id),
        layerCount: store.project.objects.length,
        layerOrder: store.project.objects.map((o) => o.id),
      },
    };
  } catch (error) {
    return { ok: false, error: msg(error) };
  }
}

/**
 * 编组 —— 复用 `store.group`（产品里那**唯一**一份建组实现），⛔ 不在这里写第二份。
 *
 * 代价如实写在返回值里：`store.group` 固定把组命名为「组合 (N 个图层)」，
 * 所以 `name` 参数本轮**不改名**（改名会多推一步历史，违反「一动作一 undo 步」）。
 */
async function groupObjects(args: Args, ctx: AiToolContext): Promise<AiToolResult> {
  try {
    const ids = asStringArray(args, "ids");
    if (ids.length === 0) return { ok: false, error: "ids 是空数组：编组至少需要 2 个对象" };
    const objects = ctx.store.project.objects;
    const missing = ids.filter((id) => !objects.some((o) => o.id === id));
    if (missing.length > 0) return { ok: false, error: `这些 id 不存在：${missing.join(", ")}` };
    if (ids.length < 2) return { ok: false, error: "编组至少需要 2 个对象（store.group 的口径）" };
    const id = ctx.store.group(ids);
    if (!id) return { ok: false, error: "编组失败：store.group 返回 undefined" };
    const store = await afterWrite(ctx);
    const group = store.project.objects.find((o) => o.id === id);
    if (!group || group.kind !== "group") return { ok: false, error: `已建组但读不回组对象 ${id}` };
    const requested = asString(args, "name", false);
    return {
      ok: true,
      data: {
        id,
        name: group.name,
        members: [...group.children],
        memberCount: group.children.length,
        requestedName: requested || null,
        objectCount: store.project.objects.length,
        note: requested
          ? "组名沿用产品既有实现（组合 (N 个图层)）：一次动作只推一步历史，本轮不在编组里改名。"
          : null,
      },
    };
  } catch (error) {
    return { ok: false, error: msg(error) };
  }
}

async function ungroupObject(args: Args, ctx: AiToolContext): Promise<AiToolResult> {
  try {
    const id = asString(args, "id");
    const group = ctx.store.project.objects.find((o) => o.id === id);
    if (!group) return { ok: false, error: `对象 ${id} 不存在（用 list_layers 查 id）` };
    if (group.kind !== "group") return { ok: false, error: `对象 ${id} 不是编组（kind=${group.kind}）` };
    const members = [...group.children];
    ctx.store.ungroup(id);
    const store = await afterWrite(ctx);
    return {
      ok: true,
      data: {
        id,
        members,
        memberCount: members.length,
        groupGone: !store.project.objects.some((o) => o.id === id),
        membersKept: members.every((m) => store.project.objects.some((o) => o.id === m)),
        objectCount: store.project.objects.length,
      },
    };
  } catch (error) {
    return { ok: false, error: msg(error) };
  }
}

async function selectObjects(args: Args, ctx: AiToolContext): Promise<AiToolResult> {
  try {
    const ids = asStringArray(args, "ids");
    const objects = ctx.store.project.objects;
    const missing = ids.filter((id) => !objects.some((o) => o.id === id));
    if (missing.length > 0) return { ok: false, error: `这些 id 不存在：${missing.join(", ")}` };
    ctx.store.select(ids);
    const store = await afterWrite(ctx);
    return {
      ok: true,
      data: { selection: [...store.selection], selectionCount: store.selection.length },
    };
  } catch (error) {
    return { ok: false, error: msg(error) };
  }
}

async function deleteObjects(args: Args, ctx: AiToolContext): Promise<AiToolResult> {
  try {
    const ids = asStringArray(args, "ids");
    if (ids.length === 0) return { ok: false, error: "ids 是空数组：没有要删除的对象" };
    const objects = ctx.store.project.objects;
    const missing = ids.filter((id) => !objects.some((o) => o.id === id));
    if (missing.length > 0) return { ok: false, error: `这些 id 不存在：${missing.join(", ")}` };
    const locked = objects.filter((o) => ids.includes(o.id) && o.locked === true);
    if (locked.length > 0) {
      return {
        ok: false,
        error: `${SGUE_STATUS_LOCKED_DELETE}（锁定：${locked.map((o) => o.id).join(", ")}）`,
      };
    }
    const beforeCount = objects.length;
    ctx.store.removeObjects(ids);
    const store = await afterWrite(ctx);
    return {
      ok: true,
      data: {
        deleted: ids,
        deletedCount: ids.length,
        objectCountBefore: beforeCount,
        objectCount: store.project.objects.length,
        stillPresent: ids.filter((id) => store.project.objects.some((o) => o.id === id)),
      },
    };
  } catch (error) {
    return { ok: false, error: msg(error) };
  }
}

async function undoAction(_args: Args, ctx: AiToolContext): Promise<AiToolResult> {
  const store0 = ctx.store;
  if (!store0.canUndo) return { ok: false, error: "没有可撤销的步骤（canUndo=false）" };
  const snapshot = {
    historyEpochBefore: store0.historyEpoch,
    objectCountBefore: store0.project.objects.length,
    layerOrderBefore: store0.project.objects.map((o) => o.id),
  };
  store0.undo();
  const store = await afterWrite(ctx);
  return {
    ok: true,
    data: {
      ...snapshot,
      historyEpoch: store.historyEpoch,
      historyMoved: store.historyEpoch !== snapshot.historyEpochBefore,
      objectCount: store.project.objects.length,
      layerOrder: store.project.objects.map((o) => o.id),
      canUndo: store.canUndo,
      canRedo: store.canRedo,
    },
  };
}

async function redoAction(_args: Args, ctx: AiToolContext): Promise<AiToolResult> {
  const store0 = ctx.store;
  if (!store0.canRedo) return { ok: false, error: "没有可重做的步骤（canRedo=false）" };
  const epochBefore = store0.historyEpoch;
  store0.redo();
  const store = await afterWrite(ctx);
  return {
    ok: true,
    data: {
      historyEpochBefore: epochBefore,
      historyEpoch: store.historyEpoch,
      historyMoved: store.historyEpoch !== epochBefore,
      objectCount: store.project.objects.length,
      layerOrder: store.project.objects.map((o) => o.id),
      canUndo: store.canUndo,
      canRedo: store.canRedo,
    },
  };
}

/** 自动排布 —— 复用 `arrangeDevices`（只动 process 设备，与产品按钮同口径）。 */
async function arrangeObjects(_args: Args, ctx: AiToolContext): Promise<AiToolResult> {
  const before = new Map(ctx.store.project.objects.map((o) => [o.id, { x: o.x, y: o.y }]));
  ctx.store.commit((p) => ({ ...p, objects: arrangeDevicesInModel(p.objects) }));
  const store = await afterWrite(ctx);
  const moved = store.project.objects
    .filter((o) => {
      const old = before.get(o.id);
      return old && (old.x !== o.x || old.y !== o.y);
    })
    .map((o) => ({ id: o.id, x: o.x, y: o.y }));
  return { ok: true, data: { moved, movedCount: moved.length, grid: { ...SGUE_ARRANGE }, objectCount: store.project.objects.length } };
}

async function saveProjectJson(_args: Args, ctx: AiToolContext): Promise<AiToolResult> {
  try {
    const store = ctx.store;
    const json = serializeProjectToJson(store.project);
    return {
      ok: true,
      data: {
        json,
        bytes: new TextEncoder().encode(json).length,
        fileName: projectFileName(),
        objectCount: store.project.objects.length,
        note: "本工具只回传字符串（下载由面板负责）；产品既有的「保存工程 JSON」按钮不受影响。",
      },
    };
  } catch (error) {
    return { ok: false, error: msg(error) };
  }
}

/**
 * 导入工程 JSON。
 *
 * ⚠ 顺序是刻意的：**先校验、后写**。任何一步失败都直接返回错误，
 * `store.setProject` 根本没被调用 ⇒ 「喂坏 JSON 不破坏工程」是结构保证，不是运气。
 * 导入会清空 undo 栈（与原站 `zn()` 一致），返回值里如实写明。
 */
async function loadProjectJson(args: Args, ctx: AiToolContext): Promise<AiToolResult> {
  try {
    const check = validateImportedProjectShape(args.json);
    if (!check.ok) return check;
    const project = check.project;
    const before = {
      objectCount: ctx.store.project.objects.length,
      historyEpoch: ctx.store.historyEpoch,
    };
    ctx.store.setProject(project, { resetHistory: true });
    const store = await afterWrite(ctx);
    return {
      ok: true,
      data: {
        objectCountBefore: before.objectCount,
        objectCount: store.project.objects.length,
        byKind: byKindOf(store.project.objects),
        canvas: { width: store.project.canvas.width, height: store.project.canvas.height },
        historyEpochBefore: before.historyEpoch,
        historyEpoch: store.historyEpoch,
        canUndo: store.canUndo,
        recognisedKeys: check.recognised,
        // 批54：这次导入自己修了什么（元素跳过／id 重复／组合降级／非有限数…）。
        // ⛔ 只作附带信息：不新增必填字段、不改任何既有字段语义。
        repairs: check.repairs,
        note: "导入清空了 undo 栈（原站 zn() 同口径）⇒ 导入之前的工作无法用 undo 撤回。",
      },
    };
  } catch (error) {
    return { ok: false, error: msg(error) };
  }
}

/* ============================================ dry-run 分支（方案 §11.3 逐工具） */

/**
 * 每个**写类工具**都有一支 dry-run：只说明「将要做什么 ＋ 影响谁」，
 * ⛔ 一个字节都不写 store（不 commit、不改画布、不导出、不改选择）。
 *
 * 参数校验**与真实执行共用同一份 helper**（`findAsset` / `resolvePipeRequest` /
 * `resolvePropRequest`）⇒ dry-run 也会如实拒绝坏参数，不是"永远绿"的假分支。
 */
function dryPlan(
  tool: string,
  args: Args,
  willDo: string,
  targets: string[] = [],
  affects = "",
): AiToolResult {
  return {
    ok: true,
    data: {
      dryRun: true,
      executed: false,
      tool,
      args,
      willDo,
      targets,
      affects: affects || "（未声明影响面）",
      note: AI_PLAN_MODE_MESSAGE,
    } satisfies AiDryRunPlan,
  };
}

function dryError(error: unknown): AiToolResult {
  return { ok: false, error: msg(error) };
}

function dryAddDevice(args: Args, _ctx: AiToolContext): AiToolResult {
  try {
    let hit: ReturnType<typeof findAsset>;
    try {
      hit = findAsset(args);
    } catch (error) {
      // 与 addDevice 同一条兜底（素材优先），保证 dry-run 与真实执行判定一致。
      const equipment = findEquipment(equipmentQuery(args));
      if (equipment) return dryPlaceEquipment("add_device", equipment, args);
      throw error;
    }
    const asset = hit.asset;
    if (asset.action === "background") {
      return {
        ok: false,
        error: `「${asset.name}」是背景素材，背景放置当前不可用（F8/F10 正在修）。请换 add 类素材。`,
      };
    }
    const x = asNumber(args, "x", false);
    const y = asNumber(args, "y", false);
    const where = x !== undefined && y !== undefined ? `(${x},${y})` : "画布居中（产品既有行为）";
    const by = hit.matchedBy === "category" ? "（按素材库分类命中）" : "";
    return dryPlan(
      "add_device",
      args,
      `放置 1 个「${asset.name}」对象${by}，位置 ${where}`,
      [],
      "画布对象数 +1（新增 1 个 device/ui 对象），图层置顶",
    );
  } catch (error) {
    return dryError(error);
  }
}

/** 设备图元的 dry-run 文案（`add_device` 兜底与 `add_equipment` 共用同一份）。 */
function dryPlaceEquipment(tool: string, blueprint: EquipmentBlueprint, args: Args): AiToolResult {
  const x = asNumber(args, "x", false);
  const y = asNumber(args, "y", false);
  const where = x !== undefined && y !== undefined ? `(${x},${y})` : "画布居中（产品既有行为）";
  return dryPlan(
    tool,
    args,
    `放置 1 台工艺设备图元「${blueprint.name}」，位置 ${where}`,
    [],
    "画布对象数 +1（新增 1 个 kind=device / role=process 对象），图层置顶",
  );
}

function dryAddEquipment(args: Args, _ctx: AiToolContext): AiToolResult {
  try {
    const query = equipmentQuery(args);
    const blueprint = findEquipment(query);
    if (!blueprint) {
      throw new Error(`没有名为「${query}」的工艺设备图元；可选：${equipmentCatalogue()}`);
    }
    return dryPlaceEquipment("add_equipment", blueprint, args);
  } catch (error) {
    return dryError(error);
  }
}

function dryAddAnimation(args: Args, ctx: AiToolContext): AiToolResult {
  try {
    // ★ 与执行侧 `addAnimation` 必须同口径（`NP-103`），否则会出现「计划说合法、执行却失败」或反之。
    const def = requireAnimation(animationArg(args));
    const region = effectRegion(args, ctx);
    return dryPlan(
      "add_animation",
      args,
      `放置 1 个动画效果「${def.name}」（type=${def.key}，family=${def.family}），区域 ${region.width}×${region.height} @ (${region.x},${region.y})`,
      [],
      "画布对象数 +1（新增 1 个 kind=animation 对象），图层置顶",
    );
  } catch (error) {
    return dryError(error);
  }
}

function dryAddPipe(args: Args, ctx: AiToolContext): AiToolResult {
  try {
    const request = resolvePipeRequest(args, ctx);
    return dryPlan(
      "add_pipe",
      args,
      `新增 1 条管线：${describePipe(request)}`,
      [request.fromId, request.toId].filter(Boolean),
      "画布对象数 +1（新增 1 条 pipe 对象）",
    );
  } catch (error) {
    return dryError(error);
  }
}

function dryAddValve(args: Args, _ctx: AiToolContext): AiToolResult {
  try {
    const type = asString(args, "type");
    const hit = findValveAsset(type);
    const x = asNumber(args, "x", false);
    const y = asNumber(args, "y", false);
    const where = x !== undefined && y !== undefined ? `(${x},${y})` : "画布居中（产品既有行为）";
    return dryPlan(
      "add_valve",
      args,
      `按名称「${type}」放置 1 个「${hit.asset.name}」，位置 ${where}`,
      [],
      "画布对象数 +1",
    );
  } catch (error) {
    return dryError(error);
  }
}

function drySetObjectProps(args: Args, ctx: AiToolContext): AiToolResult {
  try {
    const request = resolvePropRequest(args, ctx.store.project.objects);
    return dryPlan(
      "set_object_props",
      args,
      `改对象 ${request.id}（${request.object.name}）的 ${request.changed.length} 个字段：${request.changed.join(", ")}`,
      [request.id],
      "该对象属性变化（推进一步历史）",
    );
  } catch (error) {
    return dryError(error);
  }
}

function drySetLayerOrder(args: Args, ctx: AiToolContext): AiToolResult {
  try {
    const id = asString(args, "id");
    const order = args.order;
    if (!ctx.store.project.objects.some((o) => o.id === id)) {
      return { ok: false, error: `对象 ${id} 不存在（用 list_layers 查 id）` };
    }
    if (typeof order === "number" && Number.isFinite(order)) {
      const target = Math.max(0, Math.min(ctx.store.project.objects.length - 1, Math.round(order)));
      return dryPlan("set_layer_order", args, `把对象 ${id} 移到图层索引 ${target}`, [id], "图层顺序变化");
    }
    if (typeof order === "string" && (REORDER_WORDS as readonly string[]).includes(order)) {
      return dryPlan("set_layer_order", args, `把对象 ${id} 按「${order}」调整图层顺序`, [id], "图层顺序变化");
    }
    return {
      ok: false,
      error: `order 必须是数字索引或 ${REORDER_WORDS.join("/")}（收到 ${JSON.stringify(order)}）`,
    };
  } catch (error) {
    return dryError(error);
  }
}

function dryGroupObjects(args: Args, ctx: AiToolContext): AiToolResult {
  try {
    const ids = asStringArray(args, "ids");
    if (ids.length === 0) return { ok: false, error: "ids 是空数组：编组至少需要 2 个对象" };
    const objects = ctx.store.project.objects;
    const missing = ids.filter((id) => !objects.some((o) => o.id === id));
    if (missing.length > 0) return { ok: false, error: `这些 id 不存在：${missing.join(", ")}` };
    if (ids.length < 2) return { ok: false, error: "编组至少需要 2 个对象（store.group 的口径）" };
    return dryPlan(
      "group_objects",
      args,
      `把 ${ids.length} 个对象编成一组（走产品唯一的建组实现）`,
      ids,
      "画布对象数 +1（新增 1 个 group 对象，成员保留）",
    );
  } catch (error) {
    return dryError(error);
  }
}

function dryUngroup(args: Args, ctx: AiToolContext): AiToolResult {
  try {
    const id = asString(args, "id");
    const group = ctx.store.project.objects.find((o) => o.id === id);
    if (!group) return { ok: false, error: `对象 ${id} 不存在（用 list_layers 查 id）` };
    if (group.kind !== "group") return { ok: false, error: `对象 ${id} 不是编组（kind=${group.kind}）` };
    return dryPlan(
      "ungroup",
      args,
      `解散编组 ${id}（只删组对象，${group.children.length} 个成员保留）`,
      [id, ...group.children],
      `画布对象数 -1；成员 ${group.children.length} 个全部保留`,
    );
  } catch (error) {
    return dryError(error);
  }
}

function drySelectObjects(args: Args, ctx: AiToolContext): AiToolResult {
  try {
    const ids = asStringArray(args, "ids");
    const objects = ctx.store.project.objects;
    const missing = ids.filter((id) => !objects.some((o) => o.id === id));
    if (missing.length > 0) return { ok: false, error: `这些 id 不存在：${missing.join(", ")}` };
    return dryPlan(
      "select_objects",
      args,
      ids.length === 0 ? "清空当前选择" : `选中 ${ids.length} 个对象`,
      ids,
      "只改选择集，不改画布对象",
    );
  } catch (error) {
    return dryError(error);
  }
}

function dryDeleteObjects(args: Args, ctx: AiToolContext): AiToolResult {
  try {
    const ids = asStringArray(args, "ids");
    if (ids.length === 0) return { ok: false, error: "ids 是空数组：没有要删除的对象" };
    const objects = ctx.store.project.objects;
    const missing = ids.filter((id) => !objects.some((o) => o.id === id));
    if (missing.length > 0) return { ok: false, error: `这些 id 不存在：${missing.join(", ")}` };
    const locked = objects.filter((o) => ids.includes(o.id) && o.locked === true);
    if (locked.length > 0) {
      return { ok: false, error: `${SGUE_STATUS_LOCKED_DELETE}（锁定：${locked.map((o) => o.id).join(", ")}）` };
    }
    return dryPlan(
      "delete_objects",
      args,
      `删除 ${ids.length} 个对象`,
      ids,
      `画布对象数 -${ids.length}`,
    );
  } catch (error) {
    return dryError(error);
  }
}

/**
 * 导入前的**四道校验**（语法 → 顶层形状 → 解析 → 结果形状）。
 *
 * 批54：实现**整体搬到共用层** `@/lib/sgue/project-json` 的
 * `validateImportedProjectShape`（提示文案逐字不变），导入 UI 与 AI 工具共用同一份
 * ⇒ ⛔ 不会再出现两处漂移。真实执行与 dry-run 仍走同一条路；⛔ 该实现**不碰 store**：
 * 「坏 JSON 不破坏工程」是结构保证。返回的 `repairs` 是「这次导入自己修了什么」的
 * 附带信息（可选消费，⛔ 不是必填字段、不改变既有字段语义）。
 */

function dryUndo(args: Args, ctx: AiToolContext): AiToolResult {
  if (!ctx.store.canUndo) return { ok: false, error: "没有可撤销的步骤（canUndo=false）" };
  return dryPlan("undo", args, "撤销一步（回退到上一个历史状态）", [], "historyEpoch +1；对象数/层序可能变化");
}

function dryRedo(args: Args, ctx: AiToolContext): AiToolResult {
  if (!ctx.store.canRedo) return { ok: false, error: "没有可重做的步骤（canRedo=false）" };
  return dryPlan("redo", args, "重做一步（前进到下一个历史状态）", [], "historyEpoch +1；对象数/层序可能变化");
}

function dryArrange(args: Args, ctx: AiToolContext): AiToolResult {
  const movable = ctx.store.project.objects.filter((o) => o.kind === "device" && !o.locked && o.role !== "ui");
  return dryPlan(
    "arrange_devices",
    args,
    `按 SGUE_ARRANGE 栅格重排 ${movable.length} 个设备（列 ${SGUE_ARRANGE.columns}，起点 ${SGUE_ARRANGE.left},${SGUE_ARRANGE.top}）`,
    movable.map((o) => o.id),
    `这 ${movable.length} 个设备的 x/y 会变化；其它对象不动`,
  );
}

function drySaveProjectJson(args: Args, ctx: AiToolContext): AiToolResult {
  return dryPlan(
    "save_project_json",
    args,
    `把当前工程（${ctx.store.project.objects.length} 个对象）序列化成 JSON 字符串回传（⛔ 不下载、不写文件）`,
    [],
    "只产生一个字符串，工程不变",
  );
}

function dryLoadProjectJson(args: Args, ctx: AiToolContext): AiToolResult {
  try {
    const check = validateImportedProjectShape(args.json);
    if (!check.ok) return check;
    // 批54：dry-run 也回传「会自己修什么」（与真实执行同一份 `repairs` 实现），
    // 但只作**附带信息**塞进既有文案 ⇒ ⛔ 不动 dry-plan 的字段形状。
    const repairNote = importRepairNotice(check.repairs);
    return dryPlan(
      "load_project_json",
      args,
      `用这份 JSON 替换整个工程（${ctx.store.project.objects.length} → ${check.project.objects.length} 个对象）`,
      [],
      repairNote
        ? `整个工程被替换；undo 栈清空（导入前的工作无法再 undo）。导入时会自动修正：${repairNote}`
        : "整个工程被替换；undo 栈清空（导入前的工作无法再 undo）",
    );
  } catch (error) {
    return dryError(error);
  }
}

/* ========================================================= 工具注册表（19） */

export interface AiToolSpec {
  name: string;
  description: string;
  /** JSON Schema（OpenAI `tools[].function.parameters` 同形）。 */
  paramsSchema: Record<string, unknown>;
  /**
   * `true` = 会改工程或工作台状态 ⇒ **受「允许 AI 执行」开关约束**（§11.3）。
   * 只读工具不设此字段（读类随时可调，计划模式下也照常可用）。
   */
  mutating?: boolean;
  /** dry-run 分支：只说明「将要做什么 ＋ 影响谁」，⛔ 永不写 store。 */
  dryRun?: (args: Args, ctx: AiToolContext) => AiToolResult;
  run: (args: Args, ctx: AiToolContext) => Promise<AiToolResult> | AiToolResult;
}

function schema(
  properties: Record<string, unknown>,
  required: string[] = [],
): Record<string, unknown> {
  return { type: "object", properties, required, additionalProperties: false };
}

const POINT_SCHEMA = {
  type: "object",
  properties: { x: { type: "number" }, y: { type: "number" } },
  required: ["x", "y"],
  additionalProperties: false,
};

/** 坐标语义只写一遍，避免每个工具描述各说一套。 */
const COORD_NOTE =
  "坐标系 = 工程画布坐标系（左上角为原点），x/y 是对象**左上角**；不给 x/y 时按产品既有行为居中放置。";

export const AI_TOOLS: AiToolSpec[] = [
  {
    name: "read_project_summary",
    description: "读工程摘要（对象数、按类型计数、画布尺寸、图层顺序、当前选择、历史纪元）。只读。",
    paramsSchema: schema({}),
    run: readProjectSummary,
  },
  {
    name: "list_assets",
    description: "查素材目录（id/名称/分类/是否可放置）。放设备前先用它找 assetId。只读。",
    paramsSchema: schema({
      query: { type: "string", description: "名称/标题包含的关键词" },
      category: { type: "string", description: "背景/动画素材/边框/按钮/标签/图标/文字/SVG 图标" },
      limit: { type: "number", description: "返回条数上限（默认 40，最多 200）" },
    }),
    run: (args) => listAssets(args),
  },
  {
    name: "list_layers",
    description: "读图层行（顺序、名称、类型、可见性、锁定、位置尺寸）。数组顺序即图层顺序，末项在最上层。只读。",
    paramsSchema: schema({}),
    run: listLayers,
  },
  {
    name: "read_object",
    description: "读单个对象全字段（管线含 points/d、编组含 members、文本含 content）。只读。",
    paramsSchema: schema({ id: { type: "string" } }, ["id"]),
    run: readObject,
  },
  {
    name: "read_canvas_metrics",
    description:
      "读画布尺寸与视口实测读数（算坐标前必须先读，⛔ 不要用任何记忆里的固定尺寸）。只读。",
    paramsSchema: schema({}),
    run: readCanvasMetrics,
  },
  {
    name: "add_device",
    description: `添加一个设备/UI 素材对象。${COORD_NOTE} 背景类素材本轮不可放置（会返回明确错误）。`,
    paramsSchema: schema(
      {
        assetId: { type: "string", description: "素材 id（优先用这个）" },
        assetQuery: { type: "string", description: "素材名称关键词（没有 id 时用）" },
        x: { type: "number" },
        y: { type: "number" },
        width: { type: "number" },
        height: { type: "number" },
        name: { type: "string", description: "图层名，默认用素材名" },
      },
      [],
    ),
    run: addDevice,
  },
  {
    name: "add_pipe",
    description: `添加一条管线。两端各给「对象 id」或「坐标」之一；两端都给 id 时按设备中心自动走线（直角绕障）。返回派生的路径 d。`,
    paramsSchema: schema(
      {
        fromId: { type: "string" },
        toId: { type: "string" },
        from: POINT_SCHEMA,
        to: POINT_SCHEMA,
        medium: { type: "string", description: "介质（液体铺设/气体/蒸汽平台/供水预设/回水预设/冷媒预设/污泥预设/药剂预设）" },
        style: { type: "string", description: "样式（如 经典发光/金属管道/霓虹脉冲…共 11 种）" },
      },
      [],
    ),
    run: addPipe,
  },
  {
    name: "add_valve",
    description: `按名称放置阀门类素材（等价于 add_device + 名称查询）。${COORD_NOTE}`,
    paramsSchema: schema(
      {
        type: { type: "string", description: "阀门素材名称关键词，如「闸阀」「球阀」" },
        x: { type: "number" },
        y: { type: "number" },
        width: { type: "number" },
        height: { type: "number" },
        name: { type: "string" },
      },
      ["type"],
    ),
    run: addValve,
  },
  {
    name: "add_equipment",
    description: `按名称放置**工艺设备图元**（水箱/水泵/储罐/过滤器/换热器/反应釜/包装线…）。素材库里只有 UI 素材，工艺设备走内置图元表，形状与画布上原有设备完全一致。可选：${equipmentCatalogue()}。${COORD_NOTE}`,
    paramsSchema: schema(
      {
        equipment: { type: "string", description: "设备名或别名，如「水箱」「水泵」「储罐」「反应釜」" },
        x: { type: "number" },
        y: { type: "number" },
        width: { type: "number" },
        height: { type: "number" },
        name: { type: "string" },
      },
      ["equipment"],
    ),
    run: addEquipment,
  },
  {
    name: "add_animation",
    description: `在画布上放一个**动画效果**（液面波动/液位升降/储罐填充/搅拌混合/水流/风机/蒸汽…共 ${SGUE_ANIMATIONS.length} 种，用中文名或 key；参数名写 type 或 name 都可以）。${COORD_NOTE}`,
    paramsSchema: schema(
      {
        type: { type: "string", description: "动画效果名称或 key，如「液面波动」「level」（与 name 二选一）" },
        name: { type: "string", description: "type 的别名：动画效果名称或 key" },
        key: { type: "string", description: "type 的别名：动画效果的 key，如 level" },
        x: { type: "number" },
        y: { type: "number" },
        width: { type: "number" },
        height: { type: "number" },
      },
      [],
    ),
    run: addAnimation,
  },
  {
    name: "set_object_props",
    description:
      "改对象属性（白名单字段：x/y/width/height/rotation/opacity/name/locked/hidden、ui.*（素材/UI 对象）、style.*/flow.*（管线）、content/color/align（文本））。白名单外的字段会返回错误。",
    paramsSchema: schema({ id: { type: "string" }, props: { type: "object" } }, ["id", "props"]),
    run: setObjectProps,
  },
  {
    name: "set_layer_order",
    description: "调图层顺序。order 可以是数字索引（0 = 最底层）或 top/bottom/up/down。",
    paramsSchema: schema(
      { id: { type: "string" }, order: { description: "数字索引或 top/bottom/up/down" } },
      ["id", "order"],
    ),
    run: setLayerOrder,
  },
  {
    name: "group_objects",
    description: "把 ≥2 个对象编成一组（走产品唯一的建组实现）。组名由既有实现固定。",
    paramsSchema: schema({ ids: { type: "array", items: { type: "string" } }, name: { type: "string" } }, ["ids"]),
    run: groupObjects,
  },
  {
    name: "ungroup",
    description: "解组（只删组对象，成员保留）。",
    paramsSchema: schema({ id: { type: "string" } }, ["id"]),
    run: ungroupObject,
  },
  {
    name: "select_objects",
    description: "设置当前选择（ids 为空数组即清空选择）。",
    paramsSchema: schema({ ids: { type: "array", items: { type: "string" } } }, ["ids"]),
    run: selectObjects,
  },
  {
    name: "delete_objects",
    description: "删除对象。含锁定对象时拒绝并给出提示（与产品状态栏同口径）。",
    paramsSchema: schema({ ids: { type: "array", items: { type: "string" } } }, ["ids"]),
    run: deleteObjects,
  },
  {
    name: "undo",
    description: "撤销一步（返回 historyEpoch 变化与读回值）。",
    paramsSchema: schema({}),
    run: undoAction,
  },
  {
    name: "redo",
    description: "重做一步。",
    paramsSchema: schema({}),
    run: redoAction,
  },
  {
    name: "arrange_devices",
    description: "自动排布设备（走产品的 SGUE_ARRANGE 栅格，只动 process 设备）。",
    paramsSchema: schema({}),
    run: arrangeObjects,
  },
  {
    name: "save_project_json",
    description: "把当前工程序列化成工程 JSON 字符串（只回传，不下载）。",
    paramsSchema: schema({}),
    run: saveProjectJson,
  },
  {
    name: "load_project_json",
    description:
      "导入工程 JSON（先校验后写：坏 JSON 会报错且工程一个字节都不动）。导入会清空 undo 栈。",
    paramsSchema: schema({ json: { type: "string" } }, ["json"]),
    run: loadProjectJson,
  },
];

export const AI_TOOL_NAMES: string[] = AI_TOOLS.map((tool) => tool.name);

/**
 * ★ 执行闸门表（方案 §11.3）：**每一个写类工具**都在这张表里有自己的 dry-run 分支，
 * 且这张表就是「哪些工具会改工程」的**唯一权威**。表里没有的 = 只读工具
 * （不受开关约束 —— 计划模式下读类照常可用）。
 */
const MUTATING_DRY_RUNS: Record<string, (args: Args, ctx: AiToolContext) => AiToolResult> = {
  add_device: dryAddDevice,
  add_pipe: dryAddPipe,
  add_valve: dryAddValve,
  add_equipment: dryAddEquipment,
  add_animation: dryAddAnimation,
  set_object_props: drySetObjectProps,
  set_layer_order: drySetLayerOrder,
  group_objects: dryGroupObjects,
  ungroup: dryUngroup,
  select_objects: drySelectObjects,
  delete_objects: dryDeleteObjects,
  undo: dryUndo,
  redo: dryRedo,
  arrange_devices: dryArrange,
  save_project_json: drySaveProjectJson,
  load_project_json: dryLoadProjectJson,
};

/** 会改工程/工作台状态的工具名（= 受「允许 AI 执行」开关约束的那些）。 */
export const AI_MUTATING_TOOL_NAMES: string[] = Object.keys(MUTATING_DRY_RUNS);

/** 只要出现在闸门表里就算写类 —— ⛔ 不靠工具名前缀或猜。 */
export function isMutatingTool(name: string): boolean {
  return Object.prototype.hasOwnProperty.call(MUTATING_DRY_RUNS, name);
}

/** 把闸门表投影到工具注册表上（单一权威 ⇒ 两处不会漂移）。 */
for (const tool of AI_TOOLS) {
  const dry = MUTATING_DRY_RUNS[tool.name];
  if (dry) {
    tool.mutating = true;
    tool.dryRun = dry;
  }
}

/**
 * `NP-109`（task-194）：**计划阶段的写类工具参数速查**文本。
 *
 * 背景：计划阶段按 `NP-95` 两段式契约**只发只读工具**（`toOpenAiTools(PLAN_READ_TOOL_NAMES)`，
 * 请求里 `tools[]` 恒 5 个）⇒ 写类工具的 `paramsSchema` **不在模型上下文里**。实测（`task-193`
 * b27 真 key）模型只能猜参数形状，猜出 `add_equipment {"equipment":""}`／
 * `add_pipe {"from":{"id":"device-3"}}` 这类形状，3/3 份计划卡在点「执行」前就被预检
 * （`NP-106`／`task-187`）拦下、画布 Δ 全 0 ⇒「AI 真正生成一段画面」不可达。
 *
 * 本函数**逐字段从 `paramsSchema` 自动生成**（键名／类型／必填与否／描述全部照抄 schema）
 * —— 单一权威 ⇒ 谁改了 schema，速查就跟着变，⛔ 不存在第二份会漂移的清单。其后补三段
 * **schema 表达不了**的语义提示（都是真机实撞过的）。
 * ⛔ 本函数**只产文本**：不登记工具、不放宽权限、不改任何既有校验。
 */
export function planToolDigest(): string {
  const lines: string[] = [
    "【写类工具参数速查】计划步骤只能选下面这些工具；它们的函数定义不会出现在本次请求里，" +
      "所以参数名与取值**以本速查为准**（本表由各工具的 paramsSchema 自动生成，⛔ 不要凭记忆猜）。",
  ];
  for (const name of AI_MUTATING_TOOL_NAMES) {
    const spec = AI_TOOLS.find((tool) => tool.name === name);
    if (!spec) continue;
    const schemaObj = spec.paramsSchema as {
      properties?: Record<string, { type?: unknown; description?: unknown }>;
      required?: unknown;
    };
    const props = schemaObj.properties ?? {};
    const required = Array.isArray(schemaObj.required) ? schemaObj.required.map((key) => String(key)) : [];
    lines.push(
      required.length > 0
        ? `■ ${name}〔必填：${required.join("、")}〕`
        : `■ ${name}〔无必填参数，全部可选〕`,
    );
    for (const key of Object.keys(props)) {
      const prop = props[key] ?? {};
      const type = typeof prop.type === "string" ? prop.type : "object";
      const desc =
        typeof prop.description === "string" && prop.description.length > 0 ? `：${prop.description}` : "";
      lines.push(`   · ${key}（${type}，${required.includes(key) ? "必填" : "可选"}）${desc}`);
    }
  }
  lines.push("★ 三个真机实撞的坑（照抄，⛔ 别猜）：");
  lines.push(
    '   ① add_pipe 的**对象引用**要用独立键 fromId／toId（值是设备对象 id，可用 list_layers 读）；' +
      'from／to **只接受坐标** {x,y}。写 from:{"id":"device-3"} 必被拒（报「from 的 x/y 必须是有限数字」）；' +
      "两端**不可重合**（长度 < 1 会被拒）。",
  );
  lines.push(
    `   ② add_equipment 的必填键是 equipment，取值＝内置工艺设备图元（规范名或其别名，任选一个）：${equipmentCatalogue()}。` +
      "⛔ 不要传空串、不要拿 UI 素材名来填。",
  );
  lines.push(
    `   ③ add_animation 的动画名写在 type、name 或 key 任一键里都行，取值：${SGUE_ANIMATIONS.map((a) => a.name).join(" / ")}。`,
  );
  return lines.join("\n");
}

/**
 * OpenAI 兼容的 `tools[]` 载荷（服务端与前端都用它组装请求）。
 *
 * `only` 是 NP-95（计划卡两段式）用的**白名单**：计划路径只发只读工具，
 * 让模型能读现状却够不到写类工具（⛔ 真闸门仍在 `runAiTool`，这里只是不给）。
 */
export function toOpenAiTools(only?: readonly string[]): unknown[] {
  const specs = only ? AI_TOOLS.filter((tool) => only.includes(tool.name)) : AI_TOOLS;
  return specs.map((tool) => ({
    type: "function",
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.paramsSchema,
    },
  }));
}

/**
 * 干跑入口：只说明「将要做什么」，**永远不执行**，也**不读开关**。
 *
 * 面板用它渲染「将要执行的动作清单」（工具名 ＋ 参数 ＋ 影响对象）——因为这条路
 * 在代码上就够不到 `spec.run`，所以不存在"展示清单时顺手把事做了"的可能。
 */
export function dryRunAiTool(name: string, args: Args | undefined, ctx: AiToolContext): AiToolResult {
  const spec = AI_TOOLS.find((tool) => tool.name === name);
  if (!spec) {
    return { ok: false, error: `工具「${name}」不存在；可用：${AI_TOOL_NAMES.join(", ")}` };
  }
  const input = args ?? {};
  if (!spec.dryRun) {
    return dryPlan(name, input, `${name} 是只读工具：直接读现状，不改工程`, [], "无副作用");
  }
  try {
    return spec.dryRun(input, ctx);
  } catch (error) {
    return { ok: false, error: `工具「${name}」干跑抛异常：${msg(error)}` };
  }
}

/**
 * 唯一执行入口 —— 名字不存在时给**可读错误**，⛔ 不抛异常出圈。
 *
 * ★ 闸门在这里（方案 §11.3）：**写类工具 ＋ 开关没开 ⇒ 只回 dry-run 计划**，
 *   此时 `spec.run` 根本不会被调用（不 commit、不改画布、不导出、不落模型变更）。
 *   只读工具不受闸门约束（计划模式下照常可用）。
 */
export async function runAiTool(
  name: string,
  args: Args | undefined,
  ctx: AiToolContext,
): Promise<AiToolResult> {
  const spec = AI_TOOLS.find((tool) => tool.name === name);
  if (!spec) {
    return { ok: false, error: `工具「${name}」不存在；可用：${AI_TOOL_NAMES.join(", ")}` };
  }
  const input = args ?? {};
  if (spec.mutating && !isExecutionAllowed(ctx)) {
    return dryRunAiTool(name, input, ctx);
  }
  try {
    return await spec.run(input, ctx);
  } catch (error) {
    return { ok: false, error: `工具「${name}」执行抛异常：${msg(error)}` };
  }
}
