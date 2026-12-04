"use client";

import { applyImportedProject, SgueTopActions } from "./ExportMenu";
import { WavesHorizontalIcon } from "./icons";
import { useStudio } from "./StudioContext";
import { openAiPanel } from "./ai/AiPanel";

/**
 * AI 操作工作台入口的按钮样式 —— 与 `ExportMenu.tsx` 里那四个顶栏键的 `ACTION`
 * **逐字相同**（`ExportMenu.tsx:41-42`）。该常量未导出、且 `ExportMenu.tsx` 不在本卡写面内，
 * 故按字面复制一份：顶栏五键必须是同一套视觉语言（h-8 / rounded-sgue / #182333 / hover 蓝边）。
 */
const TOP_ACTION =
  "flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-sgue border border-sgue-line-3 bg-[#182333] px-3.5 text-[13px] text-sgue-fg-btn transition-[background,border-color] duration-[120ms] hover:bg-sgue-hover hover:border-sgue-hover-line";

/* The four action buttons — and the idle/primary class literals they need — now
   live in ExportMenu.tsx's `SgueTopActions`, which owns their real behaviour. */

/**
 * `draftStatus` is the ONLY prop: the local-save state machine lives in
 * StudioShell (it also has to render the recovery bar next to the workspace, and
 * the two must agree). It used to be the hard-coded string 已保存到本机, which
 * claimed a save the page was not doing.
 */
export function TopBar({ draftStatus }: { draftStatus: string }) {
  // The 导出 button does not download anything itself — on the live page it
  // toggles the 8-key full-scene export block in the inspector.
  const { store, exportExpanded, setExportExpanded } = useStudio();
  const selected = store.project.objects.filter((o) => store.selection.includes(o.id));
  return (
    <header className="topbar flex h-[62px] shrink-0 items-center justify-between gap-5 border-b border-sgue-line bg-sgue-bar px-[18px] text-sgue-fg max-[1180px]:h-auto max-[1180px]:flex-wrap max-[1180px]:gap-3 max-[1180px]:px-3 max-[1180px]:py-3">
      <div className="brand flex h-[38.19px] w-60 min-w-60 shrink-0 items-center gap-2.5 max-[1180px]:w-auto max-[1180px]:min-w-0">
        <div className="studio-mark grid h-[34px] w-[34px] shrink-0 place-items-center rounded-[9px] bg-sgue-brand">
          <WavesHorizontalIcon size={22} className="text-white" />
        </div>
        <div>
          <strong className="block text-[16px] font-semibold leading-[19.2px] text-sgue-fg">
            国泰工业组态工作台
          </strong>
          <span className="mt-[3px] block text-[12px] text-sgue-muted">
            HMI / SCADA · 工艺与 UI 设计
          </span>
        </div>
      </div>

      {/* Breadcrumb and save status are dropped below 1180px on the live site. */}
      <div className="project-breadcrumb flex h-[17px] flex-1 items-center gap-3 text-[13px] text-sgue-muted-2 max-[1180px]:hidden">
        <span>我的工程</span>
        <span>/</span>
        <strong className="font-medium text-sgue-fg">工艺画面</strong>
      </div>

      {/* ★ task-176（v2 落点）：AI 操作工作台入口。此前它是 `AiPanel.tsx` 折叠态里那个
          `position: fixed` 的右下角浮层按钮（`right-3 bottom-9`）；现移到顶栏右上区 ——
          用户红框在「已保存到本机」的**左侧**，故插在 `.project-breadcrumb`（`flex-1`）
          与 `.draft-status` 之间。该处才是顶栏唯一的弹性余量所在（`justify-between`）
          ⇒ 被压缩的只有面包屑，**状态文字与右侧四键的 rect 相对落码前零位移**。
          （v1 曾把入口插在状态文字右侧 ⇒ 状态文字整体左移一个按钮宽，已作废。）
          点击语义与 `aria-label` 与搬移前逐字相同：只管「开」，关闭仍由面板自己的「收起」键负责。 */}
      <button
        type="button"
        className={`${TOP_ACTION} ai-launcher`}
        onClick={() => openAiPanel()}
        aria-label="打开 AI 操作工作台"
      >
        <span aria-hidden>🤖</span>
        AI 操作工作台
      </button>

      <span className="draft-status block text-[12px] text-sgue-muted-3 max-[1180px]:hidden">
        {draftStatus}
      </span>

      {/* All four keys are real: 导入工程 opens the JSON picker, 预览 flips the
          in-place preview mode, 保存工程 writes the project file, 导出 expands
          the 8-key overall export block in the inspector. */}
      <SgueTopActions
        project={store.project}
        selected={selected}
        /* `store.setProject` alone was wrong (H88/task-88): the live `zn()` also
           wipes both history stacks (so an import cannot be undone) and selects
           the file's first pipe. `applyImportedProject` — shared with the rail and
           the inspector entrances — does both. */
        replaceProject={(project, text) => applyImportedProject(store, project, text)}
        onToggleOverallExport={() => setExportExpanded(!exportExpanded)}
        overallExportOpen={exportExpanded}
      />
    </header>
  );
}
