import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { parseHmiGlb } from "@idt/engine-adapter";
import {
  decideObjectClick,
  getConnectedGuardClient,
  getGuardStatus,
  getProviderKind,
  resolveSceneJumps,
  type SceneJumpLink,
  type SceneJumpTarget,
} from "@idt/data-adapter";
import { ShowcaseViewport } from "../../engine/showcase/ShowcaseViewport";
import { resolveDeclarativeShowcaseScene } from "../../engine/showcase/declarative-scenes";
import { WidgetOverlay, hasSummaryCard } from "../scene-widgets/WidgetOverlay";
import { screenHasAnyTelemetry } from "../scene-widgets/widget-values";
import { EngineManager, type HvacZonePreset, type PipeLookMode } from "../../engine/core/EngineManager";
import { getAsset, readAssetBuffer, resolveAssetUrl } from "../../services/asset/assetService";
import {
  SX5H_CAMPUS_INSTANCE_ID,
  SX5H_CHILLER_INSTANCE_ID,
  buildRationalizedSceneWidgets,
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
import { isControlDrawerOpen, isControlOrScreenPart, resolveSelectableNode } from "../../utils/selectable-node";
import { visibleSceneLabel } from "../../services/scene/scene-label";
import { routes } from "../../constants/routes";
import { customerScopePath } from "../../auth/access";
import { useAuthSession } from "../../auth/AuthSession";
import { HudSkinProvider } from "../../theme/HudSkin";
import { sceneSurfaceChrome } from "./runtime-surface";
import { RuntimeChrome } from "./RuntimeChrome";
import {
  fetchRemoteTransitionConfig,
  readCachedTransitionConfig,
} from "../../services/transition/transition-registry";
import {
  SciFiSceneTransition,
  consumePendingSciFiWarp,
  writePendingSciFiWarp,
  type SciFiTransitionDirection,
  type SciFiTransitionPhase,
} from "./SciFiSceneTransition";
import { UnitManualDrawer } from "./UnitManualDrawer";
import { useWeatherPlace } from "./useWeatherPlace";
import { ViewportFrame } from "./ViewportFrame";
import { SceneContextRail } from "./SceneContextRail";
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
  const { role, logout, customerId: sessionCustomerId } = useAuthSession();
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
  const [fullscreen, setFullscreen] = useState(false);
  const [pureScene, setPureScene] = useState(false);
  const [hudVeiled, setHudVeiled] = useState(false);
  const [pinnedDrawer, setPinnedDrawer] = useState(false);
  const [choices, setChoices] = useState<SceneJumpTarget[] | null>(null);
  const [focusWidgetId, setFocusWidgetId] = useState<string | null>(null);
  const [jumpLinks, setJumpLinks] = useState<SceneJumpLink[]>([]);
  const [manualOpen, setManualOpen] = useState(false);
  const [pipeLook, setPipeLook] = useState<PipeLookMode>("solid");
  const [flowEnabled, setFlowEnabled] = useState(true);
  const [activeZone, setActiveZone] = useState<HvacZonePreset>("overview");
  const [isolatedNode, setIsolatedNode] = useState<string | null>(null);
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
  const isCampusScene = Boolean(
    scenePackId === "campus-daynight-v1" ||
      (!scenePackId &&
        (topologyId === SX5H_CAMPUS_INSTANCE_ID ||
          (/院区|医院/i.test(sceneName) && !/机柜|机组/i.test(sceneName)))),
  );
  const isChillerScene = Boolean(
    scenePackId === "hvac-hud-v1" ||
      (!scenePackId &&
        (topologyId === SX5H_CHILLER_INSTANCE_ID ||
          (/机柜|机组|热泵/i.test(sceneName) && !/院区总览/i.test(sceneName)))),
  );

  const sceneNameRef = useRef(sceneName);
  sceneNameRef.current = sceneName;
  const handleWarpComplete = useCallback(() => setWarpOverlay(null), []);

  useEffect(() => {
    void fetchRemoteTransitionConfig();
    return () => {
      if (warpTimerRef.current) clearTimeout(warpTimerRef.current);
    };
  }, []);

  /* 切换场景时重置管道三态、水流开关与单体隔离状态 */
  useEffect(() => {
    setPipeLook("solid");
    setFlowEnabled(true);
    setActiveZone("overview");
    setIsolatedNode(null);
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
    if (!incoming) return;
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
  }, [document?.rootAssetId, setHmi]);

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
    if (!hmi || devices.length === 0) return document?.bindings ?? [];
    return autoBindHmiSchemaToDevices({
      hmi,
      devices,
      siteAssetId: document?.platform?.siteId,
    });
  }, [document?.bindings, document?.platform?.siteId, hmi, devices]);

  const effectiveWidgets = useMemo(() => {
    if (sceneWidgets?.widgets && sceneWidgets.widgets.length > 0) return sceneWidgets;
    const siteId = document?.platform?.siteId || "asset-park-001";
    const siteName = document?.platform?.siteName || "医院";
    return buildRationalizedSceneWidgets(isCampusScene ? "campus" : "chiller", {
      siteId,
      siteName,
      topologyId: topologyId || SX5H_CHILLER_INSTANCE_ID,
      topologyName: sceneName,
      devices,
    });
  }, [sceneWidgets, document?.platform?.siteId, document?.platform?.siteName, isCampusScene, topologyId, sceneName, devices]);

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

  const resolveNode = (raw: string | null) => resolveSelectableNode(hmi, document, raw);
  const drawerOpen = isControlDrawerOpen(selectedNode, pinnedDrawer);

  const navState = customerId ? readSceneNav(customerId) : null;
  const crumbs = navState?.path?.length ? navState.path : topologyId ? [{ topologyId, name: sceneName }] : [];

  if (!document) return null;

  const guardStatus = getGuardStatus();
  const platformConnected = guardStatus.connected && getProviderKind() === "guard";
  const dataLabel = platformConnected ? "" : "未连接平台";

  const triggerSciFiTransition = (
    nextId: string,
    nextName: string,
    direction: SciFiTransitionDirection,
    focusNodeName?: string | null,
    onNavigate?: () => void,
  ) => {
    if (!nextId || nextId === topologyId) return;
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

  const enterTopology = (nextId: string, nextName: string, focusNode?: string | null) => {
    setChoices(null);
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
      nav(routes.twinRuntime(nextId));
    });
  };

  const goToCrumb = (id: string) => {
    if (!customerId || id === topologyId) return;
    const current = readSceneNav(customerId);
    const targetCrumb = current?.path.find((item) => item.topologyId === id);
    const targetLabel = targetCrumb?.name || "医院 · 院区冷热源总览";
    triggerSciFiTransition(id, targetLabel, "return", null, () => {
      if (current) {
        const result = returnToSceneNav(current, id);
        if (result) {
          writeSceneNav(result.state);
          if (result.restore) writeSceneNavRestore(result.restore);
        }
      }
      nav(routes.twinRuntime(id));
    });
  };

  /*
   * 下钻 / 返回按钮（2026-12-04 重写）。
   *
   * <h3>为什么不再按场景类型分支</h3>
   *
   * <p>旧写法是「`isCampusScene` → 下钻，`isChillerScene` → 返回」：
   * 两个布尔都是 false 时按钮直接消失（天骄那两屏就是这个情况，见上方注释）。
   *
   * <h3>现在按「有没有数据」判</h3>
   *
   * <ul>
   *   <li>有配置的下钻跳转（`jumpLinks` 非空）→ 下钻按钮。
   *       目标从平台数据里取，不写任何 id。</li>
   *   <li>有上级面包屑（`crumbs.length > 1`）→ 返回按钮。</li>
   * </ul>
   *
   * <p>这比「先猜场景类型、再按类型写死目标 id」稳：换一个客户、
   * 换一套场景名、多一层下钻，都不需要改代码。
   *
   * <p>注意：**不配反向跳转**。后端拒绝环形（`跳转不能形成环`），
   * 返回本来就该走导航栈。
   */
  const portalJumpConfig = (() => {
    const jumpTarget = jumpLinks.flatMap((link) => link.targets)[0];
    if (jumpTarget) {
      return {
        label: `🌀 ${jumpTarget.label || "进入下级场景"}`,
        run: () => enterTopology(jumpTarget.topologyId, jumpTarget.label, null),
      };
    }
    const parentCrumb = crumbs.length > 1 ? crumbs[crumbs.length - 2] : null;
    if (parentCrumb) {
      return {
        label: `🏛 返回 ${parentCrumb.name || "上级场景"}`,
        run: () => goToCrumb(parentCrumb.topologyId),
      };
    }
    return null;
  })();

  const chillerToolbar = isChillerScene
    ? {
        pipeLook,
        onChangePipeLook: (mode: PipeLookMode) => {
          setPipeLook(mode);
          EngineManager.instance.setPipeLook(mode);
        },
        flowEnabled,
        onToggleFlow: () => {
          const next = !flowEnabled;
          setFlowEnabled(next);
          EngineManager.instance.setFlowMasterEnabled(next);
        },
        activeZone,
        onSelectZone: (zone: HvacZonePreset) => {
          setActiveZone(zone);
          setIsolatedNode(null);
          EngineManager.instance.focusZonePreset(zone);
        },
        canIsolate: Boolean(selectedNode),
        isolatedNode,
        onToggleIsolate: () => {
          if (isolatedNode) {
            setIsolatedNode(null);
            EngineManager.instance.setIsolatedNode(null);
          } else if (selectedNode) {
            setIsolatedNode(selectedNode);
            EngineManager.instance.setIsolatedNode(selectedNode);
          }
        },
      }
    : null;

  const crumbNodes = (
    <>
      {crumbs.map((item, index) => (
        <span key={item.topologyId}>
          {index > 0 ? <span className={styles.sep}>/</span> : null}
          {index === crumbs.length - 1 ? (
            <b>{item.name}</b>
          ) : (
            <button type="button" className={styles.crumbBtn} onClick={() => goToCrumb(item.topologyId)}>
              {item.name}
            </button>
          )}
        </span>
      ))}
    </>
  );

  const showcaseSpec = resolveDeclarativeShowcaseScene({
    topologyId,
    sceneName,
    siteName: document?.platform?.siteName,
    packId: scenePackId,
    glbFileName: document?.platform?.glb?.fileName,
    glbUrl: document?.platform?.glb?.url,
    fallbackModelUrl: modelUrl,
  });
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
  void chillerToolbar;
  void drawerOpen;
  void resolveNode;
  void isControlOrScreenPart;
  void decideObjectClick;
  void resolveSceneEntity;

  return (
    <HudSkinProvider enabled>
      <div className={styles.shell} data-ngx-hud="on" data-testid="runtime-shell">
        <RuntimeChrome
          crumbs={crumbNodes}
          dataLabel={dataLabel}
          showDataLabel={Boolean(dataLabel)}
          modeLabel={pureScene ? "展示视图" : "运维运行"}
          modeTone={pureScene ? "showcase" : "ops"}
          telemetryLabel={platformConnected ? (hasTelemetry ? "实时在线" : "暂无测点") : "未接入平台"}
          telemetryTone={platformConnected ? (hasTelemetry ? "live" : "offline") : "offline"}
          permissionLabel={role === "tenant" ? "项目管理" : "仅监测"}
          onToggleShowcase={() => setPureScene((value) => !value)}
          weatherPlace={weatherPlace.place}
          weatherPlaceSource={weatherPlace.source}
          latest={latest}
          portalJumpLabel={
            portalJumpConfig?.label ??
            (defaultJumpTarget ? `🌀 ${defaultJumpTarget.label}` : null)
          }
          onPortalJump={
            portalJumpConfig?.run ??
            (defaultJumpTarget
              ? () => enterTopology(defaultJumpTarget.topologyId, defaultJumpTarget.label, "10号住院楼")
              : undefined)
          }
          showManualButton={isChillerScene}
          onOpenManual={() => setManualOpen(true)}
          chillerToolbar={chillerToolbar}
          showReturnToStudio={surface.showReturnToStudio}
          onReturnToStudio={() => nav(customerScopePath(customerId))}
          showLogout={surface.showLogout}
          onLogout={() => void logout().then(() => nav(routes.login, { replace: true }))}
          showThemeToggle={false}
          fullscreen={fullscreen}
          onToggleFullscreen={() => setFullscreen((value) => !value)}
          onOverview={() => {
            setIsolatedNode(null);
            setActiveZone("overview");
            const summary = hasSummaryCard(effectiveWidgets?.widgets ?? []);
            if (summary) setFocusWidgetId(summary.id);
          }}
        />
        <div
          className={`${styles.body} ${fullscreen ? styles.full : ""}`}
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
              onSelectNode={(nodeName, entityId) => {
                if (!nodeName) {
                  select(null, null);
                  return;
                }
                select(entityId ?? nodeName, nodeName);
              }}
            />
            <SceneContextRail
              sceneName={sceneName}
              devices={devices}
              bindings={effectiveBindings}
              selectedNode={selectedNode}
              onSelectDevice={(device) => {
                const binding = effectiveBindings.find((item) => item.deviceId === device.id);
                const entity = resolveSceneEntity(document, binding?.sceneEntityId ?? device.id);
                const nodeName = entity?.nodeName ?? binding?.sceneEntityId ?? device.name;
                select(entity?.id ?? binding?.sceneEntityId ?? device.id, nodeName);
                if (nodeName) EngineManager.instance.focusNode(nodeName);
              }}
            />
            <ViewportFrame variant="hud" />
            {!pureScene ? (
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  pointerEvents: "none",
                  opacity: hudVeiled ? 0 : 1,
                  transition: "opacity 0.55s ease",
                  zIndex: 8,
                }}
              >
                <WidgetOverlay
                  layout={effectiveWidgets}
                  onScopeDevicesChange={setScopeDevices}
                  surface="runtime"
                  readOnly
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
                  onExitDeviceFocus={() => {
                    if (isolatedNode) {
                      setIsolatedNode(null);
                    }
                    select(null, null);
                    setPinnedDrawer(false);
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
