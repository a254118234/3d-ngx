"use client";

/**
 * ExportMenu — every export entry point on the page, in one component.
 *
 * Four things live here, matching the four places the live app hangs exports:
 *
 *   <SgueTopActions />      the top bar's 4 keys: 导入工程 / 预览·返回设计 / 保存工程 / 导出
 *   <SguePanoramaModal />   全景 MP4 preview (`role="dialog"`, aria-label「MP4 视频预览」)
 *   useSguePreview()        in-place preview mode (Esc returns), as measured
 *   <SgueExportStatus />    the live status line, e.g. 「文件已生成，已发起浏览器下载」
 *
 * The top-bar buttons keep the exact labels, titles and button geometry the
 * clone already uses, so replacing `div.top-actions` with `<SgueTopActions />`
 * is a visual no-op — only the behaviour changes from nothing to real exports.
 *
 * Preview mode on the live site adds `is-preview` to `main.studio` and
 * `preview-workspace` to `section.workspace`, which hides the rail, both panels
 * and the whole toolbar, and prints 「预览模式 · Esc 返回设计」 in the canvas
 * heading. Those two class names live in `StudioShell.tsx`, which is outside
 * this task's write scope, so the same visual result is produced here by
 * flagging `document.body` and injecting the matching rules. Wiring the classes
 * on the shell instead is a two-line change and drops this `<style>` block.
 */

import {
  EgClose as X,
  EgDownload as Download,
  EgEye as Eye,
  EgFolderOpen as FolderOpen,
  EgSave as Save,
} from "@/icons/energy-glyph";
import { createPortal } from "react-dom";
import { useCallback, useEffect, useMemo, type ReactNode } from "react";

import type { SgueObject, SgueProject } from "@idt/hmi-core/model";
import type { SgueStore } from "@idt/hmi-core/store";
import { importedSelection } from "@idt/hmi-core/project-json";
import { useSgueExport, EXPORT_STATUS } from "@idt/hmi-core/export";
import {
  getPreviewSnapshot,
  setPreview,
  sguePreviewHeading,
  useSguePreviewFlag,
} from "@idt/hmi-core/preview";
import { useStudio } from "./StudioContext";

const ACTION =
  "flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-sgue border border-sgue-line-3 bg-[#182333] px-3.5 text-[13px] text-sgue-fg-btn transition-[background,border-color] duration-[120ms] hover:bg-sgue-hover hover:border-sgue-hover-line";

const ACTION_PRIMARY =
  "flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-sgue border border-sgue-primary-line bg-sgue-primary px-3.5 text-[13px] text-white transition-[background,border-color] duration-[120ms] hover:bg-sgue-hover hover:border-sgue-hover-line";

/* ------------------------------------------------------------------ preview */

const PREVIEW_CSS = `
/* 工具条：原站预览态把它**留在流里**并塌成 1px（实测 rect [0,62,1440,1]、
   computed display 仍是 flex），因为它的子元素被逐个隐藏、盒子的边框还在。
   我们原先整条 display:none，于是下游全部上移 1px（副标题 y 75→74、
   canvas-shell 63→62、viewport 102→101）。这里保留盒子、只收掉高度与内容。 */
body[data-sgue-preview="1"] .studio-toolbar {
  display: flex !important;
  height: 1px !important;
  min-height: 0 !important;
  padding: 0 !important;
  border: 0 !important;
  overflow: hidden !important;
}
body[data-sgue-preview="1"] .studio-toolbar > * { display: none !important; }

body[data-sgue-preview="1"] nav.studio-rail,
body[data-sgue-preview="1"] aside.resource-panel,
body[data-sgue-preview="1"] aside.inspector-panel { display: none !important; }

/* 画布门控：原站预览态把整块画布变成只读展示面（vendor/index.css @35280 段逐字，
   选择器前缀由 .is-preview 换成本项目的 body[data-sgue-preview="1"]）：
     .is-preview .diagram{pointer-events:none}
     .is-preview .diagram .device-resize-handle,
     .is-preview .diagram .group-selection-box,
     .is-preview .diagram .pipe-edit-nodes{display:none}
   注意：原站同段还有 .is-preview .canvas-viewport{padding:12px}，
   此处**故意不抄** —— 那一条已由 globals.css 的 P1 布局修抵消，照抄会让已修好的
   canvas-zoom/shell 读数再次偏移。 */
body[data-sgue-preview="1"] .diagram { pointer-events: auto !important; }
body[data-sgue-preview="1"] .diagram [data-object-id]:not([data-hmi-interactive="1"]) { pointer-events: none !important; }
body[data-sgue-preview="1"] .diagram [data-hmi-interactive="1"] { pointer-events: all !important; cursor: pointer !important; }
body[data-sgue-preview="1"] .diagram .device-resize-handle,
body[data-sgue-preview="1"] .diagram .group-selection-box,
body[data-sgue-preview="1"] .diagram .pipe-edit-nodes { display: none !important; }
`;

/**
 * In-place preview. Returns the toggle plus the hint text the canvas heading
 * must show while preview is on.
 *
 * The flag itself lives in `@/lib/sgue/preview` so the canvas heading
 * (`CanvasShell.tsx`) can read the same value: the live page prints
 * `p ? \`预览模式 · Esc 返回设计\` : \`UI 与工艺共用画布\`` from ONE state
 * (bundle @497962), and a `useState` local to the top bar could not reach the
 * heading. This hook keeps the side effects (body flag + Esc) in one place.
 */
export function useSguePreview(): {
  preview: boolean;
  toggle: () => void;
  exit: () => void;
  hint: string;
} {
  const preview = useSguePreviewFlag();

  useEffect(() => {
    if (typeof document === "undefined") return;
    if (preview) document.body.dataset.sguePreview = "1";
    else delete document.body.dataset.sguePreview;
    return () => {
      delete document.body.dataset.sguePreview;
    };
  }, [preview]);

  useEffect(() => {
    if (!preview) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPreview(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [preview]);

  const toggle = useCallback(() => setPreview(!getPreviewSnapshot()), []);
  const exit = useCallback(() => setPreview(false), []);

  return { preview, toggle, exit, hint: preview ? sguePreviewHeading(true) : "" };
}

/**
 * The injected preview rules.
 *
 * These go into `document.head`, NOT into the top bar: rendering `<style>` in
 * the tree put the whole rule text inside `header.textContent` (the live site
 * ships these rules in its external CSS bundle, so its top bar carries no such
 * text) and added one child to `div.top-actions`. Both are DOM-level
 * differences that contaminate textContent-based readings, so the rules are
 * injected as a `<style data-sgue-preview-style>` in the head on mount and
 * removed on unmount. Two instances may be mounted at once, hence the counter.
 */
let previewStyleUsers = 0;

export function SguePreviewStyle() {
  useEffect(() => {
    previewStyleUsers += 1;
    if (!document.head.querySelector("style[data-sgue-preview-style]")) {
      const el = document.createElement("style");
      el.setAttribute("data-sgue-preview-style", "1");
      el.textContent = PREVIEW_CSS;
      document.head.appendChild(el);
    }
    return () => {
      previewStyleUsers -= 1;
      if (previewStyleUsers <= 0) {
        document.head.querySelector("style[data-sgue-preview-style]")?.remove();
        previewStyleUsers = 0;
      }
    };
  }, []);
  return null;
}

/* ---------------------------------------------------------------- MP4 modal */

export interface SguePanoramaModalProps {
  url: string;
  width: number;
  height: number;
  onClose: () => void;
}

/** 全景动画 MP4 preview — the live dialog, field for field.
 *
 * The backdrop's three declarations that Tailwind could not carry faithfully
 * (z-index 100 vs `z-[60]`, `background:#020811d1` vs `bg-black/70`, and the
 * `-webkit-backdrop-filter` twin) live in `globals.css` under
 * `.video-preview-backdrop`, verbatim from `vendor/index.css` @18849 — kept as a
 * real class rule, NOT as utilities, so a computed-style probe still reads them
 * off `.video-preview-backdrop` (H76). */
export function SguePanoramaModal({ url, width, height, onClose }: SguePanoramaModalProps) {
  return (
    <div
      className="video-preview-backdrop fixed inset-0 grid place-items-center p-6"
      role="dialog"
      aria-modal="true"
      aria-label="MP4 视频预览"
    >
      <div className="video-preview-dialog w-full max-w-[880px] rounded-sgue border border-sgue-line-2 bg-sgue-panel">
        <header className="flex items-center justify-between gap-4 border-b border-sgue-line-2 p-4">
          <div>
            <strong className="block text-sm font-semibold text-sgue-fg">全景动画 MP4</strong>
            <span className="mt-1 block text-xs text-sgue-hint">
              5 秒 · {width}×{height} · 工艺动画与 UI 画面
            </span>
          </div>
          {/* 上游 @516960 的关闭键只有 `title:'关闭预览'`，**没有 aria-label**
              （`button{className:'icon-button', title:'关闭预览', children:<co size=18/>}`）。
              克隆多给了一条 aria-label ⇒ 删掉，保真方向由 title 承担。探针侧
              `tools/cov-a11a.js` / `tools/cov-a9.js` 已改为结构定位
              `[role=dialog] button.icon-button` + throw 断言，与此同步落地。 */}
          <button
            type="button"
            className="icon-button grid h-8 w-8 cursor-pointer place-items-center rounded-sgue border border-sgue-line-3 bg-[#182333] text-sgue-fg-btn"
            title="关闭预览"
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </header>
        <video src={url} controls autoPlay loop playsInline className="block w-full" />
        <footer className="flex justify-end border-t border-sgue-line-2 p-4">
          <button
            type="button"
            className={ACTION_PRIMARY}
            onClick={() => {
              const a = document.createElement("a");
              a.href = url;
              a.download = "工业组态全景动画.mp4";
              document.body.appendChild(a);
              a.click();
              a.remove();
            }}
          >
            <Download size={18} /> 下载 MP4
          </button>
        </footer>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------- top actions */

export interface SgueTopActionsProps {
  project: SgueProject;
  selected: SgueObject[];
  /** Mirrors the live 已保存到本机 / 正在保存… / 本机保存失败 line. */
  onStatus?: (message: string) => void;
  /**
   * Replaces the whole project after a 打开工程 JSON / 导入工程 pick.
   *
   * Takes the RAW file text as a second argument because the live `zn()` does
   * more than replace the project: it wipes both history stacks AND selects the
   * file's FIRST PIPE (bundle @461586 — `F(null), I(r.pipes[0]?.id ?? ``),
   * L(null), R(null), N(r.pipes[0] ? [`pipe:${r.pipes[0].id}`] : []),
   * Ee('select')`). That first pipe is the first entry of the WIRE's `pipes[]`
   * array, which cannot be recovered from the parsed project (see
   * `importedSelection`), so the text has to travel with it.
   *
   * Callers should pass `applyImportedProject` (exported below) rather than
   * rolling their own copy — three entrances must behave identically.
   */
  replaceProject?: (project: SgueProject, text: string) => void;
  /** Raised when the 导出 key is pressed — expands the 8-key overall panel. */
  onToggleOverallExport?: () => void;
  /** Accepted but unused: it only ever drove an `aria-expanded` on the 导出 key,
   *  and the live top bar carries no `aria-expanded` (the two live ones are the
   *  colour triggers, bundle @198951/@408975). Kept so callers keep type-checking. */
  overallExportOpen?: boolean;
}

/** The top bar's four keys, fully wired. */
export function SgueTopActions({
  project,
  selected,
  onStatus,
  replaceProject,
  onToggleOverallExport,
}: SgueTopActionsProps) {
  const { busy, run, panorama, dismissPanorama, openProject } = useSgueExport({
    project,
    selected,
    onStatus,
    replaceProject,
  });
  const { preview, toggle } = useSguePreview();
  const { setTool } = useStudio();

  /**
   * 预览键 = 上游 `@484474` 的**一个** handler：`onClick:()=>{m(e=>!e),Ee('select'),
   * Ae([]),Me(null)}`。其中只有前两项是**可见状态**：切换预览 + 把工具切回「选择」。
   *
   * 后两项 `Ae([])`/`Me(null)` 是**成套瞬时交互态复位**（清掉画布上的框选框/拖拽
   * 中间态），**不是选择态写入** —— 判据 = 上游在同一组里**没有** `N(...)` 伴随
   * （`N` 才是选择集合 setter；`F/I/L/R` 是四个按类型分开的主选标量）。实测证据
   * （构建 `wcbWuhQoVmf2VZ2dzpk_g` 的六态矩阵 + `impl-favourites-refresh` 的双向
   * 读数）：上游进预览后**选中集合与检查器目标都原样保留**，出预览亦然。
   *
   * 克隆原先在这里多做了两步（`store.clearSelection()` + `setSelection({kind:"none"})`）
   * ⇒ 进预览会把卡片打成「未选择对象」、出预览也不恢复，**两端不一致**。按
   * Lead 裁决（task-84/H77）删除这两步：`toggle()` 与 `setTool("select")` 保留
   * （`Ee('select')` 有逐字依据），选择态交由用户操作与画布门控决定。
   */
  const enterOrLeavePreview = useCallback(() => {
    toggle();
    setTool("select");
  }, [setTool, toggle]);

  return (
    <div className="top-actions flex h-8 shrink-0 items-center gap-2 max-[1180px]:basis-full max-[1180px]:justify-start">
      {typeof document !== "undefined" ? createPortal(<SguePreviewStyle />, document.head) : <SguePreviewStyle />}

      <button
        type="button"
        className={ACTION}
        title="导入工程 JSON"
        onClick={() => void openProject()}
      >
        <FolderOpen size={18} />
        <span className="max-[1180px]:hidden">导入工程</span>
      </button>

      <button
        type="button"
        className={preview ? `${ACTION_PRIMARY} primary` : ACTION}
        onClick={enterOrLeavePreview}
      >
        <Eye size={18} />
        {preview ? "返回设计" : "预览"}
      </button>

      <button type="button" className={ACTION} onClick={() => void run("save-json")}>
        <Save size={18} />
        <span className="max-[1180px]:hidden">保存工程</span>
      </button>

      <button
        type="button"
        className={`${ACTION_PRIMARY} primary`}
        onClick={() => {
          onToggleOverallExport?.();
          // 导出 also leaves preview, exactly like the live handler.
          if (preview) toggle();
        }}
      >
        <Download size={18} />
        导出
      </button>

      {busy ? <span className="sr-only">{EXPORT_STATUS.generating}</span> : null}

      {panorama ? (
        <SguePanoramaModal
          url={panorama.url}
          width={project.canvas.width}
          height={project.canvas.height}
          onClose={dismissPanorama}
        />
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------- host */

/**
 * `zn()` — the live import semantics, in one place (H88 / task-88).
 *
 * Every import entrance (rail 打开工程, inspector 打开 JSON, top bar 导入工程)
 * must do the SAME two things the live page does:
 *
 *  1. `store.setProject(project, { resetHistory: true })` — the live `zn()` wipes
 *     both stacks as it replaces the project, so an import **cannot be undone**.
 *     Measured on the live site after importing a 「只差一处」 fixture: `Ctrl+Z`
 *     leaves the new canvas size, device count and pipe count untouched, while
 *     the clone rolled all three back (undo stack still populated). The wipe is
 *     also what keeps the status bar silent — without it the derived text sees
 *     the previously selected object disappear and announces
 *     `已删除 N 个所选对象`, which the live page never writes here.
 *  2. `store.select(importedSelection(text))` + `store.setPrimary(first pipe)` —
 *     the live `zn()` also selects the file's FIRST PIPE and clears every other
 *     selection (bundle @461586: `N(r.pipes[0] ? [`pipe:${r.pipes[0].id}`] : [])`
 *     next to `F(null),I(r.pipes[0]?.id ?? ``),L(null),R(null)`). The inspector
 *     therefore opens on 「气体 / 管线对象」 instead of 「未选择对象」.
 *     `importedSelection` reads the WIRE, because that first pipe is the first
 *     entry of `pipes[]` and not our first pipe in `layerOrder` order; ids that
 *     the parsed project does not carry are dropped.
 *     The PRIMARY matters as soon as the user shift-clicks on the canvas
 *     without touching a layer row: the ladder then falls back to the primary,
 *     and a stale id from before the import resolves to nothing (N1, task-88).
 *
 * It writes NO status message (the live `zn` never calls its status setter), so
 * the bar keeps whatever it showed before the import.
 */
export function applyImportedProject(store: SgueStore, project: SgueProject, text: string): void {
  store.setProject(project, { resetHistory: true });
  const ids = importedSelection(text).filter((id) => project.objects.some((o) => o.id === id));
  store.select(ids);
  // Same target as the live `I(r.pipes[0]?.id ?? "")`: the file's first pipe.
  const firstPipe = project.objects.find((object) => object.kind === "pipe");
  store.setPrimary(firstPipe ? firstPipe.id : null);
}

export interface SgueExportHostProps {
  onStatus?: (message: string) => void;
  render?: (api: {
    /** `override` exports a specific object instead of the current selection. */
    run: (key: string, override?: SgueObject[]) => Promise<unknown>;
    busy: boolean;
    status: string;
  }) => ReactNode;
}

/**
 * Convenience wrapper: reads the store, owns the exporter and the MP4 modal, and
 * hands `run` to whatever needs it (usually `<InspectorPanel onExport={run} />`).
 */
export function SgueExportHost({ onStatus, render }: SgueExportHostProps) {
  const { store } = useStudio();
  const selected = useMemo(
    () => store.project.objects.filter((o) => store.selection.includes(o.id)),
    [store.project.objects, store.selection],
  );

  const { busy, status, run, panorama, dismissPanorama } = useSgueExport({
    project: store.project,
    selected,
    /*
     * F9: with more than one object selected the live page exports the 「主选」
     * (last-clicked) object only, so the dispatcher needs to see it. Same source
     * and same guard as the two panels — `StudioContext.tsx:204` /
     * `InspectorControls.tsx:378` — a stale id resolves to nothing.
     */
    primary: store.primaryId
      ? store.project.objects.find((o) => o.id === store.primaryId)
      : undefined,
    animationBackground: store.animationBackground,
    onStatus,
    replaceProject: (project, text) => applyImportedProject(store, project, text),
  });

  return (
    <>
      <SguePreviewStyle />
      {render ? render({ run: (key, override) => run(key, override), busy, status }) : null}
      {panorama ? (
        <SguePanoramaModal
          url={panorama.url}
          width={store.project.canvas.width}
          height={store.project.canvas.height}
          onClose={dismissPanorama}
        />
      ) : null}
    </>
  );
}

export default SgueExportHost;
