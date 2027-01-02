import type { ReactNode, SVGProps } from "react";

// A 24-unit grid keeps the clipped corners, signal paths and round terminals
// aligned at HUD sizes. Every glyph inherits its foreground from the control.
const icons = {
  running: <>
    <path d="M4.2 16.5a9 9 0 1 0 0-9" />
    <path d="M2 12h5l2.2-4.3 3.6 8.6L15 12h2.5" />
  </>,
  inspect: <>
    <path d="M3 8V5l2-2h3m8 0h3l2 2v3m0 8v3l-2 2h-3m-8 0H5l-2-2v-3" />
    <path d="M2 12h20M8 9l4-2 4 2m-7 6 2 2 4-4" />
  </>,
  analyze: <>
    <path d="M3 20h18M5 16v-4m6 4V9m6 7v-3" />
    <path d="m3 8 7-5 6 5 5-4m-4 0h4v4" />
  </>,
  think: <>
    <path d="M12 5a3.5 3.5 0 0 0-6.6 1.7A4.3 4.3 0 0 0 4 14.5 4 4 0 0 0 8 20l4-3 4 3a4 4 0 0 0 4-5.5 4.3 4.3 0 0 0-1.4-7.8A3.5 3.5 0 0 0 12 5Z" />
    <path d="M12 5v12M7 10l2 2h3m0-2h3l2-2M6 16l2-1m8-2 2 1" />
  </>,
  tune: <>
    <path d="M5 3v9m0 5v4m7-18v4m0 5v9m7-18v10m0 5v3" />
    <path d="M2.5 12h5v5h-5zm7-5h5v5h-5zm7 6h5v5h-5z" fill="currentColor" fillOpacity=".17" />
  </>,
  ai: <>
    <path d="M8 4 3 7v10l5 3m8 0 5-3V7l-5-3M12 2v3m0 14v3" />
    <path d="M12 6c.9 3.9 2.1 5.1 6 6-3.9.9-5.1 2.1-6 6-.9-3.9-2.1-5.1-6-6 3.9-.9 5.1-2.1 6-6Z" fill="currentColor" fillOpacity=".24" />
  </>,
  chat: <>
    <path d="M3 7l3-3h15v11l-3 3h-7l-5 3v-3H3Z" />
    <path d="M7 11h2l2-3 2 6 2-3h2" />
  </>,
  power: <path d="M12 2v10M7.3 5.2a8.7 8.7 0 1 0 9.4 0" />,
  alarm: <>
    <path d="M3 18h18l-2-3v-4a7 7 0 0 0-14 0v4ZM12 2v2M10 21h4M12 8v3" />
    <circle cx="12" cy="14" r="1" fill="currentColor" stroke="none" />
  </>,
  energy: <>
    <path d="M8 3H6L3 6v7m13 8h2l3-3v-7" />
    <path d="M14 2 6 13h5l-1 9 8-12h-5Z" fill="currentColor" fillOpacity=".2" />
  </>,
  pump: <>
    <path d="M10 5h11v5h-4a7 7 0 1 1-7-5Zm11-2v9M5 21h11" />
    <circle cx="10" cy="12" r="3" />
    <path d="m9.5 12.5 2-1.5" />
  </>,
  heatPump: <>
    <path d="M2 5h17l3 3v11H2ZM5 19v2m14-2v2M16 9h2m-2 3h2m-2 3h2" />
    <circle cx="8.5" cy="12" r="4" />
    <path d="m8.5 12 1-3.6m-1 3.6-3.7 1m3.7-1 2.7 2.7" />
  </>,
  fan: <>
    <circle cx="12" cy="12" r="2.1" />
    <path d="M11 10C8 6 10 2 14 2c2.5 0 4 2 2.5 4L13 10m1 3c5-1 8 2 6 5.5-1.3 2.2-3.7 2.8-4.8.5L13 14m-2 0C9 19 5 19 3 15.5c-1.2-2.2 0-4.5 2.5-4.3L10 12" />
  </>,
  meter: <>
    <path d="M4 19a10 10 0 1 1 16 0ZM5 13h1.5m10.9 0H19M12 6v1.6M7 8l1 1m5 4 3-5" />
    <circle cx="12" cy="14.5" r="1.8" />
  </>,
  temperature: <>
    <path d="M7 13V5a3 3 0 0 1 6 0v8a5 5 0 1 1-6 0ZM10 9v8m7-12h3m-3 4h2m-2 4h3" />
    <circle cx="10" cy="17" r="1.75" fill="currentColor" stroke="none" />
  </>,
  valve: <path d="m4 9 16 10V9L4 19Zm8 5V5M8 5h8M2 8v12M22 8v12" />,
  flow: <>
    <path d="M2 7h5m10 0h5M2 17h5m10 0h5M4 10v4m16-4v4" />
    <path d="M12 3c-1.4 3-5 6.5-5 10a5 5 0 0 0 10 0c0-3.5-3.6-7-5-10Zm-2 10q0 2 2 2" />
  </>,
  chiller: <>
    <path d="M3 7V4h6v3m6 0V4h6v3M6 9h12a4 4 0 0 1 0 8H6a4 4 0 0 1 0-8ZM6 17v3m12-3v3" />
    <path d="M7 13h2m3 0h5" />
  </>,
  heating: <path d="M5 17C0 11 10 9 5 3m7 14C7 11 17 9 12 3m7 14c-5-6 5-8 0-14M3 21h18" />,
  cooling: <path d="M12 2v20M9 4l3 3 3-3m-6 16 3-3 3 3M3 7l18 10M3 17 21 7M3 10l4-1-1-4m15 9-4 1 1 4M3 14l4 1-1 4M21 10l-4-1 1-4" />,
  compressor: <>
    <path d="M6 19h12m-2 0V8a5 5 0 0 0-10 0v11m10-9h5V7m-5 7h5M4 22h14" />
    <path d="M10 9v4m2-4v4" />
  </>,
  tower: <path d="M6 5h12m-2 0c-1 6 0 11 4 16H4C8 16 9 11 8 5Zm-7 8h6m-8 4h10M10 2h4" />,
  saving: <>
    <path d="M4 20 15 9m-9 9C.5 9 9 5 20.5 3c.3 10.8-3.2 18-12.2 16" />
    <path d="M10 14v-3m2 1h4" />
  </>,
  home: <path d="m2 11 10-8 10 8m-17-2v10l2 2h3v-7h4v7h3l2-2V9" />,
  users: <>
    <circle cx="9" cy="8" r="4" />
    <path d="M2 20v-1a6 6 0 0 1 6-5h2a6 6 0 0 1 6 5v1M16 4a4 4 0 0 1 0 8m2 2a6 6 0 0 1 4 6" />
  </>,
  user: <>
    <circle cx="12" cy="8" r="3.5" />
    <path d="M4.5 21a7.5 7.5 0 0 1 15 0" />
  </>,
  settings: <>
    <path d="m9 3 3-1 3 1v2l3 2 2-.5 2 4-2 1v3l1.5 1.5-2.5 3.5-2-.8-2.5 1.3-.5 2h-4l-.5-2L7 18.7l-2 .8L2.5 16 4 14.5v-3l-2-1 2-4L6 7l3-2Z" />
    <circle cx="12" cy="12" r="3.4" />
  </>,
  log: <path d="M5 3h11l3 3v15H5Zm11 0v4h3M9 8h3m-3 4h6m-6 4h4" />,
  monitor: <path d="M2 5h17l3 3v9H2Zm10 12v3m-4 0h8M5 11h3l2-3 3 6 2-3h4" />,
  close: <path d="m5 5 14 14M19 5 5 19" />,
  expand: <path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6" />,
  back: <path d="m9 4-6 6 6 6m-6-6h12a6 6 0 0 1 6 6v3" />,
  next: <path d="m9 5 7 7-7 7" />,
  down: <path d="m5 9 7 7 7-7" />,
  play: <path d="M6 3v18l14-9Z" fill="currentColor" fillOpacity=".22" />,
  pause: <path d="M7 4v16m10-16v16" strokeWidth="3" />,
  stop: <path d="M5 5h12l2 2v12H7l-2-2Z" fill="currentColor" fillOpacity=".24" />,
  replay: <path d="M3 4v6h6M4 10a8.5 8.5 0 1 1 .5 6M12 8v5l3 1.5" />,
  check: <path d="m3.5 12 5.5 5.5L20.5 6" />,
  edit: <path d="M12 4H5L3 6v15h15l2-2v-7M8 16l1-4 10-10 3 3-10 10Zm8-11 3 3" />,
  scenes: <path d="M3 5h8v6H3Zm12 0h6v6h-6ZM3 15h8v5H3Zm12 0h6v5h-6Z" />,
  template: <path d="m12 2 10 5-10 5L2 7Zm-10 10 10 5 10-5M2 17l10 5 10-5" />,
  swap: <path d="M2 8h18l-5-5m7 13H4l5 5" />,
  model: <path d="M12 2 3 7v10l9 5 9-5V7Zm0 20V12l9-5m-9 5L3 7" />,
  diagram: <path d="M2 3h7v6H2Zm13 12h7v6h-7ZM9 6h9v5m-3 7H6v-5" />,
  view: <>
    <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z" />
    <circle cx="12" cy="12" r="3" />
  </>,
  manual: <path d="M2 4h6l4 2 4-2h6v14h-6l-4 2-4-2H2Zm10 2v14" />,
  theme: <>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 3a9 9 0 0 1 0 18Z" fill="currentColor" fillOpacity=".55" />
  </>,
  logout: <path d="M11 3H5L3 5v16h8M9 12h13l-5-5m0 10 5-5" />,
} satisfies Record<string, ReactNode>;

export type EnergyIconName = keyof typeof icons;
export const energyIconNames = Object.freeze(Object.keys(icons) as EnergyIconName[]);

export interface EnergyIconProps extends Omit<SVGProps<SVGSVGElement>, "name" | "children"> {
  name: EnergyIconName;
  size?: number | string;
  title?: string;
}

export function EnergyIcon({ name, size = 18, title, ...props }: EnergyIconProps) {
  const labelled = Boolean(title || props["aria-label"] || props["aria-labelledby"]);
  return (
    <svg
      data-energy-icon={name}
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      focusable="false"
      role={labelled ? "img" : undefined}
      aria-hidden={labelled ? undefined : true}
      {...props}
    >
      {title && <title>{title}</title>}
      {icons[name]}
    </svg>
  );
}

