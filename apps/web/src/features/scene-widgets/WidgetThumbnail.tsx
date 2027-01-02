import type { CSSProperties } from "react";

export interface WidgetThumbnailProps {
  type: string;
  /** 套件声明的业务变体。相同组件类型在不同场景套件中可以有不同外观。 */
  variant?: string;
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
export function WidgetThumbnail({ type, variant, className, style, "aria-label": ariaLabel }: WidgetThumbnailProps) {
  const stroke = "#38bdf8";
  const accent = "#22d3ee";
  const common = { className, style, role: ariaLabel ? "img" : undefined, "aria-label": ariaLabel };

  // Tianjiao cards are identified by the kit variant instead of their generic
  // component type. Keeping the preview here lets the inspector and every
  // future library surface share the same visual contract.
  if (variant === "tianjiao-efficiency") {
    return (
      <svg {...common} width="44" height="32" viewBox="0 0 44 32" fill="none" data-variant={variant} aria-hidden={!ariaLabel}>
        <circle cx="13" cy="14" r="8" stroke="rgba(56,189,248,.24)" strokeWidth="3" />
        <path d="M13 6 A8 8 0 1 1 7 20" stroke="#46e0ff" strokeWidth="3" strokeLinecap="round" />
        <circle cx="31" cy="14" r="8" stroke="rgba(56,189,248,.24)" strokeWidth="3" />
        <path d="M31 6 A8 8 0 1 1 25 20" stroke="#59e1c3" strokeWidth="3" strokeLinecap="round" />
        <text x="13" y="16" textAnchor="middle" fill="#e2f8ff" fontSize="5" fontWeight="700">2.53</text>
        <text x="31" y="16" textAnchor="middle" fill="#e2f8ff" fontSize="5" fontWeight="700">-15%</text>
      </svg>
    );
  }
  if (variant === "tianjiao-running") {
    return (
      <svg {...common} width="44" height="32" viewBox="0 0 44 32" fill="none" data-variant={variant} aria-hidden={!ariaLabel}>
        <path d="M4 10 A8 8 0 0 1 20 10" stroke="#42d9ff" strokeWidth="2" />
        <path d="M24 10 A8 8 0 0 1 40 10" stroke="#4ecdc4" strokeWidth="2" />
        <text x="12" y="16" textAnchor="middle" fill="#e2f8ff" fontSize="4.5" fontWeight="700">360.7</text>
        <text x="32" y="16" textAnchor="middle" fill="#e2f8ff" fontSize="4.5" fontWeight="700">—%</text>
        <rect x="4" y="19" width="17" height="5" rx="1" fill="rgba(14,86,129,.75)" stroke="rgba(117,203,238,.4)" />
        <rect x="23" y="19" width="17" height="5" rx="1" fill="rgba(14,86,129,.75)" stroke="rgba(117,203,238,.4)" />
        <rect x="4" y="26" width="17" height="4" rx="1" fill="rgba(14,86,129,.6)" />
        <rect x="23" y="26" width="17" height="4" rx="1" fill="rgba(14,86,129,.6)" />
      </svg>
    );
  }
  if (variant === "tianjiao-energy-trend") {
    return (
      <svg {...common} width="44" height="32" viewBox="0 0 44 32" fill="none" data-variant={variant} aria-hidden={!ariaLabel}>
        <line x1="4" y1="27" x2="41" y2="27" stroke="rgba(116,198,225,.45)" />
        {[18, 11, 21, 9, 15, 5, 13].map((height, index) => (
          <rect key={index} x={5 + index * 5} y={27 - height} width="3" height={height} rx="1" fill={index === 6 ? "#50e5ba" : "#4ec7f0"} />
        ))}
      </svg>
    );
  }
  if (variant === "tianjiao-usage") {
    return (
      <svg {...common} width="44" height="32" viewBox="0 0 44 32" fill="none" data-variant={variant} aria-hidden={!ariaLabel}>
        {[5, 14, 23].map((y, index) => (
          <g key={y}>
            <rect x="3" y={y} width="38" height="6" rx="1" fill="rgba(27,117,162,.55)" stroke="rgba(115,210,241,.35)" />
            <rect x="5" y={y + 2} width={index === 0 ? 12 : index === 1 ? 15 : 10} height="1.5" rx=".7" fill="#e9faff" />
            <rect x="25" y={y + 2} width="8" height="1.5" rx=".7" fill="#9fc5dc" />
            <circle cx="38" cy={y + 3} r="1" fill="#fda477" />
          </g>
        ))}
      </svg>
    );
  }
  if (variant === "tianjiao-ai") {
    return (
      <svg {...common} width="44" height="32" viewBox="0 0 44 32" fill="none" data-variant={variant} aria-hidden={!ariaLabel}>
        <path d="M7 7 L37 25 M37 7 L7 25" stroke="rgba(65,199,244,.72)" strokeWidth="1" />
        <circle cx="22" cy="16" r="6" fill="#0a456a" stroke="#61e7ff" />
        <circle cx="7" cy="7" r="2" fill="#143e64" stroke="#7cecff" />
        <circle cx="37" cy="7" r="2" fill="#143e64" stroke="#7cecff" />
        <circle cx="7" cy="25" r="2" fill="#143e64" stroke="#7cecff" />
        <circle cx="37" cy="25" r="2" fill="#143e64" stroke="#7cecff" />
        <text x="22" y="18" textAnchor="middle" fill="#dffaff" fontSize="4.5" fontWeight="700">AI</text>
      </svg>
    );
  }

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
