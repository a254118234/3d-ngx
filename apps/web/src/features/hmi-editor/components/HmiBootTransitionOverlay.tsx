"use client";

import { useEffect, useRef, useState } from "react";
import { EnergyGlyph } from "@/components/EnergyGlyph";

export function resolveCachedHmiScreenTitle(hmiId?: string): string {
  let targetId = hmiId;
  if (!targetId && typeof window !== "undefined") {
    const m = /\/(?:studio|digital-twin)\/hmi\/([^/?#]+)/.exec(window.location.pathname);
    if (m?.[1]) targetId = decodeURIComponent(m[1]);
  }
  if (!targetId) return "二维工艺组态";
  if (targetId === "hmi-sx5h-basement-2d") return "山西省第五人民医院 · 10号楼地下冷热源机房";
  if (targetId === "hmi-tianjiao-heatpump-2d") return "天骄科技园 · 风冷热泵冷热机柜组";
  if (targetId === "hmi-cooling-water-2d") return "12号楼车间冷却水工艺系统";
  if (targetId === "hmi-hvac-light-2d") return "浅色暖通空调风柜工艺系统";
  try {
    const raw = localStorage.getItem("3dvisual.hmiScreens.v1");
    if (!raw) return "二维工艺组态";
    const map = JSON.parse(raw) as Record<string, { name?: string }>;
    return map[targetId]?.name || "二维工艺组态";
  } catch {
    return "二维工艺组态";
  }
}

/**
 * 全息流光双环进度条加载过渡页（纯内联样式 + 自带关键帧，不依赖懒加载的 hmi.css）：
 * 同时作为路由懒加载 Suspense 首帧遮罩与 StudioShell 画布揭幕遮罩，
 * 从点击「设计 / 运行」的第 0 毫秒起立即呈现，彻底消除空白闪烁与旧默认画面闪现。
 */
export function HmiBootTransitionOverlay({
  booting,
  screenTitle,
  routeKey,
}: {
  booting: boolean;
  screenTitle?: string;
  routeKey?: string;
}) {
  const [visible, setVisible] = useState(true);
  const [fading, setFading] = useState(false);
  const [pct, setPct] = useState(14);
  const startedAtRef = useRef<number>(Date.now());
  const lastRouteKeyRef = useRef<string | undefined>(routeKey);

  useEffect(() => {
    if (routeKey !== lastRouteKeyRef.current) {
      lastRouteKeyRef.current = routeKey;
      startedAtRef.current = Date.now();
      setVisible(true);
      setFading(false);
      setPct(14);
    }
  }, [routeKey]);

  useEffect(() => {
    let fadeTimer = 0;
    let hideTimer = 0;

    const progressInterval = window.setInterval(() => {
      setPct((prev) => {
        const cap = booting ? 86 : 96;
        if (prev >= cap) return prev;
        const step = prev < 42 ? 8 : prev < 76 ? 6 : 3;
        return Math.min(cap, prev + step);
      });
    }, 55);

    if (booting) {
      setVisible(true);
      setFading(false);
      return () => {
        window.clearInterval(progressInterval);
      };
    }

    const isTestEnv = import.meta.env.MODE === "test";
    const minDisplayMs = isTestEnv ? 300 : 1050;
    const elapsed = Date.now() - startedAtRef.current;
    const holdRemainingMs = Math.max(isTestEnv ? 80 : 280, minDisplayMs - elapsed);

    const finishTimer = window.setTimeout(() => {
      window.clearInterval(progressInterval);
      setPct(100);
      fadeTimer = window.setTimeout(
        () => {
          setFading(true);
          hideTimer = window.setTimeout(
            () => {
              setVisible(false);
            },
            isTestEnv ? 110 : 260,
          );
        },
        isTestEnv ? 80 : 200,
      );
    }, holdRemainingMs);

    return () => {
      window.clearInterval(progressInterval);
      window.clearTimeout(finishTimer);
      if (fadeTimer) window.clearTimeout(fadeTimer);
      if (hideTimer) window.clearTimeout(hideTimer);
    };
  }, [booting, routeKey]);

  if (!visible) return null;

  const displayTitle = screenTitle || resolveCachedHmiScreenTitle();
  const stageIdx = pct < 42 ? 0 : pct < 80 ? 1 : 2;
  const stages = ["读取拓扑", "渲染图元", "挂载遥测"] as const;

  return (
    <div
      data-hmi-boot-overlay="true"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 10060,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
        background: "radial-gradient(ellipse at 50% 28%, #0a1930 0%, #040914 68%, #02050c 100%)",
        opacity: fading ? 0 : 1,
        transform: fading ? "scale(1.018)" : "scale(1)",
        pointerEvents: fading ? "none" : "auto",
        transition: "opacity 240ms ease, transform 240ms ease",
        fontFamily: '"PingFang SC", "Microsoft YaHei", system-ui, -apple-system, sans-serif',
      }}
    >
      <style>{`
        @keyframes ngxHmiSpinCw { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
        @keyframes ngxHmiSpinCcw { from { transform: rotate(360deg); } to { transform: rotate(0deg); } }
        @keyframes ngxHmiPulseGlow { 0%, 100% { opacity: 0.42; } 50% { opacity: 0.78; } }
      `}</style>

      {/* 顶部极光氛围光晕 */}
      <div
        style={{
          position: "absolute",
          top: -140,
          left: "50%",
          width: 720,
          height: 440,
          transform: "translateX(-50%)",
          borderRadius: "9999px",
          background:
            "radial-gradient(circle, rgba(14,165,233,0.44) 0%, rgba(16,185,129,0.2) 52%, transparent 76%)",
          filter: "blur(85px)",
          pointerEvents: "none",
          animation: "ngxHmiPulseGlow 2.8s ease-in-out infinite",
        }}
      />

      {/* 全息透视科技网格 */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          opacity: 0.34,
          backgroundImage:
            "linear-gradient(rgba(56,189,248,0.11) 1px, transparent 1px), linear-gradient(90deg, rgba(56,189,248,0.11) 1px, transparent 1px)",
          backgroundSize: "36px 36px",
          WebkitMaskImage: "radial-gradient(ellipse at center, black 36%, transparent 82%)",
          maskImage: "radial-gradient(ellipse at center, black 36%, transparent 82%)",
          pointerEvents: "none",
        }}
      />

      {/* 中央深色毛玻璃加载舱 */}
      <div
        style={{
          position: "relative",
          zIndex: 10,
          width: 480,
          maxWidth: "90vw",
          borderRadius: 18,
          border: "1px solid rgba(56, 189, 248, 0.38)",
          background: "linear-gradient(180deg, rgba(10, 22, 42, 0.94) 0%, rgba(6, 14, 28, 0.96) 100%)",
          padding: "30px 32px 26px",
          textAlign: "center",
          boxShadow:
            "0 28px 80px rgba(2, 6, 23, 0.92), 0 0 46px rgba(14, 165, 233, 0.2), inset 0 1px 0 rgba(186, 230, 253, 0.18)",
          backdropFilter: "blur(18px)",
        }}
      >
        {/* 双环反向旋转全息徽章 */}
        <div
          style={{
            position: "relative",
            margin: "0 auto 20px",
            width: 78,
            height: 78,
            display: "grid",
            placeItems: "center",
          }}
        >
          <span
            style={{
              position: "absolute",
              inset: 0,
              borderRadius: "9999px",
              border: "2px dashed rgba(56, 189, 248, 0.52)",
              animation: "ngxHmiSpinCw 5.5s linear infinite",
            }}
          />
          <span
            style={{
              position: "absolute",
              inset: 7,
              borderRadius: "9999px",
              border: "2px solid rgba(52, 211, 153, 0.3)",
              borderTopColor: "#7dd3fc",
              borderRightColor: "#34d399",
              animation: "ngxHmiSpinCcw 1.6s linear infinite",
            }}
          />
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: 14,
              border: "1px solid rgba(56, 189, 248, 0.5)",
              background: "linear-gradient(135deg, rgba(14,165,233,0.28), rgba(16,185,129,0.16))",
              color: "#7dd3fc",
              display: "grid",
              placeItems: "center",
              boxShadow: "0 0 24px rgba(56, 189, 248, 0.35)",
            }}
          >
            <EnergyGlyph name="scada" size={26} />
          </div>
        </div>

        <div
          style={{
            fontSize: 12,
            fontWeight: 600,
            letterSpacing: "2px",
            color: "#38bdf8",
          }}
        >
          智慧能源管理平台 · 数据分析可视化大屏
        </div>

        <div
          style={{
            marginTop: 7,
            fontSize: 19,
            fontWeight: 700,
            color: "#f8fafc",
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          {displayTitle}
        </div>

        {/* 流光进度条 */}
        <div style={{ marginTop: 22 }}>
          <div
            style={{
              marginBottom: 8,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              fontSize: 12.5,
            }}
          >
            <span style={{ fontWeight: 500, color: "#bae6fd" }}>{stages[stageIdx]}…</span>
            <span
              style={{
                fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
                fontWeight: 700,
                color: "#7dd3fc",
              }}
            >
              {pct}%
            </span>
          </div>
          <div
            style={{
              height: 10,
              width: "100%",
              overflow: "hidden",
              borderRadius: 9999,
              border: "1px solid rgba(56, 189, 248, 0.32)",
              background: "#040b18",
              padding: 1,
            }}
          >
            <div
              style={{
                height: "100%",
                width: `${pct}%`,
                borderRadius: 9999,
                background: "linear-gradient(90deg, #34d399 0%, #38bdf8 55%, #3b82f6 100%)",
                boxShadow: "0 0 16px rgba(56, 189, 248, 0.85)",
                transition: "width 95ms ease-out",
              }}
            />
          </div>
        </div>

        {/* 三阶段状态胶囊 */}
        <div
          style={{
            marginTop: 16,
            display: "grid",
            gridTemplateColumns: "repeat(3, 1fr)",
            gap: 8,
          }}
        >
          {stages.map((label, idx) => {
            const done = idx < stageIdx || pct === 100;
            const active = idx === stageIdx && pct < 100;
            return (
              <div
                key={label}
                style={{
                  borderRadius: 8,
                  padding: "6px 8px",
                  fontSize: 11.5,
                  fontWeight: 600,
                  border: done
                    ? "1px solid rgba(52, 211, 153, 0.45)"
                    : active
                      ? "1px solid rgba(56, 189, 248, 0.58)"
                      : "1px solid rgba(30, 41, 59, 0.9)",
                  background: done
                    ? "rgba(16, 185, 129, 0.15)"
                    : active
                      ? "rgba(14, 165, 233, 0.2)"
                      : "rgba(15, 23, 42, 0.65)",
                  color: done ? "#6ee7b7" : active ? "#bae6fd" : "#64748b",
                  transition: "all 160ms ease",
                }}
              >
                {label}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
