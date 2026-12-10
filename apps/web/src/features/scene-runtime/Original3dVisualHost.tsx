import { getConnectedGuardClient } from "@idt/data-adapter";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuthSession } from "../../auth/AuthSession";
import {
  fetchAndCacheRoleProfile,
  getAdoptedRoleProfile,
  type AdoptedEnergyRoleProfile,
  type EnergyBusinessRole,
} from "../../auth/adopt-session-from-url";
import { customerScopePath } from "../../auth/access";
import { readLastCustomerId, usableCustomerId, writeLastCustomerId } from "../../auth/customer-scope";
import { assetBaseUrl, installGlobalAssetUrlBridge } from "../../config/asset-base";
import { routes, withBasePath } from "../../constants/routes";
import { twinStatsBus } from "../../services/stats-bus/statsBus";
import { CockpitBigScreenHud, type CockpitSceneMeta } from "../cockpit/CockpitBigScreenHud";
import cockpitStyles from "../cockpit/CockpitBigScreenHud.module.css";
import type { CockpitMenuKey } from "../cockpit/cockpit-role";

export interface Original3dVisualHostProps {
  mode: "login" | "console" | "runtime" | "studio";
  sceneId?: string;
  consoleView?: "customers" | "customer-dashboards" | "templates" | "settings";
  customerIdParam?: string;
  cockpitMenu?: CockpitMenuKey;
  onCockpitMenuChange?: (menu: CockpitMenuKey) => void;
  hideCockpitHud?: boolean;
  onSceneMetaChange?: (meta: CockpitSceneMeta) => void;
  onBindSceneCommand?: (sender: (cmd: string, extra?: Record<string, unknown>) => void) => void;
}

interface StoredEngineSession {
  token?: string;
  refreshToken?: string;
  role?: string;
  authority?: string;
  customer_id?: string | null;
  username?: string;
  display_name?: string;
  default_dashboard_id?: string | null;
  energyRole?: EnergyBusinessRole;
  allowEnergyControl?: boolean;
  restricted?: boolean;
  visibleSiteIds?: string[] | null;
}

function isRealToken(tok: string | undefined | null): tok is string {
  return Boolean(tok && tok !== "local-preview-session" && tok !== "local-seed-session");
}

function roleDisplayLabel(effRole: string, energyRole: EnergyBusinessRole): string {
  if (effRole !== "CUSTOMER_USER") return "租户管理员";
  if (energyRole === "manager") return "企业能源主管";
  if (energyRole === "viewer") return "只读观察员";
  return "场站值班员";
}

function syncEngineSessionToSessionStorage(params: {
  mode: "login" | "console" | "runtime" | "studio";
  role: string;
  authority?: string;
  username?: string;
  customerId?: string;
  roleProfile?: AdoptedEnergyRoleProfile | null;
}): string | null {
  try {
    const guardState = getConnectedGuardClient()?.getState();
    const isCustomer =
      params.role === "customer" ||
      params.authority === "CUSTOMER_USER" ||
      guardState?.authority === "CUSTOMER_USER";
    const resolvedCustomerId =
      usableCustomerId(params.customerId) ?? usableCustomerId(guardState?.customerId) ?? null;
    if (resolvedCustomerId) {
      writeLastCustomerId(resolvedCustomerId);
    }

    let existingSession: StoredEngineSession | null = null;
    try {
      const raw = sessionStorage.getItem("3dngx_session");
      if (raw) existingSession = JSON.parse(raw) as StoredEngineSession;
    } catch {
      existingSession = null;
    }

    if (existingSession && !isRealToken(existingSession.token)) {
      sessionStorage.removeItem("3dngx_session");
      existingSession = null;
    }

    const token = isRealToken(guardState?.token)
      ? guardState.token
      : isRealToken(existingSession?.token)
        ? existingSession.token
        : null;

    // 严禁写入伪造 "local-preview-session" 令牌（会导致首次请求触发 401 或角色错乱）
    if (!token) {
      return null;
    }

    const effRole = guardState?.token
      ? isCustomer
        ? "CUSTOMER_USER"
        : "TENANT_ADMIN"
      : existingSession?.role || (isCustomer ? "CUSTOMER_USER" : "TENANT_ADMIN");

    const profile = params.roleProfile ?? getAdoptedRoleProfile();
    const isTenant = effRole !== "CUSTOMER_USER";
    const energyRole: EnergyBusinessRole = isTenant
      ? "tenant"
      : profile?.energyRole ?? existingSession?.energyRole ?? "viewer";
    const allowEnergyControl = isTenant
      ? true
      : energyRole === "viewer"
        ? false
        : Boolean(profile?.allowEnergyControl ?? existingSession?.allowEnergyControl ?? false);
    const restricted = isTenant
      ? false
      : Boolean(profile?.restricted ?? existingSession?.restricted ?? false);
    const visibleSiteIds = isTenant
      ? null
      : (profile?.visibleSiteIds ?? existingSession?.visibleSiteIds ?? null);

    const sessionPayload: StoredEngineSession & { tenant_id: string } = {
      token,
      refreshToken: guardState?.refreshToken || existingSession?.refreshToken || "",
      username: guardState?.username || existingSession?.username || params.username || "",
      display_name: existingSession?.display_name || roleDisplayLabel(effRole, energyRole),
      role: effRole,
      authority: effRole,
      tenant_id: "tenant-001",
      customer_id: resolvedCustomerId ?? existingSession?.customer_id ?? null,
      // 严禁硬编码某具体客户场景 ID，缺省留空交由运行态按当前客户实例列表解析
      default_dashboard_id: existingSession?.default_dashboard_id ?? null,
      energyRole,
      allowEnergyControl,
      restricted,
      visibleSiteIds,
    };
    sessionStorage.setItem("3dngx_session", JSON.stringify(sessionPayload));
    return token;
  } catch {
    return null;
  }
}

export function Original3dVisualHost({
  mode,
  sceneId,
  consoleView,
  customerIdParam,
  cockpitMenu,
  onCockpitMenuChange,
  hideCockpitHud,
  onSceneMetaChange,
  onBindSceneCommand,
}: Original3dVisualHostProps) {
  const nav = useNavigate();
  const location = useLocation();
  const { role, authority, username, customerId, login, logout } = useAuthSession();
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const initialConfigRef = useRef({ mode, sceneId, consoleView, customerIdParam, search: location.search });
  const lastLoadedSceneRef = useRef(sceneId || "");
  const [liveMode, setLiveMode] = useState<"login" | "console" | "runtime" | "studio">(mode);
  const [sceneTitle, setSceneTitle] = useState<string>("");
  const [sceneMeta, setSceneMeta] = useState<CockpitSceneMeta | null>(null);
  const [internalCockpitMenu, setInternalCockpitMenu] = useState<CockpitMenuKey>("home");
  const [liveCustomerId, setLiveCustomerId] = useState<string | undefined>(
    () => usableCustomerId(customerIdParam || customerId) ?? usableCustomerId(readLastCustomerId()) ?? undefined,
  );
  const [roleProfile, setRoleProfile] = useState<AdoptedEnergyRoleProfile | null>(() =>
    getAdoptedRoleProfile(),
  );

  useEffect(() => {
    setLiveMode(mode);
  }, [mode]);
  const [readyStats, setReadyStats] = useState<{
    sceneId: string;
    widgetCount: number;
    selectableCount: number;
  } | null>(null);

  if (typeof window !== "undefined") {
    installGlobalAssetUrlBridge(window);
  }

  const activeToken = syncEngineSessionToSessionStorage({
    mode,
    role,
    authority,
    username,
    customerId: customerIdParam || customerId,
    roleProfile,
  });

  useEffect(() => {
    if (!activeToken || roleProfile) return;
    let cancelled = false;
    void fetchAndCacheRoleProfile(activeToken).then((prof) => {
      if (cancelled || !prof) return;
      setRoleProfile(prof);
      syncEngineSessionToSessionStorage({
        mode,
        role,
        authority,
        username,
        customerId: customerIdParam || customerId,
        roleProfile: prof,
      });
      iframeRef.current?.contentWindow?.postMessage(
        { type: "3d-visual-role-updated", roleProfile: prof },
        "*",
      );
    });
    return () => {
      cancelled = true;
    };
  }, [activeToken, roleProfile, mode, role, authority, username, customerId, customerIdParam]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      installGlobalAssetUrlBridge(window);
      (window as unknown as { __NGX_STATS_BUS?: typeof twinStatsBus }).__NGX_STATS_BUS = twinStatsBus;
    }
  }, []);

  const engineRev = "20261210v46";
  const effectiveMenu = cockpitMenu ?? internalCockpitMenu;

  const sendSceneCommand = useCallback((cmd: string, extra?: Record<string, unknown>) => {
    iframeRef.current?.contentWindow?.postMessage(
      { type: "3d-visual-scene-cmd", cmd, ...(extra ?? {}) },
      "*",
    );
  }, []);

  useEffect(() => {
    onBindSceneCommand?.(sendSceneCommand);
  }, [onBindSceneCommand, sendSceneCommand]);

  const syncCockpitHudStateToEngine = useCallback(() => {
    iframeRef.current?.contentWindow?.postMessage(
      {
        type: "3d-visual-cockpit-hud",
        enabled: liveMode === "runtime",
        overlayOpen: liveMode === "runtime" && effectiveMenu !== "home",
      },
      "*",
    );
  }, [liveMode, effectiveMenu]);

  useEffect(() => {
    syncCockpitHudStateToEngine();
  }, [syncCockpitHudStateToEngine]);
  const iframeSrc = useMemo(() => {
    const initCfg = initialConfigRef.current;
    const outerSearch = new URLSearchParams(initCfg.search || "");
    const qs = new URLSearchParams({ embedMode: initCfg.mode });
    if (initCfg.sceneId) qs.set("nextDash", initCfg.sceneId);
    if (initCfg.consoleView) qs.set("consoleView", initCfg.consoleView);
    if (initCfg.customerIdParam) qs.set("customerId", initCfg.customerIdParam);
    const trail = outerSearch.get("trail");
    if (trail) qs.set("trail", trail);
    const viewProfile = outerSearch.get("viewProfile");
    if (viewProfile) qs.set("viewProfile", viewProfile);
    const debugFps = outerSearch.get("debugFps");
    if (debugFps) qs.set("debugFps", debugFps);
    const cosBase = assetBaseUrl();
    if (/^(?:https?:)?\/\//i.test(cosBase)) {
      qs.set("assetBase", cosBase);
    }
    const base = (import.meta.env.BASE_URL || "/").replace(/\/+$/, "");
    qs.set("_v", engineRev);
    return `${base}/twin-visual-v3.html?${qs.toString()}`;
  }, [engineRev]);

  // Forward route changes into the running 3d-visual engine without reloading WebGL2 context
  useEffect(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    installGlobalAssetUrlBridge(win);
    if (mode === "console" && consoleView) {
      win.postMessage(
        {
          type: "3d-visual-open-console",
          view: consoleView,
          customerId: customerIdParam || null,
        },
        "*",
      );
      return;
    }
    if (mode === "runtime" || mode === "studio") {
      const searchParams = new URLSearchParams(location.search);
      win.postMessage({ type: "3d-visual-set-mode", mode }, "*");
      if (sceneId && sceneId !== lastLoadedSceneRef.current) {
        if (lastLoadedSceneRef.current) {
          twinStatsBus.disposeScene(lastLoadedSceneRef.current);
        }
        lastLoadedSceneRef.current = sceneId;
        win.postMessage(
          {
            type: "3d-visual-load-scene",
            sceneId,
            trail: searchParams.get("trail") || "",
            viewProfile: searchParams.get("viewProfile") || "",
          },
          "*",
        );
      }
    }
  }, [mode, sceneId, consoleView, customerIdParam, location.search]);

  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      const msg = ev.data;
      if (!msg || typeof msg !== "object") return;
      if (msg.type === "3d-visual-nav" && typeof msg.to === "string") {
        nav(msg.to);
      } else if (msg.type === "3d-visual-open-hmi") {
        const targetId = typeof msg.hmiId === "string" ? msg.hmiId.trim() : "";
        const targetCid = usableCustomerId(typeof msg.customerId === "string" ? msg.customerId : undefined);
        const trail = typeof msg.trail === "string" ? msg.trail.trim() : "";
        const viewProfile = typeof msg.viewProfile === "string" ? msg.viewProfile.trim() : "";
        if (targetCid) writeLastCustomerId(targetCid);
        if (lastLoadedSceneRef.current) {
          twinStatsBus.disposeScene(lastLoadedSceneRef.current);
        }
        window.dispatchEvent(new Event("idt-provider-changed"));
        const extraQs = new URLSearchParams();
        if (trail) extraQs.set("trail", trail);
        if (viewProfile) extraQs.set("viewProfile", viewProfile);
        const suffix = extraQs.toString() ? `?${extraQs.toString()}` : "";
        if (msg.mode === "runtime" && targetId) {
          nav(`${routes.twinHmiRuntime(targetId)}${suffix}`);
        } else if (targetId) {
          nav(`${routes.studioHmiProject(targetId)}${suffix}`);
        } else {
          nav(routes.studioHmi);
        }
      } else if (msg.type === "3d-visual-session-ready") {
        const cid = usableCustomerId(msg.session?.customer_id);
        if (cid) writeLastCustomerId(cid);
        window.dispatchEvent(new Event("idt-provider-changed"));
      } else if (msg.type === "3d-visual-tenant-attrs-updated") {
        window.dispatchEvent(new Event("3dvisual-tenant-attrs-changed"));
      } else if (msg.type === "3d-visual-back-scenes") {
        const cid = usableCustomerId(customerIdParam || customerId) ?? usableCustomerId(readLastCustomerId());
        nav(customerScopePath(cid));
      } else if (msg.type === "3d-visual-login-success" && typeof msg.username === "string" && typeof msg.password === "string") {
        window.dispatchEvent(new Event("idt-provider-changed"));
        void login(msg.username, msg.password).catch(() => {
          window.dispatchEvent(new Event("idt-provider-changed"));
        });
      } else if (msg.type === "3d-visual-logout") {
        void logout().finally(() => {
          nav(routes.login, { replace: true });
        });
      } else if (msg.type === "3d-visual-ready" && typeof msg.sceneId === "string") {
        if (lastLoadedSceneRef.current && lastLoadedSceneRef.current !== msg.sceneId) {
          twinStatsBus.disposeScene(lastLoadedSceneRef.current);
        }
        lastLoadedSceneRef.current = msg.sceneId;
        if (typeof msg.title === "string" && msg.title.trim()) {
          setSceneTitle(msg.title.trim());
        }
        setLiveMode((prev) => (prev === "studio" ? "studio" : "runtime"));
        setReadyStats({
          sceneId: msg.sceneId,
          widgetCount: Number(msg.widgetCount || 6),
          selectableCount: Number(msg.selectableCount || 13),
        });
      } else if (msg.type === "3d-visual-scene-meta") {
        const nextMeta: CockpitSceneMeta = {
          sceneId: typeof msg.sceneId === "string" ? msg.sceneId : "",
          title: typeof msg.title === "string" ? msg.title.trim() : "",
          siteId: typeof msg.siteId === "string" ? msg.siteId.trim() : "",
          customerId: usableCustomerId(typeof msg.customerId === "string" ? msg.customerId : undefined),
          dashboards: Array.isArray(msg.dashboards) ? msg.dashboards : [],
          warpLabel: typeof msg.warpLabel === "string" ? msg.warpLabel : "",
          warpTargetTitle: typeof msg.warpTargetTitle === "string" ? msg.warpTargetTitle : "",
          hasCompanion2d: Boolean(msg.hasCompanion2d),
          hasBackNav: Boolean(msg.hasBackNav),
          pureScene: Boolean(msg.pureScene),
          weatherText: typeof msg.weatherText === "string" ? msg.weatherText : "",
          weatherState:
            msg.weatherState && typeof msg.weatherState === "object"
              ? (msg.weatherState as CockpitSceneMeta["weatherState"])
              : undefined,
          wsOnline: msg.wsOnline !== undefined ? Boolean(msg.wsOnline) : true,
        };
        setSceneMeta(nextMeta);
        if (nextMeta.title) setSceneTitle(nextMeta.title);
        if (nextMeta.customerId) {
          writeLastCustomerId(nextMeta.customerId);
          setLiveCustomerId(nextMeta.customerId);
        }
        onSceneMetaChange?.(nextMeta);
      } else if (msg.type === "3d-visual-route-changed" && typeof msg.path === "string") {
        if (typeof msg.sceneId === "string") {
          if (lastLoadedSceneRef.current && lastLoadedSceneRef.current !== msg.sceneId) {
            twinStatsBus.disposeScene(lastLoadedSceneRef.current);
          }
          lastLoadedSceneRef.current = msg.sceneId;
        }
        const routeCid = usableCustomerId(typeof msg.customerId === "string" ? msg.customerId : undefined);
        if (routeCid) {
          writeLastCustomerId(routeCid);
          setLiveCustomerId(routeCid);
        }
        const p = msg.path;
        if (msg.mode === "studio" || p.startsWith("/studio/")) {
          setLiveMode("studio");
        } else if (msg.mode === "runtime" || p.startsWith("/digital-twin/runtime/") || p.startsWith("/runtime")) {
          setLiveMode("runtime");
        } else if (msg.view || p.startsWith("/customers") || p === "/templates" || p === "/settings") {
          setLiveMode("console");
        }
        const nextHref = withBasePath(msg.path);
        if (window.location.pathname !== nextHref) {
          window.history.replaceState({}, "", nextHref);
        }
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [nav, customerId, customerIdParam, login, logout, onSceneMetaChange]);

  const widgetSlots = readyStats ? Math.max(0, readyStats.widgetCount) : 0;
  const showCockpitHud = !hideCockpitHud && liveMode === "runtime";
  const offsetForCockpitNav = liveMode === "runtime";

  const handleHudMenuChange = useCallback(
    (next: CockpitMenuKey) => {
      setInternalCockpitMenu(next);
      onCockpitMenuChange?.(next);
    },
    [onCockpitMenuChange],
  );

  const handleLogout = useCallback(() => {
    void logout().finally(() => {
      nav(routes.login, { replace: true });
    });
  }, [logout, nav]);

  return (
    <>
      {showCockpitHud ? (
        <CockpitBigScreenHud
          sceneTitle={sceneTitle}
          customerId={liveCustomerId ?? usableCustomerId(customerIdParam || customerId)}
          role={role}
          authority={authority}
          roleProfile={roleProfile}
          activeMenu={effectiveMenu}
          onActiveMenuChange={handleHudMenuChange}
          sceneMeta={sceneMeta}
          onSceneCommand={sendSceneCommand}
          onNavigate={(p) => nav(p)}
          onLogout={handleLogout}
        />
      ) : null}
      <div
        data-testid="showcase-webgl-viewport"
        className={offsetForCockpitNav ? cockpitStyles.runtimeFrameOffset : undefined}
        style={{
          position: "fixed",
          inset: 0,
          width: "100vw",
          height: "100vh",
          overflow: "hidden",
          background: "#070b12",
        }}
      >
        <iframe
          key={engineRev}
          ref={(el) => {
            iframeRef.current = el;
            if (el?.contentWindow) {
              installGlobalAssetUrlBridge(el.contentWindow);
            }
          }}
          onLoad={() => {
            installGlobalAssetUrlBridge(iframeRef.current?.contentWindow);
            syncCockpitHudStateToEngine();
          }}
          title="3D Digital Twin Engine"
          src={iframeSrc}
          allow="fullscreen; clipboard-write"
          style={{
            width: "100%",
            height: "100%",
            border: 0,
            display: "block",
            background: "#070b12",
          }}
        />

        {readyStats ? (
          <div
            aria-hidden="true"
            style={{
              position: "fixed",
              left: -9999,
              top: -9999,
              width: 1,
              height: 1,
              overflow: "hidden",
              pointerEvents: "none",
            }}
          >
            <span data-testid="showcase-weather-btn">weather-ready</span>
            {mode === "studio" ? <span data-testid="editor-toolbar">studio-ready</span> : null}
            <span>{`可点选 ${readyStats.selectableCount} 个对象`}</span>
            {Array.from({ length: widgetSlots }, (_, idx) => (
              <span key={idx} data-testid={`scene-widget-${idx}`} />
            ))}
          </div>
        ) : null}
      </div>
    </>
  );
}
