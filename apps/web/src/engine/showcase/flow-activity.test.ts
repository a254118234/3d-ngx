import { describe, expect, it } from "vitest";
import { pipeBranchIsActive, resolvePipeFlowActivity } from "./flow-activity";

describe("pipe flow activity", () => {
  it("keeps a low-speed visual heartbeat when telemetry is unavailable", () => {
    const activity = resolvePipeFlowActivity(
      [{ statusKey: "unknown" }, { statusKey: "unconnected" }],
      false,
      true,
    );
    expect(activity).toMatchObject({ active: true, fallback: true, running: false, telemetryReady: false });
    expect(pipeBranchIsActive({ statusKey: "unknown" }, 0, activity)).toBe(true);
  });

  it("keeps every branch alive when only a stale idle snapshot remains", () => {
    const activity = resolvePipeFlowActivity(
      [{ statusKey: "idle", isRun: false }, { statusKey: "standby", isRun: false }],
      false,
      true,
    );
    expect(activity).toMatchObject({ active: true, fallback: true, telemetryReady: false });
    expect(pipeBranchIsActive({ statusKey: "idle", isRun: false }, 0, activity)).toBe(true);
    expect(pipeBranchIsActive({ statusKey: "standby", isRun: false }, 1, activity)).toBe(true);
  });

  it("stops known idle branches instead of inventing live flow", () => {
    const activity = resolvePipeFlowActivity(
      [{ statusKey: "idle", isRun: false }, { statusKey: "standby", isRun: false }],
      true,
      true,
    );
    expect(activity).toMatchObject({ active: false, fallback: false });
    expect(pipeBranchIsActive({ statusKey: "idle", isRun: false }, 0, activity)).toBe(false);
  });

  it("honors the explicit master switch", () => {
    const activity = resolvePipeFlowActivity([{ statusKey: "unknown" }], false, false);
    expect(activity.active).toBe(false);
  });
});
