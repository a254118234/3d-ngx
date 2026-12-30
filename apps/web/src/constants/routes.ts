export const routes = {
  root: "/",
  /** 仅保留旧链接兼容值，app-routes 不再渲染独立登录页。 */
  login: "/login",
  closedLoop: "/closed-loop",
  dashboard: "/dashboard",
  selectCustomer: "/customers",
  /** 模板库（仅租户）：保存模型 + 风格套装，供新建场景时实例化 */
  templates: "/templates",
  customerScenes: (customerId: string) => `/customers/${customerId}/scenes`,
  runtime: "/runtime",
  cockpit: "/cockpit",
  cockpitMenu: (menuKey: string) => `/cockpit/${menuKey}`,
  studioScenes: "/studio/scenes",
  studioEditor: (id: string) => `/studio/editor/${id}`,
  studioHmi: "/studio/hmi",
  studioHmiProject: (id: string) => `/studio/hmi/${id}`,
  studioAssets: "/studio/assets",
  twinScenes: "/digital-twin/scenes",
  twinRuntime: (id: string) => `/digital-twin/runtime/${id}`,
  twinHmiRuntime: (id: string) => `/digital-twin/hmi/${id}`,
  devices: "/devices/list",
  deviceDetail: (id: string) => `/devices/${id}`,
  settings: "/settings",
} as const;

/** 三个稳定入口，其他运行态地址只能通过兼容跳转进入这些入口。 */
export const CANONICAL_APP_PATHS = {
  runtime: routes.runtime,
  studioEditor: "/studio/editor/:sceneId",
  cockpitMenu: "/cockpit/:menuKey",
} as const;

/** 仍需识别的旧地址，路由层必须留下可审计的迁移边界。 */
export const COMPATIBILITY_ROUTE_PATHS = {
  cockpit: routes.cockpit,
  twinRuntime: routes.twinRuntime(":sceneId"),
} as const;

/** 已下线或从侧栏拿掉的旧入口。访问时统一回落到当前身份对应的客户/默认场景范围。 */
export const RETIRED_APP_PATHS = [
  routes.closedLoop,
  routes.dashboard,
  routes.devices,
  routes.deviceDetail(":deviceId"),
  routes.twinScenes,
  routes.studioAssets,
  "/console/scenes",
] as const;

/**
 * 从 Vite 注入的 `BASE_URL` 归一出 React Router 所需的 `basename`。
 *
 * - dev / 单测（`/` 或空）⇒ `"/"`
 * - 子路径部署（如 `base: "/ngx/"`）⇒ `"/ngx"`
 */
export function routerBasename(
  baseUrl: string | undefined = import.meta.env?.BASE_URL,
): string {
  const trimmed = (baseUrl ?? "/").trim().replace(/\/+$/, "");
  return trimmed || "/";
}

/**
 * 为不经过 React Router `<Link>` 的原生 `<a href>`（如全局错误边界、启动超时兜底页）
 * 补齐部署子路径前缀，防止在 `/ngx/` 下点击跳转回宿主机根路径的 Angular 主站。
 */
export function withBasePath(
  path: string,
  baseUrl: string | undefined = import.meta.env?.BASE_URL,
): string {
  const base = routerBasename(baseUrl);
  const clean = path.startsWith("/") ? path : `/${path}`;
  if (base === "/") return clean;
  return clean === "/" ? `${base}/` : `${base}${clean}`;
}
