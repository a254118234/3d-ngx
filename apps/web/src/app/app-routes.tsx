import { lazy, Suspense, type ReactNode } from "react";
import { Navigate, Outlet, useLocation, type RouteObject } from "react-router-dom";
import { HomeRedirect, RequireAuth, RequireTenant } from "../auth/AuthSession";
import { PlatformEntryRedirect } from "../auth/PlatformEntryRedirect";
import { CANONICAL_APP_PATHS, COMPATIBILITY_ROUTE_PATHS, RETIRED_APP_PATHS, routes } from "../constants/routes";
import { AppErrorPage } from "./AppErrorPage";

const StudioEditorPage = lazy(() =>
  import("../pages/studio/StudioEditorPage").then((m) => ({ default: m.StudioEditorPage })),
);
const SettingsPage = lazy(() =>
  import("../pages/settings/SettingsPage").then((m) => ({ default: m.SettingsPage })),
);
const SelectCustomerPage = lazy(() =>
  import("../pages/entry/SelectCustomerPage").then((m) => ({ default: m.SelectCustomerPage })),
);
const CustomerScenesPage = lazy(() =>
  import("../pages/entry/CustomerScenesPage").then((m) => ({ default: m.CustomerScenesPage })),
);
const CreateHmiPage = lazy(() =>
  import("../pages/entry/CreateHmiPage").then((m) => ({ default: m.CreateHmiPage })),
);
const TemplatesPage = lazy(() =>
  import("../pages/templates/TemplatesPage").then((m) => ({ default: m.TemplatesPage })),
);
const StudioAssetsPage = lazy(() =>
  import("../pages/studio/StudioAssetsPage").then((m) => ({ default: m.StudioAssetsPage })),
);
const DefaultRuntimePage = lazy(() =>
  import("../pages/entry/DefaultRuntimePage").then((m) => ({ default: m.DefaultRuntimePage })),
);
const TwinRuntimePage = lazy(() =>
  import("../pages/digital-twin/TwinRuntimePage").then((m) => ({ default: m.TwinRuntimePage })),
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

export { PlatformEntryRedirect } from "../auth/PlatformEntryRedirect";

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

export const appRouteObjects: RouteObject[] = [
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
        /* 模型库是设计态共享资产入口，编辑器内的抽屉复用同一 IndexedDB 资产服务。 */
        path: "studio/assets",
        element: (
          <RequireTenant>
            <RouteSuspense>
              <StudioAssetsPage />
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
        /* 三维运行态已切换到 React RuntimeShell，旧地址保留路径以兼容外部书签。 */
        path: childPath(COMPATIBILITY_ROUTE_PATHS.twinRuntime),
        element: <TwinRuntimePage />,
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
        path: "studio/hmi/create",
        element: (
          <RequireTenant>
            <RouteSuspense>
              <CreateHmiPage />
            </RouteSuspense>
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
  {
    /* 兼容旧登录链接与未匹配地址，统一回主平台入口。 */
    path: "*",
    errorElement: <AppErrorPage />,
    element: <PlatformEntryRedirect />,
  },
];
