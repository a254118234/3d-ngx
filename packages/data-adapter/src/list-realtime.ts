/**
 * 可绑定的实时设备列表。平台列表不会只返回实时设备，
 * 按场站或拓扑过滤时也要在适配器里排除虚拟设备。
 */
import type { Device, DeviceDataProvider } from "@idt/shared-types";
import { GuardHttpError, type GuardClient } from "./guard-client";
import { isRealtimePlatformDevice } from "./device-virtual";
import { TopologyApi, type TopologyDeviceNode } from "./topology-client";
import { listCustomerPlatformDevices } from "./customers";

export interface RealtimeDeviceQuery {
  /** 场站资产 ID。走已有 GET /api/energy/site-devices，再与实时设备求交。 */
  siteId?: string;
  /** 拓扑 ID。与拓扑设备节点求交。 */
  topologyId?: string;
  /**
   * 分组（资产子树）ID 列表 —— 场站下的用能分项 / 区域 / 用能性质 / 空间位置。
   *
   * <p>与 `siteId` 的差别：`siteId` 是整座场站，`roots` 是场站里的某一棵子树。
   * 两者可同时给（交集），此时 roots 进一步收窄。
   *
   * <p>取数走 TB 通用关系接口 `GET /api/relations/info/from/ASSET/{id}`，
   * 因为它天然按资产树组织；后端 `site-devices` 没有分组参数。
   */
  roots?: string[];
  /** 仅场站列表支持，按名称/显示名包含过滤。 */
  nameFilter?: string;
  /** 租户在该客户场景里绑定时，走 GET /api/customer/{customerId}/devices。 */
  customerId?: string;
}

/** 关系查询返回里我们只关心「指向哪个实体」。 */
interface RelationInfoRow {
  type?: string;
  to?: { entityType?: string; id?: string };
}

/**
 * 一个分组（资产子树）下的设备 ID。
 *
 * <p>只取**直接**挂在分组上的 DEVICE。分组的嵌套由调用方决定怎么处理 ——
 * 这里的任务是「这一个分组」，把递归语义混进来会让上层的交集逻辑变得不可推断。
 */
const PLATFORM_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isPlatformEntityUuid(raw: string | undefined | null): raw is string {
  if (!raw) return false;
  const s = raw.trim().toLowerCase();
  return (
    PLATFORM_UUID_RE.test(s) &&
    s !== "00000000-0000-0000-0000-000000000000" &&
    s !== "13814000-1dd2-11b2-8080-808080808080"
  );
}

async function listGroupDeviceIds(client: GuardClient, groupId: string): Promise<string[]> {
  if (!isPlatformEntityUuid(groupId)) return [];
  const rows = await client.requestJson<RelationInfoRow[]>(
    "GET",
    `/api/relations/info/from/ASSET/${groupId}`,
  );
  return (rows ?? [])
    .filter((row) => (row.to?.entityType ?? "") === "DEVICE")
    .map((row) => row.to?.id ?? "")
    .filter((id) => id.length > 0);
}

export function intersectRealtimeDevices(devices: Device[], nodes: TopologyDeviceNode[]): Device[] {
  const byId = new Map(
    devices.filter(isRealtimePlatformDevice).map((device) => [device.id, device]),
  );
  const seen = new Set<string>();
  const out: Device[] = [];
  for (const node of nodes) {
    const id = node.entityId || node.id;
    const device = byId.get(id);
    if (!device || seen.has(device.id)) continue;
    seen.add(device.id);
    out.push(device);
  }
  return out;
}

interface SiteDevicePage {
  data?: Array<{ id?: string }>;
  hasNext?: boolean;
  truncated?: boolean;
}

async function listSiteDeviceIds(
  client: GuardClient,
  siteId: string,
  nameFilter?: string,
): Promise<{ ids: string[]; truncated: boolean }> {
  if (!isPlatformEntityUuid(siteId)) return { ids: [], truncated: false };
  const ids: string[] = [];
  let truncated = false;
  for (let page = 0; page < 50; page += 1) {
    const query = new URLSearchParams({
      siteId,
      pageSize: "200",
      page: String(page),
    });
    if (nameFilter) query.set("nameFilter", nameFilter);
    const payload = await client.requestJson<SiteDevicePage>(
      "GET",
      `/api/energy/site-devices?${query.toString()}`,
    );
    for (const row of payload.data ?? []) {
      const id = typeof row.id === "string" ? row.id.trim() : "";
      if (id) ids.push(id);
    }
    if (payload.truncated) truncated = true;
    if (!payload.hasNext) break;
  }
  return { ids, truncated };
}

/**
 * 先取平台实时设备（已排除虚拟），再按场站和/或拓扑求交。
 * site-devices 与拓扑节点都没有 deviceVirtual，不能单独当作可绑定列表。
 */
export async function listRealtimeDevicesFrom(
  provider: DeviceDataProvider,
  client: GuardClient | null,
  query?: RealtimeDeviceQuery,
): Promise<Device[]> {
  const customerId = query?.customerId?.trim();
  const realtime = customerId && client
    ? await listCustomerPlatformDevices(client, customerId)
    : (await provider.getDevices()).filter(isRealtimePlatformDevice);
  const siteId = query?.siteId?.trim();
  const topologyId = query?.topologyId?.trim();
  /* 空串与纯空白都当「没给」；分组可能给多个（多选场景） */
  const roots = (query?.roots ?? []).map((r) => r.trim()).filter((r) => r.length > 0);
  if (!siteId && !topologyId && roots.length === 0) return realtime;
  // 客户项目范围是授权边界。范围接口不可用、ID 非法或未连接时不能退化成
  // 该客户下的全量实时设备。租户级兼容场景仍保留历史宽容行为。
  const strictScope = Boolean(customerId && (siteId || topologyId || roots.length > 0));
  if (!client) return strictScope ? [] : realtime;

  let allowed: Set<string> | null = null;
  if (siteId && isPlatformEntityUuid(siteId)) {
    try {
      const { ids, truncated } = await listSiteDeviceIds(client, siteId, query?.nameFilter);
      if (truncated) {
        console.warn("按项目空间扫描设备达到平台上限，结果可能不全", siteId);
      }
      allowed = new Set(ids);
    } catch (error) {
      if (!isSiteDevicesUnavailable(error)) throw error;
      allowed = strictScope ? new Set() : null;
    }
  } else if (siteId && strictScope) {
    allowed = new Set();
  }
  if (topologyId && isPlatformEntityUuid(topologyId)) {
    try {
      const nodes = await new TopologyApi(client).listDeviceNodes(topologyId);
      const topo = new Set(nodes.map((node) => node.entityId || node.id));
      allowed = allowed ? new Set([...allowed].filter((id) => topo.has(id))) : topo;
    } catch (error) {
      if (!(error instanceof GuardHttpError && (error.status === 404 || error.status === 400))) {
        throw error;
      }
      if (strictScope) allowed = new Set();
    }
  } else if (topologyId && strictScope) {
    allowed = new Set();
  }
  /*
   * 分组（资产子树）。多个分组取**并集**：用户勾两个分项时想看的是这两块的合集，
   * 而不是它们的交集（交集通常为空，会让人以为「这分组没设备」）。
   *
   * 与 siteId 相交见下方 `allowed` 的收敛逻辑。
   */
  const validRoots = roots.filter(isPlatformEntityUuid);
  if (validRoots.length > 0) {
    try {
      const perRoot = await Promise.all(validRoots.map((root) => listGroupDeviceIds(client, root)));
      const groupIds = new Set<string>();
      for (const ids of perRoot) for (const id of ids) groupIds.add(id);
      allowed = allowed ? new Set([...allowed].filter((id) => groupIds.has(id))) : groupIds;
    } catch (error) {
      if (!(error instanceof GuardHttpError && (error.status === 404 || error.status === 400))) {
        throw error;
      }
      /* 客户范围关系接口不可用时保持空集合，不能退化成客户全量设备。 */
      if (strictScope) allowed = new Set();
    }
  } else if (roots.length > 0 && strictScope) {
    allowed = new Set();
  }
  if (!allowed) {
    if (query?.nameFilter) {
      const kw = query.nameFilter.trim().toLowerCase();
      return realtime.filter((d) => `${d.label ?? ""} ${d.name}`.toLowerCase().includes(kw));
    }
    return realtime;
  }
  return realtime.filter((device) => allowed.has(device.id));
}

export function isSiteDevicesUnavailable(error: unknown): boolean {
  return error instanceof GuardHttpError && (error.status === 404 || error.status === 400);
}
