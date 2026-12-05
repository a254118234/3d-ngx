import { describe, expect, it, beforeEach } from "vitest";
import type { TbEntityAlias, TbScadaSymbolBinding } from "@idt/data-adapter";
import { is2dCanvasDesignEnabled } from "../api/platform";
import {
  evaluateElementLiveRender,
  evaluateThresholdRules,
  formatScadaBoundText,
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
    // sys_run_state === 0 应识别为停机态，用于自动停止管线流动与空闲动画
    expect(rendered?.isRunning).toBe(false);
  });
});
