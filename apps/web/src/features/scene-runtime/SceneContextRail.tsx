import type { Device, DeviceBinding } from "@idt/shared-types";
import styles from "./RuntimeShell.module.css";

export function SceneContextRail(props: {
  sceneName: string;
  devices: Device[];
  bindings: DeviceBinding[];
  selectedNode?: string | null;
  onSelectDevice: (device: Device) => void;
}) {
  const boundByDevice = new Map(
    props.bindings.filter((item) => item.deviceId).map((item) => [item.deviceId as string, item]),
  );

  return (
    <aside className={styles.contextRail} aria-label="场景设备树" data-testid="scene-context-rail">
      <div className={styles.contextRailTitle}>场景设备</div>
      <div className={styles.contextRailScene} title={props.sceneName}>⌂ {props.sceneName}</div>
      <div className={styles.contextRailHint}>点击设备可定位三维对象</div>
      <div className={styles.contextRailList} role="tree" aria-label="设备列表">
        {props.devices.length === 0 ? <div className={styles.contextRailEmpty}>暂无设备</div> : null}
        {props.devices.slice(0, 80).map((device) => {
          const binding = boundByDevice.get(device.id);
          const selected = Boolean(binding?.sceneEntityId && binding.sceneEntityId === props.selectedNode);
          return (
            <button
              key={device.id}
              type="button"
              role="treeitem"
              aria-selected={selected}
              className={`${styles.contextRailItem} ${selected ? styles.contextRailItemActive : ""}`}
              onClick={() => props.onSelectDevice(device)}
              title={device.label || device.name}
            >
              <span className={`${styles.contextRailDot} ${device.source === "guard" ? styles.contextRailDotLive : ""}`} />
              <span className={styles.contextRailLabel}>{device.label || device.name}</span>
              <span className={styles.contextRailType}>{device.type}</span>
            </button>
          );
        })}
      </div>
      {props.devices.length > 80 ? <div className={styles.contextRailHint}>已显示前 80 台设备</div> : null}
    </aside>
  );
}
