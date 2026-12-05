"use client";

import { PanelRightOpen } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useInRouterContext, useParams } from "react-router-dom";

import type { SgueObject } from "@idt/hmi-core/model";
import {
  DRAFT_DISCARD_LABEL,
  DRAFT_RECOVERY_TEXT,
  DRAFT_RESTORE_LABEL,
  useDraftPersistence,
} from "@idt/hmi-core/draft";

import { useAuthSession } from "@/auth/AuthSession";
import { customerScopePath } from "@/auth/access";
import { readLastCustomerId, usableCustomerId } from "@/auth/customer-scope";
import { EnergyGlyph } from "@/components/EnergyGlyph";
import { routes, withBasePath } from "@/constants/routes";

import { is2dCanvasDesignEnabled } from "../api/platform";
import { useHmiBindingStore } from "../stores/binding.store";
import { AiPanel } from "./ai/AiPanel";
import { CanvasShell } from "./CanvasShell";
import { EntityAliasManagerModal } from "./EntityAliasManagerModal";
import { SgueExportHost } from "./ExportMenu";
import { HmiRuntimeActionHost } from "./HmiRuntimeActionHost";
import { InspectorPanel } from "./InspectorPanel";
import { LayerLibrary } from "./LayerLibrary";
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

  return (
    <aside
      className="resource-panel sgue-scroll w-[258px] shrink-0 overflow-auto border-r border-sgue-line-2 bg-sgue-panel"
      hidden={forceHidden || !libraryOpen}
    >
      <ResourcePanel hidden={activeModule !== "ui"} />
      <ProcessLibrary hidden={activeModule !== "process"} />
      <LayerLibrary
        hidden={activeModule !== "layers"}
        onExportLayer={(id, kind) => {
          const object = store.objectById(id);
          if (!object) return;
          const key =
            kind === "pipe" ? "pipe-gif" : kind === "group" ? "group-png" : "device-png";
          void run(key, [object]);
        }}
      />
      <ProjectLibrary hidden={activeModule !== "project"} />
      <PlatformLibrary hidden={activeModule !== "platform"} />
    </aside>
  );
}

function Workspace({
  runtimeOnly,
  designEnabled,
  onOpenAliasModal,
}: {
  runtimeOnly: boolean;
  designEnabled: boolean;
  onOpenAliasModal: () => void;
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
            {/* 始终挂载 LibraryPanel（隐藏态）以确保 ProjectLibrary 的 :hmiId 自动加载与文件导入 Portal 100% 正常工作 */}
            <LibraryPanel run={run} forceHidden={runtimeOnly || !designEnabled} />
            <CanvasShell runtimeOnly={runtimeOnly} designEnabled={designEnabled} />
            {!runtimeOnly ? (
              <div className="sgue-inspector min-h-0">
                {inspectorOpen ? (
                  <InspectorPanel
                    onExport={(key) => void run(key)}
                    designEnabled={designEnabled}
                    onOpenAliasModal={onOpenAliasModal}
                  />
                ) : (
                  <aside className="panel inspector-panel is-collapsed flex h-full flex-col overflow-hidden border-l border-sgue-line-2 bg-sgue-panel px-1.5">
                    <button
                      type="button"
                      onClick={() => setInspectorOpen(true)}
                      title="展开配置面板"
                      aria-label="展开属性面板"
                      className="inspector-collapse-button mx-auto mt-2 grid h-8 w-[30px] place-items-center rounded-sgue border border-sgue-line-3 bg-[#182333] text-sgue-fg-btn hover:bg-sgue-hover hover:border-sgue-hover-line"
                    >
                      <PanelRightOpen size={18} />
                    </button>
                  </aside>
                )}
              </div>
            ) : null}
            {!runtimeOnly && designEnabled ? <AiPanel /> : null}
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

function RuntimeFloatingHud() {
  const inRouter = useInRouterContext();
  const { hmiId } = useParams<{ hmiId?: string }>();
  const { role } = useAuthSession();
  const screenMeta = useHmiBindingStore((s) => s.screenMeta);
  const wsStatus = useHmiBindingStore((s) => s.wsStatus);

  const isTenant = role !== "customer";
  const targetCid =
    usableCustomerId(screenMeta.customerId) ?? usableCustomerId(readLastCustomerId());
  const backPath = isTenant ? customerScopePath(targetCid) : routes.runtime;
  const editPath = hmiId ? routes.studioHmiProject(hmiId) : routes.studioHmi;

  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-40 flex items-center justify-between px-4 py-3">
      <div className="pointer-events-auto flex items-center gap-2.5 rounded-full border border-slate-700/80 bg-[#081120]/90 px-3.5 py-1.5 shadow-lg backdrop-blur">
        <EnergyGlyph name="scada" size={16} className="text-sky-400" />
        <strong className="text-xs font-semibold text-slate-100">
          {screenMeta.title || "二维工艺组态监控大屏"}
        </strong>
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] ${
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
          {wsStatus === "open" ? "实时遥测在线" : "就绪"}
        </span>
      </div>

      <div className="pointer-events-auto flex items-center gap-2">
        {isTenant && inRouter ? (
          <Link
            to={editPath}
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-sky-400/50 bg-[#0b182d]/90 px-3.5 text-xs font-medium text-sky-200 no-underline shadow-lg backdrop-blur hover:border-sky-300 hover:bg-sky-500/20"
          >
            <EnergyGlyph name="gateway" size={14} className="text-sky-400" />
            数据绑定与配置
          </Link>
        ) : null}
        {inRouter ? (
          <Link
            to={backPath}
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-slate-700/90 bg-[#081120]/90 px-3.5 text-xs font-medium text-slate-200 no-underline shadow-lg backdrop-blur hover:border-slate-500 hover:text-white"
          >
            <EnergyGlyph name="dashboard" size={14} className="text-slate-300" />
            返回大屏列表
          </Link>
        ) : (
          <a
            href={withBasePath(backPath)}
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-slate-700/90 bg-[#081120]/90 px-3.5 text-xs font-medium text-slate-200 no-underline shadow-lg backdrop-blur"
          >
            返回大屏列表
          </a>
        )}
      </div>
    </div>
  );
}

function StudioShellInner({ runtimeOnly = false }: { runtimeOnly?: boolean }) {
  const { store, setStatusMessage } = useStudio();
  const { hmiId } = useParams<{ hmiId?: string }>();
  const [designEnabled, setDesignEnabled] = useState<boolean>(() => is2dCanvasDesignEnabled());
  const [aliasModalOpen, setAliasModalOpen] = useState(false);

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

  const draft = useDraftPersistence({
    project: store.project,
    applyProject: (project) => {
      store.setProject(project);
      store.clearSelection();
      store.setPrimary(null);
    },
    setStatusMessage,
  });

  return (
    <main className="studio integrated-studio sgue-studio flex h-screen w-full flex-col overflow-hidden bg-sgue-app text-sgue-fg max-[1180px]:h-auto max-[1180px]:min-h-screen max-[1180px]:overflow-visible">
      {runtimeOnly ? (
        <RuntimeFloatingHud />
      ) : (
        <>
          <TopBar
            draftStatus={draft.status}
            designEnabled={designEnabled}
            onOpenAliasModal={() => setAliasModalOpen(true)}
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
      />

      {!runtimeOnly ? <StudioStatus /> : null}

      <EntityAliasManagerModal
        open={aliasModalOpen}
        onClose={() => setAliasModalOpen(false)}
      />
      <HmiRuntimeActionHost />
    </main>
  );
}

export function StudioShell({ runtimeOnly = false }: { runtimeOnly?: boolean }) {
  return (
    <StudioProvider>
      <StudioShellInner runtimeOnly={runtimeOnly} />
    </StudioProvider>
  );
}

export default StudioShell;
