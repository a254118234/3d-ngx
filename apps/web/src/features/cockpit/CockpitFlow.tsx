import { createContext, useContext } from "react";
import type { CockpitMenuKey } from "./cockpit-role";

export interface FlowFocus {
  deviceId?: string;
  commandId?: string;
  prescriptionId?: string;
  alarmId?: string;
}

export interface CockpitFlow {
  go: (menu: CockpitMenuKey, tab: string, focus?: FlowFocus) => void;
  focus: FlowFocus;
  scopeType: "site" | "asset";
  clearFocus: () => void;
  canVisit: (menu: CockpitMenuKey) => boolean;
  authority?: string;
  sceneReadonly?: boolean;
  sceneMatches?: boolean;
}

const Context = createContext<CockpitFlow>({
  go: () => undefined, focus: {}, scopeType: "site",
  clearFocus: () => undefined, canVisit: () => false,
});

export const CockpitFlowProvider = Context.Provider;
export const useCockpitFlow = () => useContext(Context);
