import type { DashboardConfig, WidgetConfig } from "../core/schema";
import type { AlarmRecord, AssetTreeNode, DashboardRuntimeContext, RuntimeDeviceMeta } from "../core/vfsClient";
import { useStudioBusStore } from "../stores/useStudioBusStore";
import { PlayCanvasViewport } from "./PlayCanvasViewport";

interface WidgetRenderProps {
  widget: WidgetConfig;
  config: DashboardConfig;
  assetTree: AssetTreeNode[];
  runtimeCtx?: DashboardRuntimeContext | null;
  alarms?: AlarmRecord[];
  trendHistory?: Array<{ load: number; hvac: number }>;
  onOpenDeviceDrawer?: (deviceId: string) => void;
  onAckAlarm?: (alarmId: string) => void;
  onClearAlarm?: (alarmId: string) => void;
}

const CARD_GLASS_STYLE = {
  padding: "11px 13px",
  borderRadius: 12,
  background: "rgba(7, 15, 30, 0.56)",
  backdropFilter: "blur(14px)",
  border: "1px solid rgba(56, 189, 248, 0.24)",
  boxShadow: "0 8px 28px rgba(0, 0, 0, 0.35)",
} as const;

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
 * 100% Declarative Semantic-Role Widget Registry for 3d-ngx:
 * Renders all 8 standard energy/HVAC/PQ/alarm/control cards with ZERO hardcoded device IDs.
 */
export function WidgetRenderer({
  widget,
  config,
  assetTree,
  runtimeCtx,
  alarms = [],
  trendHistory = [],
  onOpenDeviceDrawer,
  onAckAlarm,
  onClearAlarm,
}: WidgetRenderProps) {
  const telemetry = useStudioBusStore((s) => s.telemetry);
  const selectedEntityId = useStudioBusStore((s) => s.selectedEntityId);
  const focusEntityFrom2D = useStudioBusStore((s) => s.focusEntityFrom2D);

  if (widget.type === "playcanvas-viewport") {
    return <PlayCanvasViewport scene3d={config.scene3d} />;
  }

  const resolveRoleIds = (roleName: string): string[] => {
    const fromCtx = runtimeCtx?.roles[roleName]?.map((d) => d.id) ?? [];
    if (fromCtx.length > 0) return fromCtx;
    return config.dataSources.roleBindings?.[roleName] ?? [];
  };

  const roleIds = (widget.roleBindings ?? []).flatMap((r) => resolveRoleIds(r));
  const dsEntityIds = widget.dataSourceIds
    .map((dsId) => config.dataSources.realBindings.find((b) => b.id === dsId)?.entityId)
    .filter((id): id is string => Boolean(id));
  const boundEntityIds = Array.from(new Set([...roleIds, ...dsEntityIds]));

  const numVal = (eid: string | undefined, key: string): number => {
    if (!eid) return 0;
    const raw = telemetry[eid]?.[key]?.value;
    return typeof raw === "number" ? raw : 0;
  };

  if (widget.type === "power-quality-overview") {
    const meterId = resolveRoleIds("inlet_meter")[0] ?? boundEntityIds[0];
    const chillerIds = resolveRoleIds("heat_pump_units");
    const totalKw = numVal(meterId, "active_power_kw") || numVal(meterId, "load_power_kw");
    const hvacKw = chillerIds.reduce((a, id) => a + numVal(id, "system_power_kw"), 0);
    const hasHvac = (widget.roleBindings ?? []).includes("heat_pump_units") && chillerIds.length > 0;
    const pf = meterId ? telemetry[meterId]?.power_factor?.value : undefined;
    const freq = meterId ? telemetry[meterId]?.frequency_hz?.value : undefined;
    const unbal = numVal(meterId, "voltage_unbalance_pct");
    const thdu = numVal(meterId, "voltage_thd_pct");
    const demand = numVal(meterId, "realtime_demand_kw");
    const totalMwh = (numVal(meterId, "active_energy_kwh") || numVal(meterId, "total_energy_kwh")) / 1000;
    const meterDisplay = (meterId && runtimeCtx?.devices[meterId]?.displayName) || "总进线";

    return (
      <div style={CARD_GLASS_STYLE}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "#cbd5e1", marginBottom: 8 }}>
          <strong>{widget.title}</strong>
          <span style={{ color: "#38bdf8", fontSize: 11 }}>{meterDisplay}</span>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <div>
            <div style={{ fontSize: 11, color: "#94a3b8" }}>总有功功率</div>
            <div style={{ fontSize: 17, fontWeight: 700, color: "#38bdf8" }}>{totalKw.toFixed(1)} kW</div>
          </div>
          <div>
            <div style={{ fontSize: 11, color: "#94a3b8" }}>{hasHvac ? "冷热源总功率" : "实时需量"}</div>
            <div style={{ fontSize: 17, fontWeight: 700, color: "#4ade80" }}>
              {(hasHvac ? hvacKw : demand).toFixed(1)} kW
            </div>
          </div>
          <div>
            <div style={{ fontSize: 11, color: "#94a3b8" }}>频率 / 功率因数</div>
            <div style={{ fontSize: 13, fontWeight: 600, color: "#c084fc" }}>
              {freq !== undefined ? `${String(freq)}Hz / ` : ""}{pf !== undefined ? String(pf) : "--"}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 11, color: "#94a3b8" }}>累计有功电能</div>
            <div style={{ fontSize: 14, fontWeight: 700, color: "#fbbf24" }}>{totalMwh > 0 ? `${totalMwh.toFixed(1)} MWh` : "--"}</div>
          </div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, marginTop: 8, fontSize: 11 }}>
          <div style={{ color: unbal > 2 ? "#f87171" : "#4ade80" }}>不平衡度：{unbal.toFixed(2)}%</div>
          <div style={{ color: thdu > 5 ? "#f87171" : "#4ade80" }}>谐波 THDu：{thdu.toFixed(2)}%</div>
        </div>
      </div>
    );
  }

  if (widget.type === "three-phase-balance-card") {
    const meterId = resolveRoleIds("inlet_meter")[0];
    return (
      <div style={CARD_GLASS_STYLE}>
        <div style={{ fontSize: 12, fontWeight: 600, color: "#cbd5e1", marginBottom: 8 }}>{widget.title}</div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6, fontSize: 11 }}>
          {[
            { lbl: "A相", u: numVal(meterId, "ua_v"), i: numVal(meterId, "ia_a"), col: "#38bdf8" },
            { lbl: "B相", u: numVal(meterId, "ub_v"), i: numVal(meterId, "ib_a"), col: "#4ade80" },
            { lbl: "C相", u: numVal(meterId, "uc_v"), i: numVal(meterId, "ic_a"), col: "#fbbf24" },
          ].map((p) => (
            <div key={p.lbl} style={{ background: "rgba(15,23,42,0.5)", padding: 6, borderRadius: 6 }}>
              <div style={{ color: "#94a3b8" }}>{p.lbl}</div>
              <div style={{ fontWeight: 700, color: p.col }}>{p.u.toFixed(1)}V</div>
              <div style={{ color: "#cbd5e1" }}>{p.i.toFixed(1)}A</div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (widget.type === "load-trend-chart") {
    const pts = trendHistory;
    const maxV = pts.length > 0 ? Math.max(300, ...pts.map((p) => Math.max(p.load, p.hvac))) : 300;
    const toPath = (key: "load" | "hvac") =>
      pts
        .map((p, idx) => {
          const x = pts.length > 1 ? (idx / (pts.length - 1)) * 246 + 7 : 7;
          const y = 92 - (p[key] / maxV) * 70;
          return `${idx === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(" ");

    return (
      <div style={CARD_GLASS_STYLE}>
        <div style={{ fontSize: 12, fontWeight: 600, color: "#cbd5e1", marginBottom: 6 }}>{widget.title}</div>
        <svg width="100%" height="98" viewBox="0 0 260 98">
          {pts.length >= 2 ? (
            <>
              <path d={toPath("load")} fill="none" stroke="#38bdf8" strokeWidth="2" />
              <path d={toPath("hvac")} fill="none" stroke="#4ade80" strokeWidth="2" />
            </>
          ) : (
            <text x="130" y="52" textAnchor="middle" fill="#64748b" fontSize="11">
              正在采集实时趋势...
            </text>
          )}
        </svg>
      </div>
    );
  }

  if (widget.type === "energy-breakdown-bars") {
    const meterId = resolveRoleIds("inlet_meter")[0];
    const totalLoad = numVal(meterId, "active_power_kw") || numVal(meterId, "load_power_kw");
    const chillerMetas = runtimeCtx?.roles["heat_pump_units"] ?? [];
    const bars: Array<{ label: string; val: number; color: string }> = [];
    if (meterId) bars.push({ label: "总进线", val: totalLoad, color: "#38bdf8" });
    const palette = ["#4ade80", "#fb923c", "#60a5fa", "#f472b6"];
    let subSum = 0;
    chillerMetas.forEach((m, idx) => {
      const v = numVal(m.id, "system_power_kw");
      subSum += v;
      bars.push({ label: m.displayName.slice(0, 6), val: v, color: palette[idx % palette.length] ?? "#4ade80" });
    });
    if (totalLoad > subSum) {
      bars.push({ label: "其他负荷", val: Math.max(0, totalLoad - subSum), color: "#c084fc" });
    }
    const maxBar = Math.max(200, ...bars.map((b) => b.val));

    return (
      <div style={CARD_GLASS_STYLE}>
        <div style={{ fontSize: 12, fontWeight: 600, color: "#cbd5e1", marginBottom: 8 }}>{widget.title}</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {bars.map((b) => (
            <div key={b.label} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11 }}>
              <span style={{ width: 54, color: "#cbd5e1", flexShrink: 0 }}>{b.label}</span>
              <div style={{ flex: 1, height: 10, background: "rgba(148,163,184,0.16)", borderRadius: 5, overflow: "hidden" }}>
                <div style={{ width: `${Math.min(100, (b.val / maxBar) * 100)}%`, height: "100%", background: b.color }} />
              </div>
              <span style={{ width: 46, textAlign: "right", fontWeight: 600 }}>{b.val.toFixed(0)}kW</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (widget.type === "hvac-cluster-overview" || widget.type === "load-rate-gauge") {
    const chillerIds = resolveRoleIds("heat_pump_units");
    const ratedKw = Number(runtimeCtx?.siteAttrs.ratedCoolingKw ?? 430);
    const totalCool = chillerIds.reduce((a, id) => a + numVal(id, "cooling_load_kw") + numVal(id, "heating_load_kw"), 0);
    const cops = chillerIds.map((id) => numVal(id, "cop")).filter((v) => v > 0);
    const avgCop = cops.length > 0 ? cops.reduce((a, b) => a + b, 0) / cops.length : 0;
    const outTemps = chillerIds.map((id) => numVal(id, "outlet_water_temp_c")).filter((v) => v > 0);
    const avgOut = outTemps.length > 0 ? outTemps.reduce((a, b) => a + b, 0) / outTemps.length : 0;
    const loadPct = Math.min(100, (totalCool / Math.max(1, ratedKw)) * 100);

    return (
      <div style={CARD_GLASS_STYLE}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "#cbd5e1", marginBottom: 8 }}>
          <strong>{widget.title}</strong>
          <span style={{ color: "#94a3b8", fontSize: 11 }}>{chillerIds.length}台 · 核定{ratedKw}kW</span>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <div>
            <div style={{ fontSize: 11, color: "#94a3b8" }}>群控总冷热量</div>
            <div style={{ fontSize: 17, fontWeight: 700, color: "#38bdf8" }}>{totalCool.toFixed(1)} kW</div>
          </div>
          <div>
            <div style={{ fontSize: 11, color: "#94a3b8" }}>均效 COP / 负载率</div>
            <div style={{ fontSize: 15, fontWeight: 700, color: "#4ade80" }}>
              {avgCop > 0 ? avgCop.toFixed(2) : "--"} ({loadPct.toFixed(0)}%)
            </div>
          </div>
          {widget.type === "hvac-cluster-overview" && (
            <div style={{ gridColumn: "1 / -1", fontSize: 11, color: "#94a3b8" }}>
              平均出水温度：<strong style={{ color: "#60a5fa" }}>{avgOut > 0 ? `${avgOut.toFixed(1)} °C` : "--"}</strong>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (widget.type === "alarm-ticker-card") {
    const scopedIds = new Set(Object.keys(runtimeCtx?.devices ?? {}));
    const activeAlarms = alarms.filter((a) => a.status.startsWith("ACTIVE") && (scopedIds.size === 0 || scopedIds.has(a.originator.id)));
    return (
      <div style={CARD_GLASS_STYLE}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "#cbd5e1", marginBottom: 8 }}>
          <strong>{widget.title}</strong>
          <span style={{ fontSize: 11, color: "#94a3b8" }}>{activeAlarms.length} 条</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 145, overflowY: "auto" }}>
          {activeAlarms.length > 0 ? (
            activeAlarms.map((a) => (
              <div key={a.id} style={{ background: "rgba(15,23,42,0.7)", border: "1px solid #ef4444", borderRadius: 6, padding: "6px 8px", fontSize: 11 }}>
                <div style={{ fontWeight: 700, color: "#f87171" }}>[{a.type}] {a.originatorName}</div>
                <div style={{ color: "#cbd5e1", margin: "2px 0 4px" }}>{a.details?.message ?? a.type}</div>
                <div style={{ display: "flex", gap: 6 }}>
                  {a.status === "ACTIVE_UNACK" && onAckAlarm && (
                    <button type="button" onClick={() => onAckAlarm(a.id)} style={{ background: "#0284c7", color: "#fff", border: "none", borderRadius: 4, padding: "2px 7px", fontSize: 10, cursor: "pointer" }}>
                      确认
                    </button>
                  )}
                  {onClearAlarm && (
                    <button type="button" onClick={() => onClearAlarm(a.id)} style={{ background: "#16a34a", color: "#fff", border: "none", borderRadius: 4, padding: "2px 7px", fontSize: 10, cursor: "pointer" }}>
                      复位
                    </button>
                  )}
                </div>
              </div>
            ))
          ) : (
            <div style={{ fontSize: 11, color: "#4ade80" }}>● 当前区域无活跃设备告警</div>
          )}
        </div>
      </div>
    );
  }

  if (widget.type === "controlled-devices-card") {
    const rolesToList = widget.roleBindings && widget.roleBindings.length > 0 ? widget.roleBindings : Object.keys(runtimeCtx?.roles ?? {});
    const seen = new Set<string>();
    const devices: RuntimeDeviceMeta[] = [];
    for (const r of rolesToList) {
      for (const dev of runtimeCtx?.roles[r] ?? []) {
        if (!seen.has(dev.id) && dev.controllable) {
          seen.add(dev.id);
          devices.push(dev);
        }
      }
    }

    return (
      <div style={CARD_GLASS_STYLE}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "#cbd5e1", marginBottom: 8 }}>
          <strong>{widget.title}</strong>
          <span style={{ fontSize: 11, color: "#94a3b8" }}>{devices.length} 台</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 5, maxHeight: 165, overflowY: "auto" }}>
          {devices.map((d) => {
            const running = telemetry[d.id]?.running?.value !== false;
            return (
              <div
                key={d.id}
                onClick={() => {
                  focusEntityFrom2D(d.id);
                  onOpenDeviceDrawer?.(d.id);
                }}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "6px 8px",
                  borderRadius: 6,
                  background: "#111c33",
                  border: "1px solid #1e293b",
                  cursor: "pointer",
                  fontSize: 12,
                }}
              >
                <span>{d.displayName}</span>
                <span style={{ fontSize: 11, color: running ? "#4ade80" : "#94a3b8" }}>
                  {running ? "运行" : "停机"} · {d.capabilities.length}项能力 ⚙
                </span>
              </div>
            );
          })}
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
    const firstVal = values[0];
    const numericResult =
      firstVal !== undefined
        ? agg === "sum"
          ? values.reduce((a, b) => a + b, 0)
          : agg === "avg"
            ? values.reduce((a, b) => a + b, 0) / values.length
            : agg === "max"
              ? Math.max(...values)
              : firstVal
        : null;
    const displayVal = numericResult !== null ? numericResult.toFixed(Number(widget.props.precision ?? 1)) : "--";
    const firstTarget = targetIds[0];
    const isHighlighted = targetIds.includes(selectedEntityId ?? "");

    return (
      <div
        onClick={() => firstTarget && focusEntityFrom2D(firstTarget)}
        style={{
          ...CARD_GLASS_STYLE,
          border: `1px solid ${isHighlighted ? "#facc15" : "rgba(56,189,248,0.24)"}`,
          cursor: "pointer",
        }}
      >
        <div style={{ fontSize: 12, color: "#94a3b8", marginBottom: 4 }}>{widget.title}</div>
        <div style={{ fontSize: 22, fontWeight: 700, color: accent }}>
          {displayVal} <span style={{ fontSize: 12, color: "#cbd5e1" }}>{unit}</span>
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
      <div style={{ ...CARD_GLASS_STYLE, overflowY: "auto" }}>
        <div style={{ fontSize: 12, color: "#94a3b8", marginBottom: 8 }}>{widget.title}</div>
        {renderTreeNodes(assetTree, handleSelect, selectedEntityId)}
      </div>
    );
  }

  return (
    <div style={CARD_GLASS_STYLE}>
      <div style={{ fontSize: 12, color: "#94a3b8", marginBottom: 6 }}>{widget.title}</div>
      {boundEntityIds.map((eid) => (
        <div key={eid} style={{ fontSize: 11, color: "#cbd5e1" }}>
          {runtimeCtx?.devices[eid]?.displayName ?? eid}
        </div>
      ))}
    </div>
  );
}
