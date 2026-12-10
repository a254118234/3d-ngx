/**
 * asset-object.ts — 「素材条目 → 画布对象」的唯一构造点。
 *
 * 上游的加载器是一行（bundle @417134）：
 *
 *   async function ko(e){ let t = {kind:e.kind, ...e.props}; … }
 *
 * 也就是说对象的样式**完全来自素材条目本身**，不是面板的默认值：
 *
 *   主按钮   kind:`button` className:`asset-button`
 *            props:{w:150,h:48,fill:`#0a72ce`,stroke:`#72c6ff`,radius:7,text:`首页`}
 *   白色发光宽框 kind:`image` props:{w:360,h:233,src:`./ui-assets/borders/…png`,…}
 *   SVG 图标 01  kind:`svg`   props:{w:96,h:96,src:`./ui-assets/svg-icons/icon-01.svg`,…}
 *
 * 我方素材表原先只有「缩略图地址」（DOM 抓取口径），于是：
 *   · 按钮/标签这类**没有 src 的矢量条目**落到缩略图位图；
 *   · 尺寸只能读解码后的位图自然宽高（150×48 变成缩略图尺寸）；
 *   · 面板里的 填充/描边/圆角/文字 全是回退值。
 *
 * `build-clone-data-sgue.mjs` 现在把 bundle 里那份目录逐条合并进来
 * （`tools/extract/asset-catalog-props.cjs`，当时的 190/190 命中），本模块负责把它变成对象。
 * 键序与上游一致：先样例工程的四个默认值，再 `kind`，再 `props`
 * （`{opacity:1, fillAlpha:100, strokeAlpha:100, textColorAlpha:100, kind, …props}`）。
 */

import type { SgueAsset } from "./assets";
import { uiKindForAsset, type SgueObject, type SgueUiStyle } from "./model";
import { isRenderableAssetUrl, normalizeSgueAssetUrl, resolveSgueRuntimeAssetUrl, uiDataUrl } from "./ui-render";

/**
 * 上游创建对象时先铺的八个 ui 默认值（bundle @446131 的 `o`）：
 * `{opacity:1, fillAlpha:100, strokeAlpha:100, textColorAlpha:100,
 *   fontFamily:`Microsoft YaHei,Arial,sans-serif`, fontWeight:400,
 *   textAlign:`center`, letterSpacing:0, ...条目}`。
 * `opacity` 是 UI 局部的 0–1 值，与对象自己的 `opacity` 并存。
 *
 * 后四键（字体/字重/对齐/字间距）是 task-56 补的：原站保存出来的 ui 一律带它们，
 * 我方此前只有 alpha 族 ⇒ 每个对象少 104 B（tester-ui-6：原站 262 B vs 克隆 158 B）。
 * 键序必须照抄上面这个顺序 —— 原站 ui 的键序就是「八个默认值 → kind → 条目 props」。
 */
export const UI_WIRE_DEFAULTS = {
  opacity: 1,
  fillAlpha: 100,
  strokeAlpha: 100,
  textColorAlpha: 100,
  fontFamily: "Microsoft YaHei,Arial,sans-serif",
  fontWeight: 400,
  textAlign: "center",
  letterSpacing: 0,
} as const;

/** `ko(e)` 的前半段 —— 条目的 `kind` 原样落到 ui 上（`uiKindForAsset` 只作老表兜底）。 */
export function assetUiKind(asset: SgueAsset): NonNullable<SgueUiStyle["kind"]> {
  return (asset.kind as NonNullable<SgueUiStyle["kind"]> | undefined) ?? uiKindForAsset(asset.name, asset.category);
}

/** `ko(e)` 的后半段 —— ui 模型 = 默认值 + `kind` + 条目 props（键序照抄）。 */
export function uiFromAsset(asset: SgueAsset): SgueUiStyle {
  return {
    ...UI_WIRE_DEFAULTS,
    kind: assetUiKind(asset),
    ...(asset.props ?? {}),
  } as SgueUiStyle;
}

/**
 * 条目自带的尺寸（`props.w/h`）。按钮 150×48、标签 120×34、SVG 图标 96×96 …
 * 只有两边都拿到正数才返回；否则调用方回落到位图自然宽高／160×120。
 */
export function assetIntrinsicSize(asset: SgueAsset): { width: number; height: number } | null {
  const width = Number(asset.props?.w);
  const height = Number(asset.props?.h);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null;
  return { width, height };
}

/**
 * F8/F10 —— 「放置时刻把位图内联进 `ui.src`」的**判定端**（配方 B，取证
 * `_150交接\取证-F8修复方案选择-20261003.md` §3 唯一推荐）。
 *
 * 病根：素材条目存的是**静态站点路径**（`assets.ts` 的 `props.src`），`uiFromAsset`
 * 把它原样拷进 `ui.src`，`uiInnerMarkup`（`ui-render.ts:94-98`）再把它写成**内层**
 * `<image href>`，`uiDataUrl` 又把整块包成 `data:image/svg+xml,…` ⇒
 * **SVG-as-image 里再引外部资源，浏览器一律不加载** ⇒ 画布整张透明（F8 症状）。
 * 导出侧更死：`export/svg.ts:94-103` 直接读对象落盘的 `src`，栅格化仍走
 * SVG-as-image（`export/raster.ts:60-68`）⇒ 外部引用**永远**画不出。
 * 原站同位置是**自包含内联**（背景对象 `ui.src` = `data:image/png;base64,…`
 * 1,969,606 字符、`src` = 外层 data-SVG 2,125,470 字符）⇒ 本函数判定「这一条要不要内联」。
 *
 * 返回**需要内联的 URL**；不需要时返回 `null`（口径照抄取证 §3.1）：
 *  · `ui.svgMarkup` 类 ⇒ `null`（矢量素材走 `uiInnerMarkup` 的 ① 分支；
 *    它由**配方 A** `assetSvgMarkupSrc` / `assetWithSvgMarkup` 物化，见下方）；
 *  · `ui.src` 空 ⇒ `null`；已是 `data:` ⇒ `null`（⛔ 不二次包装）；
 *  · `ui.kind === "background"` **或** `ui.src` 命中 `isRenderableAssetUrl` ⇒ 返回该 URL
 *    （F10 的位图素材与 F8 的背景同机制，一并覆盖）；
 *  · `blob:` ⇒ `null`（本地句柄；上传入口 `ResourcePanel.handleUpload` 已用
 *    `FileReader` 先转成 `data:`，⛔ 这里不 fetch `blob:`）。
 */
export function assetBitmapSrc(asset: SgueAsset): string | null {
  const ui = uiFromAsset(asset);
  if (ui.svgMarkup) return null;
  const src = typeof ui.src === "string" ? ui.src : "";
  if (src === "" || /^data:/i.test(src) || /^blob:/i.test(src)) return null;
  return ui.kind === "background" || isRenderableAssetUrl(src) ? src : null;
}

/**
 * 把内联出的 data URL 写回条目 `props.src`（`uiFromAsset` 只读 props ⇒ `ui.src`
 * 随之变成内联串，`src: uiDataUrl(ui, w, h)` 一个字没改就产出与原站同形的外层 data-SVG）。
 *
 * 只动 `props.src`：顶层 `asset.src` 留给缩略图与自然宽高探针（`new Image()`），
 * 免得 2 MB 的串被塞进拖拽载荷（`assetDragPayload` 走的是 props，但那一路拿的是
 * `SGUE_ASSETS` 原条目，不走这里）。已存在的键**位置不变** ⇒ ui 的键序照旧。
 */
export function assetWithInlineBitmap(asset: SgueAsset, dataUrl: string): SgueAsset {
  return { ...asset, props: { ...(asset.props ?? {}), src: dataUrl } };
}

/**
 * 配方 A 的**判定端**：这一条素材要不要走 `svgMarkup` 物化（矢量标记写进 `ui`、清掉 `src`）。
 *
 * 口径照抄上游 `ko` @417106 的 SVG 分支 —— 条件是**条目 kind 或地址后缀**，不是文件内容：
 *
 *   e.kind === `svg` || /\.svg$/i.test(t.src)
 *     ⇒ t.svgMarkup = To(await fetch(t.src).text()); t.src = void 0
 *
 * 返回**要取文本的 URL**；不需要时返回 `null`：
 *  · 已有 `ui.svgMarkup` ⇒ `null`（幂等：老工程重开、同一素材放第二次都不会二次包装）；
 *  · `ui.src` 空 / 已是 `data:` / `blob:` ⇒ `null`（★ 老存档里 `src=data:image/svg+xml;base64,…`
 *    的条目**必须原样保留**，⛔ 不许在这里碰它 —— 画布靠 `uiInnerMarkup` 的 ② 分支显示它）；
 *  · `ui.kind` 不是 `svg` 且地址不以 `.svg` 结尾 ⇒ `null`（该条走配方 B 的位图内联）；
 *  · 地址不在渲染白名单（`isRenderableAssetUrl`）⇒ `null`（同上：外部地址一律不 fetch，
 *    上游此处**抛** `不支持外部素材地址`，我方按 house 口径静默回退旧行为，见 `inlineAssetBitmap`）。
 */
export function assetSvgMarkupSrc(asset: SgueAsset): string | null {
  const ui = uiFromAsset(asset);
  if (ui.svgMarkup) return null;
  const src = typeof ui.src === "string" ? ui.src : "";
  if (src === "" || /^data:/i.test(src) || /^blob:/i.test(src)) return null;
  if (ui.kind !== "svg" && !/\.svg$/i.test(src)) return null;
  return isRenderableAssetUrl(src) ? src : null;
}

/**
 * 配方 A 的**写入端**：把取回的 SVG 文本写成 `ui.svgMarkup`，并**清掉 `ui.src`**。
 *
 * 只动 `props` 的两个键：`src` **删掉**（上游是 `t.src = void 0`，留一个值是 `undefined`
 * 的同名键；落盘的 `JSON.stringify` 一样丢它 ⇒ **存档字节与键序逐字相同**，而内存里
 * `ui.src` 两种写法都是空值，`assetBitmapSrc` / `uiInnerMarkup` 都按「没有 src」处理）
 * ＋ `svgMarkup` **追加在末位**（上游 `t.svgMarkup = …` 同样是追加）。已存在的键位置不变
 * ⇒ ui 的键序照旧（`{…UI_WIRE_DEFAULTS, kind, …props}`）。
 */
export function assetWithSvgMarkup(asset: SgueAsset, markup: string): SgueAsset {
  const props: Record<string, string | number | boolean | null> = { ...(asset.props ?? {}) };
  delete props.src;
  props.svgMarkup = markup;
  return { ...asset, props };
}

/**
 * 上游 `To(e)` @413477 的逐字移植 —— SVG 消毒器。
 *
 * 删 `script / foreignObject / iframe / style / animate / set / animateMotion /
 * animateTransform`；逐元素逐属性剥三类：名字命中 `/^on/i`（事件）、名字以 `href`
 * 结尾且值不以 `#` 开头（外链）、值命中 `/url\((?!\s*['"]?#)/i`（外链资源）；
 * 解析失败或根元素不是 `<svg>` ⇒ 抛 `SVG 格式无效`（调用方按「失败保留外部路径」处理）。
 *
 * 序列化走 `XMLSerializer`：属性一律双引号 ⇒ 下游 `uiInnerMarkup` 分支① 的两条正则
 * （`\sstyle=(["'])(.*?)\1` 与 `\s(fill|stroke|…)=(["']).*?\2`）能稳定命中。
 *
 * ⚠ 非 DOM 环境（Node 离线探针里没有 `DOMParser` / `XMLSerializer`）**原样返回输入**：
 * 只有浏览器会真的消毒，离线探针覆盖的是「取文本 → 写入 → 派生」这一段，消毒效果在活站验。
 */
export function sanitizeSvgMarkup(source: string): string {
  if (typeof DOMParser === "undefined" || typeof XMLSerializer === "undefined") return source;
  const doc = new DOMParser().parseFromString(source, "image/svg+xml");
  if (doc.querySelector("parsererror") || doc.documentElement.localName !== "svg") {
    throw new Error("SVG 格式无效");
  }
  doc
    .querySelectorAll("script,foreignObject,iframe,style,animate,set,animateMotion,animateTransform")
    .forEach((node) => node.remove());
  doc.querySelectorAll("*").forEach((node) => {
    Array.from(node.attributes).forEach((attr) => {
      const value = attr.value;
      if (
        /^on/i.test(attr.name) ||
        (/href$/i.test(attr.name) && !value.startsWith("#")) ||
        /url\((?!\s*['"]?#)/i.test(value)
      ) {
        node.removeAttribute(attr.name);
      }
    });
  });
  return new XMLSerializer().serializeToString(doc.documentElement);
}

/** 兜底 mime 表 —— 只用于响应没给 `Content-Type` 的场合。 */
const MIME_BY_EXT: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  svg: "image/svg+xml",
};

function mimeFromUrl(url: string): string {
  const ext = /\.([a-z0-9]+)(?:[?#].*)?$/i.exec(url)?.[1]?.toLowerCase() ?? "";
  return MIME_BY_EXT[ext] ?? "application/octet-stream";
}

/** 分块 base64 —— 单次 `String.fromCharCode(...)` 参数上限约 6 万，位图有 1.4 MB 量级。 */
const BASE64_CHUNK = 0x8000;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += BASE64_CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + BASE64_CHUNK));
  }
  return btoa(binary);
}

/**
 * `fetch` → `blob` → `data:<type>;base64,…`。
 *
 * 用 `arrayBuffer()` + 分块 `btoa` 而**不**用 `FileReader`：读写两处口径一致、浏览器与
 * 脚本环境（离线探针）跑的是同一条路径；上传路径的 `FileReader` 在 `ResourcePanel`
 * 那边不动（那里手上有 `File`，见 `readAsDataUrl`）。
 * 非 2xx、空体、`Content-Type` 不是 `image/*` 一律**抛**（F11 那 17 条 404 素材要靠这条
 * 分辨出来，⛔ 不许把 404 页面当成位图内联进去）。
 */
async function fetchAsDataUrl(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status} ${url}`);
  const blob = await response.blob();
  const type = blob.type || mimeFromUrl(url);
  if (!/^image\//i.test(type)) throw new Error(`响应不是图片（content-type=${type}）`);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (bytes.length === 0) throw new Error(`空响应体 ${url}`);
  return `data:${type};base64,${bytesToBase64(bytes)}`;
}

/**
 * `fetch` → `text()` —— 配方 A 的取文本端（非 2xx 抛，与 `fetchAsDataUrl` 同口径）。
 *
 * 上游 `ko` 只判 `!n.ok` 就抛 `素材加载失败，请重试`，之后把文本原样交给 `To`；
 * 空体不单独判（`To` 在浏览器里会以 `SVG 格式无效` 收掉）。
 */
async function fetchAsText(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status} ${url}`);
  return await response.text();
}

/**
 * 素材物化的**唯一入口**：放置一条素材前，按上游 `ko` @417106 的两条分支选配方。
 *
 *  · **配方 A（矢量，本件新增）**：`assetSvgMarkupSrc` 命中 ⇒ `fetch` 文本 →
 *    `sanitizeSvgMarkup`（上游 `To`）→ 写 `ui.svgMarkup` 并清 `ui.src`。
 *    此后 `uiInnerMarkup` 走**分支①**，面板的 填充/边框/线宽 改色（`UI_SVG_KEY_MAP`
 *    会把它们写到 `svg*` 键、并把 `svgUseOriginal` 置假）**就会落到画布**。
 *  · **配方 B（位图，task-56 既有）**：`assetBitmapSrc` 命中 ⇒ `fetch`→base64 写回
 *    `props.src`（⇒ `ui.src`，⇒ 派生的 `src`）；不命中（已是 `data:` / `blob:` /
 *    无 src / 已有 svgMarkup）**原样返回同一个对象**。
 *
 * 失败可见（项目硬规则「不得静默失败」）：fetch 失败 / 非 2xx / 消毒抛错 ⇒ **回退旧行为**
 * （保留外部路径，⛔ 不留白）＋ `console.warn`，⛔ 不新增任何 UI 文案。
 * ⚠ 与上游的**有意分歧**：上游这两条分支都会**抛**（`不支持外部素材地址` /
 * `素材加载失败，请重试`），我方一律回退 —— 老工程里 17 条 404 素材靠 `console.warn`
 * 分辨（F11/§3.1），不能让放置直接失败。
 */
export async function inlineAssetBitmap(asset: SgueAsset): Promise<SgueAsset> {
  if (asset.kind === "device") {
    return asset;
  }
  const markupUrl = assetSvgMarkupSrc(asset);
  if (markupUrl !== null) {
    const runtimeUrl = resolveSgueRuntimeAssetUrl(markupUrl);
    try {
      return assetWithSvgMarkup(asset, sanitizeSvgMarkup(await fetchAsText(runtimeUrl)));
    } catch (error) {
      console.warn(`SVG 素材物化失败，保留外部路径（面板改色不会落到画布）：${runtimeUrl}`, error);
      return asset;
    }
  }
  const url = assetBitmapSrc(asset);
  if (url === null) return asset;
  const runtimeBitmapUrl = resolveSgueRuntimeAssetUrl(url);
  try {
    return assetWithInlineBitmap(asset, await fetchAsDataUrl(runtimeBitmapUrl));
  } catch (error) {
    console.warn(`位图素材内联失败，保留外部路径（画布/导出可能画不出）：${runtimeBitmapUrl}`, error);
    return asset;
  }
}

/**
 * 构造一个素材对象。`src` 存的就是上游 `Oo(ui, w, h)` 的产物 —— 一份内联
 * `data:` URI（`project-json.ts` 的 `backgroundObject` 用同一条规则）。
 * 画布/导出都走 `uiRenderHref`，所以面板一改就实时重算，`src` 只是落盘形态。
 *
 * ⚠️ 素材条目**必须先过 `inlineAssetBitmap`**（配方 A 矢量 + 配方 B 位图的分派入口）：
 * 本函数是**同步纯构造**、不做任何 I/O；调用方若把 `props.src` 还是外部路径、且没经过
 * `svgMarkup` 物化的条目递进来，画布与导出都会画不出（病根见 `assetBitmapSrc` 的文档，
 * SVG 那半见 `assetSvgMarkupSrc`）。现存调用点：`ResourcePanel.handleActivate` /
 * `ResourcePanel.handleUpload` / `CanvasScene.handleAssetDrop`（背景分支与落点分支）/
 * `ai/tools.ts placeAsset` —— 五处都在建对象前 `await inlineAssetBitmap(asset)`。
 *
 * `lockedOnWire`（task-56）：上游「运行时创建」的对象带 `locked` 键（`rn` @446131
 * 返回 `{…, rotation:0, ui, src, locked:!1}`，键在**末位**），而从工程文件读进来的
 * 条目只保留文件里原有的键 —— 样例工程那 5 个 `ui-demo-*` 就没有 `locked`。
 * 所以序列化侧按「有没有这个键」决定写不写，而不是无条件写（无条件会让
 * 默认工程保存从 21,504 B 膨胀，破坏 FIX-A §1「附加」那条逐字节锚）。
 */
export function assetObject(args: {
  asset: SgueAsset;
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}): SgueObject {
  if (args.asset.kind === "device") {
    const rawSrc = String(args.asset.props?.src ?? args.asset.src ?? "");
    return {
      id: args.id,
      kind: "device",
      role: "process",
      name: args.asset.name,
      src: normalizeSgueAssetUrl(rawSrc),
      x: Math.round(args.x),
      y: Math.round(args.y),
      width: args.width,
      height: args.height,
      rotation: 0,
      opacity: 1,
      locked: false,
      lockedOnWire: true,
      hidden: false,
      contentBounds: args.asset.contentBounds ?? { x: 0, y: 0, w: 1, h: 1 },
    } as SgueObject;
  }
  const ui = uiFromAsset(args.asset);
  return {
    id: args.id,
    kind: "ui",
    role: "ui",
    name: args.asset.name,
    src: uiDataUrl(ui, args.width, args.height),
    x: Math.round(args.x),
    y: Math.round(args.y),
    width: args.width,
    height: args.height,
    rotation: 0,
    opacity: 1,
    locked: false,
    lockedOnWire: true,
    hidden: false,
    ui,
  } as SgueObject;
}

/** 拖入载荷（`application/hmi-asset`）—— 与上游逐字段同形。 */
export function assetDragPayload(asset: SgueAsset): string {
  return JSON.stringify({
    name: asset.name,
    kind: assetUiKind(asset),
    className: asset.className ?? "",
    props: asset.props ?? {},
  });
}
