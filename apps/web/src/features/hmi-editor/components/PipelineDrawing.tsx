"use client";

/**
 * PipelineDrawing — the pipe DRAFT layer and the pipe-tool input for 工艺画面.
 *
 * Scope, deliberately narrow:
 *
 *   · It paints the draft (`g.draft-pipe`): the live app's dashed green rubber
 *     band, one numbered node per placed point, and the `text.draft-tip`
 *     readout.
 *   · It owns the pointer + keyboard gesture exactly like the original
 *     (behavior/T4-pipeline.md §3): Enter finishes WITHOUT leaving the mode,
 *     Escape only clears the draft, Backspace drops the last point, a
 *     right-click finishes, Shift locks each new point to the previous one.
 *
 * It does NOT paint committed pipes. `CanvasScene` is store-driven and paints
 * `store.project.objects` — including everything this component commits — so
 * painting them here too would double them up. The paint spec for a pipe lives
 * in `@/lib/sgue/pipeline` (`buildPipeVisual`, all 11 styles) and is what the
 * canvas and the exporter should share.
 *
 * Why an overlay `<svg>` rather than editing CanvasScene: the canvas belongs to
 * another writer. An overlay with the SAME viewBox, tracked to the canvas box,
 * is pixel-identical (same `preserveAspectRatio` maths) and needs no surgery on
 * someone else's component. Mount it once beside <CanvasScene />.
 *
 * While the 选择 tool is active the overlay is fully click-through
 * (`pointer-events: none`, no interactive children), so P2's editing, marquee
 * and selection all keep working underneath.
 *
 * Deliberately NOT implemented: the 「先点起点设备 → 再点终点设备自动成线」
 * branch. Its state setter is only ever called with `null` anywhere in the live
 * bundle, so the hint describing it is dead code (T4-pipeline.md §6.1).
 */

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";

import {
  SGUE_PIPE_PRESET_TABLE,
  type SguePipeStyleParams,
  type SguePoint,
} from "@idt/hmi-core/model";
import {
  EMPTY_PIPE_DRAFT,
  PIPE_ARROW_BODY,
  PIPE_ARROW_HEAD,
  createDrawnPipe,
  draftAddPoint,
  draftMovePreview,
  draftNodeRadius,
  draftNodeStroke,
  draftPreviewPathD,
  draftTip,
  draftUndoPoint,
  draftVisual,
  getPipeDrawSettings,
  presetByLabel,
  subscribePipeDrawSettings,
  type AnchorableDevice,
  type SguePipeDraft,
  type SguePipeLayer,
  type SguePipeVisual,
} from "@idt/hmi-core/pipeline";
import { useStudio } from "./StudioContext";
// task-101: 提交手绘管线在原站**不打任何回执**（两端各 2 遍实测），而手绘管线与
// 出厂管线 id 同形（同为 `pipe-<base36>-<n>`）⇒ 只能按动作路径登记。
import { markQuietAdd, selectionOwnerOf } from "./useCanvasEditing";
import type { SgueObject } from "@idt/hmi-core/model";

/* ======================================================== injected styles */

/**
 * The live stylesheet rules that make a pipe look like a pipe, copied VERBATIM
 * because each one does real work:
 *
 *  · `.pipe-arrow-flow{stroke-linecap:square}` — a CSS rule outranks a
 *    presentation attribute, so the arrow layer stays square-capped whatever
 *    「端点样式」 says. Measured: attribute `round`, computed `square`.
 *  · `.flow{animation:1s linear infinite pipe-flow}` — supplies the animation
 *    NAME and iteration count; each layer only overrides duration / direction /
 *    play-state inline. Its keyframe is a FIXED −92px, not a percentage.
 *  · `.draft-pipe path{stroke-dasharray:10 10}` — overrides the draft's inline
 *    dash, which is why the rubber band reads as a dashed green line.
 *
 * Scoped under BOTH `.diagram` (the main canvas, where the real pipes live) and
 * `.sgue-pipe-layer` (the draft overlay). Scoping only to the latter was a bug:
 * `path.pipe-arrow-flow` is rendered inside `g.pipe` on the MAIN canvas, so
 * `stroke-linecap:square` never applied and the arrows came out round-capped
 * (measured: live computed `square`, ours `round` — flagged by T4).
 */
const PIPE_CSS = `
.diagram .flow,.sgue-pipe-layer .flow{animation:1s linear infinite pipe-flow}
.diagram .pipe-arrow-flow,.sgue-pipe-layer .pipe-arrow-flow{stroke-linecap:square}
.pipe-selection-outline{fill:none;stroke:rgb(40,223,255);stroke-width:2;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:7px 6px;opacity:.95;vector-effect:non-scaling-stroke;pointer-events:none;filter:drop-shadow(rgba(40,223,255,.55) 0 0 6px)}
.diagram .neon-pulse-flow,.sgue-pipe-layer .neon-pulse-flow{filter:drop-shadow(0 0 5px #69f5fff2)}
.diagram .neon-pulse-core,.sgue-pipe-layer .neon-pulse-core{filter:drop-shadow(0 0 3px #ffffffe6)}
.diagram .arrow-svg-flow path,.sgue-pipe-layer .arrow-svg-flow path{fill:currentColor;stroke:#ffffff61;stroke-width:.8px;pointer-events:none;filter:drop-shadow(0 0 2px color-mix(in srgb, currentColor 42%, transparent))}
.sgue-pipe-layer .draft-pipe{pointer-events:none}
.sgue-pipe-layer .draft-pipe path{stroke-dasharray:10 10}
.sgue-pipe-layer .draft-pipe circle{fill:#081222f2;stroke:#72ff86;filter:drop-shadow(0 0 7px #72ff86a6)}
.sgue-pipe-layer .draft-pipe text{fill:#72ff86;paint-order:stroke;stroke:#030b16d9;stroke-width:4px;font-size:13px;font-weight:700}
.sgue-pipe-layer .draft-pipe .draft-tip{fill:#54ef62;font-size:20px}
svg.diagram.drawing{cursor:crosshair}
`;


function layerElement(layer: SguePipeLayer) {
  const isFlow = /(^|\s)flow(\s|$)/.test(layer.className ?? "");
  const joinRound = !isFlow || (layer.className ?? "").includes("bubble-pipe-");
  return (
    <path
      key={layer.key}
      className={layer.className}
      d={layer.d}
      fill={layer.fill}
      stroke={layer.stroke}
      strokeWidth={layer.strokeWidth}
      strokeLinecap={layer.strokeLinecap}
      strokeLinejoin={joinRound ? "round" : undefined}
      strokeDasharray={layer.strokeDasharray}
      strokeDashoffset={layer.strokeDashoffset}
      pathLength={layer.pathLength}
      opacity={layer.opacity}
      style={
        layer.animation
          ? {
              animationName: "pipe-flow",
              animationTimingFunction: "linear",
              animationIterationCount: "infinite",
              animationDuration: `${layer.animation.duration}s`,
              animationDirection: layer.animation.direction,
              animationPlayState: layer.animation.playState,
            }
          : undefined
      }
    />
  );
}

export function PipeFadeDefs({ visual }: { visual: SguePipeVisual }) {
  const fade = visual.fade;
  if (!fade) return null;
  const id = fade.id;
  return (
    <defs>
      <linearGradient id={`pipe-fade-${id}`} x1="0%" x2="100%" y1="0%" y2="0%">
        {fade.stops.map((stop) => (
          <stop key={stop.offset} offset={stop.offset} stopColor="white" stopOpacity={stop.opacity} />
        ))}
      </linearGradient>
      <mask id={`pipe-mask-${id}`} maskUnits="userSpaceOnUse">
        <rect x={-1000} y={-1000} width={4000} height={4000} fill={`url(#pipe-fade-${id})`} />
      </mask>
    </defs>
  );
}

/** `xs` / `Ss` — the travelling arrows of 白管箭头 / 蓝管白箭头. */
function ArrowGroups({ visual }: { visual: SguePipeVisual }) {
  return (
    <>
      {visual.arrows.map((arrows) => (
        <g key={arrows.key} className="arrow-svg-flow" style={{ color: arrows.color }}>
          {Array.from({ length: arrows.count }, (_, index) => (
            <g key={`${arrows.key}-${index}`}>
              <g transform={`scale(${arrows.scale}) translate(-512 -512)`}>
                <path d={PIPE_ARROW_BODY} />
                <path d={PIPE_ARROW_HEAD} />
              </g>
              {/*
               * 运行状态=paused: the live arrow group renders its two glyph
               * paths but no `<animateMotion>` (`t.flowState !== 'paused' && …`),
               * so the icons park in place. We used to keep them flying, and the
               * measured clone read 6 live `animateMotion` nodes on a paused pipe
               * where the live page reads 0. 停用 (stopped) already removes the
               * whole group upstream via `flowAnimates`.
               */}
              {!visual.paused && (
                <animateMotion
                  path={visual.base[0]?.d ?? ""}
                  dur={`${arrows.duration}s`}
                  begin={`${-(arrows.duration * index) / arrows.count}s`}
                  repeatCount="indefinite"
                  rotate="auto"
                  calcMode="linear"
                  keyPoints={arrows.keyPoints}
                  keyTimes="0;1"
                />
              )}
            </g>
          ))}
        </g>
      ))}
    </>
  );
}

/**
 * One pipe's paint stack, in `Cs(d, pipe)` order.
 *
 * Exported as the SINGLE-WRAPPER renderer for a pipe body. The live DOM keeps
 * every layer inside one `<g>` (that wrapper carries the fade `mask`), so a
 * `g.pipe` has exactly one child `<g>`:
 *
 *   g.pipe > g[mask] > (defs?, g[opacity] > base layers, .flow, .flow.pipe-arrow-flow, valve layers)
 *
 * Rendering `base` and `overlay` as direct children of `g.pipe` instead makes
 * the child list `[g, path.flow, path.flow.pipe-arrow-flow]` and — because the
 * mask then sits on the base group only — leaves the flow layers UNMASKED, so
 * 首/尾端渐隐 would not fade them. Use this component (or replicate its
 * nesting) rather than spreading `visual.base` / `visual.overlay` by hand.
 */
export function PipeShape({ visual, children }: { visual: SguePipeVisual; children?: ReactNode }) {
  const masked = visual.maskId ? `url(#${visual.maskId})` : undefined;
  return (
    <g mask={masked}>
      <PipeFadeDefs visual={visual} />
      {visual.baseRawHtml ? (
        <g dangerouslySetInnerHTML={{ __html: visual.baseRawHtml }} />
      ) : (
        <g opacity={visual.baseOpacity}>{visual.base.map(layerElement)}</g>
      )}
      {visual.overlay.map(layerElement)}
      <ArrowGroups visual={visual} />
      {children}
    </g>
  );
}

/* ==================================================================== view */

/** Fallback box before the canvas has been measured (the captured 786×681). */
const FALLBACK_BOX = { left: 340, top: 167, width: 786, height: 681 };

interface CanvasBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

/* --------------------------------------------- NP-53：绘制模式下的点击选择 */

/**
 * NP-53（task-135）修复：绘制模式下把点击**穿到画布对象上**并补写选择。
 *
 * 病灶：本覆盖层必须吃 `pointerdown`（加点、橡皮筋预览、`setPointerCapture` 全靠它），
 * 而它是 `svg.diagram` 的**兄弟**节点（`position:fixed`，`.drawing` 时 `pointer-events:auto`）
 * ⇒ 画布自己的选择写入链（`useCanvasEditing` 的 `[data-object-id]` 命中分支）在绘制模式下
 * 永远收不到点击，右栏「当前选择」只能冻在进模式前那次选择（NP-53）。
 * 运行时消融已证：把本层 `pointer-events` 置 `none` 后同坐标立刻写选择、撤销后立刻又不写
 * （双向往返 3 次）；但那样会连带打断「点击加点」并让空白点击清空选择（原站两者都不发生）
 * ⇒ 只能保留本层行为、在这里补写。
 *
 * 原站实测（2026-10-04，两端各 2 遍真鼠标）：
 *  · 绘制模式下点**设备/UI ⇒ 立刻写选择**（右栏跟到点中对象，含空选择起点）；
 *  · 点**管线 ⇒ 不写**、点**空白 ⇒ 不写也不清**（选择集原样）；
 *  · 端点圆（克隆 `[data-pipe-node]`／原站 `circle.node-hit`）盖住设备时，原站仍选中底下的设备。
 * 故这里只做「补写选择」这一件事，⛔ 不动加点/预览/capture/Enter 完成。
 */
const DRAFT_LAYER_SELECTOR = '[data-pipe-layer="draft"]';
const PIPE_NODE_SELECTOR = "[data-pipe-node], circle.node-hit";

/** 组提升梯（与 `useCanvasEditing.ts` 的 `groupByMember` 同构：成员 → 所属编组）。 */
function groupByMemberOf(objects: readonly SgueObject[]): Map<string, SgueObject> {
  const map = new Map<string, SgueObject>();
  for (const object of objects) {
    if (object.kind !== "group") continue;
    for (const id of object.children) map.set(id, object);
  }
  return map;
}

/**
 * 覆盖层之下的真实命中对象：逐层跳过自造层（本覆盖层子树、端点圆），
 * 命中画布内第一个带 `data-object-id` 的元素即定音；`locked` 与画布空白都不算命中。
 */
function objectUnderOverlay(
  clientX: number,
  clientY: number,
  objects: readonly SgueObject[],
  canvasElement: SVGSVGElement | null,
): SgueObject | null {
  if (!canvasElement) return null;
  for (const element of document.elementsFromPoint(clientX, clientY)) {
    if (!(element instanceof Element)) continue;
    if (element.closest(DRAFT_LAYER_SELECTOR)) continue;
    if (element.closest(PIPE_NODE_SELECTOR)) continue;
    if (!(element === canvasElement || canvasElement.contains(element))) continue;
    const hitElement = element.closest<SVGElement>("[data-object-id]");
    if (!hitElement) return null; // 画布内空白：不写、也不清
    const hitId = hitElement.getAttribute("data-object-id");
    const raw = hitId ? objects.find((object) => object.id === hitId) ?? null : null;
    return raw && !raw.locked ? raw : null;
  }
  return null;
}

export function PipelineDrawing() {
  const { tool, setActiveModule, store, setDraftPointCount } = useStudio();
  const [box, setBox] = useState<CanvasBox | null>(null);
  const [draft, setDraft] = useState<SguePipeDraft>(EMPTY_PIPE_DRAFT);
  const [settings, setSettings] = useState(getPipeDrawSettings);

  // The two settings the 工艺 library owns but this canvas needs. Subscribing to
  // the shared store keeps library and canvas in step without a prop drill.
  useEffect(() => subscribePipeDrawSettings(() => setSettings(getPipeDrawSettings())), []);

  // The 工艺 library's 绘制 hint (`drawingHint`) follows the draft's point count, but the
  // draft lives HERE — report the length upward instead of duplicating the state. It
  // reports 0 while another tool is active, so the hint drops back to its start variant.
  useEffect(() => {
    setDraftPointCount(tool === "pipe" ? draft.points.length : 0);
  }, [tool, draft.points.length, setDraftPointCount]);

  const devices = useMemo<AnchorableDevice[]>(
    () =>
      store.project.objects
        .filter((object) => object.kind === "device" || object.kind === "ui")
        .map((object) => ({
          id: object.id,
          x: object.x,
          y: object.y,
          width: object.width,
          height: object.height,
          rotation: object.rotation,
          hidden: object.hidden,
        })),
    [store.project.objects],
  );

  /* ------------------------------------------------------- canvas tracking */

  const canvas = useCallback(() => document.querySelector<SVGSVGElement>("svg.diagram"), []);

  useLayoutEffect(() => {
    const element = canvas();
    if (!element) return;
    const measure = () => {
      const rect = element.getBoundingClientRect();
      setBox((current) => {
        if (
          current &&
          Math.abs(current.left - rect.left) < 0.5 &&
          Math.abs(current.top - rect.top) < 0.5 &&
          Math.abs(current.width - rect.width) < 0.5 &&
          Math.abs(current.height - rect.height) < 0.5
        ) {
          return current;
        }
        return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
      });
    };
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(element);
    // Capture phase: the canvas scrolls inside `canvas-viewport`, which does not
    // bubble a scroll event to the window.
    window.addEventListener("scroll", measure, true);
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("scroll", measure, true);
      window.removeEventListener("resize", measure);
    };
  }, [canvas]);

  /* -------------------------------------------- the `.drawing` canvas class */

  // The live app puts `.drawing` on the canvas svg while the pipe tool is armed.
  // CanvasScene owns that element, so the class is asserted here and re-asserted
  // if React rewrites the className it controls.
  useEffect(() => {
    const element = canvas();
    if (!element) return;
    if (tool !== "pipe") {
      element.classList.remove("drawing");
      return;
    }
    element.classList.add("drawing");
    if (typeof MutationObserver === "undefined") return;
    const observer = new MutationObserver(() => {
      if (!element.classList.contains("drawing")) element.classList.add("drawing");
    });
    observer.observe(element, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, [canvas, tool]);

  // `Ee('pipe'), t('process')` — arming the pipe tool also reveals 工艺.
  // `Ee('effect'), t('process')` — the original's 动画 button calls both setters
  // too (vendor index.js offset ~484600-486200), so arming 动画 must reveal 工艺:
  // otherwise the 5 animated `.pipe-style-preview` strips stay inside the hidden
  // process panel and never enter `document.getAnimations()` (task-111).
  useEffect(() => {
    if (tool === "pipe" || tool === "animate") setActiveModule("process");
  }, [setActiveModule, tool]);

  /* -------------------------------------------------------- coordinate map */

  /**
   * `un(evt)` — screen → canvas units, via the canvas' own CTM (the same maths
   * as the live `getScreenCTM().inverse()`), with the viewBox letterbox
   * computation as a fallback.
   */
  const toCanvasPoint = useCallback(
    (event: { clientX: number; clientY: number }): SguePoint => {
      const element = canvas();
      const ctm = element?.getScreenCTM();
      if (element && ctm) {
        const point = element.createSVGPoint();
        point.x = event.clientX;
        point.y = event.clientY;
        const local = point.matrixTransform(ctm.inverse());
        return { x: local.x, y: local.y };
      }
      const rect = box ?? FALLBACK_BOX;
      const viewWidth = 1400;
      const viewHeight = 820;
      const scale = Math.min(rect.width / viewWidth, rect.height / viewHeight) || 1;
      const offsetX = (rect.width - viewWidth * scale) / 2;
      const offsetY = (rect.height - viewHeight * scale) / 2;
      return {
        x: (event.clientX - rect.left - offsetX) / scale,
        y: (event.clientY - rect.top - offsetY) / scale,
      };
    },
    [box, canvas],
  );

  /* -------------------------------------------------------------- drafting */

  /**
   * `_n()` — Enter / right-click finishes the polyline.
   * Fewer than two points is a no-op that does NOT consume the draft, which is
   * why a lone click followed by Enter leaves the node on screen (verified).
   */
  const finish = useCallback(() => {
    if (draft.points.length < 2) return;
    /* 表格非空，[0] 是兜底默认预设 */
    const preset = presetByLabel(settings.kind) ?? SGUE_PIPE_PRESET_TABLE[0]!;
    // `os()` + `Ds()` in one step: the preset's paint parameters, and the
    // endpoints snapped onto whatever device they landed on.
    const pipe = createDrawnPipe({
      points: draft.points,
      preset: preset.label,
      styleId: settings.styleId,
      autoSnap: settings.autoSnap,
      devices,
    });
    // task-101: 原站此处静默（实测：状态栏 6s 内仍是基础文案，而管线计数照常
    // 4→5），克隆的 `StudioStatus` 派生会打 `已添加 液体铺设` ⇒ 先登记再落对象。
    markQuietAdd(pipe.id);
    store.addObject(pipe);
    store.select([pipe.id]);
    setDraft(EMPTY_PIPE_DRAFT);
  }, [devices, draft.points, settings, store]);

  const onPointerDown = useCallback(
    (event: ReactPointerEvent<SVGSVGElement>) => {
      if (tool !== "pipe" || event.button !== 0) return;
      // A click ANYWHERE in the canvas adds a point — devices included. The live
      // app's device handler (`wn`) records the same pointer position, so there
      // is no special case to implement here.
      const point = toCanvasPoint(event);
      setDraft((current) => draftAddPoint(current, point, event.shiftKey));
      event.currentTarget.setPointerCapture?.(event.pointerId);
      // NP-53：上面那句「no special case to implement here」只对原站成立 —— 原站没有这层
      // 自造覆盖层，它的设备 handler（`wn`）收得到点击；克隆的这一下全被本层吃掉，
      // 所以必须在这里把点击穿到底下补齐选择写入（管线不写、空白不清，见函数上方注释）。
      const passThrough = objectUnderOverlay(
        event.clientX,
        event.clientY,
        store.project.objects,
        canvas(),
      );
      if (passThrough && passThrough.kind !== "pipe") {
        const owner = selectionOwnerOf(passThrough, groupByMemberOf(store.project.objects));
        // 与 `useCanvasEditing.ts:1529-1551 selectForHit` 同一写法：先写 primary
        // （编组置 null），再写恰好一个的选择集，避免多出一套选择语义。
        store.setPrimary(owner.kind === "group" ? null : owner.id);
        const current = store.selection;
        if (!(current.length === 1 && current[0] === owner.id)) store.select([owner.id]);
      }
    },
    [canvas, store, toCanvasPoint, tool],
  );

  const onPointerMove = useCallback(
    (event: ReactPointerEvent<SVGSVGElement>) => {
      if (tool !== "pipe") return;
      const point = toCanvasPoint(event);
      setDraft((current) => draftMovePreview(current, point, event.shiftKey));
    },
    [toCanvasPoint, tool],
  );

  const onPointerUp = useCallback((event: ReactPointerEvent<SVGSVGElement>) => {
    event.currentTarget.releasePointerCapture?.(event.pointerId);
  }, []);

  const onContextMenu = useCallback(
    (event: ReactMouseEvent<SVGSVGElement>) => {
      if (tool !== "pipe" || draft.points.length === 0) return;
      event.preventDefault();
      finish();
    },
    [draft.points.length, finish, tool],
  );

  // Escape / Enter / Backspace. The live app binds these on `window`, so a click
  // that lands on a panel between two canvas clicks does not break the gesture.
  // Editable targets are skipped so typing in the inspector still works.
  useEffect(() => {
    if (tool !== "pipe") return;
    const isEditable = (target: EventTarget | null) => {
      const element = target as HTMLElement | null;
      if (!element || typeof element.tagName !== "string") return false;
      const tag = element.tagName.toLowerCase();
      return tag === "input" || tag === "textarea" || tag === "select" || element.isContentEditable === true;
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (isEditable(event.target)) return;
      if (event.key === "Enter") {
        event.preventDefault();
        finish();
        return;
      }
      if (event.key === "Escape") {
        // Only the draft is discarded; the mode stays armed. (The `Ee('select')`
        // that Escape performs belongs to the 绘制动画/液体区域 branch.)
        setDraft(EMPTY_PIPE_DRAFT);
        return;
      }
      if (event.key === "Backspace") {
        if (!draft.points.length) return;
        event.preventDefault();
        setDraft((current) => draftUndoPoint(current));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [draft.points.length, finish, tool]);

  // Arming another tool abandons the gesture, exactly like switching the
  // 编辑模式 segmented control does on the live page. Expressed as a DERIVED
  // value instead of an effect that calls setDraft: setState synchronously
  // inside an effect triggers a cascading render (react-hooks/set-state-in-effect),
  // and a draft is only ever painted while 绘制管线 is the active tool anyway.
  const activeDraft = tool === "pipe" ? draft : EMPTY_PIPE_DRAFT;

  /* ----------------------------------------------------------- draft paint */

  const draftStyle = useMemo<SguePipeStyleParams>(() => {
    /* 表格非空，[0] 是兜底默认预设 */
    const preset = presetByLabel(settings.kind) ?? SGUE_PIPE_PRESET_TABLE[0]!;
    return {
      preset: preset.label,
      presetId: preset.id,
      style: "经典发光",
      styleId: settings.styleId,
      color: preset.color,
      glow: preset.glow,
      innerColor: preset.glow,
      innerWidth: preset.width * 0.55,
      width: preset.width,
      cap: "round",
      baseOpacity: 1,
      innerOpacity: 1,
      cornerRadius: 22,
    };
  }, [settings]);

  const draftPath = draftPreviewPathD(activeDraft);
  const draftPaint = useMemo(
    () => draftVisual(draftStyle, { fillRatio: presetByLabel(settings.kind)?.fillRatio ?? 1 }, draftPath),
    [draftPath, draftStyle, settings.kind],
  );
  const nodeRadius = draftNodeRadius(draftStyle.width);
  const nodeStroke = draftNodeStroke(draftStyle.width);
  const lastPoint = activeDraft.preview ?? activeDraft.points[activeDraft.points.length - 1];

  /* -------------------------------------------------------------- overlay */

  const rect = box ?? FALLBACK_BOX;
  const interactive = tool === "pipe";

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: PIPE_CSS }} />
      <svg
        className="sgue-pipe-layer diagram"
        viewBox={`0 0 ${store.project.canvas.width} ${store.project.canvas.height}`}
        preserveAspectRatio="xMidYMid meet"
        aria-hidden={!interactive}
        data-pipe-layer="draft"
        style={{
          position: "fixed",
          left: rect.left,
          top: rect.top,
          width: rect.width,
          height: rect.height,
          overflow: "hidden",
          // Click-through unless the pipe tool is armed, so P2's editing keeps
          // the canvas to itself in 选择 mode.
          pointerEvents: interactive ? "auto" : "none",
          cursor: interactive ? "crosshair" : undefined,
          filter: "drop-shadow(rgba(0,0,0,.333) 0 12px 24px)",
          touchAction: "none",
          zIndex: 5,
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onContextMenu={onContextMenu}
      >
        {activeDraft.points.length > 0 ? (
          <g className="draft-pipe">
            <PipeShape visual={draftPaint} />
            {activeDraft.points.map((point, index) => (
              <g key={`${point.x}-${point.y}-${index}`}>
                <circle cx={point.x} cy={point.y} r={nodeRadius} style={{ strokeWidth: nodeStroke }} />
                <text x={point.x + nodeRadius + 3} y={point.y - nodeRadius - 2}>
                  {index}
                </text>
              </g>
            ))}
            {lastPoint ? (
              <text className="draft-tip" x={lastPoint.x + 18} y={lastPoint.y + 28}>
                {draftTip(activeDraft.points.length)}
              </text>
            ) : null}
          </g>
        ) : null}
      </svg>
    </>
  );
}

export default PipelineDrawing;
