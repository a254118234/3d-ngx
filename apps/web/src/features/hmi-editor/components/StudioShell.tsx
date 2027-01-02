"use client";

import { disconnectGuard, getAuthSnapshot } from "@idt/data-adapter";
import type { SgueObject } from "@idt/hmi-core/model";
import {
  DRAFT_DISCARD_LABEL,
  DRAFT_RECOVERY_TEXT,
  DRAFT_RESTORE_LABEL,
  useDraftPersistence,
  draftRecordKey,
} from "@idt/hmi-core/draft";
import { EgPanelRightOpen as PanelRightOpen } from "@/icons/energy-glyph";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useInRouterContext, useLocation, useParams } from "react-router-dom";

import { readEngineSessionFallback } from "@/auth/AuthSession";
import { customerScopePath } from "@/auth/access";
import { readLastCustomerId, usableCustomerId } from "@/auth/customer-scope";
import { redirectToPlatformEntry } from "@/auth/PlatformEntryRedirect";
import { EnergyGlyph } from "@/components/EnergyGlyph";
import { routes, withBasePath } from "@/constants/routes";
import { parseScreenTrail, serializeScreenTrail } from "@/utils/screenTrail";

import { is2dCanvasDesignEnabled } from "../api/platform";
import { peekPending2dHandoff } from "../api/projects";
import { useHmiBindingStore } from "../stores/binding.store";
import { BindingSummaryTableModal } from "./BindingSummaryTableModal";
import { CanvasShell } from "./CanvasShell";
import { EntityAliasManagerModal } from "./EntityAliasManagerModal";
import { SgueExportHost } from "./ExportMenu";
import {
  HmiBootTransitionOverlay,
  resolveCachedHmiScreenTitle,
} from "./HmiBootTransitionOverlay";
import { HmiHealthCheckModal } from "./HmiHealthCheckModal";
import { HmiRuntimeActionHost } from "./HmiRuntimeActionHost";
import { InspectorPanel } from "./InspectorPanel";
import { LayerLibrary } from "./LayerLibrary";
import { findNextUnboundObjectId } from "./lightweightBindingHelper";
import { PlatformLibrary } from "./PlatformLibrary";
import { ProcessLibrary } from "./ProcessLibrary";
import { ProjectLibrary } from "./ProjectLibrary";
import { ResourcePanel } from "./ResourcePanel";
import { StudioProvider, useStudio } from "./StudioContext";
import { StudioRail } from "./StudioRail";
import { StudioStatus } from "./StudioStatus";
import { StudioToolbar } from "./StudioToolbar";
import { TopBar } from "./TopBar";

type ExportRun = (key: string, override?: SgueObject[]) => Promise<unknown>;



function LibraryPanel({
  run,
  forceHidden = false,
}: {
  run: ExportRun;
  forceHidden?: boolean;
}) {
  const { activeModule, libraryOpen, store } = useStudio();
  const isVisible = !forceHidden && libraryOpen;

  return (
    <aside
      className="resource-panel sgue-scroll w-[258px] shrink-0 overflow-auto border-r border-sgue-line-2 bg-sgue-panel"
      hidden={!isVisible}
      style={!isVisible ? { display: "none" } : undefined}
    >
      {isVisible && activeModule === "ui" ? <ResourcePanel /> : null}
      {isVisible && activeModule === "process" ? <ProcessLibrary /> : null}
      {isVisible && activeModule === "layers" ? (
        <LayerLibrary
          onExportLayer={(id, kind) => {
            const object = store.objectById(id);
            if (!object) return;
            const key =
              kind === "pipe" ? "pipe-gif" : kind === "group" ? "group-png" : "device-png";
            void run(key, [object]);
          }}
        />
      ) : null}
      <ProjectLibrary hidden={!isVisible || activeModule !== "project"} />
      {isVisible && activeModule === "platform" ? <PlatformLibrary /> : null}
    </aside>
  );
}

function Workspace({
  runtimeOnly,
  designEnabled,
  onOpenAliasModal,
  onOpenSummaryModal,
  requestedTab,
}: {
  runtimeOnly: boolean;
  designEnabled: boolean;
  onOpenAliasModal: () => void;
  onOpenSummaryModal: () => void;
  requestedTab?: { tab: "style" | "data" | "action"; seq: number } | null;
}) {
  const { libraryOpen, inspectorOpen, setInspectorOpen, setStatusMessage, tool, setTool } =
    useStudio();

  useEffect(() => {
    if ((!designEnabled || runtimeOnly) && tool !== "select") {
      setTool("select");
    }
  }, [designEnabled, runtimeOnly, tool, setTool]);

  return (
    <section
      className="sgue-workspace workspace flex-1"
      data-library={designEnabled && libraryOpen ? "open" : "closed"}
      data-inspector={!runtimeOnly && inspectorOpen ? "open" : "closed"}
      data-design-locked={!runtimeOnly && !designEnabled ? "true" : undefined}
      data-runtime-only={runtimeOnly ? "true" : undefined}
    >
      <SgueExportHost
        onStatus={setStatusMessage}
        render={({ run }) => (
          <>
            {!runtimeOnly && designEnabled ? <StudioRail /> : null}
            <LibraryPanel run={run} forceHidden={runtimeOnly || !designEnabled} />
            <CanvasShell
              runtimeOnly={runtimeOnly}
              designEnabled={designEnabled}
              onOpenSummaryModal={onOpenSummaryModal}
            />
            {!runtimeOnly ? (
              <div className="sgue-inspector min-h-0">
                {inspectorOpen ? (
                  <InspectorPanel
                    onExport={(key) => void run(key)}
                    designEnabled={designEnabled}
                    onOpenAliasModal={onOpenAliasModal}
                    onOpenSummaryModal={onOpenSummaryModal}
                    requestedTab={requestedTab}
                  />
                ) : (
                  <aside className="panel inspector-panel is-collapsed flex h-full flex-col overflow-hidden border-l border-sgue-line-2 bg-sgue-panel px-1.5">
                    <button
                      type="button"
                      onClick={() => setInspectorOpen(true)}
                      title="展开"
                      aria-label="展开面板"
                      className="inspector-collapse-button mx-auto mt-2 grid h-8 w-[30px] place-items-center rounded-sgue border border-sgue-line-3 bg-[#182333] text-sgue-fg-btn hover:bg-sgue-hover hover:border-sgue-hover-line"
                    >
                      <PanelRightOpen size={18} />
                    </button>
                  </aside>
                )}
              </div>
            ) : null}
          </>
        )}
      />
    </section>
  );
}

function DraftRecoveryBar({
  onRestore,
  onDiscard,
}: {
  onRestore: () => void;
  onDiscard: () => void;
}) {
  const button =
    "flex h-8 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-[5px] border border-sgue-line-3 bg-[#182333] px-3.5 text-[13px] text-sgue-fg-btn transition-[background,border-color] duration-[120ms]";
  return (
    <div className="draft-recovery flex shrink-0 items-center justify-center gap-3 border-b border-[#3c5c82] bg-[#203653] p-2 text-[13px] text-sgue-fg max-[720px]:flex-wrap">
      <span>{DRAFT_RECOVERY_TEXT}</span>
      <button type="button" className={button} onClick={onRestore}>
        {DRAFT_RESTORE_LABEL}
      </button>
      <button type="button" className={button} onClick={onDiscard}>
        {DRAFT_DISCARD_LABEL}
      </button>
    </div>
  );
}

function useOptionalSearch(): string {
  const inRouter = useInRouterContext();
  const loc = inRouter ? useLocation() : null;
  if (loc) return loc.search;
  return typeof window !== "undefined" ? window.location.search : "";
}

function RuntimeFloatingHud() {
  const inRouter = useInRouterContext();
  const search = useOptionalSearch();
  const { hmiId } = useParams<{ hmiId?: string }>();
  const snap = getAuthSnapshot();
  const engineSess = readEngineSessionFallback();
  const effRole = snap.connected ? snap.role : engineSess.active ? engineSess.role : "tenant";
  const screenMeta = useHmiBindingStore((s) => s.screenMeta);
  const wsStatus = useHmiBindingStore((s) => s.wsStatus);

  const trailSteps = parseScreenTrail(new URLSearchParams(search).get("trail"));
  const prevStep = trailSteps.length > 0 ? trailSteps[trailSteps.length - 1] : null;
  const prevTrailParam = serializeScreenTrail(trailSteps.slice(0, -1));
  const prevTrailPath = prevStep
    ? prevStep.kind === "2d"
      ? `${routes.twinHmiRuntime(prevStep.id)}${prevTrailParam ? `?trail=${prevTrailParam}` : ""}`
      : `${routes.runtime}?sceneId=${encodeURIComponent(prevStep.id)}${prevTrailParam ? `&trail=${prevTrailParam}` : ""}`
    : null;

  const isTenant = effRole !== "customer";
  const targetCid =
    usableCustomerId(screenMeta.customerId) ?? usableCustomerId(readLastCustomerId());
  const backPath = isTenant ? customerScopePath(targetCid) : routes.runtime;
  const editPath = hmiId ? routes.studioHmiProject(hmiId) : routes.studioHmi;

  const handleLogout = async () => {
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
    redirectToPlatformEntry();
  };

  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-40 flex items-center justify-between px-4 py-3">
      <div className="pointer-events-auto flex items-center gap-2.5 rounded-full border border-slate-700/85 bg-[#081120]/92 px-3.5 py-1.5 shadow-lg backdrop-blur">
        <EnergyGlyph name="scada" size={17} className="text-sky-400" />
        <strong className="max-w-[360px] truncate text-[12.5px] font-semibold text-slate-100">
          智慧能源管理平台 · {screenMeta.title || "数据分析可视化大屏"}
        </strong>
        <span
          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] ${
            wsStatus === "open"
              ? "bg-emerald-500/15 text-emerald-300"
              : "bg-sky-500/15 text-sky-300"
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              wsStatus === "open" ? "bg-emerald-400" : "bg-sky-400"
            }`}
          />
          {wsStatus === "open" ? "在线" : "就绪"}
        </span>
      </div>

      <div className="pointer-events-auto flex items-center gap-2">
        {prevStep && prevTrailPath && inRouter ? (
          <Link
            to={prevTrailPath}
            className="inline-flex h-8.5 items-center gap-1.5 whitespace-nowrap rounded-full border border-emerald-400/55 bg-[#07211d]/92 px-3.5 text-xs font-semibold text-emerald-200 no-underline shadow-lg backdrop-blur hover:border-emerald-300 hover:bg-emerald-500/25"
            title={`返回上级：${prevStep.title}`}
          >
            <EnergyGlyph name="underground-plant" size={16} className="text-emerald-300" />
            返回：{prevStep.title.replace(/^医院\s*·\s*/, "")}
          </Link>
        ) : null}
        {isTenant && inRouter ? (
          <Link
            to={editPath}
            className="inline-flex h-8.5 items-center gap-1.5 whitespace-nowrap rounded-full border border-sky-400/50 bg-[#0b182d]/92 px-3.5 text-xs font-medium text-sky-200 no-underline shadow-lg backdrop-blur hover:border-sky-300 hover:bg-sky-500/20"
          >
            <EnergyGlyph name="scada-editor" size={16} className="text-sky-400" />
            设计
          </Link>
        ) : null}
        {isTenant ? (
          <>
            {targetCid ? (
              inRouter ? (
                <Link
                  to={backPath}
                  className="inline-flex h-8.5 items-center gap-1.5 whitespace-nowrap rounded-full border border-slate-700/90 bg-[#081120]/92 px-3.5 text-xs font-medium text-slate-200 no-underline shadow-lg backdrop-blur hover:border-slate-500 hover:text-white"
                  title="返回项目大屏列表"
                >
                  <EnergyGlyph name="dashboard-kpi" size={16} className="text-slate-300" />
                  项目大屏
                </Link>
              ) : (
                <a
                  href={withBasePath(backPath)}
                  className="inline-flex h-8.5 items-center gap-1.5 whitespace-nowrap rounded-full border border-slate-700/90 bg-[#081120]/92 px-3.5 text-xs font-medium text-slate-200 no-underline shadow-lg backdrop-blur"
                >
                  项目大屏
                </a>
              )
            ) : null}
            {inRouter ? (
              <Link
                to={routes.selectCustomer}
                className="inline-flex h-8.5 items-center gap-1.5 whitespace-nowrap rounded-full border border-slate-700/90 bg-[#081120]/92 px-3.5 text-xs font-medium text-slate-200 no-underline shadow-lg backdrop-blur hover:border-sky-400/60 hover:text-sky-200"
                title="返回项目列表"
              >
                <EnergyGlyph name="campus" size={16} className="text-sky-300" />
                项目列表
              </Link>
            ) : (
              <a
                href={withBasePath(routes.selectCustomer)}
                className="inline-flex h-8.5 items-center gap-1.5 whitespace-nowrap rounded-full border border-slate-700/90 bg-[#081120]/92 px-3.5 text-xs font-medium text-slate-200 no-underline shadow-lg backdrop-blur"
              >
                项目列表
              </a>
            )}
          </>
        ) : (
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-slate-700/90 bg-[#081120]/92 px-3.5 text-xs font-medium text-slate-200 shadow-lg backdrop-blur hover:border-rose-400/50 hover:text-rose-200"
          >
            <EnergyGlyph name="sso" size={16} className="text-rose-400" />
            退出
          </button>
        )}
      </div>
    </div>
  );
}

function StudioShellInner({
  runtimeOnly = false,
  hideRuntimeHud = false,
  projectId,
}: {
  runtimeOnly?: boolean;
  hideRuntimeHud?: boolean;
  projectId?: string;
}) {
  const { store, setStatusMessage, setInspectorOpen } = useStudio();
  const routeParams = useParams<{ hmiId?: string }>();
  const hmiId = projectId || routeParams.hmiId;
  const screenBooting = useHmiBindingStore((s) => s.screenBooting);
  const setScreenBooting = useHmiBindingStore((s) => s.setScreenBooting);
  const screenMeta = useHmiBindingStore((s) => s.screenMeta);
  const [designEnabled, setDesignEnabled] = useState<boolean>(() => is2dCanvasDesignEnabled());
  const [initialHold, setInitialHold] = useState<boolean>(true);
  useEffect(() => {
    setInitialHold(true);
    const holdMs = import.meta.env.MODE === "test" ? 200 : 480;
    const t = window.setTimeout(() => setInitialHold(false), holdMs);
    return () => window.clearTimeout(t);
  }, [hmiId]);
  const [aliasModalOpen, setAliasModalOpen] = useState(false);
  const [summaryModalOpen, setSummaryModalOpen] = useState(false);
  const [healthModalOpen, setHealthModalOpen] = useState(false);
  const [requestedTab, setRequestedTab] = useState<{
    tab: "style" | "data" | "action";
    seq: number;
  } | null>(null);
  const clearedForRouteRef = useRef<string | null>(null);

  const setBinding = useHmiBindingStore((s) => s.setBinding);
  const setScreenMeta = useHmiBindingStore((s) => s.setScreenMeta);

  // 在浏览器绘制首帧前同步恢复大屏锁定的场站/分组范围、清空画布并开启全息进度条过渡页
  useLayoutEffect(() => {
    const routeKey = `${hmiId || "__root__"}:${designEnabled ? "design" : "bind"}`;
    if (clearedForRouteRef.current === routeKey) return;
    clearedForRouteRef.current = routeKey;
    if (hmiId) {
      const handoff = peekPending2dHandoff(hmiId);
      if (handoff?.title) {
        setScreenMeta({
          id: hmiId,
          title: handoff.title,
          customerId: handoff.customerId || "",
        });
      }
      if (handoff?.binding?.siteId) {
        setBinding(handoff.binding);
      }
      try {
        const raw = localStorage.getItem("3dvisual.hmiScreens.v1");
        const rec = raw
          ? (JSON.parse(raw) as Record<
              string,
              {
                name?: string;
                customerId?: string;
                binding?: {
                  siteId: string;
                  siteName: string;
                  groupId: string;
                  groupName: string;
                  viewType: string;
                } | null;
              }
            >)[hmiId]
          : undefined;
        if (rec?.name) {
          setScreenMeta({
            id: hmiId,
            title: rec.name,
            customerId: rec.customerId || handoff?.customerId || "",
          });
        }
        if (rec?.binding?.siteId) {
          setBinding(rec.binding);
        }
      } catch {
        /* ignore */
      }
    }
    if (hmiId || !designEnabled) {
      setScreenBooting(true);
      store.setProject(
        {
          version: 1,
          canvas: { width: 1920, height: 1080, presetId: "1920x1080" },
          objects: [],
        },
        { resetHistory: true },
      );
      store.clearSelection();
      store.setPrimary(null);
    }
  }, [hmiId, designEnabled, store, setScreenBooting, setBinding, setScreenMeta]);

  useEffect(() => {
    const syncSwitch = () => setDesignEnabled(is2dCanvasDesignEnabled());
    syncSwitch();
    window.addEventListener("storage", syncSwitch);
    window.addEventListener("focus", syncSwitch);
    window.addEventListener("3dvisual-tenant-attrs-changed", syncSwitch);
    return () => {
      window.removeEventListener("storage", syncSwitch);
      window.removeEventListener("focus", syncSwitch);
      window.removeEventListener("3dvisual-tenant-attrs-changed", syncSwitch);
    };
  }, []);

  // 数据绑定模式下放行 Cmd/Ctrl+Z 撤销、重做及 Tab 键定位下一个待绑元素（输入框内不拦截）
  useEffect(() => {
    if (runtimeOnly || designEnabled) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      const target = ev.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      // Tab 键：在未打开弹窗时顺次定位画布上下一个待绑定图元
      if (
        ev.key === "Tab" &&
        !ev.metaKey &&
        !ev.ctrlKey &&
        !ev.altKey &&
        !aliasModalOpen &&
        !summaryModalOpen &&
        !healthModalOpen
      ) {
        const nextId = findNextUnboundObjectId(
          store.project.objects,
          useHmiBindingStore.getState().symbolBindings,
          store.primaryId,
        );
        if (nextId) {
          ev.preventDefault();
          store.select([nextId]);
          store.setPrimary(nextId);
          setInspectorOpen(true);
          useHmiBindingStore.getState().triggerFocusPulse(nextId);
          const hitObj = store.project.objects.find((o) => o.id === nextId);
          setStatusMessage(`已定位下一个待绑元素：「${hitObj?.name || nextId}」`);
        }
        return;
      }
      if (!(ev.metaKey || ev.ctrlKey) || ev.altKey) return;
      const key = ev.key.toLowerCase();
      if (key === "z" && !ev.shiftKey) {
        const done = useHmiBindingStore.getState().undoBinding();
        if (done) {
          ev.preventDefault();
          setStatusMessage("已撤销上一步数据绑定改动");
        }
      } else if ((key === "z" && ev.shiftKey) || (key === "y" && !ev.shiftKey)) {
        const done = useHmiBindingStore.getState().redoBinding();
        if (done) {
          ev.preventDefault();
          setStatusMessage("已重做数据绑定改动");
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    runtimeOnly,
    designEnabled,
    aliasModalOpen,
    summaryModalOpen,
    healthModalOpen,
    store,
    setInspectorOpen,
    setStatusMessage,
  ]);

  // 存在未保存绑定改动时防止误关标签页丢失
  useEffect(() => {
    if (runtimeOnly) return;
    const onBeforeUnload = (ev: BeforeUnloadEvent) => {
      if (useHmiBindingStore.getState().dirty) {
        ev.preventDefault();
        ev.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [runtimeOnly]);

  const draft = useDraftPersistence({
    project: store.project,
    applyProject: (project) => {
      store.setProject(project);
      store.clearSelection();
      store.setPrimary(null);
    },
    setStatusMessage,
    draftKey: draftRecordKey(hmiId),
  });

  const bootTitle = screenMeta.title || resolveCachedHmiScreenTitle(hmiId);

  return (
    <main className={`studio integrated-studio sgue-studio relative flex ${projectId ? "h-full min-h-0" : "h-screen max-[1180px]:h-auto max-[1180px]:min-h-screen max-[1180px]:overflow-visible"} w-full flex-col overflow-hidden bg-sgue-app text-sgue-fg`}>
      <HmiBootTransitionOverlay
        booting={initialHold || screenBooting}
        screenTitle={bootTitle}
        routeKey={hmiId || "__root__"}
      />

      {runtimeOnly ? (
        hideRuntimeHud ? null : <RuntimeFloatingHud />
      ) : (
        <>
          <TopBar
            draftStatus={draft.status}
            designEnabled={designEnabled}
            onOpenAliasModal={() => setAliasModalOpen(true)}
            onOpenSummaryModal={() => setSummaryModalOpen(true)}
            onOpenHealthModal={() => setSummaryModalOpen(true)}
          />
          {designEnabled ? <StudioToolbar /> : null}
          {!hmiId && draft.offer ? (
            <DraftRecoveryBar onRestore={draft.restore} onDiscard={draft.discard} />
          ) : null}
        </>
      )}

      <Workspace
        runtimeOnly={runtimeOnly}
        designEnabled={designEnabled}
        onOpenAliasModal={() => setAliasModalOpen(true)}
        onOpenSummaryModal={() => setSummaryModalOpen(true)}
        requestedTab={requestedTab}
      />

      {!runtimeOnly ? <StudioStatus /> : null}

      <EntityAliasManagerModal
        open={aliasModalOpen}
        onClose={() => setAliasModalOpen(false)}
      />
      <BindingSummaryTableModal
        open={summaryModalOpen}
        onClose={() => setSummaryModalOpen(false)}
        onLocateObject={() => setRequestedTab({ tab: "data", seq: Date.now() })}
      />
      <HmiHealthCheckModal
        open={healthModalOpen}
        onClose={() => setHealthModalOpen(false)}
        onLocateIssue={(_objId, tab) => setRequestedTab({ tab, seq: Date.now() })}
      />
      <HmiRuntimeActionHost runtimeOnly={runtimeOnly} />
    </main>
  );
}

export function StudioShell({
  runtimeOnly = false,
  hideRuntimeHud = false,
  projectId,
}: {
  runtimeOnly?: boolean;
  hideRuntimeHud?: boolean;
  projectId?: string;
}) {
  return (
    <StudioProvider startEmpty>
      <StudioShellInner runtimeOnly={runtimeOnly} hideRuntimeHud={hideRuntimeHud} projectId={projectId} />
    </StudioProvider>
  );
}

export default StudioShell;
