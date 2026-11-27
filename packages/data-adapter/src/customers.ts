import type { Device } from "@idt/shared-types";
import type { GuardClient } from "./guard-client";
import { toGuardDevice, type GuardDeviceRow } from "./guard-device";
import { isRealtimePlatformDevice } from "./device-virtual";

export interface PlatformCustomer {
  id: string;
  name: string;
}

interface ThingsBoardId {
  id?: string;
  entityType?: string;
}

interface ThingsBoardCustomer {
  id?: ThingsBoardId | string;
  title?: string;
  name?: string;
}

interface ThingsBoardPage<T> {
  data?: T[];
  hasNext?: boolean;
}

function customerId(row: ThingsBoardCustomer): string | undefined {
  if (typeof row.id === "string" && row.id) return row.id;
  if (row.id && typeof row.id === "object" && typeof row.id.id === "string" && row.id.id) {
    return row.id.id;
  }
  return undefined;
}

/** 使用平台已有客户列表接口，不在 3D-NGX 另造客户库。若网关仅暴露 /api/tenant/customers 分页则自动兜底。 */
export async function listPlatformCustomers(client: GuardClient): Promise<PlatformCustomer[]> {
  const rows: PlatformCustomer[] = [];
  const pageSize = 100;
  let baseEndpoint = "/api/customers";
  for (let page = 0; page < 50; page += 1) {
    let result: ThingsBoardPage<ThingsBoardCustomer> | ThingsBoardCustomer[] | undefined;
    try {
      result = await client.requestJson<ThingsBoardPage<ThingsBoardCustomer> | ThingsBoardCustomer[]>(
        "GET",
        `${baseEndpoint}?pageSize=${pageSize}&page=${page}`,
      );
    } catch (error) {
      const status = (error as { status?: number } | null)?.status;
      if (page === 0 && baseEndpoint === "/api/customers" && status === 404) {
        baseEndpoint = "/api/tenant/customers";
        result = await client.requestJson<ThingsBoardPage<ThingsBoardCustomer> | ThingsBoardCustomer[]>(
          "GET",
          `${baseEndpoint}?pageSize=${pageSize}&page=${page}`,
        );
      } else {
        throw error;
      }
    }
    const data = Array.isArray(result) ? result : (result?.data ?? []);
    for (const row of data) {
      const id = customerId(row);
      if (!id) continue;
      rows.push({ id, name: row.title || row.name || id });
    }
    const hasNext = Array.isArray(result) ? false : Boolean(result?.hasNext);
    if (!hasNext || data.length === 0) break;
  }
  return rows;
}

interface ThingsBoardDevicePage {
  data?: GuardDeviceRow[];
  hasNext?: boolean;
}

/** 现有平台接口：租户给该客户绑定时走 GET /api/customer/{customerId}/devices，只要实时设备。 */
export async function listCustomerPlatformDevices(client: GuardClient, customerId: string): Promise<Device[]> {
  if (!customerId) return [];
  const rows: Device[] = [];
  const pageSize = 100;
  for (let page = 0; page < 50; page += 1) {
    const result = await client.requestJson<ThingsBoardDevicePage>(
      "GET",
      `/api/customer/${encodeURIComponent(customerId)}/devices?pageSize=${pageSize}&page=${page}`,
    );
    const data = result?.data ?? [];
    for (const row of data) {
      const device = toGuardDevice(row);
      if (device.id && isRealtimePlatformDevice(device)) rows.push(device);
    }
    if (!result?.hasNext || data.length === 0) break;
  }
  return rows;
}
