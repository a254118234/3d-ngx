import {
  getSceneStorageApi,
  pendingBindingsOfLayout,
  type SceneWidgetLayout,
} from "@idt/data-adapter";
import type { DeviceBinding } from "@idt/shared-types";
import type { CustomerSceneRow } from "../../services/scene/customer-scenes";

export interface BindingOverviewRow {
  topologyId: string;
  name: string;
  siteName: string;
  scope: string;
  model: string;
  boundDevices: number;
  boundObjects: number;
  cards: number;
  pending: number;
  spatialMappings: number;
  /** 平台读取失败时的原因，成功为 undefined */
  error?: string;
}

export function modelLabel(row: Pick<CustomerSceneRow, "modelObjectKey" | "modelFileName">): string {
  const key = row.modelObjectKey?.trim() || "";
  if (!key) return "未绑定模型";
  const file = row.modelFileName || key.split("/").pop() || "";
  return key.startsWith("builtin-model:") ? `原版 · ${file}` : `已上传 · ${file}`;
}

/** 把一块大屏的平台绑定和卡片布局汇总成一行。 */
export function summarizeBindingOverview(
  row: CustomerSceneRow,
  bindings: DeviceBinding[],
  layout: (Pick<SceneWidgetLayout, "widgets"> & { spatialMappings?: unknown[] }) | null,
): BindingOverviewRow {
  const deviceIds = new Set(bindings.map((item) => item.deviceId || item.target?.entityId).filter(Boolean));
  const objects = new Set(bindings.map((item) => item.sceneEntityId).filter(Boolean));
  return {
    topologyId: row.topologyId,
    name: row.name,
    siteName: row.siteName || "未绑定项目",
    scope: row.rootNames?.length ? row.rootNames.join(" / ") : "整个项目",
    model: modelLabel(row),
    boundDevices: deviceIds.size,
    boundObjects: objects.size,
    cards: layout?.widgets?.length ?? 0,
    pending: pendingBindingsOfLayout(layout).items.length,
    spatialMappings: Array.isArray(layout?.spatialMappings) ? layout!.spatialMappings!.length : 0,
  };
}

/** 只读平台数据，不看本机草稿，保证换浏览器看到的一致。 */
export async function loadBindingOverview(rows: CustomerSceneRow[]): Promise<BindingOverviewRow[]> {
  const storage = getSceneStorageApi();
  const scenes = rows.filter((row) => row.screenKind === "3d");
  return Promise.all(scenes.map(async (row) => {
    if (!storage) return { ...summarizeBindingOverview(row, [], null), error: "平台未连接" };
    try {
      const [bindings, widgets] = await Promise.all([
        storage.getBindings(row.topologyId),
        storage.getWidgets(row.topologyId),
      ]);
      return summarizeBindingOverview(row, bindings.bindings ?? [], widgets as never);
    } catch (reason) {
      return {
        ...summarizeBindingOverview(row, [], null),
        error: reason instanceof Error ? reason.message : "读取失败",
      };
    }
  }));
}
