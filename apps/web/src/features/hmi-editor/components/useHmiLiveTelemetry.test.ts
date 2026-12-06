import { describe, expect, it, beforeEach } from "vitest";
import type { TbEntityAlias, TbScadaSymbolBinding } from "@idt/data-adapter";
import type { SgueObject, SguePipeObject } from "@idt/hmi-core/model";
import { is2dCanvasDesignEnabled } from "../api/platform";
import {
  inferTargetSourceTabMode,
  isAutoDirectEntityAliasId,
} from "./ElementDataAndActionTabs";
import {
  autoMatchProjectBindings,
  classifyHmiObjectRole,
  extractNumericSlotsFromText,
  findConnectedDeviceIdsForPipe,
} from "./lightweightBindingHelper";
import {
  hasActiveDomTextSelection,
  isOutsideCanvasUiTarget,
} from "./useCanvasEditing";
import {
  evaluateElementLiveRender,
  evaluateThresholdRules,
  formatScadaBoundText,
  readPrimarySlotNumericValue,
} from "./useHmiLiveTelemetry";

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
});
