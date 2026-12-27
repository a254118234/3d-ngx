"use client";

import { TbInput } from "@/components/TbFields";
import { disconnectGuard, getAuthSnapshot } from "@idt/data-adapter";
import {
  importRepairNotice,
  serializeProjectToJson,
  validateImportedProjectShape,
} from "@idt/hmi-core/project-json";
import {
  EgEye as Eye,
  EgFolderOpen as FolderOpen,
  EgRedo as Redo,
  EgUndo as Undo,
} from "@/icons/energy-glyph";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { createPortal } from "react-dom";
import { Link, useInRouterContext, useNavigate, useParams } from "react-router-dom";

import { readEngineSessionFallback } from "@/auth/AuthSession";
import { customerScopePath } from "@/auth/access";
import { readLastCustomerId, usableCustomerId } from "@/auth/customer-scope";
import { EnergyGlyph } from "@/components/EnergyGlyph";
import { routes, withBasePath } from "@/constants/routes";
import type { AuthHeadersConfig } from "@/core/vfsClient";
import { useStudioBusStore } from "@/stores/useStudioBusStore";

import { saveHmiProject } from "../api/projects";
import { useHmiBindingStore } from "../stores/binding.store";
import {
  applyImportedProject,
  SguePreviewStyle,
  SgueTopActions,
  useSguePreview,
} from "./ExportMenu";
import {
  formatReimportDiffNotice,
  isUnboundPendingObject,
  reconcileBindingsOnReimport,
  runSilentAutoMatchAfterImport,
} from "./lightweightBindingHelper";
import { useStudio } from "./StudioContext";

const TOP_ACTION =
  "flex h-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-[9px] border border-[#2a405e] bg-[#101d30]/95 px-3.5 text-[12.5px] font-medium text-slate-200 transition-all duration-150 hover:border-sky-400/55 hover:bg-[#172842] hover:text-white no-underline";

const TOP_IMPORT_BTN =
  "flex h-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-[9px] border border-emerald-400/45 bg-gradient-to-b from-emerald-500/20 to-teal-600/15 px-3.5 text-[12.5px] font-semibold text-emerald-100 shadow-[0_2px_10px_rgba(16,185,129,0.14)] transition-all duration-150 hover:border-emerald-300/75 hover:from-emerald-500/30 hover:to-teal-600/25";

const TOP_PRIMARY_SAVE =
  "flex h-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-[9px] border border-sky-400/60 bg-gradient-to-b from-sky-500/28 to-sky-600/22 px-3.5 text-[12.5px] font-semibold text-sky-100 shadow-[0_2px_10px_rgba(14,165,233,0.18)] transition-all duration-150 hover:border-sky-300/85 hover:from-sky-500/38 hover:to-sky-600/32 disabled:opacity-50";

function OptionalRouterNav() {
  const inRouter = useInRouterContext();
  return inRouter ? useNavigate() : null;
}

export function TopBar({
  draftStatus,
  designEnabled,
  onOpenAliasModal,
  onOpenSummaryModal,
  onOpenHealthModal,
}: {
  draftStatus: string;
  designEnabled: boolean;
  onOpenAliasModal: () => void;
  onOpenSummaryModal?: () => void;
  onOpenHealthModal?: () => void;
}) {
  const { store, exportExpanded, setExportExpanded, setStatusMessage, setTool, setZoom } =
    useStudio();
  const inRouter = useInRouterContext();
  const navigate = OptionalRouterNav();
  const { hmiId } = useParams<{ hmiId?: string }>();
  const busAuth = useStudioBusStore((s) => s.auth as AuthHeadersConfig);
  const binding = useHmiBindingStore((s) => s.binding);
  const screenMeta = useHmiBindingStore((s) => s.screenMeta);
  const setScreenMeta = useHmiBindingStore((s) => s.setScreenMeta);
  const aliasCount = useHmiBindingStore((s) => Object.keys(s.entityAliases).length);
  const symbolBindings = useHmiBindingStore((s) => s.symbolBindings);
  const canUndoBinding = useHmiBindingStore((s) => s.past.length > 0);
  const canRedoBinding = useHmiBindingStore((s) => s.future.length > 0);
  const bindingDirty = useHmiBindingStore((s) => s.dirty);
  const undoBinding = useHmiBindingStore((s) => s.undoBinding);
  const redoBinding = useHmiBindingStore((s) => s.redoBinding);
  const markSaved = useHmiBindingStore((s) => s.markSaved);
  const boundCount = Object.values(symbolBindings).filter((s) =>
    Boolean(s?.targetDevice?.entityAliasId),
  ).length;
  const pendingPrimaryCount = store.project.objects.filter((o) =>
    isUnboundPendingObject(o, symbolBindings),
  ).length;
  const wsStatus = useHmiBindingStore((s) => s.wsStatus);
  const { preview, toggle: togglePreview } = useSguePreview();

  const [savingPlatform, setSavingPlatform] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [emcMenuOpen, setEmcMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement | null>(null);
  const emcMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!emcMenuOpen) return;
    const onDocDown = (ev: MouseEvent) => {
      if (emcMenuRef.current && !emcMenuRef.current.contains(ev.target as Node)) {
        setEmcMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocDown);
    return () => document.removeEventListener("mousedown", onDocDown);
  }, [emcMenuOpen]);

  const openEmcCockpitTab = (tab: "control" | "demand" | "shadow" | "sandbox" | "health" | "trajectory") => {
    setEmcMenuOpen(false);
    window.dispatchEvent(new CustomEvent("ngx-open-emc-cockpit", { detail: { tab } }));
  };
  const jsonInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!userMenuOpen) return;
    const onDocDown = (ev: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(ev.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocDown);
    return () => document.removeEventListener("mousedown", onDocDown);
  }, [userMenuOpen]);

  const snap = getAuthSnapshot();
  const engineSess = readEngineSessionFallback();
  const accountEmail = snap.username || engineSess.username || "管理员";
  const effectiveRole = snap.connected ? snap.role : engineSess.active ? engineSess.role : "tenant";
  const isTenant = effectiveRole !== "customer";
  const displayName = engineSess.displayName || (isTenant ? "管理员" : "运维员");
  const avatarInitial = displayName.slice(0, 1) || "管";

  const selected = store.project.objects.filter((o) => store.selection.includes(o.id));
  const targetCustomerId =
    usableCustomerId(screenMeta.customerId) ?? usableCustomerId(readLastCustomerId());
  const backPath = isTenant ? customerScopePath(targetCustomerId) : routes.runtime;
  const runtimePath = hmiId
    ? routes.twinHmiRuntime(hmiId)
    : screenMeta.id
      ? routes.twinHmiRuntime(screenMeta.id)
      : null;
  const workflowStage = preview ? 4 : pendingPrimaryCount > 0 || bindingDirty ? 2 : boundCount > 0 ? 3 : 1;
  const workflowStages = ["设计", "绑定", "验证", "发布"] as const;

  const goPath = (path: string) => {
    setUserMenuOpen(false);
    if (navigate) {
      navigate(path);
    } else {
      window.location.href = withBasePath(path);
    }
  };

  const handleToggleFullscreen = () => {
    setUserMenuOpen(false);
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      void document.exitFullscreen?.().catch(() => {});
    }
  };

  const handleLogout = async () => {
    setUserMenuOpen(false);
    try {
      sessionStorage.removeItem("3dngx_session");
    } catch {
      // ignore
    }
    try {
      await disconnectGuard();
    } catch {
      // ignore
    }
    window.dispatchEvent(new Event("idt-provider-changed"));
    goPath(routes.login);
  };

  const handleImportJsonFile = async (ev: ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const check = validateImportedProjectShape(text);
      if (!check.ok) {
        setStatusMessage(`导入失败：${check.error}`);
        return;
      }
      const prevObjects = store.project.objects;
      const beforeState = useHmiBindingStore.getState();
      const diffRes = reconcileBindingsOnReimport({
        prevObjects,
        nextObjects: check.project.objects,
        existingAliases: beforeState.entityAliases,
        existingSymbols: beforeState.symbolBindings,
      });
      applyImportedProject(store, check.project, text);
      if (diffRes.changed) {
        beforeState.setBindingDocument({
          schemaVersion: "tb-scada/1.0",
          entityAliases: diffRes.aliases,
          symbolBindings: diffRes.symbols,
        });
      }
      setZoom(100);
      const autoRes = await runSilentAutoMatchAfterImport(check.project.objects, busAuth);
      const effectiveId = hmiId || screenMeta.id || null;
      const inferredTitle =
        screenMeta.title?.trim() ||
        file.name.replace(/\.json$/i, "") ||
        binding.siteName ||
        "二维工艺组态";
      try {
        const saved = await saveHmiProject(busAuth, {
          assetId: effectiveId,
          name: inferredTitle,
          ...(targetCustomerId ? { customerId: targetCustomerId } : {}),
          project: JSON.parse(serializeProjectToJson(check.project)) as unknown,
          canvas: {
            width: check.project.canvas.width,
            height: check.project.canvas.height,
          },
          binding,
          bindingDocument: useHmiBindingStore.getState().getBindingDocument(),
        });
        setScreenMeta({ id: saved.id, title: inferredTitle });
        if (!saved.savedLocallyOnly) {
          markSaved();
        }
      } catch {
        /* 离线缓存由 saveHmiProject 兜底 */
      }
      const repairNotice = importRepairNotice(check.repairs);
      const diffNote = formatReimportDiffNotice(diffRes);
      const autoNote =
        autoRes.matchedDeviceCount + autoRes.matchedTextCount > 0
          ? `，新增自动配对 ${autoRes.matchedDeviceCount + autoRes.matchedTextCount} 项`
          : "";
      setStatusMessage(
        repairNotice ||
          `已加载「${inferredTitle}」（${check.project.objects.length} 个元素${autoNote}）${diffNote}`,
      );
    } catch (err) {
      setStatusMessage(`导入失败：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleSaveBindingAndScreen = async () => {
    setSavingPlatform(true);
    try {
      const effectiveId = hmiId || screenMeta.id || null;
      const effectiveTitle = screenMeta.title?.trim() || binding.siteName || "二维工艺组态";
      const result = await saveHmiProject(busAuth, {
        assetId: effectiveId,
        name: effectiveTitle,
        ...(targetCustomerId ? { customerId: targetCustomerId } : {}),
        project: JSON.parse(serializeProjectToJson(store.project)) as unknown,
        canvas: { width: store.project.canvas.width, height: store.project.canvas.height },
        binding,
        bindingDocument: useHmiBindingStore.getState().getBindingDocument(),
      });
      setScreenMeta({ id: result.id, title: effectiveTitle });
      if (result.savedLocallyOnly) {
        setStatusMessage(
          `仅暂存本机浏览器，未同步至平台（${result.syncError || "请检查登录或网络后重新保存"}）`,
        );
      } else {
        markSaved();
        setStatusMessage(
          `已保存（${aliasCount} 个别名 · ${boundCount} 个绑定）`,
        );
      }
    } catch (err) {
      setStatusMessage(
        `保存失败：${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      setSavingPlatform(false);
    }
  };

  return (
    <header className="topbar relative z-30 flex h-[62px] shrink-0 items-center justify-between gap-3 border-b border-sky-500/20 bg-gradient-to-r from-[#08111e] via-[#0c1829] to-[#08111e] px-[18px] text-sgue-fg shadow-[0_4px_20px_rgba(2,6,23,0.45)] max-[1180px]:h-auto max-[1180px]:flex-wrap max-[1180px]:gap-2.5 max-[1180px]:px-3 max-[1180px]:py-3">
      <TbInput
        ref={jsonInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => void handleImportJsonFile(e)}
      />

      <div className="brand flex h-[38px] shrink-0 items-center gap-2.5">
        <div className="studio-mark grid h-[36px] w-[36px] shrink-0 place-items-center rounded-[10px] border border-sky-400/35 bg-gradient-to-br from-sky-500/30 to-blue-600/25 shadow-[0_0_16px_rgba(56,189,248,0.22)]">
          <EnergyGlyph name="scada" size={23} className="text-sky-300" />
        </div>
        <div className="min-w-0">
          <strong className="block whitespace-nowrap text-[15px] font-bold leading-[19px] tracking-wide text-slate-100">
            智慧能源管理平台
          </strong>
          <span className="mt-[2px] flex items-center gap-1.5 whitespace-nowrap text-[11.5px] font-medium text-sky-300/90">
            <span>数据分析可视化大屏</span>
            <span
              className={`inline-block h-1.5 w-1.5 rounded-full ${
                wsStatus === "open"
                  ? "bg-emerald-400 shadow-[0_0_6px_#34d399]"
                  : wsStatus === "connecting"
                    ? "bg-amber-400"
                    : "bg-slate-500"
              }`}
              title={wsStatus === "open" ? "实时在线" : "通道就绪"}
            />
          </span>
        </div>
      </div>

      <ol
        className="hidden shrink-0 items-center gap-1 rounded-[9px] border border-slate-700/80 bg-slate-950/55 px-2 py-1.5 lg:flex"
        aria-label="组态工作流"
        data-testid="editor-workflow"
      >
        {workflowStages.map((stage, index) => {
          const active = index + 1 === workflowStage;
          const done = index + 1 < workflowStage;
          return (
            <li
              key={stage}
              className={`flex items-center gap-1 text-[10.5px] ${active ? "font-semibold text-sky-200" : done ? "text-emerald-300" : "text-slate-500"}`}
            >
              <span className={`grid h-4 w-4 place-items-center rounded-full text-[9px] ${active ? "bg-sky-500/35" : done ? "bg-emerald-500/25" : "bg-slate-800"}`}>
                {done ? "✓" : index + 1}
              </span>
              <span>{stage}</span>
              {index < workflowStages.length - 1 ? <span className="mx-0.5 text-slate-700">/</span> : null}
            </li>
          );
        })}
      </ol>

      <div className="project-breadcrumb flex h-[30px] min-w-0 flex-1 items-center gap-2 overflow-hidden text-[13px] text-slate-400 max-[1180px]:hidden">
        {inRouter ? (
          <Link
            to={backPath}
            data-testid="hmi-top-back-customer-scenes"
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[8px] border border-slate-700/85 bg-slate-900/85 px-2.5 py-1 text-[12px] font-medium text-sky-300 no-underline transition hover:border-sky-400/55 hover:text-sky-200"
            title={isTenant ? "返回项目大屏列表" : "返回项目空间组态大屏"}
          >
            <EnergyGlyph name="dashboard-kpi" size={17} />
            返回
          </Link>
        ) : (
          <a
            href={withBasePath(backPath)}
            data-testid="hmi-top-back-customer-scenes"
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[8px] border border-slate-700/85 bg-slate-900/85 px-2.5 py-1 text-[12px] font-medium text-sky-300 no-underline transition hover:border-sky-400/55 hover:text-sky-200"
            title={isTenant ? "返回项目大屏列表" : "返回项目空间组态大屏"}
          >
            <EnergyGlyph name="dashboard-kpi" size={17} />
            返回
          </a>
        )}
        <span className="text-slate-600">/</span>
        <strong className="truncate font-semibold text-slate-100">
          {screenMeta.title || "组态画面"}
        </strong>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <div className="relative" ref={emcMenuRef} data-testid="hmi-top-emc-menu">
          <button
            type="button"
            onClick={() => setEmcMenuOpen((v) => !v)}
            className="flex h-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-[9px] border border-emerald-400/55 bg-gradient-to-b from-emerald-500/24 to-sky-600/18 px-3.5 text-[12.5px] font-semibold text-emerald-50 shadow-[0_2px_10px_rgba(16,185,129,0.18)] transition-all duration-150 hover:border-emerald-300/80 hover:text-white"
            title="打开暖通 EMC 省电诊断与智控驾驶舱"
          >
            <EnergyGlyph name="ai-brain" size={18} className="shrink-0 text-emerald-300" />
            <span>智控驾驶舱</span>
            <span className="text-[11px] opacity-85">▾</span>
          </button>
          {emcMenuOpen ? (
            <div className="absolute top-[calc(100%+6px)] right-0 z-50 flex min-w-[244px] flex-col gap-1 rounded-[11px] border border-[#243b58] bg-[#0b1525]/98 p-1.5 shadow-[0_12px_28px_rgba(2,6,23,0.72)] backdrop-blur">
              {(
                [
                  ["control", "heatmap", "四态控制与省电图层", "急停/热力"],
                  ["demand", "peak-shaving", "15min 需量滑窗守门", "防超需量"],
                  ["shadow", "energy-audit", "Shadow 影子省电账本", "零虚报"],
                  ["sandbox", "time-of-use", "24h 分时电价沙箱", "96步推演"],
                  ["health", "sensor-network", "15min 数据健康体检", "闭环准入"],
                  ["trajectory", "audit-trail", "控制审计与回读轨迹", "五道护栏"],
                ] as const
              ).map(([tabKey, iconName, label, sub]) => (
                <button
                  key={tabKey}
                  type="button"
                  onClick={() => openEmcCockpitTab(tabKey)}
                  className="flex h-[34px] w-full cursor-pointer items-center gap-2 rounded-[8px] px-2.5 text-left text-[12.5px] font-medium text-slate-200 transition hover:bg-sky-500/20 hover:text-white"
                >
                  <EnergyGlyph name={iconName} size={17} className="shrink-0 text-sky-300" />
                  <span>{label}</span>
                  <span className="ml-auto text-[10.5px] text-[#7e96b8]">{sub}</span>
                </button>
              ))}
            </div>
          ) : null}
        </div>
        {designEnabled ? (
          <>
            <button
              type="button"
              className={TOP_ACTION}
              onClick={onOpenSummaryModal || onOpenHealthModal}
              title="绑定总表"
            >
              <EnergyGlyph name="audit-trail" size={18} className="text-sky-400" />
              总表体检
              <span className="rounded-full bg-sky-500/20 px-1.5 py-0.2 text-[11px] font-semibold text-sky-300">
                {boundCount}
              </span>
              <span
                className={`inline-block h-2 w-2 rounded-full ${
                  pendingPrimaryCount > 0 ? "bg-amber-400" : "bg-emerald-400"
                }`}
              />
            </button>

            <button
              type="button"
              className={TOP_ACTION}
              onClick={onOpenAliasModal}
              title="管理设备别名"
            >
              <EnergyGlyph name="protocol-gateway" size={18} className="text-sky-400" />
              别名
              <span className="rounded-full bg-sky-500/20 px-1.5 py-0.2 text-[11px] font-semibold text-sky-300">
                {aliasCount}
              </span>
            </button>

            <button
              type="button"
              className={TOP_PRIMARY_SAVE}
              disabled={savingPlatform}
              onClick={() => void handleSaveBindingAndScreen()}
            >
              <EnergyGlyph name="cloud-edge-sync" size={18} className="text-sky-300" />
              {savingPlatform ? "保存中…" : `保存 (${boundCount})`}
              {bindingDirty ? (
                <span
                  className="inline-block h-2 w-2 rounded-full bg-amber-400 shadow-[0_0_6px_#fbbf24]"
                  title="有未保存的绑定改动"
                />
              ) : null}
            </button>

            <span className="draft-status hidden whitespace-nowrap text-[11.5px] text-slate-400 xl:block">
              {draftStatus}
            </span>

            <SgueTopActions
              project={store.project}
              selected={selected}
              onStatus={setStatusMessage}
              replaceProject={(project, text) => applyImportedProject(store, project, text)}
              onToggleOverallExport={() => setExportExpanded(!exportExpanded)}
              overallExportOpen={exportExpanded}
            />
          </>
        ) : (
          <>
            {typeof document !== "undefined"
              ? createPortal(<SguePreviewStyle />, document.head)
              : <SguePreviewStyle />}

            <button
              type="button"
              className={TOP_IMPORT_BTN}
              onClick={() => jsonInputRef.current?.click()}
              title="导入组态工程文件并渲染"
            >
              <FolderOpen size={18} className="text-emerald-300" />
              导入
            </button>

            <button
              type="button"
              className={TOP_ACTION}
              onClick={onOpenSummaryModal || onOpenHealthModal}
              title="绑定总表"
            >
              <EnergyGlyph name="audit-trail" size={18} className="text-sky-400" />
              总表体检
              <span className="rounded-full bg-sky-500/20 px-1.5 py-0.2 text-[11px] font-semibold text-sky-300">
                {boundCount}
              </span>
              <span
                className={`inline-block h-2 w-2 rounded-full ${
                  pendingPrimaryCount > 0 ? "bg-amber-400" : "bg-emerald-400"
                }`}
              />
            </button>

            <button
              type="button"
              className={TOP_ACTION}
              onClick={onOpenAliasModal}
              title="管理设备别名"
            >
              <EnergyGlyph name="protocol-gateway" size={18} className="text-sky-400" />
              别名
              <span className="rounded-full bg-sky-500/20 px-1.5 py-0.2 text-[11px] font-semibold text-sky-300">
                {aliasCount}
              </span>
            </button>

            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={!canUndoBinding}
                onClick={() => {
                  if (undoBinding()) setStatusMessage("已撤销上一步数据绑定改动");
                }}
                title="撤销绑定改动 (Cmd/Ctrl+Z)"
                aria-label="撤销绑定改动"
                className="grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-[9px] border border-[#2a405e] bg-[#101d30]/95 text-slate-200 transition hover:border-sky-400/55 hover:bg-[#172842] hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
              >
                <Undo size={17} className="shrink-0" />
              </button>
              <button
                type="button"
                disabled={!canRedoBinding}
                onClick={() => {
                  if (redoBinding()) setStatusMessage("已重做数据绑定改动");
                }}
                title="重做绑定改动 (Cmd/Ctrl+Shift+Z)"
                aria-label="重做绑定改动"
                className="grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-[9px] border border-[#2a405e] bg-[#101d30]/95 text-slate-200 transition hover:border-sky-400/55 hover:bg-[#172842] hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
              >
                <Redo size={17} className="shrink-0" />
              </button>
            </div>

            <button
              type="button"
              className={TOP_ACTION}
              onClick={() => {
                togglePreview();
                setTool("select");
              }}
              title="切换运行预览"
            >
              <Eye size={18} className="text-sky-300" />
              {preview ? "返回" : "预览"}
            </button>

            <button
              type="button"
              className={TOP_PRIMARY_SAVE}
              disabled={savingPlatform}
              onClick={() => void handleSaveBindingAndScreen()}
              title={bindingDirty ? "有未保存的绑定改动，点击保存" : "保存画面与绑定"}
            >
              <EnergyGlyph name="cloud-edge-sync" size={18} className="text-sky-300" />
              {savingPlatform ? "保存中…" : `保存 (${boundCount})`}
              {bindingDirty ? (
                <span
                  className="inline-block h-2 w-2 rounded-full bg-amber-400 shadow-[0_0_6px_#fbbf24]"
                  title="有未保存的绑定改动"
                />
              ) : null}
            </button>
          </>
        )}

        <div ref={userMenuRef} className="relative ml-1 shrink-0">
          <button
            type="button"
            onClick={() => setUserMenuOpen((v) => !v)}
            className="flex h-9 cursor-pointer items-center gap-2 rounded-full border border-slate-700/85 bg-[#0f1b2e]/95 py-1 pl-1.5 pr-3 text-left text-slate-100 transition hover:border-sky-400/55 hover:bg-[#162640]"
            title="账号菜单"
          >
            <span className="grid h-6.5 w-6.5 shrink-0 place-items-center rounded-full bg-gradient-to-br from-sky-400 to-blue-600 text-[12px] font-bold text-white shadow-sm">
              {avatarInitial}
            </span>
            <span className="max-w-[96px] truncate text-[12.5px] font-medium text-slate-200">
              {displayName}
            </span>
            <svg
              viewBox="0 0 16 16"
              width="12"
              height="12"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              className={`text-slate-400 transition-transform duration-150 ${userMenuOpen ? "rotate-180" : ""}`}
            >
              <path d="M4 6l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>

          {userMenuOpen ? (
            <div className="absolute right-0 top-[calc(100%+8px)] z-50 w-[212px] overflow-hidden rounded-xl border border-slate-700/90 bg-[#0b1526]/98 p-1.5 shadow-[0_18px_42px_rgba(2,6,23,0.75)] backdrop-blur-xl">
              <div className="mb-1.5 rounded-lg border border-slate-800 bg-slate-900/80 px-3 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[13px] font-semibold text-slate-100">
                    {displayName}
                  </span>
                  <span className="shrink-0 rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300">
                    {isTenant ? "企业" : "项目"}
                  </span>
                </div>
                <div className="mt-0.5 truncate text-[11.5px] text-slate-400">
                  {accountEmail}
                </div>
              </div>

              {isTenant ? (
                <button
                  type="button"
                  onClick={() => goPath(backPath)}
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] text-slate-200 transition hover:bg-sky-500/15 hover:text-sky-200"
                >
                  <EnergyGlyph name="dashboard-kpi" size={18} className="text-sky-400" />
                  <span>返回项目大屏</span>
                </button>
              ) : null}

              {runtimePath ? (
                <button
                  type="button"
                  onClick={() => goPath(runtimePath)}
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] text-slate-200 transition hover:bg-sky-500/15 hover:text-sky-200"
                >
                  <EnergyGlyph name="realtime-monitoring" size={18} className="text-emerald-400" />
                  <span>运行大屏</span>
                </button>
              ) : null}

              {isTenant ? (
                <>
                  <button
                    type="button"
                    onClick={() => goPath(routes.selectCustomer)}
                    className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] text-slate-200 transition hover:bg-sky-500/15 hover:text-sky-200"
                  >
                    <EnergyGlyph name="campus" size={18} className="text-sky-400" />
                    <span>返回项目列表</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => goPath(routes.templates)}
                    className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] text-slate-200 transition hover:bg-sky-500/15 hover:text-sky-200"
                  >
                    <EnergyGlyph name="asset-model" size={18} className="text-indigo-400" />
                    <span>场景模板</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => goPath(routes.settings)}
                    className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] text-slate-200 transition hover:bg-sky-500/15 hover:text-sky-200"
                  >
                    <EnergyGlyph name="system-integration" size={18} className="text-amber-400" />
                    <span>系统设置</span>
                  </button>
                </>
              ) : null}

              <button
                type="button"
                onClick={handleToggleFullscreen}
                className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] text-slate-200 transition hover:bg-sky-500/15 hover:text-sky-200"
              >
                <EnergyGlyph name="fullscreen" size={18} className="text-slate-400" />
                <span>全屏</span>
              </button>

              <div className="my-1 border-t border-slate-800" />

              <button
                type="button"
                onClick={() => void handleLogout()}
                className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] text-rose-300 transition hover:bg-rose-500/15 hover:text-rose-200"
              >
                <EnergyGlyph name="sso" size={18} className="text-rose-400" />
                <span>退出</span>
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </header>
  );
}
