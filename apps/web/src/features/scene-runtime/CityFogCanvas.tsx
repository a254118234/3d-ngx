import { useEffect, useRef } from "react";
import type { TransitionAnimationSpec } from "../../services/transition/transition-registry";
import { CityFogRenderer, type CitySpark } from "./city-fog-renderer";

/**
 * 「城市破雾激光」过场的挂载层（2026-12-04 从 3d-api 移植）。
 *
 * <p>它与 `<SmartAssemblyCanvas>` 并列，由 `isCityDomain()` 在
 * `SciFiSceneTransition` 里分流。两者接口相同（spec + progress），
 * 但渲染路径完全不同 —— 这里没有装配演员，只有 WebGL2 城市 + Canvas2D 激光。
 *
 * <h3>坐标与 DPR（改这里要小心）</h3>
 * 可见 canvas 的 backing store 是 `w*dpr × h*dpr`，但**绘制一律用 CSS 逻辑像素**：
 * 进入绘制前把变换设成 `scale(dpr)`，于是 renderer 里所有几何都是逻辑坐标。
 * renderer 内部再把 WebGL 结果渲染到 `w*dpr × h*dpr` 的离屏 canvas，
 * 最后 `drawImage(canvas, 0, 0, w, h)` 缩回逻辑尺寸 —— 这是原实现的写法，
 * 换成别的组合会出现「激光与楼体错位」或「高分屏发虚」。
 *
 * <h3>为什么自己跑 rAF</h3>
 * 父组件只给 `progress`（0..1），但激光的噪声场、雾的漂移、粒子推进都用
 * **真实流逝秒数**（原实现的 `elapsed`），不是进度的线性函数。
 * 所以这里独立计时，只把进度透传给 renderer。
 */
export function CityFogCanvas({
  spec,
  progress,
  loopPreview = false,
}: {
  spec: TransitionAnimationSpec;
  progress: number;
  /** 配置面板的缩略预览：无进度终点、相机持续环绕、不画里程碑标注。 */
  loopPreview?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<CityFogRenderer | null>(null);
  /** 粒子池跨帧复用：每帧重建会丢掉正在飞的火花（视觉上"闪断"）。 */
  const sparksRef = useRef<CitySpark[]>([]);
  const progressRef = useRef(progress);
  progressRef.current = progress;
  const specRef = useRef(spec);
  specRef.current = spec;
  const loopRef = useRef(loopPreview);
  loopRef.current = loopPreview;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const renderer = new CityFogRenderer();
    rendererRef.current = renderer;
    const startedAt = performance.now();
    let raf = 0;

    const draw = () => {
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      // 容器尺寸优先；挂载瞬间可能还是 0，退回视口尺寸避免除零。
      const w = canvas.clientWidth || window.innerWidth;
      const h = canvas.clientHeight || window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const bw = Math.max(2, Math.floor(w * dpr));
      const bh = Math.max(2, Math.floor(h * dpr));
      if (canvas.width !== bw || canvas.height !== bh) {
        canvas.width = bw;
        canvas.height = bh;
      }

      const elapsed = (performance.now() - startedAt) / 1000;
      const current = specRef.current;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // 城市系列是"全屏过场"，progress 到达 1 后仍需把最后一帧画完，
      // 由父组件负责淡出（fadingOut），所以这里不做提前 return。
      renderer.render(
        ctx,
        w,
        h,
        { domain: current.domain, palette: current.palette },
        Math.max(0, Math.min(1, progressRef.current)),
        elapsed,
        sparksRef.current,
        loopRef.current,
      );
      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      renderer.dispose();
      rendererRef.current = null;
      sparksRef.current = [];
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      data-testid="city-fog-canvas"
      style={{
        display: "block",
        width: "100%",
        height: "100%",
        // 城市背景本身是深色，先给底色避免 WebGL 初始化前的一帧白闪。
        background: spec.palette.bg,
      }}
    />
  );
}
