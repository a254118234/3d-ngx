/**
 * 工艺图的 **ThingsBoard 4.4 标准平台绑定状态**：
 *   1) `binding`：图纸所属场站与分组（存资产 `additionalInfo`）；
 *   2) `screenMeta`：当前大屏实例元数据（ID / 标题 / 所属客户 ID）；
 *   3) `entityAliases`：对齐 ThingsBoard `EntityAlias`（singleEntity / entityList / relationsQuery / deviceType），
 *      换场站或换硬件 UUID 只需更新别名池，无需逐个修改画布图元；
 *   4) `symbolBindings`：对齐 ThingsBoard SCADA Symbol（`TargetDevice` + `DataKey[]` + `Behavior` + `Interactions`），
 *      支持任意元素从设备或资产读取 `timeseries` / `attribute` / `alarm`，并支持单击/双击 `EXECUTE_RPC` 等交互动作；
 *   5) `liveValues`：由 `@idt/data-adapter` 的 `WsTelemetryChannel`（`/api/ws` ENTITY_DATA v2）+ 自愈快照驱动。
 *
 * 持久化在 `hmi_project` 资产的 `SERVER_SCOPE` 属性 `hmiBindings`（schemaVersion: `"tb-scada/1.0"`）
 * 以及本地 `3dvisual.hmiScreens.v1` 镜像，对 `hmiProject` 工程 JSON 零侵入，保持导出文件 100% 原生字节兼容。
 */

import { create } from "zustand";
import {
  EMPTY_TB_HMI_BINDING_DOC,
  type TbEntityAlias,
  type TbHmiBindingDocument,
  type TbScadaSymbolBinding,
} from "@idt/data-adapter";

export interface HmiBinding {
  siteId: string;
  siteName: string;
  groupId: string;
  groupName: string;
  viewType: string;
}

export interface HmiScreenMeta {
  id: string;
  title: string;
  customerId: string;
}

export type HmiLiveValueMap = Record<string, Record<string, string | number | boolean>>;

const EMPTY: HmiBinding = { siteId: "", siteName: "", groupId: "", groupName: "", viewType: "item" };
const EMPTY_META: HmiScreenMeta = { id: "", title: "", customerId: "" };

interface HmiBindingState {
  binding: HmiBinding;
  screenMeta: HmiScreenMeta;
  entityAliases: Record<string, TbEntityAlias>;
  symbolBindings: Record<string, TbScadaSymbolBinding>;
  liveValues: HmiLiveValueMap;
  wsStatus: "idle" | "connecting" | "open" | "closed";
  setBinding: (next: Partial<HmiBinding>) => void;
  setScreenMeta: (next: Partial<HmiScreenMeta>) => void;
  selectSite: (siteId: string, siteName: string) => void;
  selectGroup: (groupId: string, groupName: string) => void;
  setBindingDocument: (doc: TbHmiBindingDocument) => void;
  getBindingDocument: () => TbHmiBindingDocument;
  upsertEntityAlias: (alias: TbEntityAlias) => void;
  removeEntityAlias: (aliasId: string) => void;
  upsertSymbolBinding: (objectId: string, binding: TbScadaSymbolBinding) => void;
  removeSymbolBinding: (objectId: string) => void;
  setLiveValues: (next: HmiLiveValueMap) => void;
  patchLiveValue: (entityId: string, key: string, value: string | number | boolean) => void;
  setWsStatus: (status: "idle" | "connecting" | "open" | "closed") => void;
  reset: () => void;
}

export const useHmiBindingStore = create<HmiBindingState>((set, get) => ({
  binding: EMPTY,
  screenMeta: EMPTY_META,
  entityAliases: EMPTY_TB_HMI_BINDING_DOC.entityAliases,
  symbolBindings: EMPTY_TB_HMI_BINDING_DOC.symbolBindings,
  liveValues: {},
  wsStatus: "idle",
  setBinding: (next) => set((state) => ({ binding: { ...state.binding, ...next } })),
  setScreenMeta: (next) => set((state) => ({ screenMeta: { ...state.screenMeta, ...next } })),
  selectSite: (siteId, siteName) =>
    set((state) => ({ ...state, binding: { ...EMPTY, siteId, siteName } })),
  selectGroup: (groupId, groupName) =>
    set((state) => ({ ...state, binding: { ...state.binding, groupId, groupName } })),
  setBindingDocument: (doc) =>
    set({
      entityAliases: doc.entityAliases ?? {},
      symbolBindings: doc.symbolBindings ?? {},
    }),
  getBindingDocument: () => ({
    schemaVersion: "tb-scada/1.0",
    entityAliases: get().entityAliases,
    symbolBindings: get().symbolBindings,
  }),
  upsertEntityAlias: (alias) =>
    set((state) => ({
      entityAliases: { ...state.entityAliases, [alias.id]: alias },
    })),
  removeEntityAlias: (aliasId) =>
    set((state) => {
      const next = { ...state.entityAliases };
      delete next[aliasId];
      return { entityAliases: next };
    }),
  upsertSymbolBinding: (objectId, item) =>
    set((state) => ({
      symbolBindings: { ...state.symbolBindings, [objectId]: item },
    })),
  removeSymbolBinding: (objectId) =>
    set((state) => {
      const next = { ...state.symbolBindings };
      delete next[objectId];
      return { symbolBindings: next };
    }),
  setLiveValues: (next) => set({ liveValues: next }),
  patchLiveValue: (entityId, key, value) =>
    set((state) => ({
      liveValues: {
        ...state.liveValues,
        [entityId]: {
          ...(state.liveValues[entityId] ?? {}),
          [key]: value,
        },
      },
    })),
  setWsStatus: (wsStatus) => set({ wsStatus }),
  reset: () =>
    set({
      binding: EMPTY,
      screenMeta: EMPTY_META,
      entityAliases: {},
      symbolBindings: {},
      liveValues: {},
      wsStatus: "idle",
    }),
}));
