import { create } from "zustand";
import type { CameraPose, DashboardConfig, DataMode, UserRole } from "../core/schema";
import type { AiProposalResult, AuthHeadersConfig } from "../core/vfsClient";

export interface TelemetryValueMap {
  [entityId: string]: Record<string, { ts: number; value: unknown }>;
}

interface StudioBusState {
  // Multi-tenant / Customer role context
  auth: AuthHeadersConfig;
  setRole: (role: UserRole, customerId?: string | null) => void;

  // Active dashboard & preview config (never mutates persisted config until confirmed)
  dashboardId: string;
  config: DashboardConfig | null;
  pendingProposal: AiProposalResult | null;
  setDashboard: (id: string, cfg: DashboardConfig) => void;
  setPendingProposal: (proposal: AiProposalResult | null) => void;

  // Multi-scene state machine + 2D/3D bidirectional event bus
  activeSceneId: string;
  selectedEntityId: string | null;
  focusCamera: CameraPose | null;
  lruCachedScenes: string[];
  switchScene: (sceneId: string) => void;
  selectEntityFrom3D: (entityId: string, focusCamera?: CameraPose | null) => void;
  focusEntityFrom2D: (entityId: string, targetSceneId?: string, focusCamera?: CameraPose | null) => void;
  setLruCachedScenes: (sceneIds: string[]) => void;

  // Dual data source telemetry state (demo snapshot vs real WS)
  dataMode: DataMode;
  telemetry: TelemetryValueMap;
  wsConnected: boolean;
  setDataMode: (mode: DataMode) => void;
  mergeTelemetry: (entityId: string, values: Record<string, { ts: number; value: unknown }>) => void;
  replaceTelemetry: (next: TelemetryValueMap) => void;
  setWsConnected: (connected: boolean) => void;
}

export const useStudioBusStore = create<StudioBusState>((set) => ({
  auth: {
    role: "TENANT_ADMIN",
    tenantId: "tenant-001",
    customerId: null,
    actor: "tenant-admin@tianjiao.local",
  },
  setRole: (role, customerId = null) =>
    set((s) => ({
      auth: {
        ...s.auth,
        role,
        customerId: role === "CUSTOMER_USER" ? customerId || "customer-001" : null,
        actor: role === "CUSTOMER_USER" ? `${customerId || "customer-001"}@client.local` : "tenant-admin@tianjiao.local",
      },
    })),

  dashboardId: "dash-inst-001",
  config: null,
  pendingProposal: null,
  setDashboard: (id, cfg) =>
    set({
      dashboardId: id,
      config: cfg,
      activeSceneId: cfg.runtime.activeSceneId,
      dataMode: cfg.runtime.dataMode,
      pendingProposal: null,
    }),
  setPendingProposal: (proposal) => set({ pendingProposal: proposal }),

  activeSceneId: "scene-park-001",
  selectedEntityId: null,
  focusCamera: null,
  lruCachedScenes: ["scene-park-001"],
  switchScene: (sceneId) => set({ activeSceneId: sceneId, focusCamera: null }),
  selectEntityFrom3D: (entityId, focusCamera = null) =>
    set({ selectedEntityId: entityId, focusCamera: focusCamera ?? null }),
  focusEntityFrom2D: (entityId, targetSceneId, focusCamera = null) =>
    set((s) => ({
      selectedEntityId: entityId,
      activeSceneId: targetSceneId || s.activeSceneId,
      focusCamera: focusCamera ?? null,
    })),
  setLruCachedScenes: (sceneIds) => set({ lruCachedScenes: sceneIds }),

  dataMode: "real",
  telemetry: {},
  wsConnected: false,
  setDataMode: (mode) => set({ dataMode: mode }),
  mergeTelemetry: (entityId, values) =>
    set((s) => ({
      telemetry: {
        ...s.telemetry,
        [entityId]: {
          ...(s.telemetry[entityId] ?? {}),
          ...values,
        },
      },
    })),
  replaceTelemetry: (next) => set({ telemetry: next }),
  setWsConnected: (connected) => set({ wsConnected: connected }),
}));
