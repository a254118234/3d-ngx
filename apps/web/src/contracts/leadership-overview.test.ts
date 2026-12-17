import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { autoBindHmiSchemaToDevices } from "../services/scene/hmi-schema-binder";
import type { Device, ParsedHmiScene } from "@idt/shared-types";

const engine = fs.readFileSync(path.resolve(__dirname, "../../public/twin-visual-v3.html"), "utf8");
const source = engine.slice(engine.indexOf("function leadershipScope("), engine.indexOf("function renderGlassColumns("));
const now = Date.parse("2026-12-15T00:05:00+08:00");
const scope = { id: "unit", type: "asset", label: "天骄科技园", tj: true };
const summary = {
  scope: { id: "unit", type: "asset", includeDescendants: true },
  asOfTs: now,
  counts: { complete: true, total: 9, reporting: 8, stale: 2 },
  alarms: { activeTotal: 3, critical: 1, major: 1, available: true },
};
const management = {
  source: "FIELD", scopeId: "unit", meter: { complete: true, comparable: true, ts: now },
  comfort: { zones: 5, outsideTarget: 0, complete: true, ts: now },
  settlement: { period: "2026-12", scopeId: "unit", savedYuan: -15, status: "SIGNED", receiptId: "R01" },
};
const series = { elec_today_kwh: [{ ts: now, value: "0" }], elec_yesterday_same_kwh: [{ ts: now, value: 10 }] };
const api = vm.runInNewContext(source + "\n({leadershipCards, leadershipScope})", {
  escapeHtml: String, state: { dashboardId: "campus" }, resolveActiveSiteScopeId: () => "campus",
  SX5H_BOTTOM_BUILDING_TABS: [{ subAssetId: "building" }],
  resolveEffectiveHospitalQueryScope: () => ({ scopeKey: "b", scopeId: "floor", fallbackScopeId: "floor" }),
});

describe("领导首页", () => {
  it("开发数据不能冒充室温、真实耗电或节省款", () => {
    const view = api.leadershipCards(scope, { ...summary, verifiedYuanTotal: 9000 }, series, now);
    const html = JSON.stringify(view);
    expect(html).toContain("9 台已建档");
    expect(html).toContain("电表待接入");
    expect(html).toContain("待核验");
    expect(html).toContain("3 条未解除");
    expect(html).toContain("2 条严重或重要");
    expect(html).toContain("6 / 9 台设备有近期数据");
    expect(html).not.toMatch(/9000|SCOP|kWh|RPC|室温达标|0 度/);
  });
  it("只用同一范围、同一天的完整电量，保留真实零值、负节省和跨日缺数", () => {
    const view = api.leadershipCards(scope, { ...summary, management }, series, now);
    expect(view.left[0].value).toBe("室温达标");
    expect(view.left[1].value).toBe("0 度");
    expect(view.left[1].hint).toContain("少用 10 度");
    expect(view.right[1].title).toContain("多支出");
    const old = { elec_today_kwh: [{ ts: now - 360000, value: 50 }] };
    expect(api.leadershipCards(scope, { ...summary, management }, old, now).left[1].value).toBe("读数待更新");
    const wrong = { ...management, settlement: { ...management.settlement, scopeId: "other" } };
    expect(api.leadershipCards(scope, { ...summary, management: wrong }, series, now).right[1].value).toBe("待核验");
  });
  it("拒绝父级数据和超时快照，查不到告警时不能报零", () => {
    for (const s of [{ ...summary, scope: { ...summary.scope, id: "campus" } },
      { ...summary, asOfTs: now - 130000 }, { ...summary, alarms: { available: false, activeTotal: 0 } },
      { ...summary, alarms: { activeTotal: 0 } }]) {
      expect(api.leadershipCards(scope, s, series, now).right[0].value).toBe("待核对");
    }
    expect(api.leadershipCards(scope, { ...summary, alarms: { available: true, activeTotal: 0 } }, series, now).right[0].value).toBe("0 条未解除");
    expect(api.leadershipScope({}).id).toBe("");
    const cfg = (plantAssetId: string) => ({ scope: { regionLabel: "10号楼地下机房", plantAssetId } });
    expect(api.leadershipScope(cfg("")).id).toBe("");
    expect(api.leadershipScope(cfg("campus")).id).toBe("");
    expect(api.leadershipScope(cfg("building")).id).toBe("");
    expect(api.leadershipScope(cfg("plant")).id).toBe("plant");
    const b1 = vm.runInNewContext(source + "\nleadershipScope", {
      state: { dashboardId: "7b24b900-ef37-11f1-ab10-4ba0b32640cd" },
      resolveActiveSiteScopeId: () => "campus", SX5H_BOTTOM_BUILDING_TABS: [],
    });
    expect(b1({ scope: { siteId: "campus" } })).toMatchObject({
      type: "asset", id: "f272f000-ef35-11f1-ab10-4ba0b32640cd",
    });
    expect(b1(cfg("f25be590-ef35-11f1-ab10-4ba0b32640cd")).id).toBe("");
    expect(b1(cfg("other-plant")).id).toBe("other-plant");
  });
  it("三维不循环借用缺失的机组，不将泵柜和支路阀门挂到开利模块机", () => {
    const hmi = { devices: ["1", "2", "3", "水泵", "PLC控制柜"].map(node => ({ node, name: node, actions: [] })),
      valves: [{ node: "XV-101" }], instruments: [], pipes: [] } as unknown as ParsedHmiScene;
    const devices = [3, 1].map(n => ({ id: "hp-" + n, type: "热泵", name: n + "# 开利热泵" })) as Device[];
    const bindings = autoBindHmiSchemaToDevices({ hmi, devices });
    expect(bindings.map(b => b.deviceId)).toEqual(["hp-1", "hp-3"]);
    expect(JSON.stringify(bindings)).not.toMatch(/load_rate|power_total|valve_open/);
    expect(JSON.stringify(bindings)).toContain("compressors_running");
  });
  it("没有主机或水泵时，暖通与水力站节点不借用总进线电表", () => {
    const hmi = { devices: ["Bldg_HVAC_机房", "Bldg_HYD_水力站", "Bldg_NW_总进线"].map(node => ({ node, name: node, actions: [] })),
      valves: [], instruments: [], pipes: [] } as unknown as ParsedHmiScene;
    const devices = [{ id: "meter-1", type: "电表", name: "进线电表" }] as Device[];
    const bindings = autoBindHmiSchemaToDevices({ hmi, devices });
    expect(bindings.map(b => b.sceneEntityId)).toEqual(["Bldg_NW_总进线"]);
    expect(bindings[0]?.telemetryMappings?.[0]?.field).toBe("总进线功率");
  });
});

describe("单机特写状态", () => {
  const start = engine.indexOf("    function resolveDeviceVisualState(");
  const body = engine.slice(start, engine.indexOf("\n    }", start) + 6);
  const status = (alarms: unknown[], telemetry = {}) =>
    vm.runInNewContext(body + '\nresolveDeviceVisualState("unit", telemetry)', {
      state: { telemetryReady: true, alarms }, telemetry,
    });
  const offline = { originator: { id: "unit" }, type: "设备离线", status: "ACTIVE_UNACK", severity: "MAJOR" };
  it("离线告警与旧读数不能把机组标成故障或运行", () => {
    for (const telemetry of [{}, { runtime_status: "running" }]) {
      expect(status([offline], telemetry)).toMatchObject({ statusKey: "unconnected", isFault: false, isRun: false });
    }
  });
  it("离线时保留本机故障，忽略其他机组或已解除告警", () => {
    const fault = { originatorId: "unit", type: "高压保护", cleared: false, severity: "CRITICAL" };
    expect(status([offline, fault])).toMatchObject({ statusKey: "fault", faultCode: "高压保护" });
    expect(status([offline, { ...fault, originatorId: "other" }, { ...fault, cleared: true }]).isFault).toBe(false);
  });
});

it("负荷和运行状态必须与设备一致，停机或缺测时不展示群控模型的估算值", () => {
  const start = engine.indexOf("    function matchesMeasuredSequence3d(");
  const check = vm.runInNewContext(engine.slice(start, engine.indexOf("\n    }", start) + 6) + "\nmatchesMeasuredSequence3d");
  const unit = { currentlyRunning: true, currentPlrPct: 68, currentCop: 3.61, runHours: 2049 };
  const kv = { load_rate: 68, cop_realtime: 3.61, run_hours_total: 2049 };
  expect(check(unit, kv, { isRun: true })).toBe(true);
  expect(check(unit, kv, { isRun: false })).toBe(false);
  expect(check(unit, { ...kv, load_rate: 0 }, { isRun: true })).toBe(false);
  expect(check(unit, { ...kv, run_hours_total: undefined }, { isRun: true })).toBe(false);
});
