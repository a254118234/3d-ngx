/**
 * 批56（task-22）：图片落对象时「容器盒 ＋ 真图比例」的共用口径。
 *
 * ⚠ 口径定性（2026-10-04 用户拍板 / 队长裁定 1–5）：这是**主动改进**，不是「补齐活站行为」。
 * 活站对应的入口一律按素材表声明盒硬落（非等比项落下来就变形），我们按用户要求改为
 * 「在容器盒内按真图比例装进去」。
 *
 * 公式（三入口共用）：
 *   scale = Math.min(boxW / naturalW, boxH / naturalH)
 *   w = Math.max(1, Math.round(naturalW * scale))
 *   h = Math.max(1, Math.round(naturalH * scale))
 * 容器盒 box 的来源按入口不同：
 *   - 「上传自己的图片」：象限框 canvasW/2 × canvasH/2（另有「能塞进画布 ⇒ 原像素」早返回）
 *   - 「素材库点击」/「拖拽落画布」：条目声明盒 props.w/h（＝版式意图，作为上限，不加画布约束）
 */
export type SizeBox = { width: number; height: number };

/**
 * 声明盒与真图比例差的容忍门（百分比）。
 *
 * 取值依据（2026-10-04 实测，器械 `_150交接\_tmp\w32\recon-assets2.cjs`）：
 * 范围内 133 条素材条目中 42 条会被上式改盒，其中 13 条「比例差 ≤1%」
 * （实测最小 0.141%、最大 0.968%），套公式只产生 1–2px 的无意义位移
 * （如 59 暗绿宽屏面板 400×250 → 399×250）。1% 以下肉眼不可辨，故此类条目
 * 保持声明盒原值 ⇒ 改动集从 42 条收敛到 29 条，并使
 * 「声明盒与真图同比例 ⇒ 逐值不变」成为硬不变量（25 条精确同值项实测 changed=0）。
 */
export const DECLARED_BOX_RATIO_GATE_PCT = 1;

/** 把真图按比例装进容器盒；box 无效 ⇒ null（调用方自行回退旧行为）；natural 无效 ⇒ 返回 box（保留声明盒原值）。 */
export function fitIntoBox(
  natural: SizeBox | null,
  box: SizeBox | null,
  ratioGatePct: number = 0,
): SizeBox | null {
  if (!box || !(box.width > 0) || !(box.height > 0)) return null;
  if (!natural || !(natural.width > 0) || !(natural.height > 0)) return box;
  const naturalRatio = natural.width / natural.height;
  const boxRatio = box.width / box.height;
  if (ratioGatePct > 0 && (Math.abs(naturalRatio - boxRatio) / naturalRatio) * 100 <= ratioGatePct) {
    return box;
  }
  const scale = Math.min(box.width / natural.width, box.height / natural.height);
  return {
    width: Math.max(1, Math.round(natural.width * scale)),
    height: Math.max(1, Math.round(natural.height * scale)),
  };
}

import { resolveSgueRuntimeAssetUrl } from "./ui-render";

/** 探测位图/矢量图真实尺寸（浏览器解码）；非正数或解码失败 ⇒ null。⛔ 不用 fetch/DOMParser。 */
export function probeNaturalSize(src: string): Promise<SizeBox | null> {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const resolvedUrl = resolveSgueRuntimeAssetUrl(src);
    const probe = new Image();
    if (/^https?:\/\//i.test(resolvedUrl)) {
      probe.crossOrigin = "anonymous";
    }
    probe.onload = () => {
      const width = probe.naturalWidth;
      const height = probe.naturalHeight;
      resolve(width > 0 && height > 0 ? { width, height } : null);
    };
    probe.onerror = () => resolve(null);
    probe.src = resolvedUrl;
  });
}
