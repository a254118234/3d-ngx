"use client";

/**
 * 图层排列 — the left panel's 图层 module (the live page's `.layer-library`).
 *
 * Pure view over `store.project.objects`. The store seeds itself from the real
 * exported project file (`@/lib/sgue/initial-project.json` via `parseProject`),
 * so this panel never creates objects — it only renders, selects and reorders
 * them.
 *
 * Fidelity notes (measured, not guessed):
 *
 *  · DOM — captured verbatim in
 *    `docs/research/.../behavior/T3-library-raw.json` (`toolbarHTML` / `rowHTML`):
 *      <div class="layer-library"><section>
 *        <p class="eyebrow layer-heading"><span><svg…/layers> 图层排列</span><small>上方优先显示</small></p>
 *        <div class="layer-toolbar"><button title="Ctrl+G">… 编组</button><button title="Ctrl+Shift+G">… 解组</button></div>
 *        <div class="layer-list">
 *          <div class="layer-row" data-layer-key="device:ui-demo-4">
 *            <svg class="layer-grip"/><span class="layer-kind device">UI</span>
 *            <strong title="示例说明">示例说明</strong>
 *            <div class="layer-actions"><button title="锁定">…</button>…</div>
 *          </div>
 *
 *  · Badge + display name are DERIVED, and the type prefix lives in the BADGE,
 *    never in the name. The live bundle (`vendor/index-D5ygHA-v.js`) builds them
 *    like this:
 *      label = kind === 'group' ? `组合 (${members.length} 个图层)`
 *            : device ? (device.name || '设备')
 *            : effect ? ANIMATION_LABELS[type].label
 *            : `${MEDIUM[kind].label} ${pipes.findIndex(p => p.id === id) + 1}`
 *      className = `layer-kind ${kind}`
 *      badge   = kind === 'device' ? (device.ui ? 'UI' : '设备')
 *              : kind === 'pipe' ? '管道' : kind === 'effect' ? '动画' : '组合'
 *      <strong title={label}>{label}</strong>
 *    Two consequences a naive reading gets wrong:
 *      1. The `<strong>` holds the RAW object name — 示例说明, 储罐, 包装线. The
 *         visible row text "UI示例说明" is badge("UI") + name("示例说明"), which is
 *         why the capture's row `text` field reads that way. Prefixing the name
 *         as well would render 设备设备储罐, which is not on screen.
 *      2. A UI layer is a DEVICE layer carrying a `ui` flag, so its badge class is
 *         `device` with the text "UI". The live sheet has no `.layer-kind.ui`, and
 *         the only two badge classes on the page are `layer-kind device` and
 *         `layer-kind pipe`.
 *    The wire file has no `ui` flag, so UI-ness is read back off the layer id
 *    (`ui-demo-*`) — the same ids the capture's `rowKeys` uses.
 *
 *  · Pipe numbering is the pipe's index in the pipes array + 1 (bottom-first z
 *    order), exactly as the bundle does it — so it renumbers when pipes are
 *    reordered. For the shipped project that yields 液体铺设 1 / 气体 2 /
 *    蒸汽平台 3 / 液体铺设 4, matching the capture's `rowKeys`.
 *
 *  · Row geometry was read off `p11-layer.png` pixel by pixel (the live sheet
 *    shipped in `vendor/index.css` does NOT match what the page renders, so the
 *    *computed* values win): the row is a 3-column grid `16px 32px minmax(62px,1fr)`
 *    with `padding:9px 7px` / `gap:5px`; the action buttons sit on their OWN grid
 *    row (first icon centred at x=114 = 73+1+7+16+5+12), are `24×24` with a `3px`
 *    gap and `flex-wrap`, which is why a row measures 66px with 6 actions and 92px
 *    with 8 (7 fit the 191px track, the 8th wraps). `max-height:300px` on
 *    `.layer-list` is a dead rule — the live list is 1540px tall — so it is not
 *    adopted.
 *
 *  · INFERRED (not in the capture): placing `.layer-actions` at `col-start-2
 *    col-span-2` (derived from the measured x=102 left edge) and the heading icon
 *    `<Layers size={18} />` (derived from `.layer-heading span{gap:7px}` plus the
 *    16px icon measured at x=73..89).
 *
 *  · Selection is two-way: clicking a row writes `store.select`, and a row is
 *    `.selected` while its id is in `store.selection`. Measured: plain click
 *    selects one, SHIFT+click adds to the selection (that is what enables 编组
 *    with 2 rows picked); ctrl/meta behave like a plain click. Both toolbar
 *    buttons start disabled (`initialDisabled: {group:true, ungroup:true}`).
 */

import {
  EgChevronDown as ChevronDown,
  EgChevronUp as ChevronUp,
  EgChevronsDown as ChevronsDown,
  EgChevronsUp as ChevronsUp,
  EgDownload as Download,
  EgEye as Eye,
  EgEyeOff as EyeOff,
  EgGripVertical as GripVertical,
  EgGroupObjects as Group,
  EgLayers as Layers,
  EgLock as Lock,
  EgTrash as Trash2,
  EgUngroupObjects as Ungroup,
  EgUnlock as LockOpen,
} from "@/icons/energy-glyph";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactElement } from "react";

import {
  GROUP_EXPORT_FORMAT_LABELS,
  GROUP_EXPORT_FORMATS,
  currentExportingRowId,
  groupExportFormatOf,
  groupHasAnimation,
  runRowExport,
  runSgueExport,
  setGroupExportFormat,
  subscribeRowExport,
  type SgueGroupExportFormat,
} from "@idt/hmi-core/export";

import {
  SGUE_STATUS_LOCKED_DELETE,
  statusDeleted,
  type SgueObject,
  type SgueObjectKind,
  type SguePipeObject,
} from "@idt/hmi-core/model";

import { useStudio } from "./StudioContext";

export interface LayerLibraryProps {
  /**
   * The live page keeps all four libraries mounted and marks the inactive ones
   * with the NATIVE `hidden` attribute (its `.process-library[hidden]` measures
   * `[0,0,0,0]`), so the shell passes that through instead of unmounting us.
   */
  hidden?: boolean;
  /**
   * Pressing 下载透明 PNG / 下载透明 GIF on a row. The panel only routes the
   * request — the encoder lives in the export system (P6, task-8).
   */
  onExportLayer?: (id: string, kind: SgueObjectKind) => void;
}

/* ------------------------------------------------------- derived row labels */

/**
 * 管线类型 → label, verbatim from the live bundle's medium table:
 * `Go = { liquid:{label:`液体铺设`}, gas:{label:`气体`}, steam:{label:`蒸汽平台`},
 *         supply:{label:`供水预设`}, return:{label:`回水预设`}, chilled:{label:`冷媒预设`},
 *         sludge:{label:`污泥预设`}, chemical:{label:`药剂预设`} }`
 */
const PIPE_MEDIA_LABELS: Record<string, string> = {
  liquid: "液体铺设",
  gas: "气体",
  steam: "蒸汽平台",
  supply: "供水预设",
  return: "回水预设",
  chilled: "冷媒预设",
  sludge: "污泥预设",
  chemical: "药剂预设",
};

/** The live layer row uses the wire kinds: device / pipe / effect / group. */
type LayerKind = "device" | "pipe" | "effect" | "group" | "text";

function wireKind(object: SgueObject): LayerKind {
  if (object.kind === "ui") return "device";
  if (object.kind === "animation") return "effect";
  return object.kind;
}

/** A UI layer is a device layer with the `ui` flag; the wire keeps only the id. */
function isUiLayer(object: SgueObject): boolean {
  return object.kind === "ui" || (object.kind === "device" && object.id.startsWith("ui-demo-"));
}

/**
 * Row action templates, measured row type by row type on the live page.
 *
 * The live list does NOT derive its buttons from one predicate. A device/UI row
 * carries EIGHT actions (锁定 + 隐藏 + the six shared ones) and measures 92px
 * tall; an **animation row carries only SIX** — no 锁定 and no 隐藏, and the live
 * page offers them nowhere else for that row either (a right-click sweep found
 * no menu) — and measures 66px. `pipe` and `group` rows are six as well, which is
 * why the old "non-pipe, non-group ⇒ eight" split looked right: no animation row
 * ever went through it in the audit. `text` rows do not exist on the live page,
 * so they keep the eight they have always had here.
 */
export type RowTemplate = "device" | "effect" | "pipe" | "group";

export function rowTemplateOf(object: SgueObject): RowTemplate {
  switch (wireKind(object)) {
    case "pipe":
      return "pipe";
    case "effect":
      return "effect";
    case "group":
      return "group";
    default:
      return "device";
  }
}

function pipeMediumLabel(pipe: SguePipeObject): string {
  const presetId = pipe.style.presetId;
  if (presetId && PIPE_MEDIA_LABELS[presetId]) return PIPE_MEDIA_LABELS[presetId];
  // Natively created pipes only carry the Chinese preset label.
  return pipe.style.preset;
}

/** The live page's badge text — the only place a layer's type is spelled out. */
function badgeLabel(object: SgueObject): string {
  switch (wireKind(object)) {
    case "pipe":
      return "管道";
    case "effect":
      return "动画";
    case "group":
      return "组合";
    case "text":
      // The live renderer returns null for text layers, so it has no label for
      // them; we do render them and spell the type out rather than reuse 组合.
      return "文本";
    default:
      return isUiLayer(object) ? "UI" : "设备";
  }
}

/** `<strong>` text. Pipes and groups are derived; everything else is its name. */
function displayName(object: SgueObject, pipes: readonly SguePipeObject[]): string {
  if (object.kind === "group") return `组合 (${object.children.length} 个图层)`;
  if (object.kind === "pipe") {
    return `${pipeMediumLabel(object)} ${pipes.findIndex((pipe) => pipe.id === object.id) + 1}`;
  }
  if (object.kind === "device" || object.kind === "ui") return object.name || "设备";
  return object.name;
}

function layerKey(object: SgueObject): string {
  return `${wireKind(object)}:${object.id}`;
}

/* ------------------------------------------------------------------ styles */

/**
 * The live page's global `button` rule: #d9eaff on rgba(30,48,73,.88),
 * border rgba(123,175,215,.2), hover #204864e6 / #1ed7ffa6, disabled 42% with
 * NO hover reaction, active nudges down 1px.
 *
 * Display / height / radius / padding are deliberately NOT in here: Tailwind
 * emits one rule per property, so a shared `inline-flex` plus a variant's
 * `inline-grid` (or `rounded-[7px]` plus `rounded-[4px]`) would resolve by class
 * order, not by which one I appended last.
 */
const BUTTON_BASE =
  "cursor-pointer border border-[rgba(123,175,215,0.2)] bg-[rgba(30,48,73,0.88)] text-sgue-fg-btn transition-[background-color,border-color,transform] duration-[200ms] hover:bg-[rgba(32,72,100,0.9)] hover:border-[rgba(30,215,255,0.65)] active:translate-y-px disabled:cursor-not-allowed disabled:opacity-[0.42] disabled:hover:bg-[rgba(30,48,73,0.88)] disabled:hover:border-[rgba(123,175,215,0.2)]";

/** 62×32 measured; the buttons size to their label rather than filling the row. */
const TOOLBAR_BUTTON = `${BUTTON_BASE} inline-flex h-8 min-w-0 items-center justify-center gap-2 rounded-[7px] px-[9px] text-[12px] leading-[normal]`;

/**
 * 23×24 measured on the live row: the icon plate is 24 wide (that is what makes
 * the action pitch 27px = 24 + the 3px gap) but only **23 tall**. The row height
 * is the sum of these boxes, so the 1px matters: with a 24px button every row
 * came out 2–3px too tall (95/68 instead of 92/66).
 */
const ROW_BUTTON = `${BUTTON_BASE} inline-grid h-[23px] w-6 min-w-6 place-items-center rounded-[4px] p-0`;

const DELETE_BUTTON = `${ROW_BUTTON} delete-layer hover:bg-[#4a2029] hover:border-[#ff5d68] hover:text-[#ff8b93]`;

const EYEBROW = "eyebrow mb-3 text-xs font-medium tracking-[0.4px] text-sgue-eyebrow";

/**
 * Row: measured grid `16px 32px minmax(62px,1fr)`, padding `9px 7px`, gap `5px`,
 * min-height 38px, radius 6, bg #122137 / border #243c57, and
 * `:hover, .selected` → bg #123047 / border #1eccea.
 * `leading-[normal]` reproduces the live line boxes (the badge is 17px tall:
 * 11px text at `normal` + 2px padding).
 */
const ROW =
  "layer-row grid min-h-[38px] cursor-pointer grid-cols-[16px_32px_minmax(62px,1fr)] items-center gap-[5px] rounded-[6px] border border-[#243c57] bg-[#122137] px-[7px] py-[9px] leading-[normal] hover:border-[#1eccea] hover:bg-[#123047]";

const ROW_SELECTED = "selected border-[#1eccea] bg-[#123047]";

/** `.layer-actions`: its own grid row from column 2 on, 3px gap, wraps like the live one. */
const ACTIONS = "layer-actions col-span-2 col-start-2 flex flex-wrap gap-[3px]";

/**
 * `.layer-kind` — a 32px track, 11px text, centred, per-type tone.
 * The live badge box measures 18px tall (11px text on a 14px line box + 2px
 * padding); `leading-normal` gave 19 and cost every row 1px.
 */
const KIND_BADGE = "layer-kind rounded-[4px] px-[4px] py-[2px] text-center text-[11px] leading-[14px]";

/**
 * Badge tones verbatim from the live stylesheet: `.layer-kind.pipe` /
 * `.effect` / `.group` are overrides, everything else (i.e. `.device`) keeps the
 * default teal — which is why 设备 and UI badges look identical.
 */
const KIND_TONES: Record<LayerKind, string> = {
  device: "bg-[#17455b] text-[#d7f8ff]",
  pipe: "bg-[#50401c] text-[#fff1c8]",
  effect: "bg-[#195069] text-[#d9f9ff]",
  group: "bg-[#40305f] text-[#e8dcff]",
  text: "bg-[#17455b] text-[#d7f8ff]",
};

interface ActionSpec {
  key: string;
  label: string;
  icon: ReactElement;
  danger?: boolean;
  /** The live `disabled` split: only the download key is gated by `ot`/`it`. */
  disabled?: boolean;
  /** This row is the one exporting — the live swaps the icon for 「···」. */
  busy?: boolean;
  onSelect: () => void;
}

/**
 * The live page gives 锁定/隐藏/下载透明 PNG/置顶/上移/下移/置底/删除图层 to every
 * layer EXCEPT pipes, which get 下载透明 GIF/置顶/上移/下移/置底/删除图层 (no
 * lock, no hide) — measured in `all-libraries.json` and `p11.json`.
 */
function actionsFor(
  object: SgueObject,
  handlers: {
    toggleLocked: () => void;
    toggleHidden: () => void;
    export: () => void;
    reorder: (where: "top" | "up" | "down" | "bottom") => void;
    remove: () => void;
    /** The live `nr(group)` decides which of the two download titles is used. */
    groupAnimated?: boolean;
    /** This row is exporting — the live `ot === row.id`. */
    busy?: boolean;
    /** ANY row is exporting — the live `disabled: ot !== null || it !== null`. */
    exportDisabled?: boolean;
  },
): ActionSpec[] {
  const actions: ActionSpec[] = [];
  const template = rowTemplateOf(object);

  // Measured: only the device template gets 锁定 + 隐藏. pipe, group AND the
  // animation row (effect) are six-action rows.
  if (template === "device") {
    actions.push({
      key: "lock",
      label: object.locked ? "解锁" : "锁定",
      icon: object.locked ? <Lock size={15} /> : <LockOpen size={15} />,
      onSelect: handlers.toggleLocked,
    });
    actions.push({
      key: "hide",
      label: object.hidden ? "显示" : "隐藏",
      icon: object.hidden ? <EyeOff size={15} /> : <Eye size={15} />,
      onSelect: handlers.toggleHidden,
    });
  }

  actions.push({
    key: "export",
    /*
     * The live title is a three-way ternary (row JSX, verbatim):
     *   device → ar(device) ? 「按所选格式下载设备」 : 「下载透明 PNG」
     *   group  → nr(group)  ? 「按所选格式下载整个组」 : 「下载编组 PNG 静态图片」
     *   else   → 「下载透明 GIF」
     * `nr(group)` is the same predicate that gates the format picker, so the two
     * always agree: a 静态 group keeps the clone's original PNG-only title.
     */
    label:
      template === "group"
        ? handlers.groupAnimated
          ? "按所选格式下载整个组"
          : "下载编组 PNG 静态图片"
        : template === "device"
          ? "下载透明 PNG"
          : "下载透明 GIF",
    icon: <Download size={16} />,
    busy: handlers.busy,
    disabled: handlers.exportDisabled,
    onSelect: handlers.export,
  });
  actions.push({
    key: "top",
    label: "置顶",
    icon: <ChevronsUp size={16} />,
    onSelect: () => handlers.reorder("top"),
  });
  actions.push({
    key: "up",
    label: "上移",
    icon: <ChevronUp size={16} />,
    onSelect: () => handlers.reorder("up"),
  });
  actions.push({
    key: "down",
    label: "下移",
    icon: <ChevronDown size={16} />,
    onSelect: () => handlers.reorder("down"),
  });
  actions.push({
    key: "bottom",
    label: "置底",
    icon: <ChevronsDown size={16} />,
    onSelect: () => handlers.reorder("bottom"),
  });
  actions.push({
    key: "delete",
    label: "删除图层",
    icon: <Trash2 size={16} />,
    danger: true,
    onSelect: handlers.remove,
  });

  return actions;
}

/* --------------------------------------------------------------- component */

export function LayerLibrary({ hidden, onExportLayer }: LayerLibraryProps) {
  const { store, setStatusMessage } = useStudio();
  const { project, selection } = store;
  const { select, toggleSelect, updateObject, removeObjects, reorder, setPrimary } = store;
  const { group: groupSelection, ungroup: ungroupSelection } = store;

  const didAutoSelect = useRef(false);

  /**
   * The live page opens with its first pipe selected — the LAST row of this list
   * (管道液体铺设 1 = `objects[0]` = `pipes[0]`), which is what the canvas already
   * assumes (`StudioContext.DEFAULT_SELECTION = {kind:'pipe', id:0}`, and
   * `scene.json` marks that pipe `selected: true`). The store arrives populated
   * synchronously, so one post-mount run is enough; running it once only means
   * clearing the selection later does not resurrect it.
   */
  useEffect(() => {
    if (didAutoSelect.current) return;
    didAutoSelect.current = true;
    if (selection.length > 0) return;
    const firstPipe = project.objects.find((object) => object.kind === "pipe");
    if (firstPipe) select([firstPipe.id]);
  }, [project.objects, selection, select]);

  /**
   * Drag-reorder. The list is REVERSED (top of the list = top of the stack), so
   * the drop target is identified by ID and spliced in the STORE's own order —
   * splicing by the on-screen index would invert every drop.
   *
   * Insertion semantics = the live page's: dropping ON a row puts the dragged
   * row ABOVE that row (i.e. at the target's own slot, pushing the target one
   * step down), for either drag direction. Measured two-sided (`dragTo` row 1 →
   * row 4: the live page lands the row at list index 2, before the target).
   *
   * In the STORE's bottom-first order "before the target on screen" is "right
   * AFTER the target in the array", and that slot has to be read from the
   * POST-removal array: when the source sat below the target (from > to) the
   * target keeps its index, so the insertion point is `to + 1`; when the source
   * sat above it (from < to) the target shifted up by one, so the insertion
   * point is `to` (its pre-removal index). Splicing at a fixed `to` — the
   * previous behaviour — inserted AFTER the target for from < to and BEFORE it
   * otherwise, which is exactly the one-position discrepancy L510 measured.
   */
  const [dragId, setDragId] = useState<string | null>(null);
  const moveRow = useCallback(
    (sourceId: string, targetId: string) => {
      store.commit((p) => {
        const objects = [...p.objects];
        const from = objects.findIndex((o) => o.id === sourceId);
        const to = objects.findIndex((o) => o.id === targetId);
        if (from < 0 || to < 0 || from === to) return p;
        /* from >= 0 已判，splice 必返回 1 个元素 */
        const [moved] = objects.splice(from, 1);
        objects.splice(to > from ? to : to + 1, 0, moved!);
        return { ...p, objects };
      });
    },
    [store],
  );

  /**
   * Bottom-first in the store, top-first in the list ("上方优先显示").
   *
   * A group FOLDS its members: measured on the live page, grouping 3 rows turns
   * 15 rows into 13 (the 3 members disappear, the group row stands in for them),
   * and the group row carries NO disclosure control — it is folded for good, not
   * expandable. Ungrouping brings the members back in their original z order.
   */
  const rows = useMemo(() => {
    const foldedIds = new Set<string>();
    project.objects.forEach((object) => {
      if (object.kind === "group") object.children.forEach((id) => foldedIds.add(id));
    });
    return [...project.objects].reverse().filter((object) => !foldedIds.has(object.id));
  }, [project.objects]);

  /** The live page numbers a pipe by its index in the pipes array. */
  const pipes = useMemo(
    () => project.objects.filter((object): object is SguePipeObject => object.kind === "pipe"),
    [project.objects],
  );

  const selectedCount = useMemo(
    () => project.objects.filter((object) => selection.includes(object.id)).length,
    [project.objects, selection],
  );

  /** 解组 must only ever receive a real group — `ungroup` deletes the object. */
  const selectedGroups = useMemo(
    () => project.objects.filter((object) => object.kind === "group" && selection.includes(object.id)),
    [project.objects, selection],
  );

  const canGroup = selectedCount >= 2;
  const canUngroup = selectedGroups.length > 0;

  const handleGroup = useCallback(() => {
    if (!canGroup) return;
    // Select the fresh group: the live page leaves 解组 usable straight after
    // grouping (acceptance caught that ours left it disabled, i.e. irreversible).
    const id = groupSelection(selection);
    if (id) select([id]);
  }, [canGroup, groupSelection, selection, select]);

  const handleUngroup = useCallback(() => {
    if (selectedGroups.length === 0) return;
    selectedGroups.forEach((group) => ungroupSelection(group.id));
    // The group objects no longer exist; keeping their ids selected would leave
    // `store.selection` pointing at nothing (and 编组 would keep counting them).
    select([]);
  }, [selectedGroups, ungroupSelection, select]);

  /**
   * Layer-row click — the ONE gesture that moves the 「主选」 (@464894 `Jn`).
   *
   * The live page points its per-kind primary at the clicked row on EVERY path,
   * shift included (`N(...)` → … → `F(e.id)` / `I(e.id)` / `L(e.id)`), and clears
   * all four for a 编组 row (the `kind === 'group'` guard runs `F(null),I(''),L(null)`
   * before the per-kind branch): a group has no single-object panel, so it must
   * fall back to the placeholder. A canvas shift-click does the exact opposite
   * (@453503 `wn` clears the primaries) and is deliberately NOT mirrored here —
   * that asymmetry IS the A-state fix, see review §6.0/§6.8.
   */
  const handleRowClick = useCallback(
    (object: SgueObject, additive: boolean) => {
      if (additive) toggleSelect(object.id);
      else select([object.id]);
      setPrimary(object.kind === "group" ? null : object.id);
    },
    [select, setPrimary, toggleSelect],
  );

  /**
   * 下载 — the live `sr(row)`.
   *
   * Routing only: the encoder lives in the export system (P6, task-8). The row is
   * marked busy here and unmarked by the encoder's own `finally` (`endRowExport`),
   * which is the live's `st(Z(e))` … `st(null)` pair; `runRowExport` also inserts
   * the live's one-macrotask grace so 「下载中…」 paints before the encoder runs.
   */
  const handleExport = useCallback(
    (object: SgueObject) => {
      /*
       * Animation rows cannot travel through `onExportLayer`: that bridge belongs
       * to the shell and resolves every non-pipe / non-group kind to `device-png`
       * (`StudioShell.tsx:88`), a key `ENABLED_BY_KIND.animation` does not carry —
       * the export system answers `{ok:false, reason:"disabled"}` with no file and
       * no message, which is exactly what the audit saw (25s, no download). The
       * animation row therefore calls the encoder's own animation key here, the
       * same one the panel's 下载透明 GIF button uses. `report` is the channel the
       * shell's exporter writes to (`onStatus={setStatusMessage}`), so the status
       * line still lights up; the busy flag stays `runRowExport`'s job, and the
       * encoder releases it through its own `finally` (`endRowExport`).
       */
      if (rowTemplateOf(object) === "effect") {
        runRowExport(object.id, () => {
          void runSgueExport("anim-gif", {
            project,
            selected: [object],
            report: setStatusMessage,
          });
        });
        return;
      }
      if (!onExportLayer) return;
      runRowExport(object.id, () => onExportLayer(object.id, object.kind));
    },
    [onExportLayer, project, setStatusMessage],
  );

  /** The row currently exporting — the live `ot`, which drives 「下载中…」. */
  const exportingId = useSyncExternalStore(subscribeRowExport, currentExportingRowId, () => null);

  /**
   * 编组导出格式 — the live `dt[group.id] ?? 'gif'`.
   *
   * The pick travels to the encoder through the export module
   * (`setGroupExportFormat`) because the `onExportLayer(id, kind)` bridge belongs
   * to another write scope this round; this local mirror exists only so the
   * `<select>` re-renders (and survives a remount of the panel).
   */
  const [groupFormats, setGroupFormats] = useState<Record<string, SgueGroupExportFormat>>({});
  const pickGroupFormat = useCallback((id: string, format: SgueGroupExportFormat) => {
    setGroupExportFormat(id, format);
    setGroupFormats((current) => ({ ...current, [id]: format }));
  }, []);

  return (
    <div className="layer-library px-[13px] py-4" hidden={hidden}>
      <section>
          <p className={`${EYEBROW} layer-heading block`}>
            <span className="inline-flex items-center gap-[7px]">
              {/* INFERRED: the span measures 16px icon + 7px gap + label. */}
              <Layers size={18} />
              图层排列
            </span>
            <small className="mt-[7px] block text-[11px] font-medium text-[#718aa0]">上方优先显示</small>
          </p>

          <div className="layer-toolbar mb-[7px] grid grid-cols-[auto_auto] justify-start gap-[5px]">
            <button
              type="button"
              className={TOOLBAR_BUTTON}
              title="Ctrl+G"
              disabled={!canGroup}
              onClick={handleGroup}
            >
              <Group size={16} />
              编组
            </button>
            <button
              type="button"
              className={TOOLBAR_BUTTON}
              title="Ctrl+Shift+G"
              disabled={!canUngroup}
              onClick={handleUngroup}
            >
              <Ungroup size={16} />
              解组
            </button>
          </div>

          <div className="layer-list grid gap-[5px] pr-[3px]">
            {rows.map((object) => {
              const kind = wireKind(object);
              const isSelected = selection.includes(object.id);
              const name = displayName(object, pipes);
              const isExporting = exportingId === object.id;
              /*
               * The live row shows its format picker only for a group with an
               * animated member (`e.kind === 'group' && nr(e) && …`); a 静态 group
               * row must stay a six-action row, exactly like before this fix.
               */
              const groupAnimated =
                object.kind === "group" && groupHasAnimation(object, project);
              const actions = actionsFor(object, {
                toggleLocked: () => updateObject(object.id, { locked: !object.locked }),
                toggleHidden: () => updateObject(object.id, { hidden: !object.hidden }),
                export: () => handleExport(object),
                groupAnimated,
                busy: isExporting,
                exportDisabled: exportingId !== null,
                reorder: (where) => reorder(object.id, where),
                remove: () => {
                  // Measured on the live page: a locked layer refuses to be
                  // deleted AND the status bar says why.
                  if (object.locked) {
                    setStatusMessage(SGUE_STATUS_LOCKED_DELETE);
                    return;
                  }
                  removeObjects([object.id]);
                  // The live page's delete path drops every primary with the
                  // object (@467838 `N([]),F(null),I(''),L(null),R(null)`), so a
                  // deleted row can never keep feeding the inspector.
                  setPrimary(null);
                  setStatusMessage(statusDeleted(1));
                },
              });

              return (
                <div
                  key={object.id}
                  data-layer-key={layerKey(object)}
                  className={
                    dragId === object.id ? `${ROW} ${ROW_SELECTED} dragging` : isSelected ? `${ROW} ${ROW_SELECTED}` : ROW
                  }
                  onClick={(event) => handleRowClick(object, event.shiftKey)}
                  draggable
                  onDragStart={() => setDragId(object.id)}
                  onDragEnd={() => setDragId(null)}
                  onDragOver={(event) => {
                    if (!dragId || dragId === object.id) return;
                    event.preventDefault();
                    event.dataTransfer.dropEffect = "move";
                  }}
                  onDrop={(event) => {
                    if (!dragId || dragId === object.id) return;
                    event.preventDefault();
                    moveRow(dragId, object.id);
                    setDragId(null);
                  }}
                >
                  {/* The live bundle wires dragstart/dragover/drop on the row and a
                      `dragging` class — reproduced here. A synthetic DragEvent can
                      never reorder (the browser requires a real drag gesture), which
                      is why this stayed a TODO until a real-mouse pass confirmed it. */}
                  <GripVertical size={18} className="layer-grip cursor-grab text-[#7890a8]" aria-hidden />

                  <span className={`${KIND_BADGE} ${kind} ${KIND_TONES[kind]}`}>{badgeLabel(object)}</span>

                  <strong title={name} className="truncate text-[12px] font-semibold text-[#dceaf5]">
                    {name}
                  </strong>

                  {/*
                    编组导出格式 — the live `<select class="group-export-format">`,
                    verbatim in shape: no `id`, no `name`, `aria-label="编组导出格式"`,
                    option order png/gif/frames with the three Chinese labels, and
                    `value = dt[group.id] ?? 'gif'`. It sits BETWEEN the name and
                    `.layer-actions`, spanning all three columns
                    (`.group-export-format{grid-column:1/-1;width:100%;min-width:0;
                    margin:6px 0;font-size:12px}` in the vendor sheet), which is the
                    ONLY reason the live group row measures 123px against 66px here.
                    The 40px box / 1px rgba(123,175,215,.28) / rgba(19,31,50,.92) /
                    #e8f8ff / `padding:0 36px 0 12px` are the recon's computed values.
                    Click/pointerdown stop propagation so picking a format never
                    also selects the row (the live does the same).
                  */}
                  {groupAnimated ? (
                    <select
                      className="group-export-format col-span-full my-[6px] h-10 w-full min-w-0 border border-[rgba(123,175,215,0.28)] bg-[rgba(19,31,50,0.92)] pl-3 pr-9 text-[12px] text-[#e8f8ff] disabled:cursor-not-allowed disabled:opacity-[0.42]"
                      aria-label="编组导出格式"
                      disabled={exportingId !== null}
                      value={groupFormats[object.id] ?? groupExportFormatOf(object.id)}
                      onPointerDown={(event) => event.stopPropagation()}
                      onClick={(event) => event.stopPropagation()}
                      onChange={(event) =>
                        pickGroupFormat(object.id, event.target.value as SgueGroupExportFormat)
                      }
                    >
                      {GROUP_EXPORT_FORMATS.map((format) => (
                        <option key={format} value={format}>
                          {GROUP_EXPORT_FORMAT_LABELS[format]}
                        </option>
                      ))}
                    </select>
                  ) : null}

                  {/*
                    下载中… — the live `ot === row.id` node:
                      <span class="layer-download-status" role="status" aria-live="polite">
                        <span class="layer-download-spinner"/>下载中…
                      </span>
                    Real elements, no pseudo-elements. `.layer-download-status` sits
                    on its own grid row over columns 2–3 (vendor sheet:
                    `grid-column:2/-1;display:flex;gap:6px;padding:5px 0;font-size:12px;
                    color:#63e3ff`), i.e. BELOW the picker and ABOVE `.layer-actions`
                    — that is the live box [102,806,191,26].
                  */}
                  {isExporting ? (
                    <span
                      className="layer-download-status col-span-2 col-start-2 flex items-center gap-[6px] py-[5px] text-[12px] text-[#63e3ff]"
                      role="status"
                      aria-live="polite"
                    >
                      {/* V-6（task-97）：原站这一格是裸 `<span class="layer-download-spinner"/>`，
                          旋转由 vendor 规则 `.layer-download-spinner{…;animation:.8s linear infinite
                          layer-download-spin}` 提供。此前克隆自带 Tailwind `animate-spin`
                          （= 1s linear infinite 的自家 keyframes），与原站 0.8s 的时长和动画名都不同
                          —— 已删除该工具类，动画只等 `globals.css` 的 vendor 规则与
                          `@keyframes layer-download-spin{100%{transform:rotate(360deg)}}`
                          （归 task-98；本件按纪律不改 globals.css）。几何工具类与原站声明逐值相同
                          （12px 环 / 2px 边 / #63e3ff40 + 顶边 #63e3ff），故不冲突、暂留。 */}
                      <span className="layer-download-spinner h-3 w-3 shrink-0 rounded-full border-2 border-[#63e3ff40] border-t-[#63e3ff]" />
                      下载中…
                    </span>
                  ) : null}

                  <div className={ACTIONS}>
                    {actions.map((action) => (
                      <button
                        key={action.key}
                        type="button"
                        title={action.label}
                        disabled={action.disabled}
                        className={action.danger ? DELETE_BUTTON : ROW_BUTTON}
                        onClick={(event) => {
                          // Never let an action double as "select this row".
                          event.stopPropagation();
                          action.onSelect();
                        }}
                      >
                        {/*
                          The live download key REPLACES its icon while its own row
                          exports (`<span class="layer-exporting">···</span>`), it
                          does not add a second glyph.
                        */}
                        {action.busy ? (
                          <span className="layer-exporting min-w-[14px] font-bold text-[#65e7ff]">
                            ···
                          </span>
                        ) : (
                          action.icon
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
    </div>
  );
}
