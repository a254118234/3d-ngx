import { lazy, Suspense } from "react";
import { Outlet, type RouteObject } from "react-router-dom";
import { GuestOnly, HomeRedirect, RequireAuth, RequireTenant } from "../auth/AuthSession";
import { RETIRED_APP_PATHS, routes } from "../constants/routes";
import { StudioEditorPage } from "../pages/studio/StudioEditorPage";
import { TwinRuntimePage } from "../pages/digital-twin/TwinRuntimePage";
import { SettingsPage } from "../pages/settings/SettingsPage";
import { LoginPage } from "../pages/login/LoginPage";
import { SelectCustomerPage } from "../pages/entry/SelectCustomerPage";
import { CustomerScenesPage } from "../pages/entry/CustomerScenesPage";
import { TemplatesPage } from "../pages/templates/TemplatesPage";
import { DefaultRuntimePage } from "../pages/entry/DefaultRuntimePage";
import { ClosedLoopStudioPage } from "../modules/ClosedLoopStudioPage";
import { AppErrorPage } from "./AppErrorPage";

/**
 * 2D 工艺组态编辑器**懒加载**。
 *
 * 这不只是性能优化：`HmiEditorPage` 会 `import "./hmi.css"`（959 行含 Tailwind
 * preflight）。若静态 import，那份样式会进主 bundle，3D 大屏首屏也要下载并
 * 解析它。懒加载后，只有真正进入 /studio/hmi 时才拉取。
 */
const HmiEditorPage = lazy(() =>
  import("../features/hmi-editor/HmiEditorPage").then((m) => ({ default: m.HmiEditorPage })),
);

function childPath(absolute: string): string {
  return absolute.replace(/^\//, "");
}

export const appRouteObjects: RouteObject[] = [
  {
    path: "/closed-loop",
    errorElement: <AppErrorPage />,
    element: <ClosedLoopStudioPage />,
  },
  {
    path: routes.login,
    errorElement: <AppErrorPage />,
    element: (
      <GuestOnly>
        <LoginPage />
      </GuestOnly>
    ),
  },
  {
    path: "/",
    errorElement: <AppErrorPage />,
    element: (
      <RequireAuth>
        <Outlet />
      </RequireAuth>
    ),
    children: [
      { index: true, element: <HomeRedirect /> },
      ...RETIRED_APP_PATHS.map((path) => ({ path: childPath(path), element: <HomeRedirect /> })),
      {
        path: "studio/scenes",
        element: (
          <RequireTenant>
            <HomeRedirect />
          </RequireTenant>
        ),
      },
      {
        path: "customers",
        element: (
          <RequireTenant>
            <SelectCustomerPage />
          </RequireTenant>
        ),
      },
      {
        /* 模板库是租户级资产（customer_id 为空），不挂在客户范围下。 */
        path: "templates",
        element: (
          <RequireTenant>
            <TemplatesPage />
          </RequireTenant>
        ),
      },
      {
        path: "customers/:customerId/scenes",
        element: (
          <RequireTenant>
            <CustomerScenesPage />
          </RequireTenant>
        ),
      },
      { path: "runtime", element: <DefaultRuntimePage /> },
      { path: "digital-twin/runtime/:sceneId", element: <TwinRuntimePage /> },
      {
        path: "studio/editor/:sceneId",
        element: (
          <RequireTenant>
            <StudioEditorPage />
          </RequireTenant>
        ),
      },
      {
        /*
         * 2D 工艺组态编辑器。
         *
         * `:hmiId` 目前只占位 —— 工程存档属于下一阶段（后端还没有承接
         * 2d 工程 JSON 的端点，见 docs/guard-server-对接方案.md 第 6 节）。
         * 现在进入即打开编辑器（默认工程 + 本机草稿恢复）。
         */
        path: "studio/hmi/:hmiId?",
        element: (
          <RequireTenant>
            <Suspense fallback={null}>
              <HmiEditorPage />
            </Suspense>
          </RequireTenant>
        ),
      },
      { path: "settings", element: <SettingsPage /> },
    ],
  },
];
