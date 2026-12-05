"use client";

import { useEffect, useMemo, useState } from "react";
import {
  resolveTbEntityAlias,
  type CandidatePlatformEntity,
  type TbEntityAlias,
} from "@idt/data-adapter";
import {
  EgClose as X,
  EgPlus as Plus,
  EgSparkles as Sparkles,
  EgTrash as Trash2,
  EnergyGlyph,
  resolveEquipmentGlyphName,
} from "@/components/EnergyGlyph";
import type { AuthHeadersConfig } from "@/core/vfsClient";
import { useStudioBusStore } from "@/stores/useStudioBusStore";
import {
  fetchPlatformSites,
  fetchScopedPlatformAssets,
  fetchScopedPlatformDevices,
  type TbScopedAsset,
  type TbSiteAsset,
  type TbSiteDevice,
} from "../api/platform";
import { useHmiBindingStore } from "../stores/binding.store";
import { NGX_INPUT_CLS, NGX_LABEL_CLS, NgxSelect, type NgxSelectOption } from "./NgxSelect";

export interface EntityAliasManagerModalProps {
  open: boolean;
  onClose: () => void;
}

type UiAliasFilterMode = "singleEntity" | "singleAsset" | "entityList" | "deviceType";

const ALIAS_FILTER_OPTIONS: readonly NgxSelectOption[] = [
  {
    value: "singleEntity",
    label: "单台设备",
    badge: "设备",
  },
  {
    value: "singleAsset",
    label: "单个资产",
    badge: "资产",
  },
  {
    value: "entityList",
    label: "多台设备",
    badge: "集合",
  },
  {
    value: "deviceType",
    label: "类型匹配",
    badge: "动态",
  },
];

const VIEW_KIND_CN: Record<string, string> = {
  area: "用能区域",
  space: "空间位置",
  item: "用能分项",
  nature: "用能性质",
  physical: "物理结构",
};

export function EntityAliasManagerModal({ open, onClose }: EntityAliasManagerModalProps) {
  const auth = useStudioBusStore((s) => s.auth as AuthHeadersConfig);
  const binding = useHmiBindingStore((s) => s.binding);
  const selectSite = useHmiBindingStore((s) => s.selectSite);
  const entityAliases = useHmiBindingStore((s) => s.entityAliases);
  const upsertAlias = useHmiBindingStore((s) => s.upsertEntityAlias);
  const removeAlias = useHmiBindingStore((s) => s.removeEntityAlias);

  const [sites, setSites] = useState<TbSiteAsset[]>([]);
  const [devices, setDevices] = useState<TbSiteDevice[]>([]);
  const [assets, setAssets] = useState<TbScopedAsset[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [aliasName, setAliasName] = useState("");
  const [filterMode, setFilterMode] = useState<UiAliasFilterMode>("singleEntity");
  const [singleDeviceId, setSingleDeviceId] = useState("");
  const [singleAssetId, setSingleAssetId] = useState("");
  const [multiDeviceIds, setMultiDeviceIds] = useState<string[]>([]);
  const [deviceTypeKw, setDeviceTypeKw] = useState("");
  const [deviceNameKw, setDeviceNameKw] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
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
      .catch(() => {
        if (!cancelled) setSites([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open, auth, binding.siteId, selectSite]);

  useEffect(() => {
    if (!open || !binding.siteId) {
      setDevices([]);
      setAssets([]);
      return;
    }
    let cancelled = false;
    void Promise.all([
      fetchScopedPlatformDevices(auth, binding.siteId, binding.groupId),
      fetchScopedPlatformAssets(auth, binding.siteId, binding.groupId, binding.viewType || "space"),
    ])
      .then(([devList, assetList]) => {
        if (cancelled) return;
        setDevices(devList);
        setAssets(assetList);
        if (devList.length > 0 && !devList.some((d) => d.id === singleDeviceId)) {
          setSingleDeviceId(devList[0]!.id);
        } else if (devList.length === 0) {
          setSingleDeviceId("");
        }
        if (assetList.length > 0 && !assetList.some((a) => a.id === singleAssetId)) {
          setSingleAssetId(assetList[0]!.id);
        } else if (assetList.length === 0) {
          setSingleAssetId("");
        }
      })
      .catch(() => {
        if (!cancelled) {
          setDevices([]);
          setAssets([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, auth, binding.siteId, binding.groupId, binding.viewType]);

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

  if (!open) return null;

  const aliasList = Object.values(entityAliases);
  const currentSiteLabel =
    binding.siteName ||
    sites.find((s) => s.id.id === binding.siteId)?.label ||
    sites.find((s) => s.id.id === binding.siteId)?.name ||
    "未选场站";
  const currentGroupLabel = binding.groupName || "全站范围";
  const currentKindLabel = VIEW_KIND_CN[binding.viewType || "space"] || "空间位置";

  const startEdit = (item: TbEntityAlias) => {
    setEditingId(item.id);
    setAliasName(item.alias);
    if (item.filter.type === "singleEntity") {
      if (item.filter.singleEntity?.entityType === "ASSET") {
        setFilterMode("singleAsset");
        setSingleAssetId(item.filter.singleEntity.id ?? "");
      } else {
        setFilterMode("singleEntity");
        setSingleDeviceId(item.filter.singleEntity?.id ?? "");
      }
    } else if (item.filter.type === "entityList") {
      setFilterMode("entityList");
      setMultiDeviceIds(item.filter.entityList ?? []);
    } else if (item.filter.type === "deviceType") {
      setFilterMode("deviceType");
      setDeviceTypeKw((item.filter.deviceTypes ?? [])[0] ?? "");
      setDeviceNameKw(item.filter.deviceNameFilter ?? "");
    }
  };

  const resetForm = () => {
    setEditingId(null);
    setAliasName("");
    setFilterMode("singleEntity");
    setMultiDeviceIds([]);
    setDeviceTypeKw("");
    setDeviceNameKw("");
  };

  const handleSaveAlias = () => {
    const cleanName = aliasName.trim();
    if (!cleanName) {
      setNotice("请填写别名");
      return;
    }
    const id = editingId || `alias_${Date.now().toString(36)}`;
    let entry: TbEntityAlias;
    if (filterMode === "singleEntity") {
      if (!singleDeviceId) {
        setNotice("请选择目标设备");
        return;
      }
      entry = {
        id,
        alias: cleanName,
        filter: {
          type: "singleEntity",
          resolveMultiple: false,
          singleEntity: { entityType: "DEVICE", id: singleDeviceId },
        },
      };
    } else if (filterMode === "singleAsset") {
      if (!singleAssetId) {
        setNotice("请选择目标资产");
        return;
      }
      entry = {
        id,
        alias: cleanName,
        filter: {
          type: "singleEntity",
          resolveMultiple: false,
          singleEntity: { entityType: "ASSET", id: singleAssetId },
        },
      };
    } else if (filterMode === "entityList") {
      if (multiDeviceIds.length === 0) {
        setNotice("请至少勾选一台设备");
        return;
      }
      entry = {
        id,
        alias: cleanName,
        filter: {
          type: "entityList",
          resolveMultiple: true,
          entityType: "DEVICE",
          entityList: multiDeviceIds,
        },
      };
    } else {
      entry = {
        id,
        alias: cleanName,
        filter: {
          type: "deviceType",
          resolveMultiple: true,
          ...(deviceTypeKw.trim() ? { deviceTypes: [deviceTypeKw.trim()] } : {}),
          ...(deviceNameKw.trim() ? { deviceNameFilter: deviceNameKw.trim() } : {}),
        },
      };
    }
    upsertAlias(entry);
    setNotice(`已保存别名「${cleanName}」`);
    resetForm();
  };

  const handleAutoGenerateFromScope = () => {
    if (devices.length === 0 && assets.length === 0) {
      setNotice("当前范围暂无设备或资产");
      return;
    }
    let added = 0;
    for (const dev of devices) {
      const aid = `alias_${dev.id.slice(0, 8)}`;
      const label = (dev.label || dev.name).trim();
      upsertAlias({
        id: aid,
        alias: label,
        filter: {
          type: "singleEntity",
          resolveMultiple: false,
          singleEntity: { entityType: "DEVICE", id: dev.id },
        },
      });
      added += 1;
    }
    for (const ast of assets) {
      const aid = `alias_asset_${ast.id.slice(0, 8)}`;
      const label = (ast.label || ast.name).trim();
      upsertAlias({
        id: aid,
        alias: label,
        filter: {
          type: "singleEntity",
          resolveMultiple: false,
          singleEntity: { entityType: "ASSET", id: ast.id },
        },
      });
      added += 1;
    }
    setNotice(`已按锁定范围生成 ${added} 个别名（${devices.length} 设备 · ${assets.length} 资产）`);
  };

  return (
    <div
      className="fixed inset-0 z-[10020] flex items-center justify-center bg-black/72 p-4 backdrop-blur-[3px]"
      role="dialog"
      aria-label="别名管理"
      onClick={onClose}
    >
      <div
        className="flex max-h-[86vh] w-[880px] max-w-[96vw] flex-col overflow-hidden rounded-[14px] border border-[#2a4365] bg-[#0b1525] text-[#e6f0fc] shadow-[0_24px_64px_rgba(2,6,23,0.85)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#1e3148] bg-gradient-to-r from-[#0d192c] to-[#0a1424] px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="grid h-9 w-9 place-items-center rounded-[10px] border border-sky-400/35 bg-sky-500/15 text-sky-300">
              <EnergyGlyph name="asset-model" size={22} />
            </div>
            <div>
              <strong className="block text-[15.5px] font-semibold text-white">别名管理</strong>
              <span className="text-[12px] text-[#8ba3c4]">
                已锁定创建时选定的「场站与分组」范围，仅关联范围内的设备与资产
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="grid h-8 w-8 cursor-pointer place-items-center rounded-[8px] border border-[#2c4362] bg-[#142338] text-[#98adca] transition hover:border-sky-400/50 hover:text-white"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#1e3148] bg-[#0f1c2f] px-5 py-3">
          {binding.siteId ? (
            <div className="flex flex-wrap items-center gap-2 text-[12px]">
              <span className="rounded-md border border-sky-400/35 bg-sky-500/14 px-2 py-0.5 text-[11px] font-semibold text-sky-200">
                锁定范围
              </span>
              <span className="font-semibold text-white">{currentSiteLabel}</span>
              <span className="text-[#5c7899]">·</span>
              <span className="text-[#9fb5d1]">{currentKindLabel}</span>
              <span className="text-[#5c7899]">·</span>
              <span className="font-medium text-sky-300">{currentGroupLabel}</span>
              <span className="rounded-full bg-slate-800/90 px-2.5 py-0.5 text-[11.5px] text-sky-300">
                {devices.length} 设备 · {assets.length} 资产
              </span>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2 text-[12px]">
              <span className="font-medium text-[#9fb5d1]">场站</span>
              <div className="w-[210px]">
                <NgxSelect
                  size="sm"
                  value={binding.siteId}
                  options={siteOptions}
                  placeholder="选择场站..."
                  onChange={(val) => {
                    const picked = sites.find((s) => s.id.id === val);
                    selectSite(val, picked?.label || picked?.name || "");
                  }}
                />
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={handleAutoGenerateFromScope}
            className="inline-flex h-[34px] cursor-pointer items-center gap-1.5 rounded-[8px] border border-sky-400/55 bg-gradient-to-b from-sky-500/28 to-blue-600/20 px-3 text-[12px] font-semibold text-sky-100 shadow-sm transition hover:border-sky-300 hover:from-sky-500/38 hover:to-blue-600/30"
          >
            <Sparkles size={16} className="text-sky-300" />
            一键生成
          </button>
        </div>

        {notice ? (
          <div className="border-b border-[#1e3148] bg-emerald-950/45 px-5 py-2 text-[12px] font-medium text-emerald-300">
            {notice}
          </div>
        ) : null}

        <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-[#1e3148] overflow-hidden md:grid-cols-[1.15fr_1fr] md:divide-x md:divide-y-0">
          <div className="sgue-scroll flex flex-col gap-2 overflow-y-auto p-4">
            <div className="flex items-center justify-between text-[12.5px] font-semibold text-[#9fb5d1]">
              <span>别名列表（{aliasList.length}）</span>
              {editingId ? (
                <button
                  type="button"
                  onClick={resetForm}
                  className="cursor-pointer text-[12px] text-sky-400 hover:underline"
                >
                  + 新建
                </button>
              ) : null}
            </div>

            {aliasList.length === 0 ? (
              <div className="rounded-[10px] border border-dashed border-[#2c4362] bg-[#0d1829]/60 p-7 text-center text-[12.5px] leading-relaxed text-[#7892b5]">
                暂无别名，点击右上角「一键生成」按创建范围导入设备与资产。
              </div>
            ) : (
              aliasList.map((al) => {
                const resolved = resolveTbEntityAlias(al, candidates);
                const first = resolved[0];
                const isAsset =
                  al.filter.type === "singleEntity" &&
                  al.filter.singleEntity?.entityType === "ASSET";
                return (
                  <div
                    key={al.id}
                    className={`flex items-center justify-between gap-2 rounded-[9px] border px-3 py-2.5 text-[12.5px] transition-colors ${
                      editingId === al.id
                        ? "border-sky-400 bg-[#0d2642]"
                        : "border-[#22364f] bg-[#101d30] hover:border-[#395980]"
                    }`}
                  >
                    <div
                      className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5"
                      onClick={() => startEdit(al)}
                    >
                      <EnergyGlyph
                        name={
                          isAsset
                            ? "asset-model"
                            : resolveEquipmentGlyphName(`${first?.type ?? ""} ${first?.label ?? al.alias}`)
                        }
                        size={21}
                        className="shrink-0 text-sky-400"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <strong className="truncate font-semibold text-white">{al.alias}</strong>
                          <span className="shrink-0 rounded bg-sky-500/15 px-1.5 py-0.5 text-[10.5px] font-medium text-sky-300">
                            {al.filter.type === "singleEntity"
                              ? isAsset
                                ? "资产"
                                : "设备"
                              : al.filter.type === "entityList"
                                ? `多台(${resolved.length})`
                                : `类型(${resolved.length})`}
                          </span>
                        </div>
                        <div className="mt-0.5 truncate text-[11.5px] text-[#7f95b2]">
                          {first
                            ? `${isAsset ? "资产" : "设备"}：${first.label || first.name}${resolved.length > 1 ? ` 等 ${resolved.length} 项` : ""}`
                            : "待匹配实体"}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      title="删除"
                      onClick={() => removeAlias(al.id)}
                      className="grid h-7 w-7 shrink-0 cursor-pointer place-items-center rounded-[7px] text-[#94a3b8] transition hover:bg-rose-500/15 hover:text-rose-300"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                );
              })
            )}
          </div>

          <div className="sgue-scroll flex flex-col gap-3 overflow-y-auto p-4">
            <div className="text-[13px] font-semibold text-sky-300">
              {editingId ? "编辑别名" : "新建别名"}
            </div>

            <label className={NGX_LABEL_CLS}>
              <span>别名</span>
              <input
                className={NGX_INPUT_CLS}
                placeholder="如：模块机 1#、风冷热泵机组资产"
                value={aliasName}
                onChange={(e) => setAliasName(e.target.value)}
              />
            </label>

            <div className={NGX_LABEL_CLS}>
              <span>筛选方式</span>
              <NgxSelect
                value={filterMode}
                options={ALIAS_FILTER_OPTIONS}
                searchable={false}
                onChange={(val) => setFilterMode(val as UiAliasFilterMode)}
              />
            </div>

            {filterMode === "singleEntity" ? (
              <div className={NGX_LABEL_CLS}>
                <span>目标设备（{devices.length} 台）</span>
                <NgxSelect
                  value={singleDeviceId}
                  options={deviceOptions}
                  searchable
                  searchPlaceholder="输入设备名称筛选..."
                  onChange={(val) => {
                    setSingleDeviceId(val);
                    const hit = devices.find((d) => d.id === val);
                    if (hit && !aliasName.trim()) setAliasName(hit.label || hit.name);
                  }}
                />
              </div>
            ) : null}

            {filterMode === "singleAsset" ? (
              <div className={NGX_LABEL_CLS}>
                <span>目标资产（{assets.length} 项）</span>
                <NgxSelect
                  value={singleAssetId}
                  options={assetOptions}
                  searchable
                  searchPlaceholder="输入资产名称筛选..."
                  onChange={(val) => {
                    setSingleAssetId(val);
                    const hit = assets.find((a) => a.id === val);
                    if (hit && !aliasName.trim()) setAliasName(hit.label || hit.name);
                  }}
                />
              </div>
            ) : null}

            {filterMode === "entityList" ? (
              <div className="flex flex-col gap-1.5 text-[12px] font-medium text-[#9fb5d1]">
                <span>勾选设备（已选 {multiDeviceIds.length} 台）</span>
                <div className="sgue-scroll max-h-44 space-y-1.5 overflow-y-auto rounded-[9px] border border-[#243954] bg-[#091220] p-2.5">
                  {devices.map((d) => {
                    const checked = multiDeviceIds.includes(d.id);
                    return (
                      <label
                        key={d.id}
                        className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-[12px] text-[#dce8f8] hover:bg-[#122238]"
                      >
                        <input
                          type="checkbox"
                          className="h-4 w-4 accent-sky-500"
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setMultiDeviceIds([...multiDeviceIds, d.id]);
                            } else {
                              setMultiDeviceIds(multiDeviceIds.filter((x) => x !== d.id));
                            }
                          }}
                        />
                        <span className="truncate">{d.label || d.name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {filterMode === "deviceType" ? (
              <>
                <label className={NGX_LABEL_CLS}>
                  <span>设备类型</span>
                  <input
                    className={NGX_INPUT_CLS}
                    placeholder="如：风冷热泵、离心水泵"
                    value={deviceTypeKw}
                    onChange={(e) => setDeviceTypeKw(e.target.value)}
                  />
                </label>
                <label className={NGX_LABEL_CLS}>
                  <span>名称过滤</span>
                  <input
                    className={NGX_INPUT_CLS}
                    placeholder="可选：按设备名称关键字匹配"
                    value={deviceNameKw}
                    onChange={(e) => setDeviceNameKw(e.target.value)}
                  />
                </label>
              </>
            ) : null}

            <button
              type="button"
              onClick={handleSaveAlias}
              className="mt-1 inline-flex h-[38px] cursor-pointer items-center justify-center gap-1.5 rounded-[9px] border border-sky-400/60 bg-gradient-to-b from-sky-500 to-sky-600 text-[13px] font-semibold text-white shadow-[0_4px_14px_rgba(14,165,233,0.3)] transition hover:from-sky-400 hover:to-sky-500"
            >
              <Plus size={17} />
              {editingId ? "保存修改" : "保存别名"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
