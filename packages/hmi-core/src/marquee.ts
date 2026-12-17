/**
 * marquee.ts — 框选命中判定，**逐字移植线上原站的规则**。
 *
 * 原站是单包 Vite 应用：HTML 里只有一个 `<script src="/assets/index-D5ygHA-v.js">`
 * （无 `_buildManifest` / `buildId`），框选逻辑就在那个包内。以下偏移量指
 * `vendor/index-D5ygHA-v.js`（= 线上同一 URL，长度一致）里的**字符偏移**，
 * 可用 `tools/extract/d1-fetch-chunks.cjs` 重新抓取复核：
 *
 *  · `qn(e)`        @465029 —— 框选命中判定（图层框选），遍历候选并逐类判定；
 *  · `Ws(e,t,n)`    @585237 —— **判定核心**：面积重叠率 ≥ n；
 *  · `Js(e,t=0)`    @585970 —— 把 `{x,y,w,h}` 绕自己的中心按 `rotation` 转成 AABB；
 *  · `Ns(e,t)`      @533621 —— 管线盒：折线包围盒四边各外扩 `e.width + 34`，再夹进画布；
 *  · `layer-selection-draft` @503251 —— 拖拽中画出的草稿框（`rect` 的 x/y/width/height
 *    就是本模块收到的那两个角点算出的矩形，**没有内缩或外扩**）。
 *
 * `qn` 的实质（压缩后单行，这里按语义重排；三条分支的 `locked` 判据逐字取自
 * 包内原文，见下）：
 *
 * ```js
 * let t = Us(e.start, e.current);                 // 两个画布点 ⇒ 矩形
 * let n = (t.w < 4 && t.h < 4) ? [] : A.filter(e => {
 *   if (e.kind === 'device') {                    // 设备 / UI 素材同属这一类
 *     let n = E.find(t => t.id === e.id);
 *     return !n || n.locked || n.hidden ? false : Ws(t, Js(n, 0), 0.6)
 *   }
 *   if (e.kind === 'effect') {                    // 动画区域：⛔ 不看 locked / hidden
 *     let n = P.find(t => t.id === e.id);
 *     return n ? Ws(t, Js(n, 0), 0.6) : false
 *   }
 *   let n = O.find(t => t.id === e.id);           // 管线：⛔ 同样不看 locked / hidden
 *   return n ? Ws(t, Ns(n, E), 0.6) : false
 * });
 * ```
 *
 * **`locked` 只对 device 分支生效**（`修复批10` 实测复核，20261003）：仓库内这份
 * `vendor/index-D5ygHA-v.js` 实测 `function qn(e)` @464194，三个分支分别在
 * @464368（device，逐字含 `n.locked || n.hidden`）、@464445（effect）、
 * @464503（管线）—— 后两者**没有**任何 `locked` / `hidden` 判断。⚠ 上面列的老锚点
 * （如 `@465029`）与仓库这份副本有 ~835 字符的偏移，按 @464194 起算为准。
 *
 * ## 为什么这次是「模型盒」而不是「命中矩形」
 *
 * 线上每个设备是一组两个元素：一个 `rect`（`fill/stroke:transparent`、
 * `pointer-events:all`，device-2 实测 `777,210,156×87`）与一个 `image`
 * （`pointer-events:none`，device-2 实测 `780,180,150×150`）。**前者只负责接指针，
 * 不参与框选**：`Ws` 的参考盒是 `Js(n,0)`，其中 `n` 取自模型表 `E`，其
 * `x/y/width/height` 正是 **150×150 的图形盒**。
 *
 * 这一点用 276 条原站实测读数交叉验证过（`tools/extract/d1-rule.cjs`）：
 *
 * ```
 * 参考盒            命中判定正确率（276 条，含 31 条被「拖动对象」污染的读数）
 * image 盒 150×150   275/276   ← 唯一正确解；未污染子集 245/245 = 100%
 * rect  盒 156×87    154/276   （误选 121）
 * group 盒 156×150   273/276
 * ```
 *
 * 同一份读数也**否证**了此前那套「矩形 + 定值容差」的解释（`MARQUEE_TOLERANCE = 18`）：
 * 在固定几何（左 700 / 右 915.5216）下重叠率
 * `ratio = 135.5216 · (底边 − 211.3995) / 22500`，令 `ratio = 0.6` 得
 * **底边 = 311.012 ⇒ 框高 h = 99.61** —— 实测翻转点 h ∈ (96.183, 99.746]，
 * 而屏幕量化步长是 2 CSS px = 3.5615 画布单位，所以「h ≈ 100」只是
 * `0.6 × 22500 / 135.5216 ≈ 99.6` 的巧合，**不是阈值常数**，随框宽/右边界而变。
 *
 * ## 尚未实测的部分（不要当成已验证）
 *
 *  · **旋转**：仓库里所有设备的 `transform` 都是 `rotate(0 …)`，`rotatedBounds` 的
 *    非零角度分支只有包内 `Js` 的代码证据，**没有实测读数**；
 *  · **`locked` 对象**（`修复批10` 已补实测，见 `_150交接\修复批10-框选排除锁定层-20261003.md`）：
 *    原站 `qn` **只在 device 分支**要求 `!n.locked && !n.hidden`，effect / 管线分支
 *    不看这两个字段 ⇒ `marqueeHits` 现在按 `isDeviceBranchKind()` 只对
 *    `device` / `ui` / `text` 三类排除 `locked`，`animation` 与 `pipe` 照旧参与判定；
 *  · **`hidden` 的作用域**：克隆侧是**全局**滤 `hidden`，原站只在 device 分支滤 ——
 *    即「隐藏的动画区域 / 管线」在原站可能仍被框选。本件 ⛔ 未改（无实测读数，
 *    登记在案），改动前请先补实测；
 *  · **管线外扩容的 `width`**：原站取 `e.width`（管线自身的宽度），克隆侧等价值是
 *    `pipe.style.width`，两者只在 2 条管线读数上验证过。
 */

import type { SgueObject, SgueObjectKind, SguePoint } from "./model";

/** 轴对齐矩形，画布单位（与 `useCanvasEditing` 的 `CanvasRect` 同义）。 */
export interface MarqueeBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** 面积重叠率门槛 —— 原站 `qn` 把 `0.6` 逐字传进 `Ws`。 */
export const MARQUEE_OVERLAP = 0.6;

/**
 * 退化框门槛：原站是 `t.w < 4 && t.h < 4 ⇒ 不选`。
 * **注意是 `&&`**：只有宽高**都**小于 4 才忽略，任一维够大就照常判定。
 */
export const MARQUEE_MIN_SIZE = 4;

/** 管线盒在折线包围盒之外再外扩的固定量（原站 `Ns`：`e.width + 34` 里的 34）。 */
export const PIPE_MARQUEE_MARGIN = 34;

/** 点集包围盒。 */
export function boxOfPoints(points: readonly SguePoint[]): MarqueeBox {
  if (points.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/**
 * 绕盒中心的旋转 AABB —— 原站 `Js(e, t = 0)`（`t` 是外扩量，调用时恒为 0）。
 *
 * 角度为 0 时原样返回，避免浮点噪声污染那 276 条读数。
 */
export function rotatedBounds(box: MarqueeBox, rotationDeg = 0): MarqueeBox {
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  if (!rotationDeg) return { ...box };
  const rad = (rotationDeg * Math.PI) / 180;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  const width = box.width * cos + box.height * sin;
  const height = box.width * sin + box.height * cos;
  return { x: cx - width / 2, y: cy - height / 2, width, height };
}

/** 管线盒 —— 原站 `Ns(e, E)`：点集包围盒外扩 `管线宽 + 34`。 */
export function pipeBox(object: SgueObject): MarqueeBox {
  const raw =
    object.kind === "pipe" && object.points.length > 0
      ? boxOfPoints(object.points)
      : { x: object.x, y: object.y, width: object.width, height: object.height };
  const margin = (object.kind === "pipe" ? (object.style?.width ?? 0) : 0) + PIPE_MARQUEE_MARGIN;
  return {
    x: raw.x - margin,
    y: raw.y - margin,
    width: raw.width + margin * 2,
    height: raw.height + margin * 2,
  };
}

/**
 * 框选时用来比对的对象盒；返回 `undefined` 的对象**不是框选候选**。
 *
 *  · **device / ui / animation / text**：模型自身的 `x/y/width/height`（即 150×150
 *    那类图形盒），按 `rotation` 取 AABB。**不要**换成命中矩形：
 *    `hitBoxOf` 给的是 `contentBounds ± 6`，与线上判定无关。
 *  · **pipe**：`pipeBox()`。
 *  · **group**：`undefined` —— 原站 `qn` 只遍历 `device` / `effect` 与管线，组合是
 *    通过「命中成员 ⇒ 提升为整组」得到的，组合本身从不作为候选参与面积判定。
 */
export function objectBox(object: SgueObject): MarqueeBox | undefined {
  if (object.kind === "group") return undefined;
  if (object.kind === "pipe") return pipeBox(object);
  return rotatedBounds(
    { x: object.x, y: object.y, width: object.width, height: object.height },
    object.rotation,
  );
}

/** 交集面积 —— 原站 `Ws` 里那两串 `Math.max(0, min(…) − max(…))` 的乘积。 */
export function overlapArea(a: MarqueeBox, b: MarqueeBox): number {
  const w = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
  const h = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  return w * h;
}

/**
 * 面积重叠率 = `框 ∩ 盒` / `盒` —— 原站 `Ws(e, t, n)`。
 * 分母是**对象盒**的面积（不是框、也不是并集），所以「框越大越容易命中」。
 */
export function overlapRatio(marquee: MarqueeBox, box: MarqueeBox): number {
  const area = box.width * box.height;
  if (area <= 0) return 0;
  return overlapArea(marquee, box) / area;
}

/** 退化框判定 —— 原站 `t.w < 4 && t.h < 4`。 */
export function isDegenerateMarquee(marquee: MarqueeBox): boolean {
  return marquee.width < MARQUEE_MIN_SIZE && marquee.height < MARQUEE_MIN_SIZE;
}

/** 单个对象是否被框选命中（不含 `hidden` / `locked` 过滤，由调用方决定）。 */
export function marqueeCatches(marquee: MarqueeBox, box: MarqueeBox): boolean {
  if (isDegenerateMarquee(marquee)) return false;
  return overlapRatio(marquee, box) >= MARQUEE_OVERLAP;
}

/**
 * 该 kind 是否落在原站 `qn` 的 **device 分支**（= 唯一检查 `locked` 的分支）。
 *
 * 原站模型只有 `device` / `effect` / `pipe` / `group` 四种 kind，克隆把它细分成了
 * `device` / `ui` / `text` / `animation` / `pipe` / `group`，其中前三者对应原站
 * `kind === 'device'` 的同一类条目（UI 素材与文字都是 `ui` 子对象）。
 */
export function isDeviceBranchKind(kind: SgueObjectKind): boolean {
  return kind === "device" || kind === "ui" || kind === "text";
}

/**
 * 框选命中的对象 id 列表 —— 原站 `qn` 的候选遍历部分。
 *
 * 与旧实现（`rectContains(rect, boundsOf(object), MARQUEE_TOLERANCE)`）的差别：
 * 不再要求「框包住对象」，只要求**框覆盖对象盒 60% 的面积**，因此框可以比对象
 * 小、可以只压住它的一角，而巨型框对每个对象的覆盖比例都更高。
 *
 * `locked` 过滤**只对 device 系 kind**（`isDeviceBranchKind`）生效 —— 原站 `qn`
 * 的 effect / 管线分支没有这个判据（见文件头 docstring 的三段逐字原文）。
 */
export function marqueeHits(marquee: MarqueeBox, objects: readonly SgueObject[]): string[] {
  if (isDegenerateMarquee(marquee)) return [];
  const hits: string[] = [];
  for (const object of objects) {
    if (object.hidden) continue;
    if (object.locked && isDeviceBranchKind(object.kind)) continue;
    const box = objectBox(object);
    if (!box) continue;
    if (overlapRatio(marquee, box) >= MARQUEE_OVERLAP) hits.push(object.id);
  }
  return hits;
}
