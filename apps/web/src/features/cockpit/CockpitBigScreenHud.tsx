import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { customerScopePath } from "@/auth/access";
import type { AdoptedEnergyRoleProfile, EnergyBusinessRole } from "@/auth/adopt-session-from-url";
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
  wsOnline?: boolean;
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
    if (!userMenuOpen) return;
    const onDocDown = (ev: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(ev.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocDown);
    return () => document.removeEventListener("mousedown", onDocDown);
  }, [userMenuOpen]);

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
      {/* 唯一统一单顶栏：左五功能项 | 中央棱台主标题（无场站下拉遮挡） | 右四功能项 + 账户控制台 */}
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
            <span className={styles.cornerPill} title="实时孪生连接状态与场站气象">
              <span
                className={`${styles.liveDot} ${
                  sceneMeta && sceneMeta.wsOnline === false ? styles.liveDotOff : ""
                }`}
              />
              <span>{sceneMeta?.weatherText || activeSiteObj?.label || "实时遥测在线"}</span>
            </span>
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
                onClick={() => setUserMenuOpen((v) => !v)}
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
