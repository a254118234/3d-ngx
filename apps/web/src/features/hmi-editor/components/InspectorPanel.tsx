"use client";

import { PanelRightClose, Settings2 } from "lucide-react";
import {
  AssetDownloadButton,
  InspectorControls,
  OverallExportSection,
  ProjectFileSection,
  SelectionSection,
  UiObjectControls,
  useInspectorTarget,
} from "./InspectorControls";
import { PlatformDataBindingSection } from "./PlatformDataBindingSection";
import { useStudio } from "./StudioContext";

export interface InspectorPanelProps {
  /**
   * Raised for every export / file action in the panel. The encoders and the
   * project file IO live in the export module (task-8) — this panel only reports
   * which button was pressed.
   */
  onExport?: (key: string) => void;
}

export function InspectorPanel({ onExport }: InspectorPanelProps) {
  const { setInspectorOpen } = useStudio();
  const target = useInspectorTarget();
  const uiObject = target.object && target.object.kind === "ui" ? target.object : undefined;

  return (
    <aside className="panel inspector-panel relative h-full w-[292px] shrink-0 overflow-y-auto sgue-scroll border-l border-sgue-line-2 bg-sgue-panel px-3.5 pb-5">
      <button
        type="button"
        className="inspector-collapse-button sticky top-2 z-[4] ml-auto grid h-8 w-[30px] place-items-center rounded-sgue border border-sgue-line-3 bg-[#182333] text-sgue-fg-btn hover:bg-sgue-hover hover:border-sgue-hover-line"
        title="收起属性面板"
        aria-label="收起属性面板"
        onClick={() => setInspectorOpen(false)}
      >
        <PanelRightClose size={18} />
      </button>

      {/* -mt-8: the 32px collapse button above is in flow, so without it the
          heading would start at y138 instead of the panel top (y106) — the
          reference screenshot has the heading at 106..153 with the button
          overlaid at 114..146.

          `mr-[30px]` + `pr-[38px]` = the live box, measured. The live heading's
          previous sibling is the collapse button, which the live stylesheet
          floats (`float:right; width:30px; height:30px`), so the block-level
          flex heading's own BOX shrinks by 30px to clear it: live heading width
          is 233px on a 263px content row, with `padding-right:38px`, which puts
          the badge's right edge at 1163 + 233 − 38 = 1358. Our button is in flow
          with `ml-auto` and the heading is pulled up over it, so the 30px is
          taken as a right MARGIN (box 233) and the 38px as padding — padding
          alone (`pr-[68px]`) moved the badge correctly but left the heading's
          bordered strip 30px too wide. Four numbers that must hold: heading
          width 233, padding-right 38px, badge right edge 1358, collapse button
          [1396,114,30,32]. */}
      <div className="inspector-heading -mt-8 sticky top-0 z-[2] mb-[15px] mr-[30px] flex h-12 items-center gap-2 border-b border-sgue-line-2 bg-sgue-panel pt-3.5 pr-[38px] pb-3.5 pl-0">
        <Settings2 size={17} className="text-sgue-fg" />
        <strong className="text-sm font-medium text-sgue-fg">属性与外观</strong>
        <span className="ml-auto text-[11px] text-[#8bb2ee]">{target.tag}</span>
      </div>

      <OverallExportSection onExport={onExport} />

      {/* Sits between the export section and the UI property block, gated on the
          ui object's own `src` (bundle @503855) — see AssetDownloadButton. */}
      {uiObject ? <AssetDownloadButton object={uiObject} /> : null}

      {uiObject ? <UiObjectControls object={uiObject} /> : null}

      {target.object ? <PlatformDataBindingSection object={target.object} /> : null}

      <SelectionSection onExport={onExport} />

      <InspectorControls />

      <ProjectFileSection onExport={onExport} />
    </aside>
  );
}
