
import { z } from "zod";

export const SCHEMA_VERSION = "1.0.0" as const;

const vec3 = z.tuple([z.number(), z.number(), z.number()]);

export const transformSchema = z.object({
  position: vec3,
  rotation: vec3,
  scale: vec3,
});

export const telemetryMappingSchema = z.object({
  field: z.string().min(1),
  telemetryKey: z.string().min(1),
  label: z.string().min(1),
  unit: z.string().optional(),
  displayType: z.enum(["number", "boolean", "text"]),
});

export const actionMappingSchema = z.object({
  actionId: z.string().min(1),
  label: z.string().min(1),
  clip: z.string().optional(),
  telemetryKey: z.string().optional(),
  whenValue: z.union([z.string(), z.number(), z.boolean()]).optional(),
  commandId: z.string().optional(),
  commandParams: z.record(z.string(), z.unknown()).optional(),
});

export const statusRuleSchema = z.object({
  operator: z.enum(["eq", "gt", "gte", "lt", "lte"]),
  value: z.union([z.string(), z.number(), z.boolean()]),
  state: z.enum(["normal", "warning", "alarm", "offline"]),
});

export const statusMappingSchema = z.object({
  telemetryKey: z.string().min(1),
  rules: z.array(statusRuleSchema),
});

const bindingTargetSchema = z.object({
  entityType: z.enum(["DEVICE", "ASSET"]),
  entityId: z.string().min(1),
  name: z.string().min(1),
});

const bindingPointSchema = z.object({
  slot: z.string().min(1),
  source: z.enum(["telemetry", "attribute", "derived"]),
  key: z.string().min(1),
  scope: z.enum(["SERVER_SCOPE", "SHARED_SCOPE", "CLIENT_SCOPE"]).optional(),
  unit: z.string().optional(),
  displayType: z.enum(["number", "boolean", "text"]),
  staleAfterSec: z.number().optional(),
  fallback: z.string().optional(),
});

export const deviceBindingSchema = z.object({
  id: z.string().min(1),
  sceneEntityId: z.string().min(1),
  deviceId: z.string().min(1).optional(),
  deviceName: z.string().min(1),
  telemetryMappings: z.array(telemetryMappingSchema),
  actionMappings: z.array(actionMappingSchema).default([]),
  statusMapping: statusMappingSchema.optional(),
  target: bindingTargetSchema.optional(),
  points: z.array(bindingPointSchema).optional(),
});

export const sceneEntitySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  nodeName: z.string().optional(),
  assetId: z.string().optional(),
  transform: transformSchema,
  visible: z.boolean().optional(),
  binding: z.object({ deviceId: z.string() }).optional(),
});

export const sceneSpatialMappingSchema = z.object({
  id: z.string().min(1),
  sceneEntityId: z.string().min(1),
  nodeName: z.string().optional(),
  locationId: z.string().min(1).optional(),
  locationName: z.string().min(1).optional(),
  locationPath: z.string().optional(),
  parentLocationId: z.string().optional(),
  level: z.number().optional(),
  source: z.enum(["manual", "topology", "imported"]).optional(),
  status: z.enum(["mapped", "conflict"]).optional(),
  scopeDimension: z.enum(["physical", "logical"]).optional(),
  scopeId: z.string().optional(),
  scopeName: z.string().optional(),
  scopePath: z.string().optional(),
  scopeKind: z.string().optional(),
});

export const sceneScopeBindingSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  kind: z.string().min(1),
  path: z.string().optional(),
  parentId: z.string().optional(),
  level: z.number().optional(),
  dimension: z.enum(["physical", "logical"]).optional(),
  scopeDimension: z.enum(["physical", "logical"]).optional(),
  nodeKind: z.string().optional(),
  source: z.enum(["topology", "group", "manual", "imported"]).optional(),
});

export const sceneSettingsSchema = z.object({
  background: z.string(),
  environment: z.string().nullable(),
  gridEnabled: z.boolean(),
  snapEnabled: z.boolean().optional(),
  snapSize: z.number().optional(),
  coordinateSpace: z.enum(["local", "world"]).optional(),
  stylePack: z.string().optional(),
  packId: z.string().optional(),
  packVersion: z.string().optional(),
  baseType: z.enum(["auto", "steel-rail", "concrete-pad", "none"]).optional(),
  pedestal: z.enum(["auto", "steel-rail", "concrete-pad", "none", "steel", "concrete"]).optional(),
  weatherSite: z.string().optional(),
  weatherPlace: z.string().optional(),
  cameraView: z
    .object({
      position: vec3,
      target: vec3,
      fov: z.number().optional(),
    })
    .optional(),
});

export const sceneVisualSchema = z.object({
  type: z.enum(["3d", "2d", "gsplat"]),
  assetId: z.string().optional(),
  assetName: z.string().optional(),
});

const sceneOwnerSchema = z.object({
  type: z.enum(["PROJECT_SPACE", "BUILDING", "ZONE", "ROOM", "LOGICAL_REGION", "DEVICE"]),
  id: z.string().min(1),
  name: z.string().optional(),
  path: z.string().optional(),
  dimension: z.enum(["physical", "logical"]).optional(),
});

/**
 * 可复用的外围布局套件。套件只声明布局和卡片类型，不携带客户、设备或测点实例 ID。
 */
export const sceneKitWidgetPresetSchema = z.object({
  id: z.string().min(1),
  type: z.string().min(1),
  variant: z.string().min(1).optional(),
  slots: z.array(z.object({
    key: z.string().min(1),
    label: z.string().optional(),
    unit: z.string().optional(),
    telemetryKey: z.string().optional(),
    displayType: z.enum(["number", "boolean", "text"]).optional(),
    render: z.enum(["value", "bar"]).optional(),
    barMax: z.number().positive().optional(),
    aggregate: z.enum(["sum", "avg", "max", "min"]).optional(),
    constant: z.number().finite().optional(),
    fallback: z.number().finite().optional(),
  })).optional(),
  presetId: z.string().min(1).optional(),
  dataSource: z.enum(["telemetry", "energy"]).optional(),
  energyMetric: z.enum(["usage", "cost", "carbon", "tce", "trend", "ranking"]).optional(),
  energyKind: z.string().min(1).optional(),
  scopeKind: z.enum(["site", "topology", "location", "logical"]).optional(),
  filterText: z.string().optional(),
  zone: z.enum(["top", "left", "right", "bottom", "floating"]),
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(100),
  w: z.number().positive().max(100),
  h: z.number().positive().max(100),
  title: z.string().optional(),
  subtitle: z.string().optional(),
});

export const sceneKitSchema = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().min(1),
  version: z.number().int().positive(),
  supportedVisualTypes: z.array(z.enum(["3d", "gsplat"])).min(1),
  widgets: z.array(sceneKitWidgetPresetSchema).min(1),
});

export type SceneKitInput = z.infer<typeof sceneKitSchema>;

export function parseSceneKit(data: unknown): SceneKitInput {
  return sceneKitSchema.parse(data);
}

export function safeParseSceneKit(data: unknown) {
  return sceneKitSchema.safeParse(data);
}

export const sceneMetaSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().optional(),
  /*
   * 缩略图 dataURL（2026-11-23）。
   *
   * <p>用 `data:image/` 前缀校验而不是只 `z.string()`：
   * 这个字段会被直接塞进 `<img src>`，若混进 `javascript:` 之类
   * 就是一个 XSS 面。校验前缀把它挡在 schema 层。
   */
  thumbnail: z.string().startsWith("data:image/").optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
  publishedAt: z.string().optional(),
  publishedVersion: z.number().optional(),
});


const platformSchema = z.object({
  siteId: z.string(),
  siteName: z.string().optional(),
  /*
   * customerId / sceneInstance / publishState 必须显式声明。
   * zod 的默认行为是把未声明字段 strip 掉，不是报错 —— 漏了这三个的后果是
   * 导入场景 JSON 后「没有客户归属」：租户列表看不到、客户按 customerId
   * 过滤也打不开，而且全程不报错（2026-11-22 实测复现）。
   * 与 @idt/shared-types 的 ScenePlatformRef 保持一致。
   */
  customerId: z.string().optional(),
  topologyId: z.string().optional(),
  topologyName: z.string().optional(),
  viewType: z.string(),
  roots: z.array(z.string()).optional(),
  rootNames: z.array(z.string()).optional(),
  scopeBindings: z.array(sceneScopeBindingSchema).optional(),
  scopeDimension: z.enum(["physical", "logical"]).optional(),
  scopeRoots: z.array(z.string()).optional(),
  logicalScopeBindings: z.array(sceneScopeBindingSchema).optional(),
  bindingPolicy: z.enum(["auto", "explicit"]).optional(),
  packId: z.string().optional(),
  packVersion: z.string().optional(),
  stylePack: z.string().optional(),
  baseType: z.enum(["auto", "steel-rail", "concrete-pad", "none"]).optional(),
  weatherSite: z.string().optional(),
  glb: z.object({
    objectKey: z.string(),
    fileName: z.string().optional(),
    size: z.number().optional(),
    url: z.string().optional(),
  }).optional(),
  styleFiles: z.array(z.object({
    objectKey: z.string(),
    fileName: z.string().optional(),
    size: z.number().optional(),
    url: z.string().optional(),
  })).optional(),
  sceneInstance: z.boolean().optional(),
  publishState: z.string().optional(),
  owner: sceneOwnerSchema.optional(),
}).optional();

/**
 * 场景数据源别名（2026-11-23）。
 *
 * <p>`kind` 与必填字段的对应关系在纯逻辑里校验
 * （`resolveDataSourceEntities`）；这里只做形状约束，
 * 保持「schema 管类型、业务规则管语义」的分工。
 */
export const sceneDataSourceSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  kind: z.enum(["device", "asset", "scope"]),
  deviceId: z.string().optional(),
  assetId: z.string().optional(),
  scope: z
    .object({
      kind: z.enum(["site", "topology", "location", "logical"]),
      siteId: z.string().optional(),
      siteName: z.string().optional(),
      topologyId: z.string().optional(),
      topologyName: z.string().optional(),
      locationId: z.string().optional(),
      locationName: z.string().optional(),
      locationPath: z.string().optional(),
      logicalGroupId: z.string().optional(),
      logicalGroupName: z.string().optional(),
      logicalGroupPath: z.string().optional(),
    })
    .optional(),
  note: z.string().optional(),
});

export const sceneDocumentSchema = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  scene: sceneMetaSchema,
  settings: sceneSettingsSchema,
  visual: sceneVisualSchema.optional(),
  rootAssetId: z.string().optional(),
  entities: z.array(sceneEntitySchema),
  bindings: z.array(deviceBindingSchema).default([]),
  platform: platformSchema,
  /*
   * 场景数据源别名（2026-11-23）。
   *
   * <p>不写进 schema 就会被 zod 在保存时**静默剥离** —— 界面上配了、
   * 刷新就没了，而且不报错。这是「新增场景级字段」必须记得的一步。
   */
  dataSources: z.array(sceneDataSourceSchema).optional(),
  hmiSnapshot: z
    .object({
      source: z.enum(["hmi-extras", "node-graph"]),
      name: z.string().optional(),
      bindableCount: z.number(),
    })
    .optional(),
  spatialMappings: z.array(sceneSpatialMappingSchema).optional(),
});

export type SceneDocumentInput = z.infer<typeof sceneDocumentSchema>;

export function parseSceneDocument(data: unknown): SceneDocumentInput {
  return sceneDocumentSchema.parse(data);
}

export function safeParseSceneDocument(data: unknown) {
  return sceneDocumentSchema.safeParse(data);
}

export * from "./twin-v2-schema";

