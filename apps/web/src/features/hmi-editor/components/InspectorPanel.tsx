"use client";

import { Database, Lock, Palette, PanelRightClose, Zap } from "lucide-react";
import { useState } from "react";
import {
  AssetDownloadButton,
  InspectorControls,
  OverallExportSection,
  ProjectFileSection,
  SelectionSection,
  UiObjectControls,
  useInspectorTarget,
} from "./InspectorControls";
import { ElementDataAndActionTabs } from "./ElementDataAndActionTabs";
import { useStudio } from "./StudioContext";

export interface InspectorPanelProps {
  onExport?: (key: string) => void;
  designEnabled?: boolean;
  onOpenAliasModal?: () => void;
}

export function InspectorPanel({
  onExport,
  designEnabled = false,
  onOpenAliasModal,
}: InspectorPanelProps) {
  const { store, setInspectorOpen } = useStudio();
  const target = useInspectorTarget();
  const uiObject = target.object && target.object.kind === "ui" ? target.object : undefined;

  // 默认在「仅导入 JSON 绑定模式」下直接落在「数据」选项卡，提高绑定效率；开启自由设计时默认落在「样式」选项卡
  const [activeTab, setActiveTab] = useState<"style" | "data" | "action">(
    designEnabled ? "style" : "data",
  );

  return (
    <aside className="panel inspector-panel relative h-full w-[312px] shrink-0 overflow-y-auto sgue-scroll border-l border-sgue-line-2 bg-sgue-panel px-3.5 pb-5">
      <button
        type="button"
        className="inspector-collapse-button sticky top-2 z-[4] ml-auto grid h-8 w-[30px] place-items-center rounded-sgue border border-sgue-line-3 bg-[#182333] text-sgue-fg-btn hover:bg-sgue-hover hover:border-sgue-hover-line"
        title="收起配置面板"
        aria-label="收起属性面板"
        onClick={() => setInspectorOpen(false)}
      >
        <PanelRightClose size={18} />
      </button>

      <div className="inspector-heading -mt-8 sticky top-0 z-[2] mr-[30px] flex h-12 items-center gap-2 border-b border-sgue-line-2 bg-sgue-panel pt-3.5 pr-2 pb-3.5 pl-0">
        <strong className="truncate text-sm font-semibold text-sgue-fg">
          {target.object ? target.object.name || target.object.id : "大屏元素配置"}
        </strong>
        <span className="ml-auto shrink-0 rounded bg-[#18263a] px-1.5 py-0.5 text-[10.5px] text-[#8bb2ee]">
          {target.tag}
        </span>
      </div>

      {/* 三大核心选项卡：样式 | 数据 | 动作 */}
      <div className="sticky top-12 z-[3] mb-3 grid grid-cols-3 gap-1 border-b border-sgue-line-2 bg-sgue-panel py-2">
        <button
          type="button"
          onClick={() => setActiveTab("style")}
          className={`flex h-8 cursor-pointer items-center justify-center gap-1 rounded-[5px] text-xs font-semibold transition-colors ${
            activeTab === "style"
              ? "bg-[#0284c7] text-white"
              : "bg-[#142030] text-[#98adca] hover:text-white"
          }`}
        >
          <Palette size={13} />
          样式
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("data")}
          className={`flex h-8 cursor-pointer items-center justify-center gap-1 rounded-[5px] text-xs font-semibold transition-colors ${
            activeTab === "data"
              ? "bg-[#0284c7] text-white"
              : "bg-[#142030] text-[#98adca] hover:text-white"
          }`}
        >
          <Database size={13} />
          数据
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("action")}
          className={`flex h-8 cursor-pointer items-center justify-center gap-1 rounded-[5px] text-xs font-semibold transition-colors ${
            activeTab === "action"
              ? "bg-[#0284c7] text-white"
              : "bg-[#142030] text-[#98adca] hover:text-white"
          }`}
        >
          <Zap size={13} />
          动作
        </button>
      </div>

      {activeTab === "style" ? (
        <div>
          {!designEnabled ? (
            <div className="mb-3 flex items-start gap-2 rounded-[6px] border border-[#38bdf8]/35 bg-[#0c2238] p-2.5 text-[11px] leading-relaxed text-[#bae6fd]">
              <Lock size={14} className="mt-0.5 shrink-0 text-[#38bdf8]" />
              <span>
                当前为 <strong>JSON 导入绑定模式</strong>（画布拖拽移位已锁定保护，可在「系统设置」开启 2D 自由设计）。外观颜色与流向参数仍可微调。
              </span>
            </div>
          ) : null}

          <OverallExportSection onExport={onExport} />
          {designEnabled && uiObject ? <AssetDownloadButton object={uiObject} /> : null}
          {uiObject ? <UiObjectControls object={uiObject} /> : null}
          {designEnabled ? <SelectionSection onExport={onExport} /> : null}
          <InspectorControls />
          {designEnabled ? <ProjectFileSection onExport={onExport} /> : null}
        </div>
      ) : (
        <ElementDataAndActionTabs
          object={target.object}
          tab={activeTab}
          onOpenAliasModal={() => onOpenAliasModal?.()}
          onSelectObjectId={(id) => store.select([id])}
        />
      )}
    </aside>
  );
}
