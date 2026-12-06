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
} from "@idt/data-adapter";
import type { SgueObject } from "@idt/hmi-core/model";
import { uiRenderHref } from "@idt/hmi-core/ui-render";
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
  fetchEntityAvailableDataKeys,
  fetchMetricsDictionaryEntries,
  fetchPlatformSites,
  fetchScopedPlatformAlarms,
  fetchScopedPlatformAssets,
  fetchScopedPlatformDevices,
  listJumpableScreens,
  normalizeUnitCn,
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
  autoMatchProjectBindings,
  classifyHmiObjectRole,
  extractNumericSlotsFromText,
  findConnectedDeviceIdsForPipe,
  findUnderlyingDeviceIdForAnimation,
  isPrimaryBindableTarget,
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
  { key: "online_slaves", cnName: "在线从站数", shortLabel: "从站", defaultUnit: "台", defaultDecimals: 0, sourceType: "timeseries", origin: "dictionary", sample: 9 },
  { key: "active_alarm_count", cnName: "活跃告警数", shortLabel: "活跃告警", defaultUnit: "条", defaultDecimals: 0, sourceType: "alarm", origin: "dictionary", sample: 0 },
];

const UNIT_SELECT_OPTIONS: readonly NgxSelectOption[] = [
  { value: "", label: "无单位" },
  { value: "℃", label: "℃（摄氏度）" },
  { value: "千瓦", label: "千瓦 (kW)" },
  { value: "千瓦时", label: "千瓦时 (kWh)" },
  { value: "赫兹", label: "赫兹 (Hz)" },
  { value: "%", label: "%（百分比）" },
  { value: "千帕", label: "千帕 (kPa)" },
  { value: "兆帕", label: "兆帕 (MPa)" },
  { value: "巴", label: "巴 (bar)" },
  { value: "方/时", label: "方/时 (m³/h)" },
  { value: "伏", label: "伏 (V)" },
  { value: "安", label: "安 (A)" },
  { value: "台", label: "台" },
  { value: "条", label: "条" },
];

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

const ALARM_THRESHOLD_PILLS: ReadonlyArray<{
  id: string;
  label: string;
  value?: number;
}> = [
  { id: "none", label: "按设备告警" },
  { id: "12", label: "≥ 12 变红", value: 12 },
  { id: "50", label: "≥ 50 变红", value: 50 },
  { id: "85", label: "≥ 85 变红", value: 85 },
];

type SimpleActionKind = "drawer" | "jump" | "switch" | "setpoint" | "none";

const ACTION_CARDS: ReadonlyArray<{
  kind: SimpleActionKind;
  title: string;
  desc: string;
  glyph: string;
}> = [
  { kind: "drawer", title: "打开设备控台", desc: "查看实时参数与启停面板", glyph: "scada" },
  { kind: "jump", title: "跳转关联大屏", desc: "切换至其他三维或二维画面", glyph: "network-topology" },
  { kind: "switch", title: "远程启停控制", desc: "下发开机、停机或启停切换", glyph: "power" },
  { kind: "setpoint", title: "弹窗调节参数", desc: "设定目标温度、频率或开度", glyph: "temperature" },
  { kind: "none", title: "无动作", desc: "仅做画面展示，点击不响应", glyph: "ban" },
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
  { id: "freq", label: "水泵频率 (25~50赫兹)", promptLabel: "水泵目标运行频率", promptUnit: "赫兹", promptMin: 25, promptMax: 50 },
  { id: "valve", label: "阀门开度 (0~100%)", promptLabel: "电动阀门目标开度", promptUnit: "%", promptMin: 0, promptMax: 100 },
];

const ACTION_BADGE_CN: Record<string, string> = {
  OPEN_DEVICE_DRAWER: "控台",
  EXECUTE_RPC: "控制",
  WRITE_ATTRIBUTE: "调参",
  NAVIGATE_SCREEN: "跳转",
  OPEN_URL: "页面",
};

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
  entityOptions: readonly NgxSelectOption[];
  aliasOptions: readonly NgxSelectOption[];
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
  entityOptions,
  aliasOptions,
  hasAliases,
  entityPlaceholder,
  onSelectValue,
  onOpenAliasModal,
}: TargetSourceFieldProps) {
  return (
    <div className={NGX_LABEL_CLS}>
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-[12.5px] font-medium text-[#9fb5d1]">{label}</span>
        <div className="flex shrink-0 items-center gap-1.5">
          <div
            role="tablist"
            aria-label="切换实体或别名"
            className="inline-flex items-center gap-0.5 rounded-[8px] border border-[#243b58] bg-[#08111f] p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "entity"}
              onClick={() => onModeChange("entity")}
              className={`h-[24px] cursor-pointer rounded-[6px] px-2.5 text-[11.5px] font-semibold transition-all ${
                mode === "entity"
                  ? "bg-gradient-to-b from-sky-500 to-sky-600 text-white shadow-sm"
                  : "text-[#8ea8cb] hover:text-white"
              }`}
            >
              实体
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "alias"}
              onClick={() => onModeChange("alias")}
              className={`h-[24px] cursor-pointer rounded-[6px] px-2.5 text-[11.5px] font-semibold transition-all ${
                mode === "alias"
                  ? "bg-gradient-to-b from-sky-500 to-sky-600 text-white shadow-sm"
                  : "text-[#8ea8cb] hover:text-white"
              }`}
            >
              别名
            </button>
          </div>
          {mode === "alias" ? (
            <button
              type="button"
              onClick={onOpenAliasModal}
              className="h-[26px] cursor-pointer rounded-[7px] border border-sky-400/35 bg-sky-500/12 px-2 text-[11.5px] font-medium text-sky-200 transition hover:border-sky-300 hover:bg-sky-500/20"
            >
              管理
            </button>
          ) : null}
        </div>
      </div>
      <NgxSelect
        value={mode === "entity" ? entityValue : aliasValue}
        options={mode === "entity" ? entityOptions : aliasOptions}
        searchable
        placeholder={mode === "entity" ? entityPlaceholder : "选择可复用的实体别名..."}
        searchPlaceholder={mode === "entity" ? "搜索现场设备或分区名称..." : "搜索实体别名..."}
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

export interface ElementBindingInspectorProps {
  object: SgueObject | undefined;
  tab: "data" | "action";
  onOpenAliasModal: () => void;
  onSelectObjectId: (id: string) => void;
}

export function ElementDataAndActionTabs({
  object,
  tab,
  onOpenAliasModal,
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
  const [alarms, setAlarms] = useState<TbPlatformAlarm[]>([]);
  const [backendVars, setBackendVars] = useState<BackendVarOption[]>([...FALLBACK_BACKEND_VARS]);
  const [jumpScreens, setJumpScreens] = useState<JumpableScreenOption[]>([]);
  const [actionTriggerTab, setActionTriggerTab] = useState<"onClick" | "onDoubleClick">("onClick");
  const [previewState, setPreviewState] = useState<"running" | "idle" | "alarm">("running");
  const [activeSlotIdx, setActiveSlotIdx] = useState<number>(0);
  const [formatExpanded, setFormatExpanded] = useState<boolean>(false);
  const [listFilter, setListFilter] = useState<"pending" | "bound">("pending");
  const [targetSourceMode, setTargetSourceMode] = useState<TargetSourceTabMode>("entity");

  const current = object ? symbolBindings[object.id] : undefined;

  useEffect(() => {
    setActiveSlotIdx(0);
    setFormatExpanded(false);
  }, [object?.id]);

  useEffect(() => {
    if (!object) return;
    const sym = useHmiBindingStore.getState().symbolBindings[object.id];
    const aliases = useHmiBindingStore.getState().entityAliases;
    const slotAid = sym?.dataKeys?.[activeSlotIdx]?.entityAliasId;
    const effectiveAid = tab === "data" && slotAid ? slotAid : sym?.targetDevice?.entityAliasId;
    setTargetSourceMode(inferTargetSourceTabMode(effectiveAid, aliases));
  }, [object?.id, activeSlotIdx, tab]);

  useEffect(() => {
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
        for (const item of discovered) {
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

  // 「实体」选项卡：纯粹展示当前锁定场站/分组下的真实物理设备与空间分区，点选即绑
  const entityTargetOptions = useMemo<NgxSelectOption[]>(() => {
    const opts: NgxSelectOption[] = [{ value: "", label: "请选择现场设备或分区..." }];
    for (const dev of devices) {
      opts.push({
        value: `dev:${dev.id}`,
        label: dev.label || dev.name,
        badge: translateDeviceTypeCn(dev.type).slice(0, 4) || "设备",
      });
    }
    for (const ast of assets) {
      opts.push({
        value: `asset:${ast.id}`,
        label: ast.label || ast.name,
        badge: "分区",
      });
    }
    return opts;
  }, [devices, assets]);

  // 「别名」选项卡：纯粹展示可跨画面复用或批量映射的实体别名（附带当前命中的具体设备徽标）
  const aliasTargetOptions = useMemo<NgxSelectOption[]>(() => {
    const opts: NgxSelectOption[] = [
      {
        value: "",
        label: visibleAliases.length > 0 ? "请选择实体别名..." : "暂无实体别名（点右上角管理新建）",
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

  const jumpScreenOptions = useMemo<NgxSelectOption[]>(
    () => [
      { value: "", label: "选择目标大屏..." },
      ...jumpScreens.map((s) => ({
        value: s.id,
        label: s.title,
        badge: s.screenKind === "2d" ? "二维" : "三维",
      })),
    ],
    [jumpScreens],
  );

  const siteOptions = useMemo<NgxSelectOption[]>(
    () => [
      { value: "", label: "选择场站..." },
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
    "未选场站";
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

  /* ======================= 未选中任何元素时：轻量总览面板 ======================= */
  if (!object) {
    const primaryBindableObjects = store.project.objects.filter(
      (o) => !o.hidden && isPrimaryBindableTarget(o),
    );
    const pendingObjects = primaryBindableObjects.filter((o) => !symbolBindings[o.id]);
    const boundEntries = Object.entries(symbolBindings).filter(([id]) =>
      store.project.objects.some((o) => o.id === id),
    );
    const effectiveListTab =
      listFilter === "pending" && pendingObjects.length === 0 && boundEntries.length > 0
        ? "bound"
        : listFilter;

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
                <span className="text-[#8ea8cb]">场站</span>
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
              <span>场站</span>
              <NgxSelect
                value={binding.siteId}
                options={siteOptions}
                placeholder="选择场站..."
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
              className="flex h-[40px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-[9px] border border-emerald-400/50 bg-gradient-to-b from-emerald-500/25 to-teal-600/18 px-3 text-[13.5px] font-semibold text-emerald-100 transition hover:border-emerald-300 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Sparkles size={17} className="shrink-0 text-emerald-300" />
              智能配对
            </button>
            <button
              type="button"
              onClick={onOpenAliasModal}
              className="flex h-[40px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-[9px] border border-[#2a4263] bg-[#0d192b] px-3 text-[13px] font-medium text-[#b9cde6] transition hover:border-sky-400/50 hover:text-white"
              title="高级别名管理"
            >
              <EnergyGlyph name="protocol-gateway" size={17} className="shrink-0 text-sky-400" />
              别名 ({aliasList.filter((a) => !a.id.startsWith("direct_asset_")).length})
            </button>
          </div>
        </div>

        <div className={NGX_CARD_CLS}>
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div className="grid flex-1 grid-cols-2 gap-1 rounded-[9px] border border-[#223854] bg-[#08111f] p-1 text-[12.5px]">
              <button
                type="button"
                onClick={() => setListFilter("pending")}
                className={`h-[32px] cursor-pointer rounded-[6px] font-semibold transition ${
                  effectiveListTab === "pending"
                    ? "bg-amber-500/22 text-amber-200"
                    : "text-[#8ea8cb] hover:text-white"
                }`}
              >
                待绑元素 ({pendingObjects.length})
              </button>
              <button
                type="button"
                onClick={() => setListFilter("bound")}
                className={`h-[32px] cursor-pointer rounded-[6px] font-semibold transition ${
                  effectiveListTab === "bound"
                    ? "bg-sky-500/25 text-sky-100"
                    : "text-[#8ea8cb] hover:text-white"
                }`}
              >
                已绑元素 ({boundEntries.length})
              </button>
            </div>
          </div>

          {effectiveListTab === "pending" ? (
            pendingObjects.length === 0 ? (
              <p className="py-2 text-[13px] text-emerald-300/90">
                可绑设备与数值卡已全部配齐，相连管线会自动联动水流
              </p>
            ) : (
              <div className="sgue-scroll max-h-56 space-y-1.5 overflow-y-auto pr-0.5">
                {pendingObjects.map((item) => {
                  const rawTxt = readObjectRawText(item);
                  const role = classifyHmiObjectRole(item);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onSelectObjectId(item.id)}
                      className="flex min-h-[38px] w-full cursor-pointer items-center justify-between gap-2 rounded-[8px] border border-[#243b59] bg-[#0a1424] px-3 py-1.5 text-left transition hover:border-amber-400/60 hover:bg-[#12223a]"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="h-2 w-2 shrink-0 rounded-full bg-amber-400" />
                        <span className="truncate text-[13px] font-medium text-[#e8f1fd]">
                          {rawTxt || item.name || item.id}
                        </span>
                      </span>
                      <span className="shrink-0 rounded bg-amber-500/15 px-2 py-0.5 text-[11px] text-amber-200">
                        {role === "device" ? "设备" : role === "level_anim" ? "液位" : "数值"}
                      </span>
                    </button>
                  );
                })}
              </div>
            )
          ) : boundEntries.length === 0 ? (
            <p className="py-2 text-[13px] text-[#89a3c4]">
              直接点击画布中带圆点的设备或数字即可绑定
            </p>
          ) : (
            <div className="sgue-scroll max-h-56 space-y-1.5 overflow-y-auto pr-0.5">
              {boundEntries.map(([objId, sym]) => {
                const canvasObj = store.project.objects.find((o) => o.id === objId);
                const ent = resolveTbTargetEntity(sym.targetDevice, entityAliases, candidates);
                const act = sym.interactions?.onClick?.type;
                const actLbl = act && act !== "NONE" ? ACTION_BADGE_CN[act] : "";
                const displayTitle =
                  readObjectRawText(canvasObj!) ||
                  canvasObj?.name ||
                  ent?.label ||
                  sym.targetDevice.label ||
                  objId;
                return (
                  <button
                    key={objId}
                    type="button"
                    onClick={() => onSelectObjectId(objId)}
                    className="flex min-h-[38px] w-full cursor-pointer items-center justify-between gap-2 rounded-[8px] border border-[#263d5b] bg-[#0b1525] px-3 py-1.5 text-left transition hover:border-sky-400/60 hover:bg-[#12233b]"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400" />
                      <span className="truncate text-[13px] font-medium text-[#e8f1fd]">
                        {displayTitle}
                      </span>
                    </span>
                    <span className="shrink-0 rounded bg-sky-500/15 px-2 py-0.5 text-[11.5px] font-medium text-sky-300">
                      {ent?.label || sym.targetDevice.label || actLbl || "已绑定"}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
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
      const existingAuto = aliasList.find(
        (a) =>
          isAutoDirectEntityAliasId(a.id, a) &&
          a.filter.type === "singleEntity" &&
          a.filter.singleEntity?.entityType !== "ASSET" &&
          a.filter.singleEntity?.id === devId,
      );
      const aid = existingAuto?.id ?? `alias_${devId.slice(0, 8)}`;
      upsertAlias({
        id: aid,
        alias: lbl,
        filter: {
          type: "singleEntity",
          resolveMultiple: false,
          singleEntity: { entityType: "DEVICE", id: devId },
        },
      });
      return { aliasId: aid, label: lbl };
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

  const ensureSymbol = (): TbScadaSymbolBinding => {
    if (current) return current;
    const firstDev = devices[0];
    if (firstDev) {
      const aid = `alias_${firstDev.id.slice(0, 8)}`;
      const lbl = firstDev.label || firstDev.name;
      upsertAlias({
        id: aid,
        alias: lbl,
        filter: {
          type: "singleEntity",
          resolveMultiple: false,
          singleEntity: { entityType: "DEVICE", id: firstDev.id },
        },
      });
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

  // 构建当前元素的虚拟默认槽位（多数字文本自动识别出多个可点击槽位！）
  const virtualSlotKeys: TbDataKey[] =
    parsedTextSlots.length > 0
      ? parsedTextSlots.map((s) => ({
          name: s.suggestedKey,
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
                name: "outlet_water_temp_c",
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

  // 计算某个槽位的实时值或示例值
  const formatSlotPreviewNumber = (
    dk: TbDataKey,
    sampleFallback?: number,
  ): { formatted: string; aliasTitle: string } => {
    const slotEnt = dk.entityAliasId
      ? resolveTbTargetEntity({ type: "entity", entityAliasId: dk.entityAliasId }, entityAliases, candidates)
      : elementDefaultEntity;
    const bucket = slotEnt?.id ? liveValues[slotEnt.id] ?? {} : {};
    const liveVal = bucket[dk.name];
    const bHit =
      backendVars.find((b) => b.key === dk.name) ??
      FALLBACK_BACKEND_VARS.find((f) => f.key === dk.name);
    const rawNum =
      liveVal !== undefined && Number.isFinite(Number(liveVal))
        ? Number(liveVal)
        : previewState === "idle" && (role === "device" || role === "pipe")
          ? 0
          : sampleFallback ?? bHit?.sample ?? 12.1;
    const dec = dk.decimals ?? 1;
    const formatted =
      typeof liveVal === "string" && !Number.isFinite(Number(liveVal))
        ? liveVal
        : rawNum.toFixed(dec);
    const aliasTitle =
      (dk.entityAliasId ? entityAliases[dk.entityAliasId]?.alias : undefined) ||
      slotEnt?.label ||
      current?.targetDevice.label ||
      "待选设备";
    return { formatted, aliasTitle };
  };

  // 纯中文指标下拉列表（无英文 Key 视觉噪音，输入英文 Key 依然可通过 value 检索）
  const buildCleanMetricOptions = (
    currentKeyName: string,
    slotEntityId?: string,
    includeEmptyOption?: string,
  ): NgxSelectOption[] => {
    const list: NgxSelectOption[] = includeEmptyOption
      ? [{ value: "__none__", label: includeEmptyOption }]
      : [];
    const seen = new Set<string>();
    const bucket = slotEntityId ? liveValues[slotEntityId] ?? {} : {};
    for (const bv of backendVars) {
      seen.add(bv.key);
      const liveVal = bucket[bv.key];
      const titleWithUnit = bv.defaultUnit ? `${bv.cnName} (${bv.defaultUnit})` : bv.cnName;
      const badgeTxt =
        liveVal !== undefined
          ? `实时 ${liveVal}${bv.defaultUnit}`
          : bv.origin === "reported"
            ? "已上报"
            : `示例 ${bv.sample}${bv.defaultUnit}`;
      list.push({
        value: bv.key,
        label: titleWithUnit,
        badge: badgeTxt,
      });
    }
    if (currentKeyName && !seen.has(currentKeyName)) {
      const cn = translateTelemetryKeyCn(currentKeyName);
      list.unshift({
        value: currentKeyName,
        label: cn.label,
        badge: "当前",
      });
    }
    return list;
  };

  const commitSlotAt = (
    idx: number,
    patch: Partial<TbDataKey>,
    alsoSetMainAlias?: { aliasId: string; label: string },
  ) => {
    const base = ensureSymbol();
    const seedRows =
      base.dataKeys.length > 0
        ? [...base.dataKeys]
        : (virtualSlotKeys.length > 0 ? virtualSlotKeys : [{ name: "outlet_water_temp_c", label: "出水", type: "timeseries" as const, units: "℃", decimals: 1 }]).map(
            (vk) => ({
              ...vk,
              ...(base.targetDevice.entityAliasId
                ? { entityAliasId: base.targetDevice.entityAliasId }
                : {}),
            }),
          );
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

  const curThresholdVal = dataKeys[safeActiveIdx]?.thresholds?.[0]?.value;
  const curThresholdId = curThresholdVal !== undefined ? String(curThresholdVal) : "none";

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

  /* ---------------- 紧凑 1:1 局部预览栏（点哪个数字块就绑哪个） ---------------- */
  const renderCompactLocalPreview = () => {
    const showStateSwitch = role === "device" || role === "pipe" || role === "flow_anim";
    const simAlarm = previewState === "alarm" && hasAlarmCap;
    const simIdle = previewState === "idle" && (hasRunStateCap || role === "pipe");

    // 若是带 ui.text 的卡片，局部缩略图直接展示替换后的实时排版效果
    const previewCardObject: SgueObject =
      "ui" in object && object.ui?.text && previewSlots.length > 0
        ? {
            ...object,
            ui: {
              ...object.ui,
              text: replaceNumericSlotsInTemplate(
                object.ui.text,
                previewSlots.map(({ dk, sampleFallback }) => {
                  const { formatted } = formatSlotPreviewNumber(dk, sampleFallback);
                  const u = normalizeUnitCn(dk.units);
                  return `${formatted}${u}`;
                }),
                previewSlots.length === 1 ? previewSlots[0]?.dk.label : undefined,
              ),
            },
          }
        : object;
    const imgHref = "src" in previewCardObject ? uiRenderHref(previewCardObject) : "";

    return (
      <div className="mb-3.5 overflow-hidden rounded-[12px] border border-sky-400/30 bg-[#07101d] shadow-[0_6px_20px_rgba(2,6,23,0.48)]">
        <div className="flex items-center justify-between border-b border-[#192b44] bg-[#0b1729] px-3.5 py-2">
          <span className="text-[13px] font-semibold text-white">所见即所得预览</span>
          {showStateSwitch ? (
            <div className="flex items-center gap-1 rounded-lg bg-[#07101d] p-0.5 text-[11.5px]">
              {(
                [
                  ["running", "运行"],
                  ["idle", "停机"],
                  ["alarm", "告警"],
                ] as const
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

        <div className="space-y-2.5 p-3">
          <div className="flex items-center gap-3 rounded-[10px] border border-[#203652] bg-[#0c192c]/95 p-2.5">
            {object.kind === "pipe" ? (
              <div className="w-full space-y-1.5">
                <div className="flex items-center justify-between text-[12.5px] text-[#c5d6ec]">
                  <strong className="font-semibold text-white">{object.name || "工艺管线"}</strong>
                  <span className="text-[11.5px] text-[#8ea8cb]">
                    {simIdle ? "停机停流" : "开机流动"}
                  </span>
                </div>
                <div className="relative h-3.5 w-full overflow-hidden rounded-full border border-sky-400/45 bg-[#0d223a]">
                  <div
                    className={`h-full w-full ${
                      simIdle ? "opacity-20" : "pipe-style-preview arrowline relative"
                    }`}
                    style={{
                      background: simIdle
                        ? "#334155"
                        : object.style?.color
                          ? `linear-gradient(90deg, ${object.style.color}, ${object.style.innerColor || "#fff"})`
                          : undefined,
                    }}
                  />
                </div>
              </div>
            ) : (
              <>
                <div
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
                      style={{ color: object.color || "#eafcff" }}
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

          {/* 数值槽位点击胶囊栏（单数字/多数字自适应） */}
          {tab === "data" && previewSlots.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              {previewSlots.map(({ dk, isVirtual, sampleFallback }, idx) => {
                const { formatted, aliasTitle } = formatSlotPreviewNumber(dk, sampleFallback);
                const unitTxt = normalizeUnitCn(dk.units);
                const isSelected = safeActiveIdx === idx;
                return (
                  <button
                    key={`slot-${idx}`}
                    type="button"
                    onClick={() => setActiveSlotIdx(idx)}
                    className={`flex min-h-[42px] cursor-pointer flex-col justify-center rounded-[9px] border px-2.5 py-1 text-left transition-all ${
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
                      <span className="font-mono text-[14px] font-bold text-white">{formatted}</span>
                      {unitTxt ? (
                        <span className="text-[12px] font-semibold text-sky-300">{unitTxt}</span>
                      ) : null}
                    </div>
                    <span className={`text-[10.5px] ${isVirtual ? "text-amber-300" : "text-cyan-300"}`}>
                      {isVirtual ? "待绑定 · 点此选设备" : aliasTitle}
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
                  <Plus size={15} className="shrink-0" /> 加指标
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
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
              label="跟随哪台设备启停水流"
              mode={targetSourceMode}
              onModeChange={setTargetSourceMode}
              entityValue={defaultSelectedEntityTarget}
              aliasValue={defaultSelectedAliasTarget}
              entityOptions={entityTargetOptions}
              aliasOptions={aliasTargetOptions}
              hasAliases={visibleAliases.length > 0}
              entityPlaceholder={
                connectedBoundLabels.length > 0
                  ? `自动跟随：${connectedBoundLabels[0]}`
                  : "选择控制该管线水流的设备..."
              }
              onOpenAliasModal={onOpenAliasModal}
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
          </div>

          {current ? (
            <button
              type="button"
              onClick={() => removeSymbol(object.id)}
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
              label="指定跟随启停的设备"
              mode={targetSourceMode}
              onModeChange={setTargetSourceMode}
              entityValue={defaultSelectedEntityTarget}
              aliasValue={defaultSelectedAliasTarget}
              entityOptions={entityTargetOptions}
              aliasOptions={aliasTargetOptions}
              hasAliases={visibleAliases.length > 0}
              entityPlaceholder="选择驱动动画播放的设备..."
              onOpenAliasModal={onOpenAliasModal}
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
          {current ? (
            <button
              type="button"
              onClick={() => removeSymbol(object.id)}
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
              label="这代表现场哪台设备？"
              mode={targetSourceMode}
              onModeChange={setTargetSourceMode}
              entityValue={defaultSelectedEntityTarget}
              aliasValue={defaultSelectedAliasTarget}
              entityOptions={entityTargetOptions}
              aliasOptions={aliasTargetOptions}
              hasAliases={visibleAliases.length > 0}
              entityPlaceholder="点此选择对应现场设备..."
              onOpenAliasModal={onOpenAliasModal}
              onSelectValue={(val) => {
                const picked = resolveSelectionToAliasId(val);
                if (!picked) return;
                const base = ensureSymbol();
                upsertSymbol(object.id, {
                  ...base,
                  targetDevice: {
                    type: "entity",
                    entityAliasId: picked.aliasId,
                    label: picked.label,
                  },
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
              <span>设备上顺带显示哪个指标？（可选）</span>
              <NgxSelect
                value={primaryDk?.name || "__none__"}
                options={buildCleanMetricOptions(
                  primaryDk?.name || "",
                  elementDefaultEntity?.id,
                  "不挂数值（仅显示运行/告警变色）",
                )}
                searchable
                searchPlaceholder="搜索中文指标（如：出水温度、频率、功率）..."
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
              <div className="mt-2.5">
                <button
                  type="button"
                  onClick={() => setFormatExpanded((v) => !v)}
                  className="flex w-full cursor-pointer items-center justify-between rounded-[8px] px-1 py-1.5 text-[12.5px] font-medium text-sky-300 transition hover:text-sky-200"
                >
                  <span>格式微调（简称 · 单位 · 小数位）</span>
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
                        <span className="text-[12px] text-[#9fb5d1]">显示单位</span>
                        <NgxSelect
                          value={normalizeUnitCn(primaryDk.units)}
                          options={UNIT_SELECT_OPTIONS}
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
            ) : null}
          </div>

          {current ? (
            <button
              type="button"
              onClick={() => removeSymbol(object.id)}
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

    return (
      <div className="space-y-3.5 pt-1 text-[13.5px]">
        {renderCompactLocalPreview()}

        {role === "button_ui" && !rawText ? (
          <div className="rounded-[10px] border border-sky-400/30 bg-sky-500/10 px-3.5 py-2.5 text-[12.5px] text-sky-200">
            提示：按钮/开关可直接切到上方<strong>「动作」</strong>页绑定画面跳转或设备启停。
          </div>
        ) : null}

        <div className={NGX_CARD_CLS}>
          <div className="mb-3 flex items-center justify-between">
            <strong className="text-[14.5px] font-semibold text-white">
              {role === "level_anim"
                ? "液位数据来源"
                : previewSlots.length > 1
                  ? `绑定第 ${safeActiveIdx + 1} 个数值（${slotItem.dk.label || "槽位"}）`
                  : "选择要显示的设备与指标"}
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
            label="1. 选择关联设备"
            mode={targetSourceMode}
            onModeChange={setTargetSourceMode}
            entityValue={activeSlotEntityTargetValue}
            aliasValue={activeSlotAliasTargetValue}
            entityOptions={entityTargetOptions}
            aliasOptions={aliasTargetOptions}
            hasAliases={visibleAliases.length > 0}
            entityPlaceholder="选择数据所属现场设备..."
            onOpenAliasModal={onOpenAliasModal}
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

          {/* 映射 guard-server 后台变量点表，界面仅呈现纯中文指标名称 */}
          <div className={NGX_LABEL_CLS}>
            <span>{role === "level_anim" ? "2. 显示实时数据（液位%）" : "2. 显示实时数据"}</span>
            <NgxSelect
              value={slotItem.dk.name}
              options={buildCleanMetricOptions(slotItem.dk.name, activeSlotEntity?.id)}
              searchable
              searchPlaceholder="搜索中文指标（如：回水温度、有功功率）..."
              onChange={(newKey) => {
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
              }}
            />
          </div>

          {/* 默认折叠的格式微调抽屉，保持主面板极简轻巧 */}
          <div className="mt-1 border-t border-[#1e3350] pt-2">
            <button
              type="button"
              onClick={() => setFormatExpanded((v) => !v)}
              className="flex w-full cursor-pointer items-center justify-between rounded-[8px] px-1 py-1.5 text-[12.5px] font-medium text-[#9bb3d1] transition hover:text-white"
            >
              <span>
                格式微调（单位 {normalizeUnitCn(slotItem.dk.units) || "无"} ·{" "}
                {slotItem.dk.decimals ?? 1}位小数）
              </span>
              <ChevronDown
                size={16}
                className={`shrink-0 transition-transform ${formatExpanded ? "rotate-180" : ""}`}
              />
            </button>

            {formatExpanded ? (
              <div className="mt-2 space-y-3 rounded-[10px] border border-[#223854] bg-[#091322] p-3">
                <div className="grid grid-cols-[1.2fr_1fr] gap-2.5">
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
                    <span className="text-[12px] text-[#9fb5d1]">显示单位</span>
                    <NgxSelect
                      value={normalizeUnitCn(slotItem.dk.units)}
                      options={UNIT_SELECT_OPTIONS}
                      onChange={(val) => commitSlotAt(safeActiveIdx, { units: val })}
                    />
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 text-[12px] text-[#9fb5d1]">保留小数位</div>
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

                <div>
                  <div className="mb-1.5 text-[12px] text-[#9fb5d1]">超限变红提醒</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {ALARM_THRESHOLD_PILLS.map((tp) => (
                      <button
                        key={tp.id}
                        type="button"
                        onClick={() => {
                          if (tp.value === undefined) {
                            const cleaned = { ...slotItem.dk };
                            delete cleaned.thresholds;
                            commitSlotAt(safeActiveIdx, { thresholds: undefined });
                          } else {
                            commitSlotAt(safeActiveIdx, {
                              thresholds: [
                                { operator: "gte", value: tp.value, color: "#ef4444", blink: true },
                              ],
                            });
                          }
                        }}
                        className={`h-[34px] cursor-pointer rounded-[8px] border px-2 text-[12px] font-medium transition ${
                          curThresholdId === tp.id
                            ? "border-rose-400 bg-rose-500/22 font-semibold text-rose-100"
                            : "border-[#283f5e] bg-[#0c1728] text-[#9fb5d1]"
                        }`}
                      >
                        {tp.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </div>

        {current ? (
          <button
            type="button"
            onClick={() => removeSymbol(object.id)}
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

  return (
    <div className="space-y-3.5 pt-1 text-[13.5px]">
      {renderCompactLocalPreview()}

      {curActionKind !== "jump" && curActionKind !== "none" ? (
        <div className={NGX_CARD_CLS}>
          <TargetSourceField
            label="控制目标设备"
            mode={targetSourceMode}
            onModeChange={setTargetSourceMode}
            entityValue={defaultSelectedEntityTarget}
            aliasValue={defaultSelectedAliasTarget}
            entityOptions={entityTargetOptions}
            aliasOptions={aliasTargetOptions}
            hasAliases={visibleAliases.length > 0}
            entityPlaceholder="选择受控现场设备..."
            onOpenAliasModal={onOpenAliasModal}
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
            }}
          />
        </div>
      ) : null}

      <div className={NGX_CARD_CLS}>
        <div className="mb-3 grid grid-cols-2 gap-1.5 rounded-[10px] border border-[#263d5b] bg-[#091322] p-1">
          <button
            type="button"
            onClick={() => setActionTriggerTab("onClick")}
            className={`h-[36px] cursor-pointer rounded-[7px] text-[13px] font-semibold transition-all ${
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
            className={`h-[36px] cursor-pointer rounded-[7px] text-[13px] font-semibold transition-all ${
              actionTriggerTab === "onDoubleClick"
                ? "bg-gradient-to-b from-sky-500 to-sky-600 text-white shadow"
                : "text-[#9fb5d1] hover:text-white"
            }`}
          >
            双击时
          </button>
        </div>

        <div className="space-y-2">
          {ACTION_CARDS.map((card) => {
            const selected = curActionKind === card.kind;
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
                  onClick={() => selectSimpleActionKind(card.kind)}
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
                  {selected ? <Check size={18} className="shrink-0 text-sky-300" /> : null}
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

                {selected && card.kind === "switch" ? (
                  <div className="space-y-2.5 border-t border-[#1f3654] px-3 pt-2.5 pb-3">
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
                            className={`h-[36px] cursor-pointer rounded-[8px] border text-[13px] font-semibold transition ${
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
                    <label className="flex cursor-pointer items-center justify-between rounded-[8px] border border-[#243b59] bg-[#091322] px-3 py-2 text-[13px] text-[#dce7f7]">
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
                  </div>
                ) : null}

                {selected && card.kind === "setpoint" ? (
                  <div className="grid grid-cols-2 gap-1.5 border-t border-[#1f3654] px-3 pt-2.5 pb-3">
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
                          className={`h-[36px] cursor-pointer rounded-[8px] border px-2 text-[12.5px] font-semibold transition ${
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
                ) : null}
              </div>
            );
          })}
        </div>

        {curActionKind !== "none" ? (
          <button
            type="button"
            onClick={() =>
              dispatchHmiElementInteraction(object.id, object.name || "", actionTriggerTab)
            }
            className="mt-3.5 flex h-[40px] w-full cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-emerald-400/50 bg-gradient-to-b from-emerald-500/28 to-teal-600/20 text-[13.5px] font-semibold text-white transition hover:border-emerald-300"
          >
            <Play size={17} className="shrink-0" /> 立即测试动作
          </button>
        ) : null}
      </div>
    </div>
  );
}
