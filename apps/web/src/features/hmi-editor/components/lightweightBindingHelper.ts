import {
  resolveTbTargetEntity,
  type CandidatePlatformEntity,
  type TbDataKey,
  type TbEntityAlias,
  type TbScadaSymbolBinding,
} from "@idt/data-adapter";
import { findAnimationDef } from "@idt/hmi-core/animations";
import {
  SGUE_PIPE_PRESETS,
  SGUE_PIPE_PRESET_TABLE,
  type SgueAnimationObject,
  type SgueObject,
  type SguePipeObject,
} from "@idt/hmi-core/model";

/**
 * 统一格式化画布图元可读名称：
 * 对未手工改名、仍处于默认介质名（如 14 条重名的「回水预设」）的管线，自动补齐同类序号（如「回水预设007」），
 * 既与用户直觉编号一致，又完整保留手工重命名后的自定义名称。
 */
export function formatHmiObjectDisplayName(
  object: SgueObject,
  allObjects: readonly SgueObject[],
): string {
  const rawName = object.name?.trim() || "";
  if (object.kind === "pipe") {
    const presetHit = SGUE_PIPE_PRESET_TABLE.find(
      (p) => p.id === object.style.presetId || p.label === object.style.preset,
    );
    const mediumLabel = presetHit?.label ?? object.style.preset ?? "管线";
    const isGenericPipeName =
      !rawName ||
      rawName === "管线" ||
      rawName === object.id ||
      (SGUE_PIPE_PRESETS as readonly string[]).includes(rawName);
    if (!isGenericPipeName) {
      return rawName;
    }
    let sameMediumSeq = 0;
    for (const candidate of allObjects) {
      if (candidate.kind !== "pipe") continue;
      const candPreset = SGUE_PIPE_PRESET_TABLE.find(
        (p) => p.id === candidate.style.presetId || p.label === candidate.style.preset,
      );
      const candLabel = candPreset?.label ?? candidate.style.preset ?? "管线";
      if (candLabel === mediumLabel) {
        sameMediumSeq += 1;
      }
      if (candidate.id === object.id) {
        return `${mediumLabel}${String(sameMediumSeq).padStart(3, "0")}`;
      }
    }
    return mediumLabel;
  }
  return rawName || extractObjectRawText(object) || object.id;
}
import type { AuthHeadersConfig } from "@/core/vfsClient";
import {
  fetchScopedPlatformDevices,
  normalizeUnitCn,
  type TbSiteDevice,
} from "../api/platform";
import { useHmiBindingStore } from "../stores/binding.store";

export type HmiBindableRole =
  | "decorative"
  | "device"
  | "numeric_text"
  | "level_anim"
  | "flow_anim"
  | "button_ui"
  | "pipe"
  | "static_ui";

export interface ExtractedTextSlot {
  index: number;
  prefixLabel: string;
  valueText: string;
  sampleNum: number;
  rawUnit: string;
  unit: string;
  decimals: number;
  start: number;
  end: number;
  suggestedKey: string;
}

/** 2d-ngx 46 种内置动画中由 liquidLevel (0~100%) 驱动液位高度的标准协议键 */
const LEVEL_ANIM_KEYS = new Set(["level", "tankFill", "liquid", "liquidDraw"]);
const LEVEL_ANIM_RE = /液位|填充|排空|储罐|液面/;
const BUTTON_NAME_RE = /按钮|开关|启停|复位|跳转|返回|切至|孪生|警报|报警灯/;

/**
 * 识别单个 2D 图元在「轻量数据绑定」模式下的角色：
 * - decorative：画布底图、锁定的分区大边框（默认点击穿透，避免误触抢焦点）
 * - device：工艺设备图元（泵、冷机、热泵、电表、控制柜、阀门或任意用户上传设备图等）
 * - numeric_text：带示例数值或 `--` 占位符的文本/卡片（如「回水总管温度 12.1 ℃」「出水温度 -- ℃」）
 * - level_anim：液位类动画（0~100% 液位高度可绑遥测）
 * - flow_anim：风扇/转子/气泡/水流/蒸汽/曝气等其余 42 种叠加动画（默认自动跟随底部设备启停）
 * - button_ui：按钮/开关类交互组件
 * - pipe：工艺管线（全 8 种介质预设 × 11 种样式，相连设备停机自动停流）
 * - static_ui：纯静态标题/位图面板/SVG 图标（均可手动点选绑定任意指标、状态染色或交互动作）
 */
export function classifyHmiObjectRole(object: SgueObject): HmiBindableRole {
  if (object.kind === "group") return "decorative";
  if (object.id.startsWith("canvas-background")) return "decorative";

  if (object.kind === "pipe") return "pipe";

  if (object.kind === "animation") {
    const resolvedDef = findAnimationDef(object.type || "");
    const resolvedKey = resolvedDef?.key ?? object.type ?? "";
    const animHint = `${resolvedKey} ${resolvedDef?.name || ""} ${object.name || ""}`;
    return LEVEL_ANIM_KEYS.has(resolvedKey) || LEVEL_ANIM_RE.test(animHint)
      ? "level_anim"
      : "flow_anim";
  }

  if (object.kind === "text") {
    return extractNumericSlotsFromText(object.content).length > 0
      ? "numeric_text"
      : "static_ui";
  }

  if (object.kind === "device" && object.role !== "ui" && !object.ui) {
    return "device";
  }

  const ui = object.ui;
  if (ui?.kind === "background") return "decorative";

  // 分区背景框 / 锁定空面板：无内嵌文字且处于锁定或属于分区底框时点击穿透
  const uiText = typeof ui?.text === "string" ? ui.text.trim() : "";
  if (
    ui?.kind === "panel" &&
    !uiText &&
    !BUTTON_NAME_RE.test(object.name || "") &&
    (object.locked || object.id.startsWith("zone-"))
  ) {
    return "decorative";
  }

  if (uiText && extractNumericSlotsFromText(uiText).length > 0) {
    return "numeric_text";
  }

  if (ui?.kind === "button" || BUTTON_NAME_RE.test(object.name || "")) {
    return "button_ui";
  }

  return "static_ui";
}

export function isPrimaryBindableTarget(object: SgueObject): boolean {
  const role = classifyHmiObjectRole(object);
  return role === "device" || role === "numeric_text" || role === "level_anim";
}

function inferMetricKeyFromHint(hint: string, unit: string): string {
  const h = hint.toLowerCase();
  if (h.includes("液位") || h.includes("水位")) return "liquid_level_pct";
  if (h.includes("总有功") || h.includes("总进线") || h.includes("总功率") || h.includes("电表")) {
    return "active_power_kw";
  }
  if (h.includes("电量") || unit === "千瓦时" || unit === "MWh" || unit === "兆瓦时") return "energy_total";
  if (h.includes("功率") || unit === "千瓦" || unit === "MW" || unit === "兆瓦") return "system_power_kw";
  if (h.includes("频率") || unit === "赫兹" || h.includes("离心泵") || h.includes("泵")) {
    return "pump_freq";
  }
  if (h.includes("开度") || (unit === "%" && h.includes("阀"))) return "valve_opening";
  if (h.includes("温差") || h.includes("δt") || h.includes("Δt")) return "water_delta_t_c";
  if (h.includes("压降") || h.includes("压差") || h.includes("δp") || unit === "千帕") {
    return "water_pressure_drop_kpa";
  }
  if (h.includes("压力") || unit === "兆帕" || unit === "巴") return "supply_pressure";
  if (h.includes("流量") || unit === "方/时" || unit === "t/h" || unit === "Nm³/h") return "flow_rate";
  if (h.includes("室外") || h.includes("环境") || h.includes("气象")) return "ambient_temp_c";
  if (h.includes("回水") || h.includes("进水")) return "inlet_water_temp_c";
  if (h.includes("从站")) return "online_slaves";
  return "outlet_water_temp_c";
}

/**
 * 覆盖暖通、电力、水务、热力蒸汽、燃气、空压、光伏储能、环保全行业的单位与数值/占位符识别：
 * 同时兼容具体示例值（`12.1°C`、`312.5 kW`）与设计师留空占位符（`-- ℃`、`--.-- MPa`、`{value} kW`、`?? %`）。
 */
const UNIT_GROUP_SRC =
  "℃|°C|°F|kWh|千瓦时|MWh|兆瓦时|kVar|kVA|kW|千瓦|MW|兆瓦|W\\/m²|W|瓦|Hz|赫兹|kPa|千帕|MPa|兆帕|Pa|帕|bar|巴|Nm³\\/h|m³\\/h|方\\/时|t\\/h|吨\\/时|L\\/min|升\\/分|L\\/s|升\\/秒|m³|立方米|tCO₂|t|吨|%RH|%|kV|千伏|K|V|伏|A|安|r\\/min|rpm|转\\/分|μS\\/cm|uS\\/cm|mg\\/L|ppm|pH|lux|RT|冷吨|GJ|吉焦|元|台|条|次|个";

const SLOT_TOKEN_RE = new RegExp(
  `(-?\\d+(?:\\.\\d+)?|--+(?:\\.-+)?|\\?\\?+|\\{[^{}\\s]{1,24}\\})(?:(\\s*)(${UNIT_GROUP_SRC}))?`,
  "gi",
);

/**
 * 从 2D 文本或卡片文字中精准提取「动态数值/占位符 + 单位」槽位：
 * 自动跳过设备编号（1#、2号）、管线代号（L-111、DN250）、型号（30RBRQ）与 2D/3D 字样。
 */
export function extractNumericSlotsFromText(
  rawText: string,
  fallbackName = "",
): ExtractedTextSlot[] {
  if (!rawText || !rawText.trim()) return [];
  const slots: ExtractedTextSlot[] = [];
  let prevEnd = 0;

  SLOT_TOKEN_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = SLOT_TOKEN_RE.exec(rawText)) !== null) {
    const full = match[0];
    const tokenStr = match[1] ?? "";
    const rawUnit = (match[3] ?? "").trim();
    const start = match.index;
    const end = start + full.length;
    const isPlaceholder =
      tokenStr.startsWith("--") || tokenStr.startsWith("??") || tokenStr.startsWith("{");

    const charBefore = start > 0 ? rawText[start - 1]! : "";
    const twoBefore = start >= 2 ? rawText.slice(start - 2, start) : charBefore;
    const charAfterNum = rawText[start + tokenStr.length] ?? "";
    const charAfterFull = rawText[end] ?? "";

    if (!isPlaceholder) {
      // 排除 1#、2号、10寸、3楼 等静态编号/尺寸
      if (
        charAfterNum === "#" ||
        charAfterNum === "＃" ||
        charAfterNum === "号" ||
        charAfterNum === "寸" ||
        charAfterNum === "楼"
      ) {
        continue;
      }
      // 排除 L-111、DN250、30RBRQ、2D、3D 等代号/型号
      if (/[A-Za-z_]/.test(charBefore) || /[A-Za-z-]-\d*$/.test(twoBefore + tokenStr[0])) {
        continue;
      }
      if (/[A-Za-z]-$/.test(twoBefore)) {
        continue;
      }
      if (!rawUnit && /[A-Za-z]/.test(charAfterFull)) {
        continue;
      }
      // 排除括号内的纯管段编号如 (101)
      if (!rawUnit && charBefore === "(" && charAfterFull === ")") {
        continue;
      }
    } else {
      // 排除纯装饰性长分割线（如 `------` 且无前后语义标签也无单位）
      if (tokenStr.startsWith("---") && tokenStr.length >= 4 && !rawUnit) {
        continue;
      }
    }

    const parsedNum = isPlaceholder ? 12.0 : Number(tokenStr);
    if (!Number.isFinite(parsedNum)) continue;

    const dotIdx = tokenStr.indexOf(".");
    const decimals =
      dotIdx >= 0
        ? Math.min(3, tokenStr.length - dotIdx - 1)
        : undefined;
    const unit = normalizeUnitCn(rawUnit);

    const rawSegmentBefore = rawText.slice(prevEnd, start);
    const cleanedPrefix = rawSegmentBefore
      .replace(/^[\s/|,，;；·•\n]+/, "")
      .replace(/[:：=\s]+$/, "")
      .trim();
    const prefixLabel =
      cleanedPrefix || fallbackName.trim() || `数据${slots.length + 1}`;

    slots.push({
      index: slots.length,
      prefixLabel,
      valueText: tokenStr,
      sampleNum: parsedNum,
      rawUnit,
      unit,
      decimals:
        decimals !== undefined
          ? decimals
          : unit === "兆帕" || unit === "巴" || unit === "pH"
            ? 2
            : unit === "台" || unit === "条" || unit === "次" || unit === "个" || unit === "%"
              ? 0
              : 1,
      start,
      end,
      suggestedKey: inferMetricKeyFromHint(`${prefixLabel} ${fallbackName}`, unit),
    });
    prevEnd = end;
  }

  return slots;
}

/**
 * 将格式化后的槽位实时值原地替换回原始卡片模板字符串，完整保留原有前缀、分隔符（如 `/`、`\n`、`· 运行`）与排版。
 */
export function replaceNumericSlotsInTemplate(
  rawTemplate: string,
  formattedValues: ReadonlyArray<string | undefined>,
  customSinglePrefix?: string,
): string {
  const slots = extractNumericSlotsFromText(rawTemplate);
  if (slots.length === 0 || formattedValues.length === 0) return rawTemplate;

  // 若单槽位且用户显式修改了前缀标签，则连同前缀一起替换
  if (
    slots.length === 1 &&
    customSinglePrefix !== undefined &&
    customSinglePrefix.trim() !== "" &&
    customSinglePrefix.trim() !== slots[0]!.prefixLabel
  ) {
    const s0 = slots[0]!;
    const val0 = formattedValues[0];
    if (val0 === undefined) return rawTemplate;
    const suffix = rawTemplate.slice(s0.end);
    return `${customSinglePrefix.trim()}  ${val0}${suffix}`;
  }

  let cursor = 0;
  let out = "";
  for (let i = 0; i < slots.length; i += 1) {
    const slot = slots[i]!;
    const replacement = formattedValues[i];
    out += rawTemplate.slice(cursor, slot.start);
    out += replacement !== undefined ? replacement : rawTemplate.slice(slot.start, slot.end);
    cursor = slot.end;
  }
  out += rawTemplate.slice(cursor);
  return out;
}

/**
 * 查找某根管线在画布上相连的工艺设备 ID（优先读取 2d-ngx 吸附锚点 fromId/toId/anchors，其次按首尾端点 ±16px 贴合检测）
 */
export function findConnectedDeviceIdsForPipe(
  pipe: SguePipeObject,
  objects: readonly SgueObject[],
): string[] {
  const processDevs = objects.filter(
    (o) => o.kind === "device" && o.role !== "ui" && !o.ui,
  );
  const devIdSet = new Set(processDevs.map((d) => d.id));
  const hit = new Set<string>();

  for (const id of [
    pipe.fromId,
    pipe.toId,
    pipe.anchors?.start?.deviceId,
    pipe.anchors?.end?.deviceId,
  ]) {
    if (id && devIdSet.has(id)) hit.add(id);
  }
  if (hit.size > 0) return Array.from(hit);

  if (pipe.points.length === 0) return [];
  const endpoints = [pipe.points[0]!, pipe.points[pipe.points.length - 1]!];
  const margin = 16;

  for (const pt of endpoints) {
    for (const dev of processDevs) {
      if (
        pt.x >= dev.x - margin &&
        pt.x <= dev.x + dev.width + margin &&
        pt.y >= dev.y - margin &&
        pt.y <= dev.y + dev.height + margin
      ) {
        hit.add(dev.id);
      }
    }
  }
  return Array.from(hit);
}

/**
 * 查找某个动态动画（风扇、气泡、液位等）底下覆盖的工艺设备 ID
 */
export function findUnderlyingDeviceIdForAnimation(
  anim: SgueAnimationObject,
  objects: readonly SgueObject[],
): string | null {
  const cx = anim.x + anim.width / 2;
  const cy = anim.y + anim.height / 2;
  const margin = 12;
  for (const obj of objects) {
    if (obj.kind !== "device" || obj.role === "ui" || obj.ui) continue;
    if (
      cx >= obj.x - margin &&
      cx <= obj.x + obj.width + margin &&
      cy >= obj.y - margin &&
      cy <= obj.y + obj.height + margin
    ) {
      return obj.id;
    }
  }
  return null;
}

function normalizeMatchText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[\s·•\-_（）()【】[\]]+/g, "")
    .trim();
}

function extractEquipmentIndex(raw: string): number | null {
  const m1 = raw.match(/(\d+)\s*[#＃号台]/);
  if (m1?.[1]) return Number(m1[1]);
  const m2 = raw.match(/[#＃]\s*(\d+)/);
  if (m2?.[1]) return Number(m2[1]);
  const m3 = raw.match(/(?:^|[^\d])([1-9])(?=130\s*模块)/);
  if (m3?.[1]) return Number(m3[1]);
  const m4 = raw.match(/(?:chiller|ch|hp|pump|unit|机组|主机|热泵|冷机|模块机|水泵|循环泵|锅炉)[-_:\s]*0*([1-9]\d?)(?:$|[^\d])/i);
  if (m4?.[1]) return Number(m4[1]);
  return null;
}

function classifyEquipmentSubKind(raw: string, devType = ""): string {
  const s = `${raw} ${devType}`.toLowerCase();
  if (/锅炉|boiler/.test(s)) return "boiler";
  if (/磁悬浮|离心机|离心冷|magnetic|centrifugal/.test(s)) return "mag_chiller";
  if (/热泵|模块机|heat[_\s-]?pump|30rq/.test(s)) return "heat_pump";
  if (/螺杆|冷水|冷机|chiller|30rb/.test(s)) return "chiller";
  return "";
}

function classifyEquipmentCategory(raw: string, devType = ""): string {
  const s = `${raw} ${devType}`.toLowerCase();
  if (/热泵|模块机|冷水|冷机|磁悬浮|离心机|离心冷|螺杆|锅炉|chiller|heat[_\s-]?pump|boiler|30rq|30rb/.test(s)) {
    return "chiller_hp";
  }
  if (/泵|离心泵|循环泵|pump|inv/.test(s)) {
    return "pump";
  }
  if (/电表|进线|电能|热量表|冷量表|meter/.test(s)) return "meter";
  if (/气象|环境|温湿度|env|weather/.test(s)) return "weather";
  if (/plc|群控|控制柜|网关|gateway/.test(s)) return "plc_gw";
  if (/阀|蝶阀|valve/.test(s)) return "valve";
  if (/冷却塔|塔|tower/.test(s)) return "tower";
  return "other";
}

function defaultMetricForCategory(cat: string): TbDataKey | null {
  if (cat === "chiller_hp") {
    return { name: "outlet_water_temp_c", label: "出水", type: "timeseries", units: "℃", decimals: 1 };
  }
  if (cat === "pump") {
    return { name: "pump_freq", label: "频率", type: "timeseries", units: "赫兹", decimals: 1 };
  }
  if (cat === "meter") {
    return { name: "active_power_kw", label: "功率", type: "timeseries", units: "千瓦", decimals: 1 };
  }
  if (cat === "weather") {
    return { name: "ambient_temp_c", label: "室温", type: "timeseries", units: "℃", decimals: 1 };
  }
  if (cat === "plc_gw") {
    return { name: "online_slaves", label: "从站", type: "timeseries", units: "台", decimals: 0 };
  }
  return null;
}

/**
 * 轻量无感智能配对：
 * 1) 按 2d-ngx 图元名称与当前锁定场站/分组设备做同名配对，或「同类别 + 同编号(1#)」唯一配对；
 * 2) 自动将紧邻设备下方/周边的数值文本（或同编号数值卡）配对到对应设备；
 * 3) 绝不覆盖用户已手工绑定的 symbolBindings。
 */
export function autoMatchProjectBindings(params: {
  objects: readonly SgueObject[];
  devices: readonly TbSiteDevice[];
  existingAliases: Record<string, TbEntityAlias>;
  existingSymbols: Record<string, TbScadaSymbolBinding>;
}): {
  aliases: Record<string, TbEntityAlias>;
  symbols: Record<string, TbScadaSymbolBinding>;
  matchedDeviceCount: number;
  matchedTextCount: number;
} {
  const { objects, devices, existingAliases, existingSymbols } = params;
  if (devices.length === 0 || objects.length === 0) {
    return {
      aliases: existingAliases,
      symbols: existingSymbols,
      matchedDeviceCount: 0,
      matchedTextCount: 0,
    };
  }

  const nextAliases: Record<string, TbEntityAlias> = { ...existingAliases };
  const nextSymbols: Record<string, TbScadaSymbolBinding> = { ...existingSymbols };
  let matchedDeviceCount = 0;
  let matchedTextCount = 0;

  const ensureDeviceAlias = (dev: TbSiteDevice): { aliasId: string; label: string } => {
    const existing = Object.values(nextAliases).find(
      (a) => a.filter.type === "singleEntity" && a.filter.singleEntity?.id === dev.id,
    );
    const label = dev.label || dev.name;
    if (existing) return { aliasId: existing.id, label: existing.alias || label };
    const aliasId = `alias_${dev.id.slice(0, 8)}`;
    nextAliases[aliasId] = {
      id: aliasId,
      alias: label,
      filter: {
        type: "singleEntity",
        resolveMultiple: false,
        singleEntity: { entityType: "DEVICE", id: dev.id },
      },
    };
    return { aliasId, label };
  };

  const matchPlatformDeviceByName = (rawName: string): TbSiteDevice | null => {
    const norm = normalizeMatchText(rawName);
    if (!norm) return null;

    // 1. 精确同名匹配（2d-ngx 平台设备库拖入的设备 100% 命中）
    const exact = devices.find(
      (d) =>
        normalizeMatchText(d.label || "") === norm ||
        normalizeMatchText(d.name || "") === norm,
    );
    if (exact) return exact;

    // 2. 包含匹配（唯一命中时采纳）
    const containsHits = devices.filter((d) => {
      const dl = normalizeMatchText(d.label || d.name || "");
      return dl.length >= 3 && norm.length >= 3 && (dl.includes(norm) || norm.includes(dl));
    });
    if (containsHits.length === 1) return containsHits[0]!;

    // 3. 编号 + 设备大类唯一匹配（如「模块机 1#」↔「1# 风冷热泵机组」；混合机房内同时有 1#热泵/1#磁悬浮/1#锅炉时按子族精确消歧）
    const idx = extractEquipmentIndex(rawName);
    const cat = classifyEquipmentCategory(rawName);
    const subKind = classifyEquipmentSubKind(rawName);
    if (cat !== "other" && idx !== null) {
      const byIdxAndCat = devices.filter(
        (d) =>
          classifyEquipmentCategory(`${d.label || ""} ${d.name || ""}`, d.type) === cat &&
          extractEquipmentIndex(`${d.label || ""} ${d.name || ""}`) === idx,
      );
      if (byIdxAndCat.length === 1) return byIdxAndCat[0]!;
      if (byIdxAndCat.length > 1 && subKind) {
        const bySub = byIdxAndCat.filter(
          (d) => classifyEquipmentSubKind(`${d.label || ""} ${d.name || ""}`, d.type) === subKind,
        );
        if (bySub.length === 1) return bySub[0]!;
      }
    }
    if (cat !== "other" && idx === null) {
      const byCatOnly = devices.filter(
        (d) => classifyEquipmentCategory(`${d.label || ""} ${d.name || ""}`, d.type) === cat,
      );
      if (byCatOnly.length === 1) return byCatOnly[0]!;
      if (byCatOnly.length > 1 && subKind) {
        const bySubOnly = byCatOnly.filter(
          (d) => classifyEquipmentSubKind(`${d.label || ""} ${d.name || ""}`, d.type) === subKind,
        );
        if (bySubOnly.length === 1) return bySubOnly[0]!;
      }
    }
    return null;
  };

  const matchedCanvasDevToPlatform = new Map<string, { dev: TbSiteDevice; aliasId: string; label: string }>();

  // 第一轮：配对画布上的工艺设备图元（适配原版 2d-ngx 导出的纯名称/编号/混合机房子族匹配）
  for (const obj of objects) {
    if (classifyHmiObjectRole(obj) !== "device") continue;
    if (nextSymbols[obj.id]) continue;
    const hitDev = matchPlatformDeviceByName(obj.name || "");
    if (!hitDev) continue;

    const { aliasId, label } = ensureDeviceAlias(hitDev);
    const cat = classifyEquipmentCategory(`${obj.name} ${hitDev.label || ""}`, hitDev.type);
    const defKey = defaultMetricForCategory(cat);

    nextSymbols[obj.id] = {
      targetDevice: { type: "entity", entityAliasId: aliasId, label },
      dataKeys: defKey ? [{ ...defKey, entityAliasId: aliasId }] : [],
      behavior: {
        runningState: { action: "GET_TIME_SERIES", getTimeSeries: { key: "running" } },
        warningState: {
          action: "GET_TIME_SERIES",
          getTimeSeries: { key: "alarm_active" },
          operator: "gte",
          compareValue: 1,
        },
      },
      styleConfig: {
        displayMode: cat === "chiller_hp" ? "hud_card" : "value_badge",
      },
      interactions: {
        onClick: { type: "OPEN_DEVICE_DRAWER" },
      },
    };
    matchedCanvasDevToPlatform.set(obj.id, { dev: hitDev, aliasId, label });
    matchedDeviceCount += 1;
  }

  // 第二轮：对带数值的文本/KPI 卡片做轻量智能配对（仅在设备命中明确时）
  for (const obj of objects) {
    if (classifyHmiObjectRole(obj) !== "numeric_text") continue;
    if (nextSymbols[obj.id]) continue;
    const rawTxt =
      obj.kind === "text" ? obj.content : "ui" in obj && obj.ui?.text ? obj.ui.text : "";
    const slots = extractNumericSlotsFromText(rawTxt, obj.name);
    if (slots.length === 0) continue;

    let targetHit: { aliasId: string; label: string } | null = null;
    const directDev = matchPlatformDeviceByName(`${rawTxt} ${obj.name || ""}`);
    if (directDev) {
      targetHit = ensureDeviceAlias(directDev);
    } else {
      // 检查是否紧贴在某台已配对设备图元正下方/附近（150px 内）
      const cx = obj.x + (obj.width || 80) / 2;
      const cy = obj.y + (obj.height || 24) / 2;
      let bestDist = 160;
      for (const [devObjId, info] of matchedCanvasDevToPlatform.entries()) {
        const devObj = objects.find((o) => o.id === devObjId);
        if (!devObj) continue;
        const dx = Math.abs(cx - (devObj.x + devObj.width / 2));
        const dy = cy - (devObj.y + devObj.height / 2);
        const dist = Math.hypot(dx, dy);
        if (dx <= devObj.width * 0.75 && dy >= -40 && dy <= 210 && dist < bestDist) {
          bestDist = dist;
          targetHit = { aliasId: info.aliasId, label: info.label };
        }
      }
    }

    if (!targetHit) continue;
    nextSymbols[obj.id] = {
      targetDevice: {
        type: "entity",
        entityAliasId: targetHit.aliasId,
        label: targetHit.label,
      },
      dataKeys: slots.map((s) => ({
        name: s.suggestedKey,
        label: s.prefixLabel,
        type: "timeseries",
        entityAliasId: targetHit!.aliasId,
        ...(s.unit ? { units: s.unit } : {}),
        decimals: s.decimals,
      })),
      styleConfig: {
        displayMode: "replace_text",
      },
    };
    matchedTextCount += 1;
  }

  // 第三轮：对覆盖在已配对工艺设备正上方的动态动画（风机旋转、水泵叶轮、水箱液位）自动继承底层父设备绑定
  for (const obj of objects) {
    if (obj.kind !== "animation") continue;
    if (nextSymbols[obj.id]) continue;
    const role = classifyHmiObjectRole(obj);
    if (role !== "flow_anim" && role !== "level_anim") continue;
    const underDevObjId = findUnderlyingDeviceIdForAnimation(obj, objects);
    if (!underDevObjId) continue;
    const parentHit = matchedCanvasDevToPlatform.get(underDevObjId);
    if (!parentHit) continue;

    if (role === "level_anim") {
      nextSymbols[obj.id] = {
        targetDevice: {
          type: "entity",
          entityAliasId: parentHit.aliasId,
          label: parentHit.label,
        },
        dataKeys: [
          {
            name: "liquid_level",
            label: "液位",
            type: "timeseries",
            entityAliasId: parentHit.aliasId,
            units: "%",
            decimals: 1,
          },
        ],
      };
    } else {
      nextSymbols[obj.id] = {
        targetDevice: {
          type: "entity",
          entityAliasId: parentHit.aliasId,
          label: parentHit.label,
        },
        dataKeys: [],
        behavior: {
          runningState: { action: "GET_TIME_SERIES", getTimeSeries: { key: "running" } },
        },
      };
    }
    matchedDeviceCount += 1;
  }

  return {
    aliases: nextAliases,
    symbols: nextSymbols,
    matchedDeviceCount,
    matchedTextCount,
  };
}

/**
 * 导入 JSON 后执行的轻量异步自动配对（不弹窗、不阻塞画布渲染）
 */
export async function runSilentAutoMatchAfterImport(
  objects: readonly SgueObject[],
  auth: AuthHeadersConfig,
): Promise<{ matchedDeviceCount: number; matchedTextCount: number }> {
  const state = useHmiBindingStore.getState();
  if (!state.binding.siteId) {
    return { matchedDeviceCount: 0, matchedTextCount: 0 };
  }
  try {
    const scopedDevices = await fetchScopedPlatformDevices(
      auth,
      state.binding.siteId,
      state.binding.groupId,
      state.binding.siteName,
    );
    const latest = useHmiBindingStore.getState();
    const res = autoMatchProjectBindings({
      objects,
      devices: scopedDevices,
      existingAliases: latest.entityAliases,
      existingSymbols: latest.symbolBindings,
    });
    if (res.matchedDeviceCount > 0 || res.matchedTextCount > 0) {
      latest.setBindingDocument({
        schemaVersion: "tb-scada/1.0",
        entityAliases: res.aliases,
        symbolBindings: res.symbols,
      });
    }
    return {
      matchedDeviceCount: res.matchedDeviceCount,
      matchedTextCount: res.matchedTextCount,
    };
  } catch {
    return { matchedDeviceCount: 0, matchedTextCount: 0 };
  }
}

/* ============================================================================
 * 绑定格式刷引擎（同类设备 / 同类数值卡一键套用指标、单位、多级阈值、启停行为与交互动作）
 * ========================================================================== */

export function extractObjectRawText(obj: SgueObject | undefined): string {
  if (!obj) return "";
  if (obj.kind === "text") return obj.content || "";
  if ("ui" in obj && typeof obj.ui?.text === "string") return obj.ui.text;
  return "";
}

function stripEquipmentIndexStem(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\d+\s*[#＃号台路组]/g, "")
    .replace(/[#＃]\s*\d+/g, "")
    .replace(/(?:[-_\s]|^)[a-z](?=$|[\s\-_])/gi, "")
    .replace(/\d+(?:\.\d+)?/g, "")
    .replace(/[\s·•\-_（）()【】[\]:：/]+/g, "")
    .trim();
}

function matchSinglePlatformDeviceForPeer(
  rawHint: string,
  devices: readonly TbSiteDevice[],
  fallbackCategoryHint = "",
  peerObj?: SgueObject,
  allObjects?: readonly SgueObject[],
): TbSiteDevice | null {
  if (!rawHint || devices.length === 0) return null;
  const norm = normalizeMatchText(rawHint);
  if (!norm) return null;

  const exact = devices.find(
    (d) =>
      normalizeMatchText(d.label || "") === norm ||
      normalizeMatchText(d.name || "") === norm,
  );
  if (exact) return exact;

  const containsHits = devices.filter((d) => {
    const dl = normalizeMatchText(d.label || d.name || "");
    return dl.length >= 3 && norm.length >= 3 && (dl.includes(norm) || norm.includes(dl));
  });
  if (containsHits.length === 1) return containsHits[0]!;

  const idx = extractEquipmentIndex(rawHint);
  const ownCat = classifyEquipmentCategory(rawHint);
  const effectiveCat =
    ownCat !== "other" ? ownCat : classifyEquipmentCategory(fallbackCategoryHint);
  if (effectiveCat !== "other" && idx !== null) {
    const byIdxAndCat = devices.filter(
      (d) =>
        classifyEquipmentCategory(`${d.label || ""} ${d.name || ""}`, d.type) === effectiveCat &&
        extractEquipmentIndex(`${d.label || ""} ${d.name || ""}`) === idx,
    );
    if (byIdxAndCat.length === 1) return byIdxAndCat[0]!;
  }

  // 对非内置类别（如「罗茨鼓风机 2#」或卡片「2#风量」继承源设备词干），按词干 + 编号唯一匹配
  const ownStem = stripEquipmentIndexStem(rawHint);
  const inheritedStem = stripEquipmentIndexStem(fallbackCategoryHint);
  for (const stem of [ownStem, inheritedStem]) {
    if (stem.length >= 2 && idx !== null) {
      const byStemAndIdx = devices.filter((d) => {
        const dTitle = `${d.label || ""} ${d.name || ""}`;
        const dStem = stripEquipmentIndexStem(d.label || d.name || "");
        return (
          extractEquipmentIndex(dTitle) === idx &&
          dStem.length >= 2 &&
          (dStem.includes(stem) || stem.includes(dStem))
        );
      });
      if (byStemAndIdx.length === 1) return byStemAndIdx[0]!;
    }
  }

  // 若兄弟卡片自身未写编号（如仅写「出水 7.3℃」但紧贴在 2# 设备图元下方），按画布空间邻近设备自动反查
  if (peerObj && allObjects && classifyHmiObjectRole(peerObj) !== "device") {
    const cx = peerObj.x + (peerObj.width || 80) / 2;
    const cy = peerObj.y + (peerObj.height || 24) / 2;
    let nearestDevObj: SgueObject | null = null;
    let bestDist = 175;
    for (const o of allObjects) {
      if (classifyHmiObjectRole(o) !== "device") continue;
      const dx = Math.abs(cx - (o.x + o.width / 2));
      const dy = cy - (o.y + o.height / 2);
      const dist = Math.hypot(dx, dy);
      if (dx <= o.width * 0.85 && dy >= -45 && dy <= 220 && dist < bestDist) {
        bestDist = dist;
        nearestDevObj = o;
      }
    }
    if (nearestDevObj) {
      return matchSinglePlatformDeviceForPeer(
        nearestDevObj.name || "",
        devices,
        fallbackCategoryHint,
      );
    }
  }

  return null;
}

export interface FormatPainterPeerCandidate {
  object: SgueObject;
  displayTitle: string;
  matchedDevice: TbSiteDevice | null;
  alreadyBound: boolean;
}

/**
 * 自动在画布上发现与当前图元「同类」的兄弟元素（零硬编码，适配任意陌生 2d-ngx 场景）：
 * - 设备图元：同设备大类（如全部热泵、全部离心泵、全部电表）或去编号同词干设备（如鼓风机 A / B）；
 * - 数值文本/卡片：槽位数量一致，且主槽位单位一致或去编号前缀词干一致（如 1#出水 ↔ 2#出水）；
 * - 动画/管线：同动画类型或同管线介质预设。
 */
export function findPeerObjectsForFormatPainter(params: {
  sourceObject: SgueObject;
  objects: readonly SgueObject[];
  devices?: readonly TbSiteDevice[];
  existingSymbols?: Record<string, TbScadaSymbolBinding>;
}): FormatPainterPeerCandidate[] {
  const { sourceObject, objects, devices = [], existingSymbols = {} } = params;
  const srcRole = classifyHmiObjectRole(sourceObject);
  if (srcRole === "decorative") return [];

  const srcRawText = extractObjectRawText(sourceObject);
  const srcSlots = extractNumericSlotsFromText(srcRawText, sourceObject.name);
  const srcSym = existingSymbols[sourceObject.id];
  const srcTargetLabel = srcSym?.targetDevice?.label || "";
  const srcCat = classifyEquipmentCategory(`${sourceObject.name || ""} ${srcTargetLabel}`);
  const srcStem = stripEquipmentIndexStem(srcRawText || sourceObject.name || "");

  const peers: FormatPainterPeerCandidate[] = [];

  for (const cand of objects) {
    if (cand.id === sourceObject.id || cand.hidden) continue;
    const candRole = classifyHmiObjectRole(cand);
    if (candRole !== srcRole) continue;

    let isPeer = false;
    if (srcRole === "device") {
      const candCat = classifyEquipmentCategory(cand.name || "");
      const candStem = stripEquipmentIndexStem(cand.name || "");
      isPeer =
        (srcCat !== "other" && candCat === srcCat) ||
        (srcStem.length >= 2 &&
          candStem.length >= 2 &&
          (candStem === srcStem || candStem.includes(srcStem) || srcStem.includes(candStem)));
    } else if (srcRole === "numeric_text") {
      const candText = extractObjectRawText(cand);
      const candSlots = extractNumericSlotsFromText(candText, cand.name);
      if (srcSlots.length > 0 && candSlots.length === srcSlots.length) {
        const samePrimaryUnit =
          Boolean(srcSlots[0]?.unit) && candSlots[0]?.unit === srcSlots[0]?.unit;
        const srcPrefixStem = stripEquipmentIndexStem(srcSlots[0]?.prefixLabel || "");
        const candPrefixStem = stripEquipmentIndexStem(candSlots[0]?.prefixLabel || "");
        const samePrefixStem =
          srcPrefixStem.length >= 2 && candPrefixStem === srcPrefixStem;
        isPeer = samePrefixStem || samePrimaryUnit;
      }
    } else if (srcRole === "level_anim" || srcRole === "flow_anim") {
      isPeer =
        sourceObject.kind === "animation" &&
        cand.kind === "animation" &&
        cand.type === sourceObject.type;
    } else if (srcRole === "pipe") {
      isPeer =
        sourceObject.kind === "pipe" &&
        cand.kind === "pipe" &&
        cand.style?.presetId === sourceObject.style?.presetId;
    } else if (srcRole === "button_ui" || srcRole === "static_ui") {
      const candStem = stripEquipmentIndexStem(extractObjectRawText(cand) || cand.name || "");
      isPeer = srcStem.length >= 2 && candStem === srcStem;
    }

    if (!isPeer) continue;

    const candRawText = extractObjectRawText(cand);
    const displayTitle = candRawText || cand.name || cand.id;
    const matchedDevice = matchSinglePlatformDeviceForPeer(
      `${candRawText} ${cand.name || ""}`,
      devices,
      `${srcTargetLabel} ${sourceObject.name || ""}`,
      cand,
      objects,
    );
    peers.push({
      object: cand,
      displayTitle,
      matchedDevice,
      alreadyBound: Boolean(existingSymbols[cand.id]),
    });
  }

  return peers.sort((a, b) => {
    const idxA = extractEquipmentIndex(a.displayTitle) ?? 999;
    const idxB = extractEquipmentIndex(b.displayTitle) ?? 999;
    if (idxA !== idxB) return idxA - idxB;
    return a.displayTitle.localeCompare(b.displayTitle, "zh-CN");
  });
}

function cloneDataKeysForPeer(
  sourceKeys: readonly TbDataKey[],
  sourceMainAliasId: string | undefined,
  peerAliasId: string | undefined,
  peerObject: SgueObject,
): TbDataKey[] {
  const peerRawText = extractObjectRawText(peerObject);
  const peerSlots = extractNumericSlotsFromText(peerRawText, peerObject.name);

  return sourceKeys.map((dk, i) => {
    const clonedThresholds = dk.thresholds
      ? dk.thresholds.map((t) => ({ ...t }))
      : undefined;
    const clonedValueMap = dk.valueMap ? { ...dk.valueMap } : undefined;
    const followsMainEntity =
      !dk.entityAliasId || (sourceMainAliasId && dk.entityAliasId === sourceMainAliasId);
    const nextSlotAliasId =
      followsMainEntity && peerAliasId ? peerAliasId : dk.entityAliasId;

    // 若目标兄弟是带编号前缀的文本卡（如「2#出水 7.3℃」），保留它自己的前缀文字「2#出水」而不覆盖成「1#出水」
    const peerSlotPrefix =
      peerSlots.length === sourceKeys.length ? peerSlots[i]?.prefixLabel : undefined;
    const nextLabel =
      peerSlotPrefix && dk.label && extractEquipmentIndex(dk.label) !== null
        ? peerSlotPrefix
        : dk.label;

    return {
      ...dk,
      label: nextLabel,
      ...(nextSlotAliasId ? { entityAliasId: nextSlotAliasId } : {}),
      ...(clonedThresholds ? { thresholds: clonedThresholds } : {}),
      ...(clonedValueMap ? { valueMap: clonedValueMap } : {}),
    };
  });
}

/**
 * 将源元素的绑定配置（指标点位、单位、小数位、多级阈值变色、启停告警行为、单击/双击交互）
 * 批量刷到勾选的同类兄弟图元上，并自动按编号/名称替换为各兄弟对应的现场设备实体。
 */
export function applyBindingFormatPainter(params: {
  sourceObject: SgueObject;
  sourceBinding: TbScadaSymbolBinding;
  peerObjectIds: readonly string[];
  objects: readonly SgueObject[];
  devices: readonly TbSiteDevice[];
  existingAliases: Record<string, TbEntityAlias>;
  existingSymbols: Record<string, TbScadaSymbolBinding>;
}): {
  aliases: Record<string, TbEntityAlias>;
  symbols: Record<string, TbScadaSymbolBinding>;
  appliedCount: number;
  matchedEntityCount: number;
} {
  const {
    sourceBinding,
    peerObjectIds,
    objects,
    devices,
    existingAliases,
    existingSymbols,
  } = params;

  const nextAliases: Record<string, TbEntityAlias> = { ...existingAliases };
  const nextSymbols: Record<string, TbScadaSymbolBinding> = { ...existingSymbols };
  const sourceMainAliasId = sourceBinding.targetDevice?.entityAliasId;

  const ensureDeviceAlias = (dev: TbSiteDevice): { aliasId: string; label: string } => {
    const existing = Object.values(nextAliases).find(
      (a) =>
        a.filter.type === "singleEntity" &&
        a.filter.singleEntity?.entityType !== "ASSET" &&
        a.filter.singleEntity?.id === dev.id,
    );
    const label = dev.label || dev.name;
    if (existing) return { aliasId: existing.id, label: existing.alias || label };
    const aliasId = `alias_${dev.id.slice(0, 8)}`;
    nextAliases[aliasId] = {
      id: aliasId,
      alias: label,
      filter: {
        type: "singleEntity",
        resolveMultiple: false,
        singleEntity: { entityType: "DEVICE", id: dev.id },
      },
    };
    return { aliasId, label };
  };

  let appliedCount = 0;
  let matchedEntityCount = 0;

  const srcTargetHint = `${sourceBinding.targetDevice?.label || ""} ${params.sourceObject.name || ""}`;

  for (const peerId of peerObjectIds) {
    const peerObj = objects.find((o) => o.id === peerId);
    if (!peerObj) continue;

    const peerRawText = extractObjectRawText(peerObj);
    const matchedDev = matchSinglePlatformDeviceForPeer(
      `${peerRawText} ${peerObj.name || ""}`,
      devices,
      srcTargetHint,
      peerObj,
      objects,
    );
    const prevSym = nextSymbols[peerId];

    let targetDevice = { ...sourceBinding.targetDevice };
    if (matchedDev) {
      const { aliasId, label } = ensureDeviceAlias(matchedDev);
      targetDevice = { type: "entity", entityAliasId: aliasId, label };
      matchedEntityCount += 1;
    } else if (
      prevSym?.targetDevice &&
      (prevSym.targetDevice.entityAliasId || prevSym.targetDevice.deviceId)
    ) {
      targetDevice = { ...prevSym.targetDevice };
    }

    const resolvedPeerAliasId = targetDevice.entityAliasId;
    const clonedKeys = cloneDataKeysForPeer(
      sourceBinding.dataKeys ?? [],
      sourceMainAliasId,
      resolvedPeerAliasId,
      peerObj,
    );

    nextSymbols[peerId] = {
      targetDevice,
      dataKeys: clonedKeys,
      ...(sourceBinding.behavior
        ? {
            behavior: JSON.parse(JSON.stringify(sourceBinding.behavior)) as TbScadaSymbolBinding["behavior"],
          }
        : {}),
      ...(sourceBinding.styleConfig
        ? { styleConfig: { ...sourceBinding.styleConfig } }
        : {}),
      ...(sourceBinding.interactions
        ? {
            interactions: JSON.parse(
              JSON.stringify(sourceBinding.interactions),
            ) as TbScadaSymbolBinding["interactions"],
          }
        : {}),
    };
    appliedCount += 1;
  }

  return {
    aliases: nextAliases,
    symbols: nextSymbols,
    appliedCount,
    matchedEntityCount,
  };
}

/* ============================================================================
 * 一键联调体检引擎（静态配置校验 + 实时遥测上报连通性 + 待绑遗漏 + 孤儿残留诊断）
 * ========================================================================== */

export type HmiHealthSeverity = "error" | "warning" | "info";

export type HmiHealthIssueCategory =
  | "broken_entity"
  | "broken_jump"
  | "incomplete_control"
  | "device_unconnected"
  | "key_no_telemetry"
  | "unbound_primary"
  | "orphan_binding";

export interface HmiHealthIssue {
  id: string;
  objectId: string;
  objectTitle: string;
  role: HmiBindableRole | "orphan";
  severity: HmiHealthSeverity;
  category: HmiHealthIssueCategory;
  targetTab: "data" | "action";
  summary: string;
  suggestion: string;
}

export interface HmiHealthCheckReport {
  score: number;
  passedCount: number;
  errorCount: number;
  warningCount: number;
  unboundCount: number;
  orphanObjectIds: string[];
  issues: HmiHealthIssue[];
}

export function runHmiBindingHealthCheck(params: {
  objects: readonly SgueObject[];
  entityAliases: Record<string, TbEntityAlias>;
  symbolBindings: Record<string, TbScadaSymbolBinding>;
  candidates: readonly CandidatePlatformEntity[];
  liveValues: Record<string, Record<string, string | number | boolean>>;
  jumpScreenIds?: ReadonlySet<string>;
  hasLiveConnection?: boolean;
}): HmiHealthCheckReport {
  const {
    objects,
    entityAliases,
    symbolBindings,
    candidates,
    liveValues,
    jumpScreenIds,
    hasLiveConnection = Object.keys(liveValues).length > 0,
  } = params;

  const visibleObjects = objects.filter((o) => !o.hidden && o.kind !== "group");
  const byObjectId = new Map(visibleObjects.map((o) => [o.id, o]));
  const candidateIdSet = new Set(candidates.map((c) => c.id));
  const issues: HmiHealthIssue[] = [];
  const orphanObjectIds: string[] = [];
  let passedCount = 0;

  // 1. 检查孤儿残留绑定（画布图元已删，但绑定表仍保留旧 ID）
  for (const boundId of Object.keys(symbolBindings)) {
    if (!byObjectId.has(boundId)) {
      orphanObjectIds.push(boundId);
      issues.push({
        id: `orphan:${boundId}`,
        objectId: boundId,
        objectTitle: symbolBindings[boundId]?.targetDevice?.label || boundId,
        role: "orphan",
        severity: "info",
        category: "orphan_binding",
        targetTab: "data",
        summary: "画布中该图元已被移除，残留历史绑定记录",
        suggestion: "点击顶部「一键清理残留绑定」即可无损移除",
      });
    }
  }

  // 2. 逐个扫描画布元素
  for (const obj of visibleObjects) {
    const role = classifyHmiObjectRole(obj);
    const rawTxt = extractObjectRawText(obj);
    const title = rawTxt || obj.name || obj.id;
    const sym = symbolBindings[obj.id];

    if (!sym) {
      if (isPrimaryBindableTarget(obj)) {
        issues.push({
          id: `unbound:${obj.id}`,
          objectId: obj.id,
          objectTitle: title,
          role,
          severity: "warning",
          category: "unbound_primary",
          targetTab: "data",
          summary: "尚未关联现场设备或实时指标",
          suggestion: "可用「一键智能配对」自动绑定，或点击定位在右侧选择设备",
        });
      }
      continue;
    }

    let hasIssueOnObj = false;
    const resolvedMain = resolveTbTargetEntity(sym.targetDevice, entityAliases, [...candidates]);
    const needsEntity =
      (sym.dataKeys?.length ?? 0) > 0 ||
      Boolean(sym.styleConfig?.visibilityRule?.key) ||
      Boolean(sym.behavior?.runningState && sym.behavior.runningState.action !== "DO_NOTHING") ||
      sym.interactions?.onClick?.type === "OPEN_DEVICE_DRAWER" ||
      sym.interactions?.onClick?.type === "EXECUTE_RPC" ||
      sym.interactions?.onClick?.type === "WRITE_ATTRIBUTE";

    // 校验 2a：关联实体是否存在于当前范围
    if (needsEntity) {
      const hasExplicitId = Boolean(sym.targetDevice?.entityAliasId || sym.targetDevice?.deviceId);
      if (!hasExplicitId || !resolvedMain?.id) {
        hasIssueOnObj = true;
        issues.push({
          id: `entity-missing:${obj.id}`,
          objectId: obj.id,
          objectTitle: title,
          role,
          severity: "error",
          category: "broken_entity",
          targetTab: "data",
          summary: "关联的目标设备或别名为空，无法拉取实时数据",
          suggestion: "点击定位，在右侧「数据」页重新选择当前范围内的现场设备",
        });
      } else if (candidates.length > 0 && !candidateIdSet.has(resolvedMain.id)) {
        hasIssueOnObj = true;
        issues.push({
          id: `entity-out-of-scope:${obj.id}`,
          objectId: obj.id,
          objectTitle: title,
          role,
          severity: "error",
          category: "broken_entity",
          targetTab: "data",
          summary: `所绑实体「${resolvedMain.label || resolvedMain.name}」不在当前锁定的项目空间/分组范围内`,
          suggestion: "请重新绑定当前项目空间范围内的现场设备",
        });
      }
    }

    // 校验 2b：交互动作完整性（跳转目标、受控启停点位）
    for (const [trigKey, act] of [
      ["单击", sym.interactions?.onClick],
      ["双击", sym.interactions?.onDoubleClick],
    ] as const) {
      if (!act || act.type === "NONE") continue;
      if (act.type === "NAVIGATE_SCREEN") {
        if (!act.targetScreenId) {
          hasIssueOnObj = true;
          issues.push({
            id: `jump-empty:${obj.id}:${trigKey}`,
            objectId: obj.id,
            objectTitle: title,
            role,
            severity: "error",
            category: "broken_jump",
            targetTab: "action",
            summary: `${trigKey}跳转动作未选择目标大屏`,
            suggestion: "点击定位并切到「动作」页选择要跳转的目标二维/三维大屏",
          });
        } else if (jumpScreenIds && jumpScreenIds.size > 0 && !jumpScreenIds.has(act.targetScreenId)) {
          hasIssueOnObj = true;
          issues.push({
            id: `jump-missing:${obj.id}:${trigKey}`,
            objectId: obj.id,
            objectTitle: title,
            role,
            severity: "error",
            category: "broken_jump",
            targetTab: "action",
            summary: `${trigKey}跳转的目标大屏「${act.targetScreenTitle || act.targetScreenId}」不存在或已删除`,
            suggestion: "请重新选择有效的大屏跳转目标",
          });
        }
      } else if (act.type === "EXECUTE_RPC" && !act.toggleKey && !act.rpcMethod) {
        hasIssueOnObj = true;
        issues.push({
          id: `ctl-rpc:${obj.id}:${trigKey}`,
          objectId: obj.id,
          objectTitle: title,
          role,
          severity: "error",
          category: "incomplete_control",
          targetTab: "action",
          summary: `${trigKey}远程控制未配置控制方法或状态点位`,
          suggestion: "点击定位到「动作」页补齐远程控制指令",
        });
      } else if (act.type === "WRITE_ATTRIBUTE" && !act.attributeKey) {
        hasIssueOnObj = true;
        issues.push({
          id: `ctl-attr:${obj.id}:${trigKey}`,
          objectId: obj.id,
          objectTitle: title,
          role,
          severity: "error",
          category: "incomplete_control",
          targetTab: "action",
          summary: `${trigKey}属性写入未指定目标参数名`,
          suggestion: "点击定位到「动作」页填写目标设定参数",
        });
      }
    }

    // 校验 2c：实时遥测上报连通性（区分「整机待接网关」与「单指标无上报」）
    if (!hasIssueOnObj && hasLiveConnection && resolvedMain?.id) {
      const mainBucket = liveValues[resolvedMain.id] ?? {};
      const realTelemetryKeys = Object.keys(mainBucket).filter(
        (k) =>
          k !== "active_alarm_count" &&
          k !== "latest_alarm_severity" &&
          k !== "latest_alarm_title",
      );
      if (realTelemetryKeys.length === 0 && (sym.dataKeys?.length ?? 0) > 0) {
        hasIssueOnObj = true;
        issues.push({
          id: `dev-offline:${obj.id}`,
          objectId: obj.id,
          objectTitle: title,
          role,
          severity: "warning",
          category: "device_unconnected",
          targetTab: "data",
          summary: `关联设备「${resolvedMain.label || resolvedMain.name}」当前无遥测上报（待接网关或离线）`,
          suggestion: "请检查现场网关采集通道，恢复上报后画面会自动刷新",
        });
      } else {
        for (const dk of sym.dataKeys ?? []) {
          if (!dk.name || dk.type === "alarm") continue;
          const slotEnt = dk.entityAliasId
            ? resolveTbTargetEntity(
                { type: "entity", entityAliasId: dk.entityAliasId },
                entityAliases,
                [...candidates],
              )
            : resolvedMain;
          if (!slotEnt?.id) continue;
          const slotBucket = liveValues[slotEnt.id] ?? {};
          const slotHasAny = Object.keys(slotBucket).some(
            (k) =>
              k !== "active_alarm_count" &&
              k !== "latest_alarm_severity" &&
              k !== "latest_alarm_title",
          );
          if (slotHasAny && slotBucket[dk.name] === undefined) {
            hasIssueOnObj = true;
            issues.push({
              id: `key-missing:${obj.id}:${dk.name}`,
              objectId: obj.id,
              objectTitle: title,
              role,
              severity: "warning",
              category: "key_no_telemetry",
              targetTab: "data",
              summary: `设备在线，但指标「${dk.label || dk.name}」暂无上报值`,
              suggestion: "点击定位，在指标下拉中选择带「实时」徽标的已上报点位",
            });
          }
        }
      }
    }

    if (!hasIssueOnObj) {
      passedCount += 1;
    }
  }

  const errorCount = issues.filter((i) => i.severity === "error").length;
  const unboundCount = issues.filter((i) => i.category === "unbound_primary").length;
  const warningCount = issues.filter(
    (i) => i.severity === "warning" && i.category !== "unbound_primary",
  ).length;

  const totalChecked = Math.max(1, passedCount + errorCount + warningCount + unboundCount);
  const rawScore = Math.round(
    100 -
      (errorCount * 18 + warningCount * 8 + unboundCount * 5 + orphanObjectIds.length * 2) *
        Math.min(1, 12 / totalChecked),
  );
  const score = Math.max(0, Math.min(100, rawScore));

  return {
    score,
    passedCount,
    errorCount,
    warningCount,
    unboundCount,
    orphanObjectIds,
    issues,
  };
}

/* ============================================================================
 * 二次改图重导 2d-ngx JSON 的绑定无损 Diff 迁移引擎
 * - 同 ID 图元：100% 原样保留旧绑定
 * - 重画导致 ID 变化的图元：按「角色一致 + 名称/原文相似度 + 编号 + 画布中心距离」贪心 1 对 1 迁移
 * - 彻底删除的图元：自动清理孤儿绑定并计数（可通过 Cmd+Z 一键撤回）
 * ========================================================================== */

export interface ReimportMigratedItem {
  fromId: string;
  toId: string;
  title: string;
  score: number;
}

export interface ReimportDiffResult {
  aliases: Record<string, TbEntityAlias>;
  symbols: Record<string, TbScadaSymbolBinding>;
  preservedCount: number;
  migratedCount: number;
  droppedCount: number;
  migratedItems: ReimportMigratedItem[];
  changed: boolean;
}

function areRolesMigrationCompatible(a: HmiBindableRole, b: HmiBindableRole): boolean {
  if (a === b) return true;
  const textLike = new Set<HmiBindableRole>(["numeric_text", "static_ui", "button_ui"]);
  return textLike.has(a) && textLike.has(b);
}

function objectCenterPoint(obj: SgueObject): { x: number; y: number } {
  if (obj.kind === "pipe" && obj.points.length > 0) {
    const mid = obj.points[Math.floor(obj.points.length / 2)]!;
    return { x: mid.x, y: mid.y };
  }
  return {
    x: obj.x + (obj.width || 0) / 2,
    y: obj.y + (obj.height || 0) / 2,
  };
}

export function reconcileBindingsOnReimport(params: {
  prevObjects: readonly SgueObject[];
  nextObjects: readonly SgueObject[];
  existingAliases: Record<string, TbEntityAlias>;
  existingSymbols: Record<string, TbScadaSymbolBinding>;
}): ReimportDiffResult {
  const { prevObjects, nextObjects, existingAliases, existingSymbols } = params;
  const oldEntries = Object.entries(existingSymbols);
  if (oldEntries.length === 0) {
    return {
      aliases: existingAliases,
      symbols: existingSymbols,
      preservedCount: 0,
      migratedCount: 0,
      droppedCount: 0,
      migratedItems: [],
      changed: false,
    };
  }

  const prevById = new Map(prevObjects.map((o) => [o.id, o]));
  const nextVisible = nextObjects.filter((o) => !o.hidden && o.kind !== "group");
  const nextById = new Map(nextVisible.map((o) => [o.id, o]));

  const nextSymbols: Record<string, TbScadaSymbolBinding> = {};
  const usedNextIds = new Set<string>();
  const vanishedEntries: Array<[string, TbScadaSymbolBinding]> = [];
  let preservedCount = 0;

  // 第一步：精确同 ID 无损保留
  for (const [oldId, sym] of oldEntries) {
    if (nextById.has(oldId)) {
      nextSymbols[oldId] = sym;
      usedNextIds.add(oldId);
      preservedCount += 1;
    } else {
      vanishedEntries.push([oldId, sym]);
    }
  }

  if (vanishedEntries.length === 0) {
    return {
      aliases: existingAliases,
      symbols: nextSymbols,
      preservedCount,
      migratedCount: 0,
      droppedCount: 0,
      migratedItems: [],
      changed: false,
    };
  }

  // 第二步：为 ID 消失的旧绑定计算与新图元的相似度矩阵，按最高分 1 对 1 贪心迁移
  interface ScoredPair {
    oldId: string;
    sym: TbScadaSymbolBinding;
    newObj: SgueObject;
    score: number;
  }
  const scoredPairs: ScoredPair[] = [];

  for (const [oldId, sym] of vanishedEntries) {
    const oldObj = prevById.get(oldId);
    const oldRole = oldObj ? classifyHmiObjectRole(oldObj) : null;
    const oldRawText = extractObjectRawText(oldObj);
    const oldName = oldObj?.name || sym.targetDevice?.label || "";
    const oldNormName = normalizeMatchText(oldName);
    const oldNormText = normalizeMatchText(oldRawText);
    const oldStem = stripEquipmentIndexStem(oldRawText || oldName);
    const oldIdx = extractEquipmentIndex(`${oldRawText} ${oldName}`);
    const oldCenter = oldObj ? objectCenterPoint(oldObj) : null;

    for (const cand of nextVisible) {
      if (usedNextIds.has(cand.id)) continue;
      const candRole = classifyHmiObjectRole(cand);
      if (candRole === "decorative") continue;
      if (oldRole && !areRolesMigrationCompatible(oldRole, candRole)) continue;

      const candRawText = extractObjectRawText(cand);
      const candName = cand.name || "";
      const candNormName = normalizeMatchText(candName);
      const candNormText = normalizeMatchText(candRawText);
      const candStem = stripEquipmentIndexStem(candRawText || candName);
      const candIdx = extractEquipmentIndex(`${candRawText} ${candName}`);

      // 若双方都有明确设备编号（如 1# vs 2#）且编号不同，绝不跨编号误迁移
      if (oldIdx !== null && candIdx !== null && oldIdx !== candIdx) {
        continue;
      }

      let score = 0;
      if (oldRole && oldRole === candRole) score += 10;

      if (oldNormText && candNormText && oldNormText === candNormText) {
        score += 60;
      } else if (oldNormName && candNormName && oldNormName === candNormName) {
        score += 55;
      } else if (
        oldStem.length >= 2 &&
        candStem.length >= 2 &&
        (oldStem === candStem || oldStem.includes(candStem) || candStem.includes(oldStem))
      ) {
        score += oldIdx !== null && oldIdx === candIdx ? 48 : 30;
      } else if (
        oldNormName.length >= 2 &&
        candNormName.length >= 2 &&
        (oldNormName.includes(candNormName) || candNormName.includes(oldNormName))
      ) {
        score += 36;
      }

      if (oldCenter) {
        const candCenter = objectCenterPoint(cand);
        const dist = Math.hypot(oldCenter.x - candCenter.x, oldCenter.y - candCenter.y);
        if (dist <= 60) score += 35;
        else if (dist <= 160) score += 20;
        else if (dist <= 320) score += 8;
      }

      if (score >= 50) {
        scoredPairs.push({ oldId, sym, newObj: cand, score });
      }
    }
  }

  scoredPairs.sort((a, b) => b.score - a.score);
  const migratedOldIds = new Set<string>();
  const migratedItems: ReimportMigratedItem[] = [];

  for (const pair of scoredPairs) {
    if (migratedOldIds.has(pair.oldId) || usedNextIds.has(pair.newObj.id)) continue;
    migratedOldIds.add(pair.oldId);
    usedNextIds.add(pair.newObj.id);
    nextSymbols[pair.newObj.id] = JSON.parse(JSON.stringify(pair.sym)) as TbScadaSymbolBinding;
    migratedItems.push({
      fromId: pair.oldId,
      toId: pair.newObj.id,
      title: extractObjectRawText(pair.newObj) || pair.newObj.name || pair.newObj.id,
      score: pair.score,
    });
  }

  const droppedCount = vanishedEntries.length - migratedItems.length;

  return {
    aliases: existingAliases,
    symbols: nextSymbols,
    preservedCount,
    migratedCount: migratedItems.length,
    droppedCount,
    migratedItems,
    changed: migratedItems.length > 0 || droppedCount > 0,
  };
}

export function formatReimportDiffNotice(diff: ReimportDiffResult): string {
  const parts: string[] = [];
  if (diff.preservedCount > 0) parts.push(`保留原绑定 ${diff.preservedCount} 项`);
  if (diff.migratedCount > 0) parts.push(`改图智能迁移 ${diff.migratedCount} 项`);
  if (diff.droppedCount > 0) parts.push(`清理失效绑定 ${diff.droppedCount} 项`);
  return parts.length > 0 ? `（${parts.join("，")}）` : "";
}

/* ==================== 空间邻近父设备自动认领（一键“蹭”旁边已绑设备） ==================== */

export interface NearbyBoundDeviceSuggestion {
  canvasDeviceId: string;
  canvasDeviceName: string;
  entityAliasId: string;
  entityId?: string;
  entityLabel: string;
  distancePx: number;
}

/**
 * 为未绑定的附属图元（温度/压力标签、故障角标、叠加动画等）扫描画布周围 `maxEdgeDistancePx`
 * 像素内最近的一台「已绑定工艺设备」，供右侧面板一键认领设备并自动预填推荐点位。
 */
export function findNearestBoundDeviceForObject(
  target: SgueObject,
  allObjects: readonly SgueObject[],
  symbolBindings: Record<string, TbScadaSymbolBinding>,
  entityAliases: Record<string, TbEntityAlias>,
  candidates: CandidatePlatformEntity[] = [],
  maxEdgeDistancePx = 160,
): NearbyBoundDeviceSuggestion | null {
  if (target.kind === "group" || target.kind === "pipe") return null;
  const targetRole = classifyHmiObjectRole(target);
  if (targetRole === "device" || targetRole === "decorative") return null;

  const tMinX = target.x;
  const tMinY = target.y;
  const tMaxX = target.x + Math.max(1, target.width);
  const tMaxY = target.y + Math.max(1, target.height);
  const tCx = (tMinX + tMaxX) / 2;
  const tCy = (tMinY + tMaxY) / 2;

  let best: (NearbyBoundDeviceSuggestion & { centerDist: number }) | null = null;

  for (const obj of allObjects) {
    if (obj.id === target.id || obj.kind === "group" || obj.kind === "pipe") continue;
    if (classifyHmiObjectRole(obj) !== "device") continue;
    const sym = symbolBindings[obj.id];
    const aliasId = sym?.targetDevice?.entityAliasId;
    if (!aliasId) continue;

    const dMinX = obj.x;
    const dMinY = obj.y;
    const dMaxX = obj.x + Math.max(1, obj.width);
    const dMaxY = obj.y + Math.max(1, obj.height);
    const dx = Math.max(0, tMinX - dMaxX, dMinX - tMaxX);
    const dy = Math.max(0, tMinY - dMaxY, dMinY - tMaxY);
    const edgeDist = Math.hypot(dx, dy);
    if (edgeDist > maxEdgeDistancePx) continue;

    const dCx = (dMinX + dMaxX) / 2;
    const dCy = (dMinY + dMaxY) / 2;
    const centerDist = Math.hypot(tCx - dCx, tCy - dCy);

    if (
      !best ||
      edgeDist < best.distancePx - 4 ||
      (Math.abs(edgeDist - best.distancePx) <= 4 && centerDist < best.centerDist)
    ) {
      const resolved = resolveTbTargetEntity(sym.targetDevice, entityAliases, candidates);
      const entityLabel = resolved?.label || sym.targetDevice.label || obj.name || "已绑设备";
      best = {
        canvasDeviceId: obj.id,
        canvasDeviceName: obj.name || entityLabel,
        entityAliasId: aliasId,
        ...(resolved?.id ? { entityId: resolved.id } : {}),
        entityLabel,
        distancePx: Math.round(edgeDist),
        centerDist,
      };
    }
  }

  if (!best) return null;
  const { centerDist: _ignored, ...result } = best;
  return result;
}

/* ==================== 多图元框选组合快绑（一锅端）与 Tab 待绑导航 ==================== */

export interface QuickBindTargetEntity {
  id: string;
  label: string;
  entityType?: "DEVICE" | "ASSET";
  existingAliasId?: string;
}

export interface GroupQuickBindResult {
  aliases: Record<string, TbEntityAlias>;
  symbols: Record<string, TbScadaSymbolBinding>;
  boundCount: number;
  summary: string;
}

const ALARM_BADGE_NAME_RE = /故障|告警|报警|异常/;

/**
 * 组合快绑 / 拖拽直绑核心纯函数：
 * 将一个或多个选中的画布图元（主机、风机动画、温度/压力卡、故障角标、管线等）一次性按各自角色
 * 智能绑定到同一台现场设备（或资产分组），支持原子提交与一键 Cmd+Z 撤销。
 */
export function applyGroupQuickBind(
  selectedObjects: readonly SgueObject[],
  target: QuickBindTargetEntity,
  existingAliases: Record<string, TbEntityAlias>,
  existingSymbols: Record<string, TbScadaSymbolBinding>,
): GroupQuickBindResult {
  const nextAliases: Record<string, TbEntityAlias> = { ...existingAliases };
  const nextSymbols: Record<string, TbScadaSymbolBinding> = { ...existingSymbols };

  const entType = target.entityType === "ASSET" ? "ASSET" : "DEVICE";
  let aliasId = target.existingAliasId;
  if (!aliasId || !nextAliases[aliasId]) {
    const existingHit = Object.values(nextAliases).find(
      (a) =>
        a.filter.type === "singleEntity" &&
        a.filter.singleEntity?.id === target.id &&
        a.filter.singleEntity?.entityType === entType,
    );
    if (existingHit) {
      aliasId = existingHit.id;
    } else {
      aliasId =
        entType === "ASSET"
          ? `direct_asset_${target.id.slice(0, 8)}`
          : `alias_${target.id.slice(0, 8)}`;
      nextAliases[aliasId] = {
        id: aliasId,
        alias: target.label,
        filter: {
          type: "singleEntity",
          resolveMultiple: false,
          singleEntity: { entityType: entType, id: target.id },
        },
      };
    }
  }

  let deviceCnt = 0;
  let cardCnt = 0;
  let alarmCnt = 0;
  let pipeCnt = 0;
  let animCnt = 0;

  for (const obj of selectedObjects) {
    if (obj.kind === "group") continue;
    const role = classifyHmiObjectRole(obj);
    if (role === "decorative") continue;
    const prev = nextSymbols[obj.id];
    const rawText = extractObjectRawText(obj);
    const isAlarmBadge =
      role !== "device" &&
      role !== "pipe" &&
      ALARM_BADGE_NAME_RE.test(`${obj.name || ""} ${rawText || ""}`);

    if (role === "device") {
      deviceCnt += 1;
      nextSymbols[obj.id] = {
        ...prev,
        targetDevice: { type: "entity", entityAliasId: aliasId, label: target.label },
        dataKeys: prev?.dataKeys ?? [],
        behavior: {
          ...prev?.behavior,
          runningState: prev?.behavior?.runningState ?? {
            action: "GET_TIME_SERIES",
            getTimeSeries: { key: "running" },
          },
          warningState: prev?.behavior?.warningState ?? {
            action: "GET_TIME_SERIES",
            getTimeSeries: { key: "alarm_active" },
            operator: "gte",
            compareValue: 1,
          },
        },
        interactions: prev?.interactions ?? { onClick: { type: "OPEN_DEVICE_DRAWER" } },
      };
      continue;
    }

    if (role === "pipe") {
      pipeCnt += 1;
      nextSymbols[obj.id] = {
        ...prev,
        targetDevice: { type: "entity", entityAliasId: aliasId, label: target.label },
        dataKeys: (prev?.dataKeys ?? []).map((dk) => ({ ...dk, entityAliasId: aliasId })),
        behavior: {
          ...prev?.behavior,
          runningState: prev?.behavior?.runningState ?? {
            action: "GET_TIME_SERIES",
            getTimeSeries: { key: "running" },
          },
        },
        styleConfig: {
          ...prev?.styleConfig,
          displayMode: "pipe_flow",
          stopFlowWhenIdle: prev?.styleConfig?.stopFlowWhenIdle ?? true,
        },
      };
      continue;
    }

    if (role === "flow_anim") {
      animCnt += 1;
      nextSymbols[obj.id] = {
        ...prev,
        targetDevice: { type: "entity", entityAliasId: aliasId, label: target.label },
        dataKeys: prev?.dataKeys ?? [],
        behavior: {
          ...prev?.behavior,
          runningState: prev?.behavior?.runningState ?? {
            action: "GET_TIME_SERIES",
            getTimeSeries: { key: "running" },
          },
        },
        styleConfig: {
          ...prev?.styleConfig,
          displayMode: "status_only",
        },
      };
      continue;
    }

    if (isAlarmBadge) {
      alarmCnt += 1;
      nextSymbols[obj.id] = {
        ...prev,
        targetDevice: { type: "entity", entityAliasId: aliasId, label: target.label },
        dataKeys: [
          {
            name: "active_alarm_count",
            type: "alarm",
            label: "故障告警",
            entityAliasId: aliasId,
            decimals: 0,
            thresholds: [{ operator: "gte", value: 1, color: "#ef4444", blink: true }],
          },
        ],
        styleConfig: {
          ...prev?.styleConfig,
          displayMode: "hud_card",
          badgePosition: "hidden",
          visibilityRule: {
            mode: "show_when",
            key: "active_alarm_count",
            sourceType: "alarm",
            operator: "gte",
            value: 1,
          },
        },
        interactions: prev?.interactions ?? { onClick: { type: "OPEN_DEVICE_DRAWER" } },
      };
      continue;
    }

    // 数值卡片 / 液位动画 / 普通标签 / 按钮
    cardCnt += 1;
    const slots = extractNumericSlotsFromText(rawText, obj.name || "");
    const nextDataKeys: TbDataKey[] =
      role === "level_anim"
        ? [
            {
              name: prev?.dataKeys?.[0]?.name || "liquid_level_pct",
              type: "timeseries",
              label: prev?.dataKeys?.[0]?.label || "液位",
              entityAliasId: aliasId,
              units: "%",
              decimals: 0,
            },
          ]
        : slots.length > 0
          ? slots.map((s, idx) => ({
              ...(prev?.dataKeys?.[idx] ?? {}),
              name: prev?.dataKeys?.[idx]?.name || s.suggestedKey,
              type: prev?.dataKeys?.[idx]?.type ?? "timeseries",
              label: prev?.dataKeys?.[idx]?.label || s.prefixLabel,
              entityAliasId: aliasId,
              units: prev?.dataKeys?.[idx]?.units ?? s.unit,
              decimals: prev?.dataKeys?.[idx]?.decimals ?? s.decimals,
            }))
          : (prev?.dataKeys ?? []).map((dk) => ({ ...dk, entityAliasId: aliasId }));

    nextSymbols[obj.id] = {
      ...prev,
      targetDevice: { type: "entity", entityAliasId: aliasId, label: target.label },
      dataKeys: nextDataKeys,
      styleConfig: {
        ...prev?.styleConfig,
        displayMode: rawText ? "replace_text" : prev?.styleConfig?.displayMode || "hud_card",
      },
      interactions: prev?.interactions ?? { onClick: { type: "OPEN_DEVICE_DRAWER" } },
    };
  }

  const boundCount = deviceCnt + cardCnt + alarmCnt + pipeCnt + animCnt;
  const parts: string[] = [];
  if (deviceCnt > 0) parts.push(`${deviceCnt} 台设备`);
  if (cardCnt > 0) parts.push(`${cardCnt} 张数据卡`);
  if (alarmCnt > 0) parts.push(`${alarmCnt} 个故障角标`);
  if (animCnt > 0) parts.push(`${animCnt} 个动效`);
  if (pipeCnt > 0) parts.push(`${pipeCnt} 条管线`);

  return {
    aliases: nextAliases,
    symbols: nextSymbols,
    boundCount,
    summary: parts.length > 0 ? `已一键绑定至「${target.label}」（${parts.join("、")}）` : "",
  };
}

/**
 * 统一判定某个图元是否处于「待绑定」队列（全界面唯一真相源：元素树、顶栏、右侧面板、Tab 流水线共用）。
 */
export function isUnboundPendingObject(
  obj: SgueObject,
  symbolBindings: Record<string, TbScadaSymbolBinding>,
): boolean {
  if (obj.hidden || obj.kind === "group") return false;
  if (!isPrimaryBindableTarget(obj)) return false;
  const sym = symbolBindings[obj.id];
  if (sym?.styleConfig?.ignoreUnbound) return false;
  return !sym?.targetDevice?.entityAliasId;
}

/**
 * 按画布「从上到下、从左到右」自然阅读顺序查找下一个未绑定的核心可绑图元 ID，供 `Tab` 键批改流水线调用。
 */
export function findNextUnboundObjectId(
  objects: readonly SgueObject[],
  symbolBindings: Record<string, TbScadaSymbolBinding>,
  currentObjectId?: string | null,
): string | null {
  const pending = objects
    .filter((obj) => isUnboundPendingObject(obj, symbolBindings))
    .sort((a, b) => {
      const ay = Math.round(a.y / 60);
      const by = Math.round(b.y / 60);
      if (ay !== by) return ay - by;
      return a.x - b.x;
    });

  if (pending.length === 0) return null;
  if (!currentObjectId) return pending[0]!.id;
  const idx = pending.findIndex((o) => o.id === currentObjectId);
  if (idx < 0) return pending[0]!.id;
  return pending[(idx + 1) % pending.length]!.id;
}
