export const DEFAULT_ENGINE_CONFIG = {
  /** 浅色工业底色（对齐 hvac-3d-showcase SKILL §4.2 #EEF2F7） */
  clearColor: "#eef2f7",
  /** 中性天光环境补光（对齐 hvac-3d-showcase SKILL §4.1 #8A96A0，严禁偏暖/偏蓝染色光） */
  ambient: "#8a96a0",
  /** 深色大屏标准工业深蓝底色（SKILL §4.2 #0B1728） */
  hudClearColor: "#0b1728",
  cameraPosition: [22, 18, 26] as [number, number, number],
  /** 对齐 hvac-3d-showcase SKILL §4.1 标准透视视场角 35°，兼顾等轴纵深与两侧卡片留白 */
  fov: 35,
  /** 稍高、稍远的整排总览，贴近场内对照图机位 */
  cameraAzimuthDeg: 58,
  cameraElevationDeg: 46,
  /**
   * 相机与模型的基准距离倍数：9 台机组整体宽度占视野 ≥ 45%，且 1# / 9# 完整可见。
   */
  fitDistanceFactor: 1.24,
  /** ACES 色调映射标准曝光（SKILL §4.1 exposure = 1.05） */
  exposure: 1.05,
  gridSize: 40,
  gridStep: 1,
};
