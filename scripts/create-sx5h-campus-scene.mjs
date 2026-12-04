#!/usr/bin/env node
/**
 * 给「山西省第五人民医院」建园区总览大屏（2026-12-04）。
 *
 * <h2>为什么需要它</h2>
 *
 * <p>五院这个客户有**两个场站**：
 * <ul>
 *   <li>`山西省第五人民医院`（园区，2026-12-04 由组织修正为场站）—— 2 台直属设备
 *       （1 号开闭所总进线电表、10 号楼屋面气象站）；</li>
 *   <li>`10号楼地下冷热源机房`（机房）—— 34 台设备。</li>
 * </ul>
 *
 * <p>原来只有机房那张屏，而且它叫「院区冷热源总览」却绑着机房场站 ——
 * 名字与数据口径对不上。园区这一层没有入口。
 *
 * <h2>模型选择（有依据，不是随手挑）</h2>
 *
 * <p>`shanxi_5th_hospital.glb` 的 `interactiveNodes` 是 **8 栋建筑**：
 *
 * ```
 * Bldg_NW_11F住院主楼 / Bldg_NE_北翼综合楼 / Bldg_Curve_4F弧形医技门诊楼 /
 * Bldg_MidE_6号医技综合楼 / Bldg_MidW_综合业务楼 / Bldg_South_1号康复门诊主楼 /
 * Bldg_HVAC_冷热源风冷热泵机房 / Bldg_HYD_板式换热与水力输配站
 * ```
 *
 * <p>这就是**园区级**模型 —— 它天生适合园区总览，且带机房楼节点可以做下钻跳转。
 * 机房那张屏则用 `tianjiao.glb`（机柜组形态）更贴切。
 *
 * <h2>为什么微件用 devices 白名单而不是场站 scope</h2>
 *
 * <p>后端的 `site-devices` 按设备自己的 `siteId` 精确匹配、**不递归子资产**。
 * 园区场站只有 2 台直属设备，用 `scope: {kind:"site"}` 配出来的「全园区运行态势」
 * 会只统计 2 台 —— 数字看起来对，含义是错的。
 * 所以跨场站的汇总卡显式列出「园区 2 台 + 机房 34 台」。
 *
 * <h2>用法</h2>
 * ```
 * node scripts/create-sx5h-campus-scene.mjs            # dry-run
 * node scripts/create-sx5h-campus-scene.mjs --apply
 * ```
 */

const BASE = process.env.TB_BASE || "https://43.143.117.44";
const USER = process.env.TB_USER || "tenant@126.com";
const PASS = process.env.TB_PASS || "12345678";
const APPLY = process.argv.includes("--apply");

const SX5H_CAMPUS = "f25be590-ef35-11f1-ab10-4ba0b32640cd"; // 园区场站
const SX5H_HVAC = "f272f000-ef35-11f1-ab10-4ba0b32640cd"; // 机房场站
const SX5H_CUSTOMER = "deec4500-ef34-11f1-ab10-4ba0b32640cd";
const TENANT = "709215f0-d2bd-11f1-b794-31725d9e3862";
/** 原「院区冷热源总览」—— 实际是机房数据，顺手改名。 */
const LEGACY_HVAC_SCENE = "7b24b900-ef37-11f1-ab10-4ba0b32640cd";

const CAMPUS_NAME = "山西省第五人民医院 · 园区总览";
const HVAC_NAME = "山西省第五人民医院 · 冷热源机房";

/** 左侧/右侧栏几何，与 `WIDGET_STAGE_FRAME` 对齐。 */
const LEFT_X = 2;
const RIGHT_X = 77.6;
const COL_W = 20.4;
const TOP_Y = 10.2;
const BOTTOM = 82;
const GAP = 1.4;

function splitColumn(weights) {
  const total = weights.reduce((a, b) => a + b, 0);
  const usable = BOTTOM - TOP_Y - GAP * (weights.length - 1);
  const out = [];
  let y = TOP_Y;
  for (const w of weights) {
    const h = (w / total) * usable;
    out.push({ y: Math.round(y * 100) / 100, h: Math.round(h * 100) / 100 });
    y += h + GAP;
  }
  return out;
}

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
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}: ${text.slice(0, 400)}`);
  return text ? JSON.parse(text) : null;
}

function idOf(ref) {
  return typeof ref === "string" ? ref : String(ref?.id ?? "");
}

/** 场站直属设备 id。 */
async function devicesOfSite(siteId) {
  const payload = await api("GET", `/api/energy/site-devices?siteId=${siteId}&pageSize=200&page=0`);
  return (payload?.data ?? []).map((d) => idOf(d.id));
}

const left = splitColumn([8, 7, 5]);
const right = splitColumn([7, 7, 6]);

async function main() {
  TOKEN = (await api("POST", "/api/auth/login", { username: USER, password: PASS }))?.token || "";
  if (!TOKEN) throw new Error("登录失败");

  const campusDevices = await devicesOfSite(SX5H_CAMPUS);
  const hvacDevices = await devicesOfSite(SX5H_HVAC);
  const allDevices = [...new Set([...campusDevices, ...hvacDevices])];
  console.log(`[campus] 园区直属 ${campusDevices.length} 台；机房 ${hvacDevices.length} 台；合计 ${allDevices.length} 台`);

  /* 电表与气象站从园区直属里按设备类型认，不硬编码 id */
  const campusDeviceMeta = [];
  for (const id of campusDevices) {
    const d = await api("GET", `/api/device/${id}`);
    campusDeviceMeta.push({ id, label: d.label || d.name, type: d.type });
  }
  const meterIds = campusDeviceMeta.filter((d) => /电表|空开|电能/.test(d.type)).map((d) => d.id);
  const envIds = campusDeviceMeta.filter((d) => /温湿度|环境/.test(d.type)).map((d) => d.id);
  console.log(`[campus] 总进线电表 ${meterIds.length} 台：${campusDeviceMeta.filter(d => meterIds.includes(d.id)).map(d => d.label).join("、") || "无"}`);
  console.log(`[campus] 环境传感 ${envIds.length} 台：${campusDeviceMeta.filter(d => envIds.includes(d.id)).map(d => d.label).join("、") || "无"}`);

  const widgets = [
    {
      id: "w-campus-power",
      type: "metric-card",
      title: "园区总进线负荷",
      x: LEFT_X,
      w: COL_W,
      ...left[0],
      scope: { kind: "devices", deviceIds: meterIds.length ? meterIds : campusDevices },
      slots: [{ key: "main", telemetryKey: "power_total", aggregate: "sum", label: "总功率", unit: "kW" }],
    },
    {
      id: "w-campus-env",
      type: "kpi-matrix",
      title: "园区室外环境",
      x: LEFT_X,
      w: COL_W,
      ...left[1],
      scope: { kind: "devices", deviceIds: envIds.length ? envIds : campusDevices },
      kpi: {
        cells: [
          { label: "室外温度", key: "ambient_temp", aggregate: "avg", unit: "°C", precision: 1 },
          { label: "相对湿度", key: "humidity", aggregate: "avg", unit: "%", precision: 1 },
          { label: "太阳辐照", key: "irradiance_wm2", aggregate: "avg", unit: "W/m²", precision: 0 },
          { label: "环境温度", key: "temperature", aggregate: "avg", unit: "°C", precision: 1 },
        ],
      },
    },
    {
      id: "w-campus-energy",
      type: "metric-card",
      title: "园区累计用电",
      x: LEFT_X,
      w: COL_W,
      ...left[2],
      scope: { kind: "devices", deviceIds: meterIds.length ? meterIds : campusDevices },
      slots: [{ key: "main", telemetryKey: "active_energy_kwh", aggregate: "sum", label: "正向有功电能", unit: "kWh" }],
    },
    {
      id: "w-campus-fleet",
      type: "kpi-matrix",
      title: "全园区设备运行态势",
      x: RIGHT_X,
      w: COL_W,
      ...right[0],
      /*
       * 这里必须用「园区 + 机房」的合集：园区场站只有 2 台直属设备，
       * 只统计它会得到「2 台里几台在跑」—— 数字对、含义错。
       */
      scope: { kind: "devices", deviceIds: allDevices },
      kpi: {
        cells: [
          /*
           * 运行台数**不能**写成一格 `sys_run_state: avg` —— 它是 0~9 枚举
           * （1 停机 / 5 运行 / 8 故障），求平均会得到 3.7 这种无意义数字。
           * 运行/总台数由 badge 的 `derive: "run"` 负责。
           */
          { label: "全园区总功率", key: "power_total", aggregate: "sum", unit: "kW", precision: 1 },
          { label: "平均负荷率", key: "load_rate", aggregate: "avg", unit: "%", precision: 1 },
          { label: "最高排气温度", key: "discharge_temp_c", aggregate: "max", unit: "°C", precision: 1, warnAbove: 96 },
          { label: "最低防冻裕度", key: "antifreeze_margin_c", aggregate: "min", unit: "K", precision: 1, warnBelow: 4 },
        ],
        badge: { derive: "run" },
      },
    },
    {
      id: "w-campus-alarm",
      type: "alarm-ticker",
      title: "园区运行告警",
      x: RIGHT_X,
      w: COL_W,
      ...right[1],
      alarmLimit: 8,
    },
    {
      id: "w-campus-hvac-core",
      type: "kpi-matrix",
      title: "冷热源核心指标（10 号楼地下室）",
      x: RIGHT_X,
      w: COL_W,
      ...right[2],
      scope: { kind: "devices", deviceIds: hvacDevices },
      kpi: {
        cells: [
          { label: "进出水均温", pair: ["water_in_temp", "water_out_temp"], aggregate: "avg", unit: "°C", precision: 1 },
          { label: "板换最高压降", key: "water_pressure_drop_kpa", aggregate: "max", unit: "kPa", precision: 1, warnAbove: 85 },
        ],
        badge: { derive: "mode" },
      },
    },
  ];

  const layout = { schemaVersion: "1.0.0", glassOpacity: 0.72, widgets };
  console.log(`\n[campus] 生成 ${widgets.length} 块微件：`);
  for (const w of widgets) {
    console.log(`  ${w.id.padEnd(18)} ${w.type.padEnd(12)} y=${String(w.y).padEnd(6)} h=${String(w.h).padEnd(6)}`);
  }

  if (!APPLY) {
    console.log("\n[campus] dry-run 完成。加 --apply 创建。");
    return;
  }

  /* ── 1. 创建拓扑 ── */
  const created = await api("POST", "/api/energy/topologies", {
    siteId: SX5H_CAMPUS,
    name: CAMPUS_NAME,
    viewType: "space",
    description: "山西省第五人民医院全园区冷热源与配电三维监控总览（点击冷热源机房楼下钻至机房大屏）。",
    roots: [SX5H_CAMPUS],
    sceneInstance: true,
    packId: "campus-daynight-v1",
    packVersion: "1.0.0",
    stylePack: "campus-daynight-v1@1.0.0",
    weatherSite: "sxwy",
    baseType: "none",
    glb: {
      objectKey: `topology/${TENANT}/inbox/shanxi_5th_hospital.glb`,
      fileName: "shanxi_5th_hospital.glb",
      kind: "glb",
    },
  });
  const campusTopologyId = idOf(created?.id) || created?.id;
  console.log(`\n[campus] ✓ 拓扑已创建 ${CAMPUS_NAME} → ${campusTopologyId}`);

  /* ── 2. 微件 ── */
  await api("PUT", `/api/energy/topologies/${campusTopologyId}/scene-widgets`, layout);
  const savedWidgets = await api("GET", `/api/energy/topologies/${campusTopologyId}/scene-widgets`);
  console.log(`[campus] ✓ 微件回读 ${(savedWidgets?.widgets ?? []).length} 块`);

  /* ── 3. 下钻跳转：园区 → 机房 ── */
  await api("PUT", `/api/energy/topologies/${campusTopologyId}/scene-jumps`, {
    jumps: [
      {
        toId: LEGACY_HVAC_SCENE,
        targets: [
          { objectId: "Bldg_HVAC_冷热源风冷热泵机房", label: "下钻冷热源机房" },
          { objectId: "Bldg_HYD_板式换热与水力输配站", label: "下钻水力输配站" },
        ],
      },
    ],
  });
  const savedJumps = await api("GET", `/api/energy/topologies/${campusTopologyId}/scene-jumps`);
  console.log(`[campus] ✓ 跳转回读 ${(savedJumps?.jumps ?? []).length} 条`);

  /* ── 4. 原「院区总览」改名（它实际是机房数据） ── */
  await api("POST", `/api/energy/topologies/${LEGACY_HVAC_SCENE}`, { name: HVAC_NAME });
  console.log(`[campus] ✓ 原「院区冷热源总览」更名为「${HVAC_NAME}」`);

  console.log(
    `\n[campus] 完成。\n  园区大屏：/digital-twin/runtime/${campusTopologyId}\n  机房大屏：/digital-twin/runtime/${LEGACY_HVAC_SCENE}`,
  );
}

main().catch((err) => {
  console.error("[campus] 失败:", err.message);
  process.exit(1);
});
