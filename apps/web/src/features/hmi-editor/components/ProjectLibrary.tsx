"use client";

/**
 * Left resource panel — the 工程 library (rail index 3, 「工程」).
 *
 * Two sections, rebuilt from the live panel (measured 2026-10-02) and from the
 * site's own bundle (`vendor/index-D5ygHA-v.js`, the `.project-library` block):
 *
 *   画布设置  画布尺寸 <select> (7 sizes + 自定义) → 宽度/高度 → 确定 → 上传画布背景
 *   工程文件  自动排布设备 · 添加旧版文本 · 保存工程 JSON · 打开工程 JSON + hint
 *
 * Faithful details worth knowing:
 *   · The live 画布尺寸 control is a native <select>, NOT a grid of preset tiles.
 *   · `确定` runs the bundle's `Ln()`: the size is clamped to 320–4096 × 240–2160
 *     and every object is rescaled around the new canvas centre.
 *   · Picking a preset in the select applies it immediately (same `Ln`), while
 *     picking 自定义 only arms the manual 宽度/高度 fields — that is why a live
 *     screenshot can show 自定义 selected on a canvas that matches a preset.
 *   · The buttons are inline-flex and simply wrap: two of them never fit the
 *     231px content column, so they stack, exactly as on the live page.
 *   · Save/open use the REAL project format (lib/sgue/project-json.ts), so a file
 *     exported here opens in the original app and vice versa.
 */

import {
  EgCloudDownload as CloudDownload,
  EgCloudUpload as CloudUpload,
  EgFileImage as FileImage,
  EgFolderOpen as FolderOpen,
  EgSave as Save,
  EgSparkles as WandSparkles,
  EgTextTool as Type,
} from "@/icons/energy-glyph";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ChangeEvent,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { useParams } from "react-router-dom";

import {
  arrangeDevices,
  legacyTextObject,
  type SgueObject,
} from "@idt/hmi-core/model";
import {
  importRepairNotice,
  importedSelection,
  projectFileName,
  serializeProjectToJson,
  validateImportedProjectShape,
} from "@idt/hmi-core/project-json";
import { withDerivedSrc } from "@idt/hmi-core/store";



import { useStudioBusStore } from "@/stores/useStudioBusStore";
import type { AuthHeadersConfig } from "@/core/vfsClient";
import { ngxConfirm } from "./ngxConfirm";

import {
  deleteHmiProject,
  listHmiProjects,
  loadHmiProject,
  loadHmiProjectBindingDocument,
  loadHmiProjectMeta,
  markPending2dHandoffPersisted,
  peekPending2dHandoff,
  saveHmiProject,
  type HmiProjectSummary,
} from "../api/projects";
import { parseProjectDetailed } from "@idt/hmi-core/project-json";

import { useHmiBindingStore } from "../stores/binding.store";
import {
  formatReimportDiffNotice,
  reconcileBindingsOnReimport,
  runSilentAutoMatchAfterImport,
} from "./lightweightBindingHelper";
import { NgxSelect } from "./NgxSelect";
import { useStudio } from "./StudioContext";

/** The 7 canvas sizes the live select offers, verbatim (bundle constant `Wo`). */
const CANVAS_PRESETS = [
  { label: "7寸 800×480", width: 800, height: 480 },
  { label: "10寸 1024×600", width: 1024, height: 600 },
  { label: "10.4寸 1024×768", width: 1024, height: 768 },
  { label: "12.1寸 1280×800", width: 1280, height: 800 },
  { label: "15寸 1366×768", width: 1366, height: 768 },
  { label: "当前 1400×820", width: 1400, height: 820 },
  { label: "工控宽屏 1920×1080", width: 1920, height: 1080 },
] as const;

/** `.ui-library,.process-library,.project-library{padding:16px 13px}`. */
const PAD = "px-[13px] py-4";

/** `.process-library section,.project-library section` — 15px + 1px #2a394d. */
const SECTION = "border-b border-[#2a394d] py-[15px]";

/** `.integrated-studio .eyebrow` — the same recipe the inspector uses. */
const EYEBROW = "eyebrow mb-3 text-xs font-medium tracking-[0.4px] text-sgue-eyebrow";

/**
 * `.project-library .hint` — #8299b8, 12px, 10px above.
 *
 * `mb-3` is the UA `p{margin:1em 0}` bottom margin the live sheet never resets
 * (1em of the 12px font), which Tailwind preflight drops.
 */
const HINT = "hint mt-2.5 mb-3 text-xs leading-[1.6] text-[#8299b8]";

/** `.ui-field` — 12px column with 6px gap, 12px below, ink #98adca. */
const FIELD = "ui-field mb-3 flex flex-col gap-1.5 text-xs text-[#98adca]";

/** `.ui-field input,.ui-field select` — 32px, #0e1928 on a #30425b border. */
const CONTROL = "h-8 w-full rounded-[4px] border border-[#30425b] bg-[#0e1928] p-[7px] text-xs text-[#d6e3f4]";

/** `.project-library button` — the shared 32px chrome plus `margin:4px 0`. */
const BUTTON =
  "my-1 inline-flex h-8 max-w-full cursor-pointer items-center justify-center gap-1.5 rounded-sgue border border-sgue-line-3 bg-[#182333] px-[14px] text-[13px] text-sgue-fg-btn transition-[background,border-color] duration-[120ms] hover:border-sgue-hover-line hover:bg-sgue-hover";

/** `Ln()` clamps to these bounds; `ee()` rejects anything outside them. */
const MIN_WIDTH = 320;
const MAX_WIDTH = 4096;
const MIN_HEIGHT = 240;
const MAX_HEIGHT = 2160;
const SIZE_ERROR = "请输入整数：宽度 320–4096，高度 240–2160。";

/** Grid the live 自动排布设备 uses lives in `SGUE_ARRANGE` (lib/sgue/model.ts) —
 *  one definition shared by every panel that offers the button. */

/**
 * `Ln()` also rescales the artwork, so a 1400×820 screen re-targeted at 1920×1080
 * keeps its composition instead of bunching up in one corner. Pipes scale their
 * stroke and every point; texts scale their font; animations carry the overlay
 * rectangle.
 */
function scaleObject(object: SgueObject, scale: number, dx: number, dy: number): SgueObject {
  const x = object.x * scale + dx;
  const y = object.y * scale + dy;
  const width = object.width * scale;
  const height = object.height * scale;
  switch (object.kind) {
    case "pipe":
      return {
        ...object,
        x,
        y,
        width,
        height,
        points: object.points.map((point) => ({ x: point.x * scale + dx, y: point.y * scale + dy })),
        style: {
          ...object.style,
          width: object.style.width * scale,
          // Keep it UNSET when it was unset — the renderer then derives it per
          // style (classic .55, glass .72, …) instead of being frozen at one ratio.
          ...(object.style.innerWidth === undefined
            ? {}
            : { innerWidth: object.style.innerWidth * scale }),
          cornerRadius: (object.style.cornerRadius ?? 22) * scale,
        },
      };
    case "animation":
      return { ...object, x, y, width, height, region: { x, y, width, height } };
    case "text":
      return { ...object, x, y, width, height, fontSize: object.fontSize * scale };
    default:
      return { ...object, x, y, width, height };
  }
}

/**
 * The live page mounts every hidden file input under `main.studio`, not inside
 * the library panels (P2-10). Same four-line helper as the other two panels —
 * this pass is limited to these files, so it is duplicated on purpose.
 */
const noopSubscribe = () => () => {};
function useStudioHost(): HTMLElement | null {
  return useSyncExternalStore(
    noopSubscribe,
    () => document.querySelector<HTMLElement>("main.studio"),
    () => null,
  );
}

/**
 * The bundle's `ee()` — 宽度 / 高度 + 确定. The live caller keys it by the canvas
 * size (`key={`${X.width}x${X.height}`}`), so React remounts it and the drafts
 * re-seed whenever the size changes; this mirrors that instead of syncing state
 * from an effect.
 */
function SizeFields({
  width,
  height,
  onConfirm,
}: {
  width: number;
  height: number;
  onConfirm: (size: { width: number; height: number }) => void;
}) {
  const [draftWidth, setDraftWidth] = useState(String(width));
  const [draftHeight, setDraftHeight] = useState(String(height));
  const [error, setError] = useState("");

  /** `ee()`'s `s()` — integer only, inside the clamp range, then confirm. */
  const handleConfirm = useCallback(() => {
    const nextWidth = Number(draftWidth);
    const nextHeight = Number(draftHeight);
    if (
      !/^\d+$/.test(draftWidth) ||
      !/^\d+$/.test(draftHeight) ||
      !Number.isSafeInteger(nextWidth) ||
      !Number.isSafeInteger(nextHeight) ||
      nextWidth < MIN_WIDTH ||
      nextWidth > MAX_WIDTH ||
      nextHeight < MIN_HEIGHT ||
      nextHeight > MAX_HEIGHT
    ) {
      setError(SIZE_ERROR);
      return;
    }
    setError("");
    onConfirm({ width: nextWidth, height: nextHeight });
  }, [draftHeight, draftWidth, onConfirm]);

  /** The size group swallows Enter (and every other key) so the studio's own
   *  shortcuts never fire while the user is typing a size. */
  const handleKeys = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      event.stopPropagation();
      if (event.key === "Enter") {
        event.preventDefault();
        handleConfirm();
      }
    },
    [handleConfirm],
  );

  return (
    <div onKeyDown={handleKeys}>
      <div className="ui-geometry grid grid-cols-2 gap-x-[10px]">
        <label className={FIELD}>
          宽度
          <input
            type="text"
            inputMode="numeric"
            className={CONTROL}
            value={draftWidth}
            aria-invalid={error !== ""}
            onChange={(event) => {
              setDraftWidth(event.target.value);
              setError("");
            }}
          />
        </label>
        <label className={FIELD}>
          高度
          <input
            type="text"
            inputMode="numeric"
            className={CONTROL}
            value={draftHeight}
            aria-invalid={error !== ""}
            onChange={(event) => {
              setDraftHeight(event.target.value);
              setError("");
            }}
          />
        </label>
      </div>
      {error ? (
        <p role="alert" className={HINT}>
          {error}
        </p>
      ) : null}
      <button type="button" className={BUTTON} onClick={handleConfirm}>
        确定
      </button>
    </div>
  );
}

export function ProjectLibrary({ hidden }: { hidden?: boolean }) {
  const { store, setBackdrop, setSelection, setStatusMessage, setZoom } = useStudio();
  const host = useStudioHost();
  const { width, height } = store.project.canvas;

  /**
   * The `<select>`'s value is DERIVED, not remembered — H118.
   *
   * The live page (@441174, verbatim):
   *
   *     Gt = Wo.find(e => e.width === X.width && e.height === X.height),
   *     Kt = !kt && Gt ? `${Gt.width}x${Gt.height}` : `custom`
   *
   * with `[kt,At] = useState(!1)` (@440307) — a boolean that records ONLY one
   * thing: the user explicitly picked 自定义 in this control. The displayed key
   * is then recomputed from the canvas every render.
   *
   * This file used to keep the whole pick in state (`useState(() => …)`), which
   * goes stale whenever the project is REPLACED rather than resized: 重置示例
   * (`InspectorControls.tsx` `resetDemo`, live @516378) pushes the factory canvas
   * `Vo` = 1400×820 back in, and a remembered key kept printing the pre-reset
   * size while the canvas itself was already 1400×820. Deriving it means the
   * reset is reflected in the SAME render — no effect, no sync key, no ordering
   * hazard, and nothing to un-learn if the canvas changes behind the control
   * (import, undo/redo, or a future path that resizes the canvas).
   *
   * Faithful detail: the live reset chain (`D(es),k(ts),se(ns()),…,Ot(Vo),…`)
   * never calls `At`, so a reset does NOT clear this flag — upstream keeps
   * 自定义 displayed when it was explicitly picked, even though the canvas now
   * matches a preset. Ours deliberately behaves the same.
   *
   * Why a user's own pick is never "reset" by this: picking a preset calls
   * `applySize`, which writes that size into the store, so the derived key IS
   * the user's pick; confirming a custom size leaves a canvas that matches no
   * preset, so the key is `custom` whatever the flag says; and picking 自定义
   * applies nothing at all (live: `t && Ln(t)`), it only sets the flag — which
   * is exactly what keeps 自定义 on screen while the canvas is still 1400×820.
   */
  const [customPicked, setCustomPicked] = useState(false);
  const matchedPreset = CANVAS_PRESETS.find((p) => p.width === width && p.height === height);
  const choice =
    !customPicked && matchedPreset ? `${matchedPreset.width}x${matchedPreset.height}` : "custom";

  const backgroundInput = useRef<HTMLInputElement>(null);
  const projectInput = useRef<HTMLInputElement>(null);

  /** `Ln()` — clamp, then scale the whole project around the new centre. */
  const applySize = useCallback(
    (next: { width: number; height: number }) => {
      const target = {
        width: Math.round(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, next.width))),
        height: Math.round(Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, next.height))),
      };
      const current = store.project.canvas;
      // `Ln` returns HERE, i.e. before any of its tail setters, so a confirm that
      // lands on the size already in force leaves selection / tool / zoom alone.
      if (target.width === current.width && target.height === current.height) return;
      const scale = Math.min(target.width / current.width, target.height / current.height);
      const dx = (target.width - current.width * scale) / 2;
      const dy = (target.height - current.height * scale) / 2;
      store.commit((project) => ({
        ...project,
        canvas: {
          ...project.canvas,
          width: target.width,
          height: target.height,
          presetId: `${target.width}x${target.height}`,
        },
        /**
         * `H162`（同族第二条写路）：改画布尺寸会重写**每个对象**的宽高，所以缩放结果必须
         * 过同一个派生点 —— 否则 ui 对象的 `src` 会停在旧尺寸载荷上，导出/落盘与画布分叉
         * （上游 `Ln()` 那一侧同样是「改几何 ⇒ 同步 `src`」，见 `ui-render.ts:11-13`）。
         * 触发面沿用 store 的口径：只有带 `src` 且带 `ui` 的对象会重算，pipe / text 等
         * 早退（逐字节维持改动前行为）。
         */
        objects: project.objects.map((object) =>
          withDerivedSrc(scaleObject(object, scale, dx, dy), true),
        ),
      }));
      /**
       * `Ln`'s tail, verbatim from the bundle (@460381):
       *
       *     Ot(t), f(1), N([]), F(null), L(null), I(``)
       *
       * and how each of the five maps onto the clone:
       *   · `Ot(t)`   → the `commit` above (canvas size + object rescale) — present.
       *   · `f(1)`    → `setZoom(100)`. The live page keeps a zoom FACTOR
       *                 (`[d,f]=(0,v.useState)(1)` @438602); ours is the percent
       *                 the toolbar prints (`StudioToolbar.tsx`'s `{zoom}%`), so
       *                 factor 1 is 100. This was missing.
       *   · `N([])`   → `store.clearSelection()` — the layer-id selection
       *                 (`store.ts:367`). It is what the inspector reads, so this
       *                 alone is what turns the card into 「未选择对象」. Missing.
       *   · `F(null)` → `store.setPrimary(null)` — the 「主选」 that task-83 batch 1
       *                 split out of the old flat selection (`store.ts:58` field,
       *                 `:140` setter). Missing until now: with a primary still set,
       *                 「当前选择」kept showing that object after a size change.
       *   · `L(null)` → current animation  ┐ the clone keeps ONE inspector target
       *   · `I(``)`   → current pipe id    ┘ where the live page keeps three:
       *                 当前选择 卡片 and the 当前管线 / 当前动画 sections all derive
       *                 from `store.selection`. So those two collapse into the
       *                 single `setSelection({ kind: "none" })` — the context's
       *                 own selection state (`StudioContext.tsx:121`, default
       *                 `{kind:"pipe",id:0}`).
       */
      store.clearSelection();
      store.setPrimary(null);
      setSelection({ kind: "none" });
      setZoom(100);
    },
    [setSelection, setZoom, store],
  );

  /**
   * The custom-size 确定. The live caller is
   * `onConfirm:e=>{Ln(e),u(``画布尺寸已设置为 ${e.width} × ${e.height}``)}` (@496786):
   * the status line is written AFTER the apply and UNCONDITIONALLY — a confirm
   * that lands on the size already in force still prints it, because `Ln`'s
   * same-size `return` happens inside `Ln`, before `u` runs. The text uses the
   * DIALOG's numbers, not the clamped ones. (Picking a preset in the <select>
   * applies the same `Ln` but writes NO status line — @496786's select branch
   * is `t&&Ln(t)` only — so `applySize` stays status-free for that path.)
   *
   * 待真机复读：the static order (`u` after `Ln`, outside it) is pinned here, but
   * 「同尺寸确定也发声」 has not yet been measured on both ends.
   */
  const handleCustomSize = useCallback(
    (size: { width: number; height: number }) => {
      applySize(size);
      setStatusMessage(`画布尺寸已设置为 ${size.width} × ${size.height}`);
    },
    [applySize, setStatusMessage],
  );

  /**
   * 进预览 = 切回「选择」工具 + 清选中 + 清活动对象 — NOT here.
   *
   * The live 预览/返回设计 button is `onClick:()=>{m(e=>!e),Ee(`select`),Ae([]),
   * Me(null)}` (@484474): the flag flip and the three resets live in ONE handler
   * owned by that button, NOT in the flag itself. In the clone that button is
   * `<SgueTopActions />` in `ExportMenu.tsx`, and the reset is implemented there
   * on the button's own onClick (`ExportMenu.tsx:257-262`, `enterOrLeavePreview`)
   * — deliberately not inside `toggle()`, because 导出 (`ExportMenu.tsx:294-299`)
   * and Esc (@443401 `if(p){e.key===`Escape`&&m(!1);return}`) are separate
   * handlers that must leave the selection alone.
   *
   * An earlier revision of this task watched `useSguePreviewFlag()` here on the
   * false→true edge; it was removed on Lead's ruling (⑤ is Lead-owned in
   * `ExportMenu.tsx`) because the enter-only version cleared one direction only
   * and would have double-cleared.
   */

  /**
   * The live handler (@496786, verbatim):
   *
   *     onChange: e => { let t = Wo.find(t => `${t.width}x${t.height}` === e.target.value);
   *                      At(e.target.value === `custom`), t && Ln(t) }
   *
   * Order matters: the flag write comes FIRST and the size apply is CONDITIONAL,
   * so 自定义 changes the control without touching the canvas. `At` receives a
   * boolean — not the value itself — which is why the state below is a flag.
   */

  /**
   * `In()` — the picked bitmap becomes the canvas backdrop.
   *
   * The live page does two things: it stores the backdrop source AND inserts a
   * full-canvas object with the fixed id `canvas-background` (stretched to the
   * canvas size — FACTS C4). Only the first half was wired up here, which is why
   * T2 §5.4 saw the upload "do nothing": nothing named `canvas-background` ever
   * appeared. The replace-previous semantics match the 背景 asset cards, so both
   * upload paths land on the same model shape.
   */
  const handleBackground = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const picked = event.currentTarget.files?.[0];
      event.currentTarget.value = "";
      if (!picked) return;
      const reader = new FileReader();
      reader.onload = () => {
        const source = String(reader.result);
        const { width: canvasW, height: canvasH } = store.project.canvas;
        store.commit((project) => {
          const kept = project.objects.filter((object) => !object.id.startsWith("canvas-background"));
          const background: SgueObject = {
            id: "canvas-background",
            kind: "ui",
            name: "底层画布",
            src: source,
            x: 0,
            y: 0,
            width: canvasW,
            height: canvasH,
            rotation: 0,
            opacity: 1,
            locked: false,
            hidden: false,
          };
          return {
            ...project,
            canvas: { ...project.canvas, background: source },
            objects: [background, ...kept],
          };
        });
        // The canvas paints the context's backdrop, so show it straight away too.
        setBackdrop(source);
      };
      reader.readAsDataURL(picked);
    },
    [setBackdrop, store],
  );

  /** `Bn()` — the shared factory owns the live page's fixed 3-column grid. */
  const handleArrange = useCallback(() => {
    store.commit((project) => ({ ...project, objects: arrangeDevices(project.objects) }));
  }, [store]);

  /** `hn()` — the shared factory owns the legacy text object's literals.
   *  No status message: measured on the live page, 添加旧版文本 leaves the
   *  message line untouched (only the 文本 count changes). */
  const handleAddText = useCallback(() => {
    const text = legacyTextObject();
    store.addObject(text);
    store.select([text.id]);
  }, [store]);

  /** `Rn()` — download the project in the app's own JSON format. */
  const handleSaveProject = useCallback(() => {
    const blob = new Blob([serializeProjectToJson(store.project)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = projectFileName();
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [store]);

  /* ---------------------------------------------------------- 平台图纸 */

  /*
   * 平台存储走 TB 通用资产 API（见 ../api/projects.ts 的头注释）。
   * 与「保存工程 JSON / 打开工程 JSON」并存：那两条是本地文件，
   * 这两条是跨设备、跨浏览器的平台存档。
   */
  const busAuth = useStudioBusStore((st) => st.auth as AuthHeadersConfig);
  /*
   * 当前图纸绑定的场站/分组。保存时一并写进平台资产。
   * 用 getState 读而不是订阅 —— 保存是用户点击时的即时快照，
   * 订阅会让每次绑定变化都重渲染整个工程面板。
   */
  const binding = useHmiBindingStore((st) => st.binding);
  const setBinding = useHmiBindingStore((st) => st.setBinding);
  const setScreenMeta = useHmiBindingStore((st) => st.setScreenMeta);
  const setBindingDocument = useHmiBindingStore((st) => st.setBindingDocument);
  const resetBinding = useHmiBindingStore((st) => st.reset);
  const [platformProjects, setPlatformProjects] = useState<HmiProjectSummary[]>([]);
  const [platformSelected, setPlatformSelected] = useState("");
  const [platformName, setPlatformName] = useState("");
  /** 当前图纸对应的平台资产 id。首次保存后记住，之后就是覆盖而不是再建一张。 */
  const [platformAssetId, setPlatformAssetId] = useState<string | null>(null);
  const [platformBusy, setPlatformBusy] = useState(false);
  const [platformMsg, setPlatformMsg] = useState<string | null>(null);

  const refreshPlatformProjects = useCallback(async () => {
    setPlatformBusy(true);
    setPlatformMsg(null);
    try {
      const rows = await listHmiProjects(busAuth);
      setPlatformProjects(rows);
      return rows;
    } catch (error) {
      setPlatformMsg(`读取平台图纸失败：${error instanceof Error ? error.message : String(error)}`);
      return [];
    } finally {
      setPlatformBusy(false);
    }
  }, [busAuth]);

  const setScreenBooting = useHmiBindingStore((st) => st.setScreenBooting);
  const { hmiId } = useParams<{ hmiId?: string }>();
  const autoLoadedRef = useRef<string | null>(null);
  useEffect(() => {
    if (hmiId) {
      if (autoLoadedRef.current === hmiId) return;
      autoLoadedRef.current = hmiId;
      let cancelled = false;
      let finished = false;
      setScreenBooting(true);
      setPlatformBusy(true);
      // 列表刷新异步后台执行，不阻塞当前大屏画布渲染与过渡动画揭幕
      void listHmiProjects(busAuth)
        .then((rows) => {
          if (!cancelled) setPlatformProjects(rows);
        })
        .catch(() => {});

      void (async () => {
        try {
          const handoffBeforeLoad = peekPending2dHandoff(hmiId);
          const [raw, metaInfo, bindingDoc] = await Promise.all([
            loadHmiProject(busAuth, hmiId),
            loadHmiProjectMeta(busAuth, hmiId),
            loadHmiProjectBindingDocument(busAuth, hmiId),
          ]);
          if (cancelled) return;

          finished = true;
          const parsed = parseProjectDetailed(raw);
          store.setProject(parsed.project, { resetHistory: true });
          store.clearSelection();
          store.setPrimary(null);
          setPlatformAssetId(hmiId);
          setPlatformSelected(hmiId);
          let localTitle = "";
          let localCustomerId = "";
          try {
            const lsRaw = localStorage.getItem("3dvisual.hmiScreens.v1");
            const rec = lsRaw ? (JSON.parse(lsRaw) as Record<string, { name?: string; customerId?: string }>)[hmiId] : undefined;
            if (rec?.name) localTitle = rec.name;
            if (rec?.customerId) localCustomerId = rec.customerId;
          } catch {
            /* ignore */
          }
          const resolvedTitle = metaInfo.title || localTitle || "二维工艺组态";
          const resolvedCustomerId = metaInfo.customerId || localCustomerId || "";
          setPlatformName(resolvedTitle);
          if (metaInfo.binding) setBinding(metaInfo.binding);
          else resetBinding();
          setScreenMeta({
            id: hmiId,
            title: resolvedTitle,
            customerId: resolvedCustomerId,
          });
          setBindingDocument(bindingDoc, { recordHistory: false });

          // 新建抽屉已选 2D JSON 直通加载后：自动补全未配对测点并压缩落库（70MB+ 内嵌位图自动对齐为 ~60KB 静态素材），彻底告别二次上传
          if (handoffBeforeLoad?.needsPlatformPersist && parsed.project.objects.length > 0) {
            markPending2dHandoffPersisted(hmiId);
            void (async () => {
              try {
                await runSilentAutoMatchAfterImport(parsed.project.objects, busAuth);
                const wireProject = JSON.parse(serializeProjectToJson(store.project)) as unknown;
                const saved = await saveHmiProject(busAuth, {
                  assetId: hmiId,
                  ...(resolvedCustomerId ? { customerId: resolvedCustomerId } : {}),
                  name: resolvedTitle,
                  project: wireProject,
                  canvas: {
                    width: parsed.project.canvas.width,
                    height: parsed.project.canvas.height,
                  },
                  ...(metaInfo.binding ? { binding: metaInfo.binding } : {}),
                  bindingDocument: useHmiBindingStore.getState().getBindingDocument(),
                });
                if (!cancelled && saved.id && saved.id !== hmiId) {
                  setPlatformAssetId(saved.id);
                  setPlatformSelected(saved.id);
                }
              } catch {
                /* saveHmiProject 内部已包含本地存储回退 */
              }
            })();
          }

          setPlatformMsg(
            parsed.repairs.length > 0
              ? `已打开「${resolvedTitle}」，并修复了 ${parsed.repairs.length} 处旧格式`
              : `已载入大屏「${resolvedTitle}」`,
          );
        } catch (error) {
          if (!cancelled) {
            if (autoLoadedRef.current === hmiId) {
              autoLoadedRef.current = null;
            }
            setPlatformMsg(`自动打开失败：${error instanceof Error ? error.message : String(error)}`);
          }
        } finally {
          if (!cancelled) {
            setPlatformBusy(false);
            setScreenBooting(false);
          }
        }
      })();
      return () => {
        cancelled = true;
        if (!finished && autoLoadedRef.current === hmiId) {
          autoLoadedRef.current = null;
        }
      };
    }

    // 未指定 hmiId 且画布未发生人工编辑时：自动加载首张已归档 2D 大屏
    if (autoLoadedRef.current === "__default__" || store.canUndo) return;
    autoLoadedRef.current = "__default__";
    setScreenBooting(true);
    void (async () => {
      try {
        const rows = await refreshPlatformProjects();
        const target = rows[0];
        if (!target || store.canUndo) return;
        const [raw, bindingDoc] = await Promise.all([
          loadHmiProject(busAuth, target.id),
          loadHmiProjectBindingDocument(busAuth, target.id),
        ]);
        const parsed = parseProjectDetailed(raw);
        store.setProject(parsed.project, { resetHistory: true });
        setPlatformAssetId(target.id);
        setPlatformSelected(target.id);
        setPlatformName(target.name);
        if (target.binding) setBinding(target.binding);
        else resetBinding();
        setScreenMeta({
          id: target.id,
          title: target.name,
          customerId: target.customerId || "",
        });
        setBindingDocument(bindingDoc, { recordHistory: false });
        setPlatformMsg(`已自动载入「${target.name}」`);
      } catch {
        /* 首张图读取失败时静默保留空白画布 */
      } finally {
        setScreenBooting(false);
      }
    })();
  }, [
    hmiId,
    busAuth,
    store,
    refreshPlatformProjects,
    setBinding,
    setScreenMeta,
    resetBinding,
    setBindingDocument,
    setScreenBooting,
  ]);

  const handleSaveToPlatform = useCallback(async () => {
    const name = platformName.trim() || "未命名工艺图";
    setPlatformBusy(true);
    setPlatformMsg(null);
    try {
      const result = await saveHmiProject(busAuth, {
        assetId: platformAssetId,
        name,
        project: JSON.parse(serializeProjectToJson(store.project)) as unknown,
        canvas: { width: store.project.canvas.width, height: store.project.canvas.height },
        binding,
        bindingDocument: useHmiBindingStore.getState().getBindingDocument(),
      });
      setPlatformAssetId(result.id);
      setPlatformMsg(result.created ? `已新建并保存「${name}」` : `已覆盖保存「${name}」`);
      await refreshPlatformProjects();
    } catch (error) {
      setPlatformMsg(`保存失败：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setPlatformBusy(false);
    }
  }, [busAuth, platformAssetId, platformName, store, refreshPlatformProjects, binding]);

  const handleOpenFromPlatform = useCallback(async () => {
    if (!platformSelected) {
      setPlatformMsg("先选一张图纸");
      return;
    }
    setPlatformBusy(true);
    setPlatformMsg(null);
    try {
      const [raw, bindingDoc] = await Promise.all([
        loadHmiProject(busAuth, platformSelected),
        loadHmiProjectBindingDocument(busAuth, platformSelected),
      ]);
      const parsed = parseProjectDetailed(raw);
      store.setProject(parsed.project, { resetHistory: true });
      setPlatformAssetId(platformSelected);
      const summary = platformProjects.find((p) => p.id === platformSelected);
      setPlatformName(summary?.name ?? "");
      if (summary?.binding) setBinding(summary.binding);
      else resetBinding();
      setBindingDocument(bindingDoc, { recordHistory: false });
      setPlatformMsg(
        parsed.repairs.length > 0
          ? `已打开「${summary?.name ?? ""}」，并修复了 ${parsed.repairs.length} 处旧格式`
          : `已打开「${summary?.name ?? ""}」`,
      );
    } catch (error) {
      setPlatformMsg(`打开失败：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setPlatformBusy(false);
    }
  }, [busAuth, platformSelected, platformProjects, store]);

  const handleDeleteFromPlatform = useCallback(async () => {
    if (!platformSelected) return;
    const summary = platformProjects.find((p) => p.id === platformSelected);
    const ok = await ngxConfirm({
      title: "删除图纸",
      message: `确认删除图纸「${summary?.name ?? platformSelected}」？此操作不可撤销。`,
      confirmText: "删除",
      danger: true,
    });
    if (!ok) return;
    setPlatformBusy(true);
    try {
      await deleteHmiProject(busAuth, platformSelected);
      if (platformAssetId === platformSelected) setPlatformAssetId(null);
      setPlatformSelected("");
      setPlatformMsg("已删除");
      await refreshPlatformProjects();
    } catch (error) {
      setPlatformMsg(`删除失败：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setPlatformBusy(false);
    }
  }, [busAuth, platformSelected, platformProjects, platformAssetId, refreshPlatformProjects]);

  /** `zn()` — open one, in the same format. */
  const handleOpenProject = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.currentTarget.files?.[0];
      event.currentTarget.value = "";
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const text = String(reader.result);
          /*
           * 批54：这里以前是「`parseProjectJson` 能返回什么就用什么」＋一个**空
           * catch** —— 坏 JSON、顶层不是对象、陌生形状、甚至 `devices` 里混进
           * `null`，全都一声不响（有时工程被清空，有时一动不动，用户看不出区别）。
           *
           * 现在分两步走：
           *   ① 先过共用层的四道校验（与 AI 工具 `load_project_json` 同一份实现
           *      ⇒ ⛔ 不会两处漂移）：任何一道不过 ⇒ **拒绝 ＋ 一条中文提示 ＋
           *      工程一个字都不动**（判据①②）。
           *   ② 过了才导入；若这次导入自己修过什么（元素跳过／id 重复／组合降级／
           *      非有限数），用**一条**中文汇总说清楚（判据④）。一条都没修 ⇒
           *      ⛔ 不写状态栏，保持原站 `zn()` 的行为（它在这个路径里从不写状态栏）。
           */
          const check = validateImportedProjectShape(text);
          if (!check.ok) {
            setStatusMessage(`导入失败：${check.error}`);
            return;
          }
          const project = check.project;
          const prevObjects = store.project.objects;
          const beforeState = useHmiBindingStore.getState();
          const diffRes = reconcileBindingsOnReimport({
            prevObjects,
            nextObjects: project.objects,
            existingAliases: beforeState.entityAliases,
            existingSymbols: beforeState.symbolBindings,
          });
          store.setProject(project, { resetHistory: true });
          if (diffRes.changed) {
            beforeState.setBindingDocument({
              schemaVersion: "tb-scada/1.0",
              entityAliases: diffRes.aliases,
              symbolBindings: diffRes.symbols,
            });
          }
          store.select(
            importedSelection(text).filter((id) => project.objects.some((o) => o.id === id)),
          );
          const repairNotice = importRepairNotice(check.repairs);
          const diffNote = formatReimportDiffNotice(diffRes);
          void runSilentAutoMatchAfterImport(project.objects, busAuth).then((autoRes) => {
            const autoTotal = autoRes.matchedDeviceCount + autoRes.matchedTextCount;
            if (repairNotice) {
              setStatusMessage(repairNotice);
            } else if (autoTotal > 0 || diffNote) {
              setStatusMessage(
                `已导入「${file.name.replace(/\.json$/i, "")}」（自动绑定 ${autoTotal} 项）${diffNote}`,
              );
            }
          });
        } catch (error) {
          // 批54：文件读不出来 / 写入过程抛错也不能静默（原为空 catch ⇒ 用户
          // 完全看不出「点了没反应」是因为文件坏了）。工程保持不动。
          setStatusMessage(
            `导入失败：${error instanceof Error ? error.message : String(error)}（工程未被改动）`,
          );
        }
      };
      reader.readAsText(file);
    },
    [busAuth, store, setStatusMessage],
  );

  return (
    <div className={`project-library ${PAD}`} hidden={hidden}>
      <section className={SECTION}>
        <p className={EYEBROW}>画布设置</p>

        <div className={FIELD}>
          <span>画布尺寸</span>
          <NgxSelect
            size="sm"
            searchable={false}
            value={choice}
            options={[
              ...CANVAS_PRESETS.map((preset) => ({
                value: `${preset.width}x${preset.height}`,
                label: `${preset.label} · ${preset.width}×${preset.height}`,
              })),
              { value: "custom", label: "自定义" },
            ]}
            onChange={(val) => {
              setCustomPicked(val === "custom");
              const preset = CANVAS_PRESETS.find((p) => `${p.width}x${p.height}` === val);
              if (preset) applySize(preset);
            }}
          />
        </div>

        {/* Keyed by the size, exactly like the live caller, so a preset pick or a
            confirm re-seeds the 宽度/高度 drafts without an effect. */}
        <SizeFields
          key={`${width}x${height}`}
          width={width}
          height={height}
          onConfirm={handleCustomSize}
        />

        <button
          type="button"
          className={BUTTON}
          onClick={() => backgroundInput.current?.click()}
        >
          <FileImage size={16} />
          上传画布背景
        </button>
      </section>

      <section className={SECTION}>
        <p className={EYEBROW}>工程文件</p>
        <button type="button" className={BUTTON} onClick={handleArrange}>
          <WandSparkles size={16} />
          自动排布设备
        </button>
        <button type="button" className={BUTTON} onClick={handleAddText}>
          <Type size={16} />
          添加旧版文本
        </button>
        <button type="button" className={BUTTON} onClick={handleSaveProject}>
          <Save size={16} />
          保存工程 JSON
        </button>
        <button
          type="button"
          className={BUTTON}
          onClick={() => projectInput.current?.click()}
        >
          <FolderOpen size={16} />
          打开工程 JSON
        </button>
        <p className={HINT}>
          兼容原工艺工程及 UI 编辑器的 JSON。草稿保存在当前浏览器，导出工程可在其他设备继续编辑。
        </p>
      </section>

      {/*
        平台图纸：每张图纸对应一条项目资产。
        与上面的本地文件导出并存 —— 本地那条给「拷走/发人」，这条给「换电脑继续编」。
      */}
      <section className={SECTION}>
        <p className={EYEBROW}>平台图纸</p>

        <button
          type="button"
          className={BUTTON}
          onClick={() => void refreshPlatformProjects()}
          disabled={platformBusy}
        >
          <CloudDownload size={16} />
          {platformBusy ? "读取中…" : "刷新平台图纸列表"}
        </button>

        <select
          className="mt-2 w-full rounded border border-[#2a394d] bg-[#141d2b] px-2 py-1.5 text-xs text-[#e0e9f4] disabled:opacity-50"
          value={platformSelected}
          onChange={(event) => setPlatformSelected(event.target.value)}
          disabled={platformBusy}
          aria-label="选择平台图纸"
        >
          <option value="">
            {platformProjects.length === 0 ? "暂无图纸" : "选择图纸"}
          </option>
          {platformProjects.map((item) => {
            /* 后缀只拼**非空**的那一级，否则会出现「名字 · 」这种空尾巴 */
            const where = item.binding?.groupName || item.binding?.siteName || "";
            return (
              <option key={item.id} value={item.id}>
                {where ? `${item.name} · ${where}` : item.name}
              </option>
            );
          })}
        </select>

        <div className="mt-2 flex gap-1.5">
          <button
            type="button"
            className={`${BUTTON} flex-1`}
            onClick={() => void handleOpenFromPlatform()}
            disabled={platformBusy || !platformSelected}
          >
            打开
          </button>
          <button
            type="button"
            className={`${BUTTON} flex-1`}
            onClick={() => void handleDeleteFromPlatform()}
            disabled={platformBusy || !platformSelected}
          >
            删除
          </button>
        </div>

        <input
          type="text"
          className="mt-2 w-full rounded border border-[#2a394d] bg-[#141d2b] px-2 py-1.5 text-xs text-[#e0e9f4] disabled:opacity-50"
          value={platformName}
          onChange={(event) => setPlatformName(event.target.value)}
          placeholder="图纸名"
          aria-label="图纸名"
          disabled={platformBusy}
        />

        <button
          type="button"
          className={`${BUTTON} mt-1.5`}
          onClick={() => void handleSaveToPlatform()}
          disabled={platformBusy}
        >
          <CloudUpload size={16} />
          {platformAssetId ? "覆盖保存到平台" : "保存到平台"}
        </button>

        {platformMsg ? <p className={HINT}>{platformMsg}</p> : null}
        <p className={HINT}>
          保存到平台后，换电脑或换浏览器都能从下拉列表里打开。平台存储不需要额外后端接口 ——
          每张图是平台里的一个「工艺图」资产。
        </p>
      </section>

      {/* Both inputs are mounted under `main.studio`, like the live page's four
          hidden inputs (P2-10) — the panel itself is re-created per module. */}
      {host ? (
        <>
          {createPortal(
            <input
              ref={backgroundInput}
              type="file"
              accept="image/*"
              hidden
              onChange={handleBackground}
            />,
            host,
          )}
          {createPortal(
            <input
              ref={projectInput}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={handleOpenProject}
            />,
            host,
          )}
        </>
      ) : null}
    </div>
  );
}
