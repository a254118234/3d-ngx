import { Entity } from "@playcanvas/react";
import { Environment, Light, Render } from "@playcanvas/react/components";
import { useApp } from "@playcanvas/react/hooks";
import { Color, StandardMaterial, TONEMAP_ACES2, Vec3 } from "playcanvas";
import { useEffect } from "react";
import { DEFAULT_ENGINE_CONFIG } from "../core/EngineConfig";
import { EngineManager } from "../core/EngineManager";

export function SceneLights({
  gridEnabled = true,
  clearColor,
  groundColor,
  hudMode = false,
}: {
  gridEnabled?: boolean;
  clearColor?: string;
  groundColor?: string;
  hudMode?: boolean;
}) {
  const app = useApp();

  /*
   * 清屏色必须设在 scene 上，不能设在 camera 上（CameraComponent.clearColor 只有 setter 没有 getter）。
   */
  useEffect(() => {
    if (!clearColor) return;
    const scene = app.scene as unknown as { clearColor: Color };
    scene.clearColor = new Color().fromString(clearColor);
  }, [app, clearColor]);

  /*
   * ★ 对齐 hvac-3d-showcase SKILL §零 & §4.1 三条硬红线之一：
   * 全程只用纯中性白光（主方向光 #FFFFFF 强度 1.3 + 半球中性补光 #FFFFFF / #8A96A0），
   * ACES 色调映射 exposure = 1.05，绝不使用暖黄或冷蓝染色灯光避免金属外壳偏色。
   */
  useEffect(() => {
    const scene = app.scene as unknown as {
      ambientLight: Color;
      exposure: number;
      rendering?: { toneMapping: number };
      skyboxIntensity?: number;
    };
    scene.ambientLight = new Color().fromString(DEFAULT_ENGINE_CONFIG.ambient);
    scene.exposure = DEFAULT_ENGINE_CONFIG.exposure;
    if (scene.rendering) scene.rendering.toneMapping = TONEMAP_ACES2;
    if (typeof scene.skyboxIntensity === "number") scene.skyboxIntensity = 0.35;
  }, [app]);

  /*
   * ★ 对齐 hvac-3d-showcase SKILL §零 & §4.2 硬红线之三：
   * HUD 运行态大屏严禁铺设不透明地面板（ground slab），仅保留单层自适应基准网格（base-grid）；
   * Studio 编辑态保留地面材质以便拖入模型定位。
   */
  useEffect(() => {
    const entity = app.root.findByName("ground") as unknown as {
      enabled?: boolean;
      render?: {
        meshInstances?: Array<{ material?: StandardMaterial; receiveShadow?: boolean; castShadow?: boolean }>;
        receiveShadows?: boolean;
        castShadows?: boolean;
      };
    } | null;
    if (!entity) return;
    if (hudMode) {
      entity.enabled = false;
      return;
    }
    entity.enabled = true;
    if (!entity.render) return;
    const mat = new StandardMaterial();
    mat.diffuse = new Color().fromString(groundColor || DEFAULT_ENGINE_CONFIG.clearColor);
    mat.useSkybox = false;
    mat.update();
    const render = entity.render as unknown as {
      meshInstances?: Array<{ material: StandardMaterial; receiveShadow?: boolean; castShadow?: boolean }>;
      receiveShadows?: boolean;
      castShadows?: boolean;
    };
    render.castShadows = false;
    render.receiveShadows = true;
    for (const mi of render.meshInstances ?? []) {
      mi.material = mat;
      mi.receiveShadow = true;
      mi.castShadow = false;
    }
  }, [app, groundColor, hudMode]);

  /*
   * ★ 自适应单层基准网格（base-grid，SKILL §4.2）：
   * 紧贴模型包围盒底面 `box.min.y - 0.002`，跨度 `max(dx, dz) * 1.6`，分段 `clamp(round(size), 8, 60)`；
   * 深色主题主线 #3B5A80 / 次线 #22344D，浅色主题主线 #7F93AD / 次线 #B3C0D1。
   */
  useEffect(() => {
    if (!gridEnabled) return;
    const dark = hudMode || Boolean(groundColor);
    const major = dark ? new Color(0x3b / 255, 0x5a / 255, 0x80 / 255) : new Color(0x7f / 255, 0x93 / 255, 0xad / 255);
    const minor = dark ? new Color(0x22 / 255, 0x34 / 255, 0x4d / 255) : new Color(0xb3 / 255, 0xc0 / 255, 0xd1 / 255);

    const onPrerender = () => {
      const bounds = EngineManager.instance.getModelBounds();
      let cx = 0;
      let cz = 0;
      let y = -0.002;
      let span = DEFAULT_ENGINE_CONFIG.gridSize * 2;
      if (bounds) {
        cx = (bounds.min[0] + bounds.max[0]) / 2;
        cz = (bounds.min[2] + bounds.max[2]) / 2;
        y = bounds.min[1] - 0.002;
        const dx = Math.max(bounds.max[0] - bounds.min[0], 4);
        const dz = Math.max(bounds.max[2] - bounds.min[2], 4);
        span = Math.max(dx, dz) * 1.6;
      }
      const divs = Math.min(60, Math.max(8, Math.round(span)));
      const step = span / divs;
      const half = span / 2;
      for (let idx = 0; idx <= divs; idx += 1) {
        const offset = -half + idx * step;
        const color = idx % 5 === 0 ? major : minor;
        app.drawLine(new Vec3(cx - half, y, cz + offset), new Vec3(cx + half, y, cz + offset), color, true);
        app.drawLine(new Vec3(cx + offset, y, cz - half), new Vec3(cx + offset, y, cz + half), color, true);
      }
    };
    app.on("prerender", onPrerender);
    return () => {
      app.off("prerender", onPrerender);
    };
  }, [app, gridEnabled, groundColor, hudMode]);

  return (
    <>
      <Environment showSkybox={false} />
      <Entity name="sun" rotation={[52, -38, 0]}>
        <Light
          type="directional"
          intensity={1.3}
          color="#ffffff"
          castShadows={!hudMode}
          shadowIntensity={0.28}
          shadowDistance={90}
          shadowResolution={2048}
          shadowBias={0.04}
          normalOffsetBias={0.06}
        />
      </Entity>
      <Entity name="fill" position={[8, 16, 8]}>
        <Light type="omni" intensity={0.42} range={160} color="#ffffff" />
      </Entity>
      <Entity name="rim" position={[-12, 10, -10]}>
        <Light type="omni" intensity={0.22} range={140} color="#8a96a0" />
      </Entity>
      <Entity name="ground" position={[0, -0.02, 0]} scale={[200, 1, 200]}>
        <Render type="plane" />
      </Entity>
    </>
  );
}
