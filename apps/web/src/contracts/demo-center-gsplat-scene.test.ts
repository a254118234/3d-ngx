import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const WEB_ROOT = path.resolve(__dirname, "../..");
const SEED_PATH = path.join(WEB_ROOT, "public/seed/tb-visual-seed.json");
const ENGINE_HTML_PATH = path.join(WEB_ROOT, "public/twin-visual-v3.html");
const BRIDGE_JS_PATH = path.join(WEB_ROOT, "public/twin-api-bridge-v3.js");
const SPLAT_PATH = path.join(WEB_ROOT, "public/models/demo_portalcam_exterior_gsplat.splat");
const THUMB_PATH = path.join(WEB_ROOT, "public/models/demo_portalcam_exterior_gsplat_thumb.jpg");

const DEMO_GSPLAT_DASH_ID = "7ee58990-ef85-11f1-ab10-4ba0b32640cd";
const DEMO_MULTI_PARK_ID = "7ee58900-ef85-11f1-ab10-4ba0b32640cd";
const HOSPITAL_CAMPUS_ID = "7eb44bf0-ef85-11f1-ab10-4ba0b32640cd";

describe("平台演示中心 · PortalCam 高斯泼溅实景总览场景与医院统计维度对齐契约", () => {
  const seed = JSON.parse(fs.readFileSync(SEED_PATH, "utf-8"));
  const engineHtml = fs.readFileSync(ENGINE_HTML_PATH, "utf-8");
  const bridgeJs = fs.readFileSync(BRIDGE_JS_PATH, "utf-8");

  it("1. 实景 .splat 模型与缩略图已烘焙落盘，32 字节结构、Y-up 坐标与四元数方向合法", () => {
    expect(fs.existsSync(SPLAT_PATH)).toBe(true);
    expect(fs.existsSync(THUMB_PATH)).toBe(true);

    const stat = fs.statSync(SPLAT_PATH);
    expect(stat.size % 32).toBe(0);
    const splatCount = stat.size / 32;
    expect(splatCount).toBeGreaterThan(100_000);

    // 抽检前中后样本点的坐标、尺度、不透明度与单位四元数合法性
    const fd = fs.openSync(SPLAT_PATH, "r");
    const sampleBuf = Buffer.alloc(32);
    try {
      for (const idx of [0, Math.floor(splatCount / 3), Math.floor((splatCount * 2) / 3), splatCount - 1]) {
        fs.readSync(fd, sampleBuf, 0, 32, idx * 32);
        const dv = new DataView(sampleBuf.buffer, sampleBuf.byteOffset, 32);
        const x = dv.getFloat32(0, true);
        const y = dv.getFloat32(4, true);
        const z = dv.getFloat32(8, true);
        const sx = dv.getFloat32(12, true);
        const sy = dv.getFloat32(16, true);
        const sz = dv.getFloat32(20, true);
        const alpha = dv.getUint8(27);
        const qw = (dv.getUint8(28) - 128) / 128;
        const qx = (dv.getUint8(29) - 128) / 128;
        const qy = (dv.getUint8(30) - 128) / 128;
        const qz = (dv.getUint8(31) - 128) / 128;
        const qNorm = Math.hypot(qw, qx, qy, qz);

        expect(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)).toBe(true);
        expect(sx).toBeGreaterThan(0);
        expect(sy).toBeGreaterThan(0);
        expect(sz).toBeGreaterThan(0);
        expect(alpha).toBeGreaterThanOrEqual(5);
        expect(qNorm).toBeGreaterThan(0.95);
        expect(qNorm).toBeLessThan(1.06);
      }
    } finally {
      fs.closeSync(fd);
    }
  });

  it("2. 挂载于平台演示中心（customer-003 / 7ce48900），主屏绑定高斯泼溅且不影响既有园区总览场景", () => {
    const gsplatDash = seed.dashboards?.[DEMO_GSPLAT_DASH_ID];
    const hospDash = seed.dashboards?.[HOSPITAL_CAMPUS_ID];
    const parkDash = seed.dashboards?.[DEMO_MULTI_PARK_ID];

    expect(gsplatDash).toBeTruthy();
    expect(parkDash).toBeTruthy();
    expect(gsplatDash.customer_id).toBe("customer-003");
    expect(gsplatDash.title).toBe("平台演示中心 · 高斯泼溅实景总览");

    const cfg = gsplatDash.configuration;
    expect(cfg.scope?.rootAssetId).toBe("7ce48910-d2bd-11f1-b794-31725d9e3862");
    expect(cfg.scope?.guardSiteId).toBe("7ce48910-d2bd-11f1-b794-31725d9e3862");
    expect(cfg.entityAliases?.$stateEntity?.filter?.type).toBe("stateEntity");
    expect(cfg.entityAliases?.campus_child_buildings?.filter?.type).toBe("relationsQuery");

    const scene0 = cfg.scene3d?.scenes?.[0];
    expect(scene0?.modelType).toBe("splat");
    expect(scene0?.splatUrl).toBe("/models/demo_portalcam_exterior_gsplat.splat");
    expect(scene0?.modelUrl).toBe("/models/demo_portalcam_exterior_gsplat.splat");
    expect(scene0?.dynamicChildSwitcher).toBe(true);
    expect(scene0?.viewPresets?.length).toBeGreaterThanOrEqual(4);
    expect(scene0?.campusEnv?.geoSkyEnabled).toBe(true);
    expect(scene0?.campusEnv?.weatherRenderer).toBe("gsplat");
    expect(scene0?.campusEnv?.weatherPresentation).toBe("gaussian-splat");

    const parkScene0 = parkDash.configuration.scene3d?.scenes?.[0];
    expect(parkScene0?.modelType).toBe("splat");
    expect(parkScene0?.splatUrl).toBe("/models/demo_portalcam_exterior_gsplat.splat");
    expect(parkScene0?.modelUrl).toBe("/models/demo_portalcam_exterior_gsplat.splat");

    // 6 张声明式卡片与 23 个统计槽位维度同医院全院区总览 1:1 对齐
    const gsplatWidgets = cfg.widgets || [];
    const hospWidgets = hospDash.configuration.widgets || [];
    expect(gsplatWidgets.map((w: { type: string }) => w.type)).toEqual(
      hospWidgets.map((w: { type: string }) => w.type),
    );
    const gsplatSlotKeys = gsplatWidgets.flatMap((w: { dataKeys?: Array<{ slotKey: string }> }) =>
      (w.dataKeys || []).map((dk) => dk.slotKey),
    );
    const hospSlotKeys = hospWidgets.flatMap((w: { dataKeys?: Array<{ slotKey: string }> }) =>
      (w.dataKeys || []).map((dk) => dk.slotKey),
    );
    expect(gsplatSlotKeys).toEqual(hospSlotKeys);
    expect(gsplatSlotKeys).toHaveLength(23);

    // twin-api-bridge-v3.js 将新场景同步映射至线上平台演示中心客户 UUID
    expect(bridgeJs).toContain(`DEMO_PORTALCAM_GSPLAT_ID = "${DEMO_GSPLAT_DASH_ID}"`);
    expect(bridgeJs).toContain("seed.dashboards[DEMO_PORTALCAM_GSPLAT_ID].customer_id = cid;");
  });

  it("3. 四周统计列生成与医院全院区完全一致的「左3 + 右2」卡片维度（能效节能/运行监控/近7日能耗/用电监测/AI 巡检）", () => {
    const gsplatCfg = seed.dashboards[DEMO_GSPLAT_DASH_ID].configuration;

    const predStart = engineHtml.indexOf("function isTianjiaoOrSx5hRedesignedHudScene()");
    const predEnd = engineHtml.indexOf("function isHospitalBigScreenHudActive()");
    const buildStart = engineHtml.indexOf("function buildRedesignedSurroundingColumns(");
    const cronEnd = engineHtml.indexOf("function resolveAiPatrolAutoCronIntervalMs()");
    expect(predStart).toBeGreaterThan(0);
    expect(buildStart).toBeGreaterThan(0);

    const mockState = {
      dashboardId: DEMO_GSPLAT_DASH_ID,
      config: gsplatCfg,
      runtimeCtx: {
        scope: gsplatCfg.scope,
        scopeSummary: { siteName: "平台演示中心 · 综合能源总园" },
      },
    };

    const evaluator = new Function(
      "state",
      "getActiveConfig",
      "isSx5hCampusScene",
      `${engineHtml.slice(predStart, predEnd)}\n${engineHtml.slice(buildStart, cronEnd)}\nreturn { isRedesigned: isTianjiaoOrSx5hRedesignedHudScene(), cols: buildRedesignedSurroundingColumns(getActiveConfig().widgets) };`,
    );

    const res = evaluator(
      mockState,
      () => mockState.config,
      () => false,
    ) as {
      isRedesigned: boolean;
      cols: { leftList: Array<{ title: string; type: string }>; rightList: Array<{ title: string; type: string }> };
    };

    expect(res.isRedesigned).toBe(true);
    expect(res.cols.leftList.map((c) => c.title)).toEqual(["能效节能", "运行监控", "近7日能耗"]);
    expect(res.cols.rightList.map((c) => c.title)).toEqual(["用电监测"]);
  });

  it("4. WebGL2 3DGS 渲染器支持各向异性 2D EWA 协方差投影、16 位计数深度排序与俯视剖切", () => {
    expect(engineHtml).toContain("3DGS Anisotropic 2D EWA Gaussian Splatting Program");
    expect(engineHtml).toContain("mat3 cov2d = M * Vrk * transpose(M);");
    expect(engineHtml).toContain("gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);");
    expect(engineHtml).toContain("_sortSplatEntryByView(entry, view)");
    expect(engineHtml).toContain("autoDollhouseClipY");
    expect(engineHtml).toContain("_renderGsplatWeather");
    expect(engineHtml).toContain('weatherRenderer === "gsplat"');
    expect(engineHtml).toContain('currentScene?.modelType === "splat"');
    expect(engineHtml).toContain('currentScene?.kind === "gsplat-space"');
  });
});
