import type { CSSProperties } from "react";

export interface WidgetThumbnailProps {
  type: string;
  className?: string;
  style?: CSSProperties;
  "aria-label"?: string;
}

/**
 * 组件库与检查器共用的轻量缩略预览。
 *
 * 缩略图只表达卡片的视觉骨架，不绑定实时数据。新增卡片类型时在这里补一
 * 个稳定的预览分支，左侧拖拽区和右侧检查器会自动保持一致。
 */
export function WidgetThumbnail({ type, className, style, "aria-label": ariaLabel }: WidgetThumbnailProps) {
  const stroke = "#38bdf8";
  const accent = "#22d3ee";
  const common = { className, style, role: ariaLabel ? "img" : undefined, "aria-label": ariaLabel };

  if (type === "gauge-ring" || type === "ratio-ring") {
    return (
      <svg {...common} width="44" height="32" viewBox="0 0 44 32" fill="none" aria-hidden={!ariaLabel}>
        <circle cx="22" cy="16" r="11" stroke="rgba(56,189,248,0.22)" strokeWidth="4" />
        <path d="M22 5 A11 11 0 1 1 12.5 21.5" stroke={accent} strokeWidth="4" strokeLinecap="round" />
        <text x="22" y="19" textAnchor="middle" fill="#e2e8f0" fontSize="7" fontWeight="700">78%</text>
      </svg>
    );
  }
  if (type === "trend-chart") {
    return (
      <svg {...common} width="44" height="32" viewBox="0 0 44 32" fill="none" aria-hidden={!ariaLabel}>
        <polyline points="4,24 12,18 20,20 28,11 36,13 41,7" stroke={accent} strokeWidth="2" fill="none" />
        <polyline points="4,27 12,24 20,25 28,19 36,21 41,16" stroke="#a855f7" strokeWidth="1.5" strokeDasharray="2 2" fill="none" />
      </svg>
    );
  }
  if (type === "bar-compare" || type === "device-list") {
    return (
      <svg {...common} width="44" height="32" viewBox="0 0 44 32" fill="none" aria-hidden={!ariaLabel}>
        <rect x="5" y="6" width="28" height="4" rx="2" fill={stroke} />
        <rect x="5" y="14" width="34" height="4" rx="2" fill={accent} />
        <rect x="5" y="22" width="21" height="4" rx="2" fill="rgba(56,189,248,0.55)" />
      </svg>
    );
  }
  if (type === "control-bar") {
    return (
      <svg {...common} width="44" height="32" viewBox="0 0 44 32" fill="none" aria-hidden={!ariaLabel}>
        <rect x="4" y="10" width="17" height="12" rx="6" stroke={accent} strokeWidth="1.6" />
        <circle cx="15" cy="16" r="3.5" fill="#4ade80" />
        <rect x="25" y="10" width="15" height="12" rx="3" fill="rgba(56,189,248,0.22)" stroke={stroke} strokeWidth="1.2" />
      </svg>
    );
  }
  if (type === "alarm-ticker" || type === "fault-diagnostic") {
    return (
      <svg {...common} width="44" height="32" viewBox="0 0 44 32" fill="none" aria-hidden={!ariaLabel}>
        <path d="M22 5 L37 27 H7 Z" stroke="#f87171" strokeWidth="1.8" fill="rgba(239,68,68,0.14)" />
        <line x1="22" y1="12" x2="22" y2="19" stroke="#fca5a5" strokeWidth="2" />
        <circle cx="22" cy="23" r="1.3" fill="#fca5a5" />
      </svg>
    );
  }
  return (
    <svg {...common} width="44" height="32" viewBox="0 0 44 32" fill="none" aria-hidden={!ariaLabel}>
      <rect x="4" y="5" width="36" height="22" rx="4" stroke="rgba(56,189,248,0.45)" strokeWidth="1.4" fill="rgba(14,165,233,0.1)" />
      <rect x="8" y="9" width="16" height="5" rx="1.5" fill={accent} />
      <rect x="8" y="18" width="12" height="4" rx="1" fill="rgba(226,232,240,0.65)" />
      <rect x="24" y="18" width="12" height="4" rx="1" fill="rgba(56,189,248,0.65)" />
    </svg>
  );
}
