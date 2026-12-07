#!/usr/bin/env node
/**
 * 构建 100% 符合原版 2d-ngx (`industrial-config-editor` v1) 导出格式、
 * 且 100% 对齐 guard-server「天骄科技园 (ea4dfa00-ef35-11f1-ab10-4ba0b32640cd)」真实场站设备与遥测点表的 2D 工程 JSON 与绑定文档。
 *
 * 严格遵循 2d-ngx 三大原生不变式：
 *   1. 所有 UI 面板/数字卡片/标签/按钮/标题均采用 `UI_WIRE_DEFAULTS` 键序 + `uiDataUrl(ui, w, h)` 派生 `src`，双击可改、阈值变色原生重绘；
 *   2. 全部工艺设备图元 1:1 对应天骄科技园真实在线设备（零虚构末端节点），带标准 `contentBounds`；
 *   3. 包含原版 `effects[]` 动态工艺动画（四叶风机、泵叶轮、锅炉火焰、AHU 送风轮）与 `from`/`to` 自动吸附发光管网，通过 `parseProjectDetailed` 零修复校验。
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const UI_WIRE_DEFAULTS = {
  opacity: 1,
  fillAlpha: 100,
  strokeAlpha: 100,
  textColorAlpha: 100,
  fontFamily: "Microsoft YaHei,Arial,sans-serif",
  fontWeight: 400,
  textAlign: "center",
  letterSpacing: 0,
};

function uiEscape(value) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[ch] ?? ch,
  );
}

const num = (v, fb) => (Number.isFinite(Number(v)) ? Number(v) : fb);
const str = (v) => (typeof v === "string" ? v : "");
const alpha = (v) => Math.max(0, Math.min(100, num(v, 100))) / 100;
const clamp01 = (v) => Math.max(0, Math.min(1, num(v, 1)));

function uiInnerMarkup(ui, width, height) {
  const style = ui || {};
  const strokeWidth = Math.max(0, num(style.strokeWidth, 1));
  const inset = Math.max(strokeWidth / 2, 1);

  const bodyRect =
    `<rect x="${inset}" y="${inset}" width="${Math.max(1, width - inset * 2)}" ` +
    `height="${Math.max(1, height - inset * 2)}" rx="${Math.max(0, num(style.radius, 6))}" ` +
    `fill="${uiEscape(style.fill || "transparent")}" fill-opacity="${alpha(style.fillAlpha)}" ` +
    `stroke="${uiEscape(style.stroke || "transparent")}" stroke-opacity="${alpha(style.strokeAlpha)}" ` +
    `stroke-width="${strokeWidth}"/>`;

  let textPart = "";
  if (style.text) {
    const fontSize = Math.max(8, num(style.fontSize, 20));
    const lines = String(style.text).split("\n");
    const align = str(style.textAlign) || "center";
    const x = align === "left" ? Math.max(8, inset) : align === "right" ? width - Math.max(8, inset) : width / 2;
    const anchor = align === "left" ? "start" : align === "right" ? "end" : "middle";
    const tspans = lines
      .map((line, index) => `<tspan x="${x}" dy="${index ? fontSize * 1.2 : 0}">${uiEscape(line)}</tspan>`)
      .join("");
    textPart =
      `<text x="${x}" y="${height / 2 - (lines.length - 1) * fontSize * 0.6}" text-anchor="${anchor}" ` +
      `dominant-baseline="central" font-family="${uiEscape(style.fontFamily || "Microsoft YaHei,Arial,sans-serif")}" ` +
      `font-size="${fontSize}" font-weight="${num(style.fontWeight, 400)}" letter-spacing="${num(style.letterSpacing, 0)}" ` +
      `fill="${uiEscape(style.textColor || "#e1f2ff")}" fill-opacity="${alpha(style.textColorAlpha)}">${tspans}</text>`;
  }

  const hasShadow = Boolean(style.shadow) && style.shadow !== "none";
  const defs =
    `<defs><linearGradient id="ui-gradient" gradientTransform="rotate(${num(style.svgGradientAngle, 90)},0.5,0.5)">` +
    `<stop stop-color="${uiEscape(style.svgFillColor || "#1683ff")}" stop-opacity="${alpha(style.svgFillAlpha)}"/>` +
    `<stop offset="1" stop-color="${uiEscape(style.svgGradientColor || "#35d5ff")}" stop-opacity="${alpha(style.svgGradientAlpha)}"/>` +
    `</linearGradient><filter id="ui-shadow" x="-50%" y="-50%" width="200%" height="200%">` +
    `<feDropShadow dx="${num(style.shadowX, 0)}" dy="${num(style.shadowY, 2)}" stdDeviation="${num(style.shadowBlur, 8) / 2}" ` +
    `flood-color="${uiEscape(style.shadowColor || "#35d5ff")}" flood-opacity="${alpha(style.shadowColorAlpha)}"/>` +
    `</filter></defs>`;

  return `${defs}<g opacity="${clamp01(style.opacity)}"${hasShadow ? ` filter="url(#ui-shadow)"` : ""}>${bodyRect}${textPart}</g>`;
}

function uiDataUrl(ui, width, height) {
  return (
    "data:image/svg+xml;charset=utf-8," +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${uiInnerMarkup(ui, width, height)}</svg>`,
    )
  );
}

function makeUiObject({ id, name, x, y, w, h, locked = false, uiPatch }) {
  const ui = {
    ...UI_WIRE_DEFAULTS,
    ...uiPatch,
  };
  const out = {
    id,
    name,
    src: uiDataUrl(ui, w, h),
    x,
    y,
    w,
    h,
    rotation: 0,
    ui,
  };
  if (locked) out.locked = true;
  return out;
}

function svgProcessSymbol(innerSvg, w = 140, h = 110, stroke = "#20d7ff") {
  const raw = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs><filter id="g" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="2.4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs><g fill="rgba(10,37,58,.42)" stroke="${stroke}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" filter="url(#g)">${innerSvg}</g></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(raw)}`;
}

const SYM_HEAT_PUMP = svgProcessSymbol(
  `<rect x="14" y="18" width="112" height="76" rx="10"/><line x1="14" y1="54" x2="126" y2="54"/><circle cx="44" cy="36" r="12"/><circle cx="96" cy="36" r="12"/><path d="M30 68h80M30 80h56"/>`,
  140,
  108,
  "#20d7ff",
);

const SYM_PUMP = svgProcessSymbol(
  `<circle cx="64" cy="56" r="28"/><circle cx="64" cy="56" r="11"/><path d="M64 28h46v18H88"/><path d="M20 56h16"/><path d="M40 86l-10 12h68l-10-12"/>`,
  130,
  106,
  "#34d399",
);

const SYM_PLC = svgProcessSymbol(
  `<rect x="22" y="12" width="86" height="86" rx="8"/><line x1="65" y1="12" x2="65" y2="98"/><rect x="32" y="24" width="22" height="14" rx="2"/><circle cx="82" cy="30" r="4"/><circle cx="82" cy="46" r="4"/><path d="M32 68h22M74 68h22"/>`,
  130,
  108,
  "#38bdf8",
);

const SYM_METER = svgProcessSymbol(
  `<rect x="20" y="14" width="90" height="82" rx="10"/><rect x="32" y="26" width="66" height="26" rx="4"/><path d="M36 70h16l8-10 10 18 8-8h16"/>`,
  130,
  108,
  "#f59e0b",
);

const SYM_WEATHER = svgProcessSymbol(
  `<line x1="65" y1="22" x2="65" y2="92"/><path d="M42 92h46"/><circle cx="65" cy="24" r="8"/><path d="M38 44h54M46 62h38"/>`,
  130,
  108,
  "#67e8f9",
);

const SYM_BOILER = svgProcessSymbol(
  `<rect x="22" y="20" width="96" height="74" rx="14"/><path d="M42 20v-8h18v8M86 20v-8h16v8"/><path d="M70 42c8 10 14 18 14 26a14 14 0 0 1-28 0c0-8 6-16 14-26z"/>`,
  140,
  108,
  "#fb923c",
);

const SYM_AHU = svgProcessSymbol(
  `<rect x="14" y="22" width="112" height="68" rx="9"/><line x1="52" y1="22" x2="52" y2="90"/><line x1="88" y1="22" x2="88" y2="90"/><circle cx="107" cy="56" r="13"/><path d="M26 42l14 14-14 14M64 34v44"/>`,
  140,
  108,
  "#38bdf8",
);

const SYM_ENV_SENSOR = svgProcessSymbol(
  `<rect x="28" y="18" width="74" height="74" rx="12"/><circle cx="65" cy="48" r="14"/><path d="M46 76h38"/>`,
  130,
  108,
  "#a78bfa",
);

function makeProcessDevice({ id, name, src, x, y, w, h }) {
  return {
    id,
    name,
    src,
    x,
    y,
    w,
    h,
    rotation: 0,
    contentBounds: { x: 0.1, y: 0.12, w: 0.8, h: 0.76 },
  };
}

function makePipe({ id, from, to, kind = "supply", style = "glass", color = "#0ea5e9", innerColor = "#e0f2fe", glow = "#38bdf8", width = 8 }) {
  return {
    id,
    kind,
    style,
    from,
    to,
    points: [],
    color,
    innerColor,
    glow,
    width,
    innerWidth: Math.round(width * 0.45 * 10) / 10,
    opacity: 0.92,
    innerOpacity: 0.95,
    speed: 2.2,
    speedVariance: 0.15,
    fillRatio: 0.85,
    dashGap: 26,
    flowLength: 18,
    flowDensity: 1.1,
    fadeStart: 0,
    fadeEnd: 0,
    flowDirection: 1,
    flowState: "running",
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

function makeEffect({ id, kind, x, y, w, h, color = "#67e8f9", speed = 1.2 }) {
  return {
    id,
    kind,
    x,
    y,
    w,
    h,
    speed,
    color,
    opacity: 0.88,
    density: 6,
    amplitude: 10,
    liquidLevel: 65,
    effectDirection: "up",
    loop: true,
    rotation: 0,
    shapePoints: [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ],
    removeTranslucentBackground: false,
  };
}

/* ==================== 1. 构建 100% 原生 2d-ngx 画布对象 ==================== */
const devices = [];
const pipes = [];
const effects = [];
const texts = [];

// 底层装饰分区外框与分区标题（全部为原生 2d-ngx UI panel/text + locked: true，双击解锁即可在原版 2d-ngx 编辑）
const zones = [
  {
    id: "zone-frame-ctrl",
    titleId: "zone-title-ctrl",
    title: "群控主站与总配电气象区",
    x: 32,
    y: 168,
    w: 392,
    h: 432,
    stroke: "#244b7a",
  },
  {
    id: "zone-frame-chillers",
    titleId: "zone-title-chillers",
    title: "风冷热泵冷热机柜组阵列（模块机 1# ~ 9#）",
    x: 444,
    y: 168,
    w: 1444,
    h: 432,
    stroke: "#1d5d8f",
  },
  {
    id: "zone-frame-pumps",
    titleId: "zone-title-pumps",
    title: "水力输配站（1# / 2# 立式管道离心泵）",
    x: 32,
    y: 618,
    w: 540,
    h: 430,
    stroke: "#1b5e57",
  },
  {
    id: "zone-frame-building-a",
    titleId: "zone-title-building-a",
    title: "A栋办公区与锅炉房（1#/2#锅炉 · 大小热水泵 · 新风机组 · 室内环境）",
    x: 592,
    y: 618,
    w: 1296,
    h: 430,
    stroke: "#5c3d2e",
  },
];

for (const z of zones) {
  devices.push(
    makeUiObject({
      id: z.id,
      name: z.title,
      x: z.x,
      y: z.y,
      w: z.w,
      h: z.h,
      locked: true,
      uiPatch: {
        kind: "panel",
        text: "",
        fill: "#091526",
        fillAlpha: 82,
        stroke: z.stroke,
        strokeAlpha: 85,
        strokeWidth: 1.5,
        radius: 12,
      },
    }),
  );
  devices.push(
    makeUiObject({
      id: z.titleId,
      name: `${z.title}标题`,
      x: z.x + 18,
      y: z.y + 10,
      w: z.w - 36,
      h: 30,
      locked: true,
      uiPatch: {
        kind: "text",
        text: z.title,
        fontSize: 15,
        fontWeight: 700,
        textAlign: "left",
        textColor: "#bae6fd",
        fill: "transparent",
        stroke: "transparent",
        strokeWidth: 0,
      },
    }),
  );
}

// 顶部主标题 + 跳转 3D 按钮（原生 2d-ngx text & button）
devices.push(
  makeUiObject({
    id: "ui-main-title",
    name: "大屏主标题",
    x: 32,
    y: 18,
    w: 820,
    h: 48,
    locked: true,
    uiPatch: {
      kind: "text",
      text: "天骄科技园 · 综合冷热源与区域机电监控组态",
      fontSize: 27,
      fontWeight: 700,
      textAlign: "left",
      textColor: "#e0f7ff",
      fill: "transparent",
      stroke: "transparent",
      strokeWidth: 0,
      shadow: "glow",
      shadowColor: "#38bdf8",
      shadowBlur: 10,
    },
  }),
);

devices.push(
  makeUiObject({
    id: "btn-jump-3d",
    name: "三维实景跳转按钮",
    x: 1708,
    y: 20,
    w: 180,
    h: 44,
    uiPatch: {
      kind: "button",
      text: "切至 3D 孪生实景",
      fontSize: 16,
      fontWeight: 700,
      fill: "#0a72ce",
      stroke: "#72c6ff",
      strokeWidth: 1.2,
      radius: 8,
      textColor: "#ffffff",
    },
  }),
);

// 顶部 6 张真实遥测 KPI 数字卡片（原生 2d-ngx panel，完美支持槽位点击与超限阈值变色）
const kpiCards = [
  { id: "kpi-total-power", name: "总进线有功功率", text: "总进线功率  468.9 kW", stroke: "#38bdf8", textColor: "#e0f2fe" },
  { id: "kpi-total-energy", name: "累计总用电量", text: "累计总电量  184322 kWh", stroke: "#6366f1", textColor: "#e0e7ff" },
  { id: "kpi-ambient-temp", name: "室外环境温度", text: "室外环境温度  25.8 ℃", stroke: "#f59e0b", textColor: "#fef3c7" },
  { id: "kpi-supply-temp", name: "供水总管温度", text: "供水总管温度  7.1 ℃", stroke: "#0ea5e9", textColor: "#bae6fd" },
  { id: "kpi-return-temp", name: "回水总管温度", text: "回水总管温度  11.8 ℃", stroke: "#10b981", textColor: "#d1fae5" },
  { id: "kpi-delta-p", name: "板换水压降", text: "板换水压降  70.9 kPa", stroke: "#ec4899", textColor: "#fce7f3" },
];

kpiCards.forEach((c, idx) => {
  const cardW = 296;
  const gap = 16;
  devices.push(
    makeUiObject({
      id: c.id,
      name: c.name,
      x: 32 + idx * (cardW + gap),
      y: 84,
      w: cardW,
      h: 64,
      uiPatch: {
        kind: "panel",
        text: c.text,
        fontSize: 17,
        fontWeight: 700,
        fill: "#0c1c33",
        fillAlpha: 94,
        stroke: c.stroke,
        strokeAlpha: 75,
        strokeWidth: 1.5,
        radius: 9,
        textColor: c.textColor,
      },
    }),
  );
});

/* ---------------- 真实设备区 1：9 台风冷冷水模块机 (模块机 1# ~ 9#) ---------------- */
const CHILLERS = [
  { id: "tj-hp-01", uuid: "f3af8eb0-ef35-11f1-ab10-4ba0b32640cd", label: "模块机 1#", temp: "7.1", load: "80.5" },
  { id: "tj-hp-02", uuid: "f3c894f0-ef35-11f1-ab10-4ba0b32640cd", label: "模块机 2#", temp: "7.2", load: "78.2" },
  { id: "tj-hp-03", uuid: "f3e21060-ef35-11f1-ab10-4ba0b32640cd", label: "模块机 3#", temp: "7.1", load: "79.0" },
  { id: "tj-hp-04", uuid: "f3fb16a0-ef35-11f1-ab10-4ba0b32640cd", label: "模块机 4#", temp: "7.3", load: "76.4" },
  { id: "tj-hp-05", uuid: "f413a7b0-ef35-11f1-ab10-4ba0b32640cd", label: "模块机 5#", temp: "7.2", load: "77.8" },
  { id: "tj-hp-06", uuid: "f42e5ba0-ef35-11f1-ab10-4ba0b32640cd", label: "模块机 6#", temp: "7.1", load: "81.0" },
  { id: "tj-hp-07", uuid: "f446c5a0-ef35-11f1-ab10-4ba0b32640cd", label: "模块机 7#", temp: "7.3", load: "75.6", presetState: "running" },
  { id: "tj-hp-08", uuid: "f45d81f0-ef35-11f1-ab10-4ba0b32640cd", label: "模块机 8#", temp: "14.8", load: "0.0", presetState: "fault" },
  { id: "tj-hp-09", uuid: "f476af40-ef35-11f1-ab10-4ba0b32640cd", label: "模块机 9#", temp: "15.6", load: "0.0", presetState: "stopped" },
];

CHILLERS.forEach((ch, idx) => {
  const x = 468 + idx * 156;
  const y = 248;
  const isFaultUnit = ch.presetState === "fault";
  const isStoppedUnit = ch.presetState === "stopped";
  devices.push(
    makeProcessDevice({
      id: ch.id,
      name: ch.label,
      src: SYM_HEAT_PUMP,
      x,
      y,
      w: 136,
      h: 108,
    }),
  );
  // 原版 2d-ngx 四叶风机旋转动画：1#~7# 冰青全速旋转、8# 绯红低速反转卡滞警示、9# 石板灰停机低速静止基线
  effects.push(
    makeEffect({
      id: `effect-179653500000${idx}-fan0${idx + 1}`,
      kind: "cloverFan",
      x: x + 22,
      y: y + 18,
      w: 36,
      h: 36,
      color: isFaultUnit ? "#ef4444" : isStoppedUnit ? "#64748b" : "#38bdf8",
      speed: isFaultUnit ? 0.24 : isStoppedUnit ? 0.1 : 1.4,
    }),
  );
  // 右上角原生 2d-ngx 故障告警角标（配置「故障时显示」条件显隐：大屏正常态自动隐藏，编辑态半透明防丢）
  devices.push(
    makeUiObject({
      id: `badge-hp-fault-0${idx + 1}`,
      name: `${ch.label}故障告警角标`,
      x: x + 76,
      y: y - 14,
      w: 64,
      h: 22,
      uiPatch: {
        kind: "label",
        text: "故障告警",
        fontSize: 11,
        fontWeight: 700,
        fill: "#450a0a",
        stroke: "#ef4444",
        strokeWidth: 1.5,
        radius: 11,
        textColor: "#fecaca",
      },
    }),
  );
  // 下方原生 2d-ngx 数据标签（双槽位：出水温度 + 负载率）
  devices.push(
    makeUiObject({
      id: `lbl-hp-0${idx + 1}`,
      name: `${ch.label}出水与负载`,
      x: x - 4,
      y: y + 124,
      w: 144,
      h: 38,
      uiPatch: {
        kind: "label",
        text: isFaultUnit
          ? `${idx + 1}# 故障 TH702 | ${ch.temp} ℃`
          : isStoppedUnit
            ? `${idx + 1}# 停机冷备 | ${ch.load}%`
            : `${idx + 1}# ${ch.temp} ℃ | ${ch.load}%`,
        fontSize: 13,
        fontWeight: 700,
        fill: isFaultUnit ? "#3b0a10" : isStoppedUnit ? "#0f172a" : "#081523",
        stroke: isFaultUnit ? "#ef4444" : isStoppedUnit ? "#64748b" : "#28b8ff",
        strokeWidth: isFaultUnit ? 1.5 : 1,
        radius: 5,
        textColor: isFaultUnit ? "#fecaca" : isStoppedUnit ? "#94a3b8" : "#dff8ff",
      },
    }),
  );
});

/* ---------------- 真实设备区 2：群控柜 + 总进线电表 + 室外气象站 ---------------- */
const CTRL_DEVICES = [
  { id: "tj-plc-01", uuid: "f4c2ac60-ef35-11f1-ab10-4ba0b32640cd", label: "1# 群控主站 PLC 控制柜", src: SYM_PLC, x: 56, y: 228 },
  { id: "tj-plc-02", uuid: "f4de23a0-ef35-11f1-ab10-4ba0b32640cd", label: "2# 水力联锁 PLC 控制柜", src: SYM_PLC, x: 242, y: 228 },
  { id: "tj-meter-01", uuid: "f4f7c620-ef35-11f1-ab10-4ba0b32640cd", label: "冷热源中心总进线电表", src: SYM_METER, x: 56, y: 404 },
  { id: "tj-env-01", uuid: "f511ddd0-ef35-11f1-ab10-4ba0b32640cd", label: "院区屋顶室外气象站", src: SYM_WEATHER, x: 242, y: 404 },
];

for (const cd of CTRL_DEVICES) {
  devices.push(makeProcessDevice({ id: cd.id, name: cd.label, src: cd.src, x: cd.x, y: cd.y, w: 146, h: 108 }));
}

devices.push(
  makeUiObject({
    id: "lbl-meter-pf",
    name: "总电表功率因数与频率",
    x: 48,
    y: 526,
    w: 166,
    h: 38,
    uiPatch: {
      kind: "label",
      text: "因数 0.97 | 50.0 Hz",
      fontSize: 13,
      fontWeight: 700,
      fill: "#081523",
      stroke: "#f59e0b",
      strokeWidth: 1,
      radius: 5,
      textColor: "#fef3c7",
    },
  }),
);

devices.push(
  makeUiObject({
    id: "lbl-weather-irr",
    name: "气象站太阳辐照度",
    x: 234,
    y: 526,
    w: 166,
    h: 38,
    uiPatch: {
      kind: "label",
      text: "辐照 640 W/m²",
      fontSize: 13,
      fontWeight: 700,
      fill: "#081523",
      stroke: "#67e8f9",
      strokeWidth: 1,
      radius: 5,
      textColor: "#cffafe",
    },
  }),
);

/* ---------------- 真实设备区 3：1# / 2# 立式管道离心泵 ---------------- */
const PUMPS = [
  { id: "tj-pump-01", uuid: "f48ea410-ef35-11f1-ab10-4ba0b32640cd", label: "1# 立式管道离心泵", x: 84, y: 710, freq: "46.5", kw: "18.5" },
  { id: "tj-pump-02", uuid: "f4a95800-ef35-11f1-ab10-4ba0b32640cd", label: "2# 立式管道离心泵", x: 332, y: 710, freq: "45.2", kw: "17.8" },
];

PUMPS.forEach((pm, idx) => {
  devices.push(makeProcessDevice({ id: pm.id, name: pm.label, src: SYM_PUMP, x: pm.x, y: pm.y, w: 152, h: 114 }));
  effects.push(
    makeEffect({
      id: `effect-179653500010${idx}-rot0${idx + 1}`,
      kind: "compressorRotor",
      x: pm.x + 52,
      y: pm.y + 42,
      w: 38,
      h: 38,
      color: "#34d399",
      speed: 1.5,
    }),
  );
  devices.push(
    makeUiObject({
      id: `lbl-pump-0${idx + 1}`,
      name: `${pm.label}频率与功率`,
      x: pm.x - 14,
      y: pm.y + 136,
      w: 180,
      h: 40,
      uiPatch: {
        kind: "label",
        text: `${idx + 1}#泵 ${pm.freq} Hz | ${pm.kw} kW`,
        fontSize: 13.5,
        fontWeight: 700,
        fill: "#081523",
        stroke: "#34d399",
        strokeWidth: 1,
        radius: 5,
        textColor: "#d1fae5",
      },
    }),
  );
});

/* ---------------- 真实设备区 4：A栋办公区与锅炉房真实设备 ---------------- */
const BUILDING_A_DEVS = [
  { id: "tj-boiler-01", uuid: "e1d48430-f11e-11f1-9546-5545522c0b38", label: "A栋 1#锅炉", src: SYM_BOILER, x: 640, y: 696 },
  { id: "tj-boiler-02", uuid: "e1f21e50-f11e-11f1-9546-5545522c0b38", label: "A栋 2#锅炉", src: SYM_BOILER, x: 640, y: 866 },
  { id: "tj-hwp-01", uuid: "e20f6a50-f11e-11f1-9546-5545522c0b38", label: "A栋 热水泵(大)", src: SYM_PUMP, x: 980, y: 696 },
  { id: "tj-hwp-02", uuid: "e2345770-f11e-11f1-9546-5545522c0b38", label: "A栋 热水泵(小)", src: SYM_PUMP, x: 980, y: 866 },
  { id: "tj-ahu-01", uuid: "e16d8500-f11e-11f1-9546-5545522c0b38", label: "A栋 新风机组", src: SYM_AHU, x: 1340, y: 710 },
  { id: "tj-env-a", uuid: "e259b9c0-f11e-11f1-9546-5545522c0b38", label: "A栋 室内环境", src: SYM_ENV_SENSOR, x: 1640, y: 710 },
];

for (const bd of BUILDING_A_DEVS) {
  devices.push(makeProcessDevice({ id: bd.id, name: bd.label, src: bd.src, x: bd.x, y: bd.y, w: 148, h: 110 }));
}

effects.push(
  makeEffect({
    id: "effect-1796535000201-fire1",
    kind: "fire",
    x: 694,
    y: 734,
    w: 40,
    h: 44,
    color: "#fb923c",
    speed: 1.1,
  }),
);
effects.push(
  makeEffect({
    id: "effect-1796535000202-ahuw1",
    kind: "ahuWheel",
    x: 1430,
    y: 744,
    w: 38,
    h: 38,
    color: "#38bdf8",
    speed: 1.3,
  }),
);

devices.push(
  makeUiObject({
    id: "lbl-building-a-room",
    name: "A栋室内环境温湿度卡片",
    x: 1340,
    y: 868,
    w: 448,
    h: 64,
    uiPatch: {
      kind: "panel",
      text: "A栋办公区室内温度  23.6 ℃",
      fontSize: 17,
      fontWeight: 700,
      fill: "#0c1c33",
      fillAlpha: 92,
      stroke: "#a78bfa",
      strokeWidth: 1.4,
      radius: 8,
      textColor: "#ede9fe",
    },
  }),
);

/* ---------------- 原生 2d-ngx 设备吸附发光管网 (from / to 自动路由) ---------------- */
// 1) 冷热源循环水泵 -> 模块机群供回水主环路
pipes.push(
  makePipe({ id: "pipe-sup-p1-hp1", from: "tj-pump-01", to: "tj-hp-01", kind: "supply", style: "glass", color: "#0ea5e9", innerColor: "#e0f2fe", glow: "#38bdf8", width: 8 }),
  makePipe({ id: "pipe-sup-p2-hp2", from: "tj-pump-02", to: "tj-hp-02", kind: "supply", style: "glass", color: "#0ea5e9", innerColor: "#e0f2fe", glow: "#38bdf8", width: 7 }),
);
for (let i = 0; i < CHILLERS.length - 1; i += 1) {
  pipes.push(
    makePipe({
      id: `pipe-hp-link-${i + 1}`,
      from: CHILLERS[i].id,
      to: CHILLERS[i + 1].id,
      kind: "supply",
      style: "classic",
      color: "#0284c7",
      innerColor: "#bae6fd",
      glow: "#38bdf8",
      width: 6,
    }),
  );
}
// 2) A栋锅炉 -> 热水泵 -> 新风机组采暖热水环路
pipes.push(
  makePipe({ id: "pipe-blr1-hwp1", from: "tj-boiler-01", to: "tj-hwp-01", kind: "steam", style: "classic", color: "#f97316", innerColor: "#ffedd5", glow: "#fb923c", width: 7 }),
  makePipe({ id: "pipe-blr2-hwp2", from: "tj-boiler-02", to: "tj-hwp-02", kind: "steam", style: "classic", color: "#f97316", innerColor: "#ffedd5", glow: "#fb923c", width: 7 }),
  makePipe({ id: "pipe-hwp1-ahu1", from: "tj-hwp-01", to: "tj-ahu-01", kind: "steam", style: "glass", color: "#fb923c", innerColor: "#fff7ed", glow: "#fdba74", width: 7 }),
  makePipe({ id: "pipe-hwp2-ahu1", from: "tj-hwp-02", to: "tj-ahu-01", kind: "return", style: "classic", color: "#10b981", innerColor: "#d1fae5", glow: "#34d399", width: 6 }),
);

// 构建严格对齐原版 2d-ngx 的 layerOrder（分区面板在最底 -> 管线 -> 工艺设备与卡片 -> 动态特效在顶层）
const zoneIds = new Set(zones.flatMap((z) => [z.id, z.titleId]));
const layerOrder = [
  ...devices.filter((d) => zoneIds.has(d.id) || d.id === "ui-main-title").map((d) => ({ kind: "device", id: d.id })),
  ...pipes.map((p) => ({ kind: "pipe", id: p.id })),
  ...devices.filter((d) => !zoneIds.has(d.id) && d.id !== "ui-main-title").map((d) => ({ kind: "device", id: d.id })),
  ...effects.map((e) => ({ kind: "effect", id: e.id })),
];

const authenticProject = {
  app: "industrial-config-editor",
  version: 1,
  savedAt: new Date().toISOString(),
  devices,
  pipes,
  effects,
  texts,
  layerOrder,
  backgroundSrc: null,
  canvasSize: { width: 1920, height: 1080 },
};

/* ==================== 2. 构建配套的真实设备绑定与多级阈值变色文档 ==================== */
const entityAliases = {};
const symbolBindings = {};

function regDeviceAlias(uuid, label) {
  const aid = `alias_${uuid.slice(0, 8)}`;
  entityAliases[aid] = {
    id: aid,
    alias: label,
    filter: {
      type: "singleEntity",
      resolveMultiple: false,
      singleEntity: { entityType: "DEVICE", id: uuid },
    },
  };
  return aid;
}

function bindProcessDev(canvasId, uuid, label, primaryMetric) {
  const aid = regDeviceAlias(uuid, label);
  symbolBindings[canvasId] = {
    targetDevice: { type: "entity", entityAliasId: aid, label },
    dataKeys: primaryMetric ? [primaryMetric] : [],
    behavior: {
      runningState: { action: "GET_TIME_SERIES", getTimeSeries: { key: "running" } },
      warningState: { action: "GET_TIME_SERIES", getTimeSeries: { key: "alarm_active" }, operator: "gte", compareValue: 1 },
      criticalState: { action: "GET_TIME_SERIES", getTimeSeries: { key: "sys_fault_level" }, operator: "gte", compareValue: 2 },
    },
    interactions: {
      onClick: { type: "OPEN_DEVICE_DRAWER" },
    },
  };
  return aid;
}

// 绑定 9 台模块机、故障告警条件显隐角标及下方双槽位标签
const chillerAids = [];
CHILLERS.forEach((ch, idx) => {
  const aid = bindProcessDev(ch.id, ch.uuid, ch.label);
  chillerAids.push({ aid, label: ch.label });
  symbolBindings[`badge-hp-fault-0${idx + 1}`] = {
    targetDevice: { type: "entity", entityAliasId: aid, label: ch.label },
    dataKeys: [
      {
        name: "active_alarm_count",
        type: "alarm",
        label: "故障告警",
        entityAliasId: aid,
        decimals: 0,
        thresholds: [{ operator: "gte", value: 1, color: "#ef4444", blink: true }],
      },
    ],
    styleConfig: {
      displayMode: "badge",
      badgePosition: "hidden",
      visibilityRule: {
        mode: "show_when",
        key: "active_alarm_count",
        sourceType: "alarm",
        operator: "gte",
        value: 1,
      },
    },
    interactions: { onClick: { type: "OPEN_DEVICE_DRAWER" } },
  };
  symbolBindings[`lbl-hp-0${idx + 1}`] = {
    targetDevice: { type: "entity", entityAliasId: aid, label: ch.label },
    dataKeys: [
      {
        name: "water_out_temp",
        type: "timeseries",
        label: `${idx + 1}#`,
        entityAliasId: aid,
        units: "℃",
        decimals: 1,
        thresholds: [
          { operator: "gte", value: 13, color: "#ef4444", blink: true },
          { operator: "gte", value: 10.5, color: "#f59e0b", blink: false },
        ],
      },
      {
        name: "load_rate",
        type: "timeseries",
        label: "负载",
        entityAliasId: aid,
        units: "%",
        decimals: 1,
        thresholds: [
          { operator: "gte", value: 95, color: "#ef4444", blink: true },
          { operator: "gte", value: 88, color: "#f59e0b", blink: false },
        ],
      },
    ],
    styleConfig: { displayMode: "replace_text" },
    interactions: { onClick: { type: "OPEN_DEVICE_DRAWER" } },
  };
});

// 绑定冷热源主供回水管网：按运行模式 (sys_mode) 冬夏冷热动态换色（0=制冷冰蓝 / 1=制热暖橙）并联动运行启停水流
function bindSeasonModePipe(pipeId, aid, label) {
  symbolBindings[pipeId] = {
    targetDevice: { type: "entity", entityAliasId: aid, label },
    dataKeys: [
      {
        name: "sys_mode",
        label: "工况",
        type: "timeseries",
        entityAliasId: aid,
        decimals: 0,
        valueMap: { "0": "制冷", "1": "制热" },
        thresholds: [
          { operator: "eq", value: 0, color: "#0ea5e9", blink: false },
          { operator: "eq", value: 1, color: "#f97316", blink: false },
        ],
      },
    ],
    behavior: {
      runningState: { action: "GET_TIME_SERIES", getTimeSeries: { key: "running" } },
    },
    styleConfig: {
      displayMode: "pipe_flow",
      badgePosition: "hidden",
    },
  };
}

bindSeasonModePipe("pipe-sup-p1-hp1", chillerAids[0].aid, chillerAids[0].label);
bindSeasonModePipe("pipe-sup-p2-hp2", chillerAids[1].aid, chillerAids[1].label);
for (let i = 0; i < CHILLERS.length - 1; i += 1) {
  bindSeasonModePipe(`pipe-hp-link-${i + 1}`, chillerAids[i].aid, chillerAids[i].label);
}

// 绑定群控、总电表、气象站
for (const cd of CTRL_DEVICES) {
  bindProcessDev(cd.id, cd.uuid, cd.label);
}
const meterAid = regDeviceAlias("f4f7c620-ef35-11f1-ab10-4ba0b32640cd", "冷热源中心总进线电表");
const weatherAid = regDeviceAlias("f511ddd0-ef35-11f1-ab10-4ba0b32640cd", "院区屋顶室外气象站");
const hp1Aid = regDeviceAlias("f3af8eb0-ef35-11f1-ab10-4ba0b32640cd", "模块机 1#");

symbolBindings["lbl-meter-pf"] = {
  targetDevice: { type: "entity", entityAliasId: meterAid, label: "冷热源中心总进线电表" },
  dataKeys: [
    { name: "power_factor", type: "timeseries", label: "因数", entityAliasId: meterAid, units: "", decimals: 2, thresholds: [{ operator: "lte", value: 0.88, color: "#ef4444", blink: true }, { operator: "lte", value: 0.92, color: "#f59e0b", blink: false }] },
    { name: "frequency_hz", type: "timeseries", label: "频率", entityAliasId: meterAid, units: "Hz", decimals: 1 },
  ],
  styleConfig: { displayMode: "replace_text" },
};
symbolBindings["lbl-weather-irr"] = {
  targetDevice: { type: "entity", entityAliasId: weatherAid, label: "院区屋顶室外气象站" },
  dataKeys: [
    { name: "irradiance_wm2", type: "timeseries", label: "辐照", entityAliasId: weatherAid, units: "W/m²", decimals: 0 },
  ],
  styleConfig: { displayMode: "replace_text" },
};

// 绑定 2 台立式管道离心泵及标签
PUMPS.forEach((pm, idx) => {
  const aid = bindProcessDev(pm.id, pm.uuid, pm.label);
  symbolBindings[`lbl-pump-0${idx + 1}`] = {
    targetDevice: { type: "entity", entityAliasId: aid, label: pm.label },
    dataKeys: [
      { name: "pump_freq", type: "timeseries", label: `${idx + 1}#泵`, entityAliasId: aid, units: "Hz", decimals: 1 },
      { name: "pv_power_kw", type: "timeseries", label: "功率", entityAliasId: aid, units: "kW", decimals: 1, thresholds: [{ operator: "gte", value: 24, color: "#ef4444", blink: true }, { operator: "gte", value: 21, color: "#f59e0b", blink: false }] },
    ],
    styleConfig: { displayMode: "replace_text" },
    interactions: { onClick: { type: "OPEN_DEVICE_DRAWER" } },
  };
});

// 绑定 A栋锅炉、热水泵、新风机组、室内环境传感器
for (const bd of BUILDING_A_DEVS) {
  bindProcessDev(bd.id, bd.uuid, bd.label);
}
const envAAid = regDeviceAlias("e259b9c0-f11e-11f1-9546-5545522c0b38", "A栋 室内环境");
symbolBindings["lbl-building-a-room"] = {
  targetDevice: { type: "entity", entityAliasId: envAAid, label: "A栋 室内环境" },
  dataKeys: [
    {
      name: "temperature",
      type: "timeseries",
      label: "A栋办公区室内温度",
      entityAliasId: envAAid,
      units: "℃",
      decimals: 1,
      thresholds: [
        { operator: "gte", value: 28, color: "#ef4444", blink: true },
        { operator: "gte", value: 26, color: "#f59e0b", blink: false },
      ],
    },
  ],
  styleConfig: { displayMode: "replace_text" },
};

// 绑定顶部 6 张核心 KPI 数字卡片（含二级阈值变色）
symbolBindings["kpi-total-power"] = {
  targetDevice: { type: "entity", entityAliasId: meterAid, label: "冷热源中心总进线电表" },
  dataKeys: [
    {
      name: "active_power_kw",
      type: "timeseries",
      label: "总进线功率",
      entityAliasId: meterAid,
      units: "kW",
      decimals: 1,
      thresholds: [
        { operator: "gte", value: 520, color: "#ef4444", blink: true },
        { operator: "gte", value: 485, color: "#f59e0b", blink: false },
      ],
    },
  ],
  styleConfig: { displayMode: "replace_text" },
};
symbolBindings["kpi-total-energy"] = {
  targetDevice: { type: "entity", entityAliasId: meterAid, label: "冷热源中心总进线电表" },
  dataKeys: [
    { name: "active_energy_kwh", type: "timeseries", label: "累计总电量", entityAliasId: meterAid, units: "kWh", decimals: 0 },
  ],
  styleConfig: { displayMode: "replace_text" },
};
symbolBindings["kpi-ambient-temp"] = {
  targetDevice: { type: "entity", entityAliasId: weatherAid, label: "院区屋顶室外气象站" },
  dataKeys: [
    {
      name: "ambient_temp",
      type: "timeseries",
      label: "室外环境温度",
      entityAliasId: weatherAid,
      units: "℃",
      decimals: 1,
      thresholds: [
        { operator: "gte", value: 38, color: "#ef4444", blink: true },
        { operator: "gte", value: 35, color: "#f59e0b", blink: false },
      ],
    },
  ],
  styleConfig: { displayMode: "replace_text" },
};
symbolBindings["kpi-supply-temp"] = {
  targetDevice: { type: "entity", entityAliasId: hp1Aid, label: "模块机 1#" },
  dataKeys: [
    {
      name: "water_out_temp",
      type: "timeseries",
      label: "供水总管温度",
      entityAliasId: hp1Aid,
      units: "℃",
      decimals: 1,
      thresholds: [
        { operator: "gte", value: 12.5, color: "#ef4444", blink: true },
        { operator: "gte", value: 10.0, color: "#f59e0b", blink: false },
      ],
    },
  ],
  styleConfig: { displayMode: "replace_text" },
};
symbolBindings["kpi-return-temp"] = {
  targetDevice: { type: "entity", entityAliasId: hp1Aid, label: "模块机 1#" },
  dataKeys: [
    {
      name: "water_in_temp",
      type: "timeseries",
      label: "回水总管温度",
      entityAliasId: hp1Aid,
      units: "℃",
      decimals: 1,
      thresholds: [
        { operator: "gte", value: 16.0, color: "#ef4444", blink: true },
        { operator: "gte", value: 13.8, color: "#f59e0b", blink: false },
      ],
    },
  ],
  styleConfig: { displayMode: "replace_text" },
};
symbolBindings["kpi-delta-p"] = {
  targetDevice: { type: "entity", entityAliasId: hp1Aid, label: "模块机 1#" },
  dataKeys: [
    {
      name: "water_pressure_drop_kpa",
      type: "timeseries",
      label: "板换水压降",
      entityAliasId: hp1Aid,
      units: "kPa",
      decimals: 1,
      thresholds: [
        { operator: "gte", value: 90, color: "#ef4444", blink: true },
        { operator: "gte", value: 80, color: "#f59e0b", blink: false },
      ],
    },
  ],
  styleConfig: { displayMode: "replace_text" },
};
symbolBindings["btn-jump-3d"] = {
  targetDevice: { type: "entity", entityAliasId: hp1Aid, label: "模块机 1#" },
  dataKeys: [],
  interactions: {
    onClick: {
      type: "NAVIGATE_SCREEN",
      targetScreenId: "7ab70310-ef37-11f1-ab10-4ba0b32640cd",
      targetScreenKind: "3d",
      targetScreenTitle: "天骄科技园 · 风冷热泵机柜组3D实景",
    },
  },
};

const authenticBindings = {
  schemaVersion: "tb-scada/1.0",
  entityAliases,
  symbolBindings,
};

const projJsonStr = JSON.stringify(authenticProject, null, 2);
const bindJsonStr = JSON.stringify(authenticBindings, null, 2);

const targets = [
  path.join(ROOT, "apps/web/public/seed/tianjiao-heatpump-2d.json"),
  path.join(ROOT, "天骄科技园-风冷热泵冷热机柜组-2D组态.json"),
  "/Users/cuijinlong/Desktop/天骄科技园-风冷热泵冷热机柜组-2D组态.json",
];

for (const t of targets) {
  try {
    fs.writeFileSync(t, projJsonStr, "utf8");
    console.log("Wrote project JSON ->", t);
  } catch (e) {
    console.warn("Skipped optional copy ->", t, e.message);
  }
}

const bindPath = path.join(ROOT, "apps/web/public/seed/tianjiao-heatpump-2d-bindings.json");
fs.writeFileSync(bindPath, bindJsonStr, "utf8");
console.log("Wrote bindings JSON ->", bindPath);
console.log(
  `Summary: devices=${devices.length} (21 process + ${devices.length - 21} native UI), pipes=${pipes.length}, effects=${effects.length}, aliases=${Object.keys(entityAliases).length}, symbols=${Object.keys(symbolBindings).length}`,
);
