import { isValidElement, type ReactElement } from "react";
import { type RouteObject } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { HomeRedirect, RequireTenant } from "../auth/AuthSession";
import {
  CANONICAL_APP_PATHS,
  COMPATIBILITY_ROUTE_PATHS,
  RETIRED_APP_PATHS,
  routerBasename,
  routes,
  withBasePath,
} from "../constants/routes";
import { appRouteObjects, PlatformEntryRedirect } from "./app-routes";

function flatten(routes: RouteObject[], prefix = ""): { path?: string; route: RouteObject; index?: boolean }[] {
  const rows: { path?: string; route: RouteObject; index?: boolean }[] = [];
  for (const route of routes) {
    const path = route.path
      ? `${prefix}${route.path.startsWith("/") ? route.path : `${prefix.endsWith("/") || prefix === "" ? "" : "/"}${route.path}`}`
      : prefix || "/";
    rows.push({ path, route, index: route.index });
    if (route.children) rows.push(...flatten(route.children, path === "/" ? "/" : path));
  }
  return rows;
}

function elementType(route?: RouteObject): unknown {
  const element = route?.element;
  if (!isValidElement(element)) return undefined;
  return element.type;
}

describe("entry routes for platform handoff", () => {
  const rows = flatten(appRouteObjects);

  it("keeps platform-owned login disabled and exposes the app routes without a /3d-ngx prefix", () => {
    const paths = rows.map((row) => row.path);
    expect(paths).not.toContain("/login");
    expect(paths).toContain("*");
    expect(paths).toContain("/customers");
    expect(paths).toContain("/customers/:customerId/scenes");
    expect(paths).toContain("/runtime");
    expect(paths).toContain("/settings");
    expect(paths).toContain("/studio/scenes");
    expect(paths).toContain("/studio/assets");
    expect(paths).toContain("/studio/editor/:sceneId");
    expect(paths).toContain("/studio/hmi");
    expect(paths).toContain("/studio/hmi/:hmiId");
    expect(paths).not.toContain("/studio/hmi/:hmiId?");
    expect(paths).toContain("/digital-twin/runtime/:sceneId");
    expect(paths.every((path) => path && !path.startsWith("/3d-ngx"))).toBe(true);
    expect(routes.runtime).toBe("/runtime");
    expect(routes.studioHmi).toBe("/studio/hmi");
    expect(routes).not.toHaveProperty("login");
    expect(CANONICAL_APP_PATHS).toEqual({
      runtime: "/runtime",
      studioEditor: "/studio/editor/:sceneId",
      cockpitMenu: "/cockpit/:menuKey",
    });
  });

  it("returns unmatched and legacy login links to the platform entry", () => {
    const fallback = rows.find((row) => row.path === "*")?.route;
    expect(elementType(fallback)).toBe(PlatformEntryRedirect);
  });

  it("normalizes subpath basename and anchors for /ngx/ deployment", () => {
    expect(routerBasename("/")).toBe("/");
    expect(routerBasename("")).toBe("/");
    expect(routerBasename("/ngx/")).toBe("/ngx");
    expect(routerBasename("/ngx")).toBe("/ngx");
    expect(withBasePath("/customers", "/")).toBe("/customers");
    expect(withBasePath("/customers", "/ngx/")).toBe("/ngx/customers");
    expect(withBasePath("/", "/ngx/")).toBe("/ngx/");
  });

  it("keeps settings guarded by RequireTenant and preserves the existing scene runtime address", () => {
    const settingsRoute = rows.find((row) => row.path === "/settings")?.route;
    expect(elementType(settingsRoute)).toBe(RequireTenant);
    expect(rows.some((row) => row.path === "/digital-twin/runtime/:sceneId" && elementType(row.route))).toBe(true);
    expect(routes.twinRuntime("demo")).toBe("/digital-twin/runtime/demo");
  });

  it("keeps old runtime and bare cockpit paths as explicit compatibility routes", () => {
    const cockpitRoute = rows.find((row) => row.path === COMPATIBILITY_ROUTE_PATHS.cockpit)?.route;
    const twinRuntimeRoute = rows.find((row) => row.path === COMPATIBILITY_ROUTE_PATHS.twinRuntime)?.route;
    const cockpitMenuRoute = rows.find((row) => row.path === CANONICAL_APP_PATHS.cockpitMenu)?.route;
    const runtimeRoute = rows.find((row) => row.path === CANONICAL_APP_PATHS.runtime)?.route;

    expect(cockpitRoute).toBeTruthy();
    expect(twinRuntimeRoute).toBeTruthy();
    expect(cockpitMenuRoute).toBeTruthy();
    expect(runtimeRoute).toBeTruthy();
    expect(elementType(cockpitRoute)).not.toBe(elementType(cockpitMenuRoute));
    expect(elementType(twinRuntimeRoute)).not.toBe(elementType(runtimeRoute));
  });

  it.each([...RETIRED_APP_PATHS])("redirects retired path %s to the current customer scope", (absolute) => {
    const route = rows.find((item) => item.path === absolute)?.route;
    expect(route, `missing route for ${absolute}`).toBeTruthy();
    expect(elementType(route)).toBe(HomeRedirect);
  });

  it("sends unscoped /studio/scenes and bare /studio/hmi to the current customer scope under RequireTenant", () => {
    for (const barePath of ["/studio/scenes", "/studio/hmi"]) {
      const route = rows.find((item) => item.path === barePath)?.route;
      expect(elementType(route)).toBe(RequireTenant);
      const child = isValidElement(route?.element)
        ? (route?.element as ReactElement<{ children?: ReactElement }>).props.children
        : undefined;
      expect(isValidElement(child) ? child.type : undefined).toBe(HomeRedirect);
    }
  });
});
