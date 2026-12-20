"use client";

import { TbTextArea } from "@/components/TbFields";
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
import {
  nextObjectId,
  type SgueAnimationObject,
  type SgueObject,
  type SguePoint,
  type SgueUiStyle,
} from "@idt/hmi-core/model";
import { assetIntrinsicSize, assetObject, inlineAssetBitmap } from "@idt/hmi-core/asset-object";
import { DECLARED_BOX_RATIO_GATE_PCT, fitIntoBox, probeNaturalSize } from "@idt/hmi-core/asset-fit";
import {
  buildPipeVisual,
  pipeObjectPathD,
  type AnchorableDevice,
} from "@idt/hmi-core/pipeline";
import { useSguePreviewFlag } from "@idt/hmi-core/preview";
import { importRepairNotice, validateImportedProjectShape } from "@idt/hmi-core/project-json";
import {
  canvasBackdrop,
  SGUE_CANVAS_DEFS,
  type SceneRect,
} from "@idt/hmi-core/scene";
import { resolveSgueRuntimeAssetUrl, uiCanvasRenderHref } from "@idt/hmi-core/ui-render";

import type { AuthHeadersConfig } from "@/core/vfsClient";
import { useStudioBusStore } from "@/stores/useStudioBusStore";
import { AnimationEffectGroup } from "./AnimationLayer";
import { applyImportedProject } from "./ExportMenu";
import { dispatchHmiElementInteraction } from "./HmiRuntimeActionHost";
import {
  applyGroupQuickBind,
  classifyHmiObjectRole,
  findConnectedDeviceIdsForPipe,
  findUnderlyingDeviceIdForAnimation,
  formatReimportDiffNotice,
  isPrimaryBindableTarget,
  reconcileBindingsOnReimport,
  runSilentAutoMatchAfterImport,
} from "./lightweightBindingHelper";
import { PipelineDrawing, PipeShape } from "./PipelineDrawing";
import { createAnimationObject, LIQUID_DRAW_KEY, useStudio } from "./StudioContext";
import { useHmiBindingStore } from "../stores/binding.store";
import {
  derivePipeDynamicPalette,
  evaluateElementLiveRender,
  evaluateScadaSymbolState,
  formatScadaBoundText,
  readPrimarySlotNumericValue,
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

const HANDLE_GLOW = "drop-shadow(rgba(16, 207, 233, 0.7) 0 0 7px)";

const ANIM_SELECTION_FILL = "rgba(19, 215, 255, 0.05)";
const ANIM_SELECTION_STROKE = "rgb(22, 216, 245)";
const ANIM_SELECTION_STROKE_WIDTH = 2;
const ANIM_SELECTION_DASH = "8 6";
const ANIM_GRIP_R = 8;
const ANIM_GRIP_FILL = "rgb(234, 252, 255)";
const ANIM_GRIP_STROKE = "rgb(13, 210, 237)";
const ANIM_GRIP_STROKE_WIDTH = 3;
const ANIM_GRIP_CURSOR = "crosshair";
const ANIM_GRIP_ORDER: readonly ResizeCorner[] = ["nw", "ne", "se", "sw"];
const ANIM_LABEL_DX = 8;
const ANIM_LABEL_DY = -10;
const ANIM_LABEL_FILL = "rgb(84, 239, 255)";
const ANIM_LABEL_STROKE = "rgb(7, 16, 31)";
const ANIM_LABEL_STROKE_WIDTH = 4;
const ANIM_LABEL_FONT_SIZE = 14;
const ANIM_LABEL_FONT_WEIGHT = 700;
const ANIM_TIER_CURSOR = "move";

function bodyPolygonPoints(rect: CanvasRect): string {
  return (
    `${rect.x},${rect.y} ` +
    `${rect.x + rect.width},${rect.y} ` +
    `${rect.x + rect.width},${rect.y + rect.height} ` +
    `${rect.x},${rect.y + rect.height}`
  );
}

type InlineTextEditorProps = {
  ui: SgueUiStyle;
  width: number;
  height: number;
  onCommit: (value: string) => void;
  onDraftChange: (value: string) => void;
  onClose: () => void;
};

function InlineTextEditor({
  ui,
  width,
  height,
  onCommit,
  onDraftChange,
  onClose,
}: InlineTextEditorProps) {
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

  const fontSize = ui.fontSize || 20;
  const lines = value.split("\n").length;

  return (
    <TbTextArea
      ref={ref}
      aria-label="直接编辑画布文字"
      className="canvas-inline-text box-border block resize-none rounded-none outline-none m-0 p-0 overflow-auto select-text caret-[#20d7ff] bg-[#1441551f] border border-dashed border-[#20d7ff]"
      value={value}
      spellCheck={false}
      style={{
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

export const LIQUID_FIRST_NODE_HIT = 12;
export const LIQUID_REGION_MIN_NODES_NOTICE = "液体区域至少需要 3 个节点";

type LiquidNodeDrag = {
  id: string;
  index: number;
  frames: number;
  initial: Pick<SgueAnimationObject, "x" | "y" | "width" | "height" | "rotation" | "shapePoints">;
};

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

function resolveHitObjectId(
  target: EventTarget | null,
  objects: readonly SgueObject[],
  skipUnboundDecorative = false,
  boundMap?: Record<string, unknown>,
): string | null {
  let el = target as Element | null;
  while (el && el.tagName?.toLowerCase() !== "svg") {
    const id = el.getAttribute?.("data-object-id");
    if (id) {
      const obj = objects.find((o) => o.id === id && o.kind !== "group");
      if (
        obj &&
        !(skipUnboundDecorative && !boundMap?.[obj.id] && classifyHmiObjectRole(obj) === "decorative")
      ) {
        return id;
      }
    }
    el = el.parentElement;
  }
  return null;
}

export interface CanvasSceneProps {
  runtimeOnly?: boolean;
  designEnabled?: boolean;
}

export function CanvasScene({ runtimeOnly = false, designEnabled = true }: CanvasSceneProps) {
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
  const previewFlag = useSguePreviewFlag();
  const isInteractiveRuntime = Boolean(runtimeOnly || previewFlag);
  const canMutateGeometry = Boolean(designEnabled && !isInteractiveRuntime);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const liquidStartRef = useRef<SguePoint | null>(null);
  const liquidCountedRef = useRef(false);
  const liquidNodeDragRef = useRef<LiquidNodeDrag | null>(null);

  // 在「仅导入 JSON 绑定模式」或运行态下，阻止 Delete/Backspace 误删导入画布上的图元
  useEffect(() => {
    if (canMutateGeometry) return;
    const blockDeleteKey = (event: KeyboardEvent) => {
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
      if (event.key === "Delete" || event.key === "Backspace") {
        event.stopImmediatePropagation();
        event.preventDefault();
      }
    };
    window.addEventListener("keydown", blockDeleteKey, true);
    return () => window.removeEventListener("keydown", blockDeleteKey, true);
  }, [canMutateGeometry]);

  const readCanvasPoint = (event: React.PointerEvent<SVGElement>): SguePoint | null => {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return null;
    try {
      const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(ctm.inverse());
      return { x: Math.round(point.x), y: Math.round(point.y) };
    } catch {
      return null;
    }
  };

  const handleAnimateRegion = useCallback(
    (rect: CanvasRect) => {
      if (!canMutateGeometry) return;
      if (liquidArmed) {
        const start = liquidStartRef.current ?? { x: Math.round(rect.x), y: Math.round(rect.y) };
        liquidStartRef.current = null;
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
      setTool("select");
    },
    [canMutateGeometry, effect, store, liquidArmed, armLiquidRegion, setTool],
  );

  const editing = useCanvasEditing(
    store,
    svgRef,
    canMutateGeometry ? tool : "select",
    handleAnimateRegion,
    canMutateGeometry,
  );

  useEffect(() => {
    if (!liquidArmed || !canMutateGeometry) return;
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
        if (canCommitLiquid) {
          event.preventDefault();
          commitLiquidRegion();
          return;
        }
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
  }, [
    liquidArmed,
    canMutateGeometry,
    canCommitLiquid,
    commitLiquidRegion,
    undoLiquidNode,
    resetLiquidRegion,
    setTool,
    setStatusMessage,
  ]);

  const innerDefs = useMemo(() => defsInner(SGUE_CANVAS_DEFS), []);

  useEffect(() => {
    if (isInteractiveRuntime || !canMutateGeometry) return;
    if (store.selection.length > 0) return;
    const objects = resolveSceneObjects(store.project.objects);
    const firstPipe = objects.find((object) => object.kind === "pipe");
    if (firstPipe) store.select([firstPipe.id]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isInteractiveRuntime, canMutateGeometry]);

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

  const anchorableDevices = useMemo<AnchorableDevice[]>(
    () =>
      editing.objects.filter(
        (o) => o.kind === "device" || o.kind === "ui",
      ) as unknown as AnchorableDevice[],
    [editing.objects],
  );
  const solo = editing.soloSelected;
  const rawBackground = backdrop ?? store.project.canvas.background ?? null;
  const background = rawBackground ? resolveSgueRuntimeAssetUrl(rawBackground) : null;
  const canvas = store.project.canvas;
  const busAuth = useStudioBusStore((s) => s.auth as AuthHeadersConfig);
  const entityAliases = useHmiBindingStore((s) => s.entityAliases);
  const symbolBindings = useHmiBindingStore((s) => s.symbolBindings);
  const focusPulse = useHmiBindingStore((s) => s.focusPulse);
  const liveValues = useHmiLiveTelemetry();
  const [bindingMarquee, setBindingMarquee] = useState<{
    startX: number;
    startY: number;
    curX: number;
    curY: number;
  } | null>(null);
  const [dragBindHoverId, setDragBindHoverId] = useState<string | null>(null);
  const [activePulseKey, setActivePulseKey] = useState<string | null>(null);

  useEffect(() => {
    if (!focusPulse) return;
    const key = `${focusPulse.objectId}:${focusPulse.seq}`;
    setActivePulseKey(key);
    const timer = window.setTimeout(() => {
      setActivePulseKey((cur) => (cur === key ? null : cur));
    }, 2200);
    return () => window.clearTimeout(timer);
  }, [focusPulse]);

  // 派生每台已绑定工艺设备图元的运行态与三态视觉模式（running / fault / warning / stopped），供相连管线与上方叠加风机动画零配置联动
  const { deviceRunningByCanvasId, deviceVisualModeByCanvasId } = useMemo(() => {
    const runMap = new Map<string, boolean>();
    const modeMap = new Map<string, "running" | "fault" | "warning" | "stopped">();
    for (const obj of editing.objects) {
      if (classifyHmiObjectRole(obj) !== "device") continue;
      const sym = symbolBindings[obj.id];
      if (!sym) continue;
      const scada = evaluateScadaSymbolState(sym, entityAliases, liveValues);
      if (scada.statusFilter === "red") {
        runMap.set(obj.id, false);
        modeMap.set(obj.id, "fault");
      } else if (scada.statusFilter === "yellow") {
        const r = scada.isRunning ?? false;
        runMap.set(obj.id, r);
        modeMap.set(obj.id, "warning");
      } else if (scada.isRunning !== undefined) {
        runMap.set(obj.id, scada.isRunning);
        modeMap.set(obj.id, scada.isRunning ? "running" : "stopped");
      } else {
        const ev = evaluateElementLiveRender(sym, entityAliases, liveValues);
        if (ev?.isRunning !== undefined) {
          runMap.set(obj.id, ev.isRunning);
          modeMap.set(obj.id, ev.isRunning ? "running" : "stopped");
        }
      }
    }
    return { deviceRunningByCanvasId: runMap, deviceVisualModeByCanvasId: modeMap };
  }, [editing.objects, symbolBindings, entityAliases, liveValues]);

  const renderHandles = (object: SgueObject, keyPrefix: string): ReactElement[] => {
    const rects = handleRects(object);
    return RESIZE_CORNERS.map((corner) => {
      const rect = rects[corner];
      return (
        <rect
          key={`${keyPrefix}-handle-${corner}`}
          className={`device-resize-handle ${corner}`}
          data-object-id={object.id}
          data-device-id={object.id}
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

  const renderAnimationHandles = (object: SgueObject): ReactElement[] => {
    const rects = handleRects(object);
    return ANIM_GRIP_ORDER.map((corner) => {
      const rect = rects[corner];
      return (
        <circle
          key={`${object.id}-grip-${corner}`}
          className="shape-node"
          data-object-id={object.id}
          data-device-id={object.id}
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

  const renderLiquidNodes = (object: SgueObject): ReactElement[] => {
    if (object.kind !== "animation") return [];
    if (object.type !== LIQUID_DRAW_KEY) return [];
    const liquid: SgueAnimationObject = object;
    const points = liquid.shapePoints ?? [];
    if (points.length < 3) return [];
    return points.map((point, index) => (
      <circle
        key={`${liquid.id}-liquid-node-${index}`}
        className="shape-node"
        data-object-id={liquid.id}
        data-device-id={liquid.id}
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

  const beginLiquidNodeDrag = (
    event: React.PointerEvent<SVGCircleElement>,
    object: SgueAnimationObject,
    index: number,
  ): void => {
    if (!canMutateGeometry || event.button !== 0) return;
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

  const moveLiquidNodeDrag = (event: React.PointerEvent<SVGCircleElement>): void => {
    const drag = liquidNodeDragRef.current;
    if (!drag || !canMutateGeometry) return;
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

  const cancelLiquidNodeDrag = (event: React.PointerEvent<SVGCircleElement>): void => {
    const drag = liquidNodeDragRef.current;
    if (!drag) return;
    event.stopPropagation();
    liquidNodeDragRef.current = null;
    if (drag.frames !== 0) store.rollbackLive();
  };

  /* -------------------------------------------------------------- objects */

  const renderBindingMarker = (
    x: number,
    y: number,
    state: "action" | "bound" | "pending",
  ): ReactElement | null => {
    if (isInteractiveRuntime) return null;
    const fill =
      state === "action" ? "#10b981" : state === "bound" ? "#38bdf8" : "#f59e0b";
    const r = state === "pending" ? 4.8 : 5.5;
    return (
      <g className="tb-binding-indicator" pointerEvents="none">
        <circle
          cx={x}
          cy={y}
          r={r}
          fill={fill}
          stroke="#06101e"
          strokeWidth={1.8}
        />
      </g>
    );
  };

  const renderPlaced = (object: SgueObject, selected: boolean): ReactElement => {
    const box = hitBoxOf(object);
    const centre = objectCenter(object);
    const showSelection = selected && !isInteractiveRuntime;
    const showHandles = canMutateGeometry && showSelection && solo?.id === object.id && !object.locked;

    const sym = symbolBindings[object.id];
    const role = classifyHmiObjectRole(object);
    const isIgnoredDecorative =
      !canMutateGeometry && !isInteractiveRuntime && !sym && role === "decorative";
    const liveEval = evaluateElementLiveRender(sym, entityAliases, liveValues);
    const isProcessDevice = object.kind === "device" && object.role !== "ui";
    const displayMode = sym?.styleConfig?.displayMode ?? "auto";
    const badgeHidden =
      sym?.styleConfig?.badgePosition === "hidden" || displayMode === "status_only";

    const liveScada =
      sym && isProcessDevice && sym.styleConfig?.badgePosition !== "hidden"
        ? evaluateScadaSymbolState(sym, entityAliases, liveValues)
        : null;

    const effectiveObject =
      liveScada && liveScada.statusFilter !== "original" && object.kind === "device"
        ? { ...object, status: liveScada.statusFilter }
        : object;

    // 轻量绑定模式下自动穿透底层背景与分区外框，其余图元直接点击即选
    const allowHit = isInteractiveRuntime
      ? Boolean(liveEval?.hasInteractiveAction)
      : canMutateGeometry
        ? !object.locked
        : !isIgnoredDecorative;

    const hasInlineUiText = Boolean("ui" in object && object.ui?.text);
    const hasSvgMarkup = Boolean("ui" in object && object.ui?.svgMarkup);
    const svgDynamicColor =
      liveEval?.thresholdColor ||
      (liveEval?.isRunning !== undefined
        ? liveEval.isRunning
          ? "#22c55e"
          : "#64748b"
        : undefined);
    const useNativeUiTextReplace =
      !isProcessDevice &&
      hasInlineUiText &&
      Boolean(sym && sym.dataKeys.length > 0) &&
      !badgeHidden &&
      (displayMode === "replace_text" || displayMode === "auto");

    const renderedImageObject =
      "ui" in object && object.ui && (useNativeUiTextReplace || (hasSvgMarkup && svgDynamicColor))
        ? {
            ...effectiveObject,
            ui: {
              ...object.ui,
              ...(useNativeUiTextReplace && sym
                ? {
                    text: formatScadaBoundText(object.ui.text || "", sym, entityAliases, liveValues),
                    ...(liveEval?.thresholdColor
                      ? {
                          textColor: liveEval.thresholdColor,
                          ...(object.ui.stroke && object.ui.stroke !== "transparent"
                            ? { stroke: liveEval.thresholdColor }
                            : {}),
                        }
                      : {}),
                  }
                : {}),
              ...(hasSvgMarkup && svgDynamicColor
                ? {
                    svgUseOriginal: false,
                    svgFillMode: "solid" as const,
                    svgFillColor: svgDynamicColor,
                  }
                : {}),
            },
          }
        : effectiveObject;

    const showUiOverlay =
      !isProcessDevice &&
      Boolean(liveEval?.primaryLine) &&
      !badgeHidden &&
      !useNativeUiTextReplace;

    const hiddenByCondition = liveEval?.isVisible === false;
    if (hiddenByCondition && isInteractiveRuntime) {
      return <g key={object.id} display="none" />;
    }

    return (
      <g
        key={object.id}
        data-object-id={object.id}
        data-device-id={object.id}
        data-hmi-interactive={liveEval?.hasInteractiveAction ? "1" : undefined}
        transform={`rotate(${object.rotation} ${centre.x} ${centre.y})`}
        opacity={hiddenByCondition ? object.opacity * 0.35 : object.opacity}
        style={
          liveEval?.hasInteractiveAction && isInteractiveRuntime
            ? { cursor: "pointer" }
            : !canMutateGeometry && !isInteractiveRuntime && !isIgnoredDecorative
              ? { cursor: "pointer" }
              : undefined
        }
      >
        <rect
          x={box.x}
          y={box.y}
          width={box.width}
          height={box.height}
          rx={HIT_RX}
          fill={showSelection ? SELECT_FILL : HIT_FILL}
          stroke={showSelection ? SELECT_STROKE : HIT_STROKE}
          pointerEvents={allowHit ? "all" : "none"}
        />
        {canMutateGeometry && editing.editingTextId === object.id && "ui" in object && object.ui ? (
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
            className={(useNativeUiTextReplace || hasSvgMarkup) && liveEval?.blink ? "animate-pulse" : undefined}
            href={"src" in renderedImageObject ? uiCanvasRenderHref(renderedImageObject) : ""}
            filter={deviceStatusFilter(effectiveObject)}
            preserveAspectRatio="xMidYMid meet"
            pointerEvents="none"
          />
        )}
        {liveScada ? (
          <g
            className={`tb-scada-live-hud${liveScada.blink ? " animate-pulse" : ""}`}
            pointerEvents="none"
            data-testid={`scada-hud-${object.id}`}
          >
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
                fill={liveEval?.accentColor || "#7dd3fc"}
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

        {showUiOverlay && liveEval ? (
          displayMode === "replace_text" ? (
            <g
              className={`tb-ui-live-text${liveEval.blink ? " animate-pulse" : ""}`}
              pointerEvents="none"
            >
              <rect
                x={object.x + 4}
                y={object.y + 4}
                width={Math.max(16, object.width - 8)}
                height={Math.max(16, object.height - 8)}
                rx={6}
                fill="rgba(7, 15, 29, 0.84)"
              />
              <text
                x={object.x + object.width / 2}
                y={
                  liveEval.secondaryLine
                    ? object.y + object.height / 2 - 4
                    : object.y + object.height / 2 + 5
                }
                fill={liveEval.accentColor}
                fontSize={Math.max(12, Math.min(22, Math.round(object.height * 0.34)))}
                fontWeight={700}
                textAnchor="middle"
              >
                {liveEval.primaryLine}
              </text>
              {liveEval.secondaryLine ? (
                <text
                  x={object.x + object.width / 2}
                  y={object.y + object.height / 2 + 14}
                  fill="#94a3b8"
                  fontSize={11.5}
                  fontWeight={500}
                  textAnchor="middle"
                >
                  {liveEval.secondaryLine}
                </text>
              ) : null}
            </g>
          ) : (
            <g
              className={`tb-ui-live-badge${liveEval.blink ? " animate-pulse" : ""}`}
              pointerEvents="none"
            >
              <rect
                x={object.x + 6}
                y={object.y + Math.max(4, object.height - (liveEval.secondaryLine ? 42 : 26))}
                width={Math.max(56, object.width - 12)}
                height={liveEval.secondaryLine ? 36 : 21}
                rx={5}
                fill="rgba(8, 17, 32, 0.88)"
                stroke={liveEval.accentColor}
                strokeOpacity={0.55}
                strokeWidth={1}
              />
              <text
                x={object.x + object.width / 2}
                y={object.y + Math.max(18, object.height - (liveEval.secondaryLine ? 25 : 11))}
                fill={liveEval.accentColor}
                fontSize={12}
                fontWeight={700}
                textAnchor="middle"
              >
                {liveEval.primaryLine}
              </text>
              {liveEval.secondaryLine ? (
                <text
                  x={object.x + object.width / 2}
                  y={object.y + Math.max(32, object.height - 10)}
                  fill="#cbd5e1"
                  fontSize={10.5}
                  textAnchor="middle"
                >
                  {liveEval.secondaryLine}
                </text>
              ) : null}
            </g>
          )
        ) : null}

        {liveEval?.hasTargetOrAction
          ? renderBindingMarker(
              object.x + object.width - 7,
              object.y + 7,
              liveEval.hasInteractiveAction ? "action" : "bound",
            )
          : !canMutateGeometry && isPrimaryBindableTarget(object)
            ? renderBindingMarker(object.x + object.width - 7, object.y + 7, "pending")
            : null}
        {showHandles ? renderHandles(object, object.id) : null}
      </g>
    );
  };

  const renderAnimation = (object: SgueObject, selected: boolean): ReactElement => {
    const centre = objectCenter(object);
    const box = hitBoxOf(object);
    const body = contentBoxOf(object);
    const showSelection = selected && !isInteractiveRuntime;
    const showHandles = canMutateGeometry && showSelection && solo?.id === object.id && !object.locked;
    const sym = symbolBindings[object.id];
    const role = classifyHmiObjectRole(object);
    const liveEval = evaluateElementLiveRender(sym, entityAliases, liveValues);
    const underlyingDevId =
      !sym?.targetDevice && !(sym?.dataKeys?.length) && object.kind === "animation" && role === "flow_anim"
        ? findUnderlyingDeviceIdForAnimation(object, editing.objects)
        : null;
    const underlyingMode = underlyingDevId !== null ? deviceVisualModeByCanvasId.get(underlyingDevId) : undefined;
    const isRotorOrFan =
      object.kind === "animation" &&
      ["cloverFan", "fan", "coolingFan", "ahuWheel", "compressorRotor", "stirrer"].includes(object.type);
    const inheritedFault = underlyingMode === "fault";
    const inheritedWarning = !inheritedFault && underlyingMode === "warning";
    const inheritedRunning = underlyingMode === "running";
    const inheritedIdle =
      !inheritedFault && underlyingDevId !== null && deviceRunningByCanvasId.get(underlyingDevId) === false;
    const explicitHideIdle = Boolean(sym?.styleConfig?.hideWhenIdle && liveEval?.isRunning === false);
    const pausedByIdle = explicitHideIdle || inheritedIdle;
    const keepStaticRotorOnStop = isRotorOrFan && inheritedIdle && !explicitHideIdle;
    const bakedFaultOrStopColor =
      object.kind === "animation" &&
      ["#ef4444", "#dc2626", "#ff6b6b", "#64748b", "#94a3b8"].includes((object.color || "").toLowerCase());
    const liveLevelNum =
      object.kind === "animation" && sym?.dataKeys?.length
        ? readPrimarySlotNumericValue(sym, entityAliases, liveValues)
        : undefined;
    const effectiveEffect: SgueObject =
      object.kind === "animation"
        ? {
            ...object,
            ...(inheritedFault && isRotorOrFan
              ? {
                  playing: true,
                  color: "#ef4444",
                  speed: 0.24,
                  effectDirection: object.effectDirection === "down" ? "up" : "down",
                }
              : pausedByIdle
                ? {
                    playing: false,
                    ...(keepStaticRotorOnStop ? { color: "#64748b" } : {}),
                  }
                : inheritedWarning && isRotorOrFan
                  ? {
                      playing: true,
                      color: "#f59e0b",
                      speed: Math.max(object.speed ?? 0.45, 0.42),
                    }
                  : inheritedRunning && isRotorOrFan
                    ? {
                        playing: true,
                        ...(bakedFaultOrStopColor ? { color: "#2dd4bf" } : {}),
                        speed: Math.max(object.speed ?? 0.55, 0.52),
                      }
                    : {}),
            ...(liveLevelNum !== undefined
              ? { liquidLevel: Math.max(0, Math.min(100, liveLevelNum)) }
              : {}),
            ...(liveEval?.thresholdColor ? { color: liveEval.thresholdColor } : {}),
          }
        : object;
    const allowHit = isInteractiveRuntime
      ? Boolean(liveEval?.hasInteractiveAction)
      : canMutateGeometry
        ? !object.locked
        : true;

    const hiddenByCondition = liveEval?.isVisible === false;
    if ((hiddenByCondition || (pausedByIdle && !keepStaticRotorOnStop)) && isInteractiveRuntime) {
      return <g key={object.id} display="none" />;
    }

    return (
      <g
        key={object.id}
        className={`effect-object${inheritedFault && isRotorOrFan ? " animate-pulse" : ""}`}
        data-object-id={object.id}
        data-device-id={object.id}
        data-hmi-interactive={liveEval?.hasInteractiveAction ? "1" : undefined}
        transform={`rotate(${object.rotation} ${centre.x} ${centre.y})`}
        opacity={hiddenByCondition ? 0.35 : keepStaticRotorOnStop ? 0.48 : pausedByIdle ? 0.35 : 1}
      >
        <rect
          x={box.x}
          y={box.y}
          width={box.width}
          height={box.height}
          fill={HIT_FILL}
          stroke={HIT_STROKE}
          pointerEvents={allowHit ? "all" : "none"}
        />
        <AnimationEffectGroup effect={effectiveEffect} />
        {liveEval?.hasTargetOrAction
          ? renderBindingMarker(
              body.x + body.width - 7,
              body.y + 7,
              liveEval.hasInteractiveAction ? "action" : "bound",
            )
          : !canMutateGeometry && role === "level_anim"
            ? renderBindingMarker(body.x + body.width - 7, body.y + 7, "pending")
            : null}
        {showSelection ? (
          <g className="effect-selection" style={{ cursor: canMutateGeometry ? ANIM_TIER_CURSOR : "pointer" }}>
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
              style={{ cursor: canMutateGeometry ? ANIM_TIER_CURSOR : "pointer", display: "block" }}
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

  const renderPipe = (object: SgueObject, selected: boolean): ReactElement | null => {
    if (object.kind !== "pipe") return null;
    const d = pipeObjectPathD(object, anchorableDevices);
    if (!d) return null;

    const sym = symbolBindings[object.id];
    const liveEval = evaluateElementLiveRender(sym, entityAliases, liveValues);
    let inheritedStopFlow = false;
    if (!sym) {
      const connectedIds = findConnectedDeviceIdsForPipe(object, editing.objects);
      const knownStates = connectedIds
        .map((id) => deviceRunningByCanvasId.get(id))
        .filter((v): v is boolean => v !== undefined);
      if (knownStates.length > 0 && knownStates.every((v) => v === false)) {
        inheritedStopFlow = true;
      }
    }
    // 编辑态保留管线自身样式/流速/流向以便所见即所得调试；仅在预览态与运行态按设备实时启停强制停流
    const shouldStopFlow =
      isInteractiveRuntime &&
      ((sym?.styleConfig?.stopFlowWhenIdle !== false && liveEval?.isRunning === false) ||
        inheritedStopFlow);

    const hiddenByCondition = liveEval?.isVisible === false;
    if (hiddenByCondition && isInteractiveRuntime) {
      return <g key={object.id} display="none" />;
    }

    const dynamicPipeColor = liveEval?.thresholdColor || sym?.styleConfig?.accentColor;
    const dynamicPalette = dynamicPipeColor
      ? derivePipeDynamicPalette(dynamicPipeColor)
      : null;

    const effectivePipe: SgueObject =
      shouldStopFlow || dynamicPalette
        ? {
            ...object,
            ...(dynamicPalette
              ? {
                  style: {
                    ...object.style,
                    color: dynamicPalette.color,
                    glow: dynamicPalette.glow,
                    innerColor: dynamicPalette.innerColor,
                  },
                }
              : {}),
            ...(shouldStopFlow
              ? {
                  flow: {
                    ...object.flow,
                    stateId: "stopped",
                    state: "停止",
                    speed: 0,
                  },
                }
              : {}),
          }
        : object;

    const visual = buildPipeVisual(effectivePipe, d);
    const showSelection = selected && !isInteractiveRuntime;
    const midPt =
      object.points.length >= 2
        ? {
            x:
              ((object.points[Math.floor((object.points.length - 1) / 2)]?.x ?? object.x) +
                (object.points[Math.ceil((object.points.length - 1) / 2)]?.x ?? object.x)) /
              2,
            y:
              ((object.points[Math.floor((object.points.length - 1) / 2)]?.y ?? object.y) +
                (object.points[Math.ceil((object.points.length - 1) / 2)]?.y ?? object.y)) /
              2,
          }
        : { x: object.x + object.width / 2, y: object.y + object.height / 2 };

    const baseW = Math.max(6, effectivePipe.style.width || 8);
    return (
      <g
        key={object.id}
        data-object-id={object.id}
        data-hmi-interactive={liveEval?.hasInteractiveAction ? "1" : undefined}
        className={`pipe${showSelection ? " selected" : ""}${liveEval?.blink ? " animate-pulse" : ""}`}
        opacity={hiddenByCondition ? object.opacity * 0.35 : object.opacity}
        style={{ cursor: canMutateGeometry && showSelection ? "move" : "pointer" }}
      >
        {/* 绑定态管线选中外侧双轨青色发光边：置于 PipeShape 底层，绝不遮挡管线中心真实流光效果 */}
        {showSelection && !canMutateGeometry ? (
          <g pointerEvents="none">
            <path
              d={d}
              fill="none"
              stroke="#38bdf8"
              strokeOpacity={0.35}
              strokeWidth={baseW + 12}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d={d}
              fill="none"
              stroke="#7dd3fc"
              strokeWidth={baseW + 5}
              strokeDasharray="10 6"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="hmi-selection-march"
            />
          </g>
        ) : null}
        <PipeShape visual={visual} />

        {liveEval?.primaryLine &&
        sym?.styleConfig?.badgePosition !== "hidden" &&
        sym?.styleConfig?.displayMode !== "status_only" ? (
          <g
            className={`tb-pipe-live-pill${liveEval.blink ? " animate-pulse" : ""}`}
            pointerEvents="none"
          >
            <rect
              x={midPt.x - Math.max(46, liveEval.primaryLine.length * 4.4)}
              y={midPt.y - 13}
              width={Math.max(92, liveEval.primaryLine.length * 8.8)}
              height={24}
              rx={12}
              fill="rgba(7, 15, 29, 0.9)"
              stroke={liveEval.accentColor}
              strokeWidth={1.2}
            />
            <text
              x={midPt.x}
              y={midPt.y + 3.5}
              fill={liveEval.accentColor}
              fontSize={11.5}
              fontWeight={700}
              textAnchor="middle"
            >
              {liveEval.primaryLine}
            </text>
          </g>
        ) : null}

        {liveEval?.hasTargetOrAction
          ? renderBindingMarker(
              midPt.x,
              midPt.y - 16,
              liveEval.hasInteractiveAction ? "action" : "bound",
            )
          : null}

        {canMutateGeometry && showSelection && selectTool ? (
          <path className="pipe-selection-outline" d={d} fill="none" pointerEvents="none" />
        ) : null}
      </g>
    );
  };

  const renderText = (object: SgueObject, selected: boolean): ReactElement | null => {
    if (object.kind !== "text") return null;
    const sym = symbolBindings[object.id];
    const liveEval = evaluateElementLiveRender(sym, entityAliases, liveValues);
    const displayText = sym
      ? formatScadaBoundText(object.content, sym, entityAliases, liveValues)
      : object.content;
    const showSelection = selected && !isInteractiveRuntime;
    const dynamicFill = showSelection
      ? SELECT_STROKE
      : liveEval?.thresholdColor || sym?.styleConfig?.accentColor || object.color;

    const hiddenByCondition = liveEval?.isVisible === false;
    if (hiddenByCondition && isInteractiveRuntime) {
      return <g key={object.id} display="none" />;
    }

    return (
      <g
        key={object.id}
        data-object-id={object.id}
        data-device-id={object.id}
        data-hmi-interactive={liveEval?.hasInteractiveAction ? "1" : undefined}
        className={liveEval?.blink ? "animate-pulse" : undefined}
        style={{ cursor: "pointer" }}
      >
        <text
          x={object.x}
          y={object.y + object.fontSize}
          fill={dynamicFill}
          fontSize={object.fontSize}
          fontWeight={object.fontWeight}
          textAnchor={object.align === "middle" ? "middle" : object.align === "end" ? "end" : "start"}
          opacity={hiddenByCondition ? object.opacity * 0.35 : object.opacity}
        >
          {displayText}
        </text>
        {liveEval?.hasTargetOrAction
          ? renderBindingMarker(
              object.x - 10,
              object.y + object.fontSize / 2,
              liveEval.hasInteractiveAction ? "action" : "bound",
            )
          : !canMutateGeometry && isPrimaryBindableTarget(object)
            ? renderBindingMarker(object.x - 10, object.y + object.fontSize / 2, "pending")
            : null}
      </g>
    );
  };

  const handleCanvasDrop = async (event: DragEvent<SVGSVGElement>) => {
    setDragBindHoverId(null);
    // 0) 支持从左侧「现场设备」列表直接拖到画布任意图元上松手即绑！
    if (!isInteractiveRuntime && event.dataTransfer.types.includes("application/hmi-bind-device")) {
      event.preventDefault();
      const raw = event.dataTransfer.getData("application/hmi-bind-device");
      if (!raw) return;
      let dragged: { id?: string; name?: string; label?: string; entityType?: "DEVICE" | "ASSET" };
      try {
        dragged = JSON.parse(raw) as typeof dragged;
      } catch {
        return;
      }
      if (!dragged.id) return;
      const hitId = resolveHitObjectId(event.target, store.project.objects, true, symbolBindings);
      if (!hitId) {
        setStatusMessage("请把现场设备拖到画布上的具体设备、标签、角标或管线上松手");
        return;
      }
      const hitObj = store.project.objects.find((o) => o.id === hitId);
      if (!hitObj) return;
      const state = useHmiBindingStore.getState();
      const res = applyGroupQuickBind(
        [hitObj],
        {
          id: dragged.id,
          label: dragged.label || dragged.name || "现场设备",
          entityType: dragged.entityType ?? "DEVICE",
        },
        state.entityAliases,
        state.symbolBindings,
      );
      if (res.boundCount > 0) {
        state.setBindingDocument({
          schemaVersion: "tb-scada/1.0",
          entityAliases: res.aliases,
          symbolBindings: res.symbols,
        });
        store.select([hitObj.id]);
        store.setPrimary(hitObj.id);
        setStatusMessage(res.summary);
      }
      return;
    }
    // 1) 支持直接把 .json 组态工程文件拖进画布完成渲染！
    if (!isInteractiveRuntime && event.dataTransfer.files?.length > 0) {
      const file = event.dataTransfer.files[0];
      if (file && (file.name.toLowerCase().endsWith(".json") || file.type === "application/json")) {
        event.preventDefault();
        const text = await file.text();
        const check = validateImportedProjectShape(text);
        if (!check.ok) {
          setStatusMessage(`导入 JSON 失败：${check.error}`);
          return;
        }
        const prevObjects = store.project.objects;
        const beforeState = useHmiBindingStore.getState();
        const diffRes = reconcileBindingsOnReimport({
          prevObjects,
          nextObjects: check.project.objects,
          existingAliases: beforeState.entityAliases,
          existingSymbols: beforeState.symbolBindings,
        });
        applyImportedProject(store, check.project, text);
        if (diffRes.changed) {
          beforeState.setBindingDocument({
            schemaVersion: "tb-scada/1.0",
            entityAliases: diffRes.aliases,
            symbolBindings: diffRes.symbols,
          });
        }
        const autoRes = await runSilentAutoMatchAfterImport(check.project.objects, busAuth);
        const repairNotice = importRepairNotice(check.repairs);
        const diffNote = formatReimportDiffNotice(diffRes);
        const autoSummary =
          autoRes.matchedDeviceCount + autoRes.matchedTextCount > 0
            ? `，新增自动配对 ${autoRes.matchedDeviceCount + autoRes.matchedTextCount} 项`
            : "";
        setStatusMessage(
          repairNotice ||
            `已加载「${file.name}」（${check.project.objects.length} 个元素${autoSummary}）${diffNote}`,
        );
        return;
      }
    }

    if (!canMutateGeometry) return;

    const raw = event.dataTransfer.getData("application/hmi-asset");
    if (!raw) return;
    event.preventDefault();
    let payload: { name?: string };
    try {
      payload = JSON.parse(raw) as typeof payload;
    } catch {
      return;
    }
    const asset = SGUE_ASSETS.find((entry) => entry.name === payload.name);
    if (!asset) return;

    const { width: vw, height: vh } = store.project.canvas;

    if (asset.action === "background") {
      const id = nextObjectId("canvas-background");
      const object = assetObject({
        asset: await inlineAssetBitmap(asset),
        id,
        x: 0,
        y: 0,
        width: vw,
        height: vh,
      });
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

    const rect = event.currentTarget.getBoundingClientRect();
    const k = Math.min(rect.width / vw, rect.height / vh) || 1;
    const offsetX = (rect.width - vw * k) / 2;
    const offsetY = (rect.height - vh * k) / 2;
    const pointX = (event.clientX - rect.left - offsetX) / k;
    const pointY = (event.clientY - rect.top - offsetY) / k;

    const resolved = await inlineAssetBitmap(asset);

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
      store.select([id]);
    };

    const declared = assetIntrinsicSize(asset);
    if (declared) {
      const bitmapSrc = typeof asset.props?.src === "string" ? asset.props.src : asset.src;
      const natural = await probeNaturalSize(bitmapSrc);
      const fitted = fitIntoBox(natural, declared, DECLARED_BOX_RATIO_GATE_PCT) ?? declared;
      const sized = {
        ...resolved,
        props: { ...(resolved.props ?? {}), w: fitted.width, h: fitted.height },
      };
      place(fitted.width, fitted.height, sized);
      return;
    }
    const resolvedProbeSrc = resolveSgueRuntimeAssetUrl(asset.src);
    const probe = new Image();
    if (/^https?:\/\//i.test(resolvedProbeSrc)) {
      probe.crossOrigin = "anonymous";
    }
    probe.onload = () => place(probe.naturalWidth || 160, probe.naturalHeight || 120);
    probe.onerror = () => place(160, 120);
    probe.src = resolvedProbeSrc;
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
          if (isInteractiveRuntime) {
            if (event.button !== 0) return;
            const hitId = resolveHitObjectId(event.target, store.project.objects);
            if (!hitId) return;
            const hitObj = store.project.objects.find((o) => o.id === hitId);
            dispatchHmiElementInteraction(hitId, hitObj?.name || hitId, "onClick");
            return;
          }

          if (!canMutateGeometry) {
            if (event.button !== 0) return;
            const hitId = resolveHitObjectId(
              event.target,
              store.project.objects,
              true,
              symbolBindings,
            );
            if (hitId) {
              if (event.shiftKey) {
                const cur = store.selection;
                const next = cur.includes(hitId) ? cur.filter((id) => id !== hitId) : [...cur, hitId];
                store.select(next);
                store.setPrimary(next[next.length - 1] ?? null);
              } else {
                store.select([hitId]);
                store.setPrimary(hitId);
              }
            } else {
              const pt = readCanvasPoint(event);
              if (pt) {
                setBindingMarquee({ startX: pt.x, startY: pt.y, curX: pt.x, curY: pt.y });
              }
              store.clearSelection();
              store.setPrimary(null);
            }
            return;
          }

          if (liquidArmed && event.button === 0) {
            liquidStartRef.current = readCanvasPoint(event);
            liquidCountedRef.current = false;
          }
          editing.onPointerDown(event);
        }}
        onPointerMove={(event) => {
          if (!canMutateGeometry) {
            if (bindingMarquee) {
              const pt = readCanvasPoint(event);
              if (pt) setBindingMarquee((prev) => (prev ? { ...prev, curX: pt.x, curY: pt.y } : null));
            }
            return;
          }
          editing.onPointerMove(event);
        }}
        onPointerUp={(event) => {
          if (!canMutateGeometry) {
            if (bindingMarquee) {
              const minX = Math.min(bindingMarquee.startX, bindingMarquee.curX);
              const maxX = Math.max(bindingMarquee.startX, bindingMarquee.curX);
              const minY = Math.min(bindingMarquee.startY, bindingMarquee.curY);
              const maxY = Math.max(bindingMarquee.startY, bindingMarquee.curY);
              setBindingMarquee(null);
              if (maxX - minX >= 8 || maxY - minY >= 8) {
                const hits = store.project.objects.filter((obj) => {
                  if (obj.hidden || obj.kind === "group") return false;
                  if (classifyHmiObjectRole(obj) === "decorative") return false;
                  const oMaxX = obj.x + Math.max(1, obj.width);
                  const oMaxY = obj.y + Math.max(1, obj.height);
                  return obj.x <= maxX && oMaxX >= minX && obj.y <= maxY && oMaxY >= minY;
                });
                if (hits.length > 0) {
                  const hitIds = hits.map((o) => o.id);
                  store.select(hitIds);
                  store.setPrimary(hitIds[0] ?? null);
                }
              }
            }
            return;
          }
          editing.onPointerUp(event);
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
          if (!canMutateGeometry || !liquidArmed) return;
          event.preventDefault();
          if (canCommitLiquid) {
            commitLiquidRegion();
            return;
          }
          setStatusMessage(LIQUID_REGION_MIN_NODES_NOTICE);
        }}
        onPointerCancel={(event) => {
          if (!canMutateGeometry) return;
          editing.onPointerCancel(event);
        }}
        onDoubleClick={(event) => {
          if (isInteractiveRuntime) {
            const hitId = resolveHitObjectId(event.target, store.project.objects);
            if (!hitId) return;
            const hitObj = store.project.objects.find((o) => o.id === hitId);
            dispatchHmiElementInteraction(hitId, hitObj?.name || hitId, "onDoubleClick");
            return;
          }
          if (!canMutateGeometry) return;
          editing.onDoubleClick(event);
        }}
        onDragOver={(event) => {
          if (!isInteractiveRuntime && event.dataTransfer.types.includes("application/hmi-bind-device")) {
            event.preventDefault();
            event.dataTransfer.dropEffect = "link";
            const hitId = resolveHitObjectId(event.target, store.project.objects, true, symbolBindings);
            if (hitId !== dragBindHoverId) setDragBindHoverId(hitId);
            return;
          }
          if (!isInteractiveRuntime && event.dataTransfer.types.includes("Files")) {
            event.preventDefault();
            event.dataTransfer.dropEffect = "copy";
            return;
          }
          if (canMutateGeometry && event.dataTransfer.types.includes("application/hmi-asset")) {
            event.preventDefault();
            event.dataTransfer.dropEffect = "copy";
          }
        }}
        onDragLeave={() => {
          if (dragBindHoverId) setDragBindHoverId(null);
        }}
        onDrop={(event) => void handleCanvasDrop(event)}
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
            const selected = !isInteractiveRuntime && editing.selectedSet.has(entry.group.id);
            return (
              <g key={entry.group.id}>
                <g data-object-id={entry.group.id} data-device-id={entry.group.id}>
                  {entry.members.map((member) =>
                    renderObject(
                      member,
                      !isInteractiveRuntime && editing.selectedSet.has(member.id),
                    ),
                  )}
                </g>
                {selected && canMutateGeometry ? (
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
          return renderObject(
            entry.object,
            !isInteractiveRuntime && editing.selectedSet.has(entry.object.id),
          );
        })}

        {canMutateGeometry && editing.draftRect ? (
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

        {!canMutateGeometry && bindingMarquee ? (
          <rect
            x={Math.min(bindingMarquee.startX, bindingMarquee.curX)}
            y={Math.min(bindingMarquee.startY, bindingMarquee.curY)}
            width={Math.abs(bindingMarquee.curX - bindingMarquee.startX)}
            height={Math.abs(bindingMarquee.curY - bindingMarquee.startY)}
            rx={6}
            fill="rgba(56, 189, 248, 0.14)"
            stroke="#38bdf8"
            strokeWidth={1.5}
            strokeDasharray="6 4"
            pointerEvents="none"
          />
        ) : null}

        {dragBindHoverId
          ? (() => {
              const hoverObj = store.project.objects.find((o) => o.id === dragBindHoverId);
              if (!hoverObj) return null;
              if (hoverObj.kind === "pipe") {
                const pipeD = pipeObjectPathD(hoverObj, anchorableDevices);
                if (!pipeD) return null;
                return (
                  <path
                    d={pipeD}
                    fill="none"
                    stroke="#38bdf8"
                    strokeOpacity={0.55}
                    strokeWidth={Math.max(16, (hoverObj.style.width || 8) + 12)}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="animate-pulse"
                    pointerEvents="none"
                  />
                );
              }
              return (
                <rect
                  x={hoverObj.x - 5}
                  y={hoverObj.y - 5}
                  width={Math.max(12, hoverObj.width) + 10}
                  height={Math.max(12, hoverObj.height) + 10}
                  rx={8}
                  fill="rgba(14, 165, 233, 0.16)"
                  stroke="#38bdf8"
                  strokeWidth={2.5}
                  className="animate-pulse"
                  pointerEvents="none"
                />
              );
            })()
          : null}

        {/* 绑定态醒目动态选中框（流动蚂蚁线 + 四角高亮角标 / 管线沿路径发光蚂蚁线）与聚焦定位雷达脉冲 */}
        {!isInteractiveRuntime && !canMutateGeometry
          ? store.selection.map((selId) => {
              const selObj = store.project.objects.find((o) => o.id === selId);
              if (!selObj || selObj.hidden || selObj.kind === "group") return null;
              const isPulsing = activePulseKey?.startsWith(`${selObj.id}:`);

              if (selObj.kind === "pipe") {
                if (!isPulsing) return null;
                const pipeD = pipeObjectPathD(selObj, anchorableDevices);
                if (!pipeD) return null;
                return (
                  <g key={`sel-fx-${selObj.id}`} pointerEvents="none">
                    <path
                      key={activePulseKey}
                      d={pipeD}
                      fill="none"
                      stroke="#38bdf8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="hmi-pipe-focus-pulse"
                    />
                  </g>
                );
              }

              const pad = 6;
              const rx = selObj.x - pad;
              const ry = selObj.y - pad;
              const rw = Math.max(20, selObj.width) + pad * 2;
              const rh = Math.max(20, selObj.height) + pad * 2;
              const arm = Math.min(14, Math.max(8, Math.min(rw, rh) * 0.25));
              return (
                <g key={`sel-fx-${selObj.id}`} pointerEvents="none">
                  {isPulsing ? (
                    <rect
                      key={activePulseKey}
                      x={rx - 7}
                      y={ry - 7}
                      width={rw + 14}
                      height={rh + 14}
                      rx={12}
                      fill="rgba(56, 189, 248, 0.14)"
                      stroke="#38bdf8"
                      className="hmi-focus-sonar-ring"
                    />
                  ) : null}
                  <rect
                    x={rx}
                    y={ry}
                    width={rw}
                    height={rh}
                    rx={8}
                    fill="rgba(56, 189, 248, 0.08)"
                    stroke="#38bdf8"
                    strokeWidth={2.4}
                    strokeDasharray="9 5"
                    className="hmi-selection-march"
                  />
                  <path
                    d={`M${rx} ${ry + arm} V${ry} H${rx + arm} M${rx + rw - arm} ${ry} H${rx + rw} V${ry + arm} M${rx + rw} ${ry + rh - arm} V${ry + rh} H${rx + rw - arm} M${rx + arm} ${ry + rh} H${rx} V${ry + rh - arm}`}
                    fill="none"
                    stroke="#bae6fd"
                    strokeWidth={3}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </g>
              );
            })
          : null}

        {canMutateGeometry && selectTool && solo?.kind === "pipe" ? renderPipeNodes(solo) : null}
      </svg>

      {canMutateGeometry ? <PipelineDrawing /> : null}
    </>
  );
}
