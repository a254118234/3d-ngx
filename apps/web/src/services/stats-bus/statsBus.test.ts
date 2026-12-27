import { describe, expect, it, vi } from "vitest";
import {
  classifyRunStateFromTelemetry,
  evaluateMetricFreshness,
  formatHonestMetricValue,
  TwinStatsBus,
} from "./statsBus";

describe("WP2.3 TwinStatsBus & Honest Telemetry Semantics", () => {
  it("deduplicates concurrent requests and respects 5s fast / 60s slow TTLs", async () => {
    let clock = 1_765_000_000_000;
    const fetchJson = vi.fn(async (url: string) => {
      await Promise.resolve();
      if (url.includes("/api/energy/scope-summary")) {
        return {
          scope: {
            type: "site",
            id: "f25be590-ef35-11f1-ab10-4ba0b32640cd",
            label: "医院园区",
            includeDescendants: true,
          },
          asOfTs: clock,
          counts: {
            total: 36,
            reporting: 2,
            unconnected: 34,
            running: 2,
            stopped: 0,
            fault: 0,
            stale: 0,
          },
          instant: {
            inletActivePowerKw: { value: 428.5, ts: clock - 10_000, freshness: "FRESH" },
            outdoorTempC: { value: -3.2, ts: clock - 20_000, freshness: "FRESH" },
          },
          alarms: { activeTotal: 0, critical: 0, major: 0, byGroup: [] },
        };
      }
      return {
        from: clock - 86_400_000 * 7,
        to: clock,
        granularity: "day",
        kpi: { tce: 12.4, cost: 65800, co2: 57.6, deviceCount: 1 },
        byKind: [],
        series: [],
      };
    });

    const bus = new TwinStatsBus({ fetchJson: fetchJson as never, now: () => clock });

    // 4 widgets request the same campus scope-summary simultaneously -> only 1 HTTP call
    const [a, b, c, d] = await Promise.all([
      bus.getScopeSummary({ scopeId: "f25be590-ef35-11f1-ab10-4ba0b32640cd" }),
      bus.getScopeSummary({ scopeId: "f25be590-ef35-11f1-ab10-4ba0b32640cd" }),
      bus.getScopeSummary({ scopeId: "f25be590-ef35-11f1-ab10-4ba0b32640cd" }),
      bus.getScopeSummary({ scopeId: "f25be590-ef35-11f1-ab10-4ba0b32640cd" }),
    ]);
    expect(fetchJson).toHaveBeenCalledTimes(1);
    expect(a.counts.total).toBe(36);
    expect(b.counts.unconnected).toBe(34);
    expect(c).toBe(d);

    // Within 5s -> served from cache
    clock += 3_000;
    await bus.getScopeSummary({ scopeId: "f25be590-ef35-11f1-ab10-4ba0b32640cd" });
    expect(fetchJson).toHaveBeenCalledTimes(1);

    // After 6s -> fast channel expires and refetches
    clock += 3_500;
    await bus.getScopeSummary({ scopeId: "f25be590-ef35-11f1-ab10-4ba0b32640cd" });
    expect(fetchJson).toHaveBeenCalledTimes(2);

    // Comprehensive slow channel stays cached for 60s
    await bus.getComprehensive({ siteId: "f25be590-ef35-11f1-ab10-4ba0b32640cd", groupBy: "childAsset" });
    expect(fetchJson).toHaveBeenCalledTimes(3);
    clock += 45_000;
    await bus.getComprehensive({ siteId: "f25be590-ef35-11f1-ab10-4ba0b32640cd", groupBy: "childAsset" });
    expect(fetchJson).toHaveBeenCalledTimes(3);
  });

  it("never misclassifies sys_run_state=1 as RUNNING and enforces tiered freshness + honest labels", () => {
    expect(classifyRunStateFromTelemetry({})).toBe("UNCONNECTED");
    expect(classifyRunStateFromTelemetry({ sys_run_state: 1 })).toBe("STOPPED");
    expect(classifyRunStateFromTelemetry({ sys_run_state: "1" })).toBe("STOPPED");
    expect(classifyRunStateFromTelemetry({ sys_run_state: 2 })).toBe("RUNNING");
    expect(classifyRunStateFromTelemetry({ sys_run_state: 2, sys_fault_level: 2 })).toBe("FAULT");
    expect(classifyRunStateFromTelemetry({ ambient_temp_c: 18.5 })).toBe("UNCONNECTED");
    expect(classifyRunStateFromTelemetry({ ambient_temp: 18.5 })).toBe("UNCONNECTED");

    const now = 1_765_000_000_000;
    // 180s old: stale for realtime (90s), fresh for sensor (600s) and metering (3600s)
    expect(evaluateMetricFreshness(now - 180_000, "realtime", now)).toBe("STALE");
    expect(evaluateMetricFreshness(now - 180_000, "sensor", now)).toBe("FRESH");
    expect(evaluateMetricFreshness(now - 1_200_000, "metering", now)).toBe("FRESH");
    expect(evaluateMetricFreshness(null, "realtime", now)).toBe("UNCONNECTED");
    expect(evaluateMetricFreshness(now, "metering", now, true)).toBe("UNMETERED");

    expect(formatHonestMetricValue(null, { state: "UNMETERED" })).toBe("待装分项表");
    expect(formatHonestMetricValue(null, { state: "UNCONNECTED" })).toBe("待接网关");
  });

  it("disposes all polling timers cleanly on scene switch", () => {
    vi.useFakeTimers();
    const fetchJson = vi.fn(async () => ({
      scope: { type: "site", id: "s1", label: "S1", includeDescendants: true },
      asOfTs: Date.now(),
      counts: { total: 10, reporting: 10, unconnected: 0, running: 8, stopped: 2, fault: 0, stale: 0 },
      instant: {
        inletActivePowerKw: { value: 100, ts: Date.now(), freshness: "FRESH" },
        outdoorTempC: { value: 12, ts: Date.now(), freshness: "FRESH" },
      },
      alarms: { activeTotal: 0, critical: 0, major: 0, byGroup: [] },
    }));
    const bus = new TwinStatsBus({ fetchJson: fetchJson as never });

    bus.subscribeScopeSummary("7eb44bf0-ef85-11f1-ab10-4ba0b32640cd", { scopeId: "s1", intervalMs: 5000 }, () => {});
    bus.subscribeScopeSummary("7eb44bf0-ef85-11f1-ab10-4ba0b32640cd", { scopeId: "s2", intervalMs: 5000 }, () => {});
    expect(bus.activeSubscriptionCount("7eb44bf0-ef85-11f1-ab10-4ba0b32640cd")).toBe(2);

    const disposed = bus.disposeScene("7eb44bf0-ef85-11f1-ab10-4ba0b32640cd");
    expect(disposed).toBe(2);
    expect(bus.activeSubscriptionCount()).toBe(0);
    vi.useRealTimers();
  });
});
