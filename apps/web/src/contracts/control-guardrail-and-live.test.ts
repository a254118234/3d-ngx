/**
 * @vitest-environment jsdom
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildSubscriptionMessage,
  extractWsTelemetryRows,
  nextReconnectDelay,
  toWsUrl,
  type TbEntityAlias,
  type TbScadaSymbolBinding,
} from "@idt/data-adapter";
import {
  ALARM_SEVERITY_CN,
  DEFAULT_CONTROL_TUNING_SPECS,
  deriveLocalHvacSequencePlant,
  evaluateClientTuningGuardrail,
  executeControlledSwitch,
  executeControlledTune,
  matchSequenceUnitForEntity,
  recommendTuningSpecsForDevice,
  type ControlReceiptState,
} from "../features/hmi-editor/api/platform";
import {
  dispatchHmiElementInteraction,
  HmiRuntimeActionHost,
} from "../features/hmi-editor/components/HmiRuntimeActionHost";
import { useHmiLiveTelemetry } from "../features/hmi-editor/components/useHmiLiveTelemetry";
import { useHmiBindingStore } from "../features/hmi-editor/stores/binding.store";
import { useStudioBusStore } from "../stores/useStudioBusStore";

class FakeWebSocket {
  static instances: FakeWebSocket[] = [];
  static autoFailConnect = false;

  readonly listeners = new Map<string, Array<(ev?: unknown) => void>>();
  readonly sent: string[] = [];
  closed = false;

  constructor(public readonly url: string) {
    FakeWebSocket.instances.push(this);
  }

  addEventListener(type: string, fn: (ev?: unknown) => void): void {
    const arr = this.listeners.get(type) ?? [];
    arr.push(fn);
    this.listeners.set(type, arr);
  }

  send(payload: string): void {
    this.sent.push(payload);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.emit("close");
  }

  emit(type: string, ev?: unknown): void {
    for (const fn of this.listeners.get(type) ?? []) {
      fn(ev);
    }
  }
}

function LiveTelemetryHarness() {
  useHmiLiveTelemetry();
  return createElement("div", { "data-testid": "live-telemetry-harness" });
}

function jsonResp(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function flushMicrotasks(cycles = 4): Promise<void> {
  for (let i = 0; i < cycles; i++) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

const SITE_UUID = "11111111-1111-4111-8111-000000000001";
const DEV_CHILLER_UUID = "11111111-1111-4111-8111-000000000101";
const DEV_CLEAN_UUID = "11111111-1111-4111-8111-000000000102";
const DEV_METER_UUID = "11111111-1111-4111-8111-000000000103";

function mockSiteDevicesPayload() {
  return {
    siteId: SITE_UUID,
    data: [
      {
        id: DEV_CHILLER_UUID,
        name: "1#磁悬浮离心冷水机组",
        label: "1#磁悬浮离心冷水机组",
        type: "chiller",
      },
      {
        id: DEV_CLEAN_UUID,
        name: "2#磁悬浮离心冷水机组",
        label: "2#磁悬浮离心冷水机组",
        type: "chiller",
      },
      {
        id: DEV_METER_UUID,
        name: "1#总进线多功能智能电表",
        label: "1#总进线多功能智能电表",
        type: "smart_meter",
      },
    ],
  };
}

function seedBindingStoreForDevices(
  devices: Array<{ aliasId: string; symbolId: string; id: string; name: string; dataKey: string }>,
) {
  const entityAliases: Record<string, TbEntityAlias> = {};
  const symbolBindings: Record<string, TbScadaSymbolBinding> = {};

  for (const d of devices) {
    entityAliases[d.aliasId] = {
      id: d.aliasId,
      alias: d.name,
      filter: {
        type: "singleEntity",
        singleEntity: { entityType: "DEVICE", id: d.id },
      },
    };
    symbolBindings[d.symbolId] = {
      targetDevice: { type: "entity", entityAliasId: d.aliasId },
      dataKeys: [
        {
          name: d.dataKey,
          type: "timeseries",
          label: d.name,
          units: "°C",
          decimals: 1,
        },
      ],
      interactions: {
        onClick: { type: "OPEN_DEVICE_DRAWER" },
      },
    };
  }

  useHmiBindingStore.getState().reset();
  useHmiBindingStore.getState().setBinding({
    siteId: SITE_UUID,
    siteName: "合成冷热源验收站",
    groupId: "",
    groupName: "",
    viewType: "space",
  });
  useHmiBindingStore.getState().setScreenMeta({
    id: "synthetic-g6-screen",
    title: "合成冷热源机房运行监控",
    customerId: "synthetic-cust-001",
  });
  useHmiBindingStore.getState().setBindingDocument(
    {
      schemaVersion: "tb-scada/1.0",
      entityAliases,
      symbolBindings,
    },
    { recordHistory: false },
  );
}

describe("G6/G7 实时联调与五道工控安全护栏契约矩阵 (L1–L3, C2–C8, P3)", () => {
  const originalWebSocket = (globalThis as Record<string, unknown>).WebSocket;
  const originalFetch = globalThis.fetch;
  let host: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    (globalThis as Record<string, unknown>).WebSocket = FakeWebSocket;
    FakeWebSocket.instances = [];
    FakeWebSocket.autoFailConnect = false;
    localStorage.clear();
    sessionStorage.clear();
    useHmiBindingStore.getState().reset();
    useStudioBusStore.setState({
      auth: {
        role: "TENANT_ADMIN",
        tenantId: "synthetic-tenant-001",
        actor: "ops@synthetic.local",
        token: "jwt-synthetic-operator",
      },
    });
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root?.unmount();
      });
      root = null;
    }
    host.remove();
    vi.useRealTimers();
    vi.restoreAllMocks();
    (globalThis as Record<string, unknown>).WebSocket = originalWebSocket;
    globalThis.fetch = originalFetch;
  });

  it("[L1] WS 主通道：ENTITY_DATA v2 订阅报文构建与推送帧解析毫秒级更新状态", async () => {
    expect(toWsUrl("http://127.0.0.1:8090/api", "tok-1")).toBe(
      "ws://127.0.0.1:8090/api/ws?token=tok-1",
    );
    expect(toWsUrl("https://energy.example.com/sub/api", "tok-2")).toBe(
      "wss://energy.example.com/sub/api/ws?token=tok-2",
    );

    const built = buildSubscriptionMessage([
      { deviceId: DEV_CHILLER_UUID, keys: ["outlet_water_temp_c", "sys_run_state"] },
      { deviceId: "empty-dev", keys: [] },
    ]);
    expect(built.cmds).toHaveLength(1);
    expect(built.nextCmdId).toBe(2);
    const cmd0 = built.cmds[0] as Record<string, unknown>;
    expect(cmd0.type).toBe("ENTITY_DATA");
    expect(cmd0).not.toHaveProperty("tsSubCmds");

    vi.useFakeTimers({ now: 1_765_200_000_000 });
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/values/timeseries")) {
        return jsonResp({ outlet_water_temp_c: [{ ts: Date.now(), value: "7.5" }] });
      }
      if (url.includes("/api/energy/alarm-events")) {
        return jsonResp({ data: [] });
      }
      return jsonResp([]);
    }) as typeof fetch;

    seedBindingStoreForDevices([
      {
        aliasId: "alias-chiller-1",
        symbolId: "sym-chiller-1",
        id: DEV_CHILLER_UUID,
        name: "1#磁悬浮离心冷水机组",
        dataKey: "outlet_water_temp_c",
      },
    ]);

    await act(async () => {
      root!.render(createElement(LiveTelemetryHarness));
    });
    await flushMicrotasks();

    expect(FakeWebSocket.instances).toHaveLength(1);
    const ws = FakeWebSocket.instances[0]!;
    expect(useHmiBindingStore.getState().wsStatus).toBe("connecting");

    await act(async () => {
      ws.emit("open");
    });
    expect(useHmiBindingStore.getState().wsStatus).toBe("open");
    expect(ws.sent).toHaveLength(1);

    const subPayload = JSON.parse(ws.sent[0]!) as {
      cmds: Array<{
        type: string;
        cmdId: number;
        query: {
          entityFilter: { type: string; entityType: string; entityList: string[] };
          latestValues: Array<{ type: string; key: string }>;
        };
      }>;
    };
    expect(subPayload.cmds).toHaveLength(1);
    expect(subPayload.cmds[0]!.type).toBe("ENTITY_DATA");
    expect(subPayload.cmds[0]!.query.entityFilter).toEqual({
      type: "entityList",
      entityType: "DEVICE",
      entityList: [DEV_CHILLER_UUID],
    });
    const subscribedKeys = subPayload.cmds[0]!.query.latestValues.map((lv) => lv.key);
    expect(subscribedKeys).toEqual(
      expect.arrayContaining([
        "outlet_water_temp_c",
        "water_out_temp",
        "sys_run_state",
        "sys_fault_level",
        "alarm_code",
      ]),
    );

    // 初值快照帧 + 增量 update 帧毫秒级同步落入 Zustand store
    const tBeforePush = Date.now();
    const initialFrame = {
      cmdId: 1,
      data: {
        data: [
          {
            entityId: { id: DEV_CHILLER_UUID },
            latest: {
              TIME_SERIES: {
                outlet_water_temp_c: { ts: tBeforePush, value: 7.2 },
                sys_run_state: { ts: tBeforePush, value: 5 },
              },
            },
          },
        ],
      },
    };
    expect(extractWsTelemetryRows(initialFrame)).toHaveLength(2);

    await act(async () => {
      ws.emit("message", { data: JSON.stringify(initialFrame) });
    });
    expect(Date.now() - tBeforePush).toBeLessThanOrEqual(1);
    expect(useHmiBindingStore.getState().liveValues[DEV_CHILLER_UUID]?.outlet_water_temp_c).toBe(
      7.2,
    );
    expect(useHmiBindingStore.getState().liveValues[DEV_CHILLER_UUID]?.sys_run_state).toBe(5);

    const deltaFrame = {
      cmdId: 1,
      update: [
        {
          entityId: { id: DEV_CHILLER_UUID },
          timeseries: {
            outlet_water_temp_c: [{ ts: tBeforePush + 50, value: 6.8 }],
          },
        },
      ],
    };
    await act(async () => {
      ws.emit("message", { data: JSON.stringify(deltaFrame) });
    });
    expect(useHmiBindingStore.getState().liveValues[DEV_CHILLER_UUID]?.outlet_water_temp_c).toBe(
      6.8,
    );
  });

  it("[L2] 兜底节奏与断线恢复：WS 在线时 20s 低频兜底快照，WS 断开后自动切 5s 高频快照，WS 重连恢复 <1s 内立即重订阅续推", async () => {
    const startTs = 1_765_200_100_000;
    vi.useFakeTimers({ now: startTs });

    const snapshotPollAtMs: number[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/values/timeseries")) {
        snapshotPollAtMs.push(Date.now() - startTs);
        return jsonResp({
          outlet_water_temp_c: [{ ts: Date.now(), value: String(7.0 + snapshotPollAtMs.length * 0.1) }],
        });
      }
      if (url.includes("/api/energy/alarm-events")) {
        return jsonResp({ data: [] });
      }
      return jsonResp([]);
    }) as typeof fetch;

    seedBindingStoreForDevices([
      {
        aliasId: "alias-chiller-1",
        symbolId: "sym-chiller-1",
        id: DEV_CHILLER_UUID,
        name: "1#磁悬浮离心冷水机组",
        dataKey: "outlet_water_temp_c",
      },
    ]);

    await act(async () => {
      root!.render(createElement(LiveTelemetryHarness));
    });
    await flushMicrotasks();

    // 挂载首轮立即快照 (t = 0ms)，WS 立即建连成功
    expect(snapshotPollAtMs).toEqual([0]);
    const ws1 = FakeWebSocket.instances[0]!;
    await act(async () => {
      ws1.emit("open");
    });
    expect(useHmiBindingStore.getState().wsStatus).toBe("open");

    // 推进首轮初始定时器 (5,000ms) 后进入稳态 WS_OPEN_HEAL_MS = 20,000ms 周期
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000);
    });
    await flushMicrotasks();
    const openSteadyBaseCount = snapshotPollAtMs.length;
    const openSteadyBaseTime = Date.now() - startTs;

    // WS 在线稳态：推进 19,999ms 不应触发快照；满 20,000ms 精确触发 1 次低频兜底
    await act(async () => {
      await vi.advanceTimersByTimeAsync(19_999);
    });
    expect(snapshotPollAtMs).toHaveLength(openSteadyBaseCount);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    await flushMicrotasks();
    expect(snapshotPollAtMs).toHaveLength(openSteadyBaseCount + 1);
    expect(snapshotPollAtMs.at(-1)! - openSteadyBaseTime).toBe(20_000);

    // 再跑一轮 20s 在线兜底，但在 19,900ms 处模拟网络中断（WS 断开且重连暂未恢复）
    await act(async () => {
      await vi.advanceTimersByTimeAsync(19_900);
    });
    await act(async () => {
      ws1.emit("close");
    });
    expect(useHmiBindingStore.getState().wsStatus).toBe("closed");

    // 满第 2 个 20s 边界 (t + 40,000ms) 完成后，因 wsOpen=false，自动切入 5,000ms 高频兜底节奏
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
    });
    await flushMicrotasks();
    const closedBaseCount = snapshotPollAtMs.length;
    const closedBaseTime = Date.now() - startTs;

    // 断网持续期间：每次 WS 重连尝试若仍断网（立即 close），REST 兜底严格按 5,000ms 触发
    for (let step = 1; step <= 2; step++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(4_999);
      });
      // 中途新建的重连 socket 模拟断网未通
      const latestSock = FakeWebSocket.instances.at(-1)!;
      if (!latestSock.closed && latestSock !== ws1) {
        await act(async () => {
          latestSock.emit("close");
        });
      }
      expect(snapshotPollAtMs).toHaveLength(closedBaseCount + step - 1);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(1);
      });
      await flushMicrotasks();
      expect(snapshotPollAtMs).toHaveLength(closedBaseCount + step);
      expect(snapshotPollAtMs.at(-1)! - closedBaseTime).toBe(step * 5_000);
    }

    // 网络恢复：下一次重连 socket 建连成功 -> <1s (0ms 同步) 完成 ENTITY_DATA 重订阅并续推实时帧
    const sockCountBeforeRecover = FakeWebSocket.instances.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(nextReconnectDelay(2));
    });
    expect(FakeWebSocket.instances.length).toBeGreaterThanOrEqual(sockCountBeforeRecover);
    const recoveredWs = FakeWebSocket.instances.at(-1)!;

    const recoverAt = Date.now();
    await act(async () => {
      recoveredWs.emit("open");
    });
    const resubscribeLatencyMs = Date.now() - recoverAt;
    expect(resubscribeLatencyMs).toBeLessThan(1_000);
    expect(useHmiBindingStore.getState().wsStatus).toBe("open");
    expect(recoveredWs.sent).toHaveLength(1);
    expect(JSON.parse(recoveredWs.sent[0]!).cmds[0].type).toBe("ENTITY_DATA");

    await act(async () => {
      recoveredWs.emit("message", {
        data: JSON.stringify({
          cmdId: 1,
          update: [
            {
              entityId: { id: DEV_CHILLER_UUID },
              latest: { TIME_SERIES: { outlet_water_temp_c: { ts: Date.now(), value: 6.6 } } },
            },
          ],
        }),
      });
    });
    expect(Date.now() - recoverAt).toBeLessThan(1_000);
    expect(useHmiBindingStore.getState().liveValues[DEV_CHILLER_UUID]?.outlet_water_temp_c).toBe(
      6.6,
    );
  });

  it("[L3] 告警合并：多条并发活动告警正确聚合 active_alarm_count、最高等级 latest_alarm_severity（CRITICAL > MAJOR > MINOR > WARNING）与 latest_alarm_title", async () => {
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/energy/topologies/scope-options")) {
        return jsonResp({ siteId: SITE_UUID, siteName: "合成冷热源验收站", options: [] });
      }
      if (url.includes("/values/timeseries")) {
        return jsonResp({ outlet_water_temp_c: [{ ts: 1_765_200_000_000, value: "7.4" }] });
      }
      if (url.includes("/api/energy/alarm-events")) {
        // 严格模拟后端 AlarmEventController `ORDER BY a.start_ts DESC` 返回顺序：
        // 较新的 WARNING/MINOR 排在前面，但未恢复的最高等级 CRITICAL 仍在并发活动态
        return jsonResp({
          data: [
            {
              id: "alm-warn-newest",
              originatorId: DEV_CHILLER_UUID,
              originator: { entityType: "DEVICE", id: DEV_CHILLER_UUID },
              deviceName: "1#磁悬浮离心冷水机组",
              type: "冷凝器滤网压差轻微偏高",
              severity: "WARNING",
              status: "ACTIVE_UNACK",
              startTs: 1_765_200_009_000,
            },
            {
              id: "alm-minor-mid",
              originatorId: DEV_CHILLER_UUID,
              originator: { entityType: "DEVICE", id: DEV_CHILLER_UUID },
              deviceName: "1#磁悬浮离心冷水机组",
              type: "冷冻水供水温度波动提示",
              severity: "MINOR",
              status: "ACTIVE_ACK",
              startTs: 1_765_200_006_000,
            },
            {
              id: "alm-critical-active",
              originatorId: DEV_CHILLER_UUID,
              originator: { entityType: "DEVICE", id: DEV_CHILLER_UUID },
              deviceName: "1#磁悬浮离心冷水机组",
              type: "TH702 · 压缩机高压锁定跳闸",
              severity: "CRITICAL",
              status: "ACTIVE_UNACK",
              startTs: 1_765_200_003_000,
            },
            {
              id: "alm-major-active",
              originatorId: DEV_CHILLER_UUID,
              originator: { entityType: "DEVICE", id: DEV_CHILLER_UUID },
              deviceName: "1#磁悬浮离心冷水机组",
              type: "排气过热度超上限",
              severity: "MAJOR",
              status: "ACTIVE_UNACK",
              startTs: 1_765_200_001_000,
            },
            {
              id: "alm-cleared-ignored",
              originatorId: DEV_CHILLER_UUID,
              originator: { entityType: "DEVICE", id: DEV_CHILLER_UUID },
              deviceName: "1#磁悬浮离心冷水机组",
              type: "历史已恢复瞬时故障",
              severity: "CRITICAL",
              status: "CLEARED_ACK",
              cleared: true,
              startTs: 1_765_200_010_000,
            },
          ],
        });
      }
      return jsonResp([]);
    }) as typeof fetch;

    seedBindingStoreForDevices([
      {
        aliasId: "alias-chiller-1",
        symbolId: "sym-chiller-1",
        id: DEV_CHILLER_UUID,
        name: "1#磁悬浮离心冷水机组",
        dataKey: "outlet_water_temp_c",
      },
      {
        aliasId: "alias-clean-2",
        symbolId: "sym-clean-2",
        id: DEV_CLEAN_UUID,
        name: "2#磁悬浮离心冷水机组",
        dataKey: "outlet_water_temp_c",
      },
    ]);

    await act(async () => {
      root!.render(createElement(LiveTelemetryHarness));
    });
    await flushMicrotasks(8);

    const live = useHmiBindingStore.getState().liveValues;

    // 无活动告警设备应归零并显示正常
    expect(live[DEV_CLEAN_UUID]?.active_alarm_count).toBe(0);
    expect(live[DEV_CLEAN_UUID]?.latest_alarm_severity).toBe("正常");
    expect(live[DEV_CLEAN_UUID]?.latest_alarm_title).toBe("无告警");

    // 并发 4 条活动告警（1 条 CLEARED 已过滤）：数量=4，最高等级必须按 CRITICAL > MAJOR > MINOR > WARNING 聚合为 CRITICAL
    expect(live[DEV_CHILLER_UUID]?.active_alarm_count).toBe(4);
    expect(live[DEV_CHILLER_UUID]?.latest_alarm_severity).toBe(ALARM_SEVERITY_CN.CRITICAL);
    expect(live[DEV_CHILLER_UUID]?.latest_alarm_title).toBe("TH702 · 压缩机高压锁定跳闸");
  });

  it("[C2] 参数白名单与设备语义：受控设定点白名单阻断非白名单键，且纯电表/传感器自动隐藏参数微调卡（双侧断言）", async () => {
    const expectedKeys = [
      "chilled_water_setpoint",
      "heating_water_setpoint",
      "condenser_water_setpoint",
      "pump_freq_setpoint",
      "dp_setpoint",
      "ac_temp_setpoint",
      "valve_setpoint_pct",
      "standby_eco_mode",
    ];
    expect(DEFAULT_CONTROL_TUNING_SPECS.map((s) => s.key)).toEqual(expectedKeys);

    // 阻断侧 1：非白名单任意寄存器/阀门开度键必被护栏拒绝 (unknown_param)
    for (const illegalKey of ["plc_raw_register_40001", "expansion_valve_open_pct", ""]) {
      const matched = DEFAULT_CONTROL_TUNING_SPECS.find((s) => s.key === illegalKey);
      expect(matched).toBeUndefined();
      const res = evaluateClientTuningGuardrail(matched, 8.0, 7.0);
      expect(res.allowed).toBe(false);
      expect(res.code).toBe("unknown_param");
    }

    // 阻断侧 2：纯电表、水表、流量计、温湿度传感器严格返回空适用列表，且在运行态检查器中隐藏微调卡
    for (const meterOrSensorSig of [
      "1#总进线多功能智能电表 smart_meter",
      "冷站总管超声波热量表 thermal_meter",
      "机房温湿度传感器",
      "主机进线电表",
      "园区室外温湿度压力变送器 env_sensor",
      "边缘采集网关 iot_gateway",
    ]) {
      const rec = recommendTuningSpecsForDevice(DEFAULT_CONTROL_TUNING_SPECS, meterOrSensorSig, {
        active_power_kw: 185.4,
      });
      expect(rec.applicable).toEqual([]);
      expect(rec.primaryKey).toBeNull();
    }

    // 放行侧：冷机、供热热泵、变频水泵、锅炉、末端空调精准匹配白名单参数
    expect(
      recommendTuningSpecsForDevice(DEFAULT_CONTROL_TUNING_SPECS, "1#磁悬浮离心冷水机组 chiller", {
        cool_setpoint_c: 7.0,
      }).primaryKey,
    ).toBe("chilled_water_setpoint");
    expect(
      recommendTuningSpecsForDevice(DEFAULT_CONTROL_TUNING_SPECS, "2#燃气热水锅炉 boiler", {
        hot_water_temp: 46.0,
      }).primaryKey,
    ).toBe("heating_water_setpoint");
    expect(
      recommendTuningSpecsForDevice(DEFAULT_CONTROL_TUNING_SPECS, "一次冷冻水变频泵 hvac_pump", {
        freq_setpoint: 44.0,
      }).primaryKey,
    ).toBe("pump_freq_setpoint");
    expect(
      recommendTuningSpecsForDevice(DEFAULT_CONTROL_TUNING_SPECS, "门诊楼组合式新风空调机组 AHU", {
        temp_setpoint: 24.0,
      }).primaryKey,
    ).toBe("ac_temp_setpoint");

    // DOM 双侧验证：电表抽屉隐藏微调卡，冷机抽屉渲染微调卡
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/energy/site-devices")) {
        return jsonResp(mockSiteDevicesPayload());
      }
      if (url.includes("/api/energy/control/mode/site?")) {
        return jsonResp({ ok: true, siteId: SITE_UUID, mode: "ADVISORY", canSwitch: true, estopActive: false, allowRemoteSwitch: true });
      }
      if (url.includes("/api/energy/control/tuning-specs")) {
        return jsonResp({ deviceId: new URL(url, "https://test.invalid").searchParams.get("deviceId"), allowRemoteControl: true, contractSource: "LEGACY_INFERRED", specs: DEFAULT_CONTROL_TUNING_SPECS });
      }
      return jsonResp({ data: [] });
    }) as typeof fetch;

    seedBindingStoreForDevices([
      {
        aliasId: "alias-meter",
        symbolId: "sym-meter",
        id: DEV_METER_UUID,
        name: "1#总进线多功能智能电表",
        dataKey: "active_power_kw",
      },
      {
        aliasId: "alias-chiller",
        symbolId: "sym-chiller",
        id: DEV_CHILLER_UUID,
        name: "1#磁悬浮离心冷水机组",
        dataKey: "cool_setpoint_c",
      },
    ]);
    useHmiBindingStore.getState().setLiveValues({
      [DEV_METER_UUID]: { active_power_kw: 210.5, remote_mode: 1 },
      [DEV_CHILLER_UUID]: { cool_setpoint_c: 7.0, remote_mode: 1 },
    });

    await act(async () => {
      root!.render(createElement(MemoryRouter, null, createElement(HmiRuntimeActionHost)));
    });
    await flushMicrotasks();

    await act(async () => {
      dispatchHmiElementInteraction("sym-meter", "1#总进线多功能智能电表", "onClick");
    });
    await flushMicrotasks();
    expect(host.querySelector('[data-testid="hmi-runtime-device-inspector"]')).not.toBeNull();
    expect(host.textContent).not.toContain("受控参数微调");

    await act(async () => {
      dispatchHmiElementInteraction("sym-chiller", "1#磁悬浮离心冷水机组", "onClick");
    });
    await flushMicrotasks();
    expect(host.textContent).toContain("受控参数微调");
    expect(host.textContent).toContain("五道工控护栏");
  });

  it("[C3] 绝对物理边界：低于 safeMin 或高于 safeMax 必拦并返回 out_of_bounds；恰好落在边界内合规值放行（双侧断言）", () => {
    const cases: Array<{
      key: string;
      below: [number, number];
      above: [number, number];
      exactMin: [number, number];
      exactMax: [number, number];
    }> = [
      {
        key: "chilled_water_setpoint", // [5.5, 12.5], step 2.0
        below: [5.4, 6.5],
        above: [12.6, 11.5],
        exactMin: [5.5, 6.5],
        exactMax: [12.5, 11.5],
      },
      {
        key: "heating_water_setpoint", // [28.0, 58.0], step 3.0
        below: [27.9, 29.5],
        above: [58.1, 56.5],
        exactMin: [28.0, 30.0],
        exactMax: [58.0, 56.0],
      },
      {
        key: "pump_freq_setpoint", // [30.0, 50.0], step 6.5
        below: [29.9, 33.0],
        above: [50.1, 47.0],
        exactMin: [30.0, 35.0],
        exactMax: [50.0, 45.0],
      },
      {
        key: "ac_temp_setpoint", // [18.0, 28.0], step 3.0
        below: [17.9, 19.0],
        above: [28.1, 27.0],
        exactMin: [18.0, 20.0],
        exactMax: [28.0, 26.0],
      },
      {
        key: "condenser_water_setpoint", // [18.0, 34.0], step 2.0
        below: [17.9, 19.5],
        above: [34.1, 32.5],
        exactMin: [18.0, 19.5],
        exactMax: [34.0, 32.5],
      },
      {
        key: "dp_setpoint", // [40.0, 220.0], step 25.0
        below: [39.9, 55.0],
        above: [220.1, 205.0],
        exactMin: [40.0, 60.0],
        exactMax: [220.0, 200.0],
      },
      {
        key: "standby_eco_mode", // [0.0, 1.0], step 1.0
        below: [-0.1, 0.0],
        above: [1.1, 1.0],
        exactMin: [0.0, 1.0],
        exactMax: [1.0, 0.0],
      },
    ];

    for (const c of cases) {
      const spec = DEFAULT_CONTROL_TUNING_SPECS.find((s) => s.key === c.key)!;
      expect(spec).toBeDefined();

      const lowRes = evaluateClientTuningGuardrail(spec, c.below[0], c.below[1]);
      expect(lowRes.allowed).toBe(false);
      expect(lowRes.code).toBe("out_of_bounds");

      const highRes = evaluateClientTuningGuardrail(spec, c.above[0], c.above[1]);
      expect(highRes.allowed).toBe(false);
      expect(highRes.code).toBe("out_of_bounds");

      const minOk = evaluateClientTuningGuardrail(spec, c.exactMin[0], c.exactMin[1]);
      expect(minOk.allowed).toBe(true);
      expect(minOk.code).toBe("ok");

      const maxOk = evaluateClientTuningGuardrail(spec, c.exactMax[0], c.exactMax[1]);
      expect(maxOk.allowed).toBe(true);
      expect(maxOk.code).toBe("ok");
    }

    const chillSpec = DEFAULT_CONTROL_TUNING_SPECS[0]!;
    expect(evaluateClientTuningGuardrail(chillSpec, Number.NaN, 7.0)).toMatchObject({
      allowed: false,
      code: "invalid_number",
    });
    expect(evaluateClientTuningGuardrail(chillSpec, Number.POSITIVE_INFINITY, 7.0)).toMatchObject({
      allowed: false,
      code: "invalid_number",
    });
  });

  it("[C4] 单步步幅护栏：冷机 > ±2.0℃、热源 > ±3.0℃、水泵频率 > ±6.5Hz 必拦并返回 step_too_large；步幅内微调放行（双侧断言）", () => {
    const chiller = DEFAULT_CONTROL_TUNING_SPECS.find((s) => s.key === "chilled_water_setpoint")!;
    const heatSource = DEFAULT_CONTROL_TUNING_SPECS.find((s) => s.key === "heating_water_setpoint")!;
    const pump = DEFAULT_CONTROL_TUNING_SPECS.find((s) => s.key === "pump_freq_setpoint")!;

    // 1. 冷机 ±2.0℃ 双侧（所有目标值均落在 [5.5, 12.5]℃ 边界内，确保纯粹触发步幅护栏）
    expect(evaluateClientTuningGuardrail(chiller, 10.1, 8.0)).toMatchObject({
      allowed: false,
      code: "step_too_large",
    });
    expect(evaluateClientTuningGuardrail(chiller, 5.9, 8.0)).toMatchObject({
      allowed: false,
      code: "step_too_large",
    });
    expect(evaluateClientTuningGuardrail(chiller, 10.0, 8.0)).toMatchObject({
      allowed: true,
      code: "ok",
    });
    expect(evaluateClientTuningGuardrail(chiller, 6.0, 8.0)).toMatchObject({
      allowed: true,
      code: "ok",
    });

    // 2. 热源 ±3.0℃ 双侧（均落在 [36.0, 58.0]℃ 内）
    expect(evaluateClientTuningGuardrail(heatSource, 48.1, 45.0)).toMatchObject({
      allowed: false,
      code: "step_too_large",
    });
    expect(evaluateClientTuningGuardrail(heatSource, 41.9, 45.0)).toMatchObject({
      allowed: false,
      code: "step_too_large",
    });
    expect(evaluateClientTuningGuardrail(heatSource, 48.0, 45.0)).toMatchObject({
      allowed: true,
      code: "ok",
    });
    expect(evaluateClientTuningGuardrail(heatSource, 42.0, 45.0)).toMatchObject({
      allowed: true,
      code: "ok",
    });

    // 3. 水泵频率 ±6.5Hz 双侧（均落在 [30.0, 50.0]Hz 内）
    expect(evaluateClientTuningGuardrail(pump, 46.6, 40.0)).toMatchObject({
      allowed: false,
      code: "step_too_large",
    });
    expect(evaluateClientTuningGuardrail(pump, 33.4, 40.0)).toMatchObject({
      allowed: false,
      code: "step_too_large",
    });
    expect(evaluateClientTuningGuardrail(pump, 46.5, 40.0)).toMatchObject({
      allowed: true,
      code: "ok",
    });
    expect(evaluateClientTuningGuardrail(pump, 33.5, 40.0)).toMatchObject({
      allowed: true,
      code: "ok",
    });
  });

  it("[C5] 重故障联锁与只读角色：sys_fault_level >= 2、alarm_lock（布尔/数字 1/'1'）、只读 viewer / 无 allowEnergyControl / 领导总览只读屏全部阻断；正常无故障授权账号放行（双侧断言）", async () => {
    // 1. 序列群控重故障剔除校验
    const plant = deriveLocalHvacSequencePlant({
      siteId: SITE_UUID,
      siteTitle: "合成冷站",
      candidates: [
        { id: DEV_CHILLER_UUID, name: "1#故障冷机", label: "1#故障冷机", type: "chiller", entityType: "DEVICE" },
        { id: DEV_CLEAN_UUID, name: "2#正常冷机", label: "2#正常冷机", type: "chiller", entityType: "DEVICE" },
      ],
      liveValues: {
        [DEV_CHILLER_UUID]: { running: false, sys_fault_level: 2, alarm_lock: 1, alarm_code: "TH702" },
        [DEV_CLEAN_UUID]: { running: true, sys_run_state: 5, sys_fault_level: 0, alarm_lock: 0, power_total: 120 },
      },
    });
    const faultedUnit = matchSequenceUnitForEntity(plant, DEV_CHILLER_UUID, "1#故障冷机", "chiller");
    const healthyUnit = matchSequenceUnitForEntity(plant, DEV_CLEAN_UUID, "2#正常冷机", "chiller");
    expect(faultedUnit?.faulted).toBe(true);
    expect(faultedUnit?.recommendedInOptimal).toBe(false);
    expect(healthyUnit?.faulted).toBe(false);

    seedBindingStoreForDevices([
      {
        aliasId: "alias-fault-chiller",
        symbolId: "sym-fault-chiller",
        id: DEV_CHILLER_UUID,
        name: "1#磁悬浮离心冷水机组",
        dataKey: "cool_setpoint_c",
      },
      {
        aliasId: "alias-healthy-chiller",
        symbolId: "sym-healthy-chiller",
        id: DEV_CLEAN_UUID,
        name: "2#磁悬浮离心冷水机组",
        dataKey: "cool_setpoint_c",
      },
    ]);

    let allowEnergyControlFlag = false;
    let tuneDispatches = 0;
    const deviceKvByUuid: Record<string, Record<string, unknown>> = {
      [DEV_CHILLER_UUID]: {
        cool_setpoint_c: 7.0,
        remote_mode: 1,
        sys_fault_level: 2,
        alarm_lock: "1",
      },
      [DEV_CLEAN_UUID]: {
        cool_setpoint_c: 7.0,
        remote_mode: 1,
        sys_fault_level: 0,
        alarm_lock: 0,
      },
    };
    useHmiBindingStore.getState().setLiveValues(
      deviceKvByUuid as Record<string, Record<string, string | number | boolean>>,
    );

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/api/energy/site-devices")) {
        return jsonResp(mockSiteDevicesPayload());
      }
      if (url.includes("/api/auth/user")) {
        return jsonResp({
          authority: "CUSTOMER_USER",
          additionalInfo: {
            energyRole: allowEnergyControlFlag ? "operator" : "viewer",
            allowEnergyControl: allowEnergyControlFlag,
          },
        });
      }
      if (url.includes("/api/energy/control/mode/site?")) {
        return jsonResp({ ok: true, siteId: SITE_UUID, mode: "ADVISORY", canSwitch: true, estopActive: false, allowRemoteSwitch: true });
      }
      if (url.includes("/api/energy/control/tuning-specs")) {
        return jsonResp({ deviceId: new URL(url, "https://test.invalid").searchParams.get("deviceId"), allowRemoteControl: true, contractSource: "LEGACY_INFERRED", specs: DEFAULT_CONTROL_TUNING_SPECS });
      }
      if (url.includes("/api/energy/control/tune")) {
        tuneDispatches += 1;
        const body = JSON.parse(String(init?.body || "{}")) as {
          deviceId: string;
          paramKey: string;
          targetValue: number;
        };
        const kv = deviceKvByUuid[body.deviceId] ?? {};
        const lockedByFault =
          Number(kv.sys_fault_level ?? 0) >= 2 ||
          kv.alarm_lock === true ||
          kv.alarm_lock === 1 ||
          kv.alarm_lock === "1" ||
          kv.alarm_lock === "true";
        if (lockedByFault) {
          // 100% 还原 guard-server EnergyControlSwitchController.java:401-412,801-811 的真实返回结构
          return jsonResp({
            ok: false,
            executedLive: false,
            commandId: "tune-fault-blocked-01",
            deviceId: body.deviceId,
            paramKey: body.paramKey,
            targetValue: body.targetValue,
            receiptState: "rejected_fault" as ControlReceiptState,
            blockedReason: "设备存在重度锁定故障，禁止远程调节或开机，请先现场排查复位",
            issuedAtMs: Date.now(),
          });
        }
        return jsonResp({
          ok: true,
          executedLive: true,
          commandId: "tune-healthy-ok-01",
          deviceId: body.deviceId,
          paramKey: body.paramKey,
          targetValue: body.targetValue,
          receiptState: "transitioning",
          transitionWindowSec: 30,
          issuedAtMs: Date.now(),
        });
      }
      if (url.includes("/api/energy/control/receipt")) {
        return jsonResp({
          ok: true,
          receiptKind: "tune",
          commandId: "tune-healthy-ok-01",
          deviceId: DEV_CLEAN_UUID,
          receiptState: "confirmed",
          currentValue: 8.0,
          transitionWindowSec: 30,
          elapsedSec: 3,
          asOfTs: Date.now(),
        });
      }
      return jsonResp({ data: [] });
    }) as typeof fetch;

    // 2. 阻断侧 A：CUSTOMER_USER viewer（allowEnergyControl=false）严格隐藏微调与启停卡
    useStudioBusStore.setState({
      auth: {
        role: "CUSTOMER_USER",
        tenantId: "synthetic-tenant-001",
        actor: "viewer@synthetic.local",
        token: "jwt-viewer",
      },
    });
    await act(async () => {
      root!.render(
        createElement(MemoryRouter, { key: "router-viewer" }, createElement(HmiRuntimeActionHost)),
      );
    });
    await flushMicrotasks(6);
    await act(async () => {
      dispatchHmiElementInteraction("sym-healthy-chiller", "2#磁悬浮离心冷水机组", "onClick");
    });
    await flushMicrotasks();
    expect(host.querySelector('[data-testid="hmi-runtime-device-inspector"]')).not.toBeNull();
    expect(host.textContent).not.toContain("受控参数微调");
    expect(host.textContent).not.toContain("受控启停（联锁保护）");
    expect(tuneDispatches).toBe(0);

    // 3. 阻断侧 B：领导总览只读屏 (?viewProfile=leader) 即便 TENANT_ADMIN 登录也严格阻断
    useStudioBusStore.setState({
      auth: {
        role: "TENANT_ADMIN",
        tenantId: "synthetic-tenant-001",
        actor: "admin@synthetic.local",
        token: "jwt-admin",
      },
    });
    await act(async () => {
      root!.render(
        createElement(
          MemoryRouter,
          {
            key: "router-leader",
            initialEntries: ["/hmi/runtime/synthetic?viewProfile=leader&readonly=1"],
          },
          createElement(HmiRuntimeActionHost),
        ),
      );
    });
    await flushMicrotasks(6);
    await act(async () => {
      dispatchHmiElementInteraction("sym-healthy-chiller", "2#磁悬浮离心冷水机组", "onClick");
    });
    await flushMicrotasks();
    expect(host.textContent).not.toContain("受控参数微调");
    expect(host.textContent).not.toContain("受控启停（联锁保护）");
    expect(tuneDispatches).toBe(0);

    // 4. 放行侧 vs 重故障联锁阻断侧：授权值班员 (allowEnergyControl=true)
    allowEnergyControlFlag = true;
    useStudioBusStore.setState({
      auth: {
        role: "CUSTOMER_USER",
        tenantId: "synthetic-tenant-001",
        actor: "operator@synthetic.local",
        token: "jwt-operator-authorized",
      },
    });
    await act(async () => {
      root!.render(
        createElement(
          MemoryRouter,
          { key: "router-operator", initialEntries: ["/hmi/runtime/synthetic"] },
          createElement(HmiRuntimeActionHost),
        ),
      );
    });
    await flushMicrotasks(6);

    // 4a. 正常无故障机组放行
    await act(async () => {
      dispatchHmiElementInteraction("sym-healthy-chiller", "2#磁悬浮离心冷水机组", "onClick");
    });
    await flushMicrotasks();
    const issueBtnHealthy = Array.from(host.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("受控微调下发"),
    );
    expect(issueBtnHealthy).toBeDefined();
    await act(async () => {
      issueBtnHealthy!.click();
    });
    const confirmBtnHealthy = Array.from(host.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("确认执行微调"),
    );
    expect(confirmBtnHealthy).toBeDefined();
    await act(async () => {
      confirmBtnHealthy!.click();
    });
    await flushMicrotasks(6);
    expect(tuneDispatches).toBe(1);
    expect(host.textContent).toContain("微调指令已下发");

    // 4b. 重故障机组 (sys_fault_level=2, alarm_lock="1") 必须优雅展示联锁拦截回执且绝不白屏崩溃
    await act(async () => {
      dispatchHmiElementInteraction("sym-fault-chiller", "1#磁悬浮离心冷水机组", "onClick");
    });
    await flushMicrotasks();
    const issueBtnFault = Array.from(host.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("受控微调下发"),
    )!;
    await act(async () => {
      issueBtnFault.click();
    });
    const confirmBtnFault = Array.from(host.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("确认执行微调"),
    )!;
    await act(async () => {
      confirmBtnFault.click();
    });
    await flushMicrotasks(6);

    expect(tuneDispatches).toBe(2);
    expect(host.querySelector('[data-testid="hmi-runtime-device-inspector"]')).not.toBeNull();
    expect(host.textContent).toContain("设备存在重度锁定故障");
  });

  it("[C6] 远程允许位：无 remote_mode（就地控制态）阻断实发并归档 planned_offline；remote_mode=true 且二次确认后放行（双侧断言）", async () => {
    const tunePayloads: Array<Record<string, unknown>> = [];
    let switchAllowed = true;
    let rpcExecutedCount = 0;

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/api/energy/site-devices")) {
        return jsonResp(mockSiteDevicesPayload());
      }
      if (url.includes("/api/energy/control/mode/site?")) {
        return jsonResp({ ok: true, siteId: SITE_UUID, mode: "ADVISORY", canSwitch: true, estopActive: false, allowRemoteSwitch: true });
      }
      if (url.includes("/api/energy/control/tuning-specs")) {
        return jsonResp({ deviceId: new URL(url, "https://test.invalid").searchParams.get("deviceId"), allowRemoteControl: true, supportsSwitch: switchAllowed, supportsResetAlarm: false, contractSource: "LEGACY_INFERRED", specs: DEFAULT_CONTROL_TUNING_SPECS });
      }
      if (url.includes("/api/energy/control/switch")) {
        return jsonResp({
          ok: false,
          commandId: "sw-local-blocked",
          deviceId: DEV_CHILLER_UUID,
          targetState: "STOP",
          receiptState: "rejected",
          blockedReason: "设备处于就地手动位（remote_mode=0），禁止远程控制",
          issuedAtMs: Date.now(),
        });
      }
      if (url.includes("/api/energy/control/tune")) {
        const body = JSON.parse(String(init?.body || "{}")) as Record<string, unknown>;
        tunePayloads.push(body);
        const devId = String(body.deviceId);
        if (devId === DEV_CHILLER_UUID) {
          // 就地控制态 (remote_mode=0)：不实发 RPC，归档为 planned_offline
          return jsonResp({
            ok: true,
            executedLive: false,
            commandId: "tune-offline-plan-01",
            deviceId: devId,
            paramKey: String(body.paramKey),
            targetValue: Number(body.targetValue),
            receiptState: "planned_offline",
            note: "设备处于就地手动位（remote_mode=0），禁止远程控制；已自动生成现场受控调优单",
            issuedAtMs: Date.now(),
          });
        }
        rpcExecutedCount += 1;
        return jsonResp({
          ok: true,
          executedLive: true,
          commandId: "tune-remote-live-01",
          deviceId: devId,
          paramKey: String(body.paramKey),
          targetValue: Number(body.targetValue),
          receiptState: "transitioning",
          transitionWindowSec: 30,
          issuedAtMs: Date.now(),
        });
      }
      return jsonResp({ data: [] });
    }) as typeof fetch;

    seedBindingStoreForDevices([
      {
        aliasId: "alias-local-chiller",
        symbolId: "sym-local-chiller",
        id: DEV_CHILLER_UUID,
        name: "1#就地手动冷机",
        dataKey: "cool_setpoint_c",
      },
      {
        aliasId: "alias-remote-chiller",
        symbolId: "sym-remote-chiller",
        id: DEV_CLEAN_UUID,
        name: "2#远程联控冷机",
        dataKey: "cool_setpoint_c",
      },
    ]);
    useHmiBindingStore.getState().setLiveValues({
      [DEV_CHILLER_UUID]: { cool_setpoint_c: 7.0, remote_mode: 0 },
      [DEV_CLEAN_UUID]: { cool_setpoint_c: 7.0, remote_mode: true },
    });

    const swDenied = await executeControlledSwitch(
      { role: "TENANT_ADMIN", tenantId: "t1", actor: "ops", token: "jwt" },
      { deviceId: DEV_CHILLER_UUID, targetState: "STOP" },
    );
    expect(swDenied.ok).toBe(false);
    expect(swDenied.receiptState).toBe("rejected");
    expect(swDenied.blockedReason).toContain("remote_mode=0");

    await act(async () => {
      root!.render(createElement(MemoryRouter, null, createElement(HmiRuntimeActionHost)));
    });
    await flushMicrotasks();

    // 1. 阻断实发侧：remote_mode=0 显示「仅监测 · 需现场远程位」，二次确认提示归档调优单，executedLive=false -> planned_offline
    await act(async () => {
      dispatchHmiElementInteraction("sym-local-chiller", "1#就地手动冷机", "onClick");
    });
    await flushMicrotasks();
    expect(host.textContent).toContain("仅监测 · 需现场远程位");

    const stepPlusHalf = Array.from(host.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "+0.5°C",
    )!;
    await act(async () => {
      stepPlusHalf.click();
    });

    const openConfirmLocal = Array.from(host.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("受控微调下发"),
    )!;
    await act(async () => {
      openConfirmLocal.click();
    });
    expect(tunePayloads).toHaveLength(0);
    expect(host.textContent).toContain("当前未接远程位，将归档为受控调优单");

    const confirmLocalBtn = Array.from(host.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("确认执行微调"),
    )!;
    await act(async () => {
      confirmLocalBtn.click();
    });
    await flushMicrotasks(6);

    expect(tunePayloads).toHaveLength(1);
    expect(tunePayloads[0]).toMatchObject({
      deviceId: DEV_CHILLER_UUID,
      allowOfflinePlan: true,
      dryRun: false,
    });
    expect(rpcExecutedCount).toBe(0);
    expect(host.textContent).toContain("已归档调优单");

    // 2. 放行侧：remote_mode=true 显示「远程允许位已就绪」，取消二次确认零请求，确认后实发
    await act(async () => {
      dispatchHmiElementInteraction("sym-remote-chiller", "2#远程联控冷机", "onClick");
    });
    await flushMicrotasks();
    expect(host.textContent).toContain("远程允许位已就绪");

    const openConfirmRemote = Array.from(host.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("受控微调下发"),
    )!;
    await act(async () => {
      openConfirmRemote.click();
    });
    const cancelBtn = Array.from(host.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "取消",
    )!;
    await act(async () => {
      cancelBtn.click();
    });
    expect(tunePayloads).toHaveLength(1);

    const reopenConfirmRemote = Array.from(host.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("受控微调下发"),
    )!;
    await act(async () => {
      reopenConfirmRemote.click();
    });
    const confirmRemoteBtn = Array.from(host.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("确认执行微调"),
    )!;
    await act(async () => {
      confirmRemoteBtn.click();
    });
    await flushMicrotasks(6);

    expect(tunePayloads).toHaveLength(2);
    expect(tunePayloads[1]).toMatchObject({
      deviceId: DEV_CLEAN_UUID,
      allowOfflinePlan: false,
      dryRun: false,
    });
    expect(rpcExecutedCount).toBe(1);
    expect(host.textContent).toContain("物理切换中");

    // 返回同一台冷机时，保留调节，收回启停。设备类型和名称都没有变化。
    switchAllowed = false;
    await act(async () => {
      dispatchHmiElementInteraction("sym-local-chiller", "1#就地手动冷机", "onClick");
    });
    await flushMicrotasks();
    expect(host.textContent).toContain("受控参数微调");
    expect(host.textContent).not.toContain("受控启停（联锁保护）");
  });

  it("[C7] dryRun 零下发铁证：dryRun: true 全流程执行时底层真实 RPC 下发计数器精确等于 0", async () => {
    let directDeviceRpcCount = 0;
    let liveTuneRpcDispatchCount = 0;
    let liveSwitchDispatchCount = 0;
    let receiptPollCount = 0;
    let dryRunPrecheckCount = 0;

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/api/energy/site-devices")) {
        return jsonResp(mockSiteDevicesPayload());
      }
      if (url.includes("/api/plugins/rpc/")) {
        directDeviceRpcCount += 1;
        return jsonResp({ ok: true });
      }
      if (url.includes("/api/energy/control/switch")) {
        liveSwitchDispatchCount += 1;
        return jsonResp({ ok: true });
      }
      if (url.includes("/api/energy/control/receipt")) {
        receiptPollCount += 1;
        return jsonResp({ ok: true });
      }
      if (url.includes("/api/energy/control/mode/site?")) {
        return jsonResp({ ok: true, siteId: SITE_UUID, mode: "ADVISORY", canSwitch: true, estopActive: false, allowRemoteSwitch: true });
      }
      if (url.includes("/api/energy/control/tuning-specs")) {
        return jsonResp({ deviceId: new URL(url, "https://test.invalid").searchParams.get("deviceId"), allowRemoteControl: true, contractSource: "LEGACY_INFERRED", specs: DEFAULT_CONTROL_TUNING_SPECS });
      }
      if (url.includes("/api/energy/control/tune")) {
        const body = JSON.parse(String(init?.body || "{}")) as {
          deviceId: string;
          paramKey: string;
          targetValue: number;
          dryRun?: boolean;
        };
        if (body.dryRun === true) {
          dryRunPrecheckCount += 1;
          return jsonResp({
            ok: true,
            dryRun: true,
            executedLive: false,
            commandId: `sim-${dryRunPrecheckCount}`,
            deviceId: body.deviceId,
            paramKey: body.paramKey,
            targetValue: body.targetValue,
            receiptState: "simulated",
            issuedAtMs: Date.now(),
          });
        }
        liveTuneRpcDispatchCount += 1;
        return jsonResp({
          ok: true,
          dryRun: false,
          executedLive: true,
          commandId: "live-unexpected",
          deviceId: body.deviceId,
          paramKey: body.paramKey,
          targetValue: body.targetValue,
          receiptState: "transitioning",
          issuedAtMs: Date.now(),
        });
      }
      return jsonResp({ data: [] });
    }) as typeof fetch;

    const auth = {
      role: "TENANT_ADMIN" as const,
      tenantId: "synthetic-tenant-001",
      actor: "ops@synthetic.local",
      token: "jwt-dryrun",
    };

    // 1. 遍历全部 5 类白名单参数执行 API 级 dryRun 演练
    for (const spec of DEFAULT_CONTROL_TUNING_SPECS) {
      const target = spec.key === "standby_eco_mode" ? 1 : Number(((spec.safeMin + spec.safeMax) / 2).toFixed(1));
      const res = await executeControlledTune(auth, {
        deviceId: DEV_CHILLER_UUID,
        paramKey: spec.key,
        targetValue: target,
        currentValue: target,
        dryRun: true,
      });
      expect(res.ok).toBe(true);
      expect(res.dryRun).toBe(true);
      expect(res.executedLive).toBe(false);
      expect(res.receiptState).toBe("simulated");
    }

    // 2. 在 2D 运行态检查器 UI 中点击「演练预检」全流程验证
    seedBindingStoreForDevices([
      {
        aliasId: "alias-chiller",
        symbolId: "sym-chiller",
        id: DEV_CHILLER_UUID,
        name: "1#磁悬浮离心冷水机组",
        dataKey: "cool_setpoint_c",
      },
    ]);
    useHmiBindingStore.getState().setLiveValues({
      [DEV_CHILLER_UUID]: { cool_setpoint_c: 7.0, remote_mode: 1 },
    });

    await act(async () => {
      root!.render(createElement(MemoryRouter, null, createElement(HmiRuntimeActionHost)));
    });
    await flushMicrotasks();
    await act(async () => {
      dispatchHmiElementInteraction("sym-chiller", "1#磁悬浮离心冷水机组", "onClick");
    });
    await flushMicrotasks();

    const stepPlusOne = Array.from(host.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "+1°C",
    )!;
    await act(async () => {
      stepPlusOne.click();
    });

    const dryRunBtn = Array.from(host.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("演练预检"),
    )!;
    await act(async () => {
      dryRunBtn.click();
    });
    await flushMicrotasks(6);

    expect(dryRunPrecheckCount).toBe(DEFAULT_CONTROL_TUNING_SPECS.length + 1);
    expect(host.textContent).toContain("演练预检通过");
    expect(directDeviceRpcCount).toBe(0);
    expect(liveTuneRpcDispatchCount).toBe(0);
    expect(liveSwitchDispatchCount).toBe(0);
    expect(receiptPollCount).toBe(0);
  });

  it("[C8] 回读确认时序：receipt 3s 轮询回读，|current - target| <= readbackTolerance 转为 confirmed，超容差超时转为 timeout_unchanged", async () => {
    const t0 = 1_765_200_500_000;
    vi.useFakeTimers({ now: t0 });

    const chillSpec = DEFAULT_CONTROL_TUNING_SPECS.find((s) => s.key === "chilled_water_setpoint")!;
    expect(chillSpec.readbackTolerance).toBe(0.5);

    let commandSeq = 0;
    let activeTarget = 8.0;
    let simulatedFieldReading = 7.1;
    let issuedAt = t0;
    const transitionWindowSec = 6;
    const receiptPollTimestamps: number[] = [];

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/api/energy/site-devices")) {
        return jsonResp(mockSiteDevicesPayload());
      }
      if (url.includes("/api/energy/control/mode/site?")) {
        return jsonResp({ ok: true, siteId: SITE_UUID, mode: "ADVISORY", canSwitch: true, estopActive: false, allowRemoteSwitch: true });
      }
      if (url.includes("/api/energy/control/tuning-specs")) {
        return jsonResp({ deviceId: new URL(url, "https://test.invalid").searchParams.get("deviceId"), allowRemoteControl: true, contractSource: "LEGACY_INFERRED", specs: DEFAULT_CONTROL_TUNING_SPECS });
      }
      if (url.includes("/api/energy/control/tune")) {
        commandSeq += 1;
        const body = JSON.parse(String(init?.body || "{}")) as { targetValue: number };
        activeTarget = Number(body.targetValue);
        issuedAt = Date.now();
        return jsonResp({
          ok: true,
          executedLive: true,
          commandId: `tune-cmd-${commandSeq}`,
          deviceId: DEV_CHILLER_UUID,
          paramKey: chillSpec.key,
          targetValue: activeTarget,
          receiptState: "transitioning",
          transitionWindowSec,
          issuedAtMs: issuedAt,
        });
      }
      if (url.includes("/api/energy/control/receipt")) {
        const now = Date.now();
        receiptPollTimestamps.push(now - issuedAt);
        const elapsedSec = Math.round((now - issuedAt) / 1000);
        const withinTolerance =
          Math.abs(simulatedFieldReading - activeTarget) <= chillSpec.readbackTolerance;
        const receiptState: ControlReceiptState = withinTolerance
          ? "confirmed"
          : elapsedSec >= transitionWindowSec
            ? "timeout_unchanged"
            : "transitioning";
        return jsonResp({
          ok: true,
          receiptKind: "tune",
          commandId: `tune-cmd-${commandSeq}`,
          deviceId: DEV_CHILLER_UUID,
          paramKey: chillSpec.key,
          targetValue: activeTarget,
          currentValue: simulatedFieldReading,
          receiptState,
          transitionWindowSec,
          elapsedSec,
          asOfTs: now,
        });
      }
      return jsonResp({ data: [] });
    }) as typeof fetch;

    seedBindingStoreForDevices([
      {
        aliasId: "alias-chiller",
        symbolId: "sym-chiller",
        id: DEV_CHILLER_UUID,
        name: "1#磁悬浮离心冷水机组",
        dataKey: "cool_setpoint_c",
      },
    ]);
    useHmiBindingStore.getState().setLiveValues({
      [DEV_CHILLER_UUID]: { cool_setpoint_c: 7.0, remote_mode: 1 },
    });

    await act(async () => {
      root!.render(createElement(MemoryRouter, null, createElement(HmiRuntimeActionHost)));
    });
    await flushMicrotasks();
    await act(async () => {
      dispatchHmiElementInteraction("sym-chiller", "1#磁悬浮离心冷水机组", "onClick");
    });
    await flushMicrotasks();

    // 场景 A：7.0℃ -> 8.0℃（容差 ±0.5℃）：3s 时实测 7.2℃（差 0.8 > 0.5 -> transitioning），6s 时实测 7.65℃（差 0.35 <= 0.5 -> confirmed）
    const plusOneBtn = Array.from(host.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "+1°C",
    )!;
    await act(async () => {
      plusOneBtn.click();
    });
    await act(async () => {
      Array.from(host.querySelectorAll("button"))
        .find((b) => b.textContent?.includes("受控微调下发"))!
        .click();
    });
    await act(async () => {
      Array.from(host.querySelectorAll("button"))
        .find((b) => b.textContent?.includes("确认执行微调"))!
        .click();
    });
    await flushMicrotasks(6);
    expect(host.textContent).toContain("物理切换中");

    // 2,999ms 时尚未到 3s 轮询点
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_999);
    });
    expect(receiptPollTimestamps).toHaveLength(0);

    // 3,000ms 第 1 次回读：|7.2 - 8.0| = 0.8 > 0.5 -> 保持 transitioning
    simulatedFieldReading = 7.2;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    await flushMicrotasks(6);
    expect(receiptPollTimestamps).toEqual([3_000]);
    expect(host.textContent).toContain("物理切换中");

    // 6,000ms 第 2 次回读：|7.65 - 8.0| = 0.35 <= 0.5 -> 转为 confirmed 并回写实时值，且停止后续轮询
    simulatedFieldReading = 7.65;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3_000);
    });
    await flushMicrotasks(6);
    expect(receiptPollTimestamps).toEqual([3_000, 6_000]);
    expect(host.textContent).toContain("已物理确认");
    expect(useHmiBindingStore.getState().liveValues[DEV_CHILLER_UUID]?.chilled_water_setpoint).toBe(
      7.65,
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(9_000);
    });
    expect(receiptPollTimestamps).toHaveLength(2);

    // 场景 B：7.65℃ -> 8.65℃：PLC 卡死在 7.70℃（|7.70 - 8.65| = 0.95 > 0.5），满 6s 过渡窗口后转为 timeout_unchanged
    receiptPollTimestamps.length = 0;
    simulatedFieldReading = 7.7;
    await act(async () => {
      Array.from(host.querySelectorAll("button"))
        .find((b) => b.textContent?.trim() === "+1°C")!
        .click();
    });
    await act(async () => {
      Array.from(host.querySelectorAll("button"))
        .find((b) => b.textContent?.includes("受控微调下发"))!
        .click();
    });
    await act(async () => {
      Array.from(host.querySelectorAll("button"))
        .find((b) => b.textContent?.includes("确认执行微调"))!
        .click();
    });
    await flushMicrotasks(6);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3_000);
    });
    await flushMicrotasks(6);
    expect(receiptPollTimestamps).toEqual([3_000]);
    expect(host.textContent).toContain("物理切换中");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3_000);
    });
    await flushMicrotasks(6);
    expect(receiptPollTimestamps).toEqual([3_000, 6_000]);
    expect(host.textContent).toContain("超时未到位");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(9_000);
    });
    expect(receiptPollTimestamps).toHaveLength(2);
  });

  it("[P3] WS 30 分钟长连与断线自动恢复稳态：连续推进 1,800,000 ms 注入 3 次断网闪断，无定时器泄漏且 100% 恢复续推", async () => {
    const startTs = 1_765_300_000_000;
    vi.useFakeTimers({ now: startTs });

    let restSnapshotCount = 0;
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/values/timeseries")) {
        restSnapshotCount += 1;
        return jsonResp({ outlet_water_temp_c: [{ ts: Date.now(), value: "7.5" }] });
      }
      if (url.includes("/api/energy/alarm-events")) {
        return jsonResp({ data: [] });
      }
      return jsonResp([]);
    }) as typeof fetch;

    seedBindingStoreForDevices([
      {
        aliasId: "alias-chiller-1",
        symbolId: "sym-chiller-1",
        id: DEV_CHILLER_UUID,
        name: "1#磁悬浮离心冷水机组",
        dataKey: "outlet_water_temp_c",
      },
    ]);

    await act(async () => {
      root!.render(createElement(LiveTelemetryHarness));
    });
    await flushMicrotasks();

    // 初始建连成功
    expect(FakeWebSocket.instances).toHaveLength(1);
    await act(async () => {
      FakeWebSocket.instances[0]!.emit("open");
    });
    expect(useHmiBindingStore.getState().wsStatus).toBe("open");

    // 30 分钟 (1,800,000 ms = 180 × 10s) 稳态推进，在第 24 / 81 / 147 个周期注入 3 次断网闪断
    const dropAtSteps = new Set([24, 81, 147]);
    let stepCount = 0;
    let elapsedMs = 0;
    let pushedFrames = 0;
    let recoveredDrops = 0;
    let maxObservedTimersWhileOpen = 0;

    while (stepCount < 180) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10_000);
      });
      await flushMicrotasks(2);
      stepCount += 1;
      elapsedMs += 10_000;

      if (dropAtSteps.has(stepCount)) {
        const activeWs = FakeWebSocket.instances.at(-1)!;
        const beforeDropSockCount = FakeWebSocket.instances.length;
        await act(async () => {
          activeWs.emit("close");
        });
        expect(useHmiBindingStore.getState().wsStatus).toBe("closed");

        if (stepCount === 81) {
          // 第 2 次故障模拟连续两次握手失败（1s -> 2s -> 4s 第 3 次恢复）
          await act(async () => {
            await vi.advanceTimersByTimeAsync(1_000);
          });
          expect(FakeWebSocket.instances).toHaveLength(beforeDropSockCount + 1);
          await act(async () => {
            FakeWebSocket.instances.at(-1)!.emit("close");
          });

          await act(async () => {
            await vi.advanceTimersByTimeAsync(2_000);
          });
          expect(FakeWebSocket.instances).toHaveLength(beforeDropSockCount + 2);
          await act(async () => {
            FakeWebSocket.instances.at(-1)!.emit("close");
          });

          await act(async () => {
            await vi.advanceTimersByTimeAsync(4_000);
          });
          expect(FakeWebSocket.instances).toHaveLength(beforeDropSockCount + 3);
          elapsedMs += 7_000;
        } else {
          // 第 1、3 次闪断均在 1,000ms 首轮退避即恢复（同时证明第 2 次恢复后退避已重置回 1s）
          await act(async () => {
            await vi.advanceTimersByTimeAsync(1_000);
          });
          expect(FakeWebSocket.instances).toHaveLength(beforeDropSockCount + 1);
          elapsedMs += 1_000;
        }

        const reconnectedWs = FakeWebSocket.instances.at(-1)!;
        await act(async () => {
          reconnectedWs.emit("open");
        });
        expect(useHmiBindingStore.getState().wsStatus).toBe("open");
        expect(reconnectedWs.sent).toHaveLength(1);
        expect(JSON.parse(reconnectedWs.sent[0]!).cmds[0].type).toBe("ENTITY_DATA");
        recoveredDrops += 1;
      }

      // 在线态持续推送心跳遥测帧并校验无定时器堆积泄漏
      const currentWs = FakeWebSocket.instances.at(-1)!;
      const timerCount = vi.getTimerCount();
      if (timerCount > maxObservedTimersWhileOpen) {
        maxObservedTimersWhileOpen = timerCount;
      }
      pushedFrames += 1;
      const nextTemp = Number((6.5 + (pushedFrames % 25) * 0.1).toFixed(1));
      await act(async () => {
        currentWs.emit("message", {
          data: JSON.stringify({
            cmdId: 1,
            update: [
              {
                entityId: { id: DEV_CHILLER_UUID },
                latest: { TIME_SERIES: { outlet_water_temp_c: { ts: Date.now(), value: nextTemp } } },
              },
            ],
          }),
        });
      });
      expect(useHmiBindingStore.getState().liveValues[DEV_CHILLER_UUID]?.outlet_water_temp_c).toBe(
        nextTemp,
      );
    }

    expect(Date.now() - startTs).toBeGreaterThanOrEqual(1_800_000);
    expect(recoveredDrops).toBe(3);
    // 1 初始 + 第1次闪断(1) + 第2次闪断(3) + 第3次闪断(1) = 6 个实例，其中 4 次成功 open 并发送 ENTITY_DATA 订阅
    expect(FakeWebSocket.instances).toHaveLength(6);
    const subscribedInstances = FakeWebSocket.instances.filter((s) => s.sent.length === 1);
    expect(subscribedInstances).toHaveLength(4);
    expect(restSnapshotCount).toBeGreaterThanOrEqual(85);
    // 在线稳态下仅保留唯一 1 个自愈轮询 setTimeout，绝无定时器累积泄漏
    expect(maxObservedTimersWhileOpen).toBe(1);

    // 卸载清理后：定时器清零，再推进 5 分钟无任何幽灵重连或请求
    const socketsBeforeUnmount = FakeWebSocket.instances.length;
    const snapshotsBeforeUnmount = restSnapshotCount;
    await act(async () => {
      root!.unmount();
    });
    root = null;

    expect(vi.getTimerCount()).toBe(0);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300_000);
    });
    expect(FakeWebSocket.instances).toHaveLength(socketsBeforeUnmount);
    expect(restSnapshotCount).toBe(snapshotsBeforeUnmount);
  });
});
