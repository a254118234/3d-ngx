import type { SguePoint } from "./model";

export const SGUE_ANIMATION_FAMILIES = [
  "level",
  "liquidBody",
  "bubbles",
  "drops",
  "rotate",
  "flow",
  "pulse",
  "flame",
  "mechanical",
  "filter",
  "arrow",
] as const;
export type SgueAnimationFamily = (typeof SGUE_ANIMATION_FAMILIES)[number];

export interface SgueAnimationFamilyMeta {
  id: SgueAnimationFamily;
  label: string;
  summary: string;
}

export const SGUE_ANIMATION_FAMILY_META: readonly SgueAnimationFamilyMeta[] = [
  { id: "level", label: "液位类", summary: "液面高度由 liquidLevel 决定，升降方向由 effectDirection 决定" },
  { id: "liquidBody", label: "液体体内运动类", summary: "罐内旋涡 / 搅拌 / 沸腾 / 泡沫 / 浑浊，共用液体主体 + 可选层" },
  { id: "bubbles", label: "上升粒子类", summary: "气泡 / 粒子 / 蒸汽 / 烟气 / 喷雾自下而上升起" },
  { id: "drops", label: "下落液滴类", summary: "液滴 / 喷淋 / 加药 / 反冲洗自上而下坠落" },
  { id: "rotate", label: "旋转类", summary: "叶轮 / 风扇 / 齿轮 / 刮泥臂绕中心匀速旋转" },
  { id: "flow", label: "流动类", summary: "多条流道上的虚线流动与物料输送" },
  { id: "pulse", label: "脉动类", summary: "同心环 / 呼吸发光 / 呼吸变色" },
  { id: "flame", label: "火焰类", summary: "多层火舌上升 + 抖动" },
  { id: "mechanical", label: "往复类", summary: "叶片开合 / 压紧松开的直线往复" },
  { id: "filter", label: "渗透类", summary: "膜层 + 穿过膜层的渗透点" },
  { id: "arrow", label: "箭头类", summary: "沿 effectDirection 移动的箭头链" },
] as const;

export interface SgueAnimationDef {
  /** The wire `kind` — also the stable id used by the library button. */
  key: string;
  /** 逐字 copied from the live button label. */
  name: string;
  family: SgueAnimationFamily;
  /** lucide icon name used by the live library button (UI only, not artwork). */
  icon: string;
  /** Default colour from the live table. */
  color: string;
  /** Default speed (multiplier; the wire stores this in `speed`). */
  speed: number;
  /** Default 密度 — particle / lane / blade count. */
  density: number;
  /** Default 幅度 — displacement in canvas units. */
  amplitude: number;
}

/**
 * Per-type knobs consumed by the renderers. Kept beside the 46 rows so a
 * renderer stays generic: `blades: 4` is what makes 四叶风机 four-leafed.
 */
export interface SgueAnimationTuning {
  /** rotate: blade/teeth count. */
  blades?: number;
  /** rotate: draw a second, counter-rotating gear ring. */
  meshed?: boolean;
  /** rotate: draw the arm-and-blade scraper shape instead of a fan hub. */
  arm?: boolean;
  /** flow: number of lanes. */
  lanes?: number;
  /** flow: draw discrete pellets instead of a dashed stream. */
  pellets?: boolean;
  /** flow: draw chevrons instead of bars. */
  chevrons?: boolean;
  /** bubbles/drops: soft blurred body (steam, smoke, spray). */
  soft?: boolean;
  /** bubbles/drops: warm rising wisps instead of round particles. */
  wisps?: boolean;
  /** drops: draw a nozzle / dosing head at the top. */
  nozzle?: boolean;
  /** drops: continuous stream instead of discrete drops. */
  stream?: boolean;
  /** liquidBody: swirling arc count (0 = none). */
  swirl?: number;
  /** liquidBody: foam cap on the surface. */
  foam?: boolean;
  /** liquidBody: haze overlay that pulses (浑渞度). */
  haze?: boolean;
  /** liquidBody: rising bubbles inside the body. */
  innerBubbles?: boolean;
  /** pulse: concentric expanding rings instead of a breathing glow. */
  rings?: number;
  /** pulse: rotating beam count (紫外线). */
  beams?: number;
  /** pulse: colour cycles through the hue wheel (盘管冷热). */
  hueCycle?: boolean;
  /** flame: fire-tongue count. */
  tongues?: number;
  /** mechanical: blades per leaf pair. */
  leaves?: number;
  /** filter: permeating dot count multiplier. */
  permeate?: number;
  /** level: wave crest count on the surface. */
  crests?: number;
}

/* ------------------------------------------------------------- 46 条数据 */
/* color / speed / density / amplitude: verbatim from the live DOM.          */

export const SGUE_ANIMATIONS: readonly SgueAnimationDef[] = [
  { key: "compressorRotor", name: "空压齿轮转动", family: "rotate", icon: "fan", color: "#a9c5d6", speed: 1, density: 6, amplitude: 8 },
  { key: "liquidDraw", name: "液体绘制", family: "flow", icon: "waves-horizontal", color: "#24bddd", speed: 0.7, density: 6, amplitude: 7 },
  { key: "liquidFall", name: "液体流下", family: "drops", icon: "droplets", color: "#52dfff", speed: 1, density: 5, amplitude: 8 },
  { key: "particles", name: "粒子效果", family: "bubbles", icon: "circle-dot", color: "#52e5ff", speed: 1, density: 7, amplitude: 12 },
  { key: "liquid", name: "液面波动", family: "level", icon: "waves-horizontal", color: "#20cfff", speed: 1, density: 5, amplitude: 10 },
  { key: "level", name: "液位升降", family: "level", icon: "droplets", color: "#20cfff", speed: 0.8, density: 5, amplitude: 8 },
  { key: "tankFill", name: "储罐填充/排空", family: "level", icon: "droplets", color: "#20cfff", speed: 0.75, density: 5, amplitude: 7 },
  { key: "vortex", name: "罐内液体旋涡", family: "liquidBody", icon: "rotate-ccw", color: "#34d8ff", speed: 1.2, density: 7, amplitude: 14 },
  { key: "mixing", name: "搅拌混合", family: "liquidBody", icon: "rotate-ccw", color: "#58e6ff", speed: 1.25, density: 7, amplitude: 14 },
  { key: "filterMix", name: "混合过滤渗透", family: "filter", icon: "sparkles", color: "#8ee85a", speed: 0.9, density: 8, amplitude: 10 },
  { key: "boiling", name: "反应釜沸腾", family: "liquidBody", icon: "circle-dot", color: "#65ecff", speed: 1.35, density: 9, amplitude: 15 },
  { key: "foam", name: "泡沫堆积", family: "liquidBody", icon: "circle-dot", color: "#dffaff", speed: 0.8, density: 8, amplitude: 10 },
  { key: "overflow", name: "溢流动画", family: "level", icon: "droplets", color: "#43dfff", speed: 1.1, density: 7, amplitude: 12 },
  { key: "pressure", name: "压力脉动", family: "pulse", icon: "flame", color: "#ffcf5a", speed: 1.15, density: 6, amplitude: 14 },
  { key: "coolingFan", name: "冷却塔风扇", family: "rotate", icon: "fan", color: "#66e8ff", speed: 1.25, density: 6, amplitude: 10 },
  { key: "towerSpray", name: "冷却塔喷淋", family: "drops", icon: "droplets", color: "#55dfff", speed: 1.2, density: 9, amplitude: 10 },
  { key: "condenserHeat", name: "冷凝器热气流", family: "bubbles", icon: "wind", color: "#ff8654", speed: 1.05, density: 7, amplitude: 15 },
  { key: "ahuWheel", name: "AHU风轮旋转", family: "rotate", icon: "fan", color: "#7de8ff", speed: 1.3, density: 8, amplitude: 9 },
  { key: "ductAir", name: "风管送风粒子", family: "flow", icon: "move", color: "#78dcff", speed: 1.45, density: 8, amplitude: 8 },
  { key: "damper", name: "风阀叶片开合", family: "mechanical", icon: "waves-horizontal", color: "#d9f5ff", speed: 0.9, density: 5, amplitude: 16 },
  { key: "coilTemp", name: "盘管冷热变化", family: "pulse", icon: "waves-horizontal", color: "#45cfff", speed: 0.85, density: 6, amplitude: 12 },
  { key: "chilledWater", name: "冷冻/冷却水流动", family: "flow", icon: "droplets", color: "#38cfff", speed: 1.15, density: 7, amplitude: 9 },
  { key: "hvacAir", name: "空调冷热气流", family: "flow", icon: "wind", color: "#64dfff", speed: 1.2, density: 8, amplitude: 13 },
  { key: "screenLoop", name: "格栅循环", family: "flow", icon: "move", color: "#8fd7ff", speed: 0.9, density: 6, amplitude: 10 },
  { key: "screenWaste", name: "栅渣输送", family: "flow", icon: "move", color: "#c1a15d", speed: 1.05, density: 8, amplitude: 8 },
  { key: "aeration", name: "曝气池气泡", family: "bubbles", icon: "droplets", color: "#7eeaff", speed: 1.2, density: 10, amplitude: 12 },
  { key: "scraper", name: "刮泥机旋转", family: "rotate", icon: "move", color: "#d5c08a", speed: 0.72, density: 5, amplitude: 10 },
  { key: "sludgeDosing", name: "沉降加药滴落", family: "drops", icon: "droplets", color: "#b784ff", speed: 0.86, density: 7, amplitude: 10 },
  { key: "backwash", name: "反冲洗", family: "drops", icon: "droplets", color: "#50dcff", speed: 1.35, density: 9, amplitude: 13 },
  { key: "membraneFilter", name: "膜过滤渗透", family: "filter", icon: "droplets", color: "#8ee85a", speed: 0.95, density: 8, amplitude: 9 },
  { key: "filterPress", name: "压滤机压紧/松开", family: "mechanical", icon: "move", color: "#d9f5ff", speed: 0.65, density: 6, amplitude: 18 },
  { key: "uvDisinfection", name: "紫外线消毒", family: "pulse", icon: "sparkles", color: "#9d76ff", speed: 1.1, density: 7, amplitude: 11 },
  { key: "turbidity", name: "浑浊度变化", family: "liquidBody", icon: "circle-dot", color: "#bca36c", speed: 0.78, density: 9, amplitude: 12 },
  { key: "bubbles", name: "气泡动画", family: "bubbles", icon: "circle-dot", color: "#74e8ff", speed: 1, density: 7, amplitude: 8 },
  { key: "steam", name: "蒸汽动画", family: "bubbles", icon: "wind", color: "#e8f7ff", speed: 0.8, density: 6, amplitude: 12 },
  { key: "heat", name: "热辐射", family: "pulse", icon: "flame", color: "#ff743d", speed: 1.1, density: 5, amplitude: 10 },
  { key: "drops", name: "液滴下落", family: "drops", icon: "droplets", color: "#38cfff", speed: 1.2, density: 6, amplitude: 8 },
  { key: "cloverFan", name: "四叶风机", family: "rotate", icon: "fan", color: "#cde9ec", speed: 1.2, density: 4, amplitude: 8 },
  { key: "fan", name: "风机动画", family: "rotate", icon: "fan", color: "#50dcff", speed: 1.2, density: 5, amplitude: 8 },
  { key: "stirrer", name: "搅拌动画", family: "rotate", icon: "rotate-ccw", color: "#55e6ff", speed: 1.1, density: 6, amplitude: 12 },
  { key: "fire", name: "火焰动画", family: "flame", icon: "flame", color: "#ff5a24", speed: 1.1, density: 7, amplitude: 14 },
  { key: "airflow", name: "风速动画", family: "flow", icon: "wind", color: "#35bfff", speed: 1.4, density: 7, amplitude: 10 },
  { key: "spray", name: "喷雾动画", family: "bubbles", icon: "sparkles", color: "#dff7ff", speed: 1.1, density: 8, amplitude: 14 },
  { key: "smoke", name: "烟气扩散", family: "bubbles", icon: "wind", color: "#a9bdc9", speed: 0.8, density: 7, amplitude: 16 },
  { key: "material", name: "物料输送", family: "flow", icon: "move", color: "#e5ad48", speed: 1.2, density: 8, amplitude: 8 },
  { key: "arrow", name: "箭头动画", family: "arrow", icon: "arrow-up", color: "#18bfff", speed: 1, density: 5, amplitude: 10 },
] as const;

/** Per-type renderer knobs. Everything omitted falls back to the family default. */
export const SGUE_ANIMATION_TUNING: Readonly<Record<string, SgueAnimationTuning>> = {
  compressorRotor: { blades: 10, meshed: true },
  liquidDraw: { lanes: 3, chevrons: true },
  liquidFall: { stream: true, nozzle: true },
  particles: { soft: false },
  liquid: { crests: 3 },
  level: { crests: 2 },
  tankFill: { crests: 2 },
  vortex: { swirl: 3, innerBubbles: false },
  mixing: { swirl: 2, innerBubbles: true },
  filterMix: { permeate: 2 },
  boiling: { swirl: 1, innerBubbles: true, foam: true },
  foam: { foam: true, innerBubbles: true },
  overflow: { crests: 4, stream: true },
  pressure: { rings: 4 },
  coolingFan: { blades: 6 },
  towerSpray: { nozzle: true, soft: true },
  condenserHeat: { wisps: true, soft: true },
  ahuWheel: { blades: 8 },
  ductAir: { lanes: 3, chevrons: true },
  damper: { leaves: 2 },
  coilTemp: { rings: 2, hueCycle: true },
  chilledWater: { lanes: 3 },
  hvacAir: { lanes: 2, chevrons: true },
  screenLoop: { lanes: 4, pellets: true },
  screenWaste: { lanes: 2, pellets: true },
  aeration: { soft: false },
  scraper: { arm: true, blades: 3 },
  sludgeDosing: { nozzle: true },
  backwash: { nozzle: true, soft: true },
  membraneFilter: { permeate: 3 },
  filterPress: { leaves: 2 },
  uvDisinfection: { beams: 6, rings: 3 },
  turbidity: { haze: true, innerBubbles: true },
  bubbles: {},
  steam: { soft: true, wisps: true },
  heat: { rings: 3 },
  drops: {},
  cloverFan: { blades: 4 },
  fan: { blades: 6 },
  stirrer: { swirl: 2, blades: 4 },
  fire: { tongues: 3 },
  airflow: { lanes: 3, chevrons: true },
  spray: { soft: true },
  smoke: { soft: true, wisps: true },
  material: { lanes: 2, pellets: true },
  arrow: { chevrons: true },
};

/* ---------------------------------------------------------- defaults / IO */

/** Wire defaults read back from a real 「液位升降」 effect (FACTS §E4). */
export const SGUE_EFFECT_DEFAULTS = {
  opacity: 0.82,
  liquidLevel: 65,
  effectDirection: "up",
  loop: true,
  rotation: 0,
  removeTranslucentBackground: false,
} as const;

export type SgueEffectDirection = "up" | "down" | "left" | "right";

/** Unit square — the wire's only observed `shapePoints` value. */
export const SGUE_EFFECT_UNIT_SHAPE: readonly SguePoint[] = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
] as const;

/** Fallback when a stored `kind` is not one of the 46 (never throw on load). */
export const SGUE_ANIMATION_FALLBACK_KEY = "particles";

/**
 * Base loop length before `speed` is applied. INFERRED, not measured: the live
 * 「液位升降」 GIF export is 30 frames × 70 ms = 2.1 s and that effect carries
 * `speed: 0.8`, so `1.6 / 0.8 = 2.0 s` lands on the observed loop length.
 */
export const SGUE_ANIMATION_BASE_SECONDS = 1.6;

const BY_KEY = new Map(SGUE_ANIMATIONS.map((a) => [a.key, a]));
const BY_NAME = new Map(SGUE_ANIMATIONS.map((a) => [a.name, a]));

/** Look a type up by stable key (`level`) or by label (`液位升降`). */
export function findAnimationDef(typeOrName: string | undefined): SgueAnimationDef | undefined {
  if (!typeOrName) return undefined;
  return BY_KEY.get(typeOrName) ?? BY_NAME.get(typeOrName);
}

export function animationFamilyOf(typeOrName: string | undefined): SgueAnimationFamily {
  return findAnimationDef(typeOrName)?.family ?? "bubbles";
}

/** The wire shape stored in `effects[]`, plus the model's own field names. */
export interface SgueAnimationEffectInput {
  id?: string;
  name?: string;
  /** Animation type — the wire's `kind`, or the Chinese label. */
  kind?: string;
  type?: string;
  /* rectangle: the wire uses x/y/w/h, the model uses x/y/width/height */
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  width?: number;
  height?: number;
  region?: { x?: number; y?: number; width?: number; height?: number };
  speed?: number;
  color?: string;
  opacity?: number;
  rotation?: number;
  hue?: number;
  brightness?: number;
  /** Animation play direction; mapped onto CSS `animation-direction`. */
  direction?: "forward" | "reverse";
  playing?: boolean;
  density?: number;
  amplitude?: number;
  liquidLevel?: number;
  effectDirection?: SgueEffectDirection;
  loop?: boolean;
  shapePoints?: SguePoint[];
  removeTranslucentBackground?: boolean;
  /** Inline artwork, when a caller supplies it instead of procedural drawing. */
  svg?: string;
}

/** Everything a renderer needs, with every optional field resolved. */
export interface SgueAnimationParams {
  id: string;
  key: string;
  label: string;
  family: SgueAnimationFamily;
  tuning: SgueAnimationTuning;
  /** The type string as stored, when it did not match any of the 46. */
  unknownType?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  opacity: number;
  rotation: number;
  hue: number;
  brightness: number;
  speed: number;
  density: number;
  amplitude: number;
  liquidLevel: number;
  effectDirection: SgueEffectDirection;
  loop: boolean;
  playing: boolean;
  reverse: boolean;
  removeTranslucentBackground: boolean;
  shapePoints: SguePoint[];
  /** Loop length in seconds, derived from `speed`. */
  durationSeconds: number;
  svg?: string;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));
const num = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);

/** `speed` → loop length. Higher speed = shorter loop, exactly like the pipes. */
export function animationDurationSeconds(speed: number): number {
  return SGUE_ANIMATION_BASE_SECONDS / clamp(speed, 0.05, 10);
}

/**
 * Values of `kind` that describe the OBJECT, not the animation type. The model
 * uses `kind: "animation"` for the object, while the wire format uses `kind`
 * for the animation type — so a caller may hand us either.
 */
const RESERVED_KINDS = new Set(["animation", "effect"]);

/**
 * Resolve any stored / hand-built effect into render-ready parameters.
 * Never throws: an unknown type degrades to the fallback family so a project
 * file from a newer build still renders.
 *
 * The type is looked up in `kind` → `type` → `name` order, skipping the
 * reserved object-kind words, so both of these work:
 *   { kind: "level" }                       // wire format
 *   { kind: "animation", type: "液位升降" }  // our model's shape
 */
export function normalizeAnimationEffect(effect: SgueAnimationEffectInput): SgueAnimationParams {
  const candidates = [effect.kind, effect.type, effect.name].filter(
    (v): v is string => typeof v === "string" && v.length > 0 && !RESERVED_KINDS.has(v),
  );
  const def = candidates.map(findAnimationDef).find((d): d is SgueAnimationDef => Boolean(d));
  const requested = candidates[0];
  const key = def?.key ?? SGUE_ANIMATION_FALLBACK_KEY;
  const fallbackDef = BY_KEY.get(key) as SgueAnimationDef;
  const tuning = SGUE_ANIMATION_TUNING[key] ?? {};
  const region = effect.region ?? {};
  const x = num(effect.x, num(region.x, 0));
  const y = num(effect.y, num(region.y, 0));
  const width = num(effect.width, num(effect.w, num(region.width, 240)));
  const height = num(effect.height, num(effect.h, num(region.height, 160)));
  const speed = num(effect.speed, def?.speed ?? fallbackDef.speed);
  const ramp = def ?? fallbackDef;
  const shape = Array.isArray(effect.shapePoints) && effect.shapePoints.length >= 3
    ? effect.shapePoints.map((p) => ({ x: num(p?.x, 0), y: num(p?.y, 0) }))
    : SGUE_EFFECT_UNIT_SHAPE.map((p) => ({ ...p }));
  return {
    id: effect.id ?? "effect",
    key,
    label: def?.name ?? ramp.name,
    family: def?.family ?? fallbackDef.family,
    tuning,
    unknownType: def ? undefined : requested,
    x,
    y,
    width: Math.max(1, width),
    height: Math.max(1, height),
    color: effect.color ?? ramp.color,
    opacity: clamp(num(effect.opacity, SGUE_EFFECT_DEFAULTS.opacity), 0, 1),
    rotation: num(effect.rotation, SGUE_EFFECT_DEFAULTS.rotation),
    hue: num(effect.hue, 0),
    brightness: clamp(num(effect.brightness, 1), 0, 2),
    speed: clamp(speed, 0.05, 10),
    density: clamp(Math.round(num(effect.density, ramp.density)), 1, 24),
    amplitude: clamp(num(effect.amplitude, ramp.amplitude), 0, 64),
    liquidLevel: clamp(num(effect.liquidLevel, SGUE_EFFECT_DEFAULTS.liquidLevel), 0, 100),
    effectDirection: effect.effectDirection ?? SGUE_EFFECT_DEFAULTS.effectDirection,
    loop: effect.loop ?? SGUE_EFFECT_DEFAULTS.loop,
    playing: effect.playing ?? true,
    reverse: effect.direction === "reverse",
    removeTranslucentBackground: effect.removeTranslucentBackground ?? SGUE_EFFECT_DEFAULTS.removeTranslucentBackground,
    shapePoints: shape,
    durationSeconds: animationDurationSeconds(speed),
    svg: effect.svg,
  };
}

/**
 * Build one effect per animation type — the fixture the render check walks.
 * Laid out in a grid so all 46 fit on one 1400×820 canvas.
 */
export function createAnimationShowcase(options?: {
  canvasWidth?: number;
  canvasHeight?: number;
  columns?: number;
  cellWidth?: number;
  cellHeight?: number;
}): SgueAnimationEffectInput[] {
  const canvasWidth = options?.canvasWidth ?? 1400;
  const canvasHeight = options?.canvasHeight ?? 820;
  const columns = options?.columns ?? 8;
  const cellWidth = options?.cellWidth ?? canvasWidth / columns;
  const cellHeight = options?.cellHeight ?? cellWidth * 0.75;
  const gapX = cellWidth * 0.12;
  const gapY = cellHeight * 0.12;
  return SGUE_ANIMATIONS.map((def, i) => {
    const col = i % columns;
    const row = Math.floor(i / columns);
    const w = cellWidth - gapX;
    const h = cellHeight - gapY;
    return {
      id: `showcase-${def.key}`,
      kind: def.key,
      name: def.name,
      x: col * cellWidth + gapX / 2,
      y: row * cellHeight + gapY / 2,
      w,
      h,
      color: def.color,
      speed: def.speed,
      density: def.density,
      amplitude: def.amplitude,
      opacity: SGUE_EFFECT_DEFAULTS.opacity,
      liquidLevel: SGUE_EFFECT_DEFAULTS.liquidLevel,
      effectDirection: SGUE_EFFECT_DEFAULTS.effectDirection,
      loop: SGUE_EFFECT_DEFAULTS.loop,
      rotation: 0,
      shapePoints: SGUE_EFFECT_UNIT_SHAPE.map((p) => ({ ...p })),
      removeTranslucentBackground: false,
    };
  }).filter((_, i) => {
    const row = Math.floor(i / columns);
    return row * cellHeight < canvasHeight;
  });
}

/** Counts per family — used by the report and by the layer's own bookkeeping. */
export function animationFamilyCounts(): Record<SgueAnimationFamily, number> {
  const out = {} as Record<SgueAnimationFamily, number>;
  for (const f of SGUE_ANIMATION_FAMILIES) out[f] = 0;
  for (const a of SGUE_ANIMATIONS) out[a.family] += 1;
  return out;
}
