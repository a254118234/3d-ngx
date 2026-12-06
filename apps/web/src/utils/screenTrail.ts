/**
 * WP4.3 · 3D ↔ 2D 跨维度大屏跳转路径栈（?trail=）编解码工具。
 *
 * 支持「五院院区总览 (3D) -> 10号楼地下冷热源机房 (3D) -> 10号楼地下机房工艺组态 (2D)」
 * 任意节点平级互跳与一键逐级返回，纯 URL 无状态传递，刷新不丢失。
 */

export interface ScreenTrailStep {
  kind: "2d" | "3d";
  id: string;
  title: string;
}

const MAX_TRAIL_STEPS = 4;

export function parseScreenTrail(raw: string | null | undefined): ScreenTrailStep[] {
  if (!raw) return [];
  try {
    const decoded = decodeURIComponent(raw);
    const parsed = JSON.parse(decoded) as unknown;
    if (!Array.isArray(parsed)) return [];
    const out: ScreenTrailStep[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const rec = item as Record<string, unknown>;
      const id = typeof rec.id === "string" ? rec.id.trim() : "";
      if (!id) continue;
      const kind = rec.kind === "2d" ? "2d" : "3d";
      const title = typeof rec.title === "string" && rec.title.trim() ? rec.title.trim() : id;
      out.push({ kind, id, title });
    }
    return out.slice(-MAX_TRAIL_STEPS);
  } catch {
    return [];
  }
}

export function appendScreenTrail(
  existing: ScreenTrailStep[],
  step: ScreenTrailStep,
): ScreenTrailStep[] {
  const cleanId = step.id.trim();
  if (!cleanId) return existing;
  // 若栈中已存在目标或相同屏，截断到其前序，避免 A -> B -> A 循环堆叠
  const hitIdx = existing.findIndex((x) => x.id === cleanId && x.kind === step.kind);
  const base = hitIdx >= 0 ? existing.slice(0, hitIdx) : existing;
  return [...base, step].slice(-MAX_TRAIL_STEPS);
}

export function serializeScreenTrail(steps: ScreenTrailStep[]): string {
  if (!steps.length) return "";
  return encodeURIComponent(JSON.stringify(steps.slice(-MAX_TRAIL_STEPS)));
}
