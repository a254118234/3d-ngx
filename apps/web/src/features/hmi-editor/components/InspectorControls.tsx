"use client";

/**
 * InspectorControls — the property area of the inspector.
 *
 * One control primitive per live control shape, all of them reused, all of them
 * writing straight into the P0 store. Nothing here keeps its own copy of a
 * model value: every `value` comes from the selected object and every change
 * goes back through `store.updateObject`, so the canvas and the panel can never
 * disagree.
 *
 * Measured facts this file encodes (sources: gaps.json `inspectorVisible`,
 * panels/06-panel_inspector-panel.txt, behavior/T1-inspector-raw.json, and the
 * unminified vendor panel source in docs/research/.../vendor):
 *
 *  · The panel is TYPE-SWITCHED. The live bundle renders
 *    `selected && !selected.ui && <>当前设备…</>`, `selected && <section>当前动画…`,
 *    `<section>当前管线…`, `<section>当前文本…`, and nothing at all while ≥2
 *    objects are selected (the card then reads 未选择对象 / 点击画布对象后可操作,
 *    with `input[type=number]` count = 0). 编组 is not recognised by the panel
 *    either — T3 measured 对象 / 未选择对象 with a group selected.
 *  · Rows: label / range-control / opacity-control are `display:grid`, 8px gap,
 *    14px bottom margin, 13px text #a9c0d4. `.switch` rows have margin-bottom 0
 *    and a 24px pitch.
 *  · `.number-entry` is 32px tall, 137.5px wide, 6px radius, 1px #7bafd747 over
 *    #131f32db; its `−`/`+` pair is 28×32 at 5px radius, and the opacity variant
 *    narrows that pair to 24px and right-aligns a 25px-tall input.
 *  · `min`/`max`/`step` for every input are copied verbatim from the live DOM;
 *    gaps.json only captured `type`/`value`, the rest came from the panel dump.
 *  · Sliders inside `.range-control` are the NATIVE widget tinted with
 *    `accent-color:#1ed7ff`; the two opacity sliders instead paint their own
 *    3px `currentColor` track and a 20px round thumb (see OPACITY_SLIDER).
 *
 * ---------------------------------------------------------------------------
 * LAYOUT TRAPS — read this before adding a control.
 *
 * Tailwind's preflight zeroes several browser defaults that the live stylesheet
 * RELIES on, so a naively-written control is a few pixels too tall and the error
 * accumulates down the panel. All four traps below were found by rendering the
 * real page at 1440×900 and diffing every block's rect against
 * panels/06-panel_inspector-panel.txt; after the fixes all 35 blocks and the
 * panel's `scrollHeight` (2460) match the reference exactly.
 *
 *  1. `html { line-height: 1.5 }` (preflight) makes a 13px caption 20px tall.
 *     The live `label` is `grid-template-rows: 17px 40px`, so its caption row is
 *     **17px** — hence `leading-[17px]` in FIELD. Without it every labelled block
 *     is +3px (nine of them in the pipe panel = +27px of drift).
 *  2. Preflight zeroes `p` margins. The live `.hint` computes
 *     `margin: 12px 0px 13px`: the 13px bottom is the browser's default
 *     `margin-bottom: 1em` at 13px type, and it is what separates the hint from
 *     the first control. Restore it explicitly (`mb-[13px]`).
 *     The gap ABOVE a hint is 14px, not 12px: the live check-row keeps
 *     `label{margin-bottom:14px}`, which wins the margin collapse over
 *     `.hint{margin-top:12px}` — hence `mt-3.5` on the pipeline hint.
 *  3. Preflight zeroes the default `margin: 3px 3px 3px 4px` on checkboxes. The
 *     live 自动吸附设备 row is 19px because that margin makes its 13px box 19px
 *     tall; with the margin gone the row grows to the 20px line box. Pinned with
 *     `h-[19px]`, which is the measured value.
 *  4. Do not invent gaps. The 工程文件 block's 保存/打开 JSON grid starts exactly
 *     at the bottom of the 自动排布设备 row (2449 = 2449); a plausible-looking
 *     `mt-[3px]` there pushed the whole tail of the panel down by 3px and moved
 *     `scrollHeight` to 2463.
 *
 * Anything that changes a block's height by N px shifts every following block by
 * N px, so re-measure the whole column rather than eyeballing one row.
 * ---------------------------------------------------------------------------
 */

import {
  ArrowDownToLine,
  Download,
  FileImage,
  FolderOpen,
  Play,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Type,
  Video,
  WandSparkles,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { SGUE_EFFECT_DEFAULTS, findAnimationDef } from "@idt/hmi-core/animations";
import {
  EXPORT_STATUS,
  PANORAMA_KEY,
  pickProjectFileText,
  subscribePanoramaProgress,
} from "@idt/hmi-core/export";
import { applyStyle, innerWidthOf, speedFanout } from "@idt/hmi-core/pipeline";
import initialProjectJson from "@idt/hmi-core/initial-project.json";
import { parseProject } from "@idt/hmi-core/project-json";
import {
  SGUE_FLOW_STATES,
  SGUE_PIPE_PRESET_TABLE,
  SGUE_PIPE_STYLE_IDS,
  SGUE_PIPE_STYLES,
  arrangeDevices,
  legacyTextObject,
  statusAdded,
  statusDeleted,
  type SgueAnimationObject,
  type SgueFlowStateId,
  type SgueLineCap,
  type SgueObject,
  type SguePipeFlowParams,
  type SguePipeObject,
  type SguePipeStyle,
  type SguePipeStyleId,
  type SguePipeStyleParams,
  type SgueTextObject,
  type SgueUiStyle,
} from "@idt/hmi-core/model";
import { useStudio } from "./StudioContext";
/*
 * ALL THREE import entrances share this ONE routine — the rail
 * (`ProjectLibrary.tsx`), the top bar (`TopBar` → `SgueTopActions.replaceProject`)
 * and the inspector below — so they cannot drift apart again (H88). It wipes both
 * history stacks (`resetHistory`) and selects the file's first pipe, which is why
 * an import cannot be undone and why the inspector opens on the first pipe rather
 * than 「未选择对象」.
 */
import { applyImportedProject } from "./ExportMenu";
import { SGUE_ASSETS } from "@idt/hmi-core/assets";

/* ------------------------------------------------------------------ styling */

/**
 * label / .range-control / .opacity-control — grid, 8px gap, 14px bottom margin.
 *
 * `leading-[17px]` is load-bearing: the live `label` is
 * `grid-template-rows: 17px 40px`, i.e. its caption row is 17px tall. Tailwind's
 * preflight sets `html{line-height:1.5}`, which would make that row 20px and every
 * labelled block 3px too tall (9 such blocks in the pipe panel = 27px of drift).
 */
const FIELD = "grid gap-2 mb-3.5 text-[13px] leading-[17px] text-[#a9c0d4]";
const EYEBROW = "eyebrow mb-3 text-xs font-medium tracking-[0.4px] text-sgue-eyebrow";
/**
 * `label.check-row` — the one measured check row, shared by the pipe panel's
 * 自动吸附设备 and the UI panel's 使用原始配色 so the two can never drift.
 *
 * Live rule: `.check-row{align-items:center;gap:8px;display:flex!important}`
 * (live @33379) overrides only the display of the 14px/`#a9c0d4` `label` base,
 * so the computed margin-bottom stays 14px and the type stays 13px. `h-[19px]`
 * is measured, not derived: the live row is 19px because its checkbox keeps the
 * UA default `margin:3px 3px 3px 4px` (13 + 3 + 3) — `ml-1`/`mr-[3px]` reproduce
 * the horizontal halves (4px left, 3px right); preflight zeroes all four, hence
 * the pinned height instead of relying on the margin to add up.
 */
const CHECK_ROW =
  "check-row mb-[14px] flex h-[19px] items-center gap-2 text-[13px] text-[#a9c0d4]";
/** select: 40px tall, 7px radius, 1px #7bafd747 over #131f32eb, 12px/36px padding. */
const SELECT =
  "h-10 w-full rounded-[7px] border border-[rgba(123,175,215,0.28)] bg-[rgba(19,31,50,0.92)] py-0 pr-9 pl-3 text-[13px] text-[#e8f8ff] disabled:cursor-not-allowed disabled:opacity-[0.42]";
/** input[type=color]: 40px tall, 7px radius, 3px inner padding. */
const COLOR_INPUT =
  "h-10 w-full rounded-[7px] border border-[rgba(123,175,215,0.25)] bg-[rgba(19,31,50,0.8)] p-[3px] disabled:cursor-not-allowed disabled:opacity-[0.42]";
/** textarea — 当前文本 文字内容, rows=3. Geometry approximated from the dump. */
const TEXTAREA =
  "w-full resize-y rounded-[7px] border border-[rgba(123,175,215,0.28)] bg-[rgba(19,31,50,0.92)] p-3 text-[13px] text-[#e8f8ff] disabled:cursor-not-allowed disabled:opacity-[0.42]";
/** .number-entry — the −/input/+ triple with its unit. */
const NUMBER_ENTRY =
  "number-entry flex h-8 min-w-[82px] items-center overflow-hidden rounded-[6px] border border-[rgba(123,175,215,0.28)] bg-[rgba(19,31,50,0.86)] pr-2";
/**
 * Both number boxes share this base and then pick ONE variant below. The two
 * variants must never be concatenated: Tailwind resolves same-property
 * utilities by stylesheet order, not by the order they appear in the class
 * attribute, so stacking two font sizes (or two text colours) on one element
 * would be a coin flip.
 *
 * `border-none` is not decoration: Tailwind's preflight puts `border-style:
 * solid` on every element, while the live page keeps the UA default `none`.
 * Both boxes have `border-width:0`, so the two are visually identical — but the
 * computed `border-style` differed (`solid` vs `none`) until this was added.
 */
const NUMBER_INPUT_BASE =
  "w-0 min-w-0 flex-1 border-0 border-none bg-transparent outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none disabled:cursor-not-allowed";
/** .number-entry input — 30px tall, 9px/6px padding, bold #e8f8ff. */
const NUMBER_INPUT = `${NUMBER_INPUT_BASE} h-[30px] py-0 pr-1.5 pl-[9px] text-[13px] font-bold text-[#e8f8ff]`;
/** .opacity-percent input — 25px tall, right-aligned, 5px 2px padding. */
const PERCENT_INPUT = `${NUMBER_INPUT_BASE} h-[25px] py-[5px] pr-0.5 pl-0.5 text-right text-[13px] text-[#a9c0d4]`;
/**
 * `.number-step-buttons button` — 28×32, 5px radius, 13px glyph.
 *
 * The glyph size is NOT the `.number-step-buttons button{font-size:18px}` rule
 * (live @248): `.integrated-studio button{font-size:13px}` (live @25591) also
 * matches at 0-1-1 and wins on source order, and the same rule supplies the
 * `#182333` / `#2b3b50` / 5px-radius skin. Measured both ends:
 * `bg rgb(24,35,51)`, `border rgb(43,59,80)`, `radius 5px`, `font-size 13px`.
 */
const STEP_BUTTON =
  "inline-flex h-8 w-7 shrink-0 cursor-pointer touch-none items-center justify-center rounded-[5px] border border-solid border-sgue-line-3 bg-[#182333] p-0 text-[13px] leading-none text-sgue-fg-btn select-none hover:bg-sgue-hover active:bg-[#2769c5] active:text-white disabled:cursor-not-allowed disabled:opacity-[0.42]";
/**
 * `.opacity-percent .number-step-buttons button` — the live stylesheet narrows
 * exactly these to 24px. Measured on the live page (detail-swatch, all three
 * `.opacity-percent` boxes): `rect 24×32`, `min-width 24px`.
 */
const STEP_BUTTON_NARROW = STEP_BUTTON.replace("w-7", "w-6");
const UNIT = "shrink-0 text-[11px] text-[#7f9db8] not-italic";
/**
 * The two `.opacity-control` sliders are NOT the native widget: the live CSS
 * strips the appearance and paints a 3px `currentColor` track plus a 20px thumb
 * with a 3px #a9c0d4 ring (margin-top -8.5px centres it on the 3px track).
 */
const OPACITY_SLIDER =
  "h-8 min-w-0 flex-1 cursor-pointer touch-none appearance-none border-0 bg-transparent p-0 [&::-webkit-slider-runnable-track]:h-[3px] [&::-webkit-slider-runnable-track]:bg-current [&::-webkit-slider-thumb]:mt-[-8.5px] [&::-webkit-slider-thumb]:h-5 [&::-webkit-slider-thumb]:w-5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-[3px] [&::-webkit-slider-thumb]:border-solid [&::-webkit-slider-thumb]:border-[#a9c0d4] [&::-webkit-slider-thumb]:bg-[#132030] [&::-moz-range-track]:h-[3px] [&::-moz-range-track]:bg-[#a9c0d4] [&::-moz-range-thumb]:h-3.5 [&::-moz-range-thumb]:w-3.5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-[3px] [&::-moz-range-thumb]:border-solid [&::-moz-range-thumb]:border-[#a9c0d4] [&::-moz-range-thumb]:bg-[#132030] disabled:cursor-not-allowed disabled:opacity-[0.42]";
/** A `.range-control` slider: the native widget, tinted. */
const RANGE_SLIDER =
  "mx-0.5 my-0.5 h-4 w-[calc(100%-4px)] cursor-pointer accent-[#1ed7ff] disabled:cursor-not-allowed disabled:opacity-[0.42]";
/**
 * `.nested-controls` — the panel the two "revealed" groups live in
 * (管线颜色分段's 分段颜色 + 分段起点, and 阀门位置 under 阀门关闭演示).
 * Measured: #08122261 on #7bafd72e, 7px radius, padding 10px 10px 2px, mb 14px.
 */
const NESTED_CONTROLS =
  "nested-controls mb-3.5 rounded-[7px] border border-[rgba(123,175,215,0.18)] bg-[rgba(8,18,34,0.38)] px-2.5 pt-2.5 pb-0.5";
/**
 * The panel's shared button look — 32px tall, 5px radius. The base deliberately
 * carries NO background, border colour, text colour or text size: each variant
 * below supplies exactly one of each, so no two same-property utilities ever
 * meet on the same element.
 */
const PANEL_BUTTON =
  "inline-flex h-8 items-center justify-center gap-1.5 rounded-sgue border text-[13px] transition-[background,border-color] duration-[120ms]";
const PANEL_BUTTON_ENABLED = `${PANEL_BUTTON} cursor-pointer border-sgue-line-3 bg-[#182333] text-sgue-fg-btn hover:bg-sgue-hover hover:border-sgue-hover-line`;
/**
 * `.export-grid button` — the same shell at 31px, 11px type and 7px side
 * padding. Separate constants rather than overrides on PANEL_BUTTON: `h-8` +
 * `h-[31px]` and `text-[13px]` + `text-[11px]` are genuine conflicts. The three
 * looks (enabled / disabled / danger) are complete class sets and are never
 * layered.
 *
 * 删除选择's danger look is NOT the live `button.danger` palette: that rule
 * (`background:#6f232ab8; border-color:#ff584a59`, live #35) loses to
 * `.integrated-studio button{background:#182333; border-color:#2b3b50}` (live
 * #262) at the same specificity, and no `.integrated-studio button.danger`
 * exists. Only its `color:#ffd8d8` survives. Measured both ends.
 */
const GRID_BUTTON =
  "inline-flex h-[31px] items-center justify-center gap-1.5 rounded-sgue border px-[7px] text-[11px] whitespace-normal transition-[background,border-color] duration-[120ms]";
const GRID_BUTTON_ENABLED = `${GRID_BUTTON} cursor-pointer border-sgue-line-3 bg-[#182333] text-sgue-fg-btn hover:bg-sgue-hover hover:border-sgue-hover-line`;
/* Disabled buttons must not react to hover (live CSS: `button:disabled:hover`). */
const GRID_BUTTON_DISABLED = `${GRID_BUTTON} cursor-not-allowed border-sgue-line-3 bg-[#182333] text-sgue-fg-btn opacity-[0.42]`;
const GRID_BUTTON_DANGER = `${GRID_BUTTON} cursor-pointer border-sgue-line-3 bg-[#182333] text-[#ffd8d8] hover:bg-sgue-hover hover:border-sgue-hover-line`;
const GRID_BUTTON_DANGER_DISABLED = `${GRID_BUTTON} cursor-not-allowed border-sgue-line-3 bg-[#182333] text-[#ffd8d8] opacity-[0.42]`;

/* ---------------------------------------------------------------- selection */

/**
 * What the panel is currently looking at — resolved from the 「主选」, NOT from the
 * selection count.
 *
 * `none` covers an empty selection and 编组 only: the live panel shows 未选择对象
 * for those two, and exposes no numeric control for either (`input[type=number]`
 * count = 0). It deliberately does NOT cover multi-select any more — that was the
 * defect (review §6.8 A): a layer-row shift-click keeps the row you touched as the
 * 「主选」 (@464894 `Jn` sets its per-kind primary on every path, shift included),
 * so collapsing a multi-id set to `none` blanked a panel the live page still
 * renders — measured, live = 14 inputs + 对象名称 `设备详情按钮`, ours = 0 inputs.
 */
export type InspectorTargetState = "none" | "pipe" | "device" | "ui" | "animation" | "text";

export interface InspectorTarget {
  state: InspectorTargetState;
  /** The single selected object, when `state !== "none"`. */
  object?: SgueObject;
  /** Chip in the panel heading. Measured: 管线 for a pipe, 对象 for a device. */
  tag: string;
  card: { title: string; subtitle: string };
}

/**
 * Heading chip per kind. 管线 (pipe) and 对象 (device) are measured; the other
 * three are inferred from the `.ui-inspector` eyebrow and StudioContext.
 */
const KIND_TAG: Record<string, string> = {
  pipe: "管线",
  device: "对象",
  ui: "UI",
  animation: "动画",
  text: "文本",
};
/**
 * Selection-card second line.
 *
 * The live page is a chain of four lookups, not a per-kind table — the bundle
 * renders it verbatim at @504489:
 *
 *   Ht ? `设备对象` : Ut ? `文本对象` : B ? `动画组件` : V ? `管线对象`
 *      : `点击画布对象后可操作`
 *
 * with (bundle @441011) `Ht = devices.find(id === selectedDeviceId)`,
 * `Ut = texts.find(id === selectedTextId)`, `B = animations.find(...)`,
 * `V = selectedPipe` — and the live `devices` array also holds UI assets
 * (`ui: true`), so a UI object reads 设备对象. That is why 设备对象 is the
 * fallback here and why `ui` must stay absent: the earlier table's UI 组件 was
 * wrong. `text` is NOT absent — the 添加旧版文本 path really does read 文本对象
 * (measured both ends: original `文本框/文本对象` vs clone `文本/设备对象`).
 */
const KIND_SUBTITLE: Record<string, string> = {
  pipe: "管线对象",
  animation: "动画组件",
  text: "文本对象",
};

/** The live card for an empty selection, verbatim. */
const NONE_TARGET: InspectorTarget = {
  state: "none",
  tag: "对象",
  card: { title: "未选择对象", subtitle: "点击画布对象后可操作" },
};

/**
 * 当前选择卡片第一行（H90 → A3）。
 *
 * 上游是**渲染期按 kind 查表**（bundle @441221）：
 *   `qt = Ht ? Ht.name : Ut ? '文本框' : B ? Yo[B.kind].label : V ? Go[V.kind].label : '未选择对象'`
 * 即 **设备**读对象 `name`、**文本**读常量 `文本框`、**动画/管线**读各自 `kind` 的 label。
 * 克隆此前一律读 `object.name`（写入期固化的拷贝）⇒ 改一次「工业介质预设」后卡片标题
 * 不跟随，而图层行跟随（`LayerLibrary.tsx:150-155 pipeMediumLabel`），克隆**自己内部**
 * 就分叉（D1，`tester-mouse` 在构建 #4 上已真机取证：两端 `selects[0].value` 都变
 * `gas`，上游卡片 `气体 管线对象`、克隆仍 `液体铺设 管线对象`）。
 *
 * 本次只把**管线**一支出表口径（A3 的验收判据正是它）：`presetLabelOf(presetIdOf(style))`
 * 与图层行 `pipeMediumLabel(pipe)` 对表内 8 个已知介质**逐字相等**（`presetIdOf` 的
 * 「按 label 反查 id」让缺 `presetId` 的旧对象也命中同一个 id ⇒ 两处回退链在这里收敛）；
 * 只有表外的非法 id 会分叉，那正是 D3「已知可接受差异（⛔ 不修，上游此时直接抛
 * `TypeError`）」。
 * 动画侧（D2，需 `animations.ts` 新增 label 解析 helper）写侧归属未定 ⇒ 本次**不落**，
 * 保持 `object.name`，与改动前逐字相同。
 */
function selectionCardTitle(object: SgueObject): string {
  if (object.kind === "text") return "文本框";
  if (object.kind === "pipe") return presetLabelOf(presetIdOf(object.style));
  return object.name;
}

function deriveTarget(picked: SgueObject[], primary: SgueObject | undefined): InspectorTarget {
  // Ladder (review §6.0, L2): a set of exactly ONE wins — every `select([id])`
  // caller (canvas click, drawing tools, import, 编组…) then keeps describing what
  // it just picked, and none of them needs a second writer — otherwise the
  // 「主选」 decides, which is exactly what the layer rows write. The live page has
  // one per-kind primary instead of one id, but with a single panel the difference
  // is invisible; only the write gestures differ.
  const object = picked.length === 1 ? picked[0] : primary;
  if (!object) return NONE_TARGET;
  // 编组 is invisible to the property panel on the live site (measured T3).
  if (object.kind === "group") return NONE_TARGET;
  const { kind } = object;
  return {
    state: kind,
    object,
    tag: KIND_TAG[kind] ?? "对象",
    // The live title is `Ht ? Ht.name : Ut ? 文本框 : B ? Yo[B.kind].label : V ?
    // Go[V.kind].label : 未选择对象` (bundle @441221) — see `selectionCardTitle`.
    card: {
      title: selectionCardTitle(object),
      subtitle: KIND_SUBTITLE[kind] ?? "设备对象",
    },
  };
}

/**
 * Reads the store and reports which property block the panel must render.
 * Shared by InspectorPanel (heading + export grid) and InspectorControls (the
 * property area), so the two can never disagree about the current selection.
 */
export function useInspectorTarget(): InspectorTarget {
  const { store } = useStudio();
  const picked = store.project.objects.filter((o) => store.selection.includes(o.id));
  // Resolved against the CURRENT objects, so a stale id can never survive a
  // project replacement: `primaryId` is transient UI state, not project state
  // (see `SgueStore.primaryId`).
  const primary = store.primaryId
    ? store.project.objects.find((o) => o.id === store.primaryId)
    : undefined;
  return useMemo(() => deriveTarget(picked, primary), [picked, primary]);
}

/* -------------------------------------------------------------- primitives */

/**
 * Clamp to the control's RANGE — but never snap the value onto `step`.
 *
 * Measured on the live page: typing 流速 = 1.25 keeps 1.25 all the way into the
 * model (the canvas animation runs at 0.8s = 1/1.25). Only the number BOX prints
 * a rounded figure; the stored value is never quantised. Snapping here silently
 * rewrote what the user typed — 1.25 → 1 (canvas 0.769s instead of 0.8s),
 * 22.5 → 23, 9.5 → 10, 4.95 → 5 — which T6 caught by diffing the canvas CSS
 * between the two sites.
 */
function clampToStep(value: number, min: number, max: number, step: number): number {
  void step;
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

/** Trim float noise (0.30000000000000004 → 0.3) without forcing decimals. */
/**
 * The number box shows ONE decimal at most.
 *
 * Measured on the live page: an internal width of 4.95 reads as `5` and a flow
 * speed of 1.25 reads as `1.3`, while the paired range slider keeps the exact
 * value. Our old rule (`toFixed(4)`) printed the raw value in every number box,
 * so the two controls disagreed with the original (flagged by T3).
 */
function tidy(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Decimal places the number box prints — this is the live `cs` component's
 * per-control `precision`, and it is derivable from the step:
 * step ≥ 1 → integer (拐角圆滑度 22.5 → `23`, 宽度 9.5 → `10`),
 * step 0.5 / 0.1 → one decimal (4.95 → `5`, 1.25 → `1.3`),
 * step 0.05 → two decimals (整体大小 0.25 must stay `0.25`, not `0.3`).
 */
function displayDecimals(step: number): number {
  if (step >= 1) return 0;
  const text = String(step);
  const dot = text.indexOf(".");
  return dot < 0 ? 0 : text.length - dot - 1;
}

/**
 * The number BOX prints a rounded figure; the stored value is never quantised.
 * `Number(...)` drops the trailing zeros `toFixed` adds, so 5.0 prints `5`.
 */
function displayNumber(value: number, step: number): number {
  return Number(value.toFixed(displayDecimals(step)));
}

interface StepButtonsProps {
  label: string;
  disabled?: boolean;
  narrow?: boolean;
  /** Replaces the dark `STEP_BUTTON` skin (the colour picker's white pair). */
  buttonClass?: string;
  /**
   * Long press repeats. Only the colour-picker number boxes have it: the live
   * `te` component arms `setTimeout(repeat, 400)` on pointerdown and the repeat
   * chain then re-arms itself every 80ms, cancelling on pointerup / cancel /
   * lostpointercapture. The plain inspector fields step once per click.
   */
  hold?: boolean;
  onStep: (direction: -1 | 1) => void;
}

function StepButtons({ label, disabled, narrow, buttonClass, hold, onStep }: StepButtonsProps) {
  const cls = buttonClass ?? (narrow ? STEP_BUTTON_NARROW : STEP_BUTTON);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /**
   * The repeat chain runs OUTSIDE React's render, so the `onStep` it calls must
   * be the newest one — otherwise every tick would recompute from the value the
   * press started on and the box would never advance past one step. The ref is
   * refreshed in an effect (not during render: `react-hooks/refs`).
   */
  const stepRef = useRef(onStep);
  useEffect(() => {
    stepRef.current = onStep;
  }, [onStep]);

  const stopHold = () => {
    if (holdTimer.current !== null) {
      clearTimeout(holdTimer.current);
      holdTimer.current = null;
    }
  };
  useEffect(
    () => () => {
      if (holdTimer.current !== null) clearTimeout(holdTimer.current);
    },
    [],
  );

  const startHold = (direction: -1 | 1) => {
    if (!hold || disabled) return;
    stopHold();
    const repeat = () => {
      stepRef.current(direction);
      holdTimer.current = setTimeout(repeat, 80);
    };
    holdTimer.current = setTimeout(repeat, 400);
  };

  /** Upstream takes the step on pointerdown and keeps `click` for `detail === 0`
   *  (keyboard activation) only, so one press is exactly one immediate step. */
  const steps = [
    { direction: -1 as const, glyph: "−", suffix: "减少" },
    { direction: 1 as const, glyph: "+", suffix: "增加" },
  ];
  return (
    <span className="number-step-buttons inline-flex shrink-0 gap-0.5">
      {steps.map(({ direction, glyph, suffix }) => (
        <button
          key={suffix}
          type="button"
          className={cls}
          disabled={disabled}
          aria-label={`${label}${suffix}`}
          onPointerDown={
            hold
              ? (event) => {
                  if (event.button !== 0) return;
                  event.preventDefault();
                  event.stopPropagation();
                  onStep(direction);
                  startHold(direction);
                }
              : undefined
          }
          onPointerUp={hold ? stopHold : undefined}
          onPointerCancel={hold ? stopHold : undefined}
          onLostPointerCapture={hold ? stopHold : undefined}
          onClick={
            hold
              ? (event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  if (event.detail === 0) stepRef.current(direction);
                }
              : () => onStep(direction)
          }
        >
          {glyph}
        </button>
      ))}
    </span>
  );
}

interface NumberEntryProps {
  /** Drives the `aria-label` of the number input: `${label}数值`. */
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  disabled?: boolean;
  onChange: (value: number) => void;
}

/**
 * `.number-entry` — the `−` / number / `+` triple with its trailing unit.
 * Typing is kept in a local draft so intermediate states ("1.", "-") survive;
 * the draft is dropped on blur, which is also where the value is clamped.
 */
function NumberEntry({ label, value, min, max, step, unit, disabled, onChange }: NumberEntryProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? String(displayNumber(value, step));

  /**
   * The draft is only meant to carry an intermediate string (`1.`, `-`) that
   * the store cannot represent. An EXTERNAL change — a resize handle dragging
   * the object, a preset, an import — must win over it, otherwise the box keeps
   * the stale string AND the next blur commits it, silently reverting the drag.
   * `pushedRef` holds the last value THIS input handed to the store, so the
   * draft survives the echo of our own `onChange` but is dropped for anyone
   * else's change.
   */
  const pushedRef = useRef(value);
  useEffect(() => {
    if (!Object.is(pushedRef.current, value)) setDraft(null);
  }, [value]);

  const commit = (next: number) => onChange(clampToStep(next, min, max, step));

  return (
    <span className={NUMBER_ENTRY}>
      <span className="live-number flex w-[116px] min-w-0 items-center gap-[3px]">
        <input
          type="number"
          className={NUMBER_INPUT}
          aria-label={`${label}数值`}
          value={shown}
          min={min}
          max={max}
          step={step}
          disabled={disabled}
          onChange={(event) => {
            const raw = event.target.value;
            setDraft(raw);
            const parsed = Number(raw);
            if (raw.trim() !== "" && Number.isFinite(parsed) && parsed >= min && parsed <= max) {
              pushedRef.current = clampToStep(parsed, min, max, step);
              onChange(pushedRef.current);
            }
          }}
          onBlur={() => {
            if (draft !== null) {
              /* NP-104（Fix-1）—— 上游只在「框内文本还没被提交」时补一条历史：实测键入 `30`
                 后失焦**不再**多压一条内容相同的 `30`（原站 1 条、克隆原先 2 条）；末值被范围
                 守卫拒绝时（`567` → 80）仍补交，与原站逐值一致
                 （`_150交接\定因-数值框键入撤销粒度-20261004.md` §6 R3）。 */
              const next = clampToStep(Number(draft), min, max, step);
              if (!Object.is(next, value)) commit(next);
              setDraft(null);
            }
          }}
        />
        <StepButtons
          label={`${label}数值`}
          disabled={disabled}
          onStep={(direction) => commit(value + direction * step)}
        />
      </span>
      {unit ? <em className={UNIT}>{unit}</em> : null}
    </span>
  );
}

interface RangeControlProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  disabled?: boolean;
  onChange: (value: number) => void;
  /**
   * Slider scale when it differs from the number entry — 管内填充比例 shows
   * `0–100 %` in the number box but drives a `0–1` slider (measured).
   */
  slider?: { value: number; min: number; max: number; step: number; onChange: (value: number) => void };
}

/** `.range-control` — heading row with the number entry, then a native slider. */
function RangeControl({
  label,
  value,
  min,
  max,
  step,
  unit,
  disabled,
  onChange,
  slider,
}: RangeControlProps) {
  const track = slider ?? { value, min, max, step, onChange };
  return (
    <div className={`range-control ${FIELD}`} role="group" aria-label={label}>
      <span className="control-heading flex h-8 items-center justify-between gap-3">
        <span>{label}</span>
        <NumberEntry
          label={label}
          value={value}
          min={min}
          max={max}
          step={step}
          unit={unit}
          disabled={disabled}
          onChange={onChange}
        />
      </span>
      <input
        type="range"
        className={RANGE_SLIDER}
        aria-label={label}
        min={track.min}
        max={track.max}
        step={track.step}
        value={track.value}
        disabled={disabled}
        onChange={(event) => track.onChange(clampToStep(Number(event.target.value), track.min, track.max, track.step))}
      />
    </div>
  );
}

interface OpacityControlProps {
  /** 管线底色透明度 / 内部细线透明度 / 透明度 — always a 0–100 percentage. */
  label: string;
  percent: number;
  disabled?: boolean;
  onChange: (percent: number) => void;
}

/**
 * `.opacity-control` — a self-painted slider next to a 108px percent box.
 * Both the slider and the number box are 0–100 here; the model keeps 0–1, so
 * the two call sites divide by 100.
 */
function OpacityControl({ label, percent, disabled, onChange }: OpacityControlProps) {
  const set = (next: number) => onChange(clampToStep(next, 0, 100, 1));

  return (
    <div className={`opacity-control ${FIELD}`} role="group" aria-label={label}>
      <span>{label}</span>
      <div className="opacity-control-row flex min-w-0 items-center gap-[18px]">
        <input
          type="range"
          className={OPACITY_SLIDER}
          aria-label={`${label}滑条`}
          min={0}
          max={100}
          step={1}
          aria-valuetext={`${percent}%`}
          value={percent}
          disabled={disabled}
          onChange={(event) => set(Number(event.target.value))}
        />
        <span className="opacity-percent flex shrink-0 grow-0 basis-[108px] items-center border-b border-[#526074]">
          <span className="live-number flex w-[94px] min-w-0 items-center gap-[3px]">
            <input
              type="number"
              className={PERCENT_INPUT}
              aria-label={`${label}百分比`}
              min={0}
              max={100}
              step={1}
              value={percent}
              disabled={disabled}
              onChange={(event) => {
                const raw = event.target.value;
                if (raw.trim() !== "") set(Number(raw));
              }}
            />
            <StepButtons
              label={`${label}百分比`}
              disabled={disabled}
              narrow
              onStep={(direction) => set(percent + direction)}
            />
          </span>
          <span>%</span>
        </span>
      </div>
    </div>
  );
}

interface SwitchRowProps {
  label: string;
  checked: boolean;
  disabled?: boolean;
  /** The live 当前动画 switches pass 17; every other switch uses 16. */
  iconSize?: number;
  onChange: (checked: boolean) => void;
}

/**
 * `label.switch` — the live control is a NATIVE checkbox tinted with
 * `accent-color:#1ed7ff`, not a custom switch. Its icon is lucide-sparkles.
 * The 24px row pitch comes from the browser's default 3px input margin on the
 * live page; Tailwind's preflight zeroes that, so the height is stated instead.
 */
function SwitchRow({ label, checked, disabled, iconSize = 16, onChange }: SwitchRowProps) {
  return (
    <label className="switch grid min-h-6 grid-cols-[1fr_auto] items-center text-[13px] text-[#a9c0d4]">
      <span className="inline-flex items-center gap-2">
        <Sparkles size={iconSize} className="shrink-0" />
        {label}
      </span>
      <input
        type="checkbox"
        className="h-[18px] w-[18px] mr-[3px] accent-[#1ed7ff] disabled:cursor-not-allowed disabled:opacity-[0.42]"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
    </label>
  );
}

export interface SelectOption {
  /** The `value` the live DOM carries — a slug such as `liquid` / `classic`. */
  value: string;
  /** The option's visible text (逐字). */
  label: string;
}

interface SelectFieldProps {
  label: string;
  value: string;
  options: readonly SelectOption[];
  disabled?: boolean;
  onChange: (value: string) => void;
}

function SelectField({ label, value, options, disabled, onChange }: SelectFieldProps) {
  return (
    <label className={FIELD}>
      <span>{label}</span>
      <select
        className={SELECT}
        aria-label={label}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

interface ColorFieldProps {
  label: string;
  value: string;
  disabled?: boolean;
  onChange: (value: string) => void;
}

function ColorField({ label, value, disabled, onChange }: ColorFieldProps) {
  return (
    <label className={FIELD}>
      <span>{label}</span>
      <input
        type="color"
        className={COLOR_INPUT}
        aria-label={label}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

/**
 * `.line-cap-group` — three side-by-side buttons, each painting the SAME glyph
 * (a 23×5 bar with a 2×18 cross line at its left) and only differing in how the
 * bar is drawn: butt = square ends, round = `border-radius:999px`,
 * square = the bar is extended to 26px starting at 9px. The live markup is a
 * bare `<span class="line-cap-icon …">`; the bar is its ::before and the cross
 * line its ::after, which is what the arbitrary before:/after: utilities below
 * reproduce.
 */
const LINE_CAP_BAR =
  "before:absolute before:top-1/2 before:left-3 before:h-[5px] before:w-[23px] before:-translate-y-1/2 before:bg-current before:content-['']";
const LINE_CAP_CROSS =
  "after:absolute after:top-1/2 after:left-[11px] after:h-[18px] after:w-[2px] after:-translate-y-1/2 after:bg-[rgba(226,242,250,0.62)] after:content-['']";
const LINE_CAP_ICON: Record<SgueLineCap, string> = {
  butt: `${LINE_CAP_BAR} ${LINE_CAP_CROSS}`,
  round: `${LINE_CAP_BAR} before:rounded-full ${LINE_CAP_CROSS}`,
  square:
    "before:absolute before:top-1/2 before:left-[9px] before:h-[5px] before:w-[26px] before:-translate-y-1/2 before:bg-current before:content-[''] " +
    LINE_CAP_CROSS,
};
const LINE_CAPS: readonly { value: SgueLineCap; title: string }[] = [
  { value: "butt", title: "平头端点" },
  { value: "round", title: "圆头端点" },
  { value: "square", title: "方头端点" },
];

interface LineCapGroupProps {
  value: SgueLineCap;
  disabled?: boolean;
  onChange: (value: SgueLineCap) => void;
}

function LineCapGroup({ value, disabled, onChange }: LineCapGroupProps) {
  return (
    <label className={FIELD}>
      <span>端点样式</span>
      <span className="line-cap-group grid h-[34px] grid-cols-3 overflow-hidden rounded-[7px] border border-[rgba(123,175,215,0.28)] bg-[rgba(19,31,50,0.8)]">
        {LINE_CAPS.map((cap) => {
          const selected = cap.value === value;
          return (
            <button
              type="button"
              key={cap.value}
              title={cap.title}
              disabled={disabled}
              className={`line-cap-button flex h-8 min-w-0 cursor-pointer items-center justify-center gap-1.5 rounded-none border-0 border-r border-r-[rgba(123,175,215,0.2)] px-3.5 last:border-r-0 disabled:cursor-not-allowed disabled:opacity-[0.42] ${
                selected ? "bg-[rgba(30,215,255,0.14)] text-[#1ed7ff]" : "bg-transparent text-sgue-fg-btn hover:bg-sgue-hover"
              }`}
              onClick={() => onChange(cap.value)}
            >
              <span
                className={`line-cap-icon ${cap.value} relative block h-6 w-[42px] ${LINE_CAP_ICON[cap.value]}`}
                aria-hidden="true"
              />
            </button>
          );
        })}
      </span>
    </label>
  );
}

/* --------------------------------------------------------------- pipe branch */

/**
 * Live defaults for the pipe parameters that the model keeps OPTIONAL.
 *
 * Read out of the app's own un-minified panel source
 * (docs/research/.../vendor/i-panel.txt), where every one of them appears as
 * `value: V.<field> ?? <default>`. The inspector must show the real default
 * before the user ever touches the control, so these literals are the same
 * numbers the live panel displayed; the first edit materialises the field.
 */
const PIPE_DEFAULTS = {
  cornerRadius: 22, // 拐角圆滑度
  arrowSpacing: 32, // 虚线箭头间距
  flowLength: 22, // 流光长度
  flowDensity: 24, // 流光密度
  fadeStart: 0, // 首端渐隐
  fadeEnd: 0, // 尾端渐隐
  segmentColor: "#79ff45", // 分段颜色
  segmentSplit: 50, // 分段起点
  valvePosition: 55, // 阀门位置
  scale: 1, // 整体大小
} as const;

/**
 * Option lists. The `value` of each option is the SLUG the live DOM carries
 * (`liquid`, `classic`, `running`…), while the visible text is the Chinese
 * label — that is how the original markup reads, and the model now carries both
 * halves (`style.presetId` + `style.preset`, `flow.stateId` + `flow.state`).
 */
const PRESET_OPTIONS: readonly SelectOption[] = SGUE_PIPE_PRESET_TABLE.map((entry) => ({
  value: entry.id,
  label: entry.label,
}));
/** SGUE_PIPE_STYLE_IDS is index-aligned with SGUE_PIPE_STYLES (both in UI order). */
const STYLE_OPTIONS: readonly SelectOption[] = SGUE_PIPE_STYLE_IDS.map((id, index) => ({
  value: id,
  /* 两个表按同一 UI 顺序索引对齐 */
  label: SGUE_PIPE_STYLES[index]!,
}));
const STATE_OPTIONS: readonly SelectOption[] = SGUE_FLOW_STATES.map((state) => ({
  value: state.id,
  label: state.label,
}));
const DIRECTION_OPTIONS: readonly SelectOption[] = [
  { value: "forward", label: "正向流动" },
  { value: "reverse", label: "反向流动" },
];

/** Styles whose look is baked into the artwork — 流光效果 is disabled for them. */
const STATIC_STYLES: readonly SguePipeStyle[] = ["写实金属（静态）", "浅色金属（静态）"];

/** 设备状态 — the live table, colours verbatim (`[id, label, color]`). */
const DEVICE_STATUSES: readonly {
  id: "original" | "red" | "green" | "yellow" | "gray";
  label: string;
  color: string;
}[] = [
  { id: "original", label: "原色", color: "#20d7ff" },
  { id: "red", label: "红色", color: "#ff5353" },
  { id: "green", label: "绿色", color: "#36d978" },
  { id: "yellow", label: "黄色", color: "#facc15" },
  { id: "gray", label: "灰色", color: "#9aa7b2" },
];

/* id ⇄ label, tolerating objects written before the id fields existed. */
function presetIdOf(style: SguePipeStyleParams): string {
  return (
    style.presetId ??
    SGUE_PIPE_PRESET_TABLE.find((entry) => entry.label === style.preset)?.id ??
    "liquid"
  );
}
function presetLabelOf(id: string): SguePipeStyleParams["preset"] {
  return SGUE_PIPE_PRESET_TABLE.find((entry) => entry.id === id)?.label ?? "液体铺设";
}
function styleIdOf(style: SguePipeStyleParams): SguePipeStyleId {
  const index = SGUE_PIPE_STYLES.indexOf(style.style);
  /* 索引越界时回落 0；表格非空 */
  return style.styleId ?? SGUE_PIPE_STYLE_IDS[index >= 0 ? index : 0]!;
}
function stateIdOf(flow: SguePipeFlowParams): SgueFlowStateId {
  return flow.stateId ?? SGUE_FLOW_STATES.find((state) => state.label === flow.state)?.id ?? "running";
}

/**
 * 切换样式时必须丢弃「内部细线粗细」的覆写 — the missing half of `applyStyle`.
 *
 * The live page re-derives the inner stroke from the style the moment one is
 * picked (`ds(style, width)`), which is why its 内部细线粗细 slider follows the
 * style — measured over all 11, left-panel 工艺 grid and inspector alike:
 *   经典发光 5 · 玻璃胶囊流光 6.5 · 金属管道 2 · 写实金属（静态）15.5 ·
 *   浅色金属（静态）15.5 · 霓虹脉冲 6.5 · 气泡光柱 12 · 白管箭头 15.5 ·
 *   蓝管白箭头 15.5 · 箭头线段 10.5 · 简洁实线 7.5
 * and the rendered flow/arrow strokes match those values (4 styles differ; the
 * other 7 are byte-identical). `applyStyle` spreads `...pipe.style`, so the
 * `innerWidth` that the drawing commit wrote into every new pipe (classic's 4.95)
 * survived each switch and pinned the slider at 5 for all eleven styles.
 *
 * Dropping the field — rather than writing another constant — is the live
 * behaviour: 霓虹脉冲 reads 6.5 while the width is still 28 (6.72 snapped to the
 * slider's 0.5 step, rendered 6.72), i.e. it re-derives from the CURRENT width.
 */
function withoutInnerWidth(pipe: SguePipeObject): SguePipeObject {
  const style = { ...pipe.style };
  delete style.innerWidth;
  return { ...pipe, style };
}

function PipeControls({ pipe }: { pipe: SguePipeObject }) {
  const { store } = useStudio();
  const { style, flow } = pipe;

  /**
   * NP-104（Fix-2）—— `mergeField`：**只有数值输入路径**（`NumberEntry` 键入/± 按钮、
   * `RangeControl` 的量程）才传的「字段名」，用来拼连击合并键；不传（颜色/端点/下拉/开关等）
   * ⇒ 不合并，与补丁前逐值相同。
   */
  const setStyle = (patch: Partial<SguePipeStyleParams>, mergeField?: string) =>
    store.updateObject(
      pipe.id,
      { style: { ...style, ...patch } },
      mergeField ? `${pipe.id}|style.${mergeField}` : undefined,
    );
  /** NP-104（Fix-2）：`mergeField` 同 `setStyle`——只有数值输入路径传。 */
  const setFlow = (patch: Partial<SguePipeFlowParams>, mergeField?: string) =>
    store.updateObject(
      pipe.id,
      { flow: { ...flow, ...patch } },
      mergeField ? `${pipe.id}|flow.${mergeField}` : undefined,
    );

  /**
   * 「流光效果」 is carried by TWO fields: the model's `flow.glow` and the wire's
   * `flow.animated` (whose own model comment reads 「流光效果 — the boolean
   * behind the 「流光效果」 switch」). The live source drives the switch and the
   * 运行状态 side effect off `animated`, so both are written together until the
   * model keeps only one — see the task report.
   */
  const glowPatch = (value: boolean) => ({ glow: value, animated: value });

  /** The live hint counts `!!(startAnchor||from) + !!(endAnchor||to)`. */
  const connectedEnds =
    Number(Boolean(pipe.anchors?.start ?? pipe.fromId)) +
    Number(Boolean(pipe.anchors?.end ?? pipe.toId));

  /**
   * 左栏「工艺」网格的样式切换落在 `ProcessLibrary`（本轮另一条腿的写侧），它直接
   * 调 `applyStyle`，本文件改不到那个入口。但那条路径的结果一定会流经这里：选中的
   * 管线 `styleId` 一变，就把上一条样式留下的 `innerWidth` 覆写丢掉，等价于原站
   * `ds()` 的重派生。
   *
   * 只在「同一条管线的 styleId 发生跃迁」时写：首次挂载、换选中都只记基线不动数据
   * （选中一条管线绝不该改它），所以某个样式下的手工微调不会被抹掉。
   */
  const lastStyle = useRef<{ id: string; styleId: SguePipeStyleId } | null>(null);
  useEffect(() => {
    const styleId = styleIdOf(style);
    const previous = lastStyle.current;
    lastStyle.current = { id: pipe.id, styleId };
    if (!previous || previous.id !== pipe.id || previous.styleId === styleId) return;
    if (typeof style.innerWidth !== "number") return;
    store.updateObject(pipe.id, { style: { ...style, innerWidth: undefined } });
  }, [pipe.id, store, style]);

  /**
   * Picking a medium applies that preset's whole bundle, exactly like the live
   * `pn(kind)` handler: the parameter table now lives in the model.
   */
  const applyPreset = (id: string) => {
    const entry = SGUE_PIPE_PRESET_TABLE.find((candidate) => candidate.id === id);
    if (!entry) return;
    const patch = {
      style: {
        ...style,
        preset: presetLabelOf(entry.id),
        presetId: entry.id,
        color: entry.color,
        glow: entry.glow,
        innerColor: entry.glow,
        width: entry.width,
        // No `innerWidth` here either: the preset changes the WIDTH, and the
        // derived inner width follows from the style + width via `innerWidthOf`.
        // Writing it pinned the previous style's ratio (and the old 0.55 guess).
      },
      flow: {
        ...flow,
        speed: entry.speed,
        fillRatio: entry.fillRatio,
        flowLength: entry.flowLength,
        flowDensity: entry.flowDensity,
      },
    };
    // NP-71：原站 `fn()` 收尾把选中管线的后置 speed（＝预设 `entry.speed`）广播给
    // 全部管线，非选中管只换 `flow.speed`，且与选中管补丁同一次提交（`修复批40-…`）。
    store.updateObjects(speedFanout(store.project.objects, pipe.id, patch, entry.speed));
  };

  const staticStyle = STATIC_STYLES.includes(style.style);

  return (
    <section className="py-[15px] border-b border-sgue-divider">
      <p className={EYEBROW}>当前管线</p>

      {/* mb-[14px] + #a9c0d4: the live `label,.range-control{color:#a9c0d4;
          margin-bottom:14px;display:grid}` (live @14964) matches every `<label>`
          directly, and `.check-row{display:flex!important}` overrides only the
          display — so the computed margin-bottom stays 14px and the colour stays
          #a9c0d4 rather than the inherited 13px/`#dbe5f0`. Measured both ends:
          original `rgb(169,192,212)` + mb 14px vs clone `rgb(219,229,240)` + mb 0.
          `ml-1 mr-[3px]`: the live input's own box keeps `margin:3px 3px 3px 4px`,
          so the caption sits at x 1191 (clone was 1188 with the right margin
          zeroed). Measured both ends: `h 19 / input.x 1167 / txt.x 1191`. */}
      <label className={CHECK_ROW}>
        <input
          type="checkbox"
          className="ml-1 mr-[3px] accent-sgue-primary"
          checked={flow.snapToDevice}
          onChange={(event) => setFlow({ snapToDevice: event.target.checked })}
        />
        <span>自动吸附设备</span>
      </label>
      {/* The live hint counts the pipe's OWN connected ends
          (`Number(!!from) + Number(!!to)`), so it is derived, not a fixture.
          mt-3.5 is the collapsed gap above it (the live check-row `label` keeps
          `margin-bottom:14px`, which wins over `.hint{margin-top:12px}`);
          mb-[13px] restores the `p` margin-bottom the live stylesheet leaves at
          its default `1em` — at 13px type that is the measured 13px gap below. */}
      <p className="hint mt-3.5 mb-[13px] text-[13px] leading-[1.5] text-sgue-hint">
        {flow.snapToDevice
          ? `已开启 · 已连接 ${connectedEnds}/2 个端点；未连接时将端点拖到设备上`
          : "已关闭 · 设备和管线独立移动"}
      </p>

      <SelectField
        label="工业介质预设"
        value={presetIdOf(style)}
        options={PRESET_OPTIONS}
        onChange={applyPreset}
      />

      <ColorField label="颜色" value={style.color} onChange={(color) => setStyle({ color })} />
      <ColorField
        label="内部细线颜色"
        value={style.innerColor}
        onChange={(innerColor) => setStyle({ innerColor })}
      />

      {/* `applyStyle` is the model's port of the live `gn()`: switching to a
          metal style raises the width to ≥28 and forces a butt cap, neon lifts
          the speed, and the arrow styles pin 虚线箭头间距 (34 for the two arrow
          pipes, 18 for 箭头线段). Writing just `{styleId, style}` dropped every
          one of those side effects — which is why the layer counts and widths
          diverged from the live site. */}
      <SelectField
        label="管线样式"
        value={styleIdOf(style)}
        options={STYLE_OPTIONS}
        onChange={(next) => {
          // NP-71：`gn()` 把选中管线的后置 speed 广播给全部管线，非选中管只换
          // `flow.speed`；同一次提交（一次 `Ctrl+Z` 齐回，`修复批40-…` §1.G）。
          const applied = withoutInnerWidth(applyStyle(pipe, next as SguePipeStyleId));
          store.updateObjects(
            speedFanout(store.project.objects, pipe.id, applied, applied.flow.speed),
          );
        }}
      />

      <RangeControl
        label="拐角圆滑度"
        value={style.cornerRadius ?? PIPE_DEFAULTS.cornerRadius}
        min={0}
        max={80}
        step={1}
        unit="px"
        onChange={(cornerRadius) => setStyle({ cornerRadius }, "cornerRadius")}
      />

      {/* 宽度 does NOT write 内部细线粗细: the live page only persists that field
          once the user actually touches its control, and until then `ds()`
          derives it from the CURRENT style + width. Writing the derived value
          here froze the old style's ratio into the model. */}
      <RangeControl
        label="宽度"
        value={style.width}
        min={1}
        max={18}
        step={1}
        unit="px"
        onChange={(width) => setStyle({ width }, "width")}
      />

      {/* `innerWidthOf` returns the stored value when the user set one, and
          otherwise derives it per style — so the control shows the live truth
          (classic 5 · glass 6.5 · metal 2 · bubble 12 · flat 7.5 …). */}
      <RangeControl
        label="内部细线粗细"
        value={innerWidthOf(style)}
        min={0.5}
        max={18}
        step={0.5}
        unit="px"
        onChange={(innerWidth) => setStyle({ innerWidth }, "innerWidth")}
      />

      <LineCapGroup value={style.cap} onChange={(cap) => setStyle({ cap })} />

      <OpacityControl
        label="管线底色透明度"
        percent={Math.round(style.baseOpacity * 100)}
        onChange={(percent) => setStyle({ baseOpacity: percent / 100 }, "baseOpacity")}
      />
      <OpacityControl
        label="内部细线透明度"
        percent={Math.round(style.innerOpacity * 100)}
        onChange={(percent) => setStyle({ innerOpacity: percent / 100 }, "innerOpacity")}
      />

      <SelectField
        label="流动方向"
        value={flow.direction}
        options={DIRECTION_OPTIONS}
        onChange={(next) => setFlow({ direction: next === "reverse" ? "reverse" : "forward" })}
      />
      {/* The live handler writes BOTH `flowState` and `animated`
          (`animated: value !== 'stopped'`); since `animated` is 「流光效果」, a
          stopped pipe has no flowing light and each of the five states sets the
          flag explicitly. One patch, so undo sees a single step. */}
      <SelectField
        label="运行状态"
        value={stateIdOf(flow)}
        options={STATE_OPTIONS}
        onChange={(next) => {
          const stateId = next as SgueFlowStateId;
          const found = SGUE_FLOW_STATES.find((state) => state.id === stateId);
          if (found) {
            setFlow({ stateId, state: found.label, ...glowPatch(stateId !== "stopped") });
          }
        }}
      />

      <RangeControl
        label="流速"
        value={flow.speed}
        min={0.2}
        max={3}
        step={0.1}
        unit="x"
        onChange={(speed) => setFlow({ speed }, "speed")}
      />
      <RangeControl
        label="流速渐变"
        value={flow.speedGradient}
        min={-70}
        max={140}
        step={5}
        unit="%"
        onChange={(speedGradient) => setFlow({ speedGradient }, "speedGradient")}
      />
      {/* Number box reads 0–100 %, the slider beside it drives the stored 0–1
          (the live `cs` does the same via its `factor:100`). */}
      <RangeControl
        label="管内填充比例"
        value={Math.round(flow.fillRatio * 100)}
        min={0}
        max={100}
        step={5}
        unit="%"
        onChange={(percent) => setFlow({ fillRatio: percent / 100 }, "fillRatio")}
        slider={{
          value: flow.fillRatio,
          min: 0,
          max: 1,
          step: 0.05,
          onChange: (fillRatio) => setFlow({ fillRatio }, "fillRatio"),
        }}
      />
      <RangeControl
        label="虚线箭头间距"
        value={flow.arrowSpacing ?? PIPE_DEFAULTS.arrowSpacing}
        min={8}
        max={96}
        step={1}
        unit="px"
        onChange={(arrowSpacing) => setFlow({ arrowSpacing }, "arrowSpacing")}
      />
      <RangeControl
        label="流光长度"
        value={flow.flowLength ?? PIPE_DEFAULTS.flowLength}
        min={2}
        max={80}
        step={1}
        unit="px"
        onChange={(flowLength) => setFlow({ flowLength }, "flowLength")}
      />
      <RangeControl
        label="流光密度"
        value={flow.flowDensity ?? PIPE_DEFAULTS.flowDensity}
        min={2}
        max={90}
        step={1}
        unit="px"
        onChange={(flowDensity) => setFlow({ flowDensity }, "flowDensity")}
      />
      <RangeControl
        label="首端渐隐"
        value={flow.fadeStart ?? PIPE_DEFAULTS.fadeStart}
        min={0}
        max={45}
        step={1}
        unit="%"
        onChange={(fadeStart) => setFlow({ fadeStart }, "fadeStart")}
      />
      {/* 尾端渐隐 binds `flow.fadeEnd` (0–45), which is what the live panel
          writes; the model's older 0–1 `tailFade` is left untouched and is
          flagged as a duplicate in the task report. */}
      <RangeControl
        label="尾端渐隐"
        value={flow.fadeEnd ?? PIPE_DEFAULTS.fadeEnd}
        min={0}
        max={45}
        step={1}
        unit="%"
        onChange={(fadeEnd) => setFlow({ fadeEnd }, "fadeEnd")}
      />

      <SwitchRow
        label="多段统一速度"
        checked={flow.uniformSpeed}
        onChange={(uniformSpeed) => setFlow({ uniformSpeed })}
      />
      <SwitchRow
        label="管线颜色分段"
        checked={flow.colorSegments}
        onChange={(colorSegments) => setFlow({ colorSegments })}
      />
      {flow.colorSegments ? (
        <div className={NESTED_CONTROLS}>
          <ColorField
            label="分段颜色"
            value={flow.segmentColor ?? PIPE_DEFAULTS.segmentColor}
            onChange={(segmentColor) => setFlow({ segmentColor })}
          />
          <RangeControl
            label="分段起点"
            value={flow.segmentSplit ?? PIPE_DEFAULTS.segmentSplit}
            min={0}
            max={100}
            step={1}
            unit="%"
            onChange={(segmentSplit) => setFlow({ segmentSplit }, "segmentSplit")}
          />
        </div>
      ) : null}
      {/* Switching the demo on also forces 运行状态 to 停止过程 — that is the
          live onChange verbatim (`flowState: checked ? 'stopping' : …`); turning
          it back off leaves the state alone. */}
      <SwitchRow
        label="阀门关闭演示"
        checked={flow.valveClosed}
        onChange={(valveClosed) =>
          setFlow(
            valveClosed
              ? { valveClosed, stateId: "stopping", state: "停止过程" }
              : { valveClosed },
          )
        }
      />
      {flow.valveClosed ? (
        <RangeControl
          label="阀门位置"
          value={flow.valvePosition ?? PIPE_DEFAULTS.valvePosition}
          min={4}
          max={96}
          step={1}
          unit="%"
          onChange={(valvePosition) => setFlow({ valvePosition }, "valvePosition")}
        />
      ) : null}

      <RangeControl
        label="整体大小"
        value={pipe.scale ?? PIPE_DEFAULTS.scale}
        min={0.25}
        max={3}
        step={0.05}
        unit="x"
        onChange={(scale) => store.updateObject(pipe.id, { scale }, `${pipe.id}|scale`)}
      />

      <RangeControl
        label="旋转角度"
        value={pipe.rotation}
        min={-180}
        max={180}
        step={1}
        unit="°"
        onChange={(rotation) => store.updateObject(pipe.id, { rotation }, `${pipe.id}|rotation`)}
      />

      {/* 流光效果 writes `glow` + `animated` together (see `glowPatch`). The two
          static metal styles bake their look into the artwork, so the live
          control is disabled for them and reads as off. */}
      <SwitchRow
        label="流光效果"
        checked={!staticStyle && flow.glow}
        disabled={staticStyle}
        onChange={(glow) => setFlow(glowPatch(glow))}
      />
    </section>
  );
}

/* ----------------------------------------------------------- device branch */

/**
 * 宽度 / 高度 / 旋转角度. The live control is `cs` (the same range-control the
 * pipe block uses); resizing keeps the object's CENTRE fixed, which is what the
 * canvas does when a handle is dragged.
 *
 * The two size ceilings differ per kind in the live source — a placed device
 * allows 2000px, an animation region only 900×700 — so they are parameters
 * rather than constants.
 */
function GeometryControls({
  object,
  eyebrow,
  widthMax,
  heightMax,
}: {
  object: SgueObject;
  eyebrow: string;
  widthMax: number;
  heightMax: number;
}) {
  const { store } = useStudio();
  const { id } = object;

  return (
    <>
      <section className="py-[15px] border-b border-sgue-divider">
        <p className={EYEBROW}>{eyebrow}</p>

        {/* e.g. a placed bitmap is kind "device" | "ui" — the img inside spans a
            smaller box than the object, so sizing is what the user edits here. */}
        <RangeControl
          label="宽度"
          value={Math.round(object.width)}
          min={30}
          max={widthMax}
          step={1}
          unit="px"
          onChange={(width) =>
            store.updateObject(id, { width, x: tidy(object.x + (object.width - width) / 2) })
          }
        />
        <RangeControl
          label="高度"
          value={Math.round(object.height)}
          min={30}
          max={heightMax}
          step={1}
          unit="px"
          onChange={(height) =>
            store.updateObject(id, { height, y: tidy(object.y + (object.height - height) / 2) })
          }
        />
        <RangeControl
          label="旋转角度"
          value={object.rotation}
          min={-180}
          max={180}
          step={1}
          unit="°"
          onChange={(rotation) => store.updateObject(id, { rotation })}
        />
      </section>

      {/* 设备状态 is a SIBLING section, never a child of 当前设备: the live aside
          renders `Ht && !Ht.ui && <><section>当前设备…</section><section>设备状态…`
          (bundle @506153), so at panel level the eyebrows read 当前选择 /
          当前设备 / 设备状态 / 工程文件. While this block was nested inside
          当前设备 its eyebrow sat one level deeper and the panel reported only
          three eyebrows (TESTER-UI对象五入口.md §3 残留). The gate is the live
          one (`selected && !selected.ui`), so a UI asset never shows it, and the
          swatch colours are the table from the live source verbatim. */}
      {object.kind === "device" ? (
        <section className="py-[15px] border-b border-sgue-divider">
          <p className={EYEBROW}>设备状态</p>
          <div className="device-status-list grid grid-cols-2 gap-2">
            {DEVICE_STATUSES.map((status) => {
              const selected = (object.status ?? "original") === status.id;
              return (
                <button
                  type="button"
                  key={status.id}
                  className={`flex h-8 min-w-0 cursor-pointer items-center justify-start gap-1.5 rounded-sgue border px-3.5 text-[13px] transition-[background,border-color] duration-[120ms] ${
                    selected
                      ? "border-[#20d7ff] bg-[rgba(20,111,133,0.55)] text-sgue-fg-btn"
                      : "border-sgue-line-3 bg-[#182333] text-sgue-fg-btn hover:bg-sgue-hover hover:border-sgue-hover-line"
                  }`}
                  onClick={() => store.updateObject(id, { status: status.id })}
                >
                  <span
                    className="device-status-swatch h-3.5 w-3.5 shrink-0 rounded-full border border-[rgba(255,255,255,0.48)] shadow-[0_0_8px]"
                    style={{ background: status.color }}
                  />
                  {status.label}
                </button>
              );
            })}
          </div>
        </section>
      ) : null}
    </>
  );
}

/* ------------------------------------------------------------- text branch */

function TextControls({ text }: { text: SgueTextObject }) {
  const { store } = useStudio();
  const set = (patch: Partial<SgueTextObject>) => store.updateObject(text.id, { ...patch });

  return (
    <section className="py-[15px] border-b border-sgue-divider">
      <p className={EYEBROW}>当前文本</p>

      <label className={FIELD}>
        <span>文字内容</span>
        <textarea
          className={TEXTAREA}
          rows={3}
          value={text.content}
          /* The live handler collapses runs of CR/space to one space
             (`replace(/[\r ]+/g, " ")`) — replicated so typing behaves the same. */
          onChange={(event) => set({ content: event.target.value.replace(/[\r ]+/g, " ") })}
        />
      </label>

      <RangeControl
        label="字号"
        value={text.fontSize}
        min={10}
        max={160}
        step={1}
        unit="px"
        onChange={(fontSize) => set({ fontSize })}
      />
      <RangeControl
        label="旋转角度"
        value={text.rotation}
        min={-180}
        max={180}
        step={1}
        unit="°"
        onChange={(rotation) => set({ rotation })}
      />
      <ColorField label="颜色" value={text.color} onChange={(color) => set({ color })} />
      <OpacityControl
        label="透明度"
        percent={Math.round(text.opacity * 100)}
        onChange={(percent) => set({ opacity: percent / 100 })}
      />
    </section>
  );
}

/* -------------------------------------------------------- animation branch */

/** The four fan types whose two labels/options differ in the live panel. */
const FAN_EFFECT_KEYS: readonly string[] = ["cloverFan", "fan", "coolingFan", "ahuWheel"];

/** 方向 options — fans spin, everything else fills/drains (live labels verbatim). */
const EFFECT_DIRECTIONS: readonly SelectOption[] = [
  { value: "up", label: "上升 / 填充" },
  { value: "down", label: "下降 / 排空" },
];
const FAN_DIRECTIONS: readonly SelectOption[] = [
  { value: "up", label: "顺时针" },
  { value: "down", label: "逆时针" },
];

/**
 * 当前动画 — the full effect parameter set.
 *
 * The live section is 20 inputs / 19 parameter controls; every range, label and
 * default below is copied from the vendor panel source, and the two labels that
 * change with the effect (`波动速度`→`旋转速度`, `方向`→`旋转方向`) are keyed on
 * the same four fan types the live component tests for.
 *
 * The `mixing` type additionally reveals 显示背景液位 + two colours; those three
 * write fields the model does not carry, so they are not rendered (reported).
 */
function AnimationControls({ animation }: { animation: SgueAnimationObject }) {
  const { store } = useStudio();
  const def = findAnimationDef(animation.type);
  const isFan = FAN_EFFECT_KEYS.includes(def?.key ?? "");

  /**
   * 控制点编辑 / 整体缩放 is PANEL-LOCAL state on the live page too — the vendor
   * component holds it in a plain useState — and it only changes how the canvas'
   * drag handles behave, so it is deliberately not part of the object model.
   */
  const [mode, setMode] = useState<"node" | "resize">("node");

  const set = (patch: Partial<SgueAnimationObject>) => store.updateObject(animation.id, { ...patch });
  /** The overlay box lives in `region` AND in the base object's width/height. */
  const setSize = (patch: { width?: number; height?: number }) =>
    store.updateObject(animation.id, { ...patch, region: { ...animation.region, ...patch } });

  return (
    <section className="py-[15px] border-b border-sgue-divider">
      <p className={EYEBROW}>当前动画</p>

      <div className="ui-inspector-tabs flex gap-[5px] pt-2.5 pb-3.5">
        {(["node", "resize"] as const).map((value) => (
          <button
            type="button"
            key={value}
            className={`h-8 flex-1 cursor-pointer rounded-sgue border text-[13px] transition-[background,border-color] duration-[120ms] ${
              mode === value
                ? "border-[#1ed7ff] bg-[rgba(30,215,255,0.14)] text-[#1ed7ff]"
                : "border-sgue-line-3 bg-[#182333] text-sgue-fg-btn hover:bg-sgue-hover hover:border-sgue-hover-line"
            }`}
            onClick={() => setMode(value)}
          >
            {value === "node" ? "控制点编辑" : "整体缩放"}
          </button>
        ))}
      </div>

      <p className="hint mt-3 mb-[13px] text-[13px] leading-[1.5] text-sgue-hint">
        {mode === "node"
          ? "拖动圆点可单独改变动画区域的形状，其他点保持不动。"
          : "拖动四角可调整动画宽高；也可使用下方宽度、高度参数。"}
      </p>

      <RangeControl
        label="宽度"
        value={Math.round(animation.region.width)}
        min={30}
        max={900}
        step={1}
        unit="px"
        onChange={(width) => setSize({ width })}
      />
      <RangeControl
        label="高度"
        value={Math.round(animation.region.height)}
        min={30}
        max={700}
        step={1}
        unit="px"
        onChange={(height) => setSize({ height })}
      />
      <RangeControl
        label="旋转角度"
        value={animation.rotation}
        min={-180}
        max={180}
        step={1}
        unit="°"
        onChange={(rotation) => set({ rotation })}
      />

      <ColorField
        label="颜色"
        value={animation.color ?? def?.color ?? "#20cfff"}
        onChange={(color) => set({ color })}
      />

      {/* `mixing` reveals this group on the live page (`kind === 'mixing'`). */}
      {def?.key === "mixing" ? (
        <>
          <SwitchRow
            label="显示背景液位"
            checked={animation.showLiquidBackground ?? true}
            onChange={(showLiquidBackground) => set({ showLiquidBackground })}
          />
          {animation.showLiquidBackground ?? true ? (
            <div className="ui-geometry grid grid-cols-2 gap-x-2.5">
              <ColorField
                label="液位背景颜色"
                value={animation.liquidBackgroundColor ?? animation.color ?? def.color}
                onChange={(liquidBackgroundColor) => set({ liquidBackgroundColor })}
              />
              <ColorField
                label="液位渐变颜色"
                value={animation.liquidBackgroundSecondaryColor ?? "#bdf25f"}
                onChange={(liquidBackgroundSecondaryColor) => set({ liquidBackgroundSecondaryColor })}
              />
            </div>
          ) : null}
        </>
      ) : null}

      <RangeControl
        label={isFan ? "旋转速度" : "波动速度"}
        value={animation.speed}
        min={0.1}
        max={5}
        step={0.1}
        unit="x"
        onChange={(speed) => set({ speed })}
      />
      <RangeControl
        label="液位"
        value={animation.liquidLevel ?? SGUE_EFFECT_DEFAULTS.liquidLevel}
        min={0}
        max={100}
        step={1}
        unit="%"
        onChange={(liquidLevel) => set({ liquidLevel })}
      />

      <SelectField
        label={isFan ? "旋转方向" : "方向"}
        value={animation.effectDirection ?? SGUE_EFFECT_DEFAULTS.effectDirection}
        options={isFan ? FAN_DIRECTIONS : EFFECT_DIRECTIONS}
        onChange={(next) => set({ effectDirection: next === "down" ? "down" : "up" })}
      />

      <OpacityControl
        label="透明度"
        percent={Math.round(animation.opacity * 100)}
        onChange={(percent) => set({ opacity: percent / 100 })}
      />

      <SwitchRow
        label="循环播放"
        iconSize={17}
        checked={animation.loop ?? SGUE_EFFECT_DEFAULTS.loop}
        onChange={(loop) => set({ loop })}
      />
      <SwitchRow
        label="去掉半透明背景"
        iconSize={17}
        checked={Boolean(animation.removeTranslucentBackground)}
        onChange={(removeTranslucentBackground) => set({ removeTranslucentBackground })}
      />

      <RangeControl
        label="波浪纹 / 粒子密度"
        value={animation.density ?? def?.density ?? 6}
        min={2}
        max={12}
        step={1}
        onChange={(density) => set({ density })}
      />
      <RangeControl
        label="波纹幅度"
        value={animation.amplitude ?? def?.amplitude ?? 10}
        min={2}
        max={28}
        step={1}
        unit="px"
        onChange={(amplitude) => set({ amplitude })}
      />
    </section>
  );
}

/* ------------------------------------------------------------------ switch */

/**
 * The type-switched property area. Renders nothing while ≥2 objects (or none,
 * or a 编组) are selected — exactly like the live panel, which shows
 * 未选择对象 and zero number inputs in those states.
 */
export function InspectorControls() {
  const target = useInspectorTarget();
  const { object, state } = target;

  if (!object || state === "none") return null;
  if (object.kind === "pipe") return <PipeControls pipe={object} />;
  if (object.kind === "text") return <TextControls text={object} />;
  if (object.kind === "animation") return <AnimationControls animation={object} />;
  if (object.kind === "group") return null;
  /* A UI object's own block is 属性与外观「UI 对象属性」, and it renders ABOVE
   * 当前选择 — so InspectorPanel places it, and the panel must not also render
   * the device geometry branch here (before, a UI object fell through to
   * `GeometryControls` with the eyebrow `UI 对象属性`, which is why the clone
   * showed only 宽度/高度/旋转角度 and no style controls at all). */
  if (object.kind === "ui") return null;
  return (
    <GeometryControls
      object={object}
      eyebrow="当前设备"
      /* SGUE_MAX_EXPORT_SIZE — the live device ceiling is 2000. */
      widthMax={2000}
      heightMax={2000}
    />
  );
}

/* ------------------------------------------------------ overall export area */

interface ExportAction {
  key: string;
  label: string;
  icon: LucideIcon;
  /** `wide` buttons span both columns (全景 MP4). */
  wide?: boolean;
}

/**
 * `section.studio-export-section` — the whole-screen export block, toggled by
 * the topbar 「导出」 button through `exportExpanded`, exactly like the live page
 * (`.studio-export-section{display:none}` + `.export-expanded{display:block}`).
 * It stays MOUNTED in both states: the captured DOM always contains the section,
 * so unmounting it would lose the hidden-state markup as well.
 */
const OVERALL_EXPORTS: readonly ExportAction[] = [
  { key: "scene-device-png", label: "设备 PNG", icon: FileImage },
  { key: "scene-device-svg", label: "设备 SVG", icon: FileImage },
  { key: "scene-pipe-png", label: "管道 PNG", icon: ArrowDownToLine },
  { key: "scene-pipe-svg", label: "管道 SVG", icon: ArrowDownToLine },
  { key: "scene-flow-gif", label: "流动 GIF", icon: Play },
  { key: "full-png", label: "全图 PNG", icon: Download },
  { key: "full-svg", label: "全图 SVG", icon: Download },
  { key: "panorama-mp4", label: "全景 MP4", icon: Video, wide: true },
];

interface ExportSectionProps {
  onExport?: (key: string) => void;
}

export function OverallExportSection({ onExport }: ExportSectionProps) {
  const { exportExpanded } = useStudio();
  /*
   * 全景 MP4 progress is NOT a status-bar message — the live button carries it
   * itself (@503505: `disabled:_t` + `_t ? `编码中 ${yt}%` : `全景 MP4``), and
   * `编码中` occurs exactly once in the whole bundle. The encoder publishes the
   * percentage through the export module because it lives in another component
   * tree; `null` = idle, which is what a fresh mount and every settled run
   * (`finally` in `runSgueExport`) leave behind.
   */
  const [encodePercent, setEncodePercent] = useState<number | null>(null);

  useEffect(() => subscribePanoramaProgress(setEncodePercent), []);

  return (
    <section
      className={`studio-export-section ${
        exportExpanded
          ? "export-expanded mb-0 -mx-2 rounded-[6px] border border-[#3d6495] bg-[#1b304a] px-2 py-[13px]"
          : "hidden"
      }`}
    >
      <p className={EYEBROW}>导出</p>
      {/* mt-3 collapses with the eyebrow's 12px bottom margin; mb-[13px] is the
          `p` default margin-bottom the live stylesheet leaves in place. */}
      <p className="hint mt-3 mb-[13px] text-[13px] leading-[1.5] text-sgue-hint">
        PNG / SVG 含 UI 样式。视频与 GIF 合成保留工艺动画；图片动画请使用「下载原始素材」保留原帧。
      </p>
      <div className="export-grid mt-3 grid grid-cols-2 gap-[5px]">
        {OVERALL_EXPORTS.map((action) => {
          const Icon = action.icon;
          /* Only the wide 全景 MP4 button is single-flight (upstream `if (!_t)`):
             while it encodes it is disabled and its label is the percentage. */
          const encoding = action.key === PANORAMA_KEY && encodePercent !== null;
          return (
            <button
              type="button"
              key={action.key}
              disabled={encoding}
              className={`${encoding ? GRID_BUTTON_DISABLED : GRID_BUTTON_ENABLED} ${
                action.wide ? "col-span-full" : ""
              }`}
              /* TODO(task-8): the encoder lives in the export module — this panel
                 only raises the request. */
              onClick={() => onExport?.(action.key)}
            >
              <Icon width={13} height={16} className="shrink-0" />
              {encoding ? EXPORT_STATUS.encoding(encodePercent ?? 0) : action.label}
            </button>
          );
        })}
      </div>
    </section>
  );
}

/* ------------------------------------------------------- per-object download */

/**
 * `Ht?.ui?.src && <button className="library-upload">…下载原始素材</button>`
 * — bundle @503855, the aside's child between `section.studio-export-section`
 * and the UI property block (`Ht?.ui && <Mo …/>`).
 *
 * The gate is the **ui sub-object's** `src`, i.e. the asset entry's `props.src`
 * (`uiFromAsset` spreads `props` into `ui`), not the object's own `src` — every
 * clone object carries `src` (the rendered `data:` URI), so gating on that would
 * show the button for the vector assets the live page leaves without it:
 * 主按钮 `props:{w,h,fill,stroke,radius,text}` has NO `src` (no button), while
 * 青色科技长按钮 / 科技长面板 carry `props.src` (button present).
 *
 * `className` is the live one verbatim: `.library-upload{width:100%;
 * margin-top:15px;border-style:dashed!important}` (vendor/index.css) — the rest
 * of the skin is the shared panel button, which is why the measured box is the
 * same 263×32 as 重置示例.
 *
 * The click handler is the live one verbatim: the extension comes from a
 * `data:image/<ext>` mime when the src is a data URI and falls back to `png`,
 * which is the branch every file-path src (our asset catalogue) takes.
 */
export function AssetDownloadButton({ object }: { object: SgueObject }) {
  const src = object.kind === "ui" ? object.ui?.src : undefined;
  if (typeof src !== "string" || src.length === 0) return null;

  return (
    <button
      type="button"
      className={`library-upload mt-[15px] w-full border-dashed ${PANEL_BUTTON_ENABLED}`}
      onClick={() => {
        const mime = /data:image\/([^;]+)/.exec(src);
        const link = document.createElement("a");
        link.href = src;
        link.download = `${object.name}.${mime?.[1] ?? "png"}`;
        link.click();
      }}
    >
      <Download size={15} className="shrink-0" />
      下载原始素材
    </button>
  );
}

/* --------------------------------------------------------- project file area */

interface ProjectFileSectionProps {
  onExport?: (key: string) => void;
}

/**
 * 工程文件 — 自动排布设备 / 添加旧版文本 / 保存 JSON / 打开 JSON, then the
 * full-width 重置示例 button, which the live page renders as a sibling of the
 * sections (not inside this one) with `margin-top:18px`. 重置示例 re-seeds the
 * canvas from `initial-project.json`, which is the single factory seed (the same
 * module `store.ts` reads for the first load, so the two can never drift).
 */
export function ProjectFileSection({ onExport }: ProjectFileSectionProps) {
  const { store, setStatusMessage } = useStudio();

  /**
   * 打开 JSON was a dead key: it only raised `onExport("open-json")`, and the
   * export runner answers that key with `needs-file-input` because the CALLER
   * owns the picker — so nothing ever opened (T6 M15 measured
   * `input[type=file]` = 0 both before and after the click).
   *
   * `pickProjectFileText()` is the export module's own helper: it appends a hidden
   * input, opens the OS picker and hands back the parsed project PLUS the raw text,
   * so the file IO stays in the module that owns it instead of being reimplemented
   * here. The text is needed because the live `zn()` selects the file's first pipe,
   * and that pipe is the first entry of the WIRE's `pipes[]`.
   *
   * The import itself is `applyImportedProject` — the same routine the rail and the
   * top bar call, so all three entrances wipe the undo stacks and select the first
   * pipe identically (measured on the live page: `Ctrl+Z` cannot undo an import,
   * and the inspector then opens on the first pipe, not 「未选择对象」).
   */
  const openProject = async () => {
    const picked = await pickProjectFileText();
    if (picked) {
      applyImportedProject(store, picked.project, picked.text);
      // No success toast: the live page's own import message was never captured,
      // and the status bar's tally re-derives from the project anyway.
    } else {
      setStatusMessage(EXPORT_STATUS.openFailed);
    }
  };

  /** 自动排布设备 — the shared pure recipe, so this button and the 工程 library
   *  cannot drift apart (the model owns the 3-column grid). */
  const arrangeDevicesOnCanvas = () =>
    store.commit((project) => ({ ...project, objects: arrangeDevices(project.objects) }));

  /** 添加旧版文本 — the shared factory, then select it so 当前文本 appears. */
  const addLegacyText = () => {
    const text = legacyTextObject();
    store.addObject(text);
    store.select([text.id]);
    setStatusMessage(statusAdded("文本"));
  };

  /**
   * 重置示例 — the live handler puts the shipped sample screen back by pushing
   * the module-level factory constants into state (bundle @516378):
   *
   *   onClick: () => { D(es), k(ts), se(ns()), le([]), de([]), Ot(Vo),
   *                    F(null), L(null), R(null), I("pipe-0"),
   *                    N(["pipe:pipe-0"]), Ie(null), mt(!1), Oe(null),
   *                    Ae([]), Me(null) }
   *
   * `es` / `ts` / `ns()` are the very same constants the first load uses (their
   * ids are template literals — `device-${t}`, `pipe-0`…`pipe-3`, @436061), so a
   * reset rewrites the seed in place instead of replaying an external JSON file;
   * `Vo` is the factory canvas 1400×820 (@428506). The six `null` / `[]`
   * assignments clear the id-keyed UI state and the in-progress drawing draft.
   *
   * Deliberately absent from the live handler, and therefore from ours:
   *   · `gt` (setBackgroundSrc) — the backdrop survives a reset. The import path
   *     @445975 does call `gt`, which is how we know it is the same variable.
   *   · the status-bar text `l` — T7 measured 已添加 主按钮 still on screen after
   *     a reset, which is also why StudioStatus.tsx documents 重置示例 as silent.
   *   · the undo/redo stacks (`w` / `Rt` refs) and the active tool `z`.
   */
  const resetDemo = () => {
    const seed = parseProject(initialProjectJson);
    const firstPipe = seed.objects.find((object) => object.kind === "pipe");
    // `resetHistory` mirrors the live reset's own bookkeeping: it pushes no undo
    // entry and keeps the status bar silent (the store bumps its epoch for
    // exactly that).
    store.setProject(
      { ...seed, canvas: { ...seed.canvas, background: store.project.canvas.background } },
      { resetHistory: true },
    );
    store.select(firstPipe ? [firstPipe.id] : []);
    // The live reset re-points the pipe primary at the first pipe as well
    // (@516378 `I("pipe-0")`, alongside `N(["pipe:pipe-0"])`) — otherwise the
    // 「主选」 would keep describing an object the reset just replaced.
    store.setPrimary(firstPipe ? firstPipe.id : null);
    store.setAnimationBackground(false);
  };

  return (
    <>
      <section className="py-[15px] border-b border-sgue-divider">
        <p className={EYEBROW}>工程文件</p>
        {/* Two 130px columns and NO gap: the live buttons measure
            1163..1293..1423 with the row's last 3px left empty (T6 S4). */}
        <div className="grid grid-cols-[130px_130px]">
          <button type="button" className={PANEL_BUTTON_ENABLED} onClick={arrangeDevicesOnCanvas}>
            <WandSparkles size={16} />
            自动排布设备
          </button>
          <button type="button" className={PANEL_BUTTON_ENABLED} onClick={addLegacyText}>
            <Type size={16} />
            添加旧版文本
          </button>
        </div>
        {/* No top margin: the live 保存 JSON / 打开 JSON grid starts exactly at the
            bottom of the 自动排布设备 row (button row 2417..2449, grid 2449..2480). */}
        <div className="export-grid grid grid-cols-2 gap-[5px]">
          <button
            type="button"
            className={GRID_BUTTON_ENABLED}
            onClick={() => onExport?.("save-json")}
          >
            <Save width={13} height={16} className="shrink-0" />
            保存 JSON
          </button>
          <button
            type="button"
            className={GRID_BUTTON_ENABLED}
            onClick={() => void openProject()}
          >
            <FolderOpen width={13} height={16} className="shrink-0" />
            打开 JSON
          </button>
        </div>
      </section>

      {/* The seed rewrite lives in `resetDemo` above: the live page's 重置示例 is
          a full-width sibling of this section with `margin-top:18px`, and it is
          NOT an export key — the old `onExport("reset-demo")` never did anything. */}
      <button
        type="button"
        className={`reset mt-[18px] w-full ${PANEL_BUTTON_ENABLED}`}
        onClick={resetDemo}
      >
        <RotateCcw size={16} />
        重置示例
      </button>
    </>
  );
}

/* --------------------------------------------------------- selection exports */

/**
 * Which of the ten per-selection buttons each kind of selection enables.
 *
 * The live handler gates each family on the selected object:
 * `disabled: !device` / `!pipe` / `!animation`, and 透明序列帧 on
 * `!animation || generating` — i.e. the three animation buttons need an
 * ANIMATION object, never a device (T6 M16: 透明序列帧 must be grey with a
 * device selected).
 */
const SELECTION_EXPORTS_BY_KIND: Record<InspectorTargetState, readonly string[]> = {
  // Measured with a pipe selected: the two device and the three animation
  // buttons (incl. 透明序列帧) are disabled; the four pipe ones are enabled.
  pipe: ["pipe-png", "pipe-svg", "pipe-gif", "pipe-sequence", "delete"],
  // Measured with a text object: every export button is disabled.
  text: ["delete"],
  // Device measured via T6 M16 (透明序列帧 grey); 单设备 PNG/SVG enabled.
  device: ["device-png", "device-svg", "delete"],
  // UI assets ride the device exports; 透明序列帧 stays animation-only.
  ui: ["device-png", "device-svg", "delete"],
  animation: ["anim-gif", "anim-svg", "transparent-sequence", "delete"],
  // Measured: nothing selected disables all ten, 删除选择 included.
  none: [],
};

export interface SelectionExportAction {
  key: string;
  label: string;
  icon: LucideIcon;
  danger?: boolean;
}

/**
 * The ten buttons under 当前选择. Enabled/disabled/danger are three distinct
 * looks; 禁用 never reacts to hover. `删除选择` is the only danger button.
 */
export const SELECTION_EXPORTS: readonly SelectionExportAction[] = [
  { key: "device-png", label: "单设备 PNG", icon: FileImage },
  { key: "device-svg", label: "单设备 SVG", icon: FileImage },
  { key: "pipe-png", label: "单管线 PNG", icon: ArrowDownToLine },
  { key: "pipe-svg", label: "单管线 SVG", icon: ArrowDownToLine },
  { key: "pipe-gif", label: "单管线 GIF", icon: Play },
  { key: "pipe-sequence", label: "管线序列帧", icon: FileImage },
  { key: "anim-gif", label: "单动画 GIF", icon: Play },
  { key: "anim-svg", label: "单动画 SVG", icon: FileImage },
  { key: "transparent-sequence", label: "透明序列帧", icon: FileImage },
  { key: "delete", label: "删除选择", icon: Trash2, danger: true },
];

/**
 * Picks the look for one of the ten buttons. Enabled / disabled / danger are
 * three complete, mutually exclusive class sets — never layered.
 */
export function selectionExportClass(action: SelectionExportAction, enabled: boolean): string {
  if (action.danger) {
    return enabled ? GRID_BUTTON_DANGER : GRID_BUTTON_DANGER_DISABLED;
  }
  return enabled ? GRID_BUTTON_ENABLED : GRID_BUTTON_DISABLED;
}

export function selectionExportEnabled(state: InspectorTargetState, key: string): boolean {
  return SELECTION_EXPORTS_BY_KIND[state].includes(key);
}

/* ------------------------------------------------------- UI 对象属性 block */

/**
 * `section` — 当前选择: the selection card plus the ten per-selection exports.
 *
 * Moved here from InspectorPanel so the panel can place it on the correct side
 * of the property block. The live order (bundle @503879) is
 * `导出区 → {ui && UI 对象属性} → 当前选择 → {device && !ui && 当前设备} →
 * 工程文件`, i.e. 当前选择 sits BEFORE the property block for every kind EXCEPT
 * a UI object, where the UI inspector goes above it. The markup is unchanged
 * from where it lived in the panel, so the device and text paths keep their
 * measured geometry byte for byte.
 */
export function SelectionSection({ onExport }: { onExport?: (key: string) => void }) {
  const { store, setSelection, setStatusMessage } = useStudio();
  const target = useInspectorTarget();
  // The 带背景 switch (bundle @504356): `label.selection-background-toggle` with
  // `title="仅影响当前选择区域的单动画 GIF 导出"`, rendered inside
  // `div.selection-title-row` as soon as an ANIMATION is selected — it is the
  // animation inspector's third checkbox, i.e. the missing input+control pair of
  // the panel tally (live 20 inputs / 63 controls / 3 checkboxes, clone 19/62/2).
  //
  // The flag itself is studio state (`store.animationBackground`), not project
  // state: on the live page it is the `pt` useState of the one component that
  // renders BOTH this label and the 单动画 GIF button, which hands it straight to
  // the encoder (`onClick:()=>void K(void 0,pt)`, `async function K(e=B,t=!1)` —
  // bundle @471685/@504179). Our panels split that component in two, so the value
  // has to live where both sides read it; `lib/sgue/store.ts` owns it (default
  // false, mirroring `t=!1`) and `lib/sgue/export/index.ts` passes it as
  // `exportAnimationGif`'s third argument.

  return (
    <section className="py-[15px] border-b border-sgue-divider">
      {/* No margin: on the live page the card starts at the row's own top
          (row top 184 → card top 212 = 28px row height + 0 gap). */}
      <div className="selection-title-row flex h-7 items-center justify-between gap-3">
        <p className={EYEBROW}>当前选择</p>
        {target.state === "animation" ? (
          /* `.selection-background-toggle{color:#cbe9f7;white-space:nowrap;
             cursor:pointer;align-items:center;gap:6px;margin:0 0 10px;
             font-size:12px;display:inline-flex}` and
             `.selection-background-toggle input{accent-color:#1ed7ff;
             width:16px;height:16px;margin:0}` — the input keeps its 16px box and
             an explicitly zero margin, unlike the panel's UA-margined boxes. */
          <label
            className="selection-background-toggle inline-flex cursor-pointer items-center gap-1.5 mb-2.5 text-[12px] whitespace-nowrap text-[#cbe9f7]"
            title="仅影响当前选择区域的单动画 GIF 导出"
          >
            <input
              type="checkbox"
              className="m-0 h-4 w-4 accent-[#1ed7ff]"
              checked={store.animationBackground}
              onChange={(event) => store.setAnimationBackground(event.target.checked)}
            />
            <span>带背景</span>
          </label>
        ) : null}
      </div>

      <div className="selection-card mb-3 rounded-sgue border border-sgue-selected-line bg-sgue-selected p-3">
        {/* leading-5 keeps the 20px line box measured on the reference
            (the live card is 66px tall, not the 69px an inherited 1.5 gives). */}
        <strong className="block text-[15px] leading-5 font-bold text-sgue-fg-strong">
          {target.card.title}
        </strong>
        <span className="mt-1 block text-xs text-sgue-hint">{target.card.subtitle}</span>
      </div>

      <div className="export-grid grid grid-cols-2 gap-[5px]">
        {SELECTION_EXPORTS.map((action) => {
          const Icon = action.icon;
          const enabled = selectionExportEnabled(target.state, action.key);
          return (
            <button
              type="button"
              key={action.key}
              className={selectionExportClass(action, enabled)}
              disabled={!enabled}
              onClick={() => {
                if (action.key === "delete") {
                  // A real deletion: drop the objects, then clear the legacy
                  // selection mirror in StudioContext so it cannot keep
                  // pointing at something that no longer exists.
                  const count = store.selection.length;
                  store.removeObjects(store.selection);
                  // The live handler drops every primary together with the set
                  // (@467838 `N([]),F(null),I(''),L(null),R(null)`), so no part of
                  // the panel can keep describing a deleted object.
                  store.setPrimary(null);
                  setSelection({ kind: "none" });
                  // The status bar's left half is the app's only feedback
                  // channel; the live page reports the tally (T6 M13).
                  setStatusMessage(statusDeleted(count));
                  return;
                }
                onExport?.(action.key);
              }}
            >
              <Icon width={13} height={16} className="shrink-0" />
              {action.label}
            </button>
          );
        })}
      </div>
    </section>
  );
}

/**
 * The live colour palette (`_o`'s fixed twelve) is NOT rendered by the live
 * picker: the twelve swatches live in a `.inspector-color-swatches` grid inside
 * `.inspector-color-panel`, and that panel never reaches the DOM — clicking a
 * `.inspector-color-trigger` opens the `.advanced-color-picker` dialog instead
 * (measured; see `PICKER_DIALOG`). The list is kept here only as the bundle
 * record `["#ffffff","#000000","#e1f2ff","#94a3b8","#1683ff","#00d4d4",
 * "#22c55e","#facc15","#f97316","#ef4444","#ec4899","#a855f7"]`.
 */

/** The live fallback when a `ui` field is not a 6-digit hex. */
const UI_FALLBACK_COLOR = "#1683ff";

/** 阴影 options, verbatim from the live `<select>`. */
const UI_SHADOW_OPTIONS = [
  { value: "none", label: "无" },
  { value: "soft", label: "柔和" },
  { value: "glow", label: "发光" },
  { value: "custom", label: "自定义" },
] as const;

/** 字体 options, verbatim (values are the live font stacks). */
const UI_FONT_OPTIONS = [
  { value: "Microsoft YaHei,Arial,sans-serif", label: "微软雅黑" },
  { value: "SimHei,Arial,sans-serif", label: "黑体" },
  { value: "Arial,sans-serif", label: "Arial" },
  { value: "DIN Alternate,Arial,sans-serif", label: "DIN" },
] as const;

/** 字重 options, verbatim. */
const UI_WEIGHT_OPTIONS = [
  { value: "300", label: "细体" },
  { value: "400", label: "常规" },
  { value: "500", label: "中等" },
  { value: "600", label: "半粗" },
  { value: "700", label: "粗体" },
] as const;

/** 对齐 options, verbatim. */
const UI_ALIGN_OPTIONS = [
  { value: "left", label: "左对齐" },
  { value: "center", label: "居中" },
  { value: "right", label: "右对齐" },
] as const;

/** The live svgMarkup field rewriter (`MAP` in the bundle), for SVG assets. */
const UI_SVG_KEY_MAP: Partial<Record<keyof SgueUiStyle, keyof SgueUiStyle>> = {
  fill: "svgFillColor",
  fillAlpha: "svgFillAlpha",
  stroke: "svgStrokeColor",
  strokeAlpha: "svgStrokeAlpha",
  strokeWidth: "svgStrokeWidth",
};

/**
 * `.ui-field` — the `label` shell of the UI block: a 12px `#98adca` caption over
 * a 32px field, 6px apart, with the live `margin:0 0 12px`.
 *
 * NOTE the caption colour differs from the `.range-control` blocks above: the
 * live `.ui-field{color:#98adca!important}` (live @23364) wins over the same-
 * specificity `label,.range-control{color:#a9c0d4}` (live @14964) on source
 * order, and it is `!important`. Measured both ends: `rgb(152,173,202)`.
 */
const UI_FIELD =
  "ui-field mb-3 flex min-w-0 flex-col gap-1.5 text-[12px] text-[#98adca]";
/** `.ui-field input|select|textarea` — 32px, #0e1928 on #30425b, 4px radius. */
const UI_INPUT =
  "h-8 w-full min-w-0 rounded-[4px] border border-solid border-[#30425b] bg-[#0e1928] px-[7px] py-[7px] text-[12px] text-[#d6e3f4] outline-none disabled:cursor-not-allowed disabled:opacity-[0.42]";
const UI_TEXTAREA = `${UI_INPUT} h-auto resize-y`;
/**
 * The number box inside a `.ui-field` (X/Y/宽度/高度/旋转/字号/圆角/…) keeps the
 * **`.ui-field input`** skin, not the `.number-entry input` one. Both rules are
 * 0-1-1, so source order decides and the later `.ui-field input` rule wins:
 *
 *   `.ui-field input,.ui-field select,.ui-field textarea{border-radius:4px;
 *    width:100%;height:32px;color:#d6e3f4!important;min-width:0!important;
 *    font:inherit!important;background:#0e1928!important;
 *    border:1px solid #30425b!important;padding:7px!important}`   (live @32839)
 *
 * — every value that matters there is `!important`, so it also beats the 13px
 * `.number-entry input` type, its `font-weight:700` and its `#e8f8ff`. Measured
 * both ends on the live page: `fs "12px"` on X/Y/宽度/高度/旋转 (a 12px
 * `font:inherit` out of the 12px `.ui-field`), and the box itself 66×**32** at
 * the entry's own top-left (`[1163,356,66,32]`); the clone was 66×30 because it
 * carried the `.number-entry input` height. `w-[66px]` is the measured used
 * width (`.ui-field input{width:100%}` shrinks to it inside the 127px entry).
 */
const UI_NUMBER_INPUT = UI_INPUT.replace("w-full", "w-[66px] shrink-0");
/**
 * The `.opacity-percent` box inside `.ui-inspector` keeps the UA default size:
 * the live rule for that input sets no font-size, and the live sheet has no
 * preflight `font:inherit` pass, so it renders at Chromium's 13.3333px
 * (measured `fs:"13.3333px"` on all three percent boxes). Tailwind's preflight
 * would push it to the 13px inherited from `.opacity-control`, hence the
 * explicit value — replaced rather than appended so no two font sizes meet.
 */
const UI_PERCENT_INPUT = PERCENT_INPUT.replace("text-[13px]", "[font-size:13.3333px]");
/** `.ui-geometry` — a two-column grid with a 10px column gap and no row gap. */
const UI_GEOMETRY = "ui-geometry grid grid-cols-2 gap-x-2.5 gap-y-0";
/** `.opacity-control` inside `.ui-geometry` spans both columns. */
const UI_SPAN = "col-span-full";
/** The SVG tab's `使用原始配色` row — the shared `.check-row` (see CHECK_ROW). */
const UI_CHECK_ROW = CHECK_ROW;
/** `.ui-inspector-tabs` — flex, 5px gap, 10px above / 14px below. */
const UI_TABS = "ui-inspector-tabs flex gap-[5px] pt-2.5 pb-3.5";
/**
 * `.ui-inspector-tabs button` — the shared panel button at `flex:1`, with the
 * live active/inactive pair.
 *
 * The active look is NOT a tab-local rule: `.integrated-studio button.active,
 * .integrated-studio button.primary{color:#fff;background:#2767da;
 * border-color:#4281ec}` (live @25793) is the only `active` rule that can match
 * a `button` here (the other, `button.active,button.primary{...gradient...}`
 * @3026, is outside `.integrated-studio` and loses). Measured both ends:
 * active `bg rgb(39,103,218)` + `border rgb(66,129,236)`; the clone had
 * `border:#2767da`, i.e. the border was invisible against its own fill.
 *
 * ★ The reported "SVG tab active = `bg rgb(35,55,82)` + `border rgb(85,138,221)`"
 * is NOT an active state: that pair is `.integrated-studio button:hover
 * {background:#233752;border-color:#558add}` (live @25935) — the pointer was
 * resting on that tab when it was read. Hover lives on the idle variant below.
 */
const UI_TAB_BUTTON =
  "inline-flex h-8 flex-1 cursor-pointer items-center justify-center rounded-[5px] border border-solid text-[13px] transition-[background,border-color] duration-[120ms]";
const UI_TAB_ACTIVE = `${UI_TAB_BUTTON} border-[#4281ec] bg-[#2767da] text-white`;
const UI_TAB_IDLE = `${UI_TAB_BUTTON} border-sgue-line-3 bg-[#182333] text-sgue-fg-btn hover:bg-sgue-hover hover:border-sgue-hover-line`;
/** `.ui-footnote` — 11px `#8298b6`, 14px above. */
const UI_FOOTNOTE = "ui-footnote mt-3.5 block text-[11px] leading-[1.6] text-[#8298b6]";

/** `#abc` → `#aabbcc`; anything that is not a 6-digit hex → null. */
function normalizeHex(raw: string): string | null {
  const text = raw.trim().toLowerCase();
  if (/^#[0-9a-f]{3}$/.test(text)) {
    return `#${text[1]}${text[1]}${text[2]}${text[2]}${text[3]}${text[3]}`;
  }
  return /^#[0-9a-f]{6}$/.test(text) ? text : null;
}

/** `#rrggbb` → `[r,g,b]`; a non-hex input resolves to the fallback colour. */
function hexToRgb(hex: string): [number, number, number] {
  const text = normalizeHex(hex) ?? UI_FALLBACK_COLOR;
  return [
    Number.parseInt(text.slice(1, 3), 16),
    Number.parseInt(text.slice(3, 5), 16),
    Number.parseInt(text.slice(5, 7), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const channel = (value: number) =>
    Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, "0");
  return `#${channel(r)}${channel(g)}${channel(b)}`;
}

/**
 * HSV for the picker's spectrum handle and its H/S/V row.
 *
 * The live dialog shows `H 208 / S % 95 / V % 81` for `#0a72ce`, i.e. hue in
 * degrees (the hue slider is 0–359.99 step 0.1) and the other two as whole
 * percents. These are the standard conversions; they exist only in the picker,
 * never in the model.
 */
function rgbToHsv(r: number, g: number, b: number): { h: number; s: number; v: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  let h = 0;
  if (delta > 0) {
    if (max === rn) h = 60 * (((gn - bn) / delta) % 6);
    else if (max === gn) h = 60 * ((bn - rn) / delta + 2);
    else h = 60 * ((rn - gn) / delta + 4);
  }
  if (h < 0) h += 360;
  return { h: Math.round(h * 10) / 10, s: Math.round((max === 0 ? 0 : delta / max) * 100), v: Math.round(max * 100) };
}

function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(100, s)) / 100;
  const val = Math.max(0, Math.min(100, v)) / 100;
  const c = val * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = val - c;
  const table: [number, number, number][] = [
    [c, x, 0],
    [x, c, 0],
    [0, c, x],
    [0, x, c],
    [x, 0, c],
    [c, 0, x],
  ];
  /* hue/60 取整后对 6 取模，表格恰为 6 行 */
  const [r, g, b] = table[Math.floor(hue / 60) % 6]!;
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

/** `hmi-custom-colors` — the only persistence the colour picker has. */
const PICKER_CUSTOM_COLORS_KEY = "hmi-custom-colors";

/** The live value guard: `a[t]` is used only when it is a 6-digit hex. */
function uiColorValue(value: unknown): string {
  const text = String(value ?? "");
  return /^#[a-f0-9]{6}$/i.test(text) ? text : UI_FALLBACK_COLOR;
}

/** The live `num(e, d)` helper: a finite number, else the default. */
function numOr(value: unknown, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/**
 * Which tab group a UI object gets.
 *
 * The live answer is `asset.kind` stamped at creation (`'text'` for a 文字
 * asset, `'svg'` for an SVG icon), and `Mo` reads it back as `ui.kind`. Our
 * creator is `CanvasScene.tsx`, which is not this component's file, so until it
 * stamps `ui.kind` the kind is DERIVED here — and the derivation is only used
 * when the stamp is absent, so the creator path wins the moment it lands.
 *
 * Two fallbacks, in order of confidence:
 *  1. the asset library entry that produced `object.src` — `category === "文字"`
 *     is exactly the live `kind:'text'`, `category === "SVG 图标"` is `'svg'`;
 *  2. the object's own rendered markup: a UI data-URI that already contains a
 *     `<text>` element is a text object (this is what makes the demo project's
 *     `ui-demo-4` 示例说明 open on 文字, as measured on the live page).
 *
 * Anything else is a panel: the live `kind !== 'text'` branch.
 */
function uiKindOf(object: SgueObject, style: SgueUiStyle): NonNullable<SgueUiStyle["kind"]> {
  if (style.kind) return style.kind;
  const src = "src" in object && typeof object.src === "string" ? object.src : "";
  const asset = SGUE_ASSETS.find((entry) => entry.src === src);
  if (asset) {
    if (asset.category === "文字") return "text";
    if (asset.category === "SVG 图标") return "svg";
    return "panel";
  }
  if (src.startsWith("data:image/svg+xml")) {
    const comma = src.indexOf(",");
    const markup = comma < 0 ? "" : decodeURIComponent(src.slice(comma + 1));
    if (/<text[\s>]/.test(markup)) return "text";
  }
  return "panel";
}

/**
 * One `.ui-field` number entry — a caption over a `.live-number` row, inside one
 * `.ui-geometry` cell (126.5px wide).
 *
 * ★ Measured both ends (checks-37.js, task-37 ⑥): the UI block has NO
 * `.number-entry` wrapper. The cell's own child IS `span.live-number` —
 * `width:126.5px` (= the cell, no border, no background), `display:flex`,
 * `gap:3px` — holding the 66×32 input plus the `.number-step-buttons` group
 * (28 + 2 + 28 = 58; 66 + 3 + 58 = 127 over a 126.5 track, so the group's last
 * 0.5px is simply past the cell edge). The device panel's `.number-entry`
 * (1px border + 8px padding-right) is a DIFFERENT box and must not be reused
 * here: wrapping this row in it shifted the input to x 1164 (live 1163) and
 * narrowed the track to 116px, which this structure replaces.
 */
function UiNumberField({
  label,
  value,
  min,
  max,
  step,
  testId,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  /** Emitted as `data-ui-field` so a probe can find the control it measured. */
  testId: string;
  onChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? String(displayNumber(value, step));

  /**
   * Same latch as `NumberEntry`: an external change (resize handle on the
   * canvas, preset, import) has to win over a half-typed string, or the stale
   * draft is rendered — and committed on blur — over the drag result. See the
   * comment there for the measured case.
   */
  const pushedRef = useRef(value);
  useEffect(() => {
    if (!Object.is(pushedRef.current, value)) setDraft(null);
  }, [value]);

  const commit = (next: number) => onChange(clampToStep(next, min, max, step));

  return (
    <div className={UI_FIELD} data-ui-field={testId}>
      <span>{label}</span>
      <span className="live-number flex w-full min-w-0 items-center gap-[3px]">
        <input
          type="number"
          className={UI_NUMBER_INPUT}
          aria-label={label}
          value={shown}
          min={min}
          max={max}
          step={step}
          onChange={(event) => {
            const raw = event.target.value;
            setDraft(raw);
            const parsed = Number(raw);
            if (raw.trim() !== "" && Number.isFinite(parsed)) {
              pushedRef.current = clampToStep(parsed, min, max, step);
              onChange(pushedRef.current);
            }
          }}
          onBlur={() => {
            if (draft !== null) {
              /* NP-104（Fix-1，同型第二处：UI 对象数值框）—— 与 `NumberEntry` 同口径：框内文本
                 已被逐键提交过就不再补记一条（否则 UI 字段的 blur 也会多出一条「白按」历史）。 */
              const next = clampToStep(Number(draft), min, max, step);
              if (!Object.is(next, value)) commit(next);
              setDraft(null);
            }
          }}
        />
        <StepButtons label={label} onStep={(direction) => commit(value + direction * step)} />
      </span>
    </div>
  );
}

/**
 * `.opacity-control` — the slider + percent box pair, reused verbatim for all
 * four transparency fields (不透明度 / 填充透明度 % / 边框透明度 % / 文字透明度 %).
 *
 * The live sheet draws this one shape for every `*Alpha` field and only the
 * caption differs (`.ui-geometry div.opacity-control` innerText reads
 * `文字透明度 − + %` — the caption carries NO `%`; the trailing `%` is the box's
 * own unit span). The aria trio however does carry it: the live page exposes
 * `填充透明度 %滑条` / `填充透明度 %百分比` / `填充透明度 %百分比减少|增加`,
 * while the plain opacity field is `不透明度滑条` / `不透明度百分比` — hence the
 * separate `ariaBase`. Measured both ends: slider 137×32 at the row's y, percent
 * box `[1318,*,108,33]`, number 41×25 right-aligned, buttons 24×32.
 *
 * The whole box spans the geometry grid (`grid-column:1/-1`, live) and keeps the
 * 17px/8px/33px rows + 14px field margin of `.opacity-control` (58px total).
 */
function UiOpacityControl({
  caption,
  ariaBase,
  testId,
  value,
  onChange,
}: {
  /** Printed caption — no `%` (the box adds it). */
  caption: string;
  /** aria prefix for the slider/number/buttons. */
  ariaBase: string;
  /** Emitted as `data-ui-field` so a probe can find the control it measured. */
  testId: string;
  /** 0–100, the printed unit. */
  value: number;
  onChange: (value: number) => void;
}) {
  const commit = (next: number) => onChange(clampToStep(next, 0, 100, 1));

  return (
    <div className={UI_SPAN} data-ui-field={testId}>
      <div className={`opacity-control ${FIELD}`} role="group" aria-label={caption}>
        <span>{caption}</span>
        <div className="opacity-control-row flex min-w-0 items-center gap-[18px]">
          <input
            type="range"
            className={OPACITY_SLIDER}
            aria-label={`${ariaBase}滑条`}
            min={0}
            max={100}
            step={1}
            aria-valuetext={`${value}%`}
            value={value}
            onChange={(event) => commit(Number(event.target.value))}
          />
          <span className="opacity-percent flex shrink-0 grow-0 basis-[108px] items-center border-b border-[#526074]">
            <span className="live-number flex w-[94px] min-w-0 items-center gap-[3px]">
              <input
                type="number"
                className={UI_PERCENT_INPUT}
                aria-label={`${ariaBase}百分比`}
                min={0}
                max={100}
                step={1}
                value={value}
                onChange={(event) => {
                  const raw = event.target.value;
                  if (raw.trim() !== "") {
                    commit(Number(raw));
                  }
                }}
              />
              <StepButtons
                label={`${ariaBase}百分比`}
                narrow
                onStep={(direction) => commit(value + direction)}
              />
            </span>
            <span>%</span>
          </span>
        </div>
      </div>
    </div>
  );
}

/**
 * The live open state of every `.inspector-color-trigger` is a FIXED WHITE
 * `[role=dialog].advanced-color-picker` parented to `document.body`, NOT an
 * inline panel: measured `position:fixed; z-index:10000; 360×548`, `#fff` on
 * `1px solid #bbb`, 7px radius, 18px padding, `#444` at 13px,
 * `0 10px 35px rgba(0,0,0,.333)`. It floats over the canvas, so it must be
 * portalled to `body` — which is also what keeps the panel's dark button
 * cascade off it (every button in here is white on `#ddd` at 3–4px).
 *
 * Anchoring, measured on two triggers: `left = trigger.right − 360`
 * (填充 right 1426.6 → left 1066; 边框色 right 1290.5 → left 929.5) while `top`
 * stayed at 440px for BOTH — so the vertical placement is a constant of the
 * live picker, not trigger-derived, and is reproduced as such.
 *
 * The `advanced-color-picker` class is load-bearing, not decorative: it is the
 * anchor of the whole `.advanced-color-picker …` rule family in globals.css
 * (the picker theme, the `.ui-field` overrides, the vertical hue strip and the
 * in-dialog opacity thumb). Without it those rules have nothing to bind to —
 * and the probes (`tools/probe-ui-inspector/{read-dialog-rect,set-format,
 * set-format-hsv}.js`) used to reach the dialog by `[role=dialog]
 * .advanced-color-picker`, which is exactly this class.
 */
const PICKER_DIALOG =
  "advanced-color-picker fixed z-[10000] w-[min(360px,100vw_-_16px)] max-h-[calc(100vh_-_16px)] overflow-auto rounded-[7px] border border-solid border-[#bbb] bg-white p-[18px] text-[13px] text-[#444] shadow-[0_10px_35px_rgba(0,0,0,0.333)]";
const PICKER_HEADING = "flex h-[38px] items-center gap-2";
const PICKER_CLOSE =
  "ml-auto h-[38px] cursor-pointer rounded-[3px] border-0 bg-white px-3.5 text-[22px] leading-none text-[#444]";
/** `.picker-spectrum` — 322×240, 16px between the SV square and the hue strip. */
const PICKER_SPECTRUM = "mt-3 flex h-60 gap-4";
const PICKER_SV = "picker-sv relative h-60 flex-1 cursor-crosshair";
const PICKER_HANDLE =
  "pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-solid border-white shadow-[0_0_2px_1px_#444]";
const PICKER_HUE =
  "picker-hue h-60 w-[18px] cursor-pointer appearance-none rounded-[5px] border-0 p-0";
const PICKER_VALUES = "picker-values mt-[18px] flex h-8 gap-2";
const PICKER_FORMAT =
  "h-8 w-[62px] cursor-pointer rounded-[3px] border border-solid border-[#ddd] bg-white py-0 pr-9 pl-3 text-[13px] text-[#444]";
const PICKER_HEX =
  "h-8 w-[252px] min-w-0 rounded-[3px] border border-solid border-[#ddd] bg-white px-0.5 py-px text-[13px] text-[#444] outline-none";
/**
 * In RGB/HSV mode the live dialog swaps the editable HEX box for a read-only
 * span (uppercase HEX) occupying the same 252×32 slot; `flex` is added because
 * a span ignores width/height while it stays inline.
 */
const PICKER_HEX_READONLY = `${PICKER_HEX} flex items-center`;
/**
 * The R/G/B (and H/S/V) number boxes are NOT white: `.ui-field input` is an
 * `!important` rule in the live sheet, so the dark `.ui-field` skin wins over
 * the picker's own theme — measured `#0e1928` on `#30425b`, 4px radius,
 * `#d6e3f4` at 12px, 7px padding, 40×32.
 */
const PICKER_CHANNEL_INPUT =
  "h-8 min-w-0 flex-1 rounded-[4px] border border-solid text-[12px] outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none";
/**
 * The four declarations that carry the dark skin are inline, not Tailwind.
 * The picker sheet we now bind (globals.css L308–L593) is **unlayered**, so its
 * `.advanced-color-picker .ui-field input{color:#444;background:#fff;padding:4px}`
 * beats every Tailwind utility whatever the specificity — and the rule meant to
 * out-rank it upstream, the global `.ui-field input{…!important}`, is not part
 * of the clone sheet. An inline declaration wins over anything that is not
 * `!important`, so this stays inside the family's "no `!important`" invariant
 * and renders exactly what that missing rule would have imposed.
 */
const PICKER_CHANNEL_SKIN = {
  backgroundColor: "#0e1928",
  borderColor: "#30425b",
  color: "#d6e3f4",
  padding: 7,
} as const;
/** …while its −/+ are the white 28×32 pair at 18px and 4px radius. */
const PICKER_CHANNEL_STEP =
  "inline-flex h-8 w-7 shrink-0 cursor-pointer items-center justify-center rounded-[4px] border border-solid border-[#ddd] bg-white p-0 text-[18px] leading-none text-[#444]";
/**
 * `.picker-numbers` — the R/G/B (or H/S %/V %) row. The live `ne` component is
 * `div.ui-field > [label text, span.live-number > input + span.number-step-buttons]`,
 * so the channel LETTERS are visible text (not just an `aria-label`) and every
 * box carries the same four hooks the rest of the inspector uses.
 * `gap-2.5`/`mb-3` are the live `.picker-numbers{gap:10px;margin-bottom:12px}`.
 */
const PICKER_NUMBERS = "picker-numbers mt-[22px] mb-3 grid grid-cols-3 gap-2.5";
/** `div.ui-field` cell — the channel letter sits above its box, like every other
 *  inspector field. No `mb-3`: the row itself owns the 12px below. */
const PICKER_CHANNEL_FIELD = "ui-field flex min-w-0 flex-col gap-1.5 text-[12px] text-[#98adca]";
/** `span.live-number` — the input flexes, the −/+ pair keeps its 28px. */
const PICKER_LIVE_NUMBER = "live-number flex w-full min-w-0 items-center gap-[3px]";
const PICKER_SAVED = "picker-saved flex h-7 items-center gap-[7px]";
const PICKER_SAVED_SWATCH =
  "h-7 w-7 cursor-pointer rounded-[3px] border border-solid border-[#ddd] p-0";
const PICKER_ADD =
  "h-7 w-7 shrink-0 cursor-pointer rounded-[3px] border border-solid border-[#ddd] bg-white p-0 text-[20px] leading-none text-[#444]";
/**
 * The dialog's own opacity slider: 196px wide (196 + 18 gap + 108 percent = the
 * 322px content row). Built with `.replace` rather than by appending `flex-none`
 * because `flex-1` and `flex-none` set the same property and Tailwind resolves
 * same-property utilities by SHEET order, not class order — the same trap the
 * number-box variants above document.
 */
const PICKER_OPACITY_SLIDER = OPACITY_SLIDER.replace("flex-1", "flex-none").replace("h-8", "h-8 w-[196px]");
/** `.picker-actions` — the 吸取屏幕颜色 / 确定 row. */
const PICKER_ACTIONS = "picker-actions mt-3.5 flex h-[38px] gap-2";
/** `.picker-actions` buttons — 38px tall, 3px radius, 6px/10px padding. */
const PICKER_ACTION =
  "h-[38px] cursor-pointer rounded-[3px] border border-solid border-[#ddd] bg-white px-2.5 py-1.5 text-[13px] text-[#444]";

/** The three colour formats in the live `颜色格式` select, in order. */
const PICKER_FORMATS = ["Hex", "RGB", "HSV"] as const;
type PickerFormat = (typeof PICKER_FORMATS)[number];

/**
 * One colour control: the `.inspector-color-trigger` button plus the floating
 * white picker it opens.
 *
 * `_o` in the bundle looks like it renders an inline `.inspector-color-panel`
 * with twelve fixed swatches, but nothing of the sort is in the DOM when a
 * trigger is clicked — measured, the open state is the
 * `.advanced-color-picker` dialog described above, so the DOM reading wins and
 * the inline panel is gone. What the dialog DOES have is `保存当前颜色`, which
 * pushes the current colour onto `localStorage["hmi-custom-colors"]` (measured:
 * `["#0a72ce"]`) and then renders it back as
 * `button[aria-label="选择 #0a72ce"]` inside `.picker-saved`.
 *
 * `吸取屏幕颜色` is rendered (it is part of the measured rect list) but is only
 * wired when the browser exposes `EyeDropper`.
 */
function UiColorField({
  label,
  value,
  alpha,
  disabled,
  ownerKey,
  onChange,
  onCommit,
  onAlphaChange,
}: {
  label: string;
  value: string;
  /** The `*Alpha` companion of this colour, shown by the dialog's 不透明度 row. */
  alpha?: number;
  disabled?: boolean;
  /**
   * Identity of the object this field edits. 修复批 28 (NP-56 D1): the draft
   * typed-but-uncommitted HEX text survives closing and reopening the dialog for
   * the SAME owner, and dies when the owner changes — so the clear below is keyed
   * on identity, not on the colour value. Call sites that omit it keep the old
   * behaviour (clear on every open).
   */
  ownerKey?: string;
  /** Live colour while dragging a channel. */
  onChange: (hex: string) => void;
  /** 确定 — the value the live panel actually writes. */
  onCommit?: (hex: string) => void;
  onAlphaChange?: (value: number) => void;
}) {
  const trigger = useRef<HTMLButtonElement | null>(null);
  /** The portalled dialog box, used by the outside-press dismissal below. */
  const dialog = useRef<HTMLDivElement | null>(null);
  /** The owner the current `draft` belongs to (see `openPicker`). */
  const ownerRef = useRef<string | null>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [format, setFormat] = useState<PickerFormat>("Hex");
  const [anchor, setAnchor] = useState({ left: 0, top: 440 });
  const [custom, setCustom] = useState<string[]>([]);
  const hex = uiColorValue(value);
  const [r, g, b] = hexToRgb(hex);
  const shownAlpha = Math.max(0, Math.min(100, numOr(alpha, 100)));
  const { h, s, v } = rgbToHsv(r, g, b);
  const shownHex = draft ?? (format === "Hex" ? hex : hex.slice(0, 1) + hex.slice(1).toUpperCase());

  /** `left = trigger.right − 360`, `top = 440` — both measured, see above. */
  const openPicker = () => {
    const rect = trigger.current?.getBoundingClientRect();
    if (rect) setAnchor({ left: rect.right - 360, top: 440 });
    /* 修复批 28 (NP-56 D1) — the live app keeps the uncommitted HEX text across a
       close/reopen of the SAME object, and drops it when the panel switches to a
       different object even when both paint the identical colour (measured on both
       ends, 2 passes each: `#22aa44` survives a reopen, becomes the other object's
       own `#112a45` after switching to an object whose fill is the same
       `rgb(17,42,69)`). So the clear is keyed on the OWNER, not on the value. */
    const owner = ownerKey ?? null;
    if (owner === null) {
      setDraft(null);
    } else if (!Object.is(ownerRef.current, owner)) {
      setDraft(null);
      ownerRef.current = owner;
    }
    readCustom();
    setOpen(true);
  };

  /**
   * A press outside the dialog dismisses it, and the typed-but-uncommitted HEX
   * draft goes with it. Measured on the live page (both ends, 2 runs each):
   *   press on another inspector field -> dialog gone, panel keeps the OLD
   *     colour, because the press is handled on `pointerdown` and the dialog is
   *     unmounted before the HEX input's `onBlur` commit can run;
   *   press on the picker × -> dialog gone and the value IS committed (the ×
   *     lives inside the dialog, so the input blurs first);
   *   `Escape` -> nothing happens on either end, so no key handling here.
   * The trigger itself is excluded: its own `onClick` already toggles.
   */
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (dialog.current?.contains(target)) return;
      if (trigger.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [open]);

  const readCustom = () => {
    try {
      const raw = window.localStorage.getItem(PICKER_CUSTOM_COLORS_KEY);
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      setCustom(
        Array.isArray(parsed)
          ? parsed.filter((entry): entry is string => typeof entry === "string" && /^#[\da-f]{6}$/i.test(entry))
          : [],
      );
    } catch {
      setCustom([]);
    }
  };

  const setChannel = (index: 0 | 1 | 2, next: number) => {
    const rgb: [number, number, number] = [r, g, b];
    rgb[index] = Math.max(0, Math.min(255, next));
    onChange(rgbToHex(rgb[0], rgb[1], rgb[2]));
  };

  /** Values come from THIS render, not from a ref mirror: every caller is an
   *  event handler created by this render, and each change round-trips through
   *  the store, so the render keeps the same values a ref would hold. (A ref
   *  mirror assigned during render trips `react-hooks/refs` and buys nothing.) */
  const setHsv = (patch: Partial<{ h: number; s: number; v: number }>) => {
    const next = { h, s, v, ...patch };
    const [nr, ng, nb] = hsvToRgb(next.h, next.s, next.v);
    onChange(rgbToHex(nr, ng, nb));
  };

  /**
   * The HSV row the live dialog shows for H/S/V, in the same −/+ shape.
   * `H` caps at 359 (not 360) — the live box clamps there, the same
   * 0–359.99 range its hue strip uses.
   */
  const hsvChannels: { label: string; value: number; step: number; max: number; apply: (next: number) => void }[] = [
    { label: "H", value: Math.round(h), step: 1, max: 359, apply: (next) => setHsv({ h: next }) },
    { label: "S %", value: s, step: 1, max: 100, apply: (next) => setHsv({ s: next }) },
    { label: "V %", value: v, step: 1, max: 100, apply: (next) => setHsv({ v: next }) },
  ];

  const rgbChannels: { label: string; value: number; apply: (next: number) => void }[] = [
    { label: "R", value: r, apply: (next) => setChannel(0, next) },
    { label: "G", value: g, apply: (next) => setChannel(1, next) },
    { label: "B", value: b, apply: (next) => setChannel(2, next) },
  ];

  const channelRow = (channels: { label: string; value: number; max: number; step: number; apply: (next: number) => void }[]) => (
    <div className={PICKER_NUMBERS}>
      {channels.map((channel) => (
        <div key={channel.label} className={PICKER_CHANNEL_FIELD}>
          <span>{channel.label}</span>
          <span className={PICKER_LIVE_NUMBER}>
            <input
              type="number"
              className={PICKER_CHANNEL_INPUT}
              style={PICKER_CHANNEL_SKIN}
              aria-label={`${channel.label}数值`}
              value={channel.value}
              min={0}
              max={channel.max}
              step={channel.step}
              onChange={(event) => channel.apply(Number(event.target.value))}
            />
            <StepButtons
              label={channel.label}
              buttonClass={PICKER_CHANNEL_STEP}
              hold
              onStep={(direction) => channel.apply(channel.value + direction * channel.step)}
            />
          </span>
        </div>
      ))}
    </div>
  );

  /**
   * The live dialog renders 吸取屏幕颜色 only when the browser HAS `EyeDropper`
   * (no disabled twin). Read at render time, which is safe here: the portal only
   * mounts after a click on the trigger, long past hydration.
   */
  const canPickScreen = typeof window !== "undefined" && "EyeDropper" in window;

  return (
    <div className={`${UI_FIELD} inspector-color-field`} data-ui-field={label}>
      <span>{label}</span>
      <button
        ref={trigger}
        type="button"
        className="inspector-color-trigger flex h-[34px] w-full cursor-pointer items-center justify-center rounded-[5px] border border-solid border-sgue-line-3 bg-[#182333] p-1.5 disabled:cursor-not-allowed disabled:opacity-[0.42]"
        aria-expanded={open}
        aria-label={label}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : openPicker())}
      >
        {/* Measured: 112.5x20, 3px radius, 1px #6c849b, and the colour is the
            swatch's own `background-color` with the alpha on `opacity`. */}
        <span
          className="block h-5 w-full rounded-[3px] border border-solid border-[#6c849b]"
          style={{ backgroundColor: hex, opacity: shownAlpha / 100 }}
        />
      </button>
      {open && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={dialog}
              className={PICKER_DIALOG}
              role="dialog"
              aria-label={`${label}色板`}
              style={{ left: anchor.left, top: anchor.top }}
              /* Keeps the canvas' own key handling (Delete, arrows, Esc) from
                 firing while the picker has focus — the live dialog does the
                 same and nothing inside it needs those keys. */
              onKeyDown={(event) => event.stopPropagation()}
            >
              <div className={PICKER_HEADING}>
                <span>{label}</span>
                <button
                  type="button"
                  className={PICKER_CLOSE}
                  aria-label="关闭色板"
                  onClick={() => setOpen(false)}
                >
                  ×
                </button>
              </div>
              <div className={PICKER_SPECTRUM}>
                <div
                  className={PICKER_SV}
                  role="group"
                  aria-label="饱和度和亮度"
                  style={{
                    backgroundColor: rgbToHex(...hsvToRgb(h, 100, 100)),
                    backgroundImage:
                      "linear-gradient(rgba(0,0,0,0),rgb(0,0,0)),linear-gradient(90deg,rgb(255,255,255),rgba(0,0,0,0))",
                  }}
                  onPointerDown={(event) => {
                    const box = event.currentTarget.getBoundingClientRect();
                    const apply = (clientX: number, clientY: number) =>
                      setHsv({
                        s: Math.round(((clientX - box.left) / box.width) * 100),
                        v: Math.round((1 - (clientY - box.top) / box.height) * 100),
                      });
                    event.currentTarget.setPointerCapture(event.pointerId);
                    apply(event.clientX, event.clientY);
                  }}
                  onPointerMove={(event) => {
                    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
                    const box = event.currentTarget.getBoundingClientRect();
                    setHsv({
                      s: Math.round(((event.clientX - box.left) / box.width) * 100),
                      v: Math.round((1 - (event.clientY - box.top) / box.height) * 100),
                    });
                  }}
                >
                  <span
                    className={PICKER_HANDLE}
                    style={{ left: `${s}%`, top: `${100 - v}%` }}
                  />
                </div>
                <input
                  type="range"
                  className={PICKER_HUE}
                  aria-label="色相"
                  min={0}
                  max={359.99}
                  step={0.1}
                  value={h}
                  style={{
                    backgroundImage:
                      "linear-gradient(rgb(255,0,0),rgb(255,0,255),rgb(0,0,255),rgb(0,255,255),rgb(0,255,0),rgb(255,255,0),rgb(255,0,0))",
                  }}
                  onChange={(event) => setHsv({ h: Number(event.target.value) })}
                />
              </div>
              <div className={PICKER_VALUES}>
                <select
                  className={PICKER_FORMAT}
                  aria-label="颜色格式"
                  value={format}
                  onChange={(event) => setFormat(event.target.value as PickerFormat)}
                >
                  {PICKER_FORMATS.map((entry) => (
                    <option key={entry} value={entry}>
                      {entry}
                    </option>
                  ))}
                </select>
                {format === "Hex" ? (
                  <input
                    className={PICKER_HEX}
                    type="text"
                    aria-label="HEX 色值"
                    value={shownHex}
                    onChange={(event) => setDraft(event.target.value)}
                    onBlur={() => {
                      const next = normalizeHex(shownHex);
                      if (next) onChange(next);
                      setDraft(null);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        const next = normalizeHex(shownHex);
                        if (next) onChange(next);
                        setDraft(null);
                      }
                    }}
                  />
                ) : (
                  <span className={PICKER_HEX_READONLY}>{shownHex.toUpperCase()}</span>
                )}
              </div>
              <div className="opacity-control mt-[18px] grid gap-2">
                <span>不透明度</span>
                <div className="opacity-control-row flex items-center gap-[18px]">
                  <input
                    type="range"
                    className={PICKER_OPACITY_SLIDER}
                    aria-label="不透明度滑条"
                    min={0}
                    max={100}
                    step={1}
                    value={shownAlpha}
                    disabled={disabled}
                    onChange={(event) => onAlphaChange?.(clampToStep(Number(event.target.value), 0, 100, 1))}
                  />
                  <span className="opacity-percent flex flex-[0_0_108px] items-center border-b border-solid border-[#526074]">
                    <span className="live-number flex w-[94px] items-center">
                      <input
                        type="number"
                        className="h-[27px] w-[41px] min-w-0 appearance-none border-0 bg-transparent px-0.5 py-[5px] text-right text-[13px] text-[#444] outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                        aria-label="不透明度百分比"
                        value={shownAlpha}
                        min={0}
                        max={100}
                        step={1}
                        disabled={disabled}
                        onChange={(event) => onAlphaChange?.(clampToStep(Number(event.target.value), 0, 100, 1))}
                      />
                      <StepButtons
                        label="不透明度百分比"
                        narrow
                        disabled={disabled}
                        onStep={(direction) => onAlphaChange?.(clampToStep(shownAlpha + direction, 0, 100, 1))}
                      />
                    </span>
                    <span>%</span>
                  </span>
                </div>
              </div>
              {format === "RGB"
                ? channelRow(
                    rgbChannels.map((channel) => ({ ...channel, max: 255, step: 1 })),
                  )
                : null}
              {format === "HSV" ? channelRow(hsvChannels) : null}
              <div className={PICKER_SAVED}>
                {custom.map((entry) => (
                  <button
                    key={entry}
                    type="button"
                    className={PICKER_SAVED_SWATCH}
                    aria-label={`选择 ${entry}`}
                    style={{ backgroundColor: entry }}
                    onClick={() => {
                      onChange(entry);
                      setDraft(null);
                    }}
                  />
                ))}
                <button
                  type="button"
                  className={PICKER_ADD}
                  aria-label="保存当前颜色"
                  title="保存当前颜色"
                  onClick={() => {
                    /* Most-recent-first, deduped, capped at 16 — the live list
                       really is ordered that way, so a freshly saved colour is
                       always the FIRST swatch (`colors[0] === 刚保存的色`). */
                    const next = [hex, ...custom.filter((entry) => entry !== hex)].slice(0, 16);
                    try {
                      window.localStorage.setItem(PICKER_CUSTOM_COLORS_KEY, JSON.stringify(next));
                    } catch {
                      /* storage unavailable — the live picker keeps its in-memory list */
                    }
                    setCustom(next);
                  }}
                >
                  ＋
                </button>
              </div>
              <div className={PICKER_ACTIONS}>
                {canPickScreen ? (
                  <button
                    type="button"
                    className={PICKER_ACTION}
                    onClick={() => {
                      const EyeDropper = (window as unknown as { EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> } }).EyeDropper;
                      if (!EyeDropper) return;
                      void new EyeDropper()
                        .open()
                        .then((result) => onChange(uiColorValue(result.sRGBHex)))
                        .catch(() => undefined);
                    }}
                  >
                    吸取屏幕颜色
                  </button>
                ) : null}
                <button
                  type="button"
                  className={`${PICKER_ACTION} ml-auto`}
                  onClick={() => {
                    onCommit?.(hex);
                    setOpen(false);
                  }}
                >
                  确定
                </button>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

/**
 * The whole live `Mo` block — 「UI 对象属性」.
 *
 * Structure and ranges are from the bundle's `Mo({node,onChange,onGeometry,
 * onLock,onHide})`; every measured value below was then confirmed on both ends
 * (see docs/research/.../review/VERIFY-UI对象属性面板.md). The block is split
 * across TWO sibling containers in the live DOM — `section.ui-inspector` holds
 * only `{p.eyebrow, label.ui-field 对象名称, div.ui-inspector-tabs}`, and the
 * geometry numbers, the tab panels, the lock/hide row and the footnote are its
 * NEXT SIBLINGS inside the same `div`. Our markup keeps them in one section
 * because the clone has no other consumer for those siblings, and the ORDER of
 * the visible controls is what the acceptance reads.
 */
export function UiObjectControls({ object }: { object: SgueObject }) {
  const { store } = useStudio();
  const style: SgueUiStyle =
    (object as { ui?: SgueUiStyle }).ui ?? {};
  const [tab, setTab] = useState<string | null>(null);

  /* The live default: `useState(ui.kind === "text" ? "文字" : "样式")`, and the
   * caller passes `key={object.id}` so switching objects re-seeds it. */
  const kind = uiKindOf(object, style);
  const activeTab = tab ?? (kind === "text" ? "文字" : "样式");
  const tabs =
    kind === "text" ? ["文字", "样式"] : kind === "svg" ? ["样式", "文字", "SVG"] : ["样式", "文字"];

  /** `onChange` on the ui sub-object. */
  const patchUi = (patch: SgueUiStyle) => {
    store.updateObject(object.id, { ui: { ...style, ...patch } });
  };
  /** `onGeometry` — the base object's own fields, incl. 对象名称. */
  const patchObject = (patch: Partial<SgueObject>) => {
    store.updateObject(object.id, patch);
  };
  /** The live `key()` rewrite: with svgMarkup present, the five shared style
   *  keys address their `svg*` counterparts. */
  const field = (key: keyof SgueUiStyle): keyof SgueUiStyle =>
    (style.svgMarkup && UI_SVG_KEY_MAP[key]) || key;
  /** The live `change()`: editing a svg* field drops 使用原始配色. */
  const setStyle = (key: keyof SgueUiStyle, value: unknown) => {
    const target = field(key);
    const next: SgueUiStyle = { [target]: value } as SgueUiStyle;
    if (style.svgMarkup && String(target).startsWith("svg")) {
      next.svgUseOriginal = false;
    }
    patchUi(next);
  };
  /** The live `d(label, field, min, max, step)` for a ui-sub-object key. The
   *  box reads 0–100 for `opacity` / `*Alpha` while the model keeps 0–1 for
   *  `opacity` and 0–100 for every alpha (the live `change` divides only
   *  `opacity`), so the two directions differ. */
  const uiNumber = (
    label: string,
    key: keyof SgueUiStyle,
    min = 0,
    max = 1000,
    step = 1,
  ) => {
    const target = field(key);
    const isOpacity = target === "opacity";
    const isPercent = isOpacity || String(target).endsWith("Alpha");
    const stored = numOr(
      style[target],
      isOpacity ? 1 : target === "fontSize" ? 20 : 0,
    );
    const shown = isOpacity ? stored * 100 : stored;
    const rounded = Number(shown.toFixed(displayDecimals(step)));
    return (
      <UiNumberField
        key={String(target)}
        label={label}
        value={rounded}
        min={min}
        max={max}
        step={step}
        testId={String(target)}
        onChange={(next) =>
          setStyle(key, isOpacity ? next / 100 : isPercent ? next : next)
        }
      />
    );
  };
  /**
   * The same control for a key on the BASE object (`onGeometry` in the live
   * bundle): X / Y / 宽度 / 高度 / 旋转. Measured on the live page these are
   * bare 66×32 number boxes in a `ui-geometry` cell — no slider, and 宽度/高度
   * floor at 10 rather than the 30 the device branch uses.
   */
  const objectNumber = (
    label: string,
    key: "x" | "y" | "width" | "height" | "rotation",
    min: number,
    max: number,
    step = 1,
  ) => (
    <UiNumberField
      key={key}
      label={label}
      value={Object.is(object[key], -0) ? 0 : object[key]}
      min={min}
      max={max}
      step={step}
      testId={key}
      onChange={(next) => patchObject({ [key]: next } as Partial<SgueObject>)}
    />
  );

  return (
    <section className="ui-inspector py-[15px] border-b border-sgue-divider">
      <p className={EYEBROW}>UI 对象属性</p>

      <label className={UI_FIELD}>
        对象名称
        <input
          className={UI_INPUT}
          value={object.name}
          onChange={(event) => patchObject({ name: event.target.value })}
        />
      </label>

      <div className={UI_TABS}>
        {tabs.map((name) => (
          <button
            type="button"
            key={name}
            className={activeTab === name ? UI_TAB_ACTIVE : UI_TAB_IDLE}
            onClick={() => setTab(name)}
          >
            {name}
          </button>
        ))}
      </div>

      <div className={UI_GEOMETRY}>
        {objectNumber("X", "x", -Infinity, Infinity)}
        {objectNumber("Y", "y", -Infinity, Infinity)}
        {objectNumber("宽度", "width", 10, Infinity)}
        {objectNumber("高度", "height", 10, Infinity)}
        {objectNumber("旋转", "rotation", -Infinity, Infinity)}
      </div>

      {/* ★ The transparency/colour block is a SECOND `.ui-geometry`, not more
          cells of the one above: the live `section.ui-inspector` has 8 children
          on the style tab and 10 on the text tab, and its first two grids are
          `[1163,334,263,198]` (geometry only) and `[1163,532,263,352]` (the
          style block). Merging them into one grid yields a single 472px child —
          the measured clone defect. The text tab already had them split. */}
      {activeTab === "样式" ? (
        <div className={UI_GEOMETRY}>
          <UiOpacityControl
            caption="不透明度"
            ariaBase="不透明度"
            testId="opacity"
            value={Math.round(numOr(style.opacity, 1) * 100)}
            onChange={(next) => setStyle("opacity", next / 100)}
          />
          {style.svgMarkup ? null : uiNumber("圆角", "radius")}
          {/* 修复批 21 —— 读端必须与写端同源。写端 `setStyle` 走 `field()`：在带
              `svgMarkup` 的素材对象上，`fill`/`fillAlpha` 落 `svgFillColor`/
              `svgFillAlpha`。此前读端用裸键 `style.fill`，而 SVG 素材对象上该键恒为
              `"transparent"` ⇒ `uiColorValue` 回落 `UI_FALLBACK_COLOR`（#1683ff）：
              HEX 框提交成功后立刻回显回落蓝，紧接着点「确定」让输入框失焦，`onBlur`
              再拿这个回落值提交一次，把刚改的颜色覆盖回去。改为读 `field()` 映射键后，
              非 svg 对象 `field(k) === k`，行为逐字节不变。 */}
          <UiColorField
            ownerKey={object.id}
            label="填充"
            value={uiColorValue(style[field("fill")])}
            alpha={numOr(style[field("fillAlpha")], 100)}
            onChange={(next) => setStyle("fill", next)}
            onAlphaChange={(next) => setStyle("fillAlpha", next)}
          />
          <UiOpacityControl
            caption="填充透明度"
            ariaBase="填充透明度 %"
            testId="fillAlpha"
            value={numOr(style[field("fillAlpha")], 100)}
            onChange={(next) => setStyle("fillAlpha", next)}
          />
          <UiColorField
            ownerKey={object.id}
            label="边框色"
            value={uiColorValue(style[field("stroke")])}
            alpha={numOr(style[field("strokeAlpha")], 100)}
            onChange={(next) => setStyle("stroke", next)}
            onAlphaChange={(next) => setStyle("strokeAlpha", next)}
          />
          {uiNumber("边框宽度", "strokeWidth", 0, 30)}
          <UiOpacityControl
            caption="边框透明度"
            ariaBase="边框透明度 %"
            testId="strokeAlpha"
            value={numOr(style[field("strokeAlpha")], 100)}
            onChange={(next) => setStyle("strokeAlpha", next)}
          />
        </div>
      ) : null}

      {activeTab === "样式" ? (
        <>
          <label className={UI_FIELD} data-ui-field="shadow">
            阴影
            <select
              className={UI_INPUT}
              value={String(style.shadow ?? "none")}
              onChange={(event) => patchUi({ shadow: event.target.value })}
            >
              {UI_SHADOW_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          {style.shadow && style.shadow !== "none" ? (
            <div className={UI_GEOMETRY}>
              <UiColorField
                ownerKey={object.id}
                label="阴影颜色"
                value={uiColorValue(style.shadowColor)}
                alpha={numOr(style.shadowColorAlpha, 100)}
                onChange={(next) => patchUi({ shadowColor: next })}
                onAlphaChange={(next) => patchUi({ shadowColorAlpha: next })}
              />
              {uiNumber("模糊", "shadowBlur", 0, 60)}
              {uiNumber("阴影 X", "shadowX", -100, 100)}
              {uiNumber("阴影 Y", "shadowY", -100, 100)}
            </div>
          ) : null}
        </>
      ) : null}

      {activeTab === "文字" ? (
        <>
          <label className={UI_FIELD} data-ui-field="text">
            文字内容
            <textarea
              className={UI_TEXTAREA}
              rows={4}
              value={String(style.text ?? "")}
              onChange={(event) => patchUi({ text: event.target.value })}
            />
          </label>
          <div className={UI_GEOMETRY}>
            {uiNumber("字号", "fontSize", 8, 300)}
            <UiColorField
              ownerKey={object.id}
              label="文字颜色"
              value={uiColorValue(style.textColor)}
              alpha={numOr(style.textColorAlpha, 100)}
              onChange={(next) => patchUi({ textColor: next })}
              onAlphaChange={(next) => patchUi({ textColorAlpha: next })}
            />
            {/* Measured on the live text tab: the grid's third child is
                `div.opacity-control` (innerText `文字透明度 − + %`) spanning both
                columns, slider `[1163,740,137,32]`, percent number
                `[1318,743,41,25]` — the clone printed a lone 66×30 number box. */}
            <UiOpacityControl
              caption="文字透明度"
              ariaBase="文字透明度 %"
              testId="textColorAlpha"
              value={numOr(style.textColorAlpha, 100)}
              onChange={(next) => patchUi({ textColorAlpha: next })}
            />
            {uiNumber("字间距", "letterSpacing", -10, 50, 0.5)}
          </div>
          <label className={UI_FIELD} data-ui-field="fontFamily">
            字体
            <select
              className={UI_INPUT}
              value={String(style.fontFamily ?? "Microsoft YaHei,Arial,sans-serif")}
              onChange={(event) => patchUi({ fontFamily: event.target.value })}
            >
              {UI_FONT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <div className={UI_GEOMETRY}>
            <label className={UI_FIELD} data-ui-field="fontWeight">
              字重
              <select
                className={UI_INPUT}
                value={String(numOr(style.fontWeight, 400))}
                onChange={(event) => patchUi({ fontWeight: Number(event.target.value) })}
              >
                {UI_WEIGHT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label className={UI_FIELD} data-ui-field="textAlign">
              对齐
              <select
                className={UI_INPUT}
                value={String(style.textAlign ?? "center")}
                onChange={(event) =>
                  patchUi({ textAlign: event.target.value as SgueUiStyle["textAlign"] })
                }
              >
                {UI_ALIGN_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </>
      ) : null}

      {activeTab === "SVG" ? (
        <>
          {/* The same `.check-row` the pipe panel uses (CHECK_ROW): the live row
              is a flat 19px flex row, not a stacked `.ui-field` — measured
              `h 19 / input.x 1167 / txt.x 1191` with the next field at y 565, and
              the section is 20px shorter (763.59 → 743.59) than the stacked
              version, which measured 41px tall plus a 12px field margin. */}
          <label className={UI_CHECK_ROW} data-ui-field="svgUseOriginal">
            <input
              type="checkbox"
              className="ml-1 mr-[3px] accent-[#1ed7ff]"
              checked={style.svgUseOriginal ?? true}
              onChange={(event) => patchUi({ svgUseOriginal: event.target.checked })}
            />
            <span>使用原始配色</span>
          </label>
          <label className={UI_FIELD} data-ui-field="svgFillMode">
            填充方式
            <select
              className={UI_INPUT}
              value={String(style.svgFillMode ?? "solid")}
              onChange={(event) =>
                patchUi({
                  svgFillMode: event.target.value as SgueUiStyle["svgFillMode"],
                  svgUseOriginal: false,
                })
              }
            >
              <option value="solid">纯色</option>
              <option value="gradient">渐变</option>
            </select>
          </label>
          <div className={UI_GEOMETRY}>
            <UiColorField
              ownerKey={object.id}
              label="SVG 填充"
              value={uiColorValue(style.svgFillColor)}
              alpha={numOr(style.svgFillAlpha, 100)}
              onChange={(next) => setStyle("svgFillColor", next)}
              onAlphaChange={(next) => setStyle("svgFillAlpha", next)}
            />
            <UiColorField
              ownerKey={object.id}
              label="渐变末色"
              value={uiColorValue(style.svgGradientColor ?? "#35d5ff")}
              alpha={numOr(style.svgGradientAlpha, 100)}
              onChange={(next) => setStyle("svgGradientColor", next)}
              onAlphaChange={(next) => setStyle("svgGradientAlpha", next)}
            />
            {uiNumber("渐变角度", "svgGradientAngle", 0, 360)}
            <UiColorField
              ownerKey={object.id}
              label="SVG 描边"
              value={uiColorValue(style.svgStrokeColor ?? "#0b4fa8")}
              alpha={numOr(style.svgStrokeAlpha, 100)}
              onChange={(next) => setStyle("svgStrokeColor", next)}
              onAlphaChange={(next) => setStyle("svgStrokeAlpha", next)}
            />
            {uiNumber("SVG 描边宽度", "svgStrokeWidth", 0, 20)}
          </div>
        </>
      ) : null}

      <div className={UI_GEOMETRY}>
        <button
          type="button"
          className={PANEL_BUTTON_ENABLED}
          onClick={() => patchObject({ locked: !object.locked })}
        >
          {object.locked ? "解锁对象" : "锁定对象"}
        </button>
        <button
          type="button"
          className={PANEL_BUTTON_ENABLED}
          onClick={() => patchObject({ hidden: !object.hidden })}
        >
          {object.hidden ? "显示对象" : "隐藏对象"}
        </button>
      </div>

      <small className={UI_FOOTNOTE}>文字内容与样式会实时显示在画布中。</small>
    </section>
  );
}
