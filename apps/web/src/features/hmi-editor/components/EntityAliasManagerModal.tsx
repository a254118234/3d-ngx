"use client";

import { TbInput } from "@/components/TbFields";
import { useEffect, useMemo, useState } from "react";
import {
  matchConcreteEntityForAlias,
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
import { ngxConfirm } from "./ngxConfirm";
import {
  fetchPlatformSites,
  fetchScopedPlatformAssets,
  fetchScopedPlatformDevices,
  translateDeviceTypeCn,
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
  { value: "singleEntity", label: "单台设备", badge: "推荐" },
  { value: "singleAsset", label: "单个资产", badge: "资产" },
  { value: "entityList", label: "多台设备", badge: "集合" },
  { value: "deviceType", label: "设备类型", badge: "批量" },
];

const NUMBER_FILTER_OPTIONS: readonly NgxSelectOption[] = [
  { value: "", label: "不限编号" },
  { value: "1#", label: "1# 机组" },
  { value: "2#", label: "2# 机组" },
  { value: "3#", label: "3# 机组" },
  { value: "4#", label: "4# 机组" },
  { value: "5#", label: "5# 机组" },
  { value: "6#", label: "6# 机组" },
  { value: "7#", label: "7# 机组" },
  { value: "8#", label: "8# 机组" },
  { value: "9#", label: "9# 机组" },
];

const STD_DEVICE_TYPE_PRESETS: readonly NgxSelectOption[] = [
  { value: "风冷冷水机", label: "冷热源主机" },
  { value: "立式管道离心泵", label: "循环水泵" },
  { value: "群控控制柜", label: "群控控制柜" },
  { value: "多功能电能表", label: "智能电表" },
  { value: "室外气象站", label: "气象传感器" },
];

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
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [aliasName, setAliasName] = useState("");
  const [filterMode, setFilterMode] = useState<UiAliasFilterMode>("singleEntity");
  const [singleDeviceId, setSingleDeviceId] = useState("");
  const [singleAssetId, setSingleAssetId] = useState("");
  const [multiDeviceIds, setMultiDeviceIds] = useState<string[]>([]);
  const [deviceTypeKw, setDeviceTypeKw] = useState("风冷冷水机");
  const [deviceNameKw, setDeviceNameKw] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setNotice(null);
      setIsCreatingNew(false);
      return;
    }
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
      fetchScopedPlatformDevices(auth, binding.siteId, binding.groupId, binding.siteName),
      fetchScopedPlatformAssets(
        auth,
        binding.siteId,
        binding.groupId,
        binding.viewType || "space",
        binding.siteName,
      ),
    ])
      .then(([devList, assetList]) => {
        if (cancelled) return;
        setDevices(devList);
        setAssets(assetList);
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
  }, [open, auth, binding.siteId, binding.siteName, binding.groupId, binding.viewType]);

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

  const applyAliasToForm = (item: TbEntityAlias, pool: CandidatePlatformEntity[]) => {
    setIsCreatingNew(false);
    setEditingId(item.id);
    setAliasName(item.alias);

    if (item.filter.type === "singleEntity") {
      if (item.filter.singleEntity?.entityType === "ASSET") {
        setFilterMode("singleAsset");
        const matched = matchConcreteEntityForAlias(item, pool);
        const directId = item.filter.singleEntity.id ?? "";
        const validInAssets = assets.some((a) => a.id === directId);
        setSingleAssetId(
          validInAssets ? directId : matched?.id ?? (assets.length === 0 ? directId : ""),
        );
      } else {
        setFilterMode("singleEntity");
        const matched = matchConcreteEntityForAlias(item, pool);
        const directId = item.filter.singleEntity?.id ?? "";
        const validInDevs = devices.some((d) => d.id === directId);
        setSingleDeviceId(
          validInDevs ? directId : matched?.id ?? (devices.length === 0 ? directId : ""),
        );
      }
    } else if (item.filter.type === "entityList") {
      setFilterMode("entityList");
      setMultiDeviceIds(item.filter.entityList ?? []);
    } else if (item.filter.type === "deviceType" && item.filter.resolveMultiple === false) {
      const matched = matchConcreteEntityForAlias(item, pool);
      setFilterMode("singleEntity");
      setSingleDeviceId(matched?.id ?? "");
      setDeviceTypeKw(translateDeviceTypeCn((item.filter.deviceTypes ?? [])[0]));
      setDeviceNameKw(item.filter.deviceNameFilter ?? "");
    } else {
      setFilterMode("deviceType");
      const firstType = (item.filter.deviceTypes ?? [])[0] ?? "";
      setDeviceTypeKw(firstType ? translateDeviceTypeCn(firstType) : "风冷冷水机");
      setDeviceNameKw(item.filter.deviceNameFilter ?? "");
    }
  };

  useEffect(() => {
    if (!open || isCreatingNew) return;
    const list = Object.values(entityAliases);
    if (list.length === 0) {
      setEditingId(null);
      if (devices[0] && !singleDeviceId) {
        setSingleDeviceId(devices[0].id);
        if (!aliasName) setAliasName(devices[0].label || devices[0].name);
      }
      return;
    }
    const target = (editingId ? entityAliases[editingId] : undefined) ?? list[0]!;
    applyAliasToForm(target, candidates);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, candidates, entityAliases, isCreatingNew]);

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

  const deviceOptions = useMemo<NgxSelectOption[]>(
    () => [
      { value: "", label: devices.length > 0 ? "选择设备..." : "暂无设备" },
      ...devices.map((d) => ({
        value: d.id,
        label: d.label || d.name,
        badge: translateDeviceTypeCn(d.type).slice(0, 4),
      })),
    ],
    [devices],
  );

  const assetOptions = useMemo<NgxSelectOption[]>(
    () => [
      { value: "", label: assets.length > 0 ? "选择资产..." : "暂无资产" },
      ...assets.map((a) => ({
        value: a.id,
        label: a.label || a.name,
      })),
    ],
    [assets],
  );

  const deviceTypeOptions = useMemo<NgxSelectOption[]>(() => {
    const map = new Map<string, NgxSelectOption>();
    for (const d of devices) {
      if (!d.type) continue;
      const cn = translateDeviceTypeCn(d.type);
      if (!map.has(d.type)) {
        map.set(d.type, { value: d.type, label: cn });
      }
    }
    for (const p of STD_DEVICE_TYPE_PRESETS) {
      if (!Array.from(map.values()).some((o) => o.label === p.label || o.value === p.value)) {
        map.set(p.value, p);
      }
    }
    if (deviceTypeKw && !map.has(deviceTypeKw)) {
      map.set(deviceTypeKw, {
        value: deviceTypeKw,
        label: translateDeviceTypeCn(deviceTypeKw),
      });
    }
    return Array.from(map.values());
  }, [devices, deviceTypeKw]);

  const symbolBindings = useHmiBindingStore((s) => s.symbolBindings);
  const aliasRefMap = useMemo<Record<string, string[]>>(() => {
    const map: Record<string, string[]> = {};
    const addRef = (aliasId: string | undefined, refLabel: string) => {
      if (!aliasId) return;
      const list = map[aliasId] ?? [];
      if (!list.includes(refLabel)) list.push(refLabel);
      map[aliasId] = list;
    };
    for (const [objId, sym] of Object.entries(symbolBindings)) {
      const lbl = sym.targetDevice?.label || objId;
      if (sym.targetDevice?.type === "entity" && sym.targetDevice.entityAliasId) {
        addRef(sym.targetDevice.entityAliasId, lbl);
      }
      for (const dk of sym.dataKeys ?? []) {
        if (dk.entityAliasId) addRef(dk.entityAliasId, lbl);
      }
      if (sym.interactions?.onClick?.targetDevice?.entityAliasId) {
        addRef(sym.interactions.onClick.targetDevice.entityAliasId, lbl);
      }
      if (sym.interactions?.onDoubleClick?.targetDevice?.entityAliasId) {
        addRef(sym.interactions.onDoubleClick.targetDevice.entityAliasId, lbl);
      }
    }
    return map;
  }, [symbolBindings]);

  if (!open) return null;

  const aliasList = Object.values(entityAliases);
  const currentSiteLabel =
    binding.siteName ||
    sites.find((s) => s.id.id === binding.siteId)?.label ||
    sites.find((s) => s.id.id === binding.siteId)?.name ||
    "未选项目空间";
  const currentGroupLabel = binding.groupName || "全站";

  const startEdit = (item: TbEntityAlias) => {
    setNotice(null);
    applyAliasToForm(item, candidates);
  };

  const startCreateNew = () => {
    setNotice(null);
    setIsCreatingNew(true);
    setEditingId(null);
    setFilterMode("singleEntity");
    const firstDev = devices[0];
    setSingleDeviceId(firstDev?.id ?? "");
    setAliasName(firstDev ? firstDev.label || firstDev.name : "");
    setMultiDeviceIds([]);
    setDeviceTypeKw(deviceTypeOptions[0]?.value ?? "风冷冷水机");
    setDeviceNameKw("");
  };

  const handleSaveAlias = () => {
    const cleanName = aliasName.trim();
    if (!cleanName) {
      setNotice("请填写名称");
      return;
    }
    const id = editingId || `alias_${Date.now().toString(36)}`;
    let entry: TbEntityAlias;
    if (filterMode === "singleEntity") {
      if (!singleDeviceId || !devices.some((d) => d.id === singleDeviceId)) {
        setNotice("请选择关联设备");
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
      if (!singleAssetId || !assets.some((a) => a.id === singleAssetId)) {
        setNotice("请选择关联资产");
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
        setNotice("请勾选设备");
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
    setIsCreatingNew(false);
    setEditingId(id);
    setNotice(`已保存「${cleanName}」`);
  };

  const handleAutoGenerateFromScope = () => {
    if (devices.length === 0 && assets.length === 0) {
      setNotice("暂无设备或资产");
      return;
    }
    let added = 0;
    let firstGeneratedId: string | null = null;
    for (const dev of devices) {
      const aid = `alias_${dev.id.slice(0, 8)}`;
      if (!firstGeneratedId) firstGeneratedId = aid;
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
      if (!firstGeneratedId) firstGeneratedId = aid;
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
    setIsCreatingNew(false);
    if (firstGeneratedId) setEditingId(firstGeneratedId);
    setNotice(`已生成 ${added} 项`);
  };

  const handleDeleteAliasGuarded = async (al: TbEntityAlias) => {
    const refs = aliasRefMap[al.id] ?? [];
    if (refs.length > 0) {
      setNotice(`正被 ${refs.length} 处引用，请先解绑`);
      return;
    }
    if (!(await ngxConfirm({ title: "删除别名", message: `确认删除别名「${al.alias}」？`, confirmText: "删除", danger: true }))) {
      return;
    }
    const remaining = aliasList.filter((item) => item.id !== al.id);
    removeAlias(al.id);
    if (editingId === al.id) {
      if (remaining[0]) applyAliasToForm(remaining[0], candidates);
      else startCreateNew();
    }
    setNotice(`已删除「${al.alias}」`);
  };

  const selectedDevExists = Boolean(singleDeviceId && devices.some((d) => d.id === singleDeviceId));
  const selectedAssetExists = Boolean(singleAssetId && assets.some((a) => a.id === singleAssetId));

  return (
    <div
      className="fixed inset-0 z-[10020] flex justify-end bg-black/55 backdrop-blur-[2px]"
      role="dialog"
      aria-label="别名管理"
      onClick={onClose}
    >
      <aside
        className="ngx-right-drawer-anim flex h-full w-[min(88vw,920px)] flex-col overflow-hidden border-l border-[#2a4365] bg-[#0b1525] text-[#f1f5f9] shadow-[-24px_0_64px_rgba(2,6,23,0.88)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 极简右侧抽屉顶栏 */}
        <div className="flex h-[64px] shrink-0 items-center justify-between border-b border-[#1e3148] bg-gradient-to-r from-[#0d192c] to-[#0a1424] px-6">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-[10px] border border-sky-400/35 bg-sky-500/15 text-sky-300">
              <EnergyGlyph name="protocol-gateway" size={22} />
            </div>
            <strong className="text-[18px] font-semibold text-white">别名管理</strong>
            {binding.siteId ? (
              <span className="ml-2 rounded-full border border-sky-400/25 bg-sky-500/12 px-3 py-1 text-[13px] font-medium text-sky-200">
                {currentSiteLabel} · {currentGroupLabel} · {devices.length}台设备
              </span>
            ) : (
              <div className="ml-2 w-[220px]">
                <NgxSelect
                  size="sm"
                  value={binding.siteId}
                  options={siteOptions}
                  placeholder="选择项目空间..."
                  onChange={(val) => {
                    const picked = sites.find((s) => s.id.id === val);
                    selectSite(val, picked?.label || picked?.name || "");
                  }}
                />
              </div>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={startCreateNew}
              className="inline-flex h-[40px] cursor-pointer items-center gap-1.5 rounded-[9px] border border-[#2f4b6e] bg-[#132338] px-3.5 text-[13.5px] font-semibold text-sky-200 transition hover:border-sky-400/60 hover:text-white"
            >
              <Plus size={18} className="text-sky-300" />
              新建
            </button>
            <button
              type="button"
              onClick={handleAutoGenerateFromScope}
              className="inline-flex h-[40px] cursor-pointer items-center gap-1.5 rounded-[9px] border border-sky-400/55 bg-gradient-to-b from-sky-500/30 to-blue-600/22 px-3.5 text-[13.5px] font-semibold text-white shadow-sm transition hover:border-sky-300"
            >
              <Sparkles size={18} className="text-sky-300" />
              一键生成
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭"
              className="ml-1 grid h-10 w-10 cursor-pointer place-items-center rounded-[9px] border border-[#2c4362] bg-[#142338] text-[#cbd5e1] transition hover:border-sky-400/50 hover:text-white"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {notice ? (
          <div
            className={`border-b border-[#1e3148] px-6 py-2.5 text-[13.5px] font-medium ${
              notice.includes("请") || notice.includes("引用")
                ? "bg-amber-950/55 text-amber-200"
                : "bg-emerald-950/45 text-emerald-300"
            }`}
          >
            {notice}
          </div>
        ) : null}

        <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-[#1e3148] overflow-hidden md:grid-cols-[1.12fr_1fr] md:divide-x md:divide-y-0">
          {/* 左侧：干净利落的别名列表 */}
          <div className="sgue-scroll flex flex-col gap-2.5 overflow-y-auto p-5">
            <div className="text-[14px] font-semibold text-[#c5d6ec]">
              别名列表 ({aliasList.length})
            </div>

            {aliasList.length === 0 ? (
              <div className="rounded-[12px] border border-dashed border-[#2c4362] bg-[#0d1829]/60 p-8 text-center text-[14px] text-[#7892b5]">
                暂无别名，点击右上角「一键生成」自动导入
              </div>
            ) : (
              aliasList.map((al) => {
                const resolved = resolveTbEntityAlias(al, candidates);
                const concreteHit = matchConcreteEntityForAlias(al, candidates);
                const first = concreteHit ?? resolved[0];
                const refs = aliasRefMap[al.id] ?? [];
                const isAsset =
                  al.filter.type === "singleEntity" &&
                  al.filter.singleEntity?.entityType === "ASSET";
                const isBatchRule =
                  al.filter.type === "deviceType" && al.filter.resolveMultiple !== false;
                const isBoundConcrete =
                  !isBatchRule &&
                  (candidates.length === 0
                    ? Boolean(al.filter.singleEntity?.id)
                    : Boolean(concreteHit));

                const targetDisplay = isBatchRule
                  ? `批量匹配 ${resolved.length} 台`
                  : first && (isBoundConcrete || al.filter.type === "entityList")
                    ? `${first.label || first.name}${resolved.length > 1 ? ` 等 ${resolved.length} 台` : ""}`
                    : "未绑定设备";

                const isSelected = editingId === al.id && !isCreatingNew;

                return (
                  <div
                    key={al.id}
                    className={`flex items-center justify-between gap-3 rounded-[11px] border px-3.5 py-3 transition-all ${
                      isSelected
                        ? "border-sky-400 bg-[#0e2947] shadow-[0_0_0_1px_rgba(56,189,248,0.3)]"
                        : "border-[#22364f] bg-[#101d30] hover:border-[#3c5e88]"
                    }`}
                  >
                    <div
                      className="flex min-w-0 flex-1 cursor-pointer items-center gap-3"
                      onClick={() => startEdit(al)}
                    >
                      <EnergyGlyph
                        name={
                          isAsset
                            ? "asset-model"
                            : resolveEquipmentGlyphName(
                                `${first?.type ?? ""} ${first?.label ?? al.alias}`,
                              )
                        }
                        size={23}
                        className="shrink-0 text-sky-400"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <strong className="truncate text-[14.5px] font-semibold text-white">
                            {al.alias}
                          </strong>
                          <span
                            className={`shrink-0 rounded-md px-2 py-0.5 text-[11.5px] font-semibold ${
                              isBatchRule
                                ? "bg-sky-500/18 text-sky-200"
                                : isBoundConcrete
                                  ? "bg-emerald-500/16 text-emerald-300"
                                  : "bg-amber-500/22 text-amber-300"
                            }`}
                          >
                            {isBatchRule ? "类型" : isBoundConcrete ? "已绑定" : "未绑定"}
                          </span>
                          {refs.length > 0 ? (
                            <span className="shrink-0 rounded-md bg-indigo-500/22 px-2 py-0.5 text-[11.5px] font-semibold text-indigo-200">
                              引用 {refs.length}
                            </span>
                          ) : null}
                        </div>
                        <div className="mt-1 truncate text-[13px] text-[#94accb]">
                          {targetDisplay}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      title={refs.length > 0 ? `被 ${refs.length} 处引用` : "删除"}
                      onClick={() => handleDeleteAliasGuarded(al)}
                      className={`grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-[8px] transition ${
                        refs.length > 0
                          ? "text-[#475569] hover:bg-amber-500/15 hover:text-amber-300"
                          : "text-[#94a3b8] hover:bg-rose-500/15 hover:text-rose-300"
                      }`}
                    >
                      <Trash2 size={18} />
                    </button>
                  </div>
                );
              })
            )}
          </div>

          {/* 右侧：大字号、零废话编辑区 */}
          <div className="sgue-scroll flex flex-col gap-4 overflow-y-auto bg-[#0c1728] p-6">
            <div className="flex items-center justify-between">
              <span className="text-[16px] font-semibold text-white">
                {editingId && !isCreatingNew ? "编辑别名" : "新建别名"}
              </span>
              {filterMode === "singleEntity" ? (
                <span
                  className={`rounded-full px-3 py-1 text-[12px] font-semibold ${
                    selectedDevExists
                      ? "bg-emerald-500/16 text-emerald-300"
                      : "bg-amber-500/20 text-amber-300"
                  }`}
                >
                  {selectedDevExists ? "已关联设备" : "待选设备"}
                </span>
              ) : null}
            </div>

            <div className={NGX_LABEL_CLS}>
              <span>匹配类型</span>
              <NgxSelect
                value={filterMode}
                options={ALIAS_FILTER_OPTIONS}
                searchable={false}
                onChange={(val) => {
                  const nextMode = val as UiAliasFilterMode;
                  setFilterMode(nextMode);
                  if (nextMode === "singleEntity" && !singleDeviceId && devices[0]) {
                    setSingleDeviceId(devices[0].id);
                  }
                  if (nextMode === "singleAsset" && !singleAssetId && assets[0]) {
                    setSingleAssetId(assets[0].id);
                  }
                }}
              />
            </div>

            {filterMode === "singleEntity" ? (
              <div className={NGX_LABEL_CLS}>
                <span>关联设备</span>
                <NgxSelect
                  value={selectedDevExists ? singleDeviceId : ""}
                  options={deviceOptions}
                  searchable
                  placeholder="选择设备..."
                  searchPlaceholder="搜索设备名称..."
                  onChange={(val) => {
                    setSingleDeviceId(val);
                    const hit = devices.find((d) => d.id === val);
                    if (hit && (!aliasName.trim() || isCreatingNew)) {
                      setAliasName(hit.label || hit.name);
                    }
                  }}
                />
              </div>
            ) : null}

            {filterMode === "singleAsset" ? (
              <div className={NGX_LABEL_CLS}>
                <span>关联资产</span>
                <NgxSelect
                  value={selectedAssetExists ? singleAssetId : ""}
                  options={assetOptions}
                  searchable
                  placeholder="选择资产..."
                  searchPlaceholder="搜索资产名称..."
                  onChange={(val) => {
                    setSingleAssetId(val);
                    const hit = assets.find((a) => a.id === val);
                    if (hit && (!aliasName.trim() || isCreatingNew)) {
                      setAliasName(hit.label || hit.name);
                    }
                  }}
                />
              </div>
            ) : null}

            {filterMode === "entityList" ? (
              <div className={NGX_LABEL_CLS}>
                <span>勾选设备 ({multiDeviceIds.length})</span>
                <div className="sgue-scroll max-h-56 space-y-1.5 overflow-y-auto rounded-[10px] border border-[#2d4666] bg-[#091220] p-3">
                  {devices.map((d) => {
                    const checked = multiDeviceIds.includes(d.id);
                    return (
                      <label
                        key={d.id}
                        className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-[14px] text-[#e2ecf9] hover:bg-[#13243b]"
                      >
                        <TbInput
                          type="checkbox"
                          className="h-4.5 w-4.5 accent-sky-500"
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
              <div className="grid grid-cols-2 gap-3">
                <div className={NGX_LABEL_CLS}>
                  <span>设备类型</span>
                  <NgxSelect
                    value={deviceTypeKw}
                    options={deviceTypeOptions}
                    searchable={false}
                    onChange={(val) => setDeviceTypeKw(val)}
                  />
                </div>
                <div className={NGX_LABEL_CLS}>
                  <span>编号筛选</span>
                  <NgxSelect
                    value={deviceNameKw}
                    options={
                      NUMBER_FILTER_OPTIONS.some((o) => o.value === deviceNameKw)
                        ? NUMBER_FILTER_OPTIONS
                        : [{ value: deviceNameKw, label: deviceNameKw }, ...NUMBER_FILTER_OPTIONS]
                    }
                    searchable={false}
                    onChange={(val) => setDeviceNameKw(val)}
                  />
                </div>
              </div>
            ) : null}

            <label className={NGX_LABEL_CLS}>
              <div className="flex items-center justify-between">
                <span>别名名称</span>
                {filterMode === "singleEntity" && selectedDevExists ? (
                  <button
                    type="button"
                    onClick={() => {
                      const hit = devices.find((d) => d.id === singleDeviceId);
                      if (hit) setAliasName(hit.label || hit.name);
                    }}
                    className="cursor-pointer text-[12.5px] font-medium text-sky-400 hover:text-sky-300"
                  >
                    同设备名
                  </button>
                ) : null}
              </div>
              <TbInput
                className={NGX_INPUT_CLS}
                placeholder="输入名称..."
                value={aliasName}
                onChange={(e) => setAliasName(e.target.value)}
              />
            </label>

            <button
              type="button"
              onClick={handleSaveAlias}
              className="mt-2 inline-flex h-[46px] cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-sky-400/60 bg-gradient-to-b from-sky-500 to-sky-600 text-[15px] font-semibold text-white shadow-[0_6px_18px_rgba(14,165,233,0.32)] transition hover:from-sky-400 hover:to-sky-500"
            >
              <Plus size={19} />
              保存
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
