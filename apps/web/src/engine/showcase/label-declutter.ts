export interface DeclutterLabel {
  x: number;
  y: number;
  shortLbl: string;
  metaText?: string;
  isSelected?: boolean;
  isFault?: boolean;
  isAlarm?: boolean;
  isKey?: boolean;
}

const LABEL_HEIGHT = 22;
const GAP = 3;

function estimateWidth(label: DeclutterLabel): number {
  const text = `${label.shortLbl}${label.metaText ? ` ${label.metaText}` : ""}`;
  let width = 24;
  for (const ch of text) width += /[\u0000-\u00ff]/.test(ch) ? 6.5 : 11.5;
  return width;
}

function priority(label: DeclutterLabel): number {
  if (label.isSelected) return 0;
  if (label.isFault) return 1;
  if (label.isAlarm) return 2;
  if (label.isKey) return 3;
  return 4;
}

/**
 * 三维标签避让：标签锚在底边中点（translate(-50%, -100%)）。
 * 按“选中 > 故障 > 告警 > 重点 > 普通”的顺序保留，和已保留标签重叠的隐藏。
 * 离镜头更近、拉近后标签分开，隐藏的会重新出现。
 */
export function declutterLabels<T extends DeclutterLabel>(labels: T[]): T[] {
  const order = labels
    .map((label, index) => ({ label, index }))
    .sort((a, b) => priority(a.label) - priority(b.label) || a.label.y - b.label.y || a.index - b.index);
  const kept: Array<{ left: number; right: number; top: number; bottom: number }> = [];
  const keep = new Set<number>();
  for (const { label, index } of order) {
    const half = estimateWidth(label) / 2;
    const box = { left: label.x - half - GAP, right: label.x + half + GAP, top: label.y - LABEL_HEIGHT - GAP, bottom: label.y + GAP };
    const hit = kept.some((other) => box.left < other.right && box.right > other.left && box.top < other.bottom && box.bottom > other.top);
    if (hit && !label.isSelected) continue;
    kept.push(box);
    keep.add(index);
  }
  return labels.filter((_, index) => keep.has(index));
}
