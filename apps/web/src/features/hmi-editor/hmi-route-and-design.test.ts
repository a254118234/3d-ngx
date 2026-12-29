/**
 * @vitest-environment jsdom
 */
import fs from "node:fs";
import path from "node:path";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { validateImportedProjectShape } from "@idt/hmi-core/project-json";
import { EgAlarm, EgHeatPump, EgPlus, EnergyGlyph, iconNames } from "@/icons/energy-glyph";
import { appRouteObjects } from "../../app/app-routes";
import { AppProviders } from "../../app/providers/AppProviders";
import {
  fetchScopedPlatformAlarms,
  fetchScopedPlatformAssets,
  filterDevicesByGroup,
  is2dCanvasDesignEnabled,
  set2dCanvasDesignEnabled,
} from "./api/platform";

async function waitUntil(check: () => void, timeoutMs = 4000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastErr: unknown;
  while (Date.now() < deadline) {
    try {
      await act(async () => {
        await new Promise((r) => setTimeout(r, 30));
      });
      check();
      return;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}

describe("2D unified design switch, cyber boot transition, EnergyGlyph React library & creation-locked scope", () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    localStorage.clear();
    sessionStorage.clear();
    sessionStorage.setItem(
      "3dngx_session",
      JSON.stringify({
        token: "test-jwt-token",
        role: "TENANT_ADMIN",
        authority: "TENANT_ADMIN",
        tenant_id: "tenant-001",
        username: "fixture-user@example.invalid",
        display_name: "管理员",
      }),
    );
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await act(async () => {
      root.unmount();
    });
    host.remove();
  });

  it("shows cyber progress transition without flashing the 15-object demo screen, locks creation scope, and renders concise Chinese labels", async () => {
    const tianjiaoJsonPath = path.resolve(
      import.meta.dirname,
      "../../../public/seed/tianjiao-heatpump-2d.json",
    );
    const rawJsonText = fs.readFileSync(tianjiaoJsonPath, "utf-8");
    const check = validateImportedProjectShape(rawJsonText);
    expect(check.ok).toBe(true);
    if (!check.ok) return;
    expect(check.repairs).toEqual([]);
    expect(check.project.objects.length).toBe(87);
    expect(check.project.objects.some((o) => o.name === "1# 开利风冷热泵")).toBe(true);
    expect(check.project.objects.some((o) => o.name === "9# 开利风冷热泵")).toBe(true);
    expect(check.project.objects.some((o) => o.name === "1# 立式管道离心泵")).toBe(true);
    expect(check.project.objects.some((o) => o.name === "A栋 1#锅炉")).toBe(true);
    expect(check.project.objects.some((o) => o.kind === "animation")).toBe(true);

    localStorage.setItem(
      "3dvisual.hmiScreens.v1",
      JSON.stringify({
        "hmi-tj-001": {
          id: "hmi-tj-001",
          name: "天骄科技园 · 风冷热泵二维组态",
          customerId: "customer-001",
          updatedTs: Date.now(),
          canvas: { width: 1920, height: 1080 },
          binding: {
            siteId: "asset-park-001",
            siteName: "天骄科技园",
            groupId: "asset-hvac-001",
            groupName: "风冷热泵冷热机柜组",
            viewType: "space",
          },
          project: JSON.parse(rawJsonText),
          bindingDocument: {
            schemaVersion: "tb-scada/1.0",
            entityAliases: {},
            symbolBindings: {},
          },
        },
      }),
    );

    expect(is2dCanvasDesignEnabled()).toBe(false);

    const router = createMemoryRouter(appRouteObjects, {
      initialEntries: ["/studio/hmi/hmi-tj-001"],
    });

    let sawBootOverlay = false;
    let everSawLegacy15SampleCanvas = false;
    const obs = new MutationObserver(() => {
      if (host.querySelector('[data-hmi-boot-overlay="true"]')) {
        sawBootOverlay = true;
      }
      const canvasObjCount = host.querySelectorAll(".canvas-shell svg [data-object-id]").length;
      if (canvasObjCount === 15) {
        everSawLegacy15SampleCanvas = true;
      }
    });
    obs.observe(host, { childList: true, subtree: true });

    await act(async () => {
      root.render(
        createElement(AppProviders, null, createElement(RouterProvider, { router })),
      );
    });

    await waitUntil(() => {
      expect(sawBootOverlay || host.querySelector('[data-hmi-boot-overlay="true"]') !== null).toBe(true);
    });

    await waitUntil(() => {
      expect(router.state.location.pathname).toBe("/studio/hmi/hmi-tj-001");
      expect(host.querySelector('[data-hmi-boot-overlay="true"]')).toBeNull();
      expect(host.textContent).toContain("智慧能源管理平台");
      expect(host.textContent).toContain("数据分析可视化大屏");
      expect(host.textContent).toContain("导入");
      expect(host.textContent).toContain("别名");
      expect(host.textContent).toContain("预览");
      expect(host.textContent).toContain("样式");
      expect(host.textContent).toContain("数据");
      expect(host.textContent).toContain("动作");
      expect(host.querySelectorAll(".canvas-shell svg [data-object-id]").length).toBeGreaterThanOrEqual(60);
    });
    obs.disconnect();
    expect(everSawLegacy15SampleCanvas).toBe(false);

    // Switch right inspector to "数据" tab and verify creation scope is locked without redundant dropdowns
    const dataTabBtn = Array.from(host.querySelectorAll("button")).find(
      (b) => (b.textContent || "").trim() === "数据",
    );
    expect(dataTabBtn).toBeDefined();
    await act(async () => {
      dataTabBtn?.click();
    });
    await waitUntil(() => {
      expect(host.textContent).toContain("锁定范围");
      expect(host.textContent).toContain("天骄科技园");
      expect(host.textContent).toContain("风冷热泵冷热机柜组");
      expect(host.textContent).toContain("范围告警");
    });

    expect(host.querySelector("nav.studio-rail")).toBeNull();
    expect(host.querySelector(".studio-toolbar")).toBeNull();

    await act(async () => {
      set2dCanvasDesignEnabled(true);
    });

    await waitUntil(() => {
      expect(is2dCanvasDesignEnabled()).toBe(true);
      expect(host.querySelector("nav.studio-rail")).not.toBeNull();
      expect(host.querySelector(".studio-toolbar")).not.toBeNull();
    });

    await act(async () => {
      set2dCanvasDesignEnabled(false);
    });

    await waitUntil(() => {
      expect(host.querySelector("nav.studio-rail")).toBeNull();
      expect(host.querySelector(".studio-toolbar")).toBeNull();
    });
  });

  it("shows pure Chinese import launchpad on an empty 2D screen after boot overlay unveils", async () => {
    localStorage.setItem(
      "3dvisual.hmiScreens.v1",
      JSON.stringify({
        "hmi-empty-001": {
          id: "hmi-empty-001",
          name: "空白测试屏",
          customerId: "customer-001",
          updatedTs: Date.now(),
          canvas: { width: 1920, height: 1080 },
          binding: null,
          project: {
            version: "1.0.0",
            canvas: { width: 1920, height: 1080, presetId: "1920x1080" },
            devices: [],
            pipes: [],
            effects: [],
            texts: [],
            groups: [],
            layerOrder: [],
          },
          bindingDocument: { schemaVersion: "tb-scada/1.0", entityAliases: {}, symbolBindings: {} },
        },
      }),
    );

    const router = createMemoryRouter(appRouteObjects, {
      initialEntries: ["/studio/hmi/hmi-empty-001"],
    });

    await act(async () => {
      root.render(
        createElement(AppProviders, null, createElement(RouterProvider, { router })),
      );
    });

    await waitUntil(() => {
      expect(host.querySelector('[data-hmi-boot-overlay="true"]')).toBeNull();
      expect(host.textContent).toContain("导入组态画面");
      expect(host.textContent).toContain("选择文件");
    });
  });

  it("strictly scopes devices, assets, and alarms to the selected group subtree", async () => {
    const siteUuid = "11111111-1111-4111-8111-111111111111";
    const grpParentUuid = "22222222-2222-4222-8222-222222222222";
    const grpChildUuid = "33333333-3333-4333-8333-333333333333";
    const grpOtherUuid = "44444444-4444-4444-8444-444444444444";
    const dev1Uuid = "55555555-5555-4555-8555-555555555555";
    const dev2Uuid = "66666666-6666-4666-8666-666666666666";
    const dev3Uuid = "77777777-7777-4777-8777-777777777777";
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes(`/api/relations/info/from/ASSET/${grpParentUuid}`)) {
        return new Response(
          JSON.stringify([
            { type: "Contains", to: { entityType: "DEVICE", id: dev1Uuid } },
            { type: "Contains", to: { entityType: "ASSET", id: grpChildUuid } },
          ]),
          { status: 200 },
        );
      }
      if (url.includes(`/api/relations/info/from/ASSET/${grpChildUuid}`)) {
        return new Response(
          JSON.stringify([{ type: "Contains", to: { entityType: "DEVICE", id: dev3Uuid } }]),
          { status: 200 },
        );
      }
      if (url.includes("/api/energy/scoped-assets")) {
        return new Response("{}", { status: 404 });
      }
      if (url.includes("/api/energy/topologies/scope-options")) {
        return new Response(
          JSON.stringify({
            siteId: siteUuid,
            siteName: "天骄科技园",
            viewType: "space",
            viewLabel: "空间位置",
            dimension: true,
            options: [
              { id: grpParentUuid, name: "冷热机房", path: "冷热机房", level: 0 },
              { id: grpChildUuid, name: "热泵子组", path: "冷热机房 / 热泵子组", level: 1 },
              { id: grpOtherUuid, name: "办公末端区", path: "办公末端区", level: 0 },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.includes("/api/energy/alarm-events")) {
        return new Response(
          JSON.stringify({
            data: [
              {
                id: "alm-1",
                originator: { entityType: "DEVICE", id: dev1Uuid },
                originatorName: "1#热泵",
                type: "SW754 · 高压保护",
                severity: "CRITICAL",
                status: "ACTIVE_UNACK",
              },
              {
                id: "alm-outside",
                originator: { entityType: "DEVICE", id: dev2Uuid },
                originatorName: "其他区电表",
                type: "通讯中断",
                severity: "MAJOR",
                status: "ACTIVE_UNACK",
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response("[]", { status: 200 });
    });

    const auth = { role: "TENANT_ADMIN" as const, tenantId: "t1", actor: "admin", token: "jwt" };
    const filteredDevs = await filterDevicesByGroup(auth, grpParentUuid, [
      { id: dev1Uuid, name: "1#热泵", label: "1#热泵", type: "HVAC_HEAT_PUMP" },
      { id: dev2Uuid, name: "其他区电表", label: "其他区电表", type: "SMART_METER" },
      { id: dev3Uuid, name: "子组水泵", label: "子组水泵", type: "HVAC_PUMP" },
    ]);
    expect(filteredDevs.map((d) => d.id)).toEqual([dev1Uuid, dev3Uuid]);

    const scopedAssets = await fetchScopedPlatformAssets(auth, siteUuid, grpParentUuid, "space");
    expect(scopedAssets.map((a) => a.id)).toEqual([grpParentUuid, grpChildUuid]);

    const candidateSet = new Set([
      ...filteredDevs.map((d) => d.id),
      ...scopedAssets.map((a) => a.id),
    ]);
    const scopedAlarms = await fetchScopedPlatformAlarms(
      auth,
      siteUuid,
      grpParentUuid,
      "space",
      candidateSet,
    );
    expect(scopedAlarms.map((a) => a.id)).toEqual(["alm-1"]);
  });

  it("uses the imported EnergyGlyph React icon library across the entire web app with zero lucide-react imports", async () => {
    expect(iconNames.length).toBeGreaterThanOrEqual(795);
    await act(async () => {
      root.render(
        createElement(
          "div",
          null,
          createElement(EnergyGlyph, { name: "centrifugal-chiller", size: 20 }),
          createElement(EgHeatPump, { size: 20 }),
          createElement(EgPlus, { size: 16 }),
          createElement(EgAlarm, { size: 16 }),
        ),
      );
    });
    expect(host.querySelectorAll("svg").length).toBe(4);

    // Verify zero source files under apps/web/src still import lucide-react
    const webSrcDir = path.resolve(import.meta.dirname, "../..");
    const walk = (dir: string): string[] => {
      const out: string[] = [];
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) out.push(...walk(full));
        else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith(".test.ts")) out.push(full);
      }
      return out;
    };
    const offenders = walk(webSrcDir).filter((f) =>
      /from\s+["']lucide-react["']/.test(fs.readFileSync(f, "utf-8")),
    );
    expect(offenders).toEqual([]);
  });
});
