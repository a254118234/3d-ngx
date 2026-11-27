import { useCallback, useEffect, useRef, useState } from "react";
import { validateDeclarativeDashboard, type DataMode } from "../core/schema";
import {
  studioApi,
  type AssetTreeNode,
  type DashboardRuntimeContext,
  type DashboardSummary,
  type DualTrackBuildResult,
  type RevisionItem,
  type SandboxWidgetOverride,
} from "../core/vfsClient";
import { DualDataBus } from "../engines/dualDataBus";
import { useStudioBusStore } from "../stores/useStudioBusStore";
import { PlayCanvasViewport } from "../widgets/PlayCanvasViewport";
import { SandboxedWidgetFrame } from "../widgets/SandboxedWidgetFrame";
import { WidgetRenderer } from "../widgets/WidgetRegistry";

export function ClosedLoopStudioPage() {
  const {
    auth,
    setRole,
    dashboardId,
    config,
    setDashboard,
    dataMode,
    setDataMode,
    telemetry,
    mergeTelemetry,
    replaceTelemetry,
    wsConnected,
    setWsConnected,
    focusEntityFrom2D,
    switchScene,
  } = useStudioBusStore();

  const [dashboards, setDashboards] = useState<DashboardSummary[]>([]);
  const [runtimeCtx, setRuntimeCtx] = useState<DashboardRuntimeContext | null>(null);
  const [assetTree, setAssetTree] = useState<AssetTreeNode[]>([]);
  const [codeOverrides, setCodeOverrides] = useState<SandboxWidgetOverride[]>([]);
  const [revisions, setRevisions] = useState<RevisionItem[]>([]);
  const [aiTrack, setAiTrack] = useState<"auto" | "l1_patch" | "l2_widget">("auto");
  const [aiPrompt, setAiPrompt] = useState("写一个峰谷电价与实时电费折算微件，自动读取场站电价属性与语义角色功率");
  const [buildProposal, setBuildProposal] = useState<DualTrackBuildResult | null>(null);
  const [statusMsg, setStatusMsg] = useState<string>("");

  const busRef = useRef<DualDataBus | null>(null);

  const loadAll = useCallback(
    async (targetId: string) => {
      const [list, detail, ctx, tree, overrides] = await Promise.all([
        studioApi.listDashboards(auth),
        studioApi.getDashboard(targetId, auth),
        studioApi.getRuntimeContext(targetId, auth),
        studioApi.getAssetTree(auth),
        studioApi.listCodeOverrides(targetId, auth),
      ]);
      setDashboards(list);
      setDashboard(detail.id, detail.configuration);
      setRuntimeCtx(ctx);
      setAssetTree(tree);
      setCodeOverrides(overrides);
      setBuildProposal(null);
      if (auth.role === "TENANT_ADMIN") {
        const revs = await studioApi.listRevisions(targetId, auth);
        setRevisions(revs);
      }
    },
    [auth, setDashboard],
  );

  useEffect(() => {
    void loadAll(dashboardId).catch((err) => setStatusMsg(String(err)));
  }, [auth, dashboardId, loadAll]);

  useEffect(() => {
    if (!config) return;
    if (!busRef.current) busRef.current = new DualDataBus();
    void busRef.current.start(dataMode, config.meta.id, config.dataSources.realBindings, auth, {
      onTelemetryUpdate: mergeTelemetry,
      onReplaceAll: replaceTelemetry,
      onWsStatus: setWsConnected,
    });
    return () => {
      busRef.current?.stop();
    };
  }, [config, dataMode, auth, mergeTelemetry, replaceTelemetry, setWsConnected]);

  const activeConfig =
    buildProposal?.track === "l1_patch" && buildProposal.valid && buildProposal.preview_config
      ? buildProposal.preview_config
      : config;

  const handleToggleDataMode = async (nextMode: DataMode) => {
    setDataMode(nextMode);
    if (config && !config.meta.readonly) {
      await studioApi.switchDataMode(config.meta.id, nextMode, auth);
      setStatusMsg(`已切换数据源为 ${nextMode.toUpperCase()} 模式`);
    }
  };

  const handleCloneTemplate = async () => {
    if (!config) return;
    const res = await studioApi.cloneDashboard(
      config.meta.id,
      `${config.meta.name}-实例-${Date.now().toString().slice(-4)}`,
      auth.customerId ?? "customer-001",
      auth,
    );
    setStatusMsg(`已从模板派生实例并自动绑定客户拓扑：${res.title}`);
    await loadAll(res.id);
  };

  const handlePromoteTemplate = async () => {
    if (!config || config.meta.readonly) return;
    const res = await studioApi.promoteToTemplate(
      config.meta.id,
      `${config.meta.name}（脱敏可复用模板）`,
      "剥离具体客户与设备 ID 后的标准模板",
      auth,
    );
    setStatusMsg(`已沉淀为基线模板：${res.title} (${res.template_id})`);
    await loadAll(config.meta.id);
  };

  const handleDualBuild = async () => {
    if (!config || !aiPrompt.trim()) return;
    const res = await studioApi.dualTrackBuild(config.meta.id, aiPrompt, aiTrack, auth);
    setBuildProposal(res);
    setStatusMsg(res.valid ? `[${res.track}] 已在画布实时热预览` : `拦截：${res.errors.join("; ")}`);
  };

  const handleConfirmBuild = async () => {
    if (!config || !buildProposal || !buildProposal.valid) return;
    if (buildProposal.track === "l1_patch" && buildProposal.patch) {
      const check = buildProposal.preview_config
        ? validateDeclarativeDashboard(buildProposal.preview_config)
        : { valid: false, errors: ["缺少预览配置"] };
      if (!check.valid) {
        setStatusMsg(`Schema 拦截：${check.errors.join("; ")}`);
        return;
      }
      const applied = await studioApi.applyPatch(
        config.meta.id,
        buildProposal.patch,
        buildProposal.summary,
        config.meta.revision,
        auth,
      );
      setStatusMsg(`已应用 L1 声明式编排 (v${applied.revision})`);
    } else if (buildProposal.track === "l2_widget" && buildProposal.source_code) {
      const applied = await studioApi.applyCodeOverride(
        config.meta.id,
        {
          slot: buildProposal.slot || "left",
          file_path: buildProposal.file_path || "overrides/CustomSemanticWidget.js",
          title: buildProposal.title || "AI 语义微件",
          source_code: buildProposal.source_code,
          summary: buildProposal.summary,
          manifest: buildProposal.manifest,
        },
        auth,
      );
      setStatusMsg(`已发布 L2 沙箱微件「${applied.title}」(v${applied.revision})`);
    }
    await loadAll(config.meta.id);
  };

  const handleSandboxAction = useCallback(
    (act: { action: string; role?: string | null; index?: number; deviceId?: string | null; sceneId?: string | null }) => {
      if (act.action === "switch_scene" && act.sceneId) {
        switchScene(act.sceneId);
      } else if (act.role) {
        const target = runtimeCtx?.roles?.[act.role]?.[act.index ?? 0];
        if (target) focusEntityFrom2D(target.id);
      } else if (act.deviceId) {
        focusEntityFrom2D(act.deviceId);
      }
    },
    [focusEntityFrom2D, runtimeCtx, switchScene],
  );

  const leftWidgets = (activeConfig?.widgets ?? []).filter((w) => (w.slot ?? (w.layout.x >= 12 ? "right" : "left")) === "left");
  const rightWidgets = (activeConfig?.widgets ?? []).filter((w) => (w.slot ?? (w.layout.x >= 12 ? "right" : "left")) === "right");

  const effectiveL2Overrides = (() => {
    const base = [...codeOverrides];
    if (buildProposal?.track === "l2_widget" && buildProposal.valid && buildProposal.source_code) {
      const previewItem: SandboxWidgetOverride = {
        id: "preview-l2",
        dashboard_id: dashboardId,
        slot: buildProposal.slot || "left",
        file_path: buildProposal.file_path || "overrides/Preview.js",
        title: `${buildProposal.title || "预览微件"}（热预览）`,
        manifest: (buildProposal.manifest as SandboxWidgetOverride["manifest"]) ?? {},
        source_code: buildProposal.source_code,
        revision: 0,
      };
      const idx = base.findIndex((x) => x.file_path === previewItem.file_path);
      if (idx >= 0) base[idx] = previewItem;
      else base.unshift(previewItem);
    }
    return base;
  })();

  return (
    <div style={{ height: "100vh", background: "#020617", color: "#f8fafc", display: "flex", flexDirection: "column", overflow: "hidden" }}>
      <header style={{ padding: "10px 16px", background: "#0f172a", borderBottom: "1px solid #1e293b", display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <strong style={{ color: "#38bdf8", fontSize: 15 }}>3d-ngx 无硬编码数字孪生工坊</strong>
        <select
          value={config?.meta.id ?? dashboardId}
          onChange={(e) => void loadAll(e.target.value)}
          style={{ background: "#1e293b", color: "#f8fafc", border: "1px solid #334155", borderRadius: 6, padding: "4px 8px" }}
        >
          {dashboards.map((d) => (
            <option key={d.id} value={d.id}>
              {d.readonly ? "[模板] " : ""}{d.title}
            </option>
          ))}
        </select>
        <span style={{ fontSize: 12, color: "#7dd3fc" }}>
          {runtimeCtx?.scope?.siteName ? `${runtimeCtx.scope.siteName} · ${runtimeCtx.scope.regionLabel ?? "全区"}` : "模板契约视图"}
        </span>
        {auth.role === "TENANT_ADMIN" && config?.meta.readonly && (
          <button onClick={() => void handleCloneTemplate()} style={{ background: "#16a34a", color: "#fff", border: "none", borderRadius: 6, padding: "5px 10px" }}>
            + 派生客户实例
          </button>
        )}
        {auth.role === "TENANT_ADMIN" && config && !config.meta.readonly && (
          <button onClick={() => void handlePromoteTemplate()} style={{ background: "#0284c7", color: "#fff", border: "none", borderRadius: 6, padding: "5px 10px" }}>
            📦 脱敏升格为模板
          </button>
        )}
        <button
          onClick={() => void handleToggleDataMode(dataMode === "real" ? "demo" : "real")}
          style={{ background: "#1e293b", color: "#cbd5e1", border: "1px solid #334155", borderRadius: 6, padding: "5px 10px" }}
        >
          数据源：{dataMode === "real" ? (wsConnected ? "实时 ●" : "连接中") : "快照演示"}
        </button>
        <select
          value={auth.role === "TENANT_ADMIN" ? "tenant" : auth.customerId ?? "customer-001"}
          onChange={(e) => {
            const v = e.target.value;
            if (v === "tenant") setRole("TENANT_ADMIN", null);
            else setRole("CUSTOMER_USER", v);
          }}
          style={{ marginLeft: "auto", background: "#1e293b", color: "#f8fafc", border: "1px solid #334155", borderRadius: 6, padding: "4px 8px" }}
        >
          <option value="tenant">租户设计态 (TENANT_ADMIN)</option>
          <option value="customer-001">客户 1 运行态 (智慧医院)</option>
          <option value="customer-002">客户 2 运行态 (科技园)</option>
        </select>
      </header>

      {statusMsg && (
        <div style={{ padding: "5px 16px", fontSize: 12, background: "rgba(14,165,233,0.14)", color: "#7dd3fc" }}>
          {statusMsg}
        </div>
      )}

      <div style={{ flex: 1, display: "grid", gridTemplateColumns: auth.role === "TENANT_ADMIN" ? "280px 1fr 280px 330px" : "290px 1fr 290px", gap: 10, padding: 10, minHeight: 0 }}>
        {/* Left Declarative + L2 Sandboxed Column */}
        <div style={{ display: "flex", flexDirection: "column", gap: 10, overflowY: "auto" }}>
          {activeConfig && leftWidgets.map((w) => (
            <WidgetRenderer key={w.id} widget={w} config={activeConfig} assetTree={assetTree} runtimeCtx={runtimeCtx} />
          ))}
          {effectiveL2Overrides.filter((o) => o.slot === "left").map((o) => (
            <SandboxedWidgetFrame
              key={o.file_path}
              frameKey={`${dashboardId}::left::${o.file_path}`}
              title={o.title}
              badge={o.revision === 0 ? "热预览" : `L2·v${o.revision}`}
              sourceCode={o.source_code}
              runtimeCtx={runtimeCtx}
              telemetry={telemetry}
              onAction={handleSandboxAction}
            />
          ))}
        </div>

        {/* Center PlayCanvas 3D Viewport */}
        <div style={{ minHeight: 0 }}>
          {activeConfig && <PlayCanvasViewport scene3d={activeConfig.scene3d} />}
        </div>

        {/* Right Declarative + L2 Sandboxed Column */}
        <div style={{ display: "flex", flexDirection: "column", gap: 10, overflowY: "auto" }}>
          {activeConfig && rightWidgets.map((w) => (
            <WidgetRenderer key={w.id} widget={w} config={activeConfig} assetTree={assetTree} runtimeCtx={runtimeCtx} />
          ))}
          {effectiveL2Overrides.filter((o) => o.slot === "right").map((o) => (
            <SandboxedWidgetFrame
              key={o.file_path}
              frameKey={`${dashboardId}::right::${o.file_path}`}
              title={o.title}
              badge={o.revision === 0 ? "热预览" : `L2·v${o.revision}`}
              sourceCode={o.source_code}
              runtimeCtx={runtimeCtx}
              telemetry={telemetry}
              onAction={handleSandboxAction}
            />
          ))}
        </div>

        {/* Tenant-Only Dual-Track AI Builder Panel */}
        {auth.role === "TENANT_ADMIN" && (
          <div style={{ background: "#0f172a", border: "1px solid #4c1d95", borderRadius: 10, padding: 12, display: "flex", flexDirection: "column", gap: 8, overflowY: "auto" }}>
            <strong style={{ color: "#c084fc", fontSize: 13 }}>✨ AI 双轨构建（L1 Patch + L2 沙箱）</strong>
            <select
              value={aiTrack}
              onChange={(e) => setAiTrack(e.target.value as "auto" | "l1_patch" | "l2_widget")}
              style={{ background: "#1e293b", color: "#f8fafc", border: "1px solid #334155", borderRadius: 6, padding: 6, fontSize: 12 }}
            >
              <option value="auto">智能路由（L1 编排 / L2 微件）</option>
              <option value="l1_patch">强制 L1：声明式 JSON Patch</option>
              <option value="l2_widget">强制 L2：隔离沙箱语义微件</option>
            </select>
            <textarea
              rows={3}
              value={aiPrompt}
              onChange={(e) => setAiPrompt(e.target.value)}
              style={{ background: "#020617", color: "#f8fafc", border: "1px solid #334155", borderRadius: 6, padding: 8, fontSize: 12 }}
            />
            <button onClick={() => void handleDualBuild()} style={{ background: "#7c3aed", color: "#fff", border: "none", borderRadius: 6, padding: 8, fontWeight: 600 }}>
              生成并热预览
            </button>
            {buildProposal && (
              <div style={{ border: "1px solid #6d28d9", borderRadius: 8, padding: 8, background: "#020617", fontSize: 12 }}>
                <div style={{ color: "#c084fc", fontWeight: 700, marginBottom: 4 }}>[{buildProposal.track}] {buildProposal.summary}</div>
                <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                  <button
                    disabled={!buildProposal.valid}
                    onClick={() => void handleConfirmBuild()}
                    style={{ flex: 1, background: "#16a34a", color: "#fff", border: "none", borderRadius: 6, padding: 6 }}
                  >
                    确认提交
                  </button>
                  <button onClick={() => setBuildProposal(null)} style={{ background: "#334155", color: "#fff", border: "none", borderRadius: 6, padding: "6px 10px" }}>
                    取消
                  </button>
                </div>
              </div>
            )}
            <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 6 }}>L1 版本栈（{revisions.length}）</div>
            {revisions.slice(0, 4).map((r) => (
              <div key={r.id} style={{ fontSize: 11, padding: 6, background: "#020617", borderRadius: 6, border: "1px solid #1e293b" }}>
                v{r.revision}: {r.summary}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
