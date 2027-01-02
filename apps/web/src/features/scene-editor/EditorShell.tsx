
import { Button, Upload, message } from "antd";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { parseHmiGlb } from "@idt/engine-adapter";
import type { ParsedHmiScene, SceneAssetRef, SceneEntity, SceneVisualType } from "@idt/shared-types";
import { EngineViewport } from "../../engine/react/EngineViewport";
import { ShowcaseViewport } from "../../engine/showcase/ShowcaseViewport";
import {
  buildEntitiesFromShowcaseSpec,
  buildSyntheticHmiFromShowcaseSpec,
  isShowcaseBuiltinScene,
  resolveDeclarativeShowcaseScene,
} from "../../engine/showcase/declarative-scenes";
import { useTelemetryStore } from "../../stores/telemetry.store";
import { WidgetOverlay, hasSummaryCard } from "../scene-widgets/WidgetOverlay";
import { customerScopePath, shouldShowWidgetDraftMark, workbenchChrome } from "../../auth/access";
import { canDesignProjectScene } from "../../auth/adopt-session-from-url";
import { routes } from "../../constants/routes";
import { HudSkinProvider } from "../../theme/HudSkin";
import { ViewportFrame } from "../scene-runtime/ViewportFrame";
import { sceneSurfaceChrome } from "../scene-runtime/runtime-surface";
import { useAuthSession } from "../../auth/AuthSession";
import {
  LOCAL_DRAFT_NOTICE,
  OVERVIEW_SITUATION_REPLACE_CONFIRM,
  OVERVIEW_SITUATION_TEMPLATE_ID,
  adoptScreenTemplate,
  applyScreenTemplate,
  applyScreenWiring,
  applySceneKit,
  EMPTY_WIDGET_LAYOUT,
  getBuiltinScreenTemplate,
  getSceneKit,
  layoutHasWidgets,
  nextWidgetId,
  parseScreenWiring,
  pendingBindingsOfLayout,
  resolveSceneVisual,
  summarizeWiringReport,
  withWidgetLayout,
} from "@idt/data-adapter";
import { ThemeToggle } from "../../theme/ThemeToggle";
import { getAsset, importAssetFile, importPublicModel, resolveAssetUrl, readAssetBuffer } from "../../services/asset/assetService";
import { emptyGsplatHmiScene, isGsplatPathOrName } from "../../utils/gsplat-converter";
import { attachHmiSnapshot } from "../../services/scene/sceneService";
import { useAppStore } from "../../stores/app.store";
import { useDeviceStore } from "../../stores/device.store";
import { useEditorStore } from "../../stores/editor.store";
import { useSceneStore } from "../../stores/scene.store";
import { useSelectionStore } from "../../stores/selection.store";
import { publishSceneAsTemplate } from "../../services/scene/publish-scene-as-template";
import { ensurePlatformModel } from "../../services/scene/platform-model-upload";
import { uniqueEntitiesFromParsed } from "../../utils/hmi-entities";
import { FindObjectPopover } from "./FindObjectPopover";
import { SceneSettingsDrawer } from "./SceneSettingsDrawer";
import { AiBuildPanel } from "./AiBuildPanel";
import { buildAiSceneContext } from "./ai-context";
import { describeSaveTarget } from "./create-scene-messages";
import { useUnsavedChangesGuard } from "../../hooks/useUnsavedChangesGuard";
import { BindingConfigDrawer, type BindingConfigSection } from "./BindingConfigDrawer";
import { ProgramPanel } from "./ProgramPanel";
import { DataSourcePanel } from "./DataSourcePanel";
import { AlarmList } from "../alarm/AlarmList";
import { TemplateConfigPanel } from "./TemplateConfigPanel";
import { TemplateFilePanel } from "./TemplateFilePanel";
import { describeDroppedBindings, reconcileBindingsOnModelReplace } from "../../utils/reconcile-model-bindings";
import { resolveSceneEntity } from "../../utils/scene-entity";
import { isControlDrawerOpen, resolveSelectableNode } from "../../utils/selectable-node";
import { useStylePackRenderRules } from "../../hooks/useStylePackRenderRules";
import { useTelemetryFeed } from "../../hooks/useTelemetryFeed";
import { useSceneFeedDeviceIds } from "../../hooks/useSceneFeedDeviceIds";
import { useTemplateDocs } from "../../hooks/useTemplateDocs";
import { useCustomerName } from "../../pages/entry/useCustomerName";
import { getGuardStatus, getProviderKind } from "@idt/data-adapter";
import {
  PRESET_SCENE_WIDGET_LIBRARY,
  buildPresetWidget,
  presetBuildContext,
  type PresetWidgetLibraryEntry,
} from "../scene-widgets/PresetWidgetLibraryDrawer";
import { DesignerLibraryRail } from "./DesignerLibraryRail";
import { DesignerInspectorRail } from "./DesignerInspectorRail";
import { DesignerGettingStarted } from "./DesignerGettingStarted";
import { DesignerCanvasMenu } from "./DesignerCanvasMenu";
import { ModelLibraryDrawer } from "./ModelLibraryDrawer";
import { SpatialMappingPanel } from "./SpatialMappingPanel";
import { SceneEditorMenuBar } from "./SceneEditorMenuBar";
import { SceneVisualHost } from "./SceneVisualHost";
import { CockpitBigScreenHud, type CockpitSceneMeta } from "../cockpit/CockpitBigScreenHud";
import { recommendedPresetForWidget } from "../scene-widgets/widget-definition-registry";
import styles from "./EditorShell.module.css";

export function EditorShell() {
  const nav = useNavigate();
  const location = useLocation();
  const { role, authority, logout, customerId: sessionCustomerId, username } = useAuthSession();
  const projectDesignMode = canDesignProjectScene(role) && new URLSearchParams(location.search).get("mode") === "design";
  const chrome = workbenchChrome(role);
  const document = useSceneStore((s) => s.document);
  const hmi = useSceneStore((s) => s.hmi);
  const setDocument = useSceneStore((s) => s.setDocument);
  const setHmi = useSceneStore((s) => s.setHmi);
  const persist = useSceneStore((s) => s.persist);
  const publish = useSceneStore((s) => s.publish);
  const undo = useSceneStore((s) => s.undo);
  const redo = useSceneStore((s) => s.redo);
  const past = useSceneStore((s) => s.past);
  const future = useSceneStore((s) => s.future);
  const dirty = useEditorStore((s) => s.dirty);
  useUnsavedChangesGuard(dirty);
  const persistence = useSceneStore((s) => s.persistence);
  const sceneWidgets = useSceneStore((s) => s.sceneWidgets);
  const setSceneWidgets = useSceneStore((s) => s.setSceneWidgets);
  const selectedNode = useSelectionStore((s) => s.nodeName);
  const selectedEntityId = useSelectionStore((s) => s.entityId);
  const select = useSelectionStore((s) => s.select);
  const [pinnedDrawer, setPinnedDrawer] = useState(false);
  const [workbenchPanel, setWorkbenchPanel] = useState<"closed" | "bindings" | "template" | "program" | "datasources" | "alarms" | "spatial">("closed");
  /* 场景设置抽屉 / AI 搭建面板（2026-11-23） */
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [modelLibraryOpen, setModelLibraryOpen] = useState(false);
  /*
   * 顶栏要显示「还差几块」。放在渲染前算，而不是等打开面板 ——
   * 不打开就看不见的话，用户不会主动去点。
   */
  const pendingReport = pendingBindingsOfLayout(sceneWidgets);
  const [bindingSection, setBindingSection] = useState<BindingConfigSection>("cards");
  const [focusWidgetId, setFocusWidgetId] = useState<string | null>(null);
  const [activeWidgetId, setActiveWidgetId] = useState<string | null>(null);
  const previewing = useEditorStore((s) => s.preview);
  const setPreview = useEditorStore((s) => s.setPreview);
  const surface = sceneSurfaceChrome(previewing ? "preview" : "editor", role);

  /*
   * 作用域回显（2026-11-23 客户要求顶栏显示「组织 / 场站 / 分组」）。
   *
   * <p>数据只取 `document.platform` 里**真实存在**的字段：
   * siteName / topologyName / customerId。没有的显示「—」而不是编一个。
   *
   * <p>组织为什么显示 `customerId` 前 8 位而不是客户名：平台接口
   * 没有把客户名带进场景文档（只有 id）。为了不让用户看到一长串 UUID，
   * 截前 8 位 + 悬停给全量 —— 这比编一个「平台演示中心」安全，
   * 因为编的名字在换客户后就是错的。
   */
  /*
   * 组织（客户）名称（2026-11-24 客户报障）。
   *
   * <p>原显示是 `customerId` 前 8 位（`7ce48900…`）。当时的理由写在注释里：
   * 「平台接口没有把客户名带进场景文档（只有 id），为了不让用户看到一长串 UUID
   * 就截前 8 位」。
   *
   * <p>但客户说「组织不应该显示 Id 而是应该名称」—— 这是对的：
   * 顶栏那三格的用途就是让人确认「我在给谁做」，一个 hash 前缀做不到这件事。
   *
   * <p>名字从平台客户名单里解析（`listPlatformCustomers`，与客户选择页同一份数据）。
   * **解析不到时才退回短 id**：名单可能因权限/网络失败，那时显示 id 至少还能区分场站，
   * 显示「—」会让人以为场景没归属。
   */
  const customerName = useCustomerName(document?.platform?.customerId);

  const scopeLabels = useMemo(() => {
    /* document 在这个位置还没被收窄，用可选链取值 */
    const platform = document?.platform;
    const shortId = (id?: string) => (id ? `${id.slice(0, 8)}…` : "");
    const orgName = customerName.trim();
    const scopeBindings = platform?.scopeBindings ?? [];
    const scopeDisplay = scopeBindings
      .map((binding) => binding.path?.trim() || binding.name.trim())
      .filter(Boolean)
      .join("、");
    const scopeFull = scopeBindings
      .map((binding) => binding.path?.trim() || binding.name.trim())
      .filter(Boolean)
      .join("、");
    return {
      org: orgName || (platform?.customerId ? shortId(platform.customerId) : "—"),
      orgFull: orgName
        || (platform?.customerId ? `项目 id ${platform.customerId}` : "场景没有关联项目"),
      site: platform?.siteName || "—",
      siteFull: platform?.siteName || "场景没有关联项目空间",
      group: scopeDisplay || platform?.topologyName || platform?.packId || "—",
      groupFull: platform?.topologyName
        ? (scopeFull ? `${platform.topologyName} · 绑定层级：${scopeFull}` : platform.topologyName)
        : (scopeFull ? `绑定层级：${scopeFull}` : platform?.packId ? `模板包 ${platform.packId}` : "场景没有关联分组"),
      dimension: platform?.scopeDimension
        ?? (platform?.viewType === "item" || platform?.viewType === "area" || platform?.viewType === "usage" ? "logical" : "physical"),
    };
  }, [document?.platform, customerName]);

  /*
   * 草稿状态文案（2026-11-23）。
   *
   * <p>原来它是顶栏上的一个独立小标签（`LOCAL_DRAFT_NOTICE` / 已发布 / 草稿）。
   * 客户要求顶栏只留 11 个入口，标签被移出 —— 但**信息不能丢**：
   * 「这是本地草稿、还没进平台」和「已发布」是两种很不一样的状态，
   * 用户按「保存」时得知道自己存到哪。
   *
   * <p>所以改成「搭建编辑/保存」按钮的 tooltip，并在保存成功提示里带上。
   */
  const draftLabel = useMemo(() => {
    if (role === "customer") return "草稿";
    const localOnly =
      !persistence.available
      || persistence.bindingsSource === "local-draft"
      || shouldShowWidgetDraftMark({
        role,
        showDraftMark: chrome.showWidgetDraftMark,
        widgetsSource: persistence.widgetsSource,
        widgetCount: sceneWidgets?.widgets.length ?? 0,
      });
    if (localOnly) return LOCAL_DRAFT_NOTICE;
    return document?.platform?.publishState === "published" ? "已发布" : "草稿";
  }, [
    role,
    persistence.available,
    persistence.bindingsSource,
    persistence.widgetsSource,
    chrome.showWidgetDraftMark,
    sceneWidgets?.widgets.length,
    document?.platform?.publishState,
  ]);

  /*
   * 保存 / 搭建编辑 的切换（2026-11-23 客户要求）。
   *
   * <p>客户原话是「搭建编辑/保存（切换）」—— 一个按钮两种状态：
   * 有未保存改动时显示「保存」，点它保存；没有改动时显示「搭建编辑」，
   * 点它只提示「已经在编辑态」（画布本来就是可编辑的）。
   *
   * <p>为什么不真做成两个模式：画布一直是编辑态，
   * 强行加一个「只读模式」会和「运行查看」重复。
   */
  const saveOrBuild = useCallback(() => {
    if (!dirty) {
      message.info("当前已是编辑态，画布可以直接调整");
      return;
    }
    void persist("手动保存")
      .then(() => {
        /*
         * 提示必须说清**存到哪了**（2026-11-24 修）。
         *
         * <p>原来这里写死「已保存到本地」，而 `persist()` 在连上平台时
         * 是**真的会 PUT 到平台**（`saveSceneBindings` + `saveSceneWidgets`）。
         * 实测点了保存、提示「已保存到本地」，去查接口却发现数据已经写进去了 ——
         * 提示和事实相反。
         *
         * <p>后果不只是文案不雅：用户以为没入库，会反复点保存；
         * 或者反过来，退出去换台机器发现改动没了（其实是有），
         * 从此不再相信保存按钮。
         */
        message.success(describeSaveTarget(useSceneStore.getState().persistence));
      })
      .catch((error: unknown) => message.error(error instanceof Error ? error.message : "保存失败"));
  }, [dirty, persist]);

  /**
   * 发布为模板（2026-11-23 修正）。
   *
   * <p>★ 原来这里只调 `publish()` —— 那是把**场景**发布（`publishState=published`），
   * 一条模板档案都没建。按钮叫「发布为模板」，行为却是「发布场景」：
   * 用户点完去模板中心找，什么都没有，而且不报错。
   *
   * <p>现在做三件事，顺序不能换：
   * <ol>
   *   <li>先 persist（未保存的改动要进平台，否则模板里的模型是旧的）；</li>
   *   <li>建模板档案 + 上传模型（见 `publishSceneAsTemplate`）；</li>
   *   <li>再把场景本身发布 —— 「发布为模板」隐含「这套东西是定稿的」。</li>
   * </ol>
   *
   * <p>提示文案用返回的 `note`，它会明说「布局与绑定不会进模板」。
   * 不说的后果：用户以为模板存了大屏布局，新建场景发现是空骨架，回头报 bug。
   */
  /** 发布大屏：只保存并发布当前场景，不再顺带新建模板（可用整改）。 */
  const publishScreen = useCallback(() => {
    void (async () => {
      const hint = message.loading("正在发布大屏…", 0);
      try {
        await persist("发布前保存");
        await publish();
        hint();
        message.success("大屏已发布，运行态刷新后可见");
      } catch (error: unknown) {
        hint();
        message.error(error instanceof Error ? error.message : "发布失败");
      }
    })();
  }, [persist, publish]);

  /** 另存为模板：单独入口，只建模板档案并上传模型，不改变场景发布状态。 */
  const saveAsTemplate = useCallback(() => {
    void (async () => {
      const hint = message.loading("正在另存为模板：保存场景 → 建模板 → 上传模型…", 0);
      try {
        await persist("另存模板前保存");
        const doc = useSceneStore.getState().document;
        if (!doc) throw new Error("场景不存在");
        const result = await publishSceneAsTemplate(doc);
        hint();
        if (result.modelUploaded) message.success(result.note, 8);
        else message.warning(result.note, 8);
      } catch (error: unknown) {
        hint();
        message.error(error instanceof Error ? error.message : "另存模板失败");
      }
    })();
  }, [persist]);

  /*
   * 当前场景的在线编程边界（2026-11-24）。
   *
   * <p>取自布局上记录的 `templateId` → 内置模板的 `aiExtension`。
   * 不写死 `DEFAULT_AI_EXTENSION`：模板自己声明「这张大屏允许改什么」，
   * 一张客户成品屏可能只允许改绑定、不允许增删卡片。
   *
   * <p>取不到模板（布局没有 templateId / 模板已下线）时返回 null，
   * 由面板回落到代码默认值 —— 不能因为查不到模板就让 AI 完全不能动。
   */
  const aiExtensionForScene = useMemo(() => {
    const templateId = sceneWidgets?.templateId;
    if (!templateId) return null;
    return getBuiltinScreenTemplate(templateId)?.aiExtension ?? null;
  }, [sceneWidgets?.templateId]);

  /*
   * 模板里的约定文件（2026-11-24）。
   *
   * <p>客户要求：「我可以在文件资源管理器中编辑我的需求，然后让 AI 读取
   * 帮我开发 AI 构建大屏」。
   *
   * <p>`enabled: aiOpen` —— 面板没打开就不该读盘并发请求。
   * 读不到时返回空数组，AI 构建照常可用（少一份需求文档是降级，不是故障）。
   */
  const templateDocsState = useTemplateDocs({
    platform: document?.platform,
    sceneName: document?.scene.name,
    enabled: aiOpen,
  });

  const devices = useDeviceStore((s) => s.devices);
  const refreshDevices = useDeviceStore((s) => s.refresh);
  const ready = useAppStore((s) => s.ready);
  const latest = useTelemetryStore((s) => s.latest);
  const [pureScene, setPureScene] = useState(false);

  const [modelUrl, setModelUrl] = useState<string>();
  const [loadState, setLoadState] = useState("未加载模型");

  const showcaseSpec = useMemo(
    () =>
      resolveDeclarativeShowcaseScene({
        topologyId: document?.platform?.topologyId,
        sceneName: document?.platform?.topologyName || document?.scene.name,
        siteName: document?.platform?.siteName,
        packId: document?.platform?.packId ?? document?.settings?.packId,
        glbObjectKey: document?.platform?.glb?.objectKey,
        glbFileName: document?.platform?.glb?.fileName,
        glbUrl: document?.platform?.glb?.url,
        fallbackModelUrl: modelUrl,
      }),
    [
      document?.platform?.topologyId,
      document?.platform?.topologyName,
      document?.scene.name,
      document?.platform?.siteName,
      document?.platform?.packId,
      document?.settings?.packId,
      document?.platform?.glb?.objectKey,
      document?.platform?.glb?.fileName,
      document?.platform?.glb?.url,
      modelUrl,
    ],
  );
  const isBuiltinShowcase = isShowcaseBuiltinScene(showcaseSpec);
  /** 忽略平台模型引用后的原版场景，用于“恢复默认模型”。 */
  const defaultShowcaseSpec = useMemo(
    () =>
      resolveDeclarativeShowcaseScene({
        topologyId: document?.platform?.topologyId,
        sceneName: document?.platform?.topologyName || document?.scene.name,
        siteName: document?.platform?.siteName,
        packId: document?.platform?.packId ?? document?.settings?.packId,
      }),
    [document?.platform?.topologyId, document?.platform?.topologyName, document?.scene.name, document?.platform?.siteName, document?.platform?.packId, document?.settings?.packId],
  );
  const defaultModelUrl = isShowcaseBuiltinScene(defaultShowcaseSpec) && defaultShowcaseSpec.modelUrl.startsWith("/models/")
    ? defaultShowcaseSpec.modelUrl
    : "";
  const platformObjectKey = document?.platform?.glb?.objectKey?.trim() || "";
  const hasExternalPlatformModel = Boolean(platformObjectKey) && !platformObjectKey.startsWith("builtin-model:");

  useEffect(() => {
    if (ready) void refreshDevices();
  }, [ready, refreshDevices]);

  useEffect(() => () => setPreview(false), [setPreview]);

  useEffect(() => {
    const id = document?.rootAssetId;
    if (isBuiltinShowcase && !hasExternalPlatformModel && (!id || id.startsWith("showcase:"))) {
      setModelUrl(showcaseSpec.modelUrl);
      setHmi(buildSyntheticHmiFromShowcaseSpec(showcaseSpec));
      return;
    }
    if (!id) {
      setModelUrl(document?.platform?.glb?.url || showcaseSpec.modelUrl || undefined);
      if (isBuiltinShowcase) setHmi(buildSyntheticHmiFromShowcaseSpec(showcaseSpec));
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const { getAsset } = await import("../../services/asset/assetService");
        const asset = await getAsset(id);
        if (!asset || cancelled) {
          if (isBuiltinShowcase && !cancelled) {
            setModelUrl(showcaseSpec.modelUrl);
            setHmi(buildSyntheticHmiFromShowcaseSpec(showcaseSpec));
          }
          return;
        }
        const url = await resolveAssetUrl(asset);
        if (!cancelled) setModelUrl(isBuiltinShowcase && !hasExternalPlatformModel ? showcaseSpec.modelUrl : url);
        if (asset.type === "gsplat" || isGsplatPathOrName(url)) {
          if (!cancelled) setHmi(emptyGsplatHmiScene(asset.name));
        } else if (isBuiltinShowcase) {
          if (!cancelled) setHmi(buildSyntheticHmiFromShowcaseSpec(showcaseSpec));
        } else {
          const buffer = await readAssetBuffer(id);
          const parsed = parseHmiGlb(buffer);
          if (!cancelled) setHmi(parsed);
        }
      } catch (error) {
        if (isBuiltinShowcase && !hasExternalPlatformModel && !cancelled) {
          setModelUrl(showcaseSpec.modelUrl);
          setHmi(buildSyntheticHmiFromShowcaseSpec(showcaseSpec));
          return;
        }
        if (!cancelled) message.error(error instanceof Error ? error.message : "模型读取失败");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [document?.rootAssetId, document?.platform?.glb?.url, hasExternalPlatformModel, isBuiltinShowcase, showcaseSpec, setHmi]);


  const applyParsedScene = useCallback(
    async (
      parsed: ParsedHmiScene,
      assetId: string,
      sceneName?: string,
      visualType: SceneVisualType = "3d",
      platformModel?: SceneAssetRef | null,
    ) => {
      if (!document) return;
      const entities: SceneEntity[] = uniqueEntitiesFromParsed(parsed).map((item) => ({
        id: item.node,
        name: item.name,
        nodeName: item.node,
        assetId,
        transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
        visible: true,
      }));
      const hadModel = Boolean(document.rootAssetId);
      const reconciled = hadModel
        ? reconcileBindingsOnModelReplace({
            previousEntities: document.entities,
            previousBindings: document.bindings,
            nextEntities: entities,
          })
        : { bindings: document.bindings, kept: document.bindings.length, dropped: [] };
      // 模型替换后只保留仍存在的节点位置映射，避免旧模型的幽灵映射继续出现在
      // 空间映射面板和位置数据源下拉中。
      const nextEntityIds = new Set(entities.map((entity) => entity.id));
      const spatialMappings = (document.spatialMappings ?? []).filter((mapping) => nextEntityIds.has(mapping.sceneEntityId));
      const next = attachHmiSnapshot(
        {
          ...document,
          rootAssetId: assetId,
          // 换模型不改场景名：否则 GLB 内部名称会随保存覆盖平台上的大屏名称。
          scene: {
            ...document.scene,
            name: document.scene.name || sceneName || parsed.name || "",
          },
          visual: {
            type: visualType,
            assetId,
            assetName: sceneName || parsed.name || document.scene.name,
          },
          entities,
          bindings: reconciled.bindings,
          spatialMappings: spatialMappings.length ? spatialMappings : undefined,
          // 换模型后平台引用必须跟着换：已上传就指向新 objectKey，
          // 没传上就清掉旧引用，让发布时重新上传（可用整改 A3）。
          platform: document.platform
            ? { ...document.platform, glb: platformModel ?? undefined }
            : document.platform,
        },
        parsed,
      );
      setDocument(next, "导入模型");
      setHmi(parsed);
      if (hadModel && (reconciled.dropped.length || reconciled.kept)) {
        if (reconciled.dropped.length) {
          message.warning(
            `已更换模型。按对象名保留了 ${reconciled.kept} 条三维绑定，有 ${reconciled.dropped.length} 条对不上已解绑。${describeDroppedBindings(reconciled.dropped)}`,
          );
        } else {
          message.success(`已更换模型。按对象名保留了 ${reconciled.kept} 条三维绑定。`);
        }
      }
    },
    [document, setDocument, setHmi],
  );

  const addPresetEntry = useCallback((entry: PresetWidgetLibraryEntry, position?: { x?: number; y?: number }) => {
    const base = sceneWidgets ?? EMPTY_WIDGET_LAYOUT;
    const placed = buildPresetWidget(entry, base, presetBuildContext(document?.platform, devices), position);
    setSceneWidgets(withWidgetLayout(base, [...base.widgets, placed], base.glassOpacity ?? 0.28));
    setActiveWidgetId(placed.id);
    setFocusWidgetId(placed.id);
  }, [devices, document?.platform, sceneWidgets, setSceneWidgets]);

  const duplicateActiveWidget = useCallback(() => {
    if (!sceneWidgets || !activeWidgetId) return;
    const widget = sceneWidgets.widgets.find((item) => item.id === activeWidgetId);
    if (!widget) return;
    const copy = structuredClone(widget);
    copy.id = nextWidgetId(sceneWidgets.widgets);
    copy.x = Math.max(0, Math.min(98 - copy.w, copy.x + 3));
    copy.y = Math.max(0, Math.min(97 - copy.h, copy.y + 3));
    setSceneWidgets(withWidgetLayout(sceneWidgets, [...sceneWidgets.widgets, copy], sceneWidgets.glassOpacity));
    setActiveWidgetId(copy.id);
    setFocusWidgetId(copy.id);
  }, [activeWidgetId, sceneWidgets, setSceneWidgets]);

  const deleteActiveWidget = useCallback(() => {
    if (!sceneWidgets || !activeWidgetId) return;
    const nextWidgets = sceneWidgets.widgets.filter((item) => item.id !== activeWidgetId);
    if (nextWidgets.length === sceneWidgets.widgets.length) return;
    setSceneWidgets(withWidgetLayout(sceneWidgets, nextWidgets, sceneWidgets.glassOpacity));
    setActiveWidgetId(null);
    setFocusWidgetId(null);
  }, [activeWidgetId, sceneWidgets, setSceneWidgets]);

  const addKitWidget = useCallback((kitId: string, widgetId: string, position?: { x: number; y: number }) => {
    const kit = getSceneKit(kitId);
    const slot = kit?.widgets.find((item) => item.id === widgetId && item.type !== "title");
    if (!kit || !slot) return;
    const current = sceneWidgets ?? EMPTY_WIDGET_LAYOUT;
    const kitLayout = applySceneKit(current, kit, {
      siteId: document?.platform?.siteId,
      siteName: document?.platform?.siteName,
      topologyId: document?.platform?.topologyId,
      topologyName: document?.platform?.topologyName,
    });
    const slotIndex = kit.widgets.findIndex((item) => item.id === slot.id);
    const baseWidget = kitLayout.widgets[slotIndex];
    const entry = slot.presetId
      ? PRESET_SCENE_WIDGET_LIBRARY.find((item) => item.id === slot.presetId && item.widgetType === slot.type)
      : undefined;
    const existingCount = current.widgets.filter((widget) => widget.variant === slot.variant).length;
    const defaultX = Math.max(2, Math.min(98 - slot.w, slot.x + Math.min(existingCount * 2, 8)));
    const defaultY = Math.max(2, Math.min(97 - slot.h, slot.y + Math.min(existingCount * 2, 8)));
    const x = position?.x ?? defaultX;
    const y = position?.y ?? defaultY;
    const built = entry && baseWidget
      ? buildPresetWidget(entry, current, presetBuildContext(document?.platform, devices), { x, y })
      : baseWidget;
    if (!built) return;
    const placed = {
      ...built,
      id: `${kit.id}:${slot.id}:${nextWidgetId(current.widgets)}`,
      x,
      y,
      w: slot.w,
      h: slot.h,
      ...(slot.variant ? { variant: slot.variant } : {}),
      ...(slot.slots ? { slots: slot.slots.map((item) => ({ ...item })) } : {}),
      title: slot.title || built.title,
      subtitle: slot.subtitle || built.subtitle,
    };
    const next = withWidgetLayout(current, [...current.widgets, placed], current.glassOpacity ?? 0.28);
    setSceneWidgets({ ...next, kitId: kit.id, kitVersion: kit.version });
    setActiveWidgetId(placed.id);
    setFocusWidgetId(placed.id);
    message.success(`已将「${slot.title || slot.id}」添加到大屏`);
  }, [devices, document?.platform, sceneWidgets, setSceneWidgets]);

  const handleWidgetDrop = useCallback((event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    const kitPayload = event.dataTransfer.getData("application/x-ngx-scene-kit-widget");
    if (kitPayload) {
      try {
        const payload = JSON.parse(kitPayload) as { kitId?: string; widgetId?: string };
        const kit = getSceneKit(payload.kitId);
        const slot = kit?.widgets.find((item) => item.id === payload.widgetId && item.type !== "title");
        if (kit && slot) {
          const rect = event.currentTarget.getBoundingClientRect();
          const w = slot.w;
          const h = slot.h;
          const x = Math.max(0, Math.min(100 - w, ((event.clientX - rect.left) / rect.width) * 100 - w / 2));
          const y = Math.max(0, Math.min(100 - h, ((event.clientY - rect.top) / rect.height) * 100 - h / 2));
          addKitWidget(kit.id, slot.id, { x, y });
        }
      } catch {
        // Ignore malformed custom payloads and let the legacy preset path below handle the drop.
      }
      return;
    }
    const entryId = event.dataTransfer.getData("application/x-ngx-widget");
    if (!entryId) return;
    const entry = PRESET_SCENE_WIDGET_LIBRARY.find((item) => item.id === entryId);
    if (!entry) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const w = entry.defaultSize.w;
    const h = entry.defaultSize.h;
    const x = Math.max(2, Math.min(98 - w, ((event.clientX - rect.left) / rect.width) * 100 - w / 2));
    const y = Math.max(2, Math.min(97 - h, ((event.clientY - rect.top) / rect.height) * 100 - h / 2));
    addPresetEntry(entry, { x, y });
    message.success(`已将「${entry.title}」拖入大屏`);
  }, [addKitWidget, addPresetEntry]);

  const selectModelAsset = useCallback(async (asset: Awaited<ReturnType<typeof getAsset>>) => {
    if (!asset) return;
    try {
      setLoadState("正在切换模型…");
      const url = await resolveAssetUrl(asset);
      const gsplat = asset.type === "gsplat" || isGsplatPathOrName(url);
      const parsed = gsplat
        ? emptyGsplatHmiScene(asset.name)
        : parseHmiGlb(await readAssetBuffer(asset.id));
      const platformModel = gsplat ? null : await ensurePlatformModel(asset, document?.platform, (text) => message.warning(text, 6));
      await applyParsedScene(parsed, asset.id, asset.name, gsplat ? "gsplat" : "3d", platformModel);
      try {
        await persist("从模型库切换模型");
      } catch (error) {
        message.warning(error instanceof Error ? `模型已切换，但保存失败：${error.message}` : "模型已切换，但保存失败");
      }
      setLoadState("模型已切换");
      message.success(`已将模型「${asset.name}」用于当前场景`);
    } catch (error) {
      setLoadState("模型切换失败");
      message.error(error instanceof Error ? error.message : "模型切换失败");
    }
  }, [applyParsedScene, persist, document?.platform]);

  const restoreDefaultModel = useCallback(async () => {
    if (!document || !defaultModelUrl) return;
    try {
      setLoadState("正在恢复默认模型…");
      const rootAssetId = `showcase:${defaultShowcaseSpec.id}`;
      const entities = buildEntitiesFromShowcaseSpec(defaultShowcaseSpec, rootAssetId);
      const reconciled = reconcileBindingsOnModelReplace({
        previousEntities: document.entities,
        previousBindings: document.bindings,
        nextEntities: entities,
      });
      const fileName = defaultModelUrl.split("/").pop() || "model.glb";
      const parsed = buildSyntheticHmiFromShowcaseSpec(defaultShowcaseSpec);
      const next = attachHmiSnapshot(
        {
          ...document,
          rootAssetId,
          visual: { type: "3d", assetId: rootAssetId, assetName: fileName },
          entities,
          bindings: reconciled.bindings,
          platform: document.platform
            ? {
                ...document.platform,
                glb: { objectKey: `builtin-model:${defaultModelUrl}`, fileName, url: defaultModelUrl },
              }
            : document.platform,
        },
        parsed,
      );
      setDocument(next, "恢复默认模型");
      setHmi(parsed);
      setModelUrl(defaultModelUrl);
      await persist("恢复默认模型");
      setLoadState("已恢复默认模型");
      message.success("已恢复为原版模型并保存");
    } catch (error) {
      setLoadState("恢复失败");
      message.error(error instanceof Error ? `恢复默认模型失败：${error.message}` : "恢复默认模型失败");
    }
  }, [document, defaultModelUrl, defaultShowcaseSpec, setDocument, persist]);

  const importGlb = async (file: File) => {
    try {
      const gsplat = isGsplatPathOrName(file.name);
      setLoadState(gsplat ? "正在导入三维高斯泼溅模型…" : "正在解析 GLB…");
      const parsed = gsplat
        ? emptyGsplatHmiScene(file.name.replace(/\.[^.]+$/, ""))
        : await parseHmiGlb(await file.arrayBuffer());
      const asset = await importAssetFile(file, { hmiName: parsed.name, bindables: parsed.bindables.length });
      const platformModel = gsplat ? null : await ensurePlatformModel(asset, document?.platform, (text) => message.warning(text, 6));
      await applyParsedScene(parsed, asset.id, parsed.name, gsplat ? "gsplat" : "3d", platformModel);
      let saved = false;
      try {
        await persist("导入后自动保存");
        saved = true;
      } catch (error) {
        message.warning(error instanceof Error ? `模型已导入，但自动保存失败：${error.message}` : "模型已导入，但自动保存失败，请再点一次保存");
      }
      const objectCount = uniqueEntitiesFromParsed(parsed).length;
      message.success(
        gsplat
          ? `高斯泼溅实景模型已导入${saved ? "，并已自动保存" : ""}`
          : parsed.source === "hmi-extras"
            ? `已从模型读取 ${objectCount} 个对象${saved ? "，并已自动保存" : ""}`
            : `模型没有可用的画面文档${saved ? "，并已自动保存" : ""}`,
      );
      setLoadState(saved ? "模型已导入并保存" : "模型已导入");
    } catch (error) {
      setLoadState("加载失败");
      message.error(error instanceof Error ? error.message : "导入失败");
    }
    return false;
  };

  const importSample = async () => {
    try {
      setLoadState("正在加载示例模型…");
      const asset = await importPublicModel("/models/tianjiao.glb", "天骄科技园");
      const buffer = await readAssetBuffer(asset.id);
      const parsed = parseHmiGlb(buffer);
      await applyParsedScene(parsed, asset.id, parsed.name || "天骄科技园", "3d");
      let saved = false;
      try {
        await persist("导入后自动保存");
        saved = true;
      } catch (error) {
        message.warning(error instanceof Error ? `示例模型已导入，但自动保存失败：${error.message}` : "示例模型已导入，但自动保存失败，请再点一次保存");
      }
      message.success(`示例模型已导入，解析到 ${uniqueEntitiesFromParsed(parsed).length} 个对象${saved ? "，并已自动保存" : ""}`);
      setLoadState(saved ? "示例模型已导入并保存" : "示例模型已导入");
    } catch (error) {
      setLoadState("示例模型不可用");
      message.error(error instanceof Error ? error.message : "示例模型加载失败，请直接导入本地 GLB");
    }
  };


  const resolveNode = (raw: string | null) => resolveSelectableNode(hmi, document, raw);

  const onSelect = (nodeName: string | null) => {
    const node = resolveNode(nodeName);
    if (!node) {
      select(null, null);
      setPinnedDrawer(false);
      return;
    }
    const entity = resolveSceneEntity(document, node);
    select(entity?.id ?? node, entity?.nodeName ?? node);
    /*
     * 点选三维对象只负责铭牌和底部启停，**不碰核对抽屉**（2026-11-23 客户要求）。
     *
     * <p>原来这里会「若核对抽屉开着就切到设备页」。虽然不会主动打开，
     * 但用户正在看设备绑定清单时点一下 3D，清单会自己跳走 ——
     * 同样是「点击部件改变了核对面板的状态」。现在完全不联动。
     */
  };

  const selectedEntity = useMemo(() => {
    if (!document) return undefined;
    return resolveSceneEntity(document, selectedNode) ?? document.entities.find((e) => e.id === useSelectionStore.getState().entityId);
  }, [document, selectedNode]);


  /*
   * 订阅范围与大屏共用同一实现（2026-11-23）。
   *
   * <p>原来这里只取 `document.bindings` 的 deviceId，漏了两路：
   *   · 槽位直绑的设备（网关不是 GLB 对象，只在槽里引用）
   *   · scope 解析出的设备
   *
   * <p>后果是编辑器里「进水 / 出水」永远 `—`、「系统启停」永远
   * 「状态未知」，而运行态都有值 —— 设计时看到的不是成品。
   * 这正是「所见即所得」做不到的原因，不是显示层的问题。
   */
  const {
    deviceIds,
    setScopeDevices,
  } = useSceneFeedDeviceIds(document?.bindings, sceneWidgets);

  /*
   * 设计期同样只订阅实时数据（2026-11-23）。
   *
   * <p>去掉演示开关后，这里**必须**和运行时一致：编辑器里看得到的数据
   * 就是交付后大屏上会看到的数据。留着 demo 分支会让「设计时满格、
   * 打开后空白」，正是客户反复说的「所见即所得没做到」。
   */
  useTelemetryFeed(deviceIds);

  /*
   * 设计态也要应用风格套装规则（2026-11-23）。
   *
   * <p>只在运行时生效会让「设计时看不到阀门变色、管道变暗」——
   * 而所见即所得是硬要求：设计师在这里调布局，必须看到交付后的样子。
   * 与 RuntimeShell 调用同一个 hook，改一处两边都变。
   */
  useStylePackRenderRules(
    document?.platform?.stylePack ?? document?.settings?.stylePack,
    /*
     * 编辑器没有 `topologyId` 变量（它从 store 拿 document）。
     * 用 `platform.topologyId` —— 场景文档里存了这个引用。
     */
    document?.platform?.topologyId,
  );

  const drawerOpen = isControlDrawerOpen(selectedNode, pinnedDrawer);
  if (!document) return null;

  const objectCount = hmi ? uniqueEntitiesFromParsed(hmi).length : 0;
  const boundCount = document.bindings.filter((b) => b.deviceId).length;
  const activeWidget = sceneWidgets?.widgets.find((widget) => widget.id === activeWidgetId);
  const updateActiveWidget = (patch: Partial<NonNullable<typeof activeWidget>>) => {
    if (!sceneWidgets || !activeWidgetId) return;
    setSceneWidgets(withWidgetLayout(
      sceneWidgets,
      sceneWidgets.widgets.map((widget) => widget.id === activeWidgetId ? { ...widget, ...patch, style: patch.style ? { ...widget.style, ...patch.style } : widget.style } : widget),
      sceneWidgets.glassOpacity,
    ));
  };
  const applyRecommendedWidgetData = useCallback(() => {
    if (!sceneWidgets || !activeWidgetId || !document) return;
    const widget = sceneWidgets.widgets.find((item) => item.id === activeWidgetId);
    if (!widget) return;
    const entry = recommendedPresetForWidget(widget);
    if (!entry) {
      message.info("这类卡片暂时没有推荐配置");
      return;
    }
    const recommended = buildPresetWidget(entry, sceneWidgets, presetBuildContext(document.platform, devices));
    updateActiveWidget({
      slots: recommended.slots,
      scope: recommended.scope,
      dataSource: recommended.dataSource,
      filterText: recommended.filterText,
    });
    message.success("已填入推荐指标，可以直接预览");
  }, [activeWidgetId, devices, document, sceneWidgets, updateActiveWidget]);
  const guardStatus = getGuardStatus();
  /* 与运行时同一口径：正常不挂标签，只提示「未连接平台」。 */
  const dataLabel = guardStatus.connected && getProviderKind() === "guard" ? "" : "未连接平台";
  const resolvedVisual = resolveSceneVisual(document, {
    modelUrl,
    modelName: document.platform?.glb?.fileName,
  });
  const isTianjiaoScene = resolvedVisual.type === "3d" && showcaseSpec.kind === "tianjiao-chiller";
  // 从“绑定总览”跳过来时（?panel=bindings|spatial）直接打开对应面板。
  const requestedPanel = new URLSearchParams(location.search).get("panel");
  useEffect(() => {
    if (!ready || !document) return;
    if (requestedPanel === "bindings") {
      setBindingSection(pendingBindingsOfLayout(sceneWidgets).items.length ? "pending" : "cards");
      setWorkbenchPanel("bindings");
    } else if (requestedPanel === "spatial") {
      setWorkbenchPanel("spatial");
    }
    // 只在进入时打开一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, Boolean(document), requestedPanel]);

  const toggleWorkbenchPanel = (panel: "bindings" | "template" | "program" | "datasources" | "alarms" | "spatial") => {
    setSettingsOpen(false);
    setWorkbenchPanel((value) => (value === panel ? "closed" : panel));
  };
  const visualMode = resolvedVisual.type === "gsplat"
    ? "高斯泼溅"
    : resolvedVisual.type === "2d"
      ? "2D"
      : resolvedVisual.type === "3d"
        ? "3D"
        : "未选择画面";
  const previewSceneMeta = useMemo<CockpitSceneMeta>(() => ({
    sceneId: document.platform?.topologyId || "",
    title: document.scene.name,
    platformTitle: "智慧冷热源数字孪生总控平台",
    siteId: document.platform?.siteId,
    scopeType: "site",
    scopeLabel: document.platform?.siteName || document.scene.name,
    customerId: document.platform?.customerId || sessionCustomerId || undefined,
    hasBackNav: true,
    weatherText: document.platform?.siteName?.includes("天骄科技园")
      ? "晴 · 15.2°C"
      : document.platform?.siteName
        ? `${document.platform.siteName} · 实时在线`
        : "实时遥测在线",
    wsOnline: true,
  }), [document.platform?.topologyId, document.scene.name, document.platform?.siteId, document.platform?.siteName, document.platform?.customerId, sessionCustomerId]);
  const handlePreviewSceneCommand = useCallback((cmd: string) => {
    if (cmd === "back-nav") {
      setPreview(false);
      return;
    }
    if (cmd === "toggle-pure-scene") {
      setPureScene((value) => !value);
    }
  }, [setPreview]);

  return (
    <HudSkinProvider enabled={previewing}>
    <div className={`${styles.shell} ${previewing ? styles.shellPreview : ""}`} data-ngx-hud={previewing ? "on" : undefined} data-testid={previewing ? "runtime-preview-shell" : "editor-shell"}>
      {previewing ? (
        <CockpitBigScreenHud
          sceneTitle={document.scene.name}
          customerId={document.platform?.customerId || sessionCustomerId}
          role={role}
          authority={authority}
          username={username}
          sceneMeta={previewSceneMeta}
          onSceneCommand={handlePreviewSceneCommand}
          onNavigate={(path) => nav(path)}
          showSceneDesigner={projectDesignMode || role === "tenant"}
          onEnterSceneDesigner={() => setPreview(false)}
          onLogout={() => void logout().then(() => nav(routes.root))}
        />
      ) : (
      <>
      {/*
       * 顶栏只保留编辑流程中的高频动作：发布、场景设置、保存草稿和预览。
       * 模型、空间映射、设备绑定等低频配置统一收进「场景设置」，避免设计画布上
       * 出现多套重复入口。项目设计模式继续受权限边界约束，只保留保存和预览模式切换。
       */}
      <SceneEditorMenuBar
        sceneName={document.scene.name}
        scope={scopeLabels}
        visualMode={visualMode}
        settingsOpen={settingsOpen}
        dirty={dirty}
        draftLabel={draftLabel}
        username={username}
        onBack={() => {
          if (projectDesignMode) {
            const params = new URLSearchParams(location.search);
            params.delete("mode");
            const query = params.toString();
            nav(`${location.pathname}${query ? `?${query}` : ""}`);
            return;
          }
          nav(customerScopePath(document.platform?.customerId));
        }}
        onRename={(name) => setDocument({ ...document, scene: { ...document.scene, name } }, "重命名")}
        onPublishAsTemplate={publishScreen}
        onToggleSettings={() => setSettingsOpen((value) => !value)}
        onSaveOrBuild={saveOrBuild}
        onPreview={() => {
          setWorkbenchPanel("closed");
          setPreview(true);
        }}
        projectDesignMode={projectDesignMode}
        onBrowse={() => {
          const params = new URLSearchParams(location.search);
          params.delete("mode");
          const query = params.toString();
          nav(`${location.pathname}${query ? `?${query}` : ""}`);
        }}
      />
      <SceneSettingsDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        compact={isTianjiaoScene}
        history={
          <>
            <Button disabled={!past.length} onClick={undo}>撤销</Button>
            <Button disabled={!future.length} onClick={redo}>重做</Button>
          </>
        }
        object={
          <>
            <FindObjectPopover hmi={hmi} devices={devices} onPick={onSelect} />
          </>
        }
        wiring={
          <>
            <Upload accept=".json,application/json" showUploadList={false} beforeUpload={(file) => {
            void (async () => {
            let raw: unknown;
            try {
            raw = JSON.parse(await file.text());
            } catch {
            message.error("对接文件不是合法 JSON");
            return;
            }
            const wiring = parseScreenWiring(raw);
            if (!wiring) {
            message.error("对不上画面对接文件约定。请按接口说明生成 kind 为 screen-wiring 的文件。");
            return;
            }
            const result = applyScreenWiring({
            wiring,
            layout: sceneWidgets,
            bindings: document.bindings,
            entities: document.entities,
            devices,
            sceneName: document.scene.name,
            });
            setSceneWidgets(result.layout);
            setDocument({ ...document, bindings: result.bindings }, "应用对接结果");
            setBindingSection("cards");
            setWorkbenchPanel("bindings");
            const text = summarizeWiringReport(result.report);
            if (result.report.rejectedInterfaces || result.report.rejectedObjects) message.warning(text);
            else message.success(text);
            })();
            return false;
            }}>
            <Button data-testid="apply-screen-wiring-toolbar">应用对接结果</Button>
            </Upload>
          </>
        }
        appearance={
          <>
            <ThemeToggle />
          </>
        }
        templates={
          <>
            {!sceneWidgets?.templateId ? (
              <Button
                data-testid="choose-screen-template"
                onClick={() => {
                  const builtin = getBuiltinScreenTemplate(OVERVIEW_SITUATION_TEMPLATE_ID);
                  if (!builtin) return;
                  const sceneName = document?.scene.name ?? "未命名场景";
                  if (
                    layoutHasWidgets(sceneWidgets)
                    && typeof window !== "undefined"
                    && !window.confirm(OVERVIEW_SITUATION_REPLACE_CONFIRM)
                  ) {
                    return;
                  }
                  const next = layoutHasWidgets(sceneWidgets)
                    ? adoptScreenTemplate(sceneWidgets!, builtin, sceneName)
                    : applyScreenTemplate(sceneWidgets, builtin, sceneName);
                  setSceneWidgets(next);
                  message.success("已选用综合态势模板");
                }}
              >
                选择画面模板
              </Button>
            ) : null}
          </>
        }
        templateFiles={
          <TemplateFilePanel platform={document?.platform} sceneName={document?.scene.name} />
        }
        assets={
          <>
            <div
              data-testid="current-scene-model"
              style={{
                width: "100%",
                padding: "8px 10px",
                border: "1px solid var(--ngx-color-border)",
                borderRadius: 6,
                color: "var(--ngx-color-muted)",
                fontSize: 12,
              }}
            >
              当前中央模型：<strong style={{ color: "var(--ngx-color-text)" }}>
                {document.visual?.assetName
                  || document.platform?.glb?.fileName
                  || document.platform?.glb?.objectKey?.split("/").pop()
                  || modelUrl?.split("/").pop()
                  || (document.rootAssetId ? "本地模型" : "未选择")}
              </strong>
            </div>
            <Button onClick={() => setModelLibraryOpen(true)}>从模型库选择中央画面</Button>
            <Upload accept=".glb,.gltf,.splat,.ply,.sog,.ksplat" showUploadList={false} beforeUpload={(f) => importGlb(f)}>
              <Button>{isTianjiaoScene ? "上传并替换中央模型" : "导入并替换模型"}</Button>
            </Upload>
            {hasExternalPlatformModel && defaultModelUrl ? (
              <Button data-testid="restore-default-model" onClick={() => void restoreDefaultModel()}>恢复默认模型</Button>
            ) : null}
            {!isTianjiaoScene ? <Button onClick={() => void importSample()}>导入示例</Button> : null}
            {role === "tenant" ? (
              <Button data-testid="save-as-template" onClick={saveAsTemplate}>另存为模板</Button>
            ) : null}
          </>
        }
        panels={
          <>
            <Button
            data-testid="open-binding-config"
            type={workbenchPanel === "bindings" ? "primary" : "default"}
            danger={pendingReport.items.length > 0}
            onClick={() => {
            /*
            * 有待配置项时直接落到「待配置」页：那是用户此刻最该做的事。
            * 全部配好时才进「画面卡片」复核 —— 默认落在错的地方等于多一次点击。
            */
            if (pendingReport.items.length > 0) setBindingSection("pending");
            toggleWorkbenchPanel("bindings");
            }}
            >
            核对绑定
            {pendingReport.items.length > 0 ? ` · 待配 ${pendingReport.items.length}` : ""}
            </Button>
            <Button
            data-testid="open-spatial-mapping"
            type={workbenchPanel === "spatial" ? "primary" : "default"}
            onClick={() => toggleWorkbenchPanel("spatial")}
            >
            空间映射
            </Button>
            {!isTianjiaoScene ? (
              <Button
              data-testid="open-template-config"
              type={workbenchPanel === "template" ? "primary" : "default"}
              onClick={() => toggleWorkbenchPanel("template")}
              >
              模板配置
              </Button>
            ) : null}
            <Button
            data-testid="open-datasource-panel"
            type={workbenchPanel === "datasources" ? "primary" : "default"}
            onClick={() => toggleWorkbenchPanel("datasources")}
            >
            数据源
            </Button>
            {!isTianjiaoScene ? (
              <>
                <Button
                data-testid="open-alarm-panel"
                type={workbenchPanel === "alarms" ? "primary" : "default"}
                onClick={() => toggleWorkbenchPanel("alarms")}
                >
                告警
                </Button>
                <Button
                data-testid="open-program-panel"
                type={workbenchPanel === "program" ? "primary" : "default"}
                onClick={() => toggleWorkbenchPanel("program")}
                >
                在线编程
                </Button>
              </>
            ) : null}
          </>
        }
      />
      <AiBuildPanel
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        sceneId={document?.scene.id}
        /*
         * 交给 AI 的场景上下文（2026-11-24 抽出 `ai-context.ts`）。
         *
         * <p>原来这里只有 `id / type / title` 三项。实测后果是 AI
         * **一次也没绑上过数据** —— 它给出了准确的理由「上下文未提供遥测键」。
         * 缺的是两样东西，都属于「不说清就只能猜」：
         * <ul>
         *   <li>每张卡的**槽位键**（`bind-telemetry` 的 `slotKey`）——
         *       猜错就是 `slot-not-found`，整个提案被拒；</li>
         *   <li>场景里**真实存在的遥测键**（从已有绑定推导）——
         *       编出来的键在大屏上永远是空值，而且不报错。</li>
         * </ul>
         *
         * <p>都从场景文档直接读，不发请求，所以打开面板不会多打接口。
         */
        context={{
          ...buildAiSceneContext({ document, layout: sceneWidgets }),
          templateDocs: templateDocsState.docs,
        }}
        /*
         * 让界面能显示「AI 正在参考哪个模板的哪些文件」。
         * 不显示的话，用户改完 requirements.md 却没生效时无从判断
         * 是「AI 没读到」还是「AI 读了没照做」。
         */
        templateDocsMeta={{
          templateName: templateDocsState.template?.name ?? null,
          files: templateDocsState.docs.map((doc) => doc.name),
          error: templateDocsState.error,
          loading: templateDocsState.loading,
          requirements: templateDocsState.requirements ?? null,
          onReload: templateDocsState.reload,
        }}
        /*
         * AI 改动的落点（2026-11-24）。
         *
         * <p>三个 prop 合起来才让「AI 说改好了」变成「布局真的变了」：
         * layout 给它现状、aiExtension 给它边界、onApplyLayout 给它出口。
         * 少任何一个，面板就只会聊天。
         */
        layout={sceneWidgets}
        aiExtension={aiExtensionForScene}
        onApplyLayout={setSceneWidgets}
      />
      <ModelLibraryDrawer
        open={modelLibraryOpen}
        onClose={() => setModelLibraryOpen(false)}
        protectedAssetId={document?.rootAssetId}
        platform={document?.platform}
        onSelect={(asset) => { void selectModelAsset(asset); }}
      />
      </>
      )}
      <div className={`${styles.body} ${!previewing ? styles.bodyEditing : ""} ${!previewing && workbenchPanel !== "closed" ? styles.bodyConfig : ""}`}>
        {!previewing ? (
          <DesignerLibraryRail
            visualType={resolvedVisual.type === "empty" ? undefined : resolvedVisual.type}
            onAddKitWidget={addKitWidget}
          />
        ) : null}
        {/*
         * 画布始终按大屏皮肤渲染（2026-11-23）。
         *
         * <p>「所见即所得」的核心是**画布上就是成品**：卡片、3D 背景、标题
         * 在设计时就该是深色玻璃大屏的样子。原来只有点「预览运行」才切换，
         * 于是设计师整段时间都在看一套浅色 UI，发布出去却是另一套。
         *
         * <p>外层 `HudSkinProvider enabled` 只覆盖画布；顶栏、工作台面板、
         * 状态栏仍是编辑器外观 —— 那些是大屏上不存在的东西，
         * 让它们保持工具的样子更能区分「内容」和「工具」。
         */}
        <HudSkinProvider enabled>
        <div
          className={styles.viewport}
          data-ngx-hud="on"
          onDragOver={(event) => {
            if (
              event.dataTransfer.types.includes("application/x-ngx-widget")
              || event.dataTransfer.types.includes("application/x-ngx-scene-kit-widget")
            ) {
              event.preventDefault();
              event.dataTransfer.dropEffect = "copy";
            }
          }}
          onDrop={handleWidgetDrop}
        >
          {resolvedVisual.type !== "2d" ? <DesignerCanvasMenu sceneName={document.scene.name} username={username} /> : null}
          {!previewing && !isTianjiaoScene && !sceneWidgets?.widgets.length ? (
            <DesignerGettingStarted
              visualReady={resolvedVisual.type !== "empty"}
              onChooseVisual={() => setModelLibraryOpen(true)}
              onChooseKit={() => {
                globalThis.document.querySelector('[data-testid="scene-kit-library"]')?.scrollIntoView({ behavior: "smooth", block: "nearest" });
              }}
              onOpenAi={() => setAiOpen(true)}
            />
          ) : null}
          <SceneVisualHost
            visual={resolvedVisual}
            render2dNotice={(projectId) => (
              <div className={styles.twoDNotice} data-testid="scene-2d-independent-notice">
                <strong>二维画面由独立组态设计器维护</strong>
                <span>当前大屏保留了二维画面引用。请进入二维设计器编辑它，外围卡片布局由本设计器管理。</span>
                {projectId ? (
                  <Button type="primary" onClick={() => nav(routes.studioHmiProject(projectId))}>进入二维设计器</Button>
                ) : null}
              </div>
            )}
            renderGsplat={() => (
              <EngineViewport
              mode={surface.viewportMode}
              modelUrl={modelUrl}
              emptyText="还没有模型"
              gridEnabled={previewing ? false : document.settings.gridEnabled}
              selectedNode={selectedNode}
              bindings={document.bindings}
              hmi={hmi}
              dataLabel={dataLabel}
              dataSource="live"
              drawerOpen={drawerOpen}
              resolveNode={resolveNode}
              onToggleDrawer={() => {
                if (selectedNode) return;
                setPinnedDrawer((open) => !open);
              }}
              onSelect={onSelect}
              onLoaded={(names) => setLoadState(names.length ? `已加载 ${names.length} 个节点` : "模型无节点")}
              onError={(msg) => {
                setLoadState("加载失败");
                message.error(msg);
              }}
              onOverview={() => {
                const summary = hasSummaryCard(sceneWidgets?.widgets ?? []);
                if (summary) setFocusWidgetId(summary.id);
              }}
            >
              <ViewportFrame variant={surface.frame} />
              <WidgetOverlay
                layout={sceneWidgets}
                surface={surface.widgetSurface}
                arranging={!previewing}
                readOnly={previewing}
                hideTitleCard={previewing || isTianjiaoScene}
                showPalette={false}
                showInspector={false}
                snapEnabled={false}
                showLayoutGuides={!isTianjiaoScene}
                showDraftMark={surface.showDraftMark}
                role={role}
                widgetsSource={persistence.widgetsSource}
                sceneTitle={document.scene.name}
                bindings={document.bindings}
                devices={devices}
                hmi={hmi}
                selectedNode={selectedNode}
                selectedEntityId={selectedEntityId}
                platform={document.platform}
                focusWidgetId={focusWidgetId}
                activeWidgetId={activeWidgetId}
                onConsumeFocus={() => setFocusWidgetId(null)}
                onScopeDevicesChange={setScopeDevices}
                onChangeLayout={setSceneWidgets}
                onSelectWidget={(id) => {
                  setActiveWidgetId(id);
                  setFocusWidgetId(id);
                }}
              />
              </EngineViewport>
            )}
            render3d={() => (
              <ShowcaseViewport
              mode={previewing ? "runtime" : "studio"}
              showEngineControls={!previewing && !isTianjiaoScene}
              sceneSpec={showcaseSpec}
              devices={devices}
              latest={latest}
              selectedNode={selectedNode}
              pureScene={pureScene}
              onTogglePureScene={() => setPureScene((v) => !v)}
              hudFramed={!pureScene && Boolean(sceneWidgets?.widgets?.length)}
              hasBottomCards={
                !pureScene &&
                Boolean(sceneWidgets?.widgets?.some((w) => (w.y ?? 0) >= 68))
              }
              onLoadedNodes={(names) =>
                setLoadState(names.length ? `已加载 ${names.length} 个三维对象` : "模型已就绪")
              }
              onSelectNode={(nodeName) => onSelect(nodeName)}
            >
              <ViewportFrame variant={surface.frame} />
              {!pureScene ? (
              <WidgetOverlay
                  layout={sceneWidgets}
                  surface={surface.widgetSurface}
                arranging={!previewing}
                readOnly={previewing}
                hideTitleCard={previewing || isTianjiaoScene}
                showPalette={false}
                showInspector={false}
                snapEnabled={false}
                showLayoutGuides={!isTianjiaoScene}
                  showDraftMark={surface.showDraftMark}
                  role={role}
                  widgetsSource={persistence.widgetsSource}
                  sceneTitle={document.scene.name}
                  bindings={document.bindings}
                  devices={devices}
                  hmi={hmi}
                  selectedNode={selectedNode}
                  selectedEntityId={selectedEntityId}
                  platform={document.platform}
                  focusWidgetId={focusWidgetId}
                  activeWidgetId={activeWidgetId}
                  onConsumeFocus={() => setFocusWidgetId(null)}
                  onScopeDevicesChange={setScopeDevices}
                  onChangeLayout={setSceneWidgets}
                  onExitDeviceFocus={() => onSelect(null)}
                  onSelectWidget={(id) => {
                    setActiveWidgetId(id);
                    setFocusWidgetId(id);
                  }}
                />
              ) : null}
              </ShowcaseViewport>
            )}
            renderEmpty={() => (
              <ShowcaseViewport
                mode={previewing ? "runtime" : "studio"}
                showEngineControls={!previewing && !isTianjiaoScene}
                sceneSpec={showcaseSpec}
                devices={devices}
                latest={latest}
                selectedNode={selectedNode}
                pureScene={pureScene}
                onTogglePureScene={() => setPureScene((v) => !v)}
                hudFramed={!pureScene && Boolean(sceneWidgets?.widgets?.length)}
                hasBottomCards={!pureScene && Boolean(sceneWidgets?.widgets?.some((w) => (w.y ?? 0) >= 68))}
                onLoadedNodes={(names) => setLoadState(names.length ? `已加载 ${names.length} 个三维对象` : "模型已就绪")}
                onSelectNode={(nodeName) => onSelect(nodeName)}
              >
                <ViewportFrame variant={surface.frame} />
                {!pureScene ? (
                  <WidgetOverlay
                    layout={sceneWidgets}
                    surface={surface.widgetSurface}
                    arranging={!previewing}
                    readOnly={previewing}
                    hideTitleCard={previewing || isTianjiaoScene}
                    showPalette={false}
                    showInspector={false}
                    snapEnabled={false}
                    showLayoutGuides={!isTianjiaoScene}
                    showDraftMark={surface.showDraftMark}
                    role={role}
                    widgetsSource={persistence.widgetsSource}
                    sceneTitle={document.scene.name}
                    bindings={document.bindings}
                    devices={devices}
                    hmi={hmi}
                    selectedNode={selectedNode}
                    selectedEntityId={selectedEntityId}
                    platform={document.platform}
                    focusWidgetId={focusWidgetId}
                    activeWidgetId={activeWidgetId}
                    onConsumeFocus={() => setFocusWidgetId(null)}
                    onScopeDevicesChange={setScopeDevices}
                    onChangeLayout={setSceneWidgets}
                    onExitDeviceFocus={() => onSelect(null)}
                    onSelectWidget={(id) => {
                      setActiveWidgetId(id);
                      setFocusWidgetId(id);
                    }}
                  />
                ) : null}
              </ShowcaseViewport>
            )}
          />
        </div>
        </HudSkinProvider>
        {!previewing && workbenchPanel === "closed" ? (
          <DesignerInspectorRail
            widget={activeWidget}
            devices={devices}
            siteName={document.platform?.siteName}
            onChange={updateActiveWidget}
            onApplyRecommendation={applyRecommendedWidgetData}
            onDuplicate={duplicateActiveWidget}
            onDelete={deleteActiveWidget}
            onClose={() => setActiveWidgetId(null)}
          />
        ) : null}
        {!previewing && workbenchPanel === "bindings" ? (
          <BindingConfigDrawer
            layout={sceneWidgets}
            sceneTitle={document.scene.name}
            platform={document.platform}
            bindings={document.bindings}
            devices={devices}
            hmi={hmi}
            entities={document.entities}
            focusWidgetId={activeWidgetId}
            focusEntity={selectedEntity}
            section={bindingSection}
            onSectionChange={setBindingSection}
            onFocusWidget={(id) => {
              setActiveWidgetId(id);
              setFocusWidgetId(id);
            }}
            onChangeLayout={setSceneWidgets}
            onChangeBindings={(next) => setDocument({ ...document, bindings: next }, "应用对接结果")}
            onSelectEntity={(entityId, nodeName) => select(entityId, nodeName ?? entityId)}
            onClose={() => setWorkbenchPanel("closed")}
          />
        ) : null}
        {!previewing && workbenchPanel === "spatial" ? (
          <SpatialMappingPanel
            document={document}
            devices={devices}
            selectedEntityId={selectedEntityId}
            onChange={(next, history) => setDocument(next, history)}
            onSelectEntity={(entityId, nodeName) => {
              select(entityId, nodeName ?? entityId);
              setFocusWidgetId(null);
            }}
            onClose={() => setWorkbenchPanel("closed")}
          />
        ) : null}
        {!previewing && workbenchPanel === "datasources" ? (
          <DataSourcePanel
            document={document}
            devices={devices}
            onChangeSources={(sources) => {
              /* 走 setDocument 才进撤销栈 —— 手改字段不会。 */
              setDocument({ ...document, dataSources: sources }, "修改数据源");
            }}
            onClose={() => setWorkbenchPanel("closed")}
          />
        ) : null}
        {!previewing && workbenchPanel === "alarms" ? (
          <aside
            data-testid="alarm-panel"
            style={{
              width: 340,
              flex: "0 0 340px",
              borderLeft: "1px solid var(--ngx-color-border)",
              background: "var(--ngx-color-surface)",
              overflow: "auto",
              display: "flex",
              flexDirection: "column",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 12px" }}>
              <h3 style={{ margin: 0, fontSize: 14, flex: 1 }}>告警</h3>
              <Button size="small" onClick={() => setWorkbenchPanel("closed")}>关闭</Button>
            </div>
            {/*
             * 复用 `AlarmList`：它已经处理了确认/清除、按钮禁用、
             * 处置后立即刷新。不要在面板里再写一套。
             */}
            <AlarmList />
          </aside>
        ) : null}
        {!previewing && workbenchPanel === "program" ? (
          <ProgramPanel
            layout={sceneWidgets}
            document={document}
            onChangeLayout={setSceneWidgets}
            onClose={() => setWorkbenchPanel("closed")}
            /*
             * 把设备表和场景范围传给脚本 —— 「按设备名生成绑定」
             * 这类脚本需要它，否则只能靠人肉抄 id。
             */
            devices={devices}
            platform={document.platform}
          />
        ) : null}
        {!previewing && workbenchPanel === "template" ? (
          <TemplateConfigPanel
            layout={sceneWidgets}
            sceneTitle={document.scene.name}
            onChangeLayout={setSceneWidgets}
            onClose={() => setWorkbenchPanel("closed")}
            onChooseBuiltin={() => {
              const builtin = getBuiltinScreenTemplate(OVERVIEW_SITUATION_TEMPLATE_ID);
              if (!builtin) return;
              setSceneWidgets(applyScreenTemplate(sceneWidgets, builtin, document.scene.name));
              message.success("已选用综合态势模板");
            }}
          />
        ) : null}
      </div>
      {!previewing ? (
      <footer className={styles.status}>
        <span>{document.rootAssetId || isBuiltinShowcase || document.platform?.glb?.url ? "已挂载三维模型" : "还没有模型"}</span>
        <span>{loadState}</span>
        <span>可点选 {objectCount} 个对象</span>
        <span>已连接 {boundCount} 台设备</span>
        {dirty ? <span>未保存</span> : <span>已保存</span>}
        <span>{dataLabel}</span>
      </footer>
      ) : null}
    </div>
    </HudSkinProvider>
  );
}


