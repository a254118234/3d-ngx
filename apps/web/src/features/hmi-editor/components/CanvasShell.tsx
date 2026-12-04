"use client";

/**
 * CanvasShell — the canvas column of the studio workspace.
 *
 * Structure mirrors the live page 1:1 (`div.canvas-shell` > `canvas-heading` +
 * `canvas-viewport` > `canvas-zoom` > `svg.diagram`); the semantic class names
 * are kept verbatim so QA can diff the DOM. The only inline styles are the two
 * the spec allows: `canvas-zoom`'s zoom-driven width/height (and its transition,
 * which the live page also applies to that box).
 *
 * `canvas-zoom` 的尺寸是**百分比**，不是像素常数（V-7 定因 2026-10-03）：上游
 * `vendor/index-D5ygHA-v.js` 字符偏移 **498086** 逐字是内联 `width:${d*100}%` /
 * `height:${d*100}%`（`d` = 缩放状态，0.25–3），且该 bundle 里 `ResizeObserver`
 * 出现 **0 次** ⇒ 自适应完全由 CSS 百分比给出，没有任何 JS 量测：
 *   盒 = 视口内容盒 × (zoom / 100)
 * 克隆原先把基准盒写死成 786×681，而它恰好等于 1440×900 下的视口内容盒
 * （`830−44` / `725−44`）⇒ 1440 逐值相等（所以既有 46 例回归全绿），大屏上却缩成
 * 小窗（1920×1080 应 1266×861、2560×1240 应 1906×1021，克隆恒 786×681）。
 * ⚠️ 改尺寸必须与两处「屏幕 → 画布」映射**成对改**（`useCanvasEditing.ts` 的
 * `toCanvas`、`CanvasScene.tsx` 的 `handleAssetDrop`）：盒一旦变宽（2560×1240 盒比
 * 1.8668 > viewBox 比 1.70732）即为**高受限**，那两处的「宽受限」假定会算错落点。
 *
 * PREVIEW 走同一表达式（上游那条内联样式不受预览标志影响）；预览态 padding 由 22
 * 降到 12（`review/VERIFY-预览态.md`，`[12,114,1416,744]`）由百分比自动吸收，故不再分岔。
 */

import { useStudio } from "./StudioContext";
import { CanvasScene } from "./CanvasScene";
import { sguePreviewHeading, useSguePreviewFlag } from "@idt/hmi-core/preview";

export function CanvasShell() {
  const { zoom } = useStudio();
  /* The live heading prints one of two strings from the same preview flag, so
     the clone reads the shared store instead of hard-coding the idle text
     (bundle `vendor/index-D5ygHA-v.js` @497962). */
  const preview = useSguePreviewFlag();

  return (
    <div className="canvas-shell flex min-w-0 flex-1 flex-col overflow-hidden bg-sgue-canvas">
      <div className="canvas-heading flex h-[39px] shrink-0 items-center justify-between gap-2 border-b border-sgue-line-6 bg-sgue-canvas-head px-[15px] text-xs">
        <span className="flex items-center gap-2 text-sgue-fg">
          <span className="canvas-dot block h-1.5 w-1.5 rounded-full bg-sgue-canvas-dot" />
          工艺画面
        </span>
        {/* `leading-[normal]`：原站这条 11px 副标题走 html 的 `line-height:normal`
            （行盒 15px），Tailwind 的 `text-[11px]` 自带 4/3（14.6667px），差
            0.172px 的半像素错位会让字形抗锯齿不同 —— 它就是 canvas.head
            1.54% 像素残差的**唯一**来源（task-40 ②，逐元素计算样式已对平）。 */}
        <small className="text-[11px] leading-[normal] text-sgue-caption">
          {sguePreviewHeading(preview)}
        </small>
      </div>
      <div
        className={`canvas-viewport sgue-scroll flex-1 overflow-auto [background-image:radial-gradient(rgb(42,58,78)_0.8px,rgba(0,0,0,0)_0.8px)] [background-size:18px_18px] [background-repeat:repeat] ${
          preview ? "p-[12px]" : "p-[22px]"
        }`}
      >
        <div
          className="canvas-zoom transition-[width,height] duration-[120ms]"
          style={{ width: `${zoom}%`, height: `${zoom}%` }}
        >
          <CanvasScene />
        </div>
      </div>
    </div>
  );
}
