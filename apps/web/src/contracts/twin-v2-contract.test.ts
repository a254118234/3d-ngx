import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  TWIN_BINDING_SCHEMA_V2,
  TWIN_SCENE_BINDING_API_VERSION,
  type TwinBindingDocumentV2,
} from "@idt/shared-types";
import {
  canDeleteSemanticAlias,
  classifySysRunState,
  evaluateMetricReading,
  evaluateSwitchReceiptState,
  findLeakedInstanceUuids,
  hydronicRelationTypeSchema,
  metricsDictionarySchema,
  resolveSemanticAlias,
  siteControlAuthorityModeSchema,
  stripTemplateInstanceUuids,
  twinBindingDocumentV2Schema,
  viewProfileConfigSchema,
} from "@idt/scene-schema";

const dictPath = path.resolve(__dirname, "../../public/dictionaries/metrics.dictionary.json");
const rawDict = JSON.parse(fs.readFileSync(dictPath, "utf8"));

describe("WP0 · 五院双场景大屏 v2 契约、分级新鲜度字典与模板剥离规则", () => {
  it("metrics.dictionary.json 通过严格 Schema 校验并具备三级差异化新鲜度阈值（90s / 600s / 3600s）与暖通 EMC 标准指标", () => {
    const parsed = metricsDictionarySchema.parse(rawDict);
    expect(parsed.entries.length).toBeGreaterThanOrEqual(20);
    expect(TWIN_SCENE_BINDING_API_VERSION).toBe("2.0.0");
    expect(hydronicRelationTypeSchema.options).toEqual([
      "Contains",
      "ChilledLoop",
      "CondenserLoop",
      "Actuates",
      "PoweredBy",
    ]);
    expect(siteControlAuthorityModeSchema.options).toEqual([
      "MONITOR_ONLY",
      "SHADOW",
      "ADVISORY",
      "AUTO",
    ]);

    const byCode = new Map(parsed.entries.map((e) => [e.code, e]));
    expect(byCode.get("energy.elec.kwh")?.staleThresholdSec).toBe(3600);
    expect(byCode.get("power.demand.window_kw")?.staleThresholdSec).toBe(3600);
    expect(byCode.get("env.outdoor.temp_c")?.staleThresholdSec).toBe(600);
    expect(byCode.get("hvac.chiller.outlet_temp_c")?.staleThresholdSec).toBe(90);
    expect(byCode.get("hvac.unit.cop_realtime")?.computableInSx5h).toBe("unmetered");
    expect(byCode.get("hvac.pipe.dp_kpa")?.staleThresholdSec).toBe(90);
    expect(byCode.get("hvac.valve.open_pct")?.staleThresholdSec).toBe(90);
    expect(byCode.get("energy.group.kwh")?.computableInSx5h).toBe("unmetered");
  });

  it("分级新鲜度判定：整点总电表 25 分钟前上报仍为 FRESH，而冷机出水温度超 90 秒即判 STALE，未装表/未接入绝不显示 0", () => {
    const parsed = metricsDictionarySchema.parse(rawDict);
    const byCode = new Map(parsed.entries.map((e) => [e.code, e]));
    const now = 1_765_000_000_000;

    // 1) 总电表 25 分钟前（1500s < 3600s）上报：不应误报陈旧！
    const meterEval = evaluateMetricReading(
      byCode.get("energy.elec.kwh")!,
      { value: 12840.5, ts: now - 1500 * 1000, hasMeter: true },
      now,
      1,
    );
    expect(meterEval.state).toBe("FRESH");
    expect(meterEval.numericValue).toBe(12840.5);

    // 2) 冷机供水温度 150 秒前（150s > 90s）断报：立即标陈旧，且不返回 0！
    const chillerStale = evaluateMetricReading(
      byCode.get("hvac.chiller.outlet_temp_c")!,
      { value: 7.2, ts: now - 150 * 1000 },
      now,
      1,
    );
    expect(chillerStale.state).toBe("STALE");
    expect(chillerStale.numericValue).toBeNull();
    expect(chillerStale.displayText).toContain("陈旧（更新于");

    // 3) 机房分组未装表（D1）：显式标「未装表」
    const unmeteredEval = evaluateMetricReading(
      byCode.get("energy.group.kwh")!,
      { value: null, ts: null, hasMeter: false },
      now,
    );
    expect(unmeteredEval.state).toBe("UNMETERED");
    expect(unmeteredEval.displayText).toBe("未装表");

    // 4) 机房设备网关未通（零遥测）：显式标「未接入」
    const unconnectedEval = evaluateMetricReading(
      byCode.get("hvac.pump.freq_hz")!,
      { value: null, ts: null },
      now,
    );
    expect(unconnectedEval.state).toBe("UNCONNECTED");
    expect(unconnectedEval.displayText).toBe("未接入");
  });

  it("模板剥离器：严禁残留实例 UUID，完整保留语义化 aliasKey 与动作槽位", () => {
    const instanceDoc: TwinBindingDocumentV2 = {
      schemaVersion: TWIN_BINDING_SCHEMA_V2,
      aliases: {
        campus_main_meter: {
          aliasKey: "campus_main_meter",
          label: "1号开闭所总表",
          expectedCardinality: "single",
          filter: {
            kind: "singleEntity",
            entityType: "DEVICE",
            entityId: "ea4dfa00-ef35-11f1-ab10-4ba0b32640cd",
          },
        },
      },
      bindings: [
        {
          targetId: "900冷吨",
          targetKind: "meshNode",
          aliasKey: "campus_main_meter",
          dataKeys: ["active_power_kw", "sys_run_state"],
          action: {
            kind: "controlled_switch",
            aliasKey: "campus_main_meter",
            allowedOperations: ["START", "STOP"],
            requireConfirm: true,
            transitionWindowSec: 60,
          },
          jumpTarget: {
            screenKind: "2d",
            targetScreenId: "7b24b900-ef37-11f1-ab10-4ba0b32640cd",
            targetRole: "basement_plant_hmi",
            label: "工艺组态",
          },
        },
      ],
    };

    const validated = twinBindingDocumentV2Schema.parse(instanceDoc);
    expect(validated.bindings).toHaveLength(1);

    // 引用反查与删除保护
    const delCheck = canDeleteSemanticAlias(validated, "campus_main_meter");
    expect(delCheck.allowed).toBe(false);
    expect(delCheck.referencedBy).toContain("900冷吨");

    // 剥离实例 UUID 后断言零残留且保留语义槽位
    const stripped = stripTemplateInstanceUuids(validated);
    expect(findLeakedInstanceUuids(stripped)).toEqual([]);
    expect(stripped.aliases.campus_main_meter?.aliasKey).toBe("campus_main_meter");
    expect(stripped.bindings[0]?.aliasKey).toBe("campus_main_meter");
    expect(stripped.bindings[0]?.jumpTarget?.targetRole).toBe("basement_plant_hmi");
  });

  it("别名 0/1/多 三态解析器与领导/值班 ViewProfile 强约束校验", () => {
    const candidates = [
      { id: "d-1", entityType: "DEVICE" as const, name: "模块机1#", roleKey: "heat_pump_units" },
      { id: "d-2", entityType: "DEVICE" as const, name: "模块机2#", roleKey: "heat_pump_units" },
    ];
    const conflictRes = resolveSemanticAlias(
      {
        aliasKey: "chiller_single",
        label: "一号主机",
        expectedCardinality: "single",
        filter: { kind: "deviceType", entityType: "DEVICE", roleKey: "heat_pump_units" },
      },
      candidates,
    );
    expect(conflictRes.state).toBe("MANY");
    expect(conflictRes.ok).toBe(false);

    // 领导视图若误开控制条或非只读，Schema 必须直接拦截
    const invalidLeader = viewProfileConfigSchema.safeParse({
      id: "leader",
      label: "领导视图",
      readonly: false,
      refreshIntervalSec: 60,
      kpiMetricCodes: ["energy.elec.kwh"],
      showDeviceList: false,
      showControlBar: true,
      maxDrillLevel: "group_topn",
    });
    expect(invalidLeader.success).toBe(false);
  });

  it("sys_run_state 枚举（停机=1，运行=3）与受控启停四态物理过渡回执判据", () => {
    expect(classifySysRunState(1)).toBe("STOPPED");
    expect(classifySysRunState(0)).toBe("STOPPED");
    expect(classifySysRunState(2)).toBe("TRANSITIONING");
    expect(classifySysRunState(3)).toBe("RUNNING");
    expect(classifySysRunState(5)).toBe("FAULT");

    const t0 = 1_765_000_000_000;
    // 开机后第 12 秒，仍处于停机/预开阀态（< 60s 窗口）→ 必须判 transitioning 而非 unchanged！
    const r12s = evaluateSwitchReceiptState({
      commandId: "cmd-1",
      deviceId: "dev-1",
      targetState: "START",
      issuedAtMs: t0,
      nowMs: t0 + 12_000,
      transitionWindowSec: 60,
      latestRunStateRaw: 1,
      latestRunStateTs: t0 + 10_000,
    });
    expect(r12s.state).toBe("transitioning");

    // 第 38 秒收到 sys_run_state=3 → 判 confirmed
    const r38s = evaluateSwitchReceiptState({
      commandId: "cmd-1",
      deviceId: "dev-1",
      targetState: "START",
      issuedAtMs: t0,
      nowMs: t0 + 38_000,
      transitionWindowSec: 60,
      latestRunStateRaw: 3,
      latestRunStateTs: t0 + 36_000,
    });
    expect(r38s.state).toBe("confirmed");

    // 超过 65 秒仍停在 1 → 判 timeout_unchanged
    const r65s = evaluateSwitchReceiptState({
      commandId: "cmd-1",
      deviceId: "dev-1",
      targetState: "START",
      issuedAtMs: t0,
      nowMs: t0 + 65_000,
      transitionWindowSec: 60,
      latestRunStateRaw: 1,
      latestRunStateTs: t0 + 62_000,
    });
    expect(r65s.state).toBe("timeout_unchanged");
  });
});
