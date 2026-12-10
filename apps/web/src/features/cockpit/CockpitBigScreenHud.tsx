import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { customerScopePath } from "@/auth/access";
import type { AdoptedEnergyRoleProfile, EnergyBusinessRole } from "@/auth/adopt-session-from-url";
import { EnergyGlyph, type EnergyGlyphName } from "@/components/EnergyGlyph";
import { routes, withBasePath } from "@/constants/routes";
import {
  type CockpitSiteItem,
  fetchAiPatrolOverview,
  fetchAlarmEvents,
  fetchCockpitSites,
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
import styles from "./CockpitBigScreenHud.module.css";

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
  latitude?: number;
  longitude?: number;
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
  siteId?: string;
  customerId?: string;
  dashboards?: CockpitSceneDashboardOption[];
  warpLabel?: string;
  warpTargetTitle?: string;
  hasCompanion2d?: boolean;
  hasBackNav?: boolean;
  pureScene?: boolean;
  weatherText?: string;
  weatherState?: CockpitSceneWeatherState;
  wsOnline?: boolean;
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
  is2dHmi = false,
  hmiId,
  onExit2d,
}: CockpitBigScreenHudProps) {
  const [internalMenu, setInternalMenu] = useState<CockpitMenuKey>("home");
  const activeMenu = controlledMenu ?? internalMenu;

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
    if (!isCustomer) return "tenant";
    return roleProfile?.energyRole ?? "viewer";
  }, [role, authority, roleProfile]);

  const allowEnergyControl = useMemo(() => {
    if (effectiveRole === "tenant") return true;
    if (effectiveRole === "viewer") return false;
    return Boolean(roleProfile?.allowEnergyControl ?? false);
  }, [effectiveRole, roleProfile]);

  const [sites, setSites] = useState<CockpitSiteItem[]>([]);
  const [selectedSiteId, setSelectedSiteId] = useState<string>("");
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
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement | null>(null);
  const [weatherMenuOpen, setWeatherMenuOpen] = useState(false);
  const weatherMenuRef = useRef<HTMLDivElement | null>(null);
  const [localWeatherId, setLocalWeatherId] = useState<string | null | undefined>(undefined);
  const [localPeriod, setLocalPeriod] = useState<string | null | undefined>(undefined);
  const [localSolarMinutes, setLocalSolarMinutes] = useState<number | null | undefined>(undefined);
  const [localGlow, setLocalGlow] = useState<string | undefined>(undefined);

  const [alarmBadgeCount, setAlarmBadgeCount] = useState(0);
  const [aiBadgeCount, setAiBadgeCount] = useState(0);
  const [clockStr, setClockStr] = useState(() =>
    new Date().toLocaleTimeString("zh-CN", { hour12: false }),
  );

  useEffect(() => {
    const timer = window.setInterval(() => {
      setClockStr(new Date().toLocaleTimeString("zh-CN", { hour12: false }));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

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

  const effectiveCid = sceneMeta?.customerId || customerId || null;

  useEffect(() => {
    let cancelled = false;
    void fetchCockpitSites(effectiveCid).then((res) => {
      if (cancelled) return;
      setSites(res.sites);
      if (res.sites.length > 0) {
        setSelectedSiteId((prev) => {
          if (sceneMeta?.siteId && res.sites.some((s) => s.id === sceneMeta.siteId)) {
            return sceneMeta.siteId;
          }
          return prev && res.sites.some((s) => s.id === prev) ? prev : res.sites[0]!.id;
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [effectiveCid, sceneMeta?.siteId]);

  useEffect(() => {
    if (sceneMeta?.siteId) {
      setSelectedSiteId(sceneMeta.siteId);
    }
  }, [sceneMeta?.siteId]);

  const refreshBadges = useCallback(async () => {
    const [alRes, aiRes] = await Promise.all([
      fetchAlarmEvents({
        siteId: selectedSiteId || undefined,
        customerId: effectiveCid,
        tab: "active",
        pageSize: 30,
      }),
      fetchAiPatrolOverview(selectedSiteId || undefined, effectiveCid),
    ]);
    const alRows = Array.isArray(alRes.data?.data ?? alRes.data?.items)
      ? ((alRes.data?.data ?? alRes.data?.items) as Record<string, unknown>[])
      : [];
    const unack = alRows.filter(
      (a) => !Boolean(a.cleared) && !String(a.status ?? "").includes("CLEARED"),
    ).length;
    setAlarmBadgeCount(unack);

    const rxRows = Array.isArray(aiRes.data?.prescriptions ?? aiRes.data?.items)
      ? ((aiRes.data?.prescriptions ?? aiRes.data?.items) as Record<string, unknown>[])
      : [];
    const pendingRx = rxRows.filter((r) => String(r.status ?? "pending") === "pending").length;
    setAiBadgeCount(pendingRx);
  }, [selectedSiteId, effectiveCid]);

  useEffect(() => {
    void refreshBadges();
    const poll = window.setInterval(() => {
      void refreshBadges();
    }, 45_000);
    return () => window.clearInterval(poll);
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

  const currentAccess = getCockpitMenuAccess(effectiveRole, activeMenu, allowEnergyControl);
  const currentMenuSpec = COCKPIT_MENUS.find((m) => m.key === activeMenu) ?? COCKPIT_MENUS[0]!;
  const currentL2Tabs = COCKPIT_L2_TABS[activeMenu];
  const currentL2Key = l2Map[activeMenu] || currentL2Tabs[0]?.key || "";
  const activeSiteObj = sites.find((s) => s.id === selectedSiteId);
  const displayTitle =
    sceneMeta?.title?.trim() ||
    sceneTitle?.trim() ||
    (activeSiteObj ? `${activeSiteObj.label} · 智慧能源平台` : "智慧能源数字孪生可视化大屏");

  const dashboards = sceneMeta?.dashboards ?? [];
  const activeSceneId = sceneMeta?.sceneId || "";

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

  const wxCity = ws?.city || activeSiteObj?.label || "场站园区";
  const wxLat = Number.isFinite(Number(ws?.latitude)) ? Number(ws?.latitude) : 37.81;
  const wxLon = Number.isFinite(Number(ws?.longitude)) ? Number(ws?.longitude) : 112.56;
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

  return (
    <div className={styles.hudRoot} data-testid="cockpit-nine-menu-hud">
      {/* 唯一统一单顶栏：左上角交互式天气环境控制器 + 左五功能项 | 中央棱台主标题 | 右四功能项 + 账户控制台 */}
      <header className={styles.masthead} role="navigation" aria-label="可视化大屏九大功能导航">
        <div className={styles.leftWing}>
          <div className={styles.leftCorner}>
            {sceneMeta?.hasBackNav ? (
              <button
                type="button"
                className={`${styles.cornerPill} ${styles.cornerBtn}`}
                onClick={() => onSceneCommand?.("back-nav")}
              >
                ↩ 上级场景
              </button>
            ) : null}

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
                  title={`${wxCity} · ${activePeriodLabel} · ${activeWeatherLabel}（点击切换晴/阴/雨/雪/雾/24h日照与红线光幕）`}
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
                  <span className={styles.weatherCaret} aria-hidden="true">
                    ▾
                  </span>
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
                        <span>当前为室内机房场景，室外天空粒子在院区总览生效</span>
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
                          {wxCity} ({wxLat.toFixed(2)}°N, {wxLon.toFixed(2)}°E)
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
                      <input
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
                        <span>院区红线光幕与周边压暗</span>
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

          <div className={styles.menuGroup}>
            {leftMenus.map((m) => {
              const acc = getCockpitMenuAccess(effectiveRole, m.key, allowEnergyControl);
              const isOn = activeMenu === m.key;
              return (
                <button
                  key={m.key}
                  type="button"
                  data-testid={`cockpit-menu-${m.key}`}
                  className={`${styles.menuBtn} ${isOn ? styles.menuBtnActive : ""}`}
                  onClick={() => setMenu(m.key)}
                >
                  <span className={styles.menuTitleRow}>
                    <span>{m.label}</span>
                    {acc === "readonly" ? <span className={styles.roMark}>只读</span> : null}
                  </span>
                  <span className={styles.menuEn}>{m.enLabel}</span>
                  {m.key === "alarm" && alarmBadgeCount > 0 ? (
                    <span className={styles.countPill}>{alarmBadgeCount}</span>
                  ) : null}
                  {m.key === "ai" && aiBadgeCount > 0 ? (
                    <span className={`${styles.countPill} ${styles.countPillAi}`}>{aiBadgeCount}</span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>

        <div className={styles.centerCrest} data-testid="cockpit-center-crest">
          <h1 className={styles.crestTitle} title={displayTitle}>
            {displayTitle}
          </h1>
          <div className={styles.crestSubtitle}>SMART ENERGY DIGITAL TWIN PLATFORM</div>
        </div>

        <div className={styles.rightWing}>
          <div className={styles.menuGroup}>
            {rightMenus.map((m) => {
              const acc = getCockpitMenuAccess(effectiveRole, m.key, allowEnergyControl);
              const isOn = activeMenu === m.key;
              return (
                <button
                  key={m.key}
                  type="button"
                  data-testid={`cockpit-menu-${m.key}`}
                  className={`${styles.menuBtn} ${styles.menuBtnRight} ${isOn ? styles.menuBtnActive : ""}`}
                  onClick={() => setMenu(m.key)}
                >
                  <span className={styles.menuTitleRow}>
                    <span>{m.label}</span>
                    {acc === "readonly" ? <span className={styles.roMark}>只读</span> : null}
                  </span>
                  <span className={styles.menuEn}>{m.enLabel}</span>
                </button>
              );
            })}
          </div>

          <div className={styles.metaCluster}>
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
                <span aria-hidden="true">▾</span>
              </button>

              {userMenuOpen ? (
                <div className={styles.userDropdown} data-testid="cockpit-user-dropdown">
                  <div className={styles.dropdownHead}>
                    <strong style={{ color: "#ffffff", fontSize: 12.5 }}>
                      {formatCockpitRoleLabel(effectiveRole)}
                    </strong>
                    {sites.length > 1 ? (
                      <select
                        aria-label="数据统计关联场站"
                        className={styles.dropdownSelect}
                        value={selectedSiteId}
                        onChange={(e) => setSelectedSiteId(e.target.value)}
                      >
                        {sites.map((s) => (
                          <option key={s.id} value={s.id}>
                            场站：{s.label}
                          </option>
                        ))}
                      </select>
                    ) : activeSiteObj ? (
                      <span style={{ fontSize: 11.5, color: "#93c5fd" }}>场站：{activeSiteObj.label}</span>
                    ) : null}
                  </div>

                  <button
                    type="button"
                    className={styles.dropdownItem}
                    onClick={() => {
                      setUserMenuOpen(false);
                      navigateTo(customerScopePath(effectiveCid ?? undefined));
                    }}
                  >
                    <span>🗂 返回客户大屏列表</span>
                  </button>

                  {effectiveRole === "tenant" ? (
                    <>
                      <button
                        type="button"
                        className={styles.dropdownItem}
                        onClick={() => {
                          setUserMenuOpen(false);
                          navigateTo(routes.templates);
                        }}
                      >
                        <span>🏛 场景模板母本库</span>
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
                          <span>🛠 编辑当前2D组态实例</span>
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
                          <span>🛠 编辑当前3D场景实例</span>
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
                        <span>⚙ 系统设置</span>
                      </button>
                    </>
                  ) : null}

                  <div className={styles.dropdownDivider} />

                  {!is2dHmi && onSceneCommand ? (
                    <>
                      <button
                        type="button"
                        className={styles.dropdownItem}
                        onClick={() => {
                          setUserMenuOpen(false);
                          onSceneCommand("open-manual");
                        }}
                      >
                        <span>📖 运行与操作手册</span>
                      </button>
                      <button
                        type="button"
                        className={styles.dropdownItem}
                        onClick={() => {
                          setUserMenuOpen(false);
                          onSceneCommand("toggle-theme");
                        }}
                      >
                        <span>🌓 切换深浅视觉主题</span>
                      </button>
                    </>
                  ) : null}

                  <button type="button" className={styles.dropdownItem} onClick={toggleFullscreen}>
                    <span>⛶ 全屏 / 退出全屏</span>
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
                        <span>⏻ 退出当前账号</span>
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
      {activeMenu === "home" && homeKpiOpen ? (
        <CockpitHomeKpiCard
          siteId={selectedSiteId || undefined}
          customerId={effectiveCid}
          onClose={() => setHomeKpiOpen(false)}
          onNavigateMenu={(m) => setMenu(m)}
          onFocus3dDevice={onSceneCommand ? handleFocus3dDevice : undefined}
        />
      ) : null}

      {/* 跟随场景模板与实例走的底部悬浮胶囊控制坞（替代原先重复的第二条顶栏） */}
      {activeMenu === "home" ? (
        <div className={styles.sceneDock} data-testid="cockpit-scene-dock" role="toolbar" aria-label="场景实例与联动控制坞">
          {dashboards.length > 1 ? (
            <select
              aria-label="切换当前客户大屏场景实例"
              className={styles.dockSelect}
              value={activeSceneId}
              onChange={(e) => onSceneCommand?.("switch-dashboard", { dashboardId: e.target.value })}
            >
              {dashboards.map((d) => (
                <option key={d.id} value={d.id}>
                  实例：{d.title}
                </option>
              ))}
            </select>
          ) : (
            <span className={styles.dockPill} style={{ cursor: "default" }}>
              🏛 {is2dHmi ? "2D 工艺组态运行态" : sceneMeta?.title || activeSiteObj?.label || "三维孪生实景"}
            </span>
          )}

          {sceneMeta?.hasBackNav ? (
            <button
              type="button"
              className={styles.dockPill}
              onClick={() => onSceneCommand?.("back-nav")}
            >
              ↩ 返回上级
            </button>
          ) : null}

          {sceneMeta?.warpLabel ? (
            <button
              type="button"
              className={`${styles.dockPill} ${styles.dockPillAccent}`}
              title={sceneMeta.warpTargetTitle || sceneMeta.warpLabel}
              onClick={() => onSceneCommand?.("portal-warp")}
            >
              🌀 {sceneMeta.warpLabel}
            </button>
          ) : null}

          {is2dHmi && onExit2d ? (
            <button
              type="button"
              className={`${styles.dockPill} ${styles.dockPillActive}`}
              onClick={onExit2d}
            >
              🧊 返回三维孪生实景
            </button>
          ) : sceneMeta?.hasCompanion2d ? (
            <button
              type="button"
              className={styles.dockPill}
              onClick={() => onSceneCommand?.("open-2d")}
            >
              📐 2D 工艺组态
            </button>
          ) : null}

          <span className={styles.dockDivider} />

          <button
            type="button"
            className={`${styles.dockPill} ${homeKpiOpen ? styles.dockPillActive : ""}`}
            onClick={() => setHomeKpiOpen((v) => !v)}
          >
            📊 {homeKpiOpen ? "收起速览" : "运行速览"}
          </button>

          {!is2dHmi && onSceneCommand ? (
            <button
              type="button"
              className={styles.dockPill}
              onClick={() => onSceneCommand("toggle-pure-scene")}
            >
              👁 {sceneMeta?.pureScene ? "展开微件" : "纯净实景"}
            </button>
          ) : null}

          {effectiveRole === "tenant" && (activeSceneId || (is2dHmi && hmiId)) ? (
            <button
              type="button"
              className={styles.dockPill}
              onClick={() =>
                navigateTo(
                  is2dHmi && hmiId
                    ? routes.studioHmiProject(hmiId)
                    : routes.studioEditor(activeSceneId),
                )
              }
            >
              🛠 实例组态
            </button>
          ) : null}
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
            <>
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
                </div>

                <div className={styles.l2Bar} role="tablist">
                  {currentL2Tabs.map((t) => (
                    <button
                      key={t.key}
                      type="button"
                      role="tab"
                      aria-selected={currentL2Key === t.key}
                      className={`${styles.l2Tab} ${currentL2Key === t.key ? styles.l2TabActive : ""}`}
                      onClick={() =>
                        setL2Map((prev) => ({
                          ...prev,
                          [activeMenu]: t.key,
                        }))
                      }
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                <div className={styles.subActions}>
                  {sites.length > 1 ? (
                    <select
                      aria-label="切换分析目标场站"
                      className={styles.inputField}
                      value={selectedSiteId}
                      onChange={(e) => setSelectedSiteId(e.target.value)}
                    >
                      {sites.map((s) => (
                        <option key={s.id} value={s.id}>
                          场站：{s.label}
                        </option>
                      ))}
                    </select>
                  ) : null}
                  <button type="button" className={styles.btn} onClick={() => setMenu("home")}>
                    返回三维实景 (首页)
                  </button>
                </div>
              </div>

              {activeMenu === "monitor" ? (
                <CockpitMonitorPanel
                  l2Key={currentL2Key}
                  role={effectiveRole}
                  allowEnergyControl={allowEnergyControl}
                  siteId={selectedSiteId || undefined}
                  customerId={effectiveCid}
                  onRefreshBadges={() => void refreshBadges()}
                  onFocus3dDevice={onSceneCommand ? handleFocus3dDevice : undefined}
                  onOpen2d={sceneMeta?.hasCompanion2d ? handleOpen2d : undefined}
                />
              ) : null}

              {activeMenu === "ai" ? (
                <CockpitAiPanel
                  l2Key={currentL2Key}
                  role={effectiveRole}
                  allowEnergyControl={allowEnergyControl}
                  siteId={selectedSiteId || undefined}
                  customerId={effectiveCid}
                  onRefreshBadges={() => void refreshBadges()}
                  onFocus3dDevice={onSceneCommand ? handleFocus3dDevice : undefined}
                />
              ) : null}

              {activeMenu === "energy" ? (
                <CockpitEnergyPanel
                  l2Key={currentL2Key}
                  role={effectiveRole}
                  allowEnergyControl={allowEnergyControl}
                  siteId={selectedSiteId || undefined}
                  customerId={effectiveCid}
                />
              ) : null}

              {activeMenu === "alarm" ? (
                <CockpitAlarmPanel
                  l2Key={currentL2Key}
                  role={effectiveRole}
                  allowEnergyControl={allowEnergyControl}
                  siteId={selectedSiteId || undefined}
                  customerId={effectiveCid}
                  onRefreshBadges={() => void refreshBadges()}
                  onFocus3dDevice={onSceneCommand ? handleFocus3dDevice : undefined}
                />
              ) : null}

              {activeMenu === "emc" ? (
                <CockpitEmcPanel
                  l2Key={currentL2Key}
                  role={effectiveRole}
                  allowEnergyControl={allowEnergyControl}
                  siteId={selectedSiteId || undefined}
                  customerId={effectiveCid}
                />
              ) : null}

              {activeMenu === "config" ? (
                <CockpitConfigPanel
                  l2Key={currentL2Key}
                  role={effectiveRole}
                  allowEnergyControl={allowEnergyControl}
                  siteId={selectedSiteId || undefined}
                  customerId={effectiveCid}
                />
              ) : null}

              {activeMenu === "log" ? (
                <CockpitLogPanel
                  l2Key={currentL2Key}
                  role={effectiveRole}
                  allowEnergyControl={allowEnergyControl}
                  siteId={selectedSiteId || undefined}
                  customerId={effectiveCid}
                />
              ) : null}

              {activeMenu === "user" ? (
                <CockpitUserPanel
                  l2Key={currentL2Key}
                  role={effectiveRole}
                  allowEnergyControl={allowEnergyControl}
                  siteId={selectedSiteId || undefined}
                  customerId={effectiveCid}
                  sites={sites}
                />
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
