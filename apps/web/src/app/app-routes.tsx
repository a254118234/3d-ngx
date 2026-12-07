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
import { HmiBootTransitionOverlay } from "../features/hmi-editor/components/HmiBootTransitionOverlay";
import { DefaultRuntimePage } from "../pages/entry/DefaultRuntimePage";
import { AppErrorPage } from "./AppErrorPage";

/**
 * 2D 工艺组态编辑器与运行态**懒加载**。
 */
const HmiEditorPage = lazy(() =>
  import("../features/hmi-editor/HmiEditorPage").then((m) => ({ default: m.HmiEditorPage })),
);

function childPath(absolute: string): string {
  return absolute.replace(/^\//, "");
}

export const appRouteObjects: RouteObject[] = [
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
        /* 2D 工艺组态纯净运行态大屏（支持租户管理员与客户运维员访问） */
        path: "digital-twin/hmi/:hmiId",
        element: (
          <Suspense fallback={<HmiBootTransitionOverlay booting />}>
            <HmiEditorPage forceRuntime />
          </Suspense>
        ),
      },
      {
        path: "studio/editor/:sceneId",
        element: (
          <RequireTenant>
            <StudioEditorPage />
          </RequireTenant>
        ),
      },
      {
        /* P0 封堵无上下文裸开 /studio/hmi，统一导回当前客户场景库或选客户页 */
        path: "studio/hmi",
        element: (
          <RequireTenant>
            <HomeRedirect />
          </RequireTenant>
        ),
      },
      {
        /* 2D 工艺组态绑定与设计工作台（必须携带具体 hmiId 场景资产上下文） */
        path: "studio/hmi/:hmiId",
        element: (
          <RequireTenant>
            <Suspense fallback={<HmiBootTransitionOverlay booting />}>
              <HmiEditorPage />
            </Suspense>
          </RequireTenant>
        ),
      },
      { path: "settings", element: <SettingsPage /> },
    ],
  },
];
