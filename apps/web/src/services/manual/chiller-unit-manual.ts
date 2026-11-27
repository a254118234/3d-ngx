/**
 * 风冷热泵冷热机柜组官方技术手册知识库（直接提取自 `/Volumes/Data/workspace/设备文档/30RBRQ065-750VHS 2026-04 开机运行维护手册.pdf`）。
 *
 * 静态 PDF 已托管至 `/docs/30RBRQ065-750VHS-manual.pdf`，不依赖任何 Python 专属路由，
 * 未来切换真实 ThingsBoard (`guard-server` + `guard-energy`) 时开箱即用。
 */

export const CHILLER_MANUAL_PDF_URL = "/docs/30RBRQ065-750VHS-manual.pdf";
export const CHILLER_MANUAL_FILENAME = "30RBRQ065-750VHS 2026-04 开机运行维护手册.pdf";
export const CHILLER_MANUAL_REVISION = "2026/04/01 · 共 104 页";

export interface ManualRegisterRow {
  register: string;
  funcCode: string;
  name: string;
  telemetryKey: string;
  rangeAndUnit: string;
  note: string;
}

export interface ManualFaultRow {
  code: string;
  category: string;
  title: string;
  trigger: string;
  action: string;
  resetReg: string;
}

export const MANUAL_NOMINAL_SPECS: ReadonlyArray<{ label: string; value: string; source: string }> = [
  { label: "适用机型系列", value: "30RQ(B)065 / 080 / 130VHS(A) / 150 / 300 / 750VHS", source: "第 4 章 p.29" },
  { label: "单系统容量包络", value: "制冷 63~2400 kW / 制热 65~2400 kW（最多 1 主 + 15 从 = 16 模块）", source: "第 4/17 章 p.29,84" },
  { label: "冷媒与核心部件", value: "HFC-410A · 直流变频涡旋压缩机 · 变频轴流风机(150~950 RPM) · 钎焊板式换热器", source: "第 4 章 p.29" },
  { label: "名义工况与温差 ΔT", value: "名义制冷进/出水 12℃/7℃(环温35℃)；名义制热 40℃/45℃(环温7/6℃)；运行 ΔT 2.8~8.0℃", source: "第 6 章 p.31" },
  { label: "板换水侧压降与承压", value: "额定水压降 40~85 kPa（上限 100 kPa），水侧最高承压 1600 kPa，20 目水过滤器", source: "第 4/6 章 p.29,32" },
  { label: "供电对称度与最小水容积", value: "三相电压不平衡 < 2%、电流不平衡 < 10%；最小系统水容积：舒适空调 3.5 L/kW", source: "第 6.5/7.3 章 p.32,34" },
];

export const MANUAL_GLYCOL_TABLE: ReadonlyArray<{
  concentration: string;
  freezingPoint: string;
  safeMinOutlet: string;
  pressureDropFactor: string;
}> = [
  { concentration: "0%（纯水）", freezingPoint: "0 ℃", safeMinOutlet: "≥ 5.0 ℃", pressureDropFactor: "× 1.000" },
  { concentration: "10% 乙二醇", freezingPoint: "-4 ℃", safeMinOutlet: "≥ 6.0 ℃（裕度 ≥10K）", pressureDropFactor: "× 1.040" },
  { concentration: "20% 乙二醇", freezingPoint: "-9 ℃", safeMinOutlet: "≥ 1.0 ℃（裕度 ≥10K）", pressureDropFactor: "× 1.186" },
  { concentration: "30% 乙二醇", freezingPoint: "-15 ℃", safeMinOutlet: "≥ -5.0 ℃（裕度 ≥10K）", pressureDropFactor: "× 1.362" },
  { concentration: "40% 乙二醇", freezingPoint: "-23 ℃", safeMinOutlet: "≥ -13.0 ℃（裕度 ≥10K）", pressureDropFactor: "× 1.577" },
];

export const MANUAL_MODBUS_REGISTERS: ReadonlyArray<ManualRegisterRow> = [
  { register: "30001", funcCode: "0x04 只读", name: "系统运行状态", telemetryKey: "sys_run_state", rangeAndUnit: "0~9 枚举", note: "0初始化/1停机/2启动中/3关机中/4待机/5运行/6水系统/7防冻/8故障/9测试" },
  { register: "30002", funcCode: "0x04 只读", name: "系统开关反馈", telemetryKey: "sys_switch", rangeAndUnit: "0=关, 1=开", note: "与保持寄存器 40051 对应" },
  { register: "30003", funcCode: "0x04 只读", name: "系统冷热模式", telemetryKey: "sys_mode", rangeAndUnit: "0=制冷, 1=制热", note: "决定出水温度诊断极性与设定点范围" },
  { register: "30004", funcCode: "0x04 只读", name: "系统故障等级", telemetryKey: "sys_fault_level", rangeAndUnit: "0=无, 1=警告, 2=报警", note: "2=停机保护级故障，驱动 3D 红色染色与指示灯闪烁" },
  { register: "30005", funcCode: "0x04 只读", name: "系统实时功率", telemetryKey: "power_total", rangeAndUnit: "kW", note: "对应 GLB 模块机铭牌「功率」测点" },
  { register: "30006", funcCode: "0x04 只读", name: "当前目标设定水温", telemetryKey: "sys_setpoint", rangeAndUnit: "℃（原值×10）", note: "制冷 5.0~25.0℃，制热 15.0~55.0℃" },
  { register: "30007", funcCode: "0x04 只读", name: "板式换热器进水温度", telemetryKey: "water_in_temp", rangeAndUnit: "℃（原值×10）", note: "与 30008 计算换热温差 ΔT（正常 2.8~8.0℃）" },
  { register: "30008", funcCode: "0x04 只读", name: "板式换热器出水温度", telemetryKey: "water_out_temp", rangeAndUnit: "℃（原值×10）", note: "对应 GLB 模块机铭牌「温度」测点" },
  { register: "30009", funcCode: "0x04 只读", name: "室外环境干球温度", telemetryKey: "ambient_temp", rangeAndUnit: "℃（原值×10）", note: "冬季防冻联锁与运行包络判据（制热最低 -25℃）" },
  { register: "30010", funcCode: "0x04 只读", name: "模块机加载容量", telemetryKey: "load_rate", rangeAndUnit: "0~100 %", note: "对应 GLB 模块机铭牌「开度」与底部容量对比条" },
  { register: "30011", funcCode: "0x04 只读", name: "变频水泵运行频率", telemetryKey: "pump_freq", rangeAndUnit: "0~50 Hz", note: "对应立式管道离心泵运行转速与压力表摆针动作" },
  { register: "40051", funcCode: "0x06/0x10 读写", name: "远程系统启停控制", telemetryKey: "RPC: setSystemPower", rangeAndUnit: "0=停机, 1=开机", note: "驱动 GLB 风扇旋转(spin:fan)、支路电动阀(XV-101~109)与水流动画" },
  { register: "40052", funcCode: "0x06/0x10 读写", name: "远程制冷/制热切换", telemetryKey: "RPC: setSystemMode", rangeAndUnit: "0=制冷, 1=制热", note: "严守联锁：仅允许在 30001 处于停机(1)/待机(4)等非压缩运行态下切换" },
  { register: "40054 / 40057", funcCode: "0x06/0x10 读写", name: "水力模块 / 外机故障复位", telemetryKey: "RPC: resetAlarm", rangeAndUnit: "bit0~bit15 置 1", note: "排障且停机满 60s 后远程清除锁死故障码" },
  { register: "40062 / 40063", funcCode: "0x06/0x10 读写", name: "制冷 / 制热出水温度设定", telemetryKey: "RPC: setSetpoint", rangeAndUnit: "50~250 / 150~550", note: "对应 5.0~25.0℃（制冷）/ 15.0~55.0℃（制热）" },
];

export const MANUAL_FAULT_CODES: ReadonlyArray<ManualFaultRow> = [
  { code: "SW753", category: "水路流量保护", title: "靶式/压差流量开关断开保护", trigger: "循环泵未联动开启、管路混入空气或流量低于下限持续 5s", action: "检查立式管道离心泵 TB2-8/9 联锁触点、自动排气阀及支路电动阀 XV 开度", resetReg: "40054 / 40057" },
  { code: "SW754", category: "冷媒高压保护", title: "压缩机排气高压开关动作 (>4200 kPa)", trigger: "制冷翅片盘管脏堵、轴流风机停转或制热水流量偏小导致冷凝压力超 4.2 MPa", action: "逆气流冲洗冷凝翅片、核查轴流风机转速(150~950 RPM)与水侧温差 ΔT", resetReg: "40057" },
  { code: "WT787", category: "冬季防冻保护", title: "板式换热器出水过低防冻报警", trigger: "制冷/化霜出水温度低于防冻阈值（纯水 <4℃），存在板换冻裂风险", action: "禁止切断机组与循环水泵电源！核查乙二醇浓度（裕度 ≥10K）并增大水流量", resetReg: "40057" },
  { code: "WP804", category: "水侧压差预警", title: "板式换热器进出水压差偏高 / 滤网脏堵", trigger: "板换水压降接近或超过 85~100 kPa 上限", action: "停机关闭前后蝶阀 V-101/V-103，拆洗 20 目（≤1.0~1.2mm）Y 型水过滤器", resetReg: "40054" },
  { code: "RT823", category: "压缩机温度保护", title: "涡旋压缩机排气温度过高 (>96℃)", trigger: "吸气过热度偏高、电子膨胀阀开度受限或冷媒充注量不足", action: "核查吸排气压力比、电子膨胀阀步数及系统是否存在微漏", resetReg: "40057" },
  { code: "VF101 / VF102", category: "变频母线保护", title: "直流母线欠压 (<300V) / 过压 (>785V)", trigger: "供电电网瞬态跌落、缺相或三相电压不平衡度 ≥ 2%", action: "核查冷热源中心总进线电压对称度（手册 §7.3 要求不平衡度 <2%）", resetReg: "40057" },
  { code: "VF109", category: "变频过流保护", title: "压缩机变频驱动瞬时过流 (>58A RMS)", trigger: "压比突升、液击或功率模块输出相间异常，触发 60s 停机锁定", action: "等待 60s 压力平衡后检查压缩机绕组绝缘与冷媒回路阀门", resetReg: "40057" },
  { code: "VF115", category: "变频温升保护", title: "变频器 IPM 模块过温保护 (>98℃)", trigger: "变频电控散热风道受阻或环境温度超包络（>48℃）", action: "清理变频散热器灰尘、检查散热风扇运行状态，降温后执行 40057 复位", resetReg: "40057" },
  { code: "CM000 ~ CM185", category: "群控通讯故障", title: "主从模块机 / PLC RS485 通讯中断", trigger: "9600bps 8N1 屏蔽双绞线松动、终端电阻或从站拨码冲突", action: "核查 PLC 控制柜通讯指示灯、A/B 极性与 1#~9# 模块从站地址唯一性", resetReg: "自动恢复" },
];

export const CHILLER_UNIT_MANUAL_MARKDOWN = `# 30RBRQ065-750VHS 风冷热泵冷热机柜组技术规范与 HMI 绑定说明

> 依据文档：\`/Volumes/Data/workspace/设备文档/30RBRQ065-750VHS 2026-04 开机运行维护手册.pdf\`（2026/04/01 版，共 104 页）

## 1. 机组额定参数与水力运行包络
- **机型系列**：30RQ(B)065 ~ 750VHS 直流变频涡旋风冷冷水（热泵）模块机组（HFC-410A）
- **名义工况**：制冷进/出水 \`12.0℃ / 7.0℃\`（环温 35℃）；制热进/出水 \`40.0℃ / 45.0℃\`（环温 7/6℃）
- **水侧允许温差 ΔT**：\`2.8 ~ 8.0 ℃\`；钎焊板式换热器额定水压降 \`40 ~ 85 kPa\`（最大允许 100 kPa），水过滤器 \`20 目\`
- **电源质量红线（§7.3）**：三相电压不平衡度 \`< 2%\`，电流不平衡度 \`< 10%\`
- **冬季乙二醇防冻（§8.6）**：10%→-4℃、20%→-9℃、30%→-15℃、40%→-23℃，冰点安全裕度须 \`≥ 10K\`，冬季严禁切断主机及水泵联锁电源（TB2-8/9）

## 2. GLB 三维模型内置 HMI Schema (\`hmi-scene/1\`) 遥测与属性绑定契约
| GLB 节点标识 | 设备/部件名称 | 状态与三维动作剪辑 | 绑定遥测键 (\`telemetry\`) | 绑定属性键 (\`SERVER_SCOPE\`) |
| --- | --- | --- | --- | --- |
| \`1\` ~ \`9\` | 模块机 1# ~ 9# | \`spin:fan\`(\`1_spin_fan\`..\`9_spin_fan\`)、\`blink:led\`(\`1_blink_led\`)、铭牌四态 | \`sys_run_state\`(30001)、\`water_out_temp\`(30008)、\`power_total\`(30005)、\`load_rate\`(30010)、\`alarm_active\` | \`rated_cooling_kw\`、\`glycol_pct\`、\`nominal_water_dp_kpa\`、\`modbus_slave_addr\` |
| \`XV-101\` ~ \`XV-109\` | 模块支路电动阀 | \`XV-10x_open\` / \`XV-10x_close\` + 关阀红色染色 + 下游管道 \`L-112~L-120\` 自动停流变暗 | \`valve_open\`（随对应模块机运行投切联锁） | — |
| \`立式管道离心泵\` / \`_2\` | 1# / 2# 立式管道离心泵 | \`swing:gauge\`（压力表指针摆动） | \`running\`、\`pump_freq\`(30011)、\`pv_power_kw\`、\`inverter_temp_c\` | \`rated_flow_m3h\`、\`rated_head_m\` |
| \`V-101,103,105,106\` | 主管蝶阀 & \`PI-101/102\` 压力表 | \`V-10x_open/close\`、\`PI-10x_on/off\`、主管 \`L-101/L-105/L-121/L-122\` 水流动画 | \`valve_open\` / \`running\` | — |
| \`PLC控制柜\` / \`_2\` | 1# 群控 / 2# 水力联锁 PLC 柜 | \`blink:led\`（通讯运行灯）、\`swing:door\`（柜门开合） | \`running\`、\`online_slaves\`、\`cabinet_door_open\` | \`protocol_spec\` |
`;

export interface BuiltinTemplateFileItem {
  name: string;
  ext: string;
  size: number;
  editable: boolean;
  category?: "skill" | "pack" | "doc" | "model";
  content?: string;
  textUrl?: string;
  externalUrl?: string;
}

export function buildBuiltinTemplateFiles(templateId: string, templateName: string): BuiltinTemplateFileItem[] {
  const isChiller = /chiller|机柜|机组|热泵/i.test(`${templateId} ${templateName}`) && !/医院|院区|campus/i.test(templateId);
  if (isChiller) {
    const basePack = "/template-packs/tpl-chiller-unit";
    const reqMd = `# ${templateName} · 场景需求与微部件布局规范\n\n- **三维模型**：\`tianjiao.glb\`（内置 \`hmi-scene/1\` 标准 Schema：9 台 130kW 双轴流风冷热泵模块机 + 2 台 200m³/h 立式管道离心泵 + 2 台 PLC 控制柜 + 13 台阀门 + 40 段水流管道；弯头/三通/支吊架仅作环境展示，不进入设备列表）\n- **核心技能套件**：\`SKILL.md\`（\`hvac-3d-showcase\` 冷热源机房三维展示页可复刻规格，含中性白光照、无地坪自适应底座网格、供红 \`#C8312C\` / 回蓝 \`#3E7CA6\` 管道介质上色、\`[实体 | 透明 | 剖面]\` 三态切换、独立水流开关、单设备隔离显示与六态状态灯联动）\n- **参考技术手册**：\`${CHILLER_MANUAL_FILENAME}\`（${CHILLER_MANUAL_REVISION}）\n- **四周微部件布局**：\n  - 左翼：9 台模块机总功率与供回水均温、板换水力温差 ΔT(2.8~8℃)与压降包络(40~85kPa)、1#~9# 模块机与循环泵运行队列\n  - 右翼：装机容量(9×130kW)与乙二醇防冻裕度(≥10K)、R410A 涡旋冷媒高低压与变频 IPM 温升(≤98℃)、Modbus 40051 启停 / 40057 故障复位控制条、手册 §18 故障代码窗\n  - 底部：板换供回水温度(30007/30008)实时曲线、1#~9# 模块机加载容量(30010)均衡对比\n`;
    return [
      { name: "SKILL.md", ext: "md", size: 49507, editable: true, category: "skill", textUrl: `${basePack}/SKILL.md` },
      { name: "README-母本.md", ext: "md", size: 11824, editable: true, category: "skill", textUrl: `${basePack}/README-母本.md` },
      { name: "references/layout-spec.md", ext: "md", size: 17415, editable: true, category: "skill", textUrl: `${basePack}/references/layout-spec.md` },
      { name: "references/pipeline-pitfalls.md", ext: "md", size: 14992, editable: true, category: "skill", textUrl: `${basePack}/references/pipeline-pitfalls.md` },
      { name: "references/bootstrap-checklist.md", ext: "md", size: 11289, editable: true, category: "skill", textUrl: `${basePack}/references/bootstrap-checklist.md` },
      { name: "models/天骄科技园.md", ext: "md", size: 5987, editable: true, category: "skill", textUrl: `${basePack}/models/天骄科技园.md` },
      { name: "models/冷热源机房.md", ext: "md", size: 4608, editable: true, category: "skill", textUrl: `${basePack}/models/冷热源机房.md` },
      { name: "scada3d-seed.json", ext: "json", size: 13860, editable: true, category: "pack", textUrl: `${basePack}/scada3d-seed.json` },
      { name: "template.json", ext: "json", size: 10099, editable: true, category: "pack", textUrl: `${basePack}/template.json` },
      { name: "binding-plan.json", ext: "json", size: 8420, editable: true, category: "pack", textUrl: `${basePack}/binding-plan.json` },
      { name: "scene-form.json", ext: "json", size: 960, editable: true, category: "pack", textUrl: `${basePack}/scene-form.json` },
      { name: "object-binding.json", ext: "json", size: 1640, editable: true, category: "pack", textUrl: `${basePack}/object-binding.json` },
      { name: "gaps.json", ext: "json", size: 1180, editable: true, category: "pack", textUrl: `${basePack}/gaps.json` },
      { name: "unit-manual-2026-04.md", ext: "md", size: CHILLER_UNIT_MANUAL_MARKDOWN.length, editable: true, category: "doc", content: CHILLER_UNIT_MANUAL_MARKDOWN },
      { name: "requirements.md", ext: "md", size: reqMd.length, editable: true, category: "doc", content: reqMd },
      { name: CHILLER_MANUAL_FILENAME, ext: "pdf", size: 10031686, editable: false, category: "doc", externalUrl: CHILLER_MANUAL_PDF_URL },
      { name: "tianjiao.glb", ext: "glb", size: 10113456, editable: false, category: "model" },
    ];
  }

  const campusReq = `# ${templateName} · 场景需求与微部件布局规范\n\n- **三维模型**：\`shanxi_5th_hospital.glb\`（山西省第五人民医院院区楼宇群、室外冷冻/热媒水供回水干管、风冷热泵冷热源中心与板换水力站）\n- **场景联动**：点击三维场景中的 \`Bldg_HVAC_冷热源风冷热泵机房\` 或顶部全息传送门按钮，触发 3 秒科技感智能装配转场下钻至「风冷热泵冷热机柜组」实景场景。\n- **四周微部件布局**：\n  - 左翼：全院冷热源设备运行态势汇总、热泵群总功率与供回水干管均温、1#~9# 模块机出力队列\n  - 右翼：群控平均负荷率环形仪表、院区总进线负荷与室外干球温度/防冻配比、院区冷热源活跃告警\n  - 底部：热泵群控总功率实时趋势、1#~9# 模块机实时电功率均衡对比\n`;
  const campusSkill = `# ${templateName} · AI 编排约束 (SKILL)\n\n1. 院区总览聚焦医院宏观冷热负荷供需、供回水干管温差与设备投运率，微观压缩机/冷媒/变频器参数放在下级「风冷热泵冷热机柜组」场景。\n2. 光照与底座对齐 hvac-3d-showcase 中性白标准，保持中央三维视口通透（玻璃透明度 0.28），不遮挡院区建筑群与供回水管网。\n`;
  return [
    { name: "SKILL.md", ext: "md", size: campusSkill.length, editable: true, category: "skill", content: campusSkill },
    { name: "requirements.md", ext: "md", size: campusReq.length, editable: true, category: "doc", content: campusReq },
    { name: "shanxi_5th_hospital.glb", ext: "glb", size: 461396, editable: false, category: "model" },
  ];
}
