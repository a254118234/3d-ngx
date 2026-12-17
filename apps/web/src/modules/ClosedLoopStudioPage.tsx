import { HomeRedirect } from "../auth/AuthSession";

/**
 * 旧版 `/closed-loop`（依赖 `3d-api` 的 `/api/ai-studio/*`）已随 `3d-api` 一并淘汰。
 * 保留组件导出仅作兼容兜底，实际路由已在 `RETIRED_APP_PATHS` 统一重定向至当前客户/默认场景。
 */
export function ClosedLoopStudioPage() {
  return <HomeRedirect />;
}
