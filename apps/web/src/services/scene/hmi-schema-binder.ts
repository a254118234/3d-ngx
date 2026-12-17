import { formatPlatformDeviceName } from "@idt/data-adapter";
import type { Device, DeviceBinding, ParsedHmiScene } from "@idt/shared-types";

/**
 * 基于 GLB 内置 `extras.hmi` Schema (`hmi-scene/1`) 的动态设备状态、动作、遥测与属性自动绑定器。
 *
 * 100% 遵循零硬编码铁律：不写死任何具体 `dev-*` UUID，按平台实时返回的客户设备列表
 * （`label` / `name` / `type`）自动匹配：
 *   - 模块机 `1`~`9` → 风扇转动 (`spin:fan`)、故障指示灯 (`blink:led`)、四态状态环 (`sys_run_state`)、
 *     铭牌四项 (`温度`/`功率`/`开度`/`运行状态`) 以及 `SERVER_SCOPE` 设备属性 (`rated_cooling_kw`/`glycol_pct`/`nominal_water_dp_kpa`)
 *   - 支路电动阀 `XV-101`~`XV-109` → 随对应模块机 `valve_open` 播放开闭动画并联动支管三态水流
 *   - 立式管道离心泵 `立式管道离心泵` / `_2` + 主管蝶阀 `V-101,103,105,106` + 压力表 `PI-101,102` →
 *     水泵运行驱动压力表摆针 (`swing:gauge`)、主管阀门开闭与主管水流动画
 *   - PLC 控制柜 `PLC控制柜` / `_2` → 通讯指示灯闪烁 (`blink:led`) 与柜门开合 (`swing:door`)
 *   - 院区建筑节点 `Bldg_HVAC_*` / `Bldg_HYD_*` / `Bldg_NW_*` → 绑定主模块、循环泵与总进线遥测及场站属性
 */

function extractIndexNumber(text: string): number | null {
  const m = /(?:^|[^\d])([1-9]|1[0-6])\s*[#＃号]/.exec(text) ?? /(?:模块机|主机|从机|泵|柜)[\s_-]*([1-9])/.exec(text) ?? /00([1-9])$/.exec(text);
  return m ? Number(m[1]) : null;
}

function displayLabel(device: Device): string {
  return formatPlatformDeviceName({ name: device.name, label: device.label }) || device.label || device.name || device.id;
}

function isCarrierModule(device: Device): boolean {
  return /开利|carrier|TJ-HP-/i.test(`${device.label ?? ""} ${device.name}`);
}

export function autoBindHmiSchemaToDevices(args: {
  hmi: ParsedHmiScene | null | undefined;
  devices: Device[];
  siteAssetId?: string;
}): DeviceBinding[] {
  const { hmi, devices } = args;
  if (!hmi || devices.length === 0) return [];

  const heatPumps = devices
    .filter((d) => /heat_pump|chiller|模块机|热泵|冷水机|冷热机/i.test(`${d.type} ${d.label ?? ""} ${d.name}`))
    .sort((a, b) => (extractIndexNumber(`${a.label ?? ""} ${a.name} ${a.id}`) ?? 99) - (extractIndexNumber(`${b.label ?? ""} ${b.name} ${b.id}`) ?? 99));

  const pumps = devices
    .filter((d) => /hvac_pump|pump|离心泵|循环泵|水泵/i.test(`${d.type} ${d.label ?? ""} ${d.name}`) && !heatPumps.includes(d))
    .sort((a, b) => (extractIndexNumber(`${a.label ?? ""} ${a.name} ${a.id}`) ?? 99) - (extractIndexNumber(`${b.label ?? ""} ${b.name} ${b.id}`) ?? 99));

  const plcs = devices
    .filter((d) => /plc|控制柜|controller/i.test(`${d.type} ${d.label ?? ""} ${d.name}`))
    .sort((a, b) => (extractIndexNumber(`${a.label ?? ""} ${a.name} ${a.id}`) ?? 99) - (extractIndexNumber(`${b.label ?? ""} ${b.name} ${b.id}`) ?? 99));

  const meters = devices.filter((d) => /meter|电表|进线/i.test(`${d.type} ${d.label ?? ""} ${d.name}`));
  const leadHp = heatPumps[0];
  const leadPump = pumps[0];
  const secondPump = pumps[1];
  const leadMeter = meters[0];

  // Do not bind a missing module, pump, meter or cabinet to a different device.
  const moduleByNumber = new Map<number, Device | undefined>();
  for (const hp of heatPumps) {
    const archiveNo = /^(?:SIM-)?TJ-HP-0([1-9])$/i.exec(hp.name);
    const num = extractIndexNumber(`${hp.label ?? ""} ${hp.name}`) ??
      (archiveNo ? Number(archiveNo[1]) : /^[0-9a-f-]{36}$/i.test(hp.id) ? null : extractIndexNumber(hp.id));
    if (num != null) moduleByNumber.set(num, moduleByNumber.has(num) ? undefined : hp);
  }
  const pickModuleDevice = (moduleNum: number) => moduleByNumber.get(moduleNum);

  const bindings: DeviceBinding[] = [];

  // 1. Bind HMI Devices (`1`..`9` Chiller Modules, Centrifugal Pumps, PLC Cabinets, or Campus Buildings)
  for (const hmiDev of hmi.devices) {
    const node = hmiDev.node;
    if (!node) continue;

    // Case A: Chiller Cabinet Group Modules (`node: "1".."9"` or `modelName: "风冷冷水机"`)
    const modNum = /^[1-9]$/.test(node) ? Number(node) : hmiDev.tag ? extractIndexNumber(hmiDev.tag) : null;
    if (modNum != null && (/模块机|冷水机|热泵/i.test(`${hmiDev.name} ${hmiDev.modelName ?? ""}`) || /^[1-9]$/.test(node))) {
      const target = pickModuleDevice(modNum);
      if (!target) continue;
      const dLabel = displayLabel(target);
      const carrier = isCarrierModule(target);
      const spinAct = hmiDev.actions.find((a) => a.id.includes("spin") || a.label.includes("风扇"));
      const ledAct = hmiDev.actions.find((a) => a.id.includes("blink") || a.label.includes("指示灯"));

      const moduleBinding: DeviceBinding = {
        id: `auto-bind-module-${node}`,
        sceneEntityId: node,
        deviceId: target.id,
        deviceName: dLabel,
        target: { entityType: "DEVICE", entityId: target.id, name: dLabel },
        statusMapping: {
          telemetryKey: "sys_run_state",
          rules: [
            { operator: "eq", value: 8, state: "alarm" },
            { operator: "eq", value: 7, state: "warning" },
            { operator: "eq", value: 1, state: carrier ? "normal" : "offline" },
            { operator: "eq", value: 5, state: "normal" },
          ],
        },
        telemetryMappings: [
          { field: "温度", telemetryKey: "water_out_temp", label: "温度", unit: "℃", displayType: "number" },
          { field: "功率", telemetryKey: "power_total", label: "功率", unit: "kW", displayType: "number" },
          { field: "开度", telemetryKey: "load_rate", label: "开度", unit: "%", displayType: "number" },
          { field: "运行状态", telemetryKey: "sys_run_state", label: "运行状态", displayType: "text" },
          { field: "进水温度", telemetryKey: "water_in_temp", label: "进水温度", unit: "℃", displayType: "number" },
          { field: "排气温度", telemetryKey: "discharge_temp_c", label: "排气温度", unit: "℃", displayType: "number" },
          { field: "板换压降", telemetryKey: "water_pressure_drop_kpa", label: "板换压降", unit: "kPa", displayType: "number" },
        ],
        actionMappings: [
          ...(spinAct
            ? [{ actionId: spinAct.id, label: spinAct.label, clip: spinAct.clip,
                ...(carrier ? { telemetryKey: "running", whenValue: true } : { commandId: "setSystemPower" }) }]
            : []),
          ...(ledAct
            ? [{ actionId: ledAct.id, label: ledAct.label, clip: ledAct.clip, telemetryKey: "alarm_active", whenValue: true }]
            : []),
        ],
        points: [
          { slot: "nameplate.waterOutTemp", source: "telemetry", key: "water_out_temp", unit: "℃", displayType: "number" },
          { slot: "nameplate.power", source: "telemetry", key: "power_total", unit: "kW", displayType: "number" },
          { slot: "nameplate.loadRate", source: "telemetry", key: "load_rate", unit: "%", displayType: "number" },
          { slot: "nameplate.runState", source: "telemetry", key: "sys_run_state", displayType: "number" },
          { slot: "spec.ratedCoolingKw", source: "attribute", scope: "SERVER_SCOPE", key: "rated_cooling_kw", unit: "kW", displayType: "number" },
          { slot: "spec.ratedInputPowerKw", source: "attribute", scope: "SERVER_SCOPE", key: "rated_input_power_kw", unit: "kW", displayType: "number" },
          { slot: "spec.waterFlowM3h", source: "attribute", scope: "SERVER_SCOPE", key: "water_flow_m3h", unit: "m³/h", displayType: "number" },
          { slot: "spec.refrigerant", source: "attribute", scope: "SERVER_SCOPE", key: "refrigerant", displayType: "text" },
          { slot: "spec.glycolPct", source: "attribute", scope: "SERVER_SCOPE", key: "glycol_pct", unit: "%", displayType: "number" },
          { slot: "spec.nominalWaterDpKpa", source: "attribute", scope: "SERVER_SCOPE", key: "nominal_water_dp_kpa", unit: "kPa", displayType: "number" },
        ],
      };
      if (carrier) {
        // The Carrier module table has no individual power, loading, discharge temperature or pressure.
        moduleBinding.telemetryMappings = moduleBinding.telemetryMappings!.filter(m =>
          ["water_in_temp", "water_out_temp", "sys_run_state"].includes(m.telemetryKey));
        moduleBinding.telemetryMappings.push(
          { field: "运行压缩机", telemetryKey: "compressors_running", label: "运行压缩机", unit: "台", displayType: "number" },
          { field: "报警码", telemetryKey: "alarm_code", label: "报警码", displayType: "text" },
        );
        moduleBinding.points = moduleBinding.points!.filter(p => !["power_total", "load_rate"].includes(p.key));
      }
      bindings.push(moduleBinding);
      continue;
    }

    // Case B: Vertical Centrifugal Pumps (`立式管道离心泵`, `立式管道离心泵_2`)
    if (/离心泵|循环泵|水泵/i.test(`${node} ${hmiDev.name}`)) {
      const isSecond = /_2|2#|\s2$/.test(`${node} ${hmiDev.name}`);
      const target = isSecond ? secondPump : leadPump;
      if (!target) continue;
      const dLabel = displayLabel(target);
      const gaugeAct = hmiDev.actions.find((a) => a.id.includes("swing") || a.label.includes("指针"));
      bindings.push({
        id: `auto-bind-pump-${node}`,
        sceneEntityId: node,
        deviceId: target.id,
        deviceName: dLabel,
        target: { entityType: "DEVICE", entityId: target.id, name: dLabel },
        statusMapping: {
          telemetryKey: "running",
          rules: [
            { operator: "eq", value: false, state: "offline" },
            { operator: "eq", value: true, state: "normal" },
          ],
        },
        telemetryMappings: [
          { field: "频率", telemetryKey: "pump_freq", label: "运行频率", unit: "Hz", displayType: "number" },
          { field: "功率", telemetryKey: "pv_power_kw", label: "电机功率", unit: "kW", displayType: "number" },
          { field: "温升", telemetryKey: "inverter_temp_c", label: "电机温升", unit: "℃", displayType: "number" },
          { field: "运行状态", telemetryKey: "running", label: "运行状态", displayType: "boolean" },
        ],
        actionMappings: gaugeAct
          ? [{ actionId: gaugeAct.id, label: gaugeAct.label, clip: gaugeAct.clip, telemetryKey: "running", whenValue: true }]
          : [],
        points: [
          { slot: "pump.freq", source: "telemetry", key: "pump_freq", unit: "Hz", displayType: "number" },
          { slot: "pump.power", source: "telemetry", key: "pv_power_kw", unit: "kW", displayType: "number" },
          { slot: "pump.ratedFlow", source: "attribute", scope: "SERVER_SCOPE", key: "rated_flow_m3h", unit: "m³/h", displayType: "number" },
          { slot: "pump.ratedHead", source: "attribute", scope: "SERVER_SCOPE", key: "rated_head_m", unit: "m", displayType: "number" },
          { slot: "pump.ratedPower", source: "attribute", scope: "SERVER_SCOPE", key: "rated_input_power_kw", unit: "kW", displayType: "number" },
          { slot: "pump.ratedSpeed", source: "attribute", scope: "SERVER_SCOPE", key: "rated_speed_rpm", unit: "rpm", displayType: "number" },
        ],
      });
      continue;
    }

    // Case C: PLC Control Cabinets (`PLC控制柜`, `PLC控制柜_2`)
    if (/plc|控制柜/i.test(`${node} ${hmiDev.name}`)) {
      const isSecond = /_2|2#|\s2$/.test(`${node} ${hmiDev.name}`);
      const target = isSecond ? plcs[1] : plcs[0];
      if (!target) continue;
      const dLabel = displayLabel(target);
      const ledAct = hmiDev.actions.find((a) => a.id.includes("blink") || a.label.includes("指示灯"));
      const doorAct = hmiDev.actions.find((a) => a.id.includes("door") || a.label.includes("柜门"));
      bindings.push({
        id: `auto-bind-plc-${node}`,
        sceneEntityId: node,
        deviceId: target.id,
        deviceName: dLabel,
        target: { entityType: "DEVICE", entityId: target.id, name: dLabel },
        statusMapping: {
          telemetryKey: "running",
          rules: [
            { operator: "eq", value: false, state: "offline" },
            { operator: "eq", value: true, state: "normal" },
          ],
        },
        telemetryMappings: [
          { field: "在线从机", telemetryKey: "online_slaves", label: "在线从机数", unit: "台", displayType: "number" },
          { field: "运行状态", telemetryKey: "running", label: "通讯状态", displayType: "boolean" },
        ],
        actionMappings: [
          ...(ledAct ? [{ actionId: ledAct.id, label: ledAct.label, clip: ledAct.clip, telemetryKey: "running", whenValue: true }] : []),
          ...(doorAct ? [{ actionId: doorAct.id, label: doorAct.label, clip: doorAct.clip, telemetryKey: "cabinet_door_open", whenValue: true }] : []),
        ],
        points: [
          { slot: "plc.protocol", source: "attribute", scope: "SERVER_SCOPE", key: "protocol_spec", displayType: "text" },
        ],
      });
      continue;
    }

    // Case D: Hospital Campus GLB Buildings (`Bldg_HVAC_*`, `Bldg_HYD_*`, `Bldg_NW_*`, etc.)
    if (node.startsWith("Bldg_HVAC")) {
      if (!leadHp) continue;
      const dLabel = displayLabel(leadHp);
      bindings.push({
        id: `auto-bind-campus-hvac`,
        sceneEntityId: node,
        deviceId: leadHp.id,
        deviceName: dLabel,
        statusMapping: { telemetryKey: "sys_run_state", rules: [{ operator: "eq", value: 8, state: "alarm" }, { operator: "eq", value: 5, state: "normal" }] },
        telemetryMappings: [
          { field: "供水温度", telemetryKey: "water_out_temp", label: "供水温度", unit: "℃", displayType: "number" },
          { field: "回水温度", telemetryKey: "water_in_temp", label: "回水温度", unit: "℃", displayType: "number" },
          { field: "功率", telemetryKey: "power_total", label: "主机功率", unit: "kW", displayType: "number" },
        ],
        actionMappings: [],
      });
    } else if (node.startsWith("Bldg_HYD")) {
      if (!leadPump) continue;
      const dLabel = displayLabel(leadPump);
      bindings.push({
        id: `auto-bind-campus-hyd`,
        sceneEntityId: node,
        deviceId: leadPump.id,
        deviceName: dLabel,
        telemetryMappings: [
          { field: "循环泵频率", telemetryKey: "pump_freq", label: "循环泵频率", unit: "Hz", displayType: "number" },
          { field: "水泵功率", telemetryKey: "pv_power_kw", label: "水泵功率", unit: "kW", displayType: "number" },
        ],
        actionMappings: [],
      });
    } else if (node.startsWith("Bldg_") && leadMeter) {
      const dLabel = displayLabel(leadMeter);
      bindings.push({
        id: `auto-bind-campus-${node}`,
        sceneEntityId: node,
        deviceId: leadMeter.id,
        deviceName: dLabel,
        telemetryMappings: [
          { field: "总进线功率", telemetryKey: "active_power_kw", label: "总进线功率", unit: "kW", displayType: "number" },
        ],
        actionMappings: [],
      });
    }
  }

  // 2. Bind HMI Valves (`XV-101`..`XV-109` motorized branch valves + `V-101..106` header butterfly valves)
  for (const valve of hmi.valves) {
    const xvMatch = /^XV-10([1-9])$/i.exec(valve.node);
    let target: Device | undefined;
    if (xvMatch) {
      target = pickModuleDevice(Number(xvMatch[1]));
      // Carrier's module register table provides no feedback for the external branch valve.
      if (target && isCarrierModule(target)) continue;
    } else if (valve.node === "V-101" || valve.node === "V-105") {
      target = secondPump;
    } else {
      target = leadPump;
    }
    if (!target) continue;
    bindings.push({
      id: `auto-bind-valve-${valve.node}`,
      sceneEntityId: valve.node,
      deviceId: target.id,
      deviceName: `${valve.node} ${valve.typeLabel || "阀门"} (${displayLabel(target)})`,
      telemetryMappings: [
        { field: "阀门开闭", telemetryKey: "valve_open", label: "阀门开闭", displayType: "boolean" },
      ],
      actionMappings: [
        ...(valve.clips?.open ? [{ actionId: "open", label: "打开阀门", clip: valve.clips.open, telemetryKey: "valve_open", whenValue: true }] : []),
        ...(valve.clips?.close ? [{ actionId: "close", label: "关闭阀门", clip: valve.clips.close, telemetryKey: "valve_open", whenValue: false }] : []),
      ],
    });
  }

  // 3. Bind HMI Pressure Gauges (`PI-101`, `PI-102`)
  for (const inst of hmi.instruments) {
    const target = inst.node === "PI-101" ? secondPump : leadPump;
    if (!target) continue;
    bindings.push({
      id: `auto-bind-inst-${inst.node}`,
      sceneEntityId: inst.node,
      deviceId: target.id,
      deviceName: `${inst.node} ${inst.typeLabel || "压力表"}`,
      telemetryMappings: [
        { field: "压力投运", telemetryKey: "running", label: "投运状态", displayType: "boolean" },
      ],
      actionMappings: [
        ...(inst.clips?.on ? [{ actionId: "on", label: "仪表投运", clip: inst.clips.on, telemetryKey: "running", whenValue: true }] : []),
        ...(inst.clips?.off ? [{ actionId: "off", label: "仪表归零", clip: inst.clips.off, telemetryKey: "running", whenValue: false }] : []),
      ],
    });
  }

  return bindings;
}
