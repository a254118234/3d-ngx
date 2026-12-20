"use client";

import { TbInput } from "@/components/TbFields";
import {
  importRepairNotice,
  serializeProjectToJson,
  validateImportedProjectShape,
} from "@idt/hmi-core/project-json";
import { sguePreviewHeading, useSguePreviewFlag } from "@idt/hmi-core/preview";
import { EgCloudUpload as UploadCloud, EgFolderOpen as FolderOpen } from "@/icons/energy-glyph";
import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { useParams } from "react-router-dom";

import { readLastCustomerId, usableCustomerId } from "@/auth/customer-scope";
import { EnergyGlyph } from "@/components/EnergyGlyph";
import type { AuthHeadersConfig } from "@/core/vfsClient";
import { useStudioBusStore } from "@/stores/useStudioBusStore";

import { saveHmiProject } from "../api/projects";
import { useHmiBindingStore } from "../stores/binding.store";
import { CanvasScene } from "./CanvasScene";
import { applyImportedProject } from "./ExportMenu";
import { HmiElementTreePanel } from "./HmiElementTreePanel";
import { runSilentAutoMatchAfterImport } from "./lightweightBindingHelper";
import { useStudio } from "./StudioContext";

export interface CanvasShellProps {
  runtimeOnly?: boolean;
  designEnabled?: boolean;
  onOpenSummaryModal?: () => void;
}

function EmptyCanvasLaunchpad({ runtimeOnly }: { runtimeOnly: boolean }) {
  const { store, setStatusMessage, setZoom } = useStudio();
  const { hmiId } = useParams<{ hmiId?: string }>();
  const busAuth = useStudioBusStore((s) => s.auth as AuthHeadersConfig);
  const binding = useHmiBindingStore((s) => s.binding);
  const screenMeta = useHmiBindingStore((s) => s.screenMeta);
  const setScreenMeta = useHmiBindingStore((s) => s.setScreenMeta);

  const fileRef = useRef<HTMLInputElement | null>(null);
  const [draggingOver, setDraggingOver] = useState(false);

  const importJsonText = async (fileName: string, text: string) => {
    const check = validateImportedProjectShape(text);
    if (!check.ok) {
      setStatusMessage(`导入失败：${check.error}`);
      return;
    }
    applyImportedProject(store, check.project, text);
    setZoom(100);
    const autoRes = await runSilentAutoMatchAfterImport(check.project.objects, busAuth);

    const effectiveId = hmiId || screenMeta.id || null;
    const targetCustomerId =
      usableCustomerId(screenMeta.customerId) ?? usableCustomerId(readLastCustomerId());
    const inferredTitle =
      screenMeta.title?.trim() ||
      fileName.replace(/\.json$/i, "") ||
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
      /* 本地缓存由 saveHmiProject 兜底 */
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
  };

  const handleFileChange = async (ev: ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      await importJsonText(file.name, text);
    } catch (err) {
      setStatusMessage(`读取失败：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleDrop = async (ev: DragEvent<HTMLDivElement>) => {
    ev.preventDefault();
    ev.stopPropagation();
    setDraggingOver(false);
    const file = ev.dataTransfer.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      await importJsonText(file.name, text);
    } catch (err) {
      setStatusMessage(`读取失败：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  if (runtimeOnly) {
    return (
      <div className="pointer-events-auto absolute inset-0 z-20 flex items-center justify-center p-6">
        <div className="max-w-[460px] rounded-2xl border border-slate-700/85 bg-[#0b1526]/95 p-6 text-center shadow-[0_20px_50px_rgba(2,6,23,0.75)] backdrop-blur-md">
          <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-xl border border-sky-400/35 bg-sky-500/15 text-sky-300">
            <EnergyGlyph name="scada" size={30} />
          </div>
          <div className="text-[16px] font-bold text-slate-100">暂未导入组态画面</div>
          <p className="mt-2 text-[13px] leading-relaxed text-slate-400">
            请点击右上角「设计」，导入组态工程文件完成画面渲染与数据绑定。
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center p-6">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDraggingOver(true);
        }}
        onDragLeave={() => setDraggingOver(false)}
        onDrop={(e) => void handleDrop(e)}
        className={`pointer-events-auto w-full max-w-[480px] rounded-2xl border p-7 text-center shadow-[0_24px_60px_rgba(2,6,23,0.82)] backdrop-blur-xl transition-all ${
          draggingOver
            ? "border-emerald-400 bg-[#0d2238]/98 ring-4 ring-emerald-400/20"
            : "border-sky-400/35 bg-[#0b1628]/95"
        }`}
      >
        <TbInput
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(e) => void handleFileChange(e)}
        />
        <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl border border-sky-400/40 bg-gradient-to-br from-sky-500/25 to-emerald-500/15 text-sky-300 shadow-[0_0_24px_rgba(56,189,248,0.2)]">
          <UploadCloud size={32} />
        </div>

        <div className="text-[17px] font-bold text-slate-100">导入组态画面</div>
        <p className="mx-auto mt-2 max-w-[380px] text-[13px] leading-relaxed text-slate-400">
          将组态工程文件拖入此处或点击下方按钮，画布将立即渲染全部设备与管线，并在右侧配置<strong>样式、数据、动作</strong>。
        </p>

        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="mt-5 inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-sky-400/60 bg-gradient-to-b from-sky-500/30 to-blue-600/25 px-5 text-[14px] font-semibold text-sky-100 shadow-[0_4px_16px_rgba(14,165,233,0.25)] transition hover:border-sky-300 hover:from-sky-500/42 hover:to-blue-600/35"
        >
          <FolderOpen size={20} className="text-sky-300" />
          选择文件
        </button>
      </div>
    </div>
  );
}

export function CanvasShell({
  runtimeOnly = false,
  designEnabled = false,
  onOpenSummaryModal,
}: CanvasShellProps) {
  const { store, zoom, setZoom, setInspectorOpen } = useStudio();
  const preview = useSguePreviewFlag();
  const focusPulse = useHmiBindingStore((s) => s.focusPulse);
  const triggerFocusPulse = useHmiBindingStore((s) => s.triggerFocusPulse);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const zoomRef = useRef<number>(zoom);
  zoomRef.current = zoom;
  const [treeOpen, setTreeOpen] = useState<boolean>(true);
  const isEmpty = store.project.objects.length === 0;

  // 键盘配合鼠标滚轮（Ctrl/Cmd + 滚轮或触控板捏合）围绕光标锚点平滑缩放画布（50% ~ 250%）
  useEffect(() => {
    if (runtimeOnly) return;
    const vp = viewportRef.current;
    if (!vp) return;
    const onWheel = (ev: WheelEvent) => {
      if (!(ev.ctrlKey || ev.metaKey)) return;
      ev.preventDefault();
      const prevZoom = zoomRef.current;
      const step = ev.deltaY < 0 ? 15 : -15;
      const nextZoom = Math.max(50, Math.min(250, prevZoom + step));
      if (nextZoom === prevZoom) return;
      const rect = vp.getBoundingClientRect();
      const relX = ev.clientX - rect.left;
      const relY = ev.clientY - rect.top;
      const anchorRatioX = (vp.scrollLeft + relX) / Math.max(1, vp.scrollWidth);
      const anchorRatioY = (vp.scrollTop + relY) / Math.max(1, vp.scrollHeight);
      setZoom(nextZoom);
      window.requestAnimationFrame(() => {
        vp.scrollLeft = Math.max(0, anchorRatioX * vp.scrollWidth - relX);
        vp.scrollTop = Math.max(0, anchorRatioY * vp.scrollHeight - relY);
      });
    };
    vp.addEventListener("wheel", onWheel, { passive: false });
    return () => vp.removeEventListener("wheel", onWheel);
  }, [runtimeOnly, setZoom]);

  // 精准 DOM 锚点聚焦：读取实际渲染的 [data-object-id] 包围盒（彻底消除不同分辨率/留白比例导致的失焦偏移），
  // 若目标元素尺寸偏小且当前未放大，自动温和放大至 135% 后居中锁定
  useEffect(() => {
    if (!focusPulse || !viewportRef.current) return;
    const targetObj = store.project.objects.find((o) => o.id === focusPulse.objectId);
    if (!targetObj) return;
    const vp = viewportRef.current;

    const isTinyTarget =
      targetObj.kind !== "pipe" && Math.max(targetObj.width, targetObj.height) <= 160;
    const needZoomBoost = isTinyTarget && zoomRef.current < 135;
    if (needZoomBoost) {
      setZoom(135);
    }

    const scrollToExactAnchor = () => {
      const vpRect = vp.getBoundingClientRect();
      const escapedId =
        typeof CSS !== "undefined" && typeof CSS.escape === "function"
          ? CSS.escape(focusPulse.objectId)
          : focusPulse.objectId.replace(/"/g, '\\"');
      const domEl = vp.querySelector<SVGElement>(`[data-object-id="${escapedId}"]`);
      if (domEl && vpRect.width > 0 && vpRect.height > 0) {
        const elRect = domEl.getBoundingClientRect();
        if (elRect.width > 0 || elRect.height > 0) {
          const deltaX = elRect.left + elRect.width / 2 - (vpRect.left + vpRect.width / 2);
          const deltaY = elRect.top + elRect.height / 2 - (vpRect.top + vpRect.height / 2);
          const targetLeft = Math.max(0, vp.scrollLeft + deltaX);
          const targetTop = Math.max(0, vp.scrollTop + deltaY);
          if (typeof vp.scrollTo === "function") {
            vp.scrollTo({ left: targetLeft, top: targetTop, behavior: "smooth" });
          } else {
            vp.scrollLeft = targetLeft;
            vp.scrollTop = targetTop;
          }
          return;
        }
      }
      const cw = Math.max(1, store.project.canvas.width);
      const ch = Math.max(1, store.project.canvas.height);
      const zoomBox = vp.querySelector<HTMLElement>(".canvas-zoom");
      const boxW = zoomBox?.clientWidth || vp.scrollWidth;
      const boxH = zoomBox?.clientHeight || vp.scrollHeight;
      const cxRatio = (targetObj.x + Math.max(1, targetObj.width) / 2) / cw;
      const cyRatio = (targetObj.y + Math.max(1, targetObj.height) / 2) / ch;
      const targetLeft = Math.max(0, cxRatio * boxW - vp.clientWidth / 2);
      const targetTop = Math.max(0, cyRatio * boxH - vp.clientHeight / 2);
      if (typeof vp.scrollTo === "function") {
        vp.scrollTo({ left: targetLeft, top: targetTop, behavior: "smooth" });
      } else {
        vp.scrollLeft = targetLeft;
        vp.scrollTop = targetTop;
      }
    };

    const rafId = window.requestAnimationFrame(() => {
      if (needZoomBoost) {
        window.requestAnimationFrame(scrollToExactAnchor);
      } else {
        scrollToExactAnchor();
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [focusPulse, store.project.objects, store.project.canvas.width, store.project.canvas.height, setZoom]);

  if (runtimeOnly) {
    return (
      <div className="canvas-shell relative flex h-full w-full min-w-0 flex-1 flex-col overflow-hidden bg-[#060b14]">
        <div className="canvas-viewport sgue-scroll relative flex flex-1 items-center justify-center overflow-auto p-2">
          <div className="canvas-zoom h-full w-full">
            <CanvasScene runtimeOnly designEnabled={false} />
          </div>
          {isEmpty ? <EmptyCanvasLaunchpad runtimeOnly /> : null}
        </div>
      </div>
    );
  }

  const headingSub = preview
    ? "运行预览中，点击绑定元素可触发控制与跳转"
    : designEnabled
      ? sguePreviewHeading(false)
      : "Ctrl/⌘ + 滚轮缩放画布 · 点击左侧元素树精准聚焦锚点";

  const showLeftTree = !designEnabled && !preview && !isEmpty;

  return (
    <div className="canvas-shell relative flex min-w-0 flex-1 overflow-hidden bg-sgue-canvas">
      {showLeftTree ? (
        <HmiElementTreePanel
          open={treeOpen}
          onToggleOpen={setTreeOpen}
          onOpenSummaryModal={onOpenSummaryModal}
          onSelectAndLocate={(id) => {
            store.select([id]);
            store.setPrimary(id);
            setInspectorOpen(true);
            triggerFocusPulse(id);
          }}
        />
      ) : null}
      <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
        <div className="canvas-heading flex h-[39px] shrink-0 items-center justify-between gap-2 border-b border-sgue-line-6 bg-sgue-canvas-head px-[15px] text-xs">
          <span className="flex items-center gap-2 text-sgue-fg">
            <span className="canvas-dot block h-1.5 w-1.5 rounded-full bg-sgue-canvas-dot" />
            {designEnabled ? "自由设计" : "组态画面"}
          </span>
          <div className="flex min-w-0 items-center gap-2.5">
            <small className="truncate text-[11.5px] leading-[normal] text-sgue-caption">
              {headingSub}
            </small>
            {zoom !== 100 ? (
              <button
                type="button"
                onClick={() => setZoom(100)}
                title="点击复位为 100% 适应视口"
                className="shrink-0 cursor-pointer rounded-md border border-sky-400/40 bg-sky-500/15 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-sky-200 transition hover:bg-sky-500/25"
              >
                {zoom}% 复位
              </button>
            ) : null}
          </div>
        </div>
        <div
          ref={viewportRef}
          className={`canvas-viewport sgue-scroll relative flex-1 overflow-auto [background-image:radial-gradient(rgb(42,58,78)_0.8px,rgba(0,0,0,0)_0.8px)] [background-size:18px_18px] [background-repeat:repeat] ${
            preview ? "p-[12px]" : "p-[22px]"
          }`}
        >
          <div
            className="canvas-zoom transition-[width,height] duration-[120ms]"
            style={{ width: `${zoom}%`, height: `${zoom}%` }}
          >
            <CanvasScene runtimeOnly={false} designEnabled={designEnabled} />
          </div>
          {isEmpty && !preview && !designEnabled ? <EmptyCanvasLaunchpad runtimeOnly={false} /> : null}
        </div>
      </div>
    </div>
  );
}
