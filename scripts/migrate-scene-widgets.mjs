#!/usr/bin/env node
/**
 * 把 3d-api 三块大屏的微件布局迁到 guard-server 的 `scene-widgets`（2026-12-04）。
 *
 * <h2>为什么不是一个「格式转换器」</h2>
 *
 * <p>3d-api 的 `dashboard.configuration.widgets` 与 3d-ngx 的
 * `SceneWidgetLayout` 看起来都是「一堆卡片」，但**语义层不同**：
 *
 * <table border="1">
 *   <tr><th></th><th>3d-api</th><th>3d-ngx</th></tr>
 *   <tr><td>范围</td><td>`roleBindings: ["heat_pump_units"]`（业务角色）</td>
 *       <td>`scope: {kind:"site"|"topology"|"devices"}`</td></tr>
 *   <tr><td>坐标</td><td>24 列网格 × 32px 行高</td><td>画布百分比</td></tr>
 *   <tr><td>部件</td><td>`hvac-hydronic-envelope-card` 等专用类型</td>
 *       <td>`kpi-matrix` 配置驱动</td></tr>
 *   <tr><td>遥测键</td><td>`running` / `pv_power_kw` / `outlet_water_temp_c`</td>
 *       <td>`sys_run_state` / `power_total` / `water_out_temp`</td></tr>
 * </table>
 *
 * <p>这四条没有一条能机械替换 —— 角色划分、部件语义降级、键改名都是
 * **业务判断**。所以脚本里把三块屏的配置**显式写出来**，而不是写一个
 * 通用转换器：通用转换器会在下一次源数据变化时静默产出错配置，
 * 而显式配置至少是能被人读懂的。
 *
 * <h2>布局换算</h2>
 *
 * <p>坐标不用 3d-api 的 24 列网格，改用 3d-ngx 的舞台框
 * （`WIDGET_STAGE_FRAME`：左栏 x=2 / 右栏 x=77.6 / 宽 20.4，内容底 y=82）。
 * 保留的是**左右分栏与上下顺序**，不是像素。理由：3d-api 左栏宽 25%，
 * 3d-ngx 是 20.4%，照抄会把中间 3D 区挤窄，和历史大屏视觉不一致。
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

/**
 * 从实体引用里取 UUID。
 *
 * <p>平台的序列化不统一：`/api/tenant/assets` 的 `id` 是
 * `{entityType, id}` 对象，而 `/api/energy/site-devices` 的 `id` 是裸字符串。
 * 直接拼进 URL 会得到 `[object Object]` → 400。
 */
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

/* ── 舞台框（与 WIDGET_STAGE_FRAME 一致，改那边要同步这里） ── */
const LEFT_X = 2;
const RIGHT_X = 77.6;
const COL_W = 20.4;
const TOP_Y = 10.2;
const CONTENT_BOTTOM = 82;
const GAP = 1.4;
/** 可用总高：71.8 */
const AVAILABLE = CONTENT_BOTTOM - TOP_Y;

/**
 * 按比例切一列。
 *
 * @param weights 3d-api 的行高比例（如 campus 左栏 8:7:5）
 * @returns 每块的 { y, h }
 */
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

/* ── 设备分组：按设备类型，而不是按名字 ──
 *
 * 库里存在三套同名「模块机 1#」，按名字匹配必然挂错。
 * 「风冷冷水机」这个 type 是迁移时写入的档案字段，稳定可查。
 */
function groupDevices(devices) {
  const byType = (...types) => devices.filter((d) => types.includes(String(d.type || "")));
  return {
    heatPump: byType("风冷冷水机"),
    pumps: byType("立式管道离心泵"),
    plcs: byType("PLC控制柜"),
    env: byType("温湿度变送器", "室内环境变送器"),
    meters: byType("智能空开", "电能表"),
  };
}

/** 每台设备一个「启停」toggle。参数名是设备 rpcMethods 里声明的 `running`。 */
function buildPowerControls(devices) {
  return devices.map((device) => ({
    key: `power-${device.id}`,
    label: device.label || device.name || device.id,
    deviceId: device.id,
    commandId: "setSystemPower",
    kind: "toggle",
    onParams: { running: true },
    offParams: { running: false },
    stateKey: "sys_run_state",
    confirmText: "该操作会直接下发到现场设备，确认继续？",
  }));
}

/**
 * 把设备型号的 `faultCodes` 展平成 `{ code: {desc, analysis, solution} }`。
 *
 * <p>源结构是 `[{ codes: ["10036"], desc, analysis, solution }]` ——
 * 一条记录可以对应多个码，所以要展开。
 */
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

/* ══════════════════════════ 三块大屏 ══════════════════════════ */

/**
 * 「院区冷热源总览」—— 源 `inst-sx5h-campus` / `tpl-sx5h-campus`。
 *
 * <p>左栏：换热包络 / 防冻裕度 / 泵群功率；右栏：集群总览 / 告警 / 控台。
 */
function buildCampusLayout(groups, catalog, titles) {
  const left = splitColumn([8, 7, 5]);
  const right = splitColumn([6, 7, 7]);
  const hp = groups.heatPump.map((d) => d.id);
  const pumps = groups.pumps.map((d) => d.id);
  const env = groups.env.map((d) => d.id);

  return [
    {
      id: "w-hydronic-env",
      type: "kpi-matrix",
      title: titles.hydronic ?? "水侧换热温差 ΔT 与板换压降包络",
      ...{ x: LEFT_X, w: COL_W, ...left[0] },
      /*
       * 范围要「主机 + 泵」：这张卡四格里有一格是循环泵均频，
       * 只给主机的话那一格永远是「—」（主机也有 pump_freq，但那是内置水泵）。
       * 合成一个白名单比拆两张卡更贴近现场「一次侧怎么跑的」这个问法。
       */
      scope: { kind: "devices", deviceIds: [...hp, ...pumps] },
      kpi: {
        cells: [
          { label: "进/出水均温", pair: ["water_in_temp", "water_out_temp"], aggregate: "avg", unit: "°C", precision: 1 },
          { label: "进出水温差 ΔT", key: "water_delta_t_c", aggregate: "avg", unit: "°C", precision: 2, warnBelow: 2.8, warnAbove: 8 },
          { label: "板换最高水压降", key: "water_pressure_drop_kpa", aggregate: "max", unit: "kPa", precision: 1, warnAbove: 85 },
          { label: "循环泵均频", key: "pump_freq", aggregate: "avg", unit: "Hz", precision: 1 },
        ],
        badge: {
          text: "ΔT 2.8~8°C",
          warnText: "ΔT 越界",
          watchKey: "water_delta_t_c",
          watchAggregate: "avg",
          warnBelow: 2.8,
          warnAbove: 8,
        },
        footnote: "手册 §6.1/§6.4：稳态 ΔT 宜控 3~7°C，板换压降 ≤85kPa，模块出水偏差 <1.0K",
      },
    },
    {
      id: "w-antifreeze-guard",
      type: "kpi-matrix",
      title: titles.antifreeze ?? "板换冬季防冻裕度与乙二醇校核",
      ...{ x: LEFT_X, w: COL_W, ...left[1] },
      scope: { kind: "devices", deviceIds: [...hp, ...env] },
      kpi: {
        cells: [
          { label: "防冻温度裕度", key: "antifreeze_margin_c", aggregate: "min", unit: "K", precision: 1, warnBelow: 4 },
          { label: "室外环温", key: "ambient_temp", aggregate: "avg", unit: "°C", precision: 1 },
          /*
           * 乙二醇浓度是设备**铭牌属性**（`glycol_pct`），不在遥测流里。
           * 写成固定文案而不是留空：它是校核的前提条件，现场改名牌就要改这里。
           */
          { label: "乙二醇浓度/冰点", text: "20% (冰点 -9°C)" },
          { label: "冬季曲轴箱预热", text: "禁止断主电(≥12h)" },
        ],
        badge: {
          text: "防冻安全",
          warnText: "防冻干预",
          watchKey: "antifreeze_margin_c",
          watchAggregate: "min",
          warnBelow: 4,
        },
      },
    },
    {
      id: "w-pump-power-kpi",
      type: "metric-card",
      title: titles.pumpPower ?? "一次循环水泵群总功率",
      ...{ x: LEFT_X, w: COL_W, ...left[2] },
      scope: { kind: "devices", deviceIds: pumps },
      slots: [{ key: "main", telemetryKey: "power_total", aggregate: "sum", label: "总功率", unit: "kW" }],
    },
    {
      id: "w-hvac-overview",
      type: "kpi-matrix",
      title: titles.overview ?? "风冷热泵群控水温与能效",
      ...{ x: RIGHT_X, w: COL_W, ...right[0] },
      scope: { kind: "devices", deviceIds: hp },
      kpi: {
        cells: [
          /*
           * 源卡这里是「群控总制冷量 (kW)」与「平均 COP」。
           * guard-server 的 measurePoints 里**没有冷量与 COP**，
           * 只有功率、负荷率与进出水温。硬凑一个「冷量 = 功率 × 3」就是在编数据
           * （违反「一切按真实来」），所以换成同语义但可得的三个量。
           */
          { label: "群控总功率", key: "power_total", aggregate: "sum", unit: "kW", precision: 1 },
          { label: "平均负荷率", key: "load_rate", aggregate: "avg", unit: "%", precision: 1 },
          { label: "平均出水温度", key: "water_out_temp", aggregate: "avg", unit: "°C", precision: 1 },
          { label: "平均进水温度", key: "water_in_temp", aggregate: "avg", unit: "°C", precision: 1 },
        ],
        badge: { derive: "mode" },
      },
    },
    {
      id: "w-alarm-ticker",
      type: "alarm-ticker",
      title: titles.alarm ?? "水力流量与防冻保护告警",
      ...{ x: RIGHT_X, w: COL_W, ...right[1] },
      alarmLimit: 8,
    },
    {
      id: "w-controlled-devices",
      type: "control-bar",
      title: titles.control ?? "水系统与热泵远程联锁控台",
      ...{ x: RIGHT_X, w: COL_W, ...right[2] },
      controls: buildPowerControls([...groups.heatPump, ...groups.pumps]),
    },
  ];
}

/**
 * 「风冷热泵冷热机柜组」—— 源 `inst-sx5h-chiller` / `tpl-chiller-unit`。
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
        /* 量程是设计值（0~100%），用 constant 而不是绑设备 */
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
      title: titles.control ?? "热泵主机远程启停控台",
      ...{ x: RIGHT_X, w: COL_W, ...right[2] },
      controls: buildPowerControls(groups.heatPump),
    },
  ];
}

/* ══════════════════════════ 目标 ══════════════════════════ */

/**
 * 三个拓扑。
 *
 * <p>`siteId` 用来查设备；`layout` 决定套哪套布局。
 * 五院那屏的源是 `inst-sx5h-campus`（院区总览），设备换成五院的 34 台。
 */
const TARGETS = [
  {
    topologyId: "7a46dc20-ef37-11f1-ab10-4ba0b32640cd",
    siteId: "ea4dfa00-ef35-11f1-ab10-4ba0b32640cd",
    name: "天骄科技园 · 园区冷热源总览",
    layout: "campus",
  },
  {
    topologyId: "7ab70310-ef37-11f1-ab10-4ba0b32640cd",
    siteId: "ea4dfa00-ef35-11f1-ab10-4ba0b32640cd",
    name: "天骄科技园 · 风冷热泵冷热机柜组",
    layout: "chiller",
  },
  {
    topologyId: "7b24b900-ef37-11f1-ab10-4ba0b32640cd",
    siteId: "f272f000-ef35-11f1-ab10-4ba0b32640cd",
    name: "山西省第五人民医院 · 院区冷热源总览",
    layout: "campus",
  },
];

async function main() {
  TOKEN = (await api("POST", "/api/auth/login", { username: USER, password: PASS }))?.token || "";
  if (!TOKEN) throw new Error("登录失败");

  /* 报警码字典来自「设备型号」资产（3d-api 的 alarmCatalog 同源） */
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
      `/api/energy/site-devices?siteId=${target.siteId}&pageSize=200&page=0`,
    );
    const devices = payload?.data ?? [];
    const groups = groupDevices(devices);
    console.log(
      `\n=== ${target.name} ===\n` +
        `  设备 ${devices.length}：主机 ${groups.heatPump.length} / 泵 ${groups.pumps.length} / ` +
        `PLC ${groups.plcs.length} / 环境 ${groups.env.length} / 电表 ${groups.meters.length}`,
    );

    if (!groups.heatPump.length) {
      console.log("  ⚠ 没有主机设备，跳过（布局会全是空卡）");
      continue;
    }

    const widgets =
      target.layout === "chiller"
        ? buildChillerLayout(groups, catalog, {})
        : buildCampusLayout(groups, catalog, {});

    console.log(`  生成 ${widgets.length} 块微件：`);
    for (const widget of widgets) {
      const detail =
        widget.type === "kpi-matrix"
          ? `${widget.kpi.cells.length} 格`
          : widget.type === "control-bar"
            ? `${widget.controls.length} 个控制`
            : widget.type === "fault-diagnostic"
              ? `字典 ${Object.keys(widget.fault.catalog).length}`
              : "";
      console.log(
        `    ${widget.id.padEnd(24)} ${widget.type.padEnd(17)} y=${String(widget.y).padEnd(6)} ` +
          `h=${String(widget.h).padEnd(6)} ${detail}`,
      );
    }

    if (!APPLY) continue;

    const document = { schemaVersion: "1.0.0", glassOpacity: 0.72, widgets };
    await api("PUT", `/api/energy/topologies/${target.topologyId}/scene-widgets`, document);

    /* 回读自检：PUT 后必须拿回同样数量，且 kpi/fault/scope 没被后端裁掉 */
    const saved = await api("GET", `/api/energy/topologies/${target.topologyId}/scene-widgets`);
    const savedWidgets = saved?.widgets ?? [];
    const kpiOk = savedWidgets.filter((w) => w.type === "kpi-matrix" && w.kpi?.cells?.length).length;
    const faultOk = savedWidgets.filter((w) => w.type === "fault-diagnostic" && Object.keys(w.fault?.catalog ?? {}).length).length;
    const scopeOk = savedWidgets.filter((w) => w.scope?.kind === "devices" && w.scope?.deviceIds?.length).length;
    const controlOk = savedWidgets.filter((w) => w.type === "control-bar" && w.controls?.length).length;
    console.log(
      `  ✓ 写入并回读：${savedWidgets.length} 块；kpi ${kpiOk} / fault ${faultOk} / ` +
        `devices-scope ${scopeOk} / control ${controlOk}`,
    );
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
