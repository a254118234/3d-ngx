/**
 * UI 对象的实时渲染 —— 上游 `Eo` / `Oo` 的逐字节移植。
 *
 * 原站只有**一套** UI 渲染器：画布、单对象导出、全图导出、素材缩略图都调它
 * （bundle `vendor/index-D5ygHA-v.js`：`Eo` @414040、`Oo` @416796、画布 @483700、
 * `$s` @586061）。所以这里的输出必须与上游**逐字节**相同，回归锚是：
 *  - 工具栏「文本」新建对象的 `src`（863 字符，task-13 已验）；
 *  - 默认工程 5 个 UI 对象在画布上的 `<image href>`（实测 1462/1430/1437/1412/1560 字符）；
 *  - 导入 fixture 后物化出来的 `canvas-background` 对象（990 字符）。
 *
 * 关键不变式：上游把 `src` 当作 `ui` 的**派生镜像**，任何 ui / 宽高改动都同步
 * `src = Oo(ui, w, h)`（改样式 @447423、改几何 @447532、创建 @446679、导入 @462232、
 * 种子 @427281）。本文件提供同一条不变式的计算端：`uiDataUrl(ui, w, h)`。
 */

/** 上游 `Co` @413313 —— 转义 `& < > " '`，缺值走 `String(e ?? "")`。 */
export function uiEscape(value: unknown): string {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (ch) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[ch] ?? ch,
  );
}

/**
 * 将 `2d-ngx` 独立设计器（`SGUE_ASSET_BASE = '/workbench/sites'`）、子路径部署（`/ngx/sites/`）
 * 或离线相对路径（`./ui-assets/`、`/ui-assets/`、`sites/`）导出的静态素材地址无损归一化为
 * 可移植的站点标准路径 `/sites/...`，同时保留 `data:image/*`、`blob:` 及外部 `http(s)://` 原样不变。
 */
export function normalizeSgueAssetUrl(src: unknown): string {
  const s = typeof src === "string" ? src.trim() : "";
  if (!s) return "";
  if (/^\/(?:workbench|ngx)\/sites\//i.test(s)) {
    return `/sites/${s.replace(/^\/(?:workbench|ngx)\/sites\/+/i, "")}`;
  }
  if (/^sites\//i.test(s)) {
    return `/sites/${s.replace(/^sites\/+/i, "")}`;
  }
  if (/^\.\/ui-assets\//i.test(s)) {
    return `/sites/ui-assets/${s.replace(/^\.\/ui-assets\/+/i, "")}`;
  }
  if (/^\/ui-assets\//i.test(s)) {
    return `/sites/ui-assets/${s.replace(/^\/ui-assets\/+/i, "")}`;
  }
  return s;
}

function readRuntimeSitesBase(): string {
  try {
    const env = (import.meta as unknown as { env?: Record<string, unknown> }).env;
    const globalBase = (globalThis as unknown as { __NGX_ASSET_BASE?: unknown }).__NGX_ASSET_BASE;
    const raw =
      (typeof env?.VITE_ASSET_BASE_SITES === "string" && env.VITE_ASSET_BASE_SITES.trim()) ||
      (typeof env?.VITE_ASSET_BASE === "string" && env.VITE_ASSET_BASE.trim()) ||
      (typeof globalBase === "string" && globalBase.trim()) ||
      (typeof env?.BASE_URL === "string" && env.BASE_URL.trim()) ||
      "";
    return raw.replace(/\/+$/, "");
  } catch {
    return "";
  }
}

/**
 * 运行时静态素材真实加载地址：在可移植 `/sites/...` 基础上自动拼接生产子路径（如 Vite `base: "/ngx/"`）
 * 或分桶 CDN 基址（`VITE_ASSET_BASE_SITES`），确保本地开发（`/`）与线上子路径（`/ngx/`）均零 404。
 */
export function resolveSgueRuntimeAssetUrl(src: unknown, explicitBaseUrl?: string): string {
  const normalized = normalizeSgueAssetUrl(src);
  if (
    !normalized ||
    /^data:/i.test(normalized) ||
    /^blob:/i.test(normalized) ||
    /^(?:https?:)?\/\//i.test(normalized)
  ) {
    return normalized;
  }
  const base =
    explicitBaseUrl !== undefined
      ? explicitBaseUrl.trim().replace(/\/+$/, "")
      : readRuntimeSitesBase();
  if (!base) return normalized;
  if (normalized === "/sites" || normalized.startsWith("/sites/")) {
    return `${base}${normalized}`;
  }
  return normalized;
}

/**
 * 上游 `wo` @413313 —— `e.src` 只有这些形态才允许直接进 `<image href>`。
 *
 * 多出来的 `/sites/`、`/workbench/sites/`、`blob:`、`https?://` 确保无论从 `2d-ngx`
 * 原站导出的路径引用、用户自定义上传图片还是内联 base64，都能 100% 正常渲染。
 */
export function isRenderableAssetUrl(src: unknown): boolean {
  const normalized = normalizeSgueAssetUrl(src);
  return /^(data:image\/(png|jpe?g|gif|webp|svg\+xml|avif|apng);|blob:|https?:\/\/|\.\/ui-assets\/|\/ui-assets\/|\/sites\/)/i.test(
    normalized,
  );
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/** 上游 `r(v, d)`：`Number.isFinite(Number(v)) ? Number(v) : d`。 */
const num = (value: unknown, fallback: number): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const str = (value: unknown): string => (typeof value === "string" ? value : "");

/** 上游 `i(pct)`：百分比夹到 0–100 再除以 100（缺值按 100 算）。 */
const alpha = (value: unknown): number => Math.max(0, Math.min(100, num(value, 100))) / 100;

const clamp01 = (value: unknown): number => Math.max(0, Math.min(1, num(value, 1)));

/**
 * 上游 `Eo(ui, w, h)` @414040 —— 返回内层（不含外层 `<svg>`）的标记。
 * 三个分支：① `ui.svgMarkup`（素材库的 SVG 资源）② `ui.src` 可渲染 ③ 圆角矩形兜底；
 * 之后按 `ui.text` 叠加 `<text>`，最后套 `defs`（渐变 + 阴影）与 `<g opacity>`。
 */
export function uiInnerMarkup(ui: unknown, width: number, height: number): string {
  const style = isRecord(ui) ? ui : {};
  const strokeWidth = Math.max(0, num(style.strokeWidth, 1));
  const inset = Math.max(strokeWidth / 2, 1);

  let body = "";
  const markup = str(style.svgMarkup);
  if (markup) {
    // ① 素材库 SVG：`svgUseOriginal === false` 时按面板样式重写填充/描边，否则原样。
    let svg = markup;
    if (style.svgUseOriginal === false) {
      const fill =
        style.svgFillMode === "gradient" ? "url(#ui-gradient)" : uiEscape(style.svgFillColor || "#1683ff");
      svg = svg.replace(/\sstyle=(["'])(.*?)\1/g, (_all, quote: string, body2: string) => {
        const kept = body2
          .split(";")
          .filter((part) => !/^\s*(fill|stroke|stroke-width|fill-opacity|stroke-opacity)\s*:/i.test(part))
          .join(";");
        return kept ? ` style=${quote}${kept}${quote}` : "";
      });
      svg = svg.replace(/\s(fill|stroke|stroke-width|fill-opacity|stroke-opacity)=(["']).*?\2/g, "");
      svg = svg.replace(
        /<(path|rect|circle|ellipse|polygon|polyline|line|use|text)\b/g,
        `<$1 fill="${fill}" fill-opacity="${alpha(style.svgFillAlpha)}" stroke="${uiEscape(
          style.svgStrokeColor || "#0b4fa8",
        )}" stroke-opacity="${alpha(style.svgStrokeAlpha)}" stroke-width="${num(style.svgStrokeWidth, 0)}"`,
      );
    }
    // 外层 `<svg>` 的 width/height 一律重写成对象的实时宽高（并剥掉原有的 width/height/x/y）。
    body = svg.replace(
      /<svg\b([^>]*)>/,
      (_all, attrs: string) =>
        `<svg ${attrs.replace(/\s(width|height|x|y)="[^"]*"/g, "")} width="${width}" height="${height}">`,
    );
  } else if (style.src && isRenderableAssetUrl(style.src)) {
    // ② 有可用素材地址 ⇒ 直接贴图（`preserveAspectRatio="none"`）。
    body =
      `<image href="${uiEscape(normalizeSgueAssetUrl(style.src))}" width="${width}" height="${height}" ` +
      `preserveAspectRatio="none"/>`;
  } else {
    // ③ 兜底：圆角矩形（虚线命中框的可见形态）。
    body =
      `<rect x="${inset}" y="${inset}" width="${Math.max(1, width - inset * 2)}" ` +
      `height="${Math.max(1, height - inset * 2)}" rx="${Math.max(0, num(style.radius, 6))}" ` +
      `fill="${uiEscape(style.fill || "transparent")}" fill-opacity="${alpha(style.fillAlpha)}" ` +
      `stroke="${uiEscape(style.stroke || "transparent")}" stroke-opacity="${alpha(style.strokeAlpha)}" ` +
      `stroke-width="${strokeWidth}"/>`;
  }

  if (style.text) {
    const fontSize = Math.max(8, num(style.fontSize, 20));
    const lines = String(style.text).split("\n");
    const align = str(style.textAlign) || "center";
    const x = align === "left" ? Math.max(8, inset) : align === "right" ? width - Math.max(8, inset) : width / 2;
    const anchor = align === "left" ? "start" : align === "right" ? "end" : "middle";
    const tspans = lines
      .map((line, index) => `<tspan x="${x}" dy="${index ? fontSize * 1.2 : 0}">${uiEscape(line)}</tspan>`)
      .join("");
    body +=
      `<text x="${x}" y="${height / 2 - (lines.length - 1) * fontSize * 0.6}" text-anchor="${anchor}" ` +
      `dominant-baseline="central" font-family="${uiEscape(style.fontFamily || "Microsoft YaHei,Arial,sans-serif")}" ` +
      `font-size="${fontSize}" font-weight="${num(style.fontWeight, 400)}" letter-spacing="${num(style.letterSpacing, 0)}" ` +
      `fill="${uiEscape(style.textColor || "#e1f2ff")}" fill-opacity="${alpha(style.textColorAlpha)}">${tspans}</text>`;
  }

  const hasShadow = Boolean(style.shadow) && style.shadow !== "none";
  const defs =
    `<defs><linearGradient id="ui-gradient" gradientTransform="rotate(${num(style.svgGradientAngle, 90)},0.5,0.5)">` +
    `<stop stop-color="${uiEscape(style.svgFillColor || "#1683ff")}" stop-opacity="${alpha(style.svgFillAlpha)}"/>` +
    `<stop offset="1" stop-color="${uiEscape(style.svgGradientColor || "#35d5ff")}" stop-opacity="${alpha(style.svgGradientAlpha)}"/>` +
    `</linearGradient><filter id="ui-shadow" x="-50%" y="-50%" width="200%" height="200%">` +
    `<feDropShadow dx="${num(style.shadowX, 0)}" dy="${num(style.shadowY, 2)}" stdDeviation="${num(style.shadowBlur, 8) / 2}" ` +
    `flood-color="${uiEscape(style.shadowColor || "#35d5ff")}" flood-opacity="${alpha(style.shadowColorAlpha)}"/>` +
    `</filter></defs>`;

  return `${defs}<g opacity="${clamp01(style.opacity)}"${hasShadow ? ` filter="url(#ui-shadow)"` : ""}>${body}</g>`;
}

/**
 * 上游 `Oo(ui, w, h)` @416796 —— 包成 `src` 用的 `data:` URI。
 */
export function uiDataUrl(ui: unknown, width: number, height: number): string {
  return (
    "data:image/svg+xml;charset=utf-8," +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" ` +
        `viewBox="0 0 ${width} ${height}">${uiInnerMarkup(ui, width, height)}</svg>`,
    )
  );
}

function uiDrawsItself(ui: Record<string, unknown>): boolean {
  return Boolean(ui.svgMarkup) || str(ui.src) !== "" || str(ui.text) !== "";
}

/**
 * 画布/导出共用的 href 取值：有 `ui` 子模型就现算（面板一改就变），否则回落到归一化后的 `src`。
 * 注意：此函数由 `store.ts` 同步写入落盘 `object.src`，因此必须保持可移植路径（不拼接 `/ngx/`）。
 */
export function uiRenderHref(object: {
  src: string;
  width: number;
  height: number;
  ui?: unknown;
}): string {
  const ui = object.ui;
  if (!isRecord(ui) || !uiDrawsItself(ui)) return normalizeSgueAssetUrl(object.src);
  return uiDataUrl(ui, object.width, object.height);
}

/**
 * 画布 DOM `<image href>` 专用渲染入口：
 * 1. 当 `ui.src` 尚未内联（如离线/旧版 `2d-ngx` 导出的外部静态路径 `/workbench/sites/...`）且无内嵌矢量/文字时，
 *    直接返回真实静态地址（避免 `data:image/svg+xml` 嵌套外部 `<image href>` 被浏览器安全策略拦截成空白框）；
 * 2. 自动附加生产子路径（如 `/ngx`）或分桶 CDN 前缀。
 */
export function uiCanvasRenderHref(
  object: {
    src: string;
    width: number;
    height: number;
    ui?: unknown;
  },
  explicitBaseUrl?: string,
): string {
  const ui = object.ui;
  if (
    isRecord(ui) &&
    !ui.svgMarkup &&
    str(ui.text) === "" &&
    str(ui.src) !== "" &&
    !/^data:/i.test(str(ui.src))
  ) {
    return resolveSgueRuntimeAssetUrl(str(ui.src), explicitBaseUrl);
  }
  return resolveSgueRuntimeAssetUrl(uiRenderHref(object), explicitBaseUrl);
}
