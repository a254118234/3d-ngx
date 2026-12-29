import vm from "node:vm";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { deviceEvidence } from "@/features/cockpit/OpsEvidence";
import {
  isStoppedPlcStandbyBucket,
  readEntityMetricWithCarrierFallback,
} from "@/features/hmi-editor/components/useHmiLiveTelemetry";
import { classifyRunStateFromTelemetry } from "@/services/stats-bus/statsBus";

const WEB_ROOT = resolve(__dirname, "../..");

describe("天骄科技园停机防误报、精简全息面板、单一红色故障铭牌与原厂手册契约", () => {
  it("五台停机系统联锁不计为单机故障，控件闭锁，独立故障仍可见", async () => {
    const html = readFileSync(resolve(WEB_ROOT, "public/twin-visual-v3.html"), "utf-8");
    const functions = ["deviceActions3d", "equipmentFilterKey3d", "hasStandbyInterlock3d", "isStoppedPlcStandbySignal3d", "resolveDeviceVisualState",
      "resolveTjDeviceQuickSummary", "renderTianjiaoHoloMainPanel", "renderDeviceDrawerActions",
      "executeControlledSwitch3d", "executeTjHoloPumpReset"].map(name => {
        const start = html.indexOf("    " + (name.startsWith("execute") ? "async " : "") + "function " + name + "(");
        expect(start).toBeGreaterThan(0);
        return html.slice(start, html.indexOf("\n    }", start) + 6);
      }).join("\n");
    const kv = { standby_fault_lock: 1, alarm_lock: 1, unit_switch: 0, alarm_code: "NONE",
      sys_fault_level: 0, sys_run_state: 1, alarm_active: 0, running: false, plc_raw_flt: 2 };
    const panel = { style: {}, innerHTML: "", textContent: "", querySelector: () => null, querySelectorAll: () => [] };
    const dev = { id: "unit", name: "1# 开利风冷热泵" };
    const state = { telemetryReady: true, alarms: [] as unknown[], telemetry: { unit: kv }, runtimeCtx: { devices: { unit: dev } } };
    const requests: unknown[] = [];
    const ctx = vm.createContext({
      activeDrawerDeviceId: dev.id, state, document: { getElementById: () => panel },
      _tjHoloState: { allowRemoteSwitch: true, switchPending: "START", resetPendingConfirm: true },
      _ctrlReceiptTimer3d: null, _pendingSwitchConfirm3d: null,
      _tuningSpecsDeviceId3d: dev.id, _tuningSpecsState3d: "empty", _tuningSpecsBlockedReason3d: "",
      _deviceActions3d: { supportsSwitch: true, supportsResetAlarm: true },
      classifyTjHoloCategory: () => "hp", resolveNodeKeyForDevice: () => null,
      isTianjiaoHoloHudScene: () => true, isReadonlyLeaderView: () => false,
      hasDeviceInspectionOnly: () => false, findTianjiaoDeviceByKeyword: () => null,
      resolveTjEffectiveTuningContext: () => ({ applicable: [] }), shortTjDeviceTitle: () => dev.name,
      syncActiveSceneProjectRemoteSwitch: () => true, verifyRemoteOperation3d: async () => true,
      escapeHtml: String, formatNum: String, showToast: () => {}, api: (...args: unknown[]) => requests.push(args),
    });
    const view = vm.runInContext(functions + "\n({equipmentFilterKey3d,resolveDeviceVisualState,resolveTjDeviceQuickSummary," +
      "renderTianjiaoHoloMainPanel,renderDeviceDrawerActions,executeControlledSwitch3d,executeTjHoloPumpReset})", ctx);
    for (let i = 1; i <= 5; i++) {
      expect(view.resolveDeviceVisualState(String(i), kv)).toMatchObject({ statusKey: "interlock", isFault: false, isRun: false });
    }
    expect(view.equipmentFilterKey3d("interlock")).toBe("idle");
    expect(view.equipmentFilterKey3d("fault")).toBe("fault");
    expect(view.resolveTjDeviceQuickSummary(dev).sub).toContain("系统联锁");
    view.renderTianjiaoHoloMainPanel();
    expect(panel.innerHTML).toContain("已停机 · 系统联锁");
    expect(panel.innerHTML).toMatch(/id="btnTjSwToggle"[^>]*disabled/);
    expect(panel.innerHTML).not.toMatch(/CARRIER_ALM_L2|btnTjResetPrompt|btnTjSwConfirmGo|btnTjResetConfirmGo|故障保护/);
    view.renderDeviceDrawerActions();
    expect(panel.textContent).toContain("系统联锁");
    await view.executeControlledSwitch3d("unit", "START");
    await view.executeTjHoloPumpReset(dev, false);
    expect(requests).toHaveLength(0);
    ctx._deviceActions3d = { supportsSwitch: false, supportsResetAlarm: false };
    view.renderTianjiaoHoloMainPanel();
    expect(panel.innerHTML).not.toMatch(/btnTjSwToggle|btnTjResetPrompt|btnTjSwConfirmGo|btnTjResetConfirmGo/);
    ctx._deviceActions3d = { supportsSwitch: false, supportsResetAlarm: true };
    ctx._tjHoloState.resetPendingConfirm = true;
    view.renderTianjiaoHoloMainPanel();
    expect(panel.innerHTML).not.toMatch(/btnTjSwToggle|btnTjResetConfirmGo/);
    const trip = { ...kv, sys_fault_level: 2, alarm_code: "TH702", sys_run_state: 8 };
    expect(view.resolveDeviceVisualState("unit", trip).isFault).toBe(true);
    expect(classifyRunStateFromTelemetry(trip)).toBe("FAULT");
    expect(classifyRunStateFromTelemetry(kv)).toBe("STOPPED");
    expect(classifyRunStateFromTelemetry({ ...kv, standby_fault_lock: undefined })).toBe("FAULT");
    expect(classifyRunStateFromTelemetry({ ...kv, alarm_code: "" })).toBe("FAULT");
    expect(classifyRunStateFromTelemetry({ ...kv, unit_switch: null })).toBe("FAULT");
    state.alarms.push({ originatorId: "unit", type: "高压保护", severity: "CRITICAL", cleared: false });
    expect(view.resolveDeviceVisualState("unit", kv).isFault).toBe(true);
  });

  it("网关停机数据超期后，3D 状态机与全息面板一律判为通讯离线停止动画，并遵循项目可配置新鲜度阈值", () => {
    const html = readFileSync(resolve(WEB_ROOT, "public/twin-visual-v3.html"), "utf-8");
    const fnNames = [
      "normalizeFreshnessPolicy3d", "freshnessThresholdMs3d", "formatOfflineDuration3d",
      "formatClockTime3d", "resolveDeviceFreshness3d", "isStoppedPlcStandbySignal3d",
      "hasStandbyInterlock3d", "resolveDeviceVisualState", "resolveTjDeviceQuickSummary",
      "renderTianjiaoHoloMainPanel",
    ];
    const code = fnNames.map((name) => {
      const start = html.indexOf("    function " + name + "(");
      expect(start, name).toBeGreaterThan(0);
      return html.slice(start, html.indexOf("\n    }", start) + 6);
    }).join("\n");
    const now = Date.now();
    const dev = { id: "hp-1", name: "1# 开利风冷热泵", type: "热泵主机" };
    const gw = { id: "gw-1", name: "天骄边缘网关", type: "网关" };
    const meter = { id: "m-1", name: "1# 进线电表", type: "三相智能电表" };
    const panel = { style: {}, innerHTML: "", textContent: "", querySelector: () => null, querySelectorAll: () => [] };
    const state = {
      telemetryReady: true,
      alarms: [] as unknown[],
      freshnessPolicy: { realtimeSec: 90, envSec: 600, meterSec: 3600, sourceScope: "default" },
      telemetryTs: {
        "hp-1": now - 180_000,
        "gw-1": now - 180_000,
        "m-1": now - 7_200_000,
      },
      telemetry: {
        "hp-1": { running: true, sys_run_state: 5, water_out_temp: 41.2, power_total: 26.5 },
        "gw-1": { gateway_online: 1, plc_comm_online: 1, ok_signal_count: 196 },
        "m-1": { active_power_kw: 85.4 },
      },
      runtimeCtx: { devices: { "hp-1": dev, "gw-1": gw, "m-1": meter } },
    };
    const ctx = vm.createContext({
      activeDrawerDeviceId: "hp-1", state, document: { getElementById: () => panel },
      _tjHoloState: { allowRemoteSwitch: true }, _tuningSpecsBlockedReason3d: "", _tuningSpecsState3d: "empty",
      classifyTjHoloCategory: (d: { id: string }) => d.id === "hp-1" ? "hp" : d.id === "m-1" ? "meter" : "sensor_gw",
      resolveNodeKeyForDevice: () => "1", isTianjiaoHoloHudScene: () => true, isReadonlyLeaderView: () => false,
      findTianjiaoDeviceByKeyword: () => gw, listAllTianjiaoDevicesSorted: () => [dev, gw, meter],
      resolveTjEffectiveTuningContext: () => ({ applicable: [] }), shortTjDeviceTitle: (d: { name: string }) => d.name,
      syncActiveSceneProjectRemoteSwitch: () => true, deviceActions3d: () => ({ supportsSwitch: true, supportsResetAlarm: false }),
      escapeHtml: String, formatNum: (v: number, d = 1) => Number(v).toFixed(d),
    });
    const view = vm.runInContext(code + "\n({resolveDeviceVisualState,resolveTjDeviceQuickSummary,renderTianjiaoHoloMainPanel})", ctx);

    // 默认 90s 阈值下，停报 180s 的热泵和网关均必须判为离线（isRun=false）
    expect(view.resolveDeviceVisualState("hp-1")).toMatchObject({ statusKey: "offline", isRun: false, isFault: false });
    expect(view.resolveTjDeviceQuickSummary(dev)).toMatchObject({ stateWord: "离线" });
    expect(view.resolveTjDeviceQuickSummary(gw)).toMatchObject({ stateWord: "离线" });
    expect(view.resolveTjDeviceQuickSummary(meter)).toMatchObject({ stateWord: "离线" });
    view.renderTianjiaoHoloMainPanel();
    expect(panel.innerHTML).toContain("通讯离线");
    expect(panel.innerHTML).toContain("停报前留存快照");
    expect(panel.innerHTML).not.toContain(">运行中<");
    expect(panel.innerHTML).toMatch(/id="btnTjSwToggle"[^>]*disabled/);

    // 切到网关和电表抽屉：不再硬编码绿色「在线」
    ctx.activeDrawerDeviceId = "gw-1";
    view.renderTianjiaoHoloMainPanel();
    expect(panel.innerHTML).toContain("通讯离线");
    ctx.activeDrawerDeviceId = "m-1";
    view.renderTianjiaoHoloMainPanel();
    expect(panel.innerHTML).toContain("通讯离线");

    // 企业管理员将该项目阈值调宽到 300s 后：停报 180s 的热泵恢复在线运行，停报 2h 的电表仍为离线
    state.freshnessPolicy = { realtimeSec: 300, envSec: 600, meterSec: 3600, sourceScope: "customer" };
    expect(view.resolveDeviceVisualState("hp-1")).toMatchObject({ statusKey: "running", isRun: true });
    expect(view.resolveDeviceVisualState("m-1")).toMatchObject({ statusKey: "offline", isRun: false });

    // OpsEvidence 动态阈值验证
    const evDefault = deviceEvidence(
      { id: "11111111-2222-3333-4444-555555555555", name: "1# 开利风冷热泵", type: "热泵主机" },
      { running: { ts: now - 180_000, value: true }, sys_run_state: { ts: now - 180_000, value: 5 } },
      now,
    );
    expect(evDefault.state).toBe("已过期");
    const evCustom = deviceEvidence(
      { id: "11111111-2222-3333-4444-555555555555", name: "1# 开利风冷热泵", type: "热泵主机" },
      { running: { ts: now - 180_000, value: true }, sys_run_state: { ts: now - 180_000, value: 5 } },
      now,
      { realtimeSec: 300, envSec: 600, meterSec: 3600 },
    );
    expect(evCustom.state).toBe("运行中");
  });

  it("关机备机态 (unit_switch=0, running=false) 即使旧网关携带 sys_fault_level=2 与 PLC_FLT_2，全链路一律判定为已停机而非故障", () => {
    const now = 1_765_000_000_000;
    const legacyStoppedPacket = {
      unit_switch: 0,
      running: false,
      sys_run_state: 1,
      sys_fault_level: 2,
      alarm_active: 1,
      alarm_code: "PLC_FLT_2",
      runtime_status: "fault",
      water_out_temp: 39.6,
      water_in_temp: 39.4,
      power_total: 0,
    };

    expect(isStoppedPlcStandbyBucket(legacyStoppedPacket)).toBe(true);
    expect(readEntityMetricWithCarrierFallback(legacyStoppedPacket, "alarm_active")).toBe(0);
    expect(classifyRunStateFromTelemetry(legacyStoppedPacket)).toBe("STOPPED");

    const points = Object.fromEntries(
      Object.entries(legacyStoppedPacket).map(([k, v]) => [k, { ts: now - 5000, value: v }]),
    );
    const ev = deviceEvidence(
      { id: "11111111-2222-3333-4444-555555555555", name: "3# 开利风冷热泵", type: "热泵主机" },
      points,
      now,
    );
    expect(ev.fault).toBe(false);
    expect(ev.warning).toBe(false);
    expect(ev.state).toBe("已停机");
  });

  it("开机运行态 (unit_switch=1) 或整机保护跳闸闭锁态 (sys_run_state=8 / alarm_lock=1 / 具体故障码 TH702) 严格保留真实故障告警", () => {
    const now = 1_765_000_000_000;

    const activeRunningFault = {
      unit_switch: 1,
      running: false,
      sys_run_state: 8,
      sys_fault_level: 2,
      alarm_active: 1,
      alarm_code: "CARRIER_ALM_L2",
    };
    expect(isStoppedPlcStandbyBucket(activeRunningFault)).toBe(false);
    expect(classifyRunStateFromTelemetry(activeRunningFault)).toBe("FAULT");

    const latchedTripFault = {
      unit_switch: 0,
      running: false,
      sys_fault_level: 2,
      alarm_lock: 1,
      alarm_code: "TH702",
    };
    expect(isStoppedPlcStandbyBucket(latchedTripFault)).toBe(false);
    expect(classifyRunStateFromTelemetry(latchedTripFault)).toBe("FAULT");

    const points = Object.fromEntries(
      Object.entries(latchedTripFault).map(([k, v]) => [k, { ts: now - 3000, value: v }]),
    );
    const ev = deviceEvidence(
      { id: "11111111-2222-3333-4444-555555555555", name: "1# 开利风冷热泵", type: "热泵主机" },
      points,
      now,
    );
    expect(ev.fault).toBe(true);
    expect(ev.state).toBe("故障");
  });

  it("三维引擎版本号同步 >= v85，精简双栏面板、消除双重红色故障铭牌并完整展示原厂手册与全量故障码", () => {
    const hostTsx = readFileSync(
      resolve(WEB_ROOT, "src/features/scene-runtime/Original3dVisualHost.tsx"),
      "utf-8",
    );
    const engineHtml = readFileSync(resolve(WEB_ROOT, "public/twin-visual-v3.html"), "utf-8");
    const showcaseTsx = readFileSync(
      resolve(WEB_ROOT, "src/engine/showcase/ShowcaseViewport.tsx"),
      "utf-8",
    );
    const seedJson = readFileSync(resolve(WEB_ROOT, "public/seed/tb-visual-seed.json"), "utf-8");
    const cockpitOps = readFileSync(
      resolve(WEB_ROOT, "src/features/cockpit/CockpitPanelsOps.tsx"),
      "utf-8",
    );

    const revMatch = /const engineRev = "(2026\d+v(\d+))";/.exec(hostTsx);
    expect(revMatch).not.toBeNull();
    expect(Number(revMatch?.[2] ?? 0)).toBeGreaterThanOrEqual(85);
    expect(engineHtml).toContain(`twin-api-bridge-v3.js?_v=${revMatch?.[1]}`);

    // 1) 三维设备面板精简：默认收起右侧副面板 (attrOpen: false)，不再出现 196/90点 与 24条截断
    expect(engineHtml).toContain("attrOpen: false,");
    expect(engineHtml).not.toContain("/90点 在线");
    expect(engineHtml).not.toContain("modelFaultRows.slice(0, 24)");
    expect(engineHtml).toContain("id=\"tjHoloFaultSearchInp\"");
    expect(engineHtml).toContain("_tjHoloState.switchReceipt");

    // 2) 停机防误报 + 故障码中文说明卡片 + 云端手册下载
    expect(engineHtml).toContain("function isStoppedPlcStandbySignal3d(tele)");
    expect(engineHtml).toContain("function lookupTjFaultExplanation3d(rawCode, dev = null)");
    expect(engineHtml).toContain("厂商型号故障码说明");
    expect(engineHtml).toContain("原厂技术手册与通讯规约云端下载");
    expect(engineHtml).toContain("本机型原厂故障码中文释义速查");
    expect(engineHtml).toContain("downloadCosManual3d(");

    // 3) 告警设备单一红色铭牌（DOM 标注开启时禁止在 #hudCanvas 叠加第二个红色告警牌）
    expect(engineHtml).toContain('if (state.labelsVisible !== false && eb.tagMode !== "hidden") continue;');
    expect(showcaseTsx).toContain("const allBldgs = !lr.labelsVisible ? renderer.getActiveBuildings() : [];");
    expect(showcaseTsx).toContain("styles.lblTagFault");

    // 4) 种子故障字典与驾驶舱告警详情抽屉全覆盖
    expect(seedJson).toContain('"PLC_FLT_2"');
    expect(seedJson).toContain('"CARRIER_ALM_L2"');
    expect(seedJson).toContain('"VFD_FAULT"');
    expect(seedJson).toContain('"MBUS_ERR_3"');
    expect(cockpitOps).toContain("resolveAlarmFaultExplanation");
    expect(cockpitOps).toContain("厂商故障码说明");
  });

  it("项目配置内置平台端远程启停总开关 (ALLOW_REMOTE_SWITCH)，且同步管控三维面板、二维组态与驾驶舱启停闸门", () => {
    const hostTsx = readFileSync(
      resolve(WEB_ROOT, "src/features/scene-runtime/Original3dVisualHost.tsx"),
      "utf-8",
    );
    const twinHtml = readFileSync(resolve(WEB_ROOT, "public/twin-visual-v3.html"), "utf-8");
    const bridgeJs = readFileSync(resolve(WEB_ROOT, "public/twin-api-bridge-v3.js"), "utf-8");
    const adminTsx = readFileSync(resolve(WEB_ROOT, "src/features/cockpit/CockpitPanelsAdmin.tsx"), "utf-8");
    const opsControlsTsx = readFileSync(resolve(WEB_ROOT, "src/features/cockpit/OpsControls.tsx"), "utf-8");
    const hmiHostTsx = readFileSync(
      resolve(WEB_ROOT, "src/features/hmi-editor/components/HmiRuntimeActionHost.tsx"),
      "utf-8",
    );

    const revMatch = /const\s+engineRev\s*=\s*"(\d+v(\d+))"/.exec(hostTsx);
    expect(revMatch).not.toBeNull();
    expect(Number(revMatch![2])).toBeGreaterThanOrEqual(88);
    expect(twinHtml).toContain(`twin-api-bridge-v3.js?_v=${revMatch![1]}`);
    expect(twinHtml).toContain('id="projectConfigModal"');
    expect(twinHtml).toContain('id="projCfgAllowRemoteSwitchChk"');
    expect(twinHtml).toContain("项目配置已关闭远程启停总开关 (ALLOW_REMOTE_SWITCH)");
    expect(bridgeJs).toContain('/api/energy/control/project-switch-config');
    expect(bridgeJs).toContain('blockedCode: "remote_switch_disabled"');
    expect(adminTsx).toContain("项目配置 · 远程操作授权");
    expect(adminTsx).toContain("cockpit-save-remote-switch-btn");
    expect(opsControlsTsx).toContain("mode?.allowRemoteSwitch === true");
    expect(opsControlsTsx).toContain("check.data?.allowRemoteSwitch !== true");
    expect(hmiHostTsx).toContain("verifyRemoteAccess(opts.dryRun)");
    expect(hmiHostTsx).toContain("verifyRemoteAccess(false)");
    expect(hmiHostTsx).toContain("controlModeState.allowRemoteSwitch === true");
  });
});
