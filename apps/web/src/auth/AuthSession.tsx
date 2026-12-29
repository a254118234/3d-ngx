import {
  connectGuard,
  disconnectGuard,
  getAuthSnapshot,
  loadSavedGuardSettings,
  type AuthSnapshot,
  type SessionRole,
} from "@idt/data-adapter";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAppStore } from "../stores/app.store";
import { homePath } from "./access";
import { routes, withBasePath } from "../constants/routes";
import { LOAD_TIMEOUT_MESSAGE, LOAD_TIMEOUT_MS } from "../constants/load-timeout";
import { ThemeToggle } from "../theme/ThemeToggle";
import entryStyles from "../pages/entry/EntryChrome.module.css";
import emptyStyles from "../pages/entry/EmptyDefaultScene.module.css";

interface AuthContextValue extends AuthSnapshot {
  ready: boolean;
  login: (username: string, password: string) => Promise<AuthSnapshot>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function readEngineSessionFallback(): {
  active: boolean;
  role: SessionRole;
  customerId?: string;
  username?: string;
  displayName?: string;
} {
  try {
    const raw = sessionStorage.getItem("3dngx_session");
    if (!raw) return { active: false, role: "anonymous" };
    const parsed = JSON.parse(raw) as {
      token?: string;
      role?: string;
      authority?: string;
      customer_id?: string;
      username?: string;
      display_name?: string;
    };
    if (!parsed?.token || parsed.token === "local-preview-session" || parsed.token === "local-seed-session") {
      return { active: false, role: "anonymous" };
    }
    const auth = parsed.authority || parsed.role;
    if (auth !== "CUSTOMER_USER" && auth !== "TENANT_ADMIN") {
      return { active: false, role: "anonymous" };
    }
    return {
      active: true,
      role: auth === "CUSTOMER_USER" ? "customer" : "tenant",
      customerId: parsed.customer_id || undefined,
      username: parsed.username || undefined,
      displayName: parsed.display_name || undefined,
    };
  } catch {
    return { active: false, role: "anonymous" };
  }
}

export function AuthSessionProvider({ children }: { children: ReactNode }) {
  const bootReady = useAppStore((s) => s.ready);
  const [snapshot, setSnapshot] = useState<AuthSnapshot>(() => getAuthSnapshot());
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const sync = () => {
      setSnapshot(getAuthSnapshot());
      setTick((n) => n + 1);
    };
    const onMessage = (ev: MessageEvent) => {
      const msg = ev.data;
      if (!msg || typeof msg !== "object") return;
      if (
        msg.type === "3d-visual-session-ready" ||
        msg.type === "3d-visual-login-success" ||
        msg.type === "3d-visual-logout"
      ) {
        sync();
      }
    };
    sync();
    window.addEventListener("idt-provider-changed", sync);
    window.addEventListener("storage", sync);
    window.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("idt-provider-changed", sync);
      window.removeEventListener("storage", sync);
      window.removeEventListener("message", onMessage);
    };
  }, [bootReady]);

  const value = useMemo<AuthContextValue>(() => {
    void tick;
    const engineSess = readEngineSessionFallback();
    const effectiveConnected = snapshot.connected || engineSess.active;
    const effectiveRole = snapshot.connected ? snapshot.role : engineSess.role;
    return {
      ...snapshot,
      connected: effectiveConnected,
      role: effectiveRole,
      customerId: snapshot.customerId ?? engineSess.customerId,
      username: snapshot.username ?? engineSess.username,
      ready: bootReady,
      async login(username: string, password: string) {
        const saved = loadSavedGuardSettings();
        await connectGuard({
          apiBase: saved?.apiBase || "/api",
          username,
          password,
        });
        const next = getAuthSnapshot();
        setSnapshot(next);
        setTick((n) => n + 1);
        return next;
      },
      async logout() {
        try {
          sessionStorage.removeItem("3dngx_session");
        } catch {
          // ignore
        }
        await disconnectGuard();
        const next = getAuthSnapshot();
        setSnapshot(next);
        setTick((n) => n + 1);
      },
    };
  }, [snapshot, bootReady, tick]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuthSession(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) {
    throw new Error("useAuthSession 必须在 AuthSessionProvider 内使用");
  }
  return value;
}

function BootPlaceholder() {
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setTimedOut(true), LOAD_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, []);
  if (!timedOut) {
    return (
      <div className="page" style={{ alignItems: "center", justifyContent: "center", color: "var(--ngx-color-muted)" }}>
        加载中
      </div>
    );
  }
  const customersHref = withBasePath(routes.selectCustomer);
  const loginHref = withBasePath(routes.login);
  return (
    <div className={entryStyles.stage} style={{ minHeight: "100vh" }}>
      <div className={entryStyles.top}>
        <a className={entryStyles.brand} href={customersHref} data-testid="app-logo">
          智慧能源管理平台 · 数据分析可视化大屏
        </a>
        <div className={entryStyles.crumb}>
          <a href={customersHref} className={entryStyles.link} style={{ marginRight: 0 }}>
            选择项目
          </a>
        </div>
        <div className={entryStyles.spacer} />
        <ThemeToggle />
        <a className={entryStyles.ghost} href={loginHref} style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }}>
          退出
        </a>
      </div>
      <div className={`${emptyStyles.empty} ${emptyStyles.fill}`}>
        <div className={emptyStyles.card} role="status">
          <h1>{LOAD_TIMEOUT_MESSAGE}</h1>
          <div className={emptyStyles.actions}>
            <button type="button" className={entryStyles.primary} onClick={() => window.location.reload()}>
              刷新
            </button>
            <a
              href={loginHref}
              className={entryStyles.ghost}
              style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }}
            >
              返回
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const { ready, connected, role } = useAuthSession();
  const location = useLocation();
  if (!ready) return <BootPlaceholder />;
  const engineSess = readEngineSessionFallback();
  const effectiveConnected = connected || engineSess.active;
  const effectiveRole = connected ? role : engineSess.role;
  if (!effectiveConnected || (effectiveRole !== "tenant" && effectiveRole !== "customer")) {
    return <Navigate to={routes.login} replace state={{ from: location.pathname }} />;
  }
  return children;
}

export function GuestOnly({ children }: { children: ReactNode }) {
  const { ready, connected, role, customerId } = useAuthSession();
  if (!ready) return <BootPlaceholder />;
  const engineSess = readEngineSessionFallback();
  const effConnected = connected || engineSess.active;
  const effRole = connected ? role : engineSess.role;
  const effCid = customerId ?? engineSess.customerId;
  if (effConnected) return <Navigate to={homePath(effRole, effCid)} replace />;
  return children;
}

export function RequireTenant({ children }: { children: ReactNode }) {
  const { connected, role } = useAuthSession();
  const engineSess = readEngineSessionFallback();
  const effectiveConnected = connected || engineSess.active;
  const effRole = connected ? role : engineSess.active ? engineSess.role : role;
  if (!effectiveConnected || (effRole !== "tenant" && effRole !== "customer")) {
    return <Navigate to={routes.login} replace />;
  }
  if (effRole === "customer") return <Navigate to={routes.runtime} replace />;
  return children;
}

export function HomeRedirect() {
  const { ready, connected, role, customerId } = useAuthSession();
  const location = useLocation();
  if (!ready) return <BootPlaceholder />;
  const engineSess = readEngineSessionFallback();
  const effRole = connected ? role : engineSess.active ? engineSess.role : role;
  const queryCid = new URLSearchParams(location.search).get("customerId")?.trim() || undefined;
  const effCid = queryCid || (customerId ?? engineSess.customerId);
  return <Navigate to={homePath(effRole, effCid)} replace />;
}

export type { SessionRole };
