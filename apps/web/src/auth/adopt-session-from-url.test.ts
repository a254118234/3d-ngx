// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  adoptSessionFromUrl,
  canDismissOrVerifyAiPrescription,
  getAdoptedRoleProfile,
  normalizeCustomerEnergyRole,
} from "./adopt-session-from-url";
import { filterDevicesByGroup, isValidPlatformUuid } from "@/features/hmi-editor/api/platform";
import { loadHmiProjectMeta } from "@/features/hmi-editor/api/projects";

vi.mock("@idt/data-adapter", () => ({
  connectGuard: vi.fn(async () => undefined),
}));

describe("adoptSessionFromUrl & 4-role guardrails", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.history.replaceState(null, "", "/ngx/runtime");
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("adopts same-origin localStorage jwt_token + refresh_token when URL has no token", async () => {
    window.localStorage.setItem("jwt_token", '"valid.jwt.token"');
    window.localStorage.setItem("refresh_token", "valid.refresh.token");

    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url === "/api/auth/user") {
        return new Response(
          JSON.stringify({
            email: "operator@tianjiao.cn",
            authority: "CUSTOMER_USER",
            additionalInfo: { energyRole: "operator", allowEnergyControl: true },
          }),
          { status: 200 },
        );
      }
      if (url === "/api/energy/visible-sites") {
        return new Response(
          JSON.stringify({
            restricted: true,
            assets: [{ id: { id: "ea4dfa00-ef35-11f1-ab10-4ba0b32640cd" }, energyIsSite: true }],
          }),
          { status: 200 },
        );
      }
      return new Response("{}", { status: 200 });
    });

    const result = await adoptSessionFromUrl();
    expect(result.adopted).toBe(true);
    expect(result.source).toBe("localStorage");
    expect(result.roleProfile).toEqual({
      energyRole: "operator",
      allowEnergyControl: true,
      restricted: true,
      visibleSiteIds: ["ea4dfa00-ef35-11f1-ab10-4ba0b32640cd"],
    });
    expect(getAdoptedRoleProfile()?.energyRole).toBe("operator");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("refreshes expired localStorage jwt_token once via POST /api/auth/token on 401", async () => {
    window.localStorage.setItem("jwt_token", "expired.jwt");
    window.localStorage.setItem("refresh_token", "live.refresh");

    let userCalls = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url === "/api/auth/user") {
        userCalls += 1;
        if (userCalls === 1) {
          return new Response("Unauthorized", { status: 401 });
        }
        return new Response(
          JSON.stringify({ email: "tenant@nyws.site", authority: "TENANT_ADMIN" }),
          { status: 200 },
        );
      }
      if (url === "/api/auth/token") {
        return new Response(
          JSON.stringify({ token: "fresh.jwt", refreshToken: "fresh.refresh" }),
          { status: 200 },
        );
      }
      return new Response("{}", { status: 200 });
    });

    const result = await adoptSessionFromUrl();
    expect(result.adopted).toBe(true);
    expect(result.source).toBe("localStorage");
    expect(result.roleProfile?.energyRole).toBe("tenant");
    expect(window.localStorage.getItem("jwt_token")).toBe("fresh.jwt");
    expect(window.localStorage.getItem("refresh_token")).toBe("fresh.refresh");
  });

  it("rejects fake local-preview-session token in localStorage", async () => {
    window.localStorage.setItem("jwt_token", "local-preview-session");
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const result = await adoptSessionFromUrl();
    expect(result.adopted).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("scrubs #accessToken= hash from address bar BEFORE calling /api/auth/user", async () => {
    window.history.replaceState(null, "", "/ngx/runtime#accessToken=hash.jwt&refreshToken=hash.ref");
    let hrefAtFetchTime = "";
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
      hrefAtFetchTime = window.location.href;
      return new Response(
        JSON.stringify({ email: "tenant@nyws.site", authority: "TENANT_ADMIN" }),
        { status: 200 },
      );
    });

    const result = await adoptSessionFromUrl();
    expect(result.adopted).toBe(true);
    expect(result.source).toBe("hash");
    expect(hrefAtFetchTime).not.toContain("accessToken");
    expect(window.location.hash).toBe("");
  });

  it("enforces 4-role mapping and restricts AI prescription dismiss/verify strictly to TENANT_ADMIN/SYS_ADMIN", () => {
    expect(normalizeCustomerEnergyRole("manager", true, false)).toBe("manager");
    expect(normalizeCustomerEnergyRole("值班操作员", true, true)).toBe("operator");
    expect(normalizeCustomerEnergyRole("viewer", true, false)).toBe("viewer");
    expect(normalizeCustomerEnergyRole(undefined, false, false)).toBe("viewer");
    expect(normalizeCustomerEnergyRole(undefined, true, true)).toBe("operator");

    expect(canDismissOrVerifyAiPrescription("TENANT_ADMIN")).toBe(true);
    expect(canDismissOrVerifyAiPrescription("SYS_ADMIN")).toBe(true);
    expect(canDismissOrVerifyAiPrescription("CUSTOMER_USER")).toBe(false);
    expect(canDismissOrVerifyAiPrescription("manager")).toBe(false);
    expect(canDismissOrVerifyAiPrescription(null)).toBe(false);
    expect(canDismissOrVerifyAiPrescription(undefined)).toBe(false);
  });

  it("fails closed when CUSTOMER_USER visible-site scope cannot be verified", async () => {
    window.localStorage.setItem("jwt_token", "valid.jwt.token");
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url === "/api/auth/user") {
        return Response.json({
          email: "operator@tianjiao.cn",
          authority: "CUSTOMER_USER",
          additionalInfo: { energyRole: "operator", allowEnergyControl: true },
        });
      }
      if (url === "/api/energy/visible-sites") return new Response("scope unavailable", { status: 503 });
      return Response.json({});
    });

    const result = await adoptSessionFromUrl();
    expect(result.adopted).toBe(true);
    expect(result.roleProfile).toEqual({
      energyRole: "viewer",
      allowEnergyControl: false,
      restricted: true,
      visibleSiteIds: [],
    });
  });
});

describe("UUID guards & Tianjiao 2D placeholder auto-heal", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it("rejects placeholder and nil UUIDs before hitting /api/relations", async () => {
    expect(isValidPlatformUuid("asset-hvac-001")).toBe(false);
    expect(isValidPlatformUuid("asset-park-001")).toBe(false);
    expect(isValidPlatformUuid("00000000-0000-0000-0000-000000000000")).toBe(false);
    expect(isValidPlatformUuid("13814000-1dd2-11b2-8080-808080808080")).toBe(false);
    expect(isValidPlatformUuid("f0cedcf0-ef35-11f1-ab10-4ba0b32640cd")).toBe(true);

    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const auth = { role: "TENANT_ADMIN" as const, tenantId: "t1", actor: "admin", token: "jwt" };
    const devs = [{ id: "dev-1", name: "1#热泵", label: "1#热泵", type: "HVAC_HEAT_PUMP" }];
    const out = await filterDevicesByGroup(auth, "asset-hvac-001", devs);
    expect(out).toEqual(devs);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("auto-heals stale asset-park-001 / asset-hvac-001 in localStorage for hmi-tianjiao-heatpump-2d", async () => {
    window.localStorage.setItem(
      "3dvisual.hmiScreens.v1",
      JSON.stringify({
        "hmi-tianjiao-heatpump-2d": {
          id: "hmi-tianjiao-heatpump-2d",
          name: "天骄二维组态",
          customerId: "customer-001",
          binding: {
            siteId: "asset-park-001",
            siteName: "天骄科技园",
            groupId: "asset-hvac-001",
            groupName: "风冷热泵冷热机柜组",
            viewType: "space",
          },
        },
      }),
    );

    const auth = { role: "TENANT_ADMIN" as const, tenantId: "t1", actor: "admin", token: "jwt" };
    const meta = await loadHmiProjectMeta(auth, "hmi-tianjiao-heatpump-2d");
    expect(meta.binding?.siteId).toBe("ea4dfa00-ef35-11f1-ab10-4ba0b32640cd");
    expect(meta.binding?.groupId).toBe("f0cedcf0-ef35-11f1-ab10-4ba0b32640cd");
    expect(meta.customerId).toBe("fd8adcb0-ef34-11f1-ab10-4ba0b32640cd");

    const healed = JSON.parse(window.localStorage.getItem("3dvisual.hmiScreens.v1") || "{}");
    expect(healed["hmi-tianjiao-heatpump-2d"].binding.siteId).toBe(
      "ea4dfa00-ef35-11f1-ab10-4ba0b32640cd",
    );
    expect(healed["hmi-tianjiao-heatpump-2d"].binding.groupId).toBe(
      "f0cedcf0-ef35-11f1-ab10-4ba0b32640cd",
    );
  });
});
