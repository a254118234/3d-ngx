import { useEffect, useMemo, useRef } from "react";
import type { Scene3DConfig, Scene3DItem } from "../core/schema";
import type { DashboardRuntimeContext } from "../core/vfsClient";
import { PlayCanvas3DGSEngine } from "../engines/playcanvas3dgsEngine";
import { useStudioBusStore } from "../stores/useStudioBusStore";

interface PlayCanvasViewportProps {
  scene3d: Scene3DConfig;
  runtimeCtx?: DashboardRuntimeContext | null;
  onNavigateDashboard?: (targetDashboardId: string, label: string) => void;
}

export function PlayCanvasViewport({ scene3d, runtimeCtx, onNavigateDashboard }: PlayCanvasViewportProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<PlayCanvas3DGSEngine | null>(null);
  const runtimeCtxRef = useRef(runtimeCtx);
  runtimeCtxRef.current = runtimeCtx;
  const onNavRef = useRef(onNavigateDashboard);
  onNavRef.current = onNavigateDashboard;

  const activeSceneId = useStudioBusStore((s) => s.activeSceneId);
  const selectedEntityId = useStudioBusStore((s) => s.selectedEntityId);
  const focusCamera = useStudioBusStore((s) => s.focusCamera);
  const telemetry = useStudioBusStore((s) => s.telemetry);
  const selectEntityFrom3D = useStudioBusStore((s) => s.selectEntityFrom3D);
  const setLruCachedScenes = useStudioBusStore((s) => s.setLruCachedScenes);

  const activeScene: Scene3DItem | undefined = useMemo(
    () => scene3d.scenes.find((s) => s.id === activeSceneId) ?? scene3d.scenes[0],
    [scene3d.scenes, activeSceneId],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const engine = new PlayCanvas3DGSEngine(
      canvas,
      scene3d.lruMaxScenes,
      (proxy) => {
        if (proxy.onClickAction?.type === "navigate_dashboard" && proxy.onClickAction.targetDashboardId) {
          onNavRef.current?.(proxy.onClickAction.targetDashboardId, proxy.label);
          return;
        }
        selectEntityFrom3D(proxy.entityId, proxy.focusCamera ?? null);
      },
      (nodeName) => {
        if (/^Bldg_(HVAC|HYD)/i.test(nodeName)) {
          onNavRef.current?.("inst-sx5h-chiller", "山西省第五人民医院 · 风冷热泵冷热机柜组");
          return;
        }
        const ctx = runtimeCtxRef.current;
        if (!ctx) return;
        if (/^[1-9]$/.test(nodeName)) {
          const idx = Number(nodeName) - 1;
          const unitList = ctx.roles["heat_pump_units"] ?? [];
          const picked = unitList[idx] ?? unitList[0];
          if (picked) selectEntityFrom3D(picked.id, null);
        } else if (nodeName.startsWith("立式管道离心泵")) {
          const pumpList = ctx.roles["circulation_pumps"] ?? [];
          const picked = nodeName.includes("_2") ? pumpList[1] ?? pumpList[0] : pumpList[0];
          if (picked) selectEntityFrom3D(picked.id, null);
        } else if (nodeName.startsWith("PLC控制柜")) {
          const meter = ctx.roles["inlet_meter"]?.[0];
          if (meter) selectEntityFrom3D(meter.id, null);
        }
      },
    );
    engineRef.current = engine;
    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, [scene3d.lruMaxScenes, selectEntityFrom3D]);

  useEffect(() => {
    if (!engineRef.current || !activeScene) return;
    const cached = engineRef.current.loadScene(activeScene);
    setLruCachedScenes(cached);
  }, [activeScene, setLruCachedScenes]);

  useEffect(() => {
    if (engineRef.current && focusCamera) {
      engineRef.current.flyTo(focusCamera);
    }
  }, [focusCamera]);

  useEffect(() => {
    if (!engineRef.current) return;
    const alarmed = new Set<string>();
    for (const [eid, kv] of Object.entries(telemetry)) {
      if (kv.alarm_active?.value === true) {
        alarmed.add(eid);
      }
    }
    engineRef.current.updateHighlights(selectedEntityId, alarmed);

    // Sync live running state of heat-pump units to 1#~9# GLB axial fan rotors
    const units = runtimeCtx?.roles["heat_pump_units"] ?? [];
    if (units.length > 0) {
      const runMap = new Map<number, boolean>();
      for (let m = 1; m <= 9; m += 1) {
        const dev = units[(m - 1) % units.length];
        if (!dev) continue;
        const kv = telemetry[dev.id];
        const runVal = kv?.running?.value;
        const sysVal = kv?.sys_run_state?.value;
        const isRun =
          typeof sysVal === "number"
            ? sysVal === 2 || sysVal === 5 || sysVal === 6 || sysVal === 7
            : runVal !== false;
        runMap.set(m, isRun);
      }
      engineRef.current.syncEquipmentTelemetry(runMap);
    }
  }, [selectedEntityId, telemetry, runtimeCtx]);

  return (
    <div style={{ position: "relative", width: "100%", height: "100%", background: "#0b1220", borderRadius: 8, overflow: "hidden" }}>
      <canvas ref={canvasRef} style={{ width: "100%", height: "100%", display: "block", cursor: "pointer" }} />

      {/* Dynamic Business Overlays (No top switcher bar) */}
      {activeScene && (
        <div
          style={{
            position: "absolute",
            bottom: 10,
            left: 10,
            right: 10,
            display: "flex",
            gap: 8,
            flexWrap: "wrap",
            pointerEvents: "none",
          }}
        >
          {activeScene.overlays.map((ov) => {
            const val = telemetry[ov.entityId]?.[ov.telemetryKey]?.value;
            const isAlarm = telemetry[ov.entityId]?.alarm_active?.value === true;
            return (
              <div
                key={ov.id}
                style={{
                  padding: "6px 10px",
                  borderRadius: 6,
                  background: isAlarm ? "rgba(220,38,38,0.88)" : "rgba(15,23,42,0.86)",
                  border: `1px solid ${isAlarm ? "#f87171" : "rgba(148,163,184,0.35)"}`,
                  color: "#f8fafc",
                  fontSize: 12,
                }}
              >
                <span style={{ opacity: 0.8 }}>{ov.label}：</span>
                <strong>{val !== undefined ? `${val} ${ov.unit}` : "--"}</strong>
                {isAlarm && <span style={{ marginLeft: 6, fontWeight: 700 }}>[告警]</span>}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
