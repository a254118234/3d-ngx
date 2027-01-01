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

function normalizeBinding(binding: SceneScopeBinding, dimension: SceneScopeDimension): SceneScopeBinding {
  return { ...binding, dimension: binding.dimension ?? dimension, source: binding.source ?? "topology" };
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
    .filter((binding) => (binding.dimension ?? fallbackDimension) === "physical")
    .map((binding) => normalizeBinding(binding, "physical"));
  const logicalBindings = [
    ...rawBindings.filter((binding) => (binding.dimension ?? fallbackDimension) === "logical"),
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
