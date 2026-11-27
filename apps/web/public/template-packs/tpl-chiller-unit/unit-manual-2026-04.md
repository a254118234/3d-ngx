# 30RBRQ065-750VHS 风冷热泵冷热机柜组技术规范与 HMI 绑定说明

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
