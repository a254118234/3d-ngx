
import { create } from "zustand";
import type { ParsedHmiScene, SceneDocument, SceneEntity } from "@idt/shared-types";
import {
  EMPTY_WIDGET_LAYOUT,
  applySceneKit,
  bindSceneKitScopes,
  getConnectedGuardClient,
  getSceneKit,
  isSessionExpired,
  SESSION_EXPIRED_MESSAGE,
  resolveSceneScope,
  resolveSceneBindings,
  resolveSceneWidgets,
  writeSceneWidgetDraft,
  type SceneWidgetsDocument,
} from "@idt/data-adapter";
import { emptyScene, getScene, getSceneByTopologyId, inspectTopologyScene } from "../services/scene/sceneService";
import { SX5H_CAMPUS_INSTANCE_ID, SX5H_CHILLER_INSTANCE_ID, ensureBaselineCustomerScenes } from "../services/scene/baseline-customer-scenes";
import { hydrateRootModelFromPlatform } from "../services/scene/hydrate-platform-model";
import { publishSceneToPlatform } from "../services/scene/publish-scene-to-platform";
import { resolveOpenScene, SCENE_OPEN_ERRORS, type SceneOpenAccess } from "../services/scene/open-scene";
import {
  buildEntitiesFromShowcaseSpec,
  buildSyntheticHmiFromShowcaseSpec,
  isShowcaseBuiltinScene,
  resolveDeclarativeShowcaseScene,
} from "../engine/showcase/declarative-scenes";
import { useEditorStore } from "./editor.store";
import { createLoadSession } from "./scene-load-session";
import { isLegacySceneWidgetsDocument, persistSceneAggregate } from "../services/scene/scene-persistence";

/** 三维场景首次打开需下载并解析最高 37MB GLB 模型，超时上限设为 90s（列表页仍保持 15s）。 */
const SCENE_LOAD_TIMEOUT_MS = 90_000;
const loadSession = createLoadSession();
let loadTimeoutMs = SCENE_LOAD_TIMEOUT_MS;

/** 单测用：缩短超时，测完必须还原。 */
export function setSceneLoadTimeoutForTests(ms?: number): void {
  loadTimeoutMs = ms ?? SCENE_LOAD_TIMEOUT_MS;
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (error) => { clearTimeout(timer); reject(error); },
    );
  });
}

function isStreamingViewportRoute(): boolean {
  if (typeof window === "undefined") return false;
  const path = window.location.pathname.replace(/\/+$/, "");
  // /runtime 现在也直接挂载 React RuntimeShell，不能在这里再预热一份同模型。
  return path.endsWith("/runtime") || path.includes("/digital-twin/runtime/") || path.includes("/studio/editor/");
}

const TIANJIAO_CORE_VARIANTS = [
  "tianjiao-efficiency",
  "tianjiao-running",
  "tianjiao-energy-trend",
  "tianjiao-usage",
  "tianjiao-ai",
] as const;

const TIANJIAO_RETIRED_WIDGET_TYPES = new Set([
  "fault-diagnostic",
  "control-bar",
]);

/**
 * 天骄套件有一个固定的核心组成。平台里曾出现过 kitVersion 已经写成旧版本、
 * 但 widgets 仍混入旧模板卡片的脏布局。只看版本号会让旧的故障诊断和控制卡
 * 重新出现在右侧，因此这里同时校验套件内容。
 */
function isCompleteTianjiaoKitLayout(layout: SceneWidgetsDocument): boolean {
  if (layout.kitId !== "tianjiao-cockpit") return true;
  const variants = new Set(layout.widgets.map((widget) => widget.variant));
  const hasCoreCards = TIANJIAO_CORE_VARIANTS.every((variant) => variants.has(variant));
  const hasRetiredCards = layout.widgets.some((widget) => TIANJIAO_RETIRED_WIDGET_TYPES.has(widget.type) || widget.variant === "tianjiao-alarms");
  // A current version can still contain an old generic card with no retired
  // type marker. Keep the Tianjiao canvas closed to those leftovers by
  // accepting only the title and the five declared kit variants.
  const hasOnlyKitCards = layout.widgets.every((widget) => widget.type === "title" || TIANJIAO_CORE_VARIANTS.includes(widget.variant as typeof TIANJIAO_CORE_VARIANTS[number]));
  return hasCoreCards && !hasRetiredCards && hasOnlyKitCards;
}

/**
 * 把平台里保存的旧版天骄套件布局升级到当前套件声明。
 * 套件升级只重建外围卡片，保留透明度和数据源，设备绑定仍由项目空间决定。
 */
export function migrateSceneKitLayout(layout: SceneWidgetsDocument): SceneWidgetsDocument {
  if (layout.kitId !== "tianjiao-cockpit") return layout;
  const kit = getSceneKit(layout.kitId);
  if (!kit || ((layout.kitVersion ?? 0) >= kit.version && isCompleteTianjiaoKitLayout(layout))) return layout;
  return applySceneKit(layout, kit);
}

function ensureTianjiaoSceneKit(layout: SceneWidgetsDocument, document: SceneDocument): SceneWidgetsDocument {
  const kit = getSceneKit("tianjiao-cockpit");
  const resolvedScope = resolveSceneScope(document);
  const physical = resolvedScope.physicalBindings[0];
  const logical = resolvedScope.logicalBindings[0];
  const context = {
    siteId: document.platform?.siteId,
    siteName: document.platform?.siteName,
    topologyId: document.platform?.topologyId,
    topologyName: document.platform?.topologyName,
    scopeDimension: resolvedScope.dimension,
    ...(physical?.id
      ? {
          locationId: physical.id,
          locationName: physical.name,
          locationPath: physical.path,
        }
      : {}),
    ...(logical?.id
      ? {
          logicalGroupId: logical.id,
          logicalGroupName: logical.name,
          logicalGroupPath: logical.path,
        }
      : {}),
  };
  if (layout.kitId === "tianjiao-cockpit" && kit) {
    layout = bindSceneKitScopes(layout, kit, context);
  }
  if (layout.widgets.length > 0 && !isLegacySceneWidgetsDocument(layout)) return layout;
  const spec = resolveDeclarativeShowcaseScene({
    topologyId: document.platform?.topologyId,
    sceneName: document.platform?.topologyName || document.scene.name,
    siteName: document.platform?.siteName,
    packId: document.platform?.packId ?? document.settings?.packId,
    glbObjectKey: document.platform?.glb?.objectKey,
    glbFileName: document.platform?.glb?.fileName,
    glbUrl: document.platform?.glb?.url,
  });
  if (spec.kind !== "tianjiao-chiller") return layout;
  return kit ? applySceneKit(layout, kit, context) : layout;
}


interface HistoryEntry {
  label: string;
  document: SceneDocument;
}

interface SceneState {
  document: SceneDocument | null;
  hmi: ParsedHmiScene | null;
  past: HistoryEntry[];
  future: HistoryEntry[];
  loading: boolean;
  error: string | null;
  persistence: {
    available: boolean;
    bindingsSource: "platform" | "local-draft";
    widgetsSource: "platform" | "local-draft" | "empty";
  };
  sceneWidgets: SceneWidgetsDocument | null;
  setSceneWidgets: (layout: SceneWidgetsDocument | null) => void;
  load: (id: string, access?: SceneOpenAccess) => Promise<void>;
  setDocument: (document: SceneDocument, history?: string) => void;
  setHmi: (hmi: ParsedHmiScene | null) => void;
  updateEntity: (id: string, patch: Partial<SceneEntity>, history?: string) => void;
  addEntity: (entity: SceneEntity, history?: string) => void;
  removeEntity: (id: string) => void;
  undo: () => void;
  redo: () => void;
  persist: (note?: string) => Promise<void>;
  publish: () => Promise<void>;
  reset: () => void;
}

async function overlayPlatformModel(local: SceneDocument, customerId?: string): Promise<SceneDocument> {
  try {
    const inspected = await inspectTopologyScene(local.platform!.topologyId!, customerId);
    if (inspected.status !== "ok") return local;
    const remote = inspected.document.platform;
    const remoteKey = remote?.glb?.objectKey?.trim() || "";
    const localKey = local.platform?.glb?.objectKey?.trim() || "";
    const name = remote?.topologyName || local.platform?.topologyName;
    const modelChanged = Boolean(remoteKey) && remoteKey !== localKey;
    return {
      ...local,
      // 模型变了就丢掉本机模型和对象列表，打开时按平台模型重建；绑定另由平台覆盖。
      ...(modelChanged ? { rootAssetId: undefined, entities: [], visual: undefined } : {}),
      scene: { ...local.scene, name: name || local.scene.name },
      platform: {
        ...local.platform!,
        topologyName: name,
        ...(remoteKey ? { glb: remote!.glb } : {}),
      },
    };
  } catch {
    return local;
  }
}

function clone(doc: SceneDocument): SceneDocument {
  return structuredClone(doc);
}

export const useSceneStore = create<SceneState>((set, get) => ({
  document: null,
  hmi: null,
  past: [],
  future: [],
  loading: false,
  error: null,
  persistence: { available: false, bindingsSource: "local-draft", widgetsSource: "empty" },
  sceneWidgets: null,

  load: async (id: string, access?: SceneOpenAccess) => {
    const ticket = loadSession.begin();
    set({ loading: true, error: null, document: null, past: [], future: [], sceneWidgets: null });
    try {
      const opened = await withTimeout((async () => {
        const viewerCustomerId = access?.role === "customer" ? access.customerId : undefined;
        let local = (await getSceneByTopologyId(id, viewerCustomerId)) ?? null;
        if (!local) {
          const legacy = await getScene(id);
          if (legacy?.platform?.topologyId) {
            if (!viewerCustomerId || legacy.platform.customerId === viewerCustomerId) local = legacy;
          }
        }
        if (local?.platform?.topologyId && getConnectedGuardClient()) {
          // 本机副本只负责编辑结构；中央模型和名称以平台为准，
          // 否则换过模型的浏览器会一直显示旧模型，平台改回也看不到。
          local = await overlayPlatformModel(local, viewerCustomerId);
        }
        let stub = null;
        let cause: "not-found" | "not-owned" | "not-scene" | "unavailable" | undefined;
        if (!local) {
          const inspected = await inspectTopologyScene(id, viewerCustomerId);
          if (inspected.status === "ok") {
            stub = inspected.document;
          } else if (
            typeof window !== "undefined" &&
            import.meta.env?.MODE !== "test"
          ) {
            const builtinProbe = resolveDeclarativeShowcaseScene({ topologyId: id });
            if (isShowcaseBuiltinScene(builtinProbe)) {
              const baseDoc = emptyScene(builtinProbe.name);
              const canonicalFile = builtinProbe.modelUrl.split("/").pop() || "model.glb";
              stub = {
                ...baseDoc,
                platform: {
                  siteId: "",
                  siteName: builtinProbe.kind === "tianjiao-chiller" ? "天骄科技园" : "医院",
                  customerId: viewerCustomerId,
                  topologyId: id,
                  topologyName: builtinProbe.name,
                  viewType: builtinProbe.kind === "sx5h-campus" ? "area" : "space",
                  packId: builtinProbe.kind === "sx5h-campus" ? "campus-daynight-v1" : "hvac-hud-v1",
                  packVersion: "1.0.0",
                  stylePack: builtinProbe.kind === "sx5h-campus" ? "campus-daynight-v1@1.0.0" : "hvac-hud-v1@1.0.0",
                  sceneInstance: true,
                  publishState: "published",
                  glb: {
                    objectKey: `builtin-model:${builtinProbe.modelUrl}`,
                    fileName: canonicalFile,
                    url: builtinProbe.modelUrl,
                  },
                },
              };
            } else if (id === SX5H_CAMPUS_INSTANCE_ID || id === SX5H_CHILLER_INSTANCE_ID) {
              await ensureBaselineCustomerScenes(access?.customerId || "customer-001");
              local = (await getSceneByTopologyId(id, viewerCustomerId)) ?? null;
              if (!local) cause = inspected.status;
            } else {
              cause = inspected.status;
            }
          } else {
            cause = inspected.status;
          }
        }
        const result = resolveOpenScene({ access: access ?? { role: "anonymous" }, local, stub, cause });
        if (!result.ok) {
          return { ok: false as const, error: result.error };
        }
        let document = result.document;
        if (access?.owner && document.platform) {
          document = {
            ...document,
            platform: { ...document.platform, owner: access.owner },
          };
        }
        let initialHmi: ParsedHmiScene | null = null;
        const isBrowserLive = typeof window !== "undefined" && import.meta.env?.MODE !== "test";

        if (isBrowserLive) {
          const showcaseSpec = resolveDeclarativeShowcaseScene({
            topologyId: document.platform?.topologyId || id,
            sceneName: document.platform?.topologyName || document.scene.name,
            siteName: document.platform?.siteName,
            packId: document.platform?.packId ?? document.settings?.packId,
            glbObjectKey: document.platform?.glb?.objectKey,
            glbFileName: document.platform?.glb?.fileName,
            glbUrl: document.platform?.glb?.url,
          });
          if (isShowcaseBuiltinScene(showcaseSpec)) {
            const externalObjectKey = document.platform?.glb?.objectKey?.trim() || "";
            const hasExternalModel = Boolean(externalObjectKey) && !externalObjectKey.startsWith("builtin-model:");
            const canonicalFileName = document.platform?.glb?.fileName || showcaseSpec.modelUrl.split("/").pop() || "model.glb";
            initialHmi = buildSyntheticHmiFromShowcaseSpec(showcaseSpec);
            const synthEntities = buildEntitiesFromShowcaseSpec(
              showcaseSpec,
              document.rootAssetId || `showcase:${showcaseSpec.id}`,
            );
            document = {
              ...document,
              scene: {
                ...document.scene,
                name:
                  showcaseSpec.kind === "sx5h-campus" || showcaseSpec.kind === "sx5h-basement"
                    ? showcaseSpec.name
                    : document.scene.name || showcaseSpec.name,
              },
              entities: document.entities.length > 0 ? document.entities : synthEntities,
              // 只有 builtin-model 才能使用站点静态基准模型。平台 objectKey 必须原样保留，
              // 这样设计态和运行态都会从 COS 拿到该项目自己的 GLB。
              ...(!hasExternalModel && document.platform
                ? {
                    platform: {
                      ...document.platform,
                      glb: {
                        ...document.platform.glb,
                        objectKey: `builtin-model:${showcaseSpec.modelUrl}`,
                        fileName: canonicalFileName,
                        url: showcaseSpec.modelUrl,
                      },
                    },
                  }
                : {}),
            };
            if (hasExternalModel && !document.rootAssetId) {
              const streamingViewport = isStreamingViewportRoute();
              if (streamingViewport) {
                // ShowcaseViewport 直接使用平台 objectKey 流式加载。这里若再后台 hydrate，
                // 同一 GLB 会重复下载并解析，拖慢首屏且占用两份内存。
              } else {
                try {
                  document = await hydrateRootModelFromPlatform(document);
                } catch {
                  /* 平台对象存储不可达时允许进入设计页手动替换或走静态回退，不直接报错阻断 */
                }
              }
            }
          } else if (!document.rootAssetId && document.platform?.glb?.objectKey) {
            const streamingViewport = isStreamingViewportRoute();
            if (streamingViewport) {
              // ShowcaseViewport 直接使用平台 objectKey 流式加载，避免重复 hydrate。
            } else {
              try {
                document = await hydrateRootModelFromPlatform(document);
              } catch {
                /* 平台对象存储不可达时允许进入设计页手动替换或走静态回退，不直接报错阻断 */
              }
            }
          }
        } else if (!document.rootAssetId && document.platform?.glb?.objectKey) {
          document = await hydrateRootModelFromPlatform(document);
        }

        let persistence: SceneState["persistence"] = { available: false, bindingsSource: "local-draft", widgetsSource: "empty" };
        let sceneWidgets: SceneWidgetsDocument | null = null;
        const topologyId = document.platform?.topologyId;
        const sceneId = document.scene.id;
        const client = getConnectedGuardClient();
        if (topologyId) {
          const [bindings, widgets] = await Promise.all([
            resolveSceneBindings(client, topologyId, document.bindings).catch(() => ({
              source: "local-draft" as const,
              document: { schemaVersion: "1.0.0" as const, bindings: document.bindings },
            })),
            resolveSceneWidgets(client, topologyId, undefined, undefined, sceneId).catch(() => ({
              source: "empty" as const,
              document: EMPTY_WIDGET_LAYOUT,
            })),
          ]);
          // 平台返回的空数组也是权威结果，必须清掉本地残留绑定，避免跨浏览器
          // 删除后又被旧 IndexedDB 草稿复活。2D HMI 不经过这条 3D 场景链路。
          if (bindings.source === "platform") {
            document = {
              ...document,
              bindings: bindings.document.bindings,
              platform: document.platform
                ? { ...document.platform, bindingPolicy: "explicit" }
                : document.platform,
            };
          }
          const migratedWidgets = ensureTianjiaoSceneKit(migrateSceneKitLayout(widgets.document), document);
          sceneWidgets = isLegacySceneWidgetsDocument(migratedWidgets)
            ? EMPTY_WIDGET_LAYOUT
            : migratedWidgets;
          if (migratedWidgets?.dataSources !== undefined) {
            document = {
              ...document,
              dataSources: migratedWidgets.dataSources.length ? migratedWidgets.dataSources : undefined,
            };
          }
          // scene-widgets 是跨浏览器共享的 3D 编辑结果。映射存在时以平台布局为准，
          // 让设计器和运行态都能恢复物理/逻辑区域绑定。2D HMI 不走这里。
          if (migratedWidgets?.spatialMappings !== undefined) {
            document = {
              ...document,
              spatialMappings: migratedWidgets.spatialMappings.length
                ? migratedWidgets.spatialMappings
                : undefined,
            };
          }
          persistence = {
            available: bindings.source === "platform" || widgets.source === "platform",
            bindingsSource: bindings.source,
            widgetsSource: widgets.source,
          };
        } else {
          const widgets = await resolveSceneWidgets(null, null, undefined, undefined, sceneId);
          sceneWidgets = ensureTianjiaoSceneKit(migrateSceneKitLayout(widgets.document), document);
          persistence = {
            available: false,
            bindingsSource: persistence.bindingsSource,
            widgetsSource: widgets.source === "platform" ? "local-draft" : widgets.source,
          };
        }
        return { ok: true as const, document, initialHmi, persistence, sceneWidgets };
      })(), loadTimeoutMs, SCENE_OPEN_ERRORS.timeout);
      if (!ticket.isCurrent()) return;
      if (!opened.ok) {
        set({ loading: false, error: opened.error, document: null, sceneWidgets: null });
        return;
      }
      set({
        document: opened.document,
        ...(opened.initialHmi ? { hmi: opened.initialHmi } : {}),
        loading: false,
        error: null,
        persistence: opened.persistence,
        sceneWidgets: opened.sceneWidgets,
      });
      useEditorStore.getState().markDirty(false);
    } catch (error) {
      if (!ticket.isCurrent()) return;
      set({
        loading: false,
        error: error instanceof Error ? error.message : SCENE_OPEN_ERRORS.unavailable,
        document: null,
      });
      ticket.expire();
    }
  },

  setDocument: (document, history) => {
    const current = get().document;
    const past = history && current
      ? [...get().past, { label: history, document: clone(current) }].slice(-80)
      : get().past;
    set({ document, past, future: history ? [] : get().future });
    if (history) useEditorStore.getState().markDirty(true);
  },

  setHmi: (hmi) => set({ hmi }),

  setSceneWidgets: (layout) => {
    const document = get().document;
    const topologyId = document?.platform?.topologyId;
    const sceneId = document?.scene.id;
    if (layout && (topologyId || sceneId)) {
      writeSceneWidgetDraft({
        ...(topologyId ? { topologyId } : {}),
        ...(sceneId ? { sceneId } : {}),
        document: layout,
      });
      set({
        sceneWidgets: layout,
        persistence: { ...get().persistence, widgetsSource: "local-draft" },
      });
    } else {
      set({ sceneWidgets: layout });
    }
    useEditorStore.getState().markDirty(true);
  },


  updateEntity: (id, patch, history = "编辑实体") => {
    const current = get().document;
    if (!current) return;
    get().setDocument(
      {
        ...current,
        entities: current.entities.map((e) => (e.id === id ? { ...e, ...patch } : e)),
      },
      history,
    );
  },

  addEntity: (entity, history = "添加模型") => {
    const current = get().document;
    if (!current) return;
    get().setDocument({ ...current, entities: [...current.entities, entity] }, history);
  },

  removeEntity: (id) => {
    const current = get().document;
    if (!current) return;
    get().setDocument(
      {
        ...current,
        entities: current.entities.filter((e) => e.id !== id),
        bindings: current.bindings.filter((b) => b.sceneEntityId !== id),
        spatialMappings: current.spatialMappings?.filter((mapping) => mapping.sceneEntityId !== id),
      },
      "删除实体",
    );
  },

  undo: () => {
    const { past, document, future } = get();
    const last = past[past.length - 1];
    if (!last || !document) return;
    set({
      document: last.document,
      past: past.slice(0, -1),
      future: [...future, { label: "redo", document: clone(document) }],
    });
    useEditorStore.getState().markDirty(true);
  },

  redo: () => {
    const { future, document, past } = get();
    const next = future[future.length - 1];
    if (!next || !document) return;
    set({
      document: next.document,
      future: future.slice(0, -1),
      past: [...past, { label: "undo", document: clone(document) }],
    });
    useEditorStore.getState().markDirty(true);
  },

  persist: async (note) => {
    const document = get().document;
    if (!document) return;
    const client = getConnectedGuardClient();
    if (document.platform?.topologyId && !client) {
      // 已挂平台的场景在断连/登录过期时不能“保存成功”，改动留在页面和本机草稿里。
      throw new Error(isSessionExpired() ? SESSION_EXPIRED_MESSAGE : "平台未连接，改动尚未保存，请检查网络或重新登录后再保存");
    }
    const result = await persistSceneAggregate({
      document,
      sceneWidgets: get().sceneWidgets,
      client,
      note,
    });
    set(result);
    useEditorStore.getState().markDirty(false);
  },

  publish: async () => {
    const document = get().document;
    if (!document) throw new Error("场景不存在");
    const next = await publishSceneToPlatform({
      document,
      widgets: get().sceneWidgets,
    });
    set({
      document: next,
      persistence: {
        available: true,
        bindingsSource: "platform",
        widgetsSource: "platform",
      },
    });
    useEditorStore.getState().markDirty(false);
  },

  reset: () => {
    loadSession.invalidate();
    set({ document: null, hmi: null, past: [], future: [], error: null, loading: false, sceneWidgets: null, persistence: { available: false, bindingsSource: "local-draft", widgetsSource: "empty" } });
  },
}));
