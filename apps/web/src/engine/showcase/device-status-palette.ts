/**
 * 设备工况的统一配色（3D 模型、标签、图例、目录共用这一份）。
 *
 * 值班员远看要能一眼分清：绿=运行，蓝灰=停机，暗灰=离线，黄=告警，红=故障。
 * 以前停机和离线共用灰色、告警用橙色和故障的红很接近，现场分不出来。
 *
 * 新项目不需要改这里：设备落到哪个工况由绑定里的状态规则决定，
 * 这里只决定每个工况长什么样。
 */

export type DeviceStatusKey =
  | "running"
  | "standby"
  | "idle"
  | "maint"
  | "alarm"
  | "fault"
  | "offline"
  | "unknown";

export interface DeviceStatusStyle {
  label: string;
  /** 标签、图例圆点用的颜色 */
  color: string;
  /** 状态徽标的底色 */
  bg: string;
  /** 3D 指示灯和机身着色，0~1 */
  rgb: readonly [number, number, number];
  /** 需要闪烁提醒（告警、故障） */
  blink: boolean;
}

function hexRgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function style(label: string, color: string, bgAlpha: number, blink = false): DeviceStatusStyle {
  const [r, g, b] = hexRgb(color);
  return {
    label,
    color,
    bg: `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},${bgAlpha})`,
    rgb: [r, g, b],
    blink,
  };
}

export const DEVICE_STATUS_STYLE: Readonly<Record<DeviceStatusKey, DeviceStatusStyle>> = {
  running: style("运行", "#22c55e", 0.18),
  standby: style("备用", "#2dd4bf", 0.16),
  idle: style("停机", "#7f9cc4", 0.2),
  maint: style("检修", "#a78bfa", 0.2),
  alarm: style("告警", "#facc15", 0.22, true),
  fault: style("故障", "#ef4444", 0.26, true),
  offline: style("离线", "#4b5563", 0.28),
  unknown: style("待同步", "#64748b", 0.18),
};

/** 图例和筛选条的显示顺序：正常的在前，需要处理的在后。 */
export const DEVICE_STATUS_ORDER: readonly DeviceStatusKey[] = [
  "running",
  "standby",
  "idle",
  "maint",
  "alarm",
  "fault",
  "offline",
];

export function deviceStatusStyle(key: string | null | undefined): DeviceStatusStyle {
  return DEVICE_STATUS_STYLE[(key ?? "unknown") as DeviceStatusKey] ?? DEVICE_STATUS_STYLE.unknown;
}

/** 3D 指示灯：底色 + 自发光。闪烁状态按 pulse（0~1）调亮度，其他状态常亮或不亮。 */
export function deviceStatusLed(key: string | null | undefined, pulse: number): {
  base: [number, number, number, number];
  emissive: [number, number, number];
} {
  const s = deviceStatusStyle(key);
  const [r, g, b] = s.rgb;
  const dark = key === "offline" || key === "unknown" || !key;
  const glow = dark ? 0 : s.blink ? 0.9 * pulse : key === "idle" ? 0.12 : 0.55;
  return { base: [r, g, b, 1], emissive: [r * glow, g * glow, b * glow] };
}

/**
 * 机身着色：把设备原色往工况颜色上拉一点，既看得出状态，又不丢材质。
 * 运行和待同步保持原色；停机稍微压暗偏蓝；离线去色压暗；告警、故障闪烁。
 */
export function deviceStatusBodyTint(
  key: string | null | undefined,
  color: readonly number[],
  pulse: number,
): { base: [number, number, number, number]; emissive: [number, number, number] } | null {
  const base = [color[0] ?? 1, color[1] ?? 1, color[2] ?? 1] as const;
  const a = color[3] ?? 1;
  if (key === "alarm" || key === "fault") {
    const [r, g, b] = deviceStatusStyle(key).rgb;
    const k = key === "fault" ? 0.62 : 0.5;
    const e = (key === "fault" ? 0.26 : 0.2) * pulse;
    return {
      base: [base[0] * (1 - k) + r * k, base[1] * (1 - k) + g * k, base[2] * (1 - k) + b * k, a],
      emissive: [r * e, g * e, b * e],
    };
  }
  if (key === "idle" || key === "standby") {
    return { base: [base[0] * 0.74, base[1] * 0.8, base[2] * 0.92, a], emissive: [0, 0, 0] };
  }
  if (key === "offline") {
    // 去色再压暗：离线设备要和停机分开，但不能黑成一片看不清外形
    const l = (base[0] * 0.3 + base[1] * 0.59 + base[2] * 0.11) * 0.6;
    return { base: [base[0] * 0.2 + l * 0.8, base[1] * 0.2 + l * 0.8, base[2] * 0.2 + l * 0.8, a], emissive: [0, 0, 0] };
  }
  if (key === "maint") {
    const [r, g, b] = deviceStatusStyle(key).rgb;
    return { base: [base[0] * 0.7 + r * 0.3, base[1] * 0.7 + g * 0.3, base[2] * 0.7 + b * 0.3, a], emissive: [0, 0, 0] };
  }
  return null;
}
