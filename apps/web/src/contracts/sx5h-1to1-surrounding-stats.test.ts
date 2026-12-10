import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";

const PUBLIC_DIR = path.resolve(__dirname, "../../public");
const SEED_PATH = path.join(PUBLIC_DIR, "seed/tb-visual-seed.json");
const TPL_PATH = path.join(PUBLIC_DIR, "template-packs/tpl-sx5h-campus/template.json");
const ENGINE_HTML_PATH = path.join(PUBLIC_DIR, "twin-visual-v3.html");
const BRIDGE_JS_PATH = path.join(PUBLIC_DIR, "twin-api-bridge-v3.js");
const HOST_TSX_PATH = path.resolve(__dirname, "../features/scene-runtime/Original3dVisualHost.tsx");

const SX5H_CAMPUS_DASH_ID = "7eb44bf0-ef85-11f1-ab10-4ba0b32640cd";

describe("山西省第五人民医院三维环绕 1:1 六大能耗统计维度、后台合并接口与楼栋拓扑契约", () => {
  const seed = JSON.parse(fs.readFileSync(SEED_PATH, "utf8"));
  const tpl = JSON.parse(fs.readFileSync(TPL_PATH, "utf8"));
  const engineHtml = fs.readFileSync(ENGINE_HTML_PATH, "utf8");
  const bridgeJs = fs.readFileSync(BRIDGE_JS_PATH, "utf8");
  const hostTsx = fs.readFileSync(HOST_TSX_PATH, "utf8");

  it("1. 种子与模板包六张卡片保持既有 canonical type 并对齐 1:1 统计标题与 GB/T 51161 基准线", () => {
    const expectedPairs: Array<[string, string]> = [
      ["hospital-energy-overview-card", "节能率"],
      ["hospital-zone-breakdown-card", "运行参数"],
      ["hospital-energy-trend-card", "近7日能耗统计"],
      ["hospital-assurance-posture-card", "能效SCOP"],
      ["hospital-safety-brief-card", "用电监测"],
      ["hospital-patrol-nav-card", "医院能耗对标"],
    ];

    const dashCfg = seed.dashboards?.[SX5H_CAMPUS_DASH_ID]?.configuration;
    expect(dashCfg).toBeTruthy();
    const tplCfg = tpl.configuration || tpl;

    for (const cfg of [dashCfg, tplCfg]) {
      expect(cfg.siteAttrs?.buildingAreaM2).toBe(118500);
      expect(cfg.siteAttrs?.benchmarkEuiKwhM2).toBe(85);
      expect(cfg.siteAttrs?.guideEuiKwhM2).toBe(70);
      for (const [wType, wTitle] of expectedPairs) {
        const hit = (cfg.widgets || []).find((w: { type: string }) => w.type === wType);
        expect(hit, `缺少 widget ${wType}`).toBeTruthy();
        expect(hit.title).toBe(wTitle);
      }
    }
  });

  it("2. 3D 引擎具备 1:1 六大卡片钩子、单次合并同期比对接口与 5 栋临床楼分项子场站绑定", () => {
    const requiredCardHooks = [
      'data-sx5h-card="saving-rate"',
      'data-sx5h-card="operating-params"',
      'data-sx5h-card="trend-7d"',
      'data-sx5h-card="scop-gauge"',
      'data-sx5h-card="elec-monitor"',
      'data-sx5h-card="hospital-benchmark"',
    ];
    for (const hook of requiredCardHooks) {
      expect(engineHtml).toContain(hook);
    }

    const requiredLabels = [
      "累计节电量",
      "系统总瞬时功率",
      "瞬时总冷量",
      "瞬时总热量",
      "温度",
      "相对湿度",
      "湿球温度",
      "单位：kWh (含采集小计)",
      "当前系统综合能效",
      "今日采集小计",
      "昨日同期",
      "本月采集小计",
      "上月同期",
      "本年采集小计",
      "去年同期",
      "基准线",
      "kWh/m²",
    ];
    for (const lbl of requiredLabels) {
      expect(engineHtml).toContain(lbl);
    }

    // 底部倒角楼宇切换胶囊与 5 栋核心临床楼固定子场站 UUID 对齐
    expect(engineHtml).toContain("SX5H_BOTTOM_BUILDING_TABS");
    expect(engineHtml).toContain("sx5h-bldg-bar");
    expect(engineHtml).toContain("sx5h-bldg-pill");
    for (const bldg of ["全院总览", "10号住院楼", "6号手术楼", "9号门诊楼", "11号医技楼", "8号放射楼"]) {
      expect(engineHtml).toContain(bldg);
    }
    for (const bUuid of [
      "f272f010-ef35-11f1-ab10-4ba0b32640cd",
      "f272f006-ef35-11f1-ab10-4ba0b32640cd",
      "f272f009-ef35-11f1-ab10-4ba0b32640cd",
      "f272f011-ef35-11f1-ab10-4ba0b32640cd",
      "f272f008-ef35-11f1-ab10-4ba0b32640cd",
    ]) {
      expect(engineHtml).toContain(bUuid);
      expect(bridgeJs).toContain(bUuid);
    }

    // 接入后台 /api/energy/period-comparison 单次合并同期比对接口并保留旧版回退
    expect(engineHtml).toContain("/api/energy/period-comparison");
    expect(bridgeJs).toContain('p === "/api/energy/period-comparison"');

    // 版本号同步到 v46，防止浏览器缓存旧静态资源
    expect(engineHtml).toContain("twin-api-bridge-v3.js?_v=20261210v46");
    expect(hostTsx).toContain("20261210v46");
  });

  it("3. ASHRAE 湿球温度方程与日/月/年等时长同期时间窗计算准确无误", () => {
    const wbStart = engineHtml.indexOf("function computeWetBulbStull3d(");
    const winEnd = engineHtml.indexOf("function ensureExecutiveStatsLoaded(");
    expect(wbStart).toBeGreaterThan(0);
    expect(winEnd).toBeGreaterThan(wbStart);

    const snippet = engineHtml.slice(wbStart, winEnd);
    const ctx: Record<string, unknown> = { Date, Math, Number };
    vm.createContext(ctx);
    vm.runInContext(
      `${snippet}\nthis.computeWetBulbStull3d = computeWetBulbStull3d;\nthis.computeSamePeriodWindows3d = computeSamePeriodWindows3d;\nthis.extractElecUsageFromComp = extractElecUsageFromComp;`,
      ctx,
    );

    type WinTuple = [number, number, string];
    type SamePeriodWins = {
      dayCur: WinTuple;
      dayPrev: WinTuple;
      monCur: WinTuple;
      monPrev: WinTuple;
      yrCur: WinTuple;
      yrPrev: WinTuple;
    };
    const computeWetBulb = ctx.computeWetBulbStull3d as (t: number | null, rh: number | null) => number | null;
    const computeWins = ctx.computeSamePeriodWindows3d as (nowMs: number) => SamePeriodWins;
    const extractElec = ctx.extractElecUsageFromComp as (res: unknown) => number | null;

    // 参考照片实测校验：温度 18.9℃ + 相对湿度 73.9% -> 湿球温度精确为 15.9℃
    expect(computeWetBulb(18.9, 73.9)).toBe(15.9);
    expect(computeWetBulb(null, 73.9)).toBeNull();

    // 零假数据铁律：metersCounted === 0 时严禁返回 0 伪装成真实 0 度电，必须返回 null 渲染为 —
    expect(extractElec({ coverage: { metersCounted: 0 }, byKind: [{ code: "elec", usage: 0 }] })).toBeNull();
    expect(extractElec({ coverage: { metersCounted: 2 }, byKind: [{ code: "elec", usage: 146.4 }] })).toBe(146.4);

    // 同期等时长窗口校验（例如 12月03日 10:35）
    const anchor = new Date(2026, 11, 3, 10, 35, 20).getTime();
    const wins = computeWins(anchor);
    expect(wins.dayCur[1] - wins.dayCur[0]).toBe(wins.dayPrev[1] - wins.dayPrev[0]);
    expect(wins.monCur[1] - wins.monCur[0]).toBe(wins.monPrev[1] - wins.monPrev[0]);
    expect(wins.yrCur[1] - wins.yrCur[0]).toBe(wins.yrPrev[1] - wins.yrPrev[0]);
    for (const [fromMs, toMs] of Object.values(wins)) {
      expect(toMs).toBeGreaterThan(fromMs);
      expect(toMs - fromMs).toBeLessThanOrEqual(366 * 86400000);
    }
  });

  it("4. 桥接层 /api/energy/ai-patrol/overview 与 /api/energy/period-comparison 优先透传且离线严守零伪造", () => {
    expect(bridgeJs).toContain('p === "/api/energy/ai-patrol/overview"');
    expect(bridgeJs).toContain('p === "/api/energy/period-comparison"');
    expect(bridgeJs).toContain("verifiedKwhTotal: 0");
    expect(bridgeJs).not.toContain("18464.8");
    expect(engineHtml).not.toContain("18,464.8");
  });
});
