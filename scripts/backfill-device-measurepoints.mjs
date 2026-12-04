#!/usr/bin/env node
/**
 * 给迁移过来的「非主机」设备补 `measurePoints` 测点档案（2026-12-04）。
 *
 * <h2>为什么要补</h2>
 *
 * <p>3d-api 迁移时只给「风冷冷水机」（主机）写了 20 个 `measurePoints`，
 * 泵 / PLC 柜 / 电表 / 气象站**一个都没有**。实测：
 *
 * ```
 * 模块机 1#        [风冷冷水机]  (20): alarm_code, ambient_temp, ...
 * 1# 立式管道离心泵 [立式管道离心泵]  (0):
 * 院区屋顶室外气象站  [温湿度变送器]  (0):
 * ```
 *
 * <p>运行时读遥测不依赖 `measurePoints`（`readSlotValue` 直接读
 * `${deviceId}:${key}`），所以**大屏能出数**。但编辑器里「选点位」的下拉
 * 靠它枚举 —— 没有档案，用户配不出这几台设备的任何卡；
 * 待绑定清单也会把它们当成「无可用测点」。
 *
 * <h2>键从哪来（关键：不是猜的）</h2>
 *
 * <p>3d-api 的 `ts_kv` 表里记着每台设备**实际被模拟过的键**。
 * 脚本里的 `PROFILES` 就是逐表 dump 出来、按标准字段重命名后的结果：
 *
 * ```
 * dev-inv-001  → alarm_active flow_m3h inverter_temp_c power_total
 *                pressure_mpa pump_freq pv_power_kw running sys_run_state valve_open
 * dev-plc-001  → cabinet_door_open dosing_rate_lh header_pressure_mpa header_temp_c
 *                modbus_comm_ok online_slaves running tank_level_pct
 *                vessel_pressure_mpa water_hardness_mmol
 * dev-meter-001→ active_energy_kwh active_power_kw frequency_hz power_factor power_total ...
 * dev-env-001  → ambient_temp ambient_temp_c irradiance_wm2
 * ```
 *
 * <p>`running` → `sys_run_state`、`pv_power_kw` → `power_total` 这两条改名
 * 与 3d-ngx 的判定口径对齐（`sysRunStateKind` 只认 `sys_run_state`）。
 *
 * <h2>用法</h2>
 * ```
 * node scripts/backfill-device-measurepoints.mjs            # dry-run
 * node scripts/backfill-device-measurepoints.mjs --apply
 * ```
 * 幂等：已有非空 `measurePoints` 的设备直接跳过，不覆盖人工改过的档案。
 */

const BASE = process.env.TB_BASE || "https://43.143.117.44";
const USER = process.env.TB_USER || "tenant@126.com";
const PASS = process.env.TB_PASS || "12345678";
const APPLY = process.argv.includes("--apply");

/** 两个场站（与 `backfill-device-site.mjs` 同一组）。 */
const SITES = [
  { id: "ea4dfa00-ef35-11f1-ab10-4ba0b32640cd", name: "天骄科技园" },
  { id: "f272f000-ef35-11f1-ab10-4ba0b32640cd", name: "10号楼地下冷热源机房" },
];

/**
 * 设备类型 → 测点档案。
 *
 * <p>`deviceField` 沿用 3d-api 的原始键（泵/PLC 没有真实寄存器地址，
 * 报上去的就是这个键），`standardField` 用 3d-ngx 的判定口径。
 */
const PROFILES = {
  立式管道离心泵: [
    { standardField: "sys_run_state", deviceField: "sys_run_state", label: "运行状态", unit: "" },
    { standardField: "power_total", deviceField: "pv_power_kw", label: "实时功率", unit: "kW" },
    { standardField: "pump_freq", deviceField: "pump_freq", label: "运行频率", unit: "Hz" },
    { standardField: "flow_m3h", deviceField: "flow_m3h", label: "流量", unit: "m³/h" },
    { standardField: "pressure_mpa", deviceField: "pressure_mpa", label: "出口压力", unit: "MPa" },
    { standardField: "inverter_temp_c", deviceField: "inverter_temp_c", label: "变频器温度", unit: "°C" },
    { standardField: "valve_open", deviceField: "valve_open", label: "阀门开度", unit: "%" },
  ],
  PLC控制柜: [
    { standardField: "sys_run_state", deviceField: "sys_run_state", label: "运行状态", unit: "" },
    { standardField: "modbus_comm_ok", deviceField: "modbus_comm_ok", label: "Modbus 通讯", unit: "" },
    { standardField: "online_slaves", deviceField: "online_slaves", label: "在线从站", unit: "台" },
    { standardField: "header_pressure_mpa", deviceField: "header_pressure_mpa", label: "集管压力", unit: "MPa" },
    { standardField: "header_temp_c", deviceField: "header_temp_c", label: "集管温度", unit: "°C" },
    { standardField: "tank_level_pct", deviceField: "tank_level_pct", label: "水箱液位", unit: "%" },
    { standardField: "vessel_pressure_mpa", deviceField: "vessel_pressure_mpa", label: "罐体压力", unit: "MPa" },
    { standardField: "water_hardness_mmol", deviceField: "water_hardness_mmol", label: "水质硬度", unit: "mmol/L" },
    { standardField: "dosing_rate_lh", deviceField: "dosing_rate_lh", label: "加药流量", unit: "L/h" },
    { standardField: "cabinet_door_open", deviceField: "cabinet_door_open", label: "柜门状态", unit: "" },
  ],
  智能空开: [
    { standardField: "power_total", deviceField: "active_power_kw", label: "有功功率", unit: "kW" },
    { standardField: "active_energy_kwh", deviceField: "active_energy_kwh", label: "正向有功电能", unit: "kWh" },
    { standardField: "voltage_a", deviceField: "ua_v", label: "A 相电压", unit: "V" },
    { standardField: "current_a", deviceField: "ia_a", label: "A 相电流", unit: "A" },
    { standardField: "power_factor_total", deviceField: "power_factor", label: "总功率因数", unit: "" },
    { standardField: "frequency", deviceField: "frequency_hz", label: "电网频率", unit: "Hz" },
    { standardField: "sys_run_state", deviceField: "running", label: "运行状态", unit: "" },
  ],
  电能表: [
    { standardField: "power_total", deviceField: "active_power_kw", label: "有功功率", unit: "kW" },
    { standardField: "active_energy_kwh", deviceField: "active_energy_kwh", label: "正向有功电能", unit: "kWh" },
    { standardField: "voltage_a", deviceField: "ua_v", label: "A 相电压", unit: "V" },
    { standardField: "current_a", deviceField: "ia_a", label: "A 相电流", unit: "A" },
    { standardField: "power_factor_total", deviceField: "power_factor", label: "总功率因数", unit: "" },
    { standardField: "frequency", deviceField: "frequency_hz", label: "电网频率", unit: "Hz" },
  ],
  温湿度变送器: [
    { standardField: "ambient_temp", deviceField: "ambient_temp_c", label: "室外环境温度", unit: "°C" },
    { standardField: "temperature", deviceField: "ambient_temp", label: "环境温度", unit: "°C" },
    { standardField: "humidity", deviceField: "humidity", label: "相对湿度", unit: "%" },
    { standardField: "irradiance_wm2", deviceField: "irradiance_wm2", label: "太阳辐照", unit: "W/m²" },
  ],
};

let TOKEN = "";

async function api(method, path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(TOKEN ? { "X-Authorization": `Bearer ${TOKEN}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

async function main() {
  TOKEN = (await api("POST", "/api/auth/login", { username: USER, password: PASS }))?.token || "";
  if (!TOKEN) throw new Error("登录失败");

  let scanned = 0;
  let missing = 0;
  let already = 0;
  let written = 0;
  let unsupported = 0;

  for (const site of SITES) {
    const payload = await api("GET", `/api/energy/site-devices?siteId=${site.id}&pageSize=200&page=0`);
    const devices = payload?.data ?? [];
    console.log(`\n=== ${site.name} —— ${devices.length} 台 ===`);

    for (const dev of devices) {
      scanned += 1;
      const label = dev.label || dev.name || dev.id;
      const type = String(dev.type || "");

      const attrs = await api(
        "GET",
        `/api/plugins/telemetry/DEVICE/${dev.id}/values/attributes?keys=measurePoints`,
      );
      const current = attrs?.[0]?.value;
      /*
       * 先看已有档案，再看类型。
       *
       * <p>顺序反了的话，主机（风冷冷水机，不在 PROFILES 里）会被计成
       * 「类型未覆盖」—— 而它们**本来就有** 20 个测点。那个数字会让人以为
       * 还有一批设备没配到，实际是已经配好的。
       */
      if (Array.isArray(current) && current.length > 0) {
        already += 1;
        continue;
      }

      const profile = PROFILES[type];
      if (!profile) {
        unsupported += 1;
        console.log(`  ⚠ 跳过（类型无档案且当前为空）：${label} [${type}]`);
        continue;
      }

      missing += 1;
      console.log(`  ${APPLY ? "set" : "would set"} ${label} [${type}] → ${profile.length} 个测点`);
      if (!APPLY) continue;

      /*
       * 设备属性写走 attributes 端点。TB 的 POST 是**整体覆盖**
       * 该 scope 下的值，所以只发这一个键不会影响其它属性。
       */
      await api("POST", `/api/plugins/telemetry/DEVICE/${dev.id}/attributes/SERVER_SCOPE`, {
        measurePoints: profile,
      });
      written += 1;
    }
  }

  console.log(
    `\n[measurepoints] 扫描 ${scanned} 台；已有 ${already}；待补 ${missing}；` +
      `${APPLY ? "已写入" : "未写入"} ${written}；类型未覆盖 ${unsupported}`,
  );
  if (!APPLY && missing > 0) console.log("[measurepoints] 确认无误后加 --apply 执行。");
}

main().catch((err) => {
  console.error("[measurepoints] 失败:", err.message);
  process.exit(1);
});
