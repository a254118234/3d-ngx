import { useMemo, useState } from "react";
import type { Device, DeviceBinding } from "@idt/shared-types";
import styles from "./RuntimeShell.module.css";

export function SceneContextRail(props: {
  sceneName: string;
  devices: Device[];
  bindings: DeviceBinding[];
  selectedNode?: string | null;
  onSelectDevice: (device: Device) => void;
}) {
  const [query, setQuery] = useState("");
  const boundByDevice = new Map(
    props.bindings.filter((item) => item.deviceId).map((item) => [item.deviceId as string, item]),
  );
  const normalizedQuery = query.trim().toLowerCase();
  const visibleDevices = useMemo(
    () => props.devices.filter((device) => {
      if (!normalizedQuery) return true;
      return `${device.id} ${device.label || ""} ${device.name || ""} ${device.type || ""}`
        .toLowerCase()
        .includes(normalizedQuery);
    }),
    [normalizedQuery, props.devices],
  );

  return (
    <aside className={styles.contextRail} aria-label="场景设备树" data-testid="scene-context-rail">
      <div className={styles.contextRailHeader}>
        <div className={styles.contextRailTitle}>场景设备</div>
        <span className={styles.contextRailCount}>{visibleDevices.length}/{props.devices.length}</span>
      </div>
      <div className={styles.contextRailScene} title={props.sceneName}>⌂ {props.sceneName}</div>
      <div className={styles.contextRailHint}>点击设备可定位三维对象</div>
      <input
        className={styles.contextRailSearch}
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="搜索设备名称、编号或类型"
        aria-label="搜索场景设备"
      />
      <div className={styles.contextRailList} role="tree" aria-label="设备列表">
        {props.devices.length === 0 ? <div className={styles.contextRailEmpty}>暂无设备</div> : null}
        {props.devices.length > 0 && visibleDevices.length === 0 ? <div className={styles.contextRailEmpty}>没有匹配设备，换个关键词试试</div> : null}
        {visibleDevices.map((device) => {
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
    </aside>
  );
}
