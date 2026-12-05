"use client";


import {
  EgCable as Cable,
  EgCursorSelect as MousePointer2,
  EgRedo as Redo2,
  EgTextTool as Type,
  EgUndo as Undo2,
  EgZoomIn as ZoomIn,
  EgZoomOut as ZoomOut,
} from "@/icons/energy-glyph";
import type { ComponentType } from "react";

import { WavesHorizontalIcon } from "./icons";
import { useStudio, type SgueTool } from "./StudioContext";
import { dispatchCanvasCommand, type AlignMode } from "./useCanvasEditing";

type IconComponent = ComponentType<{ size?: number; className?: string }>;

const GROUP = "tool-group flex h-7 items-center gap-[5px] border-r border-sgue-line-3 pr-3";

/* Idle and active are separate literals on purpose: keeping `border-sgue-line-3`
   / `bg-[#182333]` / `text-sgue-fg-btn` out of the active string avoids competing
   utilities whose winner would depend on Tailwind's internal ordering. */
const BUTTON =
  "flex h-7 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-sgue border px-[9px] text-[12px] transition-[background,border-color] duration-[120ms]";

const BUTTON_IDLE = `${BUTTON} border-sgue-line-3 bg-[#182333] text-sgue-fg-btn hover:bg-sgue-hover hover:border-sgue-hover-line`;

const BUTTON_ACTIVE = `${BUTTON} border-sgue-primary-line bg-sgue-primary text-white hover:bg-sgue-hover hover:border-sgue-hover-line`;

/* `title` is NOT uniform across the live tool group: only 选择 has one (upstream
   `vendor/index-D5ygHA-v.js` @485199 — `{className:…,onClick:…,title:`选择`,…}`),
   while 管线 / 动画 / 文本 carry no `title` attribute at all (@485901ff), and none
   of the four has `aria-pressed` (the string occurs exactly once in the whole
   live bundle, @419681, on the library asset card's background toggle). */
const TOOLS: ReadonlyArray<{ id: SgueTool; label: string; Icon: IconComponent; title?: string }> = [
  { id: "select", label: "选择", Icon: MousePointer2, title: "选择" },
  { id: "pipe", label: "管线", Icon: Cable },
  { id: "animate", label: "动画", Icon: WavesHorizontalIcon },
  { id: "text", label: "文本", Icon: Type },
];

/** The live tooltip on the two spacing buttons — a STATIC literal in the live
    bundle (@486633 / @486731, identical at both sites). The "selection too small"
    wording is not a tooltip upstream: it is the runtime status-bar message emitted
    by `function ln(` (@448023: `let n=e.endsWith(`-gap`)?3:2` then
    `u(`请选择至少 ${n} 个未锁定的对象或编组；每个编组算一个整体`)`), which the canvas
    already reproduces via `SPACING_MIN_NOTICE` / `ALIGN_MIN_NOTICE`
    (`useCanvasEditing.ts:769-770`). */
const SPACING_TITLE = "至少选择三个对象，保持两端位置不变";

const ALIGNMENTS: ReadonlyArray<{ label: string; mode: AlignMode; spacing?: true }> = [
  { label: "左对齐", mode: "left" },
  { label: "居中", mode: "centerX" },
  { label: "右对齐", mode: "right" },
  { label: "顶部对齐", mode: "top" },
  { label: "垂直居中", mode: "centerY" },
  { label: "底部对齐", mode: "bottom" },
  { label: "水平等间距", mode: "spaceX", spacing: true },
  { label: "垂直等间距", mode: "spaceY", spacing: true },
];

const ZOOM_MIN = 25;
const ZOOM_MAX = 300;
const ZOOM_STEP = 25;

export function StudioToolbar() {
  const { tool, setTool, zoom, setZoom } = useStudio();

  return (
    <div className="studio-toolbar flex h-11 shrink-0 items-center gap-3 border-b border-sgue-line bg-sgue-toolbar px-[18px] max-[1180px]:h-auto max-[1180px]:flex-wrap max-[1180px]:gap-[7px] max-[1180px]:px-2 max-[1180px]:py-2">
      <div className={GROUP}>
        {TOOLS.map(({ id, label, Icon, title }) => {
          /* 文本 is an ACTION, not a mode: it drops a text object on the canvas
             and leaves the current tool alone (measured on the live page). */
          const isAction = id === "text";
          const active = !isAction && tool === id;
          return (
            <button
              key={id}
              type="button"
              title={title}
              onClick={() => {
                if (isAction) {
                  dispatchCanvasCommand({ type: "add-text" });
                  return;
                }
                setTool(id);
              }}
              className={active ? `${BUTTON_ACTIVE} active` : BUTTON_IDLE}
            >
              <Icon size={18} />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      <div className={GROUP}>
        <button
          type="button"
          title="撤销 Ctrl+Z"
          onClick={() => dispatchCanvasCommand({ type: "undo" })}
          className={BUTTON_IDLE}
        >
          <Undo2 size={18} />
        </button>
        <button
          type="button"
          title="重做 Ctrl+Shift+Z"
          onClick={() => dispatchCanvasCommand({ type: "redo" })}
          className={BUTTON_IDLE}
        >
          <Redo2 size={18} />
        </button>
        <button
          type="button"
          title="复制选中对象"
          onClick={() => dispatchCanvasCommand({ type: "duplicate" })}
          className={BUTTON_IDLE}
        >
          复制
        </button>
      </div>

      {/* The eight alignment actions are dropped below 1180px (measured 0×0). */}
      <div className={`${GROUP} align-tools max-[1180px]:hidden`}>
        {ALIGNMENTS.map(({ label, mode, spacing }) => (
          <button
            key={label}
            type="button"
            title={spacing ? SPACING_TITLE : undefined}
            onClick={() => dispatchCanvasCommand({ type: "align", mode })}
            className={BUTTON_IDLE}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="zoom-tools ml-auto flex h-7 items-center gap-1">
        {/* 原站该键带 aria-label="缩小"（无 title、无可见文本），克隆此前两键的 aria/title 皆为 null */}
        <button
          type="button"
          aria-label="缩小"
          onClick={() => setZoom(Math.max(ZOOM_MIN, zoom - ZOOM_STEP))}
          className={BUTTON_IDLE}
        >
          <ZoomOut size={18} />
        </button>
        {/* 适应画布 — snaps back to 100%. */}
        <button type="button" title="适应画布" onClick={() => setZoom(100)} className={BUTTON_IDLE}>
          {zoom}%
        </button>
        {/* 原站该键带 aria-label="放大"（同缩小键）。中间键只有 title="适应画布"，已一致。 */}
        <button
          type="button"
          aria-label="放大"
          onClick={() => setZoom(Math.min(ZOOM_MAX, zoom + ZOOM_STEP))}
          className={BUTTON_IDLE}
        >
          <ZoomIn size={18} />
        </button>
      </div>
    </div>
  );
}
