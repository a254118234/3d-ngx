import { TbInput, TbSelect, moveRail, moveTab } from "@/components/TbFields";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { customerScopePath } from "@/auth/access";
import type { AdoptedEnergyRoleProfile, EnergyBusinessRole } from "@/auth/adopt-session-from-url";
import { EnergyIcon, type EnergyIconName } from "./EnergyIcon";
import { EnergyGlyph, type EnergyGlyphName } from "@/components/EnergyGlyph";
import { routes, withBasePath } from "@/constants/routes";
import {
  type CockpitSiteItem,
  fetchAiPatrolOverview,
  alarmEventTotal,
  fetchAlarmEvents,
  fetchCockpitPlatformTitle,
  fetchCockpitSites,
  fetchSiteDevices,
  fetchSiteMode,
  readCachedCockpitPlatformTitle,
} from "./cockpit-api";
import {
  COCKPIT_L2_TABS,
  COCKPIT_MENUS,
  type CockpitMenuKey,
  formatCockpitRoleLabel,
  getCockpitMenuAccess,
} from "./cockpit-role";
import {
  CockpitAiPanel,
  CockpitAlarmPanel,
  CockpitHomeKpiCard,
  CockpitMonitorPanel,
} from "./CockpitPanelsOps";
import {
  CockpitConfigPanel,
  CockpitEmcPanel,
  CockpitEnergyPanel,
  CockpitLogPanel,
  CockpitUserPanel,
} from "./CockpitPanelsAdmin";
import { CockpitAiHarnessWorkbench } from "./CockpitAiHarnessWorkbench";
import { CockpitFlowProvider, type CockpitFlow, type FlowFocus } from "./CockpitFlow";
import { isTianjiao } from "./plant-inventory";
import { siteCapability } from "./OpsEvidence";
import { validAdminId } from "./admin-fields";
import { buildShiftReport, readShiftSources, type ShiftReport } from "./shift-report";
import { ShiftBar } from "./ShiftBar";
import styles from "./CockpitBigScreenHud.module.css";

const noFocus: FlowFocus = {};
interface Visit {
  menu: CockpitMenuKey;
  tab: string;
  focus: FlowFocus;
}

export interface CockpitSceneDashboardOption {
  id: string;
  title: string;
}

export interface CockpitWeatherPresetOption {
  id: string;
  label: string;
}

export interface CockpitSceneWeatherState {
  geoSkyEnabled?: boolean;
  isPlantScene?: boolean;
  city?: string;
  latitude?: number | null;
  longitude?: number | null;
  sunrise?: string;
  sunset?: string;
  tempC?: number | null;
  windScale?: number;
  sourceKind?: string;
  sourceLabel?: string;
  autoPeriod?: string;
  activePeriod?: string;
  manualGeoPeriod?: string | null;
  manualSolarMinutes?: number | null;
  sliderMinutes?: number;
  clockText?: string;
  elDeg?: number | null;
  autoWord?: string;
  activeWeatherId?: string;
  activeWeatherLabel?: string;
  manualWeatherId?: string | null;
  boundaryGlowLevel?: string;
  periods?: string[];
  presets?: CockpitWeatherPresetOption[];
}

export interface CockpitSceneMeta {
  sceneId: string;
  title: string;
  platformTitle?: string;
  siteId?: string;
  scopeType?: "site" | "asset";
  scopeLabel?: string;
  customerId?: string;
  dashboards?: CockpitSceneDashboardOption[];
  warpLabel?: string;
  warpTargetTitle?: string;
  hasCompanion2d?: boolean;
  sceneReadonly?: boolean;
  hasBackNav?: boolean;
  pureScene?: boolean;
  weatherText?: string;
  weatherState?: CockpitSceneWeatherState;
  wsOnline?: boolean;
}

const MENU_ICONS = {
  home: "home", monitor: "monitor", ai: "ai", energy: "energy", alarm: "alarm",
  emc: "saving", config: "settings", log: "log", user: "users",
} as const satisfies Record<CockpitMenuKey, EnergyIconName>;

function MenuCaption({ menu, label }: { menu: CockpitMenuKey; label: string }) {
  // Keep icons in the secondary row so compact layouts can hide it with the English label.
  return (
    <span className={styles.menuEn}>
      <EnergyIcon name={MENU_ICONS[menu]} size={12} strokeWidth={2} style={{ marginRight: 3, verticalAlign: "-2px" }} />
      {label}
    </span>
  );
}

function MenuItemLabel({ icon, children }: { icon: EnergyIconName; children: ReactNode }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
      <EnergyIcon name={icon} size={16} style={{ flexShrink: 0 }} />
      {children}
    </span>
  );
}

const DEFAULT_GEO_PERIODS: readonly string[] = ["黎明", "白天", "中午", "黄昏", "夜晚", "深夜"];

const DEFAULT_WEATHER_PRESETS: readonly CockpitWeatherPresetOption[] = [
  { id: "clear", label: "晴" },
  { id: "few_clouds", label: "少云" },
  { id: "partly_cloudy", label: "多云" },
  { id: "overcast", label: "阴" },
  { id: "light_rain", label: "小雨" },
  { id: "heavy_rain", label: "大雨" },
  { id: "storm_rain", label: "暴风骤雨" },
  { id: "thunderstorm", label: "雷阵雨" },
  { id: "light_snow", label: "小雪" },
  { id: "heavy_snow", label: "大雪" },
  { id: "blizzard", label: "暴雪" },
  { id: "mist", label: "轻雾" },
  { id: "dense_fog", label: "浓雾" },
  { id: "haze", label: "霾" },
  { id: "dust", label: "浮尘" },
  { id: "gale", label: "狂风" },
];

const BOUNDARY_GLOW_OPTIONS: ReadonlyArray<readonly [string, string]> = [
  ["off", "关闭"],
  ["weak", "弱"],
  ["mid", "中"],
  ["strong", "强"],
];

function resolvePeriodGlyphName(period?: string | null): EnergyGlyphName {
  if (period === "夜晚" || period === "深夜") return "night-moon";
  if (period === "黎明" || period === "黄昏") return "sunrise-dawn";
  return "solar-noon";
}

function resolveWeatherGlyphName(wxIdOrWord?: string | null): EnergyGlyphName {
  const s = String(wxIdOrWord || "");
  if (/thunder|storm_rain|雷|暴风骤雨/.test(s)) return "weather-thunder";
  if (/snow|blizzard|雪/.test(s)) return "weather-snow";
  if (/rain|雨/.test(s)) return "weather-rain";
  if (/gale|wind|风/.test(s)) return "weather-gale";
  if (/fog|mist|haze|dust|雾|霾|尘/.test(s)) return "weather-fog";
  if (/cloud|overcast|云|阴/.test(s)) return "weather-cloudy";
  return "solar-noon";
}

function resolveSourceGlyphName(sourceKind?: string): EnergyGlyphName {
  if (sourceKind === "qweather" || sourceKind === "qweather_pending") return "weather-cloudy";
  if (sourceKind === "online") return "iiot-platform";
  return "sensor-network";
}

function formatMinutesHHMM(mins: number): string {
  const clamped = Math.max(0, Math.min(1439, Math.round(mins)));
  const hh = String(Math.floor(clamped / 60)).padStart(2, "0");
  const mm = String(clamped % 60).padStart(2, "0");
  return `${hh}:${mm}`;
}

export interface CockpitBigScreenHudProps {
  sceneTitle?: string;
  customerId?: string | null;
  role?: string;
  authority?: string;
  roleProfile?: AdoptedEnergyRoleProfile | null;
  activeMenu?: CockpitMenuKey;
  onActiveMenuChange?: (menu: CockpitMenuKey) => void;
  sceneMeta?: CockpitSceneMeta | null;
  onSceneCommand?: (cmd: string, extra?: Record<string, unknown>) => void;
  onNavigate?: (path: string) => void;
  onLogout?: () => void;
  patrolReplaySeq?: number;
  is2dHmi?: boolean;
  hmiId?: string;
  onExit2d?: () => void;
}

export function CockpitBigScreenHud({
  sceneTitle,
  customerId,
  role,
  authority,
  roleProfile,
  activeMenu: controlledMenu,
  onActiveMenuChange,
  sceneMeta,
  onSceneCommand,
  onNavigate,
  onLogout,
  patrolReplaySeq = 0,
  is2dHmi = false,
  hmiId,
  onExit2d,
}: CockpitBigScreenHudProps) {
  const [internalMenu, setInternalMenu] = useState<CockpitMenuKey>("home");
  const activeMenu = controlledMenu ?? internalMenu;

  const [path, setPath] = useState<{ scope: string; page: Visit; from: Visit }>();
  const clearFocus = useCallback(() => setPath(undefined), []);
  const setMenu = useCallback(
    (next: CockpitMenuKey) => {
      if (controlledMenu === undefined) {
        setInternalMenu(next);
      }
      onActiveMenuChange?.(next);
    },
    [controlledMenu, onActiveMenuChange],
  );

  const navigateTo = useCallback(
    (path: string) => {
      if (onNavigate) {
        onNavigate(path);
      } else if (typeof window !== "undefined") {
        window.location.assign(withBasePath(path));
      }
    },
    [onNavigate],
  );

  const effectiveRole: EnergyBusinessRole = useMemo(() => {
    const isCustomer = role === "customer" || authority === "CUSTOMER_USER";
    if (!isCustomer) return role === "tenant" || authority === "TENANT_ADMIN" || authority === "SYS_ADMIN" ? "tenant" : "viewer";
    // 账号切换时，上一账号的企业画像不应为项目用户开放企业控制台。
    return roleProfile?.energyRole === "tenant" ? "viewer" : roleProfile?.energyRole ?? "viewer";
  }, [role, authority, roleProfile]);

  const allowEnergyControl = useMemo(() => {
    if (effectiveRole === "tenant") return true;
    if (effectiveRole === "viewer") return false;
    return Boolean(roleProfile?.allowEnergyControl ?? false);
  }, [effectiveRole, roleProfile]);

  // Keep the account's navigation and read permissions. Only action-bearing panels
  // inherit the presentation lock, including the tenant administrator's drawers.
  const activeSceneId = sceneMeta?.sceneId || "";
  const effectiveCid = sceneMeta?.customerId || customerId || null;
  const sceneSiteId = sceneMeta?.siteId || "";
  const templatePreview = Boolean(sceneMeta?.sceneId?.startsWith("tpl-") && !sceneSiteId);
  const scopeKey = JSON.stringify([effectiveCid, activeSceneId, sceneSiteId, sceneMeta?.scopeType, sceneMeta?.scopeLabel]);
  const [siteList, setSiteList] = useState<{ customerId: string | null; sites: CockpitSiteItem[] }>();
  const [selection, setSelection] = useState<{ scopeKey: string; id: string }>();
  const sites = siteList?.customerId === effectiveCid ? siteList.sites : [];
  // Never inherit another site's assets or control authority in an unbound scene.
  const selectedSiteId = selection?.scopeKey === scopeKey && activeMenu !== "home" ? selection.id :
    sceneSiteId || (sceneMeta === undefined ? sites[0]?.id || "" : "");
  const sceneMatches = !sceneMeta || !!sceneSiteId && selectedSiteId === sceneSiteId;
  const scopeType = sceneMatches && sceneMeta?.scopeType === "asset" ? "asset" : "site";
  const sceneReadonly = Boolean(sceneMeta === null || !sceneMatches || scopeType === "asset" || sceneMeta?.sceneReadonly ||
    activeSceneId === "7eb44bf0-ef85-11f1-ab10-4ba0b32640cd");
  const panelRole = sceneReadonly ? "viewer" : effectiveRole;
  const panelControl = !sceneReadonly && allowEnergyControl;
  const setSelectedSiteId = (id: string) => {
    clearFocus();
    setSelection({ scopeKey, id });
  };
  const siteOptions = sceneSiteId && !sites.some(s => s.id === sceneSiteId)
    ? [{ id: sceneSiteId, label: sceneMeta?.scopeLabel || sceneMeta?.title || "当前场景" }, ...sites] : sites;
  const [l2Map, setL2Map] = useState<Record<CockpitMenuKey, string>>({
    home: "scene",
    monitor: "hvac",
    ai: "prescriptions",
    energy: "overview",
    alarm: "active",
    emc: "ledger",
    config: "whitelist",
    log: "control",
    user: "members",
  });
  const [homeKpiOpen, setHomeKpiOpen] = useState(false);
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement | null>(null);
  const [weatherMenuOpen, setWeatherMenuOpen] = useState(false);
  const weatherMenuRef = useRef<HTMLDivElement | null>(null);
  const [localWeatherId, setLocalWeatherId] = useState<string | null | undefined>(undefined);
  const [localPeriod, setLocalPeriod] = useState<string | null | undefined>(undefined);
  const [localSolarMinutes, setLocalSolarMinutes] = useState<number | null | undefined>(undefined);
  const [localGlow, setLocalGlow] = useState<string | undefined>(undefined);

  const badgeScope = JSON.stringify([scopeKey, selectedSiteId, panelRole, panelControl, authority, sceneReadonly]);
  const inWorkspace = activeMenu !== "home";
  const validSite = validAdminId(selectedSiteId);
  const badgeRequest = useRef(0);
  const [loadingShift, setLoadingShift] = useState(false);
  const [badges, setBadges] = useState<{ scope: string; alarm: number | null; ai: number; report?: ShiftReport }>();
  const alarmBadgeCount = badges?.scope === badgeScope ? badges.alarm : null;
  const aiBadgeCount = badges?.scope === badgeScope ? badges.ai : 0;
  const [clockStr, setClockStr] = useState(() =>
    new Date().toLocaleTimeString("zh-CN", { hour12: false }),
  );

  useEffect(() => {
    const syncClock = () => {
      const weather = sceneMeta?.weatherState;
      const simulatedMinutes = weather?.manualSolarMinutes ??
        (weather?.manualGeoPeriod ? weather.sliderMinutes : null);
      if (typeof simulatedMinutes === "number" && Number.isFinite(simulatedMinutes)) {
        const minutes = Math.max(0, Math.min(1439, Math.round(simulatedMinutes)));
        const hours = String(Math.floor(minutes / 60)).padStart(2, "0");
        const mins = String(minutes % 60).padStart(2, "0");
        setClockStr(`${hours}:${mins}:00`);
        return;
      }
      setClockStr(new Date().toLocaleTimeString("zh-CN", { hour12: false }));
    };
    syncClock();
    const timer = window.setInterval(syncClock, 1000);
    return () => window.clearInterval(timer);
  }, [sceneMeta?.weatherState?.manualSolarMinutes, sceneMeta?.weatherState?.manualGeoPeriod, sceneMeta?.weatherState?.sliderMinutes]);

  useEffect(() => {
    setLocalWeatherId(undefined);
    setLocalPeriod(undefined);
    setLocalSolarMinutes(undefined);
    setLocalGlow(undefined);
  }, [sceneMeta?.weatherState]);

  useEffect(() => {
    if (!userMenuOpen && !weatherMenuOpen) return;
    const onDocDown = (ev: MouseEvent) => {
      if (userMenuOpen && userMenuRef.current && !userMenuRef.current.contains(ev.target as Node)) {
        setUserMenuOpen(false);
      }
      if (weatherMenuOpen && weatherMenuRef.current && !weatherMenuRef.current.contains(ev.target as Node)) {
        setWeatherMenuOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        setUserMenuOpen(false);
        setWeatherMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDocDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [userMenuOpen, weatherMenuOpen]);

  const drawerRequest = useRef(0);
  const openCompanion = useCallback(async () => {
    const request = ++drawerRequest.current;
    if (!validSite || !sceneMatches) return;
    // The session index can create a pinned channel. Read-only scopes use the
    // existing patrol records, without requesting a conversation session.
    const mode = panelControl ? await fetchSiteMode(selectedSiteId) : null;
    if (request !== drawerRequest.current) return;
    clearFocus();
    if (!mode?.ok || !siteCapability(mode.data, selectedSiteId).valid || mode.data?.canSwitch !== true) {
      setAiDrawerOpen(false);
      setL2Map(prev => ({ ...prev, ai: "prescriptions" }));
      setMenu("ai");
      return;
    }
    setMenu("home");
    setAiDrawerOpen(true);
  }, [validSite, sceneMatches, panelControl, selectedSiteId, clearFocus, setMenu]);
  useEffect(() => {
    setAiDrawerOpen(false);
    return () => { ++drawerRequest.current; };
  }, [badgeScope]);
  useEffect(() => {
    const onOpenAiDrawer = () => void openCompanion();
    window.addEventListener("ngx-open-ai-companion-drawer", onOpenAiDrawer);
    const showPatrol = () => setL2Map(prev => ({ ...prev, ai: "prescriptions" }));
    window.addEventListener("ngx-open-patrol-replay", showPatrol);
    return () => {
      window.removeEventListener("ngx-open-ai-companion-drawer", onOpenAiDrawer);
      window.removeEventListener("ngx-open-patrol-replay", showPatrol);
    };
  }, [openCompanion]);

  useEffect(() => {
    clearFocus();
    setSelection(undefined);
  }, [scopeKey, clearFocus]);

  useEffect(() => {
    if (!inWorkspace) {
      setSelection(undefined);
      clearFocus();
    }
  }, [inWorkspace, clearFocus]);

  useEffect(() => {
    let cancelled = false;
    void fetchCockpitSites(effectiveCid).then((res) => {
      if (cancelled) return;
      setSiteList({ customerId: effectiveCid, sites: res.sites });
    });
    return () => {
      cancelled = true;
    };
  }, [effectiveCid]);

  const refreshBadges = useCallback(async () => {
    const request = ++badgeRequest.current;
    if (!validSite) return;
    const scope = { id: selectedSiteId, type: scopeType } as const;
    setLoadingShift(inWorkspace);
    const [alRes, aiRes, sources, homeInventory] = await Promise.all([
      fetchAlarmEvents({ siteId: selectedSiteId, customerId: effectiveCid, tab: "active", pageSize: 1 }),
      fetchAiPatrolOverview(selectedSiteId, effectiveCid),
      inWorkspace ? readShiftSources(scope, effectiveCid) : undefined,
      inWorkspace ? undefined : fetchSiteDevices(selectedSiteId, effectiveCid),
    ]);
    if (request !== badgeRequest.current) return;
    const unavailable = { ok: false, status: 0, data: null };
    const report = buildShiftReport(scope, { overview: aiRes, ...(sources ?? {
      inventory: homeInventory ?? unavailable, alerts: unavailable, summary: unavailable, commands: unavailable,
    }) }, Date.now());
    setBadges({ scope: badgeScope, alarm: alarmEventTotal(alRes), ai: report.pending,
      report: inWorkspace ? report : undefined });
    setLoadingShift(false);
  }, [badgeScope, validSite, selectedSiteId, effectiveCid, inWorkspace, scopeType]);

  useEffect(() => {
    void refreshBadges();
    const poll = window.setInterval(() => {
      void refreshBadges();
    }, 45_000);
    return () => {
      ++badgeRequest.current;
      window.clearInterval(poll);
    };
  }, [refreshBadges]);

  const handleFocus3dDevice = useCallback(
    (deviceId: string, deviceName?: string) => {
      setMenu("home");
      setHomeKpiOpen(false);
      onSceneCommand?.("focus-device", { deviceId, deviceName });
    },
    [setMenu, onSceneCommand],
  );

  const handleOpen2d = useCallback(() => {
    setMenu("home");
    onSceneCommand?.("open-2d");
  }, [setMenu, onSceneCommand]);

  // One continuous track on phones keeps all authorized primary actions in reach.
  const [singleRail, setSingleRail] = useState(() => window.matchMedia?.("(max-width: 700px)")?.matches ?? false);
  const activeMenuButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const query = window.matchMedia?.("(max-width: 700px)");
    if (!query) return;
    const sync = () => setSingleRail(query.matches);
    sync();
    query.addEventListener?.("change", sync);
    return () => query.removeEventListener?.("change", sync);
  }, []);
  useEffect(() => {
    activeMenuButton.current?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [activeMenu, singleRail, effectiveRole]);

  const leftMenus = useMemo(
    () =>
      COCKPIT_MENUS.filter(
        (m) => m.side === "left" && getCockpitMenuAccess(effectiveRole, m.key, allowEnergyControl) !== "hidden",
      ),
    [effectiveRole, allowEnergyControl],
  );

  const rightMenus = useMemo(
    () =>
      COCKPIT_MENUS.filter(
        (m) => m.side === "right" && getCockpitMenuAccess(effectiveRole, m.key, allowEnergyControl) !== "hidden",
      ),
    [effectiveRole, allowEnergyControl],
  );

  const effectiveSiteIdForTitle = sceneMeta?.siteId || selectedSiteId || "";
  const [customPlatformTitle, setCustomPlatformTitle] = useState<string>(() =>
    readCachedCockpitPlatformTitle(effectiveSiteIdForTitle, effectiveCid),
  );

  useEffect(() => {
    setCustomPlatformTitle(readCachedCockpitPlatformTitle(effectiveSiteIdForTitle, effectiveCid));
    let cancelled = false;
    void fetchCockpitPlatformTitle(effectiveSiteIdForTitle, effectiveCid).then((val) => {
      if (!cancelled) setCustomPlatformTitle(val);
    });
    return () => {
      cancelled = true;
    };
  }, [effectiveSiteIdForTitle, effectiveCid]);

  useEffect(() => {
    const onTitleChanged = (ev: Event) => {
      const detail = (ev as CustomEvent<{ siteId?: string; customerId?: string; platformTitle?: string }>).detail;
      if (!detail) return;
      if (
        (detail.siteId && detail.siteId === effectiveSiteIdForTitle) ||
        (!detail.siteId && detail.customerId && detail.customerId === effectiveCid) ||
        (!effectiveSiteIdForTitle && !effectiveCid)
      ) {
        setCustomPlatformTitle(String(detail.platformTitle || "").trim());
      } else {
        setCustomPlatformTitle(readCachedCockpitPlatformTitle(effectiveSiteIdForTitle, effectiveCid));
      }
    };
    window.addEventListener("ngx-cockpit-platform-title-changed", onTitleChanged);
    return () => window.removeEventListener("ngx-cockpit-platform-title-changed", onTitleChanged);
  }, [effectiveSiteIdForTitle, effectiveCid]);

  const currentAccess = getCockpitMenuAccess(effectiveRole, activeMenu, allowEnergyControl);
  const currentMenuSpec = COCKPIT_MENUS.find((m) => m.key === activeMenu) ?? COCKPIT_MENUS[0]!;
  const currentL2Tabs = COCKPIT_L2_TABS[activeMenu];
  const currentL2Key = l2Map[activeMenu] || currentL2Tabs[0]?.key || "";
  const activeSiteObj = scopeType === "asset" && sceneMeta?.scopeLabel
    ? { label: sceneMeta.scopeLabel }
    : siteOptions.find((s) => s.id === selectedSiteId);
  const canVisit = useCallback((menu: CockpitMenuKey) =>
    getCockpitMenuAccess(effectiveRole, menu, allowEnergyControl) !== "hidden", [effectiveRole, allowEnergyControl]);
  const currentPath = path?.scope === badgeScope && path.page.menu === activeMenu &&
    path.page.tab === currentL2Key ? path : undefined;
  const focus = currentPath?.page.focus || noFocus;
  const go = useCallback((menu: CockpitMenuKey, tab: string, target: FlowFocus = noFocus) => {
    if (!canVisit(menu) || !COCKPIT_L2_TABS[menu].some(t => t.key === tab)) return;
    const from = { menu: activeMenu, tab: currentL2Key, focus };
    setPath({ scope: badgeScope, page: { menu, tab, focus: target }, from });
    setL2Map(prev => ({ ...prev, [menu]: tab }));
    if (menu !== activeMenu) setMenu(menu);
  }, [activeMenu, badgeScope, canVisit, currentL2Key, focus, setMenu]);
  const flow = useMemo<CockpitFlow>(() => ({
    go, canVisit, focus, clearFocus, scopeType, sceneMatches, sceneReadonly, authority,
  }), [go, canVisit, focus, clearFocus, scopeType, sceneMatches, sceneReadonly, authority]);
  useEffect(() => {
    const openWorkspace = (event: Event) => {
      const detail = (event as CustomEvent<{ menu: CockpitMenuKey; tab?: string }>).detail;
      if (!detail || !COCKPIT_MENUS.some(m => m.key === detail.menu) || !canVisit(detail.menu)) return;
      const tabs = COCKPIT_L2_TABS[detail.menu];
      const tab = tabs.find(t => t.key === detail.tab) || tabs[0];
      if (!tab) return;
      clearFocus();
      setL2Map(prev => ({ ...prev, [detail.menu]: tab.key }));
      setMenu(detail.menu);
    };
    window.addEventListener("ngx-open-workspace", openWorkspace);
    return () => window.removeEventListener("ngx-open-workspace", openWorkspace);
  }, [canVisit, clearFocus, setMenu]);
  const from = currentPath?.from;
  const back = () => {
    if (!from || !canVisit(from.menu)) return;
    setPath(from.focus === noFocus ? undefined : { scope: badgeScope, page: from, from: { ...from, focus: noFocus } });
    setL2Map(prev => ({ ...prev, [from.menu]: from.tab }));
    if (from.menu !== activeMenu) setMenu(from.menu);
  };
  const resolvedPlatformTitle = sceneMeta?.platformTitle?.trim() || customPlatformTitle.trim();
  const displayTitle =
    resolvedPlatformTitle ||
    sceneMeta?.title?.trim() ||
    sceneTitle?.trim() ||
    (activeSiteObj ? `${activeSiteObj.label} · 智慧能源平台` : "智慧能源数字孪生可视化大屏");

  // Keep the site and the platform name together on their own lines when the crest narrows.
  const titleParts = displayTitle.split(/\s*·\s*/);
  const dashboards = sceneMeta?.dashboards ?? [];

  // ── 左上角三维天气粒子、24h连续日照轨迹与红线光幕环境状态推导 ──
  const ws = sceneMeta?.weatherState;
  const wxPresets = useMemo<readonly CockpitWeatherPresetOption[]>(() => {
    if (Array.isArray(ws?.presets) && ws.presets.length > 0) {
      const seen = new Set(ws.presets.map((p) => p.id));
      const merged = [...ws.presets];
      for (const defP of DEFAULT_WEATHER_PRESETS) {
        if (!seen.has(defP.id)) merged.push(defP);
      }
      return merged;
    }
    return DEFAULT_WEATHER_PRESETS;
  }, [ws?.presets]);
  const geoPeriods = Array.isArray(ws?.periods) && ws.periods.length > 0 ? ws.periods : DEFAULT_GEO_PERIODS;

  const effectiveManualWeatherId =
    localWeatherId !== undefined ? localWeatherId : (ws?.manualWeatherId ?? null);
  const effectiveManualPeriod =
    localPeriod !== undefined ? localPeriod : (ws?.manualGeoPeriod ?? null);
  const effectiveManualSolarMinutes =
    localSolarMinutes !== undefined ? localSolarMinutes : (ws?.manualSolarMinutes ?? null);
  const effectiveGlowLevel = localGlow ?? ws?.boundaryGlowLevel ?? "strong";

  const nowDefaultMinutes = useMemo(() => {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  }, []);
  const sliderMinutesVal =
    effectiveManualSolarMinutes ??
    (typeof ws?.sliderMinutes === "number" ? ws.sliderMinutes : nowDefaultMinutes);

  const autoWord = ws?.autoWord || "晴";
  const autoPeriod = ws?.autoPeriod || "白天";
  const activePeriodLabel = effectiveManualPeriod || ws?.activePeriod || autoPeriod;
  const matchedManualPreset = effectiveManualWeatherId
    ? wxPresets.find((p) => p.id === effectiveManualWeatherId)
    : undefined;
  const activeWeatherLabel =
    matchedManualPreset?.label || ws?.activeWeatherLabel || autoWord || "晴";

  const topWeatherGlyph: EnergyGlyphName = effectiveManualWeatherId
    ? resolveWeatherGlyphName(effectiveManualWeatherId)
    : ws?.activeWeatherId && ws.activeWeatherId !== "clear"
      ? resolveWeatherGlyphName(ws.activeWeatherId)
      : resolvePeriodGlyphName(activePeriodLabel);

  const topWeatherDisplayLabel = useMemo(() => {
    if (effectiveManualWeatherId || effectiveManualPeriod || effectiveManualSolarMinutes !== null || ws) {
      const tempPart =
        ws?.tempC !== null && ws?.tempC !== undefined && Number.isFinite(ws.tempC)
          ? ` · ${ws.tempC.toFixed(1)}℃`
          : "";
      const timePart =
        effectiveManualSolarMinutes !== null
          ? ` ${formatMinutesHHMM(effectiveManualSolarMinutes)}`
          : tempPart || ` · ${activePeriodLabel}`;
      return `${activeWeatherLabel}${timePart}`;
    }
    if (sceneMeta?.weatherText?.trim()) {
      return sceneMeta.weatherText.trim();
    }
    return "晴 · 天气与环境";
  }, [
    effectiveManualWeatherId,
    effectiveManualPeriod,
    effectiveManualSolarMinutes,
    ws,
    activeWeatherLabel,
    activePeriodLabel,
    sceneMeta?.weatherText,
  ]);

  const wxCity = ws?.city || activeSiteObj?.label || "项目空间园区";
  const hasWxCoords =
    ws?.latitude !== null &&
    ws?.latitude !== undefined &&
    ws?.longitude !== null &&
    ws?.longitude !== undefined &&
    Number.isFinite(Number(ws.latitude)) &&
    Number.isFinite(Number(ws.longitude));
  const wxLat = hasWxCoords ? Number(ws?.latitude) : null;
  const wxLon = hasWxCoords ? Number(ws?.longitude) : null;
  const wxSunrise = ws?.sunrise || "06:10";
  const wxSunset = ws?.sunset || "18:45";
  const wxWindScale = Number.isFinite(Number(ws?.windScale)) ? Number(ws?.windScale) : 2;
  const wxSourceLabel = ws?.sourceLabel || `传感/天文 · ${wxWindScale}级风`;

  const toggleFullscreen = () => {
    if (typeof document === "undefined") return;
    if (document.fullscreenElement) {
      void document.exitFullscreen?.();
    } else {
      void document.documentElement.requestFullscreen?.();
    }
    setUserMenuOpen(false);
  };

  // 能耗工作台在主站根路径。走大屏内部路由会添加 /ngx/ 前缀并重新进入默认场景。
  const sceneBack = is2dHmi && onExit2d
    ? { title: "返回三维孪生实景", action: onExit2d }
    : sceneMeta?.hasBackNav && onSceneCommand
      ? { title: "返回上级场景", action: () => onSceneCommand("back-nav") }
      : effectiveRole === "tenant"
        ? { title: "返回项目大屏列表", action: () => navigateTo(customerScopePath(effectiveCid ?? undefined)) }
        : null;
  const backLabel = <><EnergyIcon name="back" size={14} /> 返回</>;

  return (
    <div className={styles.hudRoot} data-testid="cockpit-nine-menu-hud">
      {/* 唯一统一单顶栏：左上角交互式天气环境控制器 + 左五功能项 | 中央棱台主标题 | 右四功能项 + 账户控制台 */}
      <header className={styles.masthead} role="navigation" aria-label="可视化大屏九大功能导航">
        <div className={styles.leftWing}>
          <div className={styles.leftCorner}>
            {sceneBack ? (
              <button
                type="button"
                data-testid="cockpit-top-back-btn"
                className={`${styles.cornerPill} ${styles.cornerBtn}`}
                title={sceneBack.title}
                onClick={sceneBack.action}
              >
                {backLabel}
              </button>
            ) : (
              <a
                href="/home"
                data-testid="cockpit-top-back-btn"
                className={`${styles.cornerPill} ${styles.cornerBtn}`}
                title="返回能耗工作台"
              >
                {backLabel}
              </a>
            )}

            {is2dHmi ? (
              <span className={styles.cornerPill} title="实时孪生连接状态">
                <span
                  className={`${styles.liveDot} ${
                    sceneMeta && sceneMeta.wsOnline === false ? styles.liveDotOff : ""
                  }`}
                />
                <span className={styles.weatherLabelText}>
                  {sceneMeta?.weatherText || activeSiteObj?.label || "实时遥测在线"}
                </span>
              </span>
            ) : (
              <div className={styles.weatherWrap} ref={weatherMenuRef}>
                <button
                  type="button"
                  data-testid="cockpit-weather-btn"
                  aria-expanded={weatherMenuOpen}
                  aria-haspopup="dialog"
                  className={`${styles.cornerPill} ${styles.cornerBtn} ${
                    weatherMenuOpen ? styles.weatherBtnActive : ""
                  }`}
                  title={`${wxCity} · ${activePeriodLabel} · ${activeWeatherLabel}（点击切换晴/阴/雨/雪/雾/24h日照与园区边界光幕）`}
                  onClick={() => {
                    setUserMenuOpen(false);
                    setWeatherMenuOpen((v) => !v);
                  }}
                >
                  <span
                    className={`${styles.liveDot} ${
                      sceneMeta && sceneMeta.wsOnline === false ? styles.liveDotOff : ""
                    }`}
                  />
                  <EnergyGlyph name={topWeatherGlyph} size={16} style={{ flexShrink: 0 }} />
                  <span className={styles.weatherLabelText}>{topWeatherDisplayLabel}</span>
                  <EnergyIcon className={styles.weatherCaret} name="down" size={11} />
                </button>

                {weatherMenuOpen ? (
                  <div
                    className={styles.weatherPopover}
                    data-testid="cockpit-weather-popover"
                    role="dialog"
                    aria-label="三维天气粒子、24小时日照轨迹与光幕环境控制"
                  >
                    {ws?.isPlantScene && !ws?.geoSkyEnabled ? (
                      <div className={styles.wxPlantHint}>
                        <span>当前为室内站房场景，室外天空粒子在园区总览生效</span>
                        <button
                          type="button"
                          className={styles.wxMiniBtn}
                          onClick={() => onSceneCommand?.("toggle-theme")}
                        >
                          深浅画布
                        </button>
                      </div>
                    ) : null}

                    <div className={styles.wxMetaTop}>
                      <span className={styles.wxMetaInline}>
                        <EnergyGlyph name="map-chart" size={16} style={{ flexShrink: 0 }} />
                        <span>
                          {wxLat !== null && wxLon !== null
                            ? `${wxCity} (${wxLat.toFixed(2)}°N, ${wxLon.toFixed(2)}°E)`
                            : wxCity}
                        </span>
                      </span>
                      <span className={styles.num}>
                        日出 {wxSunrise} / 日落 {wxSunset}
                      </span>
                    </div>

                    <div className={styles.wxSourceRow}>
                      <span className={styles.wxMetaInline}>
                        <EnergyGlyph
                          name={resolveSourceGlyphName(ws?.sourceKind)}
                          size={16}
                          style={{ flexShrink: 0 }}
                        />
                        <span>{wxSourceLabel}</span>
                      </span>
                      <span className={styles.wxActionRow}>
                        {effectiveRole === "tenant" ? (
                          <button
                            type="button"
                            className={styles.wxMiniBtn}
                            onClick={() => {
                              setWeatherMenuOpen(false);
                              navigateTo(routes.settings);
                            }}
                          >
                            <EnergyGlyph name="scada-editor" size={15} style={{ flexShrink: 0 }} />
                            <span>配置气象</span>
                          </button>
                        ) : null}
                        <button
                          type="button"
                          data-testid="cockpit-weather-refresh"
                          className={styles.wxMiniBtn}
                          onClick={() => {
                            setLocalWeatherId(null);
                            onSceneCommand?.("refresh-live-weather");
                          }}
                        >
                          <EnergyGlyph name="refresh" size={15} style={{ flexShrink: 0 }} />
                          <span>立即同步</span>
                        </button>
                      </span>
                    </div>

                    <div className={styles.wxSolarCard}>
                      <div className={styles.wxSolarHead}>
                        <span className={styles.wxSectionTitle}>
                          <EnergyGlyph name="solar-noon" size={16} style={{ flexShrink: 0 }} />
                          <span>24h 连续日照轨迹滑杆</span>
                        </span>
                        <span className={styles.wxSolarReadout}>
                          {effectiveManualSolarMinutes !== null
                            ? `${formatMinutesHHMM(sliderMinutesVal)}${
                                ws?.elDeg !== null && ws?.elDeg !== undefined
                                  ? ` · 仰角 ${ws.elDeg.toFixed(1)}°`
                                  : ""
                              }`
                            : effectiveManualPeriod
                              ? `${formatMinutesHHMM(sliderMinutesVal)} (${effectiveManualPeriod})`
                              : "实时自动"}
                        </span>
                      </div>
                      <TbInput
                        type="range"
                        aria-label="24小时连续日照轨迹滑杆"
                        data-testid="cockpit-solar-slider"
                        className={styles.wxSlider}
                        min={0}
                        max={1435}
                        step={5}
                        value={sliderMinutesVal}
                        onChange={(e) => {
                          const nextVal = Number(e.target.value);
                          setLocalSolarMinutes(nextVal);
                          setLocalPeriod(null);
                          onSceneCommand?.("set-solar-minutes", { minutes: nextVal });
                        }}
                      />
                    </div>

                    <div className={styles.wxSectionTitle}>光照时段</div>
                    <div className={styles.wxChipGrid}>
                      <button
                        type="button"
                        data-testid="cockpit-period-__auto__"
                        className={`${styles.wxChip} ${
                          !effectiveManualPeriod && effectiveManualSolarMinutes === null
                            ? styles.wxChipActive
                            : ""
                        }`}
                        onClick={() => {
                          setLocalSolarMinutes(null);
                          setLocalPeriod(null);
                          onSceneCommand?.("set-geo-period", { period: "__auto__" });
                        }}
                      >
                        <EnergyGlyph
                          name={resolvePeriodGlyphName(autoPeriod)}
                          size={15}
                          style={{ flexShrink: 0 }}
                        />
                        <span>自动天文 ({autoPeriod})</span>
                      </button>
                      {geoPeriods.map((prd) => {
                        const isPeriodActive =
                          effectiveManualPeriod === prd && effectiveManualSolarMinutes === null;
                        return (
                          <button
                            key={prd}
                            type="button"
                            data-testid={`cockpit-period-${prd}`}
                            className={`${styles.wxChip} ${isPeriodActive ? styles.wxChipActive : ""}`}
                            onClick={() => {
                              setLocalSolarMinutes(null);
                              setLocalPeriod(prd);
                              onSceneCommand?.("set-geo-period", { period: prd });
                            }}
                          >
                            <EnergyGlyph
                              name={resolvePeriodGlyphName(prd)}
                              size={15}
                              style={{ flexShrink: 0 }}
                            />
                            <span>{prd}</span>
                          </button>
                        );
                      })}
                    </div>

                    <div className={styles.wxSectionTitle}>天气与环境粒子效果</div>
                    <div className={styles.wxChipGrid}>
                      <button
                        type="button"
                        data-testid="cockpit-wx-__auto__"
                        className={`${styles.wxChip} ${
                          !effectiveManualWeatherId ? styles.wxChipActive : ""
                        }`}
                        onClick={() => {
                          setLocalWeatherId(null);
                          onSceneCommand?.("set-weather", { weatherId: "__auto__" });
                        }}
                      >
                        <EnergyGlyph
                          name={resolveWeatherGlyphName(autoWord)}
                          size={15}
                          style={{ flexShrink: 0 }}
                        />
                        <span>实测自动 ({autoWord})</span>
                      </button>
                      {wxPresets.map((w) => {
                        const isWxActive = effectiveManualWeatherId === w.id;
                        return (
                          <button
                            key={w.id}
                            type="button"
                            data-testid={`cockpit-wx-${w.id}`}
                            className={`${styles.wxChip} ${isWxActive ? styles.wxChipActive : ""}`}
                            onClick={() => {
                              setLocalWeatherId(w.id);
                              onSceneCommand?.("set-weather", { weatherId: w.id });
                            }}
                          >
                            <EnergyGlyph
                              name={resolveWeatherGlyphName(w.id)}
                              size={15}
                              style={{ flexShrink: 0 }}
                            />
                            <span>{w.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    <div className={styles.wxFooterRow}>
                      <span className={styles.wxSectionTitle}>
                        <EnergyGlyph name="campus" size={16} style={{ flexShrink: 0 }} />
                        <span>园区边界光幕与周边压暗</span>
                      </span>
                      <div className={styles.wxChipGrid}>
                        {BOUNDARY_GLOW_OPTIONS.map(([gk, gl]) => (
                          <button
                            key={gk}
                            type="button"
                            data-testid={`cockpit-glow-${gk}`}
                            className={`${styles.wxChip} ${
                              effectiveGlowLevel === gk ? styles.wxChipActive : ""
                            }`}
                            onClick={() => {
                              setLocalGlow(gk);
                              onSceneCommand?.("set-boundary-glow", { level: gk });
                            }}
                          >
                            <span>{gl}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            )}
          </div>

          <div className={styles.menuGroup} onKeyDown={moveRail}>
            {(singleRail ? [...leftMenus, ...rightMenus] : leftMenus).map((m) => {
              const acc = sceneReadonly && m.key !== "home" ? "readonly" : getCockpitMenuAccess(effectiveRole, m.key, allowEnergyControl);
              const isOn = activeMenu === m.key;
              return (
                <button
                  key={m.key}
                  ref={isOn ? activeMenuButton : undefined}
                  aria-current={isOn ? "page" : undefined}
                  type="button"
                  data-testid={`cockpit-menu-${m.key}`}
                  className={`${styles.menuBtn} ${isOn ? styles.menuBtnActive : ""}`}
                  onClick={() => { clearFocus(); setMenu(m.key); }}
                >
                  <span className={styles.menuTitleRow}>
                    <span>{m.label}</span>
                    {acc === "readonly" ? <span className={styles.roMark}>只读</span> : null}
                  </span>
                  <MenuCaption menu={m.key} label={m.enLabel} />
                  {m.key === "alarm" && alarmBadgeCount !== null && alarmBadgeCount > 0 ? (
                    <span className={styles.countPill} title="当前项目空间直属设备未解除告警">{alarmBadgeCount}</span>
                  ) : null}
                  {m.key === "ai" && aiBadgeCount > 0 ? (
                    <span title="按范围内设备匹配的待复核处方" className={`${styles.countPill} ${styles.countPillAi}`}>{aiBadgeCount}</span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>

        <div className={styles.centerCrest} data-testid="cockpit-center-crest">
          <h1 className={styles.crestTitle} title={displayTitle}>
            {titleParts.length === 2 && titleParts.every(t => t && t.length <= 15)
              ? <><span>{titleParts[0]}</span><span className={styles.crestSeparator}> · </span><span>{titleParts[1]}</span></>
              : displayTitle}
          </h1>
          <div className={styles.crestSubtitle}>SMART ENERGY DIGITAL TWIN PLATFORM</div>
        </div>

        <div className={styles.rightWing}>
          {!singleRail && <div className={styles.menuGroup} onKeyDown={moveRail}>
            {rightMenus.map((m) => {
              const acc = sceneReadonly ? "readonly" : getCockpitMenuAccess(effectiveRole, m.key, allowEnergyControl);
              const isOn = activeMenu === m.key;
              return (
                <button
                  key={m.key}
                  ref={isOn ? activeMenuButton : undefined}
                  aria-current={isOn ? "page" : undefined}
                  type="button"
                  data-testid={`cockpit-menu-${m.key}`}
                  className={`${styles.menuBtn} ${styles.menuBtnRight} ${isOn ? styles.menuBtnActive : ""}`}
                  onClick={() => { clearFocus(); setMenu(m.key); }}
                >
                  <span className={styles.menuTitleRow}>
                    <span>{m.label}</span>
                    {acc === "readonly" ? <span className={styles.roMark}>只读</span> : null}
                  </span>
                  <MenuCaption menu={m.key} label={m.enLabel} />
                </button>
              );
            })}
          </div>}

          <div className={styles.metaCluster}>
            <button
              type="button"
              data-testid="cockpit-ai-harness-drawer-toggle"
              disabled={!validSite || !sceneMatches}
              aria-expanded={aiDrawerOpen && activeMenu === "home"}
              className={`${styles.aiDrawerToggleBtn} ${aiDrawerOpen && activeMenu === "home" ? styles.aiDrawerToggleBtnOn : ""}`}
              title={panelControl ? "打开项目空间智控对话，未获授权时查看巡检记录" : "查看已有巡检记录"}
              onClick={() => {
                if (activeMenu === "home" && aiDrawerOpen) setAiDrawerOpen(false);
                else void openCompanion();
              }}
            >
              <EnergyIcon name="chat" size={15} />
              <span>{panelControl ? "AI对话" : "AI记录"}</span>
            </button>
            <span className={styles.clockText}>{clockStr}</span>
            <div className={styles.userMenuWrap} ref={userMenuRef}>
              <button
                type="button"
                className={styles.userChipBtn}
                data-testid="cockpit-user-menu-btn"
                aria-expanded={userMenuOpen}
                onClick={() => {
                  setWeatherMenuOpen(false);
                  setUserMenuOpen((v) => !v);
                }}
              >
                <span className={styles.roleBadge} data-testid="cockpit-role-badge">
                  {formatCockpitRoleLabel(effectiveRole)}
                </span>
                <EnergyIcon name="down" size={12} />
              </button>

              {userMenuOpen ? (
                <div className={styles.userDropdown} data-testid="cockpit-user-dropdown">
                  <div className={styles.dropdownHead}>
                    <strong style={{ color: "#ffffff", fontSize: 12.5 }}>
                      {formatCockpitRoleLabel(effectiveRole)}
                    </strong>
                    {siteOptions.length > 1 || (!validSite && siteOptions.length > 0) ? (
                      <TbSelect
                        aria-label="数据统计关联项目空间"
                        className={styles.dropdownSelect}
                        value={selectedSiteId}
                        onChange={(e) => {
                          setSelectedSiteId(e.target.value);
                          if (activeMenu === "home") setMenu("monitor");
                          setUserMenuOpen(false);
                        }}
                      >
                        {!validSite && <option value={selectedSiteId}>请选择分析项目空间</option>}
                        {siteOptions.map((s) => (
                          <option key={s.id} value={s.id}>
                            项目空间：{s.label}
                          </option>
                        ))}
                      </TbSelect>
                    ) : activeSiteObj ? (
                      <span style={{ fontSize: 11.5, color: "#93c5fd" }}>项目空间：{activeSiteObj.label}</span>
                    ) : null}
                  </div>

                  {effectiveRole === "tenant" ? (
                    <>
                      <button
                        type="button"
                        data-testid="cockpit-back-customer-scenes"
                        className={styles.dropdownItem}
                        onClick={() => {
                          setUserMenuOpen(false);
                          navigateTo(customerScopePath(effectiveCid ?? undefined));
                        }}
                      >
                        <MenuItemLabel icon="scenes">返回项目大屏列表</MenuItemLabel>
                      </button>
                      <button
                        type="button"
                        data-testid="cockpit-back-customers"
                        className={styles.dropdownItem}
                        onClick={() => {
                          setUserMenuOpen(false);
                          navigateTo(routes.selectCustomer);
                        }}
                      >
                        <MenuItemLabel icon="users">返回项目列表</MenuItemLabel>
                      </button>
                      <button
                        type="button"
                        className={styles.dropdownItem}
                        onClick={() => {
                          setUserMenuOpen(false);
                          navigateTo(routes.templates);
                        }}
                      >
                        <MenuItemLabel icon="template">场景模板母本库</MenuItemLabel>
                      </button>
                      {is2dHmi && hmiId ? (
                        <button
                          type="button"
                          className={styles.dropdownItem}
                          onClick={() => {
                            setUserMenuOpen(false);
                            navigateTo(routes.studioHmiProject(hmiId));
                          }}
                        >
                          <MenuItemLabel icon="edit">编辑当前2D组态实例</MenuItemLabel>
                        </button>
                      ) : activeSceneId ? (
                        <button
                          type="button"
                          className={styles.dropdownItem}
                          onClick={() => {
                            setUserMenuOpen(false);
                            navigateTo(routes.studioEditor(activeSceneId));
                          }}
                        >
                          <MenuItemLabel icon="edit">编辑当前3D场景实例</MenuItemLabel>
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className={styles.dropdownItem}
                        onClick={() => {
                          setUserMenuOpen(false);
                          navigateTo(routes.settings);
                        }}
                      >
                        <MenuItemLabel icon="settings">系统设置</MenuItemLabel>
                      </button>
                    </>
                  ) : null}

                  {dashboards.length > 1 ? (
                    <div style={{ padding: "4px 6px" }}>
                      <TbSelect
                        aria-label="切换当前项目大屏场景实例"
                        className={styles.dropdownSelect}
                        value={activeSceneId}
                        onChange={(e) => {
                          setUserMenuOpen(false);
                          onSceneCommand?.("switch-dashboard", { dashboardId: e.target.value });
                        }}
                      >
                        {dashboards.map((d) => (
                          <option key={d.id} value={d.id}>
                            实例：{d.title}
                          </option>
                        ))}
                      </TbSelect>
                    </div>
                  ) : null}

                  {sceneMeta?.warpLabel ? (
                    <button
                      type="button"
                      className={styles.dropdownItem}
                      onClick={() => {
                        setUserMenuOpen(false);
                        onSceneCommand?.("portal-warp");
                      }}
                    >
                      <MenuItemLabel icon="swap">{sceneMeta.warpLabel}</MenuItemLabel>
                    </button>
                  ) : null}

                  {is2dHmi && onExit2d ? (
                    <button
                      type="button"
                      className={styles.dropdownItem}
                      onClick={() => {
                        setUserMenuOpen(false);
                        onExit2d();
                      }}
                    >
                      <MenuItemLabel icon="model">返回三维孪生实景</MenuItemLabel>
                    </button>
                  ) : sceneMeta?.hasCompanion2d ? (
                    <button
                      type="button"
                      className={styles.dropdownItem}
                      onClick={() => {
                        setUserMenuOpen(false);
                        onSceneCommand?.("open-2d");
                      }}
                    >
                      <MenuItemLabel icon="diagram">2D 工艺组态</MenuItemLabel>
                    </button>
                  ) : null}

                  <div className={styles.dropdownDivider} />

                  {!is2dHmi && onSceneCommand ? (
                    <>
                      <button
                        type="button"
                        className={styles.dropdownItem}
                        onClick={() => {
                          setUserMenuOpen(false);
                          onSceneCommand("toggle-pure-scene");
                        }}
                      >
                        <MenuItemLabel icon="view">{sceneMeta?.pureScene ? "展开微件" : "纯净实景"}</MenuItemLabel>
                      </button>
                      <button
                        type="button"
                        className={styles.dropdownItem}
                        onClick={() => {
                          setUserMenuOpen(false);
                          onSceneCommand("open-manual");
                        }}
                      >
                        <MenuItemLabel icon="manual">运行与操作手册</MenuItemLabel>
                      </button>
                      <button
                        type="button"
                        className={styles.dropdownItem}
                        onClick={() => {
                          setUserMenuOpen(false);
                          onSceneCommand("toggle-theme");
                        }}
                      >
                        <MenuItemLabel icon="theme">切换深浅视觉主题</MenuItemLabel>
                      </button>
                    </>
                  ) : null}

                  <button type="button" className={styles.dropdownItem} onClick={toggleFullscreen}>
                    <MenuItemLabel icon="expand">全屏 / 退出全屏</MenuItemLabel>
                  </button>

                  {onLogout ? (
                    <>
                      <div className={styles.dropdownDivider} />
                      <button
                        type="button"
                        className={`${styles.dropdownItem} ${styles.dropdownItemDanger}`}
                        onClick={() => {
                          setUserMenuOpen(false);
                          onLogout();
                        }}
                      >
                        <MenuItemLabel icon="logout">退出当前账号</MenuItemLabel>
                      </button>
                    </>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </header>

      {/* 首页可选左右双翼 HUD 玻璃速览（中间完全不遮挡三维建筑与机房） */}
      {activeMenu === "home" && validSite && homeKpiOpen ? (
        <CockpitHomeKpiCard
          scopeType={scopeType}
          siteId={selectedSiteId || undefined}
          customerId={effectiveCid}
          onClose={() => setHomeKpiOpen(false)}
          onNavigateMenu={(m) => setMenu(m)}
          onFocus3dDevice={sceneMatches && onSceneCommand ? handleFocus3dDevice : undefined}
        />
      ) : null}

      {/* 首页三维实景右侧 DeepSeek Harness Verbose 伴随诊断抽屉 */}
      {activeMenu === "home" && validSite && panelControl && aiDrawerOpen ? (
        <div className={styles.aiCompanionDrawerWrap} data-testid="cockpit-ai-companion-drawer">
          <CockpitAiHarnessWorkbench
            key={badgeScope}
            role={panelRole}
            allowEnergyControl={panelControl}
            siteId={selectedSiteId || undefined}
            siteName={activeSiteObj?.label || sceneMeta?.title}
            sceneId={activeSceneId || undefined}
            customerId={effectiveCid}
            layoutMode="drawer"
            onCloseDrawer={() => setAiDrawerOpen(false)}
            onRefreshBadges={() => void refreshBadges()}
            onFocus3dDevice={sceneMatches && onSceneCommand ? handleFocus3dDevice : undefined}
          />
        </div>
      ) : null}

      {/* 八大业务功能工作台舞台 */}
      {activeMenu !== "home" ? (
        <div className={styles.stageBackdrop} data-testid={`cockpit-stage-${activeMenu}`}>
          {currentAccess === "hidden" ? (
            <div className={styles.deniedWrap} data-testid="cockpit-403-denied">
              <section className={`${styles.panel} ${styles.deniedCard}`}>
                <div className={styles.panelHead}>
                  <h2 className={styles.panelTitle}>403 权限受限 · {currentMenuSpec.label}</h2>
                </div>
                <div className={styles.panelBody} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  <p>
                    当前登录身份「{formatCockpitRoleLabel(effectiveRole)}」无权访问「{currentMenuSpec.label}」模块（前后端双重 403 保护）。
                  </p>
                  <div>
                    <button
                      type="button"
                      className={`${styles.btn} ${styles.btnPrimary}`}
                      onClick={() => setMenu("home")}
                    >
                      返回首页三维实景
                    </button>
                  </div>
                </div>
              </section>
            </div>
          ) : (
            <CockpitFlowProvider key={badgeScope} value={flow}>
              <div className={styles.subHeaderBar}>
                <div className={styles.crumbText}>
                  <span>{currentMenuSpec.label}</span>
                  <span>/</span>
                  <strong>
                    {currentL2Tabs.find((t) => t.key === currentL2Key)?.label ?? currentL2Tabs[0]?.label}
                  </strong>
                  {activeSiteObj ? (
                    <span className={`${styles.statusCell} ${styles.stInfo}`}>
                      {activeSiteObj.label}
                    </span>
                  ) : null}
                  {isTianjiao(selectedSiteId) && <span className={styles.trialMarker}
                    title="9 台开利机组已建档，测点来源和计量边界待现场确认，金额只作试算。">联调数据 · 未签认</span>}
                </div>

                <div className={styles.l2Bar} role="tablist" onKeyDown={moveTab}>
                  {currentL2Tabs.map((t) => (
                    <button
                      key={t.key}
                      type="button"
                      role="tab"
                      aria-selected={currentL2Key === t.key} tabIndex={currentL2Key === t.key ? 0 : -1}
                      className={`${styles.l2Tab} ${currentL2Key === t.key ? styles.l2TabActive : ""}`}
                      onClick={() => {
                        clearFocus();
                        setL2Map(prev => ({ ...prev, [activeMenu]: t.key }));
                      }}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                <div className={styles.subActions}>
                  {siteOptions.length > 1 || (!validSite && siteOptions.length > 0) ? (
                    <TbSelect
                      aria-label="切换分析目标项目空间"
                      className={styles.inputField}
                      value={selectedSiteId}
                      onChange={(e) => setSelectedSiteId(e.target.value)}
                    >
                      {!validSite && <option value={selectedSiteId}>{templatePreview ? "选择项目空间查看数据" : "请选择分析项目空间"}</option>}
                      {siteOptions.map((s) => (
                        <option key={s.id} value={s.id}>
                          项目空间：{s.label}
                        </option>
                      ))}
                    </TbSelect>
                  ) : null}
                  <button type="button" className={styles.btn} onClick={() => setMenu("home")}>
                    {is2dHmi ? "返回二维组态" : "返回三维实景"}
                  </button>
                </div>
              </div>

              {!validSite ? (
                <div className={styles.noticeBanner} role="status" data-testid="cockpit-unbound-scene-notice">
                  {templatePreview
                    ? "当前为模板预览，尚未绑定项目空间。请选择一个可见项目空间后查看项目数据。"
                    : "当前场景未绑定有效项目空间。请先完成资产绑定，或选择可见项目空间进行只读分析。"}
                </div>
              ) : <>
              <ShiftBar active={activeMenu} report={badges?.scope === badgeScope ? badges.report : undefined}
                label={activeSiteObj?.label || sceneMeta?.scopeLabel || selectedSiteId}
                backLabel={from && from.menu !== activeMenu ? COCKPIT_MENUS.find(m => m.key === from.menu)?.label : undefined}
                onBack={back} refresh={() => void refreshBadges()} loading={loadingShift}/>
              {activeMenu === "monitor" ? (
                <CockpitMonitorPanel
                  sceneReadonly={sceneReadonly}
                  siteName={activeSiteObj?.label || sceneMeta?.title}
                  sceneId={activeSceneId || undefined}
                  l2Key={currentL2Key}
                  role={panelRole}
                  allowEnergyControl={panelControl}
                  siteId={selectedSiteId || undefined}
                  customerId={effectiveCid}
                  onRefreshBadges={() => void refreshBadges()}
                  onFocus3dDevice={sceneMatches && onSceneCommand ? handleFocus3dDevice : undefined}
                  onOpen2d={sceneMatches && sceneMeta?.hasCompanion2d ? handleOpen2d : undefined}
                />
              ) : null}

              {activeMenu === "ai" ? (
                <CockpitAiPanel
                  key={badgeScope}
                  sceneReadonly={sceneReadonly}
                  l2Key={currentL2Key}
                  role={panelRole}
                  allowEnergyControl={panelControl}
                  siteId={selectedSiteId || undefined}
                  siteName={activeSiteObj?.label || sceneMeta?.title}
                  sceneId={activeSceneId || undefined}
                  customerId={effectiveCid}
                  onRefreshBadges={() => void refreshBadges()}
                  onFocus3dDevice={sceneMatches && onSceneCommand ? handleFocus3dDevice : undefined}
                  patrolReplaySeq={patrolReplaySeq}
                />
              ) : null}

              {activeMenu === "energy" ? (
                <CockpitEnergyPanel
                  sceneReadonly={sceneReadonly}
                  sceneId={activeSceneId || undefined}
                  siteName={activeSiteObj?.label || sceneMeta?.title}
                  l2Key={currentL2Key}
                  role={panelRole}
                  allowEnergyControl={panelControl}
                  siteId={selectedSiteId || undefined}
                  customerId={effectiveCid}
                />
              ) : null}

              {activeMenu === "alarm" ? (
                <CockpitAlarmPanel
                  sceneReadonly={sceneReadonly}
                  sceneId={activeSceneId || undefined}
                  siteName={activeSiteObj?.label || sceneMeta?.title}
                  key={JSON.stringify([badgeScope, currentL2Key])}
                  l2Key={currentL2Key}
                  role={panelRole}
                  allowEnergyControl={panelControl}
                  siteId={selectedSiteId || undefined}
                  customerId={effectiveCid}
                  onRefreshBadges={() => void refreshBadges()}
                  onFocus3dDevice={sceneMatches && onSceneCommand ? handleFocus3dDevice : undefined}
                />
              ) : null}

              {activeMenu === "emc" ? (
                <CockpitEmcPanel
                  sceneReadonly={sceneReadonly}
                  sceneId={activeSceneId || undefined}
                  siteName={activeSiteObj?.label || sceneMeta?.title}
                  l2Key={currentL2Key}
                  role={panelRole}
                  allowEnergyControl={panelControl}
                  siteId={selectedSiteId || undefined}
                  customerId={effectiveCid}
                />
              ) : null}

              {activeMenu === "config" ? (
                <CockpitConfigPanel
                  sceneReadonly={sceneReadonly}
                  sceneId={activeSceneId || undefined}
                  siteName={activeSiteObj?.label || sceneMeta?.title}
                  l2Key={currentL2Key}
                  role={panelRole}
                  allowEnergyControl={panelControl}
                  siteId={selectedSiteId || undefined}
                  customerId={effectiveCid}
                />
              ) : null}

              {activeMenu === "log" ? (
                <CockpitLogPanel
                  sceneReadonly={sceneReadonly}
                  sceneId={activeSceneId || undefined}
                  siteName={activeSiteObj?.label || sceneMeta?.title}
                  l2Key={currentL2Key}
                  role={effectiveRole}
                  allowEnergyControl={panelControl}
                  siteId={selectedSiteId || undefined}
                  customerId={effectiveCid}
                />
              ) : null}

              {activeMenu === "user" ? (
                <CockpitUserPanel
                  sceneReadonly={sceneReadonly}
                  sceneId={activeSceneId || undefined}
                  siteName={activeSiteObj?.label || sceneMeta?.title}
                  l2Key={currentL2Key}
                  role={panelRole}
                  allowEnergyControl={panelControl}
                  siteId={selectedSiteId || undefined}
                  customerId={effectiveCid}
                  sites={sites}
                />
              ) : null}
              </>}
            </CockpitFlowProvider>
          )}
        </div>
      ) : null}
    </div>
  );
}
