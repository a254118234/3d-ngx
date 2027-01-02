import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { parseHmiGlb } from "@idt/engine-adapter";
import {
  getConnectedGuardClient,
  ownersForSceneSelection,
  resolveOwnerLinkedScreens,
  resolveSceneJumps,
  resolveSceneVisual,
  type LinkedScreenTarget,
  type SceneJumpLink,
  type SceneJumpTarget,
} from "@idt/data-adapter";
import { ShowcaseViewport } from "../../engine/showcase/ShowcaseViewport";
import { resolveDeclarativeShowcaseScene } from "../../engine/showcase/declarative-scenes";
import { WidgetOverlay } from "../scene-widgets/WidgetOverlay";
import { screenHasAnyTelemetry, selectionBindings } from "../scene-widgets/widget-values";
import { EngineManager } from "../../engine/core/EngineManager";
import { getAsset, readAssetBuffer, resolveAssetUrl } from "../../services/asset/assetService";
import {
  SX5H_CAMPUS_INSTANCE_ID,
  SX5H_CHILLER_INSTANCE_ID,
} from "../../services/scene/baseline-customer-scenes";
import { autoBindHmiSchemaToDevices } from "../../services/scene/hmi-schema-binder";
import { emptyGsplatHmiScene, isGsplatPathOrName } from "../../utils/gsplat-converter";
import { useAppStore } from "../../stores/app.store";
import { useDeviceStore } from "../../stores/device.store";
import { useSceneStore } from "../../stores/scene.store";
import { useSelectionStore } from "../../stores/selection.store";
import { useTelemetryFeed } from "../../hooks/useTelemetryFeed";
import { useSceneFeedDeviceIds } from "../../hooks/useSceneFeedDeviceIds";
import { useStylePackRenderRules } from "../../hooks/useStylePackRenderRules";
import { useTelemetryStore } from "../../stores/telemetry.store";
import { resolveSceneEntity } from "../../utils/scene-entity";
import { appendScreenTrail, parseScreenTrail, serializeScreenTrail } from "../../utils/screenTrail";
import { visibleSceneLabel } from "../../services/scene/scene-label";
import { routes } from "../../constants/routes";
import { customerScopePath } from "../../auth/access";
import { canDesignProjectScene, getAdoptedRoleProfile } from "../../auth/adopt-session-from-url";
import { useAuthSession } from "../../auth/AuthSession";
import { redirectToPlatformEntry } from "../../auth/PlatformEntryRedirect";
import { HudSkinProvider } from "../../theme/HudSkin";
import { CockpitBigScreenHud, type CockpitSceneMeta } from "../cockpit/CockpitBigScreenHud";
import {
  fetchAiPatrolOverview,
  fetchAlarmEvents,
  fetchSiteDevices,
  triggerSiteAiPatrolRun,
} from "../cockpit/cockpit-api";
import { patrolSnapshot } from "../cockpit/PatrolPlayback";
import { isCarrierUnit, isTianjiao } from "../cockpit/plant-inventory";
import type { PatrolReplayState } from "../cockpit/patrol-replay-types";
import type { PatrolItem } from "../cockpit/patrol-matching";
import { sceneSurfaceChrome } from "./runtime-surface";
import {
  fetchRemoteTransitionConfig,
  readCachedTransitionConfig,
} from "../../services/transition/transition-registry";
import {
  SciFiSceneTransition,
  consumePendingSciFiWarp,
  isTianjiaoScene,
  writePendingSciFiWarp,
  type SciFiTransitionDirection,
  type SciFiTransitionPhase,
} from "./SciFiSceneTransition";
import { UnitManualDrawer } from "./UnitManualDrawer";
import { DeviceDetailView } from "./DeviceDetailView";
import { useWeatherPlace } from "./useWeatherPlace";
import { ViewportFrame } from "./ViewportFrame";
import {
  pushSceneNav,
  readSceneNav,
  returnToSceneNav,
  startSceneNav,
  takeSceneNavRestore,
  writeSceneNav,
  writeSceneNavRestore,
} from "./scene-navigation";
import { orbitFromSceneCamera } from "./camera-view";
import styles from "./RuntimeShell.module.css";

export function RuntimeShell() {
  const nav = useNavigate();
  const location = useLocation();
  const { role, authority, logout, customerId: sessionCustomerId, username } = useAuthSession();
  const roleProfile = getAdoptedRoleProfile();
  const surface = sceneSurfaceChrome("runtime", role);
  const document = useSceneStore((s) => s.document);
  const sceneWidgets = useSceneStore((s) => s.sceneWidgets);
  const persistence = useSceneStore((s) => s.persistence);
  const hmi = useSceneStore((s) => s.hmi);
  const setHmi = useSceneStore((s) => s.setHmi);
  const devices = useDeviceStore((s) => s.devices);
  const refresh = useDeviceStore((s) => s.refresh);
  const ready = useAppStore((s) => s.ready);
  const selectedNode = useSelectionStore((s) => s.nodeName);
  const selectedEntityId = useSelectionStore((s) => s.entityId);
  const select = useSelectionStore((s) => s.select);
  const [modelUrl, setModelUrl] = useState<string>();
  const [pureScene, setPureScene] = useState(false);
  const [hudVeiled, setHudVeiled] = useState(false);
  const [choices, setChoices] = useState<SceneJumpTarget[] | null>(null);
  const [focusWidgetId, setFocusWidgetId] = useState<string | null>(null);
  const [jumpLinks, setJumpLinks] = useState<SceneJumpLink[]>([]);
  const [linkedScreens, setLinkedScreens] = useState<LinkedScreenTarget[]>([]);
  const [manualOpen, setManualOpen] = useState(false);
  const [pendingWidgetActionId, setPendingWidgetActionId] = useState<string>();
  const [widgetActionMessage, setWidgetActionMessage] = useState<string>();
  const [widgetActionProgress, setWidgetActionProgress] = useState<{
    actionId: string;
    phase: string;
    current: number;
    total: number;
    startedAt: number;
    done?: boolean;
  }>();
  const [widgetPatrolPlayback, setWidgetPatrolPlayback] = useState<PatrolReplayState>();
  const patrolRunRef = useRef(0);
  const [warpOverlay, setWarpOverlay] = useState<{
    phase: SciFiTransitionPhase;
    targetName: string;
    direction: SciFiTransitionDirection;
    animationId?: string;
    startedAt?: number;
    durationMs?: number;
  } | null>(null);
  const warpTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const customerId = document?.platform?.customerId || sessionCustomerId;
  const routeParams = useParams<{ sceneId?: string }>();
  const topologyId = routeParams.sceneId ?? document?.platform?.topologyId;
  const sceneName = visibleSceneLabel(
    document?.platform?.topologyName || document?.scene.name,
    document?.platform?.rootNames,
    document?.platform?.topologyId,
  );
  const loadPatrolPlayback = useCallback(async (siteId: string, customer?: string | null, runId?: number) => {
    try {
      const [overview, siteDevices, alarms] = await Promise.all([
        fetchAiPatrolOverview(siteId, customer),
        fetchSiteDevices(siteId, customer),
        fetchAlarmEvents({ tab: "active", customerId: customer, pageSize: 200 }),
      ]);
      if (runId != null && patrolRunRef.current !== runId) return;
      const snapshot = patrolSnapshot(siteId, overview.ok && overview.data || {}, siteDevices, alarms);
      let items: PatrolItem[] = snapshot.items;
      let note = snapshot.note;
      if (isTianjiao(siteId)) {
        items = items
          .filter((item) => isCarrierUnit(item.id))
          .sort((left, right) => left.name.localeCompare(right.name, "zh-CN", { numeric: true }));
        if (items.length !== 9) note = `已匹配 ${items.length} / 9 台开利机组，请核对设备绑定。`;
      }
      setWidgetPatrolPlayback((current) => current ? {
        ...current,
        phase: "inspect",
        items,
        step: 0,
        note,
        loaded: true,
        finished: undefined,
      } : current);
    } catch {
      if (runId != null && patrolRunRef.current !== runId) return;
      setWidgetPatrolPlayback((current) => current ? {
        ...current,
        phase: "inspect",
        items: [],
        step: 0,
        note: "暂时无法读取巡检记录，请稍后重试",
        loaded: true,
      } : current);
    }
  }, []);

  /* AI 巡检结果点击后复用同一设备选择链路，打开天骄设备检查器。 */
  useEffect(() => {
    const inspect = (event: Event) => {
      const detail = (event as CustomEvent<{ id?: string; scene?: string }>).detail;
      if (!detail?.id || (detail.scene && detail.scene !== topologyId)) return;
      const device = devices.find((item) => item.id === detail.id);
      if (!device) return;
      select(device.id, device.name || device.label || device.id);
    };
    window.addEventListener("ngx-inspect-patrol-device", inspect);
    return () => window.removeEventListener("ngx-inspect-patrol-device", inspect);
  }, [devices, sceneName, select, topologyId]);

  const handleWidgetAction = useCallback(async (actionId: string) => {
    if (actionId !== "manual-patrol") return;
    const siteId = document?.platform?.siteId;
    if (pendingWidgetActionId) return;
    if (!siteId) {
      setWidgetActionMessage("当前场景未绑定项目空间，无法巡检");
      return;
    }
    setPendingWidgetActionId(actionId);
    setWidgetActionMessage("正在触发手动巡检…");
    let started = false;
    try {
      const result = await triggerSiteAiPatrolRun(siteId, customerId);
      if (!result.ok || result.data?.ok !== true) {
        setWidgetActionMessage(String(result.error || result.data?.blockedReason || "手动巡检触发失败，请核查项目空间权限"));
        return;
      }
      setWidgetActionMessage("手动巡检已启动，正在读取巡检记录");
      setWidgetActionProgress({ actionId, phase: "采集核验", current: 1, total: 3, startedAt: Date.now() });
      started = true;
      window.dispatchEvent(new CustomEvent("ngx-tianjiao-patrol-started", { detail: { siteId } }));
      const runId = ++patrolRunRef.current;
      setWidgetPatrolPlayback({
        phase: "inspect",
        items: [],
        step: 0,
        note: "正在读取项目空间记录…",
        loaded: false,
      });
      void loadPatrolPlayback(siteId, customerId, runId);
      // 右下 AI 智控卡片是常驻摘要区。手动巡检在当前卡片内反馈，
      // 详细 AI 菜单由用户主动点击顶部菜单进入，不能由卡片动作强制跳转。
      window.dispatchEvent(new CustomEvent("ngx-patrol-replay", {
        detail: { siteId, sceneId: topologyId },
      }));
    } catch {
      setWidgetActionMessage("手动巡检触发失败，请稍后重试");
    } finally {
      // Keep the button busy until the backend progress endpoint reports completion.
      if (!started) setPendingWidgetActionId(undefined);
    }
  }, [customerId, document?.platform?.siteId, loadPatrolPlayback, pendingWidgetActionId, topologyId]);

  useEffect(() => {
    setPendingWidgetActionId(undefined);
    setWidgetActionMessage(undefined);
    setWidgetActionProgress(undefined);
    patrolRunRef.current += 1;
    setWidgetPatrolPlayback(undefined);
  }, [topologyId]);

  /* 复用原版 SiteAiCard 的巡检节奏，在当前右下卡片内逐设备回放。 */
  useEffect(() => {
    const playback = widgetPatrolPlayback;
    if (!playback || !playback.loaded) return;
    let delay = 0;
    let next: ((current: PatrolReplayState) => PatrolReplayState) | undefined;
    if (playback.phase === "inspect") {
      delay = playback.items.length > 20 ? 720 : 1250;
      if (!playback.items.length || playback.step >= playback.items.length - 1) {
        next = (current) => ({ ...current, phase: "analyze", step: 0 });
      } else {
        next = (current) => ({ ...current, step: current.step + 1 });
      }
    } else if (playback.phase === "analyze") {
      delay = 2_400;
      next = (current) => ({ ...current, phase: "think" });
    } else if (playback.phase === "think") {
      delay = 3_200;
      next = (current) => ({ ...current, phase: null, finished: "playback" });
    }
    if (!next) return;
    const timer = window.setTimeout(() => {
      setWidgetPatrolPlayback((current) => {
        if (!current || current.phase !== playback.phase || current.step !== playback.step) return current;
        const updated = next!(current);
        const progress = updated.phase === "inspect"
          ? { phase: "采集核验", current: 1 }
          : updated.phase === "analyze"
            ? { phase: "结果分析", current: 2 }
            : updated.phase === "think"
              ? { phase: "建议归档", current: 3 }
              : { phase: "巡检完成", current: 3 };
        setWidgetActionProgress((value) => value && !value.done ? { ...value, ...progress } : value);
        if (updated.finished) setWidgetActionMessage("本次巡检已完成，结果已留在右下卡片");
        return updated;
      });
    }, delay);
    return () => window.clearTimeout(timer);
  }, [widgetPatrolPlayback?.loaded, widgetPatrolPlayback?.phase, widgetPatrolPlayback?.step, widgetPatrolPlayback?.items.length]);

  useEffect(() => {
    const siteId = document?.platform?.siteId;
    const onProgress = (event: Event) => {
      const detail = (event as CustomEvent<{
        siteId?: string;
        active?: boolean;
        done?: boolean;
        phase?: string;
        current?: number;
        total?: number;
        startedAt?: number;
      }>).detail;
      if (!detail || detail.siteId !== siteId) return;
      if (detail.done) {
        setWidgetActionProgress((current) => current ? {
          ...current,
          phase: detail.phase || "巡检完成",
          current: detail.current ?? current.total,
          total: detail.total ?? current.total,
          done: true,
        } : current);
        setWidgetActionMessage("本次巡检已完成，结果已留在右下卡片");
        setPendingWidgetActionId(undefined);
        return;
      }
      if (!detail.active) return;
      setWidgetActionProgress((current) => current && !current.done ? {
        ...current,
        phase: detail.phase || current.phase,
        current: detail.current ?? current.current,
        total: detail.total ?? current.total,
        startedAt: detail.startedAt ?? current.startedAt,
      } : current);
    };
    window.addEventListener("ngx-tianjiao-patrol-progress", onProgress);
    return () => window.removeEventListener("ngx-tianjiao-patrol-progress", onProgress);
  }, [document?.platform?.siteId]);
  const resolvedVisual = useMemo(
    () => resolveSceneVisual(document),
    [document],
  );

  /* 2D 场景由 HMI runtime 承载，不能继续落入三维 ShowcaseViewport。 */
  useEffect(() => {
    if (resolvedVisual.type !== "2d" || !resolvedVisual.assetId) return;
    if (window.location.pathname.endsWith(routes.twinHmiRuntime(resolvedVisual.assetId))) return;
    nav(routes.twinHmiRuntime(resolvedVisual.assetId), { replace: true });
  }, [nav, resolvedVisual.assetId, resolvedVisual.type]);

  /*
   * 场景类型判据（2026-12-04 改）。
   *
   * <h3>原来为什么是坏的</h3>
   *
   * <p>旧判据只看「语义 id + 场景名正则」。而平台上真实拓扑 id 是 UUID，
   * 场景名又是客户自己起的 —— 天骄那两屏叫「园区冷热源总览」与
   * 「风冷热泵冷热机柜组」：
   * <ul>
   *   <li>`/院区|医院/` 不匹配→ isCampusScene = false</li>
   *   <li>`/机柜|机组|热泵/` 也不匹配「总览」那屏 → 两个都是 false</li>
   * </ul>
   *
   * <p>后果是 `portalJumpConfig` 直接返回 null，**下钻/返回按钮根本不出现**，
   * 而且不报错。
   *
   * <h3>现在怎么判</h3>
   *
   * <p>`packId` 优先：它是平台侧的套装标识（`campus-daynight-v1` /
   * `hvac-hud-v1`），语义明确、不随客户改名而变。
   * 名称正则只留给**老数据**（没有 packId 的存量场景）。
   */
  const scenePackId = document?.platform?.packId ?? document?.settings?.packId ?? "";
  const sceneNameRef = useRef(sceneName);
  sceneNameRef.current = sceneName;
  const handleWarpComplete = useCallback(() => setWarpOverlay(null), []);

  useEffect(() => {
    void fetchRemoteTransitionConfig();
    return () => {
      if (warpTimerRef.current) clearTimeout(warpTimerRef.current);
    };
  }, []);

  /* 切换场景时恢复引擎默认表现，避免跨场景残留渲染状态。 */
  useEffect(() => {
    EngineManager.instance.setIsolatedNode(null);
    EngineManager.instance.setPipeLook("solid");
    EngineManager.instance.setFlowMasterEnabled(true);
  }, [topologyId]);

  /* 跨场景下钻/返回时衔接虫洞穿梭动画；首屏进入交由 ShowcaseViewport 原生 150 四段发光线框/雪花环直接揭幕 */
  useEffect(() => {
    if (!topologyId) return;
    const defaultLabel =
      sceneNameRef.current ||
      (topologyId === SX5H_CHILLER_INSTANCE_ID
        ? "医院 · 10号楼地下冷热源机房"
        : "医院 · 全院区总览");
    const incoming = consumePendingSciFiWarp(topologyId);
    if (!incoming || isTianjiaoScene(topologyId, sceneNameRef.current)) return;
    const totalMs = Math.max(1200, incoming.durationMs || 2200);
    const remainMs = Math.max(320, totalMs - (Date.now() - incoming.startedAt));
    setWarpOverlay({
      phase: "reveal",
      targetName: incoming.targetName || defaultLabel,
      direction: incoming.direction,
      animationId: incoming.animationId,
      startedAt: incoming.startedAt,
      durationMs: totalMs,
    });
    const timer = setTimeout(() => setWarpOverlay(null), remainMs);
    return () => clearTimeout(timer);
  }, [topologyId]);

  useEffect(() => {
    if (!sceneName) return;
    setWarpOverlay((prev) => {
      if (!prev) return null;
      if (!prev.targetName || prev.targetName === topologyId) {
        return { ...prev, targetName: sceneName };
      }
      return prev;
    });
  }, [sceneName, topologyId]);

  useEffect(() => {
    if (ready) void refresh();
  }, [ready, refresh]);

  useEffect(() => {
    if (resolvedVisual.type === "2d") {
      setModelUrl(undefined);
      setHmi(null);
      return;
    }
    // Built-in showcase scenes already receive a declarative HMI from scene.store.
    // Reading the same COS GLB here only to parse that HMI starts a second full
    // download while ShowcaseViewport is loading the renderer model.
    if (hmi && document?.platform?.glb?.objectKey?.startsWith("builtin-model:")) return;
    const id = document?.rootAssetId;
    if (!id) {
      setModelUrl(undefined);
      return;
    }
    let cancelled = false;
    (async () => {
      const asset = await getAsset(id);
      if (!asset || cancelled) return;
      const resolvedUrl = await resolveAssetUrl(asset);
      setModelUrl(resolvedUrl);
      if (asset.type === "gsplat" || isGsplatPathOrName(resolvedUrl)) {
        if (!cancelled) setHmi(emptyGsplatHmiScene(asset.name));
      } else {
        const parsed = parseHmiGlb(await readAssetBuffer(id));
        if (!cancelled) setHmi(parsed);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [document?.rootAssetId, document?.platform?.glb?.objectKey, hmi, resolvedVisual.type, setHmi]);

  useEffect(() => {
    if (!customerId || !topologyId) return;
    let state = readSceneNav(customerId);
    if (!state || !state.path.some((item) => item.topologyId === topologyId)) {
      state = startSceneNav(customerId, { topologyId, name: sceneName });
    } else {
      state = {
        customerId,
        path: state.path.map((item) => (item.topologyId === topologyId ? { ...item, name: sceneName } : item)),
      };
    }
    writeSceneNav(state);
  }, [customerId, topologyId, sceneName]);

  useEffect(() => {
    if (!customerId || !topologyId) {
      setJumpLinks([]);
      return;
    }
    let cancelled = false;
    void resolveSceneJumps(getConnectedGuardClient(), customerId, topologyId).then((result) => {
      if (cancelled) return;
      if (result.links.length > 0) {
        setJumpLinks(result.links);
      } else if (topologyId === SX5H_CAMPUS_INSTANCE_ID) {
        setJumpLinks([
          {
            objectId: "Bldg_HVAC_冷热源风冷热泵机房",
            targets: [{ topologyId: SX5H_CHILLER_INSTANCE_ID, label: "医院 · 风冷热泵冷热机柜组" }],
          },
          {
            objectId: "Bldg_HYD_板式换热与水力输配站",
            targets: [{ topologyId: SX5H_CHILLER_INSTANCE_ID, label: "医院 · 风冷热泵冷热机柜组" }],
          },
        ]);
      } else {
        setJumpLinks([]);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [customerId, topologyId]);

  useEffect(() => {
    if (!topologyId || !document) return;
    const restore = takeSceneNavRestore(topologyId);
    if (restore?.selectedNode) {
      const entity = resolveSceneEntity(document, restore.selectedNode);
      select(entity?.id ?? restore.selectedNode, entity?.nodeName ?? restore.selectedNode);
    }
    /*
     * 视角优先级（2026-12-04）：
     *   1. 用户自己的导航记录（restore.view）—— 行为保持不变，返回上级时回原位；
     *   2. 场景作者的默认视角（document.settings.cameraView）—— 首次打开时落位；
     *   3. 都没有 —— 不设置，交给 EngineManager 的模型包围盒自动取景。
     * cameraView 是 look-at，需要转成 OrbitCamera 的 {yaw,pitch,distance,pivot}，
     * 转换约定见 camera-view.ts 的注释（yaw/pitch 单位是度）。
     */
    const view = restore?.view ?? orbitFromSceneCamera(document.settings?.cameraView);
    if (!view) return;
    let attempts = 0;
    let cancelled = false;
    const tick = () => {
      if (cancelled) return;
      const ok = EngineManager.instance.restoreCameraView(view);
      attempts += 1;
      if (!ok && attempts < 24) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    return () => {
      cancelled = true;
    };
  }, [topologyId, document, modelUrl, select]);

  const effectiveBindings = useMemo(() => {
    if (document?.bindings && document.bindings.length > 0) return document.bindings;
    // 平台返回的空数组是作者明确清空后的权威状态，不能被 HMI 兼容回填重新绑定。
    if (document?.platform?.bindingPolicy === "explicit") return document.bindings ?? [];
    if (!hmi || devices.length === 0) return document?.bindings ?? [];
    return autoBindHmiSchemaToDevices({
      hmi,
      devices,
      siteAssetId: document?.platform?.siteId,
    });
  }, [document?.bindings, document?.platform?.bindingPolicy, document?.platform?.siteId, hmi, devices]);

  /*
   * 设备详情视图对所有项目开放（2027-01-03）。
   * 选中的对象本身就是设备，或者通过绑定能找到设备，就打开详情。
   */
  const selectedDetailDevice = useMemo(() => {
    if (!selectedEntityId && !selectedNode) return null;
    const direct = selectedEntityId ? devices.find((device) => device.id === selectedEntityId) : undefined;
    if (direct) return direct;
    const bound = selectionBindings([selectedNode, selectedEntityId], effectiveBindings, devices)[0];
    return bound ? devices.find((device) => device.id === bound.deviceId) ?? null : null;
  }, [devices, effectiveBindings, selectedEntityId, selectedNode]);

  const selectionOwners = useMemo(
    () =>
      ownersForSceneSelection({
        document,
        bindings: effectiveBindings,
        devices,
        selectedEntityId,
        selectedNode,
        siteId: document?.platform?.siteId,
      }),
    [document, effectiveBindings, devices, selectedEntityId, selectedNode],
  );
  const selectionOwnerKey = useMemo(
    () => selectionOwners.map((item) => `${item.type}:${item.id}`).join(","),
    [selectionOwners],
  );

  useEffect(() => {
    if (!selectionOwners.length) {
      setLinkedScreens([]);
      return;
    }
    const client = getConnectedGuardClient();
    if (!client) {
      setLinkedScreens([]);
      return;
    }
    let cancelled = false;
    void resolveOwnerLinkedScreens(client, selectionOwners, {
      siteId: document?.platform?.siteId,
      currentSceneId: topologyId,
      role,
    }).then((targets) => {
      if (!cancelled) setLinkedScreens(targets);
    });
    return () => {
      cancelled = true;
    };
  }, [document?.platform?.siteId, role, selectionOwnerKey, selectionOwners, topologyId]);

  const effectiveWidgets = useMemo(
    () => (sceneWidgets?.widgets?.length ? sceneWidgets : null),
    [sceneWidgets],
  );

  const { deviceIds, scopeDevices, setScopeDevices } = useSceneFeedDeviceIds(effectiveBindings, effectiveWidgets);

  useTelemetryFeed(deviceIds);

  useStylePackRenderRules(
    document?.platform?.stylePack ?? document?.settings?.stylePack,
    topologyId,
  );

  const latest = useTelemetryStore((state) => state.latest);
  const hasTelemetry = useMemo(
    () => screenHasAnyTelemetry(effectiveWidgets, latest),
    [effectiveWidgets, latest],
  );
  const [showNoDataHint, setShowNoDataHint] = useState(false);
  useEffect(() => {
    if (hasTelemetry) {
      setShowNoDataHint(false);
      return;
    }
    const timer = setTimeout(() => setShowNoDataHint(true), 45_000);
    return () => clearTimeout(timer);
  }, [hasTelemetry]);

  const weatherPlace = useWeatherPlace({
    siteId: document?.platform?.siteId ?? null,
    customerId: customerId ?? null,
    scenePlace: document?.platform?.weatherSite ?? null,
  });

  const urlTrail = useMemo(
    () => parseScreenTrail(new URLSearchParams(location.search).get("trail")),
    [location.search],
  );
  const navState = customerId ? readSceneNav(customerId) : null;
  const crumbs = navState?.path?.length ? navState.path : topologyId ? [{ topologyId, name: sceneName }] : [];

  if (!document) return null;


  const triggerSciFiTransition = (
    nextId: string,
    nextName: string,
    direction: SciFiTransitionDirection,
    focusNodeName?: string | null,
    onNavigate?: () => void,
  ) => {
    if (!nextId || nextId === topologyId) return;
    if (isTianjiaoScene(topologyId, sceneName) || isTianjiaoScene(nextId, nextName)) {
      if (onNavigate) onNavigate();
      else nav(routes.twinRuntime(nextId));
      return;
    }
    const cfg = readCachedTransitionConfig();
    if (!cfg.enabled || !cfg.triggerOnSceneSwitch) {
      if (onNavigate) onNavigate();
      else nav(routes.twinRuntime(nextId));
      return;
    }
    EngineManager.instance.animateCameraDive(
      focusNodeName ?? null,
      direction === "drilldown" ? "dive" : "pullback",
      420,
    );
    const warp = writePendingSciFiWarp({
      fromTopologyId: topologyId ?? "",
      toTopologyId: nextId,
      targetName: nextName,
      direction,
    });
    setWarpOverlay({
      phase: "dive",
      targetName: nextName,
      direction,
      animationId: warp?.animationId,
      startedAt: warp?.startedAt ?? Date.now(),
      durationMs: warp?.durationMs ?? cfg.durationMs ?? 3000,
    });
    if (warpTimerRef.current) clearTimeout(warpTimerRef.current);
    warpTimerRef.current = setTimeout(() => {
      if (onNavigate) onNavigate();
      else nav(routes.twinRuntime(nextId));
    }, 420);
  };

  const enterTopology = (nextId: string, nextName: string, focusNode?: string | null, trailParam?: string) => {
    setChoices(null);
    const targetPath = `${routes.twinRuntime(nextId)}${trailParam ? `?trail=${trailParam}` : ""}`;
    triggerSciFiTransition(nextId, nextName, "drilldown", focusNode, () => {
      if (customerId && topologyId) {
        const current = readSceneNav(customerId) ?? startSceneNav(customerId, { topologyId, name: sceneName });
        const next = pushSceneNav(
          current,
          { view: EngineManager.instance.captureCameraView() ?? undefined, selectedNode },
          { topologyId: nextId, name: nextName },
        );
        writeSceneNav(next);
      }
      nav(targetPath);
    });
  };

  const openLinkedScreen = (target: LinkedScreenTarget) => {
    const nextTrail = topologyId
      ? appendScreenTrail(urlTrail, { kind: "3d", id: topologyId, title: sceneName })
      : urlTrail;
    const trailParam = serializeScreenTrail(nextTrail);
    if (target.kind === "2d") {
      if (topologyId) {
        writeSceneNavRestore({
          topologyId,
          name: sceneName,
          view: EngineManager.instance.captureCameraView() ?? undefined,
          selectedNode,
        });
      }
      nav(`${routes.twinHmiRuntime(target.id)}${trailParam ? `?trail=${trailParam}` : ""}`);
      return;
    }
    enterTopology(
      target.id,
      visibleSceneLabel(target.title, undefined, target.id),
      selectedNode,
      trailParam || undefined,
    );
  };

  const goToCrumb = (id: string, trailParam?: string) => {
    if (!customerId || id === topologyId) return;
    const current = readSceneNav(customerId);
    const targetCrumb = current?.path.find((item) => item.topologyId === id);
    const targetLabel = targetCrumb?.name || "上级三维孪生场景";
    const targetPath = `${routes.twinRuntime(id)}${trailParam ? `?trail=${trailParam}` : ""}`;
    triggerSciFiTransition(id, targetLabel, "return", null, () => {
      if (current) {
        const result = returnToSceneNav(current, id);
        if (result) {
          writeSceneNav(result.state);
          if (result.restore) writeSceneNavRestore(result.restore);
        }
      }
      nav(targetPath);
    });
  };

  const showcaseSpec = useMemo(
    () =>
      resolveDeclarativeShowcaseScene({
        topologyId,
        sceneName,
        siteName: document?.platform?.siteName,
        packId: scenePackId,
        glbObjectKey: document?.platform?.glb?.objectKey,
        glbFileName: document?.platform?.glb?.fileName,
        glbUrl: document?.platform?.glb?.url,
        fallbackModelUrl: modelUrl,
      }),
    [
      topologyId,
      sceneName,
      document?.platform?.siteName,
      scenePackId,
      document?.platform?.glb?.objectKey,
      document?.platform?.glb?.fileName,
      document?.platform?.glb?.url,
      modelUrl,
    ],
  );
  const defaultJumpTarget =
    jumpLinks.flatMap((link) => link.targets)[0] ??
    (showcaseSpec.kind === "sx5h-campus"
      ? {
          topologyId: "7b24b900-ef37-11f1-ab10-4ba0b32640cd",
          label: "医院 · 10号楼地下冷热源机房",
        }
      : showcaseSpec.kind === "sx5h-basement"
        ? {
            topologyId: "7eb44bf0-ef85-11f1-ab10-4ba0b32640cd",
            label: "医院 · 全院区总览",
          }
        : null);
  const cockpitSceneMeta = useMemo<CockpitSceneMeta>(() => ({
    sceneId: topologyId || "",
    title: sceneName,
    platformTitle: "智慧冷热源数字孪生总控平台",
    siteId: document?.platform?.siteId,
    scopeType: "site",
    scopeLabel: document?.platform?.siteName || sceneName,
    customerId: customerId || undefined,
    hasBackNav: urlTrail.length > 0 || crumbs.length > 1,
    weatherText: (showcaseSpec.kind === "tianjiao-chiller" || document?.platform?.siteName?.includes("天骄科技园"))
      ? "晴 · 15.2°C"
      : weatherPlace.place || "实时遥测在线",
    wsOnline: true,
  }), [topologyId, sceneName, document?.platform?.siteId, document?.platform?.siteName, customerId, urlTrail.length, crumbs.length, weatherPlace.place, showcaseSpec.kind]);
  const handleCockpitSceneCommand = useCallback((cmd: string, extra?: Record<string, unknown>) => {
    if (cmd === "back-nav") {
      if (urlTrail.length > 0) {
        const prev = urlTrail[urlTrail.length - 1];
        if (prev) {
          const restParam = serializeScreenTrail(urlTrail.slice(0, -1));
          if (prev.kind === "2d") {
            nav(`${routes.twinHmiRuntime(prev.id)}${restParam ? `?trail=${restParam}` : ""}`);
            return;
          }
          if (crumbs.some((item) => item.topologyId === prev.id)) {
            goToCrumb(prev.id, restParam || undefined);
          } else {
            nav(`${routes.twinRuntime(prev.id)}${restParam ? `?trail=${restParam}` : ""}`);
          }
          return;
        }
      }
      const parent = crumbs.length > 1 ? crumbs[crumbs.length - 2] : undefined;
      if (parent) goToCrumb(parent.topologyId);
      else nav(customerScopePath(customerId));
      return;
    }
    if (cmd === "toggle-pure-scene") {
      setPureScene((value) => !value);
      return;
    }
    if (cmd === "open-manual") {
      setManualOpen(true);
      return;
    }
    if (cmd === "focus-device") {
      const id = typeof extra?.deviceId === "string" ? extra.deviceId : "";
      if (id) select(id, typeof extra?.deviceName === "string" ? extra.deviceName : id);
    }
  }, [crumbs, customerId, goToCrumb, nav, select, urlTrail]);
  const enterSceneDesigner = useCallback(() => {
    const params = new URLSearchParams(location.search);
    params.set("mode", "design");
    if (topologyId) params.set("sceneId", topologyId);
    nav(`${location.pathname}?${params.toString()}`);
  }, [location.pathname, location.search, nav, topologyId]);

  return (
    <HudSkinProvider enabled>
      <div className={`${styles.shell} ${styles.shellHud}`} data-ngx-hud="on" data-testid="runtime-shell">
        <CockpitBigScreenHud
          sceneTitle={sceneName}
          customerId={customerId}
          role={role}
          authority={authority}
          username={username}
          roleProfile={roleProfile}
          sceneMeta={cockpitSceneMeta}
          onSceneCommand={handleCockpitSceneCommand}
          onNavigate={(path) => nav(path)}
          showSceneDesigner={canDesignProjectScene(role) && Boolean(topologyId)}
          onEnterSceneDesigner={enterSceneDesigner}
          onLogout={() => void logout().then(() => redirectToPlatformEntry())}
        />
        <div
          className={styles.body}
          data-subscribed={deviceIds.length}
          data-scope-devices={scopeDevices.length}
        >
          {showNoDataHint ? (
            <div
              className={styles.noDataHint}
              data-testid="no-data-hint"
              data-has-telemetry={String(hasTelemetry)}
              role="status"
            >
              <span>
                还没有收到设备数据（网关未上报）。画面上的卡片位是配置好的，
                缺的是数据 —— 不是页面缺内容。
              </span>
            </div>
          ) : null}
          <div className={styles.view}>
            <ShowcaseViewport
              mode="runtime"
              showEngineControls={false}
              sceneSpec={showcaseSpec}
              devices={devices}
              latest={latest}
              selectedNode={selectedNode}
              pureScene={pureScene}
              onTogglePureScene={() => setPureScene((v) => !v)}
              hudFramed={!pureScene && Boolean(effectiveWidgets?.widgets?.length)}
              hasBottomCards={
                !pureScene &&
                Boolean(effectiveWidgets?.widgets?.some((w) => (w.y ?? 0) >= 68))
              }
              onHudVeilChange={setHudVeiled}
              portalTarget={defaultJumpTarget}
              onEnterPortal={(tid, lbl, focusNode) => enterTopology(tid, lbl, focusNode)}
              hideEquipmentDetail={Boolean(selectedDetailDevice)}
              onSelectNode={(nodeName, entityId) => {
                if (!nodeName) {
                  select(null, null);
                  return;
                }
                select(entityId ?? nodeName, nodeName);
              }}
            />
            {selectedDetailDevice && !pureScene ? (
              <DeviceDetailView
                device={selectedDetailDevice}
                latest={latest}
                siteId={document?.platform?.siteId}
                sceneId={topologyId}
                linkedScreens={linkedScreens}
                onOpenLinkedScreen={openLinkedScreen}
                onClose={() => select(null, null)}
              />
            ) : !pureScene && linkedScreens.length > 0 ? (
              <aside className={styles.linkedJumpDock} data-testid="spatial-linked-screens" aria-label="节点关联大屏">
                <div className={styles.linkedJumpHeader}>
                  <strong>{selectionOwners[0]?.name || selectedNode || "当前选中节点"} · 关联大屏</strong>
                  <button type="button" onClick={() => select(null, null)} aria-label="关闭关联大屏">×</button>
                </div>
                {linkedScreens.map((target) => (
                  <button
                    key={`${target.kind}:${target.id}`}
                    type="button"
                    className={styles.linkedJumpBtn}
                    data-testid={`spatial-linked-screen-${target.kind}`}
                    onClick={() => openLinkedScreen(target)}
                  >
                    <span>
                      <em>{target.kind === "2d" ? "2D 工艺组态" : "3D 孪生场景"} · {target.source === "direct" ? "直接绑定" : "空间关联"}</em>
                      <b>{target.title}</b>
                    </span>
                    <strong>进入 →</strong>
                  </button>
                ))}
              </aside>
            ) : null}
            <ViewportFrame variant="hud" />
            {!pureScene ? (
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  pointerEvents: "none",
                  /* 设备详情弹在正中，外围总览卡片稍微暗下去但保留 */
                  opacity: hudVeiled ? 0 : selectedDetailDevice ? 0.55 : 1,
                  transition: "opacity 0.35s ease",
                  zIndex: 8,
                }}
              >
                <WidgetOverlay
                  layout={effectiveWidgets}
                  onScopeDevicesChange={setScopeDevices}
                  surface="runtime"
                  readOnly
                  hideTitleCard
                  showDraftMark={surface.showDraftMark}
                  role={role}
                  widgetsSource={persistence.widgetsSource}
                  sceneTitle={sceneName}
                  bindings={effectiveBindings}
                  devices={devices}
                  hmi={hmi}
                  selectedNode={selectedNode}
                  selectedEntityId={selectedEntityId}
                  platform={document.platform}
                  focusWidgetId={focusWidgetId}
                  onConsumeFocus={() => setFocusWidgetId(null)}
                  onWidgetAction={handleWidgetAction}
                  pendingWidgetActionId={pendingWidgetActionId}
                  widgetActionMessage={widgetActionMessage}
                  widgetActionProgress={widgetActionProgress}
                  widgetPatrolPlayback={widgetPatrolPlayback}
                  onExitDeviceFocus={() => {
                    select(null, null);
                  }}
                />
              </div>
            ) : null}
            {choices && choices.length > 1 ? (
              <div className={styles.chooser} role="dialog" aria-label="选择要进入的场景">
                <div className={styles.chooserTitle}>选择要进入的场景</div>
                {choices.map((item) => (
                  <button
                    type="button"
                    key={item.topologyId}
                    className={styles.chooserItem}
                    onClick={() => enterTopology(item.topologyId, visibleSceneLabel(item.label, undefined, item.topologyId))}
                  >
                    {visibleSceneLabel(item.label, undefined, item.topologyId)}
                  </button>
                ))}
                <button type="button" className={styles.chooserCancel} onClick={() => setChoices(null)}>
                  取消
                </button>
              </div>
            ) : null}
          </div>
        </div>
        {warpOverlay ? (
          <SciFiSceneTransition
            phase={warpOverlay.phase}
            targetName={warpOverlay.targetName}
            direction={warpOverlay.direction}
            animationId={warpOverlay.animationId}
            startedAt={warpOverlay.startedAt}
            durationMs={warpOverlay.durationMs}
            onComplete={handleWarpComplete}
          />
        ) : null}
        <UnitManualDrawer open={manualOpen} onClose={() => setManualOpen(false)} />
      </div>
    </HudSkinProvider>
  );
}
