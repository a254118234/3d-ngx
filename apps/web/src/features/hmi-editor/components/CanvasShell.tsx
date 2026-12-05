"use client";

import { useStudio } from "./StudioContext";
import { CanvasScene } from "./CanvasScene";
import { sguePreviewHeading, useSguePreviewFlag } from "@idt/hmi-core/preview";

export interface CanvasShellProps {
  runtimeOnly?: boolean;
  designEnabled?: boolean;
}

export function CanvasShell({ runtimeOnly = false, designEnabled = false }: CanvasShellProps) {
  const { zoom } = useStudio();
  const preview = useSguePreviewFlag();

  if (runtimeOnly) {
    return (
      <div className="canvas-shell flex h-full w-full min-w-0 flex-1 flex-col overflow-hidden bg-[#060b14]">
        <div className="canvas-viewport sgue-scroll flex flex-1 items-center justify-center overflow-auto p-2">
          <div className="canvas-zoom h-full w-full">
            <CanvasScene runtimeOnly designEnabled={false} />
          </div>
        </div>
      </div>
    );
  }

  const headingSub = preview
    ? sguePreviewHeading(true)
    : designEnabled
      ? sguePreviewHeading(false)
      : "点选画布任意元素 → 在右侧「样式 / 数据 / 动作」绑定 Guard 实时遥测与控制（支持直接拖入 .json 工程文件）";

  return (
    <div className="canvas-shell flex min-w-0 flex-1 flex-col overflow-hidden bg-sgue-canvas">
      <div className="canvas-heading flex h-[39px] shrink-0 items-center justify-between gap-2 border-b border-sgue-line-6 bg-sgue-canvas-head px-[15px] text-xs">
        <span className="flex items-center gap-2 text-sgue-fg">
          <span className="canvas-dot block h-1.5 w-1.5 rounded-full bg-sgue-canvas-dot" />
          {designEnabled ? "工艺画面（自由设计模式）" : "工艺画面（JSON 渲染 · 元素动态绑定）"}
        </span>
        <small className="truncate text-[11px] leading-[normal] text-sgue-caption">
          {headingSub}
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
          <CanvasScene runtimeOnly={false} designEnabled={designEnabled} />
        </div>
      </div>
    </div>
  );
}
