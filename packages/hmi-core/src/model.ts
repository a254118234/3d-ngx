export const SGUE_CANVAS_DEFAULT = { width: 1400, height: 820 } as const;

export interface CanvasPreset {
  id: string;
  label: string;
  width: number;
  height: number;
}

export const SGUE_CANVAS_PRESETS: readonly CanvasPreset[] = [
  { id: "800x480", label: "7寸 800×480", width: 800, height: 480 },
  { id: "1024x600", label: "10寸 1024×600", width: 1024, height: 600 },
  { id: "1024x768", label: "10.4寸 1024×768", width: 1024, height: 768 },
  { id: "1280x800", label: "12.1寸 1280×800", width: 1280, height: 800 },
  { id: "1366x768", label: "15寸 1366×768", width: 1366, height: 768 },
  { id: "1400x820", label: "当前 1400×820", width: 1400, height: 820 },
  { id: "1920x1080", label: "工控宽屏 1920×1080", width: 1920, height: 1080 },
] as const;

export const SGUE_CANVAS_CUSTOM_ID = "custom";

export const SGUE_CANVAS_MIN = { width: 320, height: 240 } as const;
export const SGUE_CANVAS_MAX = { width: 4096, height: 2160 } as const;

/* ------------------------------------------------------------------ pipes */

/** The 8 medium presets in the 工艺 library (管线类型). */
export const SGUE_PIPE_PRESETS = [
  "液体铺设",
  "气体",
  "蒸汽平台",
  "供水预设",
  "回水预设",
  "冷媒预设",
  "污泥预设",
  "药剂预设",
] as const;
export type SguePipePreset = (typeof SGUE_PIPE_PRESETS)[number];

/** The 11 pipe visual styles in the 工艺 library (管线样式). */
export const SGUE_PIPE_STYLES = [
  "经典发光",
  "玻璃胶囊流光",
  "金属管道",
  "写实金属（静态）",
  "浅色金属（静态）",
  "霓虹脉冲",
  "气泡光柱",
  "白管箭头",
  "蓝管白箭头",
  "箭头线段",
  "简洁实线",
  "菲涅尔流光箭头",
  "磨砂玻璃箭头",
  "玻璃流光块",
  "菲涅尔双折箭头",
] as const;
export type SguePipeStyle = (typeof SGUE_PIPE_STYLES)[number];

export const SGUE_LINE_CAPS = ["butt", "round", "square"] as const;
export type SgueLineCap = (typeof SGUE_LINE_CAPS)[number];

/** Every style parameter the 「属性与外观」 block edits. */
export interface SguePipeStyleParams {
  preset: SguePipePreset;
  style: SguePipeStyle;
  color: string;
  innerColor: string;
  /**
   * 内部细线粗细. Deliberately OPTIONAL: the live `ds(style, width)` derives it
   * from the style ONLY when it is unset, and each style has its own coefficient
   * (classic .55, glass .72, flat .26, …). Forcing one ratio on load made every
   * imported pipe 13% too thick AND made 10 of the 11 styles unreachable.
   */
  innerWidth?: number;
  /** 主宽度 */
  width: number;
  /** 端点样式 */
  cap: SgueLineCap;
  /** 管线底色透明度（0–1） */
  baseOpacity: number;
  /** 内部细线透明度（0–1） */
  innerOpacity: number;
  /* ---- optional fields; present once the pipe came from / goes to the wire */
  /** Stable preset id (liquid/gas/…) — the wire's `kind`. */
  presetId?: string;
  /** Stable style id (classic/glass/…) — the wire's `style`. */
  styleId?: SguePipeStyleId;
  /** Glow colour (the wire's `glow`). NOT the 「流光效果」 boolean. */
  glow?: string;
  /** 拐角圆滑度 — 0..80, live default 22. */
  cornerRadius?: number;
}

/** Every flow parameter the 「流动」 block edits. */
export interface SguePipeFlowParams {
  /** 流动方向 */
  direction: "forward" | "reverse";
  /** 运行状态 */
  state: string;
  /** 流速 */
  speed: number;
  /** 流速渐变 */
  speedGradient: number;
  /** 管内填充比例（0–1） */
  fillRatio: number;
  /** @deprecated superseded by `fadeEnd` (0–45), which is what the live panel writes. */
  tailFade: number;
  /** 流光效果 */
  glow: boolean;
  /** 多段统一速度 */
  uniformSpeed: boolean;
  /** 管线颜色分段 */
  colorSegments: boolean;
  /** 阀门关闭演示 */
  valveClosed: boolean;
  /** 自动吸附设备 */
  snapToDevice: boolean;
  /* ---- fields the live inspector exposes that earlier notes missed */
  /** Stable state id — running | starting | stopping | paused | stopped. */
  stateId?: SgueFlowStateId;
  /** 虚线箭头间距 (live label; earlier note said 「箭头间距」). */
  arrowSpacing?: number;
  /** 流光长度 */
  flowLength?: number;
  /** 流光密度 */
  flowDensity?: number;
  /** 首端渐隐 0..45 */
  fadeStart?: number;
  /** 尾端渐隐 in px, 0..45 (distinct from the 0–1 `tailFade` above). */
  fadeEnd?: number;
  /** 管线颜色分段 — the segment colour and split point it reveals. */
  segmentColor?: string;
  segmentSplit?: number;
  /** 阀门关闭演示 — reveals this 4..96 control. */
  valvePosition?: number;
  /**
   * @deprecated Duplicate of `glow`. The live source drives one checkbox that
   * writes both, and the PROJECT FILE calls the field `animated` — but inside
   * our model `glow` is the canonical 「流光效果」 flag, and `project-json.ts`
   * maps it to `animated` on save. Kept only so callers that already write it
   * keep compiling; new code should read/write `glow`.
   */
  animated?: boolean;
}

export interface SguePoint {
  x: number;
  y: number;
}

/* ---------------------------------------------------------------- objects */

export type SgueObjectKind = "device" | "ui" | "animation" | "pipe" | "text" | "group";

export interface SgueBaseObject {
  id: string;
  kind: SgueObjectKind;
  /** Layer name shown in the 图层 list. */
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** 旋转角度，度 */
  rotation: number;
  opacity: number;
  /** 锁定 / 隐藏 — the two per-row toggles in the layer panel. */
  locked: boolean;
  hidden: boolean;
}

/**
 * The `ui` sub-object of a placed UI component — what the live panel's
 * 「UI 对象属性」 block edits.
 *
 * Every key is optional and every default lives in the panel, because the live
 * app stores exactly what the user touched: a freshly added library entry
 * carries a `ui` object with only the keys its asset template set (measured on
 * the wire: an icon entry ships `{fill:'transparent', stroke:'transparent',
 * strokeWidth:0, svgFillMode:'solid', svgFillColor:'#1683ff', svgFillAlpha:100,
 * svgGradientColor:'#35d5ff', svgGradientAlpha:100, svgGradientAngle:90,
 * svgStrokeColor:'#0b4fa8', svgStrokeAlpha:100, svgStrokeWidth:0,
 * svgUseOriginal:true}` and no `opacity`/`radius`/`text` at all).
 *
 * `kind` is the discriminator the panel's tab list reads: a `text` object opens
 * on the 文字 tab and lists `文字|样式`, anything else opens on 样式. The live
 * renderer keeps it on the ui object (bundle @414250 `e.kind === "text"`).
 */
export interface SgueUiStyle {
  /**
   * Which tab group the panel shows. `svg` additionally lists an SVG tab.
   *
   * The value is the ASSET's own `kind`, copied verbatim at creation: the live
   * loader is `async function ko(e){ let t = {kind:e.kind, ...e.props}; … }`
   * (bundle @417134), so `ui.kind` is whatever the library entry declared —
   * `background` / `animation` / `panel` / `button` / `image` / `label` /
   * `text` / `svg` are the eight the library actually ships (bundle @382968
   * 背景, @386104 动画素材, @391793 边框, @393609 按钮, @400415 标签, @405895
   * 图标+文字, @406481 SVG 图标). Only `text` and `svg` change the panel: `Mo`
   * reads `a.kind === "text"` for the tab list and `a.kind === "svg"` for the
   * third tab.
   */
  kind?: "text" | "panel" | "button" | "svg" | "background" | "animation" | "image" | "label";
  /**
   * 不透明度 — a UI-LOCAL 0–1 value, NOT the base object's `opacity`.
   *
   * The live writer merges the sample project's ui blocks as
   * `{opacity:1, fillAlpha:100, strokeAlpha:100, textColorAlpha:100, ...ui}`, so
   * `ui.opacity` exists on the wire alongside the object's own `opacity`
   * (bundle @406930). `Mo` reads and writes `a.opacity` on the ui sub-object,
   * and its number box shows the value × 100 while an input of 100 stores 1.
   */
  opacity?: number;
  /** 对象名称 is `node.name`, not a ui key — it lives on SgueBaseObject. */
  text?: string;
  /**
   * The library entry's own `props.src` — copied verbatim by `uiFromAsset`, so a
   * vector asset (主按钮 `props:{w,h,fill,stroke,radius,text}`) has none while
   * 青色科技长按钮 / 科技长面板 (image entries) do. `Mo`'s sibling
   * `button.library-upload`「下载原始素材」is gated on it (bundle @503855), so
   * this key decides whether that button exists at all.
   */
  src?: string;
  fontSize?: number;
  fontFamily?: string;
  fontWeight?: number;
  textAlign?: "left" | "center" | "right";
  letterSpacing?: number;
  textColor?: string;
  /** 0–100, matching the live `*Alpha` convention (the panel divides only for `opacity`). */
  textColorAlpha?: number;
  fill?: string;
  /** 0–100. */
  fillAlpha?: number;
  stroke?: string;
  strokeWidth?: number;
  /** 0–100. */
  strokeAlpha?: number;
  /** 圆角 — hidden for SVG assets, which carry their own outline. */
  radius?: number;
  /** `none` | `soft` | `glow` | `custom`. */
  shadow?: string;
  shadowColor?: string;
  shadowColorAlpha?: number;
  shadowBlur?: number;
  shadowX?: number;
  shadowY?: number;
  /** Present only after the original markup was replaced with `svgMarkup` fields. */
  svgMarkup?: string;
  svgUseOriginal?: boolean;
  svgFillMode?: "solid" | "gradient";
  svgFillColor?: string;
  svgFillAlpha?: number;
  svgGradientColor?: string;
  svgGradientAlpha?: number;
  svgGradientAngle?: number;
  svgStrokeColor?: string;
  svgStrokeAlpha?: number;
  svgStrokeWidth?: number;
}

/** A placed bitmap/SVG: either an 工艺 device photo or a UI component. */
export interface SgueDeviceObject extends SgueBaseObject {
  kind: "device" | "ui";
  /** Image source: a /sites/... path or an inline data: URI. */
  src: string;
  /** Which library entry it came from, when applicable. */
  assetId?: string;
  /**
   * NORMALISED content box inside the image (0–1 fractions), straight from the
   * project file. The live hit-box is this box scaled to the object's size and
   * then grown by 6px on each side — that is why two devices with the same
   * image size can have different hit rectangles. Absent on UI entries, which
   * default to the full image.
   */
  contentBounds?: { x: number; y: number; w: number; h: number };
  /**
   * Which family the object belongs to. The wire format does not carry this
   * (it keeps both in `devices[]` and only sets a `ui` sub-object on UI ones),
   * but behaviour depends on it: 自动排布设备 moves PROCESS devices only and
   * leaves every `ui-demo-*` where it is.
   */
  role?: "process" | "ui";
  /**
   * 设备状态 — the five-swatch row the inspector shows for a selected device.
   * The live app reads `(Ht.status ?? 'original') === e`, so `original` is the
   * default and the other four paint a colour-matrix filter over the image.
   * (Requested by the inspector author; the wire/serialiser side is ours.)
   */
  status?: "original" | "red" | "green" | "yellow" | "gray";
  /**
   * UI style block, present on `kind: "ui"` objects. The wire format already
   * accepts a free-form `ui` record (`SgueDeviceWire.ui`), so this is the typed
   * view of the same field rather than a new one.
   */
  ui?: SgueUiStyle;
}

/**
 * The `ui.kind` a library entry stamps onto the object it creates.
 *
 * The live library declares one `kind` per entry and `ko` copies it verbatim
 * (bundle @417134). The eight categories map to their measured kinds:
 *
 *   背景 `background` (@382968)   动画素材 `animation` (@386104)
 *   边框 `panel`      (@391793)   按钮     `button`    (@393609)
 *   标签 `image`      (@400415)   图标     `image`     (@405895)
 *   文字 `text`/`label` (@405895) SVG 图标 `svg`       (@406481)
 *
 * 文字 is the only category whose entries disagree with each other — 普通文字
 * and 标题 are `text`, while 数据 and 标签 are `label` — so it needs the name.
 * The name rule stays scoped to that category, because `标签` is ALSO the name
 * of a kind-`image` entry in the 标签 category.
 *
 * Used by the two asset→object creation paths (ResourcePanel's card click and
 * CanvasScene's drop), which is what makes the panel open a text asset on the
 * 文字 tab instead of 样式.
 */
export function uiKindForAsset(name: string, category: string): NonNullable<SgueUiStyle["kind"]> {
  if (category === "文字") {
    return name === "数据" || name === "标签" ? "label" : "text";
  }
  const byCategory: Record<string, NonNullable<SgueUiStyle["kind"]>> = {
    背景: "background",
    动画素材: "animation",
    边框: "panel",
    按钮: "button",
    标签: "image",
    图标: "image",
    "SVG 图标": "svg",
  };
  return byCategory[category] ?? "panel";
}

/**
 * An animation overlay. Per the manufacturer guide an animation never replaces
 * a whole device — it covers a rectangle drawn on top of it.
 */
export interface SgueAnimationObject extends SgueBaseObject {
  kind: "animation";
  /** One of the 46 names in the 工艺 library's 动画组件 group. */
  type: string;
  /** Overlay rectangle in canvas units (the area the user dragged out). */
  region: { x: number; y: number; width: number; height: number };
  /** 速度 */
  speed: number;
  /** 色相旋转，度 */
  hue: number;
  /** 亮度，0–2 */
  brightness: number;
  direction: "forward" | "reverse";
  playing: boolean;
  /** Inline SVG of the animation, when it came from the library. */
  svg?: string;
  /* ---- fields present in the live `effects[]` wire entries */
  /** Base colour of the effect. */
  color?: string;
  /** Particle / bubble density. */
  density?: number;
  /** Displacement amplitude. */
  amplitude?: number;
  /** 液位 0–100 (liquid-level family only). */
  liquidLevel?: number;
  /** up | down (level family) · left | right (arrow family). */
  effectDirection?: "up" | "down" | "left" | "right";
  loop?: boolean;
  /** Normalised clip polygon inside `region`. */
  shapePoints?: { x: number; y: number }[];
  /**
   * Drops the semi-transparent background — the manufacturer guide's fix for
   * touch panels that render GIF alpha badly ("透明度拉到 100%").
   */
  removeTranslucentBackground?: boolean;
  /* ---- 背景液位组 (the `mixing` family only) */
  /**
   * 显示背景液位 — the tank backdrop behind the mixing liquid. Measured on the
   * live page as a three-field group: the toggle plus its two gradient stops.
   * (Requested by the inspector author, who reads the three controls off the
   * `mixing` family's parameter panel.)
   */
  showLiquidBackground?: boolean;
  /** 液位背景颜色 */
  liquidBackgroundColor?: string;
  /** 液位渐变颜色 */
  liquidBackgroundSecondaryColor?: string;
}

export interface SguePipeObject extends SgueBaseObject {
  kind: "pipe";
  /** The polyline. Geometry lives here — `d` is derived from it. */
  points: SguePoint[];
  style: SguePipeStyleParams;
  flow: SguePipeFlowParams;
  /**
   * Device ids this pipe snaps to. When `points` is EMPTY the live app routes
   * the pipe between the two device CENTRES (see `autoRoutePoints`), which is
   * how all four shipped pipes work.
   */
  fromId?: string;
  toId?: string;
  /**
   * @deprecated Read `style.cornerRadius` instead — the inspector writes there,
   * falling back to SGUE_SAMPLE_PIPE_RADII when it is undefined.
   */
  cornerRadius?: number;
  /**
   * End anchors for snapped pipes: {deviceId, u, v} where u/v are normalised
   * offsets inside the device box. The live app stores these so a pipe follows
   * its device when the device moves; without them a snapped pipe is frozen.
   */
  anchors?: { start?: SguePipeAnchor; end?: SguePipeAnchor };
  /** 整体大小 0.25–3 (the wire's `scale`); applied by recomputing `d`, not transform. */
  scale?: number;
  /**
   * PASS-THROUGH ONLY — we never read this field, and no branch may be added
   * for it (task-85, Lead ruling (A)).
   *
   * The live page writes `manual: true` when a pipe's point set became a
   * manual/route result (`os()` on draw, `Es()` on the 自动吸附设备 switch, the
   * drag/rotate/scale handlers, and `tr()` on copy). A bundle-wide scan finds
   * `".manual"` and `"manual="` at ZERO sites and all 11 `manual:` hits are
   * writes — so it drives no behaviour anywhere; it only has to survive a
   * load → save round trip. We therefore carry the wire value verbatim and hand
   * it back, exactly like `lockedOnWire` does for devices.
   */
  manual?: boolean;
  /**
   * Presence marker: the file's pipe carried an `autoSnap` key (`Ds`/`Es` write
   * it so a snapped pipe's re-route state is explicit). Only the presence
   * changes the bytes — the VALUE lives in `flow.snapToDevice`. Like `manual`,
   * this exists so a save can distinguish "the file had the key" from "we
   * derived the default", which is what keeps the shipped 30-key pipes (and the
   * 21,504 B default project) byte-identical.
   */
  autoSnapOnWire?: boolean;
}

/** Normalised attachment point on a device: `u`/`v` are 0–1 inside its box. */
export interface SguePipeAnchor {
  deviceId: string;
  u: number;
  v: number;
}

export interface SgueTextObject extends SgueBaseObject {
  kind: "text";
  content: string;
  fontSize: number;
  fontWeight: number;
  color: string;
  align: "start" | "middle" | "end";
}

/** A group is a named set of child ids; moving it moves its children. */
export interface SgueGroupObject extends SgueBaseObject {
  kind: "group";
  children: string[];
}

export type SgueObject =
  | SgueDeviceObject
  | SgueAnimationObject
  | SguePipeObject
  | SgueTextObject
  | SgueGroupObject;

/* --------------------------------------------------------------- factories */

/**
 * 自动排布设备 — the live grid, shared by BOTH callers.
 *
 * It lives here rather than in a panel because two different panels offer the
 * button (the inspector's and 工程库's). Two copies of this would drift apart;
 * one import cannot.
 *
 * Measured on the live page: a FIXED 3 columns, 290px across / 220px down from
 * 120,120 — and ONLY process devices move. UI objects stay put, and pipes are
 * not laid out at all (counting them produced a 4th column and shifted every
 * device down a row).
 */
export const SGUE_ARRANGE = {
  columns: 3,
  left: 120,
  top: 120,
  stepX: 290,
  stepY: 220,
} as const;

export function arrangeDevices(objects: readonly SgueObject[]): SgueObject[] {
  const movable = objects.filter((o) => o.kind === "device" && !o.locked && o.role !== "ui");
  const order = new Map(movable.map((o, index) => [o.id, index]));
  return objects.map((object) => {
    const index = order.get(object.id);
    if (index === undefined) return object;
    return {
      ...object,
      x: SGUE_ARRANGE.left + (index % SGUE_ARRANGE.columns) * SGUE_ARRANGE.stepX,
      y: SGUE_ARRANGE.top + Math.floor(index / SGUE_ARRANGE.columns) * SGUE_ARRANGE.stepY,
    };
  });
}

/**
 * 添加旧版文本 — the legacy text object the live page creates.
 *
 * Measured: 620,410 · 240×40 · 32px · `#eafcff` · 「请输入文字」 · opacity 1.
 * Shared by the same two callers as {@link arrangeDevices}.
 */
export function legacyTextObject(): SgueTextObject {
  return {
    id: nextObjectId("text"),
    kind: "text",
    name: "文本",
    x: 620,
    y: 410,
    width: 240,
    height: 40,
    rotation: 0,
    opacity: 1,
    locked: false,
    hidden: false,
    content: "请输入文字",
    fontSize: 32,
    fontWeight: 400,
    color: "#eafcff",
    align: "start",
  };
}

/* ---------------------------------------------------------------- project */

export interface SgueCanvas {
  width: number;
  height: number;
  /** Selected entry of SGUE_CANVAS_PRESETS, when the user picked one. */
  presetId?: string;
  /** Canvas backdrop image (uploaded or from the 背景 category). */
  background?: string;
}

export interface SgueProject {
  /** Bumped when the persisted shape changes. */
  version: number;
  canvas: SgueCanvas;
  /** ORDERED — array order is layer order (last = topmost). */
  objects: SgueObject[];
  /** Saved alongside so a reload restores the same view. */
  meta?: { name?: string; savedAt?: string };
}

export const SGUE_PROJECT_VERSION = 1;

export function emptyProject(canvas: SgueCanvas = { ...SGUE_CANVAS_DEFAULT }): SgueProject {
  return { version: SGUE_PROJECT_VERSION, canvas, objects: [] };
}

/* ---------------------------------------------------------------- helpers */

let idCounter = 0;
/** Stable-enough id for a freshly created object. */
export function nextObjectId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter.toString(36)}`;
}

/** Build a pipe path `d` from its point list, honouring rounded corners. */
export function pipePath(points: SguePoint[], radius = 10): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length - 1; i += 1) {
    const prev = points[i - 1];
    const cur = points[i];
    const next = points[i + 1];
    const inLen = Math.hypot(cur.x - prev.x, cur.y - prev.y);
    const outLen = Math.hypot(next.x - cur.x, next.y - cur.y);
    const r = Math.min(radius, inLen / 2, outLen / 2);
    if (r < 0.5) {
      d += ` L ${cur.x} ${cur.y}`;
      continue;
    }
    const inUx = (cur.x - prev.x) / (inLen || 1);
    const inUy = (cur.y - prev.y) / (inLen || 1);
    const outUx = (next.x - cur.x) / (outLen || 1);
    const outUy = (next.y - cur.y) / (outLen || 1);
    d += ` L ${cur.x - inUx * r} ${cur.y - inUy * r}`;
    d += ` Q ${cur.x} ${cur.y} ${cur.x + outUx * r} ${cur.y + outUy * r}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last.x} ${last.y}`;
  return d;
}

/**
 * Route a snapped pipe between two device CENTRES using the live app's
 * two-elbow orthogonal pattern. Verified against the shipped pipes:
 *   pipe-0 (215,225) → (505,200): cx=360 → (360,225) (360,200) ✓
 *   pipe-1 (505,200) → (855,255): cx=680 → (680,200) (680,255) ✓
 */
export function autoRoutePoints(from: SguePoint, to: SguePoint): SguePoint[] {
  const cx = (from.x + to.x) / 2;
  return [
    { x: from.x, y: from.y },
    { x: cx, y: from.y },
    { x: cx, y: to.y },
    { x: to.x, y: to.y },
  ];
}

/** Centre of a placed object, in canvas units. */
export function objectCentre(o: {
  x: number;
  y: number;
  width: number;
  height: number;
}): SguePoint {
  return { x: o.x + o.width / 2, y: o.y + o.height / 2 };
}

/**
 * Corner radii measured on the four shipped sample pipes. The project format
 * carries no cornerRadius field, so these were read off the rendered `d` arcs.
 */
export const SGUE_SAMPLE_PIPE_RADII: Record<string, number> = {
  "pipe-0": 12.5,
  "pipe-1": 22,
  "pipe-2": 15,
  "pipe-3": 22,
};

export function defaultPipeStyle(preset: SguePipePreset = "液体铺设"): SguePipeStyleParams {
  return {
    preset,
    style: "经典发光",
    color: "#64f0ff",
    innerColor: "#ffffff",
    innerWidth: 2,
    width: 5,
    cap: "round",
    baseOpacity: 0.44,
    innerOpacity: 1,
  };
}

export function defaultPipeFlow(): SguePipeFlowParams {  return {
    direction: "forward",
    state: "运行",
    speed: 1,
    speedGradient: 0,
    fillRatio: 1,
    tailFade: 0,
    glow: true,
    uniformSpeed: false,
    colorSegments: false,
    valveClosed: false,
    snapToDevice: true,
  };
}

/* ==================================================================
   Values below were extracted from the live site's own bundle
   (vendor/index-D5ygHA-v.js, un-minified) and cross-checked against
   getComputedStyle readings. See behavior/T4-pipeline.md §2.2, §4.2.
   ================================================================== */

/** The 8 medium presets with their real parameter table. */
export interface SguePipePresetEntry {
  /** Stable id used by the site's own data model. */
  id: "liquid" | "gas" | "steam" | "supply" | "return" | "chilled" | "sludge" | "chemical";
  /** Label shown in the UI (逐字). */
  label: SguePipePreset;
  /** Base stroke colour. */
  color: string;
  /** Inner / glow colour. */
  glow: string;
  width: number;
  speed: number;
  /** 0–1 */
  fillRatio: number;
  /** 流光长度 */
  flowLength: number;
  /** 流光密度 */
  flowDensity: number;
}

export const SGUE_PIPE_PRESET_TABLE: readonly SguePipePresetEntry[] = [
  { id: "liquid", label: "液体铺设", color: "#18c7e8", glow: "#64f0ff", width: 9, speed: 1, fillRatio: 1, flowLength: 22, flowDensity: 24 },
  { id: "gas", label: "气体", color: "#ffad1f", glow: "#ffd27a", width: 7, speed: 1.25, fillRatio: 0.72, flowLength: 12, flowDensity: 30 },
  { id: "steam", label: "蒸汽平台", color: "#ff584a", glow: "#ffaaa2", width: 8, speed: 0.86, fillRatio: 0.62, flowLength: 16, flowDensity: 36 },
  { id: "supply", label: "供水预设", color: "#149cff", glow: "#80d9ff", width: 9, speed: 1.05, fillRatio: 1, flowLength: 24, flowDensity: 22 },
  { id: "return", label: "回水预设", color: "#33c06a", glow: "#8ff0aa", width: 9, speed: 0.9, fillRatio: 0.95, flowLength: 20, flowDensity: 26 },
  { id: "chilled", label: "冷媒预设", color: "#6fd6ff", glow: "#d9f5ff", width: 8, speed: 0.78, fillRatio: 0.85, flowLength: 18, flowDensity: 30 },
  { id: "sludge", label: "污泥预设", color: "#7b6d4c", glow: "#c1aa69", width: 11, speed: 0.46, fillRatio: 0.78, flowLength: 28, flowDensity: 18 },
  { id: "chemical", label: "药剂预设", color: "#a86cff", glow: "#dbbcff", width: 7, speed: 1.35, fillRatio: 0.56, flowLength: 10, flowDensity: 18 },
] as const;

/** Stable ids of the 11 pipe styles, in UI order (labels are in SGUE_PIPE_STYLES). */
export const SGUE_PIPE_STYLE_IDS = [
  "classic",
  "glass",
  "metal",
  "realMetal",
  "lightMetal",
  "neon",
  "bubble",
  "whiteArrow",
  "blueArrow",
  "arrowline",
  "flat",
  "fresnelArrow",
  "frostedArrow",
  "glassBlock",
  "fresnelChevron",
] as const;
export type SguePipeStyleId = (typeof SGUE_PIPE_STYLE_IDS)[number];

/** 运行状态 — five real values, not a boolean. */
export const SGUE_FLOW_STATES = [
  { id: "running", label: "运行", factor: 1 },
  { id: "starting", label: "启动", factor: 0.58 },
  { id: "stopping", label: "停止过程", factor: 0.34 },
  { id: "paused", label: "暂停", factor: 0 },
  { id: "stopped", label: "停止", factor: 0 },
] as const;
export type SgueFlowStateId = (typeof SGUE_FLOW_STATES)[number]["id"];

/**
 * Parameters the live inspector exposes that were missing from earlier notes.
 * All optional so existing call sites keep compiling.
 */
export interface SguePipeExtraParams {
  /** 拐角圆滑度 — 0..80, default 22. Drives the rounded polyline. */
  cornerRadius?: number;
  /** 流光长度 */
  flowLength?: number;
  /** 流光密度 */
  flowDensity?: number;
  /** 首端渐隐 0..45 */
  headFade?: number;
  /** 尾端渐隐 0..45 */
  tailFadePx?: number;
  styleId?: SguePipeStyleId;
  stateId?: SgueFlowStateId;
}

/** Export size ceiling enforced by the live app. */
export const SGUE_MAX_EXPORT_SIZE = 2000;

/**
 * Status-bar messages. The left half of the status bar is the live page's ONLY
 * user-feedback channel — every action rewrites it, so these strings are part
 * of the behaviour, not decoration. All verbatim from the live DOM.
 */
export const SGUE_STATUS_DEFAULT = "从左侧拖入 UI 素材，与设备、管线自由组合";
export const SGUE_STATUS_LOCKED_DELETE = "图层包含锁定对象，请先解锁";
export function statusAdded(name: string): string {
  return `已添加 ${name}`;
}
export function statusDeleted(count: number): string {
  return `已删除 ${count} 个所选对象`;
}
export function statusCanvasSize(width: number, height: number): string {
  return `画布尺寸已设置为 ${width} × ${height}`;
}

/**
 * The live project file's top-level shape, read back from a real
 * 「保存工程 JSON」 download (behavior/saved-project.json):
 *   { app: 'industrial-config-editor', version: 1,
 *     devices, pipes, effects, texts, layerOrder, backgroundSrc, canvasSize }
 * Our SgueProject maps onto it: `objects` <-> the four typed arrays plus
 * `layerOrder`, `canvas.width/height` <-> `canvasSize`.
 */
export const SGUE_PROJECT_APP_ID = "industrial-config-editor";

/* ==================================================================
   The wire format — a field-for-field mirror of a real project file
   downloaded from the live app (behavior/samples/saved-project.json).
   Our in-memory model nests style/flow for readability; `project-json.ts`
   maps between the two, so the clone can open and save the REAL format.
   ================================================================== */

/** A pipe exactly as it appears in the saved JSON — all 32 fields. */
export interface SguePipeWire {
  id: string;
  /** Optional custom name when the user renames a pipe in the inspector. */
  name?: string;
  /**
   * Id of the device this end snaps to. OPTIONAL on the wire (H80-a): the live
   * copy handler deletes both keys (`from: void 0, to: void 0` — bundle @468197
   * `tr()`), and a saved copy really has neither (…232308: 29 keys). Only a
   * free-drawn pipe lacks them; a device-to-device pipe carries both.
   */
  from?: string;
  to?: string;
  /** Free-drawn polyline; EMPTY means "route between from/to automatically". */
  points: SguePoint[];
  /** Medium preset id: liquid | gas | steam | supply | return | chilled | sludge | chemical */
  kind: string;
  /** Visual style id: classic | glass | metal | realMetal | lightMetal | neon | bubble | whiteArrow | blueArrow | arrowline | flat */
  style: string;
  color: string;
  /** Glow COLOUR (not a boolean). */
  glow: string;
  innerColor: string;
  /** Optional on the wire too — see SguePipeStyleParams.innerWidth. */
  innerWidth?: number;
  innerOpacity: number;
  width: number;
  /** Base-layer opacity. */
  opacity: number;
  speed: number;
  flowDirection: "forward" | "reverse";
  flowState: string;
  /** 流速渐变 */
  speedRamp: number;
  fillRatio: number;
  /** 虚线箭头间距 */
  arrowSpacing: number;
  /** 流光长度 */
  flowLength: number;
  /** 流光密度 */
  flowDensity: number;
  /** 首端渐隐 */
  fadeStart: number;
  /** 尾端渐隐 */
  fadeEnd: number;
  lineCap: SgueLineCap;
  /**
   * 拐角圆滑度. OPTIONAL on the wire (H94): a drawn pipe always carries it
   * (`os()` writes 22, or 40 for the two metal styles), while an imported
   * device-to-device pipe has no such key at all — all 79 sampled corpus files
   * keep their four shipped pipes at exactly 30 keys, and the only files whose
   * drawn pipe has it are the ones where a pipe was actually drawn. It sits
   * directly AFTER `lineCap`, i.e. 22nd of the 33-key drawn form.
   */
  cornerRadius?: number;
  /** 管线颜色分段 */
  segmentColor: string;
  segmentSplit: number;
  /** 多段统一速度 */
  unifiedSpeed: boolean;
  /** 阀门位置 4–96 */
  valvePosition: number;
  rotation: number;
  /** 整体大小 */
  scale: number;
  /** 流光效果 — the boolean behind the 「流光效果」 switch. */
  animated: boolean;
  /**
   * The four keys the live writer appends AFTER `animated`, each only when the
   * object actually carries it (task-85 / H80). `manual` is a pass-through
   * marker, `autoSnap` is the snapped-routing flag, and the two anchors are
   * `{deviceId, u, v}` in device-local normalised space. `null` is a real wire
   * value (the hit test missed that end) — `Ds()` writes both keys whenever it
   * runs, so presence and value are tracked separately.
   */
  manual?: boolean;
  autoSnap?: boolean;
  startAnchor?: SguePipeAnchor | null;
  endAnchor?: SguePipeAnchor | null;
}

/** A device/UI entry as it appears in the saved JSON. */
export interface SgueDeviceWire {
  id: string;
  name: string;
  src: string;
  x: number;
  y: number;
  /** The live format uses w/h, not width/height. */
  w: number;
  h: number;
  rotation: number;
  contentBounds?: unknown;
  /** Present on UI-library entries (text style lives here). */
  ui?: Record<string, unknown> | SgueUiStyle;
  /** 修复批 52（变更 B）：设备状态标记；"original" 是合法值。 */
  status?: "original" | "red" | "green" | "yellow" | "gray";
}

/** An animation entry as it appears in the saved JSON's `effects[]`. */
export interface SgueEffectWire {
  id: string;
  /** Animation type key (level / fan / bubble / …). */
  kind: string;
  x: number;
  y: number;
  /** The wire uses w/h, like devices. */
  w: number;
  h: number;
  speed: number;
  color: string;
  opacity: number;
  density: number;
  amplitude: number;
  /** 液位 0–100 */
  liquidLevel: number;
  effectDirection: string;
  loop: boolean;
  rotation: number;
  /** Normalised clip polygon. */
  shapePoints: { x: number; y: number }[];
  removeTranslucentBackground: boolean;
  /** 修复批 52：背景液位开关（活站源头会写；我方曾整键丢弃）。 */
  showLiquidBackground?: boolean;
  /** 修复批 52：背景液位主色（活站写在 'removeTranslucentBackground' 之后）。 */
  liquidBackgroundColor?: string;
  /** 修复批 52：背景液位副色（活站写在同一段末尾）。 */
  liquidBackgroundSecondaryColor?: string;
}

/** The saved project file's top-level shape. */
export interface SgueProjectWire {
  app: string;
  version: number;
  savedAt?: string;
  devices: SgueDeviceWire[];
  pipes: SguePipeWire[];
  effects: SgueEffectWire[];
  texts: unknown[];
  /** Layer order is a SEPARATE list of {kind, id} — it is not array order. */
  layerOrder: { kind: string; id: string; members?: string[] }[];
  backgroundSrc: string | null;
  canvasSize: { width: number; height: number };
}
