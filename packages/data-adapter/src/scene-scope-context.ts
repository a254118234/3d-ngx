import type {
  SceneDocument,
  SceneScopeBinding,
  SceneScopeDimension,
  SceneSpatialMapping,
} from "@idt/shared-types";

/** 3D 大屏的统一作用域解析结果。2D 文档不经过此模块。 */
export interface ResolvedSceneScope {
  siteId?: string;
  topologyId?: string;
  viewType?: string;
  dimension: SceneScopeDimension;
  physicalBindings: SceneScopeBinding[];
  logicalBindings: SceneScopeBinding[];
  scopeRoots: string[];
  physicalNodeIds: string[];
  logicalGroupIds: string[];
  deviceIds: string[];
  problems: string[];
}

function unique(values: Array<string | undefined>): string[] {
  return [...new Set(values.map((value) => value?.trim()).filter((value): value is string => Boolean(value)))];
}

function inferredDimension(viewType?: string): SceneScopeDimension {
  const normalized = viewType?.trim().toLowerCase();
  return normalized === "item" || normalized === "area" || normalized === "usage" ? "logical" : "physical";
}

function dimensionToken(value: unknown): SceneScopeDimension | undefined {
  const normalized = typeof value === "string" ? value.trim().toLowerCase() : "";
  return normalized === "physical" || normalized === "logical" ? normalized : undefined;
}

/**
 * 绑定维度优先使用记录自身的明确字段，再看节点类型，最后才回退场景 viewType。
 * 这样旧接口即使没有 dimension，只要返回了 logical/group 这类稳定类型，也不会
 * 被一个物理 viewType 误归类。含义不明确的 `area` 等词继续交给 viewType 判定。
 */
function bindingDimension(binding: SceneScopeBinding, fallback: SceneScopeDimension): SceneScopeDimension {
  const explicit = dimensionToken(binding.dimension) ?? dimensionToken(binding.scopeDimension);
  if (explicit) return explicit;
  const tokens = [binding.kind, binding.nodeKind]
    .map((value) => value?.trim().toLowerCase())
    .filter(Boolean);
  if (tokens.some((value) => ["logical", "logical-group", "group", "item", "usage", "category", "energy-item", "分项", "逻辑区域", "逻辑分组", "用能分项"].includes(value!))) {
    return "logical";
  }
  if (tokens.some((value) => ["physical", "site", "project", "project-space", "building", "floor", "room", "location", "space", "项目空间", "楼", "层", "房间", "位置", "物理区域"].includes(value!))) {
    return "physical";
  }
  return fallback;
}

function normalizeBinding(binding: SceneScopeBinding, fallback: SceneScopeDimension): SceneScopeBinding {
  const dimension = bindingDimension(binding, fallback);
  return { ...binding, dimension, scopeDimension: dimension, source: binding.source ?? "topology" };
}

function mappingScopeId(mapping: SceneSpatialMapping): string | undefined {
  return mapping.scopeId?.trim() || mapping.locationId?.trim() || undefined;
}

/** 解析当前 3D 场景绑定的项目空间、物理区域、逻辑区域和设备节点。 */
export function resolveSceneScope(
  document: Pick<SceneDocument, "platform" | "bindings" | "spatialMappings" | "entities"> | null | undefined,
): ResolvedSceneScope {
  const platform = document?.platform;
  const fallbackDimension = inferredDimension(platform?.viewType);
  const rawBindings = platform?.scopeBindings ?? [];
  const physicalBindings = rawBindings
    .map((binding) => normalizeBinding(binding, fallbackDimension))
    .filter((binding) => binding.dimension === "physical");
  const logicalBindings = [
    ...rawBindings.map((binding) => normalizeBinding(binding, fallbackDimension)).filter((binding) => binding.dimension === "logical"),
    ...(platform?.logicalScopeBindings ?? []),
  ].map((binding) => normalizeBinding(binding, "logical"));
  const dimension = platform?.scopeDimension
    ?? (logicalBindings.length && !physicalBindings.length ? "logical" : fallbackDimension);
  const scopeRoots = unique(platform?.scopeRoots ?? platform?.roots ?? []);
  const physicalNodeIds = unique([
    ...physicalBindings.map((binding) => binding.id),
    ...(document?.spatialMappings ?? [])
      .filter((mapping) => (mapping.scopeDimension ?? "physical") === "physical")
      .map(mappingScopeId),
  ]);
  const logicalGroupIds = unique([
    ...logicalBindings.map((binding) => binding.id),
    ...(document?.spatialMappings ?? [])
      .filter((mapping) => mapping.scopeDimension === "logical")
      .map(mappingScopeId),
  ]);
  const problems: string[] = [];
  if (new Set(scopeRoots).size !== scopeRoots.length) problems.push("作用域根节点重复");
  for (const mapping of document?.spatialMappings ?? []) {
    if (!document?.entities?.some((entity) => entity.id === mapping.sceneEntityId)) {
      problems.push(`空间映射 ${mapping.id} 找不到模型节点`);
    }
    if (!mappingScopeId(mapping)) {
      problems.push(`${mapping.scopeDimension === "logical" ? "逻辑区域" : "物理区域"}映射 ${mapping.id} 缺少节点 id`);
    }
  }
  return {
    siteId: platform?.siteId,
    topologyId: platform?.topologyId,
    viewType: platform?.viewType,
    dimension,
    physicalBindings,
    logicalBindings,
    scopeRoots,
    physicalNodeIds,
    logicalGroupIds,
    deviceIds: unique((document?.bindings ?? []).map((binding) => binding.deviceId)),
    problems,
  };
}

/** 保存前的 3D 作用域门禁。返回人话问题，调用方决定如何提示。 */
export function validateSceneScopeContext(document: SceneDocument): string[] {
  const problems = [...resolveSceneScope(document).problems];
  for (const source of document.dataSources ?? []) {
    if (source.kind !== "scope" || !source.scope) continue;
    if (source.scope.kind === "logical" && !source.scope.logicalGroupId) {
      problems.push(`${source.name || source.id}：逻辑区域缺少分组 id`);
    }
    if (source.scope.kind === "location" && !source.scope.locationId) {
      problems.push(`${source.name || source.id}：物理区域缺少位置 id`);
    }
  }
  return [...new Set(problems)];
}

/** 给拓扑接口的兼容更新载荷。scopeRoots 是新语义，roots 是旧接口字段。 */
export function sceneScopeTopologyPatch(document: SceneDocument): {
  viewType?: string;
  roots?: string[];
  scopeBindings?: SceneScopeBinding[];
} {
  const platform = document.platform;
  if (!platform) return {};
  const scopeRoots = platform.scopeRoots ?? platform.roots;
  const bindings = [
    ...(platform.scopeBindings ?? []),
    ...(platform.logicalScopeBindings ?? []).filter(
      (logical) => !(platform.scopeBindings ?? []).some((item) => item.id === logical.id),
    ),
  ];
  return {
    ...(platform.viewType ? { viewType: platform.viewType } : {}),
    ...(scopeRoots ? { roots: [...scopeRoots] } : {}),
    ...(platform.scopeBindings !== undefined || platform.logicalScopeBindings !== undefined
      ? { scopeBindings: bindings }
      : {}),
  };
}
