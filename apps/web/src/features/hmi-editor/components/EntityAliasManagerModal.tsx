"use client";

import { Plus, Sparkles, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  resolveTbEntityAlias,
  type CandidatePlatformEntity,
  type TbAliasFilterType,
  type TbEntityAlias,
} from "@idt/data-adapter";
import { EnergyGlyph, resolveEquipmentGlyphName } from "@/components/EnergyGlyph";
import type { AuthHeadersConfig } from "@/core/vfsClient";
import { useStudioBusStore } from "@/stores/useStudioBusStore";
import {
  fetchAllPlatformDevices,
  fetchPlatformSites,
  type TbSiteAsset,
  type TbSiteDevice,
} from "../api/platform";
import { useHmiBindingStore } from "../stores/binding.store";

export interface EntityAliasManagerModalProps {
  open: boolean;
  onClose: () => void;
}

const INPUT_CLS =
  "h-8 w-full rounded-[5px] border border-[#30425b] bg-[#0c1624] px-2.5 text-xs text-[#e2ecf9] outline-none focus:border-[#38bdf8]";
const BTN_CLS =
  "inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[5px] border border-[#30425b] bg-[#162336] px-3 text-xs font-medium text-[#d6e3f4] transition-colors hover:border-[#38bdf8] hover:bg-[#1d3049]";

export function EntityAliasManagerModal({ open, onClose }: EntityAliasManagerModalProps) {
  const auth = useStudioBusStore((s) => s.auth as AuthHeadersConfig);
  const binding = useHmiBindingStore((s) => s.binding);
  const selectSite = useHmiBindingStore((s) => s.selectSite);
  const entityAliases = useHmiBindingStore((s) => s.entityAliases);
  const upsertAlias = useHmiBindingStore((s) => s.upsertEntityAlias);
  const removeAlias = useHmiBindingStore((s) => s.removeEntityAlias);

  const [sites, setSites] = useState<TbSiteAsset[]>([]);
  const [devices, setDevices] = useState<TbSiteDevice[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [aliasName, setAliasName] = useState("");
  const [filterType, setFilterType] = useState<TbAliasFilterType>("singleEntity");
  const [singleDeviceId, setSingleDeviceId] = useState("");
  const [multiDeviceIds, setMultiDeviceIds] = useState<string[]>([]);
  const [deviceTypeKw, setDeviceTypeKw] = useState("");
  const [deviceNameKw, setDeviceNameKw] = useState("");
  const [searchKw, setSearchKw] = useState("");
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
      return;
    }
    let cancelled = false;
    void fetchAllPlatformDevices(auth, binding.siteId, { pageSize: 200 })
      .then((res) => {
        if (!cancelled) {
          setDevices(res.data);
          if (!singleDeviceId && res.data[0]) setSingleDeviceId(res.data[0].id);
        }
      })
      .catch(() => {
        if (!cancelled) setDevices([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open, auth, binding.siteId, singleDeviceId]);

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

  const filteredDevices = useMemo(() => {
    const q = searchKw.trim().toLowerCase();
    if (!q) return devices;
    return devices.filter((d) => `${d.label} ${d.name} ${d.type}`.toLowerCase().includes(q));
  }, [devices, searchKw]);

  if (!open) return null;

  const aliasList = Object.values(entityAliases);

  const startEdit = (item: TbEntityAlias) => {
    setEditingId(item.id);
    setAliasName(item.alias);
    setFilterType(item.filter.type);
    if (item.filter.type === "singleEntity") {
      setSingleDeviceId(item.filter.singleEntity?.id ?? "");
    } else if (item.filter.type === "entityList") {
      setMultiDeviceIds(item.filter.entityList ?? []);
    } else if (item.filter.type === "deviceType") {
      setDeviceTypeKw((item.filter.deviceTypes ?? [])[0] ?? "");
      setDeviceNameKw(item.filter.deviceNameFilter ?? "");
    }
  };

  const resetForm = () => {
    setEditingId(null);
    setAliasName("");
    setFilterType("singleEntity");
    setMultiDeviceIds([]);
    setDeviceTypeKw("");
    setDeviceNameKw("");
  };

  const handleSaveAlias = () => {
    const cleanName = aliasName.trim();
    if (!cleanName) {
      setNotice("请填写别名名称（例如：1#冷水机组、总进线电表）");
      return;
    }
    const id = editingId || `alias_${Date.now().toString(36)}`;
    let entry: TbEntityAlias;
    if (filterType === "singleEntity") {
      if (!singleDeviceId) {
        setNotice("请选择一台目标现场设备");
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
    } else if (filterType === "entityList") {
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
    setNotice(`已保存实体别名「${cleanName}」`);
    resetForm();
  };

  const handleAutoGenerateFromSite = () => {
    if (devices.length === 0) {
      setNotice("当前场站暂无可用现场设备，请先确认上方场站选择");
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
    setNotice(`已从当前场站自动生成/同步 ${added} 个设备实体别名`);
  };

  return (
    <div
      className="fixed inset-0 z-[10020] flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-label="实体别名管理器"
      onClick={onClose}
    >
      <div
        className="flex max-h-[86vh] w-[820px] max-w-[96vw] flex-col overflow-hidden rounded-[12px] border border-[#2a4365] bg-[#0b1524] text-[#e2ecf9] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#1e3148] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <EnergyGlyph name="asset-model" size={20} className="text-[#38bdf8]" />
            <div>
              <strong className="block text-[15px] font-semibold text-white">
                实体别名管理器（ThingsBoard Entity Aliases）
              </strong>
              <span className="text-[11px] text-[#8ba3c4]">
                所有画布图元的「数据」与「动作」均通过别名解耦绑定；更换场站或硬件时只需在此改一次映射
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid h-7 w-7 cursor-pointer place-items-center rounded border border-[#30425b] bg-[#162336] text-[#98adca] hover:text-white"
          >
            <X size={15} />
          </button>
        </div>

        {/* Site selector + 1-click batch generator */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1e3148] bg-[#0f1c2f] px-5 py-2.5">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-medium text-[#98adca]">当前大屏归属场站：</span>
            <select
              className="h-8 min-w-[220px] rounded-[5px] border border-[#30425b] bg-[#0b1524] px-2 text-xs text-[#e2ecf9] outline-none"
              value={binding.siteId}
              onChange={(e) => {
                const picked = sites.find((s) => s.id.id === e.target.value);
                selectSite(e.target.value, picked?.label || picked?.name || "");
              }}
            >
              <option value="">-- 选择 Guard 平台场站 --</option>
              {sites.map((s) => (
                <option key={s.id.id} value={s.id.id}>
                  {s.label || s.name}
                </option>
              ))}
            </select>
            <span className="text-[11px] text-[#64748b]">
              已发现 {devices.length} 台现场设备
            </span>
          </div>

          <button
            type="button"
            onClick={handleAutoGenerateFromSite}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[5px] border border-[#0ea5e9] bg-[#0284c7]/25 px-3 text-xs font-semibold text-[#7dd3fc] hover:bg-[#0284c7]/40"
          >
            <Sparkles size={13} />
            一键从场站设备生成全部别名
          </button>
        </div>

        {notice ? (
          <div className="border-b border-[#1e3148] bg-[#064e3b]/35 px-5 py-1.5 text-xs text-[#6ee7b7]">
            {notice}
          </div>
        ) : null}

        {/* Body: Left = Existing Aliases, Right = Add/Edit Form */}
        <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-[#1e3148] overflow-hidden md:grid-cols-[1.15fr_1fr] md:divide-x md:divide-y-0">
          {/* Left list */}
          <div className="flex flex-col gap-2 overflow-y-auto p-4">
            <div className="flex items-center justify-between text-xs font-semibold text-[#98adca]">
              <span>已声明实体别名（{aliasList.length}）</span>
              {editingId ? (
                <button
                  type="button"
                  onClick={resetForm}
                  className="cursor-pointer text-[11px] text-[#38bdf8] hover:underline"
                >
                  + 切回新建别名
                </button>
              ) : null}
            </div>

            {aliasList.length === 0 ? (
              <div className="rounded-[8px] border border-dashed border-[#30425b] p-6 text-center text-xs text-[#718aa8]">
                暂无实体别名。可点击右上角「一键从场站设备生成全部别名」，或在右侧手动新建。
              </div>
            ) : (
              aliasList.map((al) => {
                const resolved = resolveTbEntityAlias(al, candidates);
                const first = resolved[0];
                return (
                  <div
                    key={al.id}
                    className={`flex items-center justify-between gap-2 rounded-[7px] border px-3 py-2 text-xs transition-colors ${
                      editingId === al.id
                        ? "border-[#38bdf8] bg-[#0c253d]"
                        : "border-[#22344a] bg-[#111e30] hover:border-[#365375]"
                    }`}
                  >
                    <div
                      className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5"
                      onClick={() => startEdit(al)}
                    >
                      <EnergyGlyph
                        name={resolveEquipmentGlyphName(
                          `${first?.type ?? ""} ${first?.label ?? al.alias}`,
                        )}
                        size={18}
                        className="shrink-0 text-[#38bdf8]"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <strong className="truncate font-semibold text-white">{al.alias}</strong>
                          <span className="rounded bg-[#1e3148] px-1.5 py-0.5 text-[10px] text-[#93c5fd]">
                            {al.filter.type === "singleEntity"
                              ? "单实体"
                              : al.filter.type === "entityList"
                                ? `多设备(${resolved.length})`
                                : `动态规则(${resolved.length})`}
                          </span>
                        </div>
                        <div className="mt-0.5 truncate text-[11px] text-[#7f95b2]">
                          {first
                            ? `映射实体：${first.label || first.name}${resolved.length > 1 ? ` 等 ${resolved.length} 台` : ""}`
                            : "待匹配平台实体"}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      title="删除该别名"
                      onClick={() => removeAlias(al.id)}
                      className="grid h-6 w-6 shrink-0 cursor-pointer place-items-center rounded text-[#94a3b8] hover:bg-[#3b1822] hover:text-[#f87171]"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                );
              })
            )}
          </div>

          {/* Right editor */}
          <div className="flex flex-col gap-3 overflow-y-auto p-4">
            <div className="text-xs font-semibold text-[#7dd3fc]">
              {editingId ? "编辑实体别名" : "新建实体别名"}
            </div>

            <label className="flex flex-col gap-1 text-xs text-[#98adca]">
              别名名称（画面与测点引用名）
              <input
                className={INPUT_CLS}
                placeholder="例如：1#开利热泵 / 冷冻循环泵A / 总进线表"
                value={aliasName}
                onChange={(e) => setAliasName(e.target.value)}
              />
            </label>

            <label className="flex flex-col gap-1 text-xs text-[#98adca]">
              实体筛选器类型（对齐 ThingsBoard Alias Filter）
              <select
                className={INPUT_CLS}
                value={filterType}
                onChange={(e) => setFilterType(e.target.value as TbAliasFilterType)}
              >
                <option value="singleEntity">指定单台设备 / 资产 (Single Entity)</option>
                <option value="entityList">多台设备集合 (Entity List)</option>
                <option value="deviceType">按设备类型 / 名称前缀动态匹配 (Device Type)</option>
              </select>
            </label>

            {filterType === "singleEntity" ? (
              <div className="flex flex-col gap-1.5 text-xs text-[#98adca]">
                <span>选择 Guard 平台现场设备</span>
                <input
                  className={INPUT_CLS}
                  placeholder="搜索设备名称、位号或型号..."
                  value={searchKw}
                  onChange={(e) => setSearchKw(e.target.value)}
                />
                <select
                  className={INPUT_CLS}
                  value={singleDeviceId}
                  onChange={(e) => {
                    setSingleDeviceId(e.target.value);
                    const hit = devices.find((d) => d.id === e.target.value);
                    if (hit && !aliasName.trim()) setAliasName(hit.label || hit.name);
                  }}
                >
                  <option value="">-- 请选择现场设备 --</option>
                  {filteredDevices.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.label || d.name} ({d.type})
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            {filterType === "entityList" ? (
              <div className="flex flex-col gap-1.5 text-xs text-[#98adca]">
                <span>勾选多台设备（已选 {multiDeviceIds.length} 台）</span>
                <div className="max-h-40 overflow-y-auto rounded border border-[#30425b] bg-[#0c1624] p-2">
                  {devices.map((d) => {
                    const checked = multiDeviceIds.includes(d.id);
                    return (
                      <label
                        key={d.id}
                        className="flex cursor-pointer items-center gap-2 py-1 text-xs text-[#d6e3f4]"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setMultiDeviceIds((prev) =>
                              e.target.checked
                                ? [...prev, d.id]
                                : prev.filter((x) => x !== d.id),
                            )
                          }
                        />
                        <span className="truncate">{d.label || d.name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {filterType === "deviceType" ? (
              <div className="flex flex-col gap-2 text-xs text-[#98adca]">
                <label className="flex flex-col gap-1">
                  设备类型精确匹配（可选）
                  <input
                    className={INPUT_CLS}
                    placeholder="如：HVAC_HEAT_PUMP 或留空匹配全部类型"
                    value={deviceTypeKw}
                    onChange={(e) => setDeviceTypeKw(e.target.value)}
                  />
                </label>
                <label className="flex flex-col gap-1">
                  设备名称包含关键字（可选）
                  <input
                    className={INPUT_CLS}
                    placeholder="如：热泵 或 水泵"
                    value={deviceNameKw}
                    onChange={(e) => setDeviceNameKw(e.target.value)}
                  />
                </label>
              </div>
            ) : null}

            <div className="mt-auto flex gap-2 pt-2">
              <button
                type="button"
                onClick={handleSaveAlias}
                className="inline-flex h-8 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-[5px] border border-[#0284c7] bg-[#0284c7] px-3 text-xs font-semibold text-white hover:bg-[#0369a1]"
              >
                <Plus size={14} />
                {editingId ? "保存别名修改" : "添加至别名池"}
              </button>
              <button type="button" onClick={onClose} className={BTN_CLS}>
                完成
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
