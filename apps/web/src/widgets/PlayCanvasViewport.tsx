import { useEffect, useMemo, useRef } from "react";
import type { Scene3DConfig, Scene3DItem } from "../core/schema";
import { PlayCanvas3DGSEngine } from "../engines/playcanvas3dgsEngine";
import { useStudioBusStore } from "../stores/useStudioBusStore";

interface PlayCanvasViewportProps {
  scene3d: Scene3DConfig;
}

export function PlayCanvasViewport({ scene3d }: PlayCanvasViewportProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<PlayCanvas3DGSEngine | null>(null);

  const activeSceneId = useStudioBusStore((s) => s.activeSceneId);
  const selectedEntityId = useStudioBusStore((s) => s.selectedEntityId);
  const focusCamera = useStudioBusStore((s) => s.focusCamera);
  const telemetry = useStudioBusStore((s) => s.telemetry);
  const lruCachedScenes = useStudioBusStore((s) => s.lruCachedScenes);
  const selectEntityFrom3D = useStudioBusStore((s) => s.selectEntityFrom3D);
  const switchScene = useStudioBusStore((s) => s.switchScene);
  const setLruCachedScenes = useStudioBusStore((s) => s.setLruCachedScenes);

  const activeScene: Scene3DItem | undefined = useMemo(
    () => scene3d.scenes.find((s) => s.id === activeSceneId) ?? scene3d.scenes[0],
    [scene3d.scenes, activeSceneId],
  );

  // Initialize PlayCanvas engine once
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const engine = new PlayCanvas3DGSEngine(canvas, scene3d.lruMaxScenes, (proxy) => {
      selectEntityFrom3D(proxy.entityId, proxy.focusCamera ?? null);
    });
    engineRef.current = engine;
    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, [scene3d.lruMaxScenes, selectEntityFrom3D]);

  // Switch scene + update LRU cache state
  useEffect(() => {
    if (!engineRef.current || !activeScene) return;
    const cached = engineRef.current.loadScene(activeScene);
    setLruCachedScenes(cached);
  }, [activeScene, setLruCachedScenes]);

  // 2D -> 3D camera fly-to
  useEffect(() => {
    if (engineRef.current && focusCamera) {
      engineRef.current.flyTo(focusCamera);
    }
  }, [focusCamera]);

  // Update alarm & selection highlights from live telemetry
  useEffect(() => {
    if (!engineRef.current) return;
    const alarmed = new Set<string>();
    for (const [eid, kv] of Object.entries(telemetry)) {
      if (kv.alarm_active?.value === true) {
        alarmed.add(eid);
      }
    }
    engineRef.current.updateHighlights(selectedEntityId, alarmed);
  }, [selectedEntityId, telemetry]);

  return (
    <div style={{ position: "relative", width: "100%", height: "100%", background: "#0b1220", borderRadius: 8, overflow: "hidden" }}>
      <canvas ref={canvasRef} style={{ width: "100%", height: "100%", display: "block", cursor: "pointer" }} />

      {/* Scene Switcher + LRU indicator */}
      <div
        style={{
          position: "absolute",
          top: 10,
          left: 10,
          display: "flex",
          gap: 6,
          flexWrap: "wrap",
          alignItems: "center",
        }}
      >
        {scene3d.scenes.map((s) => (
          <button
            key={s.id}
            onClick={() => switchScene(s.id)}
            style={{
              padding: "4px 10px",
              borderRadius: 6,
              border: "1px solid rgba(56,189,248,0.45)",
              background: s.id === activeScene?.id ? "#0284c7" : "rgba(15,23,42,0.82)",
              color: "#f8fafc",
              fontSize: 12,
              cursor: "pointer",
            }}
          >
            {s.name}
          </button>
        ))}
        <span style={{ fontSize: 11, color: "#94a3b8", background: "rgba(15,23,42,0.8)", padding: "3px 8px", borderRadius: 4 }}>
          3DGS LRU ({lruCachedScenes.length}/{scene3d.lruMaxScenes})
        </span>
      </div>

      {/* Dynamic Business Overlays */}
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
