"use client";

import { EgPanelLeftClose as PanelLeftClose } from "@/icons/energy-glyph";
import { EnergyGlyph, type EnergyGlyphName } from "@/components/EnergyGlyph";
import { useStudio, type SgueModule } from "./StudioContext";

interface RailItem {
  key: SgueModule;
  label: string;
  glyph: EnergyGlyphName;
}

const RAIL_ITEMS: RailItem[] = [
  { key: "ui", label: "UI 素材", glyph: "kpi-card" },
  { key: "process", label: "工艺", glyph: "pipe-network" },
  { key: "layers", label: "图层", glyph: "floor-slice" },
  { key: "project", label: "工程", glyph: "asset-registry" },
  { key: "platform", label: "平台", glyph: "iiot-platform" },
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
      {RAIL_ITEMS.map(({ key, label, glyph }) => {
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
            <EnergyGlyph name={glyph} size={22} />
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
        <PanelLeftClose size={20} />
      </button>
    </nav>
  );
}
