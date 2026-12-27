import { useEffect, useState } from "react";

const stages = ["读取拓扑", "加载场景", "连接遥测"] as const;

export function PageLoading({ label = "正在准备页面" }: { label?: string }) {
  const [stage, setStage] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => setStage((value) => Math.min(value + 1, stages.length - 1)), 900);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={`${label}，${stages[stage]}`}
      style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        background: "#070b12",
        color: "#dbeafe",
        padding: 24,
      }}
    >
      <div style={{ width: "min(420px, 92vw)", textAlign: "center" }}>
        <div
          aria-hidden="true"
          style={{
            width: 42,
            height: 42,
            margin: "0 auto 16px",
            borderRadius: "50%",
            border: "3px solid rgba(56,189,248,.25)",
            borderTopColor: "#38bdf8",
            animation: "ngx-loading-spin 900ms linear infinite",
          }}
        />
        <strong style={{ display: "block", fontSize: 16 }}>{label}</strong>
        <span style={{ display: "block", marginTop: 6, color: "#94a3b8", fontSize: 13 }}>{stages[stage]}</span>
        <div style={{ display: "flex", gap: 6, marginTop: 18 }} aria-hidden="true">
          {stages.map((item, index) => (
            <span
              key={item}
              style={{
                flex: 1,
                height: 4,
                borderRadius: 99,
                background: index <= stage ? "#38bdf8" : "rgba(148,163,184,.2)",
              }}
            />
          ))}
        </div>
      </div>
      <style>{"@keyframes ngx-loading-spin{to{transform:rotate(360deg)}}"}</style>
    </div>
  );
}
