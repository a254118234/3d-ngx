"use client";

/**
 * CanvasScene — the 工艺画面 SVG, STORE-DRIVEN.
 *
 * Before P2 this component drew the captured scene snapshot directly. It now
 * renders `store.project.objects`, so every panel that writes the store (the
 * inspector, the layer list, the clipboards) moves what is on screen.
 *
 * The store is seeded by `useSgueStore` from the REAL project file the live site
 * exports (`initial-project.json`) — this component seeds nothing, and it keeps
 * no private copy of the scene either: hit boxes come from the loader's
 * `contentBounds`, pipe routing from `fromId`/`toId`.
 *
 * Layer order = array order (index 0 = bottom). The project file's `layerOrder`
 * already puts the four pipes before the eleven devices, matching the live SVG.
 *
 * Rendering rules taken straight from the live DOM
 * (`behavior/T2-canvas-interaction.md`):
 *
 *  · a device is "selected" via its HIT RECT's `stroke` / `fill`, never a class;
 *  · a pipe is the only object using `class="pipe selected"`; its
 *    `path.pipe-selection-outline` lives inside `g.pipe`, while the edit handles
 *    live in a TOP-LEVEL `g.pipe-edit-nodes` — both only while 选择 is active;
 *  · a group is a BARE `<g>` (no class, no data attributes) inserted before
 *    every `g.pipe`, so grouped objects sit below the pipes;
 *  · the four resize handles live INSIDE the object's own `<g>`, so a rotated
 *    object rotates its handles with it.
 *
 * Pipe painting is delegated to the P4 engine (`buildPipeVisual`), which covers
 * all 11 styles plus the fill, valve and colour-segment layers and both arrow
 * treatments — so an inspector change is visible on the canvas.
 */

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent,
  type ReactElement,
} from "react";

import { SGUE_ASSETS } from "@idt/hmi-core/assets";
import { nextObjectId, type SgueAnimationObject, type SgueObject, type SguePoint, type SgueUiStyle } from "@idt/hmi-core/model";
import { assetIntrinsicSize, assetObject, inlineAssetBitmap } from "@idt/hmi-core/asset-object";
import { DECLARED_BOX_RATIO_GATE_PCT, fitIntoBox, probeNaturalSize } from "@idt/hmi-core/asset-fit";
import {
  buildPipeVisual,
  pipeObjectPathD,
  type AnchorableDevice,
} from "@idt/hmi-core/pipeline";
import {
  canvasBackdrop,
  SGUE_CANVAS_DEFS,
  type SceneRect,
} from "@idt/hmi-core/scene";
import { uiRenderHref } from "@idt/hmi-core/ui-render";

import { AnimationEffectGroup } from "./AnimationLayer";
import { PipelineDrawing, PipeShape } from "./PipelineDrawing";
import { createAnimationObject, LIQUID_DRAW_KEY, useStudio } from "./StudioContext";
import { useHmiBindingStore } from "../stores/binding.store";
import {
  evaluateScadaSymbolState,
  formatScadaBoundText,
  useHmiLiveTelemetry,
} from "./useHmiLiveTelemetry";
import {
  DRAFT_DASH,
  DRAFT_FILL,
  DRAFT_RX,
  DRAFT_STROKE,
  DRAFT_STROKE_WIDTH,
  GROUP_BOX_DASH,
  GROUP_BOX_FILL,
  GROUP_BOX_FILTER,
  GROUP_BOX_STROKE,
  HANDLE_FILL,
  HANDLE_RX,
  HANDLE_STROKE,
  HANDLE_STROKE_WIDTH,
  contentBoxOf,
  handleRects,
  HIT_FILL,
  HIT_RX,
  HIT_STROKE,
  hitBoxOf,
  NODE_GUIDE_DASH,
  NODE_GUIDE_STROKE,
  NODE_GUIDE_WIDTH,
  NODE_HIT_R,
  NODE_LABEL_DX,
  NODE_LABEL_DY,
  NODE_LABEL_FILL,
  NODE_MARKER_FILL,
  NODE_MARKER_R,
  NODE_MARKER_STROKE,
  NODE_MARKER_WIDTH,
  objectCenter,
  pipeNodePositions,
  RESIZE_CORNERS,
  SELECT_FILL,
  SELECT_STROKE,
  resolveSceneObjects,
  useCanvasEditing,
  type CanvasRect,
  type ResizeCorner,
} from "./useCanvasEditing";

type SvgValue = string | number | undefined;
type SvgProps = Record<string, SvgValue>;

function backdropProps(rect: SceneRect): SvgProps {
  return {
    x: rect.x,
    y: rect.y,
    width: rect.width,
    height: rect.height,
    rx: rect.rx,
    ry: rect.ry,
    fill: rect.fill,
    stroke: rect.stroke,
    strokeWidth: rect["stroke-width"],
    strokeDasharray: rect["stroke-dasharray"],
    opacity: rect.opacity,
  };
}

function defsInner(defs: string): string {
  return defs.replace(/^\s*<defs[^>]*>/, "").replace(/<\/defs>\s*$/, "");
}

/**
 * 设备状态 → 画布 `<image>` 上的 `filter` 引用（H117）。
 *
 * 上游把 filter 直接拼进设备 SVG 字符串（bundle @587647 逐字）：
 *   `function ic(e){return e.status&&e.status!=='original'?`url(#device-status-${e.status})`:void 0}`
 *   `function ac(e){let t=ic(e);return t?` filter="${t}"`:``…}`
 * 而克隆这边四个 filter **只有定义没有写入点** —— `src/lib/sgue/scene.ts:59 SGUE_CANVAS_DEFS`
 * 与 `src/lib/sgue/export/svg.ts:45-48` 都定义了 `device-status-red/green/yellow/gray`，
 * 但 `src/**` 里没有任何地方把 `url(#device-status-*)` 写到设备上（`pipeline.ts:1026`
 * 的 `steel-${pipe.id}` 是管线钢影，与设备状态无关）。
 * 后果（构建 #4 两端真机读数）：点色板后上游画布出现
 * `image[filter="url(#device-status-red|green|yellow|gray)"]`（`objId=device-0`），
 * 点「原色」引用消失；克隆 5/5 全空。这里补上这个唯一的写入点。
 *
 * 取值口径与上游逐字相同：`undefined`（未设 / `original`）⇒ 不输出该属性；
 * 其余四个键 ⇒ `url(#device-status-<键>)`。`:316` 的模型注释也写明
 * 「The live app reads `(Ht.status ?? 'original') === e`」。
 */
function deviceStatusFilter(object: SgueObject): string | undefined {
  const status = object.kind === "device" || object.kind === "ui" ? object.status : undefined;
  return status && status !== "original" ? `url(#device-status-${status})` : undefined;
}

const HANDLE_CURSOR: Record<ResizeCorner, string> = {
  nw: "nwse-resize",
  ne: "nesw-resize",
  sw: "nesw-resize",
  se: "nwse-resize",
};

/* ------------------------------------------------------------- handle glow */

/**
 * 手柄光晕（原站 `.device-resize-handle` 的**类级** `filter`；克隆此前 computed =
 * `none`）。只能内联补 —— `globals.css` 属别腿在制品（`⛔` 不许碰），且全仓没有该
 * 类的 CSS 规则（只有 `ExportMenu.tsx:71/78` 的预览隐藏规则与 `export/svg.ts:277`
 * 的剥离名单）。类级 ⇒ 设备档方框柄一并受益；动画档手柄已换成
 * `circle.shape-node`（不在此列，且原站圆点 computed 也是 `none`）。
 */
const HANDLE_GLOW = "drop-shadow(rgba(16, 207, 233, 0.7) 0 0 7px)";

/* ----------------------------------------- animation selection tier (L2-C1) */

/**
 * 动画档的选中涂装（原站 `.effect-object > .effect-selection` 逐值）。设备档沿用
 * `useCanvasEditing.ts:57-58` 的 `SELECT_FILL`/`SELECT_STROKE`（`⛔` 不动），只有
 * 动画档走这一套：填充分档、描边分档、手柄换圆点、外加效果名标签。
 *
 * `fill` 必须写字面量 `rgba(19, 215, 255, 0.05)` —— 写成 `#13d7ff0d` 时 computed
 * 会变成 `0.0509803`（规格 §F13 ⑥：字面量与 computed 都要报）。
 */
const ANIM_SELECTION_FILL = "rgba(19, 215, 255, 0.05)";
const ANIM_SELECTION_STROKE = "rgb(22, 216, 245)";
const ANIM_SELECTION_STROKE_WIDTH = 2;
const ANIM_SELECTION_DASH = "8 6";
const ANIM_GRIP_R = 8;
const ANIM_GRIP_FILL = "rgb(234, 252, 255)";
const ANIM_GRIP_STROKE = "rgb(13, 210, 237)";
const ANIM_GRIP_STROKE_WIDTH = 3;
const ANIM_GRIP_CURSOR = "crosshair";
/** 原站圆点子序 `nw → ne → se → sw`（克隆 `RESIZE_CORNERS` 是 `nw ne sw se`）。 */
const ANIM_GRIP_ORDER: readonly ResizeCorner[] = ["nw", "ne", "se", "sw"];
const ANIM_LABEL_DX = 8;
const ANIM_LABEL_DY = -10;
const ANIM_LABEL_FILL = "rgb(84, 239, 255)";
const ANIM_LABEL_STROKE = "rgb(7, 16, 31)";
const ANIM_LABEL_STROKE_WIDTH = 4;
const ANIM_LABEL_FONT_SIZE = 14;
const ANIM_LABEL_FONT_WEIGHT = 700;
const ANIM_TIER_CURSOR = "move";

/** 本体几何（`+0`）→ 原站命中 `polygon` 的 `pts` 字面量（`x,y x,y x,y x,y`）。 */
function bodyPolygonPoints(rect: CanvasRect): string {
  return (
    `${rect.x},${rect.y} ` +
    `${rect.x + rect.width},${rect.y} ` +
    `${rect.x + rect.width},${rect.y + rect.height} ` +
    `${rect.x},${rect.y + rect.height}`
  );
}

/* ------------------------------------------------------- inline text (H128) */

type InlineTextEditorProps = {
  ui: SgueUiStyle;
  width: number;
  height: number;
  onCommit: (value: string) => void;
  /** `H159`（V1）：每次输入把草稿写回父层 ref（父层提交时不读 DOM/焦点）。 */
  onDraftChange: (value: string) => void;
  onClose: () => void;
};

/**
 * 画布内联文字编辑框（H128）—— 上游组件 `ae` 的逐字复刻
 * （`vendor/index-D5ygHA-v.js:16`；`vendor/cjk-strings.txt:553` 同文案）。
 *
 * 逐字行为（照抄，⛔ 不「改进」）：
 *   · 挂载即 `focus()`，光标落到末尾（`setSelectionRange(len, len)`）；
 *   · `blur` ⇒ **提交并关闭**；`Ctrl/Cmd+Enter` ⇒ **提交并关闭**；
 *     `Esc` ⇒ **只关闭、不提交**；**单独 Enter ⇒ 换行**（不 preventDefault）；
 *   · `isComposing`（中文输入法组字中）时不判 Esc/Enter；
 *   · 指针与双击事件一律 `stopPropagation()`，不吃画布手势（拖拽/框选）；
 *   · 一次性提交闸：blur 跟在 Esc 后面时不会再提交一次。
 *
 * 样式 = 上游 `.canvas-inline-text{…}` 的等价物。Q2 裁定（Lead 2026-10-03）：
 * 用 Tailwind arbitrary ＋ inline style，⛔ 不写 `src/app/globals.css`；逐字 CSS
 * 对等不是判据，**判据 = 几何 + 行为**。`canvas-inline-text` 这个 token 逐字保留
 * 在 `classList` 里（判据按 class 取，Q1），⛔ 不补 `id`。
 */
function InlineTextEditor({ ui, width, height, onCommit, onDraftChange, onClose }: InlineTextEditorProps) {
  const [value, setValue] = useState(ui.text ?? "");
  const ref = useRef<HTMLTextAreaElement | null>(null);
  const settledRef = useRef(false);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    element.focus();
    element.setSelectionRange(element.value.length, element.value.length);
  }, []);

  const settle = (commit: boolean) => {
    if (settledRef.current) return;
    settledRef.current = true;
    if (commit) onCommit(value);
    onClose();
  };

  // 上游 `u = e.fontSize || 20`、`d = u * 1.2`、`f = 行数`、`paddingTop = max(0,(h-d*f)/2)`。
  const fontSize = ui.fontSize || 20;
  const lines = value.split("\n").length;

  return (
    <textarea
      ref={ref}
      aria-label="直接编辑画布文字"
      className="canvas-inline-text box-border block resize-none rounded-none outline-none m-0 p-0 overflow-auto select-text caret-[#20d7ff] bg-[#1441551f] border border-dashed border-[#20d7ff]"
      value={value}
      spellCheck={false}
      style={{
        // 上游 `ae` 的 `style:{width:t,height:n,…}` —— 尺寸用**画布单位**（对象盒），
        // 由所在 `<svg>` 的缩放把它变成屏幕像素（真机 124×28 = 220×50 × 786/1400）。
        width,
        height,
        fontSize,
        fontFamily: ui.fontFamily || "Microsoft YaHei,Arial,sans-serif",
        fontWeight: ui.fontWeight || 400,
        textAlign: (ui.textAlign as CSSProperties["textAlign"]) || "center",
        letterSpacing: ui.letterSpacing || 0,
        lineHeight: 1.2,
        paddingTop: Math.max(0, (height - fontSize * 1.2 * lines) / 2),
        color: ui.textColor || "#e1f2ff",
      }}
      onChange={(event) => {
        setValue(event.target.value);
        /*
         * `H159`（V1）：每次输入把草稿写回父层的 `inlineDraftRef`。提交**不看 DOM、
         * 不看焦点** —— 编辑态下点画布空白时，第 5) 空白框选分支的
         * `preventDefault()` 会拦住兼容 `mousedown`，本框不会 blur，父层却已在
         * `onPointerDown` 开头按这个草稿提交了。
         */
        onDraftChange(event.target.value);
      }}
      onBlur={() => settle(true)}
      onPointerDown={(event) => event.stopPropagation()}
      onPointerMove={(event) => event.stopPropagation()}
      onPointerUp={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.nativeEvent.isComposing) return;
        if (event.key === "Escape") {
          event.preventDefault();
          settle(false);
          return;
        }
        if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
          event.preventDefault();
          settle(true);
        }
      }}
    />
  );
}

/**
 * Canvas units — EUCLIDEAN radius, direction independent (`task-80`, live 2 遍逐格):
 * `dx² + dy² < 12²` from the FIRST node is the live page's 点击起点 = 完成 gesture,
 * i.e. the same commit as the 完成液体绘制 button. Live readings: d = 11 六向全完成、
 * d = 12 六向全不完成、斜向 11.9 命中 / 12.0 不命中 ⇒ 圆判据（方形会拒斜向 (8,8)）。
 */
export const LIQUID_FIRST_NODE_HIT = 12;

/**
 * 节点数未满 `LIQUID_COMMIT_MIN_DRAWS`(3) 时按 Enter / 画布空白右键的回执（`task-82`，
 * 原站逐字原文）。原站此时键本身就是 DIS：给这条回执、**不动会话**（节点数逐格不变、
 * 动画 0）；克隆此前会把已画节点**整段清空**且完全没有回执（b17 实测 `19-C1-enter`：
 * 节点 1→0、状态栏仍停在 `LIQUID_REGION_NOTICE`）—— 根因是焦点还在 液体绘制 tile 上、
 * Enter 的默认激活又点了一次它（与 task-80 修的差异 #4 同族），故此处必须
 * `preventDefault()` 阻断，而不是挪焦点。
 */
export const LIQUID_REGION_MIN_NODES_NOTICE = "液体区域至少需要 3 个节点";

/**
 * 液体绘制 的**顶点拖动**会话（批59 P1 顶点自由拖动）。
 *
 * `initial` 是按下那一刻的**整套盒四值 ＋ 形状快照**：位移要按这个（未变的）框反归一，
 * 松手时若 live 值丢了也用它兜底。`frames` 数的是「本手势真的动过几帧」——只按下不动
 * （frames = 0）不提交，于是不产生一条空撤销记录。
 *
 * 活站逐字对照（bundle `_150tasks\...\live-index-*.js`）：单顶点拖动 = `shapePoints` 的
 * **第 index 项**被换成新归一坐标（`shapePoints: Ls(a).map((t,n) => n === Xe.nodeIndex ? e : t)`），
 * **盒四值逐值不变**（`x/y/w/h` 只做分母，`Math.max(1, a.w)`），clamp 到 0..1。
 */
type LiquidNodeDrag = {
  id: string;
  index: number;
  frames: number;
  initial: Pick<SgueAnimationObject, "x" | "y" | "width" | "height" | "rotation" | "shapePoints">;
};

/**
 * 「点击起点 = 完成」的命中判据：**只对 `starts[0]`**（第一个起笔点）判、欧氏距离、严格
 * 小于半径。抽成纯函数是为了让它能**离线逐值验证**（`CanvasScene` 的手势本体需要真实
 * DOM ＋ 可逆 CTM，离线挂不起来；`task-80` 验收要求斜向 / 边界逐值可测）。
 */
export function liquidHitsFirstNode(
  point: SguePoint,
  starts: readonly SguePoint[],
): boolean {
  const first = starts[0];
  if (!first) return false;
  const dx = point.x - first.x;
  const dy = point.y - first.y;
  return dx * dx + dy * dy < LIQUID_FIRST_NODE_HIT * LIQUID_FIRST_NODE_HIT;
}

export function CanvasScene() {
  const {
    store,
    tool,
    effect,
    backdrop,
    setSelection,
    setTool,
    liquidArmed,
    armLiquidRegion,
    liquidStarts,
    canCommitLiquid,
    commitLiquidRegion,
    undoLiquidNode,
    resetLiquidRegion,
    setStatusMessage,
  } = useStudio();
  const svgRef = useRef<SVGSVGElement | null>(null);
  /**
   * 液体绘制 的**起笔点**（画布坐标，取整）：每次拖拽在按下的一刻记一次，提交时
   * 的区域 = 这三个点的包围盒（`liquidRegionOfStarts`，task-65）。
   *
   * Why here and not from the hook: `useCanvasEditing` reports the NORMALISED drag
   * rectangle (`onAnimateRegion`), and a normalised box cannot say which corner the
   * drag started at — (200,300)→(520,420) and (520,420)→(200,300) arrive as the same
   * rect. The hook keeps the real start in its gesture but does not expose it.
   */
  const liquidStartRef = useRef<SguePoint | null>(null);

  /**
   * True once THIS gesture has already been registered as a node. A DRAG is
   * registered by `handleAnimateRegion` (the hook calls back only for rects bigger
   * than 1×1); a plain CLICK never reaches that callback, so `onPointerUp` adds that
   * node itself — this flag is what keeps ONE gesture from counting twice (task-73 B:
   * 画布单击 +1、拖拽 +1).
   */
  const liquidCountedRef = useRef(false);
  /* 液体绘制 顶点拖动会话（批59）：见模块级 `LiquidNodeDrag` 的口径。 */
  const liquidNodeDragRef = useRef<LiquidNodeDrag | null>(null);
  /* 命中判据与半径：模块级 `LIQUID_FIRST_NODE_HIT` / `liquidHitsFirstNode()`（见文件头）。 */

  /**
   * The pressed point of a drag, in canvas units, via `getScreenCTM()` — the same
   * mapping `useCanvasEditing.toCanvas` spells out by hand (its V-7 note pins `k`
   * to `getScreenCTM().a`, i.e. that CTM IS the definition), so this is not a
   * second, drifting copy of the letterbox math. Rounded like every other region
   * number on this canvas.
   */
  const readCanvasPoint = (event: React.PointerEvent<SVGElement>): SguePoint | null => {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return null;
    try {
      const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(ctm.inverse());
      return { x: Math.round(point.x), y: Math.round(point.y) };
    } catch {
      /* un-invertible CTM (zero-sized canvas) — no 起笔点 to record */
      return null;
    }
  };

  /**
   * 绘制动画 — the rectangle dragged on the canvas becomes the effect object.
   *
   * The live page creates it on RELEASE; clicking a library animation button
   * only arms the tool (its 动画 count stays 0 until a region is drawn), which is
   * exactly what the panel's own hint text describes.
   *
   * 液体绘制 is the ONE exception (§3.1 of 修复批2-侦察发现-20261003.md): its drag
   * only REGISTERS the drag, and the object appears when the left rail's
   * 「完成液体绘制」 key is pressed — so this branch creates nothing and the 动画
   * count stays 0 until then. What it registers is the drag's 起笔点, NOT this
   * rectangle (task-65): the live region is the bounding box of the three drags'
   * start points, no padding, so a rectangle-only rule lands on a different box.
   */
  const handleAnimateRegion = useCallback(
    (rect: CanvasRect) => {
      if (liquidArmed) {
        /*
         * The fallback (this rect's top-left) can only be reached when the press
         * was never seen — an un-invertible CTM, i.e. a zero-sized canvas. The
         * ordinary path always has the 起笔点: the `onPointerDown` wrapper below
         * runs before the hook's own handler.
         */
        const start = liquidStartRef.current ?? { x: Math.round(rect.x), y: Math.round(rect.y) };
        liquidStartRef.current = null;
        /* this gesture is now a registered node — `onPointerUp` must not add a second */
        liquidCountedRef.current = true;
        armLiquidRegion(start);
        return;
      }
      const region = {
        x: Math.round(rect.x),
        y: Math.round(rect.y),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      };
      const object = createAnimationObject(effect, region);
      store.addObject(object);
      store.select([object.id]);
      /*
       * …and leave 绘制模式, exactly like the live page: the same drag repeated
       * adds no second object (it lands as an ordinary selection drag instead).
       */
      setTool("select");
    },
    [effect, store, liquidArmed, armLiquidRegion, setTool],
  );

  const editing = useCanvasEditing(store, svgRef, tool, handleAnimateRegion);

  /**
   * 液体绘制 的三个键盘手势 (task-73 Phase B, measured on the live site):
   *
   *   Enter      ≡ pressing 「完成液体绘制」 (动画 0→1, status 液体区域已创建，可继续拖动每个控制点)
   *                —— 节点数 < LIQUID_COMMIT_MIN_DRAWS 时只给 `液体区域至少需要 3 个节点`
   *                回执，键仍 DIS、节点数逐格不变、会话存活 (task-82；同一规则也适用于画布空白右键)
   *   Backspace  = 撤回一步 and STAY in 绘制模式 (node count −1, the key may go back to disabled)
   *   Esc        = 取消 and leave 绘制模式 (the key disappears, the canvas stops counting)
   *
   * Enter/Backspace/Esc are inert for every OTHER tool: `useCanvasEditing`'s own window
   * handler deliberately implements neither (see its @2509 comment — the live page does
   * nothing with them outside a draw), so this listener is gated on `liquidArmed` and
   * never touches the inline text editor's keys (textarea @248).
   */
  useEffect(() => {
    if (!liquidArmed) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.isContentEditable ||
          target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT")
      ) {
        return;
      }
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === "Enter") {
        /* 「三条手势与按钮完全等同」 — and the button is disabled below the gate. */
        if (canCommitLiquid) {
          /* The 液体绘制 tile keeps DOM focus after being clicked, so without this the
             browser's default Enter activation would click that tile again, re-arm a FRESH
             empty session and bring the key back as disabled — measured on the rebuilt
             clone (real-mouse step 12-B-enter-post) and NOT what the live page does, where
             Enter leaves 绘制模式 exactly like the button does. */
          event.preventDefault();
          commitLiquidRegion();
          return;
        }
        /* 节点数 < LIQUID_COMMIT_MIN_DRAWS（含 0 个，task-82）：原站给
           `液体区域至少需要 3 个节点` 且**键保持 DIS、节点数逐格不变、动画 0**。
           `preventDefault()` 在这里同样是必须的 —— 否则焦点还在 液体绘制 tile 上时，
           Enter 的默认激活会再点一次那个 tile（`handleEffect` ⇒ `resetLiquidRegion`），
           把已画的节点整段抹掉（b17 实测 19-C1-enter: 节点 1→0、零回执）。 */
        event.preventDefault();
        setStatusMessage(LIQUID_REGION_MIN_NODES_NOTICE);
        return;
      }
      if (event.key === "Backspace") {
        event.preventDefault();
        undoLiquidNode();
        return;
      }
      if (event.key === "Escape") {
        resetLiquidRegion();
        setTool("select");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [liquidArmed, canCommitLiquid, commitLiquidRegion, undoLiquidNode, resetLiquidRegion, setTool, setStatusMessage]);

  const innerDefs = useMemo(() => defsInner(SGUE_CANVAS_DEFS), []);

  /* The store already opens with its first pipe selected (the live default);
   * this only covers a project that arrives with nothing selected. */
  useEffect(() => {
    if (store.selection.length > 0) return;
    const objects = resolveSceneObjects(store.project.objects);
    const firstPipe = objects.find((object) => object.kind === "pipe");
    if (firstPipe) store.select([firstPipe.id]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* Keep the legacy `selection` in StudioContext in step: `InspectorPanel` and
   * `StudioToolbar` still read it, and the canvas is now the source of truth.
   *
   * Same ladder as `deriveTarget` (review §6.0): a set of exactly ONE wins — every
   * `select([id])` caller (the canvas, the drawing tools) keeps showing what it
   * just picked, so none of them needs a second writer — and otherwise the 「主选」
   * decides. That fallback is the fix for the layer-row multi-select: the live page
   * keeps describing the row you touched while the set holds several ids, and only
   * a canvas shift-click / ≥3 marquee clears the primaries (review §6.8 A-vs-B). */
  useEffect(() => {
    const ids = store.selection;
    const id = ids.length === 1 ? ids[0] : store.primaryId;
    const object = id ? store.project.objects.find((o) => o.id === id) : undefined;
    if (!object) {
      setSelection({ kind: "none" });
      return;
    }
    if (object.kind === "pipe") {
      const index = store.project.objects
        .filter((o) => o.kind === "pipe")
        .findIndex((o) => o.id === object.id);
      setSelection({ kind: "pipe", id: index });
      return;
    }
    setSelection({ kind: "device", id: object.id });
  }, [store.selection, store.primaryId, store.project.objects, setSelection]);

  const selectTool = tool === "select";

  /** Devices a pipe's endpoints can anchor to — the engine's `AnchorableDevice` view. */
  const anchorableDevices = useMemo<AnchorableDevice[]>(
    () =>
      editing.objects.filter(
        (o) => o.kind === "device" || o.kind === "ui",
      ) as unknown as AnchorableDevice[],
    [editing.objects],
  );
  const solo = editing.soloSelected;
  const background = backdrop ?? store.project.canvas.background ?? null;
  const canvas = store.project.canvas;
  const entityAliases = useHmiBindingStore((s) => s.entityAliases);
  const symbolBindings = useHmiBindingStore((s) => s.symbolBindings);
  const liveValues = useHmiLiveTelemetry();

  /* ------------------------------------------------------------ handles */

  const renderHandles = (object: SgueObject, keyPrefix: string): ReactElement[] => {
    const rects = handleRects(object);
    return RESIZE_CORNERS.map((corner) => {
      const rect = rects[corner];
      return (
        <rect
          key={`${keyPrefix}-handle-${corner}`}
          className={`device-resize-handle ${corner}`}
          data-object-id={object.id} data-device-id={object.id}
          data-resize-handle={corner}
          x={rect.x}
          y={rect.y}
          width={rect.width}
          height={rect.height}
          rx={HANDLE_RX}
          fill={HANDLE_FILL}
          stroke={HANDLE_STROKE}
          strokeWidth={HANDLE_STROKE_WIDTH}
          style={{ cursor: HANDLE_CURSOR[corner], filter: HANDLE_GLOW }}
        />
      );
    });
  };

  /**
   * 动画档手柄：原站是四个 `circle.shape-node`（`r=8`，圆点即方框柄的内切圆，
   * bbox 与 16×16 逐值相同，见 `handleRects`）。克隆的拖角命中只读元素自身的
   * `data-resize-handle`/`data-object-id` 属性（`useCanvasEditing.ts:1854-1875`），
   * 不看 tag/class ⇒ 换圆点后拖拽缩放（`NP-67`，本卡保留）照样可命中。
   * 涂装照原站的 computed：`fill rgb(234, 252, 255)`／`stroke rgb(13, 210, 237)`／
   * `stroke-width 3`／`cursor crosshair`（原站这些值来自 CSS，克隆没有 `.shape-node`
   * 规则，故内联成属性）。
   */
  const renderAnimationHandles = (object: SgueObject): ReactElement[] => {
    const rects = handleRects(object);
    return ANIM_GRIP_ORDER.map((corner) => {
      const rect = rects[corner];
      return (
        <circle
          key={`${object.id}-grip-${corner}`}
          className="shape-node"
          data-object-id={object.id} data-device-id={object.id}
          data-resize-handle={corner}
          r={ANIM_GRIP_R}
          cx={rect.x + rect.width / 2}
          cy={rect.y + rect.height / 2}
          fill={ANIM_GRIP_FILL}
          stroke={ANIM_GRIP_STROKE}
          strokeWidth={ANIM_GRIP_STROKE_WIDTH}
          style={{ cursor: ANIM_GRIP_CURSOR }}
        />
      );
    });
  };

  /* ------------------------------------------------- 液体绘制 顶点（批59 P1） */

  /**
   * 顶点手柄：`shapePoints` 的每个点一个 `circle.shape-node`，位置＝盒内归一坐标 × 盒四值
   * （本组在 `renderAnimation` 的**旋转组内**，所以坐标就是对象自身坐标系，与活站同）。
   *
   * 与四角柄（`renderAnimationHandles`）的分工：四角＝对象缩放（本卡不动，回归锚），
   * 顶点＝自由拖动单个形状节点（本卡新增）。⛔ 顶点**只在选中时**画（挂在 `.effect-selection`
   * 内，与四角同屏）；`shapePoints` 少于 3 点不画（提交门已挡住，运行期不可达，与活站同判）。
   */
  const renderLiquidNodes = (object: SgueObject): ReactElement[] => {
    if (object.kind !== "animation") return [];
    if (object.type !== LIQUID_DRAW_KEY) return [];
    /* `kind` 判别式收窄（`shapePoints` 只存在于动画对象上）⇒ 绑成常量，闭包里也用得上。 */
    const liquid: SgueAnimationObject = object;
    const points = liquid.shapePoints ?? [];
    if (points.length < 3) return [];
    return points.map((point, index) => (
      <circle
        key={`${liquid.id}-liquid-node-${index}`}
        className="shape-node"
        data-object-id={liquid.id} data-device-id={liquid.id}
        data-liquid-node={index}
        r={ANIM_GRIP_R}
        cx={liquid.x + point.x * liquid.width}
        cy={liquid.y + point.y * liquid.height}
        fill={ANIM_GRIP_FILL}
        stroke={ANIM_GRIP_STROKE}
        strokeWidth={ANIM_GRIP_STROKE_WIDTH}
        style={{ cursor: ANIM_GRIP_CURSOR }}
        onPointerDown={(event) => beginLiquidNodeDrag(event, liquid, index)}
        onPointerMove={moveLiquidNodeDrag}
        onPointerUp={endLiquidNodeDrag}
        onPointerCancel={cancelLiquidNodeDrag}
      />
    ));
  };

  /**
   * 顶点按下：只认左键，**并阻断冒泡** —— 否则画布层会把这次按下当成层级拖拽 / 框选
   * （活站顶点柄同样吞掉这次事件：它自己的 `An()` 直接进拖动分支）。指针捕获到圆点上，
   * 于是 move/up 都落在同一个元素、同一套坐标换算里。
   */
  const beginLiquidNodeDrag = (
    event: React.PointerEvent<SVGCircleElement>,
    object: SgueAnimationObject,
    index: number,
  ): void => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    liquidNodeDragRef.current = {
      id: object.id,
      index,
      frames: 0,
      initial: {
        x: object.x,
        y: object.y,
        width: object.width,
        height: object.height,
        rotation: object.rotation,
        shapePoints: (object.shapePoints ?? []).map((pt) => ({ x: pt.x, y: pt.y })),
      },
    };
  };

  /**
   * 拖动中：① 指针 → 对象**自身**坐标系（对象旋转了的话先反旋转，否则拖动方向会随
   * 旋转角歪掉）；② 反归一 `(local - x) / max(1, w)` 并 clamp 到 0..1（照活站的 `$`）；
   * ③ 只替换被拖的那一项；④ 走 `publishLive`（预览帧：不压撤销栈）。
   */
  const moveLiquidNodeDrag = (event: React.PointerEvent<SVGCircleElement>): void => {
    const drag = liquidNodeDragRef.current;
    if (!drag) return;
    event.stopPropagation();
    const point = readCanvasPoint(event);
    if (!point) return;
    const found = store.project.objects.find((item) => item.id === drag.id);
    const live = found && found.kind === "animation" ? found : null;
    const box: LiquidNodeDrag["initial"] = live ?? drag.initial;
    const points: SguePoint[] = box.shapePoints ?? drag.initial.shapePoints ?? [];
    if (points.length <= drag.index) return;
    const radians = (-box.rotation * Math.PI) / 180;
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    const centreX = box.x + box.width / 2;
    const centreY = box.y + box.height / 2;
    const dx = point.x - centreX;
    const dy = point.y - centreY;
    const localX = centreX + dx * cos - dy * sin;
    const localY = centreY + dx * sin + dy * cos;
    const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));
    const next = {
      x: clamp01((localX - box.x) / Math.max(1, box.width)),
      y: clamp01((localY - box.y) / Math.max(1, box.height)),
    };
    const shapePoints = points.map((pt, i) => (i === drag.index ? next : { x: pt.x, y: pt.y }));
    drag.frames += 1;
    store.publishLive(new Map([[drag.id, { shapePoints }]]));
  };

  /**
   * 松手：动过才提交，**一次拖动 = 一条撤销记录**（`updateObjects`，与四角/层级拖拽同路）。
   * 盒四值**一个都不写** —— 活站单顶点拖动只改 `shapePoints[nodeIndex]`。
   */
  const endLiquidNodeDrag = (event: React.PointerEvent<SVGCircleElement>): void => {
    const drag = liquidNodeDragRef.current;
    if (!drag) return;
    event.stopPropagation();
    liquidNodeDragRef.current = null;
    if (drag.frames === 0) return;
    const found = store.project.objects.find((item) => item.id === drag.id);
    const livePoints = found && found.kind === "animation" ? found.shapePoints : undefined;
    const points: SguePoint[] = (livePoints ?? drag.initial.shapePoints ?? []).map((pt) => ({
      x: pt.x,
      y: pt.y,
    }));
    store.updateObjects(new Map([[drag.id, { shapePoints: points }]]));
  };

  /** 指针被系统取消（触屏/外部打断）：撤销本手势的预览帧，留原形状。 */
  const cancelLiquidNodeDrag = (event: React.PointerEvent<SVGCircleElement>): void => {
    const drag = liquidNodeDragRef.current;
    if (!drag) return;
    event.stopPropagation();
    liquidNodeDragRef.current = null;
    if (drag.frames !== 0) store.rollbackLive();
  };

  /* -------------------------------------------------------------- objects */

  const renderPlaced = (object: SgueObject, selected: boolean): ReactElement => {
    const box = hitBoxOf(object);
    const centre = objectCenter(object);
    const showHandles = selected && solo?.id === object.id && !object.locked;
    const sym = symbolBindings[object.id];
    const isProcessDevice = object.kind === "device" && object.role !== "ui";
    const liveScada =
      sym && isProcessDevice
        ? evaluateScadaSymbolState(sym, entityAliases, liveValues)
        : null;
    const effectiveObject =
      liveScada && liveScada.statusFilter !== "original" && object.kind === "device"
        ? { ...object, status: liveScada.statusFilter }
        : object;
    return (
      <g
        key={object.id}
        data-object-id={object.id} data-device-id={object.id}
        transform={`rotate(${object.rotation} ${centre.x} ${centre.y})`}
        opacity={object.opacity}
      >
        <rect
          x={box.x}
          y={box.y}
          width={box.width}
          height={box.height}
          rx={HIT_RX}
          fill={selected ? SELECT_FILL : HIT_FILL}
          stroke={selected ? SELECT_STROKE : HIT_STROKE}
          pointerEvents={object.locked ? "none" : "all"}
        />
        {editing.editingTextId === object.id && "ui" in object && object.ui ? (
          <foreignObject
            x={object.x}
            y={object.y}
            width={object.width}
            height={object.height}
          >
            <InlineTextEditor
              ui={object.ui}
              width={object.width}
              height={object.height}
              onCommit={editing.commitInlineText}
              onDraftChange={editing.reportInlineDraft}
              onClose={editing.cancelInlineText}
            />
          </foreignObject>
        ) : (
          <image
            x={object.x}
            y={object.y}
            width={object.width}
            height={object.height}
            href={"src" in object ? uiRenderHref(object) : ""}
            filter={deviceStatusFilter(effectiveObject)}
            preserveAspectRatio="xMidYMid meet"
            pointerEvents="none"
          />
        )}
        {liveScada ? (
          <g className="tb-scada-live-hud" pointerEvents="none" data-testid={`scada-hud-${object.id}`}>
            <circle
              cx={object.x + 18}
              cy={object.y + 20}
              r={4.5}
              fill={liveScada.stateColor}
            />
            <text
              x={object.x + 28}
              y={object.y + 24}
              fill="#e2e8f0"
              fontSize={12}
              fontWeight={600}
            >
              {(object.name || liveScada.resolvedLabel).slice(0, 12)}
            </text>
            <text
              x={object.x + object.width - 14}
              y={object.y + 24}
              fill={liveScada.stateColor}
              fontSize={11}
              fontWeight={700}
              textAnchor="end"
            >
              {liveScada.stateText}
            </text>
            {liveScada.primaryText ? (
              <text
                x={object.x + 14}
                y={object.y + Math.min(object.height - 26, 62)}
                fill="#7dd3fc"
                fontSize={12.5}
                fontWeight={600}
              >
                {liveScada.primaryText}
              </text>
            ) : null}
            {liveScada.secondaryText ? (
              <text
                x={object.x + 14}
                y={object.y + Math.min(object.height - 10, 82)}
                fill="#94a3b8"
                fontSize={11.5}
              >
                {liveScada.secondaryText}
              </text>
            ) : null}
          </g>
        ) : null}
        {showHandles ? renderHandles(object, object.id) : null}
      </g>
    );
  };

  /**
   * Animations are painted by P5. The wrapper carries `data-object-id`, so the
   * canvas keeps ownership of picking, dragging, handles and grouping while the
   * effect itself is rendered by `AnimationEffectGroup`.
   *
   * 原站这一档是「命中区 + 可见件」两件分离：wrapper（`g.effect-object`）里恒有一个
   * `±0` 本体几何的透明命中 `polygon`（`pointer-events: all`），选中时再挂一个
   * `g.effect-selection`（虚线板 + 四个圆点柄 + 效果名标签）。克隆的命中区历史以来是
   * `hitBoxOf` 的 `±6` 板（`pe: all`，`elementFromPoint` 与点选都吃它）⇒ 本卡**不缩它**
   * （缩 6 会让四条边的命中回归），只把涂装搬到 selection 组上：命中 rect 保持几何与
   * `pe`、涂装退回 `HIT_*`（本卡前它只在未选中时是 `HIT_*`）。
   */
  const renderAnimation = (object: SgueObject, selected: boolean): ReactElement => {
    const centre = objectCenter(object);
    const box = hitBoxOf(object);
    const body = contentBoxOf(object);
    const showHandles = selected && solo?.id === object.id && !object.locked;
    return (
      <g
        key={object.id}
        className="effect-object"
        data-object-id={object.id} data-device-id={object.id}
        transform={`rotate(${object.rotation} ${centre.x} ${centre.y})`}
      >
        <rect
          x={box.x}
          y={box.y}
          width={box.width}
          height={box.height}
          fill={HIT_FILL}
          stroke={HIT_STROKE}
          pointerEvents={object.locked ? "none" : "all"}
        />
        <AnimationEffectGroup effect={object} />
        {selected ? (
          <g className="effect-selection" style={{ cursor: ANIM_TIER_CURSOR }}>
            <polygon
              points={bodyPolygonPoints(body)}
              fill={ANIM_SELECTION_FILL}
              stroke={ANIM_SELECTION_STROKE}
              strokeWidth={ANIM_SELECTION_STROKE_WIDTH}
              strokeDasharray={ANIM_SELECTION_DASH}
              pointerEvents="none"
            />
            {showHandles ? renderAnimationHandles(object) : null}
            {showHandles ? renderLiquidNodes(object) : null}
            <text
              x={body.x + ANIM_LABEL_DX}
              y={body.y + ANIM_LABEL_DY}
              fill={ANIM_LABEL_FILL}
              stroke={ANIM_LABEL_STROKE}
              strokeWidth={ANIM_LABEL_STROKE_WIDTH}
              fontSize={ANIM_LABEL_FONT_SIZE}
              fontWeight={ANIM_LABEL_FONT_WEIGHT}
              paintOrder="stroke"
              pointerEvents="none"
              style={{ cursor: ANIM_TIER_CURSOR, display: "block" }}
            >
              {object.name}
            </text>
          </g>
        ) : null}
      </g>
    );
  };

  const renderPipeNodes = (object: SgueObject): ReactElement => {
    const nodes = pipeNodePositions(object);
    return (
      <g className="pipe-edit-nodes">
        {nodes.map((node) => (
          <g key={`${object.id}-node-${node.index}`}>
            {node.guide ? (
              <line
                className="node-guide"
                x1={node.guide.from.x}
                y1={node.guide.from.y}
                x2={node.guide.to.x}
                y2={node.guide.to.y}
                stroke={NODE_GUIDE_STROKE}
                strokeWidth={NODE_GUIDE_WIDTH}
                strokeDasharray={NODE_GUIDE_DASH}
                pointerEvents="none"
              />
            ) : null}
            <circle
              className="node-hit"
              data-object-id={object.id}
              data-pipe-node={node.index}
              cx={node.point.x}
              cy={node.point.y}
              r={NODE_HIT_R}
              fill="transparent"
              stroke="none"
              style={{ cursor: "grab" }}
            />
            <circle
              className="node-marker"
              cx={node.point.x}
              cy={node.point.y}
              r={NODE_MARKER_R}
              fill={NODE_MARKER_FILL}
              stroke={NODE_MARKER_STROKE}
              strokeWidth={NODE_MARKER_WIDTH}
              pointerEvents="none"
            />
            <text
              x={node.point.x + NODE_LABEL_DX}
              y={node.point.y + NODE_LABEL_DY}
              fill={NODE_LABEL_FILL}
              fontSize={13}
              fontWeight={700}
              pointerEvents="none"
            >
              {node.index + 1}
            </text>
          </g>
        ))}
      </g>
    );
  };

  /** One `<path>` from the P4 engine's layer spec. */
  const renderPipe = (object: SgueObject, selected: boolean): ReactElement | null => {
    if (object.kind !== "pipe") return null;
    // 旋转角度 / 整体大小 are GEOMETRY rewrites in the live app, not a `transform`
    // on the group, so the canvas entry point is `pipeObjectPathD` (stored
    // geometry plus those two fields). `pipePathD` stays the stored-geometry-only
    // variant used by hit testing and the exporter.
    const d = pipeObjectPathD(object, anchorableDevices);
    if (!d) return null;
    const visual = buildPipeVisual(object, d);

    return (
      <g
        key={object.id}
        data-object-id={object.id}
        className={`pipe${selected ? " selected" : ""}`}
        opacity={object.opacity}
        style={{ cursor: selected ? "move" : "pointer" }}
      >
        {/*
          ONE wrapper carries the fade mask — `PipeShape` owns the
          defs → base(opacity) → overlay → arrows nesting, matching the live
          `g.pipe > g[mask] > …` shape. Spreading `visual.base` / `visual.overlay`
          as direct children of `g.pipe` (what this file used to do) puts the mask
          on the base group only and leaves the FLOW layers unmasked, so
          首/尾端渐隐 would not fade the flowing overlay.
        */}
        <PipeShape visual={visual} />

        {/*
          The selection outline takes its paint from the stylesheet rule of the
          same name (see PIPE_CSS), not from inline attributes — the live page
          renders `stroke=null` / `stroke-dasharray=null` and lets CSS supply
          both. Only the geometry is inline here. It stays a DIRECT child of
          `g.pipe` (the live page does the same).
        */}
        {selected && selectTool ? (
          <path className="pipe-selection-outline" d={d} pointerEvents="none" />
        ) : null}
      </g>
    );
  };

  const renderText = (object: SgueObject, selected: boolean): ReactElement | null => {
    if (object.kind !== "text") return null;
    const sym = symbolBindings[object.id];
    const displayText = sym
      ? formatScadaBoundText(object.content, sym, entityAliases, liveValues)
      : object.content;
    return (
      <text
        key={object.id}
        data-object-id={object.id} data-device-id={object.id}
        x={object.x}
        y={object.y + object.fontSize}
        fill={selected ? SELECT_STROKE : object.color}
        fontSize={object.fontSize}
        fontWeight={object.fontWeight}
        textAnchor={object.align === "middle" ? "middle" : object.align === "end" ? "end" : "start"}
        opacity={object.opacity}
      >
        {displayText}
      </text>
    );
  };

  /**
   * HTML5 drop from the UI 素材 grid. The payload type is `application/hmi-asset`
   * (measured) and the placed object is centred on the DROP POINT — unlike a
   * plain click, which always centres on the canvas.
   */
  const handleAssetDrop = async (event: DragEvent<SVGSVGElement>) => {
    const raw = event.dataTransfer.getData("application/hmi-asset");
    if (!raw) return;
    event.preventDefault();
    let payload: { name?: string };
    try {
      payload = JSON.parse(raw) as typeof payload;
    } catch {
      return;
    }
    // The library entry behind this drop: the payload carries the entry's own
    // name, and the entry (not the payload) is the authoritative source for the
    // object's `kind`/`props` — same lookup the panel's click path uses.
    const asset = SGUE_ASSETS.find((entry) => entry.name === payload.name);
    if (!asset) return;

    const { width: vw, height: vh } = store.project.canvas;

    // 背景素材不是「在落点放一个对象」，而是「整张画布换底」—— 上游 `rn()` (@446131)
    // 的背景分支：`x/y` 恒为 0、尺寸恒为画布尺寸、旧背景对象被删除、层序前插（置底）、
    // 新对象被选中。这里与素材库点卡路径 `ResourcePanel.handleActivate` 复用同一语义，
    // 因为判据要求两条入口的结果逐项一致（点卡与拖入在上游是同一个函数，落点 `t` 只在
    // 非背景分支参与 x/y）。状态栏文案不在此处写：它由 `StudioStatus` 的派生 effect
    // 按 `ui.kind === "background"` 给出，与点卡路径殊途同归。
    if (asset.action === "background") {
      const id = nextObjectId("canvas-background");
      // 配方 B（F8/F10）：位图背景先内联成 data URL（失败回退原条目 + console.warn，
      // 口径见 `@/lib/sgue/asset-object` 的 `assetBitmapSrc` / `inlineAssetBitmap`）。
      const object = assetObject({
        asset: await inlineAssetBitmap(asset),
        id,
        x: 0,
        y: 0,
        width: vw,
        height: vh,
      });
      // One commit: 删旧 + 加新 = 一个 undo 步骤（与点卡路径一致）。
      store.commit((p) => ({
        ...p,
        objects: [
          object,
          ...p.objects.filter((o) => !o.id.startsWith("canvas-background")),
        ],
      }));
      store.select([id]);
      return;
    }

    // The viewBox uses the default xMidYMid meet, so the scene is letterboxed
    // inside the element's box — **on both axes** in general. V-7（2026-10-03）：
    // 原先的 `k = rect.width / vw` 假定「恒宽受限」（写死 786×681 时成立）；
    // `canvas-zoom` 改成百分比自适应后，大屏变成**高受限**（2560×1240 盒比
    // 1.8668 > viewBox 比 1.70732）⇒ 必须取两轴较小者并各自减掉居中留边。
    // 判据（V-7 硬）：`k` 逐值等于同元素 `getScreenCTM().a`。
    const rect = event.currentTarget.getBoundingClientRect();
    const k = Math.min(rect.width / vw, rect.height / vh) || 1;
    const offsetX = (rect.width - vw * k) / 2;
    const offsetY = (rect.height - vh * k) / 2;
    const pointX = (event.clientX - rect.left - offsetX) / k;
    const pointY = (event.clientY - rect.top - offsetY) / k;

    // 四值都在 `await` 之前算完 —— `event.currentTarget` 只在事件派发期间有效。
    // 位图条目在这里内联（F8/F10 配方 B）；矢量/文本条目是一次同步返回。
    const resolved = await inlineAssetBitmap(asset);

    // 批56：`target` 允许把「容器盒已收敛过的条目副本」交给 `assetObject` —— 否则 ui 块
    // （`uiFromAsset` 直接铺 `props`）会留着声明盒的 `w/h`，与对象盒不一致。缺省仍是 `resolved`
    // ⇒ 背景分支与下面那段死代码两路逐字不变；⛔ 落点公式仍用 `w/h`（点不变，盒变了）。
    const place = (w: number, h: number, target = resolved) => {
      const id = nextObjectId("device");
      store.addObject(
        assetObject({
          asset: target,
          id,
          x: pointX - w / 2,
          y: pointY - h / 2,
          width: w,
          height: h,
        }),
      );
      // Dropped objects land selected, exactly like clicked ones.
      store.select([id]);
    };

    // 批56：声明盒（`ko()` 的 `props.w/h`）＝版式意图，作为**容器上限**，按真图比例装进去
    // （比例差 ≤1% 的条目保持声明盒原值）。⚠ 事实更正：素材表（当时 190 条）里 167 条都带 `props.w/h`
    // （范围内 133/133 全带）⇒ 点击/拖拽命中的**全是**这一支，下面那段 `new Image()` 真实尺寸
    // 探测与 `160×120` 兜底是**死代码**（⛔ 不删死代码，只更正注释）。
    // ⛔ 落点 `x: pointX − w/2, y: pointY − h/2` 不动（批56 冻结口径②）。
    const declared = assetIntrinsicSize(asset);
    if (declared) {
      const bitmapSrc = typeof asset.props?.src === "string" ? asset.props.src : asset.src;
      const natural = await probeNaturalSize(bitmapSrc);
      const fitted = fitIntoBox(natural, declared, DECLARED_BOX_RATIO_GATE_PCT) ?? declared;
      // `assetObject` 的 ui 块来自条目 `props`（`uiFromAsset`）⇒ 必须把收敛后的盒**回填 props**，
      // 否则 `ui.w/h` 留着声明盒、与对象盒不一致（判据 B：ui.w/h ＝ 顶层 w/h ＝ 画布盒）。
      const sized = {
        ...resolved,
        props: { ...(resolved.props ?? {}), w: fitted.width, h: fitted.height },
      };
      place(fitted.width, fitted.height, sized);
      return;
    }
    const probe = new Image();
    probe.onload = () => place(probe.naturalWidth || 160, probe.naturalHeight || 120);
    probe.onerror = () => place(160, 120);
    probe.src = asset.src;
  };

  const renderObject = (object: SgueObject, selected: boolean): ReactElement | null => {
    if (object.hidden) return null;
    if (object.kind === "pipe") return renderPipe(object, selected);
    if (object.kind === "animation") return renderAnimation(object, selected);
    if (object.kind === "text") return renderText(object, selected);
    return renderPlaced(object, selected);
  };

  /* --------------------------------------------------------------- render */

  return (
    <>
      <svg
        ref={svgRef}
        className="diagram block overflow-hidden"
        viewBox={`0 0 ${canvas.width} ${canvas.height}`}
        focusable="false"
        style={{ filter: "drop-shadow(rgba(0,0,0,.333) 0 12px 24px)" }}
        width="100%"
        height="100%"
        onPointerDown={(event) => {
          /* 液体绘制 的起笔点：必须在 hook 拿到这次按下之前记（它只回报归一化矩形）。 */
          if (liquidArmed && event.button === 0) {
            liquidStartRef.current = readCanvasPoint(event);
            liquidCountedRef.current = false;
          }
          editing.onPointerDown(event);
        }}
        onPointerMove={editing.onPointerMove}
        onPointerUp={(event) => {
          editing.onPointerUp(event);
          /*
           * A CLICK registers a node too (task-73 B: 单击 +1 / 拖拽 +1) — but the hook
           * only calls back for rects bigger than 1×1, so a click arrives here uncounted.
           * `liquidCountedRef` (set by `handleAnimateRegion`) keeps a drag from being
           * counted twice. A click INSIDE the FIRST node's radius FINISHES the draw
           * instead (点击起点 ≡ 「完成液体绘制」) and such a hit must NOT also register a
           * node (task-80 ②: 命中 ⇒ 完成、该次单击不加点); only the FIRST node can close
           * the draw (task-80 ④: 命中判据只对 liquidStarts[0])。未命中 = 普通新落点（③）：
           * count +1、该点进并集。
           */
          if (!liquidArmed || event.button !== 0 || liquidCountedRef.current) return;
          const point = readCanvasPoint(event);
          if (!point) return;
          if (liquidHitsFirstNode(point, liquidStarts)) {
            if (canCommitLiquid) commitLiquidRegion();
            return;
          }
          armLiquidRegion(point);
        }}
        onContextMenu={(event) => {
          /* 画布右键 ≡ 「完成液体绘制」 while 液体绘制 is armed; every other tool keeps
             the browser menu (the hook wires no context menu of its own). 节点数未满
             LIQUID_COMMIT_MIN_DRAWS 时（task-82）原站给回执且会话原样：不提交、不清空。 */
          if (!liquidArmed) return;
          event.preventDefault();
          if (canCommitLiquid) {
            commitLiquidRegion();
            return;
          }
          setStatusMessage(LIQUID_REGION_MIN_NODES_NOTICE);
        }}
        onPointerCancel={editing.onPointerCancel}
        // 双击 = 内联文字编辑（H128）。上游是**双层**：`onPointerDown`/`onDoubleClick`
        // 挂在**对象命中矩形自身**、用闭包 `t.id`
        // （`vendor/index-D5ygHA-v.js` @483238 逐字 `onPointerDown:e=>wn(e,t.id),onDoubleClick:e=>Tn(e,t.id)`），
        // 根 `<svg>` @498593-498625 另有 `Sn/Dn/On/Cn` 自己的那套（空白/框选/绘制/右键）。
        // 克隆把按下处理集中挂在根上，于是指针捕获也落在根 ⇒ `dblclick` 的 target 被
        // 重定向到根（`H156`），命中原语因此由 `onPointerDown` 缓存供给
        // （`lastObjectHitRef`，见 `useCanvasEditing.ts` 的 `onDoubleClick` 注释）。
        onDoubleClick={editing.onDoubleClick}
        onDragOver={(event) => {
          // The browser only fires `drop` if dragover calls preventDefault.
          if (event.dataTransfer.types.includes("application/hmi-asset")) {
            event.preventDefault();
            event.dataTransfer.dropEffect = "copy";
          }
        }}
        onDrop={handleAssetDrop}
      >
        <defs dangerouslySetInnerHTML={{ __html: innerDefs }} />

        {canvasBackdrop(canvas.width, canvas.height).map((rect, index) => (
          <rect key={`backdrop-${index}`} {...backdropProps(rect)} />
        ))}

        {background ? (
          <image
            href={background}
            x={0}
            y={0}
            width={canvas.width}
            height={canvas.height}
            preserveAspectRatio="none"
            pointerEvents="none"
          />
        ) : null}

        {editing.renderList.map((entry) => {
          if (entry.group) {
            const selected = editing.selectedSet.has(entry.group.id);
            return (
              <g key={entry.group.id}>
                {/* The group wrapper is hoisted above every pipe and keeps BOTH
                    data-object-id and data-device-id on the same <g> (no class);
                    the union family therefore counts 15 vs the live page's 11 —
                    see NP-86 for the recorded difference. */}
                <g data-object-id={entry.group.id} data-device-id={entry.group.id}>
                  {entry.members.map((member) =>
                    renderObject(member, editing.selectedSet.has(member.id)),
                  )}
                </g>
                {selected ? (
                  <g className="group-selection-overlay">
                    <rect
                      className="group-selection-box"
                      x={entry.group.x}
                      y={entry.group.y}
                      width={entry.group.width}
                      height={entry.group.height}
                      fill={GROUP_BOX_FILL}
                      stroke={GROUP_BOX_STROKE}
                      strokeWidth={2}
                      strokeDasharray={GROUP_BOX_DASH}
                      pointerEvents="none"
                      style={{ filter: GROUP_BOX_FILTER }}
                    />
                    {renderHandles(entry.group, `group-${entry.group.id}`)}
                  </g>
                ) : null}
              </g>
            );
          }
          if (!entry.object) return null;
          return renderObject(entry.object, editing.selectedSet.has(entry.object.id));
        })}

        {/* The marquee rectangle, drawn in canvas units while dragging. */}
        {editing.draftRect ? (
          <rect
            className="layer-selection-draft"
            x={editing.draftRect.x}
            y={editing.draftRect.y}
            width={editing.draftRect.width}
            height={editing.draftRect.height}
            rx={DRAFT_RX}
            fill={DRAFT_FILL}
            stroke={DRAFT_STROKE}
            strokeWidth={DRAFT_STROKE_WIDTH}
            strokeDasharray={DRAFT_DASH}
            pointerEvents="none"
          />
        ) : null}

        {/*
          The pipe edit handles are a TOP-LEVEL group, rendered last — measured on
          the live page (`g.pipe-edit-nodes` is the final child of `svg.diagram`).
          They must NOT live inside `g.pipe`: pipe-0's first handle sits exactly on
          device-0's centre, and a nested handle would be painted UNDER the
          device, making it impossible to grab.
        */}
        {selectTool && solo?.kind === "pipe" ? renderPipeNodes(solo) : null}
      </svg>

      {/* P4's drawing surface: fixed-position, tracks svg.diagram itself, and is
          pointer-events:none while 选择 is active, so it never blocks editing. */}
      <PipelineDrawing />
    </>
  );
}
