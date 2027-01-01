import type { ReactNode } from "react";
import type { ResolvedSceneVisual } from "@idt/data-adapter";

/**
 * 场景中央画面的唯一分发点。
 *
 * EditorShell 只提供 3D 和高斯泼溅需要的渲染内容。二维工艺组态不嵌入
 * 新设计器，历史场景只显示独立设计器入口，避免两套编辑状态互相污染。
 */
export interface SceneVisualHostProps {
  visual: ResolvedSceneVisual;
  render2dNotice?: (projectId?: string) => ReactNode;
  renderGsplat: () => ReactNode;
  render3d: () => ReactNode;
  renderEmpty: () => ReactNode;
}

export function SceneVisualHost({ visual, render2dNotice, renderGsplat, render3d, renderEmpty }: SceneVisualHostProps) {
  if (visual.type === "2d") {
    return render2dNotice ? render2dNotice(visual.assetId) : renderEmpty();
  }
  if (visual.type === "gsplat") {
    return renderGsplat();
  }
  if (visual.type === "3d") {
    return render3d();
  }
  return renderEmpty();
}
