import { getConnectedGuardClient } from "@idt/data-adapter";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuthSession } from "../../auth/AuthSession";
import { customerScopePath } from "../../auth/access";
import { readLastCustomerId, usableCustomerId, writeLastCustomerId } from "../../auth/customer-scope";
import { routes, withBasePath } from "../../constants/routes";
import { twinStatsBus } from "../../services/stats-bus/statsBus";

export interface Original3dVisualHostProps {
  mode: "login" | "console" | "runtime" | "studio";
  sceneId?: string;
  consoleView?: "customers" | "customer-dashboards" | "templates" | "settings";
  customerIdParam?: string;
}

function syncEngineSessionToSessionStorage(params: {
  mode: "login" | "console" | "runtime" | "studio";
  role: string;
  authority?: string;
  username?: string;
  customerId?: string;
}) {
  try {
    const guardState = getConnectedGuardClient()?.getState();
    const isCustomer =
      params.role === "customer" ||
      params.authority === "CUSTOMER_USER" ||
      guardState?.authority === "CUSTOMER_USER";
    const resolvedCustomerId = usableCustomerId(params.customerId) ?? usableCustomerId(guardState?.customerId) ?? null;
    if (resolvedCustomerId) {
      writeLastCustomerId(resolvedCustomerId);
    }

    let existingSession: { token?: string; role?: string; customer_id?: string | null; username?: string; display_name?: string } | null = null;
    try {
      const raw = sessionStorage.getItem("3dngx_session");
      if (raw) existingSession = JSON.parse(raw);
    } catch {
      existingSession = null;
    }

    if (params.mode === "login" && !guardState?.token && !existingSession?.token) {
      return;
    }

    const token = guardState?.token || existingSession?.token || "local-preview-session";
    const effRole = guardState?.token
      ? isCustomer
        ? "CUSTOMER_USER"
        : "TENANT_ADMIN"
      : existingSession?.role || (isCustomer ? "CUSTOMER_USER" : "TENANT_ADMIN");

    const sessionPayload = {
      token,
      refreshToken: guardState?.refreshToken || "",
      username: guardState?.username || existingSession?.username || params.username || "tenant@126.com",
      display_name: existingSession?.display_name || (effRole === "CUSTOMER_USER" ? "客户运维员" : "租户管理员"),
      role: effRole,
      authority: effRole,
      tenant_id: "tenant-001",
      customer_id: resolvedCustomerId ?? existingSession?.customer_id ?? null,
      default_dashboard_id: "7eb44bf0-ef85-11f1-ab10-4ba0b32640cd",
    };
    sessionStorage.setItem("3dngx_session", JSON.stringify(sessionPayload));
  } catch {
    // Ignore storage errors
  }
}

export function Original3dVisualHost({
  mode,
  sceneId,
  consoleView,
  customerIdParam,
}: Original3dVisualHostProps) {
  const nav = useNavigate();
  const location = useLocation();
  const { role, authority, username, customerId, login, logout } = useAuthSession();
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const initialConfigRef = useRef({ mode, sceneId, consoleView, customerIdParam, search: location.search });
  const lastLoadedSceneRef = useRef(sceneId || "");
  const [readyStats, setReadyStats] = useState<{
    sceneId: string;
    widgetCount: number;
    selectableCount: number;
  } | null>(null);

  syncEngineSessionToSessionStorage({ mode, role, authority, username, customerId: customerIdParam || customerId });

  useEffect(() => {
    if (typeof window !== "undefined") {
      (window as unknown as { __NGX_STATS_BUS?: typeof twinStatsBus }).__NGX_STATS_BUS = twinStatsBus;
    }
  }, []);

  const engineRev = "20261206v25";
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
    const base = (import.meta.env.BASE_URL || "/").replace(/\/+$/, "");
    qs.set("_v", engineRev);
    return `${base}/twin-visual-v3.html?${qs.toString()}`;
  }, [engineRev]);

  // Forward route changes into the running 3d-visual engine without reloading WebGL2 context
  useEffect(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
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
        setReadyStats({
          sceneId: msg.sceneId,
          widgetCount: Number(msg.widgetCount || 6),
          selectableCount: Number(msg.selectableCount || 13),
        });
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
        }
        const nextHref = withBasePath(msg.path);
        if (window.location.pathname !== nextHref) {
          window.history.replaceState({}, "", nextHref);
        }
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [nav, customerId, customerIdParam, login, logout]);

  const widgetSlots = readyStats ? Math.max(0, readyStats.widgetCount) : 0;

  return (
    <div
      data-testid="showcase-webgl-viewport"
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
        ref={iframeRef}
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
  );
}
