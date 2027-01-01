import type { SceneWidget, SceneWidgetLayout } from "@idt/data-adapter";

export type WidgetDragPhase = "move" | "up" | "cancel";

/** 编排拖拽只在 pointerup 写入 store / localStorage，移动过程只更新预览。 */
export function shouldPersistWidgetDrag(phase: WidgetDragPhase): boolean {
  return phase === "up";
}

export function previewDragLayout(
  layout: SceneWidgetLayout,
  id: string,
  rect: Pick<SceneWidget, "x" | "y" | "w" | "h">,
): SceneWidgetLayout {
  return {
    ...layout,
    widgets: layout.widgets.map((item) => (item.id === id ? { ...item, ...rect } : item)),
  };
}

/**
 * 可选的对齐辅助。默认不参与拖拽，打开后只吸附到画布边缘、中心线和
 * 附近卡片的边缘/中心，不改变卡片大小，也不会把其他卡片挤走。
 */
export function snapWidgetRect(
  rect: Pick<SceneWidget, "x" | "y" | "w" | "h">,
  siblings: ReadonlyArray<Pick<SceneWidget, "x" | "y" | "w" | "h">>,
  threshold = 1.1,
): Pick<SceneWidget, "x" | "y" | "w" | "h"> {
  const xCandidates = [
    2,
    98 - rect.w,
    50 - rect.w / 2,
    ...siblings.flatMap((item) => [
      item.x,
      item.x + item.w - rect.w,
      item.x + item.w,
      item.x - rect.w,
      item.x + item.w / 2 - rect.w / 2,
    ]),
  ];
  const yCandidates = [
    2,
    97 - rect.h,
    50 - rect.h / 2,
    ...siblings.flatMap((item) => [
      item.y,
      item.y + item.h - rect.h,
      item.y + item.h,
      item.y - rect.h,
      item.y + item.h / 2 - rect.h / 2,
    ]),
  ];
  const nearest = (value: number, candidates: number[]): number => {
    let best = value;
    let distance = threshold;
    for (const candidate of candidates) {
      const nextDistance = Math.abs(candidate - value);
      if (nextDistance < distance) {
        best = candidate;
        distance = nextDistance;
      }
    }
    return best;
  };
  return { ...rect, x: nearest(rect.x, xCandidates), y: nearest(rect.y, yCandidates) };
}
