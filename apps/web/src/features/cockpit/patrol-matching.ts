export interface PatrolItem {
  id: string;
  name: string;
  reason: string;
  kind: "alert" | "advice" | "clear" | "unknown";
  prescriptionId?: string;
}

type RecordRow = Record<string, unknown>;

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

interface DeviceSnapshot {
  name: string;
  siteId: string;
  uncertain: boolean;
  active: Set<string | RecordRow>;
  alarmType?: string;
  pending?: RecordRow;
}

// site-devices defines the authorized scope. The patrol overview can span multiple sites.
export function matchPatrolItems(
  devices: RecordRow[],
  alarms: RecordRow[],
  prescriptions: RecordRow[],
  complete: boolean,
): PatrolItem[] {
  const index = new Map<string, DeviceSnapshot>();
  for (const device of devices) {
    const id = text(device?.id);
    if (!id || index.has(id)) continue;
    index.set(id, {
      name: text(device.label) || text(device.name) || "未命名设备",
      siteId: text(device.siteId),
      uncertain: !complete,
      active: new Set(),
    });
  }

  function match(id: unknown, siteId: unknown) {
    const device = index.get(text(id));
    if (device?.siteId && text(siteId) && device.siteId !== text(siteId)) {
      device.uncertain = true;
      return undefined;
    }
    return device;
  }

  for (const alarm of alarms) {
    if (alarm?.cleared === true) continue;
    const device = match(alarm?.originatorId ?? alarm?.deviceId, alarm?.siteId);
    if (!device) continue;
    // Acknowledgement does not clear an alarm. Only an explicit false confirms it is active.
    if (alarm.cleared === false) {
      device.active.add(text(alarm.id) || alarm);
      device.alarmType ||= text(alarm.type);
    } else {
      device.uncertain = true;
    }
  }

  for (const rx of prescriptions) {
    const status = text(rx?.status);
    if (["verified", "tuning_applied", "dismissed"].includes(status)) continue;
    const device = match(rx?.deviceId, rx?.siteId);
    if (!device) continue;
    if (status === "pending") device.pending ??= rx;
    else device.uncertain = true;
  }

  return Array.from(index, ([id, device]): PatrolItem => {
    const { name, pending, active, alarmType, uncertain } = device;
    const prescriptionId = text(pending?.id);
    const ref = prescriptionId ? { id, name, prescriptionId } : { id, name };
    if (active.size) {
      return { ...ref, kind: "alert", reason: `${active.size} 条未解除 · ${alarmType || "设备告警"}` };
    }
    if (pending) return { ...ref, kind: "advice", reason: text(pending.title) || "有巡检建议待确认" };
    if (uncertain) return { ...ref, kind: "unknown", reason: "记录不完整，请核对" };
    return { ...ref, kind: "clear", reason: "本批未匹配到待办" };
  });
}
