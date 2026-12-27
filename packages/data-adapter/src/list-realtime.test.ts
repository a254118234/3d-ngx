import { describe, expect, it, vi } from "vitest";
import { GuardHttpError } from "./guard-client";
import { listRealtimeDevicesFrom } from "./list-realtime";

const siteId = "11111111-2222-3333-4444-555555555555";
const deviceId = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";

function customerDevice() {
  return {
    id: deviceId,
    name: "1# 热泵",
    label: "1# 热泵",
    type: "HVAC_HEAT_PUMP",
    additionalInfo: {},
  };
}

describe("listRealtimeDevicesFrom scope fail-closed", () => {
  it("客户范围接口不可用时不回退到客户全量实时设备", async () => {
    const requestJson = vi.fn(async (_method: string, path: string) => {
      if (path.startsWith("/api/customer/")) return { data: [customerDevice()], hasNext: false };
      throw new GuardHttpError("site scope unavailable", 404);
    });
    const client = { requestJson, getState: () => ({}) } as never;

    const result = await listRealtimeDevicesFrom(
      { getDevices: vi.fn(async () => [customerDevice()]) } as never,
      client,
      { customerId: "customer-tianjiao", siteId },
    );

    expect(result).toEqual([]);
  });

  it("租户兼容场景保留旧接口不可用时的宽容回退", async () => {
    const device = customerDevice();
    const requestJson = vi.fn(async () => {
      throw new GuardHttpError("site scope unavailable", 404);
    });
    const result = await listRealtimeDevicesFrom(
      { getDevices: vi.fn(async () => [device]) } as never,
      { requestJson } as never,
      { siteId },
    );

    expect(result).toEqual([device]);
  });

  it("客户范围没有连接网关时返回空集合", async () => {
    const result = await listRealtimeDevicesFrom(
      { getDevices: vi.fn(async () => [customerDevice()]) } as never,
      null,
      { customerId: "customer-tianjiao", siteId },
    );

    expect(result).toEqual([]);
  });
});
