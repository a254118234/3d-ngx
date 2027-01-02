import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  getAllTransitionAnimations,
  isCityDomain,
  readCachedTransitionConfig,
  resolveAnimationForTransition,
  writeCachedTransitionConfig,
  type TransitionAnimationSpec,
} from "../../services/transition/transition-registry";
import { startSciFiAssemblySfx } from "./sci-fi-sfx";
import { SmartAssemblyCanvas } from "./SmartAssemblyCanvas";
import { CityFogCanvas } from "./CityFogCanvas";
import styles from "./SciFiSceneTransition.module.css";

export type SciFiTransitionPhase = "dive" | "hold" | "reveal";
export type SciFiTransitionDirection = "drilldown" | "return";

const WARP_STORAGE_KEY = "idt-3d-ngx-scifi-warp-v2";
const ENTERED_ONCE_KEY = "idt-3d-ngx-entered-scenes-v1";
const WARP_TTL_MS = 15_000;

/** 天骄科技园的大屏直接进入运行态，不展示全屏过场。 */
const TIANJIAO_SCENE_IDS = new Set([
  "7ab70310-ef37-11f1-ab10-4ba0b32640cd",
  "e0fa36b0-04db-11f2-995e-4f5ac42be4fb",
]);

export function isTianjiaoScene(topologyId?: string | null, sceneName?: string | null): boolean {
  const id = String(topologyId || "").trim().toLowerCase();
  const label = `${id} ${String(sceneName || "")}`;
  return TIANJIAO_SCENE_IDS.has(id) || /天骄科技园|tianjiao/i.test(label);
}

export interface SciFiWarpState {
  fromTopologyId: string;
  toTopologyId: string;
  targetName: string;
  direction: SciFiTransitionDirection;
  animationId: string;
  durationMs: number;
  startedAt: number;
}

export function writePendingSciFiWarp(state: {
  fromTopologyId: string;
  toTopologyId: string;
  targetName: string;
  direction: SciFiTransitionDirection;
  animationId?: string;
  durationMs?: number;
}): SciFiWarpState | null {
  if (typeof window === "undefined") return null;
  if (isTianjiaoScene(state.fromTopologyId) || isTianjiaoScene(state.toTopologyId, state.targetName)) {
    try {
      window.sessionStorage.removeItem(WARP_STORAGE_KEY);
    } catch {
      // Ignore sessionStorage restrictions
    }
    return null;
  }
  const cfg = readCachedTransitionConfig();
  if (!cfg.enabled) return null;
  const spec = resolveAnimationForTransition(cfg, state.toTopologyId, state.targetName, state.animationId);
  const payload: SciFiWarpState = {
    fromTopologyId: state.fromTopologyId,
    toTopologyId: state.toTopologyId,
    targetName: state.targetName,
    direction: state.direction,
    animationId: spec.id,
    durationMs: state.durationMs ?? cfg.durationMs ?? 3000,
    startedAt: Date.now(),
  };
  try {
    window.sessionStorage.setItem(WARP_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore sessionStorage restrictions
  }
  return payload;
}

export function peekPendingSciFiWarp(toTopologyId?: string | null): SciFiWarpState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(WARP_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SciFiWarpState;
    if (!parsed || Date.now() - parsed.startedAt > WARP_TTL_MS) {
      window.sessionStorage.removeItem(WARP_STORAGE_KEY);
      return null;
    }
    if (toTopologyId && parsed.toTopologyId && parsed.toTopologyId !== toTopologyId) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function consumePendingSciFiWarp(toTopologyId?: string | null): SciFiWarpState | null {
  const hit = peekPendingSciFiWarp(toTopologyId);
  if (hit && typeof window !== "undefined") {
    try {
      window.sessionStorage.removeItem(WARP_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }
  return hit;
}

export function ensureInitialEnterWarp(toTopologyId: string, targetName: string): SciFiWarpState | null {
  if (typeof window === "undefined" || !toTopologyId) return null;
  if (isTianjiaoScene(toTopologyId, targetName)) {
    try {
      window.sessionStorage.removeItem(WARP_STORAGE_KEY);
    } catch {
      // Ignore sessionStorage restrictions
    }
    return null;
  }
  const existing = peekPendingSciFiWarp(toTopologyId);
  if (existing) return existing;

  const cfg = readCachedTransitionConfig();
  if (!cfg.enabled || !cfg.triggerOnInitialEnter) return null;

  try {
    const visitedRaw = window.sessionStorage.getItem(ENTERED_ONCE_KEY);
    const visited = visitedRaw ? (JSON.parse(visitedRaw) as Record<string, number>) : {};
    const lastVisit = visited[toTopologyId] || 0;
    if (Date.now() - lastVisit < 2000) return null;
    visited[toTopologyId] = Date.now();
    window.sessionStorage.setItem(ENTERED_ONCE_KEY, JSON.stringify(visited));
  } catch {
    // Ignore
  }

  return writePendingSciFiWarp({
    fromTopologyId: "",
    toTopologyId,
    targetName,
    direction: "drilldown",
  });
}

export function clearVisitedSceneMark(toTopologyId?: string): void {
  if (typeof window === "undefined") return;
  try {
    if (!toTopologyId) {
      window.sessionStorage.removeItem(ENTERED_ONCE_KEY);
      return;
    }
    const visitedRaw = window.sessionStorage.getItem(ENTERED_ONCE_KEY);
    if (!visitedRaw) return;
    const visited = JSON.parse(visitedRaw) as Record<string, number>;
    delete visited[toTopologyId];
    window.sessionStorage.setItem(ENTERED_ONCE_KEY, JSON.stringify(visited));
  } catch {
    // Ignore
  }
}

export function SciFiSceneTransition(props: {
  phase?: SciFiTransitionPhase;
  targetName: string;
  direction?: SciFiTransitionDirection;
  animationSpec?: TransitionAnimationSpec;
  animationId?: string;
  startedAt?: number;
  durationMs?: number;
  onComplete?: () => void;
  skippable?: boolean;
}) {
  const [soundOn, setSoundOn] = useState<boolean>(() => readCachedTransitionConfig().soundEnabled !== false);
  const cfg = readCachedTransitionConfig();
  const totalMs = Math.max(1200, props.durationMs ?? cfg.durationMs ?? 3000);
  const [originTs] = useState<number>(() => props.startedAt ?? Date.now());
  const [nowTs, setNowTs] = useState<number>(() => Date.now());
  const onCompleteRef = useRef(props.onComplete);
  onCompleteRef.current = props.onComplete;

  const spec: TransitionAnimationSpec = useMemo(() => {
    if (props.animationSpec) return props.animationSpec;
    const list = getAllTransitionAnimations(cfg);
    if (props.animationId) {
      const hit = list.find((a) => a.id === props.animationId);
      if (hit) return hit;
    }
    return list.find((a) => a.id === cfg.activeAnimationId) ?? list[0]!;
  }, [props.animationSpec, props.animationId, cfg]);

  useEffect(() => {
    if (!soundOn) return;
    const remain = Math.max(400, totalMs - (Date.now() - originTs));
    const stopSfx = startSciFiAssemblySfx(remain);
    return () => stopSfx();
  }, [soundOn, originTs, totalMs]);

  useEffect(() => {
    let raf = 0;
    let finished = false;
    const tick = () => {
      const cur = Date.now();
      setNowTs(cur);
      if (!finished && cur - originTs >= totalMs) {
        finished = true;
        onCompleteRef.current?.();
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [originTs, totalMs]);

  const elapsedMs = Math.max(0, nowTs - originTs);
  const progress = Math.min(1, elapsedMs / totalMs);
  const pct = Math.round(progress * 100);
  const remainSec = Math.max(0, (totalMs - elapsedMs) / 1000).toFixed(2);
  const fadingOut = progress >= 0.91 && props.phase !== "hold";

  const isCity = isCityDomain(spec.domain);

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    const curCfg = readCachedTransitionConfig();
    writeCachedTransitionConfig({ ...curCfg, soundEnabled: next });
  };

  return typeof document !== "undefined" && document.body
    ? createPortal(
        <div
          className={`${styles.overlay} ${fadingOut ? styles.overlayRevealOut : ""}`}
          data-testid="scifi-scene-transition"
          data-animation-id={spec.id}
          aria-live="polite"
        >
          <div className={styles.canvasStage}>
            {isCity ? (
              <CityFogCanvas spec={spec} progress={progress} />
            ) : (
              <SmartAssemblyCanvas spec={spec} progress={progress} />
            )}
          </div>
          <div className={styles.scanlines} />
          <div className={styles.vignette} />

          {/* Mecha Tactical Corner Brackets */}
          <div className={`${styles.cornerBracket} ${styles.cbTl}`} style={{ borderColor: spec.palette.primary }} />
          <div className={`${styles.cornerBracket} ${styles.cbTr}`} style={{ borderColor: spec.palette.primary }} />
          <div className={`${styles.cornerBracket} ${styles.cbBl}`} style={{ borderColor: spec.palette.primary }} />
          <div className={`${styles.cornerBracket} ${styles.cbBr}`} style={{ borderColor: spec.palette.primary }} />

          {/* Top Cockpit HUD */}
          <div className={styles.topHud}>
            <div className={styles.brandBlock}>
              <div
                className={styles.badgePill}
                style={{
                  borderColor: spec.palette.primary,
                  color: spec.palette.glow,
                  boxShadow: `0 0 18px ${spec.palette.primary}44`,
                }}
              >
                <span className={styles.pulseDot} style={{ background: spec.palette.glow }} />
                <span>正在进入数字孪生场景</span>
              </div>
              <h2
                className={styles.targetHeading}
                style={{ textShadow: `0 0 24px ${spec.palette.primary}88` }}
              >
                {props.targetName && props.targetName !== "未命名场景" ? props.targetName : "三维数字孪生场景"}
              </h2>
            </div>


            <div className={styles.topRightActions}>
              <div className={styles.timerReadout} style={{ borderColor: `${spec.palette.primary}66` }}>
                <span className={styles.pctBig} style={{ color: spec.palette.glow }}>
                  {String(pct).padStart(2, "0")}%
                </span>
                <span className={styles.secSmall}>{remainSec}s</span>
              </div>
              <button
                type="button"
                className={styles.hudBtn}
                onClick={toggleSound}
                title="开关过场音效"
              >
                {soundOn ? "🔊 音效" : "🔇 静音"}
              </button>
              {props.skippable !== false && props.onComplete ? (
                <button type="button" className={styles.skipBtn} onClick={() => onCompleteRef.current?.()}>
                  跳过
                </button>
              ) : null}
            </div>
          </div>



          {/* Bottom Reactor Progress Console */}
          <div
            className={styles.bottomHud}
            style={{
              borderColor: `${spec.palette.primary}77`,
              boxShadow: `0 18px 54px rgba(0,0,0,0.72), 0 0 28px ${spec.palette.primary}28`,
            }}
          >

            <div className={styles.progressTrack}>
              <div
                className={styles.progressFill}
                style={{
                  width: `${pct}%`,
                  background: `linear-gradient(90deg, ${spec.palette.primary}, ${spec.palette.secondary}, ${spec.palette.glow})`,
                  boxShadow: `0 0 18px ${spec.palette.glow}`,
                }}
              >
                <span className={styles.progressSparkHead} />
              </div>
            </div>

            <div className={styles.loadingCaption}>正在加载三维场景与实时数据…</div>
          </div>
        </div>,
        document.body,
      )
    : null;
}
