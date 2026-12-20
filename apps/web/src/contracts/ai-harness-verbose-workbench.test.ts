// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CockpitAiHarnessWorkbench } from "../features/cockpit/CockpitAiHarnessWorkbench";
import { CockpitBigScreenHud } from "../features/cockpit/CockpitBigScreenHud";

const TIANJIAO_CUSTOMER_ID = "fd8adcb0-ef34-11f1-ab10-4ba0b32640cd";
const TIANJIAO_SITE_ID = "ea4dfa00-ef35-11f1-ab10-4ba0b32640cd";
const TIANJIAO_SCENE_ID = "7ab70310-ef37-11f1-ab10-4ba0b32640cd";
const CHILLER_6_ID = "38095d60-f2bb-11f1-bfd6-d7a5a824d1bc";

function encodeSseEvents(events: Array<{ event: string; data: unknown }>): string {
  return events
    .map((e) => `event: ${e.event}\ndata: ${JSON.stringify(e.data)}\n\n`)
    .join("");
}

describe("平台级可插拔 DeepSeek Energy AI Harness (Verbose 模式 + 五页签算子检查器 + 天骄科技园三维联动)", () => {
  const fetchMock = vi.fn();
  let liveFeedTurns: Record<string, unknown>[];
  let container: HTMLDivElement;
  let root: Root | null = null;

  const mount = async (el: ReactElement) => {
    await act(async () => {
      if (!root) {
        root = createRoot(container);
      }
      root.render(el);
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
  };

  beforeEach(() => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true;
    container = document.createElement("div");
    document.body.appendChild(container);

    liveFeedTurns = [];

    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method || "GET").toUpperCase();

      if (url.includes("/api/energy/visible-sites")) {
        return new Response(
          JSON.stringify({
            restricted: false,
            assets: [
              {
                id: TIANJIAO_SITE_ID,
                label: "天骄科技园",
                customerId: TIANJIAO_CUSTOMER_ID,
                energyIsSite: true,
              },
            ],
          }),
          { status: 200 },
        );
      }

      if (url.includes("/api/energy/site-devices")) {
        return Response.json({ siteId: TIANJIAO_SITE_ID, includeDescendants:true, totalElements:1,
          data:[{ id: CHILLER_6_ID, siteId: TIANJIAO_SITE_ID }] });
      }
      if (url.includes("/api/energy/control/mode/site")) {
        return Response.json({siteId: TIANJIAO_SITE_ID, ok:true, effectiveMode:"ADVISORY", canSwitch:true, allowRemoteSwitch:true, eStopActive:false});
      }
      if (url.includes("/api/energy/ai-harness/models")) {
        return new Response(
          JSON.stringify({
            tbConfigured: true,
            defaultModelId: "tb-ds-reasoner-01",
            models: [
              {
                id: "tb-ds-reasoner-01",
                name: "DeepSeek Reasoner (深度思考)",
                provider: "DEEPSEEK (TB OpenAI)",
                modelId: "deepseek-reasoner",
                apiKeyConfigured: true,
                supportsThinking: true,
              },
              {
                id: "tb-ds-chat-02",
                name: "DeepSeek Chat (快速巡检)",
                provider: "DEEPSEEK (TB OpenAI)",
                modelId: "deepseek-chat",
                apiKeyConfigured: true,
                supportsThinking: true,
              },
            ],
            plugins: [
              { pluginId: "topology-telemetry", displayName: "通用拓扑与设备遥测", tools: [] },
              { pluginId: "patrol-health", displayName: "六阶巡检与影子账本", tools: [] },
              { pluginId: "forecast-billing", displayName: "气象预测与分时账单", tools: [] },
              { pluginId: "control-prescription", displayName: "智能调控处方与五道护栏", tools: [] },
            ],
          }),
          { status: 200 },
        );
      }

      if (url.includes("/api/energy/ai-harness/sessions") && !url.includes("/sessions/")) {
        if (method === "POST") {
          return new Response(
            JSON.stringify({
              id: "sess-chat-01",
              customerId: TIANJIAO_CUSTOMER_ID,
              siteId: TIANJIAO_SITE_ID,
              channel: "FREE_CHAT",
              title: "天骄科技园 · 诊断会话",
              pinned: false,
              createdTime: 1765590000000,
              updatedTime: 1765590000000,
            }),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify({
            siteId: TIANJIAO_SITE_ID,
            siteName: "天骄科技园",
            customerId: TIANJIAO_CUSTOMER_ID,
            sessions: [
              {
                id: "sess-live-feed-01",
                customerId: TIANJIAO_CUSTOMER_ID,
                siteId: TIANJIAO_SITE_ID,
                channel: "LIVE_FEED",
                title: "天骄科技园 · 定时巡检与智能调控主频道",
                pinned: true,
                createdTime: 1765580000000,
                updatedTime: 1765585000000,
              },
            ],
          }),
          { status: 200 },
        );
      }

      if (url.endsWith("/api/energy/ai-harness/sessions/sess-live-feed-01") && method === "GET") {
        return new Response(
          JSON.stringify({
            id: "sess-live-feed-01",
            customerId: TIANJIAO_CUSTOMER_ID,
            siteId: TIANJIAO_SITE_ID,
            channel: "LIVE_FEED",
            title: "天骄科技园 · 定时巡检与智能调控主频道",
            pinned: true,
            createdTime: 1765580000000,
            updatedTime: 1765585000000,
            turns: liveFeedTurns,
          }),
          { status: 200 },
        );
      }

      if (url.includes("/stream") && method === "POST") {
        const ssePayload = encodeSseEvents([
          {
            event: "turn.started",
            data: {
              sessionId: "sess-live-feed-01",
              turnId: "turn-tj-01",
              turnSeq: 1,
              triggerSource: "USER_CHAT",
              modelName: "deepseek-reasoner",
              thinkingEnabled: true,
            },
          },
          {
            event: "context.injected",
            data: {
              id: "ctx-tj-01",
              kind: "context",
              title: "项目空间上下文已挂载 · 天骄科技园 · 控制态 ASSISTED · 激活 4 个业务技能插件",
              snapshot: { siteName: "天骄科技园", controlMode: "ASSISTED" },
              timestamp: 1765590001000,
            },
          },
          {
            event: "reasoning.delta",
            data: {
              rowId: "think-step-1",
              stepIndex: 1,
              delta: "正在读取天骄科技园 9 台开利 30RQ130VHS 模块机实时负载与总有功功率...",
              elapsedMs: 620,
            },
          },
          {
            event: "reasoning.done",
            data: {
              id: "think-step-1",
              kind: "reasoning",
              stepIndex: 1,
              text: "正在读取天骄科技园 9 台开利 30RQ130VHS 模块机实时负载与总有功功率，并核查 6# 模块机出水设定微调空间。",
              durationMs: 1240,
              charCount: 52,
            },
          },
          {
            event: "tool.completed",
            data: {
              id: "tool-call-01",
              kind: "tool",
              callId: "call_01",
              pluginId: "topology-telemetry",
              pluginName: "通用拓扑与设备遥测",
              toolName: "get_site_topology_and_kpi",
              toolTitle: "读取项目空间拓扑与实时总览 KPI",
              status: "SUCCESS",
              summary: "天骄科技园 · 主机 7/9 运行 · 总电功率 202.4 kW · 供热 599.1 kW · SCOP 2.96",
              payload: { includeSubAssets: true },
              result: {
                totalElectricPowerKw: 202.4,
                hostGroupElectricPowerKw: 167.1,
                totalThermalOutputKw: 599.1,
                hostGroupCop: 3.59,
                systemScop: 2.96,
              },
              schema: { type: "object", properties: { includeSubAssets: { type: "boolean" } } },
              startedAt: 1765590002000,
              durationMs: 26,
            },
          },
          {
            event: "prescription.created",
            data: {
              id: "presc-tj-06",
              turnId: "turn-tj-01",
              sessionId: "sess-live-feed-01",
              siteId: TIANJIAO_SITE_ID,
              deviceId: CHILLER_6_ID,
              deviceName: "6# 开利风冷涡旋模块机",
              paramKey: "heating_water_setpoint",
              paramLabel: "供暖热水出水温度设定",
              unit: "℃",
              currentValue: 45.0,
              targetValue: 44.0,
              expectedSavingKw: 6.8,
              expectedSavingYuanPerHour: 4.9,
              guardrailPassed: true,
              reason: "6# 模块机当前压缩机压比偏高，结合热惯性滑行温和回调 1.0℃ 可提升 COP 至甜点区",
              status: "PENDING_APPROVAL",
              createdTime: 1765590003000,
            },
          },
          {
            event: "assistant.delta",
            data: {
              delta:
                "### 天骄科技园冷热源机群诊断结论\n\n1. 全园实时电功率 **202.4 kW**、制热量 **599.1 kW**，冷热源主机群 **COP 3.59**，计入输配水泵后的全园综合 **SCOP 2.96**。",
            },
          },
          {
            event: "turn.completed",
            data: {
              turnId: "turn-tj-01",
              sessionId: "sess-live-feed-01",
              assistantMarkdown:
                "### 天骄科技园冷热源机群诊断结论\n\n1. 全园实时电功率 **202.4 kW**、制热量 **599.1 kW**，冷热源主机群 **COP 3.59**，计入输配水泵后的全园综合 **SCOP 2.96**。",
              processRows: [
                {
                  id: "ctx-tj-01",
                  kind: "context",
                  title: "项目空间上下文已挂载 · 天骄科技园 · 控制态 ASSISTED · 激活 4 个业务技能插件",
                  snapshot: { siteName: "天骄科技园", controlMode: "ASSISTED" },
                  timestamp: 1765590001000,
                },
                {
                  id: "think-step-1",
                  kind: "reasoning",
                  stepIndex: 1,
                  text: "正在读取天骄科技园 9 台开利 30RQ130VHS 模块机实时负载与总有功功率，并核查 6# 模块机出水设定微调空间。",
                  durationMs: 1240,
                  charCount: 52,
                },
                {
                  id: "tool-call-01",
                  kind: "tool",
                  callId: "call_01",
                  pluginId: "topology-telemetry",
                  pluginName: "通用拓扑与设备遥测",
                  toolName: "get_site_topology_and_kpi",
                  toolTitle: "读取项目空间拓扑与实时总览 KPI",
                  status: "SUCCESS",
                  summary: "天骄科技园 · 主机 7/9 运行 · 总电功率 202.4 kW · 供热 599.1 kW · SCOP 2.96",
                  payload: { includeSubAssets: true },
                  result: {
                    totalElectricPowerKw: 202.4,
                    hostGroupCop: 3.59,
                    systemScop: 2.96,
                  },
                  schema: { type: "object", properties: { includeSubAssets: { type: "boolean" } } },
                  startedAt: 1765590002000,
                  durationMs: 26,
                },
              ],
              sceneActions: [
                {
                  type: "focus-3d-device",
                  deviceId: CHILLER_6_ID,
                  deviceName: "6# 开利风冷涡旋模块机",
                  label: "三维定位 · 6# 开利风冷涡旋模块机",
                },
              ],
              prescriptions: [
                {
                  id: "presc-tj-06",
                  turnId: "turn-tj-01",
                  sessionId: "sess-live-feed-01",
                  siteId: TIANJIAO_SITE_ID,
                  deviceId: CHILLER_6_ID,
                  deviceName: "6# 开利风冷涡旋模块机",
                  paramKey: "heating_water_setpoint",
                  paramLabel: "供暖热水出水温度设定",
                  unit: "℃",
                  currentValue: 45.0,
                  targetValue: 44.0,
                  expectedSavingKw: 6.8,
                  expectedSavingYuanPerHour: 4.9,
                  guardrailPassed: true,
                  reason: "6# 模块机当前压缩机压比偏高，结合热惯性滑行温和回调 1.0℃ 可提升 COP 至甜点区",
                  status: "PENDING_APPROVAL",
                  createdTime: 1765590003000,
                },
              ],
              usage: {
                ttftMs: 280,
                durationMs: 1650,
                promptTokens: 640,
                reasoningTokens: 210,
                completionTokens: 185,
                cacheHitPct: 75.0,
                tokensPerSec: 48.2,
                engineMode: "DEEPSEEK_LIVE",
              },
            },
          },
        ]);

        liveFeedTurns.push({
          id: "turn-tj-01",
          turnSeq: 1,
          triggerSource: "USER_CHAT",
          userPrompt: "诊断天骄科技园 9 台开利模块机并给出调控建议",
          modelName: "deepseek-reasoner",
          thinkingEnabled: true,
          status: "COMPLETED",
          processRows: [
            {
              id: "ctx-tj-01",
              kind: "context",
              title: "项目空间上下文已挂载 · 天骄科技园 · 控制态 ASSISTED · 激活 4 个业务技能插件",
              snapshot: { siteName: "天骄科技园", controlMode: "ASSISTED" },
              timestamp: 1765590001000,
            },
            {
              id: "think-step-1",
              kind: "reasoning",
              stepIndex: 1,
              text: "正在读取天骄科技园 9 台开利 30RQ130VHS 模块机实时负载与总有功功率，并核查 6# 模块机出水设定微调空间。",
              durationMs: 1240,
              charCount: 52,
            },
            {
              id: "tool-call-01",
              kind: "tool",
              callId: "call_01",
              pluginId: "topology-telemetry",
              pluginName: "通用拓扑与设备遥测",
              toolName: "get_site_topology_and_kpi",
              toolTitle: "读取项目空间拓扑与实时总览 KPI",
              status: "SUCCESS",
              summary: "天骄科技园 · 主机 7/9 运行 · 总电功率 202.4 kW · 供热 599.1 kW · SCOP 2.96",
              payload: { includeSubAssets: true },
              result: { totalElectricPowerKw: 202.4, hostGroupCop: 3.59, systemScop: 2.96 },
              schema: { type: "object", properties: { includeSubAssets: { type: "boolean" } } },
              startedAt: 1765590002000,
              durationMs: 26,
            },
          ],
          assistantMarkdown:
            "### 天骄科技园冷热源机群诊断结论\n\n1. 全园实时电功率 **202.4 kW**、制热量 **599.1 kW**，冷热源主机群 **COP 3.59**，计入输配水泵后的全园综合 **SCOP 2.96**。",
          sceneActions: [
            {
              type: "focus-3d-device",
              deviceId: CHILLER_6_ID,
              deviceName: "6# 开利风冷涡旋模块机",
              label: "三维定位 · 6# 开利风冷涡旋模块机",
            },
          ],
          prescriptions: [
            {
              id: "presc-tj-06",
              turnId: "turn-tj-01",
              sessionId: "sess-live-feed-01",
              siteId: TIANJIAO_SITE_ID,
              deviceId: CHILLER_6_ID,
              deviceName: "6# 开利风冷涡旋模块机",
              paramKey: "heating_water_setpoint",
              paramLabel: "供暖热水出水温度设定",
              unit: "℃",
              currentValue: 45.0,
              targetValue: 44.0,
              expectedSavingKw: 6.8,
              expectedSavingYuanPerHour: 4.9,
              guardrailPassed: true,
              reason: "6# 模块机当前压缩机压比偏高，结合热惯性滑行温和回调 1.0℃ 可提升 COP 至甜点区",
              status: "PENDING_APPROVAL",
              createdTime: 1765590003000,
            },
          ],
          usage: {
            ttftMs: 280,
            durationMs: 1650,
            promptTokens: 640,
            reasoningTokens: 210,
            completionTokens: 185,
            cacheHitPct: 75.0,
            tokensPerSec: 48.2,
            engineMode: "DEEPSEEK_LIVE",
          },
          createdTime: 1765590000000,
          completedTime: 1765590004000,
        });

        return new Response(ssePayload, {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        });
      }

      if (url.includes("/api/energy/ai-harness/triggers/run") && method === "POST") {
        const parsedBody = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
        const trigSrc = String(parsedBody.triggerSource || "CRON_PATROL");
        liveFeedTurns.push({
          id: "turn-cron-02",
          turnSeq: liveFeedTurns.length + 1,
          triggerSource: trigSrc,
          triggerLabel: "自动化六阶定时巡检归因 · 12:00",
          userPrompt: "执行天骄科技园 2 小时例行六阶自动化巡检与影子节费归因",
          modelName: "deepseek-chat",
          thinkingEnabled: true,
          status: "COMPLETED",
          processRows: [
            {
              id: "think-cron-1",
              kind: "reasoning",
              stepIndex: 1,
              text: "例行巡检：核验 9 台模块机鲜活度与影子节电 ¥241.53/天。",
              durationMs: 540,
              charCount: 29,
            },
          ],
          assistantMarkdown: "例行六阶巡检完成：9 台模块机遥测鲜活率 100%，近 24h 影子节费 **¥241.53**。",
          sceneActions: [],
          prescriptions: [],
          createdTime: 1765590100000,
        });
        return new Response(
          JSON.stringify({
            turnId: "turn-cron-02",
            sessionId: "sess-live-feed-01",
            assistantMarkdown: "例行六阶巡检完成",
            processRows: [],
            sceneActions: [],
            prescriptions: [],
            usage: {},
          }),
          { status: 200 },
        );
      }

      if (url.includes("/api/energy/ai-harness/prescriptions/presc-tj-06/approve")) {
        return new Response(
          JSON.stringify({
            id: "presc-tj-06",
            deviceId: CHILLER_6_ID,
            deviceName: "6# 开利风冷涡旋模块机",
            paramKey: "heating_water_setpoint",
            paramLabel: "供暖热水出水温度设定",
            unit: "℃",
            currentValue: 45.0,
            targetValue: 44.0,
            expectedSavingKw: 6.8,
            expectedSavingYuanPerHour: 4.9,
            guardrailPassed: true,
            reason: "6# 模块机当前压缩机压比偏高",
            status: "APPROVED_EXECUTED",
            executionReceipt: { receiptState: "transitioning", commandId: "test-command" },
            decidedBy: "tenant@nyws.com.cn",
            createdTime: 1765590003000,
          }),
          { status: 200 },
        );
      }

      return new Response(JSON.stringify({ ok: true, data: [], items: [], prescriptions: [] }), {
        status: 200,
      });
    });

    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root?.unmount();
      });
      root = null;
    }
    container.remove();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("完整渲染 TB DeepSeek 模型选择器、Verbose/Compact 双模式轨迹、五页签算子检查器与五道护栏处方审批", async () => {
    const onFocus3dDevice = vi.fn();

    await mount(
      createElement(CockpitAiHarnessWorkbench, {
        role: "tenant",
        allowEnergyControl: true,
        siteId: TIANJIAO_SITE_ID,
        siteName: "天骄科技园",
        customerId: TIANJIAO_CUSTOMER_ID,
        sceneId: TIANJIAO_SCENE_ID,
        layoutMode: "stage",
        onFocus3dDevice,
      }),
    );

    // 1. 顶部 TB 模型下拉框加载出 DeepSeek Reasoner 与 DeepSeek Chat，且左侧挂载 4 个业务插件徽标
    const modelSel = container.querySelector(
      "[data-testid=\"harness-model-select\"]",
    ) as HTMLSelectElement;
    expect(modelSel).not.toBeNull();
    expect(modelSel.textContent).toContain("DeepSeek Reasoner (深度思考)");
    expect(modelSel.textContent).toContain("DeepSeek Chat (快速巡检)");
    expect(container.textContent).toContain("通用拓扑与设备遥测");
    expect(container.textContent).toContain("智能调控处方与五道护栏");

    // 2. 点击天骄科技园快捷诊断胶囊发起 SSE 流式多跳推演
    const quickChip = container.querySelector(
      "[data-testid=\"harness-quick-prompt-0\"]",
    ) as HTMLButtonElement;
    expect(quickChip).not.toBeNull();
    await act(async () => {
      quickChip.click();
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    // 3. Verbose 模式下：CONTEXT、REASONING 深度思考块、TOOL 轨迹行在完成后常驻可见，且零 <pre> 标签
    expect(container.querySelector("[data-testid=\"harness-context-row\"]")).not.toBeNull();
    const reasoningBody = container.querySelector("[data-testid=\"harness-reasoning-body\"]");
    expect(reasoningBody).not.toBeNull();
    expect(reasoningBody?.textContent).toContain("9 台开利 30RQ130VHS 模块机");

    // 4. 展开 TOOL 行验证官方五页签算子检查器：Summary | Payload | Result | Schema | Timing
    const toolRowBtn = container.querySelector(
      "[data-testid=\"harness-tool-row\"] button",
    ) as HTMLButtonElement;
    expect(toolRowBtn).not.toBeNull();
    await act(async () => {
      toolRowBtn.click();
    });
    expect(container.querySelector("[data-testid=\"harness-tool-inspector\"]")).not.toBeNull();
    for (const tabKey of ["summary", "payload", "result", "schema", "timing"]) {
      const tabBtn = container.querySelector(
        `[data-testid="harness-tool-tab-${tabKey}"]`,
      ) as HTMLButtonElement;
      expect(tabBtn).not.toBeNull();
      await act(async () => {
        tabBtn.click();
      });
    }
    await act(async () => {
      (
        container.querySelector("[data-testid=\"harness-tool-tab-result\"]") as HTMLButtonElement
      ).click();
    });
    expect(container.textContent).toContain("202.4");
    expect(container.textContent).toContain("3.59");
    expect(container.querySelector("pre")).toBeNull();

    // 5. 切换到 Compact 模式：过程轨迹折叠为单行摘要胶囊，但 Assistant 结论与调控处方卡绝不隐藏！
    await act(async () => {
      (
        container.querySelector("[data-testid=\"harness-mode-compact\"]") as HTMLButtonElement
      ).click();
    });
    expect(container.querySelector("[data-testid=\"harness-compact-pill\"]")).not.toBeNull();
    expect(container.querySelector("[data-testid=\"harness-assistant-reply\"]")?.textContent).toContain(
      "SCOP 2.96",
    );
    expect(container.querySelector("[data-testid=\"harness-prescription-card\"]")).not.toBeNull();

    // 6. 点击三维定位胶囊触发 6# 开利模块机三维镜头飞跃
    await act(async () => {
      (
        container.querySelector("[data-testid=\"harness-3d-focus-chip\"]") as HTMLButtonElement
      ).click();
    });
    expect(onFocus3dDevice).toHaveBeenCalledWith(CHILLER_6_ID, "6# 开利风冷涡旋模块机");

    // 7. 批准后仍需按回执核对结果。
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    await act(async () => {
      (container.querySelector('[data-testid="harness-presc-approve"]') as HTMLButtonElement).click();
    });
    expect(container.textContent).not.toContain("审批已记录");
    await act(async () => {
      (
        container.querySelector("[data-testid=\"harness-presc-approve\"]") as HTMLButtonElement
      ).click();
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(confirm).toHaveBeenCalledTimes(2);
    confirm.mockRestore();
    expect(container.textContent).toContain("审批已记录 · 等待回读");
    expect(container.textContent).not.toContain("已受控下发记入轨迹");
  });

  it("支持非人工 CRON_PATROL 独立高对比边框触发通知卡，且只读观察员 (viewer) 严格禁用处方批准按钮", async () => {
    const onSceneCommand = vi.fn();

    // Viewers can read historical runs but cannot create new recommendations.
    liveFeedTurns.push({
      id:"turn-tj-01",turnSeq:1, triggerSource:"CRON_PATROL", status:"COMPLETED",
      createdTime:1765590100000, modelName:"deepseek-chat", processRows:[], sceneActions:[],
      userPrompt:"巡检", assistantMarkdown:"本轮测算 ¥241.53",
          prescriptions: [
            {
              id: "presc-tj-06",
              turnId: "turn-tj-01",
              sessionId: "sess-live-feed-01",
              siteId: TIANJIAO_SITE_ID,
              deviceId: CHILLER_6_ID,
              deviceName: "6# 开利风冷涡旋模块机",
              paramKey: "heating_water_setpoint",
              paramLabel: "供暖热水出水温度设定",
              unit: "℃",
              currentValue: 45.0,
              targetValue: 44.0,
              expectedSavingKw: 6.8,
              expectedSavingYuanPerHour: 4.9,
              guardrailPassed: true,
              reason: "6# 模块机当前压缩机压比偏高，结合热惯性滑行温和回调 1.0℃ 可提升 COP 至甜点区",
              status: "PENDING_APPROVAL",
              createdTime: 1765590003000,
            },
          ],
    });
    await mount(
      createElement(CockpitBigScreenHud, {
        sceneTitle: "天骄科技园三维智慧能源总览",
        customerId: TIANJIAO_CUSTOMER_ID,
        role: "customer",
        authority: "CUSTOMER_USER",
        roleProfile: {
          energyRole: "viewer",
          allowEnergyControl: false,
          restricted: true,
          visibleSiteIds: [TIANJIAO_SITE_ID],
        },
        onSceneCommand,
        sceneMeta: {
          sceneId: TIANJIAO_SCENE_ID,
          title: "天骄科技园三维智慧能源总览",
          siteId: TIANJIAO_SITE_ID,
          customerId: TIANJIAO_CUSTOMER_ID,
          wsOnline: true,
        },
      }),
    );

    // 只读入口进入巡检记录，避免会话接口自动创建频道。
    const drawerToggle = container.querySelector(
      "[data-testid=\"cockpit-ai-harness-drawer-toggle\"]",
    ) as HTMLButtonElement;
    expect(drawerToggle).not.toBeNull();
    await act(async () => {
      drawerToggle.click();
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(container.querySelector('[data-testid="cockpit-stage-ai"]')).not.toBeNull();
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes("/ai-harness/sessions"))).toBe(false);

    // The standalone transcript viewer also guards every mutation.
    await mount(createElement(CockpitAiHarnessWorkbench, {
      role: "viewer", allowEnergyControl: false, siteId: TIANJIAO_SITE_ID, siteName: "天骄科技园",
      customerId: TIANJIAO_CUSTOMER_ID, sceneId: TIANJIAO_SCENE_ID, layoutMode: "drawer",
      onFocus3dDevice: (deviceId, deviceName) => onSceneCommand("focus-device", { deviceId, deviceName }),
    }));

    expect(container.querySelector<HTMLTextAreaElement>('[data-testid="harness-composer-input"]')?.disabled).toBe(true);
    expect(container.querySelector<HTMLButtonElement>('[data-testid="harness-trigger-patrol"]')?.disabled).toBe(true);

    const approveBtn = container.querySelector(
      "[data-testid=\"harness-presc-approve\"]",
    ) as HTMLButtonElement;
    expect(approveBtn).not.toBeNull();
    expect(approveBtn.disabled).toBe(true);

    // 点击处方卡上的「三维定位设备」驱动 HUD 向 3D 引擎下发 focus-device 指令
    await act(async () => {
      (
        container.querySelector("[data-testid=\"harness-presc-focus-3d\"]") as HTMLButtonElement
      ).click();
    });
    expect(onSceneCommand).toHaveBeenCalledWith("focus-device", {
      deviceId: CHILLER_6_ID,
      deviceName: "6# 开利风冷涡旋模块机",
    });

    const nonHumanNotice = container.querySelector("[data-testid=\"harness-nonhuman-notice\"]");
    expect(nonHumanNotice).not.toBeNull();
    expect(nonHumanNotice?.textContent).toContain("CRON_PATROL");
    expect(container.textContent).toContain("¥241.53");
  });

  it("本地开发显式开启演示且路由未挂载 (HTTP 406) 时直连 TB 配置的 deepseek-reasoner 原生 SSE，实时展示思维链逐字流式光标、多跳同轮 reasoning_content 回传与自回归逐字结论", async () => {
    vi.stubEnv("VITE_COCKPIT_DEMO", "true");
    const TB_REASONER_UUID = "76b6c700-f6cb-11f1-85e7-79df5a633743";
    const capturedDeepSeekBodies: Array<Record<string, unknown>> = [];

    let releaseHop1Cot!: () => void;
    const hop1CotGate = new Promise<void>((r) => {
      releaseHop1Cot = r;
    });

    let releaseHop2Answer!: () => void;
    const hop2AnswerGate = new Promise<void>((r) => {
      releaseHop2Answer = r;
    });

    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);

      // 模拟 guard-server 尚未重启：所有 /api/energy/ai-harness/* 返回 HTTP 406
      if (url.includes("/api/energy/ai-harness/")) {
        return new Response(JSON.stringify({ status: 406, message: "Not Acceptable" }), {
          status: 406,
          headers: { "Content-Type": "application/json" },
        });
      }

      if (url.includes("/api/ai/model?pageSize=")) {
        return new Response(
          JSON.stringify({
            data: [
              {
                id: { id: TB_REASONER_UUID },
                name: "DeepSeek Reasoner (深度思考)",
                configuration: {
                  provider: "OPENAI",
                  modelId: "deepseek-reasoner",
                },
              },
            ],
          }),
          { status: 200 },
        );
      }

      if (url.includes(`/api/ai/model/${TB_REASONER_UUID}`)) {
        return new Response(
          JSON.stringify({
            id: { id: TB_REASONER_UUID },
            name: "DeepSeek Reasoner (深度思考)",
            configuration: {
              provider: "OPENAI",
              modelId: "deepseek-reasoner",
              maxOutputTokens: 8192,
              providerConfig: {
                baseUrl: "https://mock-ds.local/v1",
                apiKey: "ds-unit-test-bearer",
              },
            },
          }),
          { status: 200 },
        );
      }

      if (url.includes("/api/energy/scope-summary")) {
        return new Response(
          JSON.stringify({
            counts: { total: 22, running: 7 },
            instant: { inletActivePowerKw: { value: 202.4 } },
          }),
          { status: 200 },
        );
      }

      if (url.includes("/api/energy/hvac/overview")) {
        return new Response(
          JSON.stringify({
            systemScop: 2.96,
            plants: [
              {
                totalPowerKw: 202.4,
                hostPowerKw: 167.1,
                thermalPowerKw: 599.1,
                cop: 3.59,
                units: [{ id: CHILLER_6_ID, label: "6# 开利模块机", running: true }],
              },
            ],
          }),
          { status: 200 },
        );
      }

      if (url.includes("/api/energy/control/mode")) {
        return new Response(JSON.stringify({ mode: "ASSISTED" }), { status: 200 });
      }

      if (url.includes("https://mock-ds.local/v1/chat/completions")) {
        const bodyObj = JSON.parse(String(init?.body || "{}")) as Record<string, unknown>;
        capturedDeepSeekBodies.push(bodyObj);
        const hopIndex = capturedDeepSeekBodies.length;
        const encoder = new TextEncoder();

        if (hopIndex === 1) {
          const stream = new ReadableStream<Uint8Array>({
            async start(controller) {
              controller.enqueue(
                encoder.encode(
                  `data: ${JSON.stringify({
                    choices: [{ delta: { reasoning_content: "第一跳思维链：先读取天骄科技园" } }],
                  })}\n\n`,
                ),
              );
              await hop1CotGate;
              controller.enqueue(
                encoder.encode(
                  `data: ${JSON.stringify({
                    choices: [{ delta: { reasoning_content: "实时总功率与冷热源COP。" } }],
                  })}\n\n` +
                    `data: ${JSON.stringify({
                      choices: [
                        {
                          delta: {
                            tool_calls: [
                              {
                                index: 0,
                                id: "call_live_kpi_1",
                                function: {
                                  name: "get_site_topology_and_kpi",
                                  arguments: "{\"includeSubAssets\":true}",
                                },
                              },
                            ],
                          },
                        },
                      ],
                    })}\n\n` +
                    "data: [DONE]\n\n",
                ),
              );
              controller.close();
            },
          });
          return new Response(stream, {
            status: 200,
            headers: { "Content-Type": "text/event-stream" },
          });
        }

        const stream2 = new ReadableStream<Uint8Array>({
          async start(controller) {
            controller.enqueue(
              encoder.encode(
                `data: ${JSON.stringify({
                  choices: [
                    { delta: { reasoning_content: "第二跳思维链：实测功率 202.4kW，SCOP 2.96，准备输出结论。" } },
                  ],
                })}\n\n` +
                  `data: ${JSON.stringify({
                    choices: [{ delta: { content: "### 自回归逐字诊断\n\n全站实测功率 **202.4 kW**" } }],
                  })}\n\n`,
              ),
            );
            await hop2AnswerGate;
            controller.enqueue(
              encoder.encode(
                `data: ${JSON.stringify({
                  choices: [{ delta: { content: "，主机群 **COP 3.59**，综合 **SCOP 2.96**。" } }],
                  usage: {
                    prompt_tokens: 720,
                    completion_tokens: 96,
                    completion_tokens_details: { reasoning_tokens: 148 },
                    prompt_cache_hit_tokens: 512,
                  },
                })}\n\n` + "data: [DONE]\n\n",
              ),
            );
            controller.close();
          },
        });
        return new Response(stream2, {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        });
      }

      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    await mount(
      createElement(CockpitAiHarnessWorkbench, {
        role: "tenant",
        allowEnergyControl: true,
        siteId: TIANJIAO_SITE_ID,
        siteName: "天骄科技园",
        customerId: TIANJIAO_CUSTOMER_ID,
        sceneId: TIANJIAO_SCENE_ID,
        layoutMode: "stage",
      }),
    );

    // 发起对话，在第一跳 CoT 流式悬停时断言：阶段状态胶囊、思维链已吐出的前缀文本、思维链闪烁光标 ▍ 均实时可见
    const quickChip = container.querySelector(
      "[data-testid=\"harness-quick-prompt-0\"]",
    ) as HTMLButtonElement;
    await act(async () => {
      quickChip.click();
    });
    for (let i = 0; i < 8; i++) {
      await act(async () => {
        await Promise.resolve();
      });
    }

    expect(container.querySelector("[data-testid=\"harness-live-phase-bar\"]")?.textContent).toContain(
      "深度思考思维链自回归推理中",
    );
    expect(container.querySelector("[data-testid=\"harness-cot-caret\"]")).not.toBeNull();
    expect(container.textContent).toContain("第一跳思维链：先读取天骄科技园");

    // 放行第一跳完成与实测算子执行，进入第二跳自回归正文吐字悬停点
    await act(async () => {
      releaseHop1Cot();
    });
    for (let i = 0; i < 12; i++) {
      await act(async () => {
        await Promise.resolve();
      });
    }

    // 断言正文逐字吐出前半段时，正文闪烁光标 ▍ 实时出现在回复块末尾
    expect(container.querySelector("[data-testid=\"harness-answer-caret\"]")).not.toBeNull();
    expect(
      container.querySelector("[data-testid=\"harness-assistant-reply\"]")?.textContent,
    ).toContain("全站实测功率 202.4 kW");

    // 模拟用户向上滚轮浏览历史思维链：自动暂停抢滚动条并弹出「⬇ 跟随最新思考与推演」按钮，点击后立即恢复吸底跟随
    const streamEl = container.querySelector(
      "[data-testid=\"harness-turn-stream\"]",
    ) as HTMLDivElement;
    expect(streamEl).not.toBeNull();
    await act(async () => {
      streamEl.dispatchEvent(new WheelEvent("wheel", { deltaY: -40, bubbles: true }));
    });
    const followBtn = container.querySelector(
      "[data-testid=\"harness-scroll-follow-btn\"]",
    ) as HTMLButtonElement;
    expect(followBtn).not.toBeNull();
    await act(async () => {
      followBtn.click();
    });
    expect(container.querySelector("[data-testid=\"harness-scroll-follow-btn\"]")).toBeNull();

    // 放行第二跳完成
    await act(async () => {
      releaseHop2Answer();
    });
    for (let i = 0; i < 10; i++) {
      await act(async () => {
        await Promise.resolve();
      });
    }

    // 断言两跳请求均采用 stream: true + deepseek-reasoner，且第二跳完整原样回传了第一跳 assistant.reasoning_content
    expect(capturedDeepSeekBodies.length).toBe(2);
    expect(capturedDeepSeekBodies[0]?.stream).toBe(true);
    expect(capturedDeepSeekBodies[0]?.model).toBe("deepseek-reasoner");
    const hop2Messages = capturedDeepSeekBodies[1]?.messages as Array<Record<string, unknown>>;
    const echoedAssistant = hop2Messages.find((m) => m.role === "assistant");
    expect(echoedAssistant?.reasoning_content).toBe(
      "第一跳思维链：先读取天骄科技园实时总功率与冷热源COP。",
    );

    // 断言完成后保留两段完整思维链 REASONING #1 / REASONING #2、实测算子行与完整自回归结论，且流式光标已收起
    const reasoningRows = container.querySelectorAll("[data-testid=\"harness-reasoning-row\"]");
    expect(reasoningRows.length).toBe(2);
    expect(container.querySelector("[data-testid=\"harness-cot-caret\"]")).toBeNull();
    expect(container.querySelector("[data-testid=\"harness-answer-caret\"]")).toBeNull();
    expect(
      container.querySelector("[data-testid=\"harness-assistant-reply\"]")?.textContent,
    ).toContain("综合 SCOP 2.96");
  });

  it("天骄科技园与医院三维大屏：去除设备名录、两侧统计列宽高自适应放大、极简短命名（能效节能/运行监控/近7日能耗/用能监测/AI 巡检）与无冗余解释风格", () => {
    const engineHtmlPath = path.resolve(__dirname, "../../public/twin-visual-v3.html");
    const hostTsxPath = path.resolve(__dirname, "../features/scene-runtime/Original3dVisualHost.tsx");
    const engineHtml = fs.readFileSync(engineHtmlPath, "utf8");
    const hostTsx = fs.readFileSync(hostTsxPath, "utf8");

    // 1. 宿主与引擎版本号严格 1:1 同步（>= 20261217v80）
    const revMatch = /const engineRev = "(2026\d+v(\d+))";/.exec(hostTsx);
    expect(revMatch).not.toBeNull();
    expect(Number(revMatch![2])).toBeGreaterThanOrEqual(80);
    expect(engineHtml).toContain(`twin-api-bridge-v3.js?_v=${revMatch![1]}`);

    // 2. 两侧列宽自适应放大 clamp(382px, 24vw, 492px) 且全屏自适应高度，默认落入 widgets 去除设备名录，AI 巡检采用极简命名
    expect(engineHtml).toContain("--ngx-hud-col-w: clamp(382px, 24vw, 492px);");
    expect(engineHtml).toContain('leftPanelTab: "widgets"');
    expect(engineHtml).toContain('isHospitalBigScreenHudActive() || dirData.mode === "plant"');
    expect(engineHtml).toContain('data-sx5h-card="efficiency-and-saving"');
    expect(engineHtml).toContain('data-sx5h-card="monitor-instrument-card"');
    expect(engineHtml).toContain('data-sx5h-card="ai-patrol-live"');
    const card = fs.readFileSync(path.resolve(__dirname, "../features/cockpit/SiteAiCard.tsx"), "utf8");
    expect(card).toContain("AI 智控");
    expect(engineHtml).not.toContain("renderLeadershipColumns");
    expect(engineHtml).not.toContain("AI 智能巡检 · 深度思考");
    expect(engineHtml).not.toContain("🛡 手动单次防浪费模式");
    expect(card).toContain('data-ai-patrol-toggle="1"');
    expect(card).toContain('data-ai-patrol-run-once="1"');
    expect(card).toContain("巡检");

    // 3. 在沙箱中执行场景识别、极简短命名卡片重组与默认零自动轮询逻辑
    const predStart = engineHtml.indexOf("function isTianjiaoOrSx5hRedesignedHudScene(");
    const predEnd = engineHtml.indexOf("function isHospitalBigScreenHudActive(");
    const buildStart = engineHtml.indexOf("function buildRedesignedSurroundingColumns(");
    const cronEnd = engineHtml.indexOf("function alignAiPatrolCardHeightToLeftColumn(");
    expect(predStart).toBeGreaterThan(0);
    expect(buildStart).toBeGreaterThan(predEnd);
    expect(cronEnd).toBeGreaterThan(buildStart);

    const mockState = {
      dashboardId: TIANJIAO_SCENE_ID,
      runtimeCtx: {
        scope: { guardSiteId: TIANJIAO_SITE_ID, siteName: "天骄科技园" },
        scopeSummary: { siteName: "天骄科技园" },
        siteAttrs: {},
      },
    };
    const vmCtx: Record<string, unknown> = {
      state: mockState,
      window: {},
      localStorage: { getItem: () => null, setItem: () => undefined },
      isSx5hCampusScene: () => mockState.dashboardId === "7eb44bf0-ef85-11f1-ab10-4ba0b32640cd",
      getActiveConfig: () => ({ meta: { name: "天骄科技园" }, scope: mockState.runtimeCtx.scope, siteAttrs: {} }),
    };
    vm.createContext(vmCtx);
    vm.runInContext(
      `${engineHtml.slice(predStart, predEnd)}\n${engineHtml.slice(buildStart, cronEnd)}\nthis.isRedesigned = isTianjiaoOrSx5hRedesignedHudScene;\nthis.buildCols = buildRedesignedSurroundingColumns;\nthis.getAutoMs = resolveAiPatrolAutoCronIntervalMs;`,
      vmCtx,
    );

    const isRedesigned = vmCtx.isRedesigned as () => boolean;
    const buildCols = vmCtx.buildCols as (ws: unknown[]) => {
      leftList: Array<{ type: string; title: string }>;
      rightList: Array<{ type: string; title: string }>;
    };
    const getAutoMs = vmCtx.getAutoMs as () => number;

    expect(isRedesigned()).toBe(true);
    const tjCols = buildCols([
      { id: "legacy-trend", type: "hospital-energy-trend-card", title: "近7日能耗统计", slot: "left" },
      { id: "legacy-bench", type: "hospital-patrol-nav-card", title: "园区能耗对标", slot: "right" },
    ]);
    expect(tjCols.leftList.map((w) => w.title)).toEqual(["能效节能", "运行监控", "近7日能耗"]);
    expect(tjCols.rightList.map((w) => w.title)).toEqual(["用能监测"]);

    mockState.dashboardId = "7eb44bf0-ef85-11f1-ab10-4ba0b32640cd";
    mockState.runtimeCtx.scope = { guardSiteId: "f25be590-ef35-11f1-ab10-4ba0b32640cd", siteName: "医院" };
    expect(isRedesigned()).toBe(true);
    const sxCols = buildCols([]);
    expect(sxCols.leftList.map((w) => w.title)).toEqual(["能效节能", "运行监控", "近7日能耗"]);
    expect(sxCols.rightList.map((w) => w.title)).toEqual(["用电监测"]);

    // 默认保持手动单次触发（零静默轮询），配置上线周期后自动切换
    expect(getAutoMs()).toBe(0);
    (vmCtx.window as Record<string, unknown>).__NGX_AI_PATROL_AUTO_INTERVAL_MS = 900_000;
    expect(getAutoMs()).toBe(900_000);
  });
});
