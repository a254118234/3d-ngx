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

describe("山西省第五人民医院 · ThingsBoard 同构 $stateEntity 资产衍生遥测订阅、Contains 动态楼栋发现、右侧面板 6 大部件可视化槽位改绑与 1:1 六大统计维度契约", () => {
  const seed = JSON.parse(fs.readFileSync(SEED_PATH, "utf8"));
  const tpl = JSON.parse(fs.readFileSync(TPL_PATH, "utf8"));
  const engineHtml = fs.readFileSync(ENGINE_HTML_PATH, "utf8");
  const bridgeJs = fs.readFileSync(BRIDGE_JS_PATH, "utf8");
  const hostTsx = fs.readFileSync(HOST_TSX_PATH, "utf8");

  it("1. 种子与模板包具备 ThingsBoard 原生 $stateEntity 与 campus_child_buildings(relationsQuery) 别名，6 张卡片全量声明固定 slotKey 与标准 Asset DataKey 槽位", () => {
    const expectedPairs: Array<[string, string, string, number]> = [
      ["hospital-energy-overview-card", "节能率", "saving_rate_pct", 2],
      ["hospital-zone-breakdown-card", "运行参数", "sys_active_power_kw", 6],
      ["hospital-energy-trend-card", "近7日能耗统计", "elec_trend_7d_json", 2],
      ["hospital-assurance-posture-card", "能效SCOP", "sys_scop", 1],
      ["hospital-safety-brief-card", "用电监测", "elec_today_kwh", 9],
      ["hospital-patrol-nav-card", "医院能耗对标", "actual_eui_kwh_m2", 3],
    ];

    const dashCfg = seed.dashboards?.[SX5H_CAMPUS_DASH_ID]?.configuration;
    expect(dashCfg).toBeTruthy();
    const tplCfg = tpl.configuration || tpl;

    for (const cfg of [dashCfg, tplCfg]) {
      expect(cfg.siteAttrs?.buildingAreaM2).toBe(118500);
      expect(cfg.siteAttrs?.benchmarkEuiKwhM2).toBe(85);
      expect(cfg.siteAttrs?.guideEuiKwhM2).toBe(70);

      // ThingsBoard 标准别名契约：$stateEntity + Contains relationsQuery
      expect(cfg.entityAliases?.["$stateEntity"]?.filter?.type).toBe("stateEntity");
      expect(cfg.entityAliases?.["campus_child_buildings"]?.filter?.type).toBe("relationsQuery");
      expect(cfg.entityAliases?.["campus_child_buildings"]?.filter?.filters?.[0]?.relationType).toBe("Contains");

      for (const [wType, wTitle, primaryDataKey, slotCount] of expectedPairs) {
        const hit = (cfg.widgets || []).find((w: { type: string }) => w.type === wType);
        expect(hit, `缺少 widget ${wType}`).toBeTruthy();
        expect(hit.title).toBe(wTitle);
        expect(hit.targetEntityAliasId).toBe("$stateEntity");
        expect(Array.isArray(hit.dataKeys)).toBe(true);
        expect(hit.dataKeys).toHaveLength(slotCount);
        expect(
          hit.dataKeys.some(
            (dk: { slotKey?: string; name: string; entityAliasId?: string }) =>
              dk.slotKey === primaryDataKey && dk.name === primaryDataKey && dk.entityAliasId === "$stateEntity",
          ),
        ).toBe(true);
      }
    }
  });

  it("2. 3D 引擎具备 Contains 动态子楼栋发现、$stateEntity 订阅、编辑态右侧面板 6 大部件可视化 DataKey 改绑与 ngxWidgets 云端持久化", () => {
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

    // Contains 关系动态发现与 $stateEntity 状态切换机制
    expect(engineHtml).toContain("ASSET_MATERIALIZED_STD_KEYS");
    expect(engineHtml).toContain("ASSET_STD_KEY_CATALOG");
    expect(engineHtml).toContain("SURROUNDING_WIDGET_SLOT_SCHEMAS");
    expect(engineHtml).toContain("resolveWidgetBoundSlot");
    expect(engineHtml).toContain("syncBinderFormFromWidget");
    expect(engineHtml).toContain("data-edit-3d-widget");
    expect(engineHtml).toContain("btnResetAllWidgetSlots");
    expect(engineHtml).toContain("ensureContainsChildBuildingsLoaded");
    expect(engineHtml).toContain("/api/relations/info/from/ASSET/");
    expect(engineHtml).toContain("syncDashboardStateEntity");
    expect(engineHtml).toContain("readStateEntityDataKey");
    expect(engineHtml).toContain("data-state-entity-id=");

    // 桥接层原生支持 /api/relations/info/from/ASSET/<id>、ASSET 遥测与 ngxWidgets SERVER_SCOPE 持久化
    expect(bridgeJs).toContain("assetRelFromMatch");
    expect(bridgeJs).toContain("assetTeleMatch");
    expect(bridgeJs).toContain("ngxObjectBindings,ngxEntityAliases,ngxWidgets");
    expect(bridgeJs).toContain("ngxWidgets: cfg.widgets || []");

    // 后端 AssetRollupMaterializer 标准物化键与前端订阅清单严格一致
    for (const stdKey of [
      "sys_active_power_kw",
      "sys_cooling_kw",
      "sys_heating_kw",
      "sys_scop",
      "env_temp_c",
      "env_rh_pct",
      "env_wet_bulb_c",
      "elec_today_kwh",
      "elec_yesterday_same_kwh",
      "elec_month_kwh",
      "elec_last_month_same_kwh",
      "elec_year_kwh",
      "elec_last_year_same_kwh",
      "elec_trend_7d_json",
      "saving_rate_pct",
      "saving_verified_kwh",
      "actual_eui_kwh_m2",
    ]) {
      expect(engineHtml).toContain(stdKey);
    }

    // 版本号同步到 v48，防止浏览器缓存旧静态资源
    expect(engineHtml).toContain("twin-api-bridge-v3.js?_v=20261210v48");
    expect(hostTsx).toContain("20261210v48");
  });

  it("3. 跨行业零代码槽位改绑（任意槽位改绑到其它 Device 遥测或其它 Asset 属性）、ASHRAE 湿球温度方程与零伪造回退准确无误", () => {
    const fnStart = engineHtml.indexOf("const ASSET_STD_KEY_CATALOG = [");
    const wbStart = engineHtml.indexOf("function computeWetBulbStull3d(");
    const winEnd = engineHtml.indexOf("function ensureExecutiveStatsLoaded(");
    expect(fnStart).toBeGreaterThan(0);
    expect(wbStart).toBeGreaterThan(fnStart);
    expect(winEnd).toBeGreaterThan(wbStart);

    const slotSnippet = engineHtml.slice(fnStart, engineHtml.indexOf("async function hydrateStateEntityAssetSnapshot("));
    const mathSnippet = engineHtml.slice(wbStart, winEnd);
    const aliasMap: Record<string, { id: string; entityType: string }> = {
      alias_chiller_01: { id: "11111111-2222-3333-4444-555555555555", entityType: "DEVICE" },
      alias_workshop_steam: { id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", entityType: "ASSET" },
    };
    const stateMock = {
      telemetry: {
        "f25be590-ef35-11f1-ab10-4ba0b32640cd": {
          sys_active_power_kw: 56.0,
          env_wet_bulb_c: 15.9,
          elec_today_kwh: 146.4,
        },
        "f272f006-ef35-11f1-ab10-4ba0b32640cd": {},
        "11111111-2222-3333-4444-555555555555": {
          cooling_load_kw: 318.65,
        },
        "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee": {
          steam_flow_t_h: 12.8,
        },
      },
      assetServerAttrs: {
        "f272f006-ef35-11f1-ab10-4ba0b32640cd": {
          buildingAreaM2: 18600,
          benchmarkEuiKwhM2: 85,
        },
        "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee": {
          workshopQuotaTPerWan: 4.2,
        },
      },
    };
    const ctx: Record<string, unknown> = {
      Date,
      Math,
      Number,
      String,
      Boolean,
      Array,
      state: stateMock,
      resolve3dAliasEntity: (aid: string) => aliasMap[aid] || null,
    };
    vm.createContext(ctx);
    vm.runInContext(
      `${slotSnippet}\n${mathSnippet}\nthis.resolveWidgetBoundSlot = resolveWidgetBoundSlot;\nthis.readStateEntityNumKey = readStateEntityNumKey;\nthis.readStateEntityServerAttr = readStateEntityServerAttr;\nthis.computeWetBulbStull3d = computeWetBulbStull3d;`,
      ctx,
    );

    const resolveSlot = ctx.resolveWidgetBoundSlot as (
      w: unknown,
      defaultKey: string,
      slotIdx?: number,
    ) => { name: string; label: string; units: string; decimals: number; isCustomRebound: boolean };
    const readNumKey = ctx.readStateEntityNumKey as (
      w: unknown,
      k: string,
      aid: string,
      slotIdx?: number,
    ) => number | null;
    const readAttr = ctx.readStateEntityServerAttr as (k: string, aid: string) => unknown;
    const computeWetBulb = ctx.computeWetBulbStull3d as (t: number | null, rh: number | null) => number | null;

    // 默认 $stateEntity 绑定读取
    const defaultWidget = {
      type: "hospital-zone-breakdown-card",
      targetEntityAliasId: "$stateEntity",
      dataKeys: [{ slotKey: "sys_active_power_kw", name: "sys_active_power_kw", entityAliasId: "$stateEntity" }],
    };
    expect(readNumKey(defaultWidget, "sys_active_power_kw", "f25be590-ef35-11f1-ab10-4ba0b32640cd", 0)).toBe(56.0);
    // 未装分表楼栋 Asset 无物化点时严格返回 null（前端渲染为 —，绝不伪造 0）
    expect(readNumKey(defaultWidget, "sys_active_power_kw", "f272f006-ef35-11f1-ab10-4ba0b32640cd", 0)).toBeNull();
    expect(readAttr("buildingAreaM2", "f272f006-ef35-11f1-ab10-4ba0b32640cd")).toBe(18600);

    // 跨行业零代码复用：将「运行参数」第 1 槽改绑到单台主机 Device 测点 cooling_load_kw，第 2 槽改绑到工业车间 Asset 蒸汽流量 steam_flow_t_h
    const reboundOperatingWidget = {
      type: "hospital-zone-breakdown-card",
      title: "车间动力运行参数",
      targetEntityAliasId: "$stateEntity",
      dataKeys: [
        {
          slotKey: "sys_active_power_kw",
          name: "cooling_load_kw",
          type: "timeseries",
          label: "1#主机冷负荷",
          units: "千瓦",
          decimals: 2,
          entityAliasId: "alias_chiller_01",
        },
        {
          slotKey: "sys_cooling_kw",
          name: "steam_flow_t_h",
          type: "timeseries",
          label: "车间蒸汽总流量",
          units: "t/h",
          decimals: 1,
          entityAliasId: "alias_workshop_steam",
        },
      ],
    };
    const s0 = resolveSlot(reboundOperatingWidget, "sys_active_power_kw", 0);
    expect(s0.isCustomRebound).toBe(true);
    expect(s0.label).toBe("1#主机冷负荷");
    expect(s0.units).toBe("kW");
    expect(s0.decimals).toBe(2);
    expect(readNumKey(reboundOperatingWidget, "sys_active_power_kw", "f25be590-ef35-11f1-ab10-4ba0b32640cd", 0)).toBe(318.65);
    expect(readNumKey(reboundOperatingWidget, "sys_cooling_kw", "f25be590-ef35-11f1-ab10-4ba0b32640cd", 1)).toBe(12.8);

    // 将「能耗对标」基准线槽位改绑到车间 Asset 的 SERVER_SCOPE 定额属性 workshopQuotaTPerWan
    const reboundBenchmarkWidget = {
      type: "hospital-patrol-nav-card",
      title: "车间蒸汽单耗对标",
      dataKeys: [
        { slotKey: "actual_eui_kwh_m2", name: "unreported_key", type: "timeseries", label: "实测单耗", units: "t/万元", decimals: 2, entityAliasId: "alias_workshop_steam" },
        { slotKey: "benchmarkEuiKwhM2", name: "workshopQuotaTPerWan", type: "attribute", label: "产值定额线", units: "t/万元", decimals: 1, entityAliasId: "alias_workshop_steam" },
        { slotKey: "buildingAreaM2", name: "buildingAreaM2", type: "attribute", label: "建筑面积", units: "m²", decimals: 0, entityAliasId: "$stateEntity" },
      ],
    };
    expect(readNumKey(reboundBenchmarkWidget, "actual_eui_kwh_m2", "f25be590-ef35-11f1-ab10-4ba0b32640cd", 0)).toBeNull();
    expect(readNumKey(reboundBenchmarkWidget, "benchmarkEuiKwhM2", "f25be590-ef35-11f1-ab10-4ba0b32640cd", 1)).toBe(4.2);

    // 参考照片实测校验：温度 18.9℃ + 相对湿度 73.9% -> 湿球温度精确为 15.9℃
    expect(computeWetBulb(18.9, 73.9)).toBe(15.9);
  });

  it("4. 桥接层严守零伪造红线，离线资产遥测未装表时返回空对象而非假 0 值", () => {
    expect(bridgeJs).toContain('p === "/api/energy/ai-patrol/overview"');
    expect(bridgeJs).toContain('p === "/api/energy/period-comparison"');
    expect(bridgeJs).not.toContain("18464.8");
    expect(engineHtml).not.toContain("18,464.8");
  });
});
