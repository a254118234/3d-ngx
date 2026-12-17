import {
  getActiveOrConnectingGuardClient,
  getConnectedGuardClient,
  getPendingGuardRestore,
} from "@idt/data-adapter";
import type { AuthHeadersConfig } from "@/core/vfsClient";
import { useStudioBusStore } from "@/stores/useStudioBusStore";

const GUARD_REFRESH_KEY = "idt-3d-ngx-guard-refresh";
const ENGINE_SESSION_KEY = "3dngx_session";

function decodeJwtExp(token?: string | null): number | null {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = b64.padEnd(b64.length + ((4 - (b64.length % 4)) % 4), "=");
    const payload = JSON.parse(atob(padded)) as { exp?: unknown };
    return typeof payload?.exp === "number" && Number.isFinite(payload.exp) ? payload.exp : null;
  } catch {
    return null;
  }
}

export function isJwtExpiringSoon(token?: string | null, skewSec = 45): boolean {
  const exp = decodeJwtExp(token);
  if (exp === null) return false;
  return exp * 1000 <= Date.now() + skewSec * 1000;
}

export function readActivePlatformToken(fallback?: string | null): string | null {
  const guardTok = getActiveOrConnectingGuardClient()?.getState().token;
  if (guardTok) return guardTok;
  if (typeof window !== "undefined") {
    try {
      const raw = sessionStorage.getItem(ENGINE_SESSION_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { token?: string };
        if (
          typeof parsed?.token === "string" &&
          parsed.token &&
          parsed.token !== "local-seed-session" &&
          parsed.token !== "local-preview-session"
        ) {
          return parsed.token;
        }
      }
    } catch {
      /* ignore */
    }
  }
  return fallback ?? null;
}

function readStoredRefreshToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const direct = sessionStorage.getItem(GUARD_REFRESH_KEY)?.trim();
    if (direct) return direct;
    const raw = sessionStorage.getItem(ENGINE_SESSION_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { refreshToken?: string };
      if (typeof parsed?.refreshToken === "string" && parsed.refreshToken.trim()) {
        return parsed.refreshToken.trim();
      }
    }
  } catch {
    /* ignore */
  }
  return null;
}

function persistRefreshedTokens(token: string, refreshToken?: string): void {
  const store = useStudioBusStore.getState();
  store.setRole(store.auth.role, store.auth.customerId, token);
  if (typeof window === "undefined") return;
  try {
    if (refreshToken) sessionStorage.setItem(GUARD_REFRESH_KEY, refreshToken);
    const raw = sessionStorage.getItem(ENGINE_SESSION_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      parsed.token = token;
      if (refreshToken) parsed.refreshToken = refreshToken;
      sessionStorage.setItem(ENGINE_SESSION_KEY, JSON.stringify(parsed));
    }
    window.dispatchEvent(new CustomEvent("3dngx-token-refreshed", { detail: { token, refreshToken } }));
    window.dispatchEvent(new Event("idt-provider-changed"));
  } catch {
    /* ignore */
  }
}

let inflightRefresh: Promise<string | null> | null = null;

export async function refreshPlatformAccessToken(): Promise<string | null> {
  if (inflightRefresh) return inflightRefresh;
  inflightRefresh = (async () => {
    const immediateTok = getActiveOrConnectingGuardClient()?.getState().token;
    if (immediateTok && !isJwtExpiringSoon(immediateTok, 0)) {
      persistRefreshedTokens(
        immediateTok,
        getActiveOrConnectingGuardClient()?.getState().refreshToken,
      );
      return immediateTok;
    }

    const pendingRestore = getPendingGuardRestore();
    if (pendingRestore) {
      await pendingRestore.catch(() => null);
      const restoredClient = getActiveOrConnectingGuardClient() ?? getConnectedGuardClient();
      const restoredState = restoredClient?.getState();
      if (restoredState?.token && !isJwtExpiringSoon(restoredState.token, 0)) {
        persistRefreshedTokens(restoredState.token, restoredState.refreshToken);
        return restoredState.token;
      }
    }

    const client = getConnectedGuardClient();
    if (client?.getState().refreshToken) {
      try {
        await client.refreshSession();
        const st = client.getState();
        if (st.token) {
          persistRefreshedTokens(st.token, st.refreshToken);
          return st.token;
        }
      } catch {
        return null;
      }
    }

    const refreshToken = readStoredRefreshToken();
    if (!refreshToken) return null;
    try {
      const res = await fetch("/api/auth/token", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ refreshToken }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { token?: string; refreshToken?: string };
      if (!data?.token) return null;
      persistRefreshedTokens(data.token, data.refreshToken || refreshToken);
      return data.token;
    } catch {
      return null;
    }
  })();

  try {
    return await inflightRefresh;
  } finally {
    inflightRefresh = null;
  }
}

export async function platformAuthedFetch(
  url: string,
  init: RequestInit,
  auth: AuthHeadersConfig,
  buildHeaders: (effectiveAuth: AuthHeadersConfig) => Record<string, string>,
): Promise<Response> {
  const storeToken = useStudioBusStore.getState().auth.token;
  let activeToken: string | null =
    auth.token && !isJwtExpiringSoon(auth.token, 0)
      ? auth.token
      : (readActivePlatformToken(storeToken ?? auth.token) ?? auth.token ?? null);

  if (isJwtExpiringSoon(activeToken)) {
    const refreshed = await refreshPlatformAccessToken();
    if (refreshed) activeToken = refreshed;
  }

  const doFetch = (tok: string | null) =>
    fetch(url, {
      ...init,
      headers: {
        ...buildHeaders({ ...auth, token: tok }),
        ...((init.headers as Record<string, string> | undefined) ?? {}),
      },
    });

  let res = await doFetch(activeToken);
  if (res.status === 401) {
    const refreshed = await refreshPlatformAccessToken();
    if (refreshed && refreshed !== activeToken) {
      res = await doFetch(refreshed);
    }
  }
  return res;
}
