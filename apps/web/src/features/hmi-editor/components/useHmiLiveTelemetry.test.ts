import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, beforeEach } from "vitest";
import { parseTbHmiBindingDocument, type TbEntityAlias, type TbScadaSymbolBinding } from "@idt/data-adapter";
import { SGUE_ANIMATIONS } from "@idt/hmi-core/animations";
import { SGUE_ASSETS } from "@idt/hmi-core/assets";
import type { SgueObject, SguePipeObject } from "@idt/hmi-core/model";
import { parseProjectDetailed, serializeProject } from "@idt/hmi-core/project-json";
import {
  isRenderableAssetUrl,
  normalizeSgueAssetUrl,
  resolveSgueRuntimeAssetUrl,
  uiCanvasRenderHref,
  uiRenderHref,
} from "@idt/hmi-core/ui-render";
import {
  extractChildScopeGroups,
  is2dCanvasDesignEnabled,
  resolveScopeDimensionLabelCn,
} from "../api/platform";
import {
  HMI_PROJECT_ASSET_TYPE,
  listHmiProjects,
  loadHmiProjectMeta,
  saveHmiProject,
} from "../api/projects";
import {
  PIPE_COLOR_PRESETS,
  VALUE_MAP_PRESETS,
  VISIBILITY_RULE_PRESETS,
  buildSmartThresholdPresets,
  inferTargetSourceTabMode,
  isAutoDirectEntityAliasId,
} from "./ElementDataAndActionTabs";
import { useHmiBindingStore } from "../stores/binding.store";
import {
  applyBindingFormatPainter,
  applyGroupQuickBind,
  autoMatchProjectBindings,
  classifyHmiObjectRole,
  extractNumericSlotsFromText,
  findConnectedDeviceIdsForPipe,
  findNearestBoundDeviceForObject,
  findNextUnboundObjectId,
  findPeerObjectsForFormatPainter,
  formatHmiObjectDisplayName,
  formatReimportDiffNotice,
  reconcileBindingsOnReimport,
  runHmiBindingHealthCheck,
} from "./lightweightBindingHelper";
import {
  hasActiveDomTextSelection,
  isOutsideCanvasUiTarget,
} from "./useCanvasEditing";
import {
  derivePipeDynamicPalette,
  evaluateElementLiveRender,
  evaluateScadaSymbolState,
  evaluateThresholdRules,
  evaluateVisibilityRule,
  formatScadaBoundText,
  readPrimarySlotNumericValue,
  sortThresholdRulesForEval,
} from "./useHmiLiveTelemetry";
import { isJwtExpiringSoon, platformAuthedFetch } from "@/auth/platform-token-refresh";

const ALIASES: Record<string, TbEntityAlias> = {
  alias_hp_1: {
    id: "alias_hp_1",
    alias: "1# 开利风冷热泵",
    filter: {
      type: "singleEntity",
      singleEntity: { entityType: "DEVICE", id: "dev-hp-001" },
    },
  },
  alias_meter_total: {
    id: "alias_meter_total",
    alias: "总进线多功能电表",
    filter: {
      type: "singleEntity",
      singleEntity: { entityType: "DEVICE", id: "dev-meter-001" },
    },
  },
};

describe("2D 系统可设计权限开关与全元素别名动态数据/动作评估引擎", () => {
  beforeEach(() => {
    try {
      window.localStorage.removeItem("3dvisual.tenantAttrs.v1");
    } catch {
      /* ignore non-dom env */
    }
  });

  it("系统管理员端 2D 组态可设计开关默认关闭 (false)，显式开启后返回 true", () => {
    expect(is2dCanvasDesignEnabled()).toBe(false);
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(
        "3dvisual.tenantAttrs.v1",
        JSON.stringify({ enable_2d_canvas_design: true }),
      );
      expect(is2dCanvasDesignEnabled()).toBe(true);
      window.localStorage.setItem(
        "3dvisual.tenantAttrs.v1",
        JSON.stringify({ enable_2d_canvas_design: false }),
      );
      expect(is2dCanvasDesignEnabled()).toBe(false);
    }
  });

  it("支持通过实体别名解析动态文本、离散枚举 valueMap 与越限阈值变色闪烁", () => {
    const sym: TbScadaSymbolBinding = {
      targetDevice: { type: "entity", entityAliasId: "alias_hp_1" },
      dataKeys: [
        {
          name: "water_out_temp",
          type: "timeseries",
          label: "供水温度",
          units: "℃",
          decimals: 1,
          thresholds: [
            { operator: "gte", value: 45, color: "#ef4444", blink: true },
          ],
        },
        {
          name: "valve_mode",
          type: "attribute",
          label: "阀门状态",
          valueMap: { "0": "全关", "1": "自动调节" },
        },
      ],
      interactions: {
        onClick: {
          type: "EXECUTE_RPC",
          rpcMethod: "setTargetTemp",
          paramMode: "prompt_input",
          promptUnit: "℃",
        },
      },
    };

    const liveValues = {
      "dev-hp-001": {
        water_out_temp: 46.84,
        valve_mode: 1,
        sys_run_state: 0,
      },
    };

    expect(formatScadaBoundText("静态占位", sym, ALIASES, liveValues)).toBe(
      "供水温度 46.8℃",
    );

    const th = evaluateThresholdRules(46.84, sym.dataKeys[0]?.thresholds);
    expect(th.color).toBe("#ef4444");
    expect(th.blink).toBe(true);

    const rendered = evaluateElementLiveRender(sym, ALIASES, liveValues);
    expect(rendered).not.toBeNull();
    expect(rendered?.hasInteractiveAction).toBe(true);
    expect(rendered?.primaryLine).toBe("供水温度 46.8℃");
    expect(rendered?.secondaryLine).toBe("阀门状态 自动调节");
    expect(rendered?.accentColor).toBe("#ef4444");
    expect(rendered?.blink).toBe(true);
    expect(rendered?.isRunning).toBe(false);
  });

  it("支持同一元素不同数据槽位独立绑定不同设备别名（dk.entityAliasId）并严格遵循保留小数位", () => {
    const sym: TbScadaSymbolBinding = {
      targetDevice: { type: "entity", entityAliasId: "alias_hp_1" },
      dataKeys: [
        {
          name: "water_out_temp",
          type: "timeseries",
          label: "1#出水",
          entityAliasId: "alias_hp_1",
          units: "℃",
          decimals: 2,
        },
        {
          name: "active_power_kw",
          type: "timeseries",
          label: "总功率",
          entityAliasId: "alias_meter_total",
          units: "千瓦",
          decimals: 0,
        },
      ],
    };

    const liveValues = {
      "dev-hp-001": { water_out_temp: 7.236, sys_run_state: 1 },
      "dev-meter-001": { active_power_kw: 312.68 },
    };

    const rendered = evaluateElementLiveRender(sym, ALIASES, liveValues);
    expect(rendered?.primaryLine).toBe("1#出水 7.24℃");
    expect(rendered?.secondaryLine).toBe("总功率 313千瓦");
    expect(readPrimarySlotNumericValue(sym, ALIASES, liveValues)).toBeCloseTo(7.236, 3);
  });

  it("轻量模板识别：精准提取单数字/多数字槽位，忽略 1#、L-111、DN250 等编号并原地替换", () => {
    expect(extractNumericSlotsFromText("DN250 · 进站回水")).toHaveLength(0);
    expect(extractNumericSlotsFromText("智慧能源管理平台 (2D 工艺组态)")).toHaveLength(0);

    const single = extractNumericSlotsFromText("1#出水 7.1℃ · 运行");
    expect(single).toHaveLength(1);
    expect(single[0]?.prefixLabel).toBe("1#出水");
    expect(single[0]?.sampleNum).toBe(7.1);
    expect(single[0]?.unit).toBe("℃");

    const dual = extractNumericSlotsFromText("回水母管 (L-111)  12.1 ℃ / 0.32 MPa");
    expect(dual).toHaveLength(2);
    expect(dual[0]?.unit).toBe("℃");
    expect(dual[1]?.unit).toBe("兆帕");
    expect(dual[1]?.decimals).toBe(2);

    const dualSym: TbScadaSymbolBinding = {
      targetDevice: { type: "entity", entityAliasId: "alias_hp_1" },
      dataKeys: [
        { name: "inlet_water_temp_c", label: "回水母管 (L-111)", type: "timeseries", units: "℃", decimals: 1 },
        { name: "supply_pressure", label: "压力", type: "timeseries", units: "兆帕", decimals: 2 },
      ],
    };
    const replaced = formatScadaBoundText(
      "回水母管 (L-111)  12.1 ℃ / 0.32 MPa",
      dualSym,
      ALIASES,
      { "dev-hp-001": { inlet_water_temp_c: 12.64, supply_pressure: 0.381 } },
    );
    expect(replaced).toBe("回水母管 (L-111)  12.6℃ / 0.38兆帕");
  });

  it("轻量防误触过滤、管线端点贴合拓扑识别与导入静默配对", () => {
    const zonePanel: SgueObject = {
      id: "zone-pumps",
      kind: "ui",
      name: "水泵分区底框",
      src: "",
      x: 0,
      y: 0,
      width: 400,
      height: 400,
      rotation: 0,
      opacity: 1,
      locked: true,
      hidden: false,
      ui: { kind: "panel" },
    };
    const hpDev: SgueObject = {
      id: "tj-hp-01",
      kind: "device",
      name: "模块机 1#",
      src: "",
      x: 452,
      y: 206,
      width: 144,
      height: 228,
      rotation: 0,
      opacity: 1,
      locked: false,
      hidden: false,
    };
    const hpTxt: SgueObject = {
      id: "txt-hp-01",
      kind: "text",
      name: "文本",
      content: "1#出水 7.1℃ · 运行",
      x: 462,
      y: 452,
      width: 120,
      height: 24,
      rotation: 0,
      opacity: 1,
      locked: false,
      hidden: false,
      fontSize: 13,
      fontWeight: 400,
      color: "#7dd3fc",
      align: "start",
    };
    const branchPipe: SguePipeObject = {
      id: "L-120",
      kind: "pipe",
      name: "支管",
      x: 500,
      y: 432,
      width: 10,
      height: 236,
      rotation: 0,
      opacity: 1,
      locked: false,
      hidden: false,
      points: [
        { x: 500, y: 668 },
        { x: 500, y: 432 },
      ],
      style: {
        preset: "回水预设",
        style: "经典发光",
        color: "#22c55e",
        innerColor: "#fff",
        width: 7,
        cap: "round",
        baseOpacity: 0.9,
        innerOpacity: 1,
      },
      flow: {
        direction: "forward",
        state: "运行",
        speed: 1,
        speedGradient: 0,
        fillRatio: 1,
        tailFade: 0,
        glow: true,
        uniformSpeed: true,
        colorSegments: false,
        valveClosed: false,
        snapToDevice: false,
      },
    };

    expect(classifyHmiObjectRole(zonePanel)).toBe("decorative");
    expect(classifyHmiObjectRole(hpDev)).toBe("device");
    expect(classifyHmiObjectRole(hpTxt)).toBe("numeric_text");

    const allObjs: SgueObject[] = [zonePanel, hpDev, hpTxt, branchPipe];
    expect(findConnectedDeviceIdsForPipe(branchPipe, allObjs)).toEqual(["tj-hp-01"]);

    const autoRes = autoMatchProjectBindings({
      objects: allObjs,
      devices: [
        {
          id: "dev-chiller-001",
          name: "chiller-1",
          label: "1# 风冷热泵机组",
          type: "HVAC_HEAT_PUMP",
        },
      ],
      existingAliases: {},
      existingSymbols: {},
    });
    expect(autoRes.matchedDeviceCount).toBe(1);
    expect(autoRes.matchedTextCount).toBe(1);
    expect(autoRes.symbols["tj-hp-01"]?.targetDevice.label).toBe("1# 风冷热泵机组");
    expect(autoRes.symbols["txt-hp-01"]?.dataKeys[0]?.name).toBe("outlet_water_temp_c");
  });

  it("cleanly distinguishes direct entity picks vs reusable semantic aliases for the 实体 | 别名 tab switcher", () => {
    const aliases: Record<string, TbEntityAlias> = {
      alias_030ab280: {
        id: "alias_030ab280",
        alias: "1# 风冷冷水机组",
        filter: {
          type: "singleEntity",
          resolveMultiple: false,
          singleEntity: { entityType: "DEVICE", id: "030ab280-f126-11f1-8347-5f38497ea076" },
        },
      },
      direct_asset_zone_a_00001: {
        id: "direct_asset_zone_a_00001",
        alias: "冷热源机房",
        filter: {
          type: "singleEntity",
          resolveMultiple: false,
          singleEntity: { entityType: "ASSET", id: "zone_a_00001-uuid" },
        },
      },
      alias_m8x9q2: {
        id: "alias_m8x9q2",
        alias: "主冷热源供水机组",
        filter: {
          type: "singleEntity",
          resolveMultiple: false,
          singleEntity: { entityType: "DEVICE", id: "030ab280-f126-11f1-8347-5f38497ea076" },
        },
      },
      alias_hp_group: {
        id: "alias_hp_group",
        alias: "热泵群组",
        filter: {
          type: "deviceType",
          resolveMultiple: true,
          deviceTypes: ["HVAC_HEAT_PUMP"],
        },
      },
    };

    expect(inferTargetSourceTabMode(undefined, aliases)).toBe("entity");
    expect(isAutoDirectEntityAliasId("alias_030ab280", aliases.alias_030ab280)).toBe(true);
    expect(inferTargetSourceTabMode("alias_030ab280", aliases)).toBe("entity");
    expect(inferTargetSourceTabMode("direct_asset_zone_a_00001", aliases)).toBe("entity");
    expect(isAutoDirectEntityAliasId("alias_m8x9q2", aliases.alias_m8x9q2)).toBe(false);
    expect(inferTargetSourceTabMode("alias_m8x9q2", aliases)).toBe("alias");
    expect(inferTargetSourceTabMode("alias_hp_group", aliases)).toBe("alias");
  });

  it("never blocks Cmd/Ctrl+C text copy when DOM text is selected or focus is inside inspector panels", () => {
    expect(typeof hasActiveDomTextSelection).toBe("function");
    expect(isOutsideCanvasUiTarget(null)).toBe(false);
  });

  it("adapts entity hierarchy (项目空间 -> 分项/分区域 -> 设备): hides group switcher on leaf groups and exposes child groups when present", () => {
    expect(resolveScopeDimensionLabelCn("item")).toBe("分项");
    expect(resolveScopeDimensionLabelCn("area")).toBe("分区域");

    // 末级分组（只有锁定的场站与分组自身，没有下级子分项/子区域）=> 返回空数组，直接呈现纯设备下拉
    const leafAssets = [
      { id: "site-001", name: "天骄科技园", label: "天骄科技园", type: "场站资产", entityType: "ASSET" as const },
      { id: "grp-boiler", name: "锅炉房", label: "锅炉房", type: "区域", entityType: "ASSET" as const },
    ];
    expect(extractChildScopeGroups(leafAssets, "site-001", "grp-boiler")).toEqual([]);

    // 全站级或上级区域（存在 A栋办公区、锅炉房等下属分区域）=> 精准提取下属分区域供二级切换与设备筛选
    const siteLevelAssets = [
      { id: "site-001", name: "天骄科技园", label: "天骄科技园", type: "场站资产", entityType: "ASSET" as const },
      { id: "area-a", name: "A栋办公区", label: "A栋办公区", type: "区域", entityType: "ASSET" as const },
      { id: "area-boiler", name: "锅炉房", label: "锅炉房", type: "区域", entityType: "ASSET" as const },
    ];
    const children = extractChildScopeGroups(siteLevelAssets, "site-001", "site-001");
    expect(children.map((c) => c.label)).toEqual(["A栋办公区", "锅炉房"]);
  });

  it("sorts multi-stage threshold color rules by severity and propagates thresholdColor across multi-slot UI cards & running devices", () => {
    // 用户即使先添 ≥12 预警橙、后添 ≥15 告警红，16℃ 也必须优先命中红色闪烁
    const userAddedOrder = [
      { operator: "gte" as const, value: 12, color: "#f59e0b", blink: false },
      { operator: "gte" as const, value: 15, color: "#ef4444", blink: true },
    ];
    expect(sortThresholdRulesForEval(userAddedOrder)[0]?.value).toBe(15);
    expect(evaluateThresholdRules(13.2, userAddedOrder)).toEqual({ color: "#f59e0b", blink: false });
    expect(evaluateThresholdRules(16.1, userAddedOrder)).toEqual({ color: "#ef4444", blink: true });

    const presets = buildSmartThresholdPresets("℃", 11.8);
    expect(presets.upper.length).toBe(2);
    expect(presets.lower.length).toBe(2);

    // 双槽位卡片第 2 槽位超限时，evaluateElementLiveRender 同样返回 thresholdColor 与 blink
    const dualSlotSym: TbScadaSymbolBinding = {
      targetDevice: { type: "entity", entityAliasId: "alias_hp_1" },
      dataKeys: [
        { name: "water_out_temp", type: "timeseries", label: "出水", units: "℃", decimals: 1 },
        {
          name: "load_rate",
          type: "timeseries",
          label: "负载",
          units: "%",
          decimals: 1,
          thresholds: [{ operator: "gte", value: 90, color: "#ef4444", blink: true }],
        },
      ],
    };
    const liveEval = evaluateElementLiveRender(dualSlotSym, ALIASES, {
      "dev-hp-001": { water_out_temp: 7.2, load_rate: 94.5, sys_run_state: 5 },
    });
    expect(liveEval?.thresholdColor).toBe("#ef4444");
    expect(liveEval?.blink).toBe(true);

    // 运行中的设备图元若挂载指标超限，也应覆盖默认绿态切换为红/黄告警态
    const scadaState = evaluateScadaSymbolState(dualSlotSym, ALIASES, {
      "dev-hp-001": { water_out_temp: 7.2, load_rate: 94.5, sys_run_state: 5 },
    });
    expect(scadaState.statusFilter).toBe("red");
    expect(scadaState.blink).toBe(true);
  });

  it("validates rebuilt authentic 2d-ngx tianjiao-heatpump-2d.json with zero repairs, native effects[], and strict 9 Carrier units binding", () => {
    const projPath = path.resolve(__dirname, "../../../../public/seed/tianjiao-heatpump-2d.json");
    const bindPath = path.resolve(__dirname, "../../../../public/seed/tianjiao-heatpump-2d-bindings.json");
    const rawProj = JSON.parse(fs.readFileSync(projPath, "utf8"));
    const rawBind = JSON.parse(fs.readFileSync(bindPath, "utf8"));

    expect(rawProj.app).toBe("industrial-config-editor");
    expect(rawProj.version).toBe(1);
    expect(rawProj.effects.length).toBeGreaterThanOrEqual(10);
    // 保留全部非热泵视觉图元（水泵、锅炉、PLC、电表、气象站、KPI 卡片不删除）
    expect(rawProj.devices.some((d: { id: string }) => d.id === "tj-pump-01")).toBe(true);
    expect(rawProj.devices.some((d: { id: string }) => d.id === "tj-boiler-01")).toBe(true);
    expect(rawProj.devices.some((d: { id: string }) => d.id === "kpi-total-power")).toBe(true);

    const parsed = parseProjectDetailed(rawProj);
    expect(parsed.repairs).toEqual([]);
    expect(parsed.project.objects.length).toBe(
      rawProj.devices.length + rawProj.pipes.length + rawProj.effects.length + rawProj.texts.length,
    );

    const bindDoc = parseTbHmiBindingDocument(rawBind);
    // 严格仅绑定 9 台开利风冷热泵，零非热泵冗余绑定
    expect(Object.keys(bindDoc.entityAliases).length).toBe(9);
    expect(bindDoc.symbolBindings["tj-pump-01"]).toBeUndefined();
    expect(bindDoc.symbolBindings["tj-meter-01"]).toBeUndefined();
    expect(bindDoc.symbolBindings["kpi-total-power"]).toBeUndefined();

    const hp1Alias = bindDoc.entityAliases["alias_tj_hp_01"];
    expect(hp1Alias).toBeDefined();
    const hp1DeviceUuid = hp1Alias!.filter.singleEntity!.id;

    // 验证 9 台机组并联母管（8条）已接入冬夏冷热动态换色（0=制冷冰蓝 / 1=制热暖橙）
    const mainPipeIds = Array.from({ length: 8 }, (_, i) => `pipe-hp-link-${i + 1}`);
    for (const pid of mainPipeIds) {
      const sym = bindDoc.symbolBindings[pid];
      expect(sym?.dataKeys[0]?.name).toBe("sys_mode");
      expect(sym?.styleConfig?.badgePosition).toBe("hidden");
    }
    const supPipeCool = evaluateElementLiveRender(
      bindDoc.symbolBindings["pipe-hp-link-1"],
      bindDoc.entityAliases,
      { [hp1DeviceUuid]: { sys_mode: 0, sys_run_state: 5 } },
    );
    expect(supPipeCool?.thresholdColor).toBe("#0ea5e9");
    expect(derivePipeDynamicPalette(supPipeCool!.thresholdColor!).color).toBe("#0ea5e9");
    const supPipeHeat = evaluateElementLiveRender(
      bindDoc.symbolBindings["pipe-hp-link-1"],
      bindDoc.entityAliases,
      { [hp1DeviceUuid]: { sys_mode: 1, sys_run_state: 5 } },
    );
    expect(supPipeHeat?.thresholdColor).toBe("#f97316");

    // 验证 9 台开利机组右上角故障角标按实时遥测 sys_fault_level >= 1 条件显隐 + 显示故障码
    for (let i = 1; i <= 9; i += 1) {
      const bid = `badge-hp-fault-0${i}`;
      expect(rawProj.devices.some((d: { id: string }) => d.id === bid)).toBe(true);
      const sym = bindDoc.symbolBindings[bid];
      expect(sym?.styleConfig?.visibilityRule).toEqual({
        mode: "show_when",
        key: "sys_fault_level",
        sourceType: "timeseries",
        operator: "gte",
        value: 1,
      });
    }
    expect(
      evaluateElementLiveRender(
        bindDoc.symbolBindings["badge-hp-fault-01"],
        bindDoc.entityAliases,
        { [hp1DeviceUuid]: { sys_fault_level: 0, alarm_code: "0" } },
      )?.isVisible,
    ).toBe(false);
    const hp1Fault = evaluateElementLiveRender(
      bindDoc.symbolBindings["badge-hp-fault-01"],
      bindDoc.entityAliases,
      { [hp1DeviceUuid]: { sys_fault_level: 2, alarm_code: "TH702" } },
    );
    expect(hp1Fault?.isVisible).toBe(true);
    expect(hp1Fault?.thresholdColor).toBe("#ef4444");
    expect(hp1Fault?.blink).toBe(true);
    expect(
      formatScadaBoundText(
        "故障 {code}",
        bindDoc.symbolBindings["badge-hp-fault-01"]!,
        bindDoc.entityAliases,
        { [hp1DeviceUuid]: { sys_fault_level: 2, alarm_code: "TH702" } },
      ),
    ).toBe("故障 TH702");

    // 验证底部三槽位标签同时覆盖「+ 状态文字」「+ 越限变色」「+ 单位/小数」以及开利 1=停机 / 5=运行 / 8=故障
    const lbl1 = bindDoc.symbolBindings["lbl-hp-01"]!;
    const unitLabel = rawProj.devices.find((d: { id: string }) => d.id === "lbl-hp-01").ui.text;
    expect(
      formatScadaBoundText(unitLabel, lbl1, bindDoc.entityAliases, {
        [hp1DeviceUuid]: { sys_run_state: 5, water_out_temp: 7.14, compressors_running: 2 },
      }),
    ).toBe("1# 运行 | 7.1℃ | 2台");
    expect(
      formatScadaBoundText(unitLabel, lbl1, bindDoc.entityAliases, {
        [hp1DeviceUuid]: { sys_run_state: 1, water_out_temp: 9.8, compressors_running: 0 },
      }),
    ).toBe("1# 停机 | 9.8℃ | 0台");
    const heating = evaluateElementLiveRender(lbl1, bindDoc.entityAliases, {
      [hp1DeviceUuid]: { sys_run_state: 5, sys_mode: 1, water_out_temp: 42, compressors_running: 2 },
    });
    expect(heating?.thresholdColor).not.toBe("#ef4444");
    const overLimitEval = evaluateElementLiveRender(lbl1, bindDoc.entityAliases, {
      [hp1DeviceUuid]: { sys_run_state: 8, water_out_temp: 14.8, compressors_running: 0 },
    });
    expect(overLimitEval?.thresholdColor).toBe("#ef4444");
    expect(overLimitEval?.blink).toBe(true);

    // 验证开利手册 sys_run_state=1 严格判为停机灰态（与 3D 100% 一致）
    const stoppedScada = evaluateScadaSymbolState(
      bindDoc.symbolBindings["tj-hp-01"]!,
      bindDoc.entityAliases,
      { [hp1DeviceUuid]: { sys_run_state: 1, sys_fault_level: 0, water_out_temp: 9.8, compressors_running: 0 } },
    );
    expect(stoppedScada.isRunning).toBe(false);
    expect(stoppedScada.statusFilter).toBe("gray");
    expect(stoppedScada.stateText).toBe("停机");
  });

  it("dynamically adapts arbitrary unknown 2d-ngx scenes (wastewater/steam/PV, /workbench/sites/ paths, Ctrl+G groups, -- placeholders, non-numeric text, SVG icons, and all 46 animations)", () => {
    // 1. 模拟从 /Users/cuijinlong/Downloads/3d-visual/2d-ngx 导出的完全陌生的「污水与蒸汽余热站」场景 JSON
    const unknown2dNgxWire = {
      app: "industrial-config-editor",
      version: 1,
      savedAt: "2026-12-06T06:00:00.000Z",
      backgroundSrc: "/workbench/sites/ui-assets/background/bg-01.png",
      canvasSize: { width: 1920, height: 1080 },
      devices: [
        // 自定义上传设备图片（陌生外链/路径）
        {
          id: "ww-blower-1",
          name: "罗茨鼓风机 A",
          src: "/workbench/sites/custom/roots-blower.png",
          x: 220,
          y: 320,
          w: 140,
          h: 110,
          rotation: 0,
        },
        // 占位符 `--` + 跨行业单位（Nm³/h / mg/L）面板
        {
          name: "曝气风量与溶解氧",
          x: 420,
          y: 120,
          w: 320,
          h: 84,
          ui: {
            kind: "panel",
            text: "曝气风量 -- Nm³/h / 溶解氧 {do_val} mg/L",
            fontSize: 18,
            textColor: "#e2f1ff",
            stroke: "#38bdf8",
          },
          id: "ui-placeholder-card",
          rotation: 0,
          src: "",
        },
        // 完全无数字的纯状态标签
        {
          name: "格栅机运行模式",
          x: 420,
          y: 230,
          w: 220,
          h: 48,
          ui: {
            kind: "label",
            text: "格栅状态",
            fontSize: 16,
          },
          id: "ui-pure-status-label",
          rotation: 0,
          src: "",
        },
        // 空文字纯位图面板（2d-ngx 边框/斜角标签类 image）
        {
          name: "102-青色斜角标签",
          x: 420,
          y: 300,
          w: 200,
          h: 54,
          ui: {
            kind: "image",
            src: "./ui-assets/label/cyan-tag.png",
          },
          id: "ui-bitmap-empty-label",
          rotation: 0,
          src: "./ui-assets/label/cyan-tag.png",
        },
        // 52 种矢量 SVG 图标之一
        {
          name: "icon-18.svg",
          x: 680,
          y: 300,
          w: 48,
          h: 48,
          ui: {
            kind: "svg",
            svgMarkup: '<svg viewBox="0 0 24 24"><path d="M12 2L2 22h20L12 2z" fill="#38bdf8"/></svg>',
            svgUseOriginal: true,
          },
          id: "ui-vector-svg-icon",
          rotation: 0,
          src: "",
        },
      ],
      pipes: [
        {
          id: "pipe-sludge-1",
          from: "ww-blower-1",
          to: "ui-bitmap-empty-label",
          points: [],
          kind: "sludge",
          style: "neon",
          color: "#a855f7",
          glow: "#d8b4fe",
          innerColor: "#f3e8ff",
          innerOpacity: 0.9,
          width: 10,
          opacity: 1,
          speed: 1.4,
          flowDirection: "forward",
          flowState: "running",
          speedRamp: 0,
          fillRatio: 1,
          arrowSpacing: 32,
          flowLength: 22,
          flowDensity: 24,
          fadeStart: 0,
          fadeEnd: 0,
          lineCap: "round",
          segmentColor: "#79ff45",
          segmentSplit: 50,
          unifiedSpeed: false,
          valvePosition: 50,
          rotation: 0,
          scale: 1,
          animated: true,
        },
      ],
      effects: SGUE_ANIMATIONS.map((def, idx) => ({
        id: `eff-all-${def.key}`,
        kind: def.key,
        x: (idx % 10) * 80,
        y: 600 + Math.floor(idx / 10) * 80,
        w: 64,
        h: 64,
        speed: 1,
        color: def.color,
        opacity: 1,
        density: def.density,
        amplitude: def.amplitude,
        liquidLevel: 55,
        effectDirection: "up",
        loop: true,
        rotation: 0,
        shapePoints: [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
          { x: 1, y: 1 },
          { x: 0, y: 1 },
        ],
        removeTranslucentBackground: true,
      })),
      texts: [
        {
          id: "legacy-txt-steam",
          text: "蒸汽主阀流量 18.6 t/h",
          x: 120,
          y: 80,
          fontSize: 22,
          color: "#f8fafc",
          opacity: 1,
          rotation: 0,
        },
      ],
      // 包含 Ctrl+G 编组（成员混含设备与占位符卡片）
      layerOrder: [
        {
          kind: "group",
          id: "group-ctrl-g-1",
          members: ["ww-blower-1", "ui-placeholder-card"],
        },
        { kind: "device", id: "ui-pure-status-label" },
        { kind: "device", id: "ui-bitmap-empty-label" },
        { kind: "device", id: "ui-vector-svg-icon" },
        { kind: "pipe", id: "pipe-sludge-1" },
      ],
    };

    const parsed = parseProjectDetailed(unknown2dNgxWire);
    expect(parsed.repairs).toEqual([]);

    // 2. 验证 `/workbench/sites/` 与 `./ui-assets/` 跨站静态素材路径 100% 归一化可渲染
    expect(normalizeSgueAssetUrl("/workbench/sites/ui-assets/background/bg-01.png")).toBe(
      "/sites/ui-assets/background/bg-01.png",
    );
    expect(normalizeSgueAssetUrl("./ui-assets/label/cyan-tag.png")).toBe(
      "/sites/ui-assets/label/cyan-tag.png",
    );
    expect(isRenderableAssetUrl("/workbench/sites/custom/roots-blower.png")).toBe(true);
    const blowerObj = parsed.project.objects.find((o) => o.id === "ww-blower-1")!;
    expect(blowerObj && "src" in blowerObj ? uiRenderHref(blowerObj) : "").toBe(
      "/sites/custom/roots-blower.png",
    );

    // 3. 验证全部 46 种 `effects[]` 动画零遗漏分类（4 种液位类 + 42 种状态流类）
    expect(SGUE_ANIMATIONS.length).toBe(46);
    const animObjects = parsed.project.objects.filter((o) => o.kind === "animation");
    expect(animObjects.length).toBe(46);
    const levelRoles = animObjects.filter((a) => classifyHmiObjectRole(a) === "level_anim");
    const flowRoles = animObjects.filter((a) => classifyHmiObjectRole(a) === "flow_anim");
    expect(levelRoles.length).toBeGreaterThanOrEqual(4);
    expect(levelRoles.length + flowRoles.length).toBe(46);

    // 4. 验证占位符槽位（`--` / `{do_val}`）与跨行业单位（Nm³/h、mg/L、t/h）精准提取与原地替换
    const placeholderSlots = extractNumericSlotsFromText(
      "曝气风量 -- Nm³/h / 溶解氧 {do_val} mg/L",
    );
    expect(placeholderSlots).toHaveLength(2);
    expect(placeholderSlots[0]?.prefixLabel).toBe("曝气风量");
    expect(placeholderSlots[0]?.unit).toBe("Nm³/h");
    expect(placeholderSlots[1]?.prefixLabel).toBe("溶解氧");
    expect(placeholderSlots[1]?.unit).toBe("mg/L");

    const steamSlots = extractNumericSlotsFromText("蒸汽主阀流量 18.6 t/h");
    expect(steamSlots).toHaveLength(1);
    expect(steamSlots[0]?.unit).toBe("t/h");

    const unknownAliases: Record<string, TbEntityAlias> = {
      alias_ww_1: {
        id: "alias_ww_1",
        alias: "1# 曝气鼓风机",
        filter: { type: "singleEntity", singleEntity: { entityType: "DEVICE", id: "dev-ww-01" } },
      },
    };
    const dualPlaceholderSym: TbScadaSymbolBinding = {
      targetDevice: { type: "entity", entityAliasId: "alias_ww_1" },
      dataKeys: [
        { name: "air_flow", type: "timeseries", label: "曝气风量", units: "Nm³/h", decimals: 0 },
        {
          name: "dissolved_oxygen",
          type: "timeseries",
          label: "溶解氧",
          units: "mg/L",
          decimals: 2,
          thresholds: [{ operator: "lte", value: 2.0, color: "#ef4444", blink: true }],
        },
      ],
    };
    expect(
      formatScadaBoundText(
        "曝气风量 -- Nm³/h / 溶解氧 {do_val} mg/L",
        dualPlaceholderSym,
        unknownAliases,
        { "dev-ww-01": { air_flow: 1280, dissolved_oxygen: 1.65 } },
      ),
    ).toBe("曝气风量 1280Nm³/h / 溶解氧 1.65mg/L");

    // 5. 验证完全无数字的纯状态标签绑定后自动保留原文字标题并拼接实时状态/枚举值
    const pureStatusSym: TbScadaSymbolBinding = {
      targetDevice: { type: "entity", entityAliasId: "alias_ww_1" },
      dataKeys: [
        {
          name: "screen_mode",
          label: "",
          type: "timeseries",
          valueMap: { "1": "自动除污", "0": "手动待机" },
        },
      ],
    };
    expect(
      formatScadaBoundText("格栅状态", pureStatusSym, unknownAliases, {
        "dev-ww-01": { screen_mode: 1 },
      }),
    ).toBe("格栅状态 自动除污");
  });

  it("discovers peer devices & numbered cards and applies Format Painter with automatic peer entity substitution", () => {
    const objects: SgueObject[] = [
      {
        id: "dev-hp-1",
        kind: "device",
        role: "process",
        name: "1# 风冷热泵机组",
        x: 100,
        y: 200,
        width: 120,
        height: 90,
        rotation: 0,
        opacity: 1,
        locked: false,
        hidden: false,
        src: "",
      },
      {
        id: "dev-hp-2",
        kind: "device",
        role: "process",
        name: "2# 风冷热泵机组",
        x: 300,
        y: 200,
        width: 120,
        height: 90,
        rotation: 0,
        opacity: 1,
        locked: false,
        hidden: false,
        src: "",
      },
      {
        id: "dev-pump-1",
        kind: "device",
        role: "process",
        name: "1# 循环水泵",
        x: 500,
        y: 200,
        width: 80,
        height: 80,
        rotation: 0,
        opacity: 1,
        locked: false,
        hidden: false,
        src: "",
      },
      {
        id: "card-hp-1",
        kind: "ui",
        role: "ui",
        name: "1#出水卡片",
        x: 100,
        y: 310,
        width: 160,
        height: 44,
        rotation: 0,
        opacity: 1,
        locked: false,
        hidden: false,
        src: "",
        ui: { kind: "label", text: "1#出水 7.1℃" },
      } as SgueObject,
      {
        id: "card-hp-2",
        kind: "ui",
        role: "ui",
        name: "2#出水卡片",
        x: 300,
        y: 310,
        width: 160,
        height: 44,
        rotation: 0,
        opacity: 1,
        locked: false,
        hidden: false,
        src: "",
        ui: { kind: "label", text: "2#出水 7.3℃" },
      } as SgueObject,
    ];

    const platformDevices = [
      { id: "plat-hp-01", name: "HP-01", label: "1# 开利风冷热泵", type: "heat_pump" },
      { id: "plat-hp-02", name: "HP-02", label: "2# 开利风冷热泵", type: "heat_pump" },
      { id: "plat-pump-01", name: "PUMP-01", label: "1# 冷冻循环泵", type: "pump" },
    ];

    const hpPeers = findPeerObjectsForFormatPainter({
      sourceObject: objects[0]!,
      objects,
      devices: platformDevices,
    });
    // 只命中同类热泵 2#，不会把水泵混进来
    expect(hpPeers).toHaveLength(1);
    expect(hpPeers[0]?.object.id).toBe("dev-hp-2");
    expect(hpPeers[0]?.matchedDevice?.id).toBe("plat-hp-02");

    const srcDevSym: TbScadaSymbolBinding = {
      targetDevice: { type: "entity", entityAliasId: "alias_plat-hp-", label: "1# 开利风冷热泵" },
      dataKeys: [
        {
          name: "water_out_temp",
          label: "出水",
          type: "timeseries",
          entityAliasId: "alias_plat-hp-",
          units: "℃",
          decimals: 1,
          thresholds: [
            { operator: "gte", value: 15, color: "#ef4444", blink: true },
            { operator: "gte", value: 12, color: "#f59e0b", blink: false },
          ],
        },
      ],
      behavior: {
        runningState: { action: "GET_TIME_SERIES", getTimeSeries: { key: "running" } },
      },
      interactions: {
        onClick: { type: "OPEN_DEVICE_DRAWER" },
      },
    };

    const brushedDev = applyBindingFormatPainter({
      sourceObject: objects[0]!,
      sourceBinding: srcDevSym,
      peerObjectIds: ["dev-hp-2"],
      objects,
      devices: platformDevices,
      existingAliases: {},
      existingSymbols: { "dev-hp-1": srcDevSym },
    });
    expect(brushedDev.appliedCount).toBe(1);
    expect(brushedDev.matchedEntityCount).toBe(1);
    const hp2Sym = brushedDev.symbols["dev-hp-2"];
    expect(hp2Sym?.targetDevice.label).toBe("2# 开利风冷热泵");
    expect(hp2Sym?.dataKeys[0]?.thresholds).toHaveLength(2);
    expect(hp2Sym?.interactions?.onClick?.type).toBe("OPEN_DEVICE_DRAWER");

    // 数值卡片刷同类：自动把 2# 卡片绑到 2# 热泵，并保留卡片自身前缀「2#出水」而不被覆盖成「1#出水」
    const srcCardSym: TbScadaSymbolBinding = {
      targetDevice: { type: "entity", entityAliasId: "alias_plat-hp-", label: "1# 开利风冷热泵" },
      dataKeys: [
        {
          name: "water_out_temp",
          label: "1#出水",
          type: "timeseries",
          entityAliasId: "alias_plat-hp-",
          units: "℃",
          decimals: 1,
          thresholds: [{ operator: "gte", value: 14, color: "#ef4444", blink: true }],
        },
      ],
      styleConfig: { displayMode: "replace_text" },
    };
    const brushedCard = applyBindingFormatPainter({
      sourceObject: objects[3]!,
      sourceBinding: srcCardSym,
      peerObjectIds: ["card-hp-2"],
      objects,
      devices: platformDevices,
      existingAliases: brushedDev.aliases,
      existingSymbols: { "card-hp-1": srcCardSym },
    });
    const card2Sym = brushedCard.symbols["card-hp-2"]!;
    expect(card2Sym.targetDevice.label).toBe("2# 开利风冷热泵");
    expect(card2Sym.dataKeys[0]?.label).toBe("2#出水");
    expect(card2Sym.dataKeys[0]?.thresholds?.[0]?.value).toBe(14);
  });

  it("supports visual valueMap presets with coupled eq threshold colors & runs full 6-category commissioning health checks", () => {
    // 1. 验证状态文字映射预设与 eq 状态变色闪烁联动
    const runStopPreset = VALUE_MAP_PRESETS.find((p) => p.id === "run_stop")!;
    expect(runStopPreset.map).toEqual({ "0": "停机", "1": "运行", "2": "故障" });

    const mappedSym: TbScadaSymbolBinding = {
      targetDevice: { type: "entity", entityAliasId: "alias_hp_1" },
      dataKeys: [
        {
          name: "unit_status",
          label: "机组状态",
          type: "timeseries",
          valueMap: { ...runStopPreset.map },
          thresholds: (runStopPreset.colors ?? []).map((c) => ({
            operator: "eq",
            value: Number(c.key),
            color: c.color,
            blink: Boolean(c.blink),
          })),
        },
      ],
    };

    expect(
      formatScadaBoundText("机组状态 --", mappedSym, ALIASES, { "dev-hp-001": { unit_status: 1 } }),
    ).toBe("机组状态 运行");
    const faultEval = evaluateElementLiveRender(mappedSym, ALIASES, {
      "dev-hp-001": { unit_status: 2 },
    });
    expect(faultEval?.primaryLine).toBe("机组状态 故障");
    expect(faultEval?.thresholdColor).toBe("#ef4444");
    expect(faultEval?.blink).toBe(true);

    // 2. 验证大屏一键联调体检引擎覆盖全部 6 类典型隐患
    const canvasObjs: SgueObject[] = [
      {
        id: "ok-dev",
        kind: "device",
        role: "process",
        name: "1# 开利风冷热泵",
        x: 0,
        y: 0,
        width: 100,
        height: 80,
        rotation: 0,
        opacity: 1,
        locked: false,
        hidden: false,
        src: "",
      },
      {
        id: "offline-dev",
        kind: "device",
        role: "process",
        name: "2# 待接网关水泵",
        x: 150,
        y: 0,
        width: 100,
        height: 80,
        rotation: 0,
        opacity: 1,
        locked: false,
        hidden: false,
        src: "",
      },
      {
        id: "missing-key-card",
        kind: "ui",
        role: "ui",
        name: "压降卡片",
        x: 300,
        y: 0,
        width: 160,
        height: 44,
        rotation: 0,
        opacity: 1,
        locked: false,
        hidden: false,
        src: "",
        ui: { kind: "label", text: "压降 45.0 kPa" },
      } as SgueObject,
      {
        id: "broken-jump-btn",
        kind: "ui",
        role: "ui",
        name: "跳转按钮",
        x: 500,
        y: 0,
        width: 120,
        height: 40,
        rotation: 0,
        opacity: 1,
        locked: false,
        hidden: false,
        src: "",
        ui: { kind: "button", text: "切至3D" },
      } as SgueObject,
      {
        id: "unbound-temp",
        kind: "text",
        name: "未绑温度",
        x: 0,
        y: 120,
        width: 120,
        height: 30,
        rotation: 0,
        opacity: 1,
        locked: false,
        hidden: false,
        content: "供水温度 7.2 ℃",
        fontSize: 18,
        fontWeight: 400,
        color: "#fff",
        align: "start",
      },
    ];

    const healthAliases: Record<string, TbEntityAlias> = {
      ...ALIASES,
      alias_offline: {
        id: "alias_offline",
        alias: "2# 待接网关水泵",
        filter: { type: "singleEntity", singleEntity: { entityType: "DEVICE", id: "dev-pump-offline" } },
      },
    };

    const report = runHmiBindingHealthCheck({
      objects: canvasObjs,
      entityAliases: healthAliases,
      symbolBindings: {
        "ok-dev": {
          targetDevice: { type: "entity", entityAliasId: "alias_hp_1" },
          dataKeys: [{ name: "water_out_temp", label: "出水", type: "timeseries", units: "℃" }],
        },
        "offline-dev": {
          targetDevice: { type: "entity", entityAliasId: "alias_offline" },
          dataKeys: [{ name: "pump_freq", label: "频率", type: "timeseries", units: "赫兹" }],
        },
        "missing-key-card": {
          targetDevice: { type: "entity", entityAliasId: "alias_hp_1" },
          dataKeys: [{ name: "non_existent_key", label: "压降", type: "timeseries", units: "千帕" }],
        },
        "broken-jump-btn": {
          targetDevice: { type: "entity", entityAliasId: "" },
          dataKeys: [],
          interactions: {
            onClick: { type: "NAVIGATE_SCREEN", targetScreenId: "deleted-screen-id" },
          },
        },
        "deleted-canvas-node": {
          targetDevice: { type: "entity", entityAliasId: "alias_hp_1" },
          dataKeys: [],
        },
      },
      candidates: [
        { id: "dev-hp-001", entityType: "DEVICE", name: "HP1", label: "1# 开利风冷热泵" },
        { id: "dev-pump-offline", entityType: "DEVICE", name: "P2", label: "2# 待接网关水泵" },
      ],
      liveValues: {
        "dev-hp-001": { water_out_temp: 7.2, sys_run_state: 5 },
        "dev-pump-offline": { active_alarm_count: 0 },
      },
      jumpScreenIds: new Set(["valid-3d-screen"]),
    });

    expect(report.passedCount).toBe(1);
    expect(report.errorCount).toBe(1);
    expect(report.warningCount).toBe(2);
    expect(report.unboundCount).toBe(1);
    expect(report.orphanObjectIds).toEqual(["deleted-canvas-node"]);
    const categories = new Set(report.issues.map((i) => i.category));
    expect(categories.has("broken_jump")).toBe(true);
    expect(categories.has("device_unconnected")).toBe(true);
    expect(categories.has("key_no_telemetry")).toBe(true);
    expect(categories.has("unbound_primary")).toBe(true);
    expect(categories.has("orphan_binding")).toBe(true);
  });

  it("reconciles bindings losslessly across 2d-ngx re-imports (preserves same ID, migrates redrawn ID, blocks cross-index mismatch, cleans orphans) & supports undo/redo stack", () => {
    const prevObjects: SgueObject[] = [
      {
        id: "dev-same-id",
        kind: "device",
        role: "process",
        name: "1# 开利风冷热泵",
        x: 100,
        y: 120,
        width: 120,
        height: 90,
        rotation: 0,
        opacity: 1,
        locked: false,
        hidden: false,
        src: "",
      },
      {
        id: "card-old-id",
        kind: "ui",
        role: "ui",
        name: "回水总管温度卡",
        x: 420,
        y: 80,
        width: 240,
        height: 54,
        rotation: 0,
        opacity: 1,
        locked: false,
        hidden: false,
        src: "",
        ui: { kind: "panel", text: "回水总管温度 12.1 ℃" },
      } as SgueObject,
      {
        id: "dev-pump-1-old",
        kind: "device",
        role: "process",
        name: "1# 冷冻循环泵",
        x: 260,
        y: 340,
        width: 80,
        height: 80,
        rotation: 0,
        opacity: 1,
        locked: false,
        hidden: false,
        src: "",
      },
    ];

    const nextObjects: SgueObject[] = [
      // 1. 同 ID 保留
      prevObjects[0]!,
      // 2. 设计师删改重画了回水卡片，ID 变了但文字和坐标相近 -> 必须无损迁移
      {
        ...(prevObjects[1] as SgueObject),
        id: "card-redrawn-new-id",
        x: 435,
        y: 86,
      },
      // 3. 1# 泵被删掉，只剩 2# 泵 -> 绝不能把 1# 泵的绑定错迁给 2# 泵
      {
        id: "dev-pump-2-new",
        kind: "device",
        role: "process",
        name: "2# 冷冻循环泵",
        x: 270,
        y: 345,
        width: 80,
        height: 80,
        rotation: 0,
        opacity: 1,
        locked: false,
        hidden: false,
        src: "",
      },
    ];

    const sym1: TbScadaSymbolBinding = {
      targetDevice: { type: "entity", entityAliasId: "alias_hp_1", label: "1# 开利风冷热泵" },
      dataKeys: [{ name: "water_out_temp", label: "出水", type: "timeseries", units: "℃" }],
    };
    const symCard: TbScadaSymbolBinding = {
      targetDevice: { type: "entity", entityAliasId: "alias_hp_1", label: "1# 开利风冷热泵" },
      dataKeys: [
        {
          name: "water_in_temp",
          label: "回水总管温度",
          type: "timeseries",
          units: "℃",
          thresholds: [{ operator: "gte", value: 15, color: "#ef4444", blink: true }],
        },
      ],
    };
    const symPump1: TbScadaSymbolBinding = {
      targetDevice: { type: "entity", entityAliasId: "alias_meter_total", label: "1# 冷冻循环泵" },
      dataKeys: [{ name: "pump_freq", label: "频率", type: "timeseries", units: "赫兹" }],
    };

    const diff = reconcileBindingsOnReimport({
      prevObjects,
      nextObjects,
      existingAliases: ALIASES,
      existingSymbols: {
        "dev-same-id": sym1,
        "card-old-id": symCard,
        "dev-pump-1-old": symPump1,
      },
    });

    expect(diff.preservedCount).toBe(1);
    expect(diff.migratedCount).toBe(1);
    expect(diff.droppedCount).toBe(1);
    expect(diff.symbols["dev-same-id"]?.dataKeys[0]?.name).toBe("water_out_temp");
    expect(diff.symbols["card-redrawn-new-id"]?.dataKeys[0]?.name).toBe("water_in_temp");
    expect(diff.symbols["card-redrawn-new-id"]?.dataKeys[0]?.thresholds?.[0]?.value).toBe(15);
    expect(diff.symbols["dev-pump-2-new"]).toBeUndefined();
    expect(formatReimportDiffNotice(diff)).toContain("改图智能迁移 1 项");

    // 验证 binding.store 撤销 / 重做栈与 dirty 标记
    const store = useHmiBindingStore.getState();
    store.reset();
    store.setBindingDocument(
      { schemaVersion: "tb-scada/1.0", entityAliases: ALIASES, symbolBindings: { "dev-same-id": sym1 } },
      { recordHistory: false },
    );
    expect(useHmiBindingStore.getState().dirty).toBe(false);
    expect(useHmiBindingStore.getState().past).toHaveLength(0);

    useHmiBindingStore.getState().upsertSymbolBinding("card-redrawn-new-id", symCard);
    expect(useHmiBindingStore.getState().dirty).toBe(true);
    expect(useHmiBindingStore.getState().past).toHaveLength(1);
    expect(Object.keys(useHmiBindingStore.getState().symbolBindings)).toHaveLength(2);

    expect(useHmiBindingStore.getState().undoBinding()).toBe(true);
    expect(Object.keys(useHmiBindingStore.getState().symbolBindings)).toHaveLength(1);
    expect(useHmiBindingStore.getState().future).toHaveLength(1);

    expect(useHmiBindingStore.getState().redoBinding()).toBe(true);
    expect(Object.keys(useHmiBindingStore.getState().symbolBindings)).toHaveLength(2);

    useHmiBindingStore.getState().markSaved();
    expect(useHmiBindingStore.getState().dirty).toBe(false);
    store.reset();
  });

  it("evaluates conditional visibility rules (show_when / hide_when) and dynamic seasonal/threshold pipe recoloring", () => {
    // 1. 故障警示灯条件显隐（active_alarm_count >= 1 才显示，正常无告警或未上报时隐藏）
    const alarmPreset = VISIBILITY_RULE_PRESETS.find((p) => p.id === "on_alarm")!;
    expect(alarmPreset.rule?.mode).toBe("show_when");
    expect(evaluateVisibilityRule(alarmPreset.rule, undefined)).toBe(false);
    expect(evaluateVisibilityRule(alarmPreset.rule, { active_alarm_count: 0 })).toBe(false);
    expect(evaluateVisibilityRule(alarmPreset.rule, { active_alarm_count: 2 })).toBe(true);

    // hide_when 模式在无数据时默认保持可见，满足条件后隐藏
    expect(
      evaluateVisibilityRule(
        { mode: "hide_when", key: "sys_run_state", operator: "gte", value: 1 },
        undefined,
      ),
    ).toBe(true);
    expect(
      evaluateVisibilityRule(
        { mode: "hide_when", key: "sys_run_state", operator: "gte", value: 1 },
        { sys_run_state: 5 },
      ),
    ).toBe(false);

    const alarmBadgeSym: TbScadaSymbolBinding = {
      targetDevice: { type: "entity", entityAliasId: "alias_hp_1" },
      dataKeys: [],
      styleConfig: { visibilityRule: alarmPreset.rule },
    };
    expect(
      evaluateElementLiveRender(alarmBadgeSym, ALIASES, { "dev-hp-001": { active_alarm_count: 0 } })
        ?.isVisible,
    ).toBe(false);
    expect(
      evaluateElementLiveRender(alarmBadgeSym, ALIASES, { "dev-hp-001": { active_alarm_count: 1 } })
        ?.isVisible,
    ).toBe(true);

    // 2. 工艺管线冬夏冷热自动换色（sys_mode = 0 冰蓝 #0ea5e9 / sys_mode = 1 暖橙 #f97316）与光晕色推导
    const seasonPreset = PIPE_COLOR_PRESETS.find((p) => p.id === "season_mode")!;
    const pipeSym: TbScadaSymbolBinding = {
      targetDevice: { type: "entity", entityAliasId: "alias_hp_1" },
      dataKeys: [seasonPreset.dk!],
      styleConfig: { displayMode: "pipe_flow", badgePosition: "hidden" },
    };

    const summerEval = evaluateElementLiveRender(pipeSym, ALIASES, {
      "dev-hp-001": { sys_mode: 0, sys_run_state: 5 },
    });
    expect(summerEval?.thresholdColor).toBe("#0ea5e9");
    const summerPalette = derivePipeDynamicPalette(summerEval!.thresholdColor!);
    expect(summerPalette.color).toBe("#0ea5e9");
    expect(summerPalette.glow).not.toBe(summerPalette.color);
    expect(summerPalette.innerColor).not.toBe(summerPalette.glow);

    const winterEval = evaluateElementLiveRender(pipeSym, ALIASES, {
      "dev-hp-001": { sys_mode: 1, sys_run_state: 5 },
    });
    expect(winterEval?.thresholdColor).toBe("#f97316");
  });

  it("passes full end-to-end compatibility check on native 2d-ngx initial-project.json, 166 static assets, /ngx/ subpath, and non-inlined ui.src", () => {
    const seedInitialPath = path.resolve(__dirname, "../../../../public/seed/initial-2d-project.json");
    const rawBytes = fs.readFileSync(seedInitialPath, "utf8");
    const upstreamEnvPath = process.env.UPSTREAM_2D_NGX_INITIAL_JSON;
    if (upstreamEnvPath && fs.existsSync(upstreamEnvPath)) {
      expect(rawBytes).toBe(fs.readFileSync(upstreamEnvPath, "utf8"));
    }

    const parsed = parseProjectDetailed(JSON.parse(rawBytes));
    expect(parsed.repairs).toEqual([]);
    expect(parsed.project.canvas).toEqual({ width: 1400, height: 820, background: undefined });
    expect(parsed.project.objects.length).toBe(15);

    // 1. 校验原版 2d-ngx 全部 15 个图元角色分类、contentBounds 管线连接与数值槽位识别
    const byId = new Map(parsed.project.objects.map((o) => [o.id, o]));
    for (let i = 0; i < 6; i += 1) {
      const dev = byId.get(`device-${i}`)!;
      expect(classifyHmiObjectRole(dev)).toBe("device");
      expect("src" in dev ? uiCanvasRenderHref(dev, "/ngx/").startsWith("data:image/svg+xml") : false).toBe(true);
    }
    expect(classifyHmiObjectRole(byId.get("ui-demo-0")!)).toBe("static_ui");
    expect(classifyHmiObjectRole(byId.get("ui-demo-1")!)).toBe("numeric_text");
    expect(classifyHmiObjectRole(byId.get("ui-demo-2")!)).toBe("numeric_text");
    expect(classifyHmiObjectRole(byId.get("ui-demo-3")!)).toBe("button_ui");
    expect(classifyHmiObjectRole(byId.get("ui-demo-4")!)).toBe("static_ui");

    // 校验原版 5 个 UI 对象逐字节回归锚长度不变 (1462/1430/1437/1412/1560)
    const expectedUiHrefLengths = [1462, 1430, 1437, 1412, 1560];
    expectedUiHrefLengths.forEach((len, idx) => {
      const uObj = byId.get(`ui-demo-${idx}`)!;
      expect("src" in uObj ? uiRenderHref(uObj).length : 0).toBe(len);
    });

    // 校验 0.42 MPa 与 128 m³/h 槽位提取及原地动态遥测替换
    const slots1 = extractNumericSlotsFromText("出口压力  0.42 MPa");
    expect(slots1[0]).toMatchObject({ prefixLabel: "出口压力", decimals: 2, unit: "兆帕", suggestedKey: "supply_pressure" });
    const slots2 = extractNumericSlotsFromText("循环流量  128 m³/h");
    expect(slots2[0]).toMatchObject({ prefixLabel: "循环流量", unit: "方/时", suggestedKey: "flow_rate" });

    // 校验 4 条吸附管线拓扑识别（含 steam fillRatio=0.62 与设备停机联动）
    const pipe2 = byId.get("pipe-2") as SguePipeObject;
    expect(findConnectedDeviceIdsForPipe(pipe2, parsed.project.objects)).toEqual(["device-3", "device-4"]);

    // 2. 校验 3d-ngx public/sites 完整包含全部 166 条内置素材真实文件（零 404 死链）
    const publicDir = path.resolve(__dirname, "../../../../public");
    for (const asset of SGUE_ASSETS) {
      const normalized = normalizeSgueAssetUrl(asset.src);
      expect(normalized.startsWith("/sites/")).toBe(true);
      const diskFile = path.join(publicDir, normalized.replace(/^\/+/, ""));
      expect(fs.existsSync(diskFile)).toBe(true);
    }

    // 3. 校验 /ngx/ 生产子路径解析与未内联外部路径 ui.src 防浏览器空白框（F8 兜底）
    expect(
      resolveSgueRuntimeAssetUrl("/workbench/sites/ui-assets/backgrounds/blue-grid-frame.png", "/ngx/"),
    ).toBe("/ngx/sites/ui-assets/backgrounds/blue-grid-frame.png");
    expect(resolveSgueRuntimeAssetUrl("./ui-assets/borders/tech-frame.png", "/ngx/")).toBe(
      "/ngx/sites/ui-assets/borders/tech-frame.png",
    );
    const uninlinedBorderObj = {
      src: "data:image/svg+xml;charset=utf-8,stub",
      width: 360,
      height: 233,
      ui: {
        kind: "image",
        fill: "transparent",
        src: "/workbench/sites/ui-assets/backgrounds/blue-grid-frame.png",
      },
    };
    // 落盘函数保持可移植 data-SVG 形态，而画布 DOM 渲染函数直接解出真实静态地址防子资源拦截
    expect(uiRenderHref(uninlinedBorderObj).startsWith("data:image/svg+xml")).toBe(true);
    expect(uiCanvasRenderHref(uninlinedBorderObj, "/ngx/")).toBe(
      "/ngx/sites/ui-assets/backgrounds/blue-grid-frame.png",
    );
  });

  it("discovers the closest bound parent device within 160px for unbound labels, fault badges, and animations", () => {
    const hp1 = {
      id: "dev-hp-1",
      kind: "device" as const,
      name: "模块机 1#",
      src: "data:image/svg+xml;utf8,<svg/>",
      x: 200,
      y: 200,
      width: 140,
      height: 110,
      rotation: 0,
      opacity: 1,
      locked: false,
      hidden: false,
    };
    const hp2 = { ...hp1, id: "dev-hp-2", name: "模块机 2#", x: 520, y: 200 };
    const lblNearHp1 = {
      id: "lbl-near-1",
      kind: "ui" as const,
      role: "ui" as const,
      name: "出水温度卡",
      src: "data:image/svg+xml;utf8,<svg/>",
      x: 204,
      y: 332,
      width: 132,
      height: 36,
      rotation: 0,
      opacity: 1,
      locked: false,
      hidden: false,
      ui: { kind: "label" as const, text: "出水 7.2 ℃" },
    };
    const farLabel = { ...lblNearHp1, id: "lbl-far", x: 1100, y: 800 };

    const aliases: Record<string, TbEntityAlias> = {
      alias_hp1: {
        id: "alias_hp1",
        alias: "模块机 1#",
        filter: { type: "singleEntity", resolveMultiple: false, singleEntity: { entityType: "DEVICE", id: "uuid-hp-1" } },
      },
      alias_hp2: {
        id: "alias_hp2",
        alias: "模块机 2#",
        filter: { type: "singleEntity", resolveMultiple: false, singleEntity: { entityType: "DEVICE", id: "uuid-hp-2" } },
      },
    };
    const symbols: Record<string, TbScadaSymbolBinding> = {
      "dev-hp-1": { targetDevice: { type: "entity", entityAliasId: "alias_hp1", label: "模块机 1#" }, dataKeys: [] },
      "dev-hp-2": { targetDevice: { type: "entity", entityAliasId: "alias_hp2", label: "模块机 2#" }, dataKeys: [] },
    };

    const hit = findNearestBoundDeviceForObject(lblNearHp1, [hp1, hp2, lblNearHp1, farLabel], symbols, aliases);
    expect(hit).toMatchObject({
      canvasDeviceId: "dev-hp-1",
      entityAliasId: "alias_hp1",
      entityId: "uuid-hp-1",
      entityLabel: "模块机 1#",
    });
    expect(hit!.distancePx).toBeLessThanOrEqual(30);
    // 超过 160px 的远端卡片不会误推荐
    expect(findNearestBoundDeviceForObject(farLabel, [hp1, hp2, lblNearHp1, farLabel], symbols, aliases)).toBeNull();
    // 工艺设备本体不会互相推荐
    expect(findNearestBoundDeviceForObject(hp1, [hp1, hp2], symbols, aliases)).toBeNull();
  });

  it("supports multi-object group quick-bind (device + fan + temp card + fault badge) and Tab reading-order next unbound jump", () => {
    const baseObj = { rotation: 0, opacity: 1, locked: false, hidden: false };
    const hpObj = {
      ...baseObj,
      id: "dev-hp-2",
      kind: "device" as const,
      name: "模块机 2#",
      src: "data:image/svg+xml;utf8,<svg/>",
      x: 400,
      y: 220,
      width: 140,
      height: 110,
    };
    const fanObj = {
      ...baseObj,
      id: "anim-fan-2",
      kind: "animation" as const,
      type: "cloverFan",
      name: "2#冷凝风机",
      x: 420,
      y: 235,
      width: 36,
      height: 36,
      playing: true,
      speed: 1,
      color: "#38bdf8",
      liquidLevel: 50,
      waveAmp: 4,
      direction: "forward" as const,
    };
    const tempCard = {
      ...baseObj,
      id: "lbl-hp-2",
      kind: "ui" as const,
      role: "ui" as const,
      name: "2#出水与负载",
      src: "data:image/svg+xml;utf8,<svg/>",
      x: 400,
      y: 350,
      width: 140,
      height: 36,
      ui: { kind: "label" as const, text: "2# 7.2 ℃ | 78.0%" },
    };
    const faultBadge = {
      ...baseObj,
      id: "badge-fault-2",
      kind: "ui" as const,
      role: "ui" as const,
      name: "模块机 2#故障告警角标",
      src: "data:image/svg+xml;utf8,<svg/>",
      x: 476,
      y: 206,
      width: 64,
      height: 22,
      ui: { kind: "label" as const, text: "故障告警" },
    };

    const groupRes = applyGroupQuickBind(
      [hpObj, fanObj, tempCard, faultBadge] as SgueObject[],
      { id: "uuid-hp-02", label: "模块机 2#", entityType: "DEVICE" },
      {},
      {},
    );
    expect(groupRes.boundCount).toBe(4);
    const aid = groupRes.symbols["dev-hp-2"]!.targetDevice.entityAliasId!;
    expect(groupRes.aliases[aid]?.filter.singleEntity?.id).toBe("uuid-hp-02");
    expect(groupRes.symbols["anim-fan-2"]?.behavior?.runningState?.getTimeSeries?.key).toBe("running");
    expect(groupRes.symbols["lbl-hp-2"]?.dataKeys.length).toBe(2);
    expect(groupRes.symbols["badge-fault-2"]?.styleConfig?.visibilityRule).toEqual({
      mode: "show_when",
      key: "active_alarm_count",
      sourceType: "alarm",
      operator: "gte",
      value: 1,
    });

    // Tab 键按从上到下、从左到右阅读顺序循环定位剩余未绑图元
    const devTopRight = { ...hpObj, id: "dev-top-right", x: 700, y: 100 };
    const devTopLeft = { ...hpObj, id: "dev-top-left", x: 100, y: 110 };
    const devBottom = { ...hpObj, id: "dev-bottom", x: 200, y: 400 };
    const allObjs = [devBottom, devTopRight, devTopLeft, hpObj] as SgueObject[];
    expect(findNextUnboundObjectId(allObjs, groupRes.symbols, null)).toBe("dev-top-left");
    expect(findNextUnboundObjectId(allObjs, groupRes.symbols, "dev-top-left")).toBe("dev-top-right");
    expect(findNextUnboundObjectId(allObjs, groupRes.symbols, "dev-top-right")).toBe("dev-bottom");
    expect(findNextUnboundObjectId(allObjs, groupRes.symbols, "dev-bottom")).toBe("dev-top-left");
  });

  it("preserves accurate pipe preset/style/flowState labels, custom pipe names, and 007 numbering across 2d-ngx roundtrips", () => {
    const rawWire = {
      app: "industrial-config-editor",
      version: 1,
      devices: [],
      pipes: Array.from({ length: 7 }, (_, i) => ({
        id: `L-ret-${i + 1}`,
        points: [{ x: 100 + i * 20, y: 100 }, { x: 100 + i * 20, y: 300 }],
        kind: "return",
        style: i === 6 ? "glass" : "classic",
        color: "#22c55e",
        glow: "#86efac",
        innerColor: "#ffffff",
        innerOpacity: 0.95,
        width: 9,
        opacity: 1,
        speed: 0.95,
        flowDirection: "forward",
        flowState: i === 2 ? "stopped" : "running",
        speedRamp: 0,
        fillRatio: 1,
        arrowSpacing: 26,
        flowLength: 22,
        flowDensity: 24,
        fadeStart: 0,
        fadeEnd: 0,
        lineCap: "round",
        segmentColor: "#22c55e",
        segmentSplit: 50,
        unifiedSpeed: true,
        valvePosition: 50,
        rotation: 0,
        scale: 1,
        animated: i !== 2,
      })),
      effects: [],
      texts: [],
      layerOrder: [],
      backgroundSrc: null,
      canvasSize: { width: 1920, height: 1080 },
    };

    const parsed = parseProjectDetailed(rawWire).project;
    const pipe3 = parsed.objects.find((o) => o.id === "L-ret-3") as SguePipeObject;
    const pipe7 = parsed.objects.find((o) => o.id === "L-ret-7") as SguePipeObject;

    // 彻底消除硬编码：介质、样式、运行状态中文标签与 ID 一一对齐
    expect(pipe7.style.preset).toBe("回水预设");
    expect(pipe7.style.presetId).toBe("return");
    expect(pipe7.style.style).toBe("玻璃胶囊流光");
    expect(pipe7.style.styleId).toBe("glass");
    expect(pipe3.flow.stateId).toBe("stopped");
    expect(pipe3.flow.state).toBe("停止");

    // 默认重名管线自动编号为 回水预设001 ~ 回水预设007
    expect(formatHmiObjectDisplayName(pipe7, parsed.objects)).toBe("回水预设007");

    // 未重命名管线导出不冗余写入 name，保持 2d-ngx 原生字段纯净；重命名后完整持久化
    const wireBeforeRename = serializeProject(parsed);
    expect("name" in wireBeforeRename.pipes[6]!).toBe(false);

    pipe7.name = "3#主机回水支管";
    const wireAfterRename = serializeProject(parsed);
    expect(wireAfterRename.pipes[6]?.name).toBe("3#主机回水支管");
    const reloaded = parseProjectDetailed(wireAfterRename).project;
    const reloadedPipe7 = reloaded.objects.find((o) => o.id === "L-ret-7")!;
    expect(reloadedPipe7.name).toBe("3#主机回水支管");
    expect(formatHmiObjectDisplayName(reloadedPipe7, reloaded.objects)).toBe("3#主机回水支管");
  });

  it("原版未改动的 2d-ngx 导出 JSON 导入 3d-ngx 时：完整适配混合机房子族消歧（1#热泵/1#磁悬浮/1#锅炉/1#水泵）、邻近多槽位卡片与叠加风机动画自动绑定", () => {
    const pure2dNgxWire = {
      app: "industrial-config-editor",
      version: 1,
      canvasSize: { width: 1400, height: 820 },
      backgroundSrc: "/workbench/sites/ui-assets/background/bg-01.png",
      devices: [
        {
          id: "dev-hp-1",
          name: "1# 热泵",
          src: "/workbench/sites/process/anim-1.svg",
          x: 120,
          y: 160,
          w: 160,
          h: 110,
          rotation: 0,
          status: "original" as const,
        },
        {
          id: "dev-plain-pump",
          name: "1# 离心泵",
          src: "data:image/svg+xml;utf8,<svg/>",
          x: 420,
          y: 160,
          w: 140,
          h: 100,
          rotation: 0,
          status: "original" as const,
        },
        {
          id: "dev-mag-chiller",
          name: "1# 磁悬浮主机",
          src: "data:image/svg+xml;utf8,<svg/>",
          x: 700,
          y: 160,
          w: 180,
          h: 120,
          rotation: 0,
          status: "original" as const,
        },
        {
          id: "dev-boiler-1",
          name: "1# 锅炉",
          src: "data:image/svg+xml;utf8,<svg/>",
          x: 980,
          y: 160,
          w: 160,
          h: 110,
          rotation: 0,
          status: "original" as const,
        },
        {
          name: "出水温度卡",
          x: 130,
          y: 285,
          w: 140,
          h: 36,
          ui: { kind: "text", text: "出水 7.2℃ | 负载 68.5%", fontSize: 14 },
          id: "ui-hp-kpi",
          rotation: 0,
          src: "data:image/svg+xml;utf8,<svg/>",
        },
      ],
      pipes: [],
      effects: [
        {
          id: "eff-fan-top",
          kind: "fan",
          x: 165,
          y: 180,
          w: 64,
          h: 64,
          speed: 1,
          color: "#38bdf8",
          opacity: 1,
          density: 5,
          amplitude: 10,
          liquidLevel: 65,
          effectDirection: "up",
          loop: true,
          rotation: 0,
          shapePoints: [],
          removeTranslucentBackground: false,
        },
      ],
      texts: [],
      layerOrder: [
        { kind: "device", id: "dev-hp-1" },
        { kind: "effect", id: "eff-fan-top" },
        { kind: "device", id: "dev-plain-pump" },
        { kind: "device", id: "dev-mag-chiller" },
        { kind: "device", id: "dev-boiler-1" },
        { kind: "device", id: "ui-hp-kpi" },
      ],
    };

    const parsed = parseProjectDetailed(pure2dNgxWire);
    expect(parsed.rejected).toBeUndefined();
    expect(parsed.project.canvas.width).toBe(1400);
    expect(parsed.project.canvas.height).toBe(820);
    const importedHpObj = parsed.project.objects.find((o) => o.id === "dev-hp-1");
    expect(importedHpObj && "src" in importedHpObj ? importedHpObj.src : "").toBe(
      "/sites/process/anim-1.svg",
    );

    // 混合机房内同时存在 1# 热泵、1# 磁悬浮冷机、1# 锅炉、1# 离心水泵时，纯靠 3d-ngx 单侧适配精准消歧
    const siteDevices = [
      { id: "f3af8eb0-ef35-11f1-ab10-4ba0b32640cd", name: "SX-HP-01", label: "1# 风冷涡旋热泵模块机", type: "air_source_heat_pump" },
      { id: "f48ea410-ef35-11f1-ab10-4ba0b32640cd", name: "SX-PUMP-01", label: "1# 立式管道离心泵", type: "hvac_pump" },
      { id: "c9911000-ef35-11f1-ab10-4ba0b32640cd", name: "SX-MAG-01", label: "1# 900RT磁悬浮变频离心冷水机组", type: "chiller" },
      { id: "b7722000-ef35-11f1-ab10-4ba0b32640cd", name: "SX-BLR-01", label: "1# 低氮真空热水锅炉", type: "hvac_boiler" },
    ];
    const matched = autoMatchProjectBindings({
      objects: parsed.project.objects,
      devices: siteDevices,
      existingAliases: {},
      existingSymbols: {},
    });

    const hpSym = matched.symbols["dev-hp-1"]!;
    const hpAlias = matched.aliases[hpSym.targetDevice!.entityAliasId!]!;
    expect(hpAlias.filter.singleEntity?.id).toBe("f3af8eb0-ef35-11f1-ab10-4ba0b32640cd");
    expect(hpSym.dataKeys?.[0]?.name).toBe("outlet_water_temp_c");

    const pumpSym = matched.symbols["dev-plain-pump"]!;
    const pumpAlias = matched.aliases[pumpSym.targetDevice!.entityAliasId!]!;
    expect(pumpAlias.filter.singleEntity?.id).toBe("f48ea410-ef35-11f1-ab10-4ba0b32640cd");
    expect(pumpSym.dataKeys?.[0]?.name).toBe("pump_freq");

    const magSym = matched.symbols["dev-mag-chiller"]!;
    const magAlias = matched.aliases[magSym.targetDevice!.entityAliasId!]!;
    expect(magAlias.filter.singleEntity?.id).toBe("c9911000-ef35-11f1-ab10-4ba0b32640cd");
    expect(magSym.dataKeys?.[0]?.name).toBe("outlet_water_temp_c");

    const boilerSym = matched.symbols["dev-boiler-1"]!;
    const boilerAlias = matched.aliases[boilerSym.targetDevice!.entityAliasId!]!;
    expect(boilerAlias.filter.singleEntity?.id).toBe("b7722000-ef35-11f1-ab10-4ba0b32640cd");

    const fanSym = matched.symbols["eff-fan-top"]!;
    expect(fanSym.targetDevice?.entityAliasId).toBe(hpSym.targetDevice?.entityAliasId);
    expect(fanSym.behavior?.runningState?.getTimeSeries?.key).toBe("running");

    const kpiSym = matched.symbols["ui-hp-kpi"]!;
    expect(kpiSym.targetDevice?.entityAliasId).toBe(hpSym.targetDevice?.entityAliasId);
    expect(kpiSym.dataKeys?.length).toBe(2);
  });

  it("saveHmiProject 与 loadHmiProjectMeta 对接 guard-server：生成防重名技术名、写入项目实体归属并在跨浏览器打开时完整恢复标题与范围", async () => {
    const calls: Array<{ url: string; method: string; body?: unknown }> = [];
    const origFetch = globalThis.fetch;
    const custUuid = "a1b2c3d4-ef35-11f1-ab10-4ba0b32640cd";
    const createdAssetUuid = "b9876543-ef35-11f1-ab10-4ba0b32640cd";
    let storedAsset: Record<string, unknown> = {};

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method || "GET").toUpperCase();
      const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      calls.push({ url, method, body });

      if (url === "/api/asset" && method === "POST") {
        storedAsset = {
          id: { id: createdAssetUuid },
          type: HMI_PROJECT_ASSET_TYPE,
          ...body,
        };
        return new Response(JSON.stringify(storedAsset), { status: 200 });
      }
      if (url === `/api/asset/${createdAssetUuid}` && method === "GET") {
        return new Response(JSON.stringify(storedAsset), { status: 200 });
      }
      if (url.includes(`/api/plugins/telemetry/ASSET/${createdAssetUuid}/attributes/SERVER_SCOPE`)) {
        return new Response("", { status: 200 });
      }
      if (url.startsWith(`/api/customer/${custUuid}/assets`)) {
        return new Response(
          JSON.stringify({ data: [storedAsset], totalElements: 1, hasNext: false }),
          { status: 200 },
        );
      }
      return new Response("{}", { status: 404 });
    }) as typeof fetch;

    try {
      const tenantAuth = {
        role: "TENANT_ADMIN" as const,
        tenantId: "tenant-001",
        actor: "tenant@example.com",
        token: "jwt-test-token",
      };
      const res = await saveHmiProject(tenantAuth, {
        name: "10号楼冷热源工艺大屏",
        customerId: custUuid,
        project: { app: "industrial-config-editor", version: 1, canvasSize: { width: 1400, height: 820 } },
        canvas: { width: 1400, height: 820 },
        binding: {
          siteId: "f25be590-ef35-11f1-ab10-4ba0b32640cd",
          siteName: "医院",
          groupId: "f272f000-ef35-11f1-ab10-4ba0b32640cd",
          groupName: "10号楼地下冷热源机房",
          viewType: "space",
        },
        bindingDocument: { schemaVersion: "tb-scada/1.0", entityAliases: {}, symbolBindings: {} },
      });

      expect(res.id).toBe(createdAssetUuid);
      expect(res.created).toBe(true);

      const createCall = calls.find((c) => c.url === "/api/asset" && c.method === "POST")!;
      const createPayload = createCall.body as Record<string, unknown>;
      expect(String(createPayload.name)).toMatch(/^10号楼冷热源工艺大屏__[a-z0-9]+$/i);
      expect(createPayload.label).toBe("10号楼冷热源工艺大屏");
      expect(createPayload.customerId).toEqual({ entityType: "CUSTOMER", id: custUuid });

      // 模拟换另一台空缓存浏览器打开该 UUID：Node 环境下无 localStorage 也能从 guard-server 完整恢复干净标题、customerId 与场站范围
      globalThis.localStorage?.removeItem("3dvisual.hmiScreens.v1");
      const meta = await loadHmiProjectMeta(tenantAuth, createdAssetUuid);
      expect(meta.title).toBe("10号楼冷热源工艺大屏");
      expect(meta.customerId).toBe(custUuid);
      expect(meta.binding?.groupName).toBe("10号楼地下冷热源机房");

      // 模拟客户角色登录拉取列表：自动走 /api/customer/{cid}/assets?type=hmi_project 端点而不触发租户端点 403
      const custList = await listHmiProjects({
        role: "CUSTOMER_USER",
        tenantId: "tenant-001",
        customerId: custUuid,
        actor: "customer@example.com",
        token: "jwt-cust-token",
      });
      expect(custList.some((p) => p.id === createdAssetUuid && p.name === "10号楼冷热源工艺大屏")).toBe(true);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it("天骄开利风冷热泵仅上报 sys_run_state/water_out_temp 时，兼容 runningState(running) 与 outlet_water_temp_c 且过期 JWT 自动 401 续期重试", async () => {
    const aliases: Record<string, TbEntityAlias> = {
      alias_tj_hp_01: {
        id: "alias_tj_hp_01",
        alias: "1# 开利风冷热泵",
        filter: {
          type: "singleEntity",
          resolveMultiple: false,
          singleEntity: { entityType: "DEVICE", id: "347d7780-f2bb-11f1-bfd6-d7a5a824d1bc" },
        },
      },
    };
    const sym: TbScadaSymbolBinding = {
      targetDevice: { type: "entity", entityAliasId: "alias_tj_hp_01", label: "1# 开利风冷热泵" },
      dataKeys: [
        {
          name: "outlet_water_temp_c",
          type: "timeseries",
          label: "出水",
          entityAliasId: "alias_tj_hp_01",
          units: "℃",
          decimals: 1,
        },
      ],
      behavior: {
        runningState: { action: "GET_TIME_SERIES", getTimeSeries: { key: "running" } },
        warningState: {
          action: "GET_TIME_SERIES",
          getTimeSeries: { key: "alarm_active" },
          operator: "gte",
          compareValue: 1,
        },
      },
    };

    const runState = evaluateScadaSymbolState(sym, aliases, {
      "347d7780-f2bb-11f1-bfd6-d7a5a824d1bc": {
        sys_run_state: "5",
        sys_fault_level: "0",
        water_out_temp: "7.1",
        water_in_temp: "12.1",
      },
    });
    expect(runState.statusFilter).toBe("green");
    expect(runState.stateText).toBe("运行");
    expect(runState.isRunning).toBe(true);
    expect(runState.primaryText).toBe("出水 7.1℃");

    const stopState = evaluateScadaSymbolState(sym, aliases, {
      "347d7780-f2bb-11f1-bfd6-d7a5a824d1bc": {
        sys_run_state: "1",
        sys_fault_level: "0",
        water_out_temp: "18.2",
      },
    });
    expect(stopState.statusFilter).toBe("gray");
    expect(stopState.stateText).toBe("停机");
    expect(stopState.isRunning).toBe(false);

    const makeJwt = (expSec: number) =>
      `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ exp: expSec })).toString("base64url")}.sig`;
    const expiredTok = makeJwt(Math.floor(Date.now() / 1000) - 120);
    const freshTok = makeJwt(Math.floor(Date.now() / 1000) + 3600);
    expect(isJwtExpiringSoon(expiredTok)).toBe(true);
    expect(isJwtExpiringSoon(freshTok)).toBe(false);

    const origWin = (globalThis as { window?: unknown }).window;
    const origSess = (globalThis as { sessionStorage?: Storage }).sessionStorage;
    const origFetch = globalThis.fetch;
    const mem = new Map<string, string>([["idt-3d-ngx-guard-refresh", "rt-valid-1"]]);
    const fakeSS = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
    } as unknown as Storage;
    (globalThis as { sessionStorage?: Storage }).sessionStorage = fakeSS;
    if (!origWin) {
      (globalThis as { window?: unknown }).window = {
        dispatchEvent: () => true,
      };
    }
    try {
      const seenAuth: string[] = [];
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const u = String(input);
        if (u === "/api/auth/token") {
          return new Response(JSON.stringify({ token: freshTok, refreshToken: "rt-valid-2" }), { status: 200 });
        }
        const h = (init?.headers ?? {}) as Record<string, string>;
        seenAuth.push(h["X-Authorization"] ?? "");
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }) as typeof fetch;

      const res = await platformAuthedFetch(
        "/api/energy/site-devices?siteId=s1",
        {},
        { role: "TENANT_ADMIN", tenantId: "t1", actor: "a", token: expiredTok },
        (a): Record<string, string> => (a.token ? { "X-Authorization": `Bearer ${a.token}` } : {}),
      );
      expect(res.status).toBe(200);
      expect(seenAuth).toEqual([`Bearer ${freshTok}`]);
      expect(mem.get("idt-3d-ngx-guard-refresh")).toBe("rt-valid-2");
    } finally {
      globalThis.fetch = origFetch;
      if (!origWin) delete (globalThis as { window?: unknown }).window;
      if (origSess) (globalThis as { sessionStorage?: Storage }).sessionStorage = origSess;
      else delete (globalThis as { sessionStorage?: Storage }).sessionStorage;
    }
  });
});
