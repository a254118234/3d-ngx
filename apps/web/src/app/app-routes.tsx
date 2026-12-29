import { lazy, Suspense, type ReactNode } from "react";
import { Navigate, Outlet, useLocation, useParams, type RouteObject } from "react-router-dom";
import { GuestOnly, HomeRedirect, RequireAuth, RequireTenant } from "../auth/AuthSession";
import { CANONICAL_APP_PATHS, COMPATIBILITY_ROUTE_PATHS, RETIRED_APP_PATHS, routes } from "../constants/routes";
import { AppErrorPage } from "./AppErrorPage";

const StudioEditorPage = lazy(() =>
  import("../pages/studio/StudioEditorPage").then((m) => ({ default: m.StudioEditorPage })),
);
const SettingsPage = lazy(() =>
  import("../pages/settings/SettingsPage").then((m) => ({ default: m.SettingsPage })),
);
const LoginPage = lazy(() =>
  import("../pages/login/LoginPage").then((m) => ({ default: m.LoginPage })),
);
const SelectCustomerPage = lazy(() =>
  import("../pages/entry/SelectCustomerPage").then((m) => ({ default: m.SelectCustomerPage })),
);
const CustomerScenesPage = lazy(() =>
  import("../pages/entry/CustomerScenesPage").then((m) => ({ default: m.CustomerScenesPage })),
);
const TemplatesPage = lazy(() =>
  import("../pages/templates/TemplatesPage").then((m) => ({ default: m.TemplatesPage })),
);
const DefaultRuntimePage = lazy(() =>
  import("../pages/entry/DefaultRuntimePage").then((m) => ({ default: m.DefaultRuntimePage })),
);
const CockpitHmiRuntimePage = lazy(() =>
  import("../pages/cockpit/CockpitRuntimeFrames").then((m) => ({
    default: m.CockpitHmiRuntimePage,
  })),
);
const CockpitRoutePage = lazy(() =>
  import("../pages/cockpit/CockpitRuntimeFrames").then((m) => ({
    default: m.CockpitRoutePage,
  })),
);
const HmiBootTransitionOverlay = lazy(() =>
  import("../features/hmi-editor/components/HmiBootTransitionOverlay").then((m) => ({
    default: m.HmiBootTransitionOverlay,
  })),
);

/**
 * 2D 工艺组态编辑器与运行态**懒加载**。
 */
const HmiEditorPage = lazy(() =>
  import("../features/hmi-editor/HmiEditorPage").then((m) => ({ default: m.HmiEditorPage })),
);

function RouteSuspense({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div
          className="page"
          style={{
            minHeight: "100vh",
            alignItems: "center",
            justifyContent: "center",
            background: "#070b12",
            color: "var(--ngx-color-muted, #94a3b8)",
          }}
        />
      }
    >
      {children}
    </Suspense>
  );
}

function HmiRouteSuspense({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <Suspense fallback={null}>
          <HmiBootTransitionOverlay booting />
        </Suspense>
      }
    >
      {children}
    </Suspense>
  );
}

function childPath(absolute: string): string {
  return absolute.replace(/^\//, "");
}

function compatibilityState(from: string, to: string) {
  return { compatibilityRedirect: { from, to } };
}

/** /cockpit 保留为可审计兼容入口，实际菜单地址统一为 /cockpit/:menuKey。 */
function LegacyCockpitRedirect() {
  const location = useLocation();
  const target = `${routes.cockpitMenu("home")}${location.search}`;
  return <Navigate to={target} replace state={compatibilityState(location.pathname, target)} />;
}

/** 旧三维运行地址迁移到 /runtime，并保留原有焦点与 classicRuntime 查询参数。 */
function LegacyTwinRuntimeRedirect() {
  const { sceneId } = useParams();
  const location = useLocation();
  const search = new URLSearchParams(location.search);
  if (sceneId) {
    search.set("sceneId", sceneId);
  }
  search.delete("hmiId");
  const target = `${routes.runtime}${search.toString() ? `?${search.toString()}` : ""}`;
  return <Navigate to={target} replace state={compatibilityState(location.pathname, target)} />;
}

export const appRouteObjects: RouteObject[] = [
  {
    path: routes.login,
    errorElement: <AppErrorPage />,
    element: (
      <GuestOnly>
        <RouteSuspense>
          <LoginPage />
        </RouteSuspense>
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
            <RouteSuspense>
              <SelectCustomerPage />
            </RouteSuspense>
          </RequireTenant>
        ),
      },
      {
        /* 模板库是租户级资产（customer_id 为空），不挂在客户范围下。 */
        path: "templates",
        element: (
          <RequireTenant>
            <RouteSuspense>
              <TemplatesPage />
            </RouteSuspense>
          </RequireTenant>
        ),
      },
      {
        path: "customers/:customerId/scenes",
        element: (
          <RequireTenant>
            <RouteSuspense>
              <CustomerScenesPage />
            </RouteSuspense>
          </RequireTenant>
        ),
      },
      {
        path: childPath(CANONICAL_APP_PATHS.runtime),
        element: (
          <RouteSuspense>
            <DefaultRuntimePage />
          </RouteSuspense>
        ),
      },
      {
        path: childPath(COMPATIBILITY_ROUTE_PATHS.cockpit),
        element: <LegacyCockpitRedirect />,
      },
      {
        path: childPath(CANONICAL_APP_PATHS.cockpitMenu),
        element: (
          <RouteSuspense>
            <CockpitRoutePage />
          </RouteSuspense>
        ),
      },
      {
        path: childPath(COMPATIBILITY_ROUTE_PATHS.twinRuntime),
        element: <LegacyTwinRuntimeRedirect />,
      },
      {
        /* 2D 工艺组态纯净运行态大屏（支持租户管理员与客户运维员访问，挂载统一九大菜单驾驶舱） */
        path: "digital-twin/hmi/:hmiId",
        element: (
          <HmiRouteSuspense>
            <CockpitHmiRuntimePage />
          </HmiRouteSuspense>
        ),
      },
      {
        path: childPath(CANONICAL_APP_PATHS.studioEditor),
        element: (
          <RequireTenant>
            <RouteSuspense>
              <StudioEditorPage />
            </RouteSuspense>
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
            <HmiRouteSuspense>
              <HmiEditorPage />
            </HmiRouteSuspense>
          </RequireTenant>
        ),
      },
      {
        path: "settings",
        element: (
          <RequireTenant>
            <RouteSuspense>
              <SettingsPage />
            </RouteSuspense>
          </RequireTenant>
        ),
      },
    ],
  },
];
