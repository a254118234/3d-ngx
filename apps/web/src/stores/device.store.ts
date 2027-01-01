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
       * `platform.scopeRoots` 是大屏绑定的分组根（物理位置或逻辑区域）。
       * 旧场景没有该字段时才回退到平台兼容字段 `platform.roots`。GLB 只通过
       * `platform.glb.objectKey` 引用 COS，不参与设备范围查询。
       */
      const devices = await listDevices({
        siteId: platform?.siteId,
        topologyId: platform?.topologyId,
        customerId: platform?.customerId,
        roots: platform?.scopeRoots ?? platform?.roots,
        scopeDimension: platform?.scopeDimension
          ?? (["item", "area", "usage"].includes(platform?.viewType || "") ? "logical" : "physical"),
      });
      if (seq !== refreshSeq) return;
      set({ devices, loading: false });
    } catch {
      if (seq === refreshSeq) set({ loading: false });
    }
  },
}));
