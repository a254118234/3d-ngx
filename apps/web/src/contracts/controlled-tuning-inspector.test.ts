import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_CONTROL_TUNING_SPECS,
  buildLocalSandboxPreviewFromPlant,
  deriveLocalHvacSequencePlant,
  evaluateClientTuningGuardrail,
  matchSequenceUnitForEntity,
  parseSweetSpotBounds,
  readSandboxPreview,
  recommendTuningSpecsForDevice,
  resolveLiveValueForTuningSpec,
} from "../features/hmi-editor/api/platform";

const publicDir = path.resolve(__dirname, "../../public");
const srcDir = path.resolve(__dirname, "..");

describe("2D/3D 运行态右侧设备检查器 · 五道工控护栏 7 项受控参数微调与 EMC 智控驾驶舱契约", () => {
  it("五道护栏 7 项冻结白名单规格与 guard-server EnergyControlSwitchController 完全同构", () => {
    const keys = DEFAULT_CONTROL_TUNING_SPECS.map((s) => s.key);
    expect(keys).toEqual([
      "chilled_water_setpoint",
      "heating_water_setpoint",
      "condenser_water_setpoint",
      "pump_freq_setpoint",
      "dp_setpoint",
      "ac_temp_setpoint",
      "valve_setpoint_pct",
      "standby_eco_mode",
    ]);

    const chilled = DEFAULT_CONTROL_TUNING_SPECS.find((s) => s.key === "chilled_water_setpoint")!;
    expect(chilled.safeMin).toBe(5.5);
    expect(chilled.safeMax).toBe(12.5);
    expect(chilled.maxStepDelta).toBe(2.0);
    expect(chilled.rpcMethod).toBe("setChilledWaterSetpoint");

    const condenser = DEFAULT_CONTROL_TUNING_SPECS.find((s) => s.key === "condenser_water_setpoint")!;
    expect(condenser.safeMin).toBe(18.0);
    expect(condenser.safeMax).toBe(34.0);
    expect(condenser.maxStepDelta).toBe(2.0);
    expect(condenser.rpcMethod).toBe("setCondenserWaterSetpoint");

    const pump = DEFAULT_CONTROL_TUNING_SPECS.find((s) => s.key === "pump_freq_setpoint")!;
    expect(pump.safeMin).toBe(30.0);
    expect(pump.safeMax).toBe(50.0);
    expect(pump.maxStepDelta).toBe(6.5);
    expect(pump.rpcMethod).toBe("setPumpFrequency");

    const dp = DEFAULT_CONTROL_TUNING_SPECS.find((s) => s.key === "dp_setpoint")!;
    expect(dp.safeMin).toBe(40.0);
    expect(dp.safeMax).toBe(220.0);
    expect(dp.maxStepDelta).toBe(25.0);
    expect(dp.readbackTolerance).toBe(5.0);
    expect(dp.rpcMethod).toBe("setDifferentialPressureSetpoint");

    const valve = DEFAULT_CONTROL_TUNING_SPECS.find((s) => s.key === "valve_setpoint_pct")!;
    expect(valve.safeMin).toBe(5.0);
    expect(valve.safeMax).toBe(100.0);
    expect(valve.rpcMethod).toBe("setValveOpening");
  });

  it("前端五道护栏预检准确拦截越界与超步幅冲击，并放行合规渐进微调", () => {
    const chilled = DEFAULT_CONTROL_TUNING_SPECS.find((s) => s.key === "chilled_water_setpoint")!;

    const lowBound = evaluateClientTuningGuardrail(chilled, 4.0, 7.0);
    expect(lowBound.allowed).toBe(false);
    expect(lowBound.code).toBe("out_of_bounds");

    const highBound = evaluateClientTuningGuardrail(chilled, 14.0, 11.5);
    expect(highBound.allowed).toBe(false);
    expect(highBound.code).toBe("out_of_bounds");

    const stepShock = evaluateClientTuningGuardrail(chilled, 10.0, 7.0);
    expect(stepShock.allowed).toBe(false);
    expect(stepShock.code).toBe("step_too_large");

    const safeTune = evaluateClientTuningGuardrail(chilled, 8.0, 7.0);
    expect(safeTune.allowed).toBe(true);
    expect(safeTune.code).toBe("ok");
  });

  it("按设备语义精准匹配推荐微调参数，并对纯计量电表/传感器（含『机房温湿度传感器』『主机进线电表』）自动隐藏微调面板", () => {
    for (const pureMeterOrSensor of [
      "1#进线多功能智能电表 smart_meter",
      "室外温湿度环境传感器 env_sensor",
      "机房温湿度传感器",
      "主机进线电表",
      "冷站总管超声波热量表",
    ]) {
      const rec = recommendTuningSpecsForDevice(DEFAULT_CONTROL_TUNING_SPECS, pureMeterOrSensor, {
        active_power_kw: 142.5,
        ambient_temp_c: 26.4,
      });
      expect(rec.applicable).toEqual([]);
      expect(rec.primaryKey).toBeNull();
    }

    const pumpRec = recommendTuningSpecsForDevice(
      DEFAULT_CONTROL_TUNING_SPECS,
      "一次冷冻水循环水泵#1 hvac_pump",
      { freq_setpoint: 46.5 },
    );
    expect(pumpRec.primaryKey).toBe("pump_freq_setpoint");
    expect(pumpRec.applicable.map((s) => s.key)).toEqual(["pump_freq_setpoint"]);
    expect(resolveLiveValueForTuningSpec({ freq_setpoint: 46.5 }, pumpRec.applicable[0])).toBe(46.5);

    const towerRec = recommendTuningSpecsForDevice(
      DEFAULT_CONTROL_TUNING_SPECS,
      "1#横流式冷却塔 cooling_tower",
      { cond_water_temp_c: 27.5 },
    );
    expect(towerRec.primaryKey).toBe("condenser_water_setpoint");

    const chillerRec = recommendTuningSpecsForDevice(
      DEFAULT_CONTROL_TUNING_SPECS,
      "1#磁悬浮离心冷水机组 chiller",
      { cool_setpoint_c: 7.5 },
    );
    expect(chillerRec.primaryKey).toBe("chilled_water_setpoint");
    expect(chillerRec.applicable.map((s) => s.key)).toContain("condenser_water_setpoint");
    expect(resolveLiveValueForTuningSpec({ cool_setpoint_c: 7.5 }, chillerRec.applicable[0])).toBe(7.5);

    const hpHeatingRec = recommendTuningSpecsForDevice(
      DEFAULT_CONTROL_TUNING_SPECS,
      "天骄1#开利风冷热泵 30RQ",
      { outlet_water_temp_c: 45.0 },
    );
    expect(hpHeatingRec.primaryKey).toBe("heating_water_setpoint");
    const chilledSpec = DEFAULT_CONTROL_TUNING_SPECS.find((s) => s.key === "chilled_water_setpoint")!;
    expect(resolveLiveValueForTuningSpec({ outlet_water_temp_c: 45.0 }, chilledSpec)).toBeNull();
  });

  it("2D 运行态右侧检查器与顶部 EMC 智控驾驶舱收敛全部裸 RPC、接入四态控制权/急停/省电图层/影子账本/15min数据体检", () => {
    const hostCode = fs.readFileSync(
      path.join(srcDir, "features/hmi-editor/components/HmiRuntimeActionHost.tsx"),
      "utf8",
    );
    const healthCode = fs.readFileSync(
      path.join(srcDir, "features/hmi-editor/components/HmiHealthCheckModal.tsx"),
      "utf8",
    );
    expect(hostCode).toContain('data-testid="hmi-runtime-device-inspector"');
    expect(hostCode).toContain('data-testid="hmi-control-mode-bar"');
    expect(hostCode).toContain('data-testid="hmi-estop-btn"');
    expect(hostCode).toContain('data-testid="hmi-diagnostic-layer-toggle"');
    expect(hostCode).toContain('data-testid="hmi-shadow-and-sandbox-drawer"');
    expect(hostCode).toContain("bg-[#0c1626]");
    expect(hostCode).toContain("NGX_CARD_CLS");
    expect(hostCode).toContain("<NgxSelect");
    expect(hostCode).toContain("fetchControlTuningSpecs");
    expect(hostCode).toContain("executeControlledTune");
    expect(hostCode).toContain("setCondenserWaterSetpoint");
    expect(hostCode).toContain("setDifferentialPressureSetpoint");
    expect(hostCode).toContain('setValveOpening: "valve_setpoint_pct"');
    expect(hostCode).not.toContain("executeTbDeviceRpc");
    expect(hostCode).not.toContain("window.confirm");
    expect(hostCode).not.toContain("<select");

    expect(healthCode).toContain('data-testid="hmi-data-quality-audit-bar"');
    expect(healthCode).toContain("fetchFeature15mHealthAudit");
  });

  it("3D 运行态右侧设备检查器（#deviceDrawer）升级为贴边全高面板、接入 7 项白名单与四态控制权/急停且零裸 RPC 穿透", () => {
    const v3HtmlPath = path.join(publicDir, "twin-visual-v3.html");
    const engineHtmlPath = path.join(publicDir, "twin-engine.html");
    const bridgePath = path.join(publicDir, "twin-api-bridge.js");
    const bridgeV3Path = path.join(publicDir, "twin-api-bridge-v3.js");

    expect(fs.existsSync(v3HtmlPath)).toBe(true);
    expect(fs.existsSync(bridgeV3Path)).toBe(true);
    expect(fs.existsSync(engineHtmlPath)).toBe(false);
    expect(fs.existsSync(bridgePath)).toBe(false);

    const html = fs.readFileSync(v3HtmlPath, "utf8");
    const bridge = fs.readFileSync(bridgeV3Path, "utf8");
    const vfsClient = fs.readFileSync(path.join(srcDir, "core/vfsClient.ts"), "utf8");
    const legacyDrawer = fs.readFileSync(path.join(srcDir, "widgets/CapabilityControlDrawer.tsx"), "utf8");
    expect(bridge).not.toContain('p.startsWith("/api/plugins/rpc/oneway/")');
    expect(bridge).not.toContain("window.__TB_APPLY_LOCAL_RPC");
    expect(bridge).toContain('error: "direct_device_rpc_disabled"');
    expect(html).not.toContain("/api/rpc/twoway/");
    expect(vfsClient).not.toContain("/api/rpc/twoway/");
    expect(legacyDrawer).not.toContain("/api/rpc/twoway/");
    expect(bridge).not.toContain("isMaglev ? 7.95");

    expect(html).toContain('id="deviceDrawer" data-testid="twin-runtime-device-inspector"');
    expect(html).toContain('id="drawerGuardTuneWrap"');
    expect(html).toContain('data-testid="twin-control-mode-bar"');
    expect(html).toContain('data-testid="twin-top-emc-menu"');
    expect(html).toContain('data-testid="twin-emc-cockpit-drawer"');
    expect(html).toContain("/api/energy/control/tuning-specs");
    expect(html).toContain("/api/energy/control/tune");
    expect(html).toContain("/api/energy/control/receipt");
    expect(html).toContain("/api/energy/control/mode");
    expect(html).toContain("/api/energy/control/e-stop");
    expect(html).toContain("condenser_water_setpoint");
    expect(html).toContain("dp_setpoint");
    expect(html).toContain("renderDeviceGuardTuningCard3d");
    expect(html).toContain("executeControlledTune3d");
    expect(html).toContain('<select id="drawerTuneParamSel"');
    expect(html).toContain('if (!activeDrawerDeviceId || String(activeDrawerDeviceId).startsWith("bldg:") || isReadonlyLeaderView() || hasDeviceInspectionOnly(activeDrawerDeviceId))');

    expect(bridge).toContain('if (p === "/api/energy/control/tuning-specs" && method === "GET")');
    expect(bridge).toContain('"/api/energy/control/tune"');
    expect(bridge).toContain("remote.deviceId === body.deviceId");
    expect(bridge).toContain('if (p === "/api/energy/control/mode" && method === "GET")');
    expect(bridge).toContain('p === "/api/energy/control/e-stop"');
    expect(bridge).toContain("remote.commandId === commandId");
    expect(bridge).not.toContain('loadJsonLS("3dvisual.projectRemoteSwitch.v1"');
    expect(bridge).not.toContain('window.__NGX_LOCAL_TUNE_RECEIPTS');
  });

  it("生产登录只接受 guard-server 真实认证，不保留离线演示凭据 fallback", () => {
    const bridge = fs.readFileSync(path.join(publicDir, "twin-api-bridge-v3.js"), "utf8");
    const html = fs.readFileSync(path.join(publicDir, "twin-visual-v3.html"), "utf8");
    const tenantPanel = fs.readFileSync(path.join(srcDir, "modules/TenantConsolePanel.tsx"), "utf8");
    expect(bridge).not.toContain("demoRoleHint");
    expect(bridge).not.toContain("demoCustHint");
    expect(bridge).not.toContain("local-seed-session");
    expect(bridge).not.toContain("Fallback for offline");
    expect(html).not.toContain("quick-acct");
    expect(html).not.toContain('data-u="');
    expect(tenantPanel).not.toContain("quick-acct");
    expect(bridge).toContain('return jsonResponse({ detail: "账号或密码错误，或远端平台连接超时" }, 401);');
  });

  it("医院 10 号住院楼保留完整逐层楼板切片（RF + 9F~1F + B1 下钻）且地下机房移除底部重复启停按钮", () => {
    const html = fs.readFileSync(path.join(publicDir, "twin-visual-v3.html"), "utf8");

    expect(html).toContain("function canBuildingFloorSlice(bldg)");
    expect(html).toContain("RF · 屋面热泵与冷却塔层");
    expect(html).toContain("地下冷热源机房");
    expect(html).toContain("查看该楼后勤保障档案");
    expect(html).not.toContain("查看该楼冷热负荷分摊");
    expect(html).toContain('if (triggerMode === "onClick" && canBuildingFloorSlice(bldg))');

    expect(html).toContain("机房工况总览");
    expect(html).not.toContain('id="btnDockStart"');
    expect(html).not.toContain('id="btnDockStop"');
    expect(html).toContain('id="btnGuardedStart3d"');
    expect(html).toContain('id="btnGuardedStop3d"');
    expect(html).toContain("tj-power-circle-btn");
    expect(html).toContain('id="btnTjSwToggle"');
  });

  it("天骄科技园 9 台模块机精确呈现 7 台运行、1 台故障（8# · TH702）与 1 台停机（9#），且 3D/2D 具备三态差异化着色与风扇转动效果", () => {
    const seed = JSON.parse(
      fs.readFileSync(path.join(publicDir, "seed/tb-visual-seed.json"), "utf8"),
    );
    const tj2d = JSON.parse(
      fs.readFileSync(path.join(publicDir, "seed/tianjiao-heatpump-2d.json"), "utf8"),
    );
    const html = fs.readFileSync(path.join(publicDir, "twin-visual-v3.html"), "utf8");
    const canvasCode = fs.readFileSync(
      path.join(srcDir, "features/hmi-editor/components/CanvasScene.tsx"),
      "utf8",
    );

    for (let i = 1; i <= 7; i++) {
      const ts = seed.tsLatest[`dev-chiller-00${i}`];
      expect(ts.running).toBe(true);
      expect(ts.runtime_status).toBe("running");
      expect(ts.sys_run_state).toBe(5);
      expect(ts.alarm_code).toBe("NONE");
    }

    const ts8 = seed.tsLatest["dev-chiller-008"];
    expect(ts8.running).toBe(false);
    expect(ts8.runtime_status).toBe("fault");
    expect(ts8.sys_run_state).toBe(8);
    expect(ts8.sys_fault_level).toBe(2);
    expect(ts8.alarm_code).toBe("TH702");
    const tjAlarms = (seed.alarms || []).filter(
      (a: { customer_id?: string }) => a.customer_id === "customer-001",
    );
    expect(tjAlarms.length).toBe(1);
    expect(tjAlarms[0].originator_id).toBe("dev-chiller-008");
    expect(tjAlarms[0].type).toBe("TH702");

    const ts9 = seed.tsLatest["dev-chiller-009"];
    expect(ts9.running).toBe(false);
    expect(ts9.runtime_status).toBe("idle");
    expect(ts9.sys_run_state).toBe(1);
    expect(ts9.sys_fault_level).toBe(0);
    expect(ts9.alarm_code).toBe("NONE");

    expect(html).toContain("this._fanSlotVels");
    expect(html).toContain("const stallJitter =");
    expect(html).toContain("d.chillerUnitIdx >= 0 && uSt && !isPipe");

    expect(canvasCode).toContain("deviceVisualModeByCanvasId");
    expect(canvasCode).toContain("keepStaticRotorOnStop");
    const fan07 = tj2d.effects.find((e: { id: string }) => e.id.endsWith("fan07"));
    const fan08 = tj2d.effects.find((e: { id: string }) => e.id.endsWith("fan08"));
    const fan09 = tj2d.effects.find((e: { id: string }) => e.id.endsWith("fan09"));
    expect(fan07.color).toBe("#38bdf8");
    expect(fan08.color).toBe("#ef4444");
    expect(fan09.color).toBe("#64748b");
    expect(fan07.speed).toBeGreaterThan(fan08.speed);
    expect(fan08.speed).toBeGreaterThan(fan09.speed);
  });

  it("移除 3D 顶栏手动『领导总览 | 值班监控』双按钮切换，升级为场景只读属性 + 账号 allowEnergyControl 自动分层与更多菜单只读汇报锁", () => {
    const html = fs.readFileSync(path.join(publicDir, "twin-visual-v3.html"), "utf8");
    const hostCode = fs.readFileSync(
      path.join(srcDir, "features/hmi-editor/components/HmiRuntimeActionHost.tsx"),
      "utf8",
    );

    expect(html).not.toContain('id="viewProfileSwitchWrap"');
    expect(html).not.toContain('id="btnProfileLeader"');
    expect(html).not.toContain('id="btnProfileOperator"');

    expect(html).toContain("function isSceneNaturallyReadonly()");
    expect(html).toContain("function canAccountControl3d()");
    expect(html).toContain("function readonlyReasonText3d()");
    expect(html).toContain('id="btnToggleReadonlyLock"');
    expect(html).toContain("/api/auth/user");
    expect(html).toContain("allowEnergyControl");

    expect(hostCode).toContain("/api/auth/user");
    expect(hostCode).toContain("allowEnergyControl");
    expect(hostCode).toContain("accountCanControl");
  });

  it("场景模板适配器与新建场景向导完整对接平台官方内置模板元数据及 instantiate 智能预绑定接口", async () => {
    const { parseSceneTemplate, SceneTemplateApi } = await import(
      "../../../../packages/data-adapter/src/scene-template-client"
    );
    const card = parseSceneTemplate({
      id: "4e9a1100-0000-0000-0000-000000000001",
      label: "通用园区三维能源总览",
      official: true,
      builtinCode: "official_park_campus_3d",
      layoutId: "park-campus-v1",
      slotCount: 6,
      hasModel: true,
      glb: { objectKey: "builtin-model:/models/tianjiao_park.glb", fileName: "tianjiao_park.glb" },
    });
    expect(card).not.toBeNull();
    expect(card?.official).toBe(true);
    expect(card?.builtinCode).toBe("official_park_campus_3d");
    expect(card?.layoutId).toBe("park-campus-v1");
    expect(card?.slotCount).toBe(6);
    expect(card?.hasModel).toBe(true);
    expect(typeof SceneTemplateApi.prototype.instantiate).toBe("function");

    const wizardCode = fs.readFileSync(
      path.join(srcDir, "features/scene-editor/CreateSceneWizard.tsx"),
      "utf8",
    );
    expect(wizardCode).toContain("getSceneTemplateApi().instantiate(");
    expect(wizardCode).toContain("autoBind: true");
  });

  it("冷热源序列群控、零伪造 COP 红线、停机未关阀旁通诊断与 24h 分时电价沙箱在 2D/3D 检查器同构闭环", () => {
    const seed = JSON.parse(
      fs.readFileSync(path.join(publicDir, "seed/tb-visual-seed.json"), "utf8"),
    );
    const candidates = Array.from({ length: 9 }, (_, idx) => {
      const id = `dev-chiller-00${idx + 1}`;
      const d = seed.devices[id];
      return {
        id,
        name: d.name,
        label: d.label || `${idx + 1}# 开利风冷热泵`,
        type: d.type,
        entityType: "DEVICE" as const,
      };
    });
    candidates.push({
      id: "dev-pump-001",
      name: "一次循环水泵#1",
      label: "一次循环水泵#1",
      type: "hvac_pump",
      entityType: "DEVICE" as const,
    });

    const plant = deriveLocalHvacSequencePlant({
      siteId: "asset-park-001",
      siteTitle: "天骄风冷热泵能源站",
      customerName: "天骄科技园",
      candidates,
      liveValues: seed.tsLatest,
    });
    expect(plant).not.toBeNull();
    expect(plant!.units.length).toBe(9);
    expect(plant!.currentRunningCount).toBe(7);
    expect(plant!.effectiveThermalLoadKw).toBeGreaterThan(100);
    expect(plant!.plantEer).toBeGreaterThan(2.0);
    expect(plant!.interlockSteps.length).toBe(7);

    // 只有显式给出模拟单价，离线场景才可模拟电费。
    expect(plant?.tariffPriceCnyPerKwh).toBeUndefined();
    expect(plant?.instantCostSavingYuanPerHour).toBeUndefined();
    expect(buildLocalSandboxPreviewFromPlant(plant)).toBeNull();
    const sandbox = buildLocalSandboxPreviewFromPlant(plant, 0.615);
    expect(sandbox).not.toBeNull();
    expect(sandbox!.points).toHaveLength(24);
    expect(sandbox!.points.every(p => p.tariffPriceCny === 0.615)).toBe(true);
    expect(sandbox!.savingYuan).toBeGreaterThanOrEqual(0);

    const siteId = plant!.siteId;
    const hourly = sandbox!.points.map(p => ({
      hour: p.hourIndex, hourLabel: p.label, outdoorTempC: p.outdoorTempC, baseLoadKw: p.thermalLoadKw,
      baselineElecKw: p.baselineElecKw, optimalElecKw: p.optimizedElecKw, optimalUnits: p.recommendedUnits,
      baselineCostYuan: p.baselineCostYuan, optimalCostYuan: p.optimizedCostYuan, elecPrice: p.tariffPriceCny,
    }));
    const response = { ...sandbox, siteId, ok: true, hourly };
    expect(readSandboxPreview(response, siteId)?.points).toEqual(sandbox!.points);
    expect(readSandboxPreview(response, "different")).toBeNull();
    expect(readSandboxPreview({ ...response, ok: false }, siteId)).toBeNull();
    hourly[0]!.elecPrice = 0;
    expect(readSandboxPreview(response, siteId)?.points[0]?.tariffPriceCny).toBe(0);
    hourly[1]!.elecPrice = Number.NaN;
    expect(readSandboxPreview(response, siteId)).toBeNull();

    // 零假 COP 红线验证：当无实测 COP 与无冷热量表时，绝不用曲线伪造实测 COP，必须返回 0 + 「未装表 / 未接入」；停机阀开 >5% 精准识别旁通串水
    const unmeteredPlant = deriveLocalHvacSequencePlant({
      siteId: "sx5h-plant",
      siteTitle: "医院地下机房",
      candidates: [
        { id: "c-run", name: "1#磁悬浮冷机", label: "1#磁悬浮冷机", type: "chiller", entityType: "DEVICE" },
        { id: "c-stop-leak", name: "2#停机冷机", label: "2#停机冷机", type: "chiller", entityType: "DEVICE" },
        { id: "c-offline", name: "3#未接冷机", label: "3#未接冷机", type: "chiller", entityType: "DEVICE" },
      ],
      liveValues: {
        "c-run": { running: true, sys_run_state: 3, power_total: 118.5 },
        "c-stop-leak": { running: false, sys_run_state: 1, valve_open_pct: 42.0 },
      },
    });
    expect(unmeteredPlant).not.toBeNull();
    expect(unmeteredPlant!.plantEer).toBe(0);
    expect(unmeteredPlant!.eerGradeLevel).toBe("unmetered");
    expect(unmeteredPlant!.bypassValveLeakCount).toBe(1);
    const uRun = unmeteredPlant!.units.find((u) => u.deviceId === "c-run")!;
    const uLeak = unmeteredPlant!.units.find((u) => u.deviceId === "c-stop-leak")!;
    const uOff = unmeteredPlant!.units.find((u) => u.deviceId === "c-offline")!;
    expect(uRun.currentCop).toBe(0);
    expect(uRun.copDisplay).toBe("未装表");
    expect(uLeak.bypassValveLeaking).toBe(true);
    expect(uOff.currentCop).toBe(0);
    expect(uOff.copDisplay).toBe("未接入");

    // 8# 故障机 (TH702) 自动剔除且不进入推荐最优集
    const u8 = matchSequenceUnitForEntity(plant, "dev-chiller-008", "8# 开利风冷热泵", "heat_pump");
    expect(u8).not.toBeNull();
    expect(u8!.faulted).toBe(true);
    expect(u8!.faultCode).toBe("TH702");
    expect(u8!.recommendedInOptimal).toBe(false);

    expect(matchSequenceUnitForEntity(plant, "dev-pump-001", "一次循环水泵#1", "hvac_pump")).toBeNull();
    expect(parseSweetSpotBounds("40%~75%")).toEqual({ min: 40, max: 75 });

    const hostCode = fs.readFileSync(
      path.join(srcDir, "features/hmi-editor/components/HmiRuntimeActionHost.tsx"),
      "utf8",
    );
    expect(hostCode).toContain('data-testid="hmi-plant-sequence-hud"');
    expect(hostCode).toContain('data-testid="hmi-unit-sequence-card"');
    expect(hostCode).toContain("fetchHvacSequenceOverview");
    expect(hostCode).toContain("冷热源序列与甜点诊断");
    expect(hostCode).toContain("GB 50189");
    expect(hostCode).toContain("七步联锁票");
    expect(hostCode).not.toMatch(/size=\{(1[0-3]|[0-9])\}/);

    const v3HtmlPath = path.join(publicDir, "twin-visual-v3.html");
    const bridgeV3Path = path.join(publicDir, "twin-api-bridge-v3.js");
    const html = fs.readFileSync(v3HtmlPath, "utf8");
    const bridge = fs.readFileSync(bridgeV3Path, "utf8");
    expect(html).toContain('id="drawerSequenceWrap"');
    expect(html).toContain("renderDeviceHvacSequenceCard3d");
    expect(html).toContain("/api/energy/hvac-sequence/overview");
    expect(html).toContain("GB 50189 能效");
    expect(html).toContain("软表冷热负荷");
    expect(bridge).toContain('if (p === "/api/energy/hvac-sequence/overview" && method === "GET")');
  });
});
