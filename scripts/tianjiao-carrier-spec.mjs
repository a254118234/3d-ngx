/**
 * 天骄科技园 · 开利（具体型号待逐台核对铭牌） 风冷热泵机组主数据与 ThingsBoard 2D/3D 模板定义。
 *
 * 严格对齐：
 *   - `/Users/cuijinlong/Documents/workspace/iot-rule-engine/风冷热泵机组/开利机组_天骄科技园` 手册 §4 技术参数、§17 MODBUS 点表、§18 故障码；
 *   - `tianjiao.glb` 真实建模几何（1#~9# 单排机组 + 供回水母管 + 预留水泵/阀门扩展槽）；
 *   - ThingsBoard 4.4 `EntityAlias` + `TargetDevice` + `DataKey` + `ScadaSymbolBehavior` 标准契约。
 */

export const TIANJIAO_SITE_FALLBACK_ID = "ea4dfa00-ef35-11f1-ab10-4ba0b32640cd";

export const CARRIER_VENDOR = {
  code: "carrier",
  name: "开利",
  label: "开利空调冷冻 (Carrier)",
};

export const CARRIER_MODEL = {
  code: "30rq130vhs",
  name: "30RQ130VHS",
  label: "30RQ130VHS (130kW 涡旋式风冷热泵)",
  energyTypeCode: "env",
  deviceTypeCode: "air_cooled_heat_pump",
  wiring: "3P4W",
  isMeter: false,
  ratedCoolingKw: 130.0,
  ratedHeatingKw: 136.0,
  ratedCompressorKw: 35.8,
};

/** 系统和外机分设备上报，五个独立报警槽，四台压缩机分别留存。分组待核。 */
export const CARRIER_VENDOR_KEYS = {
  sys_run_state: "sys_run_state",
  sys_switch: "sys_switch",
  unit_switch: "unit_switch",
  compressors_running: "compressors_running",
  alarm_code_1: "alarm_code_1",
  alarm_code_2: "alarm_code_2",
  alarm_code_3: "alarm_code_3",
  alarm_code_4: "alarm_code_4",
  alarm_code_5: "alarm_code_5",
  sys_mode: "sys_mode",
  sys_fault_level: "sys_fault_level",
  sys_setpoint: "sys_setpoint",
  water_in_temp: "water_in_temp",
  water_out_temp: "water_out_temp",
  ambient_temp: "ambient_temp",
  compressor_a1: "compressor_a1",
  compressor_a2: "compressor_a2",
  compressor_b1: "compressor_b1",
  compressor_b2: "compressor_b2",
  pump_freq: "pump_freq",
  alarm_code: "alarm_code",
  power_total: "power_total",
  load_rate: "load_rate",
};

/** 开利手册 §18 代表性核心故障码字典（挂在 30RQ130VHS 型号 SERVER_SCOPE faultCodes） */
export const CARRIER_FAULT_CODES = [
  { codes: ["CM000"], desc: "室外主机通讯故障", analysis: "从机或水力模块与主机通讯中断", solution: "检查 A1/B1 与 A3/B3 手拉手通讯线及终端接地" },
  { codes: ["CM001", "CM002", "CM003", "CM004", "CM005", "CM006", "CM007", "CM008", "CM009"], desc: "室外从机通讯故障", analysis: "主机与对应地址从机通讯异常", solution: "核对 SW4 拨码地址 1~9 及通讯线屏蔽层" },
  { codes: ["CM070", "CM071", "CM072"], desc: "水力模块/变频水泵通讯故障", analysis: "主板与水泵变频器通讯异常", solution: "检查水泵控制柜供电与通讯接线" },
  { codes: ["CF021", "CF022", "CF027", "CF028"], desc: "机组地址或类型配置错误", analysis: "拨码超出 1~16 或单冷/热泵配置不一致", solution: "重新核对机组配置参数与 SW4 拨码" },
  { codes: ["TH701"], desc: "进水温度传感器失效", analysis: "进水温度探头开路/短路或通道异常", solution: "检查进水温度传感器阻值与主板端子" },
  { codes: ["TH702"], desc: "出水温度传感器失效", analysis: "出水温度探头开路/短路或通道异常", solution: "检查出水温度传感器阻值与主板端子" },
  { codes: ["TH705"], desc: "环境温度传感器失效", analysis: "冷凝器进风侧环温探头异常", solution: "检查环温传感器接线或更换探头" },
  { codes: ["TH709", "TH710", "TH711", "TH712"], desc: "压缩机排气温度传感器故障", analysis: "A1/A2/B1/B2 排气感温包异常", solution: "检查压缩机排气管感温包紧固与阻值" },
  { codes: ["PR731", "PR732", "PR733", "PR734"], desc: "吸排气压力传感器失效", analysis: "A/B 回路高低压传感器信号越限", solution: "检查压力变送器 5V 供电与信号线" },
  { codes: ["SW751"], desc: "机组电源相序/缺相故障", analysis: "380V 三相供电缺相、反相或电压不平衡 >2%", solution: "核查 L1/L2/L3 相序与进线断路器" },
  { codes: ["SW753"], desc: "板换水流量过低报警", analysis: "水路流量低于 16.8 m3/h 断开阈值或 Y 型过滤器脏堵", solution: "清洗 DN65 Y 型水过滤器并核查循环泵流量" },
  { codes: ["SW754", "SW755"], desc: "回路排气高压开关断开", analysis: "翅片盘管脏堵、轴流风机停转或冷媒过量", solution: "冲洗冷凝器翅片并检查轴流风机运行电流" },
  { codes: ["SW760", "SW761", "SW762", "SW763"], desc: "涡旋压缩机过载保护", analysis: "压缩机过流或绕组温升保护", solution: "测量三相工作电流与绝缘电阻" },
  { codes: ["VF501", "VF601"], desc: "变频水泵驱动报警", analysis: "1#/2# 变频泵过流或故障", solution: "检查水泵变频器故障码并复位" },
];

/** 网关设备承载的系统级测点（手册 §17 30001~30011） */
export const GATEWAY_MEASURE_POINTS = [
  { deviceField: "sys_run_state", standardField: "sys_run_state", standardName: "系统运行状态", unit: "", code: "30001" },
  { deviceField: "sys_switch", standardField: "sys_switch", standardName: "系统开关", unit: "", code: "30002" },
  { deviceField: "sys_mode", standardField: "sys_mode", standardName: "运行模式", unit: "", code: "30003" },
  { deviceField: "sys_fault_level", standardField: "sys_fault_level", standardName: "系统故障等级", unit: "", code: "30004" },
  { deviceField: "power_total", standardField: "power_total", standardName: "系统总功率", unit: "kW", code: "30005" },
  { deviceField: "sys_setpoint", standardField: "sys_setpoint", standardName: "系统设定点", unit: "℃", code: "30006" },
  { deviceField: "water_in_temp", standardField: "water_in_temp", standardName: "总管进水温度", unit: "℃", code: "30007" },
  { deviceField: "water_out_temp", standardField: "water_out_temp", standardName: "总管出水温度", unit: "℃", code: "30008" },
  { deviceField: "ambient_temp", standardField: "ambient_temp", standardName: "室外环境温度", unit: "℃", code: "30009" },
  { deviceField: "load_rate", standardField: "load_rate", standardName: "系统加载容量", unit: "%", code: "30010" },
  { deviceField: "pump_freq", standardField: "pump_freq", standardName: "水泵运行频率", unit: "Hz", code: "30011" },
];

/** 每台开利热泵模块机的标准测点（手册 §17 30003+100a ~ 30063+100a，入参为系统内地址，非全园设备序号） */
export function buildUnitMeasurePoints(address) {
  if (!Number.isInteger(address) || address < 1 || address > 16) throw new RangeError("外机地址必须是 1~16");
  const base = 30000 + address * 100;
  return [
    { deviceField: "unit_switch", standardField: "unit_switch", standardName: "外机开关", unit: "", code: String(base + 3) },
    { deviceField: "sys_mode", standardField: "sys_mode", standardName: "运行模式", unit: "", code: String(base + 4) },
    { deviceField: "sys_fault_level", standardField: "sys_fault_level", standardName: "故障等级", unit: "", code: String(base + 5) },
    { deviceField: "compressor_a1", standardField: "compressor_a1", standardName: "压缩机A1状态", unit: "", code: String(base + 6) },
    { deviceField: "compressor_a2", standardField: "compressor_a2", standardName: "压缩机A2状态", unit: "", code: String(base + 7) },
    { deviceField: "compressor_b1", standardField: "compressor_b1", standardName: "压缩机B1状态", unit: "", code: String(base + 8) },
    { deviceField: "compressor_b2", standardField: "compressor_b2", standardName: "压缩机B2状态", unit: "", code: String(base + 9) },
    { deviceField: "water_in_temp", standardField: "water_in_temp", standardName: "进水温度", unit: "℃", code: String(base + 20) },
    { deviceField: "water_out_temp", standardField: "water_out_temp", standardName: "出水温度", unit: "℃", code: String(base + 21) },
    ...Array.from({ length: 5 }, (_, i) => {
      const key = `alarm_code_${i + 1}`;
      return { deviceField: key, standardField: key, standardName: `外机报警码 ${i + 1}`, unit: "", code: String(base + 44 + 4 * i), words: 4 };
    }),
  ];
}

export const GATEWAY_RPC_METHODS = [
  { id: "setSystemPower", label: "系统群控启停", params: [{ name: "on", type: "boolean" }], note: "Modbus 40051 (0=关机, 1=开机)" },
  { id: "setSystemMode", label: "系统冷热模式", params: [{ name: "mode", type: "number" }], note: "Modbus 40052 (0=制冷, 1=制热)" },
  { id: "setSystemSetpoint", label: "系统出水设定点", params: [{ name: "value", type: "number" }], note: "Modbus 40062/40063 (实际温度×10)" },
  { id: "resetAlarm", label: "外机故障复位", params: [{ name: "unitMask", type: "number" }], note: "Modbus 40057 (按系统内地址映射，需核对现场地址)" },
];

const BOX_SVG =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="180" height="106" viewBox="0 0 180 106">` +
      `<rect x="4" y="4" width="172" height="98" rx="8" fill="rgba(11,29,48,0.86)" stroke="#1ed7ff" stroke-width="2.2"/>` +
      `<line x1="4" y1="34" x2="176" y2="34" stroke="rgba(30,215,255,0.35)" stroke-width="1.2"/>` +
      `</svg>`,
  );

const GW_SVG =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="210" height="118" viewBox="0 0 210 118">` +
      `<rect x="4" y="4" width="202" height="110" rx="10" fill="rgba(12,35,58,0.92)" stroke="#38bdf8" stroke-width="2.6"/>` +
      `<line x1="4" y1="36" x2="206" y2="36" stroke="rgba(56,189,248,0.45)" stroke-width="1.4"/>` +
      `</svg>`,
  );

function makePipe(id, points, color, glow) {
  return {
    id,
    points,
    manual: true,
    kind: "liquid",
    style: "classic",
    color,
    glow,
    innerColor: glow,
    innerOpacity: 0.95,
    width: 8,
    opacity: 0.95,
    speed: 1.1,
    flowDirection: "forward",
    flowState: "running",
    speedRamp: 0,
    fillRatio: 1,
    arrowSpacing: 36,
    flowLength: 24,
    flowDensity: 24,
    fadeStart: 0,
    fadeEnd: 0,
    lineCap: "round",
    segmentColor: "#79ff45",
    segmentSplit: 50,
    unifiedSpeed: true,
    valvePosition: 55,
    rotation: 0,
    scale: 1,
    animated: true,
  };
}

/**
 * 构建 1920×1080 工业宽屏 2D 工艺组态工程 + ThingsBoard 4.4 标准 `hmiBindings` 文档：
 *   - 左侧首部：1 台边缘采集网关 + PLC-1(5台)/PLC-2(4台) 485 架构说明 + 水泵/电表/电动阀二期预留区；
 *   - 右侧主体：与 3D `tianjiao.glb` 严格对应的 1#~9# 开利 30RQ130 风冷热泵阵列（上排 PLC-1: 1#~5#，下排 PLC-2: 6#~9#），
 *     全量接入 7℃ 供水母管与 12℃ 回水母管流光管网；
 *   - 顶部总览：系统总功率、供水总温、回水总温、室外环温 4 组 ThingsBoard DataKey 实时数字牌。
 */
export function buildTianjiao2dHmiArtifacts({ siteId, plantGroupId, gateway, units }) {
  const devices = [];
  const pipes = [];
  const texts = [];
  const layerOrder = [];

  const entityAliases = {
    site_asset: {
      id: "site_asset",
      alias: "天骄科技园场站",
      filter: { type: "singleEntity", resolveMultiple: false, singleEntity: { entityType: "ASSET", id: siteId } },
    },
    plant_group: {
      id: "plant_group",
      alias: "风冷热泵冷热站",
      filter: { type: "singleEntity", resolveMultiple: false, singleEntity: { entityType: "ASSET", id: plantGroupId } },
    },
    edge_gateway: {
      id: "edge_gateway",
      alias: "边缘采集网关",
      filter: { type: "singleEntity", resolveMultiple: false, singleEntity: { entityType: "DEVICE", id: gateway.id } },
    },
    all_heat_pumps: {
      id: "all_heat_pumps",
      alias: "1#~9# 开利风冷热泵群",
      filter: { type: "entityList", resolveMultiple: true, entityType: "DEVICE", entityList: units.map((u) => u.id) },
    },
  };

  const symbolBindings = {};

  // 1) 供回水主母管（置于底层）
  pipes.push(
    makePipe("pipe-supply-row1", [{ x: 340, y: 390 }, { x: 1810, y: 390 }], "#0ea5e9", "#67e8f9"),
    makePipe("pipe-return-row1", [{ x: 1810, y: 425 }, { x: 340, y: 425 }], "#2563eb", "#93c5fd"),
    makePipe("pipe-supply-row2", [{ x: 340, y: 785 }, { x: 1550, y: 785 }], "#0ea5e9", "#67e8f9"),
    makePipe("pipe-return-row2", [{ x: 1550, y: 820 }, { x: 340, y: 820 }], "#2563eb", "#93c5fd"),
    makePipe("pipe-header-link", [{ x: 340, y: 390 }, { x: 340, y: 785 }], "#0ea5e9", "#67e8f9"),
  );
  for (const p of pipes) layerOrder.push(`pipe:${p.id}`);

  // 2) 边缘采集网关图元
  const gwObjId = "device-gw";
  devices.push({
    id: gwObjId,
    name: "边缘采集网关",
    src: GW_SVG,
    x: 68,
    y: 230,
    w: 220,
    h: 118,
    rotation: 0,
    contentBounds: { x: 0.02, y: 0.03, w: 0.96, h: 0.94 },
  });
  layerOrder.push(`device:${gwObjId}`);
  symbolBindings[gwObjId] = {
    targetDevice: { type: "entity", entityAliasId: "edge_gateway", label: gateway.label },
    dataKeys: [
      { name: "power_total", type: "timeseries", label: "总功率", units: "kW", decimals: 1 },
      { name: "load_rate", type: "timeseries", label: "总加载", units: "%", decimals: 1 },
    ],
    behavior: {
      runningState: { action: "GET_TIME_SERIES", getTimeSeries: { key: "sys_run_state" } },
      warningState: { action: "GET_TIME_SERIES", getTimeSeries: { key: "sys_fault_level" }, operator: "eq", compareValue: 1 },
      criticalState: { action: "GET_TIME_SERIES", getTimeSeries: { key: "sys_fault_level" }, operator: "gte", compareValue: 2 },
      controlAction: { action: "EXECUTE_RPC", actionLabel: "系统启停", executeRpc: { method: "setSystemPower", params: { on: true } } },
    },
  };

  // 3) 9 台开利 30RQ130 风冷热泵模块机（PLC-1: 1#~5# 上排，PLC-2: 6#~9# 下排）
  units.forEach((u, idx) => {
    const unitNo = idx + 1;
    const aliasId = `unit_${unitNo}`;
    entityAliases[aliasId] = {
      id: aliasId,
      alias: u.label,
      filter: { type: "singleEntity", resolveMultiple: false, singleEntity: { entityType: "DEVICE", id: u.id } },
    };

    const isRow1 = unitNo <= 5;
    const col = isRow1 ? unitNo - 1 : unitNo - 6;
    const x = 400 + col * 290;
    const y = isRow1 ? 235 : 630;
    const objId = `device-unit-${unitNo}`;

    devices.push({
      id: objId,
      name: `${unitNo}# 开利热泵`,
      src: BOX_SVG,
      x,
      y,
      w: 206,
      h: 112,
      rotation: 0,
      contentBounds: { x: 0.02, y: 0.03, w: 0.96, h: 0.94 },
    });
    layerOrder.push(`device:${objId}`);

    symbolBindings[objId] = {
      targetDevice: { type: "entity", entityAliasId: aliasId, label: u.label },
      dataKeys: [
        { name: "water_out_temp", type: "timeseries", label: "出水", units: "℃", decimals: 1 },
        { name: "water_in_temp", type: "timeseries", label: "进水", units: "℃", decimals: 1 },
      ],
      behavior: {
        runningState: { action: "GET_TIME_SERIES", getTimeSeries: { key: "sys_run_state" } },
        warningState: { action: "GET_TIME_SERIES", getTimeSeries: { key: "sys_fault_level" }, operator: "eq", compareValue: 1 },
        criticalState: { action: "GET_TIME_SERIES", getTimeSeries: { key: "sys_fault_level" }, operator: "gte", compareValue: 2 },
      },
    };
  });

  // 4) 标题、分区标识与实时总览指标文本（绑定 edge_gateway 标准 Key）
  const staticTexts = [
    { id: "text-title", text: "天骄科技园 · 开利 30RQ130 风冷热泵群控工艺图", x: 68, y: 36, size: 28, color: "#eafcff", weight: 700 },
    { id: "text-sub", text: "架构：1台边缘网关 → 2台PLC (PLC-1: 1#~5# | PLC-2: 6#~9#) → 9×130kW (总冷量 1170kW)", x: 68, y: 84, size: 15, color: "#7dd3fc", weight: 400 },
    { id: "text-plc1", text: "━━ PLC-1 分区（1# ~ 5# 开利模块机 · RS485 总线 A） ━━", x: 400, y: 192, size: 15, color: "#38bdf8", weight: 600 },
    { id: "text-plc2", text: "━━ PLC-2 分区（6# ~ 9# 开利模块机 · RS485 总线 B） ━━", x: 400, y: 586, size: 15, color: "#38bdf8", weight: 600 },
    { id: "text-reserve", text: "[二期预留区] 冷冻水循环泵 / 进线智能电表 / 电动蝶阀（待现场点表到齐后按 EntityAlias 增量接入）", x: 68, y: 940, size: 14, color: "#64748b", weight: 400 },
    { id: "text-kpi-power", text: "总功率 -- kW", x: 1080, y: 42, size: 20, color: "#4ade80", weight: 700 },
    { id: "text-kpi-out", text: "总管出水 -- ℃", x: 1300, y: 42, size: 20, color: "#38bdf8", weight: 700 },
    { id: "text-kpi-in", text: "总管回水 -- ℃", x: 1520, y: 42, size: 20, color: "#93c5fd", weight: 700 },
    { id: "text-kpi-amb", text: "环境温度 -- ℃", x: 1730, y: 42, size: 20, color: "#fbbf24", weight: 700 },
  ];

  for (const t of staticTexts) {
    texts.push({
      id: t.id,
      text: t.text,
      x: t.x,
      y: t.y,
      w: 320,
      h: 34,
      size: t.size,
      color: t.color,
      weight: t.weight,
      align: "start",
      rotation: 0,
      opacity: 1,
    });
    layerOrder.push(`text:${t.id}`);
  }

  symbolBindings["text-kpi-power"] = {
    targetDevice: { type: "entity", entityAliasId: "edge_gateway", label: gateway.label },
    dataKeys: [{ name: "power_total", type: "timeseries", label: "总功率", units: "kW", decimals: 1 }],
  };
  symbolBindings["text-kpi-out"] = {
    targetDevice: { type: "entity", entityAliasId: "edge_gateway", label: gateway.label },
    dataKeys: [{ name: "water_out_temp", type: "timeseries", label: "总管出水", units: "℃", decimals: 1 }],
  };
  symbolBindings["text-kpi-in"] = {
    targetDevice: { type: "entity", entityAliasId: "edge_gateway", label: gateway.label },
    dataKeys: [{ name: "water_in_temp", type: "timeseries", label: "总管回水", units: "℃", decimals: 1 }],
  };
  symbolBindings["text-kpi-amb"] = {
    targetDevice: { type: "entity", entityAliasId: "edge_gateway", label: gateway.label },
    dataKeys: [{ name: "ambient_temp", type: "timeseries", label: "环境温度", units: "℃", decimals: 1 }],
  };

  return {
    project: {
      app: "sgue-studio",
      version: 1,
      savedAt: new Date().toISOString(),
      devices,
      pipes,
      effects: [],
      texts,
      layerOrder,
      backgroundSrc: null,
      canvasSize: { width: 1920, height: 1080 },
    },
    bindingDocument: {
      schemaVersion: "tb-scada/1.0",
      entityAliases,
      symbolBindings,
    },
  };
}
