import { describe, expect, it, vi } from "vitest";
import { routes } from "../constants/routes";
import { readEngineSessionFallback } from "./AuthSession";
import {
  CUSTOMER_HIDDEN_ENTRIES,
  brandPath,
  customerScopePath,
  homePath,
  postLoginPath,
  resolveAccess,
  workbenchChrome,
  shouldShowWidgetDraftMark,
} from "./access";
import { PLATFORM_NULL_CUSTOMER_ID, LAST_CUSTOMER_STORAGE_KEY, ZERO_UUID_CUSTOMER_ID, isUsableCustomerId, writeLastCustomerId } from "./customer-scope";

describe("login split and route access", () => {
  it("sends tenants to the customer picker and customers to /runtime after login", () => {
    expect(postLoginPath("TENANT_ADMIN")).toBe(routes.selectCustomer);
    expect(postLoginPath("TENANT_ADMIN", "cust-1")).toBe(routes.customerScenes("cust-1"));
    expect(postLoginPath("CUSTOMER_USER")).toBe(routes.runtime);
    expect(homePath("tenant")).toBe(routes.selectCustomer);
    expect(homePath("customer")).toBe(routes.runtime);
    expect(homePath("anonymous")).toBe(routes.login);
    expect(customerScopePath()).toBe(routes.selectCustomer);
    expect(customerScopePath("cust-1")).toBe(routes.customerScenes("cust-1"));
  });

  it("ignores the platform null customer and returns to the last real customer when one was chosen", () => {
    const memory: Record<string, string> = {};
    const storage = {
      getItem: (key: string) => memory[key] ?? null,
      setItem: (key: string, value: string) => { memory[key] = value; },
      removeItem: (key: string) => { delete memory[key]; },
      clear: () => { for (const key of Object.keys(memory)) delete memory[key]; },
      key: (index: number) => Object.keys(memory)[index] ?? null,
      get length() { return Object.keys(memory).length; },
    } as Storage;

    expect(postLoginPath("TENANT_ADMIN", PLATFORM_NULL_CUSTOMER_ID, storage)).toBe(routes.selectCustomer);
    expect(homePath("tenant", PLATFORM_NULL_CUSTOMER_ID, storage)).toBe(routes.selectCustomer);
    expect(customerScopePath(PLATFORM_NULL_CUSTOMER_ID, storage)).toBe(routes.selectCustomer);

    memory[LAST_CUSTOMER_STORAGE_KEY] = "cust-demo";
    expect(postLoginPath("TENANT_ADMIN", PLATFORM_NULL_CUSTOMER_ID, storage)).toBe(routes.customerScenes("cust-demo"));
    expect(homePath("tenant", PLATFORM_NULL_CUSTOMER_ID, storage)).toBe(routes.customerScenes("cust-demo"));
    expect(customerScopePath(undefined, storage)).toBe(routes.customerScenes("cust-demo"));
    expect(customerScopePath(PLATFORM_NULL_CUSTOMER_ID, storage)).toBe(routes.customerScenes("cust-demo"));
  });

  /*
   * 全零 UUID 也要当成空值（2026-12-03 修的真实 404）。
   *
   * 租户管理员 JWT 里的 customerId 就是 `00000000-…`。
   * 以前 `isUsableCustomerId` 只认 `13814000-…`，于是它被当成真实客户，
   * 路由生成了 `/customers/00000000-…/scenes`，进去后
   * `GET/PUT /api/energy/customers/00000000-…/default-scene` 全部 404。
   * 这条用例防的就是「只认一种空 UUID」的回归。
   */
  it("treats the zero UUID customer as empty, same as the platform null customer", () => {
    const memory: Record<string, string> = {};
    const storage = {
      getItem: (key: string) => memory[key] ?? null,
      setItem: (key: string, value: string) => { memory[key] = value; },
      removeItem: (key: string) => { delete memory[key]; },
      clear: () => { for (const key of Object.keys(memory)) delete memory[key]; },
      key: (index: number) => Object.keys(memory)[index] ?? null,
      get length() { return Object.keys(memory).length; },
    } as Storage;

    expect(isUsableCustomerId(ZERO_UUID_CUSTOMER_ID)).toBe(false);
    expect(isUsableCustomerId(PLATFORM_NULL_CUSTOMER_ID)).toBe(false);
    /* 大小写不敏感（UUID 可能被大写化） */
    expect(isUsableCustomerId(ZERO_UUID_CUSTOMER_ID.toUpperCase())).toBe(false);

    /* 没有任何已选客户时 → 去选客户，不能拼出假客户路由 */
    expect(postLoginPath("TENANT_ADMIN", ZERO_UUID_CUSTOMER_ID, storage)).toBe(routes.selectCustomer);
    expect(homePath("tenant", ZERO_UUID_CUSTOMER_ID, storage)).toBe(routes.selectCustomer);
    expect(customerScopePath(ZERO_UUID_CUSTOMER_ID, storage)).toBe(routes.selectCustomer);

    /* 选过真实客户后 → 回落到它 */
    memory[LAST_CUSTOMER_STORAGE_KEY] = "cust-demo";
    expect(customerScopePath(ZERO_UUID_CUSTOMER_ID, storage)).toBe(routes.customerScenes("cust-demo"));

    /* 脏值也不能写进 storage */
    writeLastCustomerId(ZERO_UUID_CUSTOMER_ID, storage);
    expect(memory[LAST_CUSTOMER_STORAGE_KEY]).toBe("cust-demo");
  });

  it("sends unauthenticated visits of protected pages to /login", () => {
    expect(resolveAccess({ pathname: routes.studioScenes, connected: false, role: "anonymous" })).toEqual({
      type: "redirect",
      to: routes.login,
    });
    expect(resolveAccess({ pathname: routes.settings, connected: false, role: "anonymous" })).toEqual({
      type: "redirect",
      to: routes.login,
    });
    expect(resolveAccess({ pathname: routes.runtime, connected: false, role: "anonymous" })).toEqual({
      type: "redirect",
      to: routes.login,
    });
    expect(resolveAccess({ pathname: routes.login, connected: false, role: "anonymous" })).toEqual({
      type: "allow",
    });
  });

  it("fails closed when a connected session has an anonymous or unknown role", () => {
    for (const pathname of [routes.settings, routes.studioEditor("scene-1"), routes.runtime]) {
      expect(resolveAccess({ pathname, connected: true, role: "anonymous" })).toEqual({
        type: "redirect",
        to: routes.login,
      });
    }
    expect(resolveAccess({ pathname: routes.login, connected: true, role: "anonymous" })).toEqual({
      type: "redirect",
      to: routes.login,
    });
    expect(resolveAccess({ pathname: routes.settings, connected: true, role: "unknown" as never })).toEqual({
      type: "redirect",
      to: routes.login,
    });
    expect(postLoginPath("UNRECOGNIZED_AUTHORITY")).toBe(routes.login);
  });

  it("rejects an engine session with a missing or unknown authority", () => {
    const memory = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
      getItem: (key: string) => memory.get(key) ?? null,
      setItem: (key: string, value: string) => { memory.set(key, String(value)); },
      removeItem: (key: string) => { memory.delete(key); },
    });
    const previous = sessionStorage.getItem("3dngx_session");
    try {
      sessionStorage.setItem("3dngx_session", JSON.stringify({ token: "x", authority: "UNKNOWN" }));
      expect(readEngineSessionFallback()).toEqual({ active: false, role: "anonymous" });
      sessionStorage.setItem("3dngx_session", JSON.stringify({ token: "x" }));
      expect(readEngineSessionFallback()).toEqual({ active: false, role: "anonymous" });
    } finally {
      if (previous === null) sessionStorage.removeItem("3dngx_session");
      else sessionStorage.setItem("3dngx_session", previous);
      vi.unstubAllGlobals();
    }
  });

  it("does not let a customer open management by changing the address", () => {
    const customer = { connected: true as const, role: "customer" as const };
    expect(resolveAccess({ ...customer, pathname: routes.customerScenes("cust-1") })).toEqual({
      type: "redirect",
      to: routes.runtime,
    });
    expect(resolveAccess({ ...customer, pathname: routes.selectCustomer })).toEqual({
      type: "redirect",
      to: routes.runtime,
    });
    expect(resolveAccess({ ...customer, pathname: routes.templates })).toEqual({
      type: "redirect",
      to: routes.runtime,
    });
    expect(resolveAccess({ ...customer, pathname: routes.studioScenes })).toEqual({
      type: "redirect",
      to: routes.runtime,
    });
    expect(resolveAccess({ ...customer, pathname: routes.studioHmi })).toEqual({
      type: "redirect",
      to: routes.runtime,
    });
    expect(resolveAccess({ ...customer, pathname: routes.studioHmiProject("hmi-1") })).toEqual({
      type: "redirect",
      to: routes.runtime,
    });
    expect(resolveAccess({ ...customer, pathname: routes.studioEditor("scene-1") })).toEqual({
      type: "redirect",
      to: routes.runtime,
    });
    expect(resolveAccess({ ...customer, pathname: routes.settings })).toEqual({
      type: "redirect",
      to: routes.runtime,
    });
    expect(resolveAccess({ connected: true, role: "tenant", customerId: "cust-1", pathname: routes.studioHmi })).toEqual({
      type: "redirect",
      to: routes.customerScenes("cust-1"),
    });
    expect(resolveAccess({ ...customer, pathname: routes.runtime })).toEqual({ type: "allow" });
    expect(resolveAccess({ ...customer, pathname: routes.twinRuntime("scene-1") })).toEqual({ type: "allow" });
  });

  it("hides management entries from the customer chrome", () => {
    expect([...CUSTOMER_HIDDEN_ENTRIES]).toEqual([
      "场景管理",
      "编辑",
      "指定默认",
      "新建场景",
      "小部件拖拽",
      "绑定配置",
    ]);
    const customer = workbenchChrome("customer");
    expect(customer.showSceneManagement).toBe(false);
    expect(customer.showEdit).toBe(false);
    expect(customer.showSetDefault).toBe(false);
    expect(customer.showCreateScene).toBe(false);
    expect(customer.showBindingPanel).toBe(false);
    expect(customer.showWidgetDrag).toBe(false);
    expect(customer.showDemoTelemetryToggle).toBe(false);
    expect(customer.showReturnToStudio).toBe(false);
    expect(customer.showWidgetDraftMark).toBe(false);
    expect(customer.showPlatformSettings).toBe(false);
    expect(workbenchChrome("tenant").showWidgetDraftMark).toBe(true);
    expect(customer.showJumpConfig).toBe(false);
    expect(customer.showLogout).toBe(true);
    expect(customer.showThemeToggle).toBe(true);
    expect(workbenchChrome("tenant").showEdit).toBe(true);
    expect(workbenchChrome("tenant").showPlatformSettings).toBe(true);
    expect(workbenchChrome("tenant").showJumpConfig).toBe(true);
  });

  it("sends the brand back to select-customer for tenants, not the last customer scene list", () => {
    expect(brandPath("tenant")).toBe(routes.selectCustomer);
    expect(brandPath("customer")).toBe(routes.runtime);
    expect(brandPath("anonymous")).toBe(routes.login);
    expect(brandPath("tenant")).not.toContain(PLATFORM_NULL_CUSTOMER_ID);
  });

  it("never shows the widget draft mark to a customer, even if the overlay flag is left on", () => {
    expect(shouldShowWidgetDraftMark({
      role: "customer",
      showDraftMark: true,
      widgetsSource: "local-draft",
      widgetCount: 2,
    })).toBe(false);
    expect(shouldShowWidgetDraftMark({
      role: "tenant",
      showDraftMark: true,
      widgetsSource: "local-draft",
      widgetCount: 2,
    })).toBe(true);
    expect(shouldShowWidgetDraftMark({
      role: "tenant",
      showDraftMark: false,
      widgetsSource: "local-draft",
      widgetCount: 2,
    })).toBe(false);
  });
});
