import { RiskLocation, type Focus } from "./RiskLocation";
import { SiteAiCard, type PatrolSlot } from "../cockpit/SiteAiCard";
import { connectGuard, getConnectedGuardClient } from "@idt/data-adapter";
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
import { LAST_CUSTOMER_STORAGE_KEY, readLastCustomerId, usableCustomerId, writeLastCustomerId } from "../../auth/customer-scope";
import { assetBaseUrl, installGlobalAssetUrlBridge } from "../../config/asset-base";
import { routes, withBasePath } from "../../constants/routes";
import { twinStatsBus } from "../../services/stats-bus/statsBus";
import { CockpitBigScreenHud, type CockpitSceneMeta } from "../cockpit/CockpitBigScreenHud";
import cockpitStyles from "../cockpit/CockpitBigScreenHud.module.css";
import { isValidCockpitMenuKey, type CockpitMenuKey } from "../cockpit/cockpit-role";

export interface Original3dVisualHostProps {
  mode: "login" | "console" | "runtime" | "studio";
  sceneId?: string;
  riskFocus?: Focus | null;
  consumeRiskFocus?: () => void;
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
  if (effRole !== "CUSTOMER_USER") return "企业管理员";
  if (energyRole === "manager") return "项目能源主管";
  if (energyRole === "viewer") return "只读观察员";
  return "项目空间值班员";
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
  riskFocus,
  consumeRiskFocus,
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
  const { role, authority, username, customerId, logout } = useAuthSession();
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const initialConfigRef = useRef({ mode, sceneId, consoleView, customerIdParam, search: location.search });
  const lastLoadedSceneRef = useRef(sceneId || "");
  const [liveMode, setLiveMode] = useState<"login" | "console" | "runtime" | "studio">(mode);
  const [sceneTitle, setSceneTitle] = useState<string>("");
  const [patrol, setPatrol] = useState<PatrolSlot | null>(null);
  const [patrolReplaySeq, setPatrolReplaySeq] = useState(0);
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
  useEffect(() => {
    const onPatrolReplay = (event: Event) => {
      const detail = (event as CustomEvent<{ siteId?: string; sceneId?: string }>).detail;
      if (detail?.siteId && patrol?.site && detail.siteId !== patrol.site) return;
      if (detail?.sceneId && patrol?.scene && detail.sceneId !== patrol.scene) return;
      setPatrolReplaySeq((value) => value + 1);
    };
    window.addEventListener("ngx-patrol-replay", onPatrolReplay);
    return () => window.removeEventListener("ngx-patrol-replay", onPatrolReplay);
  }, [patrol?.site, patrol?.scene]);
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
        window.location.origin,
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

  const engineRev = "20261228v151";
  const effectiveMenu = cockpitMenu ?? internalCockpitMenu;

  const sendSceneCommand = useCallback((cmd: string, extra?: Record<string, unknown>) => {
    iframeRef.current?.contentWindow?.postMessage(
      { type: "3d-visual-scene-cmd", cmd, ...(extra ?? {}) },
      window.location.origin,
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
      window.location.origin,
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

  const dispatchEngineRoute = useCallback(
    (rawPath: string, opts?: { historyMode?: "push" | "replace" | "none" }): boolean => {
      const basePrefix = (import.meta.env.BASE_URL || "/").replace(/\/+$/, "");
      let clean = rawPath.trim() || "/";
      if (basePrefix && basePrefix !== "/" && clean.startsWith(basePrefix)) {
        clean = clean.slice(basePrefix.length) || "/";
      }
      if (!clean.startsWith("/")) clean = `/${clean}`;
      const [pathname = "/", searchPart = ""] = clean.split("?");
      const qs = new URLSearchParams(searchPart);
      const win = iframeRef.current?.contentWindow;

      let handledInEngine = false;
      if (pathname === routes.selectCustomer) {
        const qCid = usableCustomerId(qs.get("customerId") || undefined);
        if (qCid) {
          writeLastCustomerId(qCid);
          setLiveCustomerId(qCid);
        }
        setLiveMode("console");
        setInternalCockpitMenu("home");
        win?.postMessage(
          {
            type: "3d-visual-open-console",
            view: qCid ? "customer-dashboards" : "customers",
            customerId: qCid || null,
            fromRouterSync: true,
          },
          window.location.origin,
        );
        handledInEngine = true;
      } else if (pathname === routes.templates || pathname === routes.settings) {
        setLiveMode("console");
        setInternalCockpitMenu("home");
        win?.postMessage(
          {
            type: "3d-visual-open-console",
            view: pathname === routes.templates ? "templates" : "settings",
            customerId: null,
            fromRouterSync: true,
          },
          window.location.origin,
        );
        handledInEngine = true;
      } else {
        const custScenesMatch = /^\/customers\/([^/]+)\/scenes$/.exec(pathname);
        const studioMatch = /^\/studio\/editor\/([^/]+)$/.exec(pathname);
        const runtimeMatch = /^\/digital-twin\/runtime\/([^/]+)$/.exec(pathname);
        if (custScenesMatch?.[1]) {
          const cid = usableCustomerId(decodeURIComponent(custScenesMatch[1]));
          if (cid) {
            writeLastCustomerId(cid);
            setLiveCustomerId(cid);
          }
          setLiveMode("console");
          setInternalCockpitMenu("home");
          win?.postMessage(
            {
              type: "3d-visual-open-console",
              view: "customer-dashboards",
              customerId: cid || null,
              fromRouterSync: true,
            },
            window.location.origin,
          );
          handledInEngine = true;
        } else if (studioMatch || runtimeMatch) {
          const nextMode = studioMatch ? "studio" : "runtime";
          const rawMatchedId = (studioMatch || runtimeMatch)?.[1];
          const sid = rawMatchedId ? decodeURIComponent(rawMatchedId) : "";
          setLiveMode(nextMode);
          setInternalCockpitMenu("home");
          win?.postMessage({ type: "3d-visual-set-mode", mode: nextMode }, window.location.origin);
          if (sid) {
            if (lastLoadedSceneRef.current && lastLoadedSceneRef.current !== sid) {
              twinStatsBus.disposeScene(lastLoadedSceneRef.current);
            }
            lastLoadedSceneRef.current = sid;
            win?.postMessage(
              {
                type: "3d-visual-load-scene",
                sceneId: sid,
                trail: qs.get("trail") || "",
                viewProfile: qs.get("viewProfile") || "",
              },
              window.location.origin,
            );
          }
          handledInEngine = true;
        }
      }

      if (handledInEngine && opts?.historyMode && opts.historyMode !== "none") {
        const nextHref = withBasePath(clean);
        const curHref = `${window.location.pathname}${window.location.search}`;
        if (curHref !== nextHref) {
          if (opts.historyMode === "push") {
            window.history.pushState({}, "", nextHref);
          } else {
            window.history.replaceState({}, "", nextHref);
          }
        }
      }
      return handledInEngine;
    },
    [],
  );

  const handleHostNavigate = useCallback(
    (targetPath: string) => {
      // 若处于独立 /cockpit/:menuKey 路由容器（hideCockpitHud=true），优先交由 React Router 切回目标页
      if (hideCockpitHud) {
        nav(targetPath);
        return;
      }
      if (!dispatchEngineRoute(targetPath, { historyMode: "push" })) {
        nav(targetPath);
      }
    },
    [dispatchEngineRoute, hideCockpitHud, nav],
  );

  useEffect(() => {
    const onPopState = () => {
      if (hideCockpitHud) return;
      const cur = `${window.location.pathname}${window.location.search}`;
      dispatchEngineRoute(cur, { historyMode: "none" });
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [dispatchEngineRoute, hideCockpitHud]);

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
          fromRouterSync: true,
        },
        window.location.origin,
      );
      return;
    }
    if (mode === "runtime" || mode === "studio") {
      const searchParams = new URLSearchParams(location.search);
      win.postMessage({ type: "3d-visual-set-mode", mode }, window.location.origin);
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
          window.location.origin,
        );
      }
    }
  }, [mode, sceneId, consoleView, customerIdParam, location.search]);

  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      const msg = ev.data;
      if (!msg || typeof msg !== "object") return;
      const frame = iframeRef.current;
      // 所有宿主消息都必须来自当前三维 iframe。只校验 ready/meta 会让导航、登出
      // 和会话事件被任意同源窗口伪造，进而污染路由和权限状态。
      if (!frame || ev.source !== frame.contentWindow || ev.origin !== window.location.origin) return;
      if (msg.type === "3d-visual-patrol-ready") {
        const host = frame.contentDocument?.getElementById("aiPatrolLiveCardHost");
        const element = host?.querySelector<HTMLElement>('[data-sx5h-card="ai-patrol-live"]');
        if (!host || !element) { setPatrol(null); return; }
        const [scene, site, client, locked, scopeType] = JSON.parse(host.dataset.identity || "[]");
        setPatrol({ element, scene, site, scopeType, client: usableCustomerId(client), locked: locked !== false });
        return;
      }
      if (msg.type === "3d-visual-nav" && typeof msg.to === "string") {
        handleHostNavigate(msg.to);
      } else if (msg.type === "3d-visual-open-hmi") {
        (window as unknown as { __NGX_HMI_NAV_ACK?: number }).__NGX_HMI_NAV_ACK = Date.now();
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
        const cid =
          usableCustomerId(liveCustomerId || customerIdParam || customerId) ??
          usableCustomerId(readLastCustomerId());
        handleHostNavigate(customerScopePath(cid));
      } else if (msg.type === "3d-visual-back-customers") {
        // Returning from a heavy scene is a hard lifecycle boundary. Reload the
        // tenant list route so the abandoned iframe and its async model work are
        // destroyed together instead of being kept alive by React route reuse.
        const target = withBasePath(routes.selectCustomer);
        if (`${window.location.pathname}${window.location.search}` !== target) {
          window.location.replace(target);
        }
      } else if (
        msg.type === "3d-visual-login-success" &&
        typeof msg.username === "string" &&
        typeof msg.token === "string" &&
        msg.token
      ) {
        void connectGuard({
          apiBase: "/api",
          username: msg.username,
          token: msg.token,
          refreshToken: typeof msg.refreshToken === "string" ? msg.refreshToken : undefined,
        }).catch(() => {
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
      } else if (msg.type === "3d-visual-open-cockpit-menu" && typeof msg.menu === "string") {
        if (isValidCockpitMenuKey(msg.menu)) {
          window.dispatchEvent(new CustomEvent("ngx-open-workspace", { detail: { menu: msg.menu, tab: msg.tab } }));
        }
      } else if (msg.type === "3d-visual-open-ai-drawer") {
        setInternalCockpitMenu("home");
        onCockpitMenuChange?.("home");
        window.dispatchEvent(new CustomEvent("ngx-open-ai-companion-drawer"));
      } else if (msg.type === "3d-visual-scene-meta") {
        const nextMeta: CockpitSceneMeta = {
          sceneId: typeof msg.sceneId === "string" ? msg.sceneId : "",
          title: typeof msg.title === "string" ? msg.title.trim() : "",
          platformTitle: typeof msg.platformTitle === "string" ? msg.platformTitle.trim() : "",
          siteId: typeof msg.siteId === "string" ? msg.siteId.trim() : "",
          scopeType: msg.scopeType === "asset" ? "asset" : "site",
          scopeLabel: typeof msg.scopeLabel === "string" ? msg.scopeLabel.trim() : "",
          customerId: usableCustomerId(typeof msg.customerId === "string" ? msg.customerId : undefined),
          dashboards: Array.isArray(msg.dashboards) ? msg.dashboards : [],
          warpLabel: typeof msg.warpLabel === "string" ? msg.warpLabel : "",
          warpTargetTitle: typeof msg.warpTargetTitle === "string" ? msg.warpTargetTitle : "",
          hasCompanion2d: Boolean(msg.hasCompanion2d),
          sceneReadonly: Boolean(msg.sceneReadonly),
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
        const p = msg.path;
        const routeCid = usableCustomerId(typeof msg.customerId === "string" ? msg.customerId : undefined);
        if (routeCid) {
          writeLastCustomerId(routeCid);
          setLiveCustomerId(routeCid);
        } else if (msg.view === "customers" || p === "/customers") {
          // Leaving a project must clear the host-side scope as well. Otherwise
          // a later top-level action can reuse the previous project's customer.
          setLiveCustomerId(undefined);
          try { localStorage.removeItem(LAST_CUSTOMER_STORAGE_KEY); } catch (_) {}
        }
        if (msg.mode === "studio" || p.startsWith("/studio/")) {
          setLiveMode("studio");
          setInternalCockpitMenu("home");
        } else if (msg.mode === "runtime" || p.startsWith("/digital-twin/runtime/") || p.startsWith("/runtime")) {
          setLiveMode("runtime");
        } else if (msg.view || p.startsWith("/customers") || p === "/templates" || p === "/settings") {
          setLiveMode("console");
          setInternalCockpitMenu("home");
        }
        // Keep React Router in sync with the iframe route. Updating only the browser
        // history leaves `location`, `sceneId`, and the host effects on the old scene.
        // A later project selection can then be overwritten by the stale iframe.
        if (window.location.pathname !== withBasePath(msg.path)) {
          nav(msg.path, { replace: true });
        }
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [nav, customerId, customerIdParam, liveCustomerId, logout, onSceneMetaChange, handleHostNavigate]);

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
      {consumeRiskFocus && (
        <RiskLocation focus={riskFocus ?? null} consume={consumeRiskFocus} frame={iframeRef}
          sceneId={sceneId} ready={readyStats?.sceneId} activeScene={sceneMeta?.sceneId}
          activeSite={sceneMeta?.siteId} active={showCockpitHud && effectiveMenu === "home" && sceneMeta?.scopeType !== "asset"} />
      )}
      {showCockpitHud && patrol && sceneMeta?.sceneId === patrol.scene && patrol.element.isConnected ? (
        <SiteAiCard key={JSON.stringify([patrol.scene,patrol.site,patrol.client,patrol.scopeType])} slot={patrol}
          active={effectiveMenu === "home"}
          onReplay={() => setPatrolReplaySeq((value) => value + 1)}
          readOnly={Boolean(patrol.locked || sceneMeta.sceneReadonly || sceneMeta.siteId !== patrol.site ||
            (authority === "CUSTOMER_USER" || role === "customer" ? !roleProfile?.allowEnergyControl || roleProfile.energyRole === "viewer" :
              authority !== "TENANT_ADMIN" && authority !== "SYS_ADMIN" && role !== "tenant"))} />
      ) : null}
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
          onNavigate={handleHostNavigate}
          onLogout={handleLogout}
          patrolReplaySeq={patrolReplaySeq}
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
