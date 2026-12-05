
import { create } from "zustand";
import type { ParsedHmiScene, SceneDocument, SceneEntity } from "@idt/shared-types";
import {
  EMPTY_WIDGET_LAYOUT,
  getConnectedGuardClient,
  resolveSceneBindings,
  resolveSceneWidgets,
  saveSceneBindings,
  saveSceneWidgets,
  writeSceneWidgetDraft,
  type SceneWidgetsDocument,
} from "@idt/data-adapter";
import { emptyScene, getScene, getSceneByTopologyId, inspectTopologyScene, saveScene } from "../services/scene/sceneService";
import { SX5H_CAMPUS_INSTANCE_ID, SX5H_CHILLER_INSTANCE_ID, buildRationalizedSceneWidgets, ensureBaselineCustomerScenes } from "../services/scene/baseline-customer-scenes";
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
                  siteName: builtinProbe.kind === "tianjiao-chiller" ? "天骄科技园" : "山西省第五人民医院",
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
        let initialHmi: ParsedHmiScene | null = null;
        const isBrowserLive = typeof window !== "undefined" && import.meta.env?.MODE !== "test";

        if (isBrowserLive) {
          const showcaseSpec = resolveDeclarativeShowcaseScene({
            topologyId: document.platform?.topologyId || id,
            sceneName: document.platform?.topologyName || document.scene.name,
            siteName: document.platform?.siteName,
            packId: document.platform?.packId ?? document.settings?.packId,
            glbFileName: document.platform?.glb?.fileName,
            glbUrl: document.platform?.glb?.url,
          });
          if (isShowcaseBuiltinScene(showcaseSpec)) {
            const canonicalFileName = showcaseSpec.modelUrl.split("/").pop() || "model.glb";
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
              ...(document.platform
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
          } else if (!document.rootAssetId && document.platform?.glb?.objectKey) {
            const isStreamingViewportRoute =
              window.location.pathname.includes("/digital-twin/runtime/") ||
              window.location.pathname.includes("/studio/editor/");
            if (isStreamingViewportRoute) {
              void hydrateRootModelFromPlatform(document).catch(() => {});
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
          const bindings = await resolveSceneBindings(client, topologyId, document.bindings).catch(() => ({
            source: "local-draft" as const,
            document: { schemaVersion: "1.0.0" as const, bindings: document.bindings },
          }));
          if (bindings.source === "platform" && bindings.document.bindings.length > 0) {
            document = { ...document, bindings: bindings.document.bindings };
          }
          const widgets = await resolveSceneWidgets(client, topologyId, undefined, undefined, sceneId).catch(() => ({
            source: "empty" as const,
            document: EMPTY_WIDGET_LAYOUT,
          }));
          sceneWidgets = widgets.document;
          if (
            isBrowserLive &&
            (!sceneWidgets || !sceneWidgets.widgets || sceneWidgets.widgets.length === 0)
          ) {
            const specCheck = resolveDeclarativeShowcaseScene({
              topologyId,
              sceneName: document.platform?.topologyName || document.scene.name,
              siteName: document.platform?.siteName,
              packId: document.platform?.packId ?? document.settings?.packId,
              glbFileName: document.platform?.glb?.fileName,
              glbUrl: document.platform?.glb?.url,
            });
            if (isShowcaseBuiltinScene(specCheck)) {
              sceneWidgets = buildRationalizedSceneWidgets(
                specCheck.kind === "sx5h-campus" ? "campus" : "chiller",
                {
                  siteId: document.platform?.siteId || "asset-park-001",
                  siteName:
                    document.platform?.siteName ||
                    (specCheck.kind === "tianjiao-chiller" ? "天骄科技园" : "山西省第五人民医院"),
                  topologyId,
                  topologyName: document.scene.name,
                  devices: [],
                },
              );
            }
          }
          if (widgets.document?.dataSources?.length) {
            document = { ...document, dataSources: widgets.document.dataSources };
          }
          persistence = {
            available: bindings.source === "platform" || widgets.source === "platform",
            bindingsSource: bindings.source,
            widgetsSource: widgets.source,
          };
        } else {
          const widgets = await resolveSceneWidgets(null, null, undefined, undefined, sceneId);
          sceneWidgets = widgets.document;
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
    const saved = await saveScene(document, note);
    const topologyId = saved.platform?.topologyId;
    const client = getConnectedGuardClient();
    let persistence = get().persistence;
    let sceneWidgets = get().sceneWidgets;
    const sceneId = saved.scene.id;
    if (topologyId) {
      const bindings = await saveSceneBindings(client, topologyId, saved.bindings);
      /*
       * 数据源随布局存平台（2026-11-23）—— 理由同上。
       *
       * <p>后端实测会原样保留未知字段（PUT 后读回仍在），所以放在布局里
       * 不需要改后端。`dataSources` 为 undefined 时不写，避免把已有值冲掉。
       */
      const layoutWithSources = sceneWidgets && saved.dataSources
        ? { ...sceneWidgets, dataSources: saved.dataSources }
        : sceneWidgets;
      const widgets = await saveSceneWidgets(client, topologyId, layoutWithSources, undefined, sceneId);
      sceneWidgets = widgets.document;
      persistence = {
        available: bindings.source === "platform" || widgets.source === "platform",
        bindingsSource: bindings.source,
        widgetsSource: widgets.source,
      };
    } else if (sceneWidgets) {
      const widgets = await saveSceneWidgets(null, null, sceneWidgets, undefined, sceneId);
      sceneWidgets = widgets.document;
      persistence = {
        ...persistence,
        available: false,
        widgetsSource: "local-draft",
      };
    }
    set({ document: saved, persistence, sceneWidgets });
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
