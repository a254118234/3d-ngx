import type { ActionMapping, DeviceBinding, DeviceStatus, ParsedHmiScene, TelemetryRecord } from "@idt/shared-types";
import { evalStatus, STATUS_COLOR } from "../../utils/status";
import { bindingRunningState, isTruthyState, readLatest, SYS_RUN_STATE_KEY } from "../../utils/device-plates";
import { EngineManager, type HvacLed6State } from "../core/EngineManager";

export function isFanOrLedAction(actionId: string, label = ""): boolean {
  const text = `${actionId} ${label}`.toLowerCase();
  return /spin|blink|fan|led|风扇|指示灯|叶轮/.test(text);
}

export function isVisualDriveAction(actionId: string, label = ""): boolean {
  const text = `${actionId} ${label}`.toLowerCase();
  if (/(^|[:/_-])(start|stop)([:/_-]|$)/.test(text) || /启动|停止/.test(`${actionId} ${label}`)) return false;
  return /spin|blink|fan|led|风扇|指示灯|叶轮|swing|gauge|door|摆针|柜门|flow|open|close|管道|流动|阀门|仪表/.test(text);
}

function independentlyBound(mapping: ActionMapping | undefined): boolean {
  return Boolean(mapping?.telemetryKey);
}

/**
 * 3D 模型机身染色策略：仅告警（alarm）与预警（warning）染色，正常与停机保留近黑工业机身原色。
 */
export function statusTint(status: DeviceStatus): string | null {
  return status === "alarm" || status === "warning" ? STATUS_COLOR[status] : null;
}

/**
 * 推导设备运行指示灯六态（对齐 hvac-3d-showcase SKILL §5.2 & scada3d-seed.json）：
 * - fault (#E05D61 闪烁): sys_run_state === 8 或 sys_fault_level >= 2
 * - alarm (#F28C28 闪烁): sys_fault_level === 1 或 alarm_active === true
 * - standby (#6ACAA3 常亮): sys_run_state in {4, 7}（待机 / 防冻备用）
 * - running (#3CCF6A 常亮): sys_run_state in {2, 5, 6} 或 running === true
 * - idle (#8A96A3 熄灭): sys_run_state in {1, 3} 或 running === false
 */
export function resolveLed6State(binding: DeviceBinding, latest: Map<string, TelemetryRecord>): HvacLed6State {
  const did = binding.deviceId;
  if (!did) return "idle";

  const faultLvRow = readLatest(latest, did, ["sys_fault_level", "system_fault"]);
  const faultLv = faultLvRow ? Number(faultLvRow.value) : 0;
  const sysRow = readLatest(latest, did, [SYS_RUN_STATE_KEY, "unit_status"]);
  const sysCode = sysRow ? Number(sysRow.value) : NaN;
  const alarmRow = readLatest(latest, did, ["alarm_active"]);
  const alarmActive = alarmRow ? isTruthyState(alarmRow.value) : false;
  const unitSwRow = readLatest(latest, did, ["unit_switch"]);
  const runRow = readLatest(latest, did, ["running"]);
  const lockRow = readLatest(latest, did, ["alarm_lock"]);
  const codeRow = readLatest(latest, did, ["alarm_code"]);
  const codeUpper = codeRow ? String(codeRow.value ?? "").trim().toUpperCase() : "";
  const stoppedPlcStandby =
    unitSwRow !== null &&
    unitSwRow !== undefined &&
    String(unitSwRow.value ?? "").trim() !== "" &&
    Number(unitSwRow.value) === 0 &&
    !(runRow && isTruthyState(runRow.value)) &&
    !(lockRow && isTruthyState(lockRow.value)) &&
    sysCode !== 8 &&
    (!codeUpper || codeUpper === "0" || codeUpper === "NONE" || codeUpper.startsWith("PLC_FLT_") || codeUpper.startsWith("CARRIER_"));
  if (stoppedPlcStandby) return "idle";

  if (sysCode === 8 || faultLv >= 2) return "fault";
  if (faultLv === 1 || alarmActive) return "alarm";
  if (sysCode === 4 || sysCode === 7) return "standby";
  if (sysCode === 2 || sysCode === 5 || sysCode === 6) return "running";
  if (sysCode === 1 || sysCode === 3) return "idle";

  const running = bindingRunningState(binding, latest);
  return running ? "running" : "idle";
}

export function applyBindingsToScene(
  hmi: ParsedHmiScene | null,
  bindings: DeviceBinding[],
  latest: Map<string, TelemetryRecord>,
): void {
  const engine = EngineManager.instance;
  const byNode = new Map<string, DeviceBinding>();
  for (const binding of bindings) {
    if (binding.sceneEntityId) byNode.set(binding.sceneEntityId, binding);
  }

  for (const binding of bindings) {
    const entity = binding.sceneEntityId;
    const status = evalStatus(binding, latest);
    engine.tintStatus(entity, statusTint(status));

    const led6State = resolveLed6State(binding, latest);
    // 风扇只跟真实运转走（standby 待机平滑 pause 不旋转，Pitfall #28 绝不受管道水流开关影响）
    const fanShouldSpin = led6State === "running" || (led6State === "alarm" && isRunning(binding, latest));

    for (const action of binding.actionMappings) {
      if (!isVisualDriveAction(action.actionId, action.label)) continue;
      const shouldPlay = resolveAction(binding, action, latest);
      if (action.actionId.includes("spin") || action.label.includes("风扇")) {
        engine.setSpin(entity, fanShouldSpin);
        if (action.clip) engine.playNamedAnimation(action.clip, fanShouldSpin, entity);
        continue;
      }
      if (action.actionId.includes("blink") || action.label.includes("指示灯")) {
        engine.setIndicator6State(entity, led6State);
        if (action.clip) {
          engine.playNamedAnimation(action.clip, led6State === "fault" || led6State === "alarm", entity);
        }
        continue;
      }
      if (action.clip) engine.playNamedAnimation(action.clip, shouldPlay, entity);
      if (action.actionId.includes("swing:gauge") || action.label.includes("摆针") || action.label.includes("指针")) {
        engine.setSwing(entity, shouldPlay, "gauge");
      }
      if (action.actionId.includes("swing:door") || action.label.includes("柜门")) {
        engine.setSwing(entity, shouldPlay, "door");
      }
    }

    const signalDevice = hmi?.devices.find((d) => d.node === entity);
    if (signalDevice) {
      for (const action of signalDevice.actions) {
        const mapped = binding.actionMappings.find((item) => item.actionId === action.id);
        if (independentlyBound(mapped)) continue;
        if (action.id.includes("spin") || action.label.includes("风扇")) {
          engine.setSpin(entity, fanShouldSpin);
          if (action.clip) engine.playNamedAnimation(action.clip, fanShouldSpin, entity);
        }
        if (action.id.includes("blink") || action.label.includes("指示灯")) {
          engine.setIndicator6State(entity, led6State);
          if (action.clip) {
            engine.playNamedAnimation(action.clip, led6State === "fault" || led6State === "alarm", entity);
          }
        }
      }
    }
  }

  if (!hmi) return;

  const valveOpen = new Map<string, boolean>();
  for (const valve of hmi.valves) {
    const binding = byNode.get(valve.node);
    const mapped = binding?.actionMappings.find((item) => item.actionId === "open" || item.actionId === "close");
    if (binding && independentlyBound(mapped)) {
      valveOpen.set(valve.node, isOpen(binding, latest));
    } else {
      valveOpen.set(valve.node, valve.open ?? true);
    }
    if (valve.clips?.open) engine.playNamedAnimation(valve.clips.open, valveOpen.get(valve.node) === true, valve.node);
    if (valve.clips?.close) engine.playNamedAnimation(valve.clips.close, valveOpen.get(valve.node) === false, valve.node);
    engine.setValveTint(valve.node, valveOpen.get(valve.node) === true);
  }

  const masterFlow = engine.getFlowMasterEnabled();
  for (const pipe of hmi.pipes) {
    const binding = byNode.get(pipe.node);
    const mapped = binding?.actionMappings.find((item) => item.actionId === "flow");
    let on: boolean;
    if (binding && independentlyBound(mapped)) {
      on = resolveAction(binding, mapped!, latest);
    } else {
      const closers = (pipe.valves ?? []).filter((id) => hmi.valves.find((item) => item.node === id)?.stopsFlow);
      on = closers.every((id) => valveOpen.get(id) !== false);
    }
    if (pipe.flowClip) engine.playNamedAnimation(pipe.flowClip, on && masterFlow, pipe.node);
    engine.setPipeFlowing(pipe.node, on && masterFlow);
  }

  for (const instrument of hmi.instruments) {
    const binding = byNode.get(instrument.node);
    const mappedOn = binding?.actionMappings.find((item) => item.actionId === "on");
    const mappedOff = binding?.actionMappings.find((item) => item.actionId === "off");
    let on: boolean;
    if (binding && (independentlyBound(mappedOn) || independentlyBound(mappedOff))) {
      on = mappedOn ? resolveAction(binding, mappedOn, latest) : !resolveAction(binding, mappedOff!, latest);
    } else {
      const pipe = hmi.pipes.find((item) => item.node === instrument.pipe || item.instruments.includes(instrument.node));
      const closers = (pipe?.valves ?? []).filter((id) => hmi.valves.find((item) => item.node === id)?.stopsFlow);
      on = closers.every((id) => valveOpen.get(id) !== false);
    }
    if (instrument.clips?.on) engine.playNamedAnimation(instrument.clips.on, on, instrument.node);
    if (instrument.clips?.off) engine.playNamedAnimation(instrument.clips.off, !on, instrument.node);
  }
}

export function isRunning(binding: DeviceBinding, latest: Map<string, TelemetryRecord>): boolean {
  return bindingRunningState(binding, latest) === true;
}

function isOpen(binding: DeviceBinding, latest: Map<string, TelemetryRecord>): boolean {
  const keys = [
    ...binding.actionMappings.filter((m) => m.actionId === "open" || m.actionId === "close").map((m) => m.telemetryKey),
    ...binding.telemetryMappings
      .filter((m) => /开关|开度|open/.test(`${m.label} ${m.field} ${m.telemetryKey}`))
      .flatMap((m) => [m.telemetryKey, m.field]),
  ];
  const row = readLatest(latest, binding.deviceId, keys);
  if (!row) return true;
  if (typeof row.value === "number") return row.value > 0;
  return isTruthyState(row.value);
}

function resolveAction(
  binding: DeviceBinding,
  action: ActionMapping,
  latest: Map<string, TelemetryRecord>,
): boolean {
  if (!action.telemetryKey) {
    if (isFanOrLedAction(action.actionId, action.label)) return isRunning(binding, latest);
    if (action.whenValue === false) return false;
    if (action.whenValue === true) return true;
    return false;
  }
  const row = readLatest(latest, binding.deviceId, [action.telemetryKey]);
  if (!row) return false;
  if (action.whenValue === undefined) return isTruthyState(row.value);
  return String(row.value) === String(action.whenValue);
}
