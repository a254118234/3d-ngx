"use client";

/**
 * StudioShell — assembles the whole 工业组态工作台 screen.
 *
 * Layout comes straight from the live DOM:
 *   main.studio            column flex, fills the viewport, #0b111c
 *     header.topbar        62px
 *     div.studio-toolbar   44px
 *     div.draft-recovery   49px — ONLY while a stored draft is on offer
 *     section.workspace    grid 60 / 258 / 1fr / 292, min-height:0
 *     footer.studio-status 30px
 *
 * The page itself never scrolls; every panel scrolls internally.
 *
 * The recovery bar is a sibling of the workspace (measured on the live page:
 * `div.draft-recovery` is a direct child of `main`, right before
 * `section.workspace`), and it PUSHES everything down: the workspace goes from
 * y=106/h=764 to y=155/h=715 while it is up. It is `shrink-0`, so the column
 * flex takes the 49px out of the workspace, exactly like the live page.
 */

import { PanelRightOpen } from "lucide-react";

import type { SgueObject } from "@idt/hmi-core/model";
import {
  DRAFT_DISCARD_LABEL,
  DRAFT_RECOVERY_TEXT,
  DRAFT_RESTORE_LABEL,
  useDraftPersistence,
} from "@idt/hmi-core/draft";

import { AiPanel } from "./ai/AiPanel";
import { CanvasShell } from "./CanvasShell";
import { SgueExportHost } from "./ExportMenu";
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

/**
 * ONE `.resource-panel` box holds every rail library. The first four mirror the
 * live DOM exactly (`vendor/index-D5ygHA-v.js` @489794); `platform-library` is
 * ours, added 2026-12-03 for the guard-server read-only browser:
 *
 *   <aside className="resource-panel" hidden={collapsed}>
 *     <div hidden={rail!=='ui'}><div className="ui-library">…</div></div>
 *     <div className="process-library" hidden={rail!=='process'}>…
 *     <div className="layer-library"   hidden={rail!=='layers'}>…
 *     <div className="project-library" hidden={rail!=='project'}>…
 *     <div className="platform-library" hidden={rail!=='platform'}>…  ← 新增
 *   </aside>
 *
 * The clone used to render one `aside.resource-panel` PER library, which made
 * `document.querySelectorAll('.resource-panel').length` 4 where the live page
 * reads 1, and pushed the native `hidden` onto that shell (`[0,0,0,0]`) so the
 * library element itself never carried it.
 *
 * Two constraints hold this shape in place:
 *  · ALL FOUR libraries stay MOUNTED and only the inactive ones are hidden:
 *    工程库 keeps four hidden `input[type=file]` whose direct parent is
 *    `main.studio` no matter which module shows (P2-10).
 *  · The BOX — not the active library — is what collapses, and it must remain
 *    the direct child `.sgue-workspace` expects (`src/app/globals.css:280`,
 *    `:306` style `.sgue-workspace > .resource-panel`).
 *  · The BOX is also THE SCROLLER, exactly like the live page: measured
 *    `aside.resource-panel{overflow-y:auto}`, `clientHeight 764 /
 *    scrollHeight 2752` (ui) and `2078` (process), while every library div
 *    inside it is CONTENT-height (`overflow:visible`, `clientHeight ===
 *    scrollHeight`: ui 2752, process 2077.75, layers 1470, project 601.56).
 *    A library that scrolls itself instead (the clone used to) leaves the box
 *    with nothing to scroll and traps the content below the fold.
 */
function LibraryPanel({ run }: { run: ExportRun }) {
  const { activeModule, libraryOpen, store } = useStudio();

  return (
    <aside
      className="resource-panel sgue-scroll w-[258px] shrink-0 overflow-auto border-r border-sgue-line-2 bg-sgue-panel"
      hidden={!libraryOpen}
    >
      <ResourcePanel hidden={activeModule !== "ui"} />
      <ProcessLibrary hidden={activeModule !== "process"} />
      <LayerLibrary
        hidden={activeModule !== "layers"}
        /* The per-row 下载透明 PNG / GIF buttons export THAT layer, which is not
           necessarily the current selection — hence the override argument. */
        onExportLayer={(id, kind) => {
          const object = store.objectById(id);
          if (!object) return;
          /* A group row exports the GROUP itself — its members travel inside the
             object's `children`, and `group-png` resolves them. Before this the
             click went out as `device-png`, which the export gate refuses while
             a group is selected: no file, no error, no status line (L1163). */
          const key =
            kind === "pipe" ? "pipe-gif" : kind === "group" ? "group-png" : "device-png";
          void run(key, [object]);
        }}
      />
      <ProjectLibrary hidden={activeModule !== "project"} />
      {/* 2026-12-03 新增：平台设备，排在最后。前四项的 DOM 位置与顺序未动。 */}
      <PlatformLibrary hidden={activeModule !== "platform"} />
    </aside>
  );
}

function Workspace() {
  const { libraryOpen, inspectorOpen, setInspectorOpen, setStatusMessage } = useStudio();

  return (
    <section
      className="sgue-workspace workspace flex-1"
      data-library={libraryOpen ? "open" : "closed"}
      data-inspector={inspectorOpen ? "open" : "closed"}
    >
      {/* ONE exporter for the whole workspace: the inspector's grids and the
          layer rows both dispatch through it, and it owns the MP4 modal.
          `onStatus` MUST be wired: without it every export message — progress,
          success AND failure — went into the host's internal state, which the
          `render` prop never reads. A failing export therefore looked exactly
          like a dead button (T5 proved it: MP4 threw for 22s with a blank
          status bar and no console error). */}
      <SgueExportHost
        onStatus={setStatusMessage}
        render={({ run }) => (
          <>
            <StudioRail />
            <LibraryPanel run={run} />
            <CanvasShell />
            {/*
              The column is ALWAYS rendered, and collapse is a state of the panel
              itself — exactly like the live page, where the same `aside` keeps a
              state class: `.inspector-panel` gains `.is-collapsed`, the grid
              template keeps a 42px fourth column, and the panel shrinks to a rail
              that holds nothing but the toggle button (`is-collapsed` hides every
              child except `.inspector-collapse-button`, so the rail paints no
              panel body at all).

              Rendering the `null` branch here is what made NP-57 unrecoverable:
              the toggle button lives INSIDE the panel, so unmounting the panel
              unmounted the only way back to it.
            */}
            {/* Plain grid item (not `contents`): `.sgue-inspector` is an unlayered
               rule, so it outranks Tailwind's layered utilities and would defeat
               `contents` — the panel would never render even on wide screens. */}
            <div className="sgue-inspector min-h-0">
              {inspectorOpen ? (
                <InspectorPanel onExport={(key) => void run(key)} />
              ) : (
                <aside className="panel inspector-panel is-collapsed flex h-full flex-col overflow-hidden border-l border-sgue-line-2 bg-sgue-panel px-1.5">
                  <button
                    type="button"
                    onClick={() => setInspectorOpen(true)}
                    title="展开属性面板"
                    aria-label="展开属性面板"
                    className="inspector-collapse-button mx-auto mt-2 grid h-8 w-[30px] place-items-center rounded-sgue border border-sgue-line-3 bg-[#182333] text-sgue-fg-btn hover:bg-sgue-hover hover:border-sgue-hover-line"
                  >
                    <PanelRightOpen size={18} />
                  </button>
                </aside>
              )}
            </div>
            <AiPanel />
          </>
        )}
      />
    </section>
  );
}

/**
 * `div.draft-recovery` — the "we found a draft from last time" bar.
 *
 * Every number here is measured off the live page: 49px tall (8px padding +
 * 32px button), #203653 fill with a 1px #3c5c82 bottom edge, `gap:12px`,
 * centred; the span is 13px #dbe5f0, and both buttons are 32px tall, #182333
 * fill, 1px #2b3b50 border, 5px radius, `0 14px` padding, 13px #d9eaff.
 * #203653 / #3c5c82 / #182333 have no `--color-sgue-*` token (the palette's
 * nearest neighbours are #203352 and #2b3b50), so they stay arbitrary values —
 * same call as the topbar buttons' #182333 fill.
 */
function DraftRecoveryBar({
  onRestore,
  onDiscard,
}: {
  onRestore: () => void;
  onDiscard: () => void;
}) {
  // No `:hover` rule exists on the live bar's buttons (checked in its
  // stylesheet), so these carry the colour transition only.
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

/**
 * Everything inside `.studio` — split out of `StudioShell` because the draft
 * state machine has to live under `StudioProvider` (it reads `store.project`
 * and writes the status bar) while still being the PARENT of `StudioStatus`:
 * see the ordering note in `useDraftPersistence`.
 */
function StudioShellInner() {
  const { store, setStatusMessage } = useStudio();
  const draft = useDraftPersistence({
    project: store.project,
    /*
     * The live draft restore (`tn()`, bundle @445793) does not stop at swapping
     * the project in — it also clears EVERY selection:
     *   `F(null), I(``), L(null), R(null), N([])`
     * Measured on the live page right after 「恢复草稿」: the inspector shows
     * 「未选择对象 / 点击画布对象后可操作」, `layers.selectedIdx` is `[]`, the
     * 「当前管线」 eyebrow is gone and the control counts drop from 37/15/57 to
     * 0/0/24. Restoring is the ONLY path that clears: the new-load default
     * (「新载入即选中 `pipes[]` 首项」, `selectedIdx=[14]`) and the JSON importer
     * (task-57 差异 A) both keep a pipe selected, and one Ctrl+Z after a restore
     * already lands on this same cleared state at both ends. Details:
     * review/VERIFY-草稿恢复选中语义.md.
     *
     * `setProject` stays on its default (undoable) path — a restore must remain
     * undoable in one step, unlike an import (task-57 差异 B).
     */
    applyProject: (project) => {
      store.setProject(project);
      store.clearSelection();
      // …plus the primaries: the live restore clears those in the SAME statement
      // (`F(null), I(``), L(null), R(null), N([])` above), so a restored project
      // must not keep describing the old 「主选」 either.
      store.setPrimary(null);
    },
    setStatusMessage,
  });

  return (
    /* Fixed viewport on desktop; below 1180px the live page scrolls as a
       whole (main measures ~1467px at 390×844) with the status bar pinned. */
    <main className="studio integrated-studio sgue-studio flex h-screen w-full flex-col overflow-hidden bg-sgue-app text-sgue-fg max-[1180px]:h-auto max-[1180px]:min-h-screen max-[1180px]:overflow-visible">
      <TopBar draftStatus={draft.status} />
      <StudioToolbar />
      {draft.offer ? (
        <DraftRecoveryBar onRestore={draft.restore} onDiscard={draft.discard} />
      ) : null}
      <Workspace />
      <StudioStatus />
    </main>
  );
}

export function StudioShell() {
  return (
    <StudioProvider>
      <StudioShellInner />
    </StudioProvider>
  );
}

export default StudioShell;
