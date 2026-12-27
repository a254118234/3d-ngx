import type { ReactNode } from "react";
import { Button, Space } from "antd";
import type { TelemetryRecord } from "@idt/shared-types";
import type { HvacZonePreset, PipeLookMode } from "../../engine/core/EngineManager";
import { ThemeToggle } from "../../theme/ThemeToggle";
import { RuntimeClock } from "./RuntimeClock";
import { RuntimeStatus } from "./RuntimeStatus";
import type { PlaceSource } from "./scene-place";
import styles from "./RuntimeShell.module.css";

export interface ChillerHudToolbarProps {
  pipeLook: PipeLookMode;
  onChangePipeLook: (mode: PipeLookMode) => void;
  flowEnabled: boolean;
  onToggleFlow: () => void;
  activeZone: HvacZonePreset;
  onSelectZone: (zone: HvacZonePreset) => void;
  canIsolate: boolean;
  isolatedNode: string | null;
  onToggleIsolate: () => void;
}

const PIPE_LOOK_ITEMS: Array<{ mode: PipeLookMode; label: string }> = [
  { mode: "solid", label: "实体" },
  { mode: "glass", label: "透明" },
  { mode: "cut", label: "剖面" },
];

const ZONE_ITEMS: Array<{ zone: HvacZonePreset; label: string }> = [
  { zone: "modules", label: "模块机群" },
  { zone: "pumps", label: "水泵区" },
  { zone: "plc", label: "PLC柜" },
];

export function RuntimeChrome(props: {
  crumbs?: ReactNode;
  title?: string;
  dataLabel?: string;
  showDataLabel?: boolean;
  showReturnToStudio?: boolean;
  onReturnToStudio?: () => void;
  showLogout?: boolean;
  onLogout?: () => void;
  showExitPreview?: boolean;
  onExitPreview?: () => void;
  showThemeToggle?: boolean;
  fullscreen?: boolean;
  onToggleFullscreen?: () => void;
  onOverview?: () => void;
  portalJumpLabel?: string | null;
  onPortalJump?: () => void;
  showManualButton?: boolean;
  onOpenManual?: () => void;
  chillerToolbar?: ChillerHudToolbarProps | null;
  weatherPlace?: string | null;
  weatherPlaceSource?: PlaceSource | null;
  latest?: Record<string, TelemetryRecord> | Map<string, TelemetryRecord> | null;
  modeLabel?: string;
  modeTone?: "ops" | "showcase";
  telemetryLabel?: string;
  telemetryTone?: "live" | "delayed" | "offline" | "simulated";
  permissionLabel?: string;
  onToggleShowcase?: () => void;
}) {
  const ct = props.chillerToolbar;
  return (
    <div className={styles.bar} data-testid="runtime-chrome">
      <div className={styles.brandMark} aria-hidden="true"><i /></div>
      <div className={styles.crumbs}>
        {props.crumbs ?? (props.title ? <b>{props.title}</b> : null)}
      </div>
      {props.showDataLabel && props.dataLabel ? <span className="idt-demo-tag">{props.dataLabel}</span> : null}
      {props.modeLabel ? (
        <span className={`${styles.stateChip} ${props.modeTone === "showcase" ? styles.stateChipShowcase : ""}`} data-testid="runtime-mode">
          {props.modeLabel}
        </span>
      ) : null}
      {props.telemetryLabel ? (
        <span className={`${styles.stateChip} ${styles[`stateChip-${props.telemetryTone ?? "offline"}`]}`} data-testid="runtime-telemetry-state">
          {props.telemetryLabel}
        </span>
      ) : null}
      {props.permissionLabel ? <span className={styles.stateChip} data-testid="runtime-permission">{props.permissionLabel}</span> : null}
      <span className={styles.grow} />
      {ct ? (
        <div className={styles.hvacToolbar} data-testid="chiller-hud-toolbar">
          <div className={styles.segGroup} role="group" aria-label="管道视觉三态">
            {PIPE_LOOK_ITEMS.map((item) => (
              <button
                key={item.mode}
                type="button"
                data-testid={`pipe-look-${item.mode}`}
                className={`${styles.segBtn} ${ct.pipeLook === item.mode ? styles.segBtnActive : ""}`}
                onClick={() => ct.onChangePipeLook(item.mode)}
                title={`切换供回水管道为「${item.label}」渲染（供水红 #C8312C / 回水蓝 #3E7CA6）`}
              >
                {item.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            data-testid="toggle-water-flow"
            className={`${styles.pillToggle} ${ct.flowEnabled ? styles.pillToggleOn : ""}`}
            onClick={ct.onToggleFlow}
            title="独立开关管道水流动效（风扇与压力表随运行状态独立保持运转）"
          >
            {ct.flowEnabled ? "⇢ 水流 开" : "⇢ 水流 停"}
          </button>
          <div className={styles.segGroup} role="group" aria-label="机房分区视角">
            {ZONE_ITEMS.map((item) => (
              <button
                key={item.zone}
                type="button"
                data-testid={`zone-focus-${item.zone}`}
                className={`${styles.segBtn} ${ct.activeZone === item.zone ? styles.segBtnActive : ""}`}
                onClick={() => ct.onSelectZone(item.zone)}
              >
                {item.label}
              </button>
            ))}
          </div>
          {ct.canIsolate || ct.isolatedNode ? (
            <button
              type="button"
              data-testid="toggle-device-isolation"
              className={`${styles.pillToggle} ${ct.isolatedNode ? styles.pillIsolateActive : ""}`}
              onClick={ct.onToggleIsolate}
              title={ct.isolatedNode ? `退出「${ct.isolatedNode}」单体隔离并返回全景` : "隐藏其余机组与管网，仅隔离检视当前选中设备"}
            >
              {ct.isolatedNode ? `✕ 退出隔离 (${ct.isolatedNode})` : "⌖ 单体隔离"}
            </button>
          ) : null}
        </div>
      ) : null}
      <RuntimeStatus
        place={props.weatherPlace ?? null}
        placeSource={props.weatherPlaceSource ?? null}
        latest={props.latest}
      />
      <RuntimeClock />
      {props.showThemeToggle ? <ThemeToggle /> : null}
      <Space>
        {props.portalJumpLabel && props.onPortalJump ? (
          <Button
            type="primary"
            data-testid="portal-jump-btn"
            onClick={props.onPortalJump}
            style={{
              background: "linear-gradient(135deg, #0284c7 0%, #06b6d4 100%)",
              borderColor: "#38bdf8",
              boxShadow: "0 0 14px rgba(56, 189, 248, 0.42)",
              fontWeight: 600,
            }}
          >
            {props.portalJumpLabel}
          </Button>
        ) : null}
        {props.showManualButton && props.onOpenManual ? (
          <Button
            data-testid="open-unit-manual"
            onClick={props.onOpenManual}
            style={{
              borderColor: "rgba(56, 189, 248, 0.55)",
              color: "#7dd3fc",
              background: "rgba(14, 165, 233, 0.14)",
            }}
          >
            📘 机组技术手册
          </Button>
        ) : null}
        {props.showExitPreview ? (
          <Button type="primary" data-testid="exit-preview" onClick={props.onExitPreview}>
            退出预览
          </Button>
        ) : null}
        {props.showReturnToStudio ? (
          <Button onClick={props.onReturnToStudio}>返回场景管理</Button>
        ) : null}
        {props.onOverview ? (
          <Button data-testid="camera-overview" onClick={props.onOverview}>视角复位</Button>
        ) : null}
        {props.onToggleShowcase ? (
          <Button data-testid="toggle-showcase-mode" onClick={props.onToggleShowcase}>
            {props.modeTone === "showcase" ? "返回运维视图" : "展示视图"}
          </Button>
        ) : null}
        {props.onToggleFullscreen ? (
          <Button onClick={props.onToggleFullscreen}>{props.fullscreen ? "退出全屏布局" : "全屏展示"}</Button>
        ) : null}
        <Button onClick={() => void window.document.documentElement.requestFullscreen?.()}>浏览器全屏</Button>
        {props.showLogout ? (
          <Button onClick={props.onLogout}>退出</Button>
        ) : null}
      </Space>
    </div>
  );
}
