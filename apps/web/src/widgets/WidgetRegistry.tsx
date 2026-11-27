import type { DashboardConfig, WidgetConfig } from "../core/schema";
import type { AssetTreeNode, DashboardRuntimeContext } from "../core/vfsClient";
import { useStudioBusStore } from "../stores/useStudioBusStore";
import { PlayCanvasViewport } from "./PlayCanvasViewport";

interface WidgetRenderProps {
  widget: WidgetConfig;
  config: DashboardConfig;
  assetTree: AssetTreeNode[];
  runtimeCtx?: DashboardRuntimeContext | null;
}

function renderTreeNodes(
  nodes: AssetTreeNode[],
  onSelect: (node: AssetTreeNode) => void,
  selectedEntityId: string | null,
  depth = 0,
) {
  return nodes.map((node) => {
    const isSelected = selectedEntityId === node.id;
    const displayLabel = (node.label && node.label.length <= 18 ? node.label : node.name) || node.id;
    return (
      <div key={node.id} style={{ paddingLeft: depth * 12 }}>
        <div
          onClick={() => onSelect(node)}
          style={{
            padding: "4px 8px",
            marginBottom: 3,
            borderRadius: 4,
            cursor: "pointer",
            fontSize: 12,
            background: isSelected ? "rgba(56,189,248,0.24)" : "transparent",
            border: isSelected ? "1px solid #38bdf8" : "1px solid transparent",
            color: "#e2e8f0",
            display: "flex",
            justifyContent: "space-between",
          }}
        >
          <span>
            {node.entity_type === "ASSET" ? "🏢 " : "⚡ "}
            {displayLabel}
          </span>
          <span style={{ color: "#94a3b8", fontSize: 11 }}>{node.type}</span>
        </div>
        {node.children.length > 0 && renderTreeNodes(node.children, onSelect, selectedEntityId, depth + 1)}
      </div>
    );
  });
}

/**
 * Zero-hardcoding Declarative Widget Renderer:
 * Resolves entity bindings dynamically from `roleBindings` (via `runtimeCtx.roles`) or `dataSourceIds`.
 */
export function WidgetRenderer({ widget, config, assetTree, runtimeCtx }: WidgetRenderProps) {
  const telemetry = useStudioBusStore((s) => s.telemetry);
  const selectedEntityId = useStudioBusStore((s) => s.selectedEntityId);
  const focusEntityFrom2D = useStudioBusStore((s) => s.focusEntityFrom2D);

  if (widget.type === "playcanvas-viewport") {
    return <PlayCanvasViewport scene3d={config.scene3d} />;
  }

  const resolveRoleIds = (roleName: string): string[] => {
    const fromCtx = runtimeCtx?.roles?.[roleName]?.map((d) => d.id) ?? [];
    if (fromCtx.length > 0) return fromCtx;
    return config.dataSources.roleBindings?.[roleName] ?? [];
  };

  const roleIds = (widget.roleBindings ?? []).flatMap((r) => resolveRoleIds(r));
  const dsEntityIds = widget.dataSourceIds
    .map((dsId) => config.dataSources.realBindings.find((b) => b.id === dsId)?.entityId)
    .filter((id): id is string => Boolean(id));
  const boundEntityIds = Array.from(new Set([...roleIds, ...dsEntityIds]));

  const numVal = (eid: string | undefined, key: string): number =>
    eid && typeof telemetry[eid]?.[key]?.value === "number" ? Number(telemetry[eid][key].value) : 0;

  if (widget.type === "power-quality-overview") {
    const meterId = resolveRoleIds("inlet_meter")[0] ?? boundEntityIds[0];
    const chillerIds = resolveRoleIds("heat_pump_units");
    const totalKw = numVal(meterId, "active_power_kw") || numVal(meterId, "load_power_kw");
    const hvacKw = chillerIds.reduce((a, id) => a + numVal(id, "system_power_kw"), 0);
    const pf = meterId ? telemetry[meterId]?.power_factor?.value : undefined;
    const unbal = numVal(meterId, "voltage_unbalance_pct");
    const thdu = numVal(meterId, "voltage_thd_pct");
    const meterDisplay = (meterId && runtimeCtx?.devices?.[meterId]?.displayName) || "总进线";

    return (
      <div style={{ height: "100%", padding: 12, borderRadius: 10, background: "#0f172a", border: "1px solid rgba(56,189,248,0.25)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "#cbd5e1", marginBottom: 8 }}>
          <strong>{widget.title}</strong>
          <span style={{ color: "#38bdf8", fontSize: 11 }}>{meterDisplay}</span>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <div>
            <div style={{ fontSize: 11, color: "#94a3b8" }}>总有功功率</div>
            <div style={{ fontSize: 18, fontWeight: 700, color: "#38bdf8" }}>{totalKw.toFixed(1)} kW</div>
          </div>
          <div>
            <div style={{ fontSize: 11, color: "#94a3b8" }}>冷热源总功率</div>
            <div style={{ fontSize: 18, fontWeight: 700, color: "#4ade80" }}>{hvacKw.toFixed(1)} kW</div>
          </div>
          <div>
            <div style={{ fontSize: 11, color: "#94a3b8" }}>功率因数</div>
            <div style={{ fontSize: 14, fontWeight: 600, color: "#c084fc" }}>{pf !== undefined ? String(pf) : "--"}</div>
          </div>
          <div>
            <div style={{ fontSize: 11, color: "#94a3b8" }}>不平衡 / THDu</div>
            <div style={{ fontSize: 13, fontWeight: 600, color: unbal > 2 || thdu > 5 ? "#f87171" : "#4ade80" }}>
              {unbal.toFixed(2)}% / {thdu.toFixed(2)}%
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (widget.type === "hvac-cluster-overview" || widget.type === "load-rate-gauge") {
    const chillerIds = resolveRoleIds("heat_pump_units");
    const ratedKw = Number(runtimeCtx?.siteAttrs?.ratedCoolingKw ?? 430);
    const totalCool = chillerIds.reduce((a, id) => a + numVal(id, "cooling_load_kw") + numVal(id, "heating_load_kw"), 0);
    const cops = chillerIds.map((id) => numVal(id, "cop")).filter((v) => v > 0);
    const avgCop = cops.length ? cops.reduce((a, b) => a + b, 0) / cops.length : 0;
    const loadPct = Math.min(100, (totalCool / Math.max(1, ratedKw)) * 100);

    return (
      <div style={{ height: "100%", padding: 12, borderRadius: 10, background: "#0f172a", border: "1px solid rgba(56,189,248,0.25)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "#cbd5e1", marginBottom: 8 }}>
          <strong>{widget.title}</strong>
          <span style={{ color: "#94a3b8", fontSize: 11 }}>{chillerIds.length} 台主机 · 核定 {ratedKw}kW</span>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <div>
            <div style={{ fontSize: 11, color: "#94a3b8" }}>群控总冷热量</div>
            <div style={{ fontSize: 18, fontWeight: 700, color: "#38bdf8" }}>{totalCool.toFixed(1)} kW</div>
          </div>
          <div>
            <div style={{ fontSize: 11, color: "#94a3b8" }}>平均 COP / 负载率</div>
            <div style={{ fontSize: 16, fontWeight: 700, color: "#4ade80" }}>
              {avgCop > 0 ? avgCop.toFixed(2) : "--"} ({loadPct.toFixed(0)}%)
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (widget.type === "kpi-card") {
    const roleKey = typeof widget.props.role === "string" ? widget.props.role : widget.roleBindings?.[0];
    const targetIds = roleKey ? resolveRoleIds(roleKey) : boundEntityIds;
    const metricKey = String(widget.props.metricKey ?? "active_power_kw");
    const unit = String(widget.props.unit ?? "");
    const accent = String(widget.props.accentColor ?? "#38bdf8");
    const values = targetIds
      .map((eid) => telemetry[eid]?.[metricKey]?.value)
      .filter((v): v is number => typeof v === "number");
    const agg = String(widget.props.aggregation ?? "first");
    const numericResult =
      values.length > 0
        ? agg === "sum"
          ? values.reduce((a, b) => a + b, 0)
          : agg === "avg"
            ? values.reduce((a, b) => a + b, 0) / values.length
            : agg === "max"
              ? Math.max(...values)
              : values[0]
        : null;
    const displayVal = numericResult !== null ? numericResult.toFixed(Number(widget.props.precision ?? 1)) : "--";
    const isHighlighted = targetIds.includes(selectedEntityId ?? "");

    return (
      <div
        onClick={() => targetIds[0] && focusEntityFrom2D(targetIds[0])}
        style={{
          height: "100%",
          padding: 12,
          borderRadius: 8,
          background: "#0f172a",
          border: `1px solid ${isHighlighted ? "#facc15" : "rgba(148,163,184,0.22)"}`,
          cursor: "pointer",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
        }}
      >
        <div style={{ fontSize: 12, color: "#94a3b8" }}>{widget.title}</div>
        <div style={{ fontSize: 24, fontWeight: 700, color: accent }}>
          {displayVal} <span style={{ fontSize: 13, color: "#cbd5e1" }}>{unit}</span>
        </div>
      </div>
    );
  }

  if (widget.type === "asset-tree-panel") {
    const handleSelect = (node: AssetTreeNode) => {
      const targetScene = typeof node.attributes.scene3d_id === "string" ? node.attributes.scene3d_id : undefined;
      for (const scene of config.scene3d.scenes) {
        const proxy = scene.spatialProxies.find((p) => p.entityId === node.id);
        if (proxy) {
          focusEntityFrom2D(node.id, targetScene ?? scene.id, proxy.focusCamera ?? scene.camera);
          return;
        }
      }
      focusEntityFrom2D(node.id, targetScene);
    };

    return (
      <div style={{ height: "100%", padding: 10, borderRadius: 8, background: "#0f172a", border: "1px solid rgba(148,163,184,0.22)", overflowY: "auto" }}>
        <div style={{ fontSize: 12, color: "#94a3b8", marginBottom: 8 }}>{widget.title}</div>
        {renderTreeNodes(assetTree, handleSelect, selectedEntityId)}
      </div>
    );
  }

  // Generic semantic-role entity list renderer (uses displayName from runtimeCtx instead of raw technical IDs!)
  return (
    <div style={{ height: "100%", padding: 12, borderRadius: 8, background: "#0f172a", border: "1px solid rgba(148,163,184,0.22)", overflowY: "auto" }}>
      <div style={{ fontSize: 12, color: "#94a3b8", marginBottom: 8 }}>{widget.title}</div>
      {boundEntityIds.map((eid) => {
        const kv = telemetry[eid] ?? {};
        const disp = runtimeCtx?.devices?.[eid]?.displayName || eid;
        return (
          <div
            key={eid}
            onClick={() => focusEntityFrom2D(eid)}
            style={{
              padding: "6px 8px",
              marginBottom: 6,
              borderRadius: 6,
              background: selectedEntityId === eid ? "rgba(56,189,248,0.18)" : "#1e293b",
              cursor: "pointer",
              fontSize: 12,
              color: "#e2e8f0",
            }}
          >
            <div style={{ fontWeight: 600, marginBottom: 2 }}>{disp}</div>
            <div style={{ color: "#94a3b8", fontSize: 11 }}>
              {Object.entries(kv)
                .slice(0, 4)
                .map(([k, v]) => {
                  const lbl = runtimeCtx?.telemetryDict?.[k]?.label || k;
                  return `${lbl}: ${String(v.value)}`;
                })
                .join(" · ") || "等待遥测数据..."}
            </div>
          </div>
        );
      })}
    </div>
  );
}
