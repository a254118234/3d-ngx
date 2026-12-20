// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CockpitFlowProvider, type CockpitFlow } from "./CockpitFlow";
import { CockpitLogPanel } from "./CockpitPanelsAdmin";
import {
  CockpitAiPanel,
  CockpitAlarmPanel,
  CockpitMonitorPanel,
  type CockpitSharedPanelProps,
} from "./CockpitPanelsOps";

const siteId = "ea4dfa00-ef35-11f1-ab10-4ba0b32640cd";
const sceneId = "f272f000-ef35-11f1-ab10-4ba0b32640cd";
const carrier3Id = "347d7780-f2bb-11f1-bfd6-d7a5a824d1bc";
const alarmId = "22222222-2222-4222-8222-222222222222";
const rxId = "44444444-4444-4444-8444-444444444444";

describe("三层可观测架构：工况事件、自动告警与AI巡检处方全链路深查", () => {
  let root: Root;
  let node: HTMLDivElement;
  let flow: CockpitFlow;
  let calls: { path: string; qs: URLSearchParams; method: string }[];

  const renderPanel = async (
    Component: typeof CockpitMonitorPanel,
    overrides: Partial<CockpitSharedPanelProps> = {},
  ) => {
    await act(async () => {
      root.render(
        createElement(
          CockpitFlowProvider,
          { value: flow },
          createElement(Component, {
            role: "tenant",
            allowEnergyControl: true,
            siteId,
            sceneId,
            l2Key: "all",
            ...overrides,
          }),
        ),
      );
    });
  };

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    node = document.createElement("div");
    document.body.appendChild(node);
    root = createRoot(node);
    flow = {
      scopeType: "site",
      focus: {},
      go: vi.fn(),
      clearFocus: vi.fn(),
      canVisit: () => true,
    };
    calls = [];

    const incidentsPayload = {
      ok: true,
      summary: {
        totalIncidents: 2,
        openCount: 0,
        recoveredCount: 2,
        eventCount: 1,
        idleGatedCount: 1,
        alarmCount: 1,
        avgRecoveredDurationText: "26分08秒",
      },
      incidents: [
        {
          id: "inc-idle-3",
          recordCategory: "EVENT",
          recordCategoryLabel: "工况事件",
          deviceId: carrier3Id,
          deviceLabel: "天骄科技园-3#开利风冷热泵",
          deviceCategory: "风冷热泵",
          gatewayLabel: "蓝蜂边缘网关-01",
          incidentType: "IDLE_GATED",
          title: "正常待机保载 · 实时能效防零暂停记录",
          state: "RECOVERED",
          stateLabel: "已自动恢复",
          startedAtText: "2026-12-18 19:59:52",
          recoveredAtText: "2026-12-18 20:34:04",
          durationText: "34分12秒",
          affectedKeys: "cop_realtime, scop_realtime",
          rootCause:
            "PLC 水温达标进入恒温待机保载（电功率 < 2kW、进出水温差 0.1°C），边缘网关正常刷新待机帧，能效测点自动暂停写入以防 0 值拉低日均 COP。",
          recoveryEvidence:
            "20:34:04 压缩机重新加载，电功率回升至 41.8 kW，cop_realtime 恢复上报 3.42。",
        },
        {
          id: "inc-link-3",
          recordCategory: "ALARM",
          recordCategoryLabel: "链路告警",
          deviceId: carrier3Id,
          deviceLabel: "天骄科技园-3#开利风冷热泵",
          deviceCategory: "风冷热泵",
          gatewayLabel: "蓝蜂边缘网关-01",
          incidentType: "FAKE_ONLINE",
          title: "网关假在线 · 子设备RS485通讯断流",
          state: "RECOVERED",
          stateLabel: "已自动恢复",
          startedAtText: "2026-12-18 14:10:00",
          recoveredAtText: "2026-12-18 14:28:05",
          durationText: "18分05秒",
          affectedKeys: "全量业务遥测测点",
          rootCause: "边缘网关在线心跳正常，但下挂 RS485 子设备连续 18 分钟无新帧。",
          recoveryEvidence: "14:28:05 串口轮询恢复，首帧功率与水温同步刷新。",
        },
      ],
    };

    const deviceDiagPayload = {
      ok: true,
      device: {
        deviceId: carrier3Id,
        deviceLabel: "天骄科技园-3#开利风冷热泵",
        deviceCategory: "风冷热泵",
        siteName: "天骄科技园",
        serverActive: true,
      },
      gateway: {
        gatewayLabel: "蓝蜂边缘网关-01",
        online: true,
      },
      diagnosis: {
        status: "HEALTHY",
        title: "在线正常",
        severity: "OK",
        explanation:
          "当前全部核心测点与实时能效均在正常刷新周期内，近 24 小时曾发生 1 次正常待机防零暂停并已自动恢复。",
      },
      recentIncidents: incidentsPayload.incidents,
      chainSteps: [
        { step: "1. 平台连接态", status: "OK", summary: "active=true，网关会话正常" },
        { step: "2. 网关链路心跳", status: "OK", summary: "蓝蜂边缘网关-01 在线" },
        { step: "3. 基础遥测新鲜度", status: "OK", summary: "最新帧距今 8秒" },
        { step: "4. 工况与功率负载", status: "OK", summary: "电功率 41.8 kW，制热加载运行中" },
        { step: "5. 衍生能效门控", status: "OK", summary: "cop_realtime=3.42 正常刷新" },
      ],
      keys: [
        {
          key: "cop_realtime",
          label: "实时COP",
          value: "3.42",
          lastUpdateText: "2026-12-18 21:35:10",
          lagSec: 8,
          lagText: "8秒前",
          sampleCount2h: 86,
          range2h: "2.95 ~ 3.58 (Δ0.63)",
          keyState: "DYNAMIC_CHANGING",
          keyStateLabel: "实时变化",
        },
        {
          key: "total_active_power_kw",
          label: "总有功功率",
          value: "41.8",
          lastUpdateText: "2026-12-18 21:35:10",
          lagSec: 8,
          lagText: "8秒前",
          sampleCount2h: 120,
          range2h: "1.10 ~ 44.20 (Δ43.10)",
          keyState: "DYNAMIC_CHANGING",
          keyStateLabel: "实时变化",
        },
      ],
    };

    const recoveredAlarm = {
      id: alarmId,
      originatorId: carrier3Id,
      deviceId: carrier3Id,
      deviceName: "天骄科技园-3#开利风冷热泵",
      siteId,
      siteName: "天骄科技园",
      severity: "WARNING",
      severityText: "预警",
      type: "运行中局部测点异常断更",
      startTs: 1797681592000,
      clearTs: 1797682677000,
      cleared: true,
      acknowledged: true,
      durationSec: 1085,
      durationText: "18分05秒",
      affectedKeys: "leaving_water_temp_c, return_water_temp_c",
      rootCause: "主机处于加载运行态（功率 39.6 kW），但供回水温度传感器测点超时断更。",
      recoveryEvidence: "传感器总线恢复上报，出水温度回读 43.2°C，平台自动清除预警。",
      message: "运行中局部测点异常断更（已自动恢复）",
      actions: { canAck: false, canAssign: false, canClear: false },
    };

    vi.stubGlobal("fetch", async (rawUrl: string, init?: RequestInit) => {
      const [pathOnly = "", rawSearch = ""] = String(rawUrl).split("?");
      const qs = new URLSearchParams(rawSearch);
      const method = (init?.method || "GET").toUpperCase();
      calls.push({ path: pathOnly, qs, method });

      if (pathOnly.endsWith("/api/energy/ai-patrol/diagnostics/incidents")) {
        return Response.json(incidentsPayload);
      }
      if (pathOnly.includes("/api/energy/ai-patrol/diagnostics/device/")) {
        return Response.json(deviceDiagPayload);
      }
      if (pathOnly.endsWith("/api/energy/site-devices")) {
        return Response.json({
          siteId,
          includeDescendants: true,
          data: [{ id: carrier3Id, siteId, label: "天骄科技园-3#开利风冷热泵", type: "风冷热泵" }],
          totalElements: 1,
          hasNext: false,
          truncated: false,
        });
      }
      if (pathOnly.endsWith("/api/energy/control/mode/site")) {
        return Response.json({
          ok: true,
          siteId,
          canSwitch: true, allowRemoteSwitch: true,
          eStopActive: false,
          effectiveMode: "ADVISORY",
        });
      }
      if (pathOnly.endsWith("/api/energy/ai-patrol/tuning-specs")) {
        return Response.json({
          specs: [{ key: "water", safeMin: 35, safeMax: 50, label: "供水温度设定" }],
        });
      }
      if (pathOnly.endsWith("/api/entitiesQuery/find")) {
        return Response.json({
          data: [
            {
              entityId: { entityType: "DEVICE", id: carrier3Id },
              latest: {
                TIME_SERIES: {
                  sys_run_state: { ts: Date.now(), value: "1" },
                  power_total: { ts: Date.now(), value: "41.8" },
                },
              },
            },
          ],
        });
      }
      if (pathOnly.endsWith("/api/energy/alarm-events")) {
        return Response.json({
          tab: qs.get("tab") || "all",
          page: 0,
          totalElements: 1,
          hasNext: false,
          data: [recoveredAlarm],
        });
      }
      if (pathOnly.endsWith(`/api/energy/alarm-events/${alarmId}`)) {
        return Response.json(recoveredAlarm);
      }
      if (pathOnly.includes("/api/energy/ai-patrol/overview")) {
        return Response.json({
          ok: true,
          readOnly: true,
          snapshotComplete: true,
          foundationIssues: [],
          prescriptions: [
            {
              id: rxId,
              siteId,
              deviceId: carrier3Id,
              deviceName: "天骄科技园-3#开利风冷热泵",
              title: "过渡季热水设定温度偏高节能下调",
              paramKey: "water",
              paramLabel: "供水温度设定",
              currentVal: 46,
              recommendedVal: 43.5,
              unit: "°C",
              estSavingKwhMonth: 620,
              estSavingYuanMonth: 496,
              status: "pending",
              remoteControllable: true,
            },
          ],
        });
      }
      return Response.json({});
    });
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    node.remove();
    vi.unstubAllGlobals();
  });

  it("日志 > 工况与链路事件：清晰区分正常待机防零事件与链路断流，并联动展示单设备五步链路与测点明细", async () => {
    await renderPanel(CockpitLogPanel as unknown as typeof CockpitMonitorPanel, {
      l2Key: "events",
    });

    expect(node.querySelector('[data-testid="cockpit-log-operational-events"]')).not.toBeNull();
    expect(node.textContent).toContain("天骄科技园-3#开利风冷热泵");
    expect(node.textContent).toContain("正常待机 · 能效暂停记录（非故障）");
    expect(node.textContent).toContain("34分12秒");
    expect(node.textContent).toContain("cop_realtime, scop_realtime");
    const eventCopy = node.querySelector('[data-testid="operational-event-plain-copy"]');
    expect(eventCopy?.textContent).toContain("正常保温待机状态");
    expect(eventCopy?.textContent).not.toContain("【白话解读】");
    expect(node.querySelector('[data-testid="operational-event-tech-copy"]')).toBeNull();
    expect(eventCopy?.querySelector('[data-testid="tech-help-icon"]')?.getAttribute("title")).toContain("20:34:04 压缩机重新加载");

    // 右侧自动加载当前选中事件设备的五步链路体检与全量测点刷新时差表
    expect(node.querySelector('[data-testid="cockpit-device-diagnostic-trace"]')).not.toBeNull();
    expect(node.textContent).toContain("蓝蜂边缘网关-01");
    expect(node.textContent).toContain("2.95 ~ 3.58 (Δ0.63)");

    // 切换分类筛选到「仅工况事件（正常待机）」
    const eventOnlyBtn = Array.from(node.querySelectorAll("button")).find(
      (b) => b.textContent === "仅工况事件（正常待机）",
    );
    expect(eventOnlyBtn).toBeDefined();
    await act(async () => {
      eventOnlyBtn!.click();
    });
    expect(node.textContent).toContain("34分12秒");
    expect(node.textContent).not.toContain("18分05秒");
  });

  it("报警管理：展示自动恢复告警的持续时长、成因诊断与恢复实证，并按需展开测点与事件深查", async () => {
    await renderPanel(CockpitAlarmPanel, { l2Key: "history" });

    expect(node.textContent).toContain("运行中局部测点异常断更");
    expect(node.textContent).toContain("已恢复 · 持续 18分05秒");
    expect(node.textContent).toContain("leaving_water_temp_c, return_water_temp_c");
    const alarmCopy = node.querySelector('[data-testid="alarm-plain-copy"]');
    expect(alarmCopy?.textContent).not.toContain("【白话解读】");
    expect(alarmCopy?.textContent).not.toContain("【处理建议】");
    expect(node.querySelector('[data-testid="alarm-incident-evidence"]')).toBeNull();
    const alarmTip = alarmCopy?.querySelector('[data-testid="tech-help-icon"]')?.getAttribute("title") ?? "";
    expect(alarmTip).toContain("成因诊断");
    expect(alarmTip).toContain("出水温度回读 43.2°C");

    // 未点击深查前不主动请求单设备诊断接口
    expect(calls.some((c) => c.path.includes("/diagnostics/device/"))).toBe(false);

    const traceBtn = node.querySelector<HTMLButtonElement>('[data-testid="alarm-open-trace-btn"]');
    expect(traceBtn).not.toBeNull();
    await act(async () => {
      traceBtn!.click();
    });

    expect(calls.some((c) => c.path.endsWith(`/diagnostics/device/${carrier3Id}`))).toBe(true);
    expect(node.querySelector('[data-testid="cockpit-device-diagnostic-trace"]')).not.toBeNull();
    expect(node.textContent).toContain("实时COP");
  });

  it("运行监控与AI智控：支持一键展开单设备测点与事件深查，并可跳转至工况事件台账", async () => {
    await renderPanel(CockpitMonitorPanel, { l2Key: "all" });
    expect(calls.some((c) => c.path.includes("/diagnostics/device/"))).toBe(false);

    const monitorTraceBtn = node.querySelector<HTMLButtonElement>(
      '[data-testid="monitor-open-trace-btn"]',
    );
    expect(monitorTraceBtn).not.toBeNull();
    await act(async () => {
      monitorTraceBtn!.click();
    });
    expect(node.querySelector('[data-testid="cockpit-device-diagnostic-trace"]')).not.toBeNull();

    const eventJumpBtn = Array.from(node.querySelectorAll("button")).find(
      (b) => b.textContent === "工况事件",
    );
    expect(eventJumpBtn).toBeDefined();
    await act(async () => {
      eventJumpBtn!.click();
    });
    expect(flow.go).toHaveBeenCalledWith("log", "events", { deviceId: carrier3Id });

    // 验证 AI智控处方默认展示白话，并通过问号图标 hover 提示技术依据与方案
    await renderPanel(CockpitAiPanel, { l2Key: "prescriptions" });
    const aiCopy = node.querySelector('[data-testid="ai-patrol-plain-copy"]');
    expect(aiCopy).not.toBeNull();
    expect(aiCopy?.textContent).not.toContain("【白话解读】");
    expect(aiCopy?.textContent).not.toContain("【白话建议】");
    expect(node.querySelector('[data-testid="ai-patrol-tech-copy"]')).toBeNull();
    expect(aiCopy?.querySelectorAll('[data-testid="tech-help-icon"]').length).toBeGreaterThanOrEqual(1);
    const aiTraceBtn = node.querySelector<HTMLButtonElement>('[data-testid="ai-open-trace-btn"]');
    expect(aiTraceBtn).not.toBeNull();
    await act(async () => {
      aiTraceBtn!.click();
    });
    expect(node.querySelector('[data-testid="cockpit-device-diagnostic-trace"]')).not.toBeNull();
  });
});
