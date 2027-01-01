import type { DeviceBinding } from "./device";

export interface Transform3 {
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
}

export interface SceneEntity {
  id: string;
  name: string;
  /** 对应 GLB 节点名，用于拾取和绑定 */
  nodeName?: string;
  assetId?: string;
  transform: Transform3;
  visible?: boolean;
  binding?: { deviceId: string };
}

/**
 * 后台业务位置与三维模型节点的映射。
 *
 * locationId 保持后台空间语义，sceneEntityId/nodeName 保持模型语义，
 * 两者不互相替代。设备仍通过 DeviceBinding 绑定到 sceneEntityId。
 */
export interface SceneSpatialMapping {
  id: string;
  sceneEntityId: string;
  nodeName?: string;
  locationId?: string;
  locationName?: string;
  locationPath?: string;
  parentLocationId?: string;
  level?: number;
  source?: "manual" | "topology" | "imported";
  status?: "mapped" | "conflict";
  /** 3D 作用域维度。旧数据缺省时按 locationId 解释为物理区域。 */
  scopeDimension?: SceneScopeDimension;
  /** 作用域节点的稳定 id。逻辑区域使用它，物理区域兼容 locationId。 */
  scopeId?: string;
  scopeName?: string;
  scopePath?: string;
  scopeKind?: string;
}

export type SceneBaseType = "auto" | "steel-rail" | "concrete-pad" | "none";

export interface SceneAssetRef {
  objectKey: string;
  fileName?: string;
  size?: number;
  url?: string;
}

/** 中央画面的渲染类型。卡片布局与中央画面解耦。 */
export type SceneVisualType = "3d" | "2d" | "gsplat";

/** 仅用于 3D 大屏的绑定维度。2D 文档不使用此字段。 */
export type SceneScopeDimension = "physical" | "logical";

/**
 * 场景入口的归属节点。它描述“从哪个平台节点进入这张大屏”，
 * 与 platform.scopeBindings 的取数范围保持独立。
 */
export type SceneOwnerType =
  | "PROJECT_SPACE"
  | "BUILDING"
  | "ZONE"
  | "ROOM"
  | "LOGICAL_REGION"
  | "DEVICE";

export interface SceneOwnerRef {
  type: SceneOwnerType;
  id: string;
  name?: string;
  path?: string;
  dimension?: SceneScopeDimension;
}

export type SceneAssignmentRole = "default" | "alternate";

export type SceneResolutionSource = "direct" | "inherited" | "none";

export interface SceneAssignmentState {
  sceneId?: string;
  sceneName?: string;
  publishState?: string;
  role?: SceneAssignmentRole;
  owner?: SceneOwnerRef;
}

export interface SceneResolution {
  source: SceneResolutionSource;
  scene?: SceneAssignmentState;
  inheritedFrom?: SceneOwnerRef;
}

export interface SceneVisualRef {
  type: SceneVisualType;
  assetId?: string;
  assetName?: string;
}

/** 项目空间下可绑定到场景的楼、层、房间或设备节点。 */
export interface SceneScopeBinding {
  id: string;
  name: string;
  kind: string;
  path?: string;
  parentId?: string;
  level?: number;
  dimension?: SceneScopeDimension;
  /** 兼容旧平台载荷，有些接口使用 scopeDimension 命名。 */
  scopeDimension?: SceneScopeDimension;
  nodeKind?: string;
  source?: "topology" | "group" | "manual" | "imported";
}

export interface ScenePlatformRef {
  siteId: string;
  siteName?: string;
  customerId?: string;
  topologyId?: string;
  topologyName?: string;
  viewType: string;
  roots?: string[];
  rootNames?: string[];
  /** 选中的项目空间层级节点，优先于 roots/rootNames 用于作用域回显。 */
  scopeBindings?: SceneScopeBinding[];
  /** 当前 3D 大屏选择的绑定维度。缺省时由 viewType 推断。 */
  scopeDimension?: SceneScopeDimension;
  /** 作用域根节点。与 roots 分开，避免和模型资产根语义混用。 */
  scopeRoots?: string[];
  /** 逻辑区域引用。设备主数据仍由平台统一维护。 */
  logicalScopeBindings?: SceneScopeBinding[];
  /** 设备绑定来源策略。平台明确返回空数组时必须禁止运行态自动回填。 */
  bindingPolicy?: "auto" | "explicit";
  packId?: string;
  packVersion?: string;
  stylePack?: string;
  baseType?: SceneBaseType;
  weatherSite?: string;
  glb?: SceneAssetRef;
  styleFiles?: SceneAssetRef[];
  sceneInstance?: boolean;
  publishState?: string;
  /** 场景入口归属节点，和 scopeBindings 的取数范围分开保存。 */
  owner?: SceneOwnerRef;
}

/**
 * 场景作者调好的默认相机视角（2026-12-04）。
 *
 * <p>来自 3d-api 大屏 `scene3d.scenes[].camera` 的迁移值：作者第一次摆好机位时
 * 记下的 look-at（相机位置 + 注视点 + 可选 fov）。它表达的是「这个场景第一次
 * 打开应该长什么样」，不是用户此刻的视角。
 *
 * <h3>什么时候用</h3>
 *
 * <p>只在没有用户导航记录时兜底：用户这次是自己从别处返回、并且存了上次视角时，
 * 恢复用户视角优先；只有首次进入（没有 nav restore）才落回这里，再没有才走
 * 模型包围盒自动取景。详见 RuntimeShell 的相机恢复逻辑。
 */
export interface SceneCameraView {
  /** 相机世界坐标 [x, y, z] */
  position: [number, number, number];
  /** 注视点（OrbitCamera 的 pivot）[x, y, z] */
  target: [number, number, number];
  /** 垂直视场角（度）；场景运行时目前用引擎配置的 fov，保留字段供后续使用 */
  fov?: number;
}

export interface SceneSettings {
  background: string;
  environment: string | null;
  gridEnabled: boolean;
  snapEnabled?: boolean;
  snapSize?: number;
  coordinateSpace?: "local" | "world";
  /** 风格套装钉，如 hvac-hud-v1@1.0.0；只存引用，完整皮肤待设计落地 */
  stylePack?: string;
  packId?: string;
  packVersion?: string;
  baseType?: SceneBaseType;
  /** 兼容旧字段；新代码请写 baseType（auto / steel-rail / concrete-pad / none） */
  pedestal?: SceneBaseType | "steel" | "concrete";
  weatherSite?: string;
  /** 兼容旧字段，等同 weatherSite */
  weatherPlace?: string;
  /**
   * 场景作者调的默认视角。仅在首次打开、无用户导航记录时使用；
   * 有用户上次视角时以用户视角优先。
   */
  cameraView?: SceneCameraView;
}

export interface SceneMeta {
  id: string;
  name: string;
  description?: string;
  /**
   * 缩略图（2026-11-23）。
   *
   * <p>存的是**压缩后的 dataURL**（JPEG，宽 480px 以内）。
   *
   * <h3>为什么允许内联而不是只存文件 id</h3>
   *
   * <p>场景卡片要显示缩略图，而列表页不该为每张卡片再发一次资源请求 ——
   * 卡片一多就是 N 个请求（本项目明令禁止 N+1）。内联在文档里，
   * 列表一次拿全。
   *
   * <p>代价是文档变大。所以限制尺寸：480×270 JPEG q0.72 约 25~40KB，
   * 相对场景本身的 GLB 引用（几 MB）可忽略。
   */
  thumbnail?: string;
  createdAt: string;
  updatedAt: string;
  publishedAt?: string;
  publishedVersion?: number;
}

/**
 * 场景数据源别名（2026-11-23）。
 *
 * <h2>为什么需要</h2>
 *
 * <p>在线编程时最大的问题是**不知道能用什么**：写 `bind-telemetry` 要填
 * `telemetryKey`，但那个键在不在？属性有哪些？这台设备有没有告警？
 * 没有一处能查。只能去平台页面翻，或者猜 —— 而猜错的键不会报错，
 * 卡片只是永远显示「暂无数据」。
 *
 * <p>TB 的做法是 dashboard 级 entity alias：给实体起个短名，widget 引用别名
 * 而不是硬编码 UUID。这里对应到「场景级数据源」：一个场景声明它用到的
 * 设备/资产/范围，并给它们起名，供脚本和卡片引用。
 *
 * <h2>三种解析方式</h2>
 *
 * <ul>
 *   <li><code>device</code> —— 一台具体设备，最常用（网关、单台机组）；</li>
 *   <li><code>asset</code> —— 一个资产，读它的一次性属性（额定制冷量这类）；</li>
   *   <li><code>scope</code> —— 一个范围（项目空间/场景拓扑/空间位置），解析成**一批**设备。
 *       对应模板里的聚合槽和逐台列。</li>
 * </ul>
 */
export interface SceneDataSource {
  /** 脚本里引用用的短名，如 `"gw"` / `"units"`。全局唯一。 */
  id: string;
  /** 显示名，如「网关」「9 台模块机」。 */
  name: string;
  kind: "device" | "asset" | "scope";
  /** kind=device 必填 */
  deviceId?: string;
  /** kind=asset 必填 */
  assetId?: string;
  /** kind=scope 必填，复用卡片的范围结构 */
  scope?: {
    kind: "site" | "topology" | "location" | "logical";
    siteId?: string;
    siteName?: string;
    topologyId?: string;
    topologyName?: string;
    locationId?: string;
    locationName?: string;
    locationPath?: string;
    logicalGroupId?: string;
    logicalGroupName?: string;
    logicalGroupPath?: string;
  };
  /** 这块数据是干什么的，给人看。 */
  note?: string;
}

export interface SceneDocument {
  schemaVersion: "1.0.0";
  scene: SceneMeta;
  settings: SceneSettings;
  /** 当前场景中央画面的统一声明。旧场景缺失时由渲染层兼容推断。 */
  visual?: SceneVisualRef;
  /** 主模型资产，SaveHMI 导出的整场景 GLB 走这里 */
  rootAssetId?: string;
  entities: SceneEntity[];
  bindings: DeviceBinding[];
  /**
   * 本场景的数据源别名（2026-11-23）。
   *
   * <p>显式声明的部分。另有**隐含源**从 `bindings` 自动推导
   * （每个绑了设备的 3D 对象都是一个源），两者合并后才是完整清单 ——
   * 见 `resolveSceneDataSources()`。这样零配置也有内容，
   * 显式声明只是用来补命名和覆盖范围。
   */
  dataSources?: SceneDataSource[];
  /** 只存场站/拓扑/视图/roots 引用，不要把拓扑整图写入场景 JSON */
  platform?: ScenePlatformRef;
  /** 解析后的可绑定清单会存一份快照，重新导入时以文件为准再解析 */
  hmiSnapshot?: {
    source: "hmi-extras" | "node-graph";
    name?: string;
    bindableCount: number;
  };
  /** 后台位置到三维模型节点的映射，不复制完整拓扑图。 */
  spatialMappings?: SceneSpatialMapping[];
}

export interface SceneVersion {
  id: string;
  sceneId: string;
  version: number;
  createdAt: string;
  note?: string;
  document: SceneDocument;
}

export interface SceneListItem {
  id: string;
  name: string;
  description?: string;
  updatedAt: string;
  publishedAt?: string;
  entityCount: number;
  hasRootModel: boolean;
  siteName?: string;
  topologyName?: string;
  topologyId?: string;
}
