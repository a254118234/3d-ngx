import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_CONTROL_TUNING_SPECS,
  deriveLocalHvacSequencePlant,
  evaluateClientTuningGuardrail,
  matchSequenceUnitForEntity,
  parseSweetSpotBounds,
  recommendTuningSpecsForDevice,
  resolveLiveValueForTuningSpec,
} from "../features/hmi-editor/api/platform";

const publicDir = path.resolve(__dirname, "../../public");
const srcDir = path.resolve(__dirname, "..");

describe("2D/3D 运行态右侧设备检查器 · 五道工控护栏受控参数微调闭环契约", () => {
  it("五道护栏白名单规格与 guard-server EnergyControlSwitchController 完全同构", () => {
    const keys = DEFAULT_CONTROL_TUNING_SPECS.map((s) => s.key);
    expect(keys).toEqual([
      "chilled_water_setpoint",
      "heating_water_setpoint",
      "pump_freq_setpoint",
      "ac_temp_setpoint",
      "standby_eco_mode",
    ]);

    const chilled = DEFAULT_CONTROL_TUNING_SPECS.find((s) => s.key === "chilled_water_setpoint")!;
    expect(chilled.safeMin).toBe(5.5);
    expect(chilled.safeMax).toBe(12.5);
    expect(chilled.maxStepDelta).toBe(2.0);
    expect(chilled.rpcMethod).toBe("setChilledWaterSetpoint");

    const pump = DEFAULT_CONTROL_TUNING_SPECS.find((s) => s.key === "pump_freq_setpoint")!;
    expect(pump.safeMin).toBe(30.0);
    expect(pump.safeMax).toBe(50.0);
    expect(pump.maxStepDelta).toBe(6.5);
    expect(pump.rpcMethod).toBe("setPumpFrequency");
  });

  it("前端五道护栏预检准确拦截越界与超步幅冲击，并放行合规渐进微调", () => {
    const chilled = DEFAULT_CONTROL_TUNING_SPECS.find((s) => s.key === "chilled_water_setpoint")!;

    // 1. 绝对物理边界拦截
    const lowBound = evaluateClientTuningGuardrail(chilled, 4.0, 7.0);
    expect(lowBound.allowed).toBe(false);
    expect(lowBound.code).toBe("out_of_bounds");

    const highBound = evaluateClientTuningGuardrail(chilled, 14.0, 11.5);
    expect(highBound.allowed).toBe(false);
    expect(highBound.code).toBe("out_of_bounds");

    // 2. 防冲击单步步幅拦截（当前 7.0°C，目标 10.0°C，步幅 3.0°C > 2.0°C）
    const stepShock = evaluateClientTuningGuardrail(chilled, 10.0, 7.0);
    expect(stepShock.allowed).toBe(false);
    expect(stepShock.code).toBe("step_too_large");

    // 3. 合规微调放行（当前 7.0°C，目标 8.0°C，步幅 1.0°C <= 2.0°C）
    const safeTune = evaluateClientTuningGuardrail(chilled, 8.0, 7.0);
    expect(safeTune.allowed).toBe(true);
    expect(safeTune.code).toBe("ok");
  });

  it("按设备语义精准匹配推荐微调参数，并对纯计量电表/传感器自动隐藏微调面板", () => {
    const meterRec = recommendTuningSpecsForDevice(
      DEFAULT_CONTROL_TUNING_SPECS,
      "1#进线多功能智能电表 smart_meter",
      { active_power_kw: 142.5 },
    );
    expect(meterRec.applicable).toEqual([]);
    expect(meterRec.primaryKey).toBeNull();

    const sensorRec = recommendTuningSpecsForDevice(
      DEFAULT_CONTROL_TUNING_SPECS,
      "室外温湿度环境传感器 env_sensor",
      { ambient_temp_c: 26.4 },
    );
    expect(sensorRec.applicable).toEqual([]);

    const pumpRec = recommendTuningSpecsForDevice(
      DEFAULT_CONTROL_TUNING_SPECS,
      "一次冷冻水循环水泵#1 hvac_pump",
      { freq_setpoint: 46.5 },
    );
    expect(pumpRec.primaryKey).toBe("pump_freq_setpoint");
    expect(resolveLiveValueForTuningSpec({ freq_setpoint: 46.5 }, pumpRec.applicable[0])).toBe(46.5);

    const chillerRec = recommendTuningSpecsForDevice(
      DEFAULT_CONTROL_TUNING_SPECS,
      "1#磁悬浮离心冷水机组 chiller",
      { cool_setpoint_c: 7.5 },
    );
    expect(chillerRec.primaryKey).toBe("chilled_water_setpoint");
    expect(resolveLiveValueForTuningSpec({ cool_setpoint_c: 7.5 }, chillerRec.applicable[0])).toBe(7.5);

    // 供热态热泵（出水 45°C）优先推荐采暖热水设定温度，且不把 45°C 误识别为冷冻水设定点
    const hpHeatingRec = recommendTuningSpecsForDevice(
      DEFAULT_CONTROL_TUNING_SPECS,
      "天骄1#开利风冷热泵 30RQ",
      { outlet_water_temp_c: 45.0 },
    );
    expect(hpHeatingRec.primaryKey).toBe("heating_water_setpoint");
    const chilledSpec = DEFAULT_CONTROL_TUNING_SPECS.find((s) => s.key === "chilled_water_setpoint")!;
    expect(resolveLiveValueForTuningSpec({ outlet_water_temp_c: 45.0 }, chilledSpec)).toBeNull();
  });

  it("2D 运行态右侧设备检查器（HmiRuntimeActionHost）对齐 ngx-inspector-ui-standard 并接入五道护栏微调", () => {
    const hostCode = fs.readFileSync(
      path.join(srcDir, "features/hmi-editor/components/HmiRuntimeActionHost.tsx"),
      "utf8",
    );
    expect(hostCode).toContain('data-testid="hmi-runtime-device-inspector"');
    expect(hostCode).toContain("bg-[#0c1626]");
    expect(hostCode).toContain("NGX_CARD_CLS");
    expect(hostCode).toContain("<NgxSelect");
    expect(hostCode).toContain("fetchControlTuningSpecs");
    expect(hostCode).toContain("executeControlledTune");
    expect(hostCode).toContain("受控参数微调");
    expect(hostCode).toContain("五道工控护栏");
    expect(hostCode).toContain("演练预检");
    expect(hostCode).toContain("受控微调下发");
    // 严禁在 2D 运行态检查器中使用浏览器原生 window.confirm 或裸 <select>
    expect(hostCode).not.toContain("window.confirm");
    expect(hostCode).not.toContain("<select");
  });

  it("3D 运行态右侧设备检查器（#deviceDrawer）升级为贴边全高面板、接入 tuning-specs/tune/receipt、保持院领导总览只读隔离且收敛为单一真相源（移除冗余镜像与裸 RPC 穿透）", () => {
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
    expect(bridge).not.toContain('p.startsWith("/api/plugins/rpc/oneway/")');

    expect(html).toContain('id="deviceDrawer" data-testid="twin-runtime-device-inspector"');
    expect(html).toContain('id="drawerGuardTuneWrap"');
    expect(html).toContain("/api/energy/control/tuning-specs");
    expect(html).toContain("/api/energy/control/tune");
    expect(html).toContain("/api/energy/control/receipt");
    expect(html).toContain("renderDeviceGuardTuningCard3d");
    expect(html).toContain("executeControlledTune3d");
    expect(html).toContain('<select id="drawerTuneParamSel"');
    // 院区楼栋抽屉与领导只读视图严格隐藏微调卡
    expect(html).toContain('if (!activeDrawerDeviceId || String(activeDrawerDeviceId).startsWith("bldg:") || isReadonlyLeaderView())');

    expect(bridge).toContain('if (p === "/api/energy/control/tuning-specs" && method === "GET")');
    expect(bridge).toContain('if (p === "/api/energy/control/tune" && method === "POST")');
    expect(bridge).toContain('receiptKind: "tune"');
  });

  it("五院 10 号住院楼保留完整逐层楼板切片（RF + 9F~1F + B1 下钻）且地下机房移除底部重复启停按钮", () => {
    const html = fs.readFileSync(path.join(publicDir, "twin-visual-v3.html"), "utf8");

    // 1. 10号住院楼全入口（楼体点击、重点巡视卡片、楼栋名录、b10 视角胶囊）统一支持逐层楼板切片
    expect(html).toContain("function canBuildingFloorSlice(bldg)");
    expect(html).toContain("RF · 屋面热泵与冷却塔层");
    expect(html).toContain("地下冷热源机房");
    expect(html).toContain("查看该楼后勤保障档案");
    expect(html).not.toContain("查看该楼冷热负荷分摊");
    expect(html).toContain('if (triggerMode === "onClick" && canBuildingFloorSlice(bldg))');

    // 2. 地下机房底部停靠栏仅展示全局工况总览与筛选，彻底剔除与右侧检查器重复的底部单机启停按钮
    expect(html).toContain("机房工况总览");
    expect(html).not.toContain('id="btnDockStart"');
    expect(html).not.toContain('id="btnDockStop"');
    expect(html).toContain('id="btnGuardedStart3d"');
    expect(html).toContain('id="btnGuardedStop3d"');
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

    // 1. 1#~7# 运行态 (running=true, sys_run_state=5)
    for (let i = 1; i <= 7; i++) {
      const ts = seed.tsLatest[`dev-chiller-00${i}`];
      expect(ts.running).toBe(true);
      expect(ts.runtime_status).toBe("running");
      expect(ts.sys_run_state).toBe(5);
      expect(ts.alarm_code).toBe("NONE");
    }

    // 2. 8# 故障跳闸态 (running=false, sys_run_state=8, sys_fault_level=2, alarm_code=TH702)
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

    // 3. 9# 正常停机态 (running=false, runtime_status="idle", sys_run_state=1)
    const ts9 = seed.tsLatest["dev-chiller-009"];
    expect(ts9.running).toBe(false);
    expect(ts9.runtime_status).toBe("idle");
    expect(ts9.sys_run_state).toBe(1);
    expect(ts9.sys_fault_level).toBe(0);
    expect(ts9.alarm_code).toBe("NONE");

    // 4. 3D 渲染器包含运行高速旋转、故障磁阻卡滞微颤 (stallJitter) 与停机惯性刹停 + 机身/叶轮三态着色
    expect(html).toContain("this._fanSlotVels");
    expect(html).toContain("const stallJitter =");
    expect(html).toContain("d.chillerUnitIdx >= 0 && uSt && !isPipe");

    // 5. 2D 组态画布同步支持运行冰青全速、故障绯红慢速反转脉冲与停机石板灰静止叶轮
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

    // 1. 顶栏彻底移除旧版手动双按钮切换 #viewProfileSwitchWrap / #btnProfileLeader / #btnProfileOperator
    expect(html).not.toContain('id="viewProfileSwitchWrap"');
    expect(html).not.toContain('id="btnProfileLeader"');
    expect(html).not.toContain('id="btnProfileOperator"');

    // 2. 按场景天然只读属性 + 当前登录账号 allowEnergyControl 自动决定远控与微调权限，更多菜单保留可选只读汇报锁
    expect(html).toContain("function isSceneNaturallyReadonly()");
    expect(html).toContain("function canAccountControl3d()");
    expect(html).toContain("function readonlyReasonText3d()");
    expect(html).toContain('id="btnToggleReadonlyLock"');
    expect(html).toContain("/api/auth/user");
    expect(html).toContain("allowEnergyControl");

    // 3. 2D 组态运行态同步校验 /api/auth/user allowEnergyControl 并区分无权限只读账号与只读汇报模式文案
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

  it("冷热源序列群控、GB 50189 机房能效、软表冷热负荷与单机甜点诊断在 2D 组态与 3D 机房检查器同构闭环", () => {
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

    // 8# 故障机 (TH702) 自动剔除且不进入推荐最优集
    const u8 = matchSequenceUnitForEntity(plant, "dev-chiller-008", "8# 开利风冷热泵", "heat_pump");
    expect(u8).not.toBeNull();
    expect(u8!.faulted).toBe(true);
    expect(u8!.faultCode).toBe("TH702");
    expect(u8!.recommendedInOptimal).toBe(false);

    // 非主机设备（水泵、电表）严格返回 null，不误贴主机甜点卡片
    expect(matchSequenceUnitForEntity(plant, "dev-pump-001", "一次循环水泵#1", "hvac_pump")).toBeNull();
    expect(parseSweetSpotBounds("40%~75%")).toEqual({ min: 40, max: 75 });

    // 2D 运行态检查器与顶部机房能效铭牌契约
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
    // 光学比例护栏：EnergyGlyph 尺寸严格 >= 15px
    expect(hostCode).not.toMatch(/size=\{(1[0-3]|[0-9])\}/);

    // 3D 运行态右侧检查器与底部工况总览栏及单一真相源契约
    const v3HtmlPath = path.join(publicDir, "twin-visual-v3.html");
    const engineHtmlPath = path.join(publicDir, "twin-engine.html");
    const bridgePath = path.join(publicDir, "twin-api-bridge.js");
    const bridgeV3Path = path.join(publicDir, "twin-api-bridge-v3.js");
    expect(fs.existsSync(engineHtmlPath)).toBe(false);
    expect(fs.existsSync(bridgePath)).toBe(false);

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
