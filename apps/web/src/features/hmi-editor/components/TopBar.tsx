"use client";

import { useState } from "react";
import { Link, useInRouterContext, useParams } from "react-router-dom";
import { serializeProjectToJson } from "@idt/hmi-core/project-json";

import { customerScopePath } from "@/auth/access";
import { readLastCustomerId, usableCustomerId } from "@/auth/customer-scope";
import { EnergyGlyph } from "@/components/EnergyGlyph";
import { withBasePath } from "@/constants/routes";
import type { AuthHeadersConfig } from "@/core/vfsClient";
import { useStudioBusStore } from "@/stores/useStudioBusStore";

import { saveHmiProject } from "../api/projects";
import { useHmiBindingStore } from "../stores/binding.store";
import { applyImportedProject, SgueTopActions } from "./ExportMenu";
import { useStudio } from "./StudioContext";
import { openAiPanel } from "./ai/AiPanel";

const TOP_ACTION =
  "flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-sgue border border-sgue-line-3 bg-[#182333] px-3 text-[12.5px] text-sgue-fg-btn transition-[background,border-color] duration-[120ms] hover:bg-sgue-hover hover:border-sgue-hover-line no-underline";

const TOP_PRIMARY_SAVE =
  "flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-sgue border border-sky-400/50 bg-sky-500/20 px-3.5 text-[12.5px] font-semibold text-sky-100 transition-[background,border-color] duration-[120ms] hover:bg-sky-500/30 hover:border-sky-300/70 disabled:opacity-50";

export function TopBar({
  draftStatus,
  designEnabled,
  onOpenAliasModal,
}: {
  draftStatus: string;
  designEnabled: boolean;
  onOpenAliasModal: () => void;
}) {
  const { store, exportExpanded, setExportExpanded, setStatusMessage } = useStudio();
  const inRouter = useInRouterContext();
  const { hmiId } = useParams<{ hmiId?: string }>();
  const busAuth = useStudioBusStore((s) => s.auth as AuthHeadersConfig);
  const binding = useHmiBindingStore((s) => s.binding);
  const screenMeta = useHmiBindingStore((s) => s.screenMeta);
  const setScreenMeta = useHmiBindingStore((s) => s.setScreenMeta);
  const aliasCount = useHmiBindingStore((s) => Object.keys(s.entityAliases).length);
  const boundCount = useHmiBindingStore((s) => Object.keys(s.symbolBindings).length);
  const wsStatus = useHmiBindingStore((s) => s.wsStatus);

  const [savingPlatform, setSavingPlatform] = useState(false);

  const selected = store.project.objects.filter((o) => store.selection.includes(o.id));
  const targetCustomerId =
    usableCustomerId(screenMeta.customerId) ?? usableCustomerId(readLastCustomerId());
  const backPath = customerScopePath(targetCustomerId);

  const handleSaveBindingAndScreen = async () => {
    setSavingPlatform(true);
    try {
      const effectiveId = hmiId || screenMeta.id || null;
      const effectiveTitle = screenMeta.title?.trim() || binding.siteName || "二维工艺组态大屏";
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
        `已保存 2D 大屏与 Guard 绑定（${aliasCount} 个实体别名 · ${boundCount} 个动态元素）`,
      );
    } catch (err) {
      setStatusMessage(
        `保存绑定失败：${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      setSavingPlatform(false);
    }
  };

  return (
    <header className="topbar flex h-[62px] shrink-0 items-center justify-between gap-3.5 border-b border-sgue-line bg-sgue-bar px-[18px] text-sgue-fg max-[1180px]:h-auto max-[1180px]:flex-wrap max-[1180px]:gap-2.5 max-[1180px]:px-3 max-[1180px]:py-3">
      <div className="brand flex h-[38.19px] shrink-0 items-center gap-2.5">
        <div className="studio-mark grid h-[34px] w-[34px] shrink-0 place-items-center rounded-[9px] bg-sgue-brand">
          <EnergyGlyph name="scada" size={21} className="text-white" />
        </div>
        <div>
          <strong className="block text-[15px] font-semibold leading-[18px] text-sgue-fg">
            二维工艺组态与数据绑定
          </strong>
          <span className="mt-[3px] flex items-center gap-1.5 text-[11px] text-sgue-muted">
            <span>HMI / SCADA · Guard-Server</span>
            <span
              className={`inline-block h-1.5 w-1.5 rounded-full ${
                wsStatus === "open"
                  ? "bg-emerald-400"
                  : wsStatus === "connecting"
                    ? "bg-amber-400"
                    : "bg-slate-500"
              }`}
              title={`实时遥测通道：${wsStatus}`}
            />
          </span>
        </div>
      </div>

      <div className="project-breadcrumb flex h-[24px] min-w-0 flex-1 items-center gap-2 text-[13px] text-sgue-muted-2 max-[1180px]:hidden">
        {inRouter ? (
          <Link
            to={backPath}
            className="inline-flex items-center gap-1 rounded border border-slate-700/80 bg-slate-900/70 px-2 py-0.5 text-[12px] text-sky-300 no-underline hover:border-sky-400/50 hover:text-sky-200"
            title="返回客户可视化大屏列表"
          >
            <EnergyGlyph name="dashboard" size={13} />
            客户可视化大屏
          </Link>
        ) : (
          <a
            href={withBasePath(backPath)}
            className="inline-flex items-center gap-1 rounded border border-slate-700/80 bg-slate-900/70 px-2 py-0.5 text-[12px] text-sky-300 no-underline hover:border-sky-400/50 hover:text-sky-200"
          >
            <EnergyGlyph name="dashboard" size={13} />
            客户可视化大屏
          </a>
        )}
        <span>/</span>
        <strong className="truncate font-medium text-sgue-fg">
          {screenMeta.title || "导入 JSON 组态画面"}
        </strong>
        <span
          className={`ml-1.5 shrink-0 rounded px-2 py-0.5 text-[10.5px] font-medium ${
            designEnabled
              ? "border border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
              : "border border-sky-500/40 bg-sky-500/15 text-sky-300"
          }`}
          title={
            designEnabled
              ? "系统管理员已开启 2D 画布自由设计权限"
              : "当前为 JSON 渲染与 Guard 绑定专注模式（可在系统设置开启画布可设计开关）"
          }
        >
          {designEnabled ? "画布可设计" : "JSON 绑定模式"}
        </span>
      </div>

      <button
        type="button"
        className={TOP_ACTION}
        onClick={onOpenAliasModal}
        title="配置 ThingsBoard 标准实体别名池（1 键从场站生成设备别名）"
      >
        <EnergyGlyph name="gateway" size={15} className="text-sky-400" />
        实体别名
        <span className="rounded-full bg-sky-500/20 px-1.5 py-0.2 text-[11px] font-semibold text-sky-300">
          {aliasCount}
        </span>
      </button>

      <button
        type="button"
        className={TOP_PRIMARY_SAVE}
        disabled={savingPlatform}
        onClick={() => void handleSaveBindingAndScreen()}
        title="保存当前导入的 JSON 画面与全部实体别名、遥测数据、RPC 动作绑定"
      >
        <EnergyGlyph name="cloud-sync" size={15} className="text-sky-300" />
        {savingPlatform ? "保存中…" : `保存绑定 (${boundCount})`}
      </button>

      {designEnabled ? (
        <button
          type="button"
          className={`${TOP_ACTION} ai-launcher`}
          onClick={() => openAiPanel()}
          aria-label="打开 AI 操作工作台"
        >
          <EnergyGlyph name="ai-agent" size={15} className="text-purple-400" />
          AI 助手
        </button>
      ) : null}

      <span className="draft-status block text-[11.5px] text-sgue-muted-3 max-[1360px]:hidden">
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
    </header>
  );
}
