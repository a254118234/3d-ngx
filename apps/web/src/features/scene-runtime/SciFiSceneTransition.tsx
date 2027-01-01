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
  const stageIdx = progress < 0.32 ? 0 : progress < 0.74 ? 1 : 2;
  const fadingOut = progress >= 0.91 && props.phase !== "hold";

  /*
   * 两套 HUD 文案：装配系列讲机械臂 / AGV，城市系列讲雾 / 激光 / 楼宇。
   *
   * <p>不分流的话，城市过场的左栏会是一串 ×0 的机械臂、右栏在报
   * 「六轴逆解焊装轨迹」，与画面完全对不上 —— 这是移植时最容易漏的地方：
   * 3d-ngx 的 HUD 是后来重设计的一套「座舱」，不是 3d-api 的原版。
   */
  const isCity = isCityDomain(spec.domain);

  const subsystems = isCity
    ? []
    : [
        { label: "天车激光吊装", count: spec.actors.gantryCrane !== false ? 1 : 0, unlockAt: 0.1 },
        { label: "六轴焊装机械臂", count: spec.actors.roboticArms, unlockAt: 0.22 },
        { label: "自动化流光产线", count: spec.actors.conveyorLines, unlockAt: 0.34 },
        { label: "液压升降叉车", count: spec.actors.forklifts, unlockAt: 0.46 },
        { label: "激光 SLAM AGV", count: spec.actors.agvCarts, unlockAt: 0.58 },
        { label: "AR 外骨骼工程师", count: spec.actors.engineers, unlockAt: 0.68 },
        { label: "导流筒涡轮风机", count: spec.actors.axialFans, unlockAt: 0.78 },
        { label: "AIoT 陀螺中枢", count: spec.actors.aiNeuralHub ? 1 : 0, unlockAt: 0.88 },
      ].filter((x) => x.count > 0);

  /** 城市系列的「渲染管线」阶段 —— 与着色器里实际在算的东西一一对应。 */
  const cityLayers = [
    { label: "三维星城楼体网格实例化", count: 1, unlockAt: 0.08 },
    { label: "多层体积云雾密度场灌注", count: 4, unlockAt: 0.2 },
    { label: "曲率激光前锋 SDF 推进", count: 1, unlockAt: 0.36 },
    { label: "楼宇窗格级联点亮场", count: 1, unlockAt: 0.58 },
    { label: "城市干道流光与孪生并网", count: 1, unlockAt: 0.76 },
  ];

  const railRows = isCity ? cityLayers : subsystems;

  const headingDeg = Math.round(((135 + progress * 225) % 360));
  const pktRate = Math.round(480 + progress * 1940);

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
                <span>{spec.badge}</span>
              </div>
              <h2
                className={styles.targetHeading}
                style={{ textShadow: `0 0 24px ${spec.palette.primary}88` }}
              >
                {props.targetName || spec.name}
              </h2>
              <div className={styles.subHeading}>{spec.subtitle}</div>
            </div>

            <div className={styles.compassStrip} style={{ borderColor: `${spec.palette.secondary}55` }}>
              <span>HDG {String(headingDeg).padStart(3, "0")}°</span>
              <span style={{ color: spec.palette.glow }}>● 3D LASER Z-SLICE</span>
              <span>TELEMETRY {pktRate} PKT/s</span>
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
                title="切换智能装配科幻合成音效"
              >
                {soundOn ? "🔊 音效" : "🔇 静音"}
              </button>
              {props.skippable !== false && props.onComplete ? (
                <button type="button" className={styles.skipBtn} onClick={() => onCompleteRef.current?.()}>
                  跳过过场 ⏭
                </button>
              ) : null}
            </div>
          </div>

          {/* Left Subsystem Lock Matrix Rail */}
          <aside className={styles.leftRail} style={{ borderColor: `${spec.palette.primary}40` }}>
            <div className={styles.railTitle} style={{ color: spec.palette.glow }}>
              {isCity ? "🌆 城市破雾渲染管线" : "⚡ 智能体协同装配矩阵"}
            </div>
            {railRows.map((sub) => {
              const ratio = Math.max(0, Math.min(1, (progress - sub.unlockAt + 0.22) / 0.28));
              const locked = ratio >= 0.99;
              return (
                <div key={sub.label} className={styles.railRow}>
                  <div className={styles.railRowTop}>
                    <span>
                      {sub.label} <b>×{sub.count}</b>
                    </span>
                    <span style={{ color: locked ? "#4ade80" : spec.palette.glow }}>
                      {locked ? "LOCKED" : `${Math.round(ratio * 100)}%`}
                    </span>
                  </div>
                  <div className={styles.miniBar}>
                    <div
                      className={styles.miniBarFill}
                      style={{
                        width: `${Math.round(ratio * 100)}%`,
                        background: locked ? "#22c55e" : spec.palette.primary,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </aside>

          {/* Right Live Protocol Telemetry Stream */}
          <aside className={styles.rightRail} style={{ borderColor: `${spec.palette.secondary}40` }}>
            <div className={styles.railTitle} style={{ color: spec.palette.secondary }}>
              🛰 AIoT 总线实时报文流
            </div>
            <div className={styles.streamLine}>
              <span style={{ color: "#4ade80" }}>[{isCity ? "CITY" : "GLB"}]</span>{" "}
              {isCity ? "程序化楼体网格实例化" : "3D 拓扑网格与材质预热"} {Math.min(100, pct + 8)}%
            </div>
            <div className={styles.streamLine}>
              <span style={{ color: spec.palette.glow }}>[{isCity ? "FOG" : "ARM"}]</span>{" "}
              {isCity ? "四层体积雾 fbm 密度场求值" : "六轴逆解焊装轨迹 Δ=0.02mm"}
            </div>
            <div className={styles.streamLine}>
              <span style={{ color: "#38bdf8" }}>[{isCity ? "RIFT" : "SLAM"}]</span>{" "}
              {isCity ? "曲率激光前锋 SDF 推进" : "磁轨 AGV 与叉车避障锁定"}
            </div>
            <div className={styles.streamLine}>
              <span style={{ color: "#fbbf24" }}>[{isCity ? "WIN" : "CFD"}]</span>{" "}
              {isCity ? "楼宇窗格级联点亮概率场" : "导流风机双螺旋流场收敛"}
            </div>
            <div className={styles.streamLine}>
              <span style={{ color: "#c084fc" }}>[{isCity ? "TWIN" : "AIoT"}]</span>{" "}
              {isCity ? "城市数字孪生全景并网" : "神经核心脉冲汇聚"} {pktRate}/s
            </div>
          </aside>

          {/* Bottom Reactor Progress Console */}
          <div
            className={styles.bottomHud}
            style={{
              borderColor: `${spec.palette.primary}77`,
              boxShadow: `0 18px 54px rgba(0,0,0,0.72), 0 0 28px ${spec.palette.primary}28`,
            }}
          >
            <div className={styles.actorChipsRow}>
              <div className={styles.iotTagsGroup}>
                {spec.iotTags.map((tag) => (
                  <span
                    key={tag}
                    className={styles.iotChip}
                    style={{ borderColor: `${spec.palette.secondary}66`, color: "#e0f2fe" }}
                  >
                    <i style={{ background: spec.palette.glow }} />
                    {tag}
                  </span>
                ))}
              </div>
              <span className={styles.actorStat} style={{ color: spec.palette.glow }}>
                STAGE 0{stageIdx + 1} / 03 ·{" "}
                {isCity ? "CINEMATIC CANVAS2D + WEBGL2" : "CINEMATIC 3D WEBGL2"}
              </span>
            </div>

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

            <div className={styles.stagesRow}>
              {spec.stages.map((st, idx) => (
                <div
                  key={st}
                  className={`${styles.stageItem} ${
                    idx === stageIdx ? styles.stageActive : idx < stageIdx ? styles.stageDone : ""
                  }`}
                  style={
                    idx === stageIdx
                      ? { borderColor: spec.palette.glow, boxShadow: `inset 0 0 16px ${spec.palette.primary}33` }
                      : undefined
                  }
                >
                  {idx < stageIdx ? `✓ ${st}` : st}
                </div>
              ))}
            </div>
          </div>
        </div>,
        document.body,
      )
    : null;
}
