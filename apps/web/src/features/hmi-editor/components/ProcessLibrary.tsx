"use client";

/**
 * Left resource panel — the 工艺 (process) library, rail index 1.
 *
 * Every string, class name and colour below was read off the live DOM and the
 * site's own bundle (docs/research/.../vendor/index-D5ygHA-v.js, the
 * `.process-library` block), so the panel is a 1:1 rebuild of six stacked blocks:
 *
 *   1. resource-heading  PROCESS LIBRARY eyebrow + 「工艺组件」 h2 — no count badge
 *   2. library-upload    a full-width DASHED 导入设备图片 button
 *   3. 编辑模式          3 mutually exclusive tools + a hint that follows the tool
 *   4. 管线类型          8 medium presets, each with its own swatch colour
 *   5. 管线样式          新绘管线自动吸附设备 checkbox + 11 styles whose preview is
 *                        a ::before/::after bar pair — reproduced with Tailwind
 *                        `before:` / `after:` variants, so no extra CSS file
 *   6. 动画组件          46 图标 buttons; the SVGs live in
 *                        public/sites/.../process/anim-N.svg and render via <img>
 *
 * Behaviour mirrors the bundle exactly:
 *   · `fn(key)` — picking a medium writes its colour/width/speed onto the selected
 *     pipe and switches the tool to 绘制管线.
 *   · `gn(style)` — picking a style writes it onto the selected pipe; the two
 *     写实/浅色金属（静态） finishes park the flow at `stopped`.
 *   · 动画组件 click = select that animation + switch to 绘制动画 + drop an
 *     overlay object on the canvas (the clone's placement shortcut).
 *   · 导入设备图片 lays the files out on the canvas in the live 5-column grid.
 */

import {
  EgCable as Cable,
  EgImagePlus as ImagePlus,
  EgMarqueeSelect as SquareDashed,
} from "@/icons/energy-glyph";
import {
  Fragment,
  useCallback,
  useMemo,
  useRef,
  useSyncExternalStore,
  type ChangeEvent,
  type ComponentType,
} from "react";
import { createPortal } from "react-dom";

import { SGUE_PROCESS_ANIM_ICONS } from "@idt/hmi-core/process-icons";
import {
  applyStyle,
  drawingHint,
  getPipeDrawSettingsSnapshot,
  setPipeDrawSettings,
  speedFanout,
  subscribePipeDrawSettings,
} from "@idt/hmi-core/pipeline";
import {
  SGUE_PIPE_PRESET_TABLE,
  SGUE_PIPE_STYLES,
  SGUE_PIPE_STYLE_IDS,
  type SgueObject,
  type SguePipeObject,
  type SguePipePreset,
  type SguePipeStyle,
  type SguePipeStyleId,
} from "@idt/hmi-core/model";

import {
  LIQUID_COMMIT_LABEL,
  useStudio,
  type SgueTool,
} from "./StudioContext";
import { WavesHorizontalIcon } from "./icons";
// task-101: 导入设备图片在原站**不打任何回执**（两端各 2 遍实测），但铸出的 id 与
// 「拖一台设备上画布」（原站会打 `已添加 主按钮`）同族 ⇒ 只能按动作路径登记。
import { markQuietAdd } from "./useCanvasEditing";

/* ------------------------------------------------------------- class recipes */

/**
 * `.integrated-studio button` — 32px, #182333, 1px #2b3b50, radius 5px,
 * hover #233752 / #558add, 120ms transition. Chrome only: layout is per list so
 * an element never carries two conflicting utilities for the same property.
 */
const CHROME =
  "cursor-pointer rounded-sgue border border-sgue-line-3 bg-[#182333] text-sgue-fg-btn transition-[background,border-color] duration-[120ms] hover:border-sgue-hover-line hover:bg-sgue-hover";

/** `.integrated-studio button.active` — 2767da fill, 4281ec border, white ink. */
/**
 * Selection chrome, split in two because the live page uses two different
 * recipes AND two different class names:
 *   · the 编辑模式 segment carries the literal `active` class and the BLUE
 *     primary fill (measured rgb(39,103,218) / rgb(66,129,236));
 *   · the 管线类型 / 管线样式 / 动画组件 tiles carry the literal `selected`
 *     class and a TEAL wash (measured rgba(20,111,133,.55) /
 *     rgba(30,215,255,.8)) — see process-library.json `pipeStylePresets`.
 * An earlier pass put `active` + teal on all four lists, which broke both the
 * class contract and the segment's colour (T2 §3.2, T4 §1.4–1.6).
 *
 * The tile border is `!`-marked on purpose. The live page wins that cascade by
 * SPECIFICITY — `.pipe-style-list button.selected{border-color:#1ed7ffcc}`
 * (0,2,1) beats `.integrated-studio button{border-color:#2b3b50}` (0,1,1). Here
 * both are `@layer utilities` rules, so the winner is emission order, and the
 * arbitrary-value `border-[rgba(30,215,255,.8)]` loses to `border-sgue-line-3`:
 * measured pixel `rgb(43,59,80)` on the clone's selected card against
 * `rgb(28,187,223)` on the live one (task-12 #11). `ON` needs no marker because
 * `border-sgue-primary-line` already sorts after `border-sgue-line-3`.
 */
const ON = "active border-sgue-primary-line bg-sgue-primary text-white";
/**
 * No `text-white` here (task-12 #6b): the live
 * `.pipe-style-list button.selected{background:#146f858c;border-color:#1ed7ffcc}`
 * sets no `color`, and `.integrated-studio button.active,.primary{color:#fff}`
 * only matches `active`/`primary` — so a selected tile falls through to the bare
 * `button{color:#d9eaff}` (measured `rgb(217,234,255)` on 经典发光). The white
 * was the segment palette (`ON`) leaking onto tiles.
 */
const ON_TILE = "selected";

/**
 * The live app mounts all four hidden file inputs under `main.studio`, not
 * inside the library panels (P2-10). A portal reproduces that mount point
 * without touching the shell component; `useSyncExternalStore` picks the node up
 * after mount (server snapshot is null) so hydration stays clean.
 */
const noopSubscribe = () => () => {};
function useStudioHost(): HTMLElement | null {
  return useSyncExternalStore(
    noopSubscribe,
    () => document.querySelector<HTMLElement>("main.studio"),
    () => null,
  );
}

/** `.process-library section` — 15px block padding, 1px #2a394d separator. */
const SECTION = "border-b border-[#2a394d] py-[15px]";

/** `.integrated-studio .eyebrow` — same recipe the inspector already uses. */
const EYEBROW = "eyebrow mb-3 text-xs font-medium tracking-[0.4px] text-sgue-eyebrow";

/**
 * `.process-library .hint` — #8299b8, 12px, 1.6 line box, 10px above.
 *
 * The two hints on the live page are NOT the same element: the 编辑模式 one is a
 * `<div>` (measured `hints[0].tag === "div"`, computed `margin-bottom: 0px`),
 * while the 管线样式 one is a `<p>` and keeps the UA `p{margin:1em 0}` — 12px at
 * its own 12px font (measured `hints[1].mb === "12px"`). Tailwind preflight
 * zeroes UA margins, so the `<p>` needs those 12px spelled out while the `<div>`
 * must not have them: one shared class inflated this section to 151.375px
 * against the live 139.375px.
 */
const HINT = "hint mt-2.5 mb-3 text-xs leading-[1.6] text-[#8299b8]";

/** The same rule on a `<div>`: no UA margin to inherit, so no bottom margin. */
const HINT_BARE = "hint mt-2.5 text-xs leading-[1.6] text-[#8299b8]";

/** `.process-library .pipe-list/.effect-list/.pipe-style-list` — 2 equal columns. */
const TILE_GRID = "grid grid-cols-[repeat(2,minmax(0,1fr))] gap-1.5";

/**
 * `.process-library .pipe-list button` and friends — 38px min, 7px padding.
 * The gap is 6px, not the 7px of `.pipe-style-list button{gap:7px}`: the base
 * `.integrated-studio button{gap:6px}` sits LATER in the live stylesheet at
 * equal specificity and wins (index.css @25694 vs @10750). Measured as a 1px
 * taller card and a 6px taller list (330 vs 336) on the clone — task-12 #2b.
 */
const TILE = "flex h-auto min-h-[38px] w-full min-w-0 items-center justify-start gap-1.5 p-[7px] text-xs";

/* ---------------------------------------------------------------- edit modes */

/**
 * The live 绘制动画 button carries `lucide-waves-horizontal`, which lucide-react
 * 1.6.0 dropped (its `Waves` is a different glyph); the shared icons module holds
 * the measured paths, so this panel imports it instead of re-declaring them.
 */
type EditMode = {
  tool: "select" | "pipe" | "animate";
  label: string;
  icon: ComponentType<{ size?: number }>;
};

/** The bundle's own three tools, in order. */
const EDIT_MODES: readonly EditMode[] = [
  { tool: "select", label: "选择 / 拖动", icon: SquareDashed },
  { tool: "pipe", label: "绘制管线", icon: Cable },
  { tool: "animate", label: "绘制动画", icon: WavesHorizontalIcon },
];

/**
 * The 编辑模式 hint switches with the tool (`z==='select' ? … : z==='effect' ? …`).
 * For 绘制管线 the live version has three further variants that depend on how many
 * path points are already placed — that counter lives in the canvas, so the render
 * below asks `drawingHint(...)` with the canvas-reported `draftPointCount` for that
 * tool. The `pipe` entry stays as the documented twin of `drawingHint(0)` (the same
 * 52-character string), used whenever the canvas reports no draft.
 */
const MODE_HINT: Record<SgueTool, string> = {  select: "拖动设备或动画区域；选中动画后可通过四角控制点缩放",
  pipe: "点击下方管线类型后，在画布单击添加路径点；按住 Shift 可画水平/垂直直线，右键或 Enter 完成",
  animate: "选择动画类型后，在画布或设备上按住鼠标并拖出矩形区域",
  // The text tool falls into the live `else` branch, i.e. the 拖动 hint.
  text: "拖动设备或动画区域；选中动画后可通过四角控制点缩放",
};

/* ------------------------------------------------------------- 管线样式预览 */

/**
 * `.pipe-style-preview` is a pair of pseudo-element bars over a 12px strip.
 * The measured stylesheet used ::before/::after, so the rebuild keeps that shape
 * and expresses every value as a Tailwind variant utility. Structural rules live
 * here; colours, heights, radii and shadows live in PIPE_PREVIEW so no two
 * utilities ever fight over the same property.
 */
const PREVIEW_STRUCT =
  "relative block h-3 w-full before:absolute before:inset-x-0 before:content-[''] after:absolute after:inset-x-0 after:content-['']";

/**
 * Per-style overrides, keyed by the model's stable style ids. Complex
 * `background` shorthands (position / size / repeat-x) use the arbitrary
 * *property* form, everything else the `bg-[…]` image form.
 */
const PIPE_PREVIEW: Record<SguePipeStyleId, string> = {
  classic:
    "before:top-1/2 before:-translate-y-1/2 before:h-[5px] before:rounded-full before:bg-[#19c8e8] before:shadow-[0_0_5px_#4ae1ff8c] after:top-1/2 after:-translate-y-1/2 after:h-[3px] after:rounded-full after:bg-[repeating-linear-gradient(90deg,#c8faff_0_9px,transparent_9px_16px)]",
  glass:
    "before:top-1/2 before:-translate-y-1/2 before:h-1.5 before:rounded-full before:border-0 before:bg-[#1ad2e69e] before:shadow-[inset_0_0_3px_#e0feff7a] after:top-1/2 after:-translate-y-1/2 after:h-1.5 after:rounded-full after:bg-[repeating-linear-gradient(90deg,#58efff_0_8px,transparent_8px_19px)]",
  metal:
    "before:top-1/2 before:-translate-y-1/2 before:h-[11px] before:rounded-full before:border-2 before:border-[#26343c] before:bg-[linear-gradient(#758792,#e0e9ed_48%,#60717b_52%,#29363e)] before:shadow-none after:top-1/2 after:-translate-y-1/2 after:h-0.5 after:rounded-full after:bg-[#1ed7ff] after:opacity-70",
  realMetal:
    "before:top-1 before:h-[18px] before:rounded-[1px] before:bg-[linear-gradient(#676767_0%,#e8e8e8_15%,#ffffff_28%,#bdbdbd_48%,#555555_73%,#333333_85%,#999999_100%)] before:shadow-[0_1px_2px_#00000088] after:hidden",
  lightMetal:
    "before:top-1 before:h-[18px] before:rounded-[1px] before:bg-[linear-gradient(#aeb8bc_0%,#e7ecee_16%,#ffffff_30%,#d6dade_50%,#a5a7b1_75%,#c7cdd0_94%,#e3e9eb_100%)] before:shadow-[0_1px_2px_#00000033] after:hidden",
  neon:
    "before:top-1/2 before:-translate-y-1/2 before:h-[5px] before:rounded-full before:bg-[#1ed7ff] before:shadow-[0_0_5px_#1ed7ffb8] after:top-1/2 after:-translate-y-1/2 after:h-0.5 after:rounded-full after:[background:repeating-linear-gradient(90deg,transparent_0_10px,#ffffff_10px_15px,transparent_15px_24px)_0_0/48px_100%]",
  bubble:
    "before:top-1/2 before:-translate-y-1/2 before:h-3 before:border-x-2 before:border-[#49e7ff] before:shadow-[0_0_9px_#29d6ffe0,inset_0_0_8px_#22cdff59] before:bg-[radial-gradient(circle_at_12%_45%,#eaffff_0_1px,transparent_2px),radial-gradient(circle_at_22%_65%,#6affef_0_1.5px,transparent_2.5px),radial-gradient(circle_at_35%_34%,#7cecff_0_2px,transparent_3px),radial-gradient(circle_at_48%_68%,#eaffff_0_1px,transparent_2px),radial-gradient(circle_at_58%_42%,#5ef7ff_0_1.5px,transparent_2.5px),radial-gradient(circle_at_72%_62%,#7cecff_0_2px,transparent_3px),radial-gradient(circle_at_88%_36%,#eaffff_0_1px,transparent_2px),#0c36489e] after:top-1/2 after:-translate-y-1/2 after:h-2 after:rounded-full after:[background:radial-gradient(circle,#eafffff2_0_1px,transparent_2px)_0_center/16px_100%_repeat-x,radial-gradient(circle,#5ef7ffe6_0_1.5px,transparent_2.5px)_6px_center/22px_100%_repeat-x]",
  whiteArrow:
    "before:top-1/2 before:-translate-y-1/2 before:h-3 before:rounded-full before:bg-[linear-gradient(90deg,#d1d4d7_0%,#fafafa_24%,#ffffff_50%,#d9dddf_78%,#aeb4b8_100%)] before:shadow-[inset_0_0_4px_#0000002e] after:top-[3px] after:bottom-[3px] after:h-auto after:rounded-none after:[background:linear-gradient(135deg,transparent_0_34%,#1178ff_34%_66%,transparent_66%)_0_0/18px_6px_repeat-x,linear-gradient(45deg,transparent_0_34%,#1178ff_34%_66%,transparent_66%)_0_6px/18px_6px_repeat-x,repeating-linear-gradient(90deg,transparent_0_6px,#1178ff_6px_11px,transparent_11px_18px)]",
  blueArrow:
    "before:top-1/2 before:-translate-y-1/2 before:h-3 before:rounded-full before:bg-[linear-gradient(90deg,#6d88dc_0%,#9db7ff_26%,#c7d7ff_50%,#9bb4f6_74%,#647fd0_100%)] before:shadow-[inset_0_0_4px_#ffffff42] after:top-[3px] after:bottom-[3px] after:h-auto after:rounded-none after:[background:linear-gradient(135deg,transparent_0_34%,#ffffff_34%_66%,transparent_66%)_0_0/18px_6px_repeat-x,linear-gradient(45deg,transparent_0_34%,#ffffff_34%_66%,transparent_66%)_0_6px/18px_6px_repeat-x,repeating-linear-gradient(90deg,transparent_0_6px,#ffffff_6px_11px,transparent_11px_18px)]",
  arrowline:
    "before:top-1/2 before:-translate-y-1/2 before:h-[5px] before:rounded-full before:border-0 before:bg-[#173f49] before:shadow-[0_0_5px_#2adeeb6b] after:top-1/2 after:-translate-y-1/2 after:h-1 after:rounded-full after:[background:repeating-linear-gradient(90deg,transparent_0_7px,#46f0ff_7px_14px,transparent_14px_21px)_0_0/42px_100%]",
  flat:
    "before:top-1/2 before:-translate-y-1/2 before:h-[7px] before:rounded-full before:border-2 before:border-[#172631] before:bg-[#20bfdc] before:shadow-none after:hidden",
  fresnelArrow:
    "before:top-1/2 before:-translate-y-1/2 before:h-2.5 before:rounded-full before:border before:border-[#64f0ffb8] before:bg-[#0c2f44cc] before:shadow-[0_0_7px_#38e8ff80,inset_0_0_4px_#a5f8ff66] after:top-[3px] after:bottom-[3px] after:h-auto after:[background:linear-gradient(135deg,transparent_0_34%,#64f0ff_34%_66%,transparent_66%)_0_0/18px_6px_repeat-x,linear-gradient(45deg,transparent_0_34%,#64f0ff_34%_66%,transparent_66%)_0_6px/18px_6px_repeat-x]",
  frostedArrow:
    "before:top-1/2 before:-translate-y-1/2 before:h-2.5 before:rounded-full before:border before:border-[#e0f8ff66] before:bg-[linear-gradient(180deg,#cfefff55,#18c7e866)] before:shadow-[inset_0_1px_3px_#ffffff80] after:top-[3px] after:bottom-[3px] after:h-auto after:[background:linear-gradient(135deg,transparent_0_35%,#e6fcff_35%_65%,transparent_65%)_0_0/18px_6px_repeat-x,linear-gradient(45deg,transparent_0_35%,#e6fcff_35%_65%,transparent_65%)_0_6px/18px_6px_repeat-x]",
  glassBlock:
    "before:top-1/2 before:-translate-y-1/2 before:h-2.5 before:rounded-full before:border before:border-[#7ef3ff73] before:bg-[#144a6380] before:shadow-[inset_0_1px_3px_#e6feff77] after:top-1/2 after:-translate-y-1/2 after:h-1.5 after:rounded-full after:bg-[repeating-linear-gradient(90deg,#64f0ff_0_11px,transparent_11px_21px)]",
  fresnelChevron:
    "before:top-1/2 before:-translate-y-1/2 before:h-2.5 before:rounded-full before:border before:border-[#80d9ffcc] before:bg-[#0b2b4bcc] before:shadow-[0_0_8px_#149cff88] after:top-[3px] after:bottom-[3px] after:h-auto after:[background:linear-gradient(135deg,transparent_0_36%,#80d9ff_36%_64%,transparent_64%)_0_0/12px_6px_repeat-x,linear-gradient(45deg,transparent_0_36%,#80d9ff_36%_64%,transparent_64%)_0_6px/12px_6px_repeat-x]",
};

/* --------------------------------------------------------------- animations */

/** The 46 动画组件 entries, in the order the live panel renders them. */
const EFFECTS = [
  "空压齿轮转动",
  "液体绘制",
  "液体流下",
  "粒子效果",
  "液面波动",
  "液位升降",
  "储罐填充/排空",
  "罐内液体旋涡",
  "搅拌混合",
  "混合过滤渗透",
  "反应釜沸腾",
  "泡沫堆积",
  "溢流动画",
  "压力脉动",
  "冷却塔风扇",
  "冷却塔喷淋",
  "冷凝器热气流",
  "AHU风轮旋转",
  "风管送风粒子",
  "风阀叶片开合",
  "盘管冷热变化",
  "冷冻/冷却水流动",
  "空调冷热气流",
  "格栅循环",
  "栅渣输送",
  "曝气池气泡",
  "刮泥机旋转",
  "沉降加药滴落",
  "反冲洗",
  "膜过滤渗透",
  "压滤机压紧/松开",
  "紫外线消毒",
  "浑浊度变化",
  "气泡动画",
  "蒸汽动画",
  "热辐射",
  "液滴下落",
  "四叶风机",
  "风机动画",
  "搅拌动画",
  "火焰动画",
  "风速动画",
  "喷雾动画",
  "烟气扩散",
  "物料输送",
  "箭头动画",
] as const;

/** The 46 library icons, verbatim from the live DOM (see process-icons.ts). */
function effectIcon(index: number): string {
  return SGUE_PROCESS_ANIM_ICONS[index] ?? "";
}

/* ------------------------------------------------------------------ helpers */

/** Read one picked file as a `data:` URL, the way the live uploader does. */
function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("读取图片失败"));
    reader.readAsDataURL(file);
  });
}

/**
 * Natural size of an uploaded bitmap, so the placed device keeps its ratio.
 * Bounded by a timer: a data-URL decode that never settles used to leave the
 * whole import pending forever (nothing added, no error anywhere).
 */
function measure(source: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (width: number, height: number) => {
      if (settled) return;
      settled = true;
      resolve({ width, height });
    };
    const timer = window.setTimeout(() => finish(0, 0), 1500);
    const image = new Image();
    if (/^https?:\/\//i.test(source)) {
      image.crossOrigin = "anonymous";
    }
    image.onload = () => {
      window.clearTimeout(timer);
      finish(image.naturalWidth, image.naturalHeight);
    };
    image.onerror = () => {
      window.clearTimeout(timer);
      finish(0, 0);
    };
    image.src = source;
  });
}

/* ---------------------------------------------------------------- component */

export function ProcessLibrary({ hidden }: { hidden?: boolean }) {
  const {
    tool,
    setTool,
    store,
    effect,
    setEffect,
    liquidArmed,
    liquidDrawCount,
    draftPointCount,
    canCommitLiquid,
    commitLiquidRegion,
    resetLiquidRegion,
  } = useStudio();

  /**
   * The medium / style / auto-snap choices live in the SHARED draw-settings store
   * (`lib/sgue/pipeline.ts`), not in local state: the canvas needs them to build
   * a new pipe, and two copies would drift. The live page keeps exactly these
   * three in one place too (`ve` / `be` / `ge`).
   *
   * Without this wiring `createDrawnPipe` always received `autoSnap: false`, so
   * the snap-then-orthogonal-route branch could never run on the real page (D2).
   */
  const drawSettings = useSyncExternalStore(
    subscribePipeDrawSettings,
    getPipeDrawSettingsSnapshot,
    getPipeDrawSettingsSnapshot,
  );
  const autoSnap = drawSettings.autoSnap;
  const styleFromSettings: SguePipeStyle =
    SGUE_PIPE_STYLES[Math.max(0, SGUE_PIPE_STYLE_IDS.indexOf(drawSettings.styleId))] ?? "经典发光";

  const deviceInput = useRef<HTMLInputElement>(null);

  /** The pipe the medium/style clicks apply to, when one is selected. */
  const selectedPipe = useMemo(() => {
    for (const id of store.selection) {
      const object = store.objectById(id);
      if (object?.kind === "pipe") return object;
    }
    return undefined;
  }, [store]);

  /** `(V?.style ?? be)` — the selected pipe's style wins over the panel default. */
  const currentStyle: SguePipeStyle = selectedPipe ? selectedPipe.style.style : styleFromSettings;

  /** `ve===key && z==='pipe'` — a medium only reads as selected while drawing. */
  const handleMedium = useCallback(
    (preset: SguePipePreset) => {
      // `fn()` — one shared store feeds both the panel highlight and the canvas.
      setPipeDrawSettings({ kind: preset });
      const spec = SGUE_PIPE_PRESET_TABLE.find((entry) => entry.label === preset);
      if (selectedPipe && spec) {
        const patch: Partial<SguePipeObject> = {
          style: {
            ...selectedPipe.style,
            preset,
            presetId: spec.id,
            color: spec.color,
            glow: spec.glow,
            innerColor: spec.glow,
            width: spec.width,
          },
          flow: {
            ...selectedPipe.flow,
            speed: spec.speed,
            fillRatio: spec.fillRatio,
            flowLength: spec.flowLength,
            flowDensity: spec.flowDensity,
          },
        };
        // NP-71：原站 `fn()` 收尾把选中管线的**后置** speed（＝预设 `spec.speed`）
        // 广播给全部管线，非选中管只换 `flow.speed`；且与选中管补丁**同一次提交**
        // （一次 `Ctrl+Z` 齐回，`修复批40-…` §1.F/§1.G）。
        store.updateObjects(
          speedFanout(store.project.objects, selectedPipe.id, patch, spec.speed),
        );
      }
      // `fn()` also arms the pipe tool, so the next canvas click starts a pipe.
      setTool("pipe");
    },
    [selectedPipe, setTool, store],
  );

  const handleStyle = useCallback(
    (nextId: SguePipeStyleId) => {
      // The default for NEW pipes lives in the shared store as well (`xe(e)`).
      setPipeDrawSettings({ styleId: nextId });
      if (selectedPipe) {
        // The live 管线样式 button is `onClick:()=>gn(e.value)` — the SAME `gn()`
        // the inspector's style dropdown calls — so this must delegate to the
        // model's port of it instead of re-deriving a partial patch. Two measured
        // consequences of the old partial patch (both caught by C2-1):
        //   · `gn()` also rewrites the flow for the arrow finishes
        //     (flowLength 7 / flowDensity 34 / arrowSpacing 34). Leaving 箭头间距
        //     at the stored 32 makes `xs()` paint `round(clamp(220/32,4,11))=7`
        //     travelling arrows where the live page paints 6 ⇒ 18 object layers
        //     on the canvas instead of 16 (`gn` @450905 in
        //     vendor/index-D5ygHA-v.js; the arrow count is `xs`/`Ss` @525030).
        //   · `gn()` does NOT touch the tool. It is only `fn()` (管线类型, the
        //     medium chips) that ends in `Ee('pipe')`; `gn` is `xe(e)` +
        //     `H(patch)`, where `xe` is just the `useState('classic')` setter for
        //     the default style. Switching to 绘制管线 here dropped the selection
        //     outline (`i && z==='select'`, @482757) ⇒ outlineCount 0 where the
        //     live page keeps 1.
        // NP-71：`gn()` 收尾把选中管线的**后置** speed（neon 已抬到 `max(own,1.35)`）
        // 广播给全部管线，非选中管只换 `flow.speed`。
        const next = applyStyle(selectedPipe, nextId);
        store.updateObjects(
          speedFanout(store.project.objects, selectedPipe.id, next, next.flow.speed),
        );
      }
    },
    [selectedPipe, store],
  );

  /**
   * 选择动画类型 — this only ARMS the tool; it does NOT create the object.
   *
   * Measured on the live page: clicking an animation button records the type and
   * switches to 绘制动画, and the status bar's 动画 count stays 0 — the object
   * appears when a rectangle is dragged on the canvas (see `onAnimateRegion`).
   * Our own hint says as much (「选择动画类型后…拖出矩形」), so creating the object
   * here contradicted our own copy and made the count jump on the click.
   *
   * Re-arming also DISCARDS a 液体绘制 region that was drawn but never committed —
   * the commit key goes back to disabled, like a freshly armed type.
   */
  const handleEffect = useCallback(
    (name: string) => {
      setEffect(name);
      setTool("animate");
      resetLiquidRegion();
    },
    [setEffect, setTool, resetLiquidRegion],
  );

  /**
   * 导入设备图片 — the live `Fn()` places every file in a 5×3 grid, 290px apart,
   * 145px on the long edge (48px minimum), and selects the first one.
   *
   * ROOT CAUSE of T2 §5.3 (「注入后无可观察效果」): `input.files` is a LIVE
   * FileList. Clearing `input.value` — which the live app also does, but only
   * AFTER its handler has copied the files out — empties that same object, so
   * `Array.from(files)` came back empty and the import silently returned. We now
   * snapshot first, reset the field second.
   */
  const handleDevices = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const picked = Array.from(event.currentTarget.files ?? []);
      event.currentTarget.value = "";
      if (picked.length === 0) return;
      try {
        const sources = await Promise.all(picked.map(readAsDataUrl));
        const sizes = await Promise.all(sources.map(measure));
        const already = store.project.objects.filter((object) => object.kind === "device").length;
        const stamp = Date.now();
        const added: SgueObject[] = sources.map((src, i) => {
          const n = already + i;
          const cell = n % 15;
          const jitter = Math.floor(n / 15) % 5 * 10;
          /* sources.map 与 sizes 一一对应（同一批文件探测出来的） */
          const size = sizes[i]!;
          const ratio = size.width > 0 && size.height > 0 ? size.width / size.height : 1;
          const width = ratio >= 1 ? 145 : Math.max(48, 145 * ratio);
          const height = ratio >= 1 ? Math.max(48, 145 / ratio) : 145;
          return {
            id: `device-${stamp}-${n}-${i}`,
            kind: "device",
            name: "设备",
            src,
            x: 70 + (cell % 5) * 250 + jitter,
            y: 70 + Math.floor(cell / 5) * 230 + jitter,
            width,
            height,
            rotation: 0,
            opacity: 1,
            locked: false,
            hidden: false,
          };
        });
        // task-101: 原站此处静默（实测：状态栏 6s 内仍是基础文案 `从左侧拖入 UI
        // 素材，与设备、管线自由组合`），而 `StudioStatus` 的派生会打出
        // `已添加 设备` ⇒ 先把这批新 id 登记为「不出声」，再提交。
        added.forEach((object) => markQuietAdd(object.id));
        store.commit((project) => ({ ...project, objects: [...project.objects, ...added] }));
        /* added 至少一项：sources 非空才会走到这里 */
        store.select([added[0]!.id]);
        setTool("select");
      } catch (error) {
        // Never silent again: a failing read used to look exactly like "no-op".
        console.warn("导入设备图片失败：", error);
      }
    },
    [setTool, store],
  );

  const host = useStudioHost();

  return (
    <div className="process-library px-[13px] py-4" hidden={hidden}>
      <div className="resource-heading mb-[17px] flex h-[46px] items-center">
        <div>
          <span className="section-kicker text-[10px] tracking-[1.6px] text-sgue-kicker">
            PROCESS LIBRARY
          </span>
          <h2 className="mt-[3px] text-[18px] leading-6 font-semibold text-sgue-fg">工艺组件</h2>
        </div>
      </div>

      {/* `.library-upload{width:100%;margin-top:15px;border-style:dashed!important}`
          — and `display:inline-flex`. Both matter: an inline-level box does NOT
          collapse margins, so the live gap under the heading is its own 17px
          `margin-bottom` PLUS this 15px. With a block-level `flex` the two
          collapsed to max(17px,15px) = 17px, which parked every section below
          15px high (task-12 #2/#10: uploader 200 vs 185, 编辑模式 232 vs 217). */}
      <button
        type="button"
        className={`library-upload mt-[15px] inline-flex h-8 w-full items-center justify-center gap-1.5 border-dashed px-[14px] text-[13px] ${CHROME}`}
        onClick={() => deviceInput.current?.click()}
      >
        <ImagePlus size={16} />
        导入设备图片
      </button>
      {/* Mounted under `main.studio` like the live page (P2-10), not inside this
          panel: the panel is re-created on every module switch, the host is not. */}
      {host
        ? createPortal(
            <input
              ref={deviceInput}
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={(event) => void handleDevices(event)}
            />,
            host,
          )
        : null}

      <section className={SECTION}>
        <p className={EYEBROW}>编辑模式</p>
        <div className="segmented grid grid-cols-[repeat(3,1fr)] gap-[5px]">
          {EDIT_MODES.map((mode) => {
            const active = tool === mode.tool;
            const Icon = mode.icon;
            return (
              <button
                key={mode.tool}
                type="button"
                className={`flex h-8 w-full items-center justify-center gap-1.5 px-[7px] text-xs whitespace-nowrap ${CHROME} ${active ? ON : ""}`}
                onClick={() => setTool(mode.tool)}
              >
                <Icon size={16} />
                {mode.label}
              </button>
            );
          })}
        </div>
        <div className={HINT_BARE}>
          {tool === "pipe" ? drawingHint(draftPointCount) : MODE_HINT[tool]}
        </div>
      </section>

      <section className={SECTION}>
        <p className={EYEBROW}>管线类型</p>
        <div className={`pipe-list ${TILE_GRID}`}>
          {SGUE_PIPE_PRESET_TABLE.map((entry) => {
            const active = tool === "pipe" && drawSettings.kind === entry.label;
            return (
              <button
                key={entry.id}
                type="button"
                className={`${TILE} ${CHROME} ${active ? ON_TILE : ""}`}
                onClick={() => handleMedium(entry.label)}
              >
                {/* The live button carries this colour inline as well. */}
                <span
                  className="h-3 w-3 shrink-0 rounded-full shadow-[0_0_16px]"
                  style={{ background: entry.color }}
                />
                {entry.label}
              </button>
            );
          })}
        </div>
      </section>

      <section className={SECTION}>
        <p className={EYEBROW}>管线样式</p>
        {/* The live sheet carries a global `label{margin-bottom:14px}`; `.check-row`
            only overrides display/gap/align, so the row keeps that 14px bottom
            margin — measured mb=14px on the original, 0px without this. */}
        <label className="check-row mb-[14px] flex items-center gap-2 text-[13px] text-[#a9c0d4]">
          {/* The live row is 19px tall, not 17px, and its text starts at x=101, not 94:
              a Chrome checkbox keeps its UA box `margin:3px 3px 3px 4px` (outer height
              13+3+3=19, and the 3px right margin adds to the flex `gap:8px`).
              Tailwind's preflight `margin:0` wipes that, so the row collapses to the
              text line box (17px) and everything after it sits 2px high. Restoring the
              four UA margins reproduces live exactly: h 17→19, checkbox x 73→77,
              text x 94→101, and the next section returns to y=1072.75. */}
          <input
            type="checkbox"
            className="mt-[3px] mr-[3px] mb-[3px] ml-[4px] accent-sgue-primary"
            checked={autoSnap}
            onChange={(event) => setPipeDrawSettings({ autoSnap: event.target.checked })}
          />
          新绘管线自动吸附设备
        </label>
        <p className={HINT}>开启后，将端点放在设备上；设备移动时管线自动排布。</p>
        <div className={`pipe-style-list ${TILE_GRID}`}>
          {SGUE_PIPE_STYLES.map((label, index) => {
            /* 两个常量表一一对应 */
            const id = SGUE_PIPE_STYLE_IDS[index]!;
            const active = currentStyle === label;
            return (
              <button
                key={label}
                type="button"
                className={`flex h-auto min-h-[38px] w-full min-w-0 flex-col items-start gap-1.5 p-[7px] text-xs ${CHROME} ${active ? ON_TILE : ""}`}
                onClick={() => handleStyle(id)}
              >
                <span
                  className={`pipe-style-preview ${id} ${PREVIEW_STRUCT} ${PIPE_PREVIEW[id]}`}
                  aria-hidden="true"
                />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className={SECTION}>
        <p className={EYEBROW}>动画组件</p>
        {/*
         * 「完成液体绘制」 ＋ 节点流程提示 — the live page renders BOTH inside ONE
         * class-less <div> placed BEFORE the tile grid: neither inside it (an
         * earlier pass put the key in the grid, which made the grid 47 children
         * and the key 113×38) nor after it (the hint used to sit at the section's
         * end, outside the viewport at 1440×900). Measured against the source page
         * 2026-10-04: key 108×32 `inline-flex` / 13px / padding 0 14px, hint <p>
         * with a 12px bottom margin, grid pushed to y=570 with its 46 tiles.
         *
         * Picking 液体绘制 ADDS this block — the key is disabled until a region has
         * been drawn, and pressing it creates the object and leaves 绘制模式, so the
         * block disappears again.
         *
         * ⚠ The wrapper must stay class-less: the hint's 10px top margin has to
         * collapse out of it, which is what makes the wrapper 102px tall and the
         * grid land at y=570.
         *
         * ⚠ The live 点击起点 hit radius was NOT measured (see CanvasScene's
         * LIQUID_FIRST_NODE_HIT) — that is the one clause of the hint sentence no
         * acceptance pass has ever confirmed against the source page.
         */}
        {liquidArmed ? (
          <div>
            <p className={`${HINT_BARE} mb-3`}>
              {`依次点击添加节点，点击起点或按 Enter / 右键完成；Backspace 撤回，Esc 取消。已添加 ${liquidDrawCount} 个节点。`}
            </p>
            <button
              type="button"
              className={`${CHROME} inline-flex h-8 items-center whitespace-normal px-3.5 text-[13px]`}
              disabled={!canCommitLiquid}
              onClick={commitLiquidRegion}
            >
              {LIQUID_COMMIT_LABEL}
            </button>
          </div>
        ) : null}
        <div className={`effect-list ${TILE_GRID}`}>
          {EFFECTS.map((name, index) => {
            const active = tool === "animate" && effect === name;
            return (
              <Fragment key={name}>
                <button
                  type="button"
                  className={`${TILE} whitespace-normal ${CHROME} ${active ? ON_TILE : ""}`}
                  onClick={() => handleEffect(name)}
                >
                  {/* The live page INLINES the icon <svg> inside the button; an
                      <img> paints the same pixels but leaves a different DOM, which
                      the acceptance pass flagged as "46 动画无图标". */}
                  <span
                    className="shrink-0 [&>svg]:block"
                    aria-hidden
                    dangerouslySetInnerHTML={{ __html: effectIcon(index) }}
                  />
                  {name}
                </button>
              </Fragment>
            );
          })}
        </div>
      </section>
    </div>
  );
}
