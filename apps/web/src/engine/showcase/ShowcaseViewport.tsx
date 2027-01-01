import { TbInput } from "@/components/TbFields";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Device, TelemetryRecord } from "@idt/shared-types";
import {
  executeControlledReset,
  executeControlledSwitch,
  isValidPlatformUuid,
} from "../../features/hmi-editor/api/platform";
import { getAdoptedRoleProfile } from "../../auth/adopt-session-from-url";
import { platformAuthedFetch } from "../../auth/platform-token-refresh";
import type { AuthHeadersConfig } from "../../core/vfsClient";
import { useStudioBusStore } from "../../stores/useStudioBusStore";
import { assetUrl } from "../../config/asset-base";
import {
  CANVAS_ENV_THEMES,
  WebGLGlbRenderer,
  mat4Invert,
  mat4LookAt,
  mat4Mul,
  mat4Perspective,
  projectPoint,
  rayIntersectsAABB,
  screenToWorldRay,
} from "./webgl-glb-renderer";
import {
  CLEAR_WEATHER_FALLBACK,
  GEO_PERIOD_LIST,
  GeoAtmosphereController,
  WEATHER_BY_ID,
  WEATHER_PRESETS,
  fetchOpenMeteoWeather,
  formatMinutesHHMM,
  type GeoPeriodId,
  type LiveWeatherFeed,
} from "./geo-atmosphere";
import type { ShowcaseSceneSpec } from "./declarative-scenes";
import styles from "./ShowcaseViewport.module.css";

const STATUS_BADGE_META: Record<string, { label: string; color: string; bg: string }> = {
  running: { label: "运行", color: "#4ade80", bg: "rgba(34,197,94,0.18)" },
  standby: { label: "备用", color: "#6ee7b7", bg: "rgba(16,185,129,0.16)" },
  idle: { label: "停止", color: "#94a3b8", bg: "rgba(100,116,139,0.20)" },
  offline: { label: "通讯离线", color: "#94a3b8", bg: "rgba(100,116,139,0.24)" },
  maint: { label: "检修", color: "#fbbf24", bg: "rgba(245,158,11,0.20)" },
  alarm: { label: "报警", color: "#fb923c", bg: "rgba(249,115,22,0.22)" },
  fault: { label: "故障", color: "#f87171", bg: "rgba(239,68,68,0.26)" },
  unknown: { label: "待同步", color: "#64748b", bg: "rgba(71,85,105,0.18)" },
};

export interface ShowcaseFreshnessPolicy {
  realtimeSec: number;
  envSec: number;
  meterSec: number;
}

interface FloorRowItem {
  levelKey: string;
  label: string;
  elevText: string;
  min: [number, number, number];
  max: [number, number, number];
  isPortal?: boolean;
}

interface LabelRenderItem {
  key: string;
  x: number;
  y: number;
  shortLbl: string;
  isCampus: boolean;
  isKey?: boolean;
  isSelected?: boolean;
  isFault?: boolean;
  isAlarm?: boolean;
  dotColor?: string;
  metaText?: string;
}

interface FloorBadgeRenderItem {
  levelKey: string;
  bldgNode: string;
  x: number;
  y: number;
  active: boolean;
  isPortal: boolean;
}

interface CampusChoreoState {
  active: boolean;
  readyMs: number | null;
  startPose: { yaw: number; pitch: number; dist: number; tx: number; ty: number; tz: number };
  endPose: { yaw: number; pitch: number; dist: number; tx: number; ty: number; tz: number };
  hudUnveiled: boolean;
}

export interface ShowcaseViewportProps {
  mode?: "runtime" | "studio";
  sceneSpec: ShowcaseSceneSpec;
  devices: Device[];
  latest: Record<string, TelemetryRecord> | Map<string, TelemetryRecord>;
  freshnessPolicy?: ShowcaseFreshnessPolicy | null;
  selectedNode?: string | null;
  pureScene?: boolean;
  onTogglePureScene?: () => void;
  hudFramed?: boolean;
  hasBottomCards?: boolean;
  /** 运行态使用固定场景菜单时隐藏引擎调试控件，设计态仍保留它们。 */
  showEngineControls?: boolean;
  onHudVeilChange?: (veiled: boolean) => void;
  onLoadedNodes?: (nodeNames: string[]) => void;
  portalTarget?: { topologyId: string; label: string } | null;
  onEnterPortal?: (topologyId: string, label: string, nodeName?: string | null) => void;
  onSelectNode?: (nodeName: string | null, entityId?: string | null) => void;
  /** 运行态由 TianjiaoDeviceInspector 接管设备详情时，隐藏引擎内置的精简卡片。 */
  hideEquipmentDetail?: boolean;
  /** 当前运行态绑定的项目空间，用于服务端设备范围校验。 */
  controlScopeId?: string;
  children?: ReactNode;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep01(v: number): number {
  const t = clamp01(v);
  return t * t * (3 - 2 * t);
}

function readRecord(
  latest: Record<string, TelemetryRecord> | Map<string, TelemetryRecord>,
  deviceId?: string | null,
): { values: Record<string, any>; lastTs: number } | null {
  if (!deviceId) return null;
  const out: Record<string, any> = {};
  let lastTs = 0;
  const prefix = `${deviceId}:`;
  const pushRow = (k: string, raw: any) => {
    if (raw && typeof raw === "object" && "value" in raw) {
      if (raw.value === null || raw.value === undefined || String(raw.value).trim() === "") return;
      out[k] = raw.value;
      const ts = Number(raw.timestamp ?? raw.ts ?? 0);
      if (Number.isFinite(ts) && ts > 1e11) lastTs = Math.max(lastTs, ts);
    } else if (raw !== null && raw !== undefined && String(raw).trim() !== "") {
      out[k] = raw;
    }
  };
  if (latest instanceof Map) {
    const direct = latest.get(deviceId);
    if (direct && typeof direct === "object") {
      const vals = (direct as any).values ?? direct;
      if (vals && typeof vals === "object") {
        for (const [k, v] of Object.entries(vals)) pushRow(k, v);
      }
    }
    for (const [k, row] of latest.entries()) {
      if (k.startsWith(prefix)) pushRow(k.slice(prefix.length), row);
    }
  } else if (latest && typeof latest === "object") {
    const direct = latest[deviceId];
    if (direct && typeof direct === "object") {
      const vals = (direct as any).values ?? direct;
      if (vals && typeof vals === "object") {
        for (const [k, v] of Object.entries(vals)) pushRow(k, v);
      }
    }
    for (const [k, row] of Object.entries(latest)) {
      if (k.startsWith(prefix)) pushRow(k.slice(prefix.length), row);
    }
  }
  return Object.keys(out).length > 0 ? { values: out, lastTs } : null;
}

function thresholdMsForShowcaseDevice(dev: Device | undefined, policy?: ShowcaseFreshnessPolicy | null): number {
  const sig = `${dev?.type ?? ""} ${dev?.name ?? ""} ${dev?.label ?? ""}`.toLowerCase();
  if (/电表|电能|热量表|冷量表|能量表|meter/.test(sig)) return (policy?.meterSec ?? 3600) * 1000;
  if (/气象|温湿度|环境|室外|sensor/.test(sig)) return (policy?.envSec ?? 600) * 1000;
  return (policy?.realtimeSec ?? 90) * 1000;
}

function evaluateVisualStatus(
  tele: Record<string, any> | null,
  fallbackStatus = "unknown",
  manualOverride?: string | null,
  freshness?: { lastTs: number; limitMs: number; nowMs: number } | null,
) {
  if (manualOverride && STATUS_BADGE_META[manualOverride]) {
    const k = manualOverride;
    return {
      isFault: k === "fault" || k === "alarm",
      isAlarm: k === "alarm",
      isMaint: k === "maint",
      isRun: k === "running",
      statusKey: k,
      faultCode: k === "fault" ? "RT823" : k === "alarm" ? "WP804" : "",
    };
  }
  if (!tele) {
    const k = fallbackStatus === "unknown" || fallbackStatus === "offline" || fallbackStatus === "idle"
      ? fallbackStatus : "unknown";
    return {
      isFault: false,
      isAlarm: false,
      isMaint: false,
      isRun: false,
      statusKey: k,
      faultCode: "",
    };
  }
  if (freshness && freshness.lastTs > 0 && freshness.nowMs - freshness.lastTs > freshness.limitMs) {
    return {
      isFault: false,
      isAlarm: false,
      isMaint: false,
      isRun: false,
      statusKey: "offline",
      faultCode: "",
    };
  }
  const hasUnitSw = tele.unit_switch !== undefined && tele.unit_switch !== null && String(tele.unit_switch).trim() !== "";
  const rawCodeUpper = String(tele.alarm_code ?? "").trim().toUpperCase();
  if (
    hasUnitSw &&
    Number(tele.unit_switch) === 0 &&
    !(tele.running === true || tele.running === "true" || Number(tele.running) === 1) &&
    !(tele.alarm_lock === true || tele.alarm_lock === "true" || Number(tele.alarm_lock) === 1) &&
    Number(tele.sys_run_state ?? tele.unit_status) !== 8 &&
    (!rawCodeUpper || rawCodeUpper === "NONE" || rawCodeUpper === "0" || rawCodeUpper.startsWith("PLC_FLT_") || rawCodeUpper.startsWith("CARRIER_"))
  ) {
    return {
      isFault: false,
      isAlarm: false,
      isMaint: false,
      isRun: false,
      statusKey: "idle",
      faultCode: "",
    };
  }
  const rt = typeof tele.runtime_status === "string" ? tele.runtime_status.trim().toLowerCase() : "";
  const rawCode = tele.alarm_code && tele.alarm_code !== "NONE" && tele.alarm_code !== "0" ? String(tele.alarm_code) : "";
  const sysSt = Number(tele.sys_run_state ?? tele.unit_status);
  const faultLvl = Number(tele.sys_fault_level ?? tele.system_fault ?? 0);
  if (["idle", "running", "fault", "alarm", "maint", "standby"].includes(rt)) {
    const isHardFault = rt === "fault" || Boolean(rawCode);
    const isMinorAlarm = rt === "alarm" && !isHardFault;
    return {
      isFault: isHardFault || isMinorAlarm,
      isAlarm: isMinorAlarm,
      isMaint: rt === "maint",
      isRun: rt === "running",
      statusKey: isHardFault ? "fault" : rt,
      faultCode: rawCode || (isHardFault ? "FAULT" : isMinorAlarm ? "ALARM" : ""),
    };
  }
  const isMaint = sysSt === 6 || sysSt === 9 || Boolean(tele.maintenance_mode);
  const isHardFault = Boolean(tele.alarm_active && faultLvl >= 2) || sysSt === 8 || faultLvl >= 2 || Boolean(rawCode);
  const isMinorAlarm = !isHardFault && (sysSt === 7 || faultLvl === 1 || Boolean(tele.alarm_active));
  if (isHardFault || isMinorAlarm || isMaint) {
    const k = isHardFault ? "fault" : isMinorAlarm ? "alarm" : "maint";
    return {
      isFault: isHardFault || isMinorAlarm,
      isAlarm: isMinorAlarm,
      isMaint,
      isRun: false,
      statusKey: k,
      faultCode: rawCode || (isHardFault ? "FAULT" : isMinorAlarm ? "ALARM" : ""),
    };
  }
  const hasExplicit = tele.running !== undefined || tele.switch_state !== undefined || Number.isFinite(sysSt);
  if (!hasExplicit) {
    const k = fallbackStatus === "offline" || fallbackStatus === "idle" ? fallbackStatus : "unknown";
    return { isFault: false, isAlarm: false, isMaint: false, isRun: false, statusKey: k, faultCode: "" };
  }
  const runBool = tele.running !== undefined ? Boolean(Number(tele.running) || tele.running === true) : Boolean(Number(tele.switch_state));
  const isRun = (tele.running !== undefined || tele.switch_state !== undefined ? runBool : true) && ![0, 1, 4, 6, 7, 8, 9].includes(sysSt);
  const isStandby = !isRun && sysSt === 4;
  return {
    isFault: false,
    isAlarm: false,
    isMaint: false,
    isRun,
    statusKey: isRun ? "running" : isStandby ? "standby" : "idle",
    faultCode: "",
  };
}

export function ShowcaseViewport({
  mode = "runtime",
  sceneSpec,
  devices,
  latest,
  freshnessPolicy,
  selectedNode,
  pureScene = false,
  onTogglePureScene,
  hudFramed,
  hasBottomCards,
  showEngineControls = true,
  onHudVeilChange,
  onLoadedNodes,
  portalTarget,
  onEnterPortal,
  onSelectNode,
  hideEquipmentDetail = false,
  controlScopeId,
  children,
}: ShowcaseViewportProps) {
  const auth = useStudioBusStore((s) => s.auth as AuthHeadersConfig);
  const isCampusScene = Boolean(sceneSpec.campusEnv);
  const effectiveHudFramed = hudFramed ?? !pureScene;
  const effectiveBottomCards = hasBottomCards ?? (!pureScene && !isCampusScene);

  const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const hudCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<WebGLGlbRenderer | null>(null);
  const atmCtrlRef = useRef(new GeoAtmosphereController());

  // Weather & Time-of-Day state
  const [outdoorSkyActive, setOutdoorSkyActive] = useState<boolean>(() => Boolean(sceneSpec.campusEnv?.geoSkyEnabled));
  const [wxMenuOpen, setWxMenuOpen] = useState(false);
  const [manualPeriod, setManualPeriod] = useState<GeoPeriodId | null>("白天");
  const [manualSolarMinutes, setManualSolarMinutes] = useState<number | null>(null);
  const [manualWeatherId, setManualWeatherId] = useState<string | null>("clear");
  const [manualWindScale, setManualWindScale] = useState<number | null>(null);
  const [boundaryGlow, setBoundaryGlow] = useState<"off" | "weak" | "mid" | "strong">("strong");
  const [liveFeed, setLiveFeed] = useState<LiveWeatherFeed | null>(null);
  const forceLightningRef = useRef<number | null>(null);

  // Scene visual & interaction state
  const [canvasTheme, setCanvasTheme] = useState<string>(
    () => sceneSpec.plantEnv?.defaultTheme || (isCampusScene ? "dawn" : "industrial-dark"),
  );
  const [pipeLook, setPipeLook] = useState<"solid" | "glass" | "cut">("solid");
  const [pipeFlowEnabled, setPipeFlowEnabled] = useState(true);
  const [showPipes, setShowPipes] = useState(true);
  const [hasPipes, setHasPipes] = useState(!isCampusScene);
  const [hiddenPipeMedia, setHiddenPipeMedia] = useState<Set<string>>(() => new Set());
  const [autoRotate, setAutoRotate] = useState(false);
  const [labelsVisible, setLabelsVisible] = useState(true);
  const [activePresetId, setActivePresetId] = useState<string>(() => sceneSpec.viewPresets[0]?.id || "overview");
  const [isolatedKey, setIsolatedKey] = useState<string | null>(null);
  const [selectedNodeKey, setSelectedNodeKey] = useState<string | null>(selectedNode ?? null);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [manualStatusMap, setManualStatusMap] = useState<Record<string, string>>({});
  const [rpcBusy, setRpcBusy] = useState(false);
  const [rpcToast, setRpcToast] = useState<string | null>(null);

  // Panels & Overlays
  const [directoryOpen, setDirectoryOpen] = useState(false);
  const [dirCategory, setDirCategory] = useState("all");
  const [dirSearch, setDirSearch] = useState("");
  const [legendOpen, setLegendOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [floorPanel, setFloorPanel] = useState<{
    nodeName: string;
    title: string;
    floorsLabel: string;
    usage: string;
    levelKey: string | null;
    rows: FloorRowItem[];
    hasPortal: boolean;
  } | null>(null);

  // Loader & Projected Labels state
  const [loaderProgress, setLoaderProgress] = useState<{
    active: boolean;
    mode: "campus" | "plant";
    pct: number;
    status: string;
  }>({ active: true, mode: isCampusScene ? "campus" : "plant", pct: 6, status: "正在初始化三维渲染引擎…" });
  const [fpsText, setFpsText] = useState("60 FPS");
  const [projectedLabels, setProjectedLabels] = useState<LabelRenderItem[]>([]);
  const [projectedFloors, setProjectedFloors] = useState<FloorBadgeRenderItem[]>([]);
  const [activeBuildings, setActiveBuildings] = useState<any[]>([]);

  // Sync external selectedNode prop (e.g. from Studio FindObjectPopover / BindingConfigDrawer)
  useEffect(() => {
    if (selectedNode !== undefined) {
      setSelectedNodeKey(selectedNode);
    }
  }, [selectedNode]);

  // Map nodeName -> matched platform Device
  const nodeDeviceMap = useMemo(() => {
    const map = new Map<string, Device>();
    const hpDevices = devices
      .filter((d) => /heat_pump|chiller|热泵|模块机|冷水/i.test(`${d.type} ${d.name} ${d.label ?? ""}`))
      .sort((a, b) => a.name.localeCompare(b.name, "zh-Hans-CN", { numeric: true }));
    const pumpDevices = devices
      .filter((d) => /pump|离心泵|水泵/i.test(`${d.type} ${d.name} ${d.label ?? ""}`))
      .sort((a, b) => a.name.localeCompare(b.name, "zh-Hans-CN", { numeric: true }));

    for (const ob of sceneSpec.objectBindings) {
      const nodeName = String(ob.nodeName || "");
      if (!nodeName) continue;
      const exact = devices.find(
        (d) => d.name === nodeName || d.label === nodeName || d.name === ob.label || d.label === ob.label,
      );
      if (exact) {
        map.set(nodeName, exact);
        continue;
      }
      if (/^[1-9]$/.test(nodeName)) {
        const unitNo = Number(nodeName);
        const byNo =
          hpDevices.find((d) => new RegExp(`(^|\\D)0?${unitNo}(#|号|$|\\D)`).test(`${d.name} ${d.label ?? ""}`)) ||
          hpDevices[unitNo - 1];
        if (byNo) map.set(nodeName, byNo);
      } else if (ob.hmiRole === "heat_pump_units" && typeof ob.hmiIndex === "number") {
        const hpDev = hpDevices[ob.hmiIndex];
        if (hpDev) map.set(nodeName, hpDev);
      } else if (ob.hmiRole === "circulation_pumps" && typeof ob.hmiIndex === "number") {
        const pDev = pumpDevices[ob.hmiIndex];
        if (pDev) map.set(nodeName, pDev);
      }
    }
    return map;
  }, [devices, sceneSpec]);

  const catalogByNode = useMemo(() => {
    const m = new Map<string, Record<string, any>>();
    for (const eq of sceneSpec.equipmentCatalog) {
      if (eq.nodeName) m.set(String(eq.nodeName), eq);
    }
    return m;
  }, [sceneSpec]);

  const bindingByNode = useMemo(() => {
    const m = new Map<string, Record<string, any>>();
    for (const ob of sceneSpec.objectBindings) {
      if (ob.nodeName) m.set(String(ob.nodeName), ob);
    }
    return m;
  }, [sceneSpec]);

  const [freshClockMs, setFreshClockMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setFreshClockMs(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  const resolveNodeStatus = useCallback(
    (nodeName: string) => {
      const dev = nodeDeviceMap.get(nodeName);
      const cat = catalogByNode.get(nodeName);
      const rec = dev ? readRecord(latest, dev.id) : null;
      const limitMs = thresholdMsForShowcaseDevice(dev, freshnessPolicy);
      return {
        ...evaluateVisualStatus(
          rec?.values ?? null,
          "unknown",
          manualStatusMap[nodeName] || null,
          rec ? { lastTs: rec.lastTs, limitMs, nowMs: freshClockMs } : null,
        ),
        deviceId: dev?.id || cat?.id || nodeName,
        tele: rec?.values ?? null,
        lastTs: rec?.lastTs ?? 0,
      };
    },
    [nodeDeviceMap, catalogByNode, latest, manualStatusMap, freshnessPolicy, freshClockMs],
  );

  // Sync Open-Meteo live weather for Taiyuan
  const refreshLiveWeather = useCallback(async (showHint = false) => {
    const lat = Number(sceneSpec.campusEnv?.latitude ?? 37.81);
    const lon = Number(sceneSpec.campusEnv?.longitude ?? 112.56);
    const feed = await fetchOpenMeteoWeather(lat, lon);
    if (feed) {
      setLiveFeed(feed);
      if (showHint) {
        setRpcToast(`已同步实况气象：${feed.label}${feed.tempC !== null ? ` ${feed.tempC.toFixed(1)}℃` : ""} · ${feed.windScale}级风`);
      }
    }
  }, [sceneSpec]);

  useEffect(() => {
    void refreshLiveWeather(false);
  }, [refreshLiveWeather]);

  useEffect(() => {
    if (!rpcToast) return;
    const t = setTimeout(() => setRpcToast(null), 2800);
    return () => clearTimeout(t);
  }, [rpcToast]);

  // Reset per-scene states when sceneSpec changes
  useEffect(() => {
    const campus = Boolean(sceneSpec.campusEnv?.geoSkyEnabled);
    setOutdoorSkyActive(campus);
    setCanvasTheme(sceneSpec.plantEnv?.defaultTheme || (campus ? "dawn" : "industrial-dark"));
    setPipeLook("solid");
    setPipeFlowEnabled(true);
    setShowPipes(true);
    setHiddenPipeMedia(new Set());
    setIsolatedKey(null);
    setSelectedNodeKey(null);
    setFloorPanel(null);
    setStatusFilter("all");
    setDirCategory("all");
    setDirSearch("");
    setActivePresetId(sceneSpec.viewPresets[0]?.id || "overview");
    atmCtrlRef.current.resetSmooth();
  }, [sceneSpec]);

  // Mutable live refs consumed by 60fps rAF loop without re-creating WebGL context
  const liveRefs = useRef({
    mode,
    sceneSpec,
    outdoorSkyActive,
    manualPeriod,
    manualSolarMinutes,
    manualWeatherId,
    manualWindScale,
    boundaryGlow,
    liveFeed,
    canvasTheme,
    pipeLook,
    pipeFlowEnabled,
    showPipes,
    hiddenPipeMedia,
    autoRotate,
    labelsVisible,
    isolatedKey,
    selectedNodeKey,
    statusFilter,
    floorPanel,
    pureScene,
    effectiveHudFramed,
    effectiveBottomCards,
    directoryOpen,
    legendOpen,
    guideOpen,
    portalTarget,
    onHudVeilChange,
    onLoadedNodes,
    resolveNodeStatus,
    bindingByNode,
    catalogByNode,
    cam: {
      yaw: 0.56,
      pitch: 0.44,
      dist: 4.8,
      targetYaw: 0.56,
      targetPitch: 0.44,
      targetDist: 4.8,
      tx: 0,
      ty: -0.08,
      tz: 0,
      ttx: 0,
      tty: -0.08,
      ttz: 0,
      shiftX: 0,
      shiftY: 0,
    },
    choreo: {
      active: false,
      readyMs: null,
      startPose: { yaw: 1.32, pitch: 0.62, dist: 9.6, tx: -0.2, ty: 0.05, tz: -0.1 },
      endPose: { yaw: 1.50, pitch: 0.48, dist: 8.1, tx: -0.2, ty: 0.05, tz: -0.1 },
      hudUnveiled: true,
    } as CampusChoreoState,
    hoveredBldg: null as any,
    lastHoverPos: null as { x: number; y: number } | null,
    lastCam: { eye: [0, 3, 6], invVP: null as Float32Array | null, w: 1, h: 1 },
    activeFloorSlice: null as { min: [number, number, number]; max: [number, number, number] } | null,
  });

  liveRefs.current.mode = mode;
  liveRefs.current.sceneSpec = sceneSpec;
  liveRefs.current.outdoorSkyActive = outdoorSkyActive;
  liveRefs.current.manualPeriod = manualPeriod;
  liveRefs.current.manualSolarMinutes = manualSolarMinutes;
  liveRefs.current.manualWeatherId = manualWeatherId;
  liveRefs.current.manualWindScale = manualWindScale;
  liveRefs.current.boundaryGlow = boundaryGlow;
  liveRefs.current.liveFeed = liveFeed;
  liveRefs.current.canvasTheme = canvasTheme;
  liveRefs.current.pipeLook = pipeLook;
  liveRefs.current.pipeFlowEnabled = pipeFlowEnabled;
  liveRefs.current.showPipes = showPipes;
  liveRefs.current.hiddenPipeMedia = hiddenPipeMedia;
  liveRefs.current.autoRotate = autoRotate;
  liveRefs.current.labelsVisible = labelsVisible;
  liveRefs.current.isolatedKey = isolatedKey;
  liveRefs.current.selectedNodeKey = selectedNodeKey;
  liveRefs.current.statusFilter = statusFilter;
  liveRefs.current.floorPanel = floorPanel;
  liveRefs.current.pureScene = pureScene;
  liveRefs.current.effectiveHudFramed = effectiveHudFramed;
  liveRefs.current.effectiveBottomCards = effectiveBottomCards;
  liveRefs.current.directoryOpen = directoryOpen;
  liveRefs.current.legendOpen = legendOpen;
  liveRefs.current.guideOpen = guideOpen;
  liveRefs.current.portalTarget = portalTarget;
  liveRefs.current.onHudVeilChange = onHudVeilChange;
  liveRefs.current.onLoadedNodes = onLoadedNodes;
  liveRefs.current.resolveNodeStatus = resolveNodeStatus;
  liveRefs.current.bindingByNode = bindingByNode;
  liveRefs.current.catalogByNode = catalogByNode;

  const computePoseTuple = useCallback(
    (pose: { pos?: number[]; position?: number[]; target?: number[]; space?: string }) => {
      const renderer = rendererRef.current;
      const rawPos = pose.pos || pose.position;
      const rawTgt = pose.target || [0, 0, 0];
      if (!renderer || !Array.isArray(rawPos) || rawPos.length < 3) return null;
      const px = rawPos[0] ?? 0;
      const py = rawPos[1] ?? 0;
      const pz = rawPos[2] ?? 0;
      const tx0 = rawTgt[0] ?? 0;
      const ty0 = rawTgt[1] ?? 0;
      const tz0 = rawTgt[2] ?? 0;
      /* 显式指定 space: "norm" 时严格使用归一化坐标，绝不被 Math.hypot > 18 误判覆盖 */
      const isModelSpace = pose.space ? pose.space === "model" : Math.hypot(px, py, pz) > 18.0;
      const nPos: [number, number, number] = isModelSpace ? renderer.modelPosToNorm(px, py, pz) : [px, py, pz];
      const nTgt: [number, number, number] = isModelSpace ? renderer.modelPosToNorm(tx0, ty0, tz0) : [tx0, ty0, tz0];
      const dx = nPos[0] - nTgt[0];
      const dy = nPos[1] - nTgt[1];
      const dz = nPos[2] - nTgt[2];
      const dist = Math.max(0.85, Math.min(34.0, Math.hypot(dx, dy, dz) || 5.2));
      const pitch = Math.max(
        isModelSpace ? 0.04 : -0.85,
        Math.min(1.28, Math.asin(Math.max(-0.99, Math.min(0.99, dy / dist)))),
      );
      const yaw = Math.atan2(dx, dz);
      return { yaw, pitch, dist, tx: nTgt[0], ty: nTgt[1], tz: nTgt[2] };
    },
    [],
  );

  const applyCameraPose = useCallback(
    (pose: { pos?: number[]; position?: number[]; target?: number[]; space?: string }, instant = false) => {
      const tuple = computePoseTuple(pose);
      if (!tuple) return;
      const c = liveRefs.current.cam;
      c.ttx = tuple.tx;
      c.tty = tuple.ty;
      c.ttz = tuple.tz;
      c.targetYaw = tuple.yaw;
      c.targetPitch = tuple.pitch;
      c.targetDist = tuple.dist;
      if (instant) {
        c.tx = tuple.tx;
        c.ty = tuple.ty;
        c.tz = tuple.tz;
        c.yaw = tuple.yaw;
        c.pitch = tuple.pitch;
        c.dist = tuple.dist;
      }
    },
    [computePoseTuple],
  );

  const resolveEffectiveBuilding = useCallback((b: any) => {
    if (!b) return null;
    const ov = liveRefs.current.bindingByNode.get(b.nodeName);
    if (!ov) return b;
    const portalId =
      ov.action === "scene_jump"
        ? liveRefs.current.portalTarget?.topologyId || ov.targetDashboardId || null
        : null;
    return {
      ...b,
      shortName: ov.shortName || b.shortName || b.name,
      name: ov.label || b.name,
      badge: ov.badge || b.badge || null,
      floorsLabel: ov.floorsLabel || b.floorsLabel || null,
      heightM: ov.heightM ?? b.heightM ?? null,
      usage: ov.usage || b.usage || null,
      bldgCat: ov.bldgCat || b.bldgCat || null,
      bldgKey: ov.bldgKey || b.bldgKey || null,
      category: ov.category || b.category || null,
      modelSpec: ov.modelSpec || b.modelSpec || null,
      isFocus: Boolean(ov.isFocus || b.isFocus),
      entryFloor: ov.entryFloor || null,
      targetDashboardId: portalId,
      hmiRole: ov.action === "campus_bldg" || ov.action === "scene_jump" ? null : ov.hmiRole || "heat_pump_units",
      hmiIndex: Number(ov.hmiIndex || 0),
      isCampusBldg: ov.action === "campus_bldg" || ov.action === "scene_jump" ? true : Boolean(b.isCampusBldg),
      hint:
        ov.action === "scene_jump"
          ? `● 已绑定 ${ov.entryFloor || "B1"} 地下冷热源机房下钻 · 点击展开分层切片与穿越入口 ↗`
          : ov.action === "campus_bldg"
            ? "● 院区医疗供能楼栋 · 点击展开逐层楼板切片与供能详情 ⚡"
            : `● ${ov.modelSpec ? `${ov.modelSpec} · ` : ""}点击查看铭牌技术参数与远程控制 ⚡`,
    };
  }, []);

  const buildFloorRowsForBuilding = useCallback((bldg: any): FloorRowItem[] => {
    const renderer = rendererRef.current;
    if (!bldg || !renderer) return [];
    const spec = liveRefs.current.sceneSpec;
    const meta = bldg.buildingMeta || {};
    const rawMin = bldg.rawMin || [0, 0, 0];
    const rawMax = bldg.rawMax || [10, 12, 10];
    const rows: FloorRowItem[] = [];

    if (
      spec.campusEnv?.roofPlant?.building &&
      (bldg.buildingId === spec.campusEnv.roofPlant.building || bldg.bldgKey === spec.campusEnv.roofPlant.building)
    ) {
      const ry0 = Number(spec.campusEnv.roofPlant.roofY || rawMax[1] || 41.8);
      const p0 = renderer.modelPosToNorm(rawMin[0], ry0, rawMin[2]);
      const p1 = renderer.modelPosToNorm(rawMax[0], ry0 + 5.2, rawMax[2]);
      rows.push({
        levelKey: "RF",
        label: "RF · 屋面7台风冷热泵与双冷塔",
        elevText: `+${ry0.toFixed(1)}m`,
        min: [Math.min(p0[0], p1[0]), Math.min(p0[1], p1[1]), Math.min(p0[2], p1[2])],
        max: [Math.max(p0[0], p1[0]), Math.max(p0[1], p1[1]), Math.max(p0[2], p1[2])],
      });
    }

    const glbFloors = Array.isArray(bldg.floors)
      ? [...bldg.floors].sort((a, b) => Number(b.floor) - Number(a.floor))
      : [];
    if (glbFloors.length) {
      for (const fl of glbFloors) {
        const ab =
          Array.isArray(fl.aabb) && fl.aabb.length === 2
            ? fl.aabb
            : [
                [rawMin[0], 0, rawMin[2]],
                [rawMax[0], 4.2, rawMax[2]],
              ];
        const p0 = renderer.modelPosToNorm(ab[0][0], ab[0][1], ab[0][2]);
        const p1 = renderer.modelPosToNorm(ab[1][0], ab[1][1], ab[1][2]);
        const lk = `${fl.floor}F`;
        rows.push({
          levelKey: lk,
          label: `${lk} · 标准医疗层`,
          elevText: `${Number(ab[0][1]).toFixed(1)}~${Number(ab[1][1]).toFixed(1)}m`,
          min: [Math.min(p0[0], p1[0]), Math.min(p0[1], p1[1]), Math.min(p0[2], p1[2])],
          max: [Math.max(p0[0], p1[0]), Math.max(p0[1], p1[1]), Math.max(p0[2], p1[2])],
        });
      }
    } else {
      const parsedF = parseInt(String(bldg.floorsLabel || meta.floors || "4"), 10) || 4;
      const hTot = Math.max(4.0, Number(bldg.heightM || meta.height || rawMax[1] - rawMin[1] || parsedF * 4.0));
      const step = hTot / parsedF;
      for (let f = parsedF; f >= 1; f -= 1) {
        const y0 = (f - 1) * step;
        const y1 = f * step;
        const p0 = renderer.modelPosToNorm(rawMin[0], y0, rawMin[2]);
        const p1 = renderer.modelPosToNorm(rawMax[0], y1, rawMax[2]);
        rows.push({
          levelKey: `${f}F`,
          label: `${f}F · 医疗业务空间`,
          elevText: `${y0.toFixed(1)}~${y1.toFixed(1)}m`,
          min: [Math.min(p0[0], p1[0]), Math.min(p0[1], p1[1]), Math.min(p0[2], p1[2])],
          max: [Math.max(p0[0], p1[0]), Math.max(p0[1], p1[1]), Math.max(p0[2], p1[2])],
        });
      }
    }

    const hasB1 =
      bldg.entryFloor === "B1" || /地下|B1/i.test(String(bldg.floorsLabel || "")) || Number(meta.basements || 0) > 0;
    if (hasB1) {
      const p0 = renderer.modelPosToNorm(rawMin[0], -5.2, rawMin[2]);
      const p1 = renderer.modelPosToNorm(rawMax[0], 0.0, rawMax[2]);
      rows.push({
        levelKey: "B1",
        label: bldg.entryFloor === "B1" ? "B1 · 10号楼地下冷热源中心机房" : "B1 · 地下设备与管网层",
        elevText: "-5.2~0.0m",
        min: [Math.min(p0[0], p1[0]), Math.min(p0[1], p1[1]), Math.min(p0[2], p1[2])],
        max: [Math.max(p0[0], p1[0]), Math.max(p0[1], p1[1]), Math.max(p0[2], p1[2])],
        isPortal: bldg.entryFloor === "B1",
      });
    }
    return rows;
  }, []);

  const focusBuildingOrEquipment = useCallback(
    (bRaw: any, levelOverride?: string | null) => {
      const b = resolveEffectiveBuilding(bRaw);
      if (!b) return;
      setSelectedNodeKey(b.nodeName);
      if (Array.isArray(b.min) && Array.isArray(b.max)) {
        const c = liveRefs.current.cam;
        c.ttx = (b.min[0] + b.max[0]) * 0.5;
        c.tty = (b.min[1] + b.max[1]) * 0.5;
        c.ttz = (b.min[2] + b.max[2]) * 0.5;
        const span = Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]);
        c.targetDist = b.isCampusBldg
          ? Math.max(1.65, Math.min(4.8, span * 1.65))
          : Math.max(1.15, Math.min(3.8, span * 1.9));
      }
      if (b.isCampusBldg) {
        const rows = buildFloorRowsForBuilding(b);
        const pickedKey = levelOverride ?? (b.entryFloor || rows[0]?.levelKey || null);
        const pickedRow = rows.find((r) => r.levelKey === pickedKey) || null;
        liveRefs.current.activeFloorSlice = pickedRow ? { min: pickedRow.min, max: pickedRow.max } : null;
        setFloorPanel({
          nodeName: b.nodeName,
          title: b.name || b.nodeName,
          floorsLabel: b.floorsLabel || "",
          usage: b.usage || "医院主体医疗与冷热供能建筑",
          levelKey: pickedKey,
          rows,
          hasPortal: Boolean(b.entryFloor === "B1" || b.targetDashboardId || liveRefs.current.portalTarget),
        });
        if (liveRefs.current.mode === "studio") {
          onSelectNode?.(b.nodeName, b.nodeName);
        } else {
          onSelectNode?.(null, null);
        }
      } else {
        liveRefs.current.activeFloorSlice = null;
        setFloorPanel(null);
        const dev = nodeDeviceMap.get(b.nodeName);
        onSelectNode?.(b.nodeName, dev?.id ?? b.nodeName);
      }
    },
    [resolveEffectiveBuilding, buildFloorRowsForBuilding, nodeDeviceMap, onSelectNode],
  );

  // Initialize WebGL2 renderer & 60fps loop once (preserveDrawingBuffer: true enables Studio thumbnail capture!)
  useEffect(() => {
    const glCanvas = glCanvasRef.current;
    if (!glCanvas) return;
    const gl = glCanvas.getContext("webgl2", {
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
      powerPreference: "high-performance",
    });
    if (!gl) return;

    const hostState = {
      _selectedNodeKey: null as string | null,
      bloomEnabled: true,
      boundaryGlowLevel: "strong",
      cam: liveRefs.current.cam,
      floorPanelState: null as any,
      hiddenPipeMedia: new Set<string>(),
      renderTier: "high",
      runtimeCtx: { roles: {} as Record<string, any[]> },
      telemetry: {} as Record<string, any>,
      resolveDeviceVisualState: (devIdOrNode: string) => {
        return liveRefs.current.resolveNodeStatus(devIdOrNode);
      },
      resolveEffectiveBuildingMeta: (b: any) => resolveEffectiveBuilding(b),
      roleDevices: (role: string) => {
        const spec = liveRefs.current.sceneSpec;
        const matched = spec.equipmentCatalog.filter((eq) => eq.role === role);
        return matched.map((eq) => {
          const st = liveRefs.current.resolveNodeStatus(eq.nodeName);
          return { id: eq.nodeName, ...(st.tele || {}), runtime_status: st.statusKey, running: st.isRun };
        });
      },
    };

    const renderer = new WebGLGlbRenderer(gl, glCanvas, hostState);
    renderer.setMaxLru(3);
    rendererRef.current = renderer;

    let rafId = 0;
    let lastMs = performance.now();
    let fpsFrames = 0;
    let fpsLastMs = lastMs;
    let lastLabelSync = 0;
    let lastLoaderUiMs = 0;

    const loop = () => {
      const nowMs = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000));
      lastMs = nowMs;

      fpsFrames += 1;
      if (nowMs - fpsLastMs >= 750) {
        const fps = Math.min(144, Math.max(1, Math.round((fpsFrames * 1000) / Math.max(1, nowMs - fpsLastMs))));
        fpsFrames = 0;
        fpsLastMs = nowMs;
        setFpsText(`${fps} FPS · ${renderer.lastDrawCalls || 0} DC`);
      }

      const lr = liveRefs.current;
      hostState._selectedNodeKey = lr.selectedNodeKey;
      hostState.boundaryGlowLevel = lr.boundaryGlow;
      hostState.floorPanelState = lr.floorPanel
        ? { nodeName: lr.floorPanel.nodeName, levelKey: lr.floorPanel.levelKey }
        : null;
      hostState.hiddenPipeMedia = lr.hiddenPipeMedia;

      const hud = hudCanvasRef.current;
      const rect = glCanvas.getBoundingClientRect();
      const w = Math.max(1, Math.floor(rect.width));
      const h = Math.max(1, Math.floor(rect.height));
      if (hud && (hud.width !== w || hud.height !== h)) {
        hud.width = w;
        hud.height = h;
      }

      const c = lr.cam;
      const isCampus = Boolean(lr.sceneSpec.campusEnv);

      // Authentic 150 4-phase Campus Glowing Wireframe Reveal Choreography (plan -> rise -> key -> reveal)
      const ch = lr.choreo;
      if (ch.active) {
        if (ch.readyMs === null) {
          // Still streaming GLB: hold glowing blueprint grid & sweep road plan gently
          renderer.loaderOverlayState = {
            active: true,
            veil: 1.0,
            uGrid: 1.0,
            uPlan: 0.72,
            uRise: 0.18,
            uKey: 0.0,
            uFade: 1.0,
            uOnlyKey: 0.0,
          };
        } else {
          const elapsed = nowMs - ch.readyMs;
          const T_PLAN = 480;
          const T_RISE = 1120;
          const T_KEY = 1620;
          const T_DONE = 2320;
          const plan = smoothstep01(elapsed / T_PLAN);
          const rise = smoothstep01((elapsed - T_PLAN * 0.65) / (T_RISE - T_PLAN * 0.65));
          const key = smoothstep01((elapsed - T_RISE * 0.85) / (T_KEY - T_RISE * 0.85));
          const reveal = smoothstep01((elapsed - T_KEY * 0.88) / (T_DONE - T_KEY * 0.88));
          const camT = smoothstep01(elapsed / T_DONE);

          c.yaw = ch.startPose.yaw + (ch.endPose.yaw - ch.startPose.yaw) * camT;
          c.pitch = ch.startPose.pitch + (ch.endPose.pitch - ch.startPose.pitch) * camT;
          c.dist = ch.startPose.dist + (ch.endPose.dist - ch.startPose.dist) * camT;
          c.tx = ch.startPose.tx + (ch.endPose.tx - ch.startPose.tx) * camT;
          c.ty = ch.startPose.ty + (ch.endPose.ty - ch.startPose.ty) * camT;
          c.tz = ch.startPose.tz + (ch.endPose.tz - ch.startPose.tz) * camT;
          c.targetYaw = c.yaw;
          c.targetPitch = c.pitch;
          c.targetDist = c.dist;
          c.ttx = c.tx;
          c.tty = c.ty;
          c.ttz = c.tz;

          renderer.loaderOverlayState = {
            active: true,
            veil: clamp01(1.0 - reveal * 1.12),
            uGrid: 1.0 - reveal * 0.88,
            uPlan: plan,
            uRise: rise,
            uKey: key,
            uFade: 1.0 - reveal * 0.82,
            uOnlyKey: reveal * 0.85,
          };

          if (reveal >= 0.36 && !ch.hudUnveiled) {
            ch.hudUnveiled = true;
            lr.onHudVeilChange?.(false);
          }

          if (nowMs - lastLoaderUiMs > 70) {
            lastLoaderUiMs = nowMs;
            const stageTxt =
              elapsed < T_PLAN
                ? "铺展总平路网与院区基底…"
                : elapsed < T_RISE
                  ? "生长二十栋院区主体建筑发光线框…"
                  : elapsed < T_KEY
                    ? "点亮 10 号住院楼冷热源核心…"
                    : "实景建筑与太原天空气象融合揭幕…";
            const pct = Math.min(100, Math.round(52 + clamp01(elapsed / T_DONE) * 48));
            setLoaderProgress({ active: elapsed < T_DONE, mode: "campus", pct, status: stageTxt });
          }

          if (elapsed >= T_DONE) {
            ch.active = false;
            renderer.loaderOverlayState = null;
            if (!ch.hudUnveiled) {
              ch.hudUnveiled = true;
              lr.onHudVeilChange?.(false);
            }
            setLoaderProgress((prev) => (prev.active ? { ...prev, active: false, pct: 100 } : prev));
          }
        }
      } else {
        renderer.loaderOverlayState = null;
        if (lr.autoRotate) {
          c.targetYaw += dt * 0.24;
        }
        if (isCampus) {
          c.targetPitch = Math.max(0.04, Math.min(1.3, c.targetPitch));
          const gMinY = renderer.getActiveEntry()?.normMinY ?? -0.65;
          c.tty = Math.max(gMinY + 0.02, c.tty);
        }
        c.yaw += (c.targetYaw - c.yaw) * 0.12;
        c.pitch += (c.targetPitch - c.pitch) * 0.12;
        c.dist += (c.targetDist - c.dist) * 0.12;
        c.tx += (c.ttx - c.tx) * 0.12;
        c.ty += (c.tty - c.ty) * 0.12;
        c.tz += (c.ttz - c.tz) * 0.12;
      }

      const eye: [number, number, number] = [
        c.tx + c.dist * Math.cos(c.pitch) * Math.sin(c.yaw),
        c.ty + c.dist * Math.sin(c.pitch),
        c.tz + c.dist * Math.cos(c.pitch) * Math.cos(c.yaw),
      ];
      if (isCampus) {
        const gMinY = renderer.getActiveEntry()?.normMinY ?? -0.65;
        eye[1] = Math.max(gMinY + 0.05, eye[1]);
      }

      // Optical frustum offset: center the 3D subject inside the open window between HUD cards & drawers
      const rightDrawerOpen = Boolean(lr.floorPanel || (!isCampus && lr.selectedNodeKey) || lr.legendOpen || lr.guideOpen);
      const targetShiftX =
        lr.directoryOpen && !rightDrawerOpen ? 0.14 : rightDrawerOpen && !lr.directoryOpen ? -0.14 : 0.0;
      // 天骄目标图的机组主体位于画布下半区。通用 HUD 偏移会把它推到顶部，
      // 这里保留场景专属的光学偏移，避免修改模型坐标或布局数据。
      const targetShiftY = lr.effectiveHudFramed && lr.effectiveBottomCards
        ? (lr.sceneSpec.kind === "tianjiao-chiller" ? -0.13 : 0.155)
        : 0.0;
      c.shiftX += (targetShiftX - c.shiftX) * 0.12;
      c.shiftY += (targetShiftY - c.shiftY) * 0.12;

      const fovDeg = Number(lr.sceneSpec.camera?.fov || (isCampus ? 40 : 38));
      const proj = mat4Perspective((fovDeg * Math.PI) / 180, w / h, 0.08, isCampus ? 900.0 : 260.0);
      if (Math.abs(c.shiftX) > 1e-4) proj[8] = -c.shiftX;
      if (Math.abs(c.shiftY) > 1e-4) proj[9] = -c.shiftY;

      const view = mat4LookAt(eye, [c.tx, c.ty, c.tz], [0, 1, 0]);
      const mvp = mat4Mul(proj, view);
      const invVP = mat4Invert(mvp);
      lr.lastCam = { eye, invVP, w, h };

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const glW = Math.max(1, Math.floor(w * dpr));
      const glH = Math.max(1, Math.floor(h * dpr));

      const geoAtm = lr.outdoorSkyActive
        ? atmCtrlRef.current.compute({
            latitude: Number(lr.sceneSpec.campusEnv?.latitude ?? 37.81),
            longitude: Number(lr.sceneSpec.campusEnv?.longitude ?? 112.56),
            manualPeriod: lr.manualPeriod,
            manualSolarMinutes: lr.manualSolarMinutes,
            manualWeatherId: lr.manualWeatherId,
            manualWindScale: lr.manualWindScale,
            liveFeed: lr.liveFeed,
            forceLightningStartSec: forceLightningRef.current,
          })
        : null;

      renderer.render(
        proj,
        view,
        glW,
        glH,
        lr.hoveredBldg?.nodeName || null,
        eye,
        lr.showPipes,
        lr.pipeLook,
        lr.isolatedKey,
        lr.pipeFlowEnabled,
        invVP,
        lr.canvasTheme,
        geoAtm,
        lr.activeFloorSlice,
        lr.statusFilter,
      );

      // Update 2D HUD canvas (hover tooltip & fault badges)
      if (hud) {
        const ctx = hud.getContext("2d");
        if (ctx) {
          ctx.clearRect(0, 0, w, h);
          const allBldgs = !lr.labelsVisible ? renderer.getActiveBuildings() : [];
          for (const rawB of allBldgs) {
            const eb = resolveEffectiveBuilding(rawB);
            if (!eb || eb.isCampusBldg) continue;
            if (lr.isolatedKey && eb.nodeName !== lr.isolatedKey) continue;
            const st = lr.resolveNodeStatus(eb.nodeName);
            if (!st.isFault) continue;
            const fpt = projectPoint(
              mvp,
              (eb.min[0] + eb.max[0]) * 0.5,
              eb.max[1] + 0.08,
              (eb.min[2] + eb.max[2]) * 0.5,
              w,
              h,
            );
            if (!fpt) continue;
            const fText = `⚠ ${eb.shortName || eb.nodeName} ${st.isAlarm ? "报警" : "故障"}${st.faultCode ? ` · ${st.faultCode}` : ""}`;
            ctx.save();
            ctx.font = "700 12px -apple-system, sans-serif";
            const fbw = Math.max(108, ctx.measureText(fText).width + 22);
            const fbh = 26;
            const fbx = fpt.sx - fbw / 2;
            const fby = fpt.sy - fbh - 8;
            ctx.shadowColor = "#ef4444";
            ctx.shadowBlur = 14;
            ctx.fillStyle = "rgba(220, 38, 38, 0.92)";
            ctx.strokeStyle = "#fca5a5";
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.roundRect(fbx, fby, fbw, fbh, 7);
            ctx.fill();
            ctx.stroke();
            ctx.shadowBlur = 0;
            ctx.fillStyle = "#ffffff";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(fText, fpt.sx, fby + fbh / 2);
            ctx.restore();
          }

          const hb = lr.hoveredBldg;
          if (hb && !ch.active) {
            const hp = lr.lastHoverPos;
            const rpt = hp
              ? { sx: Math.min(w - 140, Math.max(140, hp.x)), sy: Math.max(70, hp.y - 16) }
              : projectPoint(
                  mvp,
                  (hb.min[0] + hb.max[0]) * 0.5,
                  hb.max[1] + 0.14,
                  (hb.min[2] + hb.max[2]) * 0.5,
                  w,
                  h,
                );
            if (rpt) {
              const st = !hb.isCampusBldg ? lr.resolveNodeStatus(hb.nodeName) : null;
              const sub = st
                ? `● 状态：${STATUS_BADGE_META[st.statusKey]?.label || "待同步"}${hb.modelSpec ? ` · ${hb.modelSpec}` : ""} · 点击查看详情`
                : hb.hint || "点击查看详情";
              ctx.save();
              ctx.font = "600 12.5px -apple-system, sans-serif";
              const w1 = ctx.measureText(hb.name || hb.nodeName).width;
              ctx.font = "500 11px -apple-system, sans-serif";
              const w2 = ctx.measureText(sub).width;
              const bw = Math.max(w1, w2) + 24;
              const bh = 40;
              const bx = Math.min(w - bw - 10, Math.max(10, rpt.sx - bw / 2));
              const by = Math.max(10, rpt.sy - bh - 8);
              ctx.fillStyle = "rgba(10, 18, 32, 0.92)";
              ctx.strokeStyle = "rgba(56, 189, 248, 0.42)";
              ctx.lineWidth = 1;
              ctx.beginPath();
              ctx.roundRect(bx, by, bw, bh, 8);
              ctx.fill();
              ctx.stroke();
              ctx.textAlign = "center";
              ctx.textBaseline = "middle";
              ctx.font = "600 12.5px -apple-system, sans-serif";
              ctx.fillStyle = "#f8fafc";
              ctx.fillText(hb.name || hb.nodeName, bx + bw / 2, by + 13);
              ctx.font = "500 11px -apple-system, sans-serif";
              ctx.fillStyle = "#7dd3fc";
              ctx.fillText(sub, bx + bw / 2, by + 29);
              ctx.restore();
            }
          }
        }
      }

      // Throttled 3D projected labels sync (~20fps), clipped cleanly to the open 3D window so labels never cross HUD cards
      if (nowMs - lastLabelSync > 55) {
        lastLabelSync = nowMs;
        if (!lr.labelsVisible || ch.active) {
          setProjectedLabels((prev) => (prev.length ? [] : prev));
          setProjectedFloors((prev) => (prev.length ? [] : prev));
        } else {
          const safeMinX = lr.effectiveHudFramed ? w * 0.235 : 28;
          const safeMaxX = lr.effectiveHudFramed ? w * 0.765 : w - 28;
          const safeMinY = lr.effectiveHudFramed ? 104 : 48;
          const safeMaxY = lr.effectiveHudFramed && lr.effectiveBottomCards ? h * 0.705 : h - 44;

          const allBldgs = renderer.getActiveBuildings().map((b) => resolveEffectiveBuilding(b)).filter(Boolean);
          const nextLabels: LabelRenderItem[] = [];
          const nextFloors: FloorBadgeRenderItem[] = [];

          if (isCampus) {
            for (const b of allBldgs.filter((x) => x.isCampusBldg)) {
              if (lr.isolatedKey && b.nodeName !== lr.isolatedKey) continue;
              const cx = (b.min[0] + b.max[0]) * 0.5;
              const cy = b.max[1] + 0.08;
              const cz = (b.min[2] + b.max[2]) * 0.5;
              const dist = Math.hypot(eye[0] - cx, eye[1] - cy, eye[2] - cz);
              const isKey = Boolean(b.isFocus || b.entryFloor === "B1" || lr.selectedNodeKey === b.nodeName);
              if (!isKey && dist > 12.5) continue;
              const pt = projectPoint(mvp, cx, cy, cz, w, h);
              if (!pt || pt.sx < safeMinX || pt.sx > safeMaxX || pt.sy < safeMinY || pt.sy > safeMaxY) continue;
              nextLabels.push({
                key: b.nodeName,
                x: pt.sx,
                y: pt.sy,
                shortLbl: b.shortName || b.name || b.nodeName,
                isCampus: true,
                isKey,
                isSelected: lr.selectedNodeKey === b.nodeName || lr.floorPanel?.nodeName === b.nodeName,
              });
            }
            if (lr.floorPanel) {
              const sb = allBldgs.find((x) => x.nodeName === lr.floorPanel?.nodeName);
              if (sb) {
                for (const fr of lr.floorPanel.rows) {
                  const fpt = projectPoint(
                    mvp,
                    sb.max[0] + 0.08,
                    (fr.min[1] + fr.max[1]) * 0.5,
                    (sb.min[2] + sb.max[2]) * 0.5,
                    w,
                    h,
                  );
                  if (!fpt || fpt.sx < safeMinX || fpt.sx > safeMaxX || fpt.sy < safeMinY || fpt.sy > safeMaxY) continue;
                  nextFloors.push({
                    levelKey: fr.levelKey,
                    bldgNode: sb.nodeName,
                    x: fpt.sx,
                    y: fpt.sy,
                    active: lr.floorPanel.levelKey === fr.levelKey,
                    isPortal: Boolean(fr.isPortal),
                  });
                }
              }
            }
          } else {
            for (const b of allBldgs.filter((x) => !x.isCampusBldg)) {
              if (lr.isolatedKey && b.nodeName !== lr.isolatedKey) continue;
              const st = lr.resolveNodeStatus(b.nodeName);
              if (lr.statusFilter !== "all" && st.statusKey !== lr.statusFilter) continue;
              const cx = (b.min[0] + b.max[0]) * 0.5;
              const cy = b.max[1] + 0.08;
              const cz = (b.min[2] + b.max[2]) * 0.5;
              const dist = Math.hypot(eye[0] - cx, eye[1] - cy, eye[2] - cz);
              const isSelected = lr.selectedNodeKey === b.nodeName || lr.hoveredBldg?.nodeName === b.nodeName;
              const isMajor = /chiller|boiler|cooling|module/.test(b.category || "") || /^[1-9]$/.test(b.nodeName);
              if (!isSelected && !st.isFault && !isMajor && dist > 4.6) continue;
              const pt = projectPoint(mvp, cx, cy, cz, w, h);
              if (!pt || pt.sx < safeMinX || pt.sx > safeMaxX || pt.sy < safeMinY || pt.sy > safeMaxY) continue;
              const outTemp = st.tele?.outlet_water_temp_c ?? st.tele?.water_out_temp;
              const loadPct = st.tele?.load_rate;
              const faultChip = st.isFault
                ? `${st.isAlarm ? "报警" : "故障"}${st.faultCode ? ` · ${st.faultCode}` : ""}`
                : undefined;
              const metaText =
                faultChip ??
                (outTemp !== undefined && outTemp !== null
                  ? `${Number(outTemp).toFixed(1)}℃`
                  : loadPct !== undefined && loadPct !== null
                    ? `${Number(loadPct).toFixed(0)}%`
                    : undefined);
              nextLabels.push({
                key: b.nodeName,
                x: pt.sx,
                y: pt.sy,
                shortLbl: b.shortName || b.name || b.nodeName,
                isCampus: false,
                isSelected,
                isFault: Boolean(st.isFault && !st.isAlarm),
                isAlarm: Boolean(st.isFault && st.isAlarm),
                dotColor: STATUS_BADGE_META[st.statusKey]?.color || "#64748b",
                metaText,
              });
            }
          }
          setProjectedLabels(nextLabels);
          setProjectedFloors(nextFloors);
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(rafId);
      renderer.loaderOverlayState = null;
      rendererRef.current = null;
    };
  }, [resolveEffectiveBuilding]);

  // Load GLB & apply declarative scene spec whenever sceneSpec changes
  useEffect(() => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    let cancelled = false;
    const loadAbortController = new AbortController();
    // Hide the previous scene immediately before starting a new scene generation.
    renderer.loaderOverlayState = {
      active: true,
      veil: 1.0,
      uGrid: 0.0,
      uPlan: 0.0,
      uRise: 0.0,
      uKey: 0.0,
      uFade: 0.0,
      uOnlyKey: 0.0,
    };
    const campus = Boolean(sceneSpec.campusEnv);
    const playCampusChoreo = campus && mode === "runtime" && Boolean(sceneSpec.campusEnv?.loaderSpec?.linesUrl);

    if (playCampusChoreo) {
      liveRefs.current.choreo.active = true;
      liveRefs.current.choreo.readyMs = null;
      liveRefs.current.choreo.hudUnveiled = false;
      liveRefs.current.onHudVeilChange?.(true);
    } else {
      liveRefs.current.choreo.active = false;
      liveRefs.current.choreo.readyMs = null;
      liveRefs.current.choreo.hudUnveiled = true;
      liveRefs.current.onHudVeilChange?.(false);
    }

    setLoaderProgress({
      active: true,
      mode: campus ? "campus" : "plant",
      pct: 8,
      status: campus ? "正在铺展总平路网与院区基底…" : "正在读取高精度三维设备与管网模型…",
    });

    (async () => {
      try {
        if (campus && sceneSpec.campusEnv?.loaderSpec?.bounds3d) {
          renderer.setLoaderNormHintFromBounds(sceneSpec.campusEnv.loaderSpec.bounds3d);
        }
        const lineArtPromise =
          campus && sceneSpec.campusEnv?.loaderSpec?.linesUrl
            ? renderer
                .loadCampusLineArtUrl(assetUrl(sceneSpec.campusEnv.loaderSpec.linesUrl), new Set(["B10", "10号住院楼"]))
                .catch(() => {})
            : Promise.resolve();

        const requestedGlbUrl = assetUrl(sceneSpec.modelUrl);
        const isTianjiaoTopologyUrl =
          sceneSpec.kind === "tianjiao-chiller" && /\/api\/energy\/topology-assets\?/.test(requestedGlbUrl);
        // The Tianjiao release is managed as a versioned COS static model.
        // Its old topology object key is no longer present, so avoid a doomed
        // protected request and load the verified COS-backed release directly.
        const resolvedGlbUrl = isTianjiaoTopologyUrl ? assetUrl("/models/tianjiao.glb") : requestedGlbUrl;
        const isTianjiaoCosUrl = isTianjiaoTopologyUrl;
        const isStaticModelUrl = /\/models\//i.test(resolvedGlbUrl) && !/\/api\//i.test(resolvedGlbUrl);
        const loadOptions = {
          sceneSpec,
          objectBindings: sceneSpec.objectBindings,
          // Protected topology assets keep the platform-authenticated path.
          // Released static models are public COS-prefix resources, so they
          // use the browser cache without attaching a user token.
          fetcher: (url: string) =>
            isStaticModelUrl
              ? fetch(url, {
                  cache: "force-cache",
                  signal: loadAbortController.signal,
                  headers: { Accept: "application/octet-stream" },
                })
              : platformAuthedFetch(url, {
                  cache: "no-store",
                  signal: loadAbortController.signal,
                }, auth, (effectiveAuth) => ({
                  Accept: "application/octet-stream",
                  ...(effectiveAuth.token ? { "X-Authorization": `Bearer ${effectiveAuth.token}` } : {}),
                })),
          // COS remains the first source. Do not silently replace a failed COS
          // request with procedural boxes before trying the verified Tianjiao GLB.
          allowProceduralFallback: !isTianjiaoCosUrl,
          onProgress: (p01: number, stageHint?: string) => {
            if (cancelled) return;
            setLoaderProgress({
              active: true,
              mode: campus ? "campus" : "plant",
              pct: playCampusChoreo
                ? Math.min(52, Math.max(8, Math.round(p01 * 50)))
                : Math.min(95, Math.max(10, Math.round(p01 * 92))),
              status: stageHint || (p01 < 0.7 ? "正在流式加载 GLB 几何缓冲区…" : "正在构建材质与管网流向索引…"),
            });
          },
        };
        let entry;
        try {
          entry = await renderer.loadGlb(resolvedGlbUrl, loadOptions);
        } catch (primaryError) {
          // React StrictMode and scene changes cancel the first load. Do not
          // immediately retry an already-aborted request with the same signal.
          if (loadAbortController.signal.aborted) throw primaryError;
          if (!isTianjiaoCosUrl) throw primaryError;
          // Project read-only sessions may be denied the object endpoint while
          // the same released model is available from the verified static asset.
          // Keep COS as the primary path and use this visual-safe fallback only
          // when the authorized download fails.
          entry = await renderer.loadGlb(assetUrl("/models/tianjiao.glb"), {
            ...loadOptions,
            allowProceduralFallback: false,
          });
        }
        await lineArtPromise;
        if (cancelled) return;

        if (entry) {
          renderer.applyDeclarativeSceneSpec(sceneSpec, "high");
          setHasPipes(renderer.hasActivePipes());
          const bldgs = renderer.getActiveBuildings().map((b) => resolveEffectiveBuilding(b)).filter(Boolean);
          setActiveBuildings(bldgs);
          liveRefs.current.onLoadedNodes?.(bldgs.map((b) => String(b.nodeName)));

          if (sceneSpec.camera) {
            const homePose = {
              position: sceneSpec.camera.position,
              target: sceneSpec.camera.target,
              space: sceneSpec.camera.space ?? (campus ? "model" : "norm"),
            };
            const endTuple = computePoseTuple(homePose);
            if (playCampusChoreo && endTuple) {
              liveRefs.current.choreo.endPose = endTuple;
              liveRefs.current.choreo.startPose = {
                yaw: endTuple.yaw - 0.24,
                pitch: Math.min(1.18, endTuple.pitch + 0.16),
                dist: endTuple.dist * 1.18,
                tx: endTuple.tx,
                ty: endTuple.ty,
                tz: endTuple.tz,
              };
              liveRefs.current.choreo.readyMs = performance.now();
            } else {
              applyCameraPose(homePose, true);
            }
          }
        }

        if (!playCampusChoreo) {
          renderer.loaderOverlayState = null;
          setLoaderProgress({ active: true, mode: campus ? "campus" : "plant", pct: 100, status: "模型已加载，可继续调整" });
          setTimeout(() => {
            if (!cancelled) {
              setLoaderProgress((prev) => ({ ...prev, active: false }));
            }
          }, 220);
        }
      } catch (err) {
        console.error("[ShowcaseViewport] loadGlb failed:", err);
        if (!cancelled) {
          renderer.loaderOverlayState = null;
          liveRefs.current.choreo.active = false;
          liveRefs.current.onHudVeilChange?.(false);
          setLoaderProgress({ active: false, mode: campus ? "campus" : "plant", pct: 100, status: "加载失败" });
        }
      }
    })();

    return () => {
      cancelled = true;
      loadAbortController.abort();
      renderer.loaderOverlayState = null;
      liveRefs.current.choreo.active = false;
      liveRefs.current.onHudVeilChange?.(false);
    };
  }, [sceneSpec, mode, applyCameraPose, computePoseTuple, resolveEffectiveBuilding]);

  // Pointer & Wheel Camera Controls + Raycast Picking
  useEffect(() => {
    const canvas = glCanvasRef.current;
    if (!canvas) return;
    let dragging = false;
    let panning = false;
    let moved = false;
    let lastX = 0;
    let lastY = 0;

    const finishChoreoOnInteract = () => {
      const ch = liveRefs.current.choreo;
      if (!ch.active) return;
      ch.active = false;
      if (rendererRef.current) rendererRef.current.loaderOverlayState = null;
      if (!ch.hudUnveiled) {
        ch.hudUnveiled = true;
        liveRefs.current.onHudVeilChange?.(false);
      }
      setLoaderProgress((prev) => (prev.active ? { ...prev, active: false } : prev));
    };

    const raycastAt = (mx: number, my: number) => {
      const renderer = rendererRef.current;
      if (!renderer) return null;
      const { eye, invVP, w, h } = liveRefs.current.lastCam;
      const ray = screenToWorldRay(mx, my, w, h, invVP, eye);
      if (!ray) return null;
      const candidates = renderer.getActiveBuildings();
      let best: any = null;
      let bestT = Infinity;
      for (const b of candidates) {
        if (liveRefs.current.isolatedKey && b.nodeName !== liveRefs.current.isolatedKey) continue;
        const tBroad = rayIntersectsAABB(ray.o, ray.d, b.min, b.max);
        if (tBroad === null || tBroad >= bestT) continue;
        let hitT: number | null = null;
        if (Array.isArray(b.subBoxes) && b.subBoxes.length > 0) {
          for (const [smin, smax] of b.subBoxes) {
            const ts = rayIntersectsAABB(ray.o, ray.d, smin, smax);
            if (ts !== null && (hitT === null || ts < hitT)) hitT = ts;
          }
        } else {
          hitT = tBroad;
        }
        if (hitT !== null && hitT < bestT) {
          bestT = hitT;
          best = b;
        }
      }
      return resolveEffectiveBuilding(best);
    };

    const onMouseDown = (ev: MouseEvent) => {
      finishChoreoOnInteract();
      if (ev.button === 2 || ev.button === 1 || ev.shiftKey) {
        panning = true;
      } else if (ev.button === 0) {
        dragging = true;
      }
      moved = false;
      lastX = ev.clientX;
      lastY = ev.clientY;
    };

    const onMouseMove = (ev: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      const mx = ev.clientX - rect.left;
      const my = ev.clientY - rect.top;
      const dx = ev.clientX - lastX;
      const dy = ev.clientY - lastY;
      if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
      lastX = ev.clientX;
      lastY = ev.clientY;

      const c = liveRefs.current.cam;
      if (dragging) {
        c.targetYaw -= dx * 0.0062;
        c.targetPitch = Math.max(-0.85, Math.min(1.32, c.targetPitch + dy * 0.0052));
        return;
      }
      if (panning) {
        const panScale = c.dist * 0.0014;
        const rx = Math.cos(c.yaw);
        const rz = -Math.sin(c.yaw);
        const fx = Math.sin(c.yaw);
        const fz = Math.cos(c.yaw);
        c.ttx -= (rx * dx - fx * dy * Math.sin(c.pitch)) * panScale;
        c.ttz -= (rz * dx - fz * dy * Math.sin(c.pitch)) * panScale;
        c.tty += dy * Math.cos(c.pitch) * panScale * 0.75;
        return;
      }

      const hit = raycastAt(mx, my);
      liveRefs.current.hoveredBldg = hit;
      liveRefs.current.lastHoverPos = hit ? { x: mx, y: my } : null;
      canvas.style.cursor = hit ? "pointer" : "grab";
    };

    const onMouseUp = (ev: MouseEvent) => {
      const wasClick = (dragging || panning) && !moved && ev.button === 0;
      dragging = false;
      panning = false;
      if (!wasClick) return;
      const rect = canvas.getBoundingClientRect();
      const hit = raycastAt(ev.clientX - rect.left, ev.clientY - rect.top);
      if (hit) {
        focusBuildingOrEquipment(hit);
      } else {
        setSelectedNodeKey(null);
        liveRefs.current.activeFloorSlice = null;
        setFloorPanel(null);
        onSelectNode?.(null, null);
      }
    };

    const onWheel = (ev: WheelEvent) => {
      ev.preventDefault();
      finishChoreoOnInteract();
      const c = liveRefs.current.cam;
      const factor = ev.deltaY > 0 ? 1.11 : 0.9;
      c.targetDist = Math.max(0.75, Math.min(34.0, c.targetDist * factor));
    };

    const onContext = (ev: MouseEvent) => ev.preventDefault();

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.target instanceof HTMLInputElement || ev.target instanceof HTMLTextAreaElement) return;
      const k = ev.key.toLowerCase();
      if (k === "r") setAutoRotate((v) => !v);
      else if (k === "l") setLabelsVisible((v) => !v);
      else if (k === "f") setPipeFlowEnabled((v) => !v);
      else if (k === "0") {
        setIsolatedKey(null);
        if (sceneSpec.camera) {
          applyCameraPose(
            {
              position: sceneSpec.camera.position,
              target: sceneSpec.camera.target,
              space: sceneSpec.camera.space ?? (Boolean(sceneSpec.campusEnv) ? "model" : "norm"),
            },
            false,
          );
        }
      } else if (ev.key === "Escape") {
        setIsolatedKey(null);
        setFloorPanel(null);
        liveRefs.current.activeFloorSlice = null;
        setWxMenuOpen(false);
        setLegendOpen(false);
        setGuideOpen(false);
      }
    };

    canvas.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("contextmenu", onContext);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      canvas.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("contextmenu", onContext);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [sceneSpec, resolveEffectiveBuilding, focusBuildingOrEquipment, applyCameraPose, onSelectNode]);

  // Directory items (20 campus buildings OR plant equipment)
  const directoryData = useMemo(() => {
    if (isCampusScene) {
      const cats = [
        { id: "all", name: "全部" },
        { id: "focus", name: "重点机房" },
        { id: "医疗主楼", name: "医疗主楼" },
        { id: "门诊医技", name: "门诊医技" },
        { id: "后勤保障", name: "后勤保障" },
      ];
      const list = activeBuildings
        .filter((b) => b.isCampusBldg)
        .filter((b) => {
          if (dirCategory === "focus") return Boolean(b.isFocus || b.entryFloor === "B1");
          if (dirCategory !== "all") return b.bldgCat === dirCategory;
          return true;
        })
        .filter((b) => {
          if (!dirSearch.trim()) return true;
          const q = dirSearch.trim().toLowerCase();
          return `${b.name} ${b.shortName ?? ""} ${b.usage ?? ""}`.toLowerCase().includes(q);
        });
      return { title: `🏢 院区楼栋名录 (${activeBuildings.filter((b) => b.isCampusBldg).length})`, cats, items: list };
    }
    const cats = sceneSpec.plantEnv?.equipmentCategories || [{ id: "all", name: "全部" }];
    const list = activeBuildings
      .filter((b) => !b.isCampusBldg)
      .filter((b) => (dirCategory === "all" ? true : b.category === dirCategory))
      .filter((b) => {
        if (!dirSearch.trim()) return true;
        const q = dirSearch.trim().toLowerCase();
        return `${b.name} ${b.shortName ?? ""} ${b.modelSpec ?? ""}`.toLowerCase().includes(q);
      });
    return { title: `⚙ 现场设备名录 (${activeBuildings.filter((b) => !b.isCampusBldg).length})`, cats, items: list };
  }, [isCampusScene, activeBuildings, dirCategory, dirSearch, sceneSpec]);

  // Selected equipment card data
  const selectedEquipDetail = useMemo(() => {
    if (!selectedNodeKey || isCampusScene) return null;
    const b = activeBuildings.find((x) => x.nodeName === selectedNodeKey);
    const cat = catalogByNode.get(selectedNodeKey);
    const ob = bindingByNode.get(selectedNodeKey);
    const techSpec = cat?.techSpec || ob?.techSpec || null;
    const dev = nodeDeviceMap.get(selectedNodeKey);
    const st = resolveNodeStatus(selectedNodeKey);
    return {
      nodeName: selectedNodeKey,
      title: dev?.label || dev?.name || cat?.name || b?.name || selectedNodeKey,
      modelSpec: techSpec?.modelSpec || b?.modelSpec || "",
      desc: techSpec?.desc || "",
      params: (techSpec?.params || []) as Array<[string, string]>,
      metricDefs: (techSpec?.metricDefs || []) as Array<{ key: string; label: string; unit: string; max: number }>,
      device: dev || null,
      status: st,
      rawBldg: b,
    };
  }, [selectedNodeKey, isCampusScene, activeBuildings, catalogByNode, bindingByNode, nodeDeviceMap, resolveNodeStatus]);

  // Execute through the controlled platform endpoint. Local preview remains visual-only.
  const triggerEquipmentCommand = async (
    nodeName: string,
    action: "start" | "stop" | "reset_fault" | "standby" | "maint",
  ) => {
    const dev = nodeDeviceMap.get(nodeName);
    const nextVisual =
      action === "start"
        ? "running"
        : action === "stop"
          ? "idle"
          : action === "standby"
            ? "standby"
            : action === "maint"
              ? "maint"
              : "running";
    setManualStatusMap((prev) => ({ ...prev, [nodeName]: nextVisual }));

    const profile = getAdoptedRoleProfile();
    const controlBlockReason = !dev?.id
      ? "当前模型节点未绑定平台设备"
      : !isValidPlatformUuid(dev.id)
        ? "当前设备不是平台实体 UUID"
        : !auth?.token
          ? "当前为本地预览会话，未接入平台控制"
          : profile?.energyRole === "viewer" || profile?.allowEnergyControl === false
            ? "当前账号没有设备控制权限"
            : null;
    if (controlBlockReason) {
      setRpcToast(
        `已切换 ${nodeName}# 本地孪生工况：${STATUS_BADGE_META[nextVisual]?.label || nextVisual}（${controlBlockReason}）`,
      );
      return;
    }
    setRpcBusy(true);
    try {
      const response = action === "reset_fault"
        ? await executeControlledReset(auth, {
            deviceId: dev!.id,
            reason: `三维运行态设备「${dev!.label || dev!.name}」受控故障复位`,
            sceneId: controlScopeId,
          })
        : action === "start" || action === "stop"
          ? await executeControlledSwitch(auth, {
              deviceId: dev!.id,
              targetState: action === "start" ? "START" : "STOP",
              reason: `三维运行态设备「${dev!.label || dev!.name}」受控${action === "start" ? "启动" : "停机"}`,
              sceneId: controlScopeId,
            })
          : null;
      if (response && response.ok === false) {
        throw new Error(response.blockedReason || "平台护栏或现场联锁拒绝了本次操作");
      }
      setRpcToast(
        response
          ? `平台已受理设备「${dev!.label || dev!.name}」的受控指令，三维状态暂显示为「${STATUS_BADGE_META[nextVisual]?.label}」`
          : `已切换 ${nodeName}# 本地孪生工况：${STATUS_BADGE_META[nextVisual]?.label || nextVisual}（该动作需通过专用受控接口）`,
      );
    } catch (err) {
      setRpcToast(err instanceof Error ? err.message : "平台未确认本次受控指令");
    } finally {
      setRpcBusy(false);
    }
  };

  // Bottom dock status counts (for plant / chiller scenes)
  const statusCounts = useMemo(() => {
    const counts = {
      all: 0,
      running: 0,
      standby: 0,
      idle: 0,
      fault: 0,
      alarm: 0,
      maint: 0,
    };
    if (isCampusScene) return counts;
    const eqList = activeBuildings.filter((b) => !b.isCampusBldg);
    counts.all = eqList.length;
    const bucket = counts as Record<string, number>;
    for (const b of eqList) {
      const st = resolveNodeStatus(b.nodeName);
      const prevCnt = bucket[st.statusKey];
      if (prevCnt !== undefined) bucket[st.statusKey] = prevCnt + 1;
    }
    return counts;
  }, [isCampusScene, activeBuildings, resolveNodeStatus]);

  const activeWeatherSpec = WEATHER_BY_ID[manualWeatherId || liveFeed?.id || "clear"] ?? CLEAR_WEATHER_FALLBACK;
  const activePeriodLabel = manualSolarMinutes !== null ? formatMinutesHHMM(manualSolarMinutes) : manualPeriod || "实时";
  const effectiveWindScale = manualWindScale ?? activeWeatherSpec.windScale;

  const handleJumpToBasement = (nodeName?: string | null) => {
    const targetId = portalTarget?.topologyId || "7b24b900-ef37-11f1-ab10-4ba0b32640cd";
    const targetLbl = portalTarget?.label || "医院 · 10号楼地下冷热源机房";
    onEnterPortal?.(targetId, targetLbl, nodeName ?? "10号住院楼");
  };

  const rootClassName = [
    styles.root,
    mode === "studio" ? styles.studioMode : "",
    effectiveHudFramed ? styles.hudFramed : "",
    effectiveBottomCards ? styles.hasBottomCards : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={rootClassName} data-testid="showcase-webgl-viewport">
      <canvas ref={glCanvasRef} className={styles.glCanvas} />
      <canvas ref={hudCanvasRef} className={styles.hudCanvas} />

      {/* 3D Projected Labels & Side Floor Badges */}
      <div className={styles.labelLayer}>
        {projectedLabels.map((item) => (
          <div
            key={item.key}
            className={
              item.isCampus
                ? `${styles.lblTag} ${styles.lblTagCampus} ${item.isKey ? styles.lblTagCampusKey : ""} ${item.isSelected ? styles.lblTagCampusSelected : ""}`
                : `${styles.lblTag} ${item.isFault ? styles.lblTagFault : item.isAlarm ? styles.lblTagAlarm : ""} ${item.isSelected ? styles.lblTagSelected : ""}`
            }
            style={{ left: `${item.x.toFixed(1)}px`, top: `${item.y.toFixed(1)}px` }}
            onClick={(ev) => {
              ev.stopPropagation();
              const b = activeBuildings.find((x) => x.nodeName === item.key);
              if (b) focusBuildingOrEquipment(b);
            }}
          >
            {!item.isCampus && item.dotColor ? (
              <span className={styles.eqDot} style={{ background: item.dotColor, color: item.dotColor }} />
            ) : null}
            <span>{item.shortLbl}</span>
            {item.metaText ? <span className={styles.eqMeta}>{item.metaText}</span> : null}
          </div>
        ))}

        {projectedFloors.map((fl) => (
          <div
            key={`${fl.bldgNode}-${fl.levelKey}`}
            className={`${styles.lblFloor} ${fl.active ? styles.lblFloorActive : ""} ${fl.isPortal ? styles.lblFloorPortal : ""}`}
            style={{ left: `${fl.x.toFixed(1)}px`, top: `${fl.y.toFixed(1)}px` }}
            onClick={(ev) => {
              ev.stopPropagation();
              if (fl.active && fl.isPortal && onEnterPortal) {
                handleJumpToBasement(fl.bldgNode);
                return;
              }
              const row = floorPanel?.rows.find((r) => r.levelKey === fl.levelKey) || null;
              liveRefs.current.activeFloorSlice = row ? { min: row.min, max: row.max } : null;
              setFloorPanel((prev) => (prev ? { ...prev, levelKey: fl.levelKey } : null));
            }}
          >
            {fl.levelKey}
            {fl.isPortal && onEnterPortal ? " · 机房 ↘" : ""}
          </div>
        ))}
      </div>

      {/* Top-Center View Presets + Weather/Day-Noon-Night + Pipe Controls (Positioned inside safe center 3D stage) */}
      {showEngineControls ? <div className={styles.topFloatingBar}>
        <div className={styles.pillRow}>
          {sceneSpec.viewPresets.map((vp) => (
            <button
              key={vp.id}
              type="button"
              className={`${styles.vpPill} ${activePresetId === vp.id ? styles.vpPillActive : ""}`}
              onClick={() => {
                setActivePresetId(vp.id);
                setIsolatedKey(null);
                if (vp.id === "bird" || vp.id === "overview") {
                  setFloorPanel(null);
                  liveRefs.current.activeFloorSlice = null;
                }
                applyCameraPose(vp, false);
              }}
            >
              {vp.label}
            </button>
          ))}

          <span className={styles.divider} />

          {/* Weather & Day/Noon/Night Trigger */}
          <button
            type="button"
            data-testid="showcase-weather-btn"
            className={styles.wxTriggerBtn}
            onClick={() => {
              setWxMenuOpen((v) => !v);
              setLegendOpen(false);
              setGuideOpen(false);
            }}
          >
            <span>{outdoorSkyActive ? activeWeatherSpec.icon : "⚙"}</span>
            <span>
              {outdoorSkyActive
                ? `${activeWeatherSpec.label} · ${activePeriodLabel} · ${effectiveWindScale}级风`
                : `${CANVAS_ENV_THEMES[canvasTheme]?.shortName || "工业深色"} · 天气昼夜`}
            </span>
            <span>▾</span>
          </button>

          {hasPipes ? (
            <>
              <span className={styles.divider} />
              {(["solid", "glass", "cut"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`${styles.vpPill} ${pipeLook === m ? styles.vpPillActive : ""}`}
                  onClick={() => setPipeLook(m)}
                >
                  {m === "solid" ? "实体" : m === "glass" ? "透明" : "剖面"}
                </button>
              ))}
              <button
                type="button"
                className={`${styles.vpPill} ${pipeFlowEnabled ? styles.vpPillActive : ""}`}
                onClick={() => setPipeFlowEnabled((v) => !v)}
              >
                {pipeFlowEnabled ? "⇢ 水流" : "⏸ 水流"}
              </button>
              <button
                type="button"
                className={`${styles.vpPill} ${showPipes ? styles.vpPillActive : ""}`}
                onClick={() => setShowPipes((v) => !v)}
              >
                {showPipes ? "管网" : "隐管"}
              </button>
            </>
          ) : null}

          <span className={styles.divider} />

          <button
            type="button"
            className={`${styles.vpPill} ${directoryOpen ? styles.vpPillActive : ""}`}
            onClick={() => setDirectoryOpen((v) => !v)}
          >
            {isCampusScene ? "🏢 楼栋" : "📋 台账"}
          </button>
          <button
            type="button"
            className={`${styles.vpPill} ${autoRotate ? styles.vpPillActive : ""}`}
            onClick={() => setAutoRotate((v) => !v)}
          >
            ⟳ 自转
          </button>
          <button
            type="button"
            className={`${styles.vpPill} ${labelsVisible ? styles.vpPillActive : ""}`}
            onClick={() => setLabelsVisible((v) => !v)}
          >
            ◎ 标注
          </button>
          {!isCampusScene ? (
            <button
              type="button"
              className={`${styles.vpPill} ${canvasTheme === "industrial-light" ? styles.vpPillActive : ""}`}
              onClick={() => {
                setOutdoorSkyActive(false);
                setCanvasTheme((t) => (t === "industrial-light" ? "industrial-dark" : "industrial-light"));
              }}
            >
              {canvasTheme === "industrial-light" ? "☀ 浅底" : "◐ 深浅"}
            </button>
          ) : null}
          {onTogglePureScene ? (
            <button
              type="button"
              className={`${styles.vpPill} ${pureScene ? styles.vpPillActive : ""}`}
              onClick={onTogglePureScene}
              title={pureScene ? "恢复两侧数据微件面板" : "收起两侧面板进入纯净全屏实景"}
            >
              {pureScene ? "▣ 面板" : "🏛 实景"}
            </button>
          ) : null}
          <button
            type="button"
            className={`${styles.vpPill} ${legendOpen ? styles.vpPillActive : ""}`}
            onClick={() => {
              setLegendOpen((v) => !v);
              setWxMenuOpen(false);
              setGuideOpen(false);
            }}
          >
            ◈ 图例
          </button>
          <button
            type="button"
            className={`${styles.vpPill} ${guideOpen ? styles.vpPillActive : ""}`}
            onClick={() => {
              setGuideOpen((v) => !v);
              setWxMenuOpen(false);
              setLegendOpen(false);
            }}
          >
            ?
          </button>
          <span className={styles.rowLabel} style={{ fontFamily: "ui-monospace, monospace" }}>
            {fpsText}
          </span>
        </div>

        {/* Weather + Time-of-Day (黎明/白天/中午/黄昏/夜晚/深夜) + Snow/Strong-Wind Popover */}
        {wxMenuOpen ? (
          <div className={styles.wxPopover} data-testid="showcase-weather-popover">
            <div className={styles.wxHeader}>
              <span>📍 太原实景天文坐标 (37.81°N, 112.56°E)</span>
              <button type="button" className={styles.wxChip} onClick={() => setWxMenuOpen(false)}>
                收起 ✕
              </button>
            </div>

            <div className={styles.wxSubRow}>
              <span>
                {liveFeed
                  ? `🛰 在线实况：${liveFeed.label}${liveFeed.tempC !== null ? ` · ${liveFeed.tempC.toFixed(1)}℃` : ""} · ${liveFeed.windScale}级风`
                  : "☀ 物理天文日照与三维体积气象引擎"}
              </span>
              <span style={{ display: "inline-flex", gap: 5 }}>
                {!isCampusScene && outdoorSkyActive ? (
                  <button type="button" className={styles.wxChip} onClick={() => setOutdoorSkyActive(false)}>
                    ⚙ 切回工业纯色底
                  </button>
                ) : null}
                <button
                  type="button"
                  className={styles.wxChip}
                  onClick={() => {
                    setOutdoorSkyActive(true);
                    setManualWeatherId(null);
                    setManualWindScale(null);
                    void refreshLiveWeather(true);
                  }}
                >
                  ↻ 同步实况
                </button>
              </span>
            </div>

            {/* 24h Solar Slider */}
            <div className={styles.wxSectionBox}>
              <div className={styles.wxSectionTitle}>
                <span>⏱ 日照轨迹</span>
                <span style={{ color: "#38bdf8", fontFamily: "ui-monospace, monospace" }}>
                  {manualSolarMinutes !== null ? formatMinutesHHMM(manualSolarMinutes) : activePeriodLabel}
                </span>
              </div>
              <TbInput
                type="range"
                min={0}
                max={1435}
                step={5}
                value={manualSolarMinutes ?? 735}
                onChange={(ev) => {
                  setOutdoorSkyActive(true);
                  setManualPeriod(null);
                  setManualSolarMinutes(Number(ev.target.value));
                }}
                style={{ width: "100%", accentColor: "#38bdf8", cursor: "pointer" }}
              />
            </div>

            {/* Day / Noon / Night 6-Period Presets */}
            <div className={styles.wxSectionBox}>
              <div className={styles.wxSectionTitle}>
                <span>☀ 时段光影</span>
              </div>
              <div className={styles.wxChipGrid}>
                <button
                  type="button"
                  className={`${styles.wxChip} ${outdoorSkyActive && manualPeriod === null && manualSolarMinutes === null ? styles.wxChipActive : ""}`}
                  onClick={() => {
                    setOutdoorSkyActive(true);
                    setManualPeriod(null);
                    setManualSolarMinutes(null);
                  }}
                >
                  实时自动
                </button>
                {GEO_PERIOD_LIST.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    data-testid={`period-${p.id}`}
                    className={`${styles.wxChip} ${outdoorSkyActive && manualPeriod === p.id && manualSolarMinutes === null ? styles.wxChipActive : ""}`}
                    onClick={() => {
                      setOutdoorSkyActive(true);
                      setManualSolarMinutes(null);
                      setManualPeriod(p.id);
                    }}
                  >
                    {p.icon} {p.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 15 Weather Presets */}
            <div className={styles.wxSectionBox}>
              <div className={styles.wxSectionTitle}>
                <span>❄ 天气效果</span>
                {manualWeatherId === "thunderstorm" ? (
                  <button
                    type="button"
                    className={styles.wxChip}
                    onClick={() => {
                      forceLightningRef.current = performance.now() * 0.001;
                    }}
                  >
                    ⚡ 触发闪电
                  </button>
                ) : null}
              </div>
              <div className={styles.wxChipGrid}>
                <button
                  type="button"
                  className={`${styles.wxChip} ${outdoorSkyActive && manualWeatherId === null ? styles.wxChipActive : ""}`}
                  onClick={() => {
                    setOutdoorSkyActive(true);
                    setManualWeatherId(null);
                    setManualWindScale(null);
                  }}
                >
                  实测自动{liveFeed ? ` (${liveFeed.label})` : ""}
                </button>
                {WEATHER_PRESETS.map((wx) => (
                  <button
                    key={wx.id}
                    type="button"
                    data-testid={`weather-${wx.id}`}
                    className={`${styles.wxChip} ${outdoorSkyActive && manualWeatherId === wx.id ? styles.wxChipActive : ""}`}
                    onClick={() => {
                      setOutdoorSkyActive(true);
                      setManualWeatherId(wx.id);
                      setManualWindScale(null);
                    }}
                  >
                    {wx.icon} {wx.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Wind Force Slider (0~10 Beaufort) */}
            <div className={styles.wxSectionBox}>
              <div className={styles.wxSectionTitle}>
                <span>🌬 风力等级</span>
                <span style={{ color: "#38bdf8" }}>{effectiveWindScale} 级风</span>
              </div>
              <TbInput
                type="range"
                min={0}
                max={10}
                step={1}
                value={effectiveWindScale}
                onChange={(ev) => {
                  setOutdoorSkyActive(true);
                  setManualWindScale(Number(ev.target.value));
                }}
                style={{ width: "100%", accentColor: "#22d3ee", cursor: "pointer" }}
              />
            </div>

            {/* Campus Boundary Light Curtain */}
            {isCampusScene ? (
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: 11, fontWeight: 600, color: "#cbd5e1" }}>✨ 院区红线脉冲光幕与周边压暗</span>
                <div style={{ display: "flex", gap: 4 }}>
                  {(
                    [
                      ["off", "关闭"],
                      ["weak", "弱"],
                      ["mid", "中"],
                      ["strong", "强"],
                    ] as const
                  ).map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      className={`${styles.wxChip} ${boundaryGlow === k ? styles.wxChipActive : ""}`}
                      onClick={() => setBoundaryGlow(k)}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </div> : null}

      {/* 18px Breathing Edge Grips when in Pure Scene Mode (click either side to summon HUD columns back) */}
      {pureScene && onTogglePureScene ? (
        <>
          <button
            type="button"
            className={styles.edgeGripLeft}
            onClick={onTogglePureScene}
            title="展开左侧数据微件面板"
          >
            ▸
          </button>
          <button
            type="button"
            className={styles.edgeGripRight}
            onClick={onTogglePureScene}
            title="展开右侧数据微件面板"
          >
            ◂
          </button>
        </>
      ) : null}

      {/* Left Directory Panel (20 Campus Buildings OR 32/13 Plant Equipment) */}
      {directoryOpen ? (
        <aside className={styles.directoryPanel}>
          <div className={styles.dirHeader}>
            <strong style={{ fontSize: 13, color: "#38bdf8" }}>{directoryData.title}</strong>
            <button type="button" className={styles.wxChip} onClick={() => setDirectoryOpen(false)}>
              收起 ✕
            </button>
          </div>
          <div className={styles.wxChipGrid} style={{ marginBottom: 7 }}>
            {directoryData.cats.map((c: any) => (
              <button
                key={c.id}
                type="button"
                className={`${styles.wxChip} ${dirCategory === c.id ? styles.wxChipActive : ""}`}
                onClick={() => setDirCategory(c.id)}
              >
                {c.name}
              </button>
            ))}
          </div>
          <TbInput
            className={styles.dirSearch}
            placeholder={isCampusScene ? "搜索楼栋名称或医疗用途…" : "搜索设备名称、型号或编号…"}
            value={dirSearch}
            onChange={(ev) => setDirSearch(ev.target.value)}
          />
          <div className={styles.dirList}>
            {directoryData.items.map((b: any) => {
              const st = !isCampusScene ? resolveNodeStatus(b.nodeName) : null;
              const badge = st ? STATUS_BADGE_META[st.statusKey] || STATUS_BADGE_META.unknown : null;
              return (
                <button
                  key={b.nodeName}
                  type="button"
                  className={`${styles.dirRow} ${selectedNodeKey === b.nodeName ? styles.dirRowActive : ""}`}
                  onClick={() => focusBuildingOrEquipment(b)}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        color: "#f8fafc",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {b.name || b.nodeName}
                    </div>
                    <div
                      style={{
                        fontSize: 10.5,
                        color: "#94a3b8",
                        marginTop: 2,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {isCampusScene ? [b.floorsLabel, b.usage].filter(Boolean).join(" · ") : b.modelSpec || "现场设备"}
                    </div>
                  </div>
                  {isCampusScene ? (
                    <span
                      style={{
                        fontSize: 10.5,
                        fontWeight: 700,
                        color: b.entryFloor === "B1" ? "#34d399" : "#7dd3fc",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {b.entryFloor === "B1" ? "🌀 B1机房 ↗" : "分层 ▸"}
                    </span>
                  ) : badge ? (
                    <span
                      style={{
                        fontSize: 10,
                        padding: "2px 7px",
                        borderRadius: 999,
                        background: badge.bg,
                        color: badge.color,
                        fontWeight: 700,
                        whiteSpace: "nowrap",
                      }}
                    >
                      ● {badge.label}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </aside>
      ) : null}

      {/* Right Building Floor-Slice Panel (Campus Mode) */}
      {floorPanel ? (
        <aside className={styles.floorPanel}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 6 }}>
            <div>
              <strong style={{ fontSize: 13.5, color: "#7dd3fc", display: "block" }}>{floorPanel.title}</strong>
              <span style={{ fontSize: 11, color: "#94a3b8" }}>{floorPanel.floorsLabel || "逐层三维层切导航"}</span>
            </div>
            <button
              type="button"
              className={styles.wxChip}
              onClick={() => {
                setFloorPanel(null);
                liveRefs.current.activeFloorSlice = null;
              }}
            >
              ✕
            </button>
          </div>
          {floorPanel.usage ? (
            <div
              style={{
                fontSize: 11,
                color: "#cbd5e1",
                padding: "6px 8px",
                borderRadius: 7,
                background: "rgba(15,23,42,0.8)",
                marginTop: 7,
              }}
            >
              {floorPanel.usage}
            </div>
          ) : null}
          <div className={styles.floorList}>
            {floorPanel.rows.map((r) => (
              <button
                key={r.levelKey}
                type="button"
                className={`${styles.floorBtn} ${floorPanel.levelKey === r.levelKey ? styles.floorBtnActive : ""}`}
                onClick={() => {
                  liveRefs.current.activeFloorSlice = { min: r.min, max: r.max };
                  setFloorPanel((prev) => (prev ? { ...prev, levelKey: r.levelKey } : null));
                }}
              >
                <span>
                  {r.label}
                  {r.isPortal ? " 🌀" : ""}
                </span>
                <span style={{ fontSize: 10.5, color: "#94a3b8" }}>{r.elevText}</span>
              </button>
            ))}
          </div>
          {floorPanel.hasPortal && onEnterPortal ? (
            <button
              type="button"
              className={styles.floorPortalBtn}
              onClick={() => handleJumpToBasement(floorPanel.nodeName)}
            >
              🌀 穿越进入 10号楼地下冷热源机房
            </button>
          ) : null}
        </aside>
      ) : null}

      {/* Selected Equipment TechSpec + Isolation + Modbus RPC Control Card */}
      {selectedEquipDetail && !hideEquipmentDetail ? (
        <aside className={styles.equipDetailCard}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
            <div>
              <div style={{ fontSize: 14, fontWeight: 700, color: "#f8fafc" }}>{selectedEquipDetail.title}</div>
              {selectedEquipDetail.modelSpec ? (
                <div style={{ fontSize: 11, color: "#7dd3fc", marginTop: 2 }}>{selectedEquipDetail.modelSpec}</div>
              ) : null}
            </div>
            <div style={{ display: "flex", gap: 5, alignItems: "center" }}>
              <span
                style={{
                  fontSize: 10.5,
                  padding: "2px 8px",
                  borderRadius: 999,
                  background: STATUS_BADGE_META[selectedEquipDetail.status.statusKey]?.bg,
                  color: STATUS_BADGE_META[selectedEquipDetail.status.statusKey]?.color,
                  fontWeight: 700,
                }}
              >
                ● {STATUS_BADGE_META[selectedEquipDetail.status.statusKey]?.label}
              </span>
              <button
                type="button"
                className={styles.wxChip}
                onClick={() => {
                  setSelectedNodeKey(null);
                  setIsolatedKey(null);
                  onSelectNode?.(null, null);
                }}
              >
                ✕
              </button>
            </div>
          </div>

          {selectedEquipDetail.desc ? (
            <div
              style={{
                fontSize: 11,
                color: "#94a3b8",
                borderLeft: "2px solid #38bdf8",
                paddingLeft: 8,
                margin: "8px 0",
                lineHeight: 1.45,
              }}
            >
              {selectedEquipDetail.desc}
            </div>
          ) : null}

          {/* Live Telemetry Metrics */}
          {selectedEquipDetail.metricDefs.length > 0 ? (
            <div className={styles.wxSectionBox} style={{ marginBottom: 8 }}>
              <div className={styles.wxSectionTitle}>
                <span>📡 实时测点</span>
              </div>
              {selectedEquipDetail.metricDefs.map((m) => {
                const rawVal = selectedEquipDetail.status.tele?.[m.key];
                const numVal = rawVal !== undefined && rawVal !== null ? Number(rawVal) : null;
                return (
                  <div
                    key={m.key}
                    style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, padding: "2px 0" }}
                  >
                    <span style={{ color: "#94a3b8" }}>{m.label}</span>
                    <strong style={{ color: "#e0f2fe" }}>
                      {numVal !== null && Number.isFinite(numVal) ? `${numVal.toFixed(1)} ${m.unit}` : `-- ${m.unit}`}
                    </strong>
                  </div>
                );
              })}
            </div>
          ) : null}

          {/* Nameplate TechSpec Table */}
          {selectedEquipDetail.params.length > 0 ? (
            <div style={{ marginBottom: 9 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: "#7dd3fc", marginBottom: 4 }}>◆ 铭牌技术参数</div>
              {selectedEquipDetail.params.map(([k, v]) => (
                <div key={k} className={styles.paramRow}>
                  <span style={{ color: "#94a3b8" }}>{k}</span>
                  <strong style={{ color: "#f1f5f9" }}>{v}</strong>
                </div>
              ))}
            </div>
          ) : null}

          {/* Focus & Isolate Row */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, marginBottom: 8 }}>
            <button
              type="button"
              className={`${styles.vpPill} ${styles.vpPillActive}`}
              onClick={() => {
                if (selectedEquipDetail.rawBldg) focusBuildingOrEquipment(selectedEquipDetail.rawBldg);
              }}
            >
              🎯 聚焦查看
            </button>
            <button
              type="button"
              className={`${styles.vpPill} ${isolatedKey === selectedEquipDetail.nodeName ? styles.vpPillActive : ""}`}
              onClick={() =>
                setIsolatedKey((cur) => (cur === selectedEquipDetail.nodeName ? null : selectedEquipDetail.nodeName))
              }
            >
              {isolatedKey === selectedEquipDetail.nodeName ? "退出单体隔离" : "🔍 单机隔离显示"}
            </button>
          </div>

          {/* 6-State & Modbus RPC Control Buttons */}
          <div style={{ fontSize: 11, fontWeight: 700, color: "#7dd3fc", marginBottom: 5 }}>
            ⚡ 远程控制
          </div>
          <div className={styles.wxChipGrid}>
            <button
              type="button"
              disabled={rpcBusy}
              className={styles.wxChip}
              style={{ borderColor: "#22c55e", color: "#4ade80" }}
              onClick={() => void triggerEquipmentCommand(selectedEquipDetail.nodeName, "start")}
            >
              ▶ 启动运行
            </button>
            <button
              type="button"
              disabled={rpcBusy}
              className={styles.wxChip}
              style={{ borderColor: "#ef4444", color: "#f87171" }}
              onClick={() => void triggerEquipmentCommand(selectedEquipDetail.nodeName, "stop")}
            >
              ■ 远程停机
            </button>
            <button
              type="button"
              disabled={rpcBusy}
              className={styles.wxChip}
              onClick={() => void triggerEquipmentCommand(selectedEquipDetail.nodeName, "standby")}
            >
              ● 设为备用
            </button>
            <button
              type="button"
              disabled={rpcBusy}
              className={styles.wxChip}
              onClick={() => void triggerEquipmentCommand(selectedEquipDetail.nodeName, "maint")}
            >
              🔧 检修挂牌
            </button>
            <button
              type="button"
              disabled={rpcBusy}
              className={styles.wxChip}
              style={{ borderColor: "#38bdf8", color: "#7dd3fc" }}
              onClick={() => void triggerEquipmentCommand(selectedEquipDetail.nodeName, "reset_fault")}
            >
              ↻ 40057 故障复位
            </button>
          </div>
        </aside>
      ) : null}

      {/* Legend Popover */}
      {legendOpen ? (
        <aside className={styles.sidePopover}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <strong style={{ fontSize: 13, color: "#38bdf8" }}>
              {isCampusScene ? "◈ 院区三维实景图例" : "◈ 设备分类与管道介质分路开关"}
            </strong>
            <button type="button" className={styles.wxChip} onClick={() => setLegendOpen(false)}>
              ✕
            </button>
          </div>
          {isCampusScene ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 11.5, color: "#cbd5e1" }}>
              <div>
                ● <span style={{ color: "#34d399" }}>10号住院楼</span>：屋面7台风冷热泵与双冷塔，点击 B1 层一键穿越进入地下冷热源机房
              </div>
              <div>
                ● <span style={{ color: "#38bdf8" }}>20栋实景医疗楼群</span>：点击任意建筑展开逐层楼板三维层切
              </div>
              <div>
                ● <span style={{ color: "#22d3ee" }}>院区红线光幕</span>：支持在天气菜单切换 关 / 弱 / 中 / 强
              </div>
              <div>
                ● <span style={{ color: "#fbbf24" }}>太原天文日照与15种气象</span>：支持白天/中午/夜晚切换、六瓣雪花积雪与大风流线
              </div>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ fontSize: 11, color: "#94a3b8" }}>管网显隐</div>
              {(sceneSpec.plantEnv?.pipeColorRules || []).map((r: any) => {
                const checked = !hiddenPipeMedia.has(r.medium);
                return (
                  <label
                    key={r.medium}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      padding: "5px 8px",
                      borderRadius: 7,
                      background: "rgba(15,23,42,0.8)",
                      cursor: "pointer",
                      fontSize: 11.5,
                    }}
                  >
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                      <TbInput
                        type="checkbox"
                        checked={checked}
                        onChange={(ev) => {
                          setHiddenPipeMedia((prev) => {
                            const next = new Set(prev);
                            if (ev.target.checked) next.delete(r.medium);
                            else next.add(r.medium);
                            return next;
                          });
                        }}
                      />
                      <span
                        style={{ width: 14, height: 6, borderRadius: 3, background: r.hex, display: "inline-block" }}
                      />
                      <strong>{r.label}</strong>
                    </span>
                    <span style={{ fontSize: 10.5, color: "#94a3b8" }}>{r.spec}</span>
                  </label>
                );
              })}
              {(sceneSpec.plantEnv?.flowLoops || []).length > 0 ? (
                <>
                  <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 4 }}>水力与通讯循环回路</div>
                  {(sceneSpec.plantEnv?.flowLoops || []).map((lp: any) => (
                    <div
                      key={lp.id}
                      style={{
                        fontSize: 10.5,
                        color: "#cbd5e1",
                        padding: "5px 8px",
                        borderRadius: 6,
                        background: "rgba(15,23,42,0.7)",
                        borderLeft: `2px solid ${lp.color || "#38bdf8"}`,
                      }}
                    >
                      <strong>{lp.name}</strong>：{lp.route}
                    </div>
                  ))}
                </>
              ) : null}
            </div>
          )}
        </aside>
      ) : null}

      {/* Guide Popover */}
      {guideOpen ? (
        <aside className={styles.sidePopover}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <strong style={{ fontSize: 13, color: "#38bdf8" }}>? 三维交互与快捷键指南</strong>
            <button type="button" className={styles.wxChip} onClick={() => setGuideOpen(false)}>
              ✕
            </button>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 11.5, color: "#cbd5e1", lineHeight: 1.5 }}>
            <div>
              <b>鼠标漫游</b>：左键环绕旋转 · 右键(或 Shift+左键)平移 · 滚轮无级缩放
            </div>
            <div>
              <b>天气与昼夜</b>：点击顶栏气象胶囊切换 白天/中午/夜晚、24h 太阳轨迹、小雪/大雪/暴风雪/大风/雷阵雨
            </div>
            <div>
              <b>楼栋层切与下钻</b>：医院全院区点击「10号住院楼」展开楼层切片，点 B1 层穿越进入地下冷热源机房
            </div>
            <div>
              <b>设备隔离与控台</b>：机房点击任意机组查看铭牌参数、单机隔离及远程启停 / 40057 复位
            </div>
            <div>
              <b>纯净实景</b>：点击「🏛 实景」收起两侧卡片全屏赏析，点击左右边缘发光握把随时呼出
            </div>
            <div>
              <b>快捷键</b>：<code>R</code> 自转 · <code>L</code> 标注 · <code>F</code> 水流 · <code>0</code> 复位 · <code>Esc</code> 退出隔离
            </div>
          </div>
        </aside>
      ) : null}

      {/* Bottom 6-State Equipment Filter Dock (Positioned cleanly ABOVE bottom chart strip) */}
      {showEngineControls && !isCampusScene && statusCounts.all > 0 ? (
        <div className={styles.bottomDock}>
          <span className={styles.rowLabel}>工况</span>
          {(
            [
              ["all", `全部 ${statusCounts.all}`, "#38bdf8"],
              ["running", `运行 ${statusCounts.running}`, "#22c55e"],
              ["standby", `备用 ${statusCounts.standby}`, "#6ee7b7"],
              ["idle", `停止 ${statusCounts.idle}`, "#94a3b8"],
              ["fault", `故障 ${statusCounts.fault}`, "#ef4444"],
              ["alarm", `报警 ${statusCounts.alarm}`, "#f97316"],
              ["maint", `检修 ${statusCounts.maint}`, "#fbbf24"],
            ] as const
          ).map(([k, lbl, dot]) => (
            <button
              key={k}
              type="button"
              className={`${styles.vpPill} ${statusFilter === k ? styles.vpPillActive : ""}`}
              onClick={() => setStatusFilter(k)}
            >
              <span
                style={{
                  display: "inline-block",
                  width: 6,
                  height: 6,
                  borderRadius: "50%",
                  background: dot,
                  marginRight: 4,
                  verticalAlign: "middle",
                }}
              />
              {lbl}
            </button>
          ))}
          {isolatedKey ? (
            <button
              type="button"
              className={`${styles.vpPill} ${styles.vpPillActive}`}
              onClick={() => setIsolatedKey(null)}
            >
              退出隔离 ({isolatedKey}) ✕
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Toast Feedback */}
      {rpcToast ? (
        <div
          style={{
            position: "absolute",
            left: "50%",
            bottom: effectiveBottomCards ? "calc(31% + 12px)" : 58,
            transform: "translateX(-50%)",
            zIndex: 25,
            padding: "7px 14px",
            borderRadius: 8,
            background: "rgba(10, 18, 32, 0.94)",
            border: "1px solid #38bdf8",
            color: "#e0f2fe",
            fontSize: 12,
            boxShadow: "0 8px 24px rgba(0,0,0,0.45)",
          }}
        >
          {rpcToast}
        </div>
      ) : null}

      {/* Authentic 150 Campus Wireframe / Conic-Ring Snowflake Plant Loader */}
      {loaderProgress.active ? (
        loaderProgress.mode === "campus" ? (
          <div className={styles.campusLoader}>
            <div style={{ fontSize: 13.5, fontWeight: 700, color: "#e0f2fe", letterSpacing: "0.04em" }}>
              {sceneSpec.name}
            </div>
            <div className={styles.loaderTrack}>
              <div className={styles.loaderFill} style={{ width: `${loaderProgress.pct}%` }} />
            </div>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                fontSize: 11,
                color: "#94a3b8",
                marginTop: 6,
              }}
            >
              <span>{loaderProgress.status}</span>
              <span style={{ color: "#22d3ee", fontFamily: "ui-monospace, monospace" }}>{loaderProgress.pct}%</span>
            </div>
          </div>
        ) : (
          <div className={styles.plantLoader}>
            <div className={styles.plantRingWrap}>
              <div className={styles.plantRing} />
              <span style={{ fontSize: 26, color: "#22d3ee" }}>❄</span>
            </div>
            <div style={{ fontSize: 18, fontWeight: 600, letterSpacing: "0.14em" }}>{sceneSpec.name}</div>
            <div
              style={{
                fontSize: 10,
                color: "rgba(34,211,238,0.78)",
                letterSpacing: "0.28em",
                marginTop: 4,
                marginBottom: 14,
              }}
            >
              {sceneSpec.plantEnv?.loaderSpec?.subtitle || "DIGITAL TWIN · REAL-TIME 3D"}
            </div>
            <div className={styles.loaderTrack}>
              <div className={styles.loaderFill} style={{ width: `${loaderProgress.pct}%` }} />
            </div>
            <div
              style={{
                width: "min(320px, 76vw)",
                display: "flex",
                justifyContent: "space-between",
                fontSize: 11.5,
                color: "#94a3b8",
                marginTop: 8,
              }}
            >
              <span>{loaderProgress.status}</span>
              <span style={{ color: "#22d3ee", fontFamily: "ui-monospace, monospace" }}>{loaderProgress.pct}%</span>
            </div>
          </div>
        )
      ) : null}

      {/* Studio / Frame / WidgetOverlay children */}
      {children}
    </div>
  );
}
