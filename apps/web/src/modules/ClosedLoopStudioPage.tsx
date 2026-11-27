import { useCallback, useEffect, useRef, useState } from "react";
import { validateDeclarativeDashboard } from "../core/schema";
import {
  studioApi,
  type AlarmRecord,
  type AssetTreeNode,
  type CodeRevisionItem,
  type DashboardRuntimeContext,
  type DashboardSummary,
  type DualTrackBuildResult,
  type LoginSession,
  type RevisionItem,
  type SandboxWidgetOverride,
  type WidgetLibraryItem,
} from "../core/vfsClient";
import { DualDataBus } from "../engines/dualDataBus";
import {
  SciFiSceneTransition,
  writePendingSciFiWarp,
  type SciFiWarpState,
} from "../features/scene-runtime/SciFiSceneTransition";
import { UnitManualDrawer } from "../features/scene-runtime/UnitManualDrawer";
import {
  fetchRemoteTransitionConfig,
  readCachedTransitionConfig,
} from "../services/transition/transition-registry";
import { useStudioBusStore } from "../stores/useStudioBusStore";
import { CapabilityControlDrawer } from "../widgets/CapabilityControlDrawer";
import { PlayCanvasViewport } from "../widgets/PlayCanvasViewport";
import { SandboxedWidgetFrame } from "../widgets/SandboxedWidgetFrame";
import { WidgetRenderer } from "../widgets/WidgetRegistry";
import { StudioLoginGate, TenantConsolePanel } from "./TenantConsolePanel";

const SESSION_STORAGE_KEY = "3dngx_studio_session_v2";

export function ClosedLoopStudioPage() {
  const {
    auth,
    setRole,
    dashboardId,
    config,
    setDashboard,
    dataMode,
    telemetry,
    mergeTelemetry,
    replaceTelemetry,
    wsConnected,
    setWsConnected,
    selectedEntityId,
    focusEntityFrom2D,
    switchScene,
  } = useStudioBusStore();

  const [session, setSession] = useState<LoginSession | null>(() => {
    try {
      const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as LoginSession) : null;
    } catch {
      return null;
    }
  });
  const [consoleOpen, setConsoleOpen] = useState<boolean>(() => session?.role === "TENANT_ADMIN");
  const [studioDrawerOpen, setStudioDrawerOpen] = useState<boolean>(false);
  const [drawerDeviceId, setDrawerDeviceId] = useState<string | null>(null);
  const [manualOpen, setManualOpen] = useState<boolean>(false);

  const [dashboards, setDashboards] = useState<DashboardSummary[]>([]);
  const [runtimeCtx, setRuntimeCtx] = useState<DashboardRuntimeContext | null>(null);
  const [assetTree, setAssetTree] = useState<AssetTreeNode[]>([]);
  const [alarms, setAlarms] = useState<AlarmRecord[]>([]);
  const [trendHistory, setTrendHistory] = useState<Array<{ load: number; hvac: number }>>([]);

  const [codeOverrides, setCodeOverrides] = useState<SandboxWidgetOverride[]>([]);
  const [codeRevisions, setCodeRevisions] = useState<CodeRevisionItem[]>([]);
  const [widgetLibrary, setWidgetLibrary] = useState<WidgetLibraryItem[]>([]);
  const [revisions, setRevisions] = useState<RevisionItem[]>([]);
  const [aiTrack, setAiTrack] = useState<"auto" | "l1_patch" | "l2_widget">("auto");
  const [aiPrompt, setAiPrompt] = useState("写一个峰谷电价与实时电费折算微件，自动读取场站电价属性与语义角色功率");
  const [buildProposal, setBuildProposal] = useState<DualTrackBuildResult | null>(null);
  const [statusMsg, setStatusMsg] = useState<string>("");
  const [studioWarp, setStudioWarp] = useState<SciFiWarpState | null>(null);

  const busRef = useRef<DualDataBus | null>(null);
  const handleWarpComplete = useCallback(() => setStudioWarp(null), []);

  useEffect(() => {
    void fetchRemoteTransitionConfig(
      session?.token ? { "X-Authorization": `Bearer ${session.token}` } : undefined,
    );
  }, [session?.token]);

  // Sync restored session token & role into studio bus store
  useEffect(() => {
    if (session && (auth.role !== session.role || auth.customerId !== session.customer_id || auth.token !== session.token)) {
      setRole(session.role, session.customer_id, session.token);
    }
  }, [session, auth.role, auth.customerId, auth.token, setRole]);

  // Open capability drawer automatically when 3D entity is clicked in PlayCanvas
  useEffect(() => {
    if (selectedEntityId && runtimeCtx?.devices[selectedEntityId]) {
      setDrawerDeviceId(selectedEntityId);
    }
  }, [selectedEntityId, runtimeCtx]);

  // Accumulate live trend points from semantic roles (prefer platform standardKeys)
  useEffect(() => {
    const meterId = runtimeCtx?.roles["inlet_meter"]?.[0]?.id;
    const chillerIds = runtimeCtx?.roles["heat_pump_units"]?.map((d) => d.id) ?? [];
    const meterRaw = meterId ? (telemetry[meterId]?.power_total?.value ?? telemetry[meterId]?.active_power_kw?.value) : undefined;
    const loadVal = typeof meterRaw === "number" ? meterRaw : 0;
    const hvacVal = chillerIds.reduce((acc, cid) => {
      const v = telemetry[cid]?.power_total?.value ?? telemetry[cid]?.system_power_kw?.value;
      return acc + (typeof v === "number" ? v : 0);
    }, 0);
    if (loadVal > 0 || hvacVal > 0) {
      setTrendHistory((prev) => [...prev.slice(-23), { load: loadVal, hvac: hvacVal }]);
    }
  }, [telemetry, runtimeCtx]);

  const refreshAlarms = useCallback(async () => {
    try {
      const list = await studioApi.listAlarms(auth, 12);
      setAlarms(list);
    } catch {
      // Ignore transient alarm poll errors
    }
  }, [auth]);

  const loadAll = useCallback(
    async (targetId: string) => {
      const list = await studioApi.listDashboards(auth);
      const visible = auth.role === "TENANT_ADMIN" ? list : list.filter((d) => d.kind === "instance" && d.customer_id === auth.customerId);
      setDashboards(visible);
      const resolvedId = visible.some((d) => d.id === targetId) ? targetId : visible[0]?.id;
      if (!resolvedId) return;

      const [detail, ctx, tree, overrides, alarmRows] = await Promise.all([
        studioApi.getDashboard(resolvedId, auth),
        studioApi.getRuntimeContext(resolvedId, auth),
        studioApi.getAssetTree(auth),
        studioApi.listCodeOverrides(resolvedId, auth),
        studioApi.listAlarms(auth, 12),
      ]);
      setDashboard(detail.id, detail.configuration);
      setRuntimeCtx(ctx);
      setAssetTree(tree);
      setCodeOverrides(overrides);
      setAlarms(alarmRows);
      setBuildProposal(null);

      if (auth.role === "TENANT_ADMIN") {
        const [revs, cRevs, wLib] = await Promise.all([
          studioApi.listRevisions(resolvedId, auth),
          studioApi.listCodeRevisions(resolvedId, auth),
          studioApi.listWidgetLibrary(auth),
        ]);
        setRevisions(revs);
        setCodeRevisions(cRevs);
        setWidgetLibrary(wLib);
      }
    },
    [auth, setDashboard],
  );

  const navigateWithTransition = useCallback(
    (nextId: string, label?: string) => {
      if (!nextId || nextId === (config?.meta.id ?? dashboardId)) return;
      setDrawerDeviceId(null);
      setTrendHistory([]);
      const cfg = readCachedTransitionConfig();
      const targetLabel =
        label ||
        dashboards.find((d) => d.id === nextId)?.title ||
        (nextId.includes("chiller") ? "山西省第五人民医院 · 风冷热泵冷热机柜组" : "山西省第五人民医院 · 院区冷热源总览");
      if (cfg.enabled && cfg.triggerOnSceneSwitch) {
        setStudioWarp(
          writePendingSciFiWarp({
            fromTopologyId: config?.meta.id ?? dashboardId,
            toTopologyId: nextId,
            targetName: targetLabel,
            direction: nextId.includes("chiller") ? "drilldown" : "return",
          }),
        );
      }
      void loadAll(nextId);
    },
    [config?.meta.id, dashboardId, dashboards, loadAll],
  );

  useEffect(() => {
    if (!session || consoleOpen) return;
    void loadAll(dashboardId).catch((err) => setStatusMsg(String(err)));
  }, [session, consoleOpen, dashboardId, loadAll]);

  useEffect(() => {
    if (!session || consoleOpen || !config) return;
    if (!busRef.current) busRef.current = new DualDataBus();
    void busRef.current.start(dataMode, config.meta.id, config.dataSources.realBindings, auth, {
      onTelemetryUpdate: mergeTelemetry,
      onReplaceAll: replaceTelemetry,
      onWsStatus: setWsConnected,
    });
    return () => {
      busRef.current?.stop();
    };
  }, [session, consoleOpen, config, dataMode, auth, mergeTelemetry, replaceTelemetry, setWsConnected]);

  const handleAuthenticated = (nextSession: LoginSession) => {
    sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(nextSession));
    setSession(nextSession);
    setRole(nextSession.role, nextSession.customer_id, nextSession.token);
    if (nextSession.role === "TENANT_ADMIN") {
      setConsoleOpen(true);
    } else {
      setConsoleOpen(false);
      setStudioDrawerOpen(false);
      if (nextSession.default_dashboard_id) {
        const cfg = readCachedTransitionConfig();
        if (cfg.enabled && cfg.triggerOnInitialEnter) {
          setStudioWarp(
            writePendingSciFiWarp({
              fromTopologyId: "",
              toTopologyId: nextSession.default_dashboard_id,
              targetName: "山西省第五人民医院 · 院区冷热源总览",
              direction: "drilldown",
            }),
          );
        }
        void loadAll(nextSession.default_dashboard_id);
      }
    }
  };

  const handleLogout = () => {
    busRef.current?.stop();
    sessionStorage.removeItem(SESSION_STORAGE_KEY);
    setSession(null);
    setConsoleOpen(false);
    setStudioDrawerOpen(false);
    setDrawerDeviceId(null);
  };

  if (!session) {
    return <StudioLoginGate onAuthenticated={handleAuthenticated} />;
  }

  if (session.role === "TENANT_ADMIN" && consoleOpen) {
    return (
      <TenantConsolePanel
        auth={auth}
        displayName={session.display_name}
        initialCustomerId={runtimeCtx?.customerId}
        onEnterDashboard={(id, openAi = false) => {
          setConsoleOpen(false);
          setStudioDrawerOpen(openAi);
          setTrendHistory([]);
          const cfg = readCachedTransitionConfig();
          if (cfg.enabled && cfg.triggerOnInitialEnter) {
            setStudioWarp(
              writePendingSciFiWarp({
                fromTopologyId: "",
                toTopologyId: id,
                targetName: id.includes("chiller") ? "风冷热泵冷热机柜组" : "山西省第五人民医院 · 院区冷热源总览",
                direction: "drilldown",
              }),
            );
          }
          void loadAll(id);
        }}
        onLogout={handleLogout}
      />
    );
  }

  const activeConfig =
    buildProposal?.track === "l1_patch" && buildProposal.valid && buildProposal.preview_config
      ? buildProposal.preview_config
      : config;

  const isTenant = session.role === "TENANT_ADMIN";
  const curId = activeConfig?.meta.id ?? dashboardId;
  const isCampusDash = curId.includes("campus");
  const peerDash = dashboards.find(
    (d) => d.kind === "instance" && (isCampusDash ? d.id.includes("chiller") : d.id.includes("campus")),
  );
  const portalTargetId = peerDash?.id ?? (isCampusDash ? "inst-sx5h-chiller" : "inst-sx5h-campus");
  const portalLabel = isCampusDash ? "🌀 进入冷热机柜组" : "🏥 返回五院院区总览";

  const leftWidgets = (activeConfig?.widgets ?? []).filter((w) => (w.slot ?? (w.layout.x >= 12 ? "right" : "left")) === "left");
  const rightWidgets = (activeConfig?.widgets ?? []).filter((w) => (w.slot ?? (w.layout.x >= 12 ? "right" : "left")) === "right");

  const effectiveL2Overrides = (() => {
    const base = [...codeOverrides];
    if (buildProposal?.track === "l2_widget" && buildProposal.valid && buildProposal.source_code) {
      const previewItem: SandboxWidgetOverride = {
        id: "preview-l2",
        dashboard_id: dashboardId,
        slot: buildProposal.slot ?? "left",
        file_path: buildProposal.file_path ?? "overrides/Preview.js",
        title: `${buildProposal.title ?? "预览微件"}（沙箱热预览）`,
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

  const handleDualBuild = async () => {
    if (!config || !aiPrompt.trim()) return;
    const res = await studioApi.dualTrackBuild(config.meta.id, aiPrompt, aiTrack, auth);
    setBuildProposal(res);
    setStatusMsg(res.valid ? `✓ [${res.track}] 已在画布实时热预览` : `拦截：${res.errors.join("; ")}`);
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
      const applied = await studioApi.applyPatch(config.meta.id, buildProposal.patch, buildProposal.summary, config.meta.revision, auth);
      setStatusMsg(`✓ 已应用 L1 声明式编排 (v${applied.revision})`);
    } else if (buildProposal.track === "l2_widget" && buildProposal.source_code) {
      const applied = await studioApi.applyCodeOverride(
        config.meta.id,
        {
          slot: buildProposal.slot ?? "left",
          file_path: buildProposal.file_path ?? "overrides/CustomSemanticWidget.js",
          title: buildProposal.title ?? "AI 语义微件",
          source_code: buildProposal.source_code,
          summary: buildProposal.summary,
          manifest: buildProposal.manifest,
        },
        auth,
      );
      setStatusMsg(`✓ 已发布 L2 沙箱微件「${applied.title}」(v${applied.revision})`);
    }
    await loadAll(config.meta.id);
  };

  const handleSandboxAction = (act: { action: string; role?: string | null; index?: number; deviceId?: string | null; sceneId?: string | null }) => {
    if (act.action === "switch_scene" && act.sceneId) {
      switchScene(act.sceneId);
    } else if (act.role) {
      const target = runtimeCtx?.roles[act.role]?.[act.index ?? 0];
      if (target) {
        focusEntityFrom2D(target.id);
        setDrawerDeviceId(target.id);
      }
    } else if (act.deviceId) {
      focusEntityFrom2D(act.deviceId);
      setDrawerDeviceId(act.deviceId);
    }
  };

  return (
    <div style={{ height: "100vh", background: "#020617", color: "#f8fafc", display: "flex", flexDirection: "column", overflow: "hidden" }}>
      {/* Minimalist Role-Pure Header */}
      <header style={{ padding: "9px 16px", background: "#0f172a", borderBottom: "1px solid #1e293b", display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        {isTenant && (
          <button
            type="button"
            onClick={() => setConsoleOpen(true)}
            style={{ background: "#1e293b", color: "#f8fafc", border: "1px solid #334155", borderRadius: 6, padding: "5px 10px", cursor: "pointer" }}
          >
            ← 返回控制台
          </button>
        )}
        <strong style={{ color: "#38bdf8", fontSize: 15 }}>
          {isTenant ? "3D-NGX 租户设计台" : config?.meta.name ?? "3D-NGX 智慧能源大屏"}
        </strong>
        <span style={{ fontSize: 11, padding: "3px 8px", borderRadius: 4, background: "rgba(10,20,38,0.8)", border: "1px solid rgba(56,189,248,0.28)", color: "#7dd3fc" }}>
          {runtimeCtx?.scope.siteName ? `${runtimeCtx.scope.siteName} · ${runtimeCtx.scope.regionLabel ?? "全区"}` : "模板契约视图"}
        </span>

        {!config?.meta.readonly && (
          <button
            type="button"
            onClick={() =>
              navigateWithTransition(
                portalTargetId,
                isCampusDash ? "山西省第五人民医院 · 风冷热泵冷热机柜组" : "山西省第五人民医院 · 院区冷热源总览",
              )
            }
            style={{
              background: "linear-gradient(90deg, #0284c7, #0d9488)",
              color: "#fff",
              border: "1px solid #38bdf8",
              borderRadius: 6,
              padding: "5px 12px",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            {portalLabel}
          </button>
        )}

        <button
          type="button"
          onClick={() => setManualOpen(true)}
          style={{
            background: "#1e293b",
            color: "#bae6fd",
            border: "1px solid rgba(56,189,248,0.45)",
            borderRadius: 6,
            padding: "5px 10px",
            cursor: "pointer",
          }}
        >
          📘 机组手册
        </button>

        {isTenant && (
          <>
            <select
              value={config?.meta.id ?? dashboardId}
              onChange={(e) => navigateWithTransition(e.target.value)}
              style={{ background: "#1e293b", color: "#f8fafc", border: "1px solid #334155", borderRadius: 6, padding: "4px 8px" }}
            >
              {dashboards.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.readonly ? "[模板] " : ""}{d.title}
                </option>
              ))}
            </select>
            {!config?.meta.readonly && runtimeCtx?.customerId && (
              <button
                type="button"
                onClick={() =>
                  config &&
                  runtimeCtx.customerId &&
                  void studioApi
                    .setCustomerDefaultDashboard(runtimeCtx.customerId, config.meta.id, auth)
                    .then((r) => setStatusMsg(`✓ 已将「${r.dashboard_title}」设为客户默认首页`))
                }
                style={{ background: "#1e293b", color: "#e2e8f0", border: "1px solid #334155", borderRadius: 6, padding: "5px 10px", cursor: "pointer" }}
              >
                设为客户默认
              </button>
            )}
            {!config?.meta.readonly && config && (
              <button
                type="button"
                onClick={() =>
                  void studioApi
                    .promoteToTemplate(config.meta.id, `${config.meta.name}（可复用模板）`, "剥离具体设备 ID 沉淀的基线模板", auth)
                    .then((r) => setStatusMsg(`✓ 已剥离设备 ID 沉淀为模板「${r.title}」`))
                }
                style={{ background: "#0284c7", color: "#fff", border: "none", borderRadius: 6, padding: "5px 10px", cursor: "pointer" }}
              >
                📦 升格为模板
              </button>
            )}
            <button
              type="button"
              onClick={() => setStudioDrawerOpen((v) => !v)}
              style={{ marginLeft: "auto", background: "#7c3aed", color: "#fff", border: "none", borderRadius: 6, padding: "5px 12px", fontWeight: 600, cursor: "pointer" }}
            >
              ✨ AI 双轨构建
            </button>
          </>
        )}

        <span style={{ marginLeft: isTenant ? 0 : "auto", fontSize: 11, color: wsConnected ? "#4ade80" : "#94a3b8" }}>
          {wsConnected ? "实时遥测 ●" : "快照/待命"}
        </span>
        <span style={{ fontSize: 12, color: "#cbd5e1" }}>{session.username}</span>
        <button
          type="button"
          onClick={handleLogout}
          style={{ background: "#334155", color: "#f8fafc", border: "none", borderRadius: 6, padding: "5px 10px", cursor: "pointer" }}
        >
          退出
        </button>
      </header>

      {statusMsg && (
        <div style={{ padding: "4px 16px", fontSize: 12, background: "rgba(14,165,233,0.14)", color: "#7dd3fc" }}>
          {statusMsg}
        </div>
      )}

      {/* Full-Bleed PlayCanvas 3D Viewport + Translucent Left/Right Declarative Glass Columns */}
      <div style={{ position: "relative", flex: 1, overflow: "hidden" }}>
        <div style={{ position: "absolute", inset: 0 }}>
          {activeConfig && (
            <PlayCanvasViewport
              scene3d={activeConfig.scene3d}
              runtimeCtx={runtimeCtx}
              onNavigateDashboard={navigateWithTransition}
            />
          )}
        </div>

        {/* Left Glass Column */}
        <div style={{ position: "absolute", top: 12, bottom: 12, left: 12, width: 288, zIndex: 12, display: "flex", flexDirection: "column", gap: 10, overflowY: "auto" }}>
          {activeConfig &&
            leftWidgets.map((w) => (
              <WidgetRenderer
                key={w.id}
                widget={w}
                config={activeConfig}
                assetTree={assetTree}
                runtimeCtx={runtimeCtx}
                alarms={alarms}
                trendHistory={trendHistory}
                onOpenDeviceDrawer={setDrawerDeviceId}
                onAckAlarm={(aid) => void studioApi.ackAlarm(aid, auth).then(refreshAlarms)}
                onClearAlarm={(aid) => void studioApi.clearAlarm(aid, auth).then(refreshAlarms)}
              />
            ))}
          {effectiveL2Overrides
            .filter((o) => o.slot === "left")
            .map((o) => (
              <SandboxedWidgetFrame
                key={o.file_path}
                frameKey={`${dashboardId}::left::${o.file_path}`}
                title={o.title}
                badge={o.revision === 0 ? "沙箱热预览" : `L2·v${o.revision}`}
                sourceCode={o.source_code}
                runtimeCtx={runtimeCtx}
                telemetry={telemetry}
                onAction={handleSandboxAction}
              />
            ))}
        </div>

        {/* Right Glass Column */}
        <div style={{ position: "absolute", top: 12, bottom: 12, right: 12, width: 288, zIndex: 12, display: "flex", flexDirection: "column", gap: 10, overflowY: "auto" }}>
          {activeConfig &&
            rightWidgets.map((w) => (
              <WidgetRenderer
                key={w.id}
                widget={w}
                config={activeConfig}
                assetTree={assetTree}
                runtimeCtx={runtimeCtx}
                alarms={alarms}
                trendHistory={trendHistory}
                onOpenDeviceDrawer={setDrawerDeviceId}
                onAckAlarm={(aid) => void studioApi.ackAlarm(aid, auth).then(refreshAlarms)}
                onClearAlarm={(aid) => void studioApi.clearAlarm(aid, auth).then(refreshAlarms)}
              />
            ))}
          {effectiveL2Overrides
            .filter((o) => o.slot === "right")
            .map((o) => (
              <SandboxedWidgetFrame
                key={o.file_path}
                frameKey={`${dashboardId}::right::${o.file_path}`}
                title={o.title}
                badge={o.revision === 0 ? "沙箱热预览" : `L2·v${o.revision}`}
                sourceCode={o.source_code}
                runtimeCtx={runtimeCtx}
                telemetry={telemetry}
                onAction={handleSandboxAction}
              />
            ))}
        </div>

        {/* Capability-Driven Bottom Slide-Up Device Control Drawer */}
        <CapabilityControlDrawer
          deviceId={drawerDeviceId}
          runtimeCtx={runtimeCtx}
          telemetry={telemetry}
          auth={auth}
          onClose={() => setDrawerDeviceId(null)}
          onTelemetryMutated={mergeTelemetry}
          onAlarmReset={() => void refreshAlarms()}
        />

        {/* Tenant Slide-Over Dual-Track AI Studio Drawer */}
        {isTenant && studioDrawerOpen && (
          <div
            style={{
              position: "absolute",
              top: 10,
              right: 10,
              bottom: 10,
              width: 382,
              zIndex: 35,
              background: "rgba(10, 18, 34, 0.96)",
              border: "1px solid #7c3aed",
              borderRadius: 12,
              padding: 14,
              display: "flex",
              flexDirection: "column",
              gap: 9,
              overflowY: "auto",
              boxShadow: "-12px 0 36px rgba(0, 0, 0, 0.65)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong style={{ color: "#c084fc", fontSize: 13 }}>✨ AI 双轨构建（L1 编排 + L2 沙箱）</strong>
              <button
                type="button"
                onClick={() => setStudioDrawerOpen(false)}
                style={{ background: "#1e293b", color: "#e2e8f0", border: "none", borderRadius: 6, padding: "2px 8px", cursor: "pointer" }}
              >
                ✕
              </button>
            </div>

            <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
              {[
                { label: "🧩 L1 水力防冻卡", track: "l1_patch" as const, p: "新增风冷热泵水力温差 ΔT 与防冻保护卡片" },
                { label: "🧊 L2 压缩机驱动微件", track: "l2_widget" as const, p: "写一个风冷热泵压缩机排气过热度与变频驱动 IPM 母线健康微件" },
                { label: "📖 L2 手册故障联查", track: "l2_widget" as const, p: "写一个风冷热泵手册故障码自动联查与复位条件排障微件" },
                { label: "⚡ L2 群控节能微件", track: "l2_widget" as const, p: "写一个冷热源群控能效诊断微件，聚合全部主机 COP 对比场站基准并支持调优控台" },
                { label: "💰 L2 峰谷电费微件", track: "l2_widget" as const, p: "写一个峰谷电价与实时电费折算微件，自动读取场站电价属性与语义角色功率" },
              ].map((q) => (
                <button
                  key={q.label}
                  type="button"
                  onClick={() => {
                    setAiTrack(q.track);
                    setAiPrompt(q.p);
                  }}
                  style={{ background: "#1e293b", color: "#e2e8f0", border: "1px solid #334155", borderRadius: 6, padding: "4px 7px", fontSize: 11, cursor: "pointer" }}
                >
                  {q.label}
                </button>
              ))}
            </div>

            <div style={{ display: "flex", gap: 4, flexWrap: "wrap", alignItems: "center", background: "#020617", border: "1px solid #1e293b", borderRadius: 6, padding: "5px 7px" }}>
              <span style={{ fontSize: 10, color: "#94a3b8" }}>手册故障模拟:</span>
              {[
                { code: "SW754", label: "SW754 高压" },
                { code: "RT823", label: "RT823 排气过热" },
                { code: "VF115", label: "VF115 IPM过温" },
                { code: "WT787", label: "WT787 板换防冻" },
                { code: "WP804", label: "WP804 滤网脏堵" },
              ].map((f) => (
                <button
                  key={f.code}
                  type="button"
                  onClick={() =>
                    void studioApi
                      .simulateFaultAlarm(f.code, auth)
                      .then((res) => {
                        setStatusMsg(`⚠ 已模拟触发手册故障 [${res.code}] · ${res.message}`);
                        return refreshAlarms();
                      })
                      .catch((err) => setStatusMsg(String(err)))
                  }
                  style={{ background: "rgba(239,68,68,0.16)", color: "#fca5a5", border: "1px solid rgba(239,68,68,0.35)", borderRadius: 4, padding: "2px 6px", fontSize: 10, cursor: "pointer" }}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <select
              value={aiTrack}
              onChange={(e) => setAiTrack(e.target.value as "auto" | "l1_patch" | "l2_widget")}
              style={{ background: "#1e293b", color: "#f8fafc", border: "1px solid #334155", borderRadius: 6, padding: 6, fontSize: 12 }}
            >
              <option value="auto">智能路由（自动选择 L1 / L2）</option>
              <option value="l1_patch">强制 L1：声明式 JSON Patch</option>
              <option value="l2_widget">强制 L2：隔离沙箱语义微件</option>
            </select>

            <textarea
              rows={3}
              value={aiPrompt}
              onChange={(e) => setAiPrompt(e.target.value)}
              style={{ background: "#020617", color: "#f8fafc", border: "1px solid #334155", borderRadius: 6, padding: 8, fontSize: 12 }}
            />

            <button
              type="button"
              onClick={() => void handleDualBuild()}
              style={{ background: "#7c3aed", color: "#fff", border: "none", borderRadius: 6, padding: 8, fontWeight: 600, cursor: "pointer" }}
            >
              ✨ AI 构建并实时热预览
            </button>

            {buildProposal && (
              <div style={{ border: "1px solid #6d28d9", borderRadius: 8, padding: 8, background: "#020617", fontSize: 12 }}>
                <div style={{ color: "#c084fc", fontWeight: 700, marginBottom: 4 }}>[{buildProposal.track}] {buildProposal.summary}</div>
                <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                  <button
                    type="button"
                    disabled={!buildProposal.valid}
                    onClick={() => void handleConfirmBuild()}
                    style={{ flex: 1, background: "#16a34a", color: "#fff", border: "none", borderRadius: 6, padding: 6, cursor: "pointer" }}
                  >
                    确认提交
                  </button>
                  <button
                    type="button"
                    onClick={() => setBuildProposal(null)}
                    style={{ background: "#334155", color: "#fff", border: "none", borderRadius: 6, padding: "6px 10px", cursor: "pointer" }}
                  >
                    取消
                  </button>
                </div>
              </div>
            )}

            <div style={{ borderTop: "1px solid #1e293b", paddingTop: 8 }}>
              <div style={{ fontSize: 11, fontWeight: 600, color: "#cbd5e1", marginBottom: 5 }}>已挂载沙箱微件（支持沉淀复用）</div>
              {codeOverrides.map((ov) => (
                <div key={ov.file_path} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "5px 8px", background: "#020617", border: "1px solid #1e293b", borderRadius: 6, marginBottom: 4, fontSize: 11 }}>
                  <span>{ov.title} (v{ov.revision})</span>
                  <span style={{ display: "flex", gap: 4 }}>
                    <button
                      type="button"
                      onClick={() =>
                        config &&
                        void studioApi.publishWidgetToLibrary(config.meta.id, ov.file_path, auth).then(() => loadAll(config.meta.id))
                      }
                      style={{ background: "#0284c7", color: "#fff", border: "none", borderRadius: 4, padding: "2px 6px", fontSize: 10, cursor: "pointer" }}
                    >
                      ⬆ 沉淀
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        config &&
                        void studioApi.deleteCodeOverride(config.meta.id, ov.file_path, auth).then(() => loadAll(config.meta.id))
                      }
                      style={{ background: "#dc2626", color: "#fff", border: "none", borderRadius: 4, padding: "2px 6px", fontSize: 10, cursor: "pointer" }}
                    >
                      删
                    </button>
                  </span>
                </div>
              ))}
            </div>

            <div style={{ borderTop: "1px solid #1e293b", paddingTop: 8 }}>
              <div style={{ fontSize: 11, fontWeight: 600, color: "#cbd5e1", marginBottom: 5 }}>📚 租户微件组件库（共 {widgetLibrary.length} 款 L1 标准卡 + L2 沙箱微件）</div>
              <div style={{ maxHeight: 240, overflowY: "auto", paddingRight: 2 }}>
                {widgetLibrary.map((lib) => {
                  const isL1 = lib.kind === "l1_declarative" || lib.plugin_id.startsWith("l1:");
                  return (
                    <div key={lib.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, padding: "6px 8px", background: "#020617", border: "1px solid #1e293b", borderRadius: 6, marginBottom: 4, fontSize: 11 }}>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 4, marginBottom: 2 }}>
                          <span style={{ fontSize: 9, padding: "1px 5px", borderRadius: 3, background: isL1 ? "rgba(56,189,248,0.18)" : "rgba(168,85,247,0.2)", color: isL1 ? "#7dd3fc" : "#d8b4fe" }}>
                            {isL1 ? "L1" : "L2"}
                          </span>
                          {lib.category ? <span style={{ fontSize: 9, color: "#94a3b8" }}>{lib.category}</span> : null}
                        </div>
                        <div style={{ color: "#e2e8f0", fontWeight: 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }} title={lib.description}>
                          {lib.title}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          config &&
                          void studioApi.installLibraryWidget(config.meta.id, lib.plugin_id, auth).then(() => loadAll(config.meta.id))
                        }
                        style={{ background: "#16a34a", color: "#fff", border: "none", borderRadius: 4, padding: "3px 8px", fontSize: 10, cursor: "pointer", flexShrink: 0 }}
                      >
                        ＋ 安装
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            <div style={{ borderTop: "1px solid #1e293b", paddingTop: 8 }}>
              <div style={{ fontSize: 11, fontWeight: 600, color: "#cbd5e1", marginBottom: 5 }}>版本回滚（L1 布局 &amp; L2 微件）</div>
              {revisions.slice(0, 3).map((r) => (
                <div key={r.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "4px 8px", background: "#020617", borderRadius: 6, marginBottom: 4, fontSize: 11 }}>
                  <span>[L1·v{r.revision}] {r.summary.slice(0, 14)}</span>
                  <button
                    type="button"
                    onClick={() =>
                      config &&
                      void studioApi.rollbackRevision(config.meta.id, r.revision, "UI rollback", auth).then(() => loadAll(config.meta.id))
                    }
                    style={{ background: "#d97706", color: "#fff", border: "none", borderRadius: 4, padding: "2px 6px", fontSize: 10, cursor: "pointer" }}
                  >
                    回滚
                  </button>
                </div>
              ))}
              {codeRevisions.slice(0, 3).map((cr) => (
                <div key={cr.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "4px 8px", background: "#020617", borderRadius: 6, marginBottom: 4, fontSize: 11 }}>
                  <span>[L2·v{cr.revision}] {cr.file_path.split("/").pop()}</span>
                  <button
                    type="button"
                    onClick={() =>
                      config &&
                      void studioApi.rollbackCodeOverride(config.meta.id, cr.file_path, cr.revision, auth).then(() => loadAll(config.meta.id))
                    }
                    style={{ background: "#d97706", color: "#fff", border: "none", borderRadius: 4, padding: "2px 6px", fontSize: 10, cursor: "pointer" }}
                  >
                    回滚
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
        {studioWarp ? (
          <SciFiSceneTransition
            phase="reveal"
            targetName={studioWarp.targetName}
            direction={studioWarp.direction}
            animationId={studioWarp.animationId}
            startedAt={studioWarp.startedAt}
            durationMs={studioWarp.durationMs}
            onComplete={handleWarpComplete}
          />
        ) : null}
        <UnitManualDrawer open={manualOpen} onClose={() => setManualOpen(false)} />
      </div>
    </div>
  );
}
