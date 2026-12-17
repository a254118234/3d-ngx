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
const MAX_BINDING_HISTORY = 30;

function cloneBindingSnapshot(
  entityAliases: Record<string, TbEntityAlias>,
  symbolBindings: Record<string, TbScadaSymbolBinding>,
): TbHmiBindingDocument {
  return {
    schemaVersion: "tb-scada/1.0",
    entityAliases: JSON.parse(JSON.stringify(entityAliases ?? {})) as Record<string, TbEntityAlias>,
    symbolBindings: JSON.parse(JSON.stringify(symbolBindings ?? {})) as Record<
      string,
      TbScadaSymbolBinding
    >,
  };
}

function pushPastSnapshot(
  past: TbHmiBindingDocument[],
  entityAliases: Record<string, TbEntityAlias>,
  symbolBindings: Record<string, TbScadaSymbolBinding>,
): TbHmiBindingDocument[] {
  const next = [...past, cloneBindingSnapshot(entityAliases, symbolBindings)];
  return next.length > MAX_BINDING_HISTORY ? next.slice(next.length - MAX_BINDING_HISTORY) : next;
}

interface HmiBindingState {
  binding: HmiBinding;
  screenMeta: HmiScreenMeta;
  entityAliases: Record<string, TbEntityAlias>;
  symbolBindings: Record<string, TbScadaSymbolBinding>;
  past: TbHmiBindingDocument[];
  future: TbHmiBindingDocument[];
  dirty: boolean;
  liveValues: HmiLiveValueMap;
  wsStatus: "idle" | "connecting" | "open" | "closed";
  screenBooting: boolean;
  focusPulse: { objectId: string; seq: number } | null;
  setScreenBooting: (booting: boolean) => void;
  triggerFocusPulse: (objectId: string) => void;
  setBinding: (next: Partial<HmiBinding>) => void;
  setScreenMeta: (next: Partial<HmiScreenMeta>) => void;
  selectSite: (siteId: string, siteName: string) => void;
  selectGroup: (groupId: string, groupName: string) => void;
  selectViewType: (viewType: string) => void;
  setBindingDocument: (
    doc: TbHmiBindingDocument,
    options?: { recordHistory?: boolean },
  ) => void;
  getBindingDocument: () => TbHmiBindingDocument;
  upsertEntityAlias: (alias: TbEntityAlias) => void;
  removeEntityAlias: (aliasId: string) => void;
  upsertSymbolBinding: (objectId: string, binding: TbScadaSymbolBinding) => void;
  removeSymbolBinding: (objectId: string) => void;
  undoBinding: () => boolean;
  redoBinding: () => boolean;
  markSaved: () => void;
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
  past: [],
  future: [],
  dirty: false,
  liveValues: {},
  wsStatus: "idle",
  screenBooting: false,
  focusPulse: null,
  setScreenBooting: (screenBooting) => set({ screenBooting }),
  triggerFocusPulse: (objectId) =>
    set((state) => ({ focusPulse: { objectId, seq: (state.focusPulse?.seq ?? 0) + 1 } })),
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
  setBindingDocument: (doc, options) => {
    const recordHistory = options?.recordHistory !== false;
    if (!recordHistory) {
      set({
        entityAliases: doc.entityAliases ?? {},
        symbolBindings: doc.symbolBindings ?? {},
        past: [],
        future: [],
        dirty: false,
      });
      return;
    }
    set((state) => ({
      past: pushPastSnapshot(state.past, state.entityAliases, state.symbolBindings),
      future: [],
      dirty: true,
      entityAliases: doc.entityAliases ?? {},
      symbolBindings: doc.symbolBindings ?? {},
    }));
  },
  getBindingDocument: () => ({
    schemaVersion: "tb-scada/1.0",
    entityAliases: get().entityAliases,
    symbolBindings: get().symbolBindings,
  }),
  upsertEntityAlias: (alias) =>
    set((state) => ({
      past: pushPastSnapshot(state.past, state.entityAliases, state.symbolBindings),
      future: [],
      dirty: true,
      entityAliases: { ...state.entityAliases, [alias.id]: alias },
    })),
  removeEntityAlias: (aliasId) =>
    set((state) => {
      if (!(aliasId in state.entityAliases)) return state;
      const next = { ...state.entityAliases };
      delete next[aliasId];
      return {
        past: pushPastSnapshot(state.past, state.entityAliases, state.symbolBindings),
        future: [],
        dirty: true,
        entityAliases: next,
      };
    }),
  upsertSymbolBinding: (objectId, item) =>
    set((state) => ({
      past: pushPastSnapshot(state.past, state.entityAliases, state.symbolBindings),
      future: [],
      dirty: true,
      symbolBindings: { ...state.symbolBindings, [objectId]: item },
    })),
  removeSymbolBinding: (objectId) =>
    set((state) => {
      if (!(objectId in state.symbolBindings)) return state;
      const next = { ...state.symbolBindings };
      delete next[objectId];
      return {
        past: pushPastSnapshot(state.past, state.entityAliases, state.symbolBindings),
        future: [],
        dirty: true,
        symbolBindings: next,
      };
    }),
  undoBinding: () => {
    const state = get();
    if (state.past.length === 0) return false;
    const previous = state.past[state.past.length - 1]!;
    const currentSnap = cloneBindingSnapshot(state.entityAliases, state.symbolBindings);
    set({
      entityAliases: previous.entityAliases,
      symbolBindings: previous.symbolBindings,
      past: state.past.slice(0, -1),
      future: [currentSnap, ...state.future].slice(0, MAX_BINDING_HISTORY),
      dirty: true,
    });
    return true;
  },
  redoBinding: () => {
    const state = get();
    if (state.future.length === 0) return false;
    const nextSnap = state.future[0]!;
    const currentSnap = cloneBindingSnapshot(state.entityAliases, state.symbolBindings);
    set({
      entityAliases: nextSnap.entityAliases,
      symbolBindings: nextSnap.symbolBindings,
      past: [...state.past, currentSnap].slice(-MAX_BINDING_HISTORY),
      future: state.future.slice(1),
      dirty: true,
    });
    return true;
  },
  markSaved: () => set({ dirty: false }),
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
      past: [],
      future: [],
      dirty: false,
      liveValues: {},
      wsStatus: "idle",
      screenBooting: state.screenBooting,
    })),
}));
