import { describe, expect, it } from "vitest";
import type { Device, TelemetryRecord } from "@idt/shared-types";
import {
  isKnownWidgetType,
  parseFaultDiagnostic,
  parseKpiMatrix,
  parseSceneWidget,
  widgetScopeKey,
  widgetScopeIsBound,
  type SceneWidget,
} from "@idt/data-adapter";
import { readFaultDiagnostic, readKpiMatrix, readRatioRingGroups } from "./widget-values";

/**
 * `kpi-matrix` / `fault-diagnostic` / `scope.devices` 的回归测试（2026-12-04）。
 *
 * <p>这三样是「把 3d-api 四张暖通专用卡迁到 3d-ngx」时新加的。
 * 它们最容易静默出错的三个点，各有一组用例：
 *
 * <ol>
 *   <li>**白名单解析**：`parseSceneWidget` 会丢弃未显式接的字段。
 *       漏接 = 配置写对了、存回平台再读回来就没了，且不报错。</li>
 *   <li>**聚合口径**：温度/压力是「求平均」，功率是「求和」。
 *       默认值取错，九台机组的平均水温会变成总和的九倍。</li>
 *   <li>**缺数据不能说成 0**：一台都没上报时，卡片必须显示「—」，
 *       而不是画一个 0% 的环或「0 台运行」。</li>
 * </ol>
 */

const DEVICE_A = "dev-a";
const DEVICE_B = "dev-b";

function telemetry(rows: Record<string, number | string>): Record<string, TelemetryRecord> {
  const out: Record<string, TelemetryRecord> = {};
  for (const [key, value] of Object.entries(rows)) {
    out[key] = { deviceId: key.split(":")[0]!, key: key.split(":")[1]!, value, timestamp: Date.now(), source: "guard" };
  }
  return out;
}

function widgetOf(raw: Record<string, unknown>): SceneWidget {
  return parseSceneWidget({ id: "w1", ...raw })!;
}

describe("scope.devices", () => {
  it("解析非空设备白名单，去重", () => {
    const scope = parseSceneWidget({
      id: "w",
      type: "kpi-matrix",
      scope: { kind: "devices", deviceIds: ["a", "b", "a", ""] },
    })!.scope;
    expect(scope).toEqual({ kind: "devices", deviceIds: ["a", "b"] });
  });

  it("空数组不算合法范围（否则卡片永远 resolved=false 却看着已绑定）", () => {
    const widget = parseSceneWidget({
      id: "w",
      type: "kpi-matrix",
      scope: { kind: "devices", deviceIds: [] },
    })!;
    expect(widget.scope).toBeUndefined();
    expect(widgetScopeIsBound(widget.scope)).toBe(false);
  });

  it("scopeKey 与设备顺序无关（缓存要能命中）", () => {
    const a = widgetScopeKey({ kind: "devices", deviceIds: ["x", "y"] });
    const b = widgetScopeKey({ kind: "devices", deviceIds: ["y", "x"] });
    expect(a).toBe(b);
    expect(a).toBe("devices:x,y");
  });
});

describe("parseKpiMatrix", () => {
  it("解析格子、badge 与脚注", () => {
    const matrix = parseKpiMatrix({
      cells: [
        { label: "温差", key: "water_delta_t_c", aggregate: "avg", unit: "°C", precision: 2, warnAbove: 8 },
        { label: "进出水", pair: ["water_in_temp", "water_out_temp"], aggregate: "avg", unit: "°C" },
        { label: "预热", text: "禁止断主电" },
      ],
      badge: { text: "ΔT 2.8~8°C", watchKey: "water_delta_t_c", warnAbove: 8 },
      footnote: "手册 §6.1",
    });
    expect(matrix?.cells).toHaveLength(3);
    expect(matrix?.cells[1]?.pair).toEqual(["water_in_temp", "water_out_temp"]);
    expect(matrix?.badge?.watchKey).toBe("water_delta_t_c");
    expect(matrix?.footnote).toBe("手册 §6.1");
  });

  it("丢弃没有内容可显示的格子", () => {
    const matrix = parseKpiMatrix({ cells: [{ label: "空" }, { label: "有", key: "k" }] });
    expect(matrix?.cells).toHaveLength(1);
    expect(matrix?.cells[0]?.label).toBe("有");
  });

  it("pair 必须是恰好两项，半残的当没写", () => {
    const matrix = parseKpiMatrix({
      cells: [{ label: "x", pair: ["only-one"] }, { label: "y", pair: ["a", ""] }],
    });
    expect(matrix).toBeUndefined(); // 两格都无效
  });

  it("解析时挂到 widget 上（白名单不能漏）", () => {
    const widget = widgetOf({
      type: "kpi-matrix",
      scope: { kind: "devices", deviceIds: ["a"] },
      kpi: { cells: [{ label: "x", key: "k" }] },
    });
    expect(widget.kpi?.cells).toHaveLength(1);
  });
});

describe("readKpiMatrix", () => {
  const baseWidget = widgetOf({
    type: "kpi-matrix",
    scope: { kind: "devices", deviceIds: [DEVICE_A, DEVICE_B] },
    kpi: {
      cells: [
        { label: "平均负荷率", key: "load_rate", aggregate: "avg", unit: "%", precision: 1 },
        { label: "总功率", key: "power_total", aggregate: "sum", unit: "kW", precision: 1 },
        { label: "最低裕度", key: "antifreeze_margin_c", aggregate: "min", unit: "K", precision: 1, warnBelow: 4 },
        { label: "进出水", pair: ["water_in_temp", "water_out_temp"], aggregate: "avg", unit: "°C", precision: 1 },
      ],
    },
  });

  it("按格子的 aggregate 聚合（平均 / 求和 / 最小）", () => {
    const latest = telemetry({
      [`${DEVICE_A}:load_rate`]: 40,
      [`${DEVICE_B}:load_rate`]: 60,
      [`${DEVICE_A}:power_total`]: 100,
      [`${DEVICE_B}:power_total`]: 50,
      [`${DEVICE_A}:antifreeze_margin_c`]: 6,
      [`${DEVICE_B}:antifreeze_margin_c`]: 3,
      [`${DEVICE_A}:water_in_temp`]: 12,
      [`${DEVICE_B}:water_in_temp`]: 14,
      [`${DEVICE_A}:water_out_temp`]: 7,
      [`${DEVICE_B}:water_out_temp`]: 9,
    });
    const reading = readKpiMatrix(baseWidget, latest, {});
    expect(reading).not.toBeNull();
    expect(reading!.cells[0]!.text).toBe("50"); // avg(40,60)
    expect(reading!.cells[1]!.text).toBe("150"); // sum(100,50)
    expect(reading!.cells[2]!.numeric).toBe(3); // min(6,3)
    expect(reading!.cells[2]!.warn).toBe(true); // 3 < 4 → 染红
    expect(reading!.cells[3]!.text).toContain("/"); // 13 / 8
  });

  it("缺数据的设备跳过，不补 0 把平均值拉低", () => {
    const latest = telemetry({
      [`${DEVICE_A}:load_rate`]: 80,
      // DEVICE_B 没有任何读数
    });
    const reading = readKpiMatrix(baseWidget, latest, {});
    expect(reading!.cells[0]!.numeric).toBe(80); // 而不是 40
  });

  it("全部缺失时 allMissing=true，显示「—」而不是 0", () => {
    const reading = readKpiMatrix(baseWidget, telemetry({}), {});
    expect(reading!.allMissing).toBe(true);
    expect(reading!.cells[0]!.text).toBe("—");
    expect(reading!.cells[0]!.numeric).toBeUndefined();
  });

  it("badge derive=mode 报运行模式与台数", () => {
    const widget = widgetOf({
      type: "kpi-matrix",
      scope: { kind: "devices", deviceIds: [DEVICE_A, DEVICE_B] },
      kpi: { cells: [{ label: "x", key: "load_rate" }], badge: { derive: "mode" } },
    });
    const latest = telemetry({
      [`${DEVICE_A}:sys_mode`]: 0,
      [`${DEVICE_A}:sys_run_state`]: 5,
      [`${DEVICE_B}:sys_run_state`]: 1,
      [`${DEVICE_A}:sys_setpoint`]: 7,
    });
    const reading = readKpiMatrix(widget, latest, {});
    expect(reading!.badge!.text).toContain("制冷");
    expect(reading!.badge!.text).toContain("1/2台运行");
    expect(reading!.badge!.text).toContain("7°C");
  });

  it("scope 解析出来的设备优先于空 scopeDeviceIds", () => {
    /* widget.scope.deviceIds 是权威来源；scopeDeviceIds 只是解析结果缓存 */
    const reading = readKpiMatrix(baseWidget, telemetry({ [`${DEVICE_A}:load_rate`]: 55 }), {
      "devices:dev-a,dev-b": [DEVICE_A, DEVICE_B],
    });
    expect(reading!.cells[0]!.numeric).toBe(55);
  });
});

describe("parseFaultDiagnostic / readFaultDiagnostic", () => {
  const catalog = {
    E01: { title: "高压保护", analysis: "冷凝器散热不足", solution: "清洗翅片", modbusResetReg: "40057" },
    E02: { title: "低压保护", analysis: "冷媒不足", solution: "查漏补氟" },
  };

  it("字典键统一大写（网关上报大小写不固定）", () => {
    const fault = parseFaultDiagnostic({ catalog: { e01: { title: "x" } } });
    expect(Object.keys(fault!.catalog!)).toEqual(["E01"]);
  });

  it("命中字典的故障展开机理与处置", () => {
    const widget = widgetOf({
      type: "fault-diagnostic",
      scope: { kind: "devices", deviceIds: [DEVICE_A] },
      fault: { catalog, maxItems: 3 },
    });
    const devices: Device[] = [{ id: DEVICE_A, name: "模块机 1#", label: "模块机 1#" } as unknown as Device];
    const reading = readFaultDiagnostic(widget, telemetry({ [`${DEVICE_A}:alarm_code`]: "E01" }), devices, {});
    expect(reading.rows).toHaveLength(1);
    expect(reading.rows[0]!.code).toBe("E01");
    expect(reading.rows[0]!.deviceName).toBe("模块机 1#");
    expect(reading.rows[0]!.analysis).toContain("散热");
    expect(reading.rows[0]!.resetReg).toBe("40057");
  });

  it("「无故障」的几种上报写法不算故障码", () => {
    const widget = widgetOf({
      type: "fault-diagnostic",
      scope: { kind: "devices", deviceIds: [DEVICE_A] },
      fault: { catalog },
    });
    for (const code of ["0", "NONE", "OK", "no_alarm", ""]) {
      const reading = readFaultDiagnostic(widget, telemetry({ [`${DEVICE_A}:alarm_code`]: code }), [], {});
      expect(reading.rows).toHaveLength(0);
      expect(reading.total).toBe(0);
    }
  });

  it("字典里没有的码计入 total 但不展开（不静默丢掉真故障）", () => {
    const widget = widgetOf({
      type: "fault-diagnostic",
      scope: { kind: "devices", deviceIds: [DEVICE_A] },
      fault: { catalog },
    });
    const reading = readFaultDiagnostic(widget, telemetry({ [`${DEVICE_A}:alarm_code`]: "E99" }), [], {});
    expect(reading.total).toBe(1);
    expect(reading.rows).toHaveLength(0);
  });

  it("没有字典时提示去配，而不是说「无故障」", () => {
    const widget = widgetOf({
      type: "fault-diagnostic",
      scope: { kind: "devices", deviceIds: [DEVICE_A] },
      fault: { maxItems: 3 },
    });
    const reading = readFaultDiagnostic(widget, telemetry({}), [], {});
    expect(reading.emptyText).toContain("未配置");
    expect(reading.catalogSize).toBe(0);
  });
});

describe("gauge-ring 的 aggregate 槽", () => {
  it("按范围聚合取值，而不是掉进「运行台数」兜底", () => {
    const widget = widgetOf({
      type: "gauge-ring",
      scope: { kind: "devices", deviceIds: [DEVICE_A, DEVICE_B] },
      slots: [
        { key: "value", telemetryKey: "load_rate", aggregate: "avg", unit: "%" },
        { key: "max", constant: 100, unit: "%" },
      ],
    });
    const latest = telemetry({
      [`${DEVICE_A}:load_rate`]: 40,
      [`${DEVICE_B}:load_rate`]: 60,
    });
    const rings = readRatioRingGroups(widget, [], latest, null, undefined);
    expect(rings[0]!.usedValue).toBe(50);
    expect(rings[0]!.totalValue).toBe(100);
    expect(rings[0]!.ratio).toBeCloseTo(0.5);
  });

  it("一台都没上报时不画 0% 环，判为未解析", () => {
    const widget = widgetOf({
      type: "gauge-ring",
      scope: { kind: "devices", deviceIds: [DEVICE_A] },
      slots: [
        { key: "value", telemetryKey: "load_rate", aggregate: "avg" },
        { key: "max", constant: 100 },
      ],
    });
    const rings = readRatioRingGroups(widget, [], telemetry({}), null, undefined);
    expect(rings[0]!.resolved).toBe(false);
    expect(rings[0]!.ratio).toBeUndefined();
  });
});

describe("部件类型注册", () => {
  it("两个新类型都在注册表里（否则「添加部件」面板看不到）", () => {
    expect(isKnownWidgetType("kpi-matrix")).toBe(true);
    expect(isKnownWidgetType("fault-diagnostic")).toBe(true);
  });
});
