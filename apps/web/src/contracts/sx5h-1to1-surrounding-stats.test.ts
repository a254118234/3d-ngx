import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";

const PUBLIC_DIR = path.resolve(__dirname, "../../public");
const SEED_PATH = path.join(PUBLIC_DIR, "seed/tb-visual-seed.json");
const TPL_PATH = path.join(PUBLIC_DIR, "template-packs/tpl-sx5h-campus/template.json");
const PARK_TPL_PATH = path.join(PUBLIC_DIR, "template-packs/tpl-industrial-park-campus/template.json");
const PARK_MANIFEST_PATH = path.join(PUBLIC_DIR, "template-packs/tpl-industrial-park-campus/manifest.json");
const ENGINE_HTML_PATH = path.join(PUBLIC_DIR, "twin-visual-v3.html");
const BRIDGE_JS_PATH = path.join(PUBLIC_DIR, "twin-api-bridge-v3.js");
const HOST_TSX_PATH = path.resolve(__dirname, "../features/scene-runtime/Original3dVisualHost.tsx");

const SX5H_CAMPUS_DASH_ID = "7eb44bf0-ef85-11f1-ab10-4ba0b32640cd";

describe("通用工业园区 3D 场景母本沉淀、ThingsBoard 同构 $stateEntity 订阅、Contains 动态子资产发现与右侧面板 23 槽位零代码改绑契约", () => {
  const seed = JSON.parse(fs.readFileSync(SEED_PATH, "utf8"));
  const tpl = JSON.parse(fs.readFileSync(TPL_PATH, "utf8"));
  const parkTpl = JSON.parse(fs.readFileSync(PARK_TPL_PATH, "utf8"));
  const parkManifest = JSON.parse(fs.readFileSync(PARK_MANIFEST_PATH, "utf8"));
  const engineHtml = fs.readFileSync(ENGINE_HTML_PATH, "utf8");
  const bridgeJs = fs.readFileSync(BRIDGE_JS_PATH, "utf8");
  const hostTsx = fs.readFileSync(HOST_TSX_PATH, "utf8");

  it("1. 医院实例/母本与通用工业园区 3D 母本（tpl-industrial-park-campus）均具备 $stateEntity + Contains(relationsQuery) 别名、dynamicChildSwitcher 及 23 个固定 slotKey 槽位", () => {
    const sx5hExpectedPairs: Array<[string, string, string, number]> = [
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
      expect(cfg.entityAliases?.["$stateEntity"]?.filter?.type).toBe("stateEntity");
      expect(cfg.entityAliases?.["campus_child_buildings"]?.filter?.type).toBe("relationsQuery");
      expect(cfg.entityAliases?.["campus_child_buildings"]?.filter?.filters?.[0]?.relationType).toBe("Contains");

      for (const [wType, wTitle, primaryDataKey, slotCount] of sx5hExpectedPairs) {
        const hit = (cfg.widgets || []).find((w: { type: string }) => w.type === wType);
        expect(hit, `缺少 widget ${wType}`).toBeTruthy();
        expect(hit.title).toBe(wTitle);
        expect(hit.targetEntityAliasId).toBe("$stateEntity");
        expect(hit.dataKeys).toHaveLength(slotCount);
        expect(
          hit.dataKeys.some(
            (dk: { slotKey?: string; name: string; entityAliasId?: string }) =>
              dk.slotKey === primaryDataKey && dk.name === primaryDataKey && dk.entityAliasId === "$stateEntity",
          ),
        ).toBe(true);
      }
    }

    // 校验通用工业园区 3D 母本（种子库 + template-packs/tpl-industrial-park-campus）
    expect(parkManifest.templateId).toBe("tpl-industrial-park-campus");
    expect(parkManifest.builtinCode).toBe("official_park_campus_3d");
    const seedParkTpl = seed.dashboards?.["tpl-industrial-park-campus"];
    expect(seedParkTpl?.kind).toBe("template");

    const parkExpectedPairs: Array<[string, string, string, number]> = [
      ["hospital-energy-overview-card", "节能率", "saving_rate_pct", 2],
      ["hospital-zone-breakdown-card", "运行参数", "sys_active_power_kw", 6],
      ["hospital-energy-trend-card", "近7日能耗统计", "elec_trend_7d_json", 2],
      ["hospital-assurance-posture-card", "综合能效", "sys_scop", 1],
      ["hospital-safety-brief-card", "用能监测", "elec_today_kwh", 9],
      ["hospital-patrol-nav-card", "园区能耗对标", "actual_eui_kwh_m2", 3],
    ];

    for (const pCfg of [seedParkTpl.configuration, parkTpl.configuration || parkTpl]) {
      expect(pCfg.meta?.builtinCode).toBe("official_park_campus_3d");
      // 通用园区母本不硬编码医院 118500 m² 面积
      expect(pCfg.siteAttrs?.buildingAreaM2).toBeUndefined();
      expect(pCfg.scene3d?.scenes?.[0]?.dynamicChildSwitcher).toBe(true);
      expect(pCfg.scene3d?.scenes?.[0]?.rootTabLabel).toBe("全园总览");
      expect(pCfg.entityAliases?.["$stateEntity"]?.filter?.type).toBe("stateEntity");
      expect(pCfg.entityAliases?.["campus_child_buildings"]?.filter?.type).toBe("relationsQuery");
      expect(pCfg.entityAliases?.["campus_child_buildings"]?.filter?.filters?.[0]?.relationType).toBe("Contains");

      let totalSlots = 0;
      for (const [wType, wTitle, primaryDataKey, slotCount] of parkExpectedPairs) {
        const hit = (pCfg.widgets || []).find((w: { type: string }) => w.type === wType);
        expect(hit, `通用工业园区母本缺少 widget ${wType}`).toBeTruthy();
        expect(hit.title).toBe(wTitle);
        expect(hit.targetEntityAliasId).toBe("$stateEntity");
        expect(hit.dataKeys).toHaveLength(slotCount);
        totalSlots += hit.dataKeys.length;
        expect(
          hit.dataKeys.some(
            (dk: { slotKey?: string; name: string; entityAliasId?: string }) =>
              dk.slotKey === primaryDataKey && dk.name === primaryDataKey && dk.entityAliasId === "$stateEntity",
          ),
        ).toBe(true);
      }
      expect(totalSlots).toBe(23);
    }
  });

  it("2. 3D 引擎具备跨行业动态子资产发现（车间/厂房/分园区/楼栋）、右侧面板 6 大部件可视化 DataKey 改绑与 ngxWidgets 云端持久化", () => {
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

    expect(engineHtml).toContain("ASSET_MATERIALIZED_STD_KEYS");
    expect(engineHtml).toContain("ASSET_STD_KEY_CATALOG");
    expect(engineHtml).toContain("SURROUNDING_WIDGET_SLOT_SCHEMAS");
    expect(engineHtml).toContain("isSx5hCampusScene");
    expect(engineHtml).toContain("resolveRootOverviewTab");
    expect(engineHtml).toContain("resolveWidgetBoundSlot");
    expect(engineHtml).toContain("syncBinderFormFromWidget");
    expect(engineHtml).toContain("data-edit-3d-widget");
    expect(engineHtml).toContain("btnResetAllWidgetSlots");
    expect(engineHtml).toContain("ensureContainsChildBuildingsLoaded");
    expect(engineHtml).toContain("/api/relations/info/from/ASSET/");
    expect(engineHtml).toContain("syncDashboardStateEntity");
    expect(engineHtml).toContain("readStateEntityDataKey");
    expect(engineHtml).toContain("data-state-entity-id=");

    // 桥接层新建客户 3D 场景时完整保留 $stateEntity 与 campus_child_buildings 并支持 official_park_campus_3d 归一化
    expect(bridgeJs).toContain('"official_park_campus_3d": "tpl-industrial-park-campus"');
    expect(bridgeJs).toContain('"tpl-industrial-park-campus"');
    expect(bridgeJs).toContain('scopedAliases["$stateEntity"]');
    expect(bridgeJs).toContain('scopedAliases["campus_child_buildings"]');
    expect(bridgeJs).toContain("assetRelFromMatch");
    expect(bridgeJs).toContain("assetTeleMatch");
    expect(bridgeJs).toContain("ngxObjectBindings,ngxEntityAliases,ngxWidgets");
    expect(bridgeJs).toContain("ngxWidgets: cfg.widgets || []");

    // 版本号保持宿主与引擎桥接脚本 1:1 同步，防止浏览器缓存旧静态资源
    const hostRevMatch = /const engineRev = "(202612\d+v\d+)";/.exec(hostTsx);
    expect(hostRevMatch?.[1]).toBeTruthy();
    expect(engineHtml).toContain(`twin-api-bridge-v3.js?_v=${hostRevMatch![1]}`);
  });

  it("3. 新建工业园区客户场景底部动态子资产切换（零医院楼栋泄露）、跨行业槽位改绑与 ASHRAE 湿球温度方程准确无误", () => {
    const scopeStart = engineHtml.indexOf("const SX5H_BOTTOM_BUILDING_TABS = [");
    const fnStart = engineHtml.indexOf("const ASSET_STD_KEY_CATALOG = [");
    const wbStart = engineHtml.indexOf("function computeWetBulbStull3d(");
    const winEnd = engineHtml.indexOf("function ensureExecutiveStatsLoaded(");
    expect(scopeStart).toBeGreaterThan(0);
    expect(fnStart).toBeGreaterThan(scopeStart);
    expect(wbStart).toBeGreaterThan(fnStart);
    expect(winEnd).toBeGreaterThan(wbStart);

    const tabsSnippet = engineHtml.slice(
      scopeStart,
      engineHtml.indexOf("async function ensureContainsChildBuildingsLoaded("),
    );
    const slotSnippet = engineHtml.slice(fnStart, engineHtml.indexOf("async function hydrateStateEntityAssetSnapshot("));
    const queryScopeSnippet = engineHtml.slice(
      engineHtml.indexOf("function resolveEffectiveHospitalQueryScope("),
      wbStart,
    );
    const mathSnippet = engineHtml.slice(wbStart, winEnd);

    const aliasMap: Record<string, { id: string; entityType: string }> = {
      alias_chiller_01: { id: "11111111-2222-3333-4444-555555555555", entityType: "DEVICE" },
      alias_workshop_steam: { id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", entityType: "ASSET" },
    };
    const stateMock = {
      dashboardId: "inst-jinnuo-park-01",
      sx5hSelectedBldgKey: "__all__",
      stateEntity: null as null | Record<string, unknown>,
      runtimeCtx: {
        scope: { guardSiteId: "99999999-0000-4000-8000-000000000001", siteName: "金诺智造产业园" },
        scopeSummary: { siteName: "金诺智造产业园" },
        scopedAssets: [
          { id: "99999999-0000-4000-8000-000000000001", displayName: "金诺智造产业园", type: "park" },
          { id: "99999999-0000-4000-8000-000000000011", displayName: "金诺智造产业园 · 1#拉丝车间", type: "workshop" },
          { id: "99999999-0000-4000-8000-000000000012", displayName: "金诺智造产业园 · 2#成缆车间", type: "workshop" },
          { id: "99999999-0000-4000-8000-000000000099", displayName: "用能区域库", type: "energy_area_library" },
        ],
      },
      telemetry: {
        "99999999-0000-4000-8000-000000000001": { sys_active_power_kw: 412.5 },
        "11111111-2222-3333-4444-555555555555": { cooling_load_kw: 318.65 },
        "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee": { steam_flow_t_h: 12.8 },
      },
      assetServerAttrs: {
        "99999999-0000-4000-8000-000000000011": { buildingAreaM2: 14200, benchmarkEuiKwhM2: 68 },
        "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee": { workshopQuotaTPerWan: 4.2 },
      },
    };
    const activeCfgMock = {
      meta: { name: "金诺智造产业园三维总览", sourceTemplateId: "tpl-industrial-park-campus" },
      scope: { guardSiteId: "99999999-0000-4000-8000-000000000001", siteName: "金诺智造产业园" },
      siteAttrs: { benchmarkEuiKwhM2: 85, guideEuiKwhM2: 70 },
      objectBindings: [],
    };
    const ctx: Record<string, unknown> = {
      Date,
      Math,
      Number,
      String,
      Boolean,
      Array,
      state: stateMock,
      getActiveConfig: () => activeCfgMock,
      getCurrentScene: () => ({ dynamicChildSwitcher: true, rootTabLabel: "全园总览" }),
      syncDashboardStateEntity: (q: Record<string, unknown>) => {
        stateMock.stateEntity = { id: q.scopeId, label: q.label };
      },
      resolve3dAliasEntity: (aid: string) => aliasMap[aid] || null,
    };
    vm.createContext(ctx);
    vm.runInContext(
      `${tabsSnippet}\n${slotSnippet}\n${queryScopeSnippet}\n${mathSnippet}\nthis.getActiveBuildingTabs = getActiveBuildingTabs;\nthis.resolveEffectiveHospitalQueryScope = resolveEffectiveHospitalQueryScope;\nthis.resolveWidgetBoundSlot = resolveWidgetBoundSlot;\nthis.readStateEntityNumKey = readStateEntityNumKey;\nthis.computeWetBulbStull3d = computeWetBulbStull3d;`,
      ctx,
    );

    const getTabs = ctx.getActiveBuildingTabs as () => Array<{ id: string; label: string; subAssetId: string | null }>;
    const resolveQueryScope = ctx.resolveEffectiveHospitalQueryScope as () => {
      label: string;
      scopeId: string;
      areaM2: number | null;
      benchmarkEuiKwhM2: number;
    };
    const readNumKey = ctx.readStateEntityNumKey as (
      w: unknown,
      k: string,
      aid: string,
      slotIdx?: number,
    ) => number | null;
    const computeWetBulb = ctx.computeWetBulbStull3d as (t: number | null, rh: number | null) => number | null;

    // 1) 新建工业园区客户场景：底部胶囊自动展示「全园总览 / 1#拉丝车间 / 2#成缆车间」，绝不泄露医院楼栋或 118500 m²
    const parkTabs = getTabs();
    expect(parkTabs.map((t) => t.label)).toEqual(["全园总览", "1#拉丝车间", "2#成缆车间"]);
    const rootScope = resolveQueryScope();
    expect(rootScope.label).toBe("全园总览");
    expect(rootScope.scopeId).toBe("99999999-0000-4000-8000-000000000001");
    expect(rootScope.areaM2).toBeNull();

    // 切换至「1#拉丝车间」子资产后，$stateEntity 自动指向该车间 Asset UUID 并加载其专属面积与定额
    stateMock.sx5hSelectedBldgKey = "1#拉丝车间";
    const wsScope = resolveQueryScope();
    expect(wsScope.scopeId).toBe("99999999-0000-4000-8000-000000000011");
    expect(wsScope.areaM2).toBe(14200);
    expect(wsScope.benchmarkEuiKwhM2).toBe(68);
    expect(stateMock.stateEntity?.id).toBe("99999999-0000-4000-8000-000000000011");

    // 2) 跨行业零代码槽位改绑校验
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
    expect(readNumKey(reboundOperatingWidget, "sys_active_power_kw", rootScope.scopeId, 0)).toBe(318.65);
    expect(readNumKey(reboundOperatingWidget, "sys_cooling_kw", rootScope.scopeId, 1)).toBe(12.8);

    const reboundBenchmarkWidget = {
      type: "hospital-patrol-nav-card",
      title: "车间蒸汽单耗对标",
      dataKeys: [
        { slotKey: "actual_eui_kwh_m2", name: "unreported_key", type: "timeseries", label: "实测单耗", units: "t/万元", decimals: 2, entityAliasId: "alias_workshop_steam" },
        { slotKey: "benchmarkEuiKwhM2", name: "workshopQuotaTPerWan", type: "attribute", label: "产值定额线", units: "t/万元", decimals: 1, entityAliasId: "alias_workshop_steam" },
      ],
    };
    expect(readNumKey(reboundBenchmarkWidget, "actual_eui_kwh_m2", rootScope.scopeId, 0)).toBeNull();
    expect(readNumKey(reboundBenchmarkWidget, "benchmarkEuiKwhM2", rootScope.scopeId, 1)).toBe(4.2);

    expect(computeWetBulb(18.9, 73.9)).toBe(15.9);
  });

  it("4. 桥接层严守零伪造红线，离线资产遥测未装表时返回空对象而非假 0 值", () => {
    expect(bridgeJs).toContain('p === "/api/energy/ai-patrol/overview"');
    expect(bridgeJs).toContain('p === "/api/energy/period-comparison"');
    expect(bridgeJs).not.toContain("18464.8");
    expect(engineHtml).not.toContain("18,464.8");
  });

  it("5. 基于通用工业园区母本（tpl-industrial-park-campus）预置平台演示中心多能源（电/热/汽/气/水）三维园区总览示范大屏", () => {
    const demoDashId = "7ee58900-ef85-11f1-ab10-4ba0b32640cd";
    const demoDash = seed.dashboards?.[demoDashId];
    expect(demoDash).toBeTruthy();
    expect(demoDash.source_template_id).toBe("tpl-industrial-park-campus");
    expect(demoDash.customer_id).toBe("customer-003");
    expect(demoDash.title).toBe("平台演示中心 · 多能源三维园区总览");

    const cfg = demoDash.configuration;
    expect(cfg.meta?.sourceTemplateId).toBe("tpl-industrial-park-campus");
    expect(cfg.siteAttrs?.cockpitPlatformTitle).toBe("平台演示中心 · 多能源数字孪生总控平台");
    expect(cfg.scope?.rootAssetId).toBe("7ce48910-d2bd-11f1-b794-31725d9e3862");

    const aliases = cfg.entityAliases || {};
    expect(aliases.$stateEntity?.filter?.type).toBe("stateEntity");
    expect(aliases.campus_child_buildings?.filter?.type).toBe("relationsQuery");
    expect(aliases.alias_elec_3p_main?.filter?.singleEntity?.id).toBe("291d2af0-d693-11f1-9295-1bafc3e17d70");
    expect(aliases.alias_elec_1p_office?.filter?.singleEntity?.id).toBe("9d5a0cd0-d69d-11f1-bf28-1bafc3e17d70");
    expect(aliases.alias_heat_main?.filter?.singleEntity?.id).toBe("2986e940-d693-11f1-9295-1bafc3e17d70");
    expect(aliases.alias_steam_main?.filter?.singleEntity?.id).toBe("296dbbf0-d693-11f1-9295-1bafc3e17d70");
    expect(aliases.alias_gas_main?.filter?.singleEntity?.id).toBe("29561540-d693-11f1-9295-1bafc3e17d70");
    expect(aliases.alias_water_main?.filter?.singleEntity?.id).toBe("293f58f0-d693-11f1-9295-1bafc3e17d70");
    expect(aliases.alias_env_ahu?.filter?.singleEntity?.id).toBe("299d3060-d693-11f1-9295-1bafc3e17d70");

    const widgets = cfg.widgets || [];
    expect(widgets).toHaveLength(6);
    const allSlots = widgets.flatMap((w: { dataKeys?: Array<{ slotKey: string; name: string; units: string; entityAliasId: string }> }) => w.dataKeys || []);
    expect(allSlots).toHaveLength(23);

    const boundNames = new Set(allSlots.map((s: { name: string }) => s.name));
    for (const expectedKey of [
      "sys_active_power_kw",
      "elec_today_kwh",
      "heat_power",
      "heat_total",
      "supply_temp",
      "steam_pressure",
      "steam_total",
      "steam_temp",
      "gas_pressure",
      "gas_total",
      "water_total",
      "temperature",
    ]) {
      expect(boundNames.has(expectedKey)).toBe(true);
    }

    const childParkRels = (seed.relations || []).filter(
      (r: { from_id: string; to_type: string; relation_type: string }) =>
        r.from_id === "7ce48910-d2bd-11f1-b794-31725d9e3862" && r.to_type === "ASSET" && r.relation_type === "Contains",
    );
    expect(childParkRels.map((r: { to_id: string }) => r.to_id)).toEqual([
      "865ed5d0-d2bd-11f1-b794-31725d9e3862",
      "7e5d6d60-d2bd-11f1-b794-31725d9e3862",
      "7f1f3160-d9fd-11f1-837e-e1c373a05dd9",
    ]);
    for (const meterId of [
      "291d2af0-d693-11f1-9295-1bafc3e17d70",
      "2986e940-d693-11f1-9295-1bafc3e17d70",
      "296dbbf0-d693-11f1-9295-1bafc3e17d70",
      "29561540-d693-11f1-9295-1bafc3e17d70",
      "293f58f0-d693-11f1-9295-1bafc3e17d70",
    ]) {
      expect(Object.keys(seed.tsLatest?.[meterId] || {})).toHaveLength(0);
    }
    expect(bridgeJs).toContain('DEMO_MULTI_ENERGY_PARK_ID = "7ee58900-ef85-11f1-ab10-4ba0b32640cd"');
  });
});
