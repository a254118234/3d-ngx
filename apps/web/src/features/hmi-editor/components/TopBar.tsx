"use client";

import { Link, useInRouterContext } from "react-router-dom";
import { EnergyGlyph } from "@/components/EnergyGlyph";
import { routes, withBasePath } from "@/constants/routes";
import { applyImportedProject, SgueTopActions } from "./ExportMenu";
import { useStudio } from "./StudioContext";
import { openAiPanel } from "./ai/AiPanel";

/**
 * AI 操作工作台入口的按钮样式 —— 与 `ExportMenu.tsx` 里那四个顶栏键的 `ACTION`
 * **逐字相同**（`ExportMenu.tsx:41-42`）。
 */
const TOP_ACTION =
  "flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-sgue border border-sgue-line-3 bg-[#182333] px-3.5 text-[13px] text-sgue-fg-btn transition-[background,border-color] duration-[120ms] hover:bg-sgue-hover hover:border-sgue-hover-line no-underline";

export function TopBar({ draftStatus }: { draftStatus: string }) {
  const { store, exportExpanded, setExportExpanded } = useStudio();
  const inRouter = useInRouterContext();
  const selected = store.project.objects.filter((o) => store.selection.includes(o.id));
  return (
    <header className="topbar flex h-[62px] shrink-0 items-center justify-between gap-5 border-b border-sgue-line bg-sgue-bar px-[18px] text-sgue-fg max-[1180px]:h-auto max-[1180px]:flex-wrap max-[1180px]:gap-3 max-[1180px]:px-3 max-[1180px]:py-3">
      <div className="brand flex h-[38.19px] w-60 min-w-60 shrink-0 items-center gap-2.5 max-[1180px]:w-auto max-[1180px]:min-w-0">
        <div className="studio-mark grid h-[34px] w-[34px] shrink-0 place-items-center rounded-[9px] bg-sgue-brand">
          <EnergyGlyph name="scada" size={21} className="text-white" />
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

      <div className="project-breadcrumb flex h-[17px] flex-1 items-center gap-3 text-[13px] text-sgue-muted-2 max-[1180px]:hidden">
        <span>我的工程</span>
        <span>/</span>
        <strong className="font-medium text-sgue-fg">工艺画面</strong>
      </div>

      {inRouter ? (
        <Link
          to={routes.selectCustomer}
          className={TOP_ACTION}
          title="返回 3D 数字孪生客户与场景管理"
        >
          <EnergyGlyph name="digital-twin" size={16} className="text-sky-400" />
          3D 场景
        </Link>
      ) : (
        <a
          href={withBasePath(routes.selectCustomer)}
          className={TOP_ACTION}
          title="返回 3D 数字孪生客户与场景管理"
        >
          <EnergyGlyph name="digital-twin" size={16} className="text-sky-400" />
          3D 场景
        </a>
      )}

      <button
        type="button"
        className={`${TOP_ACTION} ai-launcher`}
        onClick={() => openAiPanel()}
        aria-label="打开 AI 操作工作台"
      >
        <EnergyGlyph name="ai-agent" size={16} className="text-purple-400" />
        AI 操作工作台
      </button>

      <span className="draft-status block text-[12px] text-sgue-muted-3 max-[1180px]:hidden">
        {draftStatus}
      </span>

      <SgueTopActions
        project={store.project}
        selected={selected}
        replaceProject={(project, text) => applyImportedProject(store, project, text)}
        onToggleOverallExport={() => setExportExpanded(!exportExpanded)}
        overallExportOpen={exportExpanded}
      />
    </header>
  );
}
