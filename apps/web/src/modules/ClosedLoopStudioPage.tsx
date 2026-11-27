import { useCallback, useEffect, useRef, useState } from "react";
import { validateDeclarativeDashboard, type DataMode, type UserRole } from "../core/schema";
import {
  studioApi,
  type AssetTreeNode,
  type DashboardSummary,
  type RevisionItem,
  type VfsTreeNode,
} from "../core/vfsClient";
import { DualDataBus } from "../engines/dualDataBus";
import { useStudioBusStore } from "../stores/useStudioBusStore";
import { WidgetRenderer } from "../widgets/WidgetRegistry";

export function ClosedLoopStudioPage() {
  const {
    auth,
    setRole,
    dashboardId,
    config,
    pendingProposal,
    setDashboard,
    setPendingProposal,
    dataMode,
    setDataMode,
    mergeTelemetry,
    replaceTelemetry,
    wsConnected,
    setWsConnected,
    selectedEntityId,
  } = useStudioBusStore();

  const [dashboards, setDashboards] = useState<DashboardSummary[]>([]);
  const [assetTree, setAssetTree] = useState<AssetTreeNode[]>([]);
  const [vfsTree, setVfsTree] = useState<VfsTreeNode | null>(null);
  const [vfsContent, setVfsContent] = useState<string>("");
  const [revisions, setRevisions] = useState<RevisionItem[]>([]);
  const [rightTab, setRightTab] = useState<"ai" | "vfs" | "revisions">("ai");
  const [aiPrompt, setAiPrompt] = useState("切换到配电室场景，并新增一个告警卡片");
  const [statusMsg, setStatusMsg] = useState<string>("");
  const [alarmForced, setAlarmForced] = useState(false);

  const busRef = useRef<DualDataBus | null>(null);

  const loadAll = useCallback(
    async (targetId: string) => {
      const [list, detail, tree, vfs, revs] = await Promise.all([
        studioApi.listDashboards(auth),
        studioApi.getDashboard(targetId, auth),
        studioApi.getAssetTree(auth),
        studioApi.getVfsTree(targetId, auth),
        studioApi.listRevisions(targetId, auth),
      ]);
      setDashboards(list);
      setDashboard(detail.id, detail.configuration);
      setAssetTree(tree);
      setVfsTree(vfs);
      setRevisions(revs);
    },
    [auth, setDashboard],
  );

  useEffect(() => {
    void loadAll(dashboardId).catch((err) => setStatusMsg(String(err)));
  }, [auth, dashboardId, loadAll]);

  // Dual data source bus (demo snapshot vs real telemetry WS)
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

  const activeConfig = pendingProposal?.preview_config ?? config;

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
      `${config.meta.name}-客户实例-${Date.now().toString().slice(-4)}`,
      auth.customerId ?? "customer-001",
      auth,
    );
    setStatusMsg(`已从只读基线派生客户实例：${res.title} (${res.id})`);
    await loadAll(res.id);
  };

  const handleAiPropose = async () => {
    if (!config || !aiPrompt.trim()) return;
    const proposal = await studioApi.proposeAiPatch(config.meta.id, aiPrompt, auth);
    setPendingProposal(proposal);
    setStatusMsg(proposal.valid ? "AI 提案已通过 Schema 校验，请确认 Diff 后提交" : `校验未通过：${proposal.validation_errors.join("; ")}`);
  };

  const handleConfirmPatch = async () => {
    if (!config || !pendingProposal || !pendingProposal.valid) return;
    const localCheck = pendingProposal.preview_config
      ? validateDeclarativeDashboard(pendingProposal.preview_config)
      : { valid: false, errors: ["缺少预览配置"] };
    if (!localCheck.valid) {
      setStatusMsg(`前端 Schema 拦截：${localCheck.errors.join("; ")}`);
      return;
    }
    const applied = await studioApi.applyPatch(
      config.meta.id,
      pendingProposal.patch,
      pendingProposal.summary,
      config.meta.revision,
      auth,
    );
    setStatusMsg(`已提交变更，当前版本 revision = ${applied.revision}`);
    await loadAll(config.meta.id);
  };

  const handleRollback = async (targetRev: number) => {
    if (!config) return;
    const res = await studioApi.rollbackRevision(config.meta.id, targetRev, "用户在回滚栈发起版本恢复", auth);
    setStatusMsg(`已回滚至历史版本 v${targetRev}（新版本号 v${res.revision}）`);
    await loadAll(config.meta.id);
  };

  const handlePublishMirror = async () => {
    if (!config) return;
    const res = await studioApi.publishMirror(config.meta.id, auth, "零碳示范能源园区");
    setStatusMsg(`脱敏镜像模板已发布：${res.mirror_title} (${res.mirror_dashboard_id})`);
    await loadAll(res.mirror_dashboard_id);
  };

  const handleReadVfs = async (fullPath: string) => {
    if (!config) return;
    const prefix = `vfs://dashboards/${config.meta.id}/`;
    const rel = fullPath.startsWith(prefix) ? fullPath.slice(prefix.length) : fullPath;
    const res = await studioApi.readVfsFile(config.meta.id, rel, auth);
    setVfsContent(JSON.stringify(res.content, null, 2));
  };

  return (
    <div style={{ minHeight: "100vh", background: "#020617", color: "#f8fafc", display: "flex", flexDirection: "column" }}>
      {/* Top Toolbar */}
      <header style={{ padding: "10px 16px", background: "#0f172a", borderBottom: "1px solid #1e293b", display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <strong style={{ color: "#38bdf8", fontSize: 15 }}>3d-ngx 全栈闭环工坊</strong>

        <select
          value={config?.meta.id ?? dashboardId}
          onChange={(e) => void loadAll(e.target.value)}
          style={{ background: "#1e293b", color: "#f8fafc", border: "1px solid #334155", borderRadius: 6, padding: "4px 8px" }}
        >
          {dashboards.map((d) => (
            <option key={d.id} value={d.id}>
              [{d.kind}{d.readonly ? "·只读" : ""}] {d.title} (v{d.revision})
            </option>
          ))}
        </select>

        <button onClick={() => void handleCloneTemplate()} style={{ padding: "4px 10px", borderRadius: 6, background: "#2563eb", color: "#fff", border: "none", cursor: "pointer" }}>
          派生客户实例
        </button>

        <div style={{ display: "flex", gap: 4 }}>
          {(["real", "demo"] as DataMode[]).map((m) => (
            <button
              key={m}
              onClick={() => void handleToggleDataMode(m)}
              style={{
                padding: "4px 10px",
                borderRadius: 6,
                border: "1px solid #334155",
                background: dataMode === m ? "#10b981" : "#1e293b",
                color: "#fff",
                cursor: "pointer",
              }}
            >
              {m === "real" ? `Real 实时${wsConnected ? "●" : "○"}` : "Demo 快照"}
            </button>
          ))}
        </div>

        <select
          value={`${auth.role}:${auth.customerId ?? ""}`}
          onChange={(e) => {
            const [r, cid] = e.target.value.split(":");
            setRole(r as UserRole, cid || null);
          }}
          style={{ background: "#1e293b", color: "#f8fafc", border: "1px solid #334155", borderRadius: 6, padding: "4px 8px" }}
        >
          <option value="TENANT_ADMIN:">角色：租户管理员 (Tenant)</option>
          <option value="CUSTOMER_USER:customer-001">角色：华东光伏客户 (customer-001)</option>
          <option value="CUSTOMER_USER:customer-002">角色：苏州储能客户 (customer-002)</option>
        </select>

        <button
          onClick={async () => {
            const next = !alarmForced;
            setAlarmForced(next);
            await studioApi.triggerAlarm("dev-inv-001", next, auth);
            setStatusMsg(next ? "已触发 1# 逆变器仿真告警（观察 3D 代理与 2D 联动）" : "已清除 1# 逆变器仿真告警");
          }}
          style={{ padding: "4px 10px", borderRadius: 6, background: alarmForced ? "#dc2626" : "#475569", color: "#fff", border: "none", cursor: "pointer" }}
        >
          {alarmForced ? "清除仿真告警" : "触发 3D/2D 告警"}
        </button>

        <button onClick={() => void handlePublishMirror()} style={{ padding: "4px 10px", borderRadius: 6, background: "#7c3aed", color: "#fff", border: "none", cursor: "pointer" }}>
          脱敏发布镜像模板
        </button>
      </header>

      {statusMsg && (
        <div style={{ padding: "6px 16px", background: "rgba(14,165,233,0.16)", color: "#7dd3fc", fontSize: 12 }}>
          {statusMsg} {selectedEntityId ? ` | 当前联动选中实体：${selectedEntityId}` : ""}
        </div>
      )}

      {/* Main Split Workspace */}
      <div style={{ flex: 1, display: "grid", gridTemplateColumns: "1fr 380px", gap: 12, padding: 12 }}>
        {/* Left: Declarative Dashboard Canvas */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(24, 1fr)",
            gridAutoRows: 28,
            gap: 8,
            alignContent: "start",
          }}
        >
          {activeConfig?.widgets.map((w) => (
            <div
              key={w.id}
              style={{
                gridColumn: `${w.layout.x + 1} / span ${w.layout.w}`,
                gridRow: `${w.layout.y + 1} / span ${w.layout.h}`,
              }}
            >
              <WidgetRenderer widget={w} config={activeConfig} assetTree={assetTree} />
            </div>
          ))}
        </div>

        {/* Right: AI Studio / VFS / Revision Rollback Panel */}
        <aside style={{ background: "#0f172a", border: "1px solid #1e293b", borderRadius: 8, padding: 12, display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", gap: 6 }}>
            {(
              [
                ["ai", "AI 改屏 + Diff 闸口"],
                ["vfs", "VFS 虚拟文件树"],
                ["revisions", `回滚栈 (${revisions.length})`],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                onClick={() => setRightTab(k)}
                style={{
                  flex: 1,
                  padding: "6px 8px",
                  borderRadius: 6,
                  border: "none",
                  background: rightTab === k ? "#0284c7" : "#1e293b",
                  color: "#f8fafc",
                  fontSize: 12,
                  cursor: "pointer",
                }}
              >
                {label}
              </button>
            ))}
          </div>

          {rightTab === "ai" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8, flex: 1 }}>
              <textarea
                rows={3}
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder="输入自然语言改屏指令，如：切换到配电室场景，并新增一个告警卡片"
                style={{ width: "100%", background: "#020617", color: "#f8fafc", border: "1px solid #334155", borderRadius: 6, padding: 8, fontSize: 12 }}
              />
              <button
                onClick={() => void handleAiPropose()}
                style={{ padding: "8px 12px", borderRadius: 6, background: "#0284c7", color: "#fff", border: "none", cursor: "pointer", fontWeight: 600 }}
              >
                生成 RFC 6902 Patch 提案（不落库）
              </button>

              {pendingProposal && (
                <div style={{ background: "#020617", border: "1px solid #334155", borderRadius: 6, padding: 10, fontSize: 12, overflowY: "auto", flex: 1 }}>
                  <div style={{ fontWeight: 600, color: pendingProposal.valid ? "#4ade80" : "#f87171", marginBottom: 6 }}>
                    {pendingProposal.valid ? "✓ Schema 校验通过（预览中）" : "✗ 校验拦截"}
                  </div>
                  <div style={{ color: "#cbd5e1", marginBottom: 8 }}>{pendingProposal.summary}</div>
                  {pendingProposal.validation_errors.map((e, i) => (
                    <div key={i} style={{ color: "#f87171", marginBottom: 4 }}>{e}</div>
                  ))}
                  <pre style={{ fontSize: 11, color: "#93c5fd", whiteSpace: "pre-wrap", margin: "8px 0" }}>
                    {JSON.stringify(pendingProposal.diff, null, 2)}
                  </pre>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button
                      disabled={!pendingProposal.valid}
                      onClick={() => void handleConfirmPatch()}
                      style={{ flex: 1, padding: "6px 10px", borderRadius: 6, background: pendingProposal.valid ? "#16a34a" : "#334155", color: "#fff", border: "none", cursor: "pointer" }}
                    >
                      确认提交并入栈
                    </button>
                    <button
                      onClick={() => setPendingProposal(null)}
                      style={{ padding: "6px 10px", borderRadius: 6, background: "#475569", color: "#fff", border: "none", cursor: "pointer" }}
                    >
                      取消预览
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {rightTab === "vfs" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8, flex: 1, overflow: "hidden" }}>
              <div style={{ fontSize: 12, color: "#94a3b8" }}>{vfsTree?.path}</div>
              <div style={{ maxHeight: 180, overflowY: "auto", fontSize: 12 }}>
                {vfsTree?.children?.map((node) => (
                  <div key={node.path} style={{ marginBottom: 4 }}>
                    {node.kind === "file" ? (
                      <button onClick={() => void handleReadVfs(node.path)} style={{ background: "none", border: "none", color: "#38bdf8", cursor: "pointer", padding: 2 }}>
                        📄 {node.name}
                      </button>
                    ) : (
                      <div>
                        <div style={{ color: "#cbd5e1", fontWeight: 600 }}>📁 {node.name}/</div>
                        <div style={{ paddingLeft: 14 }}>
                          {node.children?.map((child) => (
                            <div key={child.path}>
                              <button onClick={() => void handleReadVfs(child.path)} style={{ background: "none", border: "none", color: "#7dd3fc", cursor: "pointer", padding: 2 }}>
                                📄 {child.name}
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
              <pre style={{ flex: 1, overflow: "auto", background: "#020617", padding: 8, borderRadius: 6, fontSize: 11, color: "#e2e8f0" }}>
                {vfsContent || "点击上方 VFS 文件节点查看声明式 JSON 分片"}
              </pre>
            </div>
          )}

          {rightTab === "revisions" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8, overflowY: "auto", flex: 1 }}>
              {revisions.length === 0 && <div style={{ fontSize: 12, color: "#94a3b8" }}>暂无历史变更记录，通过 AI 或 Patch 提交后将自动入栈。</div>}
              {revisions.map((rev) => (
                <div key={rev.id} style={{ background: "#020617", border: "1px solid #334155", borderRadius: 6, padding: 8, fontSize: 12 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                    <strong>v{rev.revision}</strong>
                    <button
                      onClick={() => void handleRollback(rev.revision - 1)}
                      disabled={rev.revision <= 1}
                      style={{ padding: "2px 8px", borderRadius: 4, background: "#f59e0b", color: "#020617", border: "none", cursor: "pointer", fontSize: 11 }}
                    >
                      回滚至此版本前 (v{rev.revision - 1})
                    </button>
                  </div>
                  <div style={{ color: "#cbd5e1" }}>{rev.summary}</div>
                  <div style={{ color: "#64748b", fontSize: 11, marginTop: 4 }}>{rev.actor}</div>
                </div>
              ))}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
