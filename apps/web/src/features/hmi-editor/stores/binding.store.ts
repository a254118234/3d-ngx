/**
 * 工艺图的**平台绑定**：这张图画的是哪个场站、哪个分组下的设备。
 *
 * <h3>为什么需要单独一份状态</h3>
 * 「平台」面板（选场站/分组/设备）与「工程」面板（保存图纸）是兄弟组件，
 * 保存时必须知道当前绑定的是什么。用 module-level 的 zustand store 比
 * prop 链或再加一层 Context 都轻 —— 而且 3d-ngx 本来就用 zustand。
 *
 * <h3>为什么绑定信息不写进工程 JSON</h3>
 * `packages/hmi-core/src/project-json.ts` 的核心约束是「导出的 JSON 能被
 * 原工艺站打开」。往顶层加字段就破坏了这个契约。所以绑定信息跟着**平台资产**
 * 走（`additionalInfo`），工程 JSON 一个字不改 —— 本地导出的文件照样通用。
 */

import { create } from "zustand";

export interface HmiBinding {
  /** 场站资产 id。空 = 尚未绑定。 */
  siteId: string;
  siteName: string;
  /** 分组（资产子树）id。空 = 覆盖整座场站。 */
  groupId: string;
  groupName: string;
  /** 分组所属的维度视图：item / area / nature / space。 */
  viewType: string;
}

const EMPTY: HmiBinding = { siteId: "", siteName: "", groupId: "", groupName: "", viewType: "item" };

interface HmiBindingState {
  binding: HmiBinding;
  /** 整体替换（从平台打开图纸时用）。 */
  setBinding: (next: Partial<HmiBinding>) => void;
  /** 换场站时清掉分组 —— 旧分组 id 在新场站下没有意义。 */
  selectSite: (siteId: string, siteName: string) => void;
  selectGroup: (groupId: string, groupName: string) => void;
  reset: () => void;
}

export const useHmiBindingStore = create<HmiBindingState>((set) => ({
  binding: EMPTY,
  setBinding: (next) => set((state) => ({ binding: { ...state.binding, ...next } })),
  selectSite: (siteId, siteName) =>
    set({ binding: { ...EMPTY, siteId, siteName } }),
  selectGroup: (groupId, groupName) =>
    set((state) => ({ binding: { ...state.binding, groupId, groupName } })),
  reset: () => set({ binding: EMPTY }),
}));
