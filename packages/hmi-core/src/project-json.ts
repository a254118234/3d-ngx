/**
 * Project file I/O — reads and writes the format the live app actually uses.
 *
 * The wire shape was captured from a real 「保存工程 JSON」 download
 * (docs/research/.../behavior/samples/saved-project.json):
 *
 *   { app, version, savedAt,
 *     devices[], pipes[], effects[], texts[],
 *     layerOrder[], backgroundSrc, canvasSize }
 *
 * Two structural differences from our in-memory model, both handled here:
 *
 *  1. The wire format splits objects into four typed ARRAYS, while we keep one
 *     ordered `objects` list. `layerOrder` is the wire's own ordering list —
 *     we rebuild it from our array order and, on load, sort by it.
 *  2. Pipes are FLAT on the wire (32 fields, `width`/`opacity`/`lineCap` at the
 *     top level) but nested in our model (`style` / `flow`). `from`/`to` hold
 *     device ids and `points` is EMPTY when the pipe auto-routes between them.
 *
 * Keeping the mapping in one file means the editor's internals stay readable
 * and the persisted file stays byte-compatible with the original.
 *
 * ROUND-TRIP RULES (each one measured against a real file from the live app —
 * `initial-project.json` IS such a file, and a parse+serialise of it must come
 * back unchanged except for `savedAt`):
 *
 *  · A pipe that still snaps to two devices is written with `from`/`to` set and
 *    `points: []`. `points: []` is the wire's "route me between the two device
 *    centres" marker; materialising the polyline instead makes the exported file
 *    load with its pipes DETACHED from the equipment, so it must not happen
 *    (T6 acceptance M1). A pipe the user re-drew keeps its explicit points.
 *  · `devices[].ui` is the UI component's redraw descriptor (kind/text/fontSize/
 *    fill/stroke/…). It is not derivable from the image `src`, so it is carried
 *    through verbatim (M2).
 *  · `texts[]` entries are carried through verbatim as well, with the fields we
 *    actually edit (text/x/y/size/colour/rotation) overlaid on top (M3).
 *  · `backgroundSrc` is CONSUMED on import, never carried: the live app hands the
 *    value to its backdrop factory (`$o`, bundle @435706), which materialises a
 *    `canvas-background` OBJECT at the bottom of the stack, and then clears the
 *    field — so the next save writes `backgroundSrc: null` (M17) while the picture
 *    keeps its backdrop and the tally gains `1 个 UI` (M3/M4/A-M3: measured on the
 *    live site, review/_am3-OR-read.json).
 */

import {
  SGUE_CANVAS_MAX,
  SGUE_CANVAS_MIN,
  SGUE_FLOW_STATES,
  SGUE_PIPE_PRESET_TABLE,
  SGUE_PIPE_STYLES,
  SGUE_PIPE_STYLE_IDS,
  SGUE_PROJECT_APP_ID,
  SGUE_PROJECT_VERSION,
  autoRoutePoints,
  emptyProject,
  type SgueAnimationObject,
  type SgueDeviceObject,
  type SgueEffectWire,
  type SgueGroupObject,
  type SgueObject,
  type SgueProject,
  type SgueProjectWire,
  type SguePipeAnchor,
  type SguePipeObject,
  type SguePipeWire,
  type SgueDeviceWire,
  type SguePoint,
  type SgueTextObject,
} from "./model";
import { resolveSyncedSgueAssetByDataUrl } from "./assets";
import { normalizeSgueAssetUrl, uiDataUrl } from "./ui-render";
// The anchor hit test lives with the rest of the pipe geometry. Importing it
// here is what makes the import path able to normalise anchors the way the live
// page's `yc()` does (bundle @593896 → `Ds` @529658) — see `wireToPipe`.
import { deviceAnchorAt, type AnchorableDevice } from "./pipeline";
import {
  SGUE_ANIMATIONS,
  SGUE_ANIMATION_FALLBACK_KEY,
  SGUE_EFFECT_DEFAULTS,
  SGUE_EFFECT_UNIT_SHAPE,
  findAnimationDef,
} from "./animations";

function num(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function str(value: unknown, fallback: string): string {
  return typeof value === "string" ? value : fallback;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/* ------------------------------------------------- carry-through extras */

/**
 * `devices[].ui` — the UI component's redraw descriptor. The model tracks the
 * UI/process distinction with `role`, but the descriptor itself is opaque data
 * that came out of the project file, so it rides along on the object untouched
 * and is written back verbatim (T6 M2: 5 shipped UI objects, ~482 B).
 *
 * `lockedOnWire` records whether the entry carries a `locked` key on the wire.
 * The live writer serialises the object as it sits in state, so presence is
 * per-object: objects created at runtime carry it (`rn` @446131 returns
 * `{…, src, locked:!1}` — last key), while entries read from a project file keep
 * exactly the file's keys. The 5 shipped `ui-demo-*` objects have none, and the
 * default project saves to the same 21,504 B on both sites because of that —
 * writing `locked` unconditionally would add 5 lines there (task-56).
 */
type DeviceWithUi = SgueDeviceObject & { ui?: Record<string, unknown>; lockedOnWire?: boolean };

/**
 * Whether a saved entry carries a `locked` key at all (task-56). The live writer
 * emits the object as it sits in state, so presence is per-object:
 *   · created at runtime (`rn` @446131 / `$o` @435706) ⇒ always, value last;
 *   · read from a project file ⇒ only if that file had the key — the 5 shipped
 *     `ui-demo-*` entries do not, which is why the default project saves to the
 *     same 21,504 B on both sites.
 * A user-locked object is written regardless, otherwise locking it would not
 * survive a save→reopen round trip.
 */
function writesLocked(object: SgueDeviceObject): boolean {
  const tagged = object as DeviceWithUi;
  return tagged.lockedOnWire === true || tagged.locked === true;
}

function readWireLocked(entry: SgueDeviceWire): { present: boolean; value: boolean } {
  const record = entry as unknown as { locked?: unknown };
  return { present: "locked" in record, value: record.locked === true };
}

type TextWithWire = SgueTextObject & { wire?: Record<string, unknown> };

type PipeExtras = SguePipeObject & { autoRouted?: boolean };

type Centres = Map<string, SguePoint>;

function deviceCentres(devices: readonly SgueObject[]): Centres {
  const centres: Centres = new Map();
  for (const d of devices) {
    if (d.kind === "device" || d.kind === "ui") {
      centres.set(d.id, { x: d.x + d.width / 2, y: d.y + d.height / 2 });
    }
  }
  return centres;
}

function isAutoRoute(points: readonly SguePoint[], from?: SguePoint, to?: SguePoint): boolean {
  if (!from || !to) return false;
  const auto = autoRoutePoints(from, to);
  if (auto.length !== points.length) return false;
  return points.every((p, i) => Math.abs(p.x - auto[i].x) < 0.01 && Math.abs(p.y - auto[i].y) < 0.01);
}

/**
 * `texts[]` entry → our text object, remembering the entry it came from so a
 * save can hand back exactly the fields we do not model.
 */
function wireToText(w: Record<string, unknown>, index: number): TextWithWire {
  const raw = w as { id?: unknown; text?: unknown; content?: unknown; x?: unknown; y?: unknown; w?: unknown; h?: unknown; fontSize?: unknown; fontWeight?: unknown; color?: unknown; textColor?: unknown; align?: unknown; textAlign?: unknown; rotation?: unknown; opacity?: unknown };
  const align = str(raw.textAlign, str(raw.align, "start"));
  return {
    id: str(raw.id, `text-${index}`),
    kind: "text",
    name: str(raw.text, str(raw.content, str(raw.id, "文本"))),
    x: num(raw.x, 0),
    y: num(raw.y, 0),
    width: num(raw.w, num(raw.fontSize, 24) * 8),
    height: num(raw.h, num(raw.fontSize, 24) * 1.4),
    rotation: num(raw.rotation, 0),
    opacity: num(raw.opacity, 1),
    locked: false,
    hidden: false,
    content: str(raw.text, str(raw.content, "")),
    fontSize: num(raw.fontSize, 24),
    fontWeight: num(raw.fontWeight, 400),
    color: str(raw.color, str(raw.textColor, "#e1f2ff")),
    align: align === "middle" || align === "center" ? "middle" : align === "end" || align === "right" ? "end" : "start",
    wire: isRecord(w) ? { ...w } : undefined,
  };
}

/**
 * Our text object → a `texts[]` entry: the original entry, with our edits on top.
 *
 * The key set and order are the LIVE writer's — `id, text, x, y, fontSize, color,
 * opacity, rotation` — measured on a saved file (review/_t14-OR.json): the live
 * legacy-text panel has 文字内容 / 字号 / 旋转角度 / 颜色 / 透明度 and no weight
 * control at all (bundle @515091 region), and the file carries no `fontWeight`.
 * Ours used to add one and omit `opacity` (−19 B / +24 B), which is not a field the
 * format knows; a reloaded project re-derives the default 400 anyway.
 */
function textToWire(text: SgueTextObject): Record<string, unknown> {
  const carried = (text as TextWithWire).wire;
  // Written in the live order explicitly — spreading the carried entry first would
  // inherit whatever order that file happened to use.
  const entry: Record<string, unknown> = {
    id: text.id,
    text: text.content,
    x: text.x,
    y: text.y,
    fontSize: text.fontSize,
    color: text.color,
    opacity: text.opacity,
    rotation: text.rotation,
  };
  // Fields we do not model are still handed back (fidelity), after the known ones.
  if (carried) {
    for (const [key, value] of Object.entries(carried)) {
      if (!(key in entry) && key !== "fontWeight") entry[key] = value;
    }
  }
  return entry;
}

/* ------------------------------------------------------------ serialize */

function pipeToWire(pipe: SguePipeObject, index: number, centres: Centres): SguePipeWire {
  const s = pipe.style;
  const f = pipe.flow;
  const fromId = pipe.fromId ?? "";
  const toId = pipe.toId ?? "";
  // Keep the wire's "auto-route between these two devices" marker. Writing the
  // materialised polyline instead detaches the pipe from the equipment the
  // moment the file is opened again (T6 M1).
  /*
   * H79/H80: the old `stillAuto` compared the BAKED import-time polyline
   * against the devices' CURRENT centres, so after any device move the check
   * failed and the save materialised a STALE polyline — while the live app,
   * which never stores points for a `from`/`to` wire, saves `points: []`.
   * `pipeline.ts` `resolvePipePoints()` now re-routes such pipes live from the
   * device centres, so the baked points are dead geometry: trust the
   * `autoRouted` flag the loader set (it is `false` for every pipe that
   * imported REAL points, so those still save verbatim).
   */
  const autoRouted = Boolean(fromId && toId) && (pipe as PipeExtras).autoRouted !== false;
  /*
   * `from`/`to` are PRESENCE-tracked, not "omit the empty string" (H80-a).
   *
   * Two measured files pin the rule down, and they pull in opposite directions:
   *
   *  · …231011 — a file the live page saved after IMPORTING ours: its
   *    `pipe-mur3ljme-1` carries `from:""` / `to:""` AND the anchor tail
   *    (id,from,to,points,…,animated,autoSnap,startAnchor,endAnchor = 33 keys).
   *    The importer spreads each entry through `Ds` and never touches the two
   *    ids, so an empty string a file had survives a re-save.
   *  · …232308 — the live COPY handler builds its item as
   *    `{...V, from:void 0, to:void 0, manual:!0, …}` (bundle @468197 `tr()`),
   *    and the saved copies really have no `from`/`to` key at all
   *    (id,points,…,animated,manual = 29 keys).
   *
   * So the writer reproduces the MODEL's presence: `undefined` = "this pipe has
   * no such key" (drawn or copied), `""` = "the file had an empty one". Writing
   * `pipe.fromId ?? ""` unconditionally — what this did before — silently turned
   * every keyless pipe into `"from":""` (…232327: 30 keys, 563 B vs the live
   * 29 keys / 568 B).
   */
  const defaultPresetLabel =
    SGUE_PIPE_PRESET_TABLE.find((p) => p.id === (s.presetId ?? "liquid"))?.label ?? s.preset;
  const trimmedPipeName = typeof pipe.name === "string" ? pipe.name.trim() : "";
  const hasCustomPipeName =
    Boolean(trimmedPipeName) &&
    trimmedPipeName !== defaultPresetLabel &&
    trimmedPipeName !== pipe.id &&
    trimmedPipeName !== "管线";
  return {
    id: pipe.id || `pipe-${index}`,
    ...(hasCustomPipeName ? { name: trimmedPipeName } : {}),
    ...(pipe.fromId !== undefined ? { from: pipe.fromId } : {}),
    ...(pipe.toId !== undefined ? { to: pipe.toId } : {}),
    points: autoRouted ? [] : pipe.points,
    kind: s.presetId ?? "liquid",
    style: s.styleId ?? "classic",
    color: s.color,
    glow: s.glow ?? s.innerColor,
    innerColor: s.innerColor,
    innerOpacity: s.innerOpacity,
    width: s.width,
    opacity: s.baseOpacity,
    speed: f.speed,
    flowDirection: f.direction,
    flowState: f.stateId ?? "running",
    speedRamp: f.speedGradient,
    fillRatio: f.fillRatio,
    arrowSpacing: f.arrowSpacing ?? 32,
    flowLength: f.flowLength ?? 22,
    flowDensity: f.flowDensity ?? 24,
    fadeStart: f.fadeStart ?? 0,
    fadeEnd: f.fadeEnd ?? 0,
    lineCap: s.cap,
    /*
     * 拐角圆滑度 — the one optional key that is NOT in the tail: the live writer
     * emits it directly after `lineCap` (22nd of the 33-key drawn form). Real
     * machine truth, both drawn forms:
     *   form 3 (`…231006`, 自动吸附 off) = 31 keys / 556 B  …lineCap,cornerRadius,segmentColor…
     *   form 5 (`…000120` pipe-1790956878253, 自动吸附 on) = 33 keys / 661 B, same position
     * Presence semantics are a hard prerequisite (Lead B1/H95): the four shipped
     * pipes keep their 30 keys / 21,504 B only because a wire without the key
     * leaves `style.cornerRadius` undefined.
     */
    ...(typeof s.cornerRadius === "number" ? { cornerRadius: s.cornerRadius } : {}),
    segmentColor: f.segmentColor ?? "#79ff45",
    segmentSplit: f.segmentSplit ?? 50,
    unifiedSpeed: f.uniformSpeed,
    valvePosition: f.valvePosition ?? 55,
    rotation: pipe.rotation,
    scale: (pipe as SguePipeObject & { scale?: number }).scale ?? 1,
    animated: f.glow,
    /*
     * The optional tail — appended in the live writer's insertion order, each
     * key only when the object really carries it ("有则写、无则无"):
     *
     *   manual      — pass-through only, never read (see `SguePipeObject.manual`)
     *   autoSnap    — presence matters, the value lives in `flow.snapToDevice`
     *   start/endAnchor — `null` is a real value (that end missed the hit test)
     *
     * The two anchors are written as a PAIR whenever either one exists, which is
     * what `Ds()` produces: it returns `{...e, autoSnap:!0, startAnchor:n(…),
     * endAnchor:n(…)}` with both keys present. The shipped pipes have none of
     * these four keys, so the 30-key baseline (and the 21,504 B default
     * project) is untouched — verified by tools/t85-scan-wire.cjs.
     */
    ...(typeof pipe.manual === "boolean" ? { manual: pipe.manual } : {}),
    ...(pipe.autoSnapOnWire ? { autoSnap: f.snapToDevice !== false } : {}),
    ...(pipe.anchors
      ? { startAnchor: pipe.anchors.start ?? null, endAnchor: pipe.anchors.end ?? null }
      : {}),
  };
}

/* ------------------------------------------------------------ animations */

const ANIMATION_KEYS = new Set(SGUE_ANIMATIONS.map((def) => def.key));
const ANIMATION_LABELS = new Set(SGUE_ANIMATIONS.map((def) => def.name));

/**
 * The live writer's animation ids are `effect-<epoch ms>-<5 base36 chars>`
 * (measured: `effect-1790951658738-4t31k`, review/_t54-* / ui-fixtures/
 * anim-orig-liquid.json). The model's own kind stays `animation` — only the ID
 * prefix and shape follow the live page, so a file we write looks like one of
 * theirs to anything that parses the id.
 */
export function nextEffectId(now: number = Date.now()): string {
  return `effect-${now}-${Math.random().toString(36).slice(2, 7).padEnd(5, "0")}`;
}

/**
 * `effects[].kind` MUST be a catalogue KEY — never a display name.
 *
 * The live loader indexes its animation table by that string and dereferences the
 * result immediately, so a label there throws
 * `TypeError: Cannot read properties of undefined (reading 'label')` and the whole
 * import dies (the page then stops answering, so 导入工程 and 保存 JSON both time
 * out). Bisected on the live site with one field changed at a time: swapping ONLY
 * `effects[0].kind` to 「液面波动」 reproduces it, while changing the `layerOrder`
 * kind to `animation` does not — so this field is the crash, and the user-facing
 * name is what the library hands us (`ProcessLibrary.tsx` EFFECTS are labels).
 */
function animationWireKind(type: string): string {
  const key = findAnimationDef(type)?.key ?? (type || SGUE_ANIMATION_FALLBACK_KEY);
  if (ANIMATION_LABELS.has(key) && !ANIMATION_KEYS.has(key)) {
    // Unreachable while the catalogue keeps key ≠ name and findAnimationDef()
    // resolves labels; kept as a hard guard so a later catalogue edit cannot
    // silently start writing a label back into the wire (and bricking imports).
    throw new Error(`effects[].kind 不能写显示名：${key}`);
  }
  return key;
}

/**
 * `animationWireKind()`'s INVERSE for the model's `type` field.
 *
 * The model keeps the catalogue KEY in `type` — that is what the creation path
 * writes (`StudioContext.createAnimationObject`: `type: def?.key ?? effect`) — so a
 * wire `kind` that is a key passes through unchanged and a label on the wire (the
 * shape that bricked the live import) is normalised back to its key instead of
 * being carried into the model as a foreign string.
 */
function animationModelKey(kind: unknown): string | undefined {
  return findAnimationDef(str(kind, ""))?.key;
}

/**
 * The DISPLAY name a wire `kind` stands for — the inverse the panels need.
 *
 * The model keeps the display name in `name` (creation path: `name: effect`, the
 * library's label) and BOTH user-facing reads go through it:
 *   · layer row `<strong>` — `LayerLibrary.displayName()` → `object.name`;
 *   · selection card title — `InspectorControls.selectionCardTitle()` → `object.name`.
 * Carrying the raw wire key into `name` (what this file did) made an imported
 * animation read `动画:liquid` / `liquid 动画组件` where the live page reads
 * `动画:液面波动` / `液面波动 动画组件` (task-94 断点 6).
 */
function animationModelName(kind: unknown): string | undefined {
  return findAnimationDef(str(kind, ""))?.name;
}

/** The wire's `layerOrder[].kind` for each of our model kinds. */
function layerOrderKind(kind: SgueObject["kind"]): string {
  // Our `ui` objects are devices on the wire (same array + same key order), and an
  // animation is an `effect` there. The live normaliser (bundle @441721) rebuilds
  // the stack as `pipe:`/`device:`/`effect:` keys and APPENDS whatever it could not
  // match, so an `animation:<id>` entry is dropped and re-added at the very end —
  // i.e. a stack position we recorded is silently rewritten on their side.
  if (kind === "ui") return "device";
  if (kind === "animation") return "effect";
  return kind;
}

/*
 * 修复批 52（task-16）：动画 'effects[]' 的背景液位三键与设备 'status' ——
 * **仅当对象确实带有效值时才写、才读**，谓词在写出与读入两侧逐字相同。
 * ⛔ 不许无条件写出：从没碰过这几键的对象，导出必须仍与 b30 逐字节一致（P1／P1b）。
 * 定性：两个颜色键是**活站源头会写**的（顺序紧跟在 'removeTranslucentBackground' 之后），
 * 丢的是我方 17 键白名单 ⇒ 本批是**补齐我方缺陷（对齐活站既有格式）**。
 */
type SgueDeviceStatus = NonNullable<SgueDeviceWire["status"]>;

/** 无效值（'null'／数字／空串／全空白）一律不写不读，并留痕一次（⛔ 不静默丢、⛔ 不抛错）。 */
function warnInvalidKey(key: string, id: string, value: unknown): void {
  console.warn(`工程参数：${key} 的值无效（${JSON.stringify(value)}），已跳过该键；对象 ${id}`);
}

/** 'undefined' = 文件里本就没有这个键（静默跳过，不 warn）；其余必须是非空字符串。 */
function validWireString(key: string, id: string, value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value === "string" && value.trim() !== "") return value;
  warnInvalidKey(key, id, value);
  return undefined;
}

/** 动画 → 三键（键位顺序固定：两色在前、布尔在最后 —— 活站件 测试4.json 实测键序）。 */
function liquidBackgroundWire(a: SgueAnimationObject): Partial<SgueEffectWire> {
  const out: Partial<SgueEffectWire> = {};
  const id = a.id;
  const color = validWireString("liquidBackgroundColor", id, a.liquidBackgroundColor);
  if (color !== undefined) out.liquidBackgroundColor = color;
  const secondary = validWireString("liquidBackgroundSecondaryColor", id, a.liquidBackgroundSecondaryColor);
  if (secondary !== undefined) out.liquidBackgroundSecondaryColor = secondary;
  // ⛔ 布尔必须排在两色之后（活站真件实测）；放在前面会与活站件逐字节不同。
  if (typeof a.showLiquidBackground === "boolean") out.showLiquidBackground = a.showLiquidBackground;
  else if (a.showLiquidBackground !== undefined) warnInvalidKey("showLiquidBackground", id, a.showLiquidBackground);
  return out;
}

/** wire → 三键（同一套谓词；无效值不读该键，也不强填默认值）。 */
function readLiquidBackground(w: SgueEffectWire): Partial<SgueAnimationObject> {
  const out: Partial<SgueAnimationObject> = {};
  const id = typeof w.id === "string" ? w.id : "(无 id)";
  const color = validWireString("liquidBackgroundColor", id, w.liquidBackgroundColor);
  if (color !== undefined) out.liquidBackgroundColor = color;
  const secondary = validWireString("liquidBackgroundSecondaryColor", id, w.liquidBackgroundSecondaryColor);
  if (secondary !== undefined) out.liquidBackgroundSecondaryColor = secondary;
  if (typeof w.showLiquidBackground === "boolean") out.showLiquidBackground = w.showLiquidBackground;
  else if (w.showLiquidBackground !== undefined) warnInvalidKey("showLiquidBackground", id, w.showLiquidBackground);
  return out;
}

/** 设备 → 'status'（"original" 是合法值，必须写；'undefined' 静默跳过）。 */
function deviceStatusWire(id: string, value: unknown): Partial<SgueDeviceWire> {
  if (value === undefined) return {};
  if (value === "original" || value === "red" || value === "green" || value === "yellow" || value === "gray") {
    return { status: value };
  }
  warnInvalidKey("status", id, value);
  return {};
}

function readDeviceStatus(id: string, value: unknown): SgueDeviceStatus | undefined {
  if (value === undefined) return undefined;
  if (value === "original" || value === "red" || value === "green" || value === "yellow" || value === "gray") {
    return value;
  }
  warnInvalidKey("status", id, value);
  return undefined;
}

/** Animation object -> the wire's `effects[]` entry. */
function effectToWire(a: SgueAnimationObject, index: number): SgueEffectWire {
  // The catalogue carries the per-type defaults the live page ships with
  // (`liquid` = `color #20cfff, speed 1, density 5, amplitude 10`), so an object
  // that never went through the parameter panel still writes their values.
  const def = findAnimationDef(a.type);
  return {
    id: a.id || `effect-${index}`,
    kind: animationWireKind(a.type),
    x: a.region.x,
    y: a.region.y,
    w: a.region.width,
    h: a.region.height,
    speed: a.speed,
    color: a.color ?? def?.color ?? "#20cfff",
    opacity: a.opacity ?? SGUE_EFFECT_DEFAULTS.opacity,
    density: a.density ?? def?.density ?? 5,
    amplitude: a.amplitude ?? def?.amplitude ?? 10,
    liquidLevel: a.liquidLevel ?? SGUE_EFFECT_DEFAULTS.liquidLevel,
    effectDirection: a.effectDirection ?? SGUE_EFFECT_DEFAULTS.effectDirection,
    loop: a.loop !== false,
    rotation: a.rotation,
    shapePoints: a.shapePoints ?? SGUE_EFFECT_UNIT_SHAPE.map((point) => ({ ...point })),
    removeTranslucentBackground: a.removeTranslucentBackground === true,
    ...liquidBackgroundWire(a),
  };
}

/** The wire's `effects[]` entry -> animation object. */
function wireToEffect(w: SgueEffectWire): SgueAnimationObject {
  const x = num(w.x, 0);
  const y = num(w.y, 0);
  const width = num(w.w, 220);
  const height = num(w.h, 170);
  return {
    id: str(w.id, nextEffectId()),
    kind: "animation",
    name: animationModelName(w.kind) ?? str(w.kind, "动画"),
    x,
    y,
    width,
    height,
    rotation: num(w.rotation, 0),
    opacity: num(w.opacity, 1),
    locked: false,
    hidden: false,
    type: animationModelKey(w.kind) ?? str(w.kind, "level"),
    region: { x, y, width, height },
    speed: num(w.speed, 1),
    hue: 0,
    brightness: 1,
    direction:
      w.effectDirection === "down" || w.effectDirection === "left" ? "reverse" : "forward",
    playing: true,
    color: str(w.color, "#20cfff"),
    density: num(w.density, 5),
    amplitude: num(w.amplitude, 10),
    liquidLevel: num(w.liquidLevel, 65),
    // Pass ALL four values through. Collapsing to up/down here silently turned a
    // left- or right-flowing arrow animation into an upward one after a save +
    // reopen (reported by the animation owner, reproduced with 4 minimal files).
    effectDirection:
      w.effectDirection === "down" ||
      w.effectDirection === "left" ||
      w.effectDirection === "right"
        ? w.effectDirection
        : "up",
    loop: w.loop !== false,
    shapePoints: Array.isArray(w.shapePoints) ? w.shapePoints : undefined,
    removeTranslucentBackground: w.removeTranslucentBackground === true,
    ...readLiquidBackground(w),
  } as SgueAnimationObject;
}

export function serializeProject(project: SgueProject): SgueProjectWire {
  const devices: SgueDeviceWire[] = [];
  const pipes: SguePipeWire[] = [];
  const effects: SgueEffectWire[] = [];
  const texts: unknown[] = [];
  const layerOrder: { kind: string; id: string; members?: string[] }[] = [];
  /** Needed to tell "still auto-routed" from "the user re-drew this pipe". */
  const centres = deviceCentres(project.objects);

  project.objects.forEach((object, index) => {
    /*
     * `texts[]` live in their own array and the live writer never lists them in
     * `layerOrder` — its normaliser only knows `pipe:` / `device:` / `effect:`
     * (bundle @441721), so a text entry is dropped on load anyway. Measured twice
     * on the live site: importing a project with 1 legacy text saves
     * `layerOrder = [{"kind":"device","id":"canvas-background"}]` (1 entry), and
     * 「添加旧版文本」+ 保存 saves 15 entries against our 16 — the extra one was
     * exactly this text entry (+65 B in the file).
     *
     * The same normaliser is why an animation must be listed as `effect:` (see
     * `layerOrderKind`): an `animation:` entry matches nothing, so it is dropped
     * AND the effect is appended at the END of the rebuilt map — i.e. the stack
     * position we wrote is not the one the live page ends up with.
     */
    if (object.kind !== "text") {
      layerOrder.push({
        kind: layerOrderKind(object.kind),
        id: object.id,
        ...(object.kind === "group" ? { members: object.children } : {}),
      });
    }
    switch (object.kind) {
      case "pipe":
        pipes.push(pipeToWire(object, index, centres));
        break;
      case "device":
      case "ui":
        if (object.kind === "ui") {
          /*
           * UI entries go out in the LIVE writer's key order —
           * `name, x, y, w, h, ui, id, rotation, src` — which differs from the
           * process-device order below. (Measured on the real file that ships
           * with the project: every `ui-demo-*` entry has exactly this order.)
           * Matching it makes a save byte-for-byte identical to the original
           * instead of merely field-identical, so any future diff is a real
           * difference rather than a reshuffle.
           */
          devices.push({
            name: object.name,
            x: object.x,
            y: object.y,
            w: object.width,
            h: object.height,
            // The live format marks UI entries with a `ui` sub-object; without it
            // they reload as process devices and 自动排布设备 would move them.
            // A descriptor that came from a file is handed back verbatim — it is
            // not derivable from `src` (T6 M2).
            ui:
              (object as DeviceWithUi).ui ??
              ({ kind: "ui", opacity: object.opacity } as Record<string, unknown>),
            id: object.id,
            rotation: object.rotation,
            ...(object.contentBounds ? { contentBounds: object.contentBounds } : {}),
            src: object.src,
            // Last key, exactly where `rn` puts it (task-56). Written only when
            // the entry is a runtime creation or the user actually locked it —
            // see `writesLocked`.
            ...(writesLocked(object) ? { locked: object.locked } : {}),
          });
          break;
        }
        devices.push({
          id: object.id,
          name: object.name,
          src: object.src,
          x: object.x,
          y: object.y,
          w: object.width,
          h: object.height,
          rotation: object.rotation,
          ...(object.contentBounds ? { contentBounds: object.contentBounds } : {}),
          ...deviceStatusWire(object.id, object.status),
        });
        break;
      case "animation":
        effects.push(effectToWire(object, index));
        break;
      case "text":
        texts.push(textToWire(object));
        break;
      default:
        // groups live only in layerOrder (they have no geometry of their own
        // beyond the members they were built from)
        break;
    }
  });

  return {
    app: SGUE_PROJECT_APP_ID,
    version: SGUE_PROJECT_VERSION,
    savedAt: new Date().toISOString(),
    devices,
    pipes,
    effects,
    texts,
    layerOrder,
    backgroundSrc: project.canvas.background ?? null,
    canvasSize: { width: project.canvas.width, height: project.canvas.height },
  };
}

export function serializeProjectToJson(project: SgueProject): string {
  return JSON.stringify(serializeProject(project), null, 2);
}

/* -------------------------------------------------------------- parse */

/**
 * One endpoint anchor as it sits on the wire, or `null` when it is unusable.
 *
 * `null` is a legitimate value in the live format — `Ds()` writes
 * `startAnchor: n(points[0])`, and `n` returns `null` when that end missed every
 * device — so it is normalised to "no anchor object" rather than rejected: the
 * other end still needs to be carried.
 */
function wireAnchor(value: unknown): SguePipeAnchor | null {
  if (!isRecord(value)) return null;
  const deviceId = value.deviceId;
  const u = value.u;
  const v = value.v;
  if (typeof deviceId !== "string" || !deviceId) return null;
  if (typeof u !== "number" || !Number.isFinite(u)) return null;
  if (typeof v !== "number" || !Number.isFinite(v)) return null;
  return { deviceId, u, v };
}

function wireToPipe(
  w: SguePipeWire,
  centres: Map<string, SguePoint>,
  devices: readonly AnchorableDevice[],
): SguePipeObject {
  const fromId = str(w.from, "");
  const toId = str(w.to, "");
  const raw = Array.isArray(w.points) ? (w.points as SguePoint[]) : [];
  const a = fromId ? centres.get(fromId) : undefined;
  const b = toId ? centres.get(toId) : undefined;
  // points:[] means "route between the two devices" — that is how all four
  // shipped pipes are stored, so without this they would not render at all.
  // `autoRouted` remembers that we derived the polyline, so a later save emits
  // `points: []` again instead of pinning the pipe in place (T6 M1).
  const autoRouted = raw.length === 0 && Boolean(a && b);
  const points = raw.length > 0 ? raw : a && b ? autoRoutePoints(a, b) : [];
  const kindId = str(w.kind, "liquid");
  /*
   * Anchors — the whole point of H79.
   *
   * The live importer runs every pipe through `Ds(pipe, devices)` unless the
   * file already carries an anchor (bundle @593896, verbatim):
   *
   *   n = e.pipes.map(e => e.startAnchor || e.endAnchor ? e : Ds(e, t))
   *
   * `Ds` (@529658) is a no-op when `points.length < 2`, clears both keys when
   * `autoSnap === false`, and otherwise returns `{...e, autoSnap:true,
   * startAnchor:hit(points[0]), endAnchor:hit(last)}` — the `{deviceId,u,v}`
   * pair the RENDERER then uses to re-derive `d` every frame, which is why a
   * snapped pipe follows its device on the live page. We used to drop both keys
   * on load, so an imported pipe stayed frozen (measured: live `d` moved,
   * ours stayed byte-identical — review/VERIFY-管线锚定与序列化.md §6.1).
   *
   * Reproduced here with the same three branches, and `autoSnapOnWire` records
   * that `Ds` ran so the save writes `autoSnap` back exactly like the live page
   * does (…231011/…231454: 33 keys, `from=""`/`to=""` deleted, no `manual`).
   */
  const wireStart = wireAnchor(w.startAnchor);
  const wireEnd = wireAnchor(w.endAnchor);
  let anchors: { start?: SguePipeAnchor; end?: SguePipeAnchor } | undefined;
  let autoSnapOnWire = typeof w.autoSnap === "boolean";
  if (wireStart || wireEnd) {
    anchors = {
      ...(wireStart ? { start: wireStart } : {}),
      ...(wireEnd ? { end: wireEnd } : {}),
    };
  } else if (raw.length >= 2 && w.autoSnap !== false) {
    /*
     * `raw`, NOT the derived `points`: `Ds` runs on the IMPORTED object, whose
     * `points` are whatever the file said, and it short-circuits on
     * `points.length < 2`. Our `points` above can be an auto-route we derived
     * from `from`/`to` — testing that would snap every shipped pipe and write
     * three extra keys into the 21,504 B factory anchor (measured: 616/619/621/
     * 616 B instead of 494/497/499/494). The four shipped pipes store
     * `points: []`, so this branch must not see them.
     */
    const start = deviceAnchorAt(raw[0], devices);
    const end = deviceAnchorAt(raw[raw.length - 1], devices);
    if (start || end) {
      anchors = { ...(start ? { start } : {}), ...(end ? { end } : {}) };
      autoSnapOnWire = true;
    }
  }
  const preset = SGUE_PIPE_PRESET_TABLE.find((p) => p.id === kindId);
  const resolvedStyleId = (str(w.style, "classic") as SguePipeObject["style"]["styleId"]) ?? "classic";
  const styleIdx = SGUE_PIPE_STYLE_IDS.indexOf(resolvedStyleId ?? "classic");
  const resolvedStyleLabel = SGUE_PIPE_STYLES[styleIdx >= 0 ? styleIdx : 0] ?? "经典发光";
  const resolvedStateId = (str(w.flowState, "running") as SguePipeObject["flow"]["stateId"]) ?? "running";
  const resolvedStateLabel =
    SGUE_FLOW_STATES.find((st) => st.id === resolvedStateId)?.label ?? "运行";
  const customWireName = typeof w.name === "string" ? w.name.trim() : "";
  return {
    id: str(w.id, `pipe-${Math.random().toString(36).slice(2, 8)}`),
    kind: "pipe",
    name: customWireName || preset?.label || str(w.id, "管线"),
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    /*
     * rotation / scale are deliberately NOT restored (keep reading — this is not
     * an oversight, and "fixing" it corrupts geometry):
     *
     * The live app BAKES the rotation/scale transform into `points` and still
     * writes the two numbers beside it. Measured on a real project file:
     * behavior/vendor/probe-json.json → `projectAfterActions.pipes[]` holds
     * `pipe-1790920940609` with `rotation: 30`, `scale: 1.5` AND three already
     * transformed fractional points (`{214.60580837556762, 382.43266739736606}`,
     * …), while every un-rotated pipe in the same file is `points: []` with
     * rotation 0 / scale 1.
     *
     * So the polyline is the authoritative geometry. The canvas renderer
     * (`pipeline.ts` `pipeObjectPathD()`) must apply `rotateScalePoints()` for
     * pipes the user rotates INSIDE our editor — feeding it a loaded pipe that
     * already carries baked points AND non-zero rotation/scale would transform
     * it twice (D2's FIX-D2 §M8 risk).
     *
     * Accepted consequence: such a file reloads here with the inspector showing
     * 0° / 1× — the SHAPE is still exact because it lives in `points` — and
     * re-saving writes 0 / 1. Revisit this only if a future capture proves the
     * live app re-applies these fields on load; then `pipeline.ts` and this
     * line have to change together.
     */
    rotation: 0,
    scale: 1,
    opacity: 1,
    locked: false,
    hidden: false,
    points,
    // See the presence rule in `pipeToWire`: `""` is a value a file can carry,
    // and only a missing key means "this pipe is not device-to-device".
    fromId: typeof w.from === "string" ? w.from : undefined,
    toId: typeof w.to === "string" ? w.to : undefined,
    autoRouted,
    cornerRadius: undefined,
    // H79: the renderer re-derives `d` from these every frame — see the header
    // comment above. Absent on the shipped pipes (`points: []` short-circuits
    // `Ds`), present on every snapped free-drawn pipe.
    ...(anchors ? { anchors } : {}),
    // Presence markers for the optional tail; see `SguePipeObject`.
    ...(typeof w.manual === "boolean" ? { manual: w.manual } : {}),
    ...(autoSnapOnWire ? { autoSnapOnWire: true } : {}),
    style: {
      preset: preset?.label ?? "液体铺设",
      presetId: (str(w.kind, "liquid") as SguePipeObject["style"]["presetId"]) ?? "liquid",
      style: resolvedStyleLabel,
      styleId: resolvedStyleId,
      color: str(w.color, "#18c7e8"),
      glow: str(w.glow, "#64f0ff"),
      innerColor: str(w.innerColor, "#64f0ff"),
      // Left undefined on purpose when the wire omits it: `ds(style, width)`
      // derives it per style, and baking one ratio in here would make the other
      // ten styles unreachable.
      innerWidth: typeof w.innerWidth === "number" ? w.innerWidth : undefined,
      width: num(w.width, 9),
      cap: (str(w.lineCap, "round") as SguePipeObject["style"]["cap"]) ?? "round",
      baseOpacity: num(w.opacity, 1),
      innerOpacity: num(w.innerOpacity, 1),
      /*
       * 拐角圆滑度 — PRESENCE SEMANTICS, do not "default" it (H94 / H95).
       *
       * The live `os()` writes `cornerRadius` on every pipe it CREATES, but an
       * imported device-to-device pipe carries no such key, and `ks()`/`ws()`
       * fall back to 22 for rendering. Writing `22` unconditionally here made a
       * load→save round trip add the key to all four shipped pipes
       * (…171456: 30 keys / 494·497·499·494 B / 21,504 B — the anchor other
       * cards depend on; the same class of mistake as `autoSnap` on the
       * factory pipes, which cost 616/619/621/616 B).
       *
       * So: carry the wire value when the file has it, otherwise leave the
       * field ABSENT — the renderer's `?? 22` (pipeline.ts:1249, :1290,
       * export/geometry.ts:143) is what supplies the default.
       */
      ...(typeof w.cornerRadius === "number" ? { cornerRadius: w.cornerRadius } : {}),
    },
    flow: {
      direction: w.flowDirection === "reverse" ? "reverse" : "forward",
      state: resolvedStateLabel,
      stateId: resolvedStateId,
      speed: num(w.speed, 1),
      speedGradient: num(w.speedRamp, 0),
      fillRatio: num(w.fillRatio, 1),
      arrowSpacing: num(w.arrowSpacing, 32),
      flowLength: num(w.flowLength, 22),
      flowDensity: num(w.flowDensity, 24),
      fadeStart: num(w.fadeStart, 0),
      fadeEnd: num(w.fadeEnd, 0),
      segmentColor: str(w.segmentColor, "#79ff45"),
      segmentSplit: num(w.segmentSplit, 50),
      valvePosition: num(w.valvePosition, 55),
      tailFade: num(w.fadeEnd, 0),
      glow: w.animated !== false,
      uniformSpeed: w.unifiedSpeed === true,
      colorSegments: false,
      valveClosed: false,
      // `autoSnap` on the wire IS this flag (H79/H80): `Ds`/`Es` keep them in
      // lock-step, and `false` is the "端点不吸附、按存好的点画" branch of
      // `ks()`. Read it instead of forcing `true` — a file that turned snapping
      // off must not come back with it on.
      snapToDevice: w.autoSnap !== false,
    },
  } as SguePipeObject;
}

/** Id of the materialised backdrop object — the live app's own id (`$o` @435706). */
export const BACKGROUND_OBJECT_ID = "canvas-background";

/**
 * `$o(src, canvasSize)` — bundle @435706 — the backdrop object the live app builds
 * from an imported `backgroundSrc`. Key order of `ui` is the factory's own
 * (`kind, src, fill, strokeWidth, radius, opacity`), and `src` is that ui's derived
 * mirror `Oo(ui, w, h)`; both were read back verbatim from a real import
 * (review/_am3-OR-read.json: 990-char src, name `底层画布`).
 */
function backgroundObject(source: string, width: number, height: number): SgueObject {
  const ui = {
    kind: "background",
    src: source,
    fill: "#081225",
    strokeWidth: 0,
    radius: 0,
    opacity: 1,
  };
  return {
    id: BACKGROUND_OBJECT_ID,
    kind: "ui",
    role: "ui",
    name: "底层画布",
    x: 0,
    y: 0,
    width,
    height,
    rotation: 0,
    opacity: 1,
    locked: false,
    // `$o` builds this at runtime, so the entry carries `locked` on the wire —
    // verified against a real import (review/_am3-OR-read.json: key order
    // `id,name,x,y,w,h,rotation,locked,ui,src`).
    lockedOnWire: true,
    hidden: false,
    src: uiDataUrl(ui, width, height),
    ui,
  } as DeviceWithUi;
}
/**
 * Rebuild a group that exists only in `layerOrder`. The live app builds groups
 * with exactly this geometry (`groupSelection`, useCanvasEditing.ts:2466-2493):
 * the bounding box of the members, rotation 0, fully opaque, and a label naming
 * the member count. Members the file no longer carries are dropped rather than
 * invented (counted by the caller); a group left with none is dropped entirely.
 */
function groupFromIds(id: string, members: SgueObject[]): SgueGroupObject {
  const minX = Math.min(...members.map((member) => member.x));
  const minY = Math.min(...members.map((member) => member.y));
  const maxX = Math.max(...members.map((member) => member.x + member.width));
  const maxY = Math.max(...members.map((member) => member.y + member.height));
  return {
    id,
    kind: "group",
    name: `组合-${members.length}个图层`,
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
    rotation: 0,
    opacity: 1,
    locked: false,
    hidden: false,
    children: members.map((member) => member.id),
  };
}


/* ------------------------------------------------------ import repairs (批54) */

/**
 * 「导入时自己修过什么」的一条记录。`count` 是条数，`what` 是**不含条数**的
 * 人类可读说明（条数由 `importRepairNotice()` 统一拼，⛔ 不许在别处再拼一遍）。
 */
export type ImportRepairCode =
  | "element-not-object"
  | "duplicate-id"
  | "orphan-layer-entry"
  | "dropped-group"
  | "missing-group-member"
  | "non-finite-number"
  | "canvas-clamped";

export type ImportRepair = {
  code: ImportRepairCode;
  what: string;
  count: number;
};

/**
 * 自愈口径（2026-10-04 lead 裁定，逐条与判据对应）：
 *
 * - 元素不是对象（`null` / 数字 / 字符串混进 `devices`/`pipes`/`effects`/`texts`/
 *   `layerOrder`）⇒ **跳过该元素**并计数。以前这里会直接抛错，整份工程导入失败，
 *   而 UI 侧只有空 catch ⇒ 用户看不到任何反应（判据③）。
 * - id 重复 ⇒ 后到覆盖的**既有行为一字不改**，只计数（Q3）。
 * - `layerOrder` 引用文件里不存在的条目 ⇒ 跳过并计数（既有的静默 `continue`）。
 * - 组合成员缺失 / 空组合 ⇒ 仍按批48 口径降级（成员如实丢、空组整组丢），只把
 *   `console.warn` 里那两个数并入待告知项（Q3：不新造降级语义）。
 * - 非有限数（`NaN`/`±Infinity`）⇒ 用既有默认值／丢该键并计数。**有限但超出画布
 *   的数值一律不动**（尺寸夹取与告知是批55 的事，⛔ 本批不许顺手加，Q2）。
 *
 * 逐字拷贝进模型的两条路径是本批**真正的入口**：`devices[].contentBounds` 与
 * `devices[].ui`（它们不过 `num()`，`1e400` 经 `JSON.parse` 成 `Infinity` 会原样
 * 进画布）。其余数值入口早已走 `num()` ⇒ 静默取默认值，不另计数。
 */
function makeRepairLog() {
  const REPAIR_LABELS: Record<ImportRepairCode, string> = {
    "element-not-object": "有数组条目不是对象，已跳过",
    "duplicate-id": "有对象 id 重复，后到的覆盖了先到的（与既有行为一致）",
    "orphan-layer-entry": "图层顺序里引用了文件里不存在的对象，已跳过",
    "dropped-group": "有组合没有任何成员留在文件里，已整组丢弃",
    "missing-group-member": "有组合成员在文件里缺失，已按缺失如实降级",
    "non-finite-number": "有数值不是有限数（NaN/Infinity），已改用默认值",
    // 批55：夹取的结果值逐件不同 ⇒ 这条的文案在记录时按实际数值重写
    // （`noteCanvasClamped`）；这里保留的是「记了但没给数值」时的兜底文案。
    "canvas-clamped": "画布尺寸超出允许范围，已夹取到 320–4096 × 240–2160 之内",
  };
  const order: ImportRepairCode[] = [];
  const counts = new Map<ImportRepairCode, number>();
  return {
    note(code: ImportRepairCode, times = 1): void {
      if (!counts.has(code)) order.push(code);
      counts.set(code, (counts.get(code) ?? 0) + times);
    },
    /**
     * 批55（lead Q3/Q4 裁定）：导入时夹取画布尺寸这一条。`what` 必须**说清被夹成
     * 多少**，而夹取结果逐件不同 ⇒ 就地重写这一条的文案（其余五条的标签一字不动，
     * `note()`／`list()` 的既有行为也不动）；`count` ＝ 被夹的轴数（1 或 2）。
     */
    noteCanvasClamped(
      from: SgueProjectWire["canvasSize"],
      to: SgueProjectWire["canvasSize"],
      axes: number,
    ): void {
      const fromText = `${from.width} × ${from.height}`;
      REPAIR_LABELS["canvas-clamped"] =
        `画布尺寸超出允许范围（允许 ${SGUE_CANVAS_MIN.width}–${SGUE_CANVAS_MAX.width} × ` +
        `${SGUE_CANVAS_MIN.height}–${SGUE_CANVAS_MAX.height}），已夹取为 ${to.width} × ${to.height}` +
        (fromText === `${to.width} × ${to.height}` ? "" : `（文件里是 ${fromText}）`);
      // `this` ＝ 本对象（调用点始终是 `repairs.noteCanvasClamped(…)`）⇒ 走同一个 `note`。
      this.note("canvas-clamped", axes);
    },
    list(): ImportRepair[] {
      return order.map((code) => ({ code, what: REPAIR_LABELS[code], count: counts.get(code) ?? 0 }));
    },
  };
}

/** 有限数才认；`NaN`/`±Infinity`/非数字一律 undefined（调用方据此丢键并计数）。 */
function finite(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function clampImportedCanvas(raw: SgueProjectWire["canvasSize"]): {
  size: SgueProjectWire["canvasSize"];
  axes: number;
} {
  const axis = (value: number, min: number, max: number): { value: number; clamped: boolean } => {
    const usable = finite(value);
    if (usable === undefined) return { value, clamped: false };
    const rounded = Math.round(usable);
    if (rounded < min) return { value: min, clamped: true };
    if (rounded > max) return { value: max, clamped: true };
    return { value: rounded, clamped: false };
  };
  const width = axis(raw.width, SGUE_CANVAS_MIN.width, SGUE_CANVAS_MAX.width);
  const height = axis(raw.height, SGUE_CANVAS_MIN.height, SGUE_CANVAS_MAX.height);
  return {
    size: { width: width.value, height: height.value },
    axes: (width.clamped ? 1 : 0) + (height.clamped ? 1 : 0),
  };
}

/**
 * `devices[].contentBounds` — 四条都有限才保留，否则整条丢（批54）。原先这里
 * **逐字拷贝**进模型，非有限数会一路进画布；有限但超画布的数值保持原样。
 */
function contentBoundsOf(
  value: unknown,
): { x: number; y: number; w: number; h: number } | undefined {
  if (!isRecord(value)) return undefined;
  const x = finite(value.x);
  const y = finite(value.y);
  const w = finite(value.w);
  const h = finite(value.h);
  if (x === undefined || y === undefined || w === undefined || h === undefined) return undefined;
  return { x, y, w, h };
}

/**
 * `devices[].ui` — 键序、键集、值一律原样保留（它是 UI 组件重绘自己的唯一记录，
 * 保存时要原样交还，T6 M2），**只**丢掉值为非有限数的键并计数（批54）。原来这里
 * 是 `{ ...d.ui }` 逐字拷贝 ⇒ `ui.w = 1e400` 会变成 `Infinity` 进模型。
 */
function uiBlockOf(
  ui: Record<string, unknown>,
  repairs: ReturnType<typeof makeRepairLog>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  let dropped = 0;
  for (const [key, value] of Object.entries(ui)) {
    if (typeof value === "number" && !Number.isFinite(value)) {
      dropped += 1;
      continue;
    }
    out[key] = key === "src" && typeof value === "string" ? normalizeSgueAssetUrl(value) : value;
  }
  if (dropped > 0) repairs.note("non-finite-number", dropped);
  return out;
}

/**
 * 解析结果 ＋ 这次导入自己修了什么（批54）。`rejected` 只在「顶层不是对象 ⇒
 * 根本无法构造工程」时出现，此时 `project` 是 `emptyProject()`；UI 侧据此**拒收**
 * （拒绝 ＋ 提示 ＋ 工程不动），而 `parseProject` 这一层的行为一字不动（Q1）。
 */
export type ParseProjectResult = {
  project: SgueProject;
  repairs: ImportRepair[];
  rejected?: string;
};

/**
 * 批54：带自愈记录的解析。`parseProject` 保持原签名与原行为**逐字节不变**，只是
 * 内部转调本函数 ⇒ 6 处既有调用点（`store.ts` 首屏 2 处、AI 蓝图、属性面板、草稿、
 * `parseProjectJson` 内部）零改动，行为也零变化：这里记录的全部是「原本就会被静默
 * 降级」的情形，只是把降级**数出来**并交给 UI 说一次。
 */
export function parseProjectDetailed(input: unknown): ParseProjectResult {
  if (!isRecord(input)) {
    return {
      project: emptyProject(),
      repairs: [],
      rejected: "JSON 顶层不是对象，工程未被改动",
    };
  }
  const wire = input as Partial<SgueProjectWire>;

  const rawCanvas = wire.canvasSize ?? { width: 1400, height: 820 };
  const byId = new Map<string, SgueObject>();
  const repairs = makeRepairLog();
  // 批55（lead Q4）：夹取落在解析层 —— 两条入口（UI 的 `validateImportedProjectShape`
  // 与 AI 的 `load_project_json`）都走这里，所以口径只有一份。只动 `canvas`，
  // ⛔ 不缩放任何对象（活站实测同）。夹过就并入批54 那张待告知清单（判据①②）。
  const clampedCanvas = clampImportedCanvas(rawCanvas);
  const canvas = clampedCanvas.size;
  if (clampedCanvas.axes > 0) {
    repairs.noteCanvasClamped(rawCanvas, canvas, clampedCanvas.axes);
  }
  /** 落表并数重复 id（后到覆盖的既有行为不变）。 */
  const put = (object: SgueObject): void => {
    if (byId.has(object.id)) repairs.note("duplicate-id");
    byId.set(object.id, object);
  };
  /** Device centres, needed to route pipes that carry no explicit points. */
  const centres = new Map<string, SguePoint>();
  /**
   * The list `Ds()` hit-tests against, in WIRE order — it walks it in reverse
   * and takes the first hit, so order decides which of two overlapping devices
   * an endpoint snaps to. Built with the same two exclusions the live hit test
   * makes (`Ds` @529658): `hidden`, and UI entries whose `kind` is `background`
   * or `text` (neither is a snappable device).
   */
  const anchorDevices: AnchorableDevice[] = [];

  for (const d of wire.devices ?? []) {
    // 批54：文件里可能混进非对象条目（`null` / 数字 / 字符串）—— 以前这里会在
    // 读 `d.ui` 时抛错，整份工程导入失败，而 UI 侧只有空 catch ⇒ 一声不响。
    // 现在跳过该条目、记一条待告知的降级，其余元素照常导入（判据③）。
    if (!isRecord(d)) {
      repairs.note("element-not-object");
      continue;
    }
    // The wire keeps UI entries in the same array and only sets a `ui` object
    // on them; behaviour (automatic layout) depends on telling the two apart.
    const isUi = d.ui !== undefined && d.ui !== null;
    const uiKind = isRecord(d.ui) ? d.ui.kind : undefined;
    const wireLock = readWireLocked(d);
    const status = readDeviceStatus(d.id, d.status);
    const width = num(d.w, 100);
    const height = num(d.h, 100);
    centres.set(d.id, { x: num(d.x, 0) + width / 2, y: num(d.y, 0) + height / 2 });
    if (uiKind !== "background" && uiKind !== "text") {
      anchorDevices.push({
        id: d.id,
        x: num(d.x, 0),
        y: num(d.y, 0),
        width,
        height,
        rotation: num(d.rotation, 0),
      });
    }
    // 批54：`contentBounds` 与 `ui` 是两条**逐字拷贝**进模型的路径（不过 `num()`）
    // ⇒ `1e400` 经 `JSON.parse` 成 `Infinity` 会原样进画布。这里先算好再落表。
    const bounds = contentBoundsOf(d.contentBounds);
    if (d.contentBounds !== undefined && d.contentBounds !== null && bounds === undefined) {
      repairs.note("non-finite-number");
    }
    const rawDevSrc = str(d.src, "");
    const matchedDevAsset = !isUi ? resolveSyncedSgueAssetByDataUrl(rawDevSrc) : undefined;
    let parsedUi = isUi && isRecord(d.ui) ? uiBlockOf(d.ui, repairs) : undefined;
    let alignedSrc = matchedDevAsset ? matchedDevAsset.src : normalizeSgueAssetUrl(rawDevSrc);
    if (parsedUi && typeof parsedUi.src === "string") {
      const matchedUiAsset = resolveSyncedSgueAssetByDataUrl(parsedUi.src);
      if (matchedUiAsset) {
        parsedUi = { ...parsedUi, src: matchedUiAsset.src };
        alignedSrc = uiDataUrl(parsedUi, width, height);
      }
    }
    const rawDevName = str(d.name, d.id);
    const alignedName =
      matchedDevAsset && /^(?:ChatGPT\s*图像|未命名|image[-_\s]*\d+)/i.test(rawDevName.trim())
        ? matchedDevAsset.name
        : rawDevName;

    put({
      id: d.id,
      kind: isUi ? "ui" : "device",
      role: isUi ? "ui" : "process",
      name: alignedName,
      x: num(d.x, 0),
      y: num(d.y, 0),
      width,
      height,
      rotation: num(d.rotation, 0),
      opacity: 1,
      // Faithful on both counts: the value the file had, and whether it had one.
      locked: wireLock.value,
      hidden: false,
      src: alignedSrc,
      ...(status !== undefined ? { status } : {}),
      ...(bounds !== undefined ? { contentBounds: bounds } : {}),
      // Kept verbatim: it is the only record of how the UI component redraws
      // itself, and a save must hand it back (T6 M2).
      ...(parsedUi !== undefined ? { ui: parsedUi } : {}),
      ...(wireLock.present ? { lockedOnWire: true } : {}),
    } as DeviceWithUi);
  }

  for (const p of wire.pipes ?? []) {
    // 批54：非对象条目跳过 ＋ 计数（同上，以前是整份导入抛错）。
    if (!isRecord(p)) {
      repairs.note("element-not-object");
      continue;
    }
    put(wireToPipe(p, centres, anchorDevices));
  }

  // Animations live in their own `effects[]` array on the wire. Dropping them
  // here would silently lose every overlay on save -> reopen.
  for (const e of wire.effects ?? []) {
    if (!isRecord(e)) {
      repairs.note("element-not-object");
      continue;
    }
    put(wireToEffect(e));
  }

  // 旧版文本 live in their own `texts[]` array — same reasoning as `effects[]`.
  (wire.texts ?? []).forEach((t, index) => {
    if (!isRecord(t)) {
      repairs.note("element-not-object");
      return;
    }
    put(wireToText(t, index));
  });

  // layerOrder is authoritative on the wire; anything not listed keeps its
  // natural position after the listed entries.
  // Groups exist ONLY in `layerOrder` (they have no entry in `devices` /
  // `pipes` / `effects` / `texts` — see `serializeProject`), so `byId` can never
  // resolve them and the lookup below used to drop every group, taking the whole
  // grouping out of a file this app itself wrote. Their members are resolved
  // against a SNAPSHOT of what the four arrays produced, never against `byId`:
  // this loop empties `byId` as it goes, and in the 22 MB acceptance file
  // `group-mutdzmbu-19` lists all three of its members BEFORE its own entry —
  // on a live-`byId` variant that one group was lost (re-export 60/8/24 instead
  // of 61/9/27), while the other 8 groups, whose members follow them, survived.
  const knownById = new Map(byId);
  const ordered: SgueObject[] = [];
  let droppedGroups = 0;
  let droppedMembers = 0;
  for (const entry of wire.layerOrder ?? []) {
    // 批54：图层顺序里的条目也要能容忍非对象（否则同一处抛错）。
    if (!isRecord(entry)) {
      repairs.note("element-not-object");
      continue;
    }
    const object = byId.get(entry.id);
    if (object) {
      ordered.push(object);
      byId.delete(entry.id);
      continue;
    }
    // 批54：引用了文件里不存在的条目 ⇒ 静默跳过改为「跳过 ＋ 计数」（判据④ 同族）。
    if (entry.kind !== "group") {
      repairs.note("orphan-layer-entry");
      continue;
    }
    const listed = Array.isArray(entry.members) ? entry.members : [];
    const members = listed
      .map((memberEntry: unknown) => {
        const memberId =
          typeof memberEntry === "string"
            ? memberEntry
            : isRecord(memberEntry) && typeof memberEntry.id === "string"
              ? memberEntry.id
              : "";
        return memberId ? knownById.get(memberId) : undefined;
      })
      .filter((member): member is SgueObject => member !== undefined);
    droppedMembers += listed.length - members.length;
    if (members.length === 0) {
      // An empty group would misreport the file: count it and drop it instead.
      droppedGroups += 1;
      continue;
    }
    ordered.push(groupFromIds(entry.id, members));
  }
  for (const leftover of byId.values()) ordered.push(leftover);
  // 批54：批48 的降级口径一字不动（成员如实丢、空组整组丢），只是把这两个数
  // **并入待告知项** ⇒ UI 侧一次中文汇总说清楚，而不是只躺在控制台里（判据④）。
  if (droppedGroups > 0) repairs.note("dropped-group", droppedGroups);
  if (droppedMembers > 0) repairs.note("missing-group-member", droppedMembers);
  if (droppedGroups > 0 || droppedMembers > 0) {
    console.warn(
      "工程导入：" + droppedGroups + " 个组合没有任何成员留在文件里、已整组丢弃；另有 " +
        droppedMembers + " 个成员缺失，已按缺失如实降级",
    );
  }

  const width = num(canvas.width, 1400);
  const height = num(canvas.height, 820);

  // The imported backdrop becomes an OBJECT (the live app's own behaviour), so the
  // picture keeps it, the tally gains `1 个 UI`, and the field itself is dropped —
  // a later save writes `backgroundSrc: null` (M17). Measured after importing a
  // 1024×600 fixture on the live site (review/_am3-OR-read.json): devices = 1
  // (`canvas-background` / `底层画布` / 0,0,1024,600 / 6-key ui) and layerOrder = a
  // single `{kind:'device', id:'canvas-background'}` entry. An object with that id
  // already in the file is replaced, not stacked — the live page replaces it too.
  // Without an imported backdrop the list is left exactly as it is: a project that
  // already carries such an object (saved by this app) keeps it.
  const rawBgStr = str(wire.backgroundSrc, "");
  const alignedBgStr =
    (rawBgStr.startsWith("data:image/") && resolveSyncedSgueAssetByDataUrl(rawBgStr)?.src) ||
    rawBgStr;
  const source = normalizeSgueAssetUrl(alignedBgStr);
  const objects = source
    ? [
        backgroundObject(source, width, height),
        ...ordered.filter((object) => object.id !== BACKGROUND_OBJECT_ID),
      ]
    : ordered;

  return {
    project: {
      version: SGUE_PROJECT_VERSION,
      canvas: {
        width,
        height,
        background: undefined,
      },
      objects,
      meta: { name: "导入的工程", savedAt: wire.savedAt },
    },
    repairs: repairs.list(),
  };
}

/**
 * 原签名、原行为（逐字节不变）—— 6 处既有调用点照旧。带自愈记录的版本是
 * `parseProjectDetailed`；新调用方（导入 UI / AI 校验）请用后者。
 */
export function parseProject(input: unknown): SgueProject {
  return parseProjectDetailed(input).project;
}

export function parseProjectJson(text: string): SgueProject {
  return parseProject(JSON.parse(text));
}

/**
 * 批54：给导入 UI 用的一站式解析 —— 把「JSON 语法错误」也归到 `rejected`，
 * 于是 UI 只有一条分支：`rejected` ⇒ 拒绝 ＋ 提示 ＋ 工程不动（判据①②）。
 */
export function parseProjectText(text: string): ParseProjectResult {
  try {
    return parseProjectDetailed(JSON.parse(text));
  } catch (error) {
    return {
      project: emptyProject(),
      repairs: [],
      rejected: `JSON 语法错误，工程未被改动：${describeError(error)}`,
    };
  }
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * 导入前的**四道校验**（语法 → 顶层形状 → 解析 → 结果形状）。批54 从
 * `ai/tools.ts:1719-1748` **原样搬来**（提示文案逐字不变），AI 工具与导入 UI
 * 共用同一份 ⇒ ⛔ 不会两处漂移。⛔ 本函数**不碰 store**：「坏 JSON 不破坏工程」
 * 是结构保证，不是运气。
 */
export type ImportCheck =
  | { ok: true; project: SgueProject; recognised: string[]; repairs: ImportRepair[] }
  | { ok: false; error: string };

export function validateImportedProjectShape(raw: unknown): ImportCheck {
  if (typeof raw !== "string" || raw.trim() === "") {
    return { ok: false, error: "json 必须是非空字符串（工程未被改动）" };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    return { ok: false, error: `JSON 语法错误，工程未被改动：${describeError(error)}` };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, error: "JSON 顶层不是对象，工程未被改动" };
  }
  const record = parsed as Record<string, unknown>;
  const known = ["devices", "pipes", "effects", "texts", "elements", "layerOrder", "canvasSize"];
  const recognised = known.filter((key) => key in record);
  if (recognised.length === 0) {
    return { ok: false, error: `不认识的工程形状（缺 ${known.join("/")} 任一键），工程未被改动` };
  }
  let result: ParseProjectResult;
  try {
    result = parseProjectDetailed(parsed);
  } catch (error) {
    return { ok: false, error: `解析失败，工程未被改动：${describeError(error)}` };
  }
  const project = result.project;
  if (!project || !Array.isArray(project.objects)) {
    return { ok: false, error: "解析结果不是工程对象，工程未被改动" };
  }
  return { ok: true, project, recognised, repairs: result.repairs };
}

/**
 * 导入完成后**唯一**的那条中文汇总（批54 判据④）。批55 以后要复用它 ⇒
 * ⛔ 别在别处再拼一遍文案；`repairs` 为空时返回 `null`（调用方据此保持状态栏不变，
 * 与原站 `zn()` 不写状态栏的既有口径一致）。
 */
export function importRepairNotice(repairs: ImportRepair[]): string | null {
  if (repairs.length === 0) return null;
  const parts = repairs.map((repair) => `${repair.what}（${repair.count} 处）`);
  return `工程已导入，导入时自动修正了一些问题：${parts.join("；")}`;
}

/**
 * `zn()` — the ONE selection the live importer leaves behind (bundle @461586).
 *
 * Verbatim, after `r = yc(n)` has replaced the project:
 *
 *   w.current=[], D(r.devices), k(r.pipes), … se(r.layerOrder), gt(r.backgroundSrc), Ot(r.canvasSize),
 *   F(null), I(r.pipes[0]?.id ?? ``), L(null), R(null),
 *   N(r.pipes[0] ? [`pipe:${r.pipes[0].id}`] : []), Ee(`select`), …
 *
 * `yc` (@593513) builds its pipes as `e.pipes.map(…)` — the FILE's `pipes[]`
 * order, never `layerOrder`. Our model keeps ONE list ordered by `layerOrder`
 * (see the header note), so the first pipe of `objects` is not always the pipe
 * the live page highlights after an import; this helper reads the wire itself so
 * the importer can select the same one. Nothing else is selected (devices,
 * texts and animations are all cleared), and a file with no pipes selects
 * nothing at all.
 *
 * A legacy `elements[]` file takes `zn`'s OTHER branch, which builds
 * `pipes: []` — that branch selects nothing either, hence `[]` here.
 */
export function importedSelection(text: string): string[] {
  let wire: unknown;
  try {
    wire = JSON.parse(text);
  } catch {
    return [];
  }
  if (!isRecord(wire)) return [];
  if (Array.isArray(wire.elements)) return [];
  const pipes = wire.pipes;
  if (!Array.isArray(pipes)) return [];
  const first = pipes[0];
  if (!isRecord(first)) return [];
  return typeof first.id === "string" && first.id !== "" ? [first.id] : [];
}

/** Suggested filename, matching the live app: 工业组态工程-YYYYMMDD-HHMMSS.json */
export function projectFileName(date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  const stamp = `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`;
  return `工业组态工程-${stamp}.json`;
}
