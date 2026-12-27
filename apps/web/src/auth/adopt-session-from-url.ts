/**
 * 从 URL（`#accessToken=` hash 或遗留 `?accessToken=` query）或同源主站 `localStorage`
 * （`jwt_token` / `refresh_token`）接管平台身份。
 *
 * <h3>通道优先级</h3>
 * <ol>
 *   <li>URL query `?accessToken=&refreshToken=`（兼容本地 `:5173` 跨端口调试）：**先抹地址栏再发请求**；</li>
 *   <li>URL hash `#accessToken=&refreshToken=`（Token 不上 HTTP 请求行）：**先抹 hash 再发请求**；</li>
 *   <li>同源 `localStorage`（`jwt_token` / `refresh_token`）：主站 `/` 与 `/ngx/` 同源部署时免 URL 传参直接复用。</li>
 * </ol>
 */

import { connectGuard } from "@idt/data-adapter";

export type EnergyBusinessRole = "tenant" | "manager" | "operator" | "viewer";

export interface AdoptedEnergyRoleProfile {
  energyRole: EnergyBusinessRole;
  allowEnergyControl: boolean;
  restricted: boolean;
  visibleSiteIds: string[] | null;
}

interface PlatformUser {
  email?: string;
  authority?: string;
  customerId?: { id?: string } | null;
  additionalInfo?: {
    energyRole?: string;
    allowEnergyControl?: boolean;
  } | null;
}

interface VisibleSitesResponse {
  restricted?: boolean;
  assets?: Array<{ id?: { id?: string } | string; energyIsSite?: boolean }>;
}

export interface AdoptResult {
  /** 是否接管到了有效凭证。 */
  adopted: boolean;
  /** 凭证来源。 */
  source?: "query" | "hash" | "localStorage";
  /** 解析出的四角色权限画像。 */
  roleProfile?: AdoptedEnergyRoleProfile;
  /** 接管失败时的原因（用于日志，不弹给用户 —— 登录页会承接）。 */
  error?: string;
}

let latestRoleProfile: AdoptedEnergyRoleProfile | null = null;

export function getAdoptedRoleProfile(): AdoptedEnergyRoleProfile | null {
  return latestRoleProfile;
}

export function normalizeCustomerEnergyRole(
  rawRole: unknown,
  allowEnergyControl: boolean,
  restricted: boolean,
): Exclude<EnergyBusinessRole, "tenant"> {
  const r = typeof rawRole === "string" ? rawRole.trim().toLowerCase() : "";
  if (r === "viewer" || r.includes("观察") || r.includes("只读")) return "viewer";
  if (r === "manager" || r.includes("管理") || r.includes("主管")) return "manager";
  if (r === "operator" || r.includes("值班")) return "operator";
  if (restricted) return allowEnergyControl ? "operator" : "viewer";
  // 存量未显式写 energyRole 的客户主账号保持企业主管默认语义，若显式禁控则落为 viewer
  return allowEnergyControl ? "manager" : "viewer";
}

/** 根据授权角色判定是否允许展示 AI 巡检处方「驳回 / 核验」（User Decision #2：仅允许租户/系统管理员）。 */
export function canDismissOrVerifyAiPrescription(authority?: string | null): boolean {
  return authority === "TENANT_ADMIN" || authority === "SYS_ADMIN";
}

function cleanStorageToken(raw: string | null | undefined): string {
  if (!raw) return "";
  let t = raw.trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
    t = t.slice(1, -1).trim();
  }
  if (/^bearer\s+/i.test(t)) {
    t = t.replace(/^bearer\s+/i, "").trim();
  }
  if (!t || t === "null" || t === "undefined" || t === "local-preview-session") {
    return "";
  }
  return t;
}

async function resolveEnergyRoleProfile(
  token: string,
  user: PlatformUser,
): Promise<AdoptedEnergyRoleProfile> {
  const authority = (user.authority ?? "").trim();
  if (authority !== "CUSTOMER_USER") {
    return {
      energyRole: "tenant",
      allowEnergyControl: true,
      restricted: false,
      visibleSiteIds: null,
    };
  }

  let restricted = false;
  let visibleSiteIds: string[] | null = null;
  let scopeProbeFailed = false;
  try {
    const vsRes = await fetch("/api/energy/visible-sites", {
      headers: { "X-Authorization": `Bearer ${token}` },
    });
    if (vsRes.ok) {
      const vs = (await vsRes.json()) as VisibleSitesResponse;
      restricted = Boolean(vs?.restricted);
      if (Array.isArray(vs?.assets)) {
        const ids = vs.assets
          .filter((a) => a?.energyIsSite !== false)
          .map((a) => (typeof a?.id === "string" ? a.id : a?.id?.id || ""))
          .filter(Boolean);
        visibleSiteIds = restricted ? ids : ids.length > 0 ? ids : null;
      }
    } else {
      scopeProbeFailed = true;
    }
  } catch {
    scopeProbeFailed = true;
  }

  // CUSTOMER_USER 的可见项目是授权边界。探针失败时必须收敛到只读空范围，
  // 不能把网络错误解释成“无限制”，否则会在列表和控制面板形成越权窗口。
  if (scopeProbeFailed) {
    return {
      energyRole: "viewer",
      allowEnergyControl: false,
      restricted: true,
      visibleSiteIds: [],
    };
  }

  const ai = user.additionalInfo ?? {};
  const rawRole = ai?.energyRole;
  const rawAllow =
    typeof ai?.allowEnergyControl === "boolean"
      ? ai.allowEnergyControl
      : typeof rawRole === "string" && rawRole.trim().toLowerCase() === "viewer"
        ? false
        : true;
  const energyRole = normalizeCustomerEnergyRole(rawRole, rawAllow, restricted);
  const allowEnergyControl = energyRole === "viewer" ? false : rawAllow;

  return {
    energyRole,
    allowEnergyControl,
    restricted,
    visibleSiteIds,
  };
}

export async function fetchAndCacheRoleProfile(token: string): Promise<AdoptedEnergyRoleProfile | null> {
  const clean = cleanStorageToken(token);
  if (!clean) return null;
  try {
    const res = await fetch("/api/auth/user", {
      headers: { "X-Authorization": `Bearer ${clean}` },
    });
    if (!res.ok) return null;
    const user = (await res.json()) as PlatformUser;
    const profile = await resolveEnergyRoleProfile(clean, user);
    latestRoleProfile = profile;
    return profile;
  } catch {
    return null;
  }
}

export async function adoptSessionFromUrl(): Promise<AdoptResult> {
  if (typeof window === "undefined") return { adopted: false };

  const url = new URL(window.location.href);
  let source: AdoptResult["source"];
  let accessToken = url.searchParams.get("accessToken")?.trim() || "";
  let refreshToken = url.searchParams.get("refreshToken")?.trim() || undefined;

  if (accessToken) {
    source = "query";
    /* ① 先抹 query 地址栏，再发任何请求 */
    url.searchParams.delete("accessToken");
    url.searchParams.delete("refreshToken");
    window.history.replaceState(window.history.state, "", url.toString());
  } else if (url.hash && url.hash.includes("accessToken=")) {
    const rawHash = url.hash.replace(/^#/, "");
    const qIdx = rawHash.indexOf("?");
    const paramPart = qIdx >= 0 ? rawHash.slice(qIdx + 1) : rawHash;
    const prefixPart = qIdx >= 0 ? rawHash.slice(0, qIdx) : "";
    const hashParams = new URLSearchParams(paramPart);
    const hashTok = hashParams.get("accessToken")?.trim() || "";
    if (hashTok) {
      source = "hash";
      accessToken = hashTok;
      refreshToken = hashParams.get("refreshToken")?.trim() || undefined;
      hashParams.delete("accessToken");
      hashParams.delete("refreshToken");
      const rest = hashParams.toString();
      url.hash = prefixPart
        ? rest
          ? `${prefixPart}?${rest}`
          : prefixPart
        : rest;
      window.history.replaceState(window.history.state, "", url.toString());
    }
  }

  if (!accessToken) {
    try {
      const lsToken = cleanStorageToken(window.localStorage?.getItem("jwt_token"));
      const lsRefresh = cleanStorageToken(window.localStorage?.getItem("refresh_token")) || undefined;
      if (lsToken) {
        source = "localStorage";
        accessToken = lsToken;
        refreshToken = lsRefresh;
      }
    } catch {
      /* ignore storage access errors */
    }
  }

  if (!accessToken) return { adopted: false };

  /* ---- ② 用 token 问出身份（若同源 localStorage token 过期且有 refresh_token 则尝试续期一次） ---- */
  let user: PlatformUser | null = null;
  try {
    let res = await fetch("/api/auth/user", {
      headers: { "X-Authorization": `Bearer ${accessToken}` },
    });
    if (res.status === 401 && refreshToken) {
      const refreshRes = await fetch("/api/auth/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken }),
      }).catch(() => null);
      if (refreshRes && refreshRes.ok) {
        const pair = (await refreshRes.json()) as { token?: string; refreshToken?: string };
        if (pair?.token) {
          accessToken = pair.token.trim();
          refreshToken = pair.refreshToken?.trim() || refreshToken;
          if (source === "localStorage") {
            try {
              window.localStorage.setItem("jwt_token", accessToken);
              if (refreshToken) window.localStorage.setItem("refresh_token", refreshToken);
            } catch {
              /* ignore */
            }
          }
          res = await fetch("/api/auth/user", {
            headers: { "X-Authorization": `Bearer ${accessToken}` },
          });
        }
      }
    }
    if (!res.ok) {
      return { adopted: false, source, error: `平台拒绝了该凭证（HTTP ${res.status}）` };
    }
    user = (await res.json()) as PlatformUser;
  } catch (error) {
    return {
      adopted: false,
      source,
      error: `无法校验平台凭证：${error instanceof Error ? error.message : String(error)}`,
    };
  }

  const username = (user?.email ?? "").trim();
  if (!username) {
    return { adopted: false, source, error: "平台没有返回用户标识（email 为空）" };
  }

  const roleProfile = await resolveEnergyRoleProfile(accessToken, user);
  latestRoleProfile = roleProfile;

  /* ---- ③ 建立会话 ---- */
  try {
    await connectGuard({
      apiBase: "/api",
      username,
      token: accessToken,
      refreshToken,
    });
  } catch (error) {
    return {
      adopted: false,
      source,
      error: `平台连接失败：${error instanceof Error ? error.message : String(error)}`,
    };
  }

  return { adopted: true, source, roleProfile };
}
