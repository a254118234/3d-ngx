/**
 * 从 URL 接管平台身份 —— guard-server 菜单跳转的唯一入口。
 *
 * <h3>为什么需要</h3>
 * guard-server 的菜单项勾了 `setAccessToken` 后，`menu-link.component.ts#externalHref`
 * 会在打开时把**当前登录者**的 JWT 拼进地址：
 *
 *   https://host/studio/hmi?accessToken=<jwt>&refreshToken=<rt>
 *
 * 平台侧写不进另一个标签页的 storage（跨标签页 + 同源限制），URL 是唯一通道。
 *
 * <h3>为什么读完立刻抹地址栏</h3>
 * URL 会进浏览历史、Referer、以及用户随手复制的分享链接。**先抹再连**：
 * 即使后续连接失败，凭证也已经不在地址栏里了。
 *
 * <h3>为什么不把 accessToken 写进 storage</h3>
 * `guard-session.ts` 头部的约定是硬性的：「密码和访问令牌不得写入任何持久存储」。
 * 所以 accessToken 只经 `connectGuard` 进内存；refreshToken 按既有约定写
 * sessionStorage（关标签页即失效）。
 */

import { connectGuard } from "@idt/data-adapter";

/** 平台 `/api/auth/user` 的返回里我们只需要这几个字段。 */
interface PlatformUser {
  email?: string;
  authority?: string;
  customerId?: { id?: string } | null;
}

export interface AdoptResult {
  /** 是否真的从 URL 接管到了凭证。 */
  adopted: boolean;
  /** 接管失败时的原因（用于日志，不弹给用户 —— 登录页会承接）。 */
  error?: string;
}

/**
 * 读取 URL 里的 accessToken / refreshToken，抹掉地址栏，建立平台会话。
 *
 * 幂等：URL 里没有 accessToken 时立即返回 `{adopted:false}`，不碰任何状态，
 * 让调用方继续走 `restoreGuardConnection()` 的常规恢复路径。
 */
export async function adoptSessionFromUrl(): Promise<AdoptResult> {
  if (typeof window === "undefined") return { adopted: false };

  const url = new URL(window.location.href);
  const accessToken = url.searchParams.get("accessToken")?.trim();
  if (!accessToken) return { adopted: false };

  const refreshToken = url.searchParams.get("refreshToken")?.trim();

  /* ---- ① 先抹地址栏，再发任何请求 ---- */
  url.searchParams.delete("accessToken");
  url.searchParams.delete("refreshToken");
  window.history.replaceState(window.history.state, "", url.toString());

  /* ---- ② 用 token 问出身份（connectGuard 要求 username） ---- */
  let username = "";
  try {
    const res = await fetch("/api/auth/user", {
      headers: { "X-Authorization": `Bearer ${accessToken}` },
    });
    if (!res.ok) {
      return { adopted: false, error: `平台拒绝了该凭证（HTTP ${res.status}）` };
    }
    const user = (await res.json()) as PlatformUser;
    username = (user.email ?? "").trim();
  } catch (error) {
    return {
      adopted: false,
      error: `无法校验平台凭证：${error instanceof Error ? error.message : String(error)}`,
    };
  }
  if (!username) {
    return { adopted: false, error: "平台没有返回用户标识（email 为空）" };
  }

  /* ---- ③ 建立会话。accessToken 只进内存，refreshToken 落 sessionStorage ---- */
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
      error: `平台连接失败：${error instanceof Error ? error.message : String(error)}`,
    };
  }

  return { adopted: true };
}
