import type {
  TbDataKey,
  TbEntityAlias,
  TbScadaSymbolBinding,
} from "@idt/data-adapter";
import type {
  SgueAnimationObject,
  SgueObject,
  SguePipeObject,
} from "@idt/hmi-core/model";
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

const LEVEL_ANIM_RE = /液位|填充|排空|储罐|液面/;
const BUTTON_NAME_RE = /按钮|开关|启停|复位|跳转|返回|切至|孪生|警报|报警灯/;

/**
 * 识别单个 2D 图元在「轻量数据绑定」模式下的角色：
 * - decorative：画布底图、锁定的分区大边框（默认点击穿透，避免误触抢焦点）
 * - device：工艺设备图元（泵、冷机、热泵、电表、控制柜、阀门等）
 * - numeric_text：带示例数值的文本/卡片（如「回水总管温度 12.1 ℃」「1#出水 7.1℃」）
 * - level_anim：液位类动画（0~100% 液位高度可绑遥测）
 * - flow_anim：风扇/气泡/水流类叠加动画（默认可自动跟随底部设备启停）
 * - button_ui：按钮/开关类交互组件
 * - pipe：工艺管线（已吸附或端点贴合设备时自动跟随设备启停水流）
 * - static_ui：纯静态标题/横幅（可手动点选配跳转，但不标待绑黄点）
 */
export function classifyHmiObjectRole(object: SgueObject): HmiBindableRole {
  if (object.kind === "group") return "decorative";
  if (object.id.startsWith("canvas-background")) return "decorative";

  if (object.kind === "pipe") return "pipe";

  if (object.kind === "animation") {
    const animKind = `${object.type || ""} ${object.name || ""}`;
    return LEVEL_ANIM_RE.test(animKind) ? "level_anim" : "flow_anim";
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
  if (h.includes("电量") || unit === "千瓦时") return "energy_total";
  if (h.includes("功率") || unit === "千瓦") return "system_power_kw";
  if (h.includes("频率") || unit === "赫兹" || h.includes("离心泵") || h.includes("泵")) {
    return "pump_freq";
  }
  if (h.includes("开度") || (unit === "%" && h.includes("阀"))) return "valve_opening";
  if (h.includes("温差") || h.includes("δt") || h.includes("Δt")) return "water_delta_t_c";
  if (h.includes("压降") || h.includes("压差") || h.includes("δp") || unit === "千帕") {
    return "water_pressure_drop_kpa";
  }
  if (h.includes("压力") || unit === "兆帕" || unit === "巴") return "supply_pressure";
  if (h.includes("室外") || h.includes("环境") || h.includes("气象")) return "ambient_temp_c";
  if (h.includes("回水") || h.includes("进水")) return "inlet_water_temp_c";
  if (h.includes("从站")) return "online_slaves";
  return "outlet_water_temp_c";
}

const NUMBER_TOKEN_RE =
  /(-?\d+(?:\.\d+)?)(\s*)(℃|°C|kW|千瓦|kWh|千瓦时|MWh|Hz|赫兹|kPa|千帕|MPa|兆帕|bar|巴|m³\/h|方\/时|%|V|伏|A|安|台|条)?/gi;

/**
 * 从 2D 文本或卡片文字中精准提取「动态数值 + 单位」槽位：
 * 自动跳过设备编号（1#、2号）、管线代号（L-111、DN250）、型号（30RBRQ）与 2D/3D 字样。
 */
export function extractNumericSlotsFromText(
  rawText: string,
  fallbackName = "",
): ExtractedTextSlot[] {
  if (!rawText || !rawText.trim()) return [];
  const slots: ExtractedTextSlot[] = [];
  let prevEnd = 0;

  NUMBER_TOKEN_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = NUMBER_TOKEN_RE.exec(rawText)) !== null) {
    const full = match[0];
    const numStr = match[1] ?? "";
    const rawUnit = (match[3] ?? "").trim();
    const start = match.index;
    const end = start + full.length;

    const charBefore = start > 0 ? rawText[start - 1]! : "";
    const twoBefore = start >= 2 ? rawText.slice(start - 2, start) : charBefore;
    const charAfterNum = rawText[start + numStr.length] ?? "";
    const charAfterFull = rawText[end] ?? "";

    // 排除 1#、2号、10寸 等编号/尺寸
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
    if (/[A-Za-z_]/.test(charBefore) || /[A-Za-z-]-\d*$/.test(twoBefore + numStr[0])) {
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

    const parsedNum = Number(numStr);
    if (!Number.isFinite(parsedNum)) continue;

    const dotIdx = numStr.indexOf(".");
    const decimals = dotIdx >= 0 ? Math.min(3, numStr.length - dotIdx - 1) : 0;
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
      valueText: numStr,
      sampleNum: parsedNum,
      rawUnit,
      unit,
      decimals: dotIdx >= 0 ? decimals : unit === "兆帕" || unit === "巴" ? 2 : unit === "台" || unit === "条" || unit === "%" ? 0 : 1,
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
  const m1 = raw.match(/(\d+)\s*[#＃号]/);
  if (m1?.[1]) return Number(m1[1]);
  const m2 = raw.match(/[#＃](\d+)/);
  if (m2?.[1]) return Number(m2[1]);
  return null;
}

function classifyEquipmentCategory(raw: string, devType = ""): string {
  const s = `${raw} ${devType}`.toLowerCase();
  if (/热泵|模块机|冷水|冷机|chiller|heat_pump|30rb/.test(s)) return "chiller_hp";
  if (/泵|离心泵|循环泵|pump|inv/.test(s)) return "pump";
  if (/电表|进线|电能|meter/.test(s)) return "meter";
  if (/气象|环境|温湿度|env|weather/.test(s)) return "weather";
  if (/plc|群控|控制柜|网关|gateway/.test(s)) return "plc_gw";
  if (/阀|valve/.test(s)) return "valve";
  if (/塔|tower/.test(s)) return "tower";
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

    // 3. 编号 + 设备大类唯一匹配（如「模块机 1#」↔「1# 风冷热泵机组」）
    const idx = extractEquipmentIndex(rawName);
    const cat = classifyEquipmentCategory(rawName);
    if (cat !== "other" && idx !== null) {
      const byIdxAndCat = devices.filter(
        (d) =>
          classifyEquipmentCategory(`${d.label || ""} ${d.name || ""}`, d.type) === cat &&
          extractEquipmentIndex(`${d.label || ""} ${d.name || ""}`) === idx,
      );
      if (byIdxAndCat.length === 1) return byIdxAndCat[0]!;
    }
    if (cat !== "other" && idx === null) {
      const byCatOnly = devices.filter(
        (d) => classifyEquipmentCategory(`${d.label || ""} ${d.name || ""}`, d.type) === cat,
      );
      if (byCatOnly.length === 1) return byCatOnly[0]!;
    }
    return null;
  };

  const matchedCanvasDevToPlatform = new Map<string, { dev: TbSiteDevice; aliasId: string; label: string }>();

  // 第一轮：配对画布上的工艺设备图元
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
