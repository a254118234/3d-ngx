"use client";

import { disconnectGuard, getAuthSnapshot } from "@idt/data-adapter";
import {
  importRepairNotice,
  serializeProjectToJson,
  validateImportedProjectShape,
} from "@idt/hmi-core/project-json";
import { EgEye as Eye, EgFolderOpen as FolderOpen } from "@/icons/energy-glyph";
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
import { runSilentAutoMatchAfterImport } from "./lightweightBindingHelper";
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
}: {
  draftStatus: string;
  designEnabled: boolean;
  onOpenAliasModal: () => void;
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
  const boundCount = useHmiBindingStore((s) => Object.keys(s.symbolBindings).length);
  const wsStatus = useHmiBindingStore((s) => s.wsStatus);
  const { preview, toggle: togglePreview } = useSguePreview();

  const [savingPlatform, setSavingPlatform] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement | null>(null);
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
  const backPath = customerScopePath(targetCustomerId);
  const runtimePath = hmiId
    ? routes.twinHmiRuntime(hmiId)
    : screenMeta.id
      ? routes.twinHmiRuntime(screenMeta.id)
      : null;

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
      applyImportedProject(store, check.project, text);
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
      } catch {
        /* 离线缓存由 saveHmiProject 兜底 */
      }
      const repairNotice = importRepairNotice(check.repairs);
      const autoNote =
        autoRes.matchedDeviceCount + autoRes.matchedTextCount > 0
          ? `，自动配对 ${autoRes.matchedDeviceCount + autoRes.matchedTextCount} 项`
          : "";
      setStatusMessage(
        repairNotice ||
          `已加载「${inferredTitle}」（${check.project.objects.length} 个元素${autoNote}）`,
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
      setStatusMessage(
        `已保存（${aliasCount} 个别名 · ${boundCount} 个绑定）`,
      );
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
      <input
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

      <div className="project-breadcrumb flex h-[30px] min-w-0 flex-1 items-center gap-2 overflow-hidden text-[13px] text-slate-400 max-[1180px]:hidden">
        {inRouter ? (
          <Link
            to={backPath}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[8px] border border-slate-700/85 bg-slate-900/85 px-2.5 py-1 text-[12px] font-medium text-sky-300 no-underline transition hover:border-sky-400/55 hover:text-sky-200"
            title="返回客户大屏列表"
          >
            <EnergyGlyph name="dashboard-kpi" size={16} />
            返回
          </Link>
        ) : (
          <a
            href={withBasePath(backPath)}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[8px] border border-slate-700/85 bg-slate-900/85 px-2.5 py-1 text-[12px] font-medium text-sky-300 no-underline transition hover:border-sky-400/55 hover:text-sky-200"
          >
            <EnergyGlyph name="dashboard-kpi" size={16} />
            返回
          </a>
        )}
        <span className="text-slate-600">/</span>
        <strong className="truncate font-semibold text-slate-100">
          {screenMeta.title || "组态画面"}
        </strong>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {designEnabled ? (
          <>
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
              {savingPlatform ? "保存中…" : `保存（${boundCount}）`}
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
              title="保存画面与绑定"
            >
              <EnergyGlyph name="cloud-edge-sync" size={18} className="text-sky-300" />
              {savingPlatform ? "保存中…" : `保存（${boundCount}）`}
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
                    {isTenant ? "租户" : "客户"}
                  </span>
                </div>
                <div className="mt-0.5 truncate text-[11.5px] text-slate-400">
                  {accountEmail}
                </div>
              </div>

              <button
                type="button"
                onClick={() => goPath(backPath)}
                className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] text-slate-200 transition hover:bg-sky-500/15 hover:text-sky-200"
              >
                <EnergyGlyph name="dashboard-kpi" size={18} className="text-sky-400" />
                <span>客户大屏</span>
              </button>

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
                    <span>客户管理</span>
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
