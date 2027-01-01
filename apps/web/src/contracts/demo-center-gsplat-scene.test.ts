import fs from "node:fs";
import path from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

const REPO_ROOT = path.resolve(__dirname, "..", "..", "..", "..");
const SEED_PATH = path.join(REPO_ROOT, "apps/web/public/seed/tb-visual-seed.json");
const ENGINE_HTML_PATH = path.join(REPO_ROOT, "apps/web/public/twin-visual-v3.html");
const BRIDGE_JS_PATH = path.join(REPO_ROOT, "apps/web/public/twin-api-bridge-v3.js");
const LCC2_PATH = path.join(REPO_ROOT, "apps/web/public/models/xinglonghu_office_lcc2/scene.lcc2");
const PC_VENDOR_PATH = path.join(REPO_ROOT, "apps/web/public/models/vendor/playcanvas-2.24.2.min.js");

const DEMO_GSPLAT_DASH_ID = "7ee58990-ef85-11f1-ab10-4ba0b32640cd";
const DEMO_MULTI_PARK_ID = "7ee58900-ef85-11f1-ab10-4ba0b32640cd";
const HOSPITAL_CAMPUS_ID = "7eb44bf0-ef85-11f1-ab10-4ba0b32640cd";

describe("平台演示中心 · 兴隆湖办公楼 PlayCanvas LCC2 高斯泼溅实景契约", () => {
  const seed = JSON.parse(fs.readFileSync(SEED_PATH, "utf8"));
  const engineHtml = fs.readFileSync(ENGINE_HTML_PATH, "utf8");
  const bridgeJs = fs.readFileSync(BRIDGE_JS_PATH, "utf8");

  it("1. 平台演示中心删除其他所有场景，仅保留兴隆湖办公楼 LCC2 高斯泼溅实景并设为默认场景", () => {
    expect(seed.dashboards?.[DEMO_MULTI_PARK_ID]).toBeUndefined();
    const demoDashboards = Object.values(seed.dashboards || {}).filter(
      (d: any) => d?.customer_id === "customer-003" || String(d?.title || "").includes("平台演示中心"),
    );
    expect(demoDashboards).toHaveLength(1);
    expect((demoDashboards[0] as any).id).toBe(DEMO_GSPLAT_DASH_ID);

    const demoCust = (seed.customers || []).find((c: any) => c.id === "customer-003");
    expect(demoCust?.additionalInfo?.defaultTopologyId).toBe(DEMO_GSPLAT_DASH_ID);
    expect(demoCust?.additionalInfo?.defaultDashboardId).toBe(DEMO_GSPLAT_DASH_ID);
  });

  it("2. 兴隆湖办公楼 LCC2 资产、PlayCanvas 2.24.2 运行时及 SOG 分片完整就绪", () => {
    expect(fs.existsSync(LCC2_PATH)).toBe(true);
    expect(fs.existsSync(PC_VENDOR_PATH)).toBe(true);

    const lcc2 = JSON.parse(fs.readFileSync(LCC2_PATH, "utf8"));
    expect(lcc2.splatType).toBe(".sog");
    const splatFiles: string[] = lcc2.root?.splatFiles || [];
    expect(splatFiles.length).toBeGreaterThanOrEqual(90);
    for (const rel of splatFiles) {
      expect(fs.existsSync(path.join(path.dirname(LCC2_PATH), rel))).toBe(true);
    }
  });

  it("3. 周围统计卡片（6卡片/23槽位）与医院全院区总览 1:1 对齐，且引擎已接入 PlayCanvas LCC2", () => {
    const demoDash = seed.dashboards[DEMO_GSPLAT_DASH_ID];
    const hospDash = seed.dashboards[HOSPITAL_CAMPUS_ID];
    expect(demoDash?.configuration?.meta?.hudLayout).toBe("hospital-redesigned");
    expect(demoDash?.configuration?.meta?.matchHospitalHudDimensions).toBe(true);

    const demoWidgets = demoDash.configuration.widgets || [];
    const hospWidgets = hospDash.configuration.widgets || [];
    expect(demoWidgets).toHaveLength(hospWidgets.length);
    expect(demoWidgets.map((w: any) => w.id)).toEqual(hospWidgets.map((w: any) => w.id));

    expect(engineHtml).toContain("class PlayCanvasLcc2Controller");
    expect(engineHtml).toContain('id="playcanvasCanvas"');
    expect(bridgeJs).toContain("/models/xinglonghu_office_lcc2/scene.lcc2");
  });

  it("4. 演示中心 3DGS 具备自动巡游、1.5M 流式预算与 LCC2 加载器收尾", async () => {
    const demoScene = seed.dashboards[DEMO_GSPLAT_DASH_ID].configuration.scene3d.scenes[0];
    expect(demoScene.lcc2Config.splatBudget).toBe(1500000);
    expect(demoScene.lcc2Config.autoTour).toBe(true);
    expect(demoScene.lcc2Config.tour.length).toBeGreaterThanOrEqual(4);
    expect(demoScene.camera.pos).toEqual([0, 100, 100]);

    // 在内存里调用实际配置处理分支。仅替换传输与外部依赖，避免只匹配脚本中的常数。
    const start = bridgeJs.indexOf("    const cfgMatch = ");
    const end = bridgeJs.indexOf("    const rtMatch = ", start);
    expect(start).toBeGreaterThan(0);
    expect(end).toBeGreaterThan(start);
    const loadConfig = runInNewContext(
      "(async (p, seed) => {" + bridgeJs.slice(start, end) + "})",
      {
        method: "GET", canonicalDashId: (id: string) => id,
        buildRuntimeContextForDashboard: async () => {},
        jsonResponse: (value: unknown) => value,
        DEMO_PORTALCAM_GSPLAT_ID: DEMO_GSPLAT_DASH_ID,
        DEMO_MULTI_ENERGY_PARK_ID: DEMO_MULTI_PARK_ID,
        DEMO_LOCAL_TELEMETRY_SNAPSHOT: {},
      },
    );
    for (const id of [DEMO_GSPLAT_DASH_ID, DEMO_MULTI_PARK_ID, HOSPITAL_CAMPUS_ID]) {
      const scene = { lcc2Config: { splatBudget: 6000000, autoTour: false } };
      const dashboards = { [id]: { configuration: { scene3d: { scenes: [scene] } } } };
      const result = await loadConfig(`/api/energy/topologies/${id}/config`, { dashboards });
      const config = result.configuration.scene3d.scenes[0].lcc2Config;
      if (id === HOSPITAL_CAMPUS_ID) {
        expect(config).toEqual({ splatBudget: 6000000, autoTour: false });
      } else {
        expect(config.splatBudget).toBe(demoScene.lcc2Config.splatBudget);
        expect(config.autoTour).toBe(true);
        expect(config.tour.length).toBeGreaterThanOrEqual(4);
      }
    }
    expect(engineHtml).toContain("gs.splatBudget = lcc2Cfg.splatBudget");
    expect(engineHtml).toContain("isTourActive()");
    expect(engineHtml).toContain("this._updateTour(clampDt)");
    expect(engineHtml).toContain("stepGt150LoaderChoreography(Math.min(0.05");
    expect(engineHtml).toContain("lcc2-tour-pill");
  });

  it("5. 演示中心运行时挂载 COS 六栋楼入口，并保留旧场景回退", () => {
    expect(engineHtml).toContain('frame.src = "/models/xinglonghu_6b_20261229/index.html?v=a3e41c4f"');
    expect(engineHtml).toContain('frame.title = "兴隆湖六栋办公楼"');
    expect(engineHtml).toContain('restore.textContent = "原版场景"');
    expect(engineHtml).toContain("frame.contentDocument?.getElementById(\"scene\")");
  });
});
