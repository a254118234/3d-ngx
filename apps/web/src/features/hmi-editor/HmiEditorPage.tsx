/**
 * `/studio/hmi/:hmiId` —— 2D 工艺组态编辑器。
 *
 * <h3>这层壳为什么存在</h3>
 * 两件事，都很必要：
 *
 * **① 把 `hmi.css` 的加载限定在这条路由内。**
 * `hmi.css` 里有 Tailwind 的 preflight。它被放进 `@layer hmi-base`（见该文件顶部
 * 的分层说明），按 CSS 规范不会压过 antd 的未分层 reset；但那只是「优先级上安全」，
 * 不等于「注入时机上无害」—— 一份只被 2D 编辑器用到的样式，没有理由出现在
 * 3D 大屏的首屏里。本组件由 `app-routes.tsx` 通过 `lazy()` 引用，因此
 * 3D 页面不加载 2D 的 JS 与 CSS。
 *
 * **② 把平台会话同步进 `useStudioBusStore`。**
 * 2D 编辑器的「平台」面板从 `useStudioBusStore.auth` 读身份（那是 3D 的单一
 * 真相源）。但该 store 的初始 token 是 `null`，只有 `setRole()` 会写入 ——
 * 而 3D 里调用 setRole 的是 `ClosedLoopStudioPage`，它不在本路由的树里。
 * 不同步的话，面板发出的请求**没有 `X-Authorization` 头**（实测确认过），
 * 平台会回 401。
 *
 * ⛔ 不要改成在 `main.tsx` 里全局 import "./hmi.css"。
 */

import { useEffect } from "react";
import { getConnectedGuardClient } from "@idt/data-adapter";

import { useAuthSession } from "@/auth/AuthSession";
import { useStudioBusStore } from "@/stores/useStudioBusStore";
import "./hmi.css";
import { StudioShell } from "./components/StudioShell";

export function HmiEditorPage() {
  const { role, customerId } = useAuthSession();
  const setRole = useStudioBusStore((s) => s.setRole);

  useEffect(() => {
    /*
     * 未登录时**什么都不做**。
     *
     * `SessionRole` 是 "tenant" | "customer" | "anonymous"，而 store 的
     * `UserRole` 只有 "TENANT_ADMIN" | "CUSTOMER_USER" 两种。若把 anonymous
     * 也映射成 TENANT_ADMIN，就是用「默认值」假装成了租户管理员 —— 虽然本路由
     * 外层有 RequireAuth、正常进不来，但把这种推导写错是没有理由的。
     */
    if (role === "anonymous") return;

    /*
     * token 从已连接的 guard client 取 —— 那是 `connectGuard()` 之后唯一持有
     * accessToken 的地方（`guard-session.ts` 的约定是**不写任何持久存储**，
     * 所以 storage 里读不到）。
     *
     * `AuthSnapshot` 本身没有 token 字段，硬往那个 public 类型上加字段会牵动
     * 所有消费方；这里按需取一次即可。
     */
    const token = getConnectedGuardClient()?.getState().token ?? null;
    setRole(role === "customer" ? "CUSTOMER_USER" : "TENANT_ADMIN", customerId ?? null, token);
  }, [role, customerId, setRole]);

  return <StudioShell />;
}

export default HmiEditorPage;
