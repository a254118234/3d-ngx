import { useState } from "react";
import { studioApi, type AuthHeadersConfig, type DashboardRuntimeContext } from "../core/vfsClient";
import type { TelemetryValueMap } from "../stores/useStudioBusStore";

interface CapabilityControlDrawerProps {
  deviceId: string | null;
  runtimeCtx: DashboardRuntimeContext | null;
  telemetry: TelemetryValueMap;
  auth: AuthHeadersConfig;
  onClose: () => void;
  onTelemetryMutated: (deviceId: string, values: Record<string, { ts: number; value: unknown }>) => void;
  onAlarmReset?: () => void;
}

/**
 * Capability-Driven Bottom Slide-Up Device Control Drawer:
 * Renders metric chips & control actions strictly from `runtimeCtx.devices[deviceId].capabilities`
 * and `runtimeCtx.telemetryDict`, with zero hardcoded device IDs or model assumptions.
 */
export function CapabilityControlDrawer({
  deviceId,
  runtimeCtx,
  telemetry,
  auth,
  onClose,
  onTelemetryMutated,
  onAlarmReset,
}: CapabilityControlDrawerProps) {
  const [feedback, setFeedback] = useState<string>("");
  const [busy, setBusy] = useState<boolean>(false);

  if (!deviceId) return null;

  const devMeta = runtimeCtx?.devices[deviceId];
  const kv = telemetry[deviceId] ?? {};
  const tDict = runtimeCtx?.telemetryDict ?? {};
  const caps = new Set(devMeta?.capabilities ?? []);
  const spCfg = devMeta?.setpointConfig ?? { key: "cool_setpoint_c", step: 0.5, coolRange: [5, 25], heatRange: [30, 55] };
  const isRunning = kv.running?.value !== false;
  const displayName = devMeta?.displayName ?? deviceId;

  const primaryKeys =
    devMeta?.primaryKeys && devMeta.primaryKeys.length > 0
      ? devMeta.primaryKeys.filter((k) => kv[k] !== undefined)
      : Object.keys(kv).filter((k) => k !== "running" && k !== "alarm_active");

  const execRpc = async (method: string, params: Record<string, unknown>) => {
    setBusy(true);
    setFeedback("指令下发中...");
    try {
      const res = await studioApi.sendDeviceRpc(deviceId, method, params, auth);
      const ts = Date.now();
      const updates: Record<string, { ts: number; value: unknown }> = {
        running: { ts, value: res.running },
      };
      for (const [k, v] of Object.entries(res.latest ?? {})) {
        updates[k] = { ts, value: v };
      }
      onTelemetryMutated(deviceId, updates);
      setFeedback(
        method === "stop"
          ? "✓ 已停机"
          : method === "setSetpoint"
            ? `✓ 设定值已调至 ${String(params.setpoint_c)}°C`
            : "✓ 指令已生效",
      );
      if (method === "resetAlarm" && onAlarmReset) {
        onAlarmReset();
      }
    } catch (err) {
      setFeedback(`下发失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const curSpRaw = kv[spCfg.key]?.value;
  const curSp = typeof curSpRaw === "number" ? curSpRaw : 7.0;

  return (
    <div
      style={{
        position: "absolute",
        left: 308,
        right: 308,
        bottom: 14,
        zIndex: 25,
        background: "rgba(11, 18, 34, 0.95)",
        backdropFilter: "blur(12px)",
        border: "1px solid rgba(56, 189, 248, 0.55)",
        borderRadius: 12,
        padding: "14px 18px",
        boxShadow: "0 -10px 36px rgba(0, 0, 0, 0.65)",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <strong style={{ fontSize: 15, color: "#38bdf8" }}>⚡ {displayName}</strong>
          <span
            style={{
              fontSize: 11,
              padding: "2px 8px",
              borderRadius: 4,
              border: `1px solid ${isRunning ? "#16a34a" : "#475569"}`,
              color: isRunning ? "#4ade80" : "#94a3b8",
            }}
          >
            {isRunning ? "● 运行中" : "○ 已停机"}
          </span>
          <span style={{ fontSize: 11, color: "#94a3b8" }}>
            {devMeta?.type ?? "DEVICE"} · {(devMeta?.capabilities ?? []).join(" / ") || "只读监测"}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          style={{ background: "rgba(30,41,59,0.85)", color: "#e2e8f0", border: "1px solid #334155", borderRadius: 6, padding: "3px 10px", cursor: "pointer" }}
        >
          ✕
        </button>
      </div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10, maxHeight: 116, overflowY: "auto" }}>
        {primaryKeys.length > 0 ? (
          primaryKeys.map((k) => {
            const meta = tDict[k];
            const raw = kv[k]?.value;
            const valStr = typeof raw === "number" ? raw.toFixed(meta?.precision ?? 1) : String(raw ?? "--");
            return (
              <div key={k} style={{ background: "#0f172a", border: "1px solid #1e293b", borderRadius: 6, padding: "6px 10px", minWidth: 108 }}>
                <div style={{ fontSize: 11, color: "#94a3b8" }}>{meta?.label ?? k}</div>
                <div style={{ fontSize: 15, fontWeight: 700, color: "#f8fafc", marginTop: 2 }}>
                  {valStr} <span style={{ fontSize: 11, color: "#94a3b8" }}>{meta?.unit ?? ""}</span>
                </div>
              </div>
            );
          })
        ) : (
          <div style={{ fontSize: 12, color: "#94a3b8" }}>等待实时测点数据...</div>
        )}
      </div>

      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        {caps.has("start_stop") && (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => void execRpc("start", { running: true })}
              style={{ background: "#16a34a", color: "#fff", border: "none", borderRadius: 6, padding: "6px 14px", fontWeight: 600, cursor: "pointer" }}
            >
              ▶ 启动
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void execRpc("stop", { running: false })}
              style={{ background: "#dc2626", color: "#fff", border: "none", borderRadius: 6, padding: "6px 14px", fontWeight: 600, cursor: "pointer" }}
            >
              ■ 停止
            </button>
          </>
        )}
        {caps.has("mode_switch") && (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => void execRpc("setMode", { mode: 0 })}
              style={{ background: "#0284c7", color: "#fff", border: "none", borderRadius: 6, padding: "6px 10px", cursor: "pointer" }}
            >
              ❄ 制冷
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void execRpc("setMode", { mode: 1 })}
              style={{ background: "#d97706", color: "#fff", border: "none", borderRadius: 6, padding: "6px 10px", cursor: "pointer" }}
            >
              ☀ 制热
            </button>
          </>
        )}
        {caps.has("setpoint_adjust") && (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => void execRpc("setSetpoint", { setpoint_c: Number((curSp - spCfg.step).toFixed(1)) })}
              style={{ background: "#1e293b", color: "#f8fafc", border: "1px solid #334155", borderRadius: 6, padding: "6px 10px", cursor: "pointer" }}
            >
              -{spCfg.step}°C
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void execRpc("setSetpoint", { setpoint_c: Number((curSp + spCfg.step).toFixed(1)) })}
              style={{ background: "#1e293b", color: "#f8fafc", border: "1px solid #334155", borderRadius: 6, padding: "6px 10px", cursor: "pointer" }}
            >
              +{spCfg.step}°C
            </button>
          </>
        )}
        {caps.has("fault_reset") && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void execRpc("resetAlarm", {})}
            style={{ background: "#7c3aed", color: "#fff", border: "none", borderRadius: 6, padding: "6px 10px", cursor: "pointer" }}
          >
            ↺ 故障复位
          </button>
        )}
        {feedback && <span style={{ fontSize: 12, color: "#4ade80", marginLeft: 6 }}>{feedback}</span>}
      </div>
    </div>
  );
}
