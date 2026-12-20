"use client";

import { TbInput } from "@/components/TbFields";
import { useEffect, useMemo, useState } from "react";
import {
  resolveTbTargetEntity,
  type CandidatePlatformEntity,
  type TbDataKey,
  type TbScadaSymbolBinding,
} from "@idt/data-adapter";
import type { SgueObject } from "@idt/hmi-core/model";
import {
  EgCheck as Check,
  EgClose as X,
  EgCursorSelect as LocateIcon,
  EgSearch as Search,
  EgSparkles as Sparkles,
  EgUnlink as Unlink,
  EnergyGlyph,
} from "@/components/EnergyGlyph";
import type { AuthHeadersConfig } from "@/core/vfsClient";
import { useStudioBusStore } from "@/stores/useStudioBusStore";
import { ngxConfirm } from "./ngxConfirm";
import {
  extractChildScopeGroups,
  fetchScopedPlatformAssets,
  fetchScopedPlatformDevices,
  normalizeUnitCn,
  resolveScopeDimensionLabelCn,
  translateDeviceTypeCn,
  translateTelemetryKeyCn,
  type TbScopedAsset,
  type TbSiteDevice,
} from "../api/platform";
import { useHmiBindingStore } from "../stores/binding.store";
import {
  applyBindingFormatPainter,
  autoMatchProjectBindings,
  classifyHmiObjectRole,
  extractNumericSlotsFromText,
  extractObjectRawText,
  findPeerObjectsForFormatPainter,
  formatHmiObjectDisplayName,
  isPrimaryBindableTarget,
  runHmiBindingHealthCheck,
  type HmiBindableRole,
  type HmiHealthIssue,
} from "./lightweightBindingHelper";
import { NGX_INPUT_CLS, NgxSelect, type NgxSelectOption } from "./NgxSelect";
import { useStudio } from "./StudioContext";
import { evaluateElementLiveRender, formatTbDataKeyValue } from "./useHmiLiveTelemetry";

export interface BindingSummaryTableModalProps {
  open: boolean;
  onClose: () => void;
  onLocateObject?: (objectId: string) => void;
}

type SummaryFilterKind = "bindable" | "issues" | "pending" | "bound" | "all";

const ROLE_BADGE_META: Record<
  HmiBindableRole,
  { label: string; cls: string }
> = {
  device: {
    label: "设备",
    cls: "border-sky-400/35 bg-sky-500/15 text-sky-200",
  },
  numeric_text: {
    label: "数值卡",
    cls: "border-cyan-400/35 bg-cyan-500/15 text-cyan-200",
  },
  level_anim: {
    label: "液位",
    cls: "border-indigo-400/35 bg-indigo-500/15 text-indigo-200",
  },
  flow_anim: {
    label: "动画",
    cls: "border-violet-400/35 bg-violet-500/15 text-violet-200",
  },
  pipe: {
    label: "管线",
    cls: "border-teal-400/35 bg-teal-500/15 text-teal-200",
  },
  button_ui: {
    label: "按钮",
    cls: "border-emerald-400/35 bg-emerald-500/15 text-emerald-200",
  },
  static_ui: {
    label: "组件",
    cls: "border-slate-500/40 bg-slate-700/35 text-slate-300",
  },
  decorative: {
    label: "底框",
    cls: "border-slate-700 bg-slate-800/60 text-slate-400",
  },
};

const ACTION_SHORT_CN: Record<string, string> = {
  OPEN_DEVICE_DRAWER: "设备控台",
  NAVIGATE_SCREEN: "画面跳转",
  EXECUTE_RPC: "远程控制",
  WRITE_ATTRIBUTE: "参数调节",
  OPEN_URL: "外链跳转",
};

const QUICK_METRIC_PRESETS: ReadonlyArray<{
  key: string;
  label: string;
  shortLabel: string;
  units: string;
  decimals: number;
}> = [
  { key: "outlet_water_temp_c", label: "出水温度 (℃)", shortLabel: "出水", units: "℃", decimals: 1 },
  { key: "inlet_water_temp_c", label: "回水温度 (℃)", shortLabel: "回水", units: "℃", decimals: 1 },
  { key: "water_out_temp", label: "机组出水温度 (℃)", shortLabel: "出水", units: "℃", decimals: 1 },
  { key: "water_in_temp", label: "机组进水温度 (℃)", shortLabel: "进水", units: "℃", decimals: 1 },
  { key: "system_power_kw", label: "运行功率 (千瓦)", shortLabel: "功率", units: "千瓦", decimals: 1 },
  { key: "active_power_kw", label: "总有功功率 (千瓦)", shortLabel: "总功率", units: "千瓦", decimals: 1 },
  { key: "energy_total", label: "累计用电量 (千瓦时)", shortLabel: "累计电量", units: "千瓦时", decimals: 0 },
  { key: "pump_freq", label: "水泵频率 (赫兹)", shortLabel: "频率", units: "赫兹", decimals: 1 },
  { key: "cop", label: "综合能效比", shortLabel: "能效", units: "", decimals: 2 },
  { key: "valve_opening", label: "阀门开度 (%)", shortLabel: "开度", units: "%", decimals: 0 },
  { key: "liquid_level_pct", label: "液位高度 (%)", shortLabel: "液位", units: "%", decimals: 0 },
  { key: "water_delta_t_c", label: "供回水温差 (℃)", shortLabel: "温差", units: "℃", decimals: 1 },
  { key: "water_pressure_drop_kpa", label: "水侧压降 (千帕)", shortLabel: "压降", units: "千帕", decimals: 1 },
  { key: "supply_pressure", label: "管网压力 (兆帕)", shortLabel: "压力", units: "兆帕", decimals: 2 },
  { key: "ambient_temp_c", label: "室外环境温度 (℃)", shortLabel: "室外温度", units: "℃", decimals: 1 },
  { key: "online_slaves", label: "在线从站数 (台)", shortLabel: "从站", units: "台", decimals: 0 },
];

export function BindingSummaryTableModal({
  open,
  onClose,
  onLocateObject,
}: BindingSummaryTableModalProps) {
  const { store, setStatusMessage, setInspectorOpen } = useStudio();
  const auth = useStudioBusStore((s) => s.auth as AuthHeadersConfig);
  const binding = useHmiBindingStore((s) => s.binding);
  const entityAliases = useHmiBindingStore((s) => s.entityAliases);
  const symbolBindings = useHmiBindingStore((s) => s.symbolBindings);
  const liveValues = useHmiBindingStore((s) => s.liveValues);
  const setBindingDocument = useHmiBindingStore((s) => s.setBindingDocument);
  const upsertAlias = useHmiBindingStore((s) => s.upsertEntityAlias);
  const upsertSymbol = useHmiBindingStore((s) => s.upsertSymbolBinding);
  const removeSymbol = useHmiBindingStore((s) => s.removeSymbolBinding);

  const [devices, setDevices] = useState<TbSiteDevice[]>([]);
  const [assets, setAssets] = useState<TbScopedAsset[]>([]);
  const [filterKind, setFilterKind] = useState<SummaryFilterKind>("bindable");
  const [keyword, setKeyword] = useState("");
  const [bannerNotice, setBannerNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !binding.siteId) return;
    let cancelled = false;
    Promise.all([
      fetchScopedPlatformDevices(auth, binding.siteId, binding.groupId, binding.siteName),
      fetchScopedPlatformAssets(auth, binding.siteId, binding.groupId, binding.siteName),
    ])
      .then(([devs, asts]) => {
        if (cancelled) return;
        setDevices(devs);
        setAssets(asts);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open, auth, binding.siteId, binding.groupId, binding.siteName]);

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

  const dimLabel = resolveScopeDimensionLabelCn(binding.viewType);
  const childGroups = useMemo(
    () => extractChildScopeGroups(assets, binding.siteId, binding.groupId),
    [assets, binding.siteId, binding.groupId],
  );

  const targetEntityOptions = useMemo<NgxSelectOption[]>(() => {
    const opts: NgxSelectOption[] = [{ value: "", label: "未绑定" }];
    for (const dev of devices) {
      opts.push({
        value: `dev:${dev.id}`,
        label: dev.label || dev.name,
        badge: translateDeviceTypeCn(dev.type).slice(0, 4) || "设备",
      });
    }
    for (const grp of childGroups) {
      opts.push({
        value: `asset:${grp.id}`,
        label: grp.label || grp.name,
        badge: dimLabel,
      });
    }
    for (const al of Object.values(entityAliases)) {
      if (al.id.startsWith("alias_") || al.id.startsWith("direct_asset_")) continue;
      opts.push({
        value: `alias:${al.id}`,
        label: al.alias,
        badge: "别名",
      });
    }
    return opts;
  }, [devices, childGroups, dimLabel, entityAliases]);

  const buildMetricOptionsForEntity = (
    entityId?: string,
    currentKey?: string,
  ): NgxSelectOption[] => {
    const list: NgxSelectOption[] = [{ value: "__none__", label: "不显数值" }];
    const seen = new Set<string>();
    const liveBucket = entityId ? liveValues[entityId] ?? {} : {};

    for (const [k, v] of Object.entries(liveBucket)) {
      if (k === "latest_alarm_severity" || k === "latest_alarm_title") continue;
      seen.add(k);
      const cn = translateTelemetryKeyCn(k);
      const u = normalizeUnitCn(cn.units);
      list.push({
        value: k,
        label: u ? `${cn.label} (${u})` : cn.label,
        badge: `实时 ${v}${u}`,
      });
    }
    for (const p of QUICK_METRIC_PRESETS) {
      if (seen.has(p.key)) continue;
      seen.add(p.key);
      list.push({ value: p.key, label: p.label, badge: "标准" });
    }
    if (currentKey && !seen.has(currentKey)) {
      const cn = translateTelemetryKeyCn(currentKey);
      list.unshift({ value: currentKey, label: cn.label, badge: "当前" });
    }
    return list;
  };

  const allCanvasObjects = useMemo(
    () => store.project.objects.filter((o) => !o.hidden && o.kind !== "group"),
    [store.project.objects],
  );

  const healthReport = useMemo(
    () =>
      runHmiBindingHealthCheck({
        objects: store.project.objects,
        entityAliases,
        symbolBindings,
        candidates,
        liveValues,
      }),
    [store.project.objects, entityAliases, symbolBindings, candidates, liveValues],
  );

  const issuesByObjectId = useMemo(() => {
    const map = new Map<string, HmiHealthIssue[]>();
    for (const iss of healthReport.issues) {
      if (!iss.objectId) continue;
      const arr = map.get(iss.objectId) ?? [];
      arr.push(iss);
      map.set(iss.objectId, arr);
    }
    return map;
  }, [healthReport.issues]);

  const orphanBindingIds = healthReport.orphanObjectIds;

  const stats = useMemo(() => {
    let bindable = 0;
    let bound = 0;
    let pending = 0;
    let issueObjects = 0;
    for (const obj of allCanvasObjects) {
      const sym = symbolBindings[obj.id];
      const isPrimary = isPrimaryBindableTarget(obj);
      if (isPrimary || sym) bindable += 1;
      if (sym) bound += 1;
      else if (isPrimary) pending += 1;
      if (issuesByObjectId.has(obj.id)) issueObjects += 1;
    }
    return {
      bindable,
      bound,
      pending,
      issueObjects,
      errorCount: healthReport.errorCount,
      warningCount: healthReport.warningCount,
      total: allCanvasObjects.length,
    };
  }, [allCanvasObjects, symbolBindings, issuesByObjectId, healthReport.errorCount, healthReport.warningCount]);

  const filteredRows = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return allCanvasObjects.filter((obj) => {
      const sym = symbolBindings[obj.id];
      const isPrimary = isPrimaryBindableTarget(obj);
      if (filterKind === "bindable" && !isPrimary && !sym) return false;
      if (filterKind === "bound" && !sym) return false;
      if (filterKind === "pending" && (Boolean(sym) || !isPrimary)) return false;
      if (filterKind === "issues" && !issuesByObjectId.has(obj.id)) return false;

      if (!kw) return true;
      const rawTxt = extractObjectRawText(obj);
      const resolved = resolveTbTargetEntity(sym?.targetDevice, entityAliases, candidates);
      const dkNames = (sym?.dataKeys ?? [])
        .map((dk) => `${dk.name} ${dk.label} ${translateTelemetryKeyCn(dk.name).label}`)
        .join(" ");
      const displayLbl = formatHmiObjectDisplayName(obj, store.project.objects);
      const hay = `${displayLbl} ${obj.name || ""} ${obj.id} ${rawTxt} ${resolved?.label || ""} ${sym?.targetDevice?.label || ""} ${dkNames}`.toLowerCase();
      return hay.includes(kw);
    });
  }, [allCanvasObjects, symbolBindings, filterKind, keyword, entityAliases, candidates]);

  if (!open) return null;

  const formatTargetSelectValue = (sym?: TbScadaSymbolBinding): string => {
    if (!sym) return "";
    const aid = sym.targetDevice?.entityAliasId;
    if (aid) {
      if (!aid.startsWith("alias_") && !aid.startsWith("direct_asset_") && entityAliases[aid]) {
        return `alias:${aid}`;
      }
      const ent = resolveTbTargetEntity({ type: "entity", entityAliasId: aid }, entityAliases, candidates);
      if (ent) return ent.entityType === "ASSET" ? `asset:${ent.id}` : `dev:${ent.id}`;
      const single = entityAliases[aid]?.filter?.singleEntity;
      if (single?.id) return single.entityType === "ASSET" ? `asset:${single.id}` : `dev:${single.id}`;
    }
    if (sym.targetDevice?.deviceId) return `dev:${sym.targetDevice.deviceId}`;
    return "";
  };

  const handleRowTargetChange = (obj: SgueObject, val: string) => {
    if (!val) {
      removeSymbol(obj.id);
      return;
    }
    let aliasId = "";
    let label = "";
    if (val.startsWith("alias:")) {
      aliasId = val.slice(6);
      label = entityAliases[aliasId]?.alias || aliasId;
    } else if (val.startsWith("dev:")) {
      const devId = val.slice(4);
      const hit = devices.find((d) => d.id === devId);
      label = hit ? hit.label || hit.name : "设备";
      aliasId = `alias_${devId.slice(0, 8)}`;
      upsertAlias({
        id: aliasId,
        alias: label,
        filter: {
          type: "singleEntity",
          resolveMultiple: false,
          singleEntity: { entityType: "DEVICE", id: devId },
        },
      });
    } else if (val.startsWith("asset:")) {
      const assetId = val.slice(6);
      const hit = assets.find((a) => a.id === assetId);
      label = hit ? hit.label || hit.name : dimLabel;
      aliasId = `direct_asset_${assetId.slice(0, 12)}`;
      upsertAlias({
        id: aliasId,
        alias: label,
        filter: {
          type: "singleEntity",
          resolveMultiple: false,
          singleEntity: { entityType: "ASSET", id: assetId },
        },
      });
    }
    if (!aliasId) return;

    const prev = symbolBindings[obj.id];
    const role = classifyHmiObjectRole(obj);
    const rawTxt = extractObjectRawText(obj);
    const slots = extractNumericSlotsFromText(rawTxt, obj.name);

    const seededKeys: TbDataKey[] =
      prev && prev.dataKeys.length > 0
        ? prev.dataKeys.map((dk, idx) =>
            idx === 0 || dk.entityAliasId === prev.targetDevice.entityAliasId
              ? { ...dk, entityAliasId: aliasId }
              : dk,
          )
        : slots.length > 0
          ? slots.map((s) => ({
              name: s.suggestedKey,
              label: s.prefixLabel,
              type: "timeseries",
              entityAliasId: aliasId,
              ...(s.unit ? { units: s.unit } : {}),
              decimals: s.decimals,
            }))
          : role === "level_anim"
            ? [{ name: "liquid_level_pct", label: "液位", type: "timeseries", entityAliasId: aliasId, units: "%", decimals: 0 }]
            : [];

    upsertSymbol(obj.id, {
      ...prev,
      targetDevice: { type: "entity", entityAliasId: aliasId, label },
      dataKeys: seededKeys,
      ...(role === "device"
        ? {
            behavior: prev?.behavior ?? {
              runningState: { action: "GET_TIME_SERIES", getTimeSeries: { key: "running" } },
              warningState: {
                action: "GET_TIME_SERIES",
                getTimeSeries: { key: "alarm_active" },
                operator: "gte",
                compareValue: 1,
              },
            },
            interactions: prev?.interactions ?? {
              onClick: { type: "OPEN_DEVICE_DRAWER" },
            },
          }
        : {}),
      styleConfig: {
        ...prev?.styleConfig,
        displayMode:
          prev?.styleConfig?.displayMode ?? (rawTxt ? "replace_text" : "hud_card"),
      },
    });
  };

  const handleRowMetricChange = (obj: SgueObject, newKey: string) => {
    const prev = symbolBindings[obj.id];
    if (!newKey || newKey === "__none__") {
      if (!prev) return;
      upsertSymbol(obj.id, { ...prev, dataKeys: prev.dataKeys.slice(1) });
      return;
    }

    let baseSym = prev;
    if (!baseSym) {
      const firstDev = devices[0];
      if (!firstDev) {
        setBannerNotice("请先为该行选择关联设备");
        return;
      }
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
      baseSym = {
        targetDevice: { type: "entity", entityAliasId: aid, label: lbl },
        dataKeys: [],
      };
    }

    const preset = QUICK_METRIC_PRESETS.find((p) => p.key === newKey);
    const cn = translateTelemetryKeyCn(newKey);
    const rawTxt = extractObjectRawText(obj);
    const slot0 = extractNumericSlotsFromText(rawTxt, obj.name)[0];
    const nextDk0: TbDataKey = {
      ...(baseSym.dataKeys[0] ?? {}),
      name: newKey,
      label: slot0?.prefixLabel || baseSym.dataKeys[0]?.label || preset?.shortLabel || cn.label.slice(0, 6),
      type: "timeseries",
      ...(baseSym.targetDevice.entityAliasId
        ? { entityAliasId: baseSym.targetDevice.entityAliasId }
        : {}),
      units: normalizeUnitCn(preset?.units ?? cn.units ?? slot0?.unit ?? ""),
      decimals: preset?.decimals ?? slot0?.decimals ?? 1,
    };

    upsertSymbol(obj.id, {
      ...baseSym,
      dataKeys: [nextDk0, ...baseSym.dataKeys.slice(1)],
      styleConfig: {
        ...baseSym.styleConfig,
        displayMode:
          baseSym.styleConfig?.displayMode ?? (rawTxt ? "replace_text" : "hud_card"),
      },
    });
  };

  const handleBrushRowToPeers = (obj: SgueObject) => {
    const sym = symbolBindings[obj.id];
    if (!sym) return;
    const peers = findPeerObjectsForFormatPainter({
      sourceObject: obj,
      objects: store.project.objects,
      devices,
      existingSymbols: symbolBindings,
    });
    if (peers.length === 0) {
      setBannerNotice("画布上未找到与该元素同类的其他元素");
      return;
    }
    const res = applyBindingFormatPainter({
      sourceObject: obj,
      sourceBinding: sym,
      peerObjectIds: peers.map((p) => p.object.id),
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
    const msg = `已套用到 ${res.appliedCount} 个元素，匹配 ${res.matchedEntityCount} 项`;
    setBannerNotice(msg);
    setStatusMessage(msg);
  };

  const handleBatchAutoMatch = () => {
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
      const msg = `已新增绑定 ${total} 项`;
      setBannerNotice(msg);
      setStatusMessage(msg);
    } else {
      setBannerNotice("当前未绑定项中暂无可自动同名匹配的设备，可直接在下方表格下拉选择");
    }
  };

  return (
    <div
      className="fixed inset-0 z-[10020] flex justify-end bg-black/60 backdrop-blur-[2px]"
      role="dialog"
      aria-label="绑定总表批量核对"
      onClick={onClose}
    >
      <aside
        data-allow-text-select="true"
        className="ngx-right-drawer-anim flex h-full w-[min(95vw,1180px)] flex-col overflow-hidden border-l border-[#2a4365] bg-[#0b1525] text-[#f1f5f9] shadow-[-24px_0_64px_rgba(2,6,23,0.9)] select-text"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 顶部栏 */}
        <div className="flex h-[64px] shrink-0 items-center justify-between gap-3 border-b border-[#1e3148] bg-gradient-to-r from-[#0d192c] to-[#0a1424] px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] border border-sky-400/35 bg-sky-500/15 text-sky-300">
              <EnergyGlyph name="audit-trail" size={22} className="shrink-0" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <strong className="text-[17px] font-semibold text-white">绑定总表与联调体检</strong>
                {binding.siteId ? (
                  <span className="truncate rounded-full border border-sky-400/25 bg-sky-500/12 px-2.5 py-0.5 text-[12px] font-medium text-sky-200">
                    {binding.siteName || "当前项目空间"} · {binding.groupName || "全站"}（{devices.length}台设备）
                  </span>
                ) : null}
                {stats.errorCount > 0 || stats.warningCount > 0 ? (
                  <span className="rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-0.5 text-[12px] font-semibold text-amber-200">
                    体检：{stats.errorCount} 严重 · {stats.warningCount} 建议
                  </span>
                ) : (
                  <span className="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 text-[12px] font-semibold text-emerald-200">
                    体检全通过
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {orphanBindingIds.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  const nextSymbols = { ...symbolBindings };
                  for (const oid of orphanBindingIds) delete nextSymbols[oid];
                  setBindingDocument({
                    schemaVersion: "tb-scada/1.0",
                    entityAliases,
                    symbolBindings: nextSymbols,
                  });
                  setBannerNotice(`已清理 ${orphanBindingIds.length} 条残留的失效绑定`);
                }}
                className="inline-flex h-[38px] cursor-pointer items-center gap-1.5 rounded-[9px] border border-rose-400/45 bg-rose-500/15 px-3 text-[12.5px] font-semibold text-rose-100 transition hover:border-rose-300"
              >
                清理失效({orphanBindingIds.length})
              </button>
            ) : null}
            <button
              type="button"
              onClick={handleBatchAutoMatch}
              disabled={devices.length === 0}
              className="inline-flex h-[38px] cursor-pointer items-center gap-1.5 rounded-[9px] border border-emerald-400/50 bg-gradient-to-b from-emerald-500/25 to-teal-600/18 px-3.5 text-[13px] font-semibold text-emerald-100 transition hover:border-emerald-300 disabled:opacity-45"
            >
              <Sparkles size={18} className="shrink-0 text-emerald-300" />
              一键智能配对
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭绑定总表"
              className="grid h-[38px] w-[38px] cursor-pointer place-items-center rounded-[9px] border border-[#2a405e] bg-[#111f33] text-slate-300 transition hover:border-sky-400/60 hover:text-white"
            >
              <X size={20} className="shrink-0" />
            </button>
          </div>
        </div>

        {/* 筛选胶囊 + 搜索栏 */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1b2d45] bg-[#091220] px-6 py-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ["bindable", `全部可绑 (${stats.bindable})`],
                ["issues", `体检异常 (${stats.issueObjects})`],
                ["pending", `待绑定 (${stats.pending})`],
                ["bound", `已绑定 (${stats.bound})`],
                ["all", `全部图层 (${stats.total})`],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setFilterKind(k)}
                className={`h-[34px] cursor-pointer rounded-[8px] border px-3 text-[12.5px] font-semibold transition ${
                  filterKind === k
                    ? "border-sky-400 bg-sky-500/25 text-white shadow-[0_2px_8px_rgba(14,165,233,0.22)]"
                    : "border-[#223752] bg-[#0d192b] text-[#9ab0cd] hover:border-sky-400/45 hover:text-white"
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div className="relative w-[290px] max-w-full">
            <Search
              size={17}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#7e98ba]"
            />
            <TbInput
              type="text"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜索画布元素、设备名或指标..."
              className={`${NGX_INPUT_CLS} w-full pl-9`}
            />
          </div>
        </div>

        {bannerNotice ? (
          <div className="flex items-center justify-between border-b border-emerald-400/25 bg-emerald-500/12 px-6 py-2 text-[13px] text-emerald-200">
            <span className="flex items-center gap-2">
              <Check size={17} className="shrink-0 text-emerald-300" />
              {bannerNotice}
            </span>
            <button
              type="button"
              onClick={() => setBannerNotice(null)}
              className="cursor-pointer text-[12px] text-emerald-300 hover:underline"
            >
              收起
            </button>
          </div>
        ) : null}

        {/* 表格主体 */}
        <div className="sgue-scroll flex-1 overflow-auto px-6 py-4">
          {filteredRows.length === 0 ? (
            <div className="grid h-56 place-items-center rounded-[12px] border border-dashed border-[#243b59] bg-[#091322]/70 text-[14px] text-[#8ba4c7]">
              当前筛选条件下暂无元素
            </div>
          ) : (
            <table className="w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-[#213652] bg-[#0d192c] text-[12px] font-semibold text-[#9fb5d1]">
                  <th className="rounded-tl-[9px] px-3 py-2.5">画布元素</th>
                  <th className="w-[240px] px-3 py-2.5">关联现场设备 / 分区</th>
                  <th className="w-[225px] px-3 py-2.5">显示实时指标</th>
                  <th className="w-[175px] px-3 py-2.5">阈值与交互</th>
                  <th className="w-[130px] px-3 py-2.5">当前实时值</th>
                  <th className="w-[175px] rounded-tr-[9px] px-3 py-2.5 text-right">快捷操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#182940]">
                {filteredRows.map((obj) => {
                  const role = classifyHmiObjectRole(obj);
                  const roleBadge = ROLE_BADGE_META[role];
                  const rawTxt = extractObjectRawText(obj);
                  const sym = symbolBindings[obj.id];
                  const dk0 = sym?.dataKeys?.[0];
                  const extraSlotCount = Math.max(0, (sym?.dataKeys?.length ?? 0) - 1);
                  const resolvedEnt = resolveTbTargetEntity(
                    sym?.targetDevice,
                    entityAliases,
                    candidates,
                  );
                  const liveEval = evaluateElementLiveRender(sym, entityAliases, liveValues);
                  const rawVal =
                    resolvedEnt?.id && dk0?.name
                      ? liveValues[resolvedEnt.id]?.[dk0.name]
                      : undefined;
                  const peerCount = sym
                    ? findPeerObjectsForFormatPainter({
                        sourceObject: obj,
                        objects: store.project.objects,
                        devices,
                        existingSymbols: symbolBindings,
                      }).length
                    : 0;
                  const allThresholds = (sym?.dataKeys ?? []).flatMap(
                    (dk) => dk.thresholds ?? [],
                  );
                  const clickType = sym?.interactions?.onClick?.type;
                  const actionTag =
                    clickType && clickType !== "NONE" ? ACTION_SHORT_CN[clickType] || "交互" : "";

                  return (
                    <tr
                      key={obj.id}
                      className="bg-[#0b1525] transition-colors hover:bg-[#101f36]"
                    >
                      {/* 1. 画布元素 */}
                      <td className="px-3 py-2.5 align-middle">
                        <div className="flex items-center gap-2">
                          <span
                            className={`shrink-0 rounded border px-1.5 py-0.5 text-[11px] font-semibold ${roleBadge.cls}`}
                          >
                            {roleBadge.label}
                          </span>
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => {
                                store.setPrimary(obj.id);
                                store.select([obj.id]);
                                setInspectorOpen(true);
                                useHmiBindingStore.getState().triggerFocusPulse(obj.id);
                                onLocateObject?.(obj.id);
                                onClose();
                              }}
                              className="block max-w-[210px] cursor-pointer truncate text-left font-semibold text-white transition hover:text-sky-300"
                              title="点击定位到画布该元素"
                            >
                              {formatHmiObjectDisplayName(obj, store.project.objects)}
                            </button>
                            {issuesByObjectId.get(obj.id)?.[0] ? (
                              <div
                                className={`max-w-[220px] truncate text-[11px] font-medium ${
                                  issuesByObjectId.get(obj.id)![0]!.severity === "error"
                                    ? "text-rose-300"
                                    : "text-amber-300"
                                }`}
                                title={issuesByObjectId.get(obj.id)![0]!.suggestion}
                              >
                                {issuesByObjectId.get(obj.id)![0]!.summary}
                              </div>
                            ) : rawTxt && rawTxt !== obj.name ? (
                              <div className="max-w-[210px] truncate text-[11.5px] text-[#859fc2]">
                                原文：{rawTxt}
                              </div>
                            ) : null}
                          </div>
                        </div>
                      </td>

                      {/* 2. 关联设备下拉（即选即绑） */}
                      <td className="px-3 py-2.5 align-middle">
                        <NgxSelect
                          value={formatTargetSelectValue(sym)}
                          options={targetEntityOptions}
                          searchable
                          searchPlaceholder="搜索设备或分区..."
                          onChange={(val) => handleRowTargetChange(obj, val)}
                        />
                      </td>

                      {/* 3. 显示指标下拉（即选即改） */}
                      <td className="px-3 py-2.5 align-middle">
                        <div className="flex items-center gap-1.5">
                          <div className="min-w-0 flex-1">
                            <NgxSelect
                              value={dk0?.name || "__none__"}
                              options={buildMetricOptionsForEntity(resolvedEnt?.id, dk0?.name)}
                              searchable
                              searchPlaceholder="搜索中文指标..."
                              onChange={(newKey) => handleRowMetricChange(obj, newKey)}
                            />
                          </div>
                          {extraSlotCount > 0 ? (
                            <span
                              className="shrink-0 rounded bg-sky-500/20 px-1.5 py-0.5 text-[11px] font-semibold text-sky-300"
                              title="包含多指标槽位，点击右侧定位可精调每个槽位"
                            >
                              +{extraSlotCount}
                            </span>
                          ) : null}
                        </div>
                      </td>

                      {/* 4. 阈值与交互摘要 */}
                      <td className="px-3 py-2.5 align-middle">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {allThresholds.length > 0 ? (
                            <span className="inline-flex items-center gap-1 rounded-md border border-amber-400/30 bg-amber-500/12 px-2 py-0.5 text-[11.5px] font-medium text-amber-200">
                              {allThresholds.slice(0, 2).map((t, idx) => (
                                <span
                                  key={idx}
                                  className="inline-block h-2 w-2 rounded-full"
                                  style={{ backgroundColor: t.color }}
                                />
                              ))}
                              {allThresholds.length}级阈值
                            </span>
                          ) : null}
                          {actionTag ? (
                            <span className="rounded-md border border-emerald-400/30 bg-emerald-500/12 px-2 py-0.5 text-[11.5px] font-medium text-emerald-200">
                              {actionTag}
                            </span>
                          ) : null}
                          {allThresholds.length === 0 && !actionTag ? (
                            <span className="text-[12px] text-[#647d9e]">—</span>
                          ) : null}
                        </div>
                      </td>

                      {/* 5. 当前实时值 */}
                      <td className="px-3 py-2.5 align-middle font-mono text-[13px]">
                        {!sym ? (
                          <span className="font-sans text-[12px] text-amber-300/90">待绑定</span>
                        ) : dk0?.name ? (
                          <span
                            className={`font-bold ${liveEval?.blink ? "animate-pulse" : ""}`}
                            style={{ color: liveEval?.thresholdColor || "#e2f1ff" }}
                          >
                            {formatTbDataKeyValue(rawVal, dk0)}
                          </span>
                        ) : liveEval?.isRunning !== undefined ? (
                          <span
                            className={
                              liveEval.isRunning ? "font-sans text-emerald-300" : "font-sans text-slate-400"
                            }
                          >
                            {liveEval.isRunning ? "运行中" : "已停机"}
                          </span>
                        ) : (
                          <span className="font-sans text-[12px] text-sky-300/80">已关联</span>
                        )}
                      </td>

                      {/* 6. 快捷操作：定位精调 / 格式刷同类 / 解绑 */}
                      <td className="px-3 py-2.5 text-right align-middle">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {sym && peerCount > 0 ? (
                            <button
                              type="button"
                              onClick={() => handleBrushRowToPeers(obj)}
                              title={`将该行的指标、阈值与动作一键刷给其余 ${peerCount} 个同类元素`}
                              className="inline-flex h-[32px] cursor-pointer items-center gap-1 rounded-[7px] border border-sky-400/45 bg-sky-500/16 px-2 text-[12px] font-semibold text-sky-200 transition hover:border-sky-300 hover:bg-sky-500/28"
                            >
                              <Sparkles size={15} className="shrink-0 text-sky-300" />
                              刷同类({peerCount})
                            </button>
                          ) : null}

                          <button
                            type="button"
                            onClick={() => {
                              store.setPrimary(obj.id);
                              store.select([obj.id]);
                              setInspectorOpen(true);
                              useHmiBindingStore.getState().triggerFocusPulse(obj.id);
                              onLocateObject?.(obj.id);
                              onClose();
                            }}
                            title="在画布选中该元素并打开右侧面板精调"
                            className="inline-flex h-[32px] cursor-pointer items-center gap-1 rounded-[7px] border border-[#2a4263] bg-[#101e33] px-2 text-[12px] font-medium text-[#d5e4f7] transition hover:border-sky-400/60 hover:text-white"
                          >
                            <LocateIcon size={15} className="shrink-0 text-sky-300" />
                            定位
                          </button>

                          {sym ? (
                            <button
                              type="button"
                              onClick={() => {
                                void ngxConfirm({
                                  title: "解除绑定",
                                  message: `确认解除「${obj.name || obj.id}」的数据绑定？`,
                                  confirmText: "解除",
                                  danger: true,
                                }).then((ok) => { if (ok) removeSymbol(obj.id); });
                              }}
                              title="解除该元素绑定"
                              className="grid h-[32px] w-[32px] cursor-pointer place-items-center rounded-[7px] border border-rose-500/35 bg-rose-950/30 text-rose-300 transition hover:border-rose-400 hover:text-rose-100"
                            >
                              <Unlink size={15} className="shrink-0" />
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </aside>
    </div>
  );
}
