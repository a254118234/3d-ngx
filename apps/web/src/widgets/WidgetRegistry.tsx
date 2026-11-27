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
 * 100% Declarative Semantic-Role Widget Registry for 3d-ngx (ThingsBoard Aligned, Pure Heat Pump Focus):
 * Renders standard plant power, cluster thermal, hydronic ΔT, antifreeze, compressor/VFD, and manual fault-code cards.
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

  const strVal = (eid: string | undefined, key: string): string => {
    if (!eid) return "";
    const raw = telemetry[eid]?.[key]?.value;
    return raw !== undefined && raw !== null ? String(raw) : "";
  };

  if (widget.type === "power-quality-overview") {
    const meterId = resolveRoleIds("inlet_meter")[0] ?? boundEntityIds[0];
    const chillerIds = resolveRoleIds("heat_pump_units");
    const totalKw = numVal(meterId, "active_power_kw") || numVal(meterId, "load_power_kw") || numVal(meterId, "power_total");
    const hvacKw = chillerIds.reduce((a, id) => a + (numVal(id, "system_power_kw") || numVal(id, "power_total")), 0);
    const hasHvac = (widget.roleBindings ?? []).includes("heat_pump_units") && chillerIds.length > 0;
    const pf = meterId ? telemetry[meterId]?.power_factor?.value : undefined;
    const freq = meterId ? telemetry[meterId]?.frequency_hz?.value : undefined;
    const unbal = numVal(meterId, "voltage_unbalance_pct");
    const demand = numVal(meterId, "realtime_demand_kw");
    const totalMwh = (numVal(meterId, "active_energy_kwh") || numVal(meterId, "total_energy_kwh")) / 1000;
    const meterDisplay = (meterId && runtimeCtx?.devices[meterId]?.displayName) || "冷热站总进线";

    return (
      <div style={CARD_GLASS_STYLE}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "#cbd5e1", marginBottom: 8 }}>
          <strong>{widget.title}</strong>
          <span style={{ color: "#38bdf8", fontSize: 11 }}>{meterDisplay}</span>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <div>
            <div style={{ fontSize: 11, color: "#94a3b8" }}>冷热站总有功</div>
            <div style={{ fontSize: 17, fontWeight: 700, color: "#38bdf8" }}>{totalKw.toFixed(1)} kW</div>
          </div>
          <div>
            <div style={{ fontSize: 11, color: "#94a3b8" }}>{hasHvac ? "热泵群总功率" : "实时用电需量"}</div>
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
            <div style={{ fontSize: 11, color: "#94a3b8" }}>累计耗电量</div>
            <div style={{ fontSize: 14, fontWeight: 700, color: "#fbbf24" }}>{totalMwh > 0 ? `${totalMwh.toFixed(1)} MWh` : "--"}</div>
          </div>
        </div>
        <div style={{ marginTop: 8, fontSize: 11, color: unbal > 2.0 ? "#f87171" : "#4ade80" }}>
          供电三相电压不平衡度：{unbal.toFixed(2)}%（热泵手册 §7.2 限值 &lt; 2.0%）
        </div>
      </div>
    );
  }

  if (widget.type === "hvac-hydronic-envelope-card") {
    const chillerIds = resolveRoleIds("heat_pump_units");
    const dts = chillerIds.map((id) => numVal(id, "water_delta_t_c")).filter((v) => v > 0);
    const dps = chillerIds.map((id) => numVal(id, "water_pressure_drop_kpa")).filter((v) => v > 0);
    const avgDt = dts.length ? dts.reduce((a, b) => a + b, 0) / dts.length : 0;
    const avgDp = dps.length ? dps.reduce((a, b) => a + b, 0) / dps.length : 0;
    const mode = numVal(chillerIds[0], "sys_mode") || numVal(chillerIds[0], "system_mode");
    const outTemp = numVal(chillerIds[0], "water_out_temp") || numVal(chillerIds[0], "outlet_water_temp_c");
    const dtOk = avgDt === 0 || (avgDt >= 2.8 && avgDt <= 8.0);
    const dpOk = avgDp === 0 || (avgDp >= 40.0 && avgDp <= 85.0);

    return (
      <div style={CARD_GLASS_STYLE}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "#cbd5e1", marginBottom: 8 }}>
          <strong>{widget.title}</strong>
          <span style={{ fontSize: 11, color: "#38bdf8" }}>{mode === 1 ? "制热 30~60°C" : "制冷 5~20°C"}</span>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <div>
            <div style={{ fontSize: 11, color: "#94a3b8" }}>平均进出水温差 ΔT</div>
            <div style={{ fontSize: 17, fontWeight: 700, color: dtOk ? "#4ade80" : "#f87171" }}>
              {avgDt > 0 ? `${avgDt.toFixed(2)} °C` : "--"}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 11, color: "#94a3b8" }}>板换水侧压降</div>
            <div style={{ fontSize: 17, fontWeight: 700, color: dpOk ? "#38bdf8" : "#fbbf24" }}>
              {avgDp > 0 ? `${avgDp.toFixed(1)} kPa` : "--"}
            </div>
          </div>
        </div>
        <div style={{ marginTop: 8, fontSize: 11, color: "#94a3b8", lineHeight: 1.4 }}>
          出水 {outTemp > 0 ? `${outTemp.toFixed(1)}°C` : "--"} · 规范包络：ΔT 2.8~8.0°C（稳态 3~7°C）· 压降 40~85kPa（滤网预警 WP804）
        </div>
      </div>
    );
  }

  if (widget.type === "hvac-antifreeze-guard-card") {
    const chillerIds = resolveRoleIds("heat_pump_units");
    const envId = resolveRoleIds("env_sensor")[0];
    const margins = chillerIds.map((id) => numVal(id, "antifreeze_margin_c")).filter((v) => v !== 0);
    const minMargin = margins.length ? Math.min(...margins) : 11.0;
    const glycol = numVal(chillerIds[0], "glycol_pct");
    const amb = numVal(envId, "ambient_temp_c") || numVal(chillerIds[0], "ambient_temp") || 24.0;
    const freezePt = glycol >= 40 ? -23 : glycol >= 30 ? -15 : glycol >= 20 ? -9 : glycol >= 10 ? -4 : 0;

    return (
      <div style={CARD_GLASS_STYLE}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "#cbd5e1", marginBottom: 8 }}>
          <strong>{widget.title}</strong>
          <span style={{ fontSize: 11, color: minMargin < 5 ? "#f87171" : "#4ade80" }}>裕度 {minMargin.toFixed(1)}K</span>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, fontSize: 11 }}>
          <div>
            <div style={{ color: "#94a3b8" }}>乙二醇浓度 / 冰点</div>
            <div style={{ fontSize: 15, fontWeight: 700, color: "#38bdf8" }}>{glycol.toFixed(0)}% ({freezePt}°C)</div>
          </div>
          <div>
            <div style={{ color: "#94a3b8" }}>室外环境干球温度</div>
            <div style={{ fontSize: 15, fontWeight: 700, color: "#fbbf24" }}>{amb.toFixed(1)} °C</div>
          </div>
        </div>
        <div style={{ marginTop: 7, fontSize: 10.5, color: minMargin < 5 ? "#fca5a5" : "#94a3b8" }}>
          {minMargin < 5 ? "⚠ 逼近 WT787/RT831 防冻红线：严禁拉闸断电，立即核查水泵联锁！" : "● 满足手册 §8.6 防冻要求（冬季停机请保持主电源与伴热带常通）"}
        </div>
      </div>
    );
  }

  if (widget.type === "compressor-refrigerant-card") {
    const chillerIds = resolveRoleIds("heat_pump_units");
    const maxDisT = chillerIds.length ? Math.max(...chillerIds.map((id) => numVal(id, "discharge_temp_c"))) : 0;
    const maxDisP = chillerIds.length ? Math.max(...chillerIds.map((id) => numVal(id, "discharge_pressure_kpa"))) : 0;
    const avgSucP = chillerIds.length ? chillerIds.reduce((a, id) => a + numVal(id, "suction_pressure_kpa"), 0) / chillerIds.length : 0;
    const maxIpm = chillerIds.length ? Math.max(...chillerIds.map((id) => numVal(id, "ipm_temp_c"))) : 0;
    const hpMargin = Math.max(0, 4200 - maxDisP);

    return (
      <div style={CARD_GLASS_STYLE}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "#cbd5e1", marginBottom: 8 }}>
          <strong>{widget.title}</strong>
          <span style={{ fontSize: 11, color: "#94a3b8" }}>R410A · 高压限值 4200kPa</span>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <div>
            <div style={{ fontSize: 11, color: "#94a3b8" }}>最高排气压力 (裕度 {hpMargin.toFixed(0)})</div>
            <div style={{ fontSize: 15, fontWeight: 700, color: maxDisP >= 4050 ? "#f87171" : "#38bdf8" }}>
              {maxDisP > 0 ? `${maxDisP.toFixed(0)} kPa` : "--"}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 11, color: "#94a3b8" }}>平均吸气压力</div>
            <div style={{ fontSize: 15, fontWeight: 700, color: "#60a5fa" }}>
              {avgSucP > 0 ? `${avgSucP.toFixed(0)} kPa` : "--"}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 11, color: "#94a3b8" }}>最高排气温度 (≤96°C)</div>
            <div style={{ fontSize: 15, fontWeight: 700, color: maxDisT > 96 ? "#f87171" : "#fb923c" }}>
              {maxDisT > 0 ? `${maxDisT.toFixed(1)} °C` : "--"}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 11, color: "#94a3b8" }}>驱动 IPM 温升 (≤98°C)</div>
            <div style={{ fontSize: 15, fontWeight: 700, color: maxIpm > 98 ? "#f87171" : "#4ade80" }}>
              {maxIpm > 0 ? `${maxIpm.toFixed(1)} °C` : "--"}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (widget.type === "manual-fault-diagnostic-card") {
    const chillerIds = resolveRoleIds("heat_pump_units");
    const faultUnitId = chillerIds.find((id) => {
      const c = strVal(id, "alarm_code");
      return Boolean(c && c !== "NONE");
    });
    const liveCode = faultUnitId ? strVal(faultUnitId, "alarm_code") : "";
    const previewCode = String(widget.props.defaultPreviewCode ?? "SW754");
    const code = liveCode || previewCode;
    const entry = runtimeCtx?.alarmCatalog?.[code];
    const devLabel = faultUnitId ? runtimeCtx?.devices[faultUnitId]?.displayName : null;

    return (
      <div style={CARD_GLASS_STYLE}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "#cbd5e1", marginBottom: 6 }}>
          <strong>{widget.title}</strong>
          <span style={{ fontSize: 10.5, color: liveCode ? "#f87171" : "#38bdf8" }}>
            {liveCode ? `⚠ 实时 [${code}]` : `📖 预案 [${code}]`}
          </span>
        </div>
        <div style={{ background: "rgba(15,23,42,0.68)", borderRadius: 8, padding: "7px 9px", fontSize: 11, lineHeight: 1.45 }}>
          <div style={{ fontWeight: 700, color: "#f8fafc" }}>
            {devLabel ? `${devLabel} · ` : ""}{entry?.desc ?? "高压保护开关动作"}
          </div>
          <div style={{ color: "#94a3b8", marginTop: 3 }}>根因：{entry?.analysis ?? "翅片冷凝盘管积尘或轴流风机风量不足"}</div>
          <div style={{ color: "#7dd3fc", marginTop: 3 }}>处置：{entry?.solution ?? "低压逆气流冲洗翅片，等待60s后执行 Modbus 40057 复位"}</div>
          <div style={{ color: "#64748b", fontSize: 10, marginTop: 3 }}>
            依据：{entry?.docRef ?? "风冷热泵手册 §18"} · 复位寄存器：{entry?.modbusResetReg ?? "40057"}
          </div>
        </div>
        {faultUnitId && onOpenDeviceDrawer && (
          <button
            type="button"
            onClick={() => onOpenDeviceDrawer(faultUnitId)}
            style={{ marginTop: 6, width: "100%", background: "#dc2626", color: "#fff", border: "none", borderRadius: 6, padding: "5px 8px", fontSize: 11, cursor: "pointer" }}
          >
            打开 {devLabel} 控台执行远程复位 →
          </button>
        )}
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
      const v = numVal(m.id, "system_power_kw") || numVal(m.id, "power_total");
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
    const outTemps = chillerIds.map((id) => numVal(id, "water_out_temp") || numVal(id, "outlet_water_temp_c")).filter((v) => v > 0);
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
              平均板换出水温度：<strong style={{ color: "#60a5fa" }}>{avgOut > 0 ? `${avgOut.toFixed(1)} °C` : "--"}</strong>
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
