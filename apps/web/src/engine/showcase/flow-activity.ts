export interface FlowUnitStateLike {
  isRun?: boolean;
  statusKey?: string;
}

export interface FlowPumpStateLike extends FlowUnitStateLike {
  flowM3h?: number;
  pumpFreq?: number;
}

export interface PipeFlowActivity {
  active: boolean;
  fallback: boolean;
  running: boolean;
  telemetryReady: boolean;
}

const UNKNOWN_FLOW_STATES = new Set(["unknown", "unconnected"]);

/**
 * Keeps the plant pipe animation visible while telemetry is unavailable.
 * The fallback is a visual heartbeat only. Explicit idle, standby, alarm, or
 * fault states remain authoritative and stop the corresponding branch.
 */
export function resolvePipeFlowActivity(
  unitStates: readonly FlowUnitStateLike[],
  telemetryReady: boolean,
  pipeFlowEnabled: boolean,
  pumpStates: readonly FlowPumpStateLike[] = [],
): PipeFlowActivity {
  const pumpEvidence = pumpStates.some(
    (pump) => pump?.isRun === true
      || Number(pump?.flowM3h) > 0.01
      || Number(pump?.pumpFreq) >= 10,
  );
  const running = unitStates.some((unit) => unit?.isRun === true) || pumpEvidence;
  const hasReliableState = unitStates.some(
    (unit) => unit?.statusKey && !UNKNOWN_FLOW_STATES.has(unit.statusKey),
  );
  const fallback = !telemetryReady || !hasReliableState;
  return {
    active: pipeFlowEnabled && (running || fallback),
    fallback,
    running,
    telemetryReady,
  };
}

export function pipeBranchIsActive(
  unit: FlowUnitStateLike | undefined,
  index: number,
  activity: PipeFlowActivity,
): boolean {
  if (index < 0) return activity.active;
  if (unit?.isRun === true) return true;
  // A disconnected stream cannot safely use a materialized `idle` snapshot.
  // Keep the plant heartbeat visible until live telemetry is available again.
  if (activity.fallback && !activity.telemetryReady) return true;
  return activity.fallback && (!unit?.statusKey || UNKNOWN_FLOW_STATES.has(unit.statusKey));
}
