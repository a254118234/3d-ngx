/**
 * @vitest-environment jsdom
 */
import fs from "node:fs";
import path from "node:path";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { appRouteObjects } from "../app/app-routes";
import { AppProviders } from "../app/providers/AppProviders";
import { CockpitBigScreenHud } from "../features/cockpit/CockpitBigScreenHud";
import {
  peekPending2dHandoff,
  setPending2dHandoff,
} from "../features/hmi-editor/api/projects";

async function waitUntil(check: () => void, timeoutMs = 4500): Promise<void> {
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

describe("2D 新建大屏抽屉直通免二次上传 & 全场景返回项目列表契约", () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    localStorage.clear();
    sessionStorage.clear();
    setPending2dHandoff(null);
    sessionStorage.setItem(
      "3dngx_session",
      JSON.stringify({
        token: "test-jwt-token",
        role: "TENANT_ADMIN",
        authority: "TENANT_ADMIN",
        tenant_id: "tenant-001",
        username: "tenant@126.com",
        display_name: "企业管理员",
      }),
    );
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    setPending2dHandoff(null);
    await act(async () => {
      root.unmount();
    });
    host.remove();
  });

  it("右侧新建大屏抽屉已选 2D JSON（含超大内嵌位图导致 SERVER_SCOPE 为空与 localStorage 超额）时直接渲染画布并自动压缩落库，绝不要求二次上传", async () => {
    const coolingSeedPath = path.resolve(
      import.meta.dirname,
      "../../public/seed/cooling-water-2d.json",
    );
    const seedProj = JSON.parse(fs.readFileSync(coolingSeedPath, "utf-8"));
    const cloudAssetUuid = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
    const custUuid = "fd8adcb0-ef34-11f1-ab10-4ba0b32640cd";

    // 模拟超大 70MB+ JSON：localStorage 仅存了 project:null 的元数据，服务端首次 SERVER_SCOPE 尚未存下 hmiProject
    localStorage.setItem(
      "3dvisual.hmiScreens.v1",
      JSON.stringify({
        [cloudAssetUuid]: {
          id: cloudAssetUuid,
          name: "12号楼冷却水新建直通测试",
          customerId: custUuid,
          updatedTs: Date.now(),
          canvas: { width: 1400, height: 820 },
          binding: {
            siteId: "ea4dfa00-ef35-11f1-ab10-4ba0b32640cd",
            siteName: "天骄科技园",
            groupId: "f0cedcf0-ef35-11f1-ab10-4ba0b32640cd",
            groupName: "12号楼冷却水机房",
            viewType: "space",
          },
          project: null,
          bindingDocument: {
            schemaVersion: "tb-scada/1.0",
            entityAliases: {},
            symbolBindings: {},
          },
        },
      }),
    );

    setPending2dHandoff({
      id: cloudAssetUuid,
      title: "12号楼冷却水新建直通测试",
      customerId: custUuid,
      canvas: { width: 1400, height: 820 },
      binding: {
        siteId: "ea4dfa00-ef35-11f1-ab10-4ba0b32640cd",
        siteName: "天骄科技园",
        groupId: "f0cedcf0-ef35-11f1-ab10-4ba0b32640cd",
        groupName: "12号楼冷却水机房",
        viewType: "space",
      },
      project: seedProj,
      bindingDocument: {
        schemaVersion: "tb-scada/1.0",
        entityAliases: {},
        symbolBindings: {},
      },
      hasImportedProject: true,
      needsPlatformPersist: true,
      createdAt: Date.now(),
    });

    let serverSavedProjectAttr = false;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;
      if (url.includes(`/api/plugins/telemetry/ASSET/${cloudAssetUuid}/attributes/SERVER_SCOPE`) && init?.method === "POST") {
        const bodyObj = JSON.parse(String(init.body || "{}")) as { hmiProject?: unknown };
        if (bodyObj.hmiProject) serverSavedProjectAttr = true;
        return new Response("{}", { status: 200 });
      }
      if (url.includes(`/api/plugins/telemetry/ASSET/${cloudAssetUuid}/values/attributes/SERVER_SCOPE`)) {
        return new Response("[]", { status: 200 });
      }
      if (url.includes(`/api/asset/${cloudAssetUuid}`)) {
        return new Response(
          JSON.stringify({
            id: { id: cloudAssetUuid },
            name: "12号楼冷却水新建直通测试__new",
            type: "hmi_project",
            label: "12号楼冷却水新建直通测试",
            customerId: { entityType: "CUSTOMER", id: custUuid },
            additionalInfo: {
              customerId: custUuid,
              siteId: "ea4dfa00-ef35-11f1-ab10-4ba0b32640cd",
              siteName: "天骄科技园",
              groupId: "f0cedcf0-ef35-11f1-ab10-4ba0b32640cd",
              groupName: "12号楼冷却水机房",
              viewType: "space",
            },
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ data: [], hasNext: false }), { status: 200 });
    });

    const router = createMemoryRouter(appRouteObjects, {
      initialEntries: [`/studio/hmi/${cloudAssetUuid}`],
    });

    await act(async () => {
      root.render(
        createElement(AppProviders, null, createElement(RouterProvider, { router })),
      );
    });

    await waitUntil(() => {
      expect(host.querySelector('[data-hmi-boot-overlay="true"]')).toBeNull();
      // 严禁弹出「导入组态画面 / 选择文件」二次上传面板
      expect(host.textContent).not.toContain("导入组态画面");
      // 画布已直接渲染全部图元
      expect(host.querySelectorAll(".canvas-shell svg [data-object-id]").length).toBeGreaterThanOrEqual(60);
      // 后台已完成自动落库并清除 needsPlatformPersist 标记
      expect(serverSavedProjectAttr).toBe(true);
      expect(peekPending2dHandoff(cloudAssetUuid)?.needsPlatformPersist).toBe(false);
    });

    // 2D 设计顶栏收敛为单一「返回」按钮
    expect(host.querySelector('[data-testid="hmi-top-back-customers"]')).toBeNull();
    const backCustScenesLink = host.querySelector('[data-testid="hmi-top-back-customer-scenes"]') as HTMLAnchorElement | null;
    expect(backCustScenesLink).not.toBeNull();
    expect(backCustScenesLink?.textContent).toContain("返回");
    expect(backCustScenesLink?.getAttribute("href")).toBe(`/customers/${custUuid}/scenes`);
  });

  it("3D/2D 驾驶舱移除底部控制坞并在企业与项目顶部菜单栏统一提供单一「返回」按钮，且对项目角色严格隔离企业控制台", async () => {
    const navCalls: string[] = [];
    const custUuid = "fd8adcb0-ef34-11f1-ab10-4ba0b32640cd";

    await act(async () => {
      root.render(
        createElement(CockpitBigScreenHud, {
          sceneTitle: "天骄园区全景数字孪生",
          customerId: custUuid,
          role: "tenant",
          authority: "TENANT_ADMIN",
          onNavigate: (p) => navCalls.push(p),
        }),
      );
    });

    expect(host.querySelector('[data-testid="cockpit-scene-dock"]')).toBeNull();
    const tenantTopBack = host.querySelector('[data-testid="cockpit-top-back-btn"]') as HTMLButtonElement | null;
    expect(tenantTopBack).not.toBeNull();
    await act(async () => {
      tenantTopBack?.click();
    });
    expect(navCalls).toEqual([`/customers/${custUuid}/scenes`]);

    // 右上角账户下拉菜单仍完整保留返回客户大屏列表与客户列表
    await act(async () => {
      (host.querySelector('[data-testid="cockpit-user-menu-btn"]') as HTMLButtonElement).click();
    });
    const dropdown = host.querySelector('[data-testid="cockpit-user-dropdown"]');
    expect(dropdown?.textContent).toContain("返回项目大屏列表");
    expect(dropdown?.textContent).toContain("返回项目列表");

    // 切换为客户运维员角色：顶栏同样具备单一「返回」按钮（回 /runtime?pick=1），严禁暴露租户客户列表入口
    const custNavCalls: string[] = [];
    await act(async () => {
      root.render(
        createElement(CockpitBigScreenHud, {
          key: "customer-hud",
          sceneTitle: "天骄园区全景数字孪生",
          customerId: custUuid,
          role: "customer",
          authority: "CUSTOMER_USER",
          onNavigate: (p) => custNavCalls.push(p),
        }),
      );
    });
    expect(host.querySelector('[data-testid="cockpit-scene-dock"]')).toBeNull();
    const custTopBack = host.querySelector('[data-testid="cockpit-top-back-btn"]') as HTMLButtonElement | null;
    expect(custTopBack).not.toBeNull();
    await act(async () => {
      custTopBack?.click();
    });
    expect(custNavCalls).toEqual(["/runtime?pick=1"]);
    await act(async () => {
      (host.querySelector('[data-testid="cockpit-user-menu-btn"]') as HTMLButtonElement).click();
    });
    const custDropdown = host.querySelector('[data-testid="cockpit-user-dropdown"]');
    expect(custDropdown).not.toBeNull();
    expect(custDropdown?.textContent ?? "").not.toContain("返回项目列表");
    expect(custDropdown?.textContent ?? "").not.toContain("返回项目大屏列表");
  });

  it("twin-visual-v3.html 与 twin-api-bridge-v3.js 静态契约：包含跨帧 2D 零拷贝交接与 3d-visual-open-console 双向路由监听", () => {
    const htmlPath = path.resolve(import.meta.dirname, "../../public/twin-visual-v3.html");
    const bridgePath = path.resolve(import.meta.dirname, "../../public/twin-api-bridge-v3.js");
    const html = fs.readFileSync(htmlPath, "utf-8");
    const bridge = fs.readFileSync(bridgePath, "utf-8");

    expect(html).toContain('msg.type === "3d-visual-open-console"');
    expect(html).toContain('msg.type === "3d-visual-set-mode"');
    expect(html).toContain('msg.type === "3d-visual-load-scene"');
    expect(html).toContain('id="btnBackConsole"');
    expect(html).not.toContain('id="btnBackCustomers"');
    expect(html).toContain("window.__NGX_PENDING_2D_RAW_PROJECT");
    expect(bridge).toContain("__NGX_PENDING_2D_HANDOFF");
    expect(bridge).toContain("__NGX_PENDING_2D_RAW_PROJECT");
  });
});
