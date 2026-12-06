"use client";

import {
  importRepairNotice,
  serializeProjectToJson,
  validateImportedProjectShape,
} from "@idt/hmi-core/project-json";
import { sguePreviewHeading, useSguePreviewFlag } from "@idt/hmi-core/preview";
import { EgCloudUpload as UploadCloud, EgFolderOpen as FolderOpen } from "@/icons/energy-glyph";
import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { useParams } from "react-router-dom";

import { readLastCustomerId, usableCustomerId } from "@/auth/customer-scope";
import { EnergyGlyph } from "@/components/EnergyGlyph";
import type { AuthHeadersConfig } from "@/core/vfsClient";
import { useStudioBusStore } from "@/stores/useStudioBusStore";

import { saveHmiProject } from "../api/projects";
import { useHmiBindingStore } from "../stores/binding.store";
import { CanvasScene } from "./CanvasScene";
import { applyImportedProject } from "./ExportMenu";
import { runSilentAutoMatchAfterImport } from "./lightweightBindingHelper";
import { useStudio } from "./StudioContext";

export interface CanvasShellProps {
  runtimeOnly?: boolean;
  designEnabled?: boolean;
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
        <input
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

export function CanvasShell({ runtimeOnly = false, designEnabled = false }: CanvasShellProps) {
  const { store, zoom } = useStudio();
  const preview = useSguePreviewFlag();
  const isEmpty = store.project.objects.length === 0;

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
      : "点选画布元素即可在右侧绑定样式、数据与动作";

  return (
    <div className="canvas-shell relative flex min-w-0 flex-1 flex-col overflow-hidden bg-sgue-canvas">
      <div className="canvas-heading flex h-[39px] shrink-0 items-center justify-between gap-2 border-b border-sgue-line-6 bg-sgue-canvas-head px-[15px] text-xs">
        <span className="flex items-center gap-2 text-sgue-fg">
          <span className="canvas-dot block h-1.5 w-1.5 rounded-full bg-sgue-canvas-dot" />
          {designEnabled ? "自由设计" : "组态画面"}
        </span>
        <small className="truncate text-[11.5px] leading-[normal] text-sgue-caption">
          {headingSub}
        </small>
      </div>
      <div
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
  );
}
