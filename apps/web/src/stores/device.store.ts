import { create } from "zustand";
import type { Device } from "@idt/shared-types";
import { listDevices } from "../services/device/deviceService";
import { useSceneStore } from "./scene.store";

interface DeviceState {
  devices: Device[];
  loading: boolean;
  refresh: () => Promise<void>;
}

let refreshSeq = 0;

export const useDeviceStore = create<DeviceState>((set) => ({
  devices: [],
  loading: false,
  refresh: async () => {
    const seq = ++refreshSeq;
    set({ loading: true });
    try {
      const platform = useSceneStore.getState().document?.platform;
      /*
       * 设备候选按**场站 + 分组**收窄，而不是拉全租户设备再让用户自己找。
       *
       * `platform.roots` 是场景绑定的分组根（用能分项 / 区域 / 用能性质 /
       * 空间位置四种视图之一）。为空时退回整个场站。
       */
      const devices = await listDevices({
        siteId: platform?.siteId,
        topologyId: platform?.topologyId,
        customerId: platform?.customerId,
        roots: platform?.roots,
      });
      if (seq !== refreshSeq) return;
      set({ devices, loading: false });
    } catch {
      if (seq === refreshSeq) set({ loading: false });
    }
  },
}));
