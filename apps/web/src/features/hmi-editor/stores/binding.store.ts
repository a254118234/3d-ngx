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

const EMPTY: HmiBinding = { siteId: "", siteName: "", groupId: "", groupName: "", viewType: "space" };
const EMPTY_META: HmiScreenMeta = { id: "", title: "", customerId: "" };

interface HmiBindingState {
  binding: HmiBinding;
  screenMeta: HmiScreenMeta;
  entityAliases: Record<string, TbEntityAlias>;
  symbolBindings: Record<string, TbScadaSymbolBinding>;
  liveValues: HmiLiveValueMap;
  wsStatus: "idle" | "connecting" | "open" | "closed";
  screenBooting: boolean;
  setScreenBooting: (booting: boolean) => void;
  setBinding: (next: Partial<HmiBinding>) => void;
  setScreenMeta: (next: Partial<HmiScreenMeta>) => void;
  selectSite: (siteId: string, siteName: string) => void;
  selectGroup: (groupId: string, groupName: string) => void;
  selectViewType: (viewType: string) => void;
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
  screenBooting: false,
  setScreenBooting: (screenBooting) => set({ screenBooting }),
  setBinding: (next) => set((state) => ({ binding: { ...state.binding, ...next } })),
  setScreenMeta: (next) => set((state) => ({ screenMeta: { ...state.screenMeta, ...next } })),
  selectSite: (siteId, siteName) =>
    set((state) => ({
      ...state,
      binding: { ...EMPTY, viewType: state.binding.viewType || "space", siteId, siteName },
    })),
  selectGroup: (groupId, groupName) =>
    set((state) => ({ ...state, binding: { ...state.binding, groupId, groupName } })),
  selectViewType: (viewType) =>
    set((state) => ({
      ...state,
      binding: { ...state.binding, viewType, groupId: "", groupName: "" },
    })),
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
    set((state) => ({
      binding: EMPTY,
      screenMeta: EMPTY_META,
      entityAliases: {},
      symbolBindings: {},
      liveValues: {},
      wsStatus: "idle",
      screenBooting: state.screenBooting,
    })),
}));
