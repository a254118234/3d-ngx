"use client";

import { useEffect, useMemo, useState } from "react";
import {
  matchConcreteEntityForAlias,
  resolveTbTargetEntity,
  type CandidatePlatformEntity,
  type TbDataKey,
  type TbDataKeyType,
  type TbElementDisplayMode,
  type TbElementInteraction,
  type TbEntityAlias,
  type TbScadaSymbolBinding,
  type TbValueThresholdRule,
  type TbVisibilityRule,
} from "@idt/data-adapter";
import type { SgueObject } from "@idt/hmi-core/model";
import { uiCanvasRenderHref } from "@idt/hmi-core/ui-render";
import { ngxConfirm } from "./ngxConfirm";
import {
  EgAlarm,
  EgCheck as Check,
  EgChevronDown as ChevronDown,
  EgLiveSignal as Radio,
  EgPlay as Play,
  EgPlus as Plus,
  EgSparkles as Sparkles,
  EgTrash as Trash2,
  EgUnlink as Unlink,
  EnergyGlyph,
  resolveEquipmentGlyphName,
} from "@/components/EnergyGlyph";
import { NGX_INPUT_CLS } from "@/components/ngx-inspector-ui";
import type { AuthHeadersConfig } from "@/core/vfsClient";
import { useStudioBusStore } from "@/stores/useStudioBusStore";
import {
  ALARM_SEVERITY_CN,
  extractChildScopeGroups,
  fetchEntitiesLatestSnapshot,
  fetchEntityAvailableDataKeys,
  fetchMetricsDictionaryEntries,
  fetchPlatformSites,
  fetchScopedPlatformAlarms,
  fetchScopedPlatformAssets,
  fetchScopedPlatformDevices,
  filterDevicesByGroup,
  listJumpableScreens,
  normalizeUnitCn,
  resolveScopeDimensionLabelCn,
  translateDeviceTypeCn,
  translateTelemetryKeyCn,
  type JumpableScreenOption,
  type TbPlatformAlarm,
  type TbScopedAsset,
  type TbSiteAsset,
  type TbSiteDevice,
} from "../api/platform";
import { useHmiBindingStore } from "../stores/binding.store";
import { dispatchHmiElementInteraction } from "./HmiRuntimeActionHost";
import {
  derivePipeDynamicPalette,
  evaluateThresholdRules,
  evaluateVisibilityRule,
  sortThresholdRulesForEval,
} from "./useHmiLiveTelemetry";
import {
  applyBindingFormatPainter,
  applyGroupQuickBind,
  autoMatchProjectBindings,
  classifyHmiObjectRole,
  extractNumericSlotsFromText,
  findConnectedDeviceIdsForPipe,
  findNearestBoundDeviceForObject,
  findNextUnboundObjectId,
  findPeerObjectsForFormatPainter,
  findUnderlyingDeviceIdForAnimation,
  isPrimaryBindableTarget,
  isUnboundPendingObject,
  replaceNumericSlotsInTemplate,
} from "./lightweightBindingHelper";
import {
  NGX_CARD_CLS,
  NGX_LABEL_CLS,
  NgxSelect,
  type NgxSelectOption,
} from "./NgxSelect";
import { useStudio } from "./StudioContext";

interface BackendVarOption {
  key: string;
  cnName: string;
  shortLabel: string;
  defaultUnit: string;
  defaultDecimals: number;
  sourceType: TbDataKeyType;
  origin: "reported" | "dictionary";
  sample: number;
}

const FALLBACK_BACKEND_VARS: readonly BackendVarOption[] = [
  { key: "outlet_water_temp_c", cnName: "出水温度", shortLabel: "出水", defaultUnit: "℃", defaultDecimals: 1, sourceType: "timeseries", origin: "dictionary", sample: 7.2 },
  { key: "inlet_water_temp_c", cnName: "回水温度", shortLabel: "回水", defaultUnit: "℃", defaultDecimals: 1, sourceType: "timeseries", origin: "dictionary", sample: 12.1 },
  { key: "water_out_temp", cnName: "机组出水温度", shortLabel: "出水", defaultUnit: "℃", defaultDecimals: 1, sourceType: "timeseries", origin: "dictionary", sample: 7.2 },
  { key: "water_in_temp", cnName: "机组进水温度", shortLabel: "进水", defaultUnit: "℃", defaultDecimals: 1, sourceType: "timeseries", origin: "dictionary", sample: 12.1 },
  { key: "system_power_kw", cnName: "运行功率", shortLabel: "功率", defaultUnit: "千瓦", defaultDecimals: 1, sourceType: "timeseries", origin: "dictionary", sample: 48.6 },
  { key: "active_power_kw", cnName: "总有功功率", shortLabel: "总功率", defaultUnit: "千瓦", defaultDecimals: 1, sourceType: "timeseries", origin: "dictionary", sample: 312.5 },
  { key: "energy_total", cnName: "累计用电量", shortLabel: "累计电量", defaultUnit: "千瓦时", defaultDecimals: 0, sourceType: "timeseries", origin: "dictionary", sample: 18420 },
  { key: "pump_freq", cnName: "水泵频率", shortLabel: "频率", defaultUnit: "赫兹", defaultDecimals: 1, sourceType: "timeseries", origin: "dictionary", sample: 45.0 },
  { key: "cop", cnName: "综合能效比", shortLabel: "能效", defaultUnit: "", defaultDecimals: 2, sourceType: "timeseries", origin: "dictionary", sample: 4.82 },
  { key: "valve_opening", cnName: "阀门开度", shortLabel: "开度", defaultUnit: "%", defaultDecimals: 0, sourceType: "timeseries", origin: "dictionary", sample: 80 },
  { key: "liquid_level_pct", cnName: "水箱液位百分比", shortLabel: "液位", defaultUnit: "%", defaultDecimals: 0, sourceType: "timeseries", origin: "dictionary", sample: 68 },
  { key: "water_delta_t_c", cnName: "供回水温差", shortLabel: "温差", defaultUnit: "℃", defaultDecimals: 1, sourceType: "timeseries", origin: "dictionary", sample: 4.9 },
  { key: "water_pressure_drop_kpa", cnName: "水侧压降", shortLabel: "压降", defaultUnit: "千帕", defaultDecimals: 1, sourceType: "timeseries", origin: "dictionary", sample: 48.5 },
  { key: "supply_pressure", cnName: "管网压力", shortLabel: "压力", defaultUnit: "兆帕", defaultDecimals: 2, sourceType: "timeseries", origin: "dictionary", sample: 0.42 },
  { key: "ambient_temp_c", cnName: "室外环境温度", shortLabel: "室外温度", defaultUnit: "℃", defaultDecimals: 1, sourceType: "timeseries", origin: "dictionary", sample: 24.5 },
  { key: "sys_mode", cnName: "系统冷热模式", shortLabel: "工况", defaultUnit: "", defaultDecimals: 0, sourceType: "timeseries", origin: "dictionary", sample: 0 },
  { key: "sys_run_state", cnName: "设备运行状态", shortLabel: "状态", defaultUnit: "", defaultDecimals: 0, sourceType: "timeseries", origin: "dictionary", sample: 1 },
  { key: "online_slaves", cnName: "在线从站数", shortLabel: "从站", defaultUnit: "台", defaultDecimals: 0, sourceType: "timeseries", origin: "dictionary", sample: 9 },
  { key: "active_alarm_count", cnName: "活跃告警数", shortLabel: "活跃告警", defaultUnit: "条", defaultDecimals: 0, sourceType: "alarm", origin: "dictionary", sample: 0 },
];

const UNIT_SELECT_OPTIONS: readonly NgxSelectOption[] = [
  { value: "", label: "无单位" },
  { value: "℃", label: "℃" },
  { value: "千瓦", label: "千瓦 (kW)" },
  { value: "千瓦时", label: "千瓦时 (kWh)" },
  { value: "MWh", label: "兆瓦时 (MWh)" },
  { value: "赫兹", label: "赫兹 (Hz)" },
  { value: "%", label: "%" },
  { value: "%RH", label: "%RH" },
  { value: "千帕", label: "千帕 (kPa)" },
  { value: "兆帕", label: "兆帕 (MPa)" },
  { value: "Pa", label: "帕 (Pa)" },
  { value: "巴", label: "巴 (bar)" },
  { value: "方/时", label: "方/时 (m³/h)" },
  { value: "Nm³/h", label: "标方/时 (Nm³/h)" },
  { value: "t/h", label: "吨/时 (t/h)" },
  { value: "L/min", label: "升/分 (L/min)" },
  { value: "m³", label: "立方米 (m³)" },
  { value: "t", label: "吨 (t)" },
  { value: "伏", label: "伏 (V)" },
  { value: "安", label: "安 (A)" },
  { value: "kVA", label: "千伏安 (kVA)" },
  { value: "kVar", label: "千乏 (kVar)" },
  { value: "rpm", label: "转速 (rpm)" },
  { value: "pH", label: "酸碱度 (pH)" },
  { value: "mg/L", label: "毫克/升 (mg/L)" },
  { value: "ppm", label: "浓度 (ppm)" },
  { value: "μS/cm", label: "电导率 (μS/cm)" },
  { value: "W/m²", label: "辐照度 (W/m²)" },
  { value: "RT", label: "冷吨 (RT)" },
  { value: "GJ", label: "吉焦 (GJ)" },
  { value: "元", label: "元" },
  { value: "tCO₂", label: "碳排 (tCO₂)" },
  { value: "台", label: "台" },
  { value: "条", label: "条" },
];

function buildUnitOptionsWithCurrent(currentUnit?: string): NgxSelectOption[] {
  const norm = normalizeUnitCn(currentUnit);
  if (!norm || UNIT_SELECT_OPTIONS.some((o) => o.value === norm)) {
    return [...UNIT_SELECT_OPTIONS];
  }
  return [{ value: norm, label: norm, badge: "当前" }, ...UNIT_SELECT_OPTIONS];
}

const DECIMALS_PILLS: ReadonlyArray<{ value: number; label: string }> = [
  { value: 0, label: "整数" },
  { value: 1, label: "1位小数" },
  { value: 2, label: "2位小数" },
  { value: 3, label: "3位小数" },
];

const DISPLAY_STYLE_PILLS: ReadonlyArray<{ value: TbElementDisplayMode; label: string }> = [
  { value: "hud_card", label: "监控卡片" },
  { value: "value_badge", label: "悬浮角标" },
  { value: "replace_text", label: "原地替换" },
];

const THRESHOLD_COLOR_SWATCHES: ReadonlyArray<{ hex: string; label: string }> = [
  { hex: "#ef4444", label: "红" },
  { hex: "#f59e0b", label: "橙" },
  { hex: "#eab308", label: "黄" },
  { hex: "#10b981", label: "绿" },
];

const THRESHOLD_OP_LIST: ReadonlyArray<{
  op: TbValueThresholdRule["operator"];
  symbol: string;
}> = [
  { op: "gte", symbol: "≥" },
  { op: "gt", symbol: ">" },
  { op: "lte", symbol: "≤" },
  { op: "lt", symbol: "<" },
  { op: "eq", symbol: "=" },
];

export function buildSmartThresholdPresets(
  unit: string,
  baseSample?: number,
): { upper: TbValueThresholdRule[]; lower: TbValueThresholdRule[] } {
  const u = normalizeUnitCn(unit);
  if (u === "℃" || unit === "°C") {
    const base = Number.isFinite(baseSample) ? Number(baseSample) : 12;
    return {
      upper: [
        { operator: "gte", value: Number((base + 4).toFixed(1)), color: "#ef4444", blink: true },
        { operator: "gte", value: Number((base + 2).toFixed(1)), color: "#f59e0b", blink: false },
      ],
      lower: [
        { operator: "lte", value: 3.5, color: "#ef4444", blink: true },
        { operator: "lte", value: 5.0, color: "#f59e0b", blink: false },
      ],
    };
  }
  if (u.includes("兆帕") || unit === "MPa") {
    return {
      upper: [
        { operator: "gte", value: 0.55, color: "#ef4444", blink: true },
        { operator: "gte", value: 0.48, color: "#f59e0b", blink: false },
      ],
      lower: [
        { operator: "lte", value: 0.15, color: "#ef4444", blink: true },
        { operator: "lte", value: 0.22, color: "#f59e0b", blink: false },
      ],
    };
  }
  if (u.includes("千帕") || unit === "kPa") {
    return {
      upper: [
        { operator: "gte", value: 85, color: "#ef4444", blink: true },
        { operator: "gte", value: 75, color: "#f59e0b", blink: false },
      ],
      lower: [{ operator: "lte", value: 20, color: "#ef4444", blink: true }],
    };
  }
  if (u === "%") {
    return {
      upper: [
        { operator: "gte", value: 92, color: "#ef4444", blink: true },
        { operator: "gte", value: 82, color: "#f59e0b", blink: false },
      ],
      lower: [
        { operator: "lte", value: 18, color: "#ef4444", blink: true },
        { operator: "lte", value: 28, color: "#f59e0b", blink: false },
      ],
    };
  }
  const base = Number.isFinite(baseSample) && Number(baseSample) > 0 ? Number(baseSample) : 50;
  return {
    upper: [
      { operator: "gte", value: Math.round(base * 1.25 * 10) / 10, color: "#ef4444", blink: true },
      { operator: "gte", value: Math.round(base * 1.12 * 10) / 10, color: "#f59e0b", blink: false },
    ],
    lower: [{ operator: "lte", value: Math.round(base * 0.4 * 10) / 10, color: "#ef4444", blink: true }],
  };
}

type SimpleActionKind = "drawer" | "jump" | "switch" | "setpoint" | "none";

const ACTION_CARDS: ReadonlyArray<{
  kind: "drawer" | "jump" | "switch";
  title: string;
  desc: string;
  glyph: string;
}> = [
  { kind: "drawer", title: "查看该设备详情", desc: "点击弹出实时参数、趋势与告警抽屉", glyph: "scada" },
  { kind: "jump", title: "跳转到其他画面", desc: "切换至同项目空间三维实景或二维组态", glyph: "network-topology" },
  { kind: "switch", title: "远程开关机 / 调参", desc: "远程启停、复位故障或设定温度/频率", glyph: "power" },
];

const SWITCH_SUB_MODES: ReadonlyArray<{
  id: string;
  label: string;
  method: string;
  paramMode: "fixed" | "toggle";
  paramsJson?: string;
}> = [
  { id: "toggle", label: "切换启停", method: "setSystemPower", paramMode: "toggle" },
  { id: "start", label: "远程开机", method: "start", paramMode: "fixed", paramsJson: '{"run": 1}' },
  { id: "stop", label: "远程停机", method: "stop", paramMode: "fixed", paramsJson: '{"run": 0}' },
  { id: "reset", label: "故障复位", method: "resetFault", paramMode: "fixed", paramsJson: '{"reset": 1}' },
];

const SETPOINT_PRESETS: ReadonlyArray<{
  id: string;
  label: string;
  promptLabel: string;
  promptUnit: string;
  promptMin: number;
  promptMax: number;
}> = [
  { id: "cool", label: "冷冻水温 (5~15℃)", promptLabel: "冷冻水出水目标温度", promptUnit: "℃", promptMin: 5, promptMax: 15 },
  { id: "heat", label: "采暖水温 (35~55℃)", promptLabel: "采暖热水供水目标温度", promptUnit: "℃", promptMin: 35, promptMax: 55 },
  { id: "freq", label: "水泵频率 (30~50赫兹)", promptLabel: "水泵目标运行频率", promptUnit: "赫兹", promptMin: 30, promptMax: 50 },
  { id: "valve", label: "阀门开度 (5~100%)", promptLabel: "电动阀门目标开度", promptUnit: "%", promptMin: 5, promptMax: 100 },
];


function classifySimpleAction(act?: TbElementInteraction): SimpleActionKind {
  if (!act || act.type === "NONE") return "none";
  if (act.type === "OPEN_DEVICE_DRAWER") return "drawer";
  if (act.type === "NAVIGATE_SCREEN" || act.type === "OPEN_URL") return "jump";
  if (act.type === "WRITE_ATTRIBUTE") return "setpoint";
  if (act.type === "EXECUTE_RPC") {
    return act.paramMode === "prompt_input" ? "setpoint" : "switch";
  }
  return "none";
}

function inferDefaultDecimals(key: string, unit: string, type: TbDataKeyType): number {
  if (type === "alarm" || unit === "台" || unit === "条" || unit === "%") return 0;
  const lk = key.toLowerCase();
  if (lk.includes("cop") || unit === "兆帕" || unit === "巴") return 2;
  if (lk.includes("energy") || lk.includes("today_kwh") || lk.includes("valve_opening")) return 0;
  return 1;
}

function deriveShortSlotLabel(cnName: string): string {
  return (
    cnName
      .replace(/^(机组|系统|总表|设备|当前|网关|电动|水泵|室外环境|水箱)/, "")
      .slice(0, 6) || cnName
  );
}

function readObjectRawText(object: SgueObject): string {
  if (object.kind === "text") return object.content;
  if ("ui" in object && typeof object.ui?.text === "string") return object.ui.text;
  return "";
}

function CapabilitySwitch({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-[26px] w-[46px] shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
        checked ? "border-sky-400 bg-sky-500" : "border-[#344d6c] bg-[#142338]"
      }`}
    >
      <span
        className={`inline-block h-[20px] w-[20px] rounded-full bg-white shadow transition-transform ${
          checked ? "translate-x-[22px]" : "translate-x-[2px]"
        }`}
      />
    </button>
  );
}

export type TargetSourceTabMode = "entity" | "alias";
export type EntitySubKind = "device" | "group";

/** 判断别名是否为直选具体实体时后台自动生成的轻量直连包装别名 */
export function isAutoDirectEntityAliasId(aliasId?: string, aliasObj?: TbEntityAlias): boolean {
  if (!aliasId) return true;
  if (aliasId.startsWith("direct_asset_") || aliasId.startsWith("alias_asset_")) return true;
  if (!aliasObj) return false;
  if (aliasObj.filter?.type !== "singleEntity") return false;
  const singleId = aliasObj.filter.singleEntity?.id;
  if (!singleId) return false;
  return aliasId === `alias_${singleId.slice(0, 8)}`;
}

/** 根据当前绑定的 entityAliasId 智能推断默认展示「实体」还是「别名」选项卡 */
export function inferTargetSourceTabMode(
  aliasId: string | undefined,
  entityAliases: Record<string, TbEntityAlias>,
): TargetSourceTabMode {
  if (!aliasId) return "entity";
  return isAutoDirectEntityAliasId(aliasId, entityAliases[aliasId]) ? "entity" : "alias";
}

interface TargetSourceFieldProps {
  label: string;
  mode: TargetSourceTabMode;
  onModeChange: (mode: TargetSourceTabMode) => void;
  entityValue: string;
  aliasValue: string;
  deviceOptions: readonly NgxSelectOption[];
  groupAssetOptions: readonly NgxSelectOption[];
  aliasOptions: readonly NgxSelectOption[];
  hasChildGroups: boolean;
  dimLabel: string;
  entitySubKind: EntitySubKind;
  onEntitySubKindChange: (kind: EntitySubKind) => void;
  subGroupFilterId: string;
  subGroupFilterOptions: readonly NgxSelectOption[];
  onSubGroupFilterChange: (groupId: string) => void;
  hasAliases: boolean;
  entityPlaceholder: string;
  onSelectValue: (val: string) => void;
  onOpenAliasModal: () => void;
}

function TargetSourceField({
  label,
  mode,
  onModeChange,
  entityValue,
  aliasValue,
  deviceOptions,
  groupAssetOptions,
  aliasOptions,
  hasChildGroups,
  dimLabel,
  entitySubKind,
  onEntitySubKindChange,
  subGroupFilterId,
  subGroupFilterOptions,
  onSubGroupFilterChange,
  hasAliases,
  entityPlaceholder,
  onSelectValue,
  onOpenAliasModal,
}: TargetSourceFieldProps) {
  const effectiveEntityKind: EntitySubKind = hasChildGroups ? entitySubKind : "device";
  const activeEntityOpts = effectiveEntityKind === "group" ? groupAssetOptions : deviceOptions;

  return (
    <div className={NGX_LABEL_CLS}>
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-[12.5px] font-medium text-[#9fb5d1]">{label}</span>
        <div aria-label="切换实体或别名" className="flex shrink-0 items-center gap-1.5">
          <div className="inline-flex items-center gap-0.5 rounded-[7px] border border-[#243b58] bg-[#0b1729] p-0.5">
            <button
              type="button"
              onClick={() => onModeChange("entity")}
              className={`h-[22px] cursor-pointer rounded-[5px] px-2 text-[11px] font-semibold transition ${
                mode === "entity"
                  ? "bg-sky-500/25 text-sky-100 ring-1 ring-sky-400/50"
                  : "text-[#7f9bc0] hover:text-white"
              }`}
            >
              实体
            </button>
            <button
              type="button"
              onClick={() => onModeChange("alias")}
              className={`h-[22px] cursor-pointer rounded-[5px] px-2 text-[11px] font-semibold transition ${
                mode === "alias"
                  ? "bg-sky-500/25 text-sky-100 ring-1 ring-sky-400/50"
                  : "text-[#7f9bc0] hover:text-white"
              }`}
            >
              别名
            </button>
          </div>
          {mode === "alias" ? (
            <button
              type="button"
              onClick={onOpenAliasModal}
              className="cursor-pointer text-[11px] font-medium text-sky-300 transition hover:text-sky-200"
            >
              管理
            </button>
          ) : null}
        </div>
      </div>

      {/* 仅当当前锁定的场站/分组下确实存在下级「分区域 / 分项」时，才显示「设备 | 分区域」二级切换与按子分组筛设备；无子分组时直接就是设备下拉框！ */}
      {mode === "entity" && hasChildGroups ? (
        <div className="flex items-center justify-between gap-2 rounded-[9px] border border-[#1f3450] bg-[#081221] px-2 py-1.5">
          <div
            role="tablist"
            aria-label="切换设备或子分组"
            className="inline-flex shrink-0 items-center gap-0.5 rounded-[7px] border border-[#243b58] bg-[#0b1729] p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={effectiveEntityKind === "device"}
              onClick={() => onEntitySubKindChange("device")}
              className={`h-[24px] cursor-pointer rounded-[5px] px-2 text-[11.5px] font-semibold transition ${
                effectiveEntityKind === "device"
                  ? "bg-sky-500/25 text-sky-100 ring-1 ring-sky-400/50"
                  : "text-[#8ea8cb] hover:text-white"
              }`}
            >
              设备
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={effectiveEntityKind === "group"}
              onClick={() => onEntitySubKindChange("group")}
              className={`h-[24px] cursor-pointer rounded-[5px] px-2 text-[11.5px] font-semibold transition ${
                effectiveEntityKind === "group"
                  ? "bg-emerald-500/25 text-emerald-100 ring-1 ring-emerald-400/50"
                  : "text-[#8ea8cb] hover:text-white"
              }`}
            >
              {dimLabel}
            </button>
          </div>

          {effectiveEntityKind === "device" ? (
            <select
              aria-label={`按${dimLabel}筛选设备`}
              value={subGroupFilterId}
              onChange={(e) => onSubGroupFilterChange(e.target.value)}
              className="h-[26px] min-w-0 flex-1 cursor-pointer truncate rounded-[7px] border border-[#263f5f] bg-[#0c182b] px-2 text-[11.5px] font-medium text-[#cfe0f5] outline-none hover:border-sky-400/60 focus:border-sky-400"
            >
              {subGroupFilterOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          ) : (
            <span className="truncate text-[11px] text-emerald-300/90">
              直接绑定{dimLabel}汇总数据
            </span>
          )}
        </div>
      ) : null}

      <NgxSelect
        value={mode === "entity" ? entityValue : aliasValue}
        options={mode === "entity" ? activeEntityOpts : aliasOptions}
        searchable
        placeholder={
          mode === "alias"
            ? "选择可复用的实体别名..."
            : effectiveEntityKind === "group"
              ? `选择要绑定的${dimLabel}...`
              : entityPlaceholder
        }
        searchPlaceholder={
          mode === "alias"
            ? "搜索实体别名..."
            : effectiveEntityKind === "group"
              ? `搜索${dimLabel}名称...`
              : "搜索现场设备中文名称..."
        }
        onChange={onSelectValue}
      />
      {mode === "alias" && !hasAliases ? (
        <button
          type="button"
          onClick={onOpenAliasModal}
          className="mt-0.5 inline-flex h-[32px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-dashed border-sky-400/40 bg-sky-500/10 text-[12px] font-medium text-sky-200 transition hover:border-sky-300 hover:bg-sky-500/20"
        >
          <Plus size={15} className="shrink-0" /> 新建 / 管理实体别名
        </button>
      ) : null}
    </div>
  );
}

function ThresholdRulesEditor({
  rules,
  unit,
  sampleValue,
  onChange,
}: {
  rules: TbValueThresholdRule[] | undefined;
  unit: string;
  sampleValue?: number;
  onChange: (next: TbValueThresholdRule[] | undefined) => void;
}) {
  const list = rules ?? [];
  const presets = buildSmartThresholdPresets(unit, sampleValue);
  const commitRules = (next: TbValueThresholdRule[]) => {
    onChange(next.length > 0 ? sortThresholdRulesForEval(next) : undefined);
  };

  return (
    <div className="space-y-2 rounded-[10px] border border-[#223854] bg-[#091322] p-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12px] font-semibold text-[#c5d6ec]">
          越限变色{list.length > 0 ? ` (${list.length})` : ""}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onChange(undefined)}
            className={`h-[24px] cursor-pointer rounded-[6px] border px-2 text-[11px] font-medium transition ${
              list.length === 0
                ? "border-sky-400/60 bg-sky-500/20 text-white"
                : "border-[#283f5e] bg-[#0c1728] text-[#9fb5d1] hover:text-white"
            }`}
          >
            不变色
          </button>
          <button
            type="button"
            onClick={() => commitRules(presets.upper)}
            className="h-[24px] cursor-pointer rounded-[6px] border border-amber-400/40 bg-amber-500/15 px-2 text-[11px] font-semibold text-amber-200 transition hover:border-amber-300"
          >
            超上限
          </button>
          <button
            type="button"
            onClick={() => commitRules(presets.lower)}
            className="h-[24px] cursor-pointer rounded-[6px] border border-rose-400/40 bg-rose-500/15 px-2 text-[11px] font-semibold text-rose-200 transition hover:border-rose-300"
          >
            超下限
          </button>
        </div>
      </div>

      {list.length > 0 ? (
        <div className="space-y-1.5">
          {list.map((rule, rIdx) => (
            <div
              key={`th-${rIdx}`}
              className="flex items-center gap-1.5 rounded-[8px] border border-[#243b59] bg-[#0c182b] px-2 py-1.5"
            >
              <select
                aria-label="比较条件"
                value={rule.operator}
                onChange={(e) => {
                  const next = [...list];
                  next[rIdx] = {
                    ...rule,
                    operator: e.target.value as TbValueThresholdRule["operator"],
                  };
                  commitRules(next);
                }}
                className="h-[28px] w-[48px] shrink-0 cursor-pointer rounded-[6px] border border-[#2b4568] bg-[#081220] px-1 text-center font-mono text-[12.5px] font-bold text-sky-200 outline-none"
              >
                {THRESHOLD_OP_LIST.map((op) => (
                  <option key={op.op} value={op.op}>
                    {op.symbol}
                  </option>
                ))}
              </select>

              <input
                type="number"
                step="any"
                value={String(rule.value ?? "")}
                onChange={(e) => {
                  const raw = e.target.value;
                  const numVal = Number(raw);
                  const next = [...list];
                  next[rIdx] = {
                    ...rule,
                    value: raw !== "" && Number.isFinite(numVal) ? numVal : raw,
                  };
                  onChange(next);
                }}
                onBlur={() => commitRules(list)}
                className="h-[28px] w-[68px] min-w-0 flex-1 rounded-[6px] border border-[#2b4568] bg-[#081220] px-2 font-mono text-[12.5px] font-semibold text-white outline-none focus:border-sky-400"
              />

              <div className="flex shrink-0 items-center gap-1">
                {THRESHOLD_COLOR_SWATCHES.map((sw) => {
                  const active = (rule.color || "").toLowerCase() === sw.hex.toLowerCase();
                  return (
                    <button
                      key={sw.hex}
                      type="button"
                      title={`变${sw.label}色`}
                      onClick={() => {
                        const next = [...list];
                        next[rIdx] = { ...rule, color: sw.hex };
                        commitRules(next);
                      }}
                      style={{ backgroundColor: sw.hex }}
                      className={`h-[20px] w-[20px] cursor-pointer rounded-full transition ${
                        active ? "ring-2 ring-white ring-offset-1 ring-offset-[#0c182b]" : "opacity-55 hover:opacity-100"
                      }`}
                    />
                  );
                })}
              </div>

              <button
                type="button"
                title="超限时脉冲闪烁"
                onClick={() => {
                  const next = [...list];
                  next[rIdx] = { ...rule, blink: !rule.blink };
                  commitRules(next);
                }}
                className={`h-[26px] shrink-0 cursor-pointer rounded-[6px] border px-1.5 text-[11px] font-semibold transition ${
                  rule.blink
                    ? "border-rose-400 bg-rose-500/25 text-rose-100"
                    : "border-[#2b4568] bg-[#081220] text-[#8ea8cb] hover:text-white"
                }`}
              >
                闪
              </button>

              <button
                type="button"
                title="删除此级阈值"
                onClick={() => {
                  const next = list.filter((_, i) => i !== rIdx);
                  commitRules(next);
                }}
                className="grid h-[26px] w-[24px] shrink-0 cursor-pointer place-items-center rounded-[6px] text-[#8ea8cb] hover:bg-rose-500/20 hover:text-rose-300"
              >
                <Trash2 size={14} className="shrink-0" />
              </button>
            </div>
          ))}
        </div>
      ) : null}

      {list.length < 4 ? (
        <button
          type="button"
          onClick={() => {
            const nextVal =
              list.length === 0
                ? presets.upper[0]?.value ?? 50
                : Number.isFinite(Number(list[list.length - 1]?.value))
                  ? Number((Number(list[list.length - 1]!.value) + 5).toFixed(1))
                  : 80;
            const nextColor = list.length === 0 ? "#f59e0b" : "#ef4444";
            commitRules([
              ...list,
              { operator: "gte", value: nextVal, color: nextColor, blink: nextColor === "#ef4444" },
            ]);
          }}
          className="inline-flex h-[28px] w-full cursor-pointer items-center justify-center gap-1 rounded-[7px] border border-dashed border-[#2b4668] bg-[#0c1728] text-[11.5px] font-medium text-sky-300 transition hover:border-sky-400/60 hover:text-sky-200"
        >
          <Plus size={14} className="shrink-0" /> 添加阈值
        </button>
      ) : null}
    </div>
  );
}

const VALUE_MAP_COLOR_SWATCHES: ReadonlyArray<{
  hex: string;
  label: string;
  blink?: boolean;
}> = [
  { hex: "#10b981", label: "正常绿" },
  { hex: "#38bdf8", label: "运行蓝" },
  { hex: "#f59e0b", label: "注意橙" },
  { hex: "#ef4444", label: "故障红闪", blink: true },
  { hex: "#94a3b8", label: "停机灰" },
];

export const VALUE_MAP_PRESETS: ReadonlyArray<{
  id: string;
  label: string;
  map: Record<string, string>;
  colors?: ReadonlyArray<{ key: string; color: string; blink?: boolean }>;
}> = [
  {
    id: "carrier_run_state",
    label: "开利运行态",
    map: {
      "0": "初始化",
      "1": "停机",
      "2": "启动中",
      "3": "关机中",
      "4": "待机",
      "5": "运行",
      "6": "水系统",
      "7": "防冻",
      "8": "故障",
      "9": "测试",
    },
    colors: [
      { key: "0", color: "#94a3b8" },
      { key: "1", color: "#94a3b8" },
      { key: "2", color: "#38bdf8" },
      { key: "3", color: "#94a3b8" },
      { key: "4", color: "#f59e0b" },
      { key: "5", color: "#10b981" },
      { key: "6", color: "#38bdf8" },
      { key: "7", color: "#f59e0b" },
      { key: "8", color: "#ef4444", blink: true },
      { key: "9", color: "#38bdf8" },
    ],
  },
  {
    id: "fault_level",
    label: "故障等级",
    map: { "0": "正常", "1": "警告", "2": "报警" },
    colors: [
      { key: "0", color: "#10b981" },
      { key: "1", color: "#f59e0b" },
      { key: "2", color: "#ef4444", blink: true },
    ],
  },
  {
    id: "run_stop",
    label: "启停",
    map: { "0": "停机", "1": "运行", "2": "故障" },
    colors: [
      { key: "0", color: "#94a3b8" },
      { key: "1", color: "#10b981" },
      { key: "2", color: "#ef4444", blink: true },
    ],
  },
  {
    id: "cool_heat",
    label: "冷热",
    map: { "0": "制冷", "1": "制热" },
    colors: [
      { key: "0", color: "#38bdf8" },
      { key: "1", color: "#f59e0b" },
    ],
  },
  {
    id: "manual_auto",
    label: "手自动",
    map: { "0": "手动", "1": "自动" },
  },
  {
    id: "valve_state",
    label: "阀位",
    map: { "0": "全关", "1": "全开", "2": "调节中" },
  },
];

function parseEqRuleValue(rawKey: string): string | number {
  const n = Number(rawKey);
  return rawKey.trim() !== "" && Number.isFinite(n) ? n : rawKey;
}

function ValueMapEditor({
  valueMap,
  thresholds,
  onChange,
}: {
  valueMap: Record<string, string> | undefined;
  thresholds: TbValueThresholdRule[] | undefined;
  onChange: (patch: {
    valueMap: Record<string, string> | undefined;
    thresholds?: TbValueThresholdRule[];
    units?: string;
  }) => void;
}) {
  const entries = Object.entries(valueMap ?? {});
  const nonEqRules = (thresholds ?? []).filter((r) => r.operator !== "eq");

  const findColorForKey = (k: string): string | undefined => {
    const target = (thresholds ?? []).find(
      (r) => r.operator === "eq" && String(r.value) === String(k),
    );
    return target?.color;
  };

  const applyPreset = (preset: (typeof VALUE_MAP_PRESETS)[number]) => {
    const eqRules: TbValueThresholdRule[] = (preset.colors ?? []).map((c) => ({
      operator: "eq",
      value: parseEqRuleValue(c.key),
      color: c.color,
      blink: Boolean(c.blink),
    }));
    const mergedRules = [...nonEqRules, ...eqRules];
    onChange({
      valueMap: { ...preset.map },
      thresholds: mergedRules.length > 0 ? sortThresholdRulesForEval(mergedRules) : undefined,
      units: "",
    });
  };

  const toggleRowColor = (k: string, sw: (typeof VALUE_MAP_COLOR_SWATCHES)[number]) => {
    const curList = thresholds ?? [];
    const existingIdx = curList.findIndex(
      (r) => r.operator === "eq" && String(r.value) === String(k),
    );
    const nextList = [...curList];
    if (
      existingIdx >= 0 &&
      (nextList[existingIdx]?.color || "").toLowerCase() === sw.hex.toLowerCase()
    ) {
      nextList.splice(existingIdx, 1);
    } else {
      const rule: TbValueThresholdRule = {
        operator: "eq",
        value: parseEqRuleValue(k),
        color: sw.hex,
        blink: Boolean(sw.blink),
      };
      if (existingIdx >= 0) nextList[existingIdx] = rule;
      else nextList.push(rule);
    }
    onChange({
      valueMap,
      thresholds: nextList.length > 0 ? sortThresholdRulesForEval(nextList) : undefined,
    });
  };

  return (
    <div className="space-y-2 rounded-[10px] border border-[#223854] bg-[#091322] p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <span className="text-[12px] font-semibold text-[#c5d6ec]">
          状态文字{entries.length > 0 ? ` (${entries.length})` : ""}
        </span>
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() =>
              onChange({
                valueMap: undefined,
                thresholds: nonEqRules.length > 0 ? nonEqRules : undefined,
              })
            }
            className={`h-[24px] cursor-pointer rounded-[6px] border px-2 text-[11px] font-medium transition ${
              entries.length === 0
                ? "border-sky-400/60 bg-sky-500/20 text-white"
                : "border-[#283f5e] bg-[#0c1728] text-[#9fb5d1] hover:text-white"
            }`}
          >
            原值
          </button>
          {VALUE_MAP_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyPreset(p)}
              className="h-[24px] cursor-pointer rounded-[6px] border border-[#2c476a] bg-[#0e1d33] px-2 text-[11px] font-semibold text-sky-200 transition hover:border-sky-400/65 hover:text-white"
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {entries.length > 0 ? (
        <div className="space-y-1.5">
          {entries.map(([rawKey, mappedLabel], idx) => {
            const rowColor = findColorForKey(rawKey);
            return (
              <div
                key={`vm-${idx}`}
                className="flex items-center gap-1.5 rounded-[8px] border border-[#243b59] bg-[#0c182b] px-2 py-1.5"
              >
                <input
                  type="text"
                  aria-label="原始状态值"
                  value={rawKey}
                  placeholder="值"
                  onChange={(e) => {
                    const newK = e.target.value;
                    const rebuilt: Record<string, string> = {};
                    entries.forEach(([k, v], i) => {
                      rebuilt[i === idx ? newK : k] = v;
                    });
                    const nextTh = (thresholds ?? []).map((r) =>
                      r.operator === "eq" && String(r.value) === String(rawKey)
                        ? { ...r, value: parseEqRuleValue(newK) }
                        : r,
                    );
                    onChange({
                      valueMap: rebuilt,
                      ...(thresholds ? { thresholds: nextTh } : {}),
                    });
                  }}
                  className="h-[28px] w-[48px] shrink-0 rounded-[6px] border border-[#2b4568] bg-[#081220] px-1.5 text-center font-mono text-[12px] font-bold text-sky-200 outline-none focus:border-sky-400"
                />
                <span className="shrink-0 text-[12px] text-[#6f89ac]">→</span>
                <input
                  type="text"
                  aria-label="映射中文文案"
                  value={mappedLabel}
                  placeholder="显示文字"
                  onChange={(e) => {
                    const rebuilt: Record<string, string> = { ...(valueMap ?? {}) };
                    rebuilt[rawKey] = e.target.value;
                    onChange({ valueMap: rebuilt });
                  }}
                  className="h-[28px] min-w-0 flex-1 rounded-[6px] border border-[#2b4568] bg-[#081220] px-2 text-[12.5px] font-semibold text-white outline-none focus:border-sky-400"
                />
                <div className="flex shrink-0 items-center gap-1">
                  {VALUE_MAP_COLOR_SWATCHES.map((sw) => {
                    const isHit =
                      Boolean(rowColor) && rowColor!.toLowerCase() === sw.hex.toLowerCase();
                    return (
                      <button
                        key={sw.hex}
                        type="button"
                        title={`状态为 ${rawKey} 时显示${sw.label}`}
                        onClick={() => toggleRowColor(rawKey, sw)}
                        style={{ backgroundColor: sw.hex }}
                        className={`h-[18px] w-[18px] cursor-pointer rounded-full transition ${
                          isHit
                            ? "ring-2 ring-white ring-offset-1 ring-offset-[#0c182b]"
                            : "opacity-45 hover:opacity-100"
                        }`}
                      />
                    );
                  })}
                </div>
                <button
                  type="button"
                  title="删除该状态映射"
                  onClick={() => {
                    const rebuilt: Record<string, string> = {};
                    entries.forEach(([k, v], i) => {
                      if (i !== idx) rebuilt[k] = v;
                    });
                    const nextTh = (thresholds ?? []).filter(
                      (r) => !(r.operator === "eq" && String(r.value) === String(rawKey)),
                    );
                    onChange({
                      valueMap: Object.keys(rebuilt).length > 0 ? rebuilt : undefined,
                      thresholds: nextTh.length > 0 ? nextTh : undefined,
                    });
                  }}
                  className="grid h-[26px] w-[24px] shrink-0 cursor-pointer place-items-center rounded-[6px] text-[#8ea8cb] hover:bg-rose-500/20 hover:text-rose-300"
                >
                  <Trash2 size={14} className="shrink-0" />
                </button>
              </div>
            );
          })}
        </div>
      ) : null}

      {entries.length < 12 ? (
        <button
          type="button"
          onClick={() => {
            const nextIdx = entries.length;
            let nextKey = String(nextIdx);
            while (valueMap && nextKey in valueMap) {
              nextKey = String(Number(nextKey) + 1);
            }
            onChange({
              valueMap: {
                ...(valueMap ?? {}),
                [nextKey]: nextKey === "0" ? "停机" : nextKey === "1" ? "运行" : `状态${nextKey}`,
              },
              units: "",
            });
          }}
          className="inline-flex h-[28px] w-full cursor-pointer items-center justify-center gap-1 rounded-[7px] border border-dashed border-[#2b4668] bg-[#0c1728] text-[11.5px] font-medium text-sky-300 transition hover:border-sky-400/60 hover:text-sky-200"
        >
          <Plus size={14} className="shrink-0" /> 添加映射
        </button>
      ) : null}
    </div>
  );
}

export const VISIBILITY_RULE_PRESETS: ReadonlyArray<{
  id: string;
  label: string;
  rule?: TbVisibilityRule;
}> = [
  { id: "always", label: "始终显示" },
  {
    id: "on_fault_telemetry",
    label: "故障时显示",
    rule: {
      mode: "show_when",
      key: "sys_fault_level",
      sourceType: "timeseries",
      operator: "gte",
      value: 1,
    },
  },
  {
    id: "on_running",
    label: "运行时显示",
    rule: {
      mode: "show_when",
      key: "sys_run_state",
      sourceType: "timeseries",
      operator: "eq",
      value: 5,
    },
  },
  {
    id: "on_stopped",
    label: "停机时显示",
    rule: {
      mode: "show_when",
      key: "sys_run_state",
      sourceType: "timeseries",
      operator: "eq",
      value: 1,
    },
  },
  {
    id: "on_alarm",
    label: "平台告警时显示",
    rule: {
      mode: "show_when",
      key: "active_alarm_count",
      sourceType: "alarm",
      operator: "gte",
      value: 1,
    },
  },
];

export const PIPE_COLOR_PRESETS: ReadonlyArray<{
  id: string;
  label: string;
  dk?: TbDataKey;
}> = [
  { id: "original", label: "保持原色" },
  {
    id: "season_mode",
    label: "冬夏冷热换色",
    dk: {
      name: "sys_mode",
      label: "工况",
      type: "timeseries",
      decimals: 0,
      valueMap: { "0": "制冷", "1": "制热" },
      thresholds: [
        { operator: "eq", value: 0, color: "#0ea5e9", blink: false },
        { operator: "eq", value: 1, color: "#f97316", blink: false },
      ],
    },
  },
  {
    id: "water_temp",
    label: "水温冷暖换色",
    dk: {
      name: "outlet_water_temp_c",
      label: "水温",
      type: "timeseries",
      units: "℃",
      decimals: 1,
      thresholds: [
        { operator: "lte", value: 15, color: "#0ea5e9", blink: false },
        { operator: "gte", value: 35, color: "#f97316", blink: false },
      ],
    },
  },
  {
    id: "over_pressure",
    label: "超压告警闪红",
    dk: {
      name: "supply_pressure",
      label: "压力",
      type: "timeseries",
      units: "兆帕",
      decimals: 2,
      thresholds: [
        { operator: "gte", value: 0.55, color: "#ef4444", blink: true },
        { operator: "gte", value: 0.48, color: "#f59e0b", blink: false },
      ],
    },
  },
];

const VISIBILITY_OP_LIST: ReadonlyArray<{
  op: TbVisibilityRule["operator"];
  symbol: string;
}> = [
  { op: "gte", symbol: "≥" },
  { op: "gt", symbol: ">" },
  { op: "eq", symbol: "=" },
  { op: "ne", symbol: "≠" },
  { op: "lte", symbol: "≤" },
  { op: "lt", symbol: "<" },
];

function VisibilityRuleEditor({
  rule,
  metricOptions,
  isCurrentlyVisible,
  onChange,
}: {
  rule: TbVisibilityRule | undefined;
  metricOptions: NgxSelectOption[];
  isCurrentlyVisible: boolean;
  onChange: (next: TbVisibilityRule | undefined) => void;
}) {
  return (
    <div className={NGX_CARD_CLS}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex items-center gap-2">
          <strong className="text-[13px] font-semibold text-white">条件显隐</strong>
          {rule ? (
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                isCurrentlyVisible
                  ? "bg-emerald-500/18 text-emerald-300"
                  : "bg-amber-500/18 text-amber-200"
              }`}
            >
              {isCurrentlyVisible ? "当前显示" : "运行态隐藏"}
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {VISIBILITY_RULE_PRESETS.map((p) => {
            const isActive =
              (!rule && !p.rule) ||
              (Boolean(rule) &&
                Boolean(p.rule) &&
                rule!.key === p.rule!.key &&
                rule!.operator === p.rule!.operator &&
                String(rule!.value) === String(p.rule!.value) &&
                rule!.mode === p.rule!.mode);
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onChange(p.rule ? { ...p.rule } : undefined)}
                className={`h-[25px] cursor-pointer rounded-[6px] border px-2 text-[11px] font-semibold transition ${
                  isActive
                    ? "border-sky-400 bg-sky-500/25 text-white"
                    : "border-[#283f5e] bg-[#0c1728] text-[#9fb5d1] hover:border-sky-400/50 hover:text-white"
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>
      </div>

      {rule ? (
        <div className="space-y-2 rounded-[9px] border border-[#223854] bg-[#091322] p-2.5">
          <div className="grid grid-cols-2 gap-1 rounded-[8px] border border-[#233a57] bg-[#07101d] p-0.5 text-[12px]">
            {([
              ["show_when", "满足条件时显示"],
              ["hide_when", "满足条件时隐藏"],
            ] as const).map(([mKey, mLabel]) => (
              <button
                key={mKey}
                type="button"
                onClick={() => onChange({ ...rule, mode: mKey })}
                className={`h-[28px] cursor-pointer rounded-[6px] font-semibold transition ${
                  rule.mode === mKey
                    ? "bg-sky-500/28 text-white"
                    : "text-[#8ea8cb] hover:text-white"
                }`}
              >
                {mLabel}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-[1fr_54px_76px] items-center gap-1.5">
            <NgxSelect
              value={rule.key}
              options={metricOptions}
              searchable
              searchPlaceholder="搜索判定点位..."
              onChange={(newKey) => {
                if (!newKey) return;
                const srcType: TbVisibilityRule["sourceType"] =
                  newKey === "active_alarm_count" ? "alarm" : "timeseries";
                onChange({ ...rule, key: newKey, sourceType: srcType });
              }}
            />
            <select
              aria-label="显隐比较条件"
              value={rule.operator}
              onChange={(e) =>
                onChange({
                  ...rule,
                  operator: e.target.value as TbVisibilityRule["operator"],
                })
              }
              className="h-[38px] w-full cursor-pointer rounded-[9px] border border-[#283d59] bg-[#0c1728] px-1 text-center font-mono text-[13px] font-bold text-sky-200 outline-none"
            >
              {VISIBILITY_OP_LIST.map((op) => (
                <option key={op.op} value={op.op}>
                  {op.symbol}
                </option>
              ))}
            </select>
            <input
              type="text"
              aria-label="显隐目标值"
              value={String(rule.value ?? "")}
              onChange={(e) => {
                const raw = e.target.value;
                const numVal = Number(raw);
                onChange({
                  ...rule,
                  value: raw.trim() !== "" && Number.isFinite(numVal) ? numVal : raw,
                });
              }}
              className={NGX_INPUT_CLS}
            />
          </div>
          <div className="text-[11.5px] text-[#7f99bb]">
            注：编辑绑定时未满足条件的元素以半透明显示防丢失，预览或运行大屏时将彻底隐藏。
          </div>
        </div>
      ) : (
        <p className="text-[12px] text-[#88a1c3]">
          常用于故障警示灯、检修铭牌等平时隐藏、满足条件时自动浮现的元素。
        </p>
      )}
    </div>
  );
}

export interface ElementBindingInspectorProps {
  object: SgueObject | undefined;
  selectedObjects?: SgueObject[];
  tab: "data" | "action";
  onOpenAliasModal: () => void;
  onOpenSummaryModal?: () => void;
  onSelectObjectId: (id: string) => void;
}

export function ElementDataAndActionTabs({
  object,
  selectedObjects,
  tab,
  onOpenAliasModal,
  onOpenSummaryModal,
  onSelectObjectId,
}: ElementBindingInspectorProps) {
  const { store, setStatusMessage } = useStudio();
  const auth = useStudioBusStore((s) => s.auth as AuthHeadersConfig);
  const binding = useHmiBindingStore((s) => s.binding);
  const selectSite = useHmiBindingStore((s) => s.selectSite);
  const entityAliases = useHmiBindingStore((s) => s.entityAliases);
  const symbolBindings = useHmiBindingStore((s) => s.symbolBindings);
  const setBindingDocument = useHmiBindingStore((s) => s.setBindingDocument);
  const liveValues = useHmiBindingStore((s) => s.liveValues);
  const wsStatus = useHmiBindingStore((s) => s.wsStatus);
  const upsertSymbol = useHmiBindingStore((s) => s.upsertSymbolBinding);
  const removeSymbol = useHmiBindingStore((s) => s.removeSymbolBinding);
  const upsertAlias = useHmiBindingStore((s) => s.upsertEntityAlias);
  const setBinding = useHmiBindingStore((s) => s.setBinding);
  const screenBooting = useHmiBindingStore((s) => s.screenBooting);

  const [sites, setSites] = useState<TbSiteAsset[]>([]);
  const [devices, setDevices] = useState<TbSiteDevice[]>([]);
  const [assets, setAssets] = useState<TbScopedAsset[]>([]);
  const [subGroupDevices, setSubGroupDevices] = useState<TbSiteDevice[] | null>(null);
  const [alarms, setAlarms] = useState<TbPlatformAlarm[]>([]);
  const [backendVars, setBackendVars] = useState<BackendVarOption[]>([...FALLBACK_BACKEND_VARS]);
  const [entityLiveSnapshot, setEntityLiveSnapshot] = useState<
    Record<string, Record<string, string | number | boolean>>
  >({});
  const [jumpScreens, setJumpScreens] = useState<JumpableScreenOption[]>([]);
  const [actionTriggerTab, setActionTriggerTab] = useState<"onClick" | "onDoubleClick">("onClick");
  const [previewState, setPreviewState] = useState<"running" | "idle" | "alarm">("running");
  const [activeSlotIdx, setActiveSlotIdx] = useState<number>(0);
  const [formatExpanded, setFormatExpanded] = useState<boolean>(false);
  const [expandedEffects, setExpandedEffects] = useState<{
    threshold: boolean;
    valueMap: boolean;
    visibility: boolean;
  }>({ threshold: false, valueMap: false, visibility: false });
  const [painterExpanded, setPainterExpanded] = useState<boolean>(false);
  const [excludedPeerIds, setExcludedPeerIds] = useState<string[]>([]);
  const [painterFeedback, setPainterFeedback] = useState<string | null>(null);
  const [targetSourceMode, setTargetSourceMode] = useState<TargetSourceTabMode>("entity");
  const [entitySubKind, setEntitySubKind] = useState<EntitySubKind>("device");
  const [subGroupFilterId, setSubGroupFilterId] = useState<string>("");
  const [batchTargetDeviceId, setBatchTargetDeviceId] = useState<string>("");
  const [actionDeviceOverrideOpen, setActionDeviceOverrideOpen] = useState<boolean>(false);

  const current = object ? symbolBindings[object.id] : undefined;

  useEffect(() => {
    setActiveSlotIdx(0);
    setFormatExpanded(false);
    setExpandedEffects({ threshold: false, valueMap: false, visibility: false });
    setPainterExpanded(false);
    setExcludedPeerIds([]);
    setPainterFeedback(null);
    setActionDeviceOverrideOpen(false);
  }, [object?.id]);

  useEffect(() => {
    if (!object) return;
    const sym = useHmiBindingStore.getState().symbolBindings[object.id];
    const aliases = useHmiBindingStore.getState().entityAliases;
    const slotAid = sym?.dataKeys?.[activeSlotIdx]?.entityAliasId;
    const effectiveAid = tab === "data" && slotAid ? slotAid : sym?.targetDevice?.entityAliasId;
    setTargetSourceMode(inferTargetSourceTabMode(effectiveAid, aliases));
    const singleType = effectiveAid ? aliases[effectiveAid]?.filter?.singleEntity?.entityType : undefined;
    setEntitySubKind(singleType === "ASSET" ? "group" : "device");
  }, [object?.id, activeSlotIdx, tab]);

  useEffect(() => {
    setSubGroupFilterId("");
    setSubGroupDevices(null);
  }, [binding.siteId, binding.groupId, binding.viewType]);

  useEffect(() => {
    if (!subGroupFilterId) {
      setSubGroupDevices(null);
      return;
    }
    let cancelled = false;
    void filterDevicesByGroup(auth, subGroupFilterId, devices)
      .then((filtered) => {
        if (!cancelled) setSubGroupDevices(filtered);
      })
      .catch(() => {
        if (!cancelled) setSubGroupDevices(devices);
      });
    return () => {
      cancelled = true;
    };
  }, [auth, subGroupFilterId, devices]);

  useEffect(() => {
    if (!auth.token) return;
    let cancelled = false;
    void fetchPlatformSites(auth)
      .then((res) => {
        if (cancelled) return;
        const onlySites = res.assets.filter((a) => a.energyIsSite === true);
        setSites(onlySites);
        const cur = useHmiBindingStore.getState().binding;
        if (cur.siteId) {
          const exactHit = onlySites.find((s) => s.id.id === cur.siteId);
          if (!exactHit && cur.siteName) {
            const nameHit = onlySites.find((s) => {
              const lbl = (s.label || s.name || "").trim();
              const target = cur.siteName.trim();
              return Boolean(
                lbl && target && (lbl === target || lbl.includes(target) || target.includes(lbl)),
              );
            });
            if (nameHit) {
              const realId = nameHit.id.id;
              setBinding({
                siteId: realId,
                siteName: cur.siteName,
                ...(cur.groupId === cur.siteId ? { groupId: realId } : {}),
              });
            }
          }
        } else if (!screenBooting && onlySites[0]) {
          selectSite(onlySites[0].id.id, onlySites[0].label || onlySites[0].name);
        }
      })
      .catch(() => {});
    void listJumpableScreens(auth)
      .then((rows) => {
        if (!cancelled) setJumpScreens(rows);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [auth, binding.siteId, binding.siteName, screenBooting, selectSite, setBinding]);

  useEffect(() => {
    if (!binding.siteId) {
      setDevices([]);
      setAssets([]);
      setAlarms([]);
      return;
    }
    let cancelled = false;
    void Promise.all([
      fetchScopedPlatformDevices(auth, binding.siteId, binding.groupId, binding.siteName),
      fetchScopedPlatformAssets(
        auth,
        binding.siteId,
        binding.groupId,
        binding.viewType || "space",
        binding.siteName,
      ),
    ])
      .then(async ([devList, assetList]) => {
        if (cancelled) return;
        setDevices(devList);
        setAssets(assetList);
        const allowIds = new Set<string>([
          ...devList.map((d) => d.id),
          ...assetList.map((a) => a.id),
        ]);
        const scopedAlarms = await fetchScopedPlatformAlarms(
          auth,
          binding.siteId,
          binding.groupId,
          binding.viewType || "space",
          allowIds,
        );
        if (!cancelled) setAlarms(scopedAlarms);
      })
      .catch(() => {
        if (!cancelled) {
          setDevices([]);
          setAssets([]);
          setAlarms([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [auth, binding.siteId, binding.siteName, binding.groupId, binding.viewType]);

  const candidates = useMemo<CandidatePlatformEntity[]>(
    () => [
      ...devices.map((d) => ({
        id: d.id,
        entityType: "DEVICE" as const,
        name: d.name,
        label: d.label || d.name,
        type: d.type,
      })),
      ...assets.map((a) => ({
        id: a.id,
        entityType: "ASSET" as const,
        name: a.name,
        label: a.label || a.name,
        type: a.type,
      })),
    ],
    [devices, assets],
  );

  const elementDefaultEntity = useMemo(
    () => resolveTbTargetEntity(current?.targetDevice, entityAliases, candidates),
    [current?.targetDevice, entityAliases, candidates],
  );

  const activeSlotEntity = useMemo(() => {
    const slotDk = current?.dataKeys?.[activeSlotIdx];
    if (slotDk?.entityAliasId) {
      const bySlot = resolveTbTargetEntity(
        { type: "entity", entityAliasId: slotDk.entityAliasId },
        entityAliases,
        candidates,
      );
      if (bySlot) return bySlot;
    }
    return elementDefaultEntity;
  }, [activeSlotIdx, current?.dataKeys, entityAliases, candidates, elementDefaultEntity]);

  // 随当前绑定设备自动同步中文点表（英文 Key 隐藏在 value 中供搜索，界面只呈现清爽中文名）
  useEffect(() => {
    let cancelled = false;
    const loadBackendVars = async () => {
      const merged = new Map<string, BackendVarOption>();
      if (auth.token && activeSlotEntity?.id) {
        const entType = activeSlotEntity.entityType === "ASSET" ? "ASSET" : "DEVICE";
        const discovered = await fetchEntityAvailableDataKeys(
          auth,
          entType,
          activeSlotEntity.id,
        ).catch(() => []);
        const tsKeysToSnap: string[] = [];
        const attrKeysToSnap: string[] = [];
        for (const item of discovered) {
          if (item.type === "attribute") attrKeysToSnap.push(item.name);
          else if (item.type === "timeseries") tsKeysToSnap.push(item.name);
          const cn = translateTelemetryKeyCn(item.name, item.label, item.units);
          const unit = normalizeUnitCn(cn.units);
          const preset = FALLBACK_BACKEND_VARS.find((f) => f.key === item.name);
          merged.set(item.name, {
            key: item.name,
            cnName: cn.label,
            shortLabel: preset?.shortLabel ?? deriveShortSlotLabel(cn.label),
            defaultUnit: unit,
            defaultDecimals: preset?.defaultDecimals ?? inferDefaultDecimals(item.name, unit, item.type),
            sourceType: item.type,
            origin: "reported",
            sample: preset?.sample ?? 12.6,
          });
        }
        if (tsKeysToSnap.length > 0 || attrKeysToSnap.length > 0) {
          const snap: Record<string, Record<string, string | number | boolean>> =
            await fetchEntitiesLatestSnapshot(auth, [
              {
                entityType: entType,
                id: activeSlotEntity.id,
                tsKeys: tsKeysToSnap.slice(0, 60),
                attrKeys: attrKeysToSnap.slice(0, 30),
              },
            ]).catch(() => ({}));
          const entSnap = snap[activeSlotEntity.id];
          if (!cancelled && entSnap) {
            setEntityLiveSnapshot((prev) => ({
              ...prev,
              [activeSlotEntity.id]: {
                ...(prev[activeSlotEntity.id] ?? {}),
                ...entSnap,
              },
            }));
          }
        }
      }

      const dictEntries = await fetchMetricsDictionaryEntries().catch(() => []);
      for (const d of dictEntries) {
        const kName = d.telemetryKey?.trim();
        if (!kName || merged.has(kName)) continue;
        const cn = translateTelemetryKeyCn(kName, d.name, d.unit);
        const unit = normalizeUnitCn(cn.units);
        const sType: TbDataKeyType = d.dataSource === "alarms" ? "alarm" : "timeseries";
        const preset = FALLBACK_BACKEND_VARS.find((f) => f.key === kName);
        merged.set(kName, {
          key: kName,
          cnName: cn.label,
          shortLabel: preset?.shortLabel ?? deriveShortSlotLabel(cn.label),
          defaultUnit: unit,
          defaultDecimals: preset?.defaultDecimals ?? inferDefaultDecimals(kName, unit, sType),
          sourceType: sType,
          origin: "dictionary",
          sample: preset?.sample ?? 10.0,
        });
      }

      for (const fb of FALLBACK_BACKEND_VARS) {
        if (!merged.has(fb.key)) merged.set(fb.key, fb);
      }

      if (!cancelled) setBackendVars(Array.from(merged.values()));
    };
    void loadBackendVars();
    return () => {
      cancelled = true;
    };
  }, [auth, activeSlotEntity?.id, activeSlotEntity?.entityType]);

  const aliasList = Object.values(entityAliases);
  const visibleAliases = useMemo(
    () => aliasList.filter((al) => !al.id.startsWith("direct_asset_")),
    [aliasList],
  );

  const dimLabel = resolveScopeDimensionLabelCn(binding.viewType);
  const childGroups = useMemo(
    () => extractChildScopeGroups(assets, binding.siteId, binding.groupId),
    [assets, binding.siteId, binding.groupId],
  );
  const hasChildGroups = childGroups.length > 0;

  const subGroupFilterOptions = useMemo<NgxSelectOption[]>(
    () => [
      { value: "", label: `全部${dimLabel}（${devices.length}台设备）` },
      ...childGroups.map((g) => ({
        value: g.id,
        label: g.label || g.name,
      })),
    ],
    [dimLabel, devices.length, childGroups],
  );

  const displayedDevices = subGroupFilterId && subGroupDevices ? subGroupDevices : devices;

  // 「实体 -> 设备」下拉：当没有子分项/子区域时，整个实体下拉纯粹只有现场设备！
  const deviceTargetOptions = useMemo<NgxSelectOption[]>(() => {
    const opts: NgxSelectOption[] = [
      {
        value: "",
        label:
          displayedDevices.length > 0
            ? "请选择现场设备..."
            : subGroupFilterId
              ? `该${dimLabel}下暂无挂载设备`
              : "当前范围暂无设备",
      },
    ];
    for (const dev of displayedDevices) {
      opts.push({
        value: `dev:${dev.id}`,
        label: dev.label || dev.name,
        badge: translateDeviceTypeCn(dev.type).slice(0, 4) || "设备",
      });
    }
    return opts;
  }, [displayedDevices, subGroupFilterId, dimLabel]);

  // 「实体 -> 分区域/分项」下拉：仅在当前范围存在下属分区域/分项时提供切换选择
  const groupAssetTargetOptions = useMemo<NgxSelectOption[]>(() => {
    const opts: NgxSelectOption[] = [{ value: "", label: `请选择${dimLabel}...` }];
    for (const ast of childGroups) {
      opts.push({
        value: `asset:${ast.id}`,
        label: ast.label || ast.name,
        badge: dimLabel,
      });
    }
    for (const rootAst of assets) {
      if (!childGroups.some((c) => c.id === rootAst.id)) {
        opts.push({
          value: `asset:${rootAst.id}`,
          label: rootAst.label || rootAst.name,
          badge: "项目空间",
        });
      }
    }
    return opts;
  }, [childGroups, assets, dimLabel]);

  // 「别名」选项卡：纯粹展示可跨画面复用或批量映射的实体别名（附带当前命中的具体设备徽标）
  const aliasTargetOptions = useMemo<NgxSelectOption[]>(() => {
    const opts: NgxSelectOption[] = [
      {
        value: "",
        label: visibleAliases.length > 0 ? "选择别名" : "暂无别名",
      },
    ];
    for (const al of visibleAliases) {
      const matched = matchConcreteEntityForAlias(al, candidates);
      const badge =
        al.filter.type === "entityList"
          ? "多设备"
          : al.filter.type === "deviceType"
            ? "按类型"
            : matched
              ? (matched.label || matched.name).slice(0, 6)
              : "别名";
      opts.push({
        value: `alias:${al.id}`,
        label: al.alias,
        badge,
      });
    }
    return opts;
  }, [visibleAliases, candidates]);

  const jumpScreenOptions = useMemo<NgxSelectOption[]>(() => {
    const siteKw = (binding.siteName || "").trim().toLowerCase();
    const isSameSite = (s: JumpableScreenOption) => {
      if (!siteKw) return false;
      const sName = (s.siteName || "").trim().toLowerCase();
      const sTitle = (s.title || "").trim().toLowerCase();
      return (Boolean(sName) && (sName.includes(siteKw) || siteKw.includes(sName))) || sTitle.includes(siteKw);
    };
    const sorted = [...jumpScreens].sort((a, b) => Number(isSameSite(b)) - Number(isSameSite(a)));
    return [
      { value: "", label: "选择目标大屏..." },
      ...sorted.map((s) => {
        const same = isSameSite(s);
        const dim = s.screenKind === "2d" ? "二维" : "三维";
        return {
          value: s.id,
          label: s.title,
          badge: same ? `同项目空间 · ${dim}` : dim,
        };
      }),
    ];
  }, [jumpScreens, binding.siteName]);

  const siteOptions = useMemo<NgxSelectOption[]>(
    () => [
      { value: "", label: "选择项目空间..." },
      ...sites.map((s) => ({
        value: s.id.id,
        label: s.label || s.name,
      })),
    ],
    [sites],
  );

  const currentSiteLabel =
    binding.siteName ||
    sites.find((s) => s.id.id === binding.siteId)?.label ||
    sites.find((s) => s.id.id === binding.siteId)?.name ||
    "未选项目空间";
  const currentGroupLabel = binding.groupName || "全站";

  const handleOneClickAutoMatch = () => {
    const res = autoMatchProjectBindings({
      objects: store.project.objects,
      devices,
      existingAliases: entityAliases,
      existingSymbols: symbolBindings,
    });
    const total = res.matchedDeviceCount + res.matchedTextCount;
    if (total > 0) {
      setBindingDocument({
        schemaVersion: "tb-scada/1.0",
        entityAliases: res.aliases,
        symbolBindings: res.symbols,
      });
      setStatusMessage(
        `智能配对完成：自动绑定 ${res.matchedDeviceCount} 台设备与 ${res.matchedTextCount} 项数值，相连管线已自动联动`,
      );
    } else {
      setStatusMessage("当前没有可同名配对的未绑设备，可直接点击画布黄点图元选择设备");
    }
  };

  /* ======================= 多图元框选组合快绑（一锅端）面板 ======================= */
  const multiItems = (selectedObjects ?? []).filter(
    (o) => o.kind !== "group" && classifyHmiObjectRole(o) !== "decorative",
  );
  if (tab === "data" && multiItems.length > 1) {
    const selectedPipes = multiItems.filter((o) => o.kind === "pipe");
    const roleCounts = {
      device: multiItems.filter((o) => classifyHmiObjectRole(o) === "device").length,
      card: multiItems.filter((o) => {
        const r = classifyHmiObjectRole(o);
        return r === "numeric_text" || r === "static_ui" || r === "level_anim" || r === "button_ui";
      }).length,
      anim: multiItems.filter((o) => classifyHmiObjectRole(o) === "flow_anim").length,
      pipe: selectedPipes.length,
    };
    const batchDeviceOpts: NgxSelectOption[] = devices.map((d) => ({
      value: d.id,
      label: d.label || d.name,
      badge: translateDeviceTypeCn(d.type),
    }));
    const handleApplyGroupBind = () => {
      const pickedDev = devices.find((d) => d.id === batchTargetDeviceId);
      if (!pickedDev) return;
      const res = applyGroupQuickBind(
        multiItems,
        { id: pickedDev.id, label: pickedDev.label || pickedDev.name, entityType: "DEVICE" },
        entityAliases,
        symbolBindings,
      );
      if (res.boundCount > 0) {
        setBindingDocument({
          schemaVersion: "tb-scada/1.0",
          entityAliases: res.aliases,
          symbolBindings: res.symbols,
        });
        setStatusMessage(res.summary);
      }
    };
    const handleBatchPipePreset = (presetId: string) => {
      const preset = PIPE_COLOR_PRESETS.find((p) => p.id === presetId);
      if (!preset) return;
      const nextSymbols = { ...symbolBindings };
      let updated = 0;
      for (const pipe of selectedPipes) {
        const prev = nextSymbols[pipe.id];
        if (!prev?.targetDevice?.entityAliasId) continue;
        updated += 1;
        if (!preset.dk) {
          nextSymbols[pipe.id] = { ...prev, dataKeys: [] };
        } else {
          nextSymbols[pipe.id] = {
            ...prev,
            dataKeys: [
              {
                ...preset.dk,
                entityAliasId: prev.targetDevice.entityAliasId,
                thresholds: preset.dk.thresholds?.map((t) => ({ ...t })),
                ...(preset.dk.valueMap ? { valueMap: { ...preset.dk.valueMap } } : {}),
              },
            ],
            styleConfig: {
              ...prev.styleConfig,
              displayMode: "pipe_flow",
              badgePosition: prev.styleConfig?.badgePosition ?? "hidden",
            },
          };
        }
      }
      if (updated > 0) {
        setBindingDocument({
          schemaVersion: "tb-scada/1.0",
          entityAliases,
          symbolBindings: nextSymbols,
        });
        setStatusMessage(`已为 ${updated} 条已绑管线批量套用「${preset.label}」`);
      } else {
        setStatusMessage("请先为选中的管线指定关联设备，再套用换色预设");
      }
    };
    const handleBatchFaultVisibility = async () => {
      const boundCnt = multiItems.filter((item) => Boolean(symbolBindings[item.id])).length;
      if (boundCnt === 0) return;
      if (!(await ngxConfirm({ title: "批量修改显示", message: `确认将所选 ${boundCnt} 个已绑元素设为故障时显示？`, confirmText: "确认" }))) {
        return;
      }
      const nextSymbols = { ...symbolBindings };
      let updated = 0;
      for (const item of multiItems) {
        const prev = nextSymbols[item.id];
        if (!prev) continue;
        updated += 1;
        nextSymbols[item.id] = {
          ...prev,
          styleConfig: {
            ...prev.styleConfig,
            visibilityRule: {
              mode: "show_when",
              key: "active_alarm_count",
              sourceType: "alarm",
              operator: "gte",
              value: 1,
            },
          },
        };
      }
      if (updated > 0) {
        setBindingDocument({ schemaVersion: "tb-scada/1.0", entityAliases, symbolBindings: nextSymbols });
        setStatusMessage(`已将 ${updated} 个已绑图元批量设为「故障时显示」`);
      }
    };
    const handleBatchClearBindings = async () => {
      const boundCnt = multiItems.filter((item) => Boolean(symbolBindings[item.id])).length;
      if (boundCnt === 0) return;
      if (!(await ngxConfirm({ title: "批量清空绑定", message: `确认清空所选 ${boundCnt} 个元素的绑定配置？`, confirmText: "清空", danger: true }))) {
        return;
      }
      const nextSymbols = { ...symbolBindings };
      let cleared = 0;
      for (const item of multiItems) {
        if (nextSymbols[item.id]) {
          delete nextSymbols[item.id];
          cleared += 1;
        }
      }
      if (cleared > 0) {
        setBindingDocument({ schemaVersion: "tb-scada/1.0", entityAliases, symbolBindings: nextSymbols });
        setStatusMessage(`已批量清空 ${cleared} 个图元的绑定`);
      }
    };

    return (
      <div className="space-y-3.5 pt-1 text-[13.5px]">
        <div className={NGX_CARD_CLS}>
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <strong className="flex items-center gap-1.5 text-[14.5px] font-semibold text-white">
              <Sparkles size={16} className="shrink-0 text-sky-400" />
              组合快绑 ({multiItems.length})
            </strong>
          </div>
          <div className="mb-3 flex flex-wrap gap-1.5 text-[11.5px]">
            {roleCounts.device > 0 ? (
              <span className="rounded-md border border-sky-400/35 bg-sky-500/12 px-2 py-0.5 text-sky-200">
                设备 {roleCounts.device}
              </span>
            ) : null}
            {roleCounts.card > 0 ? (
              <span className="rounded-md border border-indigo-400/35 bg-indigo-500/12 px-2 py-0.5 text-indigo-200">
                数据/角标 {roleCounts.card}
              </span>
            ) : null}
            {roleCounts.anim > 0 ? (
              <span className="rounded-md border border-emerald-400/35 bg-emerald-500/12 px-2 py-0.5 text-emerald-200">
                动效 {roleCounts.anim}
              </span>
            ) : null}
            {roleCounts.pipe > 0 ? (
              <span className="rounded-md border border-amber-400/35 bg-amber-500/12 px-2 py-0.5 text-amber-200">
                管线 {roleCounts.pipe}
              </span>
            ) : null}
          </div>

          <div className={NGX_LABEL_CLS}>
            <span>一次性绑定到同一台现场设备</span>
            <NgxSelect
              value={batchTargetDeviceId}
              options={batchDeviceOpts}
              searchable
              placeholder="选择要关联的现场设备..."
              searchPlaceholder="搜索设备名称..."
              onChange={setBatchTargetDeviceId}
            />
          </div>

          <button
            type="button"
            disabled={!batchTargetDeviceId}
            onClick={handleApplyGroupBind}
            className="flex h-[40px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-[9px] border border-sky-400/60 bg-gradient-to-b from-sky-500/30 to-blue-600/22 px-3 text-[13px] font-semibold text-white transition hover:border-sky-300 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Sparkles size={16} className="shrink-0 text-sky-200" />
            一键快绑
          </button>
        </div>

        {selectedPipes.length > 0 ? (
          <div className={NGX_CARD_CLS}>
            <strong className="mb-2 block text-[13px] font-semibold text-white">
              批量设置 {selectedPipes.length} 条管线动态换色
            </strong>
            <div className="flex flex-wrap gap-1.5">
              {PIPE_COLOR_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleBatchPipePreset(preset.id)}
                  className="h-[30px] cursor-pointer rounded-[7px] border border-[#2a4364] bg-[#0a1424] px-2.5 text-[12px] font-medium text-[#cfe0f5] transition hover:border-sky-400/60 hover:text-white"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleBatchFaultVisibility}
            className="flex h-[36px] cursor-pointer items-center justify-center rounded-[9px] border border-amber-400/40 bg-amber-500/12 px-2.5 text-[12px] font-medium text-amber-200 transition hover:border-amber-300"
          >
            批量设为故障时显示
          </button>
          <button
            type="button"
            onClick={handleBatchClearBindings}
            className="flex h-[36px] cursor-pointer items-center justify-center rounded-[9px] border border-rose-500/40 bg-rose-950/35 px-2.5 text-[12px] font-medium text-rose-200 transition hover:border-rose-400"
          >
            批量清空绑定
          </button>
        </div>
      </div>
    );
  }

  /* ======================= 未选中任何元素时：轻量总览面板 ======================= */
  if (!object) {
    const pendingObjects = store.project.objects.filter((o) =>
      isUnboundPendingObject(o, symbolBindings),
    );
    const boundEntries = Object.entries(symbolBindings).filter(
      ([id, sym]) =>
        Boolean(sym?.targetDevice?.entityAliasId) &&
        store.project.objects.some((o) => o.id === id),
    );

    return (
      <div className="space-y-3.5 pt-1 text-[13.5px] text-[#c5d6ec]">
        <div className={NGX_CARD_CLS}>
          <div className="mb-3 flex items-center justify-between">
            <strong className="text-[14.5px] font-semibold text-white">锁定范围</strong>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-0.5 text-[12px] font-semibold text-emerald-300">
              <Radio size={15} className="shrink-0" />
              {wsStatus === "open" ? "实时在线" : "就绪"}
            </span>
          </div>

          {binding.siteId ? (
            <div className="space-y-2 rounded-[10px] border border-[#243b59] bg-[#091322] p-3 text-[13px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#8ea8cb]">项目空间</span>
                <strong className="truncate font-semibold text-white">{currentSiteLabel}</strong>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#8ea8cb]">范围</span>
                <strong className="truncate font-semibold text-sky-300">{currentGroupLabel}</strong>
              </div>
              <div className="grid grid-cols-3 gap-2 border-t border-[#1c304a] pt-2 text-center text-[12px]">
                <div className="rounded-lg bg-sky-500/12 py-1.5 text-sky-200">
                  设备 <strong className="font-bold text-white">{devices.length}</strong>
                </div>
                <div className="rounded-lg bg-amber-500/12 py-1.5 text-amber-200">
                  待绑 <strong className="font-bold text-white">{pendingObjects.length}</strong>
                </div>
                <div className="rounded-lg bg-emerald-500/12 py-1.5 text-emerald-200">
                  已绑 <strong className="font-bold text-white">{boundEntries.length}</strong>
                </div>
              </div>
            </div>
          ) : (
            <div className={NGX_LABEL_CLS}>
              <span>项目空间</span>
              <NgxSelect
                value={binding.siteId}
                options={siteOptions}
                placeholder="选择项目空间..."
                onChange={(val) => {
                  const hit = sites.find((s) => s.id.id === val);
                  selectSite(val, hit?.label || hit?.name || "");
                }}
              />
            </div>
          )}

          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={handleOneClickAutoMatch}
              disabled={devices.length === 0 || store.project.objects.length === 0}
              className="flex h-[40px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-[9px] border border-emerald-400/50 bg-gradient-to-b from-emerald-500/25 to-teal-600/18 px-2.5 text-[13px] font-semibold text-emerald-100 transition hover:border-emerald-300 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Sparkles size={17} className="shrink-0 text-emerald-300" />
              智能配对
            </button>
            {onOpenSummaryModal ? (
              <button
                type="button"
                onClick={onOpenSummaryModal}
                className="flex h-[40px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-[9px] border border-sky-400/45 bg-sky-500/14 px-2.5 text-[13px] font-semibold text-sky-100 transition hover:border-sky-300 hover:bg-sky-500/24"
                title="打开绑定总表与联调体检"
              >
                <EnergyGlyph name="audit-trail" size={17} className="shrink-0 text-sky-300" />
                总表体检
              </button>
            ) : null}
            <button
              type="button"
              onClick={onOpenAliasModal}
              className="flex h-[40px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-[9px] border border-[#2a4263] bg-[#0d192b] px-2.5 text-[13px] font-medium text-[#b9cde6] transition hover:border-sky-400/50 hover:text-white"
              title="高级别名管理"
            >
              <EnergyGlyph name="protocol-gateway" size={17} className="shrink-0 text-sky-400" />
              别名 ({aliasList.filter((a) => !a.id.startsWith("direct_asset_")).length})
            </button>
          </div>
          {pendingObjects.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                const nextId = findNextUnboundObjectId(store.project.objects, symbolBindings, null);
                if (nextId) {
                  onSelectObjectId(nextId);
                  useHmiBindingStore.getState().triggerFocusPulse(nextId);
                }
              }}
              className="mt-2.5 flex h-[36px] w-full cursor-pointer items-center justify-between rounded-[9px] border border-amber-400/40 bg-amber-500/12 px-3 text-[12.5px] font-semibold text-amber-100 transition hover:border-amber-300 hover:bg-amber-500/20"
            >
              <span>下个待绑 ({pendingObjects.length})</span>
              <span className="rounded bg-amber-500/25 px-1.5 py-0.5 font-mono text-[11px] text-amber-200">
                Tab →
              </span>
            </button>
          ) : null}
        </div>

        <div className="rounded-[10px] border border-[#203551] bg-[#091322]/90 px-3.5 py-2.5 text-[12px] leading-relaxed text-[#92accb]">
          全部已绑 / 待绑 / 异常元素已统一收敛到画布左侧<strong>「元素树」</strong>，点击树节点可自动聚焦并动画高亮画布锚点。
        </div>

        <div className={NGX_CARD_CLS}>
          <div className="mb-2.5 flex items-center justify-between">
            <strong className="flex items-center gap-2 text-[14.5px] font-semibold text-white">
              <EgAlarm size={18} className="shrink-0 text-rose-400" />
              范围告警
            </strong>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${
                alarms.length > 0
                  ? "bg-rose-500/20 text-rose-300"
                  : "bg-emerald-500/16 text-emerald-300"
              }`}
            >
              {alarms.length > 0 ? `${alarms.length} 条` : "正常"}
            </span>
          </div>
          {alarms.length === 0 ? (
            <p className="text-[13px] text-[#89a3c4]">当前范围无活动告警</p>
          ) : (
            <div className="sgue-scroll max-h-40 space-y-2 overflow-y-auto pr-0.5">
              {alarms.slice(0, 5).map((alm) => (
                <div
                  key={alm.id}
                  className="rounded-[9px] border border-rose-500/30 bg-rose-950/25 px-3 py-2 text-[12.5px]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <strong className="truncate font-semibold text-rose-200">
                      {alm.originatorName}
                    </strong>
                    <span className="shrink-0 rounded bg-rose-500/25 px-2 py-0.5 text-[11px] font-semibold text-rose-200">
                      {ALARM_SEVERITY_CN[alm.severity] || "告警"}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-[12px] text-[#cbd5e1]">{alm.type}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  /* ======================= 已选中某个画布图元：轻量绑定核心逻辑 ======================= */

  const resolveSelectionToAliasId = (val: string): { aliasId: string; label: string } | null => {
    if (!val) return null;
    if (val.startsWith("alias:")) {
      const aliasId = val.slice(6);
      const al = entityAliases[aliasId];
      return { aliasId, label: al?.alias || aliasId };
    }
    if (val.startsWith("dev:")) {
      const devId = val.slice(4);
      const hit = devices.find((d) => d.id === devId);
      const lbl = hit ? hit.label || hit.name : "设备";
      const existingAuto =
        aliasList.find(
          (a) =>
            isAutoDirectEntityAliasId(a.id, a) &&
            a.filter.type === "singleEntity" &&
            a.filter.singleEntity?.entityType !== "ASSET" &&
            a.filter.singleEntity?.id === devId,
        ) ??
        aliasList.find(
          (a) =>
            a.filter.type === "singleEntity" &&
            a.filter.resolveMultiple !== true &&
            a.filter.singleEntity?.entityType !== "ASSET" &&
            a.filter.singleEntity?.id === devId,
        );
      const aid = existingAuto?.id ?? `alias_${devId.slice(0, 8)}`;
      upsertAlias({
        id: aid,
        alias: existingAuto?.alias || lbl,
        filter: {
          type: "singleEntity",
          resolveMultiple: false,
          singleEntity: { entityType: "DEVICE", id: devId },
        },
      });
      return { aliasId: aid, label: existingAuto?.alias || lbl };
    }
    if (val.startsWith("asset:")) {
      const assetId = val.slice(6);
      const hit = assets.find((a) => a.id === assetId);
      const lbl = hit ? hit.label || hit.name : "分区";
      const aid = `direct_asset_${assetId.slice(0, 12)}`;
      upsertAlias({
        id: aid,
        alias: lbl,
        filter: {
          type: "singleEntity",
          resolveMultiple: false,
          singleEntity: { entityType: "ASSET", id: assetId },
        },
      });
      return { aliasId: aid, label: lbl };
    }
    return null;
  };

  const formatEntitySelectValue = (aliasId?: string, fallbackDeviceId?: string): string => {
    if (aliasId) {
      const resolved = resolveTbTargetEntity(
        { type: "entity", entityAliasId: aliasId },
        entityAliases,
        candidates,
      );
      if (resolved) {
        return resolved.entityType === "ASSET" ? `asset:${resolved.id}` : `dev:${resolved.id}`;
      }
      const single = entityAliases[aliasId]?.filter?.singleEntity;
      if (single?.id) {
        return single.entityType === "ASSET" ? `asset:${single.id}` : `dev:${single.id}`;
      }
    }
    if (fallbackDeviceId) return `dev:${fallbackDeviceId}`;
    return "";
  };

  const formatAliasOnlySelectValue = (aliasId?: string, fallbackDeviceId?: string): string => {
    if (aliasId && !aliasId.startsWith("direct_asset_")) {
      return entityAliases[aliasId] ? `alias:${aliasId}` : "";
    }
    if (fallbackDeviceId) {
      const hitAlias = visibleAliases.find(
        (a) => a.filter.type === "singleEntity" && a.filter.singleEntity?.id === fallbackDeviceId,
      );
      return hitAlias ? `alias:${hitAlias.id}` : "";
    }
    return "";
  };

  const ensureSymbol = (preferredTarget?: { aliasId: string; label: string }): TbScadaSymbolBinding => {
    if (current) return current;
    if (preferredTarget?.aliasId) {
      return {
        targetDevice: {
          type: "entity",
          entityAliasId: preferredTarget.aliasId,
          label: preferredTarget.label,
        },
        dataKeys: [],
      };
    }
    const firstDev = devices[0];
    if (firstDev) {
      const existingSingle = aliasList.find(
        (a) =>
          a.filter.type === "singleEntity" &&
          a.filter.resolveMultiple !== true &&
          a.filter.singleEntity?.entityType !== "ASSET" &&
          a.filter.singleEntity?.id === firstDev.id,
      );
      const aid = existingSingle?.id ?? `alias_${firstDev.id.slice(0, 8)}`;
      const lbl = existingSingle?.alias || firstDev.label || firstDev.name;
      if (!existingSingle) {
        upsertAlias({
          id: aid,
          alias: lbl,
          filter: {
            type: "singleEntity",
            resolveMultiple: false,
            singleEntity: { entityType: "DEVICE", id: firstDev.id },
          },
        });
      }
      return {
        targetDevice: { type: "entity", entityAliasId: aid, label: lbl },
        dataKeys: [],
      };
    }
    const firstAlias = aliasList.find((a) => !a.id.startsWith("direct_asset_"));
    if (firstAlias) {
      return {
        targetDevice: { type: "entity", entityAliasId: firstAlias.id, label: firstAlias.alias },
        dataKeys: [],
      };
    }
    return {
      targetDevice: { type: "entity", entityAliasId: "" },
      dataKeys: [],
    };
  };

  const commitSymbol = (patch: Partial<TbScadaSymbolBinding>) => {
    const base = ensureSymbol();
    upsertSymbol(object.id, { ...base, ...patch });
  };

  const role = classifyHmiObjectRole(object);
  const rawText = readObjectRawText(object);
  const parsedTextSlots = extractNumericSlotsFromText(rawText, object.name);
  const dataKeys = current?.dataKeys ?? [];

  const CARRIER_METRIC_EQUIVALENTS: Record<string, string> = {
    outlet_water_temp_c: "water_out_temp",
    inlet_water_temp_c: "water_in_temp",
    system_power_kw: "power_total",
    active_power_kw: "power_total",
    active_power: "power_total",
    power_kw: "power_total",
    load_capacity_pct: "load_rate",
    cop: "cop_realtime",
    cop_rt: "cop_realtime",
    ambient_temp_c: "ambient_temp",
    outdoor_temp: "ambient_temp",
    cool_setpoint_c: "sys_setpoint",
  };

  const resolveReportedMetricKey = (rawKey: string): string => {
    if (!rawKey) return rawKey;
    const reportedSet = new Set(
      backendVars.filter((b) => b.origin === "reported").map((b) => b.key),
    );
    if (reportedSet.size === 0 || reportedSet.has(rawKey)) return rawKey;
    const eq = CARRIER_METRIC_EQUIVALENTS[rawKey];
    return eq && reportedSet.has(eq) ? eq : rawKey;
  };

  // 构建当前元素的虚拟默认槽位（多数字文本自动识别出多个可点击槽位！）
  const virtualSlotKeys: TbDataKey[] =
    parsedTextSlots.length > 0
      ? parsedTextSlots.map((s) => ({
          name: resolveReportedMetricKey(s.suggestedKey),
          label: s.prefixLabel,
          type: "timeseries" as const,
          ...(s.unit ? { units: s.unit } : {}),
          decimals: s.decimals,
        }))
      : role === "level_anim"
        ? [
            {
              name: "liquid_level_pct",
              label: "液位",
              type: "timeseries" as const,
              units: "%",
              decimals: 0,
            },
          ]
        : role === "pipe" || role === "flow_anim"
          ? []
          : [
              {
                name: resolveReportedMetricKey("outlet_water_temp_c"),
                label: "出水",
                type: "timeseries" as const,
                units: "℃",
                decimals: 1,
              },
            ];

  const previewSlots: Array<{ dk: TbDataKey; isVirtual: boolean; sampleFallback?: number }> =
    dataKeys.length > 0
      ? dataKeys.map((dk, i) => ({
          dk,
          isVirtual: false,
          sampleFallback: parsedTextSlots[i]?.sampleNum,
        }))
      : role === "device"
        ? []
        : virtualSlotKeys.map((dk, i) => ({
            dk,
            isVirtual: true,
            sampleFallback: parsedTextSlots[i]?.sampleNum,
          }));

  const safeActiveIdx = Math.min(activeSlotIdx, Math.max(0, previewSlots.length - 1));
  const activePreviewSlot = previewSlots[safeActiveIdx];

  const defaultSelectedEntityTarget = formatEntitySelectValue(
    current?.targetDevice?.entityAliasId,
    current?.targetDevice?.deviceId,
  );
  const defaultSelectedAliasTarget = formatAliasOnlySelectValue(
    current?.targetDevice?.entityAliasId,
    current?.targetDevice?.deviceId,
  );
  const slotOverrideAliasId =
    activePreviewSlot && !activePreviewSlot.isVirtual ? activePreviewSlot.dk.entityAliasId : undefined;
  const activeSlotEntityTargetValue = slotOverrideAliasId
    ? formatEntitySelectValue(slotOverrideAliasId)
    : defaultSelectedEntityTarget;
  const activeSlotAliasTargetValue = slotOverrideAliasId
    ? formatAliasOnlySelectValue(slotOverrideAliasId)
    : defaultSelectedAliasTarget;

  const hasRunStateCap = Boolean(
    current?.behavior?.runningState &&
      current.behavior.runningState.action !== "DO_NOTHING" &&
      current.behavior.runningState.getTimeSeries?.key,
  );
  const hasAlarmCap = Boolean(
    (current?.behavior?.warningState &&
      current.behavior.warningState.action !== "DO_NOTHING" &&
      current.behavior.warningState.getTimeSeries?.key) ||
      dataKeys.some((dk) => (dk.thresholds?.length ?? 0) > 0),
  );

  // 计算某个槽位的实时值/示例值、状态文字映射（valueMap）及命中阈值变色状态
  const formatSlotPreviewNumber = (
    dk: TbDataKey,
    sampleFallback?: number,
  ): {
    formatted: string;
    aliasTitle: string;
    thresholdColor?: string;
    blink: boolean;
    rawNum: number;
    isMapped?: boolean;
  } => {
    const slotEnt = dk.entityAliasId
      ? resolveTbTargetEntity({ type: "entity", entityAliasId: dk.entityAliasId }, entityAliases, candidates)
      : elementDefaultEntity;
    const bucket = getMergedEntityLiveBucket(slotEnt?.id);
    const liveVal =
      bucket[dk.name] ??
      (CARRIER_METRIC_EQUIVALENTS[dk.name] ? bucket[CARRIER_METRIC_EQUIVALENTS[dk.name]!] : undefined);
    const bHit =
      backendVars.find((b) => b.key === dk.name) ??
      FALLBACK_BACKEND_VARS.find((f) => f.key === dk.name);
    const aliasTitle =
      (dk.entityAliasId ? entityAliases[dk.entityAliasId]?.alias : undefined) ||
      slotEnt?.label ||
      current?.targetDevice.label ||
      "待选设备";

    // 若配置了离散状态文字映射（valueMap），优先展示翻译后的中文状态并联动预览切换（运行/停机/告警）
    if (dk.valueMap && Object.keys(dk.valueMap).length > 0) {
      const mapKeys = Object.keys(dk.valueMap);
      let simRawKey =
        liveVal !== undefined
          ? typeof liveVal === "boolean"
            ? liveVal
              ? "1"
              : "0"
            : String(liveVal)
          : "1" in dk.valueMap
            ? "1"
            : mapKeys[0]!;
      if (previewState === "idle" && "0" in dk.valueMap) simRawKey = "0";
      if (previewState === "alarm") {
        const alarmRule = (dk.thresholds ?? []).find((r) => r.operator === "eq" && r.blink);
        if (alarmRule !== undefined && String(alarmRule.value) in dk.valueMap) {
          simRawKey = String(alarmRule.value);
        } else if ("2" in dk.valueMap) {
          simRawKey = "2";
        }
      }
      const evalArg = Number.isFinite(Number(simRawKey)) ? Number(simRawKey) : simRawKey;
      const thMapEval = evaluateThresholdRules(evalArg, dk.thresholds);
      if (simRawKey in dk.valueMap) {
        return {
          formatted: dk.valueMap[simRawKey]!,
          aliasTitle,
          ...(thMapEval.color ? { thresholdColor: thMapEval.color } : {}),
          blink: Boolean(thMapEval.blink),
          rawNum: Number.isFinite(Number(simRawKey)) ? Number(simRawKey) : 0,
          isMapped: true,
        };
      }
    }

    let rawNum =
      liveVal !== undefined && Number.isFinite(Number(liveVal))
        ? Number(liveVal)
        : previewState === "idle" && (role === "device" || role === "pipe")
          ? 0
          : sampleFallback ?? bHit?.sample ?? 12.1;

    // 当用户在预览栏点击「告警」按钮且配置了阈值规则时，自动模拟触发最高级阈值变色效果
    if (previewState === "alarm" && dk.thresholds && dk.thresholds.length > 0) {
      const topRule = sortThresholdRulesForEval(dk.thresholds)[0];
      const rv = Number(topRule?.value);
      if (topRule && Number.isFinite(rv)) {
        if (topRule.operator === "gt" || topRule.operator === "gte") rawNum = rv + 1.2;
        else if (topRule.operator === "lt" || topRule.operator === "lte") rawNum = rv - 1.2;
        else if (topRule.operator === "eq") rawNum = rv;
      }
    }

    const thEval = evaluateThresholdRules(rawNum, dk.thresholds);
    const dec = dk.decimals ?? 1;
    const formatted =
      typeof liveVal === "string" && !Number.isFinite(Number(liveVal)) && previewState !== "alarm"
        ? liveVal
        : rawNum.toFixed(dec);
    return {
      formatted,
      aliasTitle,
      ...(thEval.color ? { thresholdColor: thEval.color } : {}),
      blink: Boolean(thEval.blink),
      rawNum,
    };
  };

  const getMergedEntityLiveBucket = (
    entityId?: string,
  ): Record<string, string | number | boolean> => {
    if (!entityId) return {};
    const wsBucket = liveValues[entityId] ?? {};
    const snapBucket = entityLiveSnapshot[entityId] ?? {};
    return { ...snapBucket, ...wsBucket };
  };

  // 纯中文指标下拉列表：有实时活数据的点位自动置顶（显示实时值），无上报点位沉底弱化
  const buildCleanMetricOptions = (
    currentKeyName: string,
    slotEntityId?: string,
    includeEmptyOption?: string,
  ): NgxSelectOption[] => {
    const emptyHead: NgxSelectOption[] = includeEmptyOption
      ? [{ value: "__none__", label: includeEmptyOption }]
      : [];
    const seen = new Set<string>();
    const reportedSet = new Set(
      backendVars.filter((b) => b.origin === "reported").map((b) => b.key),
    );
    const bucket = getMergedEntityLiveBucket(slotEntityId);
    const ranked: Array<{ rank: number; opt: NgxSelectOption }> = [];
    for (const bv of backendVars) {
      const carrierEq = CARRIER_METRIC_EQUIVALENTS[bv.key];
      if (
        bv.origin !== "reported" &&
        bv.key !== currentKeyName &&
        carrierEq &&
        reportedSet.has(carrierEq)
      ) {
        continue;
      }
      seen.add(bv.key);
      const liveVal = bucket[bv.key];
      const hasLive = liveVal !== undefined && liveVal !== null && liveVal !== "";
      const titleWithUnit = bv.defaultUnit ? `${bv.cnName} (${bv.defaultUnit})` : bv.cnName;
      const rank = hasLive ? 0 : bv.origin === "reported" ? 1 : 2;
      const badgeTxt = hasLive
        ? `${liveVal}${bv.defaultUnit} · 在线`
        : bv.origin === "reported"
          ? "已上报"
          : "暂无上报";
      ranked.push({
        rank,
        opt: {
          value: bv.key,
          label: titleWithUnit,
          badge: badgeTxt,
        },
      });
    }
    ranked.sort((a, b) => a.rank - b.rank);
    const list: NgxSelectOption[] = [...emptyHead, ...ranked.map((r) => r.opt)];
    if (currentKeyName && !seen.has(currentKeyName)) {
      const cn = translateTelemetryKeyCn(currentKeyName);
      list.splice(emptyHead.length, 0, {
        value: currentKeyName,
        label: cn.label,
        badge: "当前",
      });
    }
    return list;
  };

  // 「猜你想绑」推荐指标胶囊（挑出最匹配的 3 个指标并附带当前实时值，点 1 下即选定）
  const buildRecommendedMetricPills = (
    slotEntityId?: string,
    suggestedKey?: string,
    preferredUnit?: string,
  ): Array<{ key: string; label: string; liveText?: string }> => {
    const bucket = getMergedEntityLiveBucket(slotEntityId);
    const picked: Array<{ key: string; label: string; liveText?: string }> = [];
    const used = new Set<string>();
    const tryAdd = (bv: BackendVarOption | undefined) => {
      if (!bv || used.has(bv.key) || picked.length >= 3) return;
      used.add(bv.key);
      const rawVal = bucket[bv.key];
      const liveText =
        rawVal !== undefined && rawVal !== null && rawVal !== ""
          ? `${rawVal}${bv.defaultUnit}`
          : undefined;
      picked.push({
        key: bv.key,
        label: bv.shortLabel || bv.cnName,
        ...(liveText ? { liveText } : {}),
      });
    };
    if (suggestedKey) {
      tryAdd(backendVars.find((b) => b.key === suggestedKey));
    }
    if (preferredUnit) {
      for (const bv of backendVars) {
        if (bv.defaultUnit === preferredUnit && bucket[bv.key] !== undefined) tryAdd(bv);
      }
      for (const bv of backendVars) {
        if (bv.defaultUnit === preferredUnit) tryAdd(bv);
      }
    }
    for (const bv of backendVars) {
      if (bucket[bv.key] !== undefined) tryAdd(bv);
    }
    for (const bv of backendVars) {
      if (bv.origin === "reported") tryAdd(bv);
    }
    return picked;
  };

  const commitSlotAt = (
    idx: number,
    patch: Partial<TbDataKey>,
    alsoSetMainAlias?: { aliasId: string; label: string },
  ) => {
    const base = ensureSymbol(alsoSetMainAlias);
    const effectiveMainAid = alsoSetMainAlias?.aliasId || base.targetDevice.entityAliasId;
    const seedRows =
      base.dataKeys.length > 0
        ? [...base.dataKeys]
        : (virtualSlotKeys.length > 0
            ? virtualSlotKeys
            : [
                {
                  name: resolveReportedMetricKey("outlet_water_temp_c"),
                  label: "出水",
                  type: "timeseries" as const,
                  units: "℃",
                  decimals: 1,
                },
              ]
          ).map((vk) => ({
            ...vk,
            name: resolveReportedMetricKey(vk.name),
            ...(effectiveMainAid ? { entityAliasId: effectiveMainAid } : {}),
          }));
    const targetRow = seedRows[idx] ?? seedRows[0]!;
    const updatedRow: TbDataKey = { ...targetRow, ...patch };
    delete updatedRow.prefix;
    seedRows[idx] = updatedRow;

    upsertSymbol(object.id, {
      ...base,
      ...(alsoSetMainAlias
        ? {
            targetDevice: {
              type: "entity",
              entityAliasId: alsoSetMainAlias.aliasId,
              label: alsoSetMainAlias.label,
            },
          }
        : {}),
      dataKeys: seedRows,
      styleConfig: {
        ...base.styleConfig,
        displayMode:
          base.styleConfig?.displayMode && base.styleConfig.displayMode !== "status_only"
            ? base.styleConfig.displayMode
            : rawText
              ? "replace_text"
              : "hud_card",
      },
    });
  };

  const handleAddExtraSlot = () => {
    const base = ensureSymbol();
    const baseList = [...base.dataKeys];
    const nextVar =
      backendVars.find((b) => !baseList.some((dk) => dk.name === b.key)) ?? backendVars[0];
    if (!nextVar) return;
    const newIdx = baseList.length;
    baseList.push({
      name: nextVar.key,
      label: nextVar.shortLabel,
      type: nextVar.sourceType,
      ...(base.targetDevice.entityAliasId ? { entityAliasId: base.targetDevice.entityAliasId } : {}),
      ...(nextVar.defaultUnit ? { units: nextVar.defaultUnit } : {}),
      decimals: nextVar.defaultDecimals,
    });
    commitSymbol({
      dataKeys: baseList,
      styleConfig: {
        ...base.styleConfig,
        displayMode:
          base.styleConfig?.displayMode && base.styleConfig.displayMode !== "status_only"
            ? base.styleConfig.displayMode
            : rawText
              ? "replace_text"
              : "hud_card",
      },
    });
    setActiveSlotIdx(newIdx);
  };

  const curDisplayMode: TbElementDisplayMode =
    current?.styleConfig?.displayMode &&
    DISPLAY_STYLE_PILLS.some((p) => p.value === current.styleConfig?.displayMode)
      ? current.styleConfig.displayMode
      : rawText
        ? "replace_text"
        : "hud_card";

  const sharedEntityScopeProps = {
    deviceOptions: deviceTargetOptions,
    groupAssetOptions: groupAssetTargetOptions,
    aliasOptions: aliasTargetOptions,
    hasChildGroups,
    dimLabel,
    entitySubKind,
    onEntitySubKindChange: setEntitySubKind,
    subGroupFilterId,
    subGroupFilterOptions,
    onSubGroupFilterChange: setSubGroupFilterId,
    hasAliases: visibleAliases.length > 0,
    onOpenAliasModal,
  };

  const actObj: TbElementInteraction =
    (actionTriggerTab === "onClick"
      ? current?.interactions?.onClick
      : current?.interactions?.onDoubleClick) ?? { type: "NONE" };
  const curActionKind = classifySimpleAction(actObj);

  const clickActionDesc = (() => {
    const cAct = current?.interactions?.onClick;
    const k = classifySimpleAction(cAct);
    if (k === "drawer") return "单击：打开设备控台";
    if (k === "jump") return `单击跳转：${cAct?.targetScreenTitle || "关联大屏"}`;
    if (k === "switch") return "单击：远程启停控制";
    if (k === "setpoint") return "单击：弹窗调节参数";
    return "单击：无动作";
  })();

  /* ---------------- 紧凑 1:1 局部预览栏（点哪个数字块就绑哪个，实时预览阈值变色） ---------------- */
  const renderCompactLocalPreview = () => {
    const hasAnyThresholds = previewSlots.some((s) => (s.dk.thresholds?.length ?? 0) > 0);
    const showStateSwitch =
      role === "device" || role === "pipe" || role === "flow_anim" || hasAnyThresholds;
    const slotEvaluations = previewSlots.map(({ dk, sampleFallback }) =>
      formatSlotPreviewNumber(dk, sampleFallback),
    );
    const topThHit =
      slotEvaluations.find((e) => Boolean(e.thresholdColor) && e.blink) ??
      slotEvaluations.find((e) => Boolean(e.thresholdColor));
    const simAlarm = (previewState === "alarm" && hasAlarmCap) || Boolean(topThHit?.blink);
    const simIdle = previewState === "idle" && (hasRunStateCap || role === "pipe");

    // 若是带 ui.text 或 ui.svgMarkup 的组件，局部缩略图直接展示替换后的实时文字、矢量图标变色与阈值效果
    const previewCardObject: SgueObject =
      "ui" in object && object.ui && (Boolean(object.ui.text) || Boolean(object.ui.svgMarkup)) && previewSlots.length > 0
        ? {
            ...object,
            ui: {
              ...object.ui,
              ...(object.ui.text
                ? {
                    text:
                      parsedTextSlots.length > 0
                        ? replaceNumericSlotsInTemplate(
                            object.ui.text,
                            previewSlots.map(({ dk }, i) => {
                              const evItem = slotEvaluations[i];
                              const u = evItem?.isMapped ? "" : normalizeUnitCn(dk.units);
                              return `${evItem?.formatted ?? "--"}${u}`;
                            }),
                            previewSlots.length === 1 ? previewSlots[0]?.dk.label : undefined,
                          )
                        : `${previewSlots[0]?.dk.label || object.ui.text.trim()} ${slotEvaluations[0]?.formatted ?? "--"}${slotEvaluations[0]?.isMapped ? "" : normalizeUnitCn(previewSlots[0]?.dk.units)}`,
                    ...(topThHit?.thresholdColor
                      ? {
                          textColor: topThHit.thresholdColor,
                          ...(object.ui.stroke && object.ui.stroke !== "transparent"
                            ? { stroke: topThHit.thresholdColor }
                            : {}),
                        }
                      : {}),
                  }
                : {}),
              ...(object.ui.svgMarkup && topThHit?.thresholdColor
                ? {
                    svgUseOriginal: false,
                    svgFillMode: "solid" as const,
                    svgFillColor: topThHit.thresholdColor,
                  }
                : {}),
            },
          }
        : object;
    const imgHref = "src" in previewCardObject ? uiCanvasRenderHref(previewCardObject) : "";

    return (
      <div className="mb-2.5 overflow-hidden rounded-[12px] border border-sky-400/30 bg-[#07101d] shadow-[0_6px_20px_rgba(2,6,23,0.48)]">
        <div className="flex items-center justify-between gap-2 border-b border-[#192b44] bg-[#0b1729] px-3 py-1.5">
          <div className="flex items-center gap-2">
            <span className="text-[13px] font-semibold text-white">预览</span>
            {isPrimaryBindableTarget(object) && !current?.targetDevice?.entityAliasId ? (
              <button
                type="button"
                data-testid="hmi-ignore-unbound"
                onClick={() => {
                  const nextIgnore = !Boolean(current?.styleConfig?.ignoreUnbound);
                  commitSymbol({
                    styleConfig: {
                      ...current?.styleConfig,
                      ignoreUnbound: nextIgnore || undefined,
                    },
                  });
                }}
                className={`cursor-pointer rounded-md border px-2 py-0.5 text-[11px] font-medium transition ${
                  current?.styleConfig?.ignoreUnbound
                    ? "border-amber-400/60 bg-amber-500/20 text-amber-200"
                    : "border-[#2a4263] bg-[#0d192b] text-[#9bb4d4] hover:border-sky-400/55 hover:text-white"
                }`}
                title="标记无需绑定后不再进入 Tab 待绑队列"
              >
                {current?.styleConfig?.ignoreUnbound ? "已忽略免绑" : "标记忽略"}
              </button>
            ) : null}
          </div>
          {showStateSwitch ? (
            <div className="flex items-center gap-1 rounded-lg bg-[#07101d] p-0.5 text-[11.5px]">
              {(
                role === "device" || role === "pipe" || role === "flow_anim"
                  ? ([
                      ["running", "运行"],
                      ["idle", "停机"],
                      ["alarm", "告警"],
                    ] as const)
                  : ([
                      ["running", "实测"],
                      ["alarm", "超限预览"],
                    ] as const)
              ).map(([st, lbl]) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setPreviewState(st)}
                  className={`cursor-pointer rounded-md px-2 py-0.5 font-medium transition ${
                    previewState === st
                      ? st === "alarm"
                        ? "bg-rose-500 text-white"
                        : st === "idle"
                          ? "bg-slate-600 text-white"
                          : "bg-emerald-500 font-semibold text-slate-950"
                      : "text-[#8ea8cb] hover:text-white"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          ) : (
            <span className="text-[11.5px] text-sky-300">
              {previewSlots.length > 1 ? "点击下方数字块切换要绑的槽位" : "选完设备与指标即刻生效"}
            </span>
          )}
        </div>

        <div className="space-y-2 p-2.5">
          <div className="flex items-center gap-3 rounded-[10px] border border-[#203652] bg-[#0c192c]/95 p-2">
            {object.kind === "pipe" ? (
              <div className="w-full space-y-1.5">
                <div className="flex items-center justify-between text-[12.5px] text-[#c5d6ec]">
                  <strong className="font-semibold text-white">{object.name || "工艺管线"}</strong>
                  <span className="text-[11.5px] text-[#8ea8cb]">
                    {simIdle
                      ? "停机停流"
                      : topThHit?.thresholdColor
                        ? `动态换色 (${slotEvaluations[0]?.formatted ?? "生效中"})`
                        : "开机流动"}
                  </span>
                </div>
                <div
                  className="relative h-3.5 w-full overflow-hidden rounded-full border border-sky-400/45 bg-[#0d223a]"
                  style={
                    topThHit?.thresholdColor
                      ? { borderColor: topThHit.thresholdColor }
                      : undefined
                  }
                >
                  <div
                    className={`h-full w-full ${
                      simIdle ? "opacity-20" : "pipe-style-preview arrowline relative"
                    }`}
                    style={{
                      background: simIdle
                        ? "#334155"
                        : (() => {
                            const dynHex = topThHit?.thresholdColor || current?.styleConfig?.accentColor;
                            if (dynHex) {
                              const pal = derivePipeDynamicPalette(dynHex);
                              return `linear-gradient(90deg, ${pal.color}, ${pal.innerColor})`;
                            }
                            return object.style?.color
                              ? `linear-gradient(90deg, ${object.style.color}, ${object.style.innerColor || "#fff"})`
                              : undefined;
                          })(),
                    }}
                  />
                </div>
              </div>
            ) : (
              <>
                <div
                  style={
                    topThHit?.thresholdColor
                      ? { borderColor: topThHit.thresholdColor }
                      : undefined
                  }
                  className={`relative grid h-[54px] w-[72px] shrink-0 place-items-center overflow-hidden rounded-[9px] border p-1 transition-all ${
                    simAlarm
                      ? "animate-pulse border-rose-400 bg-rose-950/40"
                      : simIdle
                        ? "border-slate-600 bg-slate-900/80 grayscale"
                        : "border-sky-400/35 bg-[#071222]"
                  }`}
                >
                  {imgHref ? (
                    <img
                      src={imgHref}
                      alt={object.name || "图元"}
                      className="max-h-[46px] max-w-[64px] object-contain"
                    />
                  ) : object.kind === "text" ? (
                    <span
                      className="truncate px-1 text-[12px] font-bold"
                      style={{ color: topThHit?.thresholdColor || object.color || "#eafcff" }}
                    >
                      {object.content.slice(0, 6) || "文本"}
                    </span>
                  ) : (
                    <EnergyGlyph
                      name={resolveEquipmentGlyphName(object.name || "")}
                      size={26}
                      className="shrink-0 text-sky-300"
                    />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[14px] font-semibold text-white">
                    {object.name || rawText || "当前元素"}
                  </div>
                  <div className="mt-0.5 truncate text-[12px] text-[#8ea8cb]">
                    {rawText ? `画面原文：${rawText}` : clickActionDesc}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* 数值槽位点击胶囊栏（单数字/多数字自适应 + 实时显示阈值命中颜色） */}
          {tab === "data" && previewSlots.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              {previewSlots.map(({ dk, isVirtual }, idx) => {
                const ev = slotEvaluations[idx]!;
                const unitTxt = normalizeUnitCn(dk.units);
                const isSelected = safeActiveIdx === idx;
                return (
                  <button
                    key={`slot-${idx}`}
                    type="button"
                    onClick={() => setActiveSlotIdx(idx)}
                    style={
                      ev.thresholdColor
                        ? { borderColor: ev.thresholdColor }
                        : undefined
                    }
                    className={`flex min-h-[42px] cursor-pointer flex-col justify-center rounded-[9px] border px-2.5 py-1 text-left transition-all ${
                      ev.blink ? "animate-pulse " : ""
                    }${
                      isSelected
                        ? "border-sky-400 bg-sky-500/22 shadow-[0_0_0_1px_rgba(56,189,248,0.3)]"
                        : isVirtual
                          ? "border-dashed border-amber-400/55 bg-amber-500/10 hover:border-sky-400"
                          : "border-[#284163] bg-[#0c182b] hover:border-sky-400/60"
                    }`}
                  >
                    <div className="flex items-baseline gap-1">
                      <span className="max-w-[92px] truncate text-[12px] text-[#b8cce6]">
                        {dk.label || `数据${idx + 1}`}
                      </span>
                      <span
                        className="font-mono text-[14px] font-bold text-white"
                        style={ev.thresholdColor ? { color: ev.thresholdColor } : undefined}
                      >
                        {ev.formatted}
                      </span>
                      {unitTxt && !ev.isMapped ? (
                        <span
                          className="text-[12px] font-semibold text-sky-300"
                          style={ev.thresholdColor ? { color: ev.thresholdColor } : undefined}
                        >
                          {unitTxt}
                        </span>
                      ) : null}
                    </div>
                    <span className={`text-[10.5px] ${isVirtual ? "text-amber-300" : "text-cyan-300"}`}>
                      {isVirtual ? "待绑定 · 点此选设备" : ev.aliasTitle}
                    </span>
                  </button>
                );
              })}

              {previewSlots.length < 3 ? (
                <button
                  type="button"
                  onClick={handleAddExtraSlot}
                  className="inline-flex min-h-[42px] cursor-pointer items-center gap-1 rounded-[9px] border border-dashed border-sky-400/40 bg-sky-500/10 px-2.5 text-[12.5px] font-semibold text-sky-200 transition hover:border-sky-300 hover:bg-sky-500/20"
                >
                  <Plus size={18} className="shrink-0" /> 加指标
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    );
  };

  /* ---------------- 同类绑定格式刷卡片（一键套用指标、单位、多级阈值、启停与点击动作） ---------------- */
  const peerCandidates = findPeerObjectsForFormatPainter({
    sourceObject: object,
    objects: store.project.objects,
    devices,
    existingSymbols: symbolBindings,
  });

  const renderFormatPainterCard = () => {
    if (!current || peerCandidates.length === 0) return null;
    const activePeerIds = peerCandidates
      .map((p) => p.object.id)
      .filter((id) => !excludedPeerIds.includes(id));
    const thresholdTotal = (current.dataKeys ?? []).reduce(
      (acc, dk) => acc + (dk.thresholds?.length ?? 0),
      0,
    );
    const unboundPeersCount = peerCandidates.filter((p) => !p.alreadyBound).length;

    const handleApplyPainter = async () => {
      if (activePeerIds.length === 0) return;
      if (!(await ngxConfirm({ title: "套用绑定配置", message: `确认将当前元素的绑定配置套用到 ${activePeerIds.length} 个同类元素？`, confirmText: "套用" }))) {
        return;
      }
      const res = applyBindingFormatPainter({
        sourceObject: object,
        sourceBinding: current,
        peerObjectIds: activePeerIds,
        objects: store.project.objects,
        devices,
        existingAliases: entityAliases,
        existingSymbols: symbolBindings,
      });
      setBindingDocument({
        schemaVersion: "tb-scada/1.0",
        entityAliases: res.aliases,
        symbolBindings: res.symbols,
      });
      const note =
        res.matchedEntityCount > 0
          ? `已套用到 ${res.appliedCount} 个同类元素，并自动配对 ${res.matchedEntityCount} 台现场设备`
          : `已将指标、阈值与动作配置套用到 ${res.appliedCount} 个同类元素`;
      setPainterFeedback(note);
      setStatusMessage(note);
    };

    return (
      <div className={NGX_CARD_CLS}>
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles size={17} className="shrink-0 text-sky-300" />
            <strong className="text-[13.5px] font-semibold text-white">同类绑定格式刷</strong>
            <span className="rounded-full bg-sky-500/18 px-2 py-0.5 text-[11px] font-semibold text-sky-300">
              同类 {peerCandidates.length}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setPainterExpanded((v) => !v)}
            className="inline-flex cursor-pointer items-center gap-1 text-[12px] font-medium text-sky-300 transition hover:text-white"
          >
            <span>{painterExpanded ? "收起列表" : "挑选目标"}</span>
            <ChevronDown
              size={15}
              className={`shrink-0 transition-transform ${painterExpanded ? "rotate-180" : ""}`}
            />
          </button>
        </div>

        <p className="mb-2.5 text-[12px] leading-relaxed text-[#9ab1cf]">
          将该元素的指标{thresholdTotal > 0 ? `、${thresholdTotal}级阈值变色` : ""}与交互动作一键复制到同类元素，并按编号自动匹配对应现场设备。
        </p>

        {painterExpanded ? (
          <div className="mb-2.5 space-y-1.5 rounded-[9px] border border-[#223854] bg-[#081221] p-2.5">
            <div className="mb-1.5 flex items-center justify-between text-[11.5px] text-[#8ea8cb]">
              <span>已选 {activePeerIds.length} / {peerCandidates.length}</span>
              <div className="flex items-center gap-2.5">
                {unboundPeersCount > 0 && unboundPeersCount < peerCandidates.length ? (
                  <button
                    type="button"
                    onClick={() =>
                      setExcludedPeerIds(
                        peerCandidates.filter((p) => p.alreadyBound).map((p) => p.object.id),
                      )
                    }
                    className="cursor-pointer text-amber-300 hover:underline"
                  >
                    仅勾未绑 ({unboundPeersCount})
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() =>
                    setExcludedPeerIds(
                      activePeerIds.length === peerCandidates.length
                        ? peerCandidates.map((p) => p.object.id)
                        : [],
                    )
                  }
                  className="cursor-pointer text-sky-300 hover:underline"
                >
                  {activePeerIds.length === peerCandidates.length ? "全不选" : "全选"}
                </button>
              </div>
            </div>
            <div className="sgue-scroll max-h-44 space-y-1 overflow-y-auto pr-0.5">
              {peerCandidates.map((peer) => {
                const checked = !excludedPeerIds.includes(peer.object.id);
                return (
                  <label
                    key={peer.object.id}
                    className="flex cursor-pointer items-center justify-between gap-2 rounded-[7px] border border-[#1d314b] bg-[#0c182a] px-2.5 py-1.5 text-[12px] transition hover:border-sky-400/45"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setExcludedPeerIds((prev) =>
                            prev.includes(peer.object.id)
                              ? prev.filter((id) => id !== peer.object.id)
                              : [...prev, peer.object.id],
                          )
                        }
                        className="h-3.5 w-3.5 shrink-0 accent-sky-400"
                      />
                      <span className="truncate font-medium text-[#e4effc]">
                        {peer.displayTitle}
                      </span>
                    </span>
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 text-[10.5px] font-medium ${
                        peer.matchedDevice
                          ? "bg-emerald-500/16 text-emerald-300"
                          : peer.alreadyBound
                            ? "bg-sky-500/16 text-sky-300"
                            : "bg-slate-700/60 text-slate-300"
                      }`}
                    >
                      {peer.matchedDevice
                        ? `→ ${(peer.matchedDevice.label || peer.matchedDevice.name).slice(0, 10)}`
                        : peer.alreadyBound
                          ? "保留原设备"
                          : "共享当前设备"}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        ) : null}

        <button
          type="button"
          disabled={activePeerIds.length === 0}
          onClick={handleApplyPainter}
          className="flex h-[38px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-[9px] border border-sky-400/55 bg-gradient-to-b from-sky-500/28 to-blue-600/22 px-3 text-[13px] font-semibold text-white shadow-[0_2px_10px_rgba(14,165,233,0.18)] transition hover:border-sky-300 disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Sparkles size={17} className="shrink-0 text-sky-200" />
          一键套用到 {activePeerIds.length} 个同类元素
        </button>

        {painterFeedback ? (
          <div className="mt-2 flex items-center gap-1.5 rounded-[8px] border border-emerald-400/30 bg-emerald-500/12 px-2.5 py-1.5 text-[12px] text-emerald-200">
            <Check size={15} className="shrink-0 text-emerald-300" />
            <span className="truncate">{painterFeedback}</span>
          </div>
        ) : null}
      </div>
    );
  };

  const activeVisRule = current?.styleConfig?.visibilityRule;
  const liveMainBucket = getMergedEntityLiveBucket(elementDefaultEntity?.id);
  const isCurrentlyVisibleByRule = evaluateVisibilityRule(activeVisRule, liveMainBucket);

  // 空间邻近父设备自动认领：为未绑定的附属标签/角标/动画就近匹配 160px 内已绑主机
  const nearbyBoundDevice = !current?.targetDevice?.entityAliasId
    ? findNearestBoundDeviceForObject(
        object,
        store.project.objects,
        symbolBindings,
        entityAliases,
        candidates,
        160,
      )
    : null;

  const handleApplyNearbyQuickClaim = () => {
    if (!nearbyBoundDevice) return;
    const isAlarmBadge = /故障|告警|报警|异常/.test(`${object.name || ""} ${rawText || ""}`);
    const base = ensureSymbol();
    if (isAlarmBadge) {
      upsertSymbol(object.id, {
        ...base,
        targetDevice: {
          type: "entity",
          entityAliasId: nearbyBoundDevice.entityAliasId,
          label: nearbyBoundDevice.entityLabel,
        },
        dataKeys: [
          {
            name: "active_alarm_count",
            type: "alarm",
            label: "故障告警",
            entityAliasId: nearbyBoundDevice.entityAliasId,
            decimals: 0,
            thresholds: [{ operator: "gte", value: 1, color: "#ef4444", blink: true }],
          },
        ],
        styleConfig: {
          ...base.styleConfig,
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
        interactions: { onClick: { type: "OPEN_DEVICE_DRAWER" } },
      });
      setStatusMessage(`已认领「${nearbyBoundDevice.entityLabel}」并设为故障时自动显示`);
      return;
    }

    const nextKeys: TbDataKey[] =
      virtualSlotKeys.length > 0
        ? virtualSlotKeys.map((vk) => ({ ...vk, entityAliasId: nearbyBoundDevice.entityAliasId }))
        : [];
    upsertSymbol(object.id, {
      ...base,
      targetDevice: {
        type: "entity",
        entityAliasId: nearbyBoundDevice.entityAliasId,
        label: nearbyBoundDevice.entityLabel,
      },
      dataKeys: nextKeys,
      styleConfig: {
        ...base.styleConfig,
        displayMode: rawText ? "replace_text" : base.styleConfig?.displayMode || "hud_card",
      },
      interactions: { onClick: { type: "OPEN_DEVICE_DRAWER" } },
    });
    setStatusMessage(
      nextKeys.length > 0
        ? `已一键认领「${nearbyBoundDevice.entityLabel}」并填充 ${nextKeys.length} 项推荐指标`
        : `已一键关联到紧邻设备「${nearbyBoundDevice.entityLabel}」`,
    );
  };

  const renderNearbyQuickClaimBar = () => {
    if (!nearbyBoundDevice) return null;
    const isAlarmBadge = /故障|告警|报警|异常/.test(`${object.name || ""} ${rawText || ""}`);
    const slotPreviewSummary = isAlarmBadge
      ? "故障时自动显示"
      : virtualSlotKeys.length > 0
        ? virtualSlotKeys.map((k) => k.label || translateTelemetryKeyCn(k.name).label).join(" + ")
        : "直接关联";
    return (
      <div className="flex items-center justify-between gap-2.5 rounded-[10px] border border-amber-400/40 bg-gradient-to-r from-amber-500/14 via-sky-500/12 to-transparent px-3 py-2.5 shadow-[0_4px_14px_rgba(2,6,23,0.28)]">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-[12px] font-semibold text-amber-200">
            <Sparkles size={14} className="shrink-0 text-amber-300" />
            <span className="truncate">紧邻「{nearbyBoundDevice.entityLabel}」</span>
          </div>
          <div className="mt-0.5 truncate text-[11.5px] text-[#b4c8e2]">
            推荐：{slotPreviewSummary}
          </div>
        </div>
        <button
          type="button"
          onClick={handleApplyNearbyQuickClaim}
          className="h-[32px] shrink-0 cursor-pointer rounded-[8px] border border-sky-400/60 bg-sky-500/25 px-3 text-[12px] font-semibold text-white transition hover:border-sky-300 hover:bg-sky-500/35"
        >
          一键认领
        </button>
      </div>
    );
  };

  const renderVisibilityCard = () => {
    if (!activeVisRule && !expandedEffects.visibility) {
      return (
        <button
          type="button"
          onClick={() => setExpandedEffects((prev) => ({ ...prev, visibility: true }))}
          className="flex h-[34px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-[9px] border border-dashed border-[#2c4669] bg-[#0a1424]/80 px-3 text-[12px] font-medium text-[#8fb0d8] transition hover:border-sky-400/55 hover:text-sky-200"
        >
          <Plus size={14} className="shrink-0" />
          添加显隐
        </button>
      );
    }
    return (
      <VisibilityRuleEditor
        rule={activeVisRule}
        metricOptions={buildCleanMetricOptions(activeVisRule?.key || "", elementDefaultEntity?.id)}
        isCurrentlyVisible={isCurrentlyVisibleByRule}
        onChange={(nextRule) => {
          const base = ensureSymbol();
          upsertSymbol(object.id, {
            ...base,
            styleConfig: {
              ...base.styleConfig,
              visibilityRule: nextRule,
            },
          });
          if (!nextRule) {
            setExpandedEffects((prev) => ({ ...prev, visibility: false }));
          }
        }}
      />
    );
  };

  /* ---------------- 数据页：按图元角色提供最轻巧的傻瓜卡片 ---------------- */
  if (tab === "data") {
    // 角色 A：工艺管线（已连设备的管线默认免配自动联动水流！）
    if (object.kind === "pipe") {
      const connectedDevIds = findConnectedDeviceIdsForPipe(object, store.project.objects);
      const connectedBoundLabels = connectedDevIds
        .map((id) => {
          const sym = symbolBindings[id];
          if (!sym) return null;
          const ent = resolveTbTargetEntity(sym.targetDevice, entityAliases, candidates);
          const devObj = store.project.objects.find((o) => o.id === id);
          return ent?.label || sym.targetDevice.label || devObj?.name || null;
        })
        .filter((v): v is string => Boolean(v));

      return (
        <div className="space-y-3.5 pt-1 text-[13.5px]">
          {renderCompactLocalPreview()}

          <div className={NGX_CARD_CLS}>
            {!current && connectedBoundLabels.length > 0 ? (
              <div className="mb-3.5 rounded-[10px] border border-emerald-400/35 bg-emerald-500/12 p-3 text-[13px] text-emerald-200">
                已自动跟随相连设备<strong>「{connectedBoundLabels.join("、")}」</strong>启停水流，无需单独配置。
              </div>
            ) : null}

            <TargetSourceField
              {...sharedEntityScopeProps}
              label="跟随哪台设备启停水流"
              mode={targetSourceMode}
              onModeChange={setTargetSourceMode}
              entityValue={defaultSelectedEntityTarget}
              aliasValue={defaultSelectedAliasTarget}
              entityPlaceholder={
                connectedBoundLabels.length > 0
                  ? `自动跟随：${connectedBoundLabels[0]}`
                  : "选择控制该管线水流的设备..."
              }
              onSelectValue={(val) => {
                const picked = resolveSelectionToAliasId(val);
                if (!picked) return;
                commitSymbol({
                  targetDevice: {
                    type: "entity",
                    entityAliasId: picked.aliasId,
                    label: picked.label,
                  },
                  behavior: {
                    ...current?.behavior,
                    runningState: {
                      action: "GET_TIME_SERIES",
                      getTimeSeries: { key: "running" },
                    },
                  },
                  styleConfig: {
                    ...current?.styleConfig,
                    displayMode: "pipe_flow",
                    stopFlowWhenIdle: true,
                  },
                });
              }}
            />

            {current ? (
              <div className="mt-3 flex items-center justify-between rounded-[9px] border border-[#243b59] bg-[#091322] px-3 py-2.5">
                <span className="text-[13px] font-medium text-[#dce7f7]">设备停机时停止管线流动</span>
                <CapabilitySwitch
                  checked={current.styleConfig?.stopFlowWhenIdle !== false}
                  onChange={(on) =>
                    commitSymbol({
                      styleConfig: { ...current.styleConfig, stopFlowWhenIdle: on },
                    })
                  }
                />
              </div>
            ) : null}

            {/* 工艺管线按运行模式 / 阈值动态换色（冬夏冷热自动换色、水温换色、超压闪红） */}
            <div className="mt-3.5 space-y-2.5 border-t border-[#1e3350] pt-3">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="text-[13px] font-semibold text-white">管线换色</span>
                <div className="flex flex-wrap items-center gap-1">
                  {PIPE_COLOR_PRESETS.map((preset) => {
                    const pipeDk0 = current?.dataKeys?.[0];
                    const isHit =
                      (!preset.dk && !pipeDk0) ||
                      (Boolean(preset.dk) && pipeDk0?.name === preset.dk!.name);
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          if (!preset.dk) {
                            if (!current) return;
                            commitSymbol({
                              dataKeys: [],
                              styleConfig: { ...current.styleConfig, accentColor: undefined },
                            });
                            return;
                          }
                          const base = ensureSymbol();
                          const nextDk: TbDataKey = {
                            ...preset.dk,
                            ...(base.targetDevice.entityAliasId
                              ? { entityAliasId: base.targetDevice.entityAliasId }
                              : {}),
                            thresholds: preset.dk.thresholds?.map((t) => ({ ...t })),
                            ...(preset.dk.valueMap ? { valueMap: { ...preset.dk.valueMap } } : {}),
                          };
                          upsertSymbol(object.id, {
                            ...base,
                            dataKeys: [nextDk],
                            styleConfig: {
                              ...base.styleConfig,
                              displayMode: "pipe_flow",
                              badgePosition: base.styleConfig?.badgePosition ?? "hidden",
                            },
                          });
                        }}
                        className={`h-[25px] cursor-pointer rounded-[6px] border px-2 text-[11px] font-semibold transition ${
                          isHit
                            ? "border-sky-400 bg-sky-500/25 text-white"
                            : "border-[#283f5e] bg-[#0c1728] text-[#9fb5d1] hover:border-sky-400/50 hover:text-white"
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {current?.dataKeys?.[0] ? (
                <div className="space-y-2.5">
                  <div className={NGX_LABEL_CLS}>
                    <span>换色依据指标</span>
                    <NgxSelect
                      value={current.dataKeys[0].name}
                      options={buildCleanMetricOptions(
                        current.dataKeys[0].name,
                        elementDefaultEntity?.id,
                        "不换色",
                      )}
                      searchable
                      searchPlaceholder="搜索工况或温度压力指标..."
                      onChange={(newKey) => {
                        if (!newKey || newKey === "__none__") {
                          commitSymbol({ dataKeys: [] });
                          return;
                        }
                        const hit = backendVars.find((b) => b.key === newKey);
                        const cn = translateTelemetryKeyCn(newKey, hit?.cnName, hit?.defaultUnit);
                        const unit = normalizeUnitCn(hit?.defaultUnit ?? cn.units);
                        commitSlotAt(0, {
                          name: newKey,
                          label: hit?.shortLabel ?? deriveShortSlotLabel(cn.label),
                          type: hit?.sourceType ?? "timeseries",
                          units: unit,
                          decimals: hit?.defaultDecimals ?? 1,
                        });
                      }}
                    />
                  </div>
                  <ThresholdRulesEditor
                    rules={current.dataKeys[0].thresholds}
                    unit={current.dataKeys[0].units || ""}
                    sampleValue={formatSlotPreviewNumber(current.dataKeys[0]).rawNum}
                    onChange={(nextTh) => commitSlotAt(0, { thresholds: nextTh })}
                  />
                  <ValueMapEditor
                    valueMap={current.dataKeys[0].valueMap}
                    thresholds={current.dataKeys[0].thresholds}
                    onChange={(patch) => commitSlotAt(0, patch)}
                  />
                  <div className="flex items-center justify-between rounded-[9px] border border-[#243b59] bg-[#091322] px-3 py-2">
                    <span className="text-[12.5px] text-[#dce7f7]">管线中部同时悬浮显示数值胶囊</span>
                    <CapabilitySwitch
                      checked={current.styleConfig?.badgePosition !== "hidden"}
                      onChange={(showPill) =>
                        commitSymbol({
                          styleConfig: {
                            ...current.styleConfig,
                            badgePosition: showPill ? "inside" : "hidden",
                          },
                        })
                      }
                    />
                  </div>
                </div>
              ) : (
                <p className="text-[12px] text-[#88a1c3]">
                  支持一套图纸冬夏通用：如制冷自动变冰蓝、制热自动变暖橙，或超压告警变红闪烁。
                </p>
              )}
            </div>
          </div>

          {renderVisibilityCard()}
          {renderFormatPainterCard()}

          {current ? (
            <button
              type="button"
              onClick={() => {
                void ngxConfirm({
                  title: "解除指定绑定",
                  message: `确认解除「${object.name || object.id}」的指定绑定并恢复自动跟随？`,
                  confirmText: "解除",
                  danger: true,
                }).then((ok) => { if (ok) removeSymbol(object.id); });
              }}
              className="flex h-[40px] w-full cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-rose-500/40 bg-rose-950/35 text-[13px] font-semibold text-rose-200 transition hover:border-rose-400"
            >
              <Unlink size={16} className="shrink-0" /> 恢复自动跟随 / 解除指定
            </button>
          ) : null}
        </div>
      );
    }

    // 角色 B：风扇/气泡类叠加动画（非液位）
    if (object.kind === "animation" && role === "flow_anim") {
      const underId = findUnderlyingDeviceIdForAnimation(object, store.project.objects);
      const underObj = underId ? store.project.objects.find((o) => o.id === underId) : undefined;
      return (
        <div className="space-y-3.5 pt-1 text-[13.5px]">
          {renderCompactLocalPreview()}
          <div className={NGX_CARD_CLS}>
            {!current && underObj ? (
              <div className="mb-3 rounded-[10px] border border-emerald-400/35 bg-emerald-500/12 p-3 text-[13px] text-emerald-200">
                位于<strong>「{underObj.name || "底层设备"}」</strong>上方，设备停机时将自动暂停动画。
              </div>
            ) : null}
            <TargetSourceField
              {...sharedEntityScopeProps}
              label="指定跟随启停的设备"
              mode={targetSourceMode}
              onModeChange={setTargetSourceMode}
              entityValue={defaultSelectedEntityTarget}
              aliasValue={defaultSelectedAliasTarget}
              entityPlaceholder="选择驱动动画播放的设备..."
              onSelectValue={(val) => {
                const picked = resolveSelectionToAliasId(val);
                if (!picked) return;
                commitSymbol({
                  targetDevice: {
                    type: "entity",
                    entityAliasId: picked.aliasId,
                    label: picked.label,
                  },
                  behavior: {
                    runningState: { action: "GET_TIME_SERIES", getTimeSeries: { key: "running" } },
                  },
                  styleConfig: {
                    ...current?.styleConfig,
                    hideWhenIdle: true,
                  },
                });
              }}
            />
          </div>
          {renderVisibilityCard()}
          {renderFormatPainterCard()}

          {current ? (
            <button
              type="button"
              onClick={() => {
                void ngxConfirm({
                  title: "清空绑定",
                  message: `确认清空「${object.name || object.id}」的绑定配置？`,
                  confirmText: "清空",
                  danger: true,
                }).then((ok) => { if (ok) removeSymbol(object.id); });
              }}
              className="flex h-[40px] w-full cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-rose-500/40 bg-rose-950/35 text-[13px] font-semibold text-rose-200 transition hover:border-rose-400"
            >
              <Unlink size={16} className="shrink-0" /> 清空绑定
            </button>
          ) : null}
        </div>
      );
    }

    // 角色 C：工艺设备图元（选完现场哪台设备，一键自动配齐运行变绿/停机变灰/管线联动/单击控台！）
    if (role === "device") {
      const primaryDk = dataKeys[safeActiveIdx];
      return (
        <div className="space-y-3.5 pt-1 text-[13.5px]">
          {renderCompactLocalPreview()}

          <div className={NGX_CARD_CLS}>
            <TargetSourceField
              {...sharedEntityScopeProps}
              label="这代表现场哪台设备？"
              mode={targetSourceMode}
              onModeChange={setTargetSourceMode}
              entityValue={defaultSelectedEntityTarget}
              aliasValue={defaultSelectedAliasTarget}
              entityPlaceholder="点此选择对应现场设备..."
              onSelectValue={(val) => {
                const picked = resolveSelectionToAliasId(val);
                if (!picked) return;
                const base = ensureSymbol(picked);
                const prevMainAid = base.targetDevice?.entityAliasId;
                const syncedDataKeys = (base.dataKeys ?? []).map((dk) =>
                  !dk.entityAliasId || dk.entityAliasId === prevMainAid
                    ? { ...dk, entityAliasId: picked.aliasId }
                    : dk,
                );
                upsertSymbol(object.id, {
                  ...base,
                  targetDevice: {
                    type: "entity",
                    entityAliasId: picked.aliasId,
                    label: picked.label,
                  },
                  dataKeys: syncedDataKeys,
                  behavior: {
                    runningState: base.behavior?.runningState ?? {
                      action: "GET_TIME_SERIES",
                      getTimeSeries: { key: "running" },
                    },
                    warningState: base.behavior?.warningState ?? {
                      action: "GET_TIME_SERIES",
                      getTimeSeries: { key: "alarm_active" },
                      operator: "gte",
                      compareValue: 1,
                    },
                  },
                  interactions: {
                    ...base.interactions,
                    onClick: base.interactions?.onClick ?? { type: "OPEN_DEVICE_DRAWER" },
                  },
                });
              }}
            />

            <div className={NGX_LABEL_CLS}>
              <span>附加指标</span>
              <NgxSelect
                value={primaryDk?.name || "__none__"}
                options={buildCleanMetricOptions(
                  primaryDk?.name || "",
                  activeSlotEntity?.id ?? elementDefaultEntity?.id,
                  "不显数值",
                )}
                searchable
                searchPlaceholder="搜索指标..."
                onChange={(newKey) => {
                  if (!newKey || newKey === "__none__") {
                    const nextKeys = dataKeys.filter((_, i) => i !== safeActiveIdx);
                    commitSymbol({ dataKeys: nextKeys });
                    setActiveSlotIdx(0);
                    return;
                  }
                  const hit = backendVars.find((b) => b.key === newKey);
                  const cn = translateTelemetryKeyCn(newKey, hit?.cnName, hit?.defaultUnit);
                  const unit = normalizeUnitCn(hit?.defaultUnit ?? cn.units);
                  const sType: TbDataKeyType = hit?.sourceType ?? "timeseries";
                  const dec = hit?.defaultDecimals ?? inferDefaultDecimals(newKey, unit, sType);
                  commitSlotAt(safeActiveIdx, {
                    name: newKey,
                    label: hit?.shortLabel ?? deriveShortSlotLabel(cn.label),
                    type: sType,
                    units: unit,
                    decimals: dec,
                  });
                }}
              />
            </div>

            <div className="mt-3 space-y-2 border-t border-[#1e3350] pt-3">
              <div className="flex items-center justify-between rounded-[9px] border border-[#223854] bg-[#091322] px-3 py-2">
                <div>
                  <div className="text-[13px] font-medium text-white">随启停自动变色并联动管线</div>
                  <div className="text-[11.5px] text-[#849ec0]">开机绿态，停机灰态并停相连水流</div>
                </div>
                <CapabilitySwitch
                  checked={hasRunStateCap}
                  onChange={(on) =>
                    commitSymbol({
                      behavior: {
                        ...current?.behavior,
                        runningState: on
                          ? { action: "GET_TIME_SERIES", getTimeSeries: { key: "running" } }
                          : { action: "DO_NOTHING" },
                      },
                    })
                  }
                />
              </div>

              <div className="flex items-center justify-between rounded-[9px] border border-[#223854] bg-[#091322] px-3 py-2">
                <div>
                  <div className="text-[13px] font-medium text-white">故障告警闪红提示</div>
                  <div className="text-[11.5px] text-[#849ec0]">发生告警时图标自动变红闪烁</div>
                </div>
                <CapabilitySwitch
                  checked={hasAlarmCap}
                  onChange={(on) =>
                    commitSymbol({
                      behavior: {
                        ...current?.behavior,
                        warningState: on
                          ? {
                              action: "GET_TIME_SERIES",
                              getTimeSeries: { key: "alarm_active" },
                              operator: "gte",
                              compareValue: 1,
                            }
                          : { action: "DO_NOTHING" },
                      },
                    })
                  }
                />
              </div>
            </div>

            {primaryDk ? (
              <div className="mt-2.5 space-y-2.5">
                <ThresholdRulesEditor
                  rules={primaryDk.thresholds}
                  unit={primaryDk.units || ""}
                  sampleValue={formatSlotPreviewNumber(primaryDk).rawNum}
                  onChange={(nextTh) => commitSlotAt(safeActiveIdx, { thresholds: nextTh })}
                />
                <ValueMapEditor
                  valueMap={primaryDk.valueMap}
                  thresholds={primaryDk.thresholds}
                  onChange={(patch) => commitSlotAt(safeActiveIdx, patch)}
                />
                <div>
                  <button
                    type="button"
                    onClick={() => setFormatExpanded((v) => !v)}
                    className="flex w-full cursor-pointer items-center justify-between rounded-[8px] px-1 py-1.5 text-[12.5px] font-medium text-sky-300 transition hover:text-sky-200"
                  >
                    <span>显示格式</span>
                    <ChevronDown
                      size={16}
                      className={`shrink-0 transition-transform ${formatExpanded ? "rotate-180" : ""}`}
                    />
                  </button>
                  {formatExpanded ? (
                    <div className="mt-2 space-y-2.5 rounded-[10px] border border-[#223854] bg-[#091322] p-3">
                      <div className="grid grid-cols-2 gap-2.5">
                        <label className="flex flex-col gap-1">
                          <span className="text-[12px] text-[#9fb5d1]">指标简称</span>
                          <input
                            type="text"
                            value={primaryDk.label ?? ""}
                            onChange={(e) => commitSlotAt(safeActiveIdx, { label: e.target.value })}
                            className={NGX_INPUT_CLS}
                          />
                        </label>
                        <div className="flex flex-col gap-1">
                          <span className="text-[12px] text-[#9fb5d1]">单位</span>
                          <NgxSelect
                            value={normalizeUnitCn(primaryDk.units)}
                            options={buildUnitOptionsWithCurrent(primaryDk.units)}
                            searchable
                            searchPlaceholder="搜索常用单位..."
                            onChange={(val) => commitSlotAt(safeActiveIdx, { units: val })}
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-4 gap-1.5">
                        {DECIMALS_PILLS.map((dp) => (
                          <button
                            key={dp.value}
                            type="button"
                            onClick={() => commitSlotAt(safeActiveIdx, { decimals: dp.value })}
                            className={`h-[34px] cursor-pointer rounded-[8px] border text-[12px] font-semibold transition ${
                              (primaryDk.decimals ?? 1) === dp.value
                                ? "border-sky-400 bg-sky-500/25 text-white"
                                : "border-[#283f5e] bg-[#0c1728] text-[#9fb5d1]"
                            }`}
                          >
                            {dp.label}
                          </button>
                        ))}
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {DISPLAY_STYLE_PILLS.slice(0, 2).map((st) => (
                          <button
                            key={st.value}
                            type="button"
                            onClick={() =>
                              commitSymbol({
                                styleConfig: { ...current?.styleConfig, displayMode: st.value },
                              })
                            }
                            className={`h-[34px] cursor-pointer rounded-[8px] border text-[12px] font-semibold transition ${
                              curDisplayMode === st.value
                                ? "border-sky-400 bg-sky-500/25 text-white"
                                : "border-[#283f5e] bg-[#0c1728] text-[#9fb5d1]"
                            }`}
                          >
                            {st.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>

          {renderVisibilityCard()}
          {renderFormatPainterCard()}

          {current ? (
            <button
              type="button"
              onClick={() => {
                void ngxConfirm({
                  title: "清空绑定",
                  message: `确认清空「${object.name || object.id}」的设备绑定？`,
                  confirmText: "清空",
                  danger: true,
                }).then((ok) => { if (ok) removeSymbol(object.id); });
              }}
              className="flex h-[40px] w-full cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-rose-500/40 bg-rose-950/35 text-[13px] font-semibold text-rose-200 transition hover:border-rose-400"
            >
              <Unlink size={16} className="shrink-0" /> 清空该设备绑定
            </button>
          ) : null}
        </div>
      );
    }

    // 角色 D：数字卡片 / 文本 / 液位动画 / 按钮组件 —— 极简两步中文填空！
    const slotItem = activePreviewSlot ?? {
      dk: virtualSlotKeys[0] ?? {
        name: "outlet_water_temp_c",
        label: rawText || "数据",
        type: "timeseries" as const,
        units: "℃",
        decimals: 1,
      },
      isVirtual: true,
    };

    const hasThresholds = (slotItem.dk.thresholds?.length ?? 0) > 0;
    const hasValueMap = Object.keys(slotItem.dk.valueMap ?? {}).length > 0;
    const showThresholdEditor = hasThresholds || expandedEffects.threshold;
    const showValueMapEditor = role !== "level_anim" && (hasValueMap || expandedEffects.valueMap);
    const showVisibilityEditor = Boolean(activeVisRule) || expandedEffects.visibility;
    const quickPickPills = buildRecommendedMetricPills(
      activeSlotEntity?.id,
      parsedTextSlots[safeActiveIdx]?.suggestedKey,
      parsedTextSlots[safeActiveIdx]?.unit || slotItem.dk.units,
    );

    const applyMetricKey = (newKey: string) => {
      if (!newKey) return;
      const hit = backendVars.find((b) => b.key === newKey);
      const cn = translateTelemetryKeyCn(newKey, hit?.cnName, hit?.defaultUnit);
      const unit =
        role === "level_anim"
          ? "%"
          : normalizeUnitCn(hit?.defaultUnit ?? cn.units);
      const sType: TbDataKeyType = hit?.sourceType ?? "timeseries";
      const dec = hit?.defaultDecimals ?? inferDefaultDecimals(newKey, unit, sType);
      const extractedSlot = parsedTextSlots[safeActiveIdx];
      const keepTemplatePrefix =
        slotItem.isVirtual && Boolean(extractedSlot?.prefixLabel);
      const nextLabel = keepTemplatePrefix
        ? extractedSlot!.prefixLabel
        : slotItem.dk.label || hit?.shortLabel || deriveShortSlotLabel(cn.label);
      commitSlotAt(safeActiveIdx, {
        name: newKey,
        label: nextLabel,
        type: sType,
        units: unit,
        decimals: dec,
      });
    };

    return (
      <div className="space-y-2.5 pt-0.5 text-[13.5px]">
        {renderCompactLocalPreview()}
        {renderNearbyQuickClaimBar()}

        {role === "button_ui" && !rawText ? (
          <div className="rounded-[10px] border border-sky-400/30 bg-sky-500/10 px-3.5 py-2.5 text-[12.5px] text-sky-200">
            提示：按钮/开关可直接切到上方<strong>「动作」</strong>页绑定画面跳转或设备启停。
          </div>
        ) : null}

        <div className={NGX_CARD_CLS}>
          <div className="mb-2 flex items-center justify-between">
            <strong className="text-[14.5px] font-semibold text-white">
              {role === "level_anim"
                ? "液位数据来源"
                : previewSlots.length > 1
                  ? `绑定第 ${safeActiveIdx + 1} 个数值（${slotItem.dk.label || "槽位"}）`
                  : "数据绑定"}
            </strong>
            {!slotItem.isVirtual && dataKeys.length > 1 ? (
              <button
                type="button"
                onClick={() => {
                  const nextList = dataKeys.filter((_, i) => i !== safeActiveIdx);
                  commitSymbol({ dataKeys: nextList });
                  setActiveSlotIdx(0);
                }}
                className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-rose-500/35 bg-rose-500/15 px-2 py-0.5 text-[11.5px] text-rose-200"
              >
                <Trash2 size={14} className="shrink-0" /> 移除
              </button>
            ) : null}
          </div>

          <TargetSourceField
            {...sharedEntityScopeProps}
            label="关联设备"
            mode={targetSourceMode}
            onModeChange={setTargetSourceMode}
            entityValue={activeSlotEntityTargetValue}
            aliasValue={activeSlotAliasTargetValue}
            entityPlaceholder="选择数据所属现场设备..."
            onSelectValue={(val) => {
              const picked = resolveSelectionToAliasId(val);
              if (!picked) return;
              const shouldSyncMain =
                safeActiveIdx === 0 || !current?.targetDevice?.entityAliasId;
              commitSlotAt(
                safeActiveIdx,
                { entityAliasId: picked.aliasId },
                shouldSyncMain ? picked : undefined,
              );
            }}
          />

          {/* 映射实时变量点表 */}
          <div className={NGX_LABEL_CLS}>
            <span>{role === "level_anim" ? "液位指标" : "实时测点"}</span>
            {quickPickPills.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5 pb-0.5">
                {quickPickPills.map((pill) => {
                  const isHit = slotItem.dk.name === pill.key && !slotItem.isVirtual;
                  return (
                    <button
                      key={pill.key}
                      type="button"
                      onClick={() => applyMetricKey(pill.key)}
                      className={`inline-flex h-[26px] cursor-pointer items-center gap-1 rounded-full border px-2.5 text-[11.5px] font-medium transition ${
                        isHit
                          ? "border-sky-400 bg-sky-500/28 text-white"
                          : "border-[#273f5e] bg-[#0a1526] text-[#a9c2e0] hover:border-sky-400/55 hover:text-white"
                      }`}
                    >
                      <span>{pill.label}</span>
                      {pill.liveText ? (
                        <span className="font-mono text-[10.5px] text-emerald-300">{pill.liveText}</span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            ) : null}
            <NgxSelect
              value={slotItem.dk.name}
              options={buildCleanMetricOptions(slotItem.dk.name, activeSlotEntity?.id)}
              searchable
              searchPlaceholder="搜索指标..."
              onChange={applyMetricKey}
            />
          </div>

          {/* 3. 低频高级效果按需折叠成单行轻胶囊，首屏一屏到底零压迫感 */}
          <div className="mt-2 border-t border-[#1e3350] pt-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  setExpandedEffects((prev) => ({ ...prev, threshold: !showThresholdEditor }))
                }
                className={`inline-flex h-[27px] cursor-pointer items-center gap-1 rounded-full border px-2.5 text-[11.5px] font-medium transition ${
                  hasThresholds
                    ? "border-sky-400/60 bg-sky-500/20 text-sky-100"
                    : showThresholdEditor
                      ? "border-sky-400/45 bg-sky-500/12 text-sky-200"
                      : "border-[#273e5c] bg-[#0a1424] text-[#9bb4d4] hover:border-sky-400/50 hover:text-white"
                }`}
              >
                {hasThresholds ? `● 越限变色(${slotItem.dk.thresholds!.length})` : "+ 越限变色"}
              </button>
              {role !== "level_anim" ? (
                <button
                  type="button"
                  onClick={() =>
                    setExpandedEffects((prev) => ({ ...prev, valueMap: !showValueMapEditor }))
                  }
                  className={`inline-flex h-[27px] cursor-pointer items-center gap-1 rounded-full border px-2.5 text-[11.5px] font-medium transition ${
                    hasValueMap
                      ? "border-sky-400/60 bg-sky-500/20 text-sky-100"
                      : showValueMapEditor
                        ? "border-sky-400/45 bg-sky-500/12 text-sky-200"
                        : "border-[#273e5c] bg-[#0a1424] text-[#9bb4d4] hover:border-sky-400/50 hover:text-white"
                  }`}
                >
                  {hasValueMap
                    ? `● 状态文字(${Object.keys(slotItem.dk.valueMap ?? {}).length})`
                    : "+ 状态文字"}
                </button>
              ) : null}
              <button
                type="button"
                onClick={() =>
                  setExpandedEffects((prev) => ({ ...prev, visibility: !showVisibilityEditor }))
                }
                className={`inline-flex h-[27px] cursor-pointer items-center gap-1 rounded-full border px-2.5 text-[11.5px] font-medium transition ${
                  activeVisRule
                    ? "border-sky-400/60 bg-sky-500/20 text-sky-100"
                    : showVisibilityEditor
                      ? "border-sky-400/45 bg-sky-500/12 text-sky-200"
                      : "border-[#273e5c] bg-[#0a1424] text-[#9bb4d4] hover:border-sky-400/50 hover:text-white"
                }`}
              >
                {activeVisRule ? "● 条件显隐" : "+ 条件显隐"}
              </button>
              <button
                type="button"
                onClick={() => setFormatExpanded((v) => !v)}
                className={`inline-flex h-[27px] cursor-pointer items-center gap-1 rounded-full border px-2.5 text-[11.5px] font-medium transition ${
                  !slotItem.isVirtual &&
                  Boolean(slotItem.dk.units || slotItem.dk.decimals !== undefined || slotItem.dk.label)
                    ? "border-sky-400/60 bg-sky-500/20 text-sky-100"
                    : formatExpanded
                      ? "border-sky-400/45 bg-sky-500/12 text-sky-200"
                      : "border-[#273e5c] bg-[#0a1424] text-[#9bb4d4] hover:border-sky-400/50 hover:text-white"
                }`}
              >
                {!slotItem.isVirtual && Boolean(slotItem.dk.units || slotItem.dk.decimals !== undefined)
                  ? `● 单位/小数(${slotItem.dk.units || "无"}·${slotItem.dk.decimals ?? 1}位)`
                  : "+ 单位/小数"}
              </button>
            </div>

            {showThresholdEditor || showValueMapEditor ? (
              <div className="mt-2.5 space-y-2.5">
                {showThresholdEditor ? (
                  <ThresholdRulesEditor
                    rules={slotItem.dk.thresholds}
                    unit={slotItem.dk.units || ""}
                    sampleValue={parsedTextSlots[safeActiveIdx]?.sampleNum}
                    onChange={(nextTh) => commitSlotAt(safeActiveIdx, { thresholds: nextTh })}
                  />
                ) : null}
                {showValueMapEditor ? (
                  <ValueMapEditor
                    valueMap={slotItem.dk.valueMap}
                    thresholds={slotItem.dk.thresholds}
                    onChange={(patch) => commitSlotAt(safeActiveIdx, patch)}
                  />
                ) : null}
              </div>
            ) : null}

            {formatExpanded ? (
              <div className="mt-2.5 space-y-3 rounded-[10px] border border-[#223854] bg-[#091322] p-3">
                <div className="grid grid-cols-[1.1fr_1fr] gap-2.5">
                  <label className="flex flex-col gap-1">
                    <span className="text-[12px] text-[#9fb5d1]">前缀文字</span>
                    <input
                      type="text"
                      value={slotItem.dk.label ?? ""}
                      placeholder="保留原文字"
                      onChange={(e) => commitSlotAt(safeActiveIdx, { label: e.target.value })}
                      className={NGX_INPUT_CLS}
                    />
                  </label>
                  <div className="flex flex-col gap-1">
                    <span className="text-[12px] text-[#9fb5d1]">常用单位</span>
                    <NgxSelect
                      value={normalizeUnitCn(slotItem.dk.units)}
                      options={buildUnitOptionsWithCurrent(slotItem.dk.units)}
                      searchable
                      searchPlaceholder="搜索单位..."
                      onChange={(val) => commitSlotAt(safeActiveIdx, { units: val })}
                    />
                  </div>
                </div>

                <label className="flex flex-col gap-1">
                  <span className="text-[12px] text-[#9fb5d1]">自定义单位</span>
                  <input
                    type="text"
                    value={slotItem.dk.units ?? ""}
                    placeholder="可直接输入任意单位，留空为无单位"
                    onChange={(e) => commitSlotAt(safeActiveIdx, { units: e.target.value })}
                    className={NGX_INPUT_CLS}
                  />
                </label>

                <div>
                  <div className="mb-1.5 text-[12px] text-[#9fb5d1]">小数位</div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {DECIMALS_PILLS.map((dp) => (
                      <button
                        key={dp.value}
                        type="button"
                        onClick={() => commitSlotAt(safeActiveIdx, { decimals: dp.value })}
                        className={`h-[34px] cursor-pointer rounded-[8px] border text-[12px] font-semibold transition ${
                          (slotItem.dk.decimals ?? 1) === dp.value
                            ? "border-sky-400 bg-sky-500/25 text-white"
                            : "border-[#283f5e] bg-[#0c1728] text-[#9fb5d1]"
                        }`}
                      >
                        {dp.label}
                      </button>
                    ))}
                  </div>
                </div>

                {role !== "level_anim" && object.kind !== "text" ? (
                  <div>
                    <div className="mb-1.5 text-[12px] text-[#9fb5d1]">画布呈现方式</div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {DISPLAY_STYLE_PILLS.map((st) => (
                        <button
                          key={st.value}
                          type="button"
                          onClick={() =>
                            commitSymbol({
                              styleConfig: { ...current?.styleConfig, displayMode: st.value },
                            })
                          }
                          className={`h-[34px] cursor-pointer rounded-[8px] border text-[12px] font-semibold transition ${
                            curDisplayMode === st.value
                              ? "border-sky-400 bg-sky-500/25 text-white"
                              : "border-[#283f5e] bg-[#0c1728] text-[#9fb5d1]"
                          }`}
                        >
                          {st.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>

        {showVisibilityEditor ? renderVisibilityCard() : null}
        {renderFormatPainterCard()}

        {current ? (
          <button
            type="button"
            onClick={() => {
              void ngxConfirm({
                title: "清空绑定",
                message: `确认清空「${object.name || object.id}」的绑定配置？`,
                confirmText: "清空",
                danger: true,
              }).then((ok) => { if (ok) removeSymbol(object.id); });
            }}
            className="flex h-[40px] w-full cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-rose-500/40 bg-rose-950/35 text-[13px] font-semibold text-rose-200 transition hover:border-rose-400"
          >
            <Unlink size={16} className="shrink-0" /> 清空该元素绑定
          </button>
        ) : null}
      </div>
    );
  }

  /* ---------------- 动作页：直接选目标设备或跳转画面 ---------------- */
  const updateAction = (nextAct: TbElementInteraction) => {
    const base = ensureSymbol();
    commitSymbol({
      interactions: {
        ...base.interactions,
        [actionTriggerTab]: nextAct,
      },
    });
  };

  const selectSimpleActionKind = (kind: SimpleActionKind) => {
    if (kind === "none") {
      updateAction({ type: "NONE" });
    } else if (kind === "drawer") {
      updateAction({ type: "OPEN_DEVICE_DRAWER" });
    } else if (kind === "jump") {
      const firstScreen = jumpScreens[0];
      updateAction({
        type: "NAVIGATE_SCREEN",
        targetScreenId: actObj.targetScreenId || firstScreen?.id || "",
        targetScreenKind: actObj.targetScreenKind || firstScreen?.screenKind || "3d",
        ...(firstScreen?.title ? { targetScreenTitle: firstScreen.title } : {}),
      });
    } else if (kind === "switch") {
      updateAction({
        type: "EXECUTE_RPC",
        rpcMethod: "setSystemPower",
        paramMode: "toggle",
        toggleKey: "running",
        confirmText: "确认下发远程启停控制指令吗？",
      });
    } else if (kind === "setpoint") {
      const p = SETPOINT_PRESETS[0]!;
      updateAction({
        type: "EXECUTE_RPC",
        rpcMethod: "setSetpoint",
        paramMode: "prompt_input",
        promptLabel: p.promptLabel,
        promptUnit: p.promptUnit,
        promptMin: p.promptMin,
        promptMax: p.promptMax,
      });
    }
  };

  const activeSwitchSubId = (() => {
    if (actObj.paramMode === "toggle") return "toggle";
    if (actObj.rpcMethod === "stop" || actObj.rpcParamsJson?.includes("0")) return "stop";
    if (actObj.rpcMethod === "resetFault") return "reset";
    return "start";
  })();

  const activeSetpointId = (() => {
    const u = normalizeUnitCn(actObj.promptUnit);
    if (u === "赫兹") return "freq";
    if (u === "%") return "valve";
    if ((actObj.promptMin ?? 5) >= 25) return "heat";
    return "cool";
  })();

  const boundActionDeviceLabel = elementDefaultEntity?.label || current?.targetDevice?.label || "";
  const needsActionDevicePicker =
    curActionKind !== "jump" &&
    curActionKind !== "none" &&
    (!boundActionDeviceLabel || actionDeviceOverrideOpen);

  return (
    <div className="space-y-3 pt-1 text-[13.5px]">
      {renderCompactLocalPreview()}

      <div className={NGX_CARD_CLS}>
        <div className="mb-3 flex items-center justify-between gap-2">
          <strong className="text-[14px] font-semibold text-white">点击交互动作</strong>
          <div className="inline-flex items-center gap-0.5 rounded-[8px] border border-[#263d5b] bg-[#091322] p-0.5">
            <button
              type="button"
              onClick={() => setActionTriggerTab("onClick")}
              className={`h-[26px] cursor-pointer rounded-[6px] px-2.5 text-[11.5px] font-semibold transition-all ${
                actionTriggerTab === "onClick"
                  ? "bg-gradient-to-b from-sky-500 to-sky-600 text-white shadow"
                  : "text-[#9fb5d1] hover:text-white"
              }`}
            >
              单击时
            </button>
            <button
              type="button"
              onClick={() => setActionTriggerTab("onDoubleClick")}
              className={`h-[26px] cursor-pointer rounded-[6px] px-2.5 text-[11.5px] font-semibold transition-all ${
                actionTriggerTab === "onDoubleClick"
                  ? "bg-gradient-to-b from-sky-500 to-sky-600 text-white shadow"
                  : "text-[#9fb5d1] hover:text-white"
              }`}
            >
              双击时
            </button>
          </div>
        </div>

        {/* 自动复用「数据」页已绑定的设备，免去二次选设备；未绑设备或点击「改选」时再展开 */}
        {curActionKind !== "jump" && curActionKind !== "none" ? (
          boundActionDeviceLabel && !needsActionDevicePicker ? (
            <div className="mb-3 flex items-center justify-between gap-2 rounded-[9px] border border-[#223957] bg-[#091322] px-3 py-2 text-[12px]">
              <span className="truncate text-[#a7c0de]">
                受控设备：<strong className="font-semibold text-sky-200">{boundActionDeviceLabel}</strong>
                <span className="ml-1.5 text-[11px] text-emerald-300/90">复用</span>
              </span>
              <button
                type="button"
                onClick={() => setActionDeviceOverrideOpen(true)}
                className="shrink-0 cursor-pointer text-[11.5px] font-medium text-[#7b99be] transition hover:text-sky-300"
              >
                改选
              </button>
            </div>
          ) : (
            <div className="mb-3 rounded-[9px] border border-[#223957] bg-[#091322] p-2.5">
              <TargetSourceField
                {...sharedEntityScopeProps}
                label="选择受控设备"
                mode={targetSourceMode}
                onModeChange={setTargetSourceMode}
                entityValue={defaultSelectedEntityTarget}
                aliasValue={defaultSelectedAliasTarget}
                entityPlaceholder="选择受控现场设备..."
                onSelectValue={(val) => {
                  const picked = resolveSelectionToAliasId(val);
                  if (!picked) return;
                  commitSymbol({
                    targetDevice: {
                      type: "entity",
                      entityAliasId: picked.aliasId,
                      label: picked.label,
                    },
                  });
                  setActionDeviceOverrideOpen(false);
                }}
              />
            </div>
          )
        ) : null}

        <div className="space-y-2">
          {ACTION_CARDS.map((card) => {
            const isControlCard = card.kind === "switch";
            const selected = isControlCard
              ? curActionKind === "switch" || curActionKind === "setpoint"
              : curActionKind === card.kind;
            return (
              <div
                key={card.kind}
                className={`rounded-[10px] border transition-all ${
                  selected
                    ? "border-sky-400 bg-[#0e2744] shadow-[0_0_0_1px_rgba(56,189,248,0.25)]"
                    : "border-[#253b59] bg-[#0b1525] hover:border-[#3e618d]"
                }`}
              >
                <button
                  type="button"
                  onClick={() => selectSimpleActionKind(selected ? "none" : card.kind)}
                  className="flex w-full cursor-pointer items-center justify-between gap-3 px-3 py-2.5 text-left"
                >
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`grid h-9 w-9 shrink-0 place-items-center rounded-[8px] border ${
                        selected
                          ? "border-sky-400/50 bg-sky-500/22 text-sky-200"
                          : "border-[#263d5b] bg-[#101e33] text-[#8ea8cb]"
                      }`}
                    >
                      <EnergyGlyph name={card.glyph} size={19} className="shrink-0" />
                    </div>
                    <div>
                      <div className="text-[13.5px] font-semibold text-white">{card.title}</div>
                      <div className="text-[12px] text-[#8ea8cb]">{card.desc}</div>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      selected
                        ? "bg-sky-500/28 text-sky-100"
                        : "bg-[#122238] text-[#7893b6]"
                    }`}
                  >
                    {selected ? "已开启" : "开启"}
                  </span>
                </button>

                {selected && card.kind === "jump" ? (
                  <div className="border-t border-[#1f3654] px-3 pt-2.5 pb-3">
                    <NgxSelect
                      value={actObj.targetScreenId ?? ""}
                      options={jumpScreenOptions}
                      placeholder="选择要跳转的大屏..."
                      searchPlaceholder="搜索大屏名称..."
                      onChange={(val) => {
                        const hit = jumpScreens.find((s) => s.id === val);
                        updateAction({
                          ...actObj,
                          type: "NAVIGATE_SCREEN",
                          targetScreenId: val,
                          targetScreenKind: hit?.screenKind ?? "3d",
                          ...(hit?.title ? { targetScreenTitle: hit?.title } : {}),
                        });
                      }}
                    />
                  </div>
                ) : null}

                {selected && isControlCard ? (
                  <div className="space-y-2.5 border-t border-[#1f3654] px-3 pt-2.5 pb-3">
                    <div className="grid grid-cols-2 gap-1 rounded-[8px] border border-[#233a57] bg-[#081220] p-0.5 text-[12px]">
                      <button
                        type="button"
                        onClick={() => selectSimpleActionKind("switch")}
                        className={`h-[28px] cursor-pointer rounded-[6px] font-semibold transition ${
                          curActionKind === "switch"
                            ? "bg-sky-500/28 text-white"
                            : "text-[#8fa8c9] hover:text-white"
                        }`}
                      >
                        远程开关机
                      </button>
                      <button
                        type="button"
                        onClick={() => selectSimpleActionKind("setpoint")}
                        className={`h-[28px] cursor-pointer rounded-[6px] font-semibold transition ${
                          curActionKind === "setpoint"
                            ? "bg-sky-500/28 text-white"
                            : "text-[#8fa8c9] hover:text-white"
                        }`}
                      >
                        弹窗调参
                      </button>
                    </div>

                    {curActionKind === "switch" ? (
                      <>
                        <div className="grid grid-cols-2 gap-1.5">
                          {SWITCH_SUB_MODES.map((sm) => {
                            const isSub = activeSwitchSubId === sm.id;
                            return (
                              <button
                                key={sm.id}
                                type="button"
                                onClick={() =>
                                  updateAction({
                                    ...actObj,
                                    type: "EXECUTE_RPC",
                                    rpcMethod: sm.method,
                                    paramMode: sm.paramMode,
                                    ...(sm.paramsJson ? { rpcParamsJson: sm.paramsJson } : {}),
                                    toggleKey: "running",
                                  })
                                }
                                className={`h-[34px] cursor-pointer rounded-[8px] border text-[12.5px] font-semibold transition ${
                                  isSub
                                    ? "border-sky-400 bg-sky-500/25 text-white"
                                    : "border-[#283f5e] bg-[#091322] text-[#9fb5d1]"
                                }`}
                              >
                                {sm.label}
                              </button>
                            );
                          })}
                        </div>
                        <label className="flex cursor-pointer items-center justify-between rounded-[8px] border border-[#243b59] bg-[#091322] px-3 py-2 text-[12.5px] text-[#dce7f7]">
                          <span>下发前弹窗二次确认</span>
                          <CapabilitySwitch
                            checked={Boolean(actObj.confirmText)}
                            onChange={(on) =>
                              updateAction({
                                ...actObj,
                                confirmText: on ? "确认下发远程控制指令吗？" : "",
                              })
                            }
                          />
                        </label>
                      </>
                    ) : (
                      <div className="grid grid-cols-2 gap-1.5">
                        {SETPOINT_PRESETS.map((sp) => {
                          const isSp = activeSetpointId === sp.id;
                          return (
                            <button
                              key={sp.id}
                              type="button"
                              onClick={() =>
                                updateAction({
                                  type: "EXECUTE_RPC",
                                  rpcMethod: "setSetpoint",
                                  paramMode: "prompt_input",
                                  promptLabel: sp.promptLabel,
                                  promptUnit: sp.promptUnit,
                                  promptMin: sp.promptMin,
                                  promptMax: sp.promptMax,
                                })
                              }
                              className={`h-[34px] cursor-pointer rounded-[8px] border px-2 text-[12px] font-semibold transition ${
                                isSp
                                  ? "border-sky-400 bg-sky-500/25 text-white"
                                  : "border-[#283f5e] bg-[#091322] text-[#9fb5d1]"
                              }`}
                            >
                              {sp.label}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>

        {curActionKind !== "none" ? (
          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                dispatchHmiElementInteraction(object.id, object.name || "", actionTriggerTab)
              }
              className="flex h-[38px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-[9px] border border-emerald-400/50 bg-gradient-to-b from-emerald-500/28 to-teal-600/20 text-[13px] font-semibold text-white transition hover:border-emerald-300"
            >
              <Play size={16} className="shrink-0" /> 立即测试动作
            </button>
            <button
              type="button"
              onClick={() => selectSimpleActionKind("none")}
              className="h-[38px] shrink-0 cursor-pointer rounded-[9px] border border-[#2a4263] bg-[#0c1728] px-3 text-[12.5px] font-medium text-[#9fb5d1] transition hover:border-rose-400/50 hover:text-rose-200"
            >
              关闭动作
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
