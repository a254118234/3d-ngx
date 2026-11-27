import type { DashboardConfig, WidgetConfig } from "../core/schema";
import type { AssetTreeNode } from "../core/vfsClient";
import { useStudioBusStore } from "../stores/useStudioBusStore";
import { PlayCanvasViewport } from "./PlayCanvasViewport";

interface WidgetRenderProps {
  widget: WidgetConfig;
  config: DashboardConfig;
  assetTree: AssetTreeNode[];
}

function renderTreeNodes(
  nodes: AssetTreeNode[],
  onSelect: (node: AssetTreeNode) => void,
  selectedEntityId: string | null,
  depth = 0,
) {
  return nodes.map((node) => {
    const isSelected = selectedEntityId === node.id;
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
            {node.name}
          </span>
          <span style={{ color: "#94a3b8", fontSize: 11 }}>{node.type}</span>
        </div>
        {node.children.length > 0 && renderTreeNodes(node.children, onSelect, selectedEntityId, depth + 1)}
      </div>
    );
  });
}

export function WidgetRenderer({ widget, config, assetTree }: WidgetRenderProps) {
  const telemetry = useStudioBusStore((s) => s.telemetry);
  const selectedEntityId = useStudioBusStore((s) => s.selectedEntityId);
  const focusEntityFrom2D = useStudioBusStore((s) => s.focusEntityFrom2D);

  if (widget.type === "playcanvas-viewport") {
    return <PlayCanvasViewport scene3d={config.scene3d} />;
  }

  const boundEntityIds = widget.dataSourceIds
    .map((dsId) => config.dataSources.realBindings.find((b) => b.id === dsId)?.entityId)
    .filter((id): id is string => Boolean(id));

  if (widget.type === "kpi-card") {
    const metricKey = String(widget.props.metricKey ?? "");
    const secondaryKey = widget.props.secondaryKey ? String(widget.props.secondaryKey) : null;
    const unit = String(widget.props.unit ?? "");
    const accent = String(widget.props.accentColor ?? "#38bdf8");
    const values = boundEntityIds
      .map((eid) => telemetry[eid]?.[metricKey]?.value)
      .filter((v): v is number => typeof v === "number");
    const displayVal =
      values.length > 0
        ? (widget.props.aggregation === "sum" ? values.reduce((a, b) => a + b, 0) : values[0]).toFixed(
            Number(widget.props.precision ?? 1),
          )
        : "--";
    const secVal = secondaryKey && boundEntityIds[0] ? telemetry[boundEntityIds[0]]?.[secondaryKey]?.value : undefined;
    const isHighlighted = boundEntityIds.includes(selectedEntityId ?? "");

    return (
      <div
        onClick={() => boundEntityIds[0] && focusEntityFrom2D(boundEntityIds[0])}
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
        <div style={{ fontSize: 28, fontWeight: 700, color: accent }}>
          {displayVal} <span style={{ fontSize: 13, color: "#cbd5e1" }}>{unit}</span>
        </div>
        {secVal !== undefined && (
          <div style={{ fontSize: 12, color: "#94a3b8" }}>
            {secondaryKey}: <strong style={{ color: "#e2e8f0" }}>{String(secVal)}</strong>
          </div>
        )}
      </div>
    );
  }

  if (widget.type === "asset-tree-panel") {
    const handleSelect = (node: AssetTreeNode) => {
      const targetScene = typeof node.attributes.scene3d_id === "string" ? node.attributes.scene3d_id : undefined;
      let focusCamera = null;
      for (const scene of config.scene3d.scenes) {
        const proxy = scene.spatialProxies.find((p) => p.entityId === node.id);
        if (proxy) {
          focusCamera = proxy.focusCamera ?? scene.camera;
          focusEntityFrom2D(node.id, targetScene ?? scene.id, focusCamera);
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

  if (widget.type === "ess-soc-gauge") {
    const bms = telemetry["dev-bms-001"] ?? {};
    const inv = telemetry["dev-inv-001"] ?? {};
    const soc = typeof bms.ess_soc_pct?.value === "number" ? bms.ess_soc_pct.value : 0;
    const temp = inv.inverter_temp_c?.value;
    const alarm = bms.alarm_active?.value === true || inv.alarm_active?.value === true;

    return (
      <div style={{ height: "100%", padding: 12, borderRadius: 8, background: "#0f172a", border: `1px solid ${alarm ? "#ef4444" : "rgba(148,163,184,0.22)"}` }}>
        <div style={{ fontSize: 12, color: "#94a3b8", marginBottom: 8 }}>{widget.title}</div>
        <div style={{ fontSize: 24, fontWeight: 700, color: "#34d399" }}>{soc.toFixed(1)}% SOC</div>
        <div style={{ width: "100%", height: 10, background: "#1e293b", borderRadius: 5, margin: "8px 0 12px" }}>
          <div style={{ width: `${Math.min(100, Math.max(0, soc))}%`, height: "100%", background: "#10b981", borderRadius: 5, transition: "width 0.3s" }} />
        </div>
        <div style={{ fontSize: 12, color: "#cbd5e1" }}>逆变器温度：{temp !== undefined ? `${temp} °C` : "--"}</div>
        <div style={{ fontSize: 12, marginTop: 6, color: alarm ? "#f87171" : "#4ade80", fontWeight: 600 }}>
          运行状态：{alarm ? "⚠ 存在活动告警（点击 3D 代理查看）" : "● 正常运行"}
        </div>
      </div>
    );
  }

  // Generic declarative fallback for timeseries-line-chart / alarm-list-panel
  return (
    <div style={{ height: "100%", padding: 12, borderRadius: 8, background: "#0f172a", border: "1px solid rgba(148,163,184,0.22)", overflowY: "auto" }}>
      <div style={{ fontSize: 12, color: "#94a3b8", marginBottom: 8 }}>{widget.title}</div>
      {boundEntityIds.map((eid) => {
        const kv = telemetry[eid] ?? {};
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
            <div style={{ fontWeight: 600, marginBottom: 2 }}>{eid}</div>
            <div style={{ color: "#94a3b8", fontSize: 11 }}>
              {Object.entries(kv)
                .map(([k, v]) => `${k}: ${String(v.value)}`)
                .join(" | ") || "等待遥测数据..."}
            </div>
          </div>
        );
      })}
    </div>
  );
}
