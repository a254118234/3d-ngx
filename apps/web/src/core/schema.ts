export type EntityType = "TENANT" | "CUSTOMER" | "ASSET" | "DEVICE" | "DASHBOARD";
export type DashboardKind = "template" | "instance" | "mirror";
export type DataMode = "demo" | "real";
export type UserRole = "TENANT_ADMIN" | "CUSTOMER_USER";
export type WidgetSlot = "left" | "right" | "center";

export interface DashboardMeta {
  id: string;
  name: string;
  kind: DashboardKind;
  readonly: boolean;
  revision: number;
  sourceTemplateId?: string | null;
  description?: string | null;
  tags?: string[];
}

export interface ScopeConfig {
  siteId?: string | null;
  siteName?: string | null;
  rootAssetId?: string | null;
  regionLabel: string;
}

export interface RoleInterfaceSpec {
  role: string;
  name: string;
  deviceTypes: string[];
  multi: boolean;
  required: boolean;
  blocksCard: boolean;
  description?: string | null;
}

export interface LayoutConfig {
  mode: "grid" | "free";
  cols: number;
  rowHeight: number;
  width: number;
  height: number;
}

export interface DashboardRuntime {
  layout: LayoutConfig;
  dataMode: DataMode;
  activeSceneId: string;
}

export interface RealBinding {
  id: string;
  entityType: EntityType;
  entityId: string;
  keys: string[];
  alias?: string;
  role?: string | null;
}

export interface DashboardDataSources {
  realBindings: RealBinding[];
  roleBindings?: Record<string, string[]>;
  demoSnapshotRef: string;
  historyWindowMs: number;
  timeOffsetMs: number;
}

export interface CameraPose {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
}

export interface ProxyJumpAction {
  type: "none" | "focus_only" | "switch_scene" | "navigate_dashboard";
  targetDashboardId?: string | null;
  targetSceneId?: string | null;
  targetAssetId?: string | null;
}

export interface SpatialProxy {
  id: string;
  entityType: "ASSET" | "DEVICE";
  entityId: string;
  label: string;
  role?: string | null;
  shape: "box" | "sphere" | "mesh";
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
  focusCamera?: CameraPose | null;
  onClickAction?: ProxyJumpAction | null;
}

export interface SceneOverlay {
  id: string;
  entityId: string;
  role?: string | null;
  telemetryKey: string;
  label: string;
  unit: string;
  anchor: [number, number, number];
  alarmThreshold?: number | null;
}

export interface Scene3DItem {
  id: string;
  assetId: string;
  name: string;
  modelType?: "splat" | "glb";
  splatUrl: string;
  modelUrl?: string | null;
  camera: CameraPose;
  spatialProxies: SpatialProxy[];
  overlays: SceneOverlay[];
}

export interface Scene3DConfig {
  activeSceneId: string;
  lruMaxScenes: number;
  scenes: Scene3DItem[];
}

export interface WidgetLayout {
  x: number;
  y: number;
  w: number;
  h: number;
  zIndex: number;
}

export interface WidgetConfig {
  id: string;
  type: string;
  title: string;
  slot?: WidgetSlot;
  layout: WidgetLayout;
  dataSourceIds: string[];
  roleBindings?: string[];
  props: Record<string, unknown>;
}

export interface DashboardConfig {
  schemaVersion: string;
  meta: DashboardMeta;
  scope?: ScopeConfig;
  interfaces?: RoleInterfaceSpec[];
  runtime: DashboardRuntime;
  dataSources: DashboardDataSources;
  scene3d: Scene3DConfig;
  widgets: WidgetConfig[];
}

export interface JsonPatchOp {
  op: "add" | "remove" | "replace" | "move" | "copy" | "test";
  path: string;
  value?: unknown;
  from?: string;
}

export interface DiffEntry {
  path: string;
  change: "added" | "removed" | "replaced";
  before: unknown;
  after: unknown;
}

const FORBIDDEN_SCRIPT_KEYS = new Set([
  "script",
  "scripts",
  "code",
  "js",
  "javascript",
  "eval",
  "function",
  "onClickJs",
  "playcanvasScript",
  "handlerCode",
]);

function scanForbiddenScripts(obj: unknown, path: string, errors: string[]): void {
  if (Array.isArray(obj)) {
    obj.forEach((item, idx) => scanForbiddenScripts(item, `${path}[${idx}]`, errors));
    return;
  }
  if (obj && typeof obj === "object") {
    for (const [k, v] of Object.entries(obj)) {
      if (FORBIDDEN_SCRIPT_KEYS.has(k)) {
        errors.push(`禁止在声明式 JSON 中嵌入脚本字段 '${k}' (${path}.${k})`);
      }
      scanForbiddenScripts(v, `${path}.${k}`, errors);
    }
    return;
  }
  if (typeof obj === "string") {
    const lower = obj.toLowerCase();
    if (lower.includes("<script") || lower.includes("javascript:")) {
      errors.push(`检测到非法脚本字符串 (${path})`);
    }
  }
}

/**
 * Pure declarative JSON Schema validator aligned with 3d-api/app/models/dashboard.py (v2.0.0).
 */
export function validateDeclarativeDashboard(cfg: DashboardConfig): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];

  if (!cfg.schemaVersion) errors.push("缺少 schemaVersion");
  if (!cfg.meta?.id || !cfg.meta?.name) errors.push("meta.id 与 meta.name 为必填项");
  if ((cfg.meta?.kind === "template" || cfg.meta?.kind === "mirror") && !cfg.meta.readonly) {
    errors.push(`kind='${cfg.meta.kind}' 必须保持 readonly=true`);
  }
  if (cfg.runtime?.dataMode !== "demo" && cfg.runtime?.dataMode !== "real") {
    errors.push("runtime.dataMode 仅支持 'demo' 或 'real'");
  }

  const sceneIds = new Set((cfg.scene3d?.scenes ?? []).map((s) => s.id));
  if (sceneIds.size > 0 && !sceneIds.has(cfg.runtime.activeSceneId)) {
    errors.push(`runtime.activeSceneId '${cfg.runtime.activeSceneId}' 不存在于 scene3d.scenes`);
  }

  const widgetIds = (cfg.widgets ?? []).map((w) => w.id);
  if (new Set(widgetIds).size !== widgetIds.length) {
    errors.push("widgets 中存在重复的组件 ID");
  }

  scanForbiddenScripts(cfg, "$", errors);
  return { valid: errors.length === 0, errors };
}
