import { describe, expect, it } from "vitest";
import type { Device, DeviceDataProvider } from "@idt/shared-types";
import { listRealtimeDevicesFrom } from "./list-realtime";

function device(id: string): Device {
  return {
    id,
    name: id,
    type: "chiller",
    points: [],
    source: "mock",
    createdAt: "now",
    updatedAt: "now",
  };
}

function provider(devices: Device[]): DeviceDataProvider {
  return {
    getDevices: async () => devices,
    getDevice: async (id) => devices.find((item) => item.id === id) ?? null,
    getTelemetry: async () => [],
    subscribeTelemetry: () => () => undefined,
    listTelemetryKeys: async () => [],
  };
}

describe("listRealtimeDevicesFrom scoped roots", () => {
  it("fails closed for an unresolved logical group instead of returning all devices", async () => {
    const result = await listRealtimeDevicesFrom(provider([device("device-1")]), null, {
      roots: ["logical-group-cooling"],
      scopeDimension: "logical",
    });
    expect(result).toEqual([]);
  });

  it("keeps the legacy provider fallback for an untyped physical root", async () => {
    const result = await listRealtimeDevicesFrom(provider([device("device-1")]), null, {
      roots: ["asset-hvac-001"],
    });
    expect(result.map((item) => item.id)).toEqual(["device-1"]);
  });

  it("keeps the unscoped provider fallback when no roots are requested", async () => {
    const result = await listRealtimeDevicesFrom(provider([device("device-1")]), null, {});
    expect(result.map((item) => item.id)).toEqual(["device-1"]);
  });
});
