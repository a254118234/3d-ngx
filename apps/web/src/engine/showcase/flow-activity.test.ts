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

  it("keeps the plant flow alive when a circulation pump has real flow", () => {
    const activity = resolvePipeFlowActivity(
      [{ statusKey: "idle", isRun: false }],
      true,
      true,
      [{ statusKey: "running", isRun: true, flowM3h: 526.4, pumpFreq: 35 }],
    );
    expect(activity).toMatchObject({ active: true, running: true, fallback: false });
  });

  it("uses pump frequency as flow evidence when the flow meter is absent", () => {
    const activity = resolvePipeFlowActivity(
      [{ statusKey: "idle", isRun: false }],
      true,
      true,
      [{ statusKey: "running", isRun: false, pumpFreq: 18 }],
    );
    expect(activity).toMatchObject({ active: true, running: true, fallback: false });
  });
});
