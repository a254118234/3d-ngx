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
    expect(adminTsx).toContain("项目配置 · 远程设备启停总开关");
    expect(adminTsx).toContain("cockpit-save-remote-switch-btn");
    expect(opsControlsTsx).toContain("mode?.allowRemoteSwitch !== false");
    expect(hmiHostTsx).toContain("controlModeState.allowRemoteSwitch === false");
  });
});
