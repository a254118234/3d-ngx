"use client";

import { Link2, Play, Plus, Radio, Trash2, Unlink, Zap } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  resolveTbTargetEntity,
  type CandidatePlatformEntity,
  type TbDataKey,
  type TbElementActionType,
  type TbElementDisplayMode,
  type TbElementInteraction,
  type TbScadaSymbolBinding,
  type TbTargetDeviceType,
  type TbValueThresholdRule,
} from "@idt/data-adapter";
import type { SgueObject } from "@idt/hmi-core/model";
import { EnergyGlyph } from "@/components/EnergyGlyph";
import type { AuthHeadersConfig } from "@/core/vfsClient";
import { useStudioBusStore } from "@/stores/useStudioBusStore";
import {
  fetchAllPlatformDevices,
  fetchEntityAvailableDataKeys,
  fetchPlatformSites,
  listJumpableScreens,
  type JumpableScreenOption,
  type TbSiteAsset,
  type TbSiteDevice,
} from "../api/platform";
import { useHmiBindingStore } from "../stores/binding.store";
import { dispatchHmiElementInteraction } from "./HmiRuntimeActionHost";

const STANDARD_KEYS: Array<{
  name: string;
  label: string;
  units?: string;
  type: "timeseries" | "attribute";
}> = [
  { name: "water_out_temp", label: "出水温度", units: "℃", type: "timeseries" },
  { name: "water_in_temp", label: "进水温度", units: "℃", type: "timeseries" },
  { name: "power_total", label: "有功总功率", units: "kW", type: "timeseries" },
  { name: "load_rate", label: "负载率", units: "%", type: "timeseries" },
  { name: "sys_run_state", label: "启停运行状态", type: "timeseries" },
  { name: "sys_mode", label: "制冷/制热模式", type: "timeseries" },
  { name: "sys_setpoint", label: "目标温度设定", units: "℃", type: "timeseries" },
  { name: "pump_freq", label: "变频运行频率", units: "Hz", type: "timeseries" },
  { name: "valve_opening", label: "阀门开度", units: "%", type: "timeseries" },
  { name: "flow_rate", label: "瞬时水流量", units: "m³/h", type: "timeseries" },
  { name: "pressure_out", label: "出口压力", units: "bar", type: "timeseries" },
  { name: "sys_fault_level", label: "故障告警等级", type: "timeseries" },
  { name: "alarm_code", label: "故障代码", type: "timeseries" },
];

const LABEL_CLS = "mb-2 flex flex-col gap-1 text-[11.5px] text-[#98adca]";
const INPUT_CLS =
  "h-7.5 w-full rounded-[4px] border border-[#30425b] bg-[#0c1624] px-2 text-xs text-[#e2ecf9] outline-none focus:border-[#38bdf8]";
const CARD_CLS = "mb-3 rounded-[7px] border border-[#22344a] bg-[#111d2e] p-2.5";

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
  const [availableKeys, setAvailableKeys] = useState(STANDARD_KEYS);
  const [jumpScreens, setJumpScreens] = useState<JumpableScreenOption[]>([]);
  const [actionTriggerTab, setActionTriggerTab] = useState<"onClick" | "onDoubleClick">("onClick");

  const current = object ? symbolBindings[object.id] : undefined;

  useEffect(() => {
    let cancelled = false;
    void fetchPlatformSites(auth)
      .then((res) => {
        if (cancelled) return;
        const onlySites = res.assets.filter((a) => a.energyIsSite === true);
        setSites(onlySites);
        if (!binding.siteId && onlySites[0]) {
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
  }, [auth, binding.siteId, selectSite]);

  useEffect(() => {
    if (!binding.siteId) {
      setDevices([]);
      return;
    }
    let cancelled = false;
    void fetchAllPlatformDevices(auth, binding.siteId, { pageSize: 200 })
      .then((res) => {
        if (!cancelled) setDevices(res.data);
      })
      .catch(() => {
        if (!cancelled) setDevices([]);
      });
    return () => {
      cancelled = true;
    };
  }, [auth, binding.siteId]);

  const candidates = useMemo<CandidatePlatformEntity[]>(
    () =>
      devices.map((d) => ({
        id: d.id,
        entityType: "DEVICE",
        name: d.name,
        label: d.label || d.name,
        type: d.type,
      })),
    [devices],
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
          const merged = [...keys];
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

  /* When no element is selected on canvas, show Screen-Level Binding Summary */
  if (!object) {
    const boundEntries = Object.entries(symbolBindings);
    return (
      <div className="space-y-3 pt-1 text-xs text-[#98adca]">
        <div className={CARD_CLS}>
          <div className="mb-2 flex items-center justify-between">
            <strong className="text-[#e2ecf9]">大屏场站与实体别名池</strong>
            <span className="inline-flex items-center gap-1 text-[10.5px] text-[#4ade80]">
              <Radio size={11} />
              {wsStatus === "open" ? "WS 实时在线" : "轮询就绪"}
            </span>
          </div>

          <label className={LABEL_CLS}>
            归属场站（Guard 平台）
            <select
              className={INPUT_CLS}
              value={binding.siteId}
              onChange={(e) => {
                const hit = sites.find((s) => s.id.id === e.target.value);
                selectSite(e.target.value, hit?.label || hit?.name || "");
              }}
            >
              <option value="">-- 选择 Guard 场站 --</option>
              {sites.map((s) => (
                <option key={s.id.id} value={s.id.id}>
                  {s.label || s.name}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={onOpenAliasModal}
            className="flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-[5px] border border-[#0284c7] bg-[#0284c7]/20 text-xs font-semibold text-[#7dd3fc] hover:bg-[#0284c7]/35"
          >
            <EnergyGlyph name="asset-model" size={14} />
            管理实体别名池（已配置 {aliasList.length} 个）
          </button>
        </div>

        <div className={CARD_CLS}>
          <div className="mb-2 font-semibold text-[#e2ecf9]">
            已绑定画布元素（{boundEntries.length}）
          </div>
          {boundEntries.length === 0 ? (
            <p className="leading-relaxed text-[#718aa8]">
              请直接在左侧画布中<strong>点击任意文本、设备、图标或管线</strong>，即可在此处通过「实体别名」绑定动态遥测属性或点击交互动作。
            </p>
          ) : (
            <div className="max-h-64 space-y-1.5 overflow-y-auto">
              {boundEntries.map(([objId, sym]) => {
                const ent = resolveTbTargetEntity(sym.targetDevice, entityAliases, candidates);
                const act = sym.interactions?.onClick?.type;
                return (
                  <button
                    key={objId}
                    type="button"
                    onClick={() => onSelectObjectId(objId)}
                    className="flex w-full cursor-pointer items-center justify-between rounded border border-[#243852] bg-[#0d1828] px-2.5 py-1.5 text-left hover:border-[#38bdf8]"
                  >
                    <span className="truncate font-medium text-[#d6e3f4]">{objId}</span>
                    <span className="ml-2 truncate text-[10.5px] text-[#7dd3fc]">
                      {ent?.label || sym.targetDevice.entityAliasId || "已绑定"}
                      {act && act !== "NONE" ? ` · ${act}` : ""}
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

  /* ============================== TAB 2: DATA ============================== */
  if (tab === "data") {
    const targetMode: TbTargetDeviceType = current?.targetDevice.type ?? "entity";
    const dataKeys = current?.dataKeys ?? [];
    const liveBucket = resolvedTarget?.id ? liveValues[resolvedTarget.id] ?? {} : {};
    const runKey = current?.behavior?.runningState?.getTimeSeries?.key ?? "sys_run_state";
    const warnKey = current?.behavior?.warningState?.getTimeSeries?.key ?? "sys_fault_level";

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
        decimals: 1,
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
      <div className="space-y-3 pt-1 text-xs">
        {/* Target Entity Alias Box */}
        <div className={CARD_CLS}>
          <div className="mb-2 flex items-center justify-between">
            <strong className="flex items-center gap-1.5 text-[#e2ecf9]">
              <Link2 size={13} className="text-[#38bdf8]" />
              数据源绑定（别名驱动）
            </strong>
            <button
              type="button"
              onClick={onOpenAliasModal}
              className="cursor-pointer rounded border border-[#0284c7] bg-[#0284c7]/20 px-2 py-0.5 text-[10.5px] font-semibold text-[#7dd3fc] hover:bg-[#0284c7]/35"
            >
              管理别名 ({aliasList.length})
            </button>
          </div>

          <label className={LABEL_CLS}>
            寻址方式
            <select
              className={INPUT_CLS}
              value={targetMode}
              onChange={(e) => {
                const mode = e.target.value as TbTargetDeviceType;
                if (mode === "entity") {
                  const first = aliasList[0];
                  commitSymbol({
                    targetDevice: {
                      type: "entity",
                      entityAliasId: first?.id ?? "",
                      ...(first?.alias ? { label: first.alias } : {}),
                    },
                  });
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
            >
              <option value="entity">引用实体别名 EntityAlias（推荐）</option>
              <option value="device">直接指定单台现场设备</option>
            </select>
          </label>

          {targetMode === "entity" ? (
            <label className={LABEL_CLS}>
              选择实体别名
              <select
                className={INPUT_CLS}
                value={current?.targetDevice.entityAliasId ?? ""}
                onChange={(e) => {
                  const al = entityAliases[e.target.value];
                  commitSymbol({
                    targetDevice: {
                      type: "entity",
                      entityAliasId: e.target.value,
                      ...(al?.alias ? { label: al.alias } : {}),
                    },
                  });
                }}
              >
                <option value="">-- 选择已声明的实体别名 --</option>
                {aliasList.map((al) => (
                  <option key={al.id} value={al.id}>
                    {al.alias}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label className={LABEL_CLS}>
              选择现场设备
              <select
                className={INPUT_CLS}
                value={current?.targetDevice.deviceId ?? ""}
                onChange={(e) => {
                  const hit = devices.find((d) => d.id === e.target.value);
                  commitSymbol({
                    targetDevice: {
                      type: "device",
                      deviceId: e.target.value,
                      ...(hit ? { label: hit.label || hit.name } : {}),
                    },
                  });
                }}
              >
                <option value="">-- 选择场站设备 --</option>
                {devices.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label || d.name} ({d.type})
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className={LABEL_CLS}>
            元素动态呈现方式
            <select
              className={INPUT_CLS}
              value={current?.styleConfig?.displayMode ?? "auto"}
              onChange={(e) =>
                commitSymbol({
                  styleConfig: {
                    ...current?.styleConfig,
                    displayMode: e.target.value as TbElementDisplayMode,
                  },
                })
              }
            >
              <option value="auto">智能匹配（文本替换内容 / 管线控流速 / 设备挂徽标）</option>
              <option value="replace_text">直接替换元素文字与字色</option>
              <option value="value_badge">紧凑实时数值胶囊</option>
              <option value="hud_card">设备顶部/底部双指标监控卡</option>
              <option value="pipe_flow">按运行态控制管线水流启停</option>
              <option value="status_only">仅状态滤镜变色（不叠加文字）</option>
            </select>
          </label>
        </div>

        {/* DataKeys List */}
        <div className={CARD_CLS}>
          <div className="mb-2 flex items-center justify-between">
            <strong className="text-[#e2ecf9]">遥测 / 属性测点 ({dataKeys.length})</strong>
            <button
              type="button"
              onClick={addDataKey}
              className="inline-flex cursor-pointer items-center gap-1 rounded bg-[#0284c7] px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-[#0369a1]"
            >
              <Plus size={12} /> 添加测点
            </button>
          </div>

          {dataKeys.length === 0 ? (
            <p className="text-[11px] text-[#718aa8]">
              点击「+ 添加测点」绑定该元素的实时温度、功率、频率、开度或服务端属性。
            </p>
          ) : (
            <div className="space-y-2.5">
              {dataKeys.map((dk, idx) => {
                const liveVal = liveBucket[dk.name];
                return (
                  <div
                    key={`${dk.name}-${idx}`}
                    className="rounded border border-[#263a54] bg-[#0b1523] p-2"
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-1">
                      <select
                        className="h-7 flex-1 rounded border border-[#30425b] bg-[#101c2e] px-1.5 text-[11px] text-[#e2ecf9]"
                        value={
                          availableKeys.some((k) => k.name === dk.name) ? dk.name : "__custom__"
                        }
                        onChange={(e) => {
                          if (e.target.value === "__custom__") return;
                          const hit = availableKeys.find((k) => k.name === e.target.value);
                          updateDataKey(idx, {
                            name: e.target.value,
                            label: hit?.label ?? e.target.value,
                            type: hit?.type ?? dk.type,
                            ...(hit?.units !== undefined ? { units: hit.units } : {}),
                          });
                        }}
                      >
                        {availableKeys.map((k) => (
                          <option key={`${k.type}-${k.name}`} value={k.name}>
                            {k.label} ({k.name})
                          </option>
                        ))}
                        <option value="__custom__">自定义位号 Key...</option>
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          commitSymbol({ dataKeys: dataKeys.filter((_, i) => i !== idx) })
                        }
                        className="cursor-pointer p-1 text-[#94a3b8] hover:text-[#f87171]"
                        title="移除测点"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>

                    <div className="mb-1.5 grid grid-cols-2 gap-1.5">
                      <input
                        className={INPUT_CLS}
                        placeholder="位号 Key (如 temp_out)"
                        value={dk.name}
                        onChange={(e) => updateDataKey(idx, { name: e.target.value.trim() })}
                      />
                      <select
                        className={INPUT_CLS}
                        value={dk.type}
                        onChange={(e) =>
                          updateDataKey(idx, {
                            type: e.target.value as "timeseries" | "attribute",
                          })
                        }
                      >
                        <option value="timeseries">实时遥测 (TS)</option>
                        <option value="attribute">服务端属性 (Attr)</option>
                      </select>
                    </div>

                    <div className="mb-1.5 grid grid-cols-3 gap-1.5">
                      <input
                        className={INPUT_CLS}
                        placeholder="前缀/标题"
                        value={dk.prefix ?? dk.label ?? ""}
                        onChange={(e) =>
                          updateDataKey(idx, { label: e.target.value, prefix: e.target.value })
                        }
                      />
                      <input
                        className={INPUT_CLS}
                        placeholder="单位 (℃/kW)"
                        value={dk.units ?? ""}
                        onChange={(e) => updateDataKey(idx, { units: e.target.value })}
                      />
                      <select
                        className={INPUT_CLS}
                        value={String(dk.decimals ?? 1)}
                        onChange={(e) => updateDataKey(idx, { decimals: Number(e.target.value) })}
                      >
                        <option value="0">整数 (0位)</option>
                        <option value="1">1位小数</option>
                        <option value="2">2位小数</option>
                      </select>
                    </div>

                    <input
                      className={`${INPUT_CLS} mb-1.5`}
                      placeholder="枚举值映射 (可选，如: 0=停机, 1=制冷运行, 2=故障)"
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

                    {/* Threshold Color Rules */}
                    <div className="flex items-center justify-between text-[10.5px] text-[#7dd3fc]">
                      <span>
                        当前实测值：
                        <strong className="font-mono text-white">
                          {liveVal !== undefined ? `${liveVal}${dk.units ? ` ${dk.units}` : ""}` : "--"}
                        </strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => addThresholdRule(idx)}
                        className="cursor-pointer text-[#38bdf8] hover:underline"
                      >
                        + 阈值变色
                      </button>
                    </div>

                    {(dk.thresholds ?? []).map((th, thIdx) => (
                      <div key={thIdx} className="mt-1.5 flex items-center gap-1">
                        <select
                          className="h-6 rounded border border-[#30425b] bg-[#101c2e] px-1 text-[10.5px] text-white"
                          value={th.operator}
                          onChange={(e) => {
                            const nextTh = (dk.thresholds ?? []).map((t, j) =>
                              j === thIdx
                                ? { ...t, operator: e.target.value as TbValueThresholdRule["operator"] }
                                : t,
                            );
                            updateDataKey(idx, { thresholds: nextTh });
                          }}
                        >
                          <option value="gte">&gt;=</option>
                          <option value="gt">&gt;</option>
                          <option value="lte">&lt;=</option>
                          <option value="lt">&lt;</option>
                          <option value="eq">==</option>
                          <option value="ne">!=</option>
                        </select>
                        <input
                          className="h-6 w-14 rounded border border-[#30425b] bg-[#101c2e] px-1.5 text-[10.5px] text-white"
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
                          className="h-6 w-7 cursor-pointer rounded border border-[#30425b] bg-transparent p-0"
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
                          className="cursor-pointer px-1 text-[#94a3b8] hover:text-[#f87171]"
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

        {/* Running & Alarm State Behavior */}
        <div className={CARD_CLS}>
          <strong className="mb-2 block text-[#e2ecf9]">状态联动（驱动设备变色 / 管线流动启停）</strong>
          <label className={LABEL_CLS}>
            启停运行态位号（值为 1/true/RUNNING 视为运行）
            <input
              className={INPUT_CLS}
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
          <label className={LABEL_CLS}>
            故障告警位号（&gt;=1 触发告警变色）
            <input
              className={INPUT_CLS}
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
            <label className="mt-1 flex cursor-pointer items-center gap-2 text-[11.5px] text-[#7dd3fc]">
              <input
                type="checkbox"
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
              停机（状态=0）时自动停止该管线动态流动效果
            </label>
          ) : null}

          {current ? (
            <button
              type="button"
              onClick={() => removeSymbol(object.id)}
              className="mt-2.5 flex h-7 w-full cursor-pointer items-center justify-center gap-1 rounded border border-[#7f1d1d] bg-[#3b1219]/60 text-[11px] text-[#fca5a5] hover:bg-[#4c1620]"
            >
              <Unlink size={12} /> 解除该元素全部数据与动作绑定
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  /* ============================== TAB 3: ACTION ============================== */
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
    <div className="space-y-3 pt-1 text-xs">
      {/* Sub-switch: Click vs Double-Click */}
      <div className="grid grid-cols-2 gap-1 rounded-[6px] border border-[#22344a] bg-[#0c1624] p-1">
        <button
          type="button"
          onClick={() => setActionTriggerTab("onClick")}
          className={`h-7 cursor-pointer rounded text-xs font-semibold transition-colors ${
            actionTriggerTab === "onClick"
              ? "bg-[#0284c7] text-white"
              : "text-[#98adca] hover:text-white"
          }`}
        >
          单击元素 (On Click)
        </button>
        <button
          type="button"
          onClick={() => setActionTriggerTab("onDoubleClick")}
          className={`h-7 cursor-pointer rounded text-xs font-semibold transition-colors ${
            actionTriggerTab === "onDoubleClick"
              ? "bg-[#0284c7] text-white"
              : "text-[#98adca] hover:text-white"
          }`}
        >
          双击元素 (Double Click)
        </button>
      </div>

      <div className={CARD_CLS}>
        <label className={LABEL_CLS}>
          交互动作类型（运行态/预览态点击触发）
          <select
            className={INPUT_CLS}
            value={actObj.type}
            onChange={(e) => updateAction({ type: e.target.value as TbElementActionType })}
          >
            <option value="NONE">无交互动作</option>
            <option value="OPEN_DEVICE_DRAWER">弹出设备实时测点与远程控台抽屉</option>
            <option value="EXECUTE_RPC">下发设备 RPC 控制指令（启停 / 开关反转 / 调温）</option>
            <option value="WRITE_ATTRIBUTE">写入平台服务端/共享属性（设定点下发）</option>
            <option value="NAVIGATE_SCREEN">跨维跳转至其他 2D 组态或 3D 孪生大屏</option>
            <option value="OPEN_URL">打开关联运维手册 PDF 或外部链接</option>
          </select>
        </label>

        {actObj.type === "OPEN_DEVICE_DRAWER" ||
        actObj.type === "EXECUTE_RPC" ||
        actObj.type === "WRITE_ATTRIBUTE" ? (
          <label className={LABEL_CLS}>
            目标实体别名（留空默认复用「数据」页所选别名）
            <div className="flex gap-1.5">
              <select
                className={INPUT_CLS}
                value={actObj.targetDevice?.entityAliasId ?? ""}
                onChange={(e) => {
                  if (!e.target.value) {
                    const clone = { ...actObj };
                    delete clone.targetDevice;
                    commitSymbol({
                      interactions: { ...current?.interactions, [actionTriggerTab]: clone },
                    });
                    return;
                  }
                  const al = entityAliases[e.target.value];
                  updateAction({
                    targetDevice: {
                      type: "entity",
                      entityAliasId: e.target.value,
                      ...(al?.alias ? { label: al.alias } : {}),
                    },
                  });
                }}
              >
                <option value="">-- 默认跟随本元素数据别名 --</option>
                {aliasList.map((al) => (
                  <option key={al.id} value={al.id}>
                    {al.alias}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={onOpenAliasModal}
                className="shrink-0 cursor-pointer rounded border border-[#30425b] bg-[#162336] px-2 text-[11px] text-[#7dd3fc]"
              >
                别名
              </button>
            </div>
          </label>
        ) : null}

        {actObj.type === "EXECUTE_RPC" ? (
          <div className="space-y-2 border-t border-[#1e3148] pt-2">
            <label className={LABEL_CLS}>
              RPC 方法名 (method)
              <input
                className={INPUT_CLS}
                placeholder="如：setPower / start / stop / setSetpoint / resetFault"
                value={actObj.rpcMethod ?? "setPower"}
                onChange={(e) => updateAction({ rpcMethod: e.target.value })}
              />
            </label>
            <label className={LABEL_CLS}>
              参数下发模式
              <select
                className={INPUT_CLS}
                value={actObj.paramMode ?? "fixed"}
                onChange={(e) =>
                  updateAction({
                    paramMode: e.target.value as "fixed" | "toggle" | "prompt_input",
                  })
                }
              >
                <option value="fixed">下发固定 JSON 参数（一键启/停/复位）</option>
                <option value="toggle">根据当前遥测位号自动反转开关 (Toggle)</option>
                <option value="prompt_input">弹出工业调参面板输入数值（设定温度/频率/开度）</option>
              </select>
            </label>

            {(actObj.paramMode ?? "fixed") === "fixed" ? (
              <label className={LABEL_CLS}>
                RPC 参数 JSON
                <input
                  className={INPUT_CLS}
                  placeholder='{"run": 1}'
                  value={actObj.rpcParamsJson ?? '{"run": 1}'}
                  onChange={(e) => updateAction({ rpcParamsJson: e.target.value })}
                />
              </label>
            ) : null}

            {actObj.paramMode === "toggle" || actObj.paramMode === "prompt_input" ? (
              <label className={LABEL_CLS}>
                关联状态回读位号 Key
                <input
                  className={INPUT_CLS}
                  placeholder="如：sys_run_state 或 sys_setpoint"
                  value={actObj.toggleKey ?? "sys_run_state"}
                  onChange={(e) => updateAction({ toggleKey: e.target.value })}
                />
              </label>
            ) : null}

            {actObj.paramMode === "prompt_input" ? (
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  className={INPUT_CLS}
                  placeholder="弹窗标题 (如 设定出水温度)"
                  value={actObj.promptLabel ?? ""}
                  onChange={(e) => updateAction({ promptLabel: e.target.value })}
                />
                <input
                  className={INPUT_CLS}
                  placeholder="单位 (如 ℃ / Hz / %)"
                  value={actObj.promptUnit ?? "℃"}
                  onChange={(e) => updateAction({ promptUnit: e.target.value })}
                />
                <input
                  className={INPUT_CLS}
                  placeholder="最小值 (如 5)"
                  value={actObj.promptMin ?? 5}
                  onChange={(e) => updateAction({ promptMin: Number(e.target.value) })}
                />
                <input
                  className={INPUT_CLS}
                  placeholder="最大值 (如 55)"
                  value={actObj.promptMax ?? 55}
                  onChange={(e) => updateAction({ promptMax: Number(e.target.value) })}
                />
              </div>
            ) : null}

            <label className={LABEL_CLS}>
              防误触二次确认文案（留空则点击直接下发）
              <input
                className={INPUT_CLS}
                placeholder="如：确认向该机组下发远程启停指令吗？"
                value={actObj.confirmText ?? ""}
                onChange={(e) => updateAction({ confirmText: e.target.value })}
              />
            </label>
          </div>
        ) : null}

        {actObj.type === "WRITE_ATTRIBUTE" ? (
          <div className="space-y-2 border-t border-[#1e3148] pt-2">
            <div className="grid grid-cols-2 gap-1.5">
              <label className={LABEL_CLS}>
                属性作用域
                <select
                  className={INPUT_CLS}
                  value={actObj.attributeScope ?? "SHARED_SCOPE"}
                  onChange={(e) =>
                    updateAction({
                      attributeScope: e.target.value as "SERVER_SCOPE" | "SHARED_SCOPE",
                    })
                  }
                >
                  <option value="SHARED_SCOPE">SHARED_SCOPE (下发设备共享属性)</option>
                  <option value="SERVER_SCOPE">SERVER_SCOPE (服务端属性)</option>
                </select>
              </label>
              <label className={LABEL_CLS}>
                属性键名 Key
                <input
                  className={INPUT_CLS}
                  placeholder="target_temp_c"
                  value={actObj.attributeKey ?? ""}
                  onChange={(e) => updateAction({ attributeKey: e.target.value })}
                />
              </label>
            </div>
            <label className={LABEL_CLS}>
              参数值来源
              <select
                className={INPUT_CLS}
                value={actObj.paramMode === "prompt_input" ? "prompt_input" : "fixed"}
                onChange={(e) =>
                  updateAction({
                    paramMode: e.target.value as "fixed" | "prompt_input",
                  })
                }
              >
                <option value="fixed">写入固定值</option>
                <option value="prompt_input">点击弹出输入框填写新值</option>
              </select>
            </label>
            {actObj.paramMode !== "prompt_input" ? (
              <label className={LABEL_CLS}>
                固定属性值
                <input
                  className={INPUT_CLS}
                  placeholder="例如：45.0"
                  value={actObj.attributeValue ?? ""}
                  onChange={(e) => updateAction({ attributeValue: e.target.value })}
                />
              </label>
            ) : null}
          </div>
        ) : null}

        {actObj.type === "NAVIGATE_SCREEN" ? (
          <div className="space-y-2 border-t border-[#1e3148] pt-2">
            <label className={LABEL_CLS}>
              选择目标大屏（支持 2D 组态 ↔ 3D 孪生互跳）
              <select
                className={INPUT_CLS}
                value={actObj.targetScreenId ?? ""}
                onChange={(e) => {
                  const hit = jumpScreens.find((s) => s.id === e.target.value);
                  updateAction({
                    targetScreenId: e.target.value,
                    targetScreenKind: hit?.screenKind ?? "3d",
                    ...(hit?.title ? { targetScreenTitle: hit.title } : {}),
                  });
                }}
              >
                <option value="">-- 请选择要跳转的 2D 或 3D 大屏 --</option>
                {jumpScreens.map((s) => (
                  <option key={s.id} value={s.id}>
                    [{s.screenKind === "2d" ? "2D 组态" : "3D 孪生"}] {s.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-[11.5px] text-[#98adca]">
              <input
                type="checkbox"
                checked={Boolean(actObj.openInNewTab)}
                onChange={(e) => updateAction({ openInNewTab: e.target.checked })}
              />
              在新浏览器标签页打开目标大屏
            </label>
          </div>
        ) : null}

        {actObj.type === "OPEN_URL" ? (
          <div className="space-y-2 border-t border-[#1e3148] pt-2">
            <label className={LABEL_CLS}>
              手册 PDF 或外部页面地址
              <input
                className={INPUT_CLS}
                placeholder="/docs/30RBRQ065-750VHS-manual.pdf 或 https://..."
                value={actObj.url ?? "/docs/30RBRQ065-750VHS-manual.pdf"}
                onChange={(e) => updateAction({ url: e.target.value })}
              />
            </label>
            <label className={LABEL_CLS}>
              打开方式
              <select
                className={INPUT_CLS}
                value={actObj.openUrlMode ?? "modal"}
                onChange={(e) =>
                  updateAction({ openUrlMode: e.target.value as "modal" | "new_tab" })
                }
              >
                <option value="modal">大屏内嵌弹窗预览</option>
                <option value="new_tab">新标签页打开</option>
              </select>
            </label>
          </div>
        ) : null}

        {actObj.type !== "NONE" ? (
          <button
            type="button"
            onClick={() =>
              dispatchHmiElementInteraction(
                object.id,
                object.name || object.id,
                actionTriggerTab,
              )
            }
            className="mt-3 flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-[5px] border border-[#10b981] bg-[#065f46]/45 text-xs font-semibold text-[#6ee7b7] hover:bg-[#065f46]/70"
          >
            <Zap size={13} />
            立即模拟测试执行此动作
          </button>
        ) : null}
      </div>
    </div>
  );
}

export { Play };
