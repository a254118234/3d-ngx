"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  SGUE_EFFECT_DEFAULTS,
  SGUE_EFFECT_UNIT_SHAPE,
  findAnimationDef,
} from "@idt/hmi-core/animations";
import type { SgueCategoryTab } from "@idt/hmi-core/assets";
import { SGUE_STATUS_DEFAULT, type SgueObject, type SguePoint } from "@idt/hmi-core/model";
import { nextEffectId } from "@idt/hmi-core/project-json";
import { useSgueStore, type SgueStore } from "@idt/hmi-core/store";

export type SgueTool = "select" | "pipe" | "animate" | "text";
/**
 * Left-rail modules. `platform` is the guard-server read-only browser
 * (场站 / 设备 / 指标位号) added on 2026-12-03; the first four mirror the
 * original studio's rail exactly and must keep their order.
 */
export type SgueModule = "ui" | "process" | "layers" | "project" | "platform";

export type SgueSelection =
  | { kind: "pipe"; id: number }
  | { kind: "device"; id: string }
  | { kind: "none" };

export interface SgueSelectionInfo {
  /** Big title inside the inspector's selection card. */
  title: string;
  /** Small line under it. */
  subtitle: string;
  /** Category chip next to the inspector heading. */
  tag: string;
}

/**
 * 「完成液体绘制」提交机制 — the live page's TWO-STEP liquid draw.
 *
 * Measured on the live site (§3.1 of 修复批2-侦察发现-20261003.md): picking
 * 液体绘制 adds a SEPARATE key 「完成液体绘制」 to the 动画组件 grid (it does not
 * rename the tile) and that key starts `disabled`. A canvas CLICK and a canvas DRAG
 * each REGISTER one node — the 动画 count stays 0 meanwhile — and what is registered
 * is the gesture's point, not its rectangle: the region is the bounding box of ALL
 * nodes so far (`liquidRegionOfStarts`; task-65 measured 3×2, task-77 an 8-node union
 * 1020×500). Pressing the key — or Enter / 画布右键 / 点击起点, which are equivalent —
 * THEN creates the object, selects it, writes 液体区域已创建，可继续拖动每个控制点 to the
 * status bar and drops the tool back to 选择 (commit key gone). A region thinner than
 * `LIQUID_REGION_MIN_SIZE` on either side reports 请绘制有宽度和高度的液体区域 instead.
 * Backspace 撤回一步 without leaving; Esc 取消 and leaves. Leaving 绘制模式 by picking
 * another TOOL keeps the nodes (task-75 ㉑); picking another animation TYPE clears them
 * (task-77 ㉒) — two opposite paths, both live-measured.
 *
 * The key renders in `ProcessLibrary` (left rail) while the region is drawn on
 * `CanvasScene`; those two are not in a parent/child relation, so the pending
 * region lives HERE — this context is their only shared writer.
 */
export const LIQUID_DRAW_EFFECT = "液体绘制";
/**
 * Catalogue KEY of the same type — the string the OBJECT stores (`object.type`) and the
 * string the render layer branches on (`AnimationLayer` `p.key === "liquidDraw"`,
 * `SGUE_ANIMATIONS[185]`). 批59 顶点手柄按它判类型；⛔ 不要用上面的**显示名**
 * `LIQUID_DRAW_EFFECT` 去比 `object.type`：对象里存的是 key，不是 name。
 */
export const LIQUID_DRAW_KEY = "liquidDraw";
export const LIQUID_COMMIT_LABEL = "完成液体绘制";
export const LIQUID_REGION_NOTICE = "液体区域已创建，可继续拖动每个控制点";
export const LIQUID_REGION_INVALID_NOTICE = "请绘制有宽度和高度的液体区域";
/**
 * How many 液体绘制 nodes the commit key needs before it lights up.
 *
 * One node per canvas gesture: a click and a drag both count (task-73 B, live).
 * The live gate is a PURE COUNT (measured 12/12 on the live site): after gesture #1
 * and #2 「完成液体绘制」 is still `disabled` — the 动画 count stays 0 either way —
 * and gesture #3 enables it whatever the shape, position or repetition, with NO upper
 * limit (7 and 8 nodes both stayed enabled; task-77 ⑥). Geometry is
 * only checked when the key is PRESSED, so the two gates are independent and the
 * count alone never creates an object. The live verdict for three IDENTICAL
 * rectangles is still undetermined (a 1px-offset refutation kills rectangle
 * de-duplication), so it is deliberately NOT modelled here — see 修复批3d R6.
 */
export const LIQUID_COMMIT_MIN_DRAWS = 3;
/**
 * Smallest 液体绘制 region accepted, **per side** (source: `task-67` live
 * measurement — 2 runs × 10 groups, cell-by-cell identical).
 *
 * The live geometry gate is `宽 ≥ 4 且 高 ≥ 4` (equivalently `w > 3 && h > 3`) and
 * is NOT an area test: `2×20` and `20×2` both measure 40 yet are BOTH refused, so
 * the two sides are validated independently. Refused `0×0`…`3×3` ⇒ no object,
 * 请绘制有宽度和高度的液体区域, node count not cleared, commit key stays enabled;
 * `4×4` and up ⇒ commits, key disappears.
 */
export const LIQUID_REGION_MIN_SIZE = 4;

/** A rectangle dragged on the canvas, in device pixels. */
export interface SgueRegion {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * 液体绘制 的提交区域 = 三次拖拽**起笔点**的包围盒（画布坐标，无 padding）。
 *
 * Measured on the live site (2026-10-03, three start-point triples × two passes,
 * 侦察 legs' verdict — see 修复批5-液体区域起笔点包围盒-20261003.md):
 *   (200,300) (620,300) (300,560) ⇒ [200,300,420,260]
 *   (700,320) (1120,320) (800,580) ⇒ [700,320,420,260]
 *   (240,620) (660,620) (340,760) ⇒ [240,620,420,140]
 * The third point's y is what makes that last height 140 instead of 260, so the
 * region is NOT "the last drag's rectangle" — under that (old) rule a drag
 * (200,300)→(520,420) gave rect [191.556,293.084,336.888,133.833], padding and
 * all. The live page's render-time 外扩 (左 −8 / 上 −24 / 右 +8 / 下 +8, measured
 * as `g.effect-object`'s getBBox) is a RENDER-layer effect and is deliberately
 * not modelled here (L2 待办).
 */
export function liquidRegionOfStarts(starts: readonly SguePoint[]): SgueRegion | null {
  const first = starts[0];
  if (!first) return null;
  let minX = first.x;
  let maxX = first.x;
  let minY = first.y;
  let maxY = first.y;
  for (const point of starts) {
    if (point.x < minX) minX = point.x;
    if (point.x > maxX) maxX = point.x;
    if (point.y < minY) minY = point.y;
    if (point.y > maxY) maxY = point.y;
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/**
 * The SAME nodes, expressed in the region's local 0..1 square — the polygon the live
 * page keeps in `shapePoints` (批59 P1 / P1').
 *
 * Measured on the live site: `xn()` stores the bounding box as the object's box AND
 * `shapePoints: points.map((p) => ({ x: (p.x - minX) / w, y: (p.y - minY) / h }))` for
 * the drawn nodes, i.e. 外框＝包围盒 与 形状＝多边形 **并存** — the box is not replaced.
 * Start order, duplicates and out-of-range values are all kept verbatim (the live page
 * neither reorders nor de-duplicates nor clamps). `null` means "not a polygon yet"
 * and is what keeps the node-count gate and the geometry gate independent.
 */
export function liquidShapePointsOfStarts(
  starts: readonly SguePoint[],
  region: SgueRegion,
): SguePoint[] | null {
  if (starts.length < LIQUID_COMMIT_MIN_DRAWS) return null;
  if (region.width <= 0 || region.height <= 0) return null;
  return starts.map((point) => ({
    x: (point.x - region.x) / region.width,
    y: (point.y - region.y) / region.height,
  }));
}

/**
 * The animation object a drawn region becomes — shared by BOTH creation paths:
 * 粒子效果 and the rest create on release, 液体绘制 creates on commit.
 *
 * It lives in this module because the commit action above needs it and
 * `CanvasScene` already imports from here; the other direction would make the
 * two modules cyclic.
 */
export function createAnimationObject(
  effect: string,
  region: SgueRegion,
  shapePoints?: readonly SguePoint[],
): SgueObject {
  /*
   * `effect` is the library's DISPLAY name (「液面波动」), while the wire's
   * `effects[].kind` must be the catalogue KEY (`liquid`) — the live loader
   * dereferences that string without a check, so a label there breaks the whole
   * import. Everything the object does not carry is filled the way the live
   * page fills it: per-type values from the catalogue and the shared effect
   * defaults (review/VERIFY-动画对象wire兼容.md).
   */
  const def = findAnimationDef(effect);
  return {
    id: nextEffectId(),
    kind: "animation",
    name: effect,
    ...region,
    rotation: SGUE_EFFECT_DEFAULTS.rotation,
    opacity: SGUE_EFFECT_DEFAULTS.opacity,
    locked: false,
    hidden: false,
    type: def?.key ?? effect,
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
    /* 液体绘制 passes the drawn polygon; every other type and every legacy call site
     * keeps the unit shape byte-for-byte (批59: the default branch is unchanged). */
    shapePoints: shapePoints ? shapePoints.map((pt) => ({ x: pt.x, y: pt.y })) : [...SGUE_EFFECT_UNIT_SHAPE],
    removeTranslucentBackground: SGUE_EFFECT_DEFAULTS.removeTranslucentBackground,
  } as SgueObject;
}

interface StudioContextValue {
  /**
   * P0 foundation: the project (ordered object list = layer order), the current
   * selection and the undo/redo stack. Every panel reads and writes this.
   */
  store: SgueStore;
  tool: SgueTool;
  setTool: (tool: SgueTool) => void;

  /**
   * The animation type picked in 工艺库. It lives in the shared context rather
   * than inside the panel because the CANVAS needs it too: 绘制动画 creates the
   * effect object from the dragged region (clicking a library button only arms
   * the tool — the live page's 动画 count stays 0 until a region is drawn).
   */
  effect: string;
  setEffect: (effect: string) => void;

  activeModule: SgueModule;
  setActiveModule: (module: SgueModule) => void;

  selection: SgueSelection;
  setSelection: (selection: SgueSelection) => void;
  /** Human-readable description of the current selection, for the inspector. */
  selectionInfo: SgueSelectionInfo;

  libraryOpen: boolean;
  setLibraryOpen: (open: boolean) => void;

  inspectorOpen: boolean;
  setInspectorOpen: (open: boolean) => void;

  /** The 8-key full-scene export block — toggled by the topbar 导出 button. */
  exportExpanded: boolean;
  setExportExpanded: (open: boolean) => void;

  /** Status-bar left text — the app's only user-feedback channel. */
  statusMessage: string;
  setStatusMessage: (message: string) => void;

  zoom: number;
  setZoom: (zoom: number) => void;

  /** Asset src currently used as the canvas backdrop. */
  backdrop: string | null;
  setBackdrop: (src: string | null) => void;

  /**
   * 收藏 is a list of asset NAMES, not ids — that is what the live page stores
   * (`hmi-ui-favorites = ["主按钮","暗按钮"]`). We used ids, so a project carried
   * between the two builds lost every star.
   */
  favourites: string[];
  toggleFavourite: (name: string) => void;

  query: string;
  setQuery: (query: string) => void;

  category: SgueCategoryTab;
  setCategory: (category: SgueCategoryTab) => void;

  /** True while 液体绘制 is the armed animation type — its commit key's only gate. */
  liquidArmed: boolean;
  /**
   * The nodes registered so far, in order — CanvasScene needs the FIRST one to
   * recognise the live page's 点击起点 = 完成 gesture (task-73 B). `readonly`, because
   * only `armLiquidRegion`/`undoLiquidNode`/`resetLiquidRegion` may change the list.
   */
  liquidStarts: readonly SguePoint[];
  /**
   * The pending liquid region = the bounding box of the 起笔点 registered so far
   * (`liquidRegionOfStarts`), or `null` while nothing has been drawn — `null` ⇒
   * the commit key is disabled.
   */
  pendingLiquidRegion: SgueRegion | null;
  /** Drags registered in the CURRENT 液体绘制 session — 0..n, see the gate below. */
  liquidDrawCount: number;
  /**
   * Path points placed in the CURRENT 绘制管线 draft. That counter lives in the canvas
   * (`PipelineDrawing`'s draft state), so the canvas reports it here: the 工艺 library's
   * 绘制 hint renders `drawingHint(draftPointCount)` and follows it point by point.
   */
  draftPointCount: number;
  /** The canvas reports its live 管线 draft length (0 ⇒ no draft, or another tool). */
  setDraftPointCount: (count: number) => void;
  /**
   * What 「完成液体绘制」 renders as `disabled={!canCommitLiquid}`: a region exists
   * AND the 3-node count gate is met. Derived, never stored — both inputs are
   * state, so the key cannot disagree with them.
   */
  canCommitLiquid: boolean;
  /**
   * A canvas gesture landed: REGISTER its point — every point is kept, there is NO
   * cap (the live page committed an 8-node union: 宽度=1020／高度=500) — and count it.
   * No object and no per-gesture region is stored: the region is the bounding box of
   * ALL registered points (see `liquidRegionOfStarts`).
   */
  armLiquidRegion: (start: SguePoint) => void;
  /** Backspace — drop the LAST node, stay in 绘制模式. */
  undoLiquidNode: () => void;
  /** 「完成液体绘制」 — create, select, report, then leave 绘制模式. */
  commitLiquidRegion: () => void;
  /**
   * Discards a session that was never committed. Called when ANOTHER animation type is
   * picked (`ProcessLibrary.handleEffect`) — the live page clears pending there (task-77
   * ㉒ X1/X2/X4), which is NOT the same thing as merely leaving 绘制模式 (that keeps it,
   * task-75 ㉑) and NOT what Esc does either (Esc also leaves the mode).
   */
  resetLiquidRegion: () => void;

  /** Object counts rendered by the status bar on the right. */
  counts: { devices: number; ui: number; pipes: number; animations: number; texts: number };
  canvasSize: { width: number; height: number };
}

const StudioContext = createContext<StudioContextValue | null>(null);

const DEFAULT_SELECTION: SgueSelection = { kind: "pipe", id: 0 };

const EMPTY_BOOT_PROJECT = {
  version: 1,
  canvas: { width: 1920, height: 1080, presetId: "1920x1080" },
  objects: [],
} as const;

export function StudioProvider({
  children,
  startEmpty = false,
}: {
  children: ReactNode;
  startEmpty?: boolean;
}) {
  const store = useSgueStore(
    startEmpty
      ? {
          version: EMPTY_BOOT_PROJECT.version,
          canvas: { ...EMPTY_BOOT_PROJECT.canvas },
          objects: [],
        }
      : undefined,
  );
  const [tool, setTool] = useState<SgueTool>("select");
  /** `we='liquid'` — 液面波动 is the type the live page opens with. */
  const [effect, setEffect] = useState<string>("液面波动");
  const [activeModule, setActiveModule] = useState<SgueModule>("ui");
  const [selection, setSelection] = useState<SgueSelection>(DEFAULT_SELECTION);
  const [libraryOpen, setLibraryOpen] = useState(true);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [exportExpanded, setExportExpanded] = useState(false);
  /**
   * The status bar's LEFT half is the app's only user-feedback channel on the
   * live page — it changes on every action (`已添加 文本`, `图层包含锁定对象，
   * 请先解锁`, `已删除 N 个所选对象`, …). Ours was a hard-coded string, so those
   * messages never appeared (flagged by the acceptance pass).
   */
  const [statusMessage, setStatusMessage] = useState(SGUE_STATUS_DEFAULT);
  const [zoom, setZoom] = useState(100);
  const [backdrop, setBackdrop] = useState<string | null>(null);
  /**
   * 收藏 is persisted under `hmi-ui-favorites` (names, not ids).
   *
   * Initial state MUST equal the server render ([]) — the live page is a
   * client-only Vite SPA, but we server-render, and starting from localStorage
   * in a lazy initializer produced a hydration ATTRIBUTE mismatch: React 19 does
   * not patch host element attributes during hydration, so a stored star stayed
   * unlit forever (its props never changed again, so no later commit fixed it).
   * Reading storage after mount makes the change a real prop change, which React
   * commits. Cost: one frame with unlit stars; the live page has no such frame
   * because it never hydrates.
   */
  const [favourites, setFavourites] = useState<string[]>([]);
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("hmi-ui-favorites");
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) setFavourites(parsed as string[]);
    } catch {
      /* private browsing — start with an empty list */
    }
  }, []);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<SgueCategoryTab>("按钮");

  /**
   * The 起笔点 (= node) of every 液体绘制 gesture registered so far — a canvas CLICK
   * and a canvas DRAG each add exactly one (task-73 Phase B). `tool`/`effect` decide
   * whether the commit key is on screen at all; the bounding box of these points
   * decides whether it is ENABLED.
   *
   * ⛔ NO cap: the live page keeps the whole list, and leaving 绘制模式 does NOT clear
   * it (task-73 Q1/Q3 — measured on the live site, 3 questions × 2 passes), so coming
   * back and drawing more UNIONS the old points in (Q2: six starts ⇒ [200,300,920,280]).
   * The `task-74` "clear on leave" fix was the opposite of the live behaviour and is
   * reverted here; only Esc (取消) and `resetLiquidRegion` clear the session.
   */
  const [liquidStarts, setLiquidStarts] = useState<SguePoint[]>([]);
  /**
   * Nodes of the 液体绘制 session, i.e. `liquidStarts.length` — kept as a counter
   * because it is what the commit key's gate reads (LIQUID_COMMIT_MIN_DRAWS) and
   * Backspace has to walk it back down. Only `armLiquidRegion` — which CanvasScene
   * reaches for the liquid type exclusively — can raise it, so every other animation
   * type keeps creating on gesture #1 and never counts.
   */
  const [liquidDrawCount, setLiquidDrawCount] = useState(0);
  /* Reported by the canvas (see the interface doc above): the 管线 draft length. */
  const [draftPointCount, setDraftPointCount] = useState(0);
  const liquidArmed = tool === "animate" && effect === LIQUID_DRAW_EFFECT;
  /* Derived from the points, not stored: one object identity per point set, so the
   * context value below does not churn on unrelated renders. */
  const pendingLiquidRegion = useMemo(() => liquidRegionOfStarts(liquidStarts), [liquidStarts]);
  const canCommitLiquid =
    pendingLiquidRegion !== null && liquidDrawCount >= LIQUID_COMMIT_MIN_DRAWS;
  const armLiquidRegion = useCallback((start: SguePoint) => {
    setLiquidStarts((prev) => [...prev, start]);
    setLiquidDrawCount((n) => n + 1);
  }, []);

  /** Backspace: drop the LAST node and stay in 绘制模式 (the key may go back to disabled). */
  const undoLiquidNode = useCallback(() => {
    setLiquidStarts((prev) => prev.slice(0, -1));
    setLiquidDrawCount((n) => Math.max(0, n - 1));
  }, []);

  const resetLiquidRegion = useCallback(() => {
    setLiquidStarts([]);
    setLiquidDrawCount(0);
  }, []);

  /**
   * ⛔ There is deliberately NO "leaving 绘制模式 clears the session" effect here.
   * `task-74` added one on the theory that a stale point list would commit the
   * previous session's box; scout-a then measured the live page and refuted it
   * (Q1: the key is still ENABLED after 选择/拖动 → 绘制动画; Q3: one node survives the
   * round trip and two more reach the gate). Leaving the mode only HIDES the key — the
   * point list and the count stay, which is exactly what makes Q2's union possible.
   */

  const commitLiquidRegion = useCallback(() => {
    if (!pendingLiquidRegion) return;
    /*
     * 最小尺寸门（task-68，来源＝task-67 实测）：原站要求**宽 ≥ 4 且 高 ≥ 4**
     * （等价 `w > 3 && h > 3`），**按边各自校验、与面积无关** —— `2×20` 与 `20×2`
     * （面积同为 40）都被拒，`3×3` 拒、`4×4` 过。拒绝时：不建对象、状态栏回
     * `LIQUID_REGION_INVALID_NOTICE`、节点计数不清零、提交键仍 EN。
     */
    if (pendingLiquidRegion.width < LIQUID_REGION_MIN_SIZE || pendingLiquidRegion.height < LIQUID_REGION_MIN_SIZE) {
      setStatusMessage(LIQUID_REGION_INVALID_NOTICE);
      return;
    }
    /*
     * 多边形门（批59）：活站同一个提交动作里既写外框（＝起笔点包围盒）又写形状
     * （＝这些点在框内的 0..1 归一坐标），两者并存。少于 3 点或框无宽高时活站
     * 报 LIQUID_REGION_INVALID_NOTICE 且不建对象 —— 与上面的最小尺寸门**顺序**
     * 也是活站的顺序（先 4px、后形状），故这里保持同一次序。
     */
    const shapePoints = liquidShapePointsOfStarts(liquidStarts, pendingLiquidRegion);
    if (!shapePoints) {
      setStatusMessage(LIQUID_REGION_INVALID_NOTICE);
      return;
    }
    const object = createAnimationObject(effect, pendingLiquidRegion, shapePoints);
    store.addObject(object);
    store.select([object.id]);
    setStatusMessage(LIQUID_REGION_NOTICE);
    setLiquidStarts([]);
    setLiquidDrawCount(0);
    /* The live page leaves 绘制模式 on commit, so the same drag no longer adds. */
    setTool("select");
  }, [effect, liquidStarts, pendingLiquidRegion, store, setStatusMessage]);

  const toggleFavourite = useCallback((name: string) => {
    setFavourites((prev) => {
      const next = prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name];
      try {
        // Names, matching the live key exactly: ["主按钮","暗按钮"].
        window.localStorage.setItem("hmi-ui-favorites", JSON.stringify(next));
      } catch {
        /* private browsing — the in-memory list still works */
      }
      return next;
    });
  }, []);

  /* Card texts, kept identical to `InspectorControls.KIND_TAG` / `KIND_SUBTITLE`
   * (the live page's own wording, documented there from @504489) — duplicated
   * instead of imported because that module reads THIS one. */
  const KIND_LABEL: Record<string, string> = {
    pipe: "管线对象",
    device: "设备对象",
    ui: "设备对象",
    animation: "动画组件",
    text: "文本对象",
  };
  const KIND_TAG: Record<string, string> = {
    pipe: "管线",
    device: "对象",
    ui: "组件",
    animation: "动画",
    text: "文本",
  };

  /**
   * Describes the 「主选」 — the SAME source the inspector panel uses
   * (`store.primaryId`), never the multi-select set.
   *
   * The live page has no multi-select wording at all (「多选」 and 「N 个对象」 are
   * 0 hits in the 603,882 B bundle) and keeps describing the row you last touched
   * while several ids are selected, so the old `picked.length > 1` branch was an
   * invention of this clone and is gone. Ladder (review §6.0): a set of exactly
   * ONE still wins — every `select([id])` caller keeps showing what it just picked
   * and needs no second writer — otherwise the primary decides. A 编组 has no
   * property panel, so it falls through to the shipped sample state below.
   */
  const selectionInfo = useMemo<SgueSelectionInfo>(() => {
    const picked = store.project.objects.filter((o) => store.selection.includes(o.id));
    const primary = store.primaryId
      ? store.project.objects.find((o) => o.id === store.primaryId)
      : undefined;
    const target = picked.length === 1 ? picked[0] : primary;
    if (target && target.kind !== "group") {
      return {
        title: target.kind === "text" ? "文本框" : target.name,
        subtitle: KIND_LABEL[target.kind] ?? "设备对象",
        tag: KIND_TAG[target.kind] ?? "对象",
      };
    }
    if (selection.kind === "device") {
      return { title: "设备", subtitle: "工艺图元", tag: "设备" };
    }
    return { title: "未选元素", subtitle: "画布对象", tag: "画布" };
  }, [store.project.objects, store.primaryId, store.selection, selection]);

  const value = useMemo<StudioContextValue>(
    () => ({
      store,
      tool,
      setTool,
      effect,
      setEffect,
      activeModule,
      setActiveModule,
      selection,
      setSelection,
      selectionInfo,
      libraryOpen,
      setLibraryOpen,
      inspectorOpen,
      setInspectorOpen,
      exportExpanded,
      setExportExpanded,
      statusMessage,
      setStatusMessage,
      zoom,
      setZoom,
      backdrop,
      setBackdrop,
      favourites,
      toggleFavourite,
      query,
      setQuery,
      category,
      setCategory,
      liquidArmed,
      pendingLiquidRegion,
      liquidDrawCount,
      draftPointCount,
      setDraftPointCount,
      canCommitLiquid,
      liquidStarts,
      armLiquidRegion,
      undoLiquidNode,
      commitLiquidRegion,
      resetLiquidRegion,
      // 6 process devices + 5 UI demos + 4 pipes, no animations, no text objects —
      // exactly what the live status bar reports for the shipped sample screen.
      counts: { devices: 6, ui: 5, pipes: 4, animations: 0, texts: 0 },
      canvasSize: { width: 1400, height: 820 },
    }),
    [
      store,
      tool,
      effect,
      activeModule,
      selection,
      selectionInfo,
      libraryOpen,
      inspectorOpen,
      exportExpanded,
      statusMessage,
      zoom,
      backdrop,
      favourites,
      toggleFavourite,
      query,
      category,
      liquidArmed,
      pendingLiquidRegion,
      liquidDrawCount,
      draftPointCount,
      canCommitLiquid,
      liquidStarts,
      armLiquidRegion,
      undoLiquidNode,
      commitLiquidRegion,
      resetLiquidRegion,
    ],
  );

  return <StudioContext.Provider value={value}>{children}</StudioContext.Provider>;
}

export function useStudio(): StudioContextValue {
  const ctx = useContext(StudioContext);
  if (!ctx) throw new Error("useStudio must be used inside <StudioProvider>");
  return ctx;
}
