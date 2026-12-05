"use client";

import { useEffect, useMemo, useState } from "react";
import {
  resolveTbTargetEntity,
  type CandidatePlatformEntity,
  type TbDataKey,
  type TbDataKeyType,
  type TbElementActionType,
  type TbElementDisplayMode,
  type TbElementInteraction,
  type TbScadaSymbolBinding,
  type TbValueThresholdRule,
} from "@idt/data-adapter";
import type { SgueObject } from "@idt/hmi-core/model";
import {
  EgAlarm,
  EgLink as Link2,
  EgLiveSignal as Radio,
  EgPlay as Play,
  EgPlus as Plus,
  EgTrash as Trash2,
  EgUnlink as Unlink,
  EnergyGlyph,
} from "@/components/EnergyGlyph";
import type { AuthHeadersConfig } from "@/core/vfsClient";
import { useStudioBusStore } from "@/stores/useStudioBusStore";
import {
  ALARM_SEVERITY_CN,
  fetchEntityAvailableDataKeys,
  fetchPlatformSites,
  fetchScopedPlatformAlarms,
  fetchScopedPlatformAssets,
  fetchScopedPlatformDevices,
  listJumpableScreens,
  type JumpableScreenOption,
  type TbPlatformAlarm,
  type TbScopedAsset,
  type TbSiteAsset,
  type TbSiteDevice,
} from "../api/platform";
import { useHmiBindingStore } from "../stores/binding.store";
import { dispatchHmiElementInteraction } from "./HmiRuntimeActionHost";
import {
  NGX_CARD_CLS,
  NGX_INPUT_CLS,
  NGX_INPUT_SM_CLS,
  NGX_LABEL_CLS,
  NgxSelect,
  type NgxSelectOption,
} from "./NgxSelect";

const STANDARD_KEYS: Array<{
  name: string;
  label: string;
  units?: string;
  type: TbDataKeyType;
}> = [
  { name: "water_out_temp", label: "出水温度", units: "℃", type: "timeseries" },
  { name: "water_in_temp", label: "进水温度", units: "℃", type: "timeseries" },
  { name: "outlet_water_temp_c", label: "模块出水温度", units: "℃", type: "timeseries" },
  { name: "inlet_water_temp_c", label: "模块进水温度", units: "℃", type: "timeseries" },
  { name: "water_delta_t_c", label: "进出水温差", units: "℃", type: "timeseries" },
  { name: "water_pressure_drop_kpa", label: "水侧压降", units: "千帕", type: "timeseries" },
  { name: "power_total", label: "有功功率", units: "千瓦", type: "timeseries" },
  { name: "active_power_kw", label: "总表功率", units: "千瓦", type: "timeseries" },
  { name: "load_rate", label: "负载率", units: "%", type: "timeseries" },
  { name: "cop", label: "综合能效", units: "", type: "timeseries" },
  { name: "sys_run_state", label: "运行状态", type: "timeseries" },
  { name: "running", label: "启停状态", type: "timeseries" },
  { name: "sys_mode", label: "冷热模式", type: "timeseries" },
  { name: "sys_setpoint", label: "设定温度", units: "℃", type: "timeseries" },
  { name: "pump_freq", label: "运行频率", units: "赫兹", type: "timeseries" },
  { name: "online_slaves", label: "在线从站", units: "台", type: "timeseries" },
  { name: "ambient_temp_c", label: "室外温度", units: "℃", type: "timeseries" },
  { name: "valve_opening", label: "阀门开度", units: "%", type: "timeseries" },
  { name: "flow_rate", label: "瞬时流量", units: "方/时", type: "timeseries" },
  { name: "pressure_out", label: "出口压力", units: "巴", type: "timeseries" },
  { name: "sys_fault_level", label: "故障等级", type: "timeseries" },
  { name: "alarm_code", label: "故障代码", type: "timeseries" },
  { name: "active_alarm_count", label: "告警数量", units: "条", type: "alarm" },
  { name: "latest_alarm_severity", label: "告警级别", type: "alarm" },
  { name: "latest_alarm_title", label: "最新告警", type: "alarm" },
];

type UiTargetMode = "entity" | "device" | "asset";

const TARGET_MODE_OPTIONS: readonly NgxSelectOption[] = [
  {
    value: "entity",
    label: "实体别名",
    badge: "推荐",
    hint: "按创建范围映射设备或资产",
  },
  {
    value: "device",
    label: "直连设备",
    hint: "仅限锁定范围内的现场设备",
  },
  {
    value: "asset",
    label: "直连资产",
    hint: "仅限锁定范围内的场站或分组资产",
  },
];

const DISPLAY_MODE_OPTIONS: readonly NgxSelectOption[] = [
  { value: "auto", label: "智能匹配", badge: "默认" },
  { value: "replace_text", label: "替换文字" },
  { value: "value_badge", label: "数值徽标" },
  { value: "hud_card", label: "监控卡片" },
  { value: "pipe_flow", label: "管线控流" },
  { value: "status_only", label: "状态变色" },
];

const DATA_TYPE_OPTIONS: readonly NgxSelectOption[] = [
  { value: "timeseries", label: "实时遥测" },
  { value: "attribute", label: "服务属性" },
  { value: "alarm", label: "实时告警" },
];

const DECIMALS_OPTIONS: readonly NgxSelectOption[] = [
  { value: "0", label: "整数" },
  { value: "1", label: "1位小数" },
  { value: "2", label: "2位小数" },
];

const THRESHOLD_OP_OPTIONS: readonly NgxSelectOption[] = [
  { value: "gte", label: "≥ 大于等于" },
  { value: "gt", label: "> 大于" },
  { value: "lte", label: "≤ 小于等于" },
  { value: "lt", label: "< 小于" },
  { value: "eq", label: "= 等于" },
  { value: "ne", label: "≠ 不等于" },
];

const ACTION_TYPE_OPTIONS: readonly NgxSelectOption[] = [
  { value: "NONE", label: "无动作" },
  {
    value: "OPEN_DEVICE_DRAWER",
    label: "设备控台",
    badge: "常用",
  },
  {
    value: "EXECUTE_RPC",
    label: "远程指令",
    badge: "控制",
  },
  {
    value: "WRITE_ATTRIBUTE",
    label: "写入属性",
    badge: "参数",
  },
  {
    value: "NAVIGATE_SCREEN",
    label: "跳转大屏",
    badge: "互跳",
  },
  {
    value: "OPEN_URL",
    label: "打开链接",
  },
];

const RPC_PARAM_MODE_OPTIONS: readonly NgxSelectOption[] = [
  { value: "fixed", label: "固定参数" },
  { value: "toggle", label: "状态反转" },
  { value: "prompt_input", label: "弹窗输入" },
];

const ATTR_SCOPE_OPTIONS: readonly NgxSelectOption[] = [
  { value: "SHARED_SCOPE", label: "共享属性" },
  { value: "SERVER_SCOPE", label: "服务属性" },
];

const ATTR_VALUE_MODE_OPTIONS: readonly NgxSelectOption[] = [
  { value: "fixed", label: "固定数值" },
  { value: "prompt_input", label: "弹窗输入" },
];

const OPEN_URL_MODE_OPTIONS: readonly NgxSelectOption[] = [
  { value: "modal", label: "内嵌弹窗" },
  { value: "new_tab", label: "新窗口" },
];

const VIEW_KIND_CN: Record<string, string> = {
  area: "用能区域",
  space: "空间位置",
  item: "用能分项",
  nature: "用能性质",
  physical: "物理结构",
};

const ACTION_BADGE_CN: Record<string, string> = {
  OPEN_DEVICE_DRAWER: "控台",
  EXECUTE_RPC: "指令",
  WRITE_ATTRIBUTE: "属性",
  NAVIGATE_SCREEN: "跳转",
  OPEN_URL: "链接",
};

function serializeValueMap(map?: Record<string, string>): string {
  if (!map) return "";
  return Object.entries(map)
    .map(([k, v]) => `${k}=${v}`)
    .join(", ");
}

function parseValueMap(raw: string): Record<string, string> | undefined {
  const entries = raw
    .split(/[,，\n]/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const idx = part.indexOf("=");
      if (idx <= 0) return null;
      return [part.slice(0, idx).trim(), part.slice(idx + 1).trim()] as const;
    })
    .filter((x): x is readonly [string, string] => Boolean(x && x[0]));
  if (entries.length === 0) return undefined;
  return Object.fromEntries(entries);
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
  const auth = useStudioBusStore((s) => s.auth as AuthHeadersConfig);
  const binding = useHmiBindingStore((s) => s.binding);
  const selectSite = useHmiBindingStore((s) => s.selectSite);
  const entityAliases = useHmiBindingStore((s) => s.entityAliases);
  const symbolBindings = useHmiBindingStore((s) => s.symbolBindings);
  const liveValues = useHmiBindingStore((s) => s.liveValues);
  const wsStatus = useHmiBindingStore((s) => s.wsStatus);
  const upsertSymbol = useHmiBindingStore((s) => s.upsertSymbolBinding);
  const removeSymbol = useHmiBindingStore((s) => s.removeSymbolBinding);
  const upsertAlias = useHmiBindingStore((s) => s.upsertEntityAlias);

  const [sites, setSites] = useState<TbSiteAsset[]>([]);
  const [devices, setDevices] = useState<TbSiteDevice[]>([]);
  const [assets, setAssets] = useState<TbScopedAsset[]>([]);
  const [alarms, setAlarms] = useState<TbPlatformAlarm[]>([]);
  const [availableKeys, setAvailableKeys] = useState(STANDARD_KEYS);
  const [jumpScreens, setJumpScreens] = useState<JumpableScreenOption[]>([]);
  const [actionTriggerTab, setActionTriggerTab] = useState<"onClick" | "onDoubleClick">("onClick");

  const current = object ? symbolBindings[object.id] : undefined;

  const setBinding = useHmiBindingStore((s) => s.setBinding);
  const screenBooting = useHmiBindingStore((s) => s.screenBooting);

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
              return Boolean(lbl && target && (lbl === target || lbl.includes(target) || target.includes(lbl)));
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
      fetchScopedPlatformDevices(auth, binding.siteId, binding.groupId),
      fetchScopedPlatformAssets(auth, binding.siteId, binding.groupId, binding.viewType || "space"),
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
  }, [auth, binding.siteId, binding.groupId, binding.viewType]);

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

  const resolvedTarget = useMemo(
    () => resolveTbTargetEntity(current?.targetDevice, entityAliases, candidates),
    [current?.targetDevice, entityAliases, candidates],
  );

  useEffect(() => {
    if (!auth.token || !resolvedTarget?.id) {
      setAvailableKeys(STANDARD_KEYS);
      return;
    }
    let cancelled = false;
    const entType = resolvedTarget.entityType === "ASSET" ? "ASSET" : "DEVICE";
    void fetchEntityAvailableDataKeys(auth, entType, resolvedTarget.id)
      .then((keys) => {
        if (!cancelled && keys.length > 0) {
          const merged: typeof STANDARD_KEYS = [...keys];
          for (const std of STANDARD_KEYS) {
            if (!merged.some((k) => k.name === std.name)) merged.push(std);
          }
          setAvailableKeys(merged);
        }
      })
      .catch(() => {
        if (!cancelled) setAvailableKeys(STANDARD_KEYS);
      });
    return () => {
      cancelled = true;
    };
  }, [auth, resolvedTarget?.id, resolvedTarget?.entityType]);

  const aliasList = Object.values(entityAliases);

  const siteOptions = useMemo<NgxSelectOption[]>(
    () => [
      { value: "", label: "选择场站..." },
      ...sites.map((s) => ({
        value: s.id.id,
        label: s.label || s.name,
        badge: "场站",
      })),
    ],
    [sites],
  );

  const aliasOptions = useMemo<NgxSelectOption[]>(
    () => [
      { value: "", label: "选择别名..." },
      ...aliasList
        .filter((al) => !al.id.startsWith("direct_asset_"))
        .map((al) => ({
          value: al.id,
          label: al.alias,
          badge:
            al.filter.type === "singleEntity"
              ? al.filter.singleEntity?.entityType === "ASSET"
                ? "资产"
                : "设备"
              : al.filter.type === "entityList"
                ? "集合"
                : "动态",
        })),
    ],
    [aliasList],
  );

  const actionAliasOptions = useMemo<NgxSelectOption[]>(
    () => [
      { value: "", label: "跟随数据页目标" },
      ...aliasList.map((al) => ({
        value: al.id,
        label: al.alias,
        badge:
          al.filter.type === "singleEntity" && al.filter.singleEntity?.entityType === "ASSET"
            ? "资产"
            : "别名",
      })),
    ],
    [aliasList],
  );

  const deviceOptions = useMemo<NgxSelectOption[]>(
    () => [
      { value: "", label: "选择设备..." },
      ...devices.map((d) => ({
        value: d.id,
        label: d.label || d.name,
        badge: "设备",
      })),
    ],
    [devices],
  );

  const assetOptions = useMemo<NgxSelectOption[]>(
    () => [
      { value: "", label: "选择资产..." },
      ...assets.map((a) => ({
        value: a.id,
        label: a.label || a.name,
        badge: "资产",
      })),
    ],
    [assets],
  );

  const availableKeyOptions = useMemo<NgxSelectOption[]>(
    () => [
      ...availableKeys.map((k) => ({
        value: k.name,
        label: k.label,
        ...(k.units
          ? { badge: k.units }
          : {
              badge:
                k.type === "attribute" ? "属性" : k.type === "alarm" ? "告警" : "遥测",
            }),
      })),
      { value: "__custom__", label: "自定义位号...", badge: "手填" },
    ],
    [availableKeys],
  );

  const jumpScreenOptions = useMemo<NgxSelectOption[]>(
    () => [
      { value: "", label: "选择目标大屏..." },
      ...jumpScreens.map((s) => ({
        value: s.id,
        label: s.title,
        badge: s.screenKind === "2d" ? "二维" : "三维",
        ...(s.siteName ? { hint: s.siteName } : {}),
      })),
    ],
    [jumpScreens],
  );

  const currentSiteLabel =
    binding.siteName ||
    sites.find((s) => s.id.id === binding.siteId)?.label ||
    sites.find((s) => s.id.id === binding.siteId)?.name ||
    "未选场站";
  const currentGroupLabel = binding.groupName || "全站范围";
  const currentKindLabel = VIEW_KIND_CN[binding.viewType || "space"] || "空间位置";

  if (!object) {
    const boundEntries = Object.entries(symbolBindings);
    return (
      <div className="space-y-3.5 pt-1 text-[12.5px] text-[#9fb5d1]">
        <div className={NGX_CARD_CLS}>
          <div className="mb-3 flex items-center justify-between">
            <strong className="text-[13px] font-semibold text-[#eaf2fd]">锁定范围</strong>
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/12 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
              <Radio size={14} className="shrink-0" />
              {wsStatus === "open" ? "实时在线" : "通道就绪"}
            </span>
          </div>

          {binding.siteId ? (
            <div className="mb-3 space-y-2 rounded-[9px] border border-[#223956] bg-[#0a1424] p-2.5 text-[12px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#89a3c4]">场站</span>
                <strong className="truncate font-semibold text-white">{currentSiteLabel}</strong>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#89a3c4]">{currentKindLabel}</span>
                <strong className="truncate font-medium text-sky-300">{currentGroupLabel}</strong>
              </div>
              <div className="grid grid-cols-3 gap-1.5 border-t border-[#1b2e47] pt-2 text-center text-[11px]">
                <div className="rounded bg-sky-500/10 py-1 text-sky-200">
                  设备 <strong className="font-semibold text-white">{devices.length}</strong>
                </div>
                <div className="rounded bg-indigo-500/10 py-1 text-indigo-200">
                  资产 <strong className="font-semibold text-white">{assets.length}</strong>
                </div>
                <div className="rounded bg-rose-500/10 py-1 text-rose-200">
                  告警 <strong className="font-semibold text-white">{alarms.length}</strong>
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

          <button
            type="button"
            onClick={onOpenAliasModal}
            className="flex h-[38px] w-full cursor-pointer items-center justify-center gap-2 rounded-[9px] border border-sky-400/50 bg-gradient-to-b from-sky-500/22 to-blue-600/16 text-[12.5px] font-semibold text-sky-200 shadow-[0_2px_10px_rgba(14,165,233,0.14)] transition hover:border-sky-300 hover:from-sky-500/32 hover:to-blue-600/24"
          >
            <EnergyGlyph name="asset-model" size={17} className="text-sky-300" />
            别名管理（{aliasList.length}）
          </button>
        </div>

        <div className={NGX_CARD_CLS}>
          <div className="mb-2.5 flex items-center justify-between">
            <strong className="flex items-center gap-1.5 text-[13px] font-semibold text-[#eaf2fd]">
              <EgAlarm size={16} className="text-rose-400" />
              范围告警
            </strong>
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                alarms.length > 0
                  ? "bg-rose-500/18 text-rose-300"
                  : "bg-emerald-500/15 text-emerald-300"
              }`}
            >
              {alarms.length > 0 ? `${alarms.length} 条` : "正常"}
            </span>
          </div>
          {alarms.length === 0 ? (
            <p className="text-[12px] text-[#7c95b6]">当前范围运行正常，暂无活动告警。</p>
          ) : (
            <div className="sgue-scroll max-h-40 space-y-1.5 overflow-y-auto pr-0.5">
              {alarms.slice(0, 6).map((alm) => (
                <div
                  key={alm.id}
                  className="rounded-[8px] border border-rose-500/30 bg-rose-950/25 px-2.5 py-2 text-[11.5px]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <strong className="truncate font-semibold text-rose-200">
                      {alm.originatorName}
                    </strong>
                    <span className="shrink-0 rounded bg-rose-500/25 px-1.5 py-0.5 text-[10.5px] font-semibold text-rose-200">
                      {ALARM_SEVERITY_CN[alm.severity] || "告警"}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-[#cbd5e1]">{alm.type}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className={NGX_CARD_CLS}>
          <div className="mb-2.5 flex items-center justify-between">
            <strong className="text-[13px] font-semibold text-[#eaf2fd]">已绑元素</strong>
            <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-[11px] font-semibold text-sky-300">
              {boundEntries.length} 项
            </span>
          </div>
          {boundEntries.length === 0 ? (
            <p className="text-[12px] leading-relaxed text-[#7c95b6]">
              点击画布中的设备、管线或标签，即可在此绑定实时遥测与控制动作。
            </p>
          ) : (
            <div className="sgue-scroll max-h-64 space-y-1.5 overflow-y-auto pr-0.5">
              {boundEntries.map(([objId, sym]) => {
                const ent = resolveTbTargetEntity(sym.targetDevice, entityAliases, candidates);
                const act = sym.interactions?.onClick?.type;
                const actLbl = act && act !== "NONE" ? ACTION_BADGE_CN[act] : "";
                return (
                  <button
                    key={objId}
                    type="button"
                    onClick={() => onSelectObjectId(objId)}
                    className="flex w-full cursor-pointer items-center justify-between rounded-[8px] border border-[#243954] bg-[#0b1525] px-3 py-2 text-left transition hover:border-sky-400/60 hover:bg-[#112036]"
                  >
                    <span className="truncate text-[12.5px] font-medium text-[#dce8f8]">
                      {ent?.label || sym.targetDevice.label || "已绑图元"}
                    </span>
                    <span className="ml-2 shrink-0 truncate rounded bg-sky-500/12 px-1.5 py-0.5 text-[11px] font-medium text-sky-300">
                      {actLbl || "遥测"}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  const ensureSymbol = (): TbScadaSymbolBinding => {
    if (current) return current;
    const firstAlias = aliasList[0];
    if (firstAlias) {
      return {
        targetDevice: { type: "entity", entityAliasId: firstAlias.id, label: firstAlias.alias },
        dataKeys: [],
      };
    }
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
    return {
      targetDevice: { type: "entity", entityAliasId: "" },
      dataKeys: [],
    };
  };

  const commitSymbol = (patch: Partial<TbScadaSymbolBinding>) => {
    const base = ensureSymbol();
    upsertSymbol(object.id, { ...base, ...patch });
  };

  if (tab === "data") {
    const rawAliasId = current?.targetDevice.entityAliasId ?? "";
    const isDirectAssetAlias = rawAliasId.startsWith("direct_asset_");
    const targetMode: UiTargetMode =
      current?.targetDevice.type === "device"
        ? "device"
        : isDirectAssetAlias
          ? "asset"
          : "entity";
    const directAssetId = isDirectAssetAlias
      ? entityAliases[rawAliasId]?.filter.singleEntity?.id ?? ""
      : "";
    const dataKeys = current?.dataKeys ?? [];
    const liveBucket = resolvedTarget?.id ? liveValues[resolvedTarget.id] ?? {} : {};
    const runKey = current?.behavior?.runningState?.getTimeSeries?.key ?? "sys_run_state";
    const warnKey = current?.behavior?.warningState?.getTimeSeries?.key ?? "sys_fault_level";

    const bindDirectAsset = (assetId: string) => {
      const hit = assets.find((a) => a.id === assetId);
      const lbl = hit ? hit.label || hit.name : assetId;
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
      commitSymbol({
        targetDevice: {
          type: "entity",
          entityAliasId: aid,
          label: lbl,
        },
      });
    };

    const addDataKey = () => {
      const base = ensureSymbol();
      const picked =
        availableKeys.find((k) => !base.dataKeys.some((d) => d.name === k.name)) ??
        STANDARD_KEYS[0]!;
      const nextKey: TbDataKey = {
        name: picked.name,
        label: picked.label,
        type: picked.type,
        ...(picked.units ? { units: picked.units } : {}),
        decimals: picked.type === "alarm" ? 0 : 1,
      };
      commitSymbol({ dataKeys: [...base.dataKeys, nextKey] });
    };

    const updateDataKey = (idx: number, patch: Partial<TbDataKey>) => {
      const next = dataKeys.map((dk, i) => (i === idx ? { ...dk, ...patch } : dk));
      commitSymbol({ dataKeys: next });
    };

    const addThresholdRule = (idx: number) => {
      const dk = dataKeys[idx];
      if (!dk) return;
      const rule: TbValueThresholdRule = {
        operator: "gte",
        value: 50,
        color: "#ef4444",
        blink: true,
      };
      updateDataKey(idx, { thresholds: [...(dk.thresholds ?? []), rule] });
    };

    return (
      <div className="space-y-3.5 pt-1 text-[12.5px]">
        <div className={NGX_CARD_CLS}>
          <div className="mb-2 flex items-center justify-between">
            <strong className="flex items-center gap-1.5 text-[13px] font-semibold text-[#eaf2fd]">
              <Link2 size={16} className="text-sky-400" />
              数据绑定
            </strong>
            <button
              type="button"
              onClick={onOpenAliasModal}
              className="cursor-pointer rounded-[7px] border border-sky-400/45 bg-sky-500/18 px-2.5 py-1 text-[11.5px] font-semibold text-sky-200 transition hover:border-sky-300 hover:bg-sky-500/28"
            >
              别名（{aliasList.filter((a) => !a.id.startsWith("direct_asset_")).length}）
            </button>
          </div>
          <div className="mb-2.5 truncate rounded bg-[#0a1424] px-2 py-1 text-[11px] text-[#8ba3c4]">
            范围：{currentSiteLabel} · {currentGroupLabel}
          </div>

          <div className={NGX_LABEL_CLS}>
            <span>绑定方式</span>
            <NgxSelect
              value={targetMode}
              options={TARGET_MODE_OPTIONS}
              searchable={false}
              onChange={(val) => {
                const mode = val as UiTargetMode;
                if (mode === "entity") {
                  const first = aliasList.find((a) => !a.id.startsWith("direct_asset_"));
                  commitSymbol({
                    targetDevice: {
                      type: "entity",
                      entityAliasId: first?.id ?? "",
                      ...(first?.alias ? { label: first.alias } : {}),
                    },
                  });
                } else if (mode === "asset") {
                  const firstAsset = assets[0];
                  if (firstAsset) bindDirectAsset(firstAsset.id);
                } else {
                  const firstDev = devices[0];
                  commitSymbol({
                    targetDevice: {
                      type: "device",
                      deviceId: firstDev?.id ?? "",
                      ...(firstDev ? { label: firstDev.label || firstDev.name } : {}),
                    },
                  });
                }
              }}
            />
          </div>

          {targetMode === "entity" ? (
            <div className={NGX_LABEL_CLS}>
              <span>别名</span>
              <NgxSelect
                value={current?.targetDevice.entityAliasId ?? ""}
                options={aliasOptions}
                placeholder="选择别名..."
                searchPlaceholder="搜索别名..."
                onChange={(val) => {
                  const al = entityAliases[val];
                  commitSymbol({
                    targetDevice: {
                      type: "entity",
                      entityAliasId: val,
                      ...(al?.alias ? { label: al.alias } : {}),
                    },
                  });
                }}
              />
            </div>
          ) : targetMode === "asset" ? (
            <div className={NGX_LABEL_CLS}>
              <span>资产（{assets.length} 项）</span>
              <NgxSelect
                value={directAssetId}
                options={assetOptions}
                placeholder="选择资产..."
                searchPlaceholder="搜索资产..."
                onChange={(val) => {
                  if (val) bindDirectAsset(val);
                }}
              />
            </div>
          ) : (
            <div className={NGX_LABEL_CLS}>
              <span>设备（{devices.length} 台）</span>
              <NgxSelect
                value={current?.targetDevice.deviceId ?? ""}
                options={deviceOptions}
                placeholder="选择设备..."
                searchPlaceholder="搜索设备..."
                onChange={(val) => {
                  const hit = devices.find((d) => d.id === val);
                  commitSymbol({
                    targetDevice: {
                      type: "device",
                      deviceId: val,
                      ...(hit ? { label: hit.label || hit.name } : {}),
                    },
                  });
                }}
              />
            </div>
          )}

          <div className="flex flex-col gap-1.5 text-[12px] font-medium text-[#9fb5d1]">
            <span>展示方式</span>
            <NgxSelect
              value={current?.styleConfig?.displayMode ?? "auto"}
              options={DISPLAY_MODE_OPTIONS}
              searchable={false}
              onChange={(val) =>
                commitSymbol({
                  styleConfig: {
                    ...current?.styleConfig,
                    displayMode: val as TbElementDisplayMode,
                  },
                })
              }
            />
          </div>
        </div>

        <div className={NGX_CARD_CLS}>
          <div className="mb-3 flex items-center justify-between">
            <strong className="text-[13px] font-semibold text-[#eaf2fd]">
              测点（{dataKeys.length}）
            </strong>
            <button
              type="button"
              onClick={addDataKey}
              className="inline-flex h-7.5 cursor-pointer items-center gap-1 rounded-[7px] border border-sky-400/50 bg-sky-500/25 px-2.5 text-[12px] font-semibold text-sky-100 transition hover:bg-sky-500/40"
            >
              <Plus size={15} /> 添加
            </button>
          </div>

          {dataKeys.length === 0 ? (
            <p className="rounded-[8px] border border-dashed border-[#263c59] bg-[#091220]/70 p-3 text-[12px] leading-relaxed text-[#7891b2]">
              点击右上角「添加」绑定温度、功率、频率或属性测点。
            </p>
          ) : (
            <div className="space-y-3">
              {dataKeys.map((dk, idx) => {
                const liveVal = liveBucket[dk.name];
                return (
                  <div
                    key={`${dk.name}-${idx}`}
                    className="rounded-[9px] border border-[#253b57] bg-[#091322] p-2.5 shadow-inner"
                  >
                    <div className="mb-2 flex items-center justify-between gap-1.5">
                      <NgxSelect
                        size="sm"
                        value={
                          availableKeys.some((k) => k.name === dk.name) ? dk.name : "__custom__"
                        }
                        options={availableKeyOptions}
                        searchPlaceholder="搜索测点..."
                        onChange={(val) => {
                          if (val === "__custom__") return;
                          const hit = availableKeys.find((k) => k.name === val);
                          updateDataKey(idx, {
                            name: val,
                            label: hit?.label ?? val,
                            type: hit?.type ?? dk.type,
                            ...(hit?.units !== undefined ? { units: hit.units } : {}),
                          });
                        }}
                      />
                      <button
                        type="button"
                        onClick={() =>
                          commitSymbol({ dataKeys: dataKeys.filter((_, i) => i !== idx) })
                        }
                        className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-[7px] border border-transparent text-[#8ba3c2] transition hover:border-rose-500/40 hover:bg-rose-500/15 hover:text-rose-300"
                        title="移除"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>

                    <div className="mb-2 grid grid-cols-2 gap-2">
                      <input
                        className={NGX_INPUT_SM_CLS}
                        placeholder="测点键名"
                        value={dk.name}
                        onChange={(e) => updateDataKey(idx, { name: e.target.value.trim() })}
                      />
                      <NgxSelect
                        size="sm"
                        searchable={false}
                        value={dk.type}
                        options={DATA_TYPE_OPTIONS}
                        onChange={(val) =>
                          updateDataKey(idx, {
                            type: val as TbDataKeyType,
                          })
                        }
                      />
                    </div>

                    <div className="mb-2 grid grid-cols-3 gap-1.5">
                      <input
                        className={NGX_INPUT_SM_CLS}
                        placeholder="标题"
                        value={dk.prefix ?? dk.label ?? ""}
                        onChange={(e) =>
                          updateDataKey(idx, { label: e.target.value, prefix: e.target.value })
                        }
                      />
                      <input
                        className={NGX_INPUT_SM_CLS}
                        placeholder="单位"
                        value={dk.units ?? ""}
                        onChange={(e) => updateDataKey(idx, { units: e.target.value })}
                      />
                      <NgxSelect
                        size="sm"
                        searchable={false}
                        value={String(dk.decimals ?? 1)}
                        options={DECIMALS_OPTIONS}
                        onChange={(val) => updateDataKey(idx, { decimals: Number(val) })}
                      />
                    </div>

                    <input
                      className={`${NGX_INPUT_SM_CLS} mb-2`}
                      placeholder="状态映射（如：0=停机，1=运行，2=故障）"
                      value={serializeValueMap(dk.valueMap)}
                      onChange={(e) => {
                        const parsed = parseValueMap(e.target.value);
                        const next = { ...dk };
                        if (parsed) next.valueMap = parsed;
                        else delete next.valueMap;
                        commitSymbol({
                          dataKeys: dataKeys.map((item, i) => (i === idx ? next : item)),
                        });
                      }}
                    />

                    <div className="flex items-center justify-between pt-0.5 text-[11.5px] text-sky-300">
                      <span>
                        实测：
                        <strong className="font-mono text-white">
                          {liveVal !== undefined
                            ? `${liveVal}${dk.units ? ` ${dk.units}` : ""}`
                            : "--"}
                        </strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => addThresholdRule(idx)}
                        className="cursor-pointer font-medium text-sky-400 hover:text-sky-300 hover:underline"
                      >
                        + 阈值
                      </button>
                    </div>

                    {(dk.thresholds ?? []).map((th, thIdx) => (
                      <div key={thIdx} className="mt-2 grid grid-cols-[1fr_76px_34px_26px] items-center gap-1.5">
                        <NgxSelect
                          size="sm"
                          searchable={false}
                          value={th.operator}
                          options={THRESHOLD_OP_OPTIONS}
                          onChange={(val) => {
                            const nextTh = (dk.thresholds ?? []).map((t, j) =>
                              j === thIdx
                                ? { ...t, operator: val as TbValueThresholdRule["operator"] }
                                : t,
                            );
                            updateDataKey(idx, { thresholds: nextTh });
                          }}
                        />
                        <input
                          className={NGX_INPUT_SM_CLS}
                          value={String(th.value)}
                          onChange={(e) => {
                            const raw = e.target.value;
                            const num = Number(raw);
                            const v = Number.isFinite(num) && raw.trim() !== "" ? num : raw;
                            const nextTh = (dk.thresholds ?? []).map((t, j) =>
                              j === thIdx ? { ...t, value: v } : t,
                            );
                            updateDataKey(idx, { thresholds: nextTh });
                          }}
                        />
                        <input
                          type="color"
                          className="h-8 w-full cursor-pointer rounded-[6px] border border-[#283d59] bg-[#0b1525] p-0.5"
                          value={th.color}
                          onChange={(e) => {
                            const nextTh = (dk.thresholds ?? []).map((t, j) =>
                              j === thIdx ? { ...t, color: e.target.value } : t,
                            );
                            updateDataKey(idx, { thresholds: nextTh });
                          }}
                        />
                        <button
                          type="button"
                          onClick={() =>
                            updateDataKey(idx, {
                              thresholds: (dk.thresholds ?? []).filter((_, j) => j !== thIdx),
                            })
                          }
                          className="grid h-7 w-6.5 cursor-pointer place-items-center rounded text-[#94a3b8] hover:bg-rose-500/15 hover:text-rose-300"
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className={NGX_CARD_CLS}>
          <strong className="mb-2.5 block text-[13px] font-semibold text-[#eaf2fd]">
            状态联动
          </strong>
          <label className={NGX_LABEL_CLS}>
            <span>运行位号</span>
            <input
              className={NGX_INPUT_CLS}
              value={runKey}
              onChange={(e) =>
                commitSymbol({
                  behavior: {
                    ...current?.behavior,
                    runningState: {
                      action: "GET_TIME_SERIES",
                      getTimeSeries: { key: e.target.value.trim() },
                    },
                  },
                })
              }
            />
          </label>
          <label className={NGX_LABEL_CLS}>
            <span>告警位号</span>
            <input
              className={NGX_INPUT_CLS}
              value={warnKey}
              onChange={(e) =>
                commitSymbol({
                  behavior: {
                    ...current?.behavior,
                    warningState: {
                      action: "GET_TIME_SERIES",
                      getTimeSeries: { key: e.target.value.trim() },
                      operator: "eq",
                      compareValue: 1,
                    },
                    criticalState: {
                      action: "GET_TIME_SERIES",
                      getTimeSeries: { key: e.target.value.trim() },
                      operator: "gte",
                      compareValue: 2,
                    },
                  },
                })
              }
            />
          </label>

          {object.kind === "pipe" ? (
            <label className="mt-1 flex cursor-pointer items-center gap-2 rounded-[8px] border border-sky-500/20 bg-sky-500/8 px-3 py-2 text-[12px] text-sky-200">
              <input
                type="checkbox"
                className="h-4 w-4 accent-sky-500"
                checked={current?.styleConfig?.stopFlowWhenIdle !== false}
                onChange={(e) =>
                  commitSymbol({
                    styleConfig: {
                      ...current?.styleConfig,
                      stopFlowWhenIdle: e.target.checked,
                    },
                  })
                }
              />
              <span>停机停止流动</span>
            </label>
          ) : null}

          {current ? (
            <button
              type="button"
              onClick={() => removeSymbol(object.id)}
              className="mt-3 flex h-[36px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-rose-500/40 bg-rose-950/45 text-[12px] font-medium text-rose-200 transition hover:border-rose-400/70 hover:bg-rose-900/50"
            >
              <Unlink size={15} /> 解除绑定
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  const actObj: TbElementInteraction =
    (actionTriggerTab === "onClick"
      ? current?.interactions?.onClick
      : current?.interactions?.onDoubleClick) ?? { type: "NONE" };

  const updateAction = (patch: Partial<TbElementInteraction>) => {
    const base = ensureSymbol();
    const nextAct: TbElementInteraction = { ...actObj, ...patch };
    commitSymbol({
      interactions: {
        ...base.interactions,
        [actionTriggerTab]: nextAct,
      },
    });
  };

  return (
    <div className="space-y-3.5 pt-1 text-[12.5px]">
      <div className="grid grid-cols-2 gap-1.5 rounded-[10px] border border-[#243954] bg-[#0a1424] p-1">
        <button
          type="button"
          onClick={() => setActionTriggerTab("onClick")}
          className={`h-[34px] cursor-pointer rounded-[7px] text-[12px] font-semibold transition-all ${
            actionTriggerTab === "onClick"
              ? "bg-gradient-to-b from-sky-500 to-sky-600 text-white shadow-[0_2px_8px_rgba(14,165,233,0.3)]"
              : "text-[#98adca] hover:bg-[#132238] hover:text-white"
          }`}
        >
          单击
        </button>
        <button
          type="button"
          onClick={() => setActionTriggerTab("onDoubleClick")}
          className={`h-[34px] cursor-pointer rounded-[7px] text-[12px] font-semibold transition-all ${
            actionTriggerTab === "onDoubleClick"
              ? "bg-gradient-to-b from-sky-500 to-sky-600 text-white shadow-[0_2px_8px_rgba(14,165,233,0.3)]"
              : "text-[#98adca] hover:bg-[#132238] hover:text-white"
          }`}
        >
          双击
        </button>
      </div>

      <div className={NGX_CARD_CLS}>
        <div className={NGX_LABEL_CLS}>
          <span>动作类型</span>
          <NgxSelect
            value={actObj.type}
            options={ACTION_TYPE_OPTIONS}
            searchable={false}
            onChange={(val) => updateAction({ type: val as TbElementActionType })}
          />
        </div>

        {actObj.type === "OPEN_DEVICE_DRAWER" ||
        actObj.type === "EXECUTE_RPC" ||
        actObj.type === "WRITE_ATTRIBUTE" ? (
          <div className={NGX_LABEL_CLS}>
            <span>目标别名</span>
            <div className="flex gap-1.5">
              <NgxSelect
                value={actObj.targetDevice?.entityAliasId ?? ""}
                options={actionAliasOptions}
                searchPlaceholder="搜索别名..."
                onChange={(val) => {
                  if (!val) {
                    const clone = { ...actObj };
                    delete clone.targetDevice;
                    commitSymbol({
                      interactions: { ...current?.interactions, [actionTriggerTab]: clone },
                    });
                    return;
                  }
                  const al = entityAliases[val];
                  updateAction({
                    targetDevice: {
                      type: "entity",
                      entityAliasId: val,
                      ...(al?.alias ? { label: al.alias } : {}),
                    },
                  });
                }}
              />
              <button
                type="button"
                onClick={onOpenAliasModal}
                className="h-[38px] shrink-0 cursor-pointer rounded-[9px] border border-[#2a405e] bg-[#132238] px-3 text-[12px] font-medium text-sky-300 transition hover:border-sky-400/60 hover:bg-[#192c48]"
              >
                别名
              </button>
            </div>
          </div>
        ) : null}

        {actObj.type === "EXECUTE_RPC" ? (
          <div className="space-y-2.5 border-t border-[#1e3148] pt-3">
            <label className={NGX_LABEL_CLS}>
              <span>指令方法</span>
              <input
                className={NGX_INPUT_CLS}
                placeholder="请输入设备指令方法名"
                value={actObj.rpcMethod ?? "setPower"}
                onChange={(e) => updateAction({ rpcMethod: e.target.value })}
              />
            </label>
            <div className={NGX_LABEL_CLS}>
              <span>参数模式</span>
              <NgxSelect
                value={actObj.paramMode ?? "fixed"}
                options={RPC_PARAM_MODE_OPTIONS}
                searchable={false}
                onChange={(val) =>
                  updateAction({
                    paramMode: val as "fixed" | "toggle" | "prompt_input",
                  })
                }
              />
            </div>

            {(actObj.paramMode ?? "fixed") === "fixed" ? (
              <label className={NGX_LABEL_CLS}>
                <span>指令参数</span>
                <input
                  className={NGX_INPUT_CLS}
                  placeholder='{"run": 1}'
                  value={actObj.rpcParamsJson ?? '{"run": 1}'}
                  onChange={(e) => updateAction({ rpcParamsJson: e.target.value })}
                />
              </label>
            ) : null}

            {actObj.paramMode === "toggle" || actObj.paramMode === "prompt_input" ? (
              <label className={NGX_LABEL_CLS}>
                <span>状态位号</span>
                <input
                  className={NGX_INPUT_CLS}
                  placeholder="请输入关联状态测点键名"
                  value={actObj.toggleKey ?? "sys_run_state"}
                  onChange={(e) => updateAction({ toggleKey: e.target.value })}
                />
              </label>
            ) : null}

            {actObj.paramMode === "prompt_input" ? (
              <div className="grid grid-cols-2 gap-2">
                <input
                  className={NGX_INPUT_CLS}
                  placeholder="弹窗标题"
                  value={actObj.promptLabel ?? ""}
                  onChange={(e) => updateAction({ promptLabel: e.target.value })}
                />
                <input
                  className={NGX_INPUT_CLS}
                  placeholder="单位"
                  value={actObj.promptUnit ?? "℃"}
                  onChange={(e) => updateAction({ promptUnit: e.target.value })}
                />
                <input
                  className={NGX_INPUT_CLS}
                  placeholder="下限"
                  value={actObj.promptMin ?? 5}
                  onChange={(e) => updateAction({ promptMin: Number(e.target.value) })}
                />
                <input
                  className={NGX_INPUT_CLS}
                  placeholder="上限"
                  value={actObj.promptMax ?? 55}
                  onChange={(e) => updateAction({ promptMax: Number(e.target.value) })}
                />
              </div>
            ) : null}

            <label className={NGX_LABEL_CLS}>
              <span>确认提示</span>
              <input
                className={NGX_INPUT_CLS}
                placeholder="留空则点击直接下发"
                value={actObj.confirmText ?? ""}
                onChange={(e) => updateAction({ confirmText: e.target.value })}
              />
            </label>
          </div>
        ) : null}

        {actObj.type === "WRITE_ATTRIBUTE" ? (
          <div className="space-y-2.5 border-t border-[#1e3148] pt-3">
            <div className={NGX_LABEL_CLS}>
              <span>属性范围</span>
              <NgxSelect
                value={actObj.attributeScope ?? "SHARED_SCOPE"}
                options={ATTR_SCOPE_OPTIONS}
                searchable={false}
                onChange={(val) =>
                  updateAction({
                    attributeScope: val as "SERVER_SCOPE" | "SHARED_SCOPE",
                  })
                }
              />
            </div>
            <label className={NGX_LABEL_CLS}>
              <span>属性键名</span>
              <input
                className={NGX_INPUT_CLS}
                placeholder="请输入属性键名"
                value={actObj.attributeKey ?? ""}
                onChange={(e) => updateAction({ attributeKey: e.target.value })}
              />
            </label>
            <div className={NGX_LABEL_CLS}>
              <span>取值方式</span>
              <NgxSelect
                value={actObj.paramMode === "prompt_input" ? "prompt_input" : "fixed"}
                options={ATTR_VALUE_MODE_OPTIONS}
                searchable={false}
                onChange={(val) =>
                  updateAction({ paramMode: val as "fixed" | "prompt_input" })
                }
              />
            </div>
            {(actObj.paramMode ?? "fixed") === "fixed" ? (
              <label className={NGX_LABEL_CLS}>
                <span>属性值</span>
                <input
                  className={NGX_INPUT_CLS}
                  placeholder="如：7.5"
                  value={String(actObj.attributeValue ?? "")}
                  onChange={(e) => updateAction({ attributeValue: e.target.value })}
                />
              </label>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <input
                  className={NGX_INPUT_CLS}
                  placeholder="弹窗标题"
                  value={actObj.promptLabel ?? ""}
                  onChange={(e) => updateAction({ promptLabel: e.target.value })}
                />
                <input
                  className={NGX_INPUT_CLS}
                  placeholder="单位"
                  value={actObj.promptUnit ?? ""}
                  onChange={(e) => updateAction({ promptUnit: e.target.value })}
                />
              </div>
            )}
          </div>
        ) : null}

        {actObj.type === "NAVIGATE_SCREEN" ? (
          <div className="space-y-2.5 border-t border-[#1e3148] pt-3">
            <div className={NGX_LABEL_CLS}>
              <span>目标大屏</span>
              <NgxSelect
                value={actObj.targetScreenId ?? ""}
                options={jumpScreenOptions}
                searchPlaceholder="搜索大屏名称..."
                onChange={(val) => {
                  const hit = jumpScreens.find((s) => s.id === val);
                  updateAction({
                    targetScreenId: val,
                    targetScreenKind: hit?.screenKind ?? "3d",
                    ...(hit?.title ? { targetScreenTitle: hit.title } : {}),
                  });
                }}
              />
            </div>
          </div>
        ) : null}

        {actObj.type === "OPEN_URL" ? (
          <div className="space-y-2.5 border-t border-[#1e3148] pt-3">
            <label className={NGX_LABEL_CLS}>
              <span>链接地址</span>
              <input
                className={NGX_INPUT_CLS}
                placeholder="请输入手册或外部页面地址"
                value={actObj.url ?? ""}
                onChange={(e) => updateAction({ url: e.target.value })}
              />
            </label>
            <div className={NGX_LABEL_CLS}>
              <span>打开方式</span>
              <NgxSelect
                value={actObj.openUrlMode ?? "modal"}
                options={OPEN_URL_MODE_OPTIONS}
                searchable={false}
                onChange={(val) => updateAction({ openUrlMode: val as "modal" | "new_tab" })}
              />
            </div>
          </div>
        ) : null}

        {actObj.type !== "NONE" ? (
          <button
            type="button"
            onClick={() => dispatchHmiElementInteraction(object.id, object.name || "", actionTriggerTab)}
            className="mt-3 flex h-[38px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-[9px] border border-emerald-400/50 bg-gradient-to-b from-emerald-500/24 to-teal-600/18 text-[12.5px] font-semibold text-emerald-100 shadow-sm transition hover:border-emerald-300 hover:from-emerald-500/35 hover:to-teal-600/28"
          >
            <Play size={15} /> 测试触发
          </button>
        ) : null}
      </div>
    </div>
  );
}
