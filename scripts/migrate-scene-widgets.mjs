#!/usr/bin/env node
/**
 * 把五院与天骄可视化大屏的微件布局同步到 guard-server 的 `scene-widgets`（v2 领导/值班严格分层版）。
 *
 * <h2>角色与读者严格分层（严禁院区领导屏混入工程运维指标）</h2>
 * <ul>
 *   <li><b>五院全院区总览（7eb44bf0-ef85-11f1-ab10-4ba0b32640cd · layout="hospital-leader"）</b>：
 *       面向医院院长与总务后勤领导，纯只读（零控制按钮、零 ΔT/压降/乙二醇/IPM/故障码等工程噪音），
 *       聚焦「全院用能总览、功能区用能分布、近7日用能趋势、后勤保障态势、全院安全简报、重点区域巡视」。</li>
 *   <li><b>地下冷热源机房 / 风冷热泵机柜组（7b24b900 / 7ab70310 · layout="chiller"）</b>：
 *       面向动力科值班工程师，提供机组工况、负载率、功率趋势、故障诊断、实时告警与受控启停。</li>
 * </ul>
 *
 * <h2>用法</h2>
 * ```
 * node scripts/migrate-scene-widgets.mjs            # dry-run，只打印
 * node scripts/migrate-scene-widgets.mjs --apply    # 写入并回读校验
 * ```
 */

const BASE = process.env.TB_BASE || "https://43.143.117.44";
const USER = process.env.TB_USER || "tenant@126.com";
const PASS = process.env.TB_PASS || "12345678";
const APPLY = process.argv.includes("--apply");

let TOKEN = "";

function idOf(entity) {
  const value = entity?.id;
  return typeof value === "string" ? value : String(value?.id ?? "");
}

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

const LEFT_X = 2;
const RIGHT_X = 77.6;
const COL_W = 20.4;
const TOP_Y = 10.2;
const CONTENT_BOTTOM = 82;
const GAP = 1.4;
const AVAILABLE = CONTENT_BOTTOM - TOP_Y;

function splitColumn(weights) {
  const total = weights.reduce((a, b) => a + b, 0);
  const usable = AVAILABLE - GAP * (weights.length - 1);
  const out = [];
  let y = TOP_Y;
  for (const weight of weights) {
    const h = (weight / total) * usable;
    out.push({ y: round2(y), h: round2(h) });
    y += h + GAP;
  }
  return out;
}

function round2(value) {
  return Math.round(value * 100) / 100;
}

function groupDevices(devices) {
  const byType = (...types) => devices.filter((d) => types.includes(String(d.type || "")));
  return {
    heatPump: byType("风冷冷水机"),
    pumps: byType("立式管道离心泵"),
    plcs: byType("PLC控制柜"),
    env: byType("温湿度变送器", "室内环境变送器", "气象站"),
    meters: byType("智能空开", "电能表", "多功能电能表"),
  };
}

function buildPowerControls(devices) {
  return devices.map((device) => ({
    key: `power-${device.id}`,
    label: device.label || device.name || device.id,
    deviceId: device.id,
    commandId: "controlSwitch",
    endpoint: "/api/energy/control/switch",
    kind: "toggle",
    onParams: { targetState: "START" },
    offParams: { targetState: "STOP" },
    stateKey: "sys_run_state",
    confirmText: "将经工控远程联锁校验后下发启停命令，确认继续？",
  }));
}

function flattenFaultCatalog(faultCodes) {
  const catalog = {};
  for (const entry of faultCodes ?? []) {
    if (!entry || typeof entry !== "object") continue;
    const codes = Array.isArray(entry.codes) ? entry.codes : [];
    for (const raw of codes) {
      const code = String(raw ?? "").trim().toUpperCase();
      if (!code) continue;
      catalog[code] = {
        ...(entry.desc ? { title: String(entry.desc), desc: String(entry.desc) } : {}),
        ...(entry.analysis ? { analysis: String(entry.analysis) } : {}),
        ...(entry.solution ? { solution: String(entry.solution) } : {}),
      };
    }
  }
  return catalog;
}

/**
 * 「五院全院区总览（医院领导经营与后勤保障视角）」—— 纯只读管理维度，零运维技术噪音、零控制按钮。
 *
 * <p>左栏：全院用能总览 / 功能区用能分布 / 近7日用能趋势；
 * <p>右栏：后勤保障态势 / 全院安全简报 / 重点区域巡视。
 */
function buildHospitalLeaderCampusLayout(siteId, devices) {
  const left = splitColumn([7, 7, 6]);
  const right = splitColumn([7, 6, 7]);
  const groups = groupDevices(devices);
  const meterIds = groups.meters.map((d) => d.id);
  const envIds = groups.env.map((d) => d.id);

  return [
    {
      id: "w-campus-energy-kpi",
      type: "hospital-energy-overview-card",
      title: "全院用能总览",
      slot: "left",
      ...{ x: LEFT_X, w: COL_W, ...left[0] },
      scope: { kind: "site", siteId, includeDescendants: true },
      kpi: {
        cells: [
          { label: "今日用电", key: "today_energy_kwh", source: "comprehensive", unit: "kW·h", precision: 1 },
          { label: "今日电费", key: "today_cost_cny", source: "comprehensive", unit: "元", precision: 0 },
          { label: "折算碳排", key: "today_co2_t", source: "comprehensive", unit: "tCO₂", precision: 3 },
          { label: "总供电负荷", key: "active_power_kw", deviceIds: meterIds, aggregate: "sum", unit: "kW", precision: 1 },
        ],
        badge: { text: "总表实测" },
        footnote: "1号开闭所总表实测 · 无分项表区域不作估算",
      },
    },
    {
      id: "w-campus-zone-breakdown",
      type: "hospital-zone-breakdown-card",
      title: "功能区用能分布",
      slot: "left",
      ...{ x: LEFT_X, w: COL_W, ...left[1] },
      scope: { kind: "site", siteId, includeDescendants: true },
      zones: [
        { id: "inpatient-surg", label: "住院与手术区", sub: "10号住院 / 6号手术ICU / 3号住院", meterStatus: "UNMETERED", focusNode: "10号住院楼" },
        { id: "outpatient-tech", label: "门诊与医技区", sub: "9号门诊 / 11号医技 / 8号放射", meterStatus: "UNMETERED", focusNode: "9号门诊楼" },
        { id: "basement-plant", label: "地下冷热源中心", sub: "10号楼 B1 机房 · 34台主机水泵", meterStatus: "UNMETERED", targetDashboardId: "7b24b900-ef37-11f1-ab10-4ba0b32640cd" },
        { id: "campus-inlet", label: "公共配电与气象", sub: "1号开闭所总进线 + 屋面气象站", meterStatus: "METERED_ROOT", deviceIds: [...meterIds, ...envIds] },
      ],
    },
    {
      id: "w-campus-energy-trend",
      type: "hospital-energy-trend-card",
      title: "近7日用能趋势",
      slot: "left",
      ...{ x: LEFT_X, w: COL_W, ...left[2] },
      scope: { kind: "site", siteId, includeDescendants: true },
      props: { windowDays: 7, granularity: "day" },
    },
    {
      id: "w-campus-assurance-posture",
      type: "hospital-assurance-posture-card",
      title: "后勤保障态势",
      slot: "right",
      ...{ x: RIGHT_X, w: COL_W, ...right[0] },
      scope: { kind: "site", siteId, includeDescendants: true },
      kpi: {
        cells: [
          { label: "保障模式", derive: "season_mode" },
          { label: "纳管设备", derive: "subtree_coverage", totalExpected: Math.max(36, devices.length) },
          { label: "院区气温", key: "ambient_temp_c", deviceIds: envIds, aggregate: "avg", unit: "°C", precision: 1 },
          { label: "楼宇保障", text: "20 栋正常" },
        ],
      },
    },
    {
      id: "w-campus-safety-brief",
      type: "hospital-safety-brief-card",
      title: "全院安全简报",
      slot: "right",
      ...{ x: RIGHT_X, w: COL_W, ...right[1] },
      scope: { kind: "site", siteId, includeDescendants: true },
      readonly: true,
      alarmLimit: 5,
    },
    {
      id: "w-campus-key-patrol",
      type: "hospital-patrol-nav-card",
      title: "重点区域巡视",
      slot: "right",
      ...{ x: RIGHT_X, w: COL_W, ...right[2] },
      readonly: true,
      patrolTargets: [
        { id: "p-b10", label: "10号住院主楼", tag: "9层·住院核心", action: "focus_bldg", nodeName: "10号住院楼" },
        { id: "p-b6", label: "6号洁净手术楼", tag: "层流手术·ICU", action: "focus_bldg", nodeName: "6号手术楼" },
        { id: "p-b9", label: "9号门急诊大楼", tag: "急诊·综合门诊", action: "focus_bldg", nodeName: "9号门诊楼" },
        { id: "p-plant", label: "B1 地下冷热源机房", tag: "34台设备·进入机房", action: "scene_jump", targetDashboardId: "7b24b900-ef37-11f1-ab10-4ba0b32640cd" },
      ],
    },
  ];
}

/**
 * 「地下冷热源机房 / 风冷热泵冷热机柜组（动力值班视角）」
 */
function buildChillerLayout(groups, catalog, titles) {
  const left = splitColumn([8, 6, 6]);
  const right = splitColumn([8, 6, 6]);
  const hp = groups.heatPump.map((d) => d.id);

  return [
    {
      id: "w-comp-ref",
      type: "kpi-matrix",
      title: titles.refrigerant ?? "冷媒吸排气压力与变频 IPM 诊断",
      ...{ x: LEFT_X, w: COL_W, ...left[0] },
      scope: { kind: "devices", deviceIds: hp },
      kpi: {
        cells: [
          { label: "最高排气温度", key: "discharge_temp_c", aggregate: "max", unit: "°C", precision: 1, warnAbove: 96 },
          { label: "最高排气压力", key: "discharge_pressure_kpa", aggregate: "max", unit: "kPa", precision: 0, warnAbove: 4050 },
          { label: "最低吸气压力", key: "suction_pressure_kpa", aggregate: "min", unit: "kPa", precision: 0 },
          { label: "变频 IPM 模块温", key: "ipm_temp_c", aggregate: "max", unit: "°C", precision: 1, warnAbove: 92 },
          { label: "直流母线电压", key: "dc_bus_voltage_v", aggregate: "avg", unit: "V", precision: 0 },
        ],
        badge: {
          text: "R410A · 限4200kPa",
          warnText: "压力/温度越限",
          watchKey: "discharge_pressure_kpa",
          watchAggregate: "max",
          warnAbove: 4050,
        },
        footnote: "R410A 高压保护 4200kPa；压缩机排气温度 >96°C 需查冷媒充注与冷凝散热",
      },
    },
    {
      id: "w-load-gauge",
      type: "gauge-ring",
      title: titles.loadGauge ?? "群控总装机负载率",
      ...{ x: LEFT_X, w: COL_W, ...left[1] },
      scope: { kind: "devices", deviceIds: hp },
      slots: [
        { key: "value", telemetryKey: "load_rate", aggregate: "avg", label: "总装机负载率", unit: "%" },
        { key: "max", constant: 100, unit: "%" },
      ],
    },
    {
      id: "w-load-trend",
      type: "trend-chart",
      title: titles.loadTrend ?? "群控功率趋势",
      ...{ x: LEFT_X, w: COL_W, ...left[2] },
      scope: { kind: "devices", deviceIds: hp },
      slots: [{ key: "main", telemetryKey: "power_total", aggregate: "sum", label: "群控总功率", unit: "kW" }],
    },
    {
      id: "w-manual-fault-advisor",
      type: "fault-diagnostic",
      title: titles.fault ?? "热泵主机故障诊断与处置建议",
      ...{ x: RIGHT_X, w: COL_W, ...right[0] },
      scope: { kind: "devices", deviceIds: hp },
      fault: {
        catalog,
        maxItems: 3,
        codeKey: "alarm_code",
        emptyText: "● 全部热泵主机无手册保护锁死故障",
      },
    },
    {
      id: "w-alarm-ticker",
      type: "alarm-ticker",
      title: titles.alarm ?? "机组运行与冷媒保护告警",
      ...{ x: RIGHT_X, w: COL_W, ...right[1] },
      alarmLimit: 8,
    },
    {
      id: "w-controlled-devices",
      type: "control-bar",
      title: titles.control ?? "热泵主机受控启停控台",
      ...{ x: RIGHT_X, w: COL_W, ...right[2] },
      controls: buildPowerControls(groups.heatPump),
    },
  ];
}

const TARGETS = [
  {
    topologyId: "7eb44bf0-ef85-11f1-ab10-4ba0b32640cd",
    siteId: "f25be590-ef35-11f1-ab10-4ba0b32640cd",
    includeDescendants: true,
    name: "山西省第五人民医院 · 全院区总览（医院领导经营与后勤保障视角）",
    layout: "hospital-leader",
  },
  {
    topologyId: "7b24b900-ef37-11f1-ab10-4ba0b32640cd",
    siteId: "f272f000-ef35-11f1-ab10-4ba0b32640cd",
    includeDescendants: false,
    name: "山西省第五人民医院 · 10号楼地下冷热源机房（动力值班视角）",
    layout: "chiller",
  },
  {
    topologyId: "7ab70310-ef37-11f1-ab10-4ba0b32640cd",
    siteId: "ea4dfa00-ef35-11f1-ab10-4ba0b32640cd",
    includeDescendants: false,
    name: "天骄科技园 · 风冷热泵冷热机柜组（动力值班视角）",
    layout: "chiller",
  },
];

async function main() {
  TOKEN = (await api("POST", "/api/auth/login", { username: USER, password: PASS }))?.token || "";
  if (!TOKEN) throw new Error("登录失败");

  const assets = await api("GET", "/api/tenant/assets?pageSize=100&page=0");
  const modelAssets = (assets?.data ?? []).filter((a) => a.type === "设备型号");
  let catalog = {};
  for (const asset of modelAssets) {
    const rows = await api(
      "GET",
      `/api/plugins/telemetry/ASSET/${idOf(asset)}/values/attributes?keys=faultCodes`,
    );
    let codes = rows?.[0]?.value;
    if (typeof codes === "string") {
      try {
        codes = JSON.parse(codes);
      } catch {
        codes = [];
      }
    }
    catalog = { ...catalog, ...flattenFaultCatalog(codes) };
  }
  console.log(`[migrate] 报警码字典：${Object.keys(catalog).length} 个（来自 ${modelAssets.length} 个设备型号）`);

  for (const target of TARGETS) {
    const payload = await api(
      "GET",
      `/api/energy/site-devices?siteId=${target.siteId}&includeDescendants=${Boolean(target.includeDescendants)}&pageSize=200&page=0`,
    );
    const devices = payload?.data ?? [];
    const groups = groupDevices(devices);
    console.log(
      `\n=== ${target.name} ===\n` +
        `  设备 ${devices.length}：主机 ${groups.heatPump.length} / 泵 ${groups.pumps.length} / ` +
        `PLC ${groups.plcs.length} / 环境 ${groups.env.length} / 电表 ${groups.meters.length}`,
    );

    const widgets =
      target.layout === "hospital-leader"
        ? buildHospitalLeaderCampusLayout(target.siteId, devices)
        : buildChillerLayout(groups, catalog, {});

    console.log(`  生成 ${widgets.length} 块微件：`);
    for (const widget of widgets) {
      console.log(`    ${widget.id.padEnd(28)} ${widget.type.padEnd(32)} y=${String(widget.y).padEnd(6)} h=${String(widget.h).padEnd(6)}`);
    }

    if (!APPLY) continue;

    const document = {
      schemaVersion: "2.0.0",
      viewProfile: target.layout === "hospital-leader" ? "leader" : "duty",
      readonly: target.layout === "hospital-leader",
      glassOpacity: 0.72,
      widgets,
    };
    await api("PUT", `/api/energy/topologies/${target.topologyId}/scene-widgets`, document);

    const saved = await api("GET", `/api/energy/topologies/${target.topologyId}/scene-widgets`);
    const savedWidgets = saved?.widgets ?? [];
    console.log(`  ✓ 写入并回读：${savedWidgets.length} 块`);
    if (savedWidgets.length !== widgets.length) {
      throw new Error(`回读数量不符：写入 ${widgets.length}，读回 ${savedWidgets.length}`);
    }
  }

  if (!APPLY) console.log("\n[migrate] dry-run 完成。确认无误后加 --apply。");
}

main().catch((err) => {
  console.error("[migrate] 失败:", err.message);
  process.exit(1);
});
