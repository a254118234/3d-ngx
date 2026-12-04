"use client";

/**
 * Left rail of the studio shell (60px column).
 *
 * Four mutually exclusive modules — UI 素材 / 工艺 / 图层 / 工程 — plus the
 * collapse button pinned to the bottom that hides the resource panel.
 * Values mirror the live computed styles captured on 2026-10-02:
 * nav 60px wide, gap 7px, padding 12px 5px, buttons 49x57 with a 19px icon
 * stacked above a 12px label, bottom button 49x35 with an 18px icon.
 */

import { Cable, FolderOpen, Layers, LayoutGrid, PanelLeftClose, PlugZap } from "lucide-react";
import { useStudio, type SgueModule } from "./StudioContext";

interface RailItem {
  key: SgueModule;
  label: string;
  Icon: typeof LayoutGrid;
}

const RAIL_ITEMS: RailItem[] = [
  { key: "ui", label: "UI 素材", Icon: LayoutGrid },
  { key: "process", label: "工艺", Icon: Cable },
  { key: "layers", label: "图层", Icon: Layers },
  { key: "project", label: "工程", Icon: FolderOpen },
  // 2026-12-03：平台设备（guard-server 只读接入）。排在最后，保持前四项与原工作台一致。
  { key: "platform", label: "平台", Icon: PlugZap },
];

const ITEM_BASE =
  "flex h-[57px] w-[49px] flex-col items-center justify-center gap-[5px] rounded-sgue border border-transparent px-0.5 py-1.5 text-xs whitespace-nowrap transition-[background,border-color] duration-[120ms]";

const ITEM_IDLE = "text-sgue-rail hover:bg-sgue-hover hover:border-sgue-hover-line";

export function StudioRail() {
  const { activeModule, setActiveModule, libraryOpen, setLibraryOpen } = useStudio();

  return (
    <nav
      className="studio-rail flex w-[60px] shrink-0 flex-col gap-[7px] border-r border-sgue-line bg-sgue-bar px-[5px] py-3 h-full"
      aria-label="工作台模块"
    >
      {RAIL_ITEMS.map(({ key, label, Icon }) => {
        const selected = activeModule === key;
        return (
          <button
            key={key}
            type="button"
            onClick={() => setActiveModule(key)}
            className={
              selected
                ? `${ITEM_BASE} selected bg-sgue-rail-on-bg text-sgue-rail-on`
                : `${ITEM_BASE} ${ITEM_IDLE}`
            }
          >
            <Icon size={19} />
            <span>{label}</span>
          </button>
        );
      })}

      <button
        type="button"
        className="collapse-library mt-auto flex h-[35px] w-[49px] flex-col items-center justify-center gap-[5px] rounded-sgue px-0.5 py-1.5 text-sgue-rail hover:bg-sgue-hover hover:border-sgue-hover-line border border-transparent"
        aria-label="收起资源面板"
        onClick={() => setLibraryOpen(!libraryOpen)}
      >
        <PanelLeftClose size={18} />
      </button>
    </nav>
  );
}
