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
        username: "fixture-user@example.invalid",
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

    // 企业菜单保留项目大屏列表和项目列表。
    await act(async () => {
      (host.querySelector('[data-testid="cockpit-user-menu-btn"]') as HTMLButtonElement).click();
    });
    const dropdown = host.querySelector('[data-testid="cockpit-user-dropdown"]');
    expect(dropdown?.textContent).toContain("返回项目大屏列表");
    expect(dropdown?.textContent).toContain("返回项目列表");

    // 旧选屏页已下线。项目顶层应直接返回主站工作台，不得经 /ngx/runtime 重入默认场景。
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
    const back = host.querySelectorAll<HTMLAnchorElement>('[data-testid="cockpit-top-back-btn"]');
    expect(back).toHaveLength(1);
    const custTopBack = back.item(0);
    expect(custTopBack.tagName).toBe("A");
    expect(custTopBack.title).toBe("返回能耗工作台");
    expect(custTopBack.getAttribute("href")).toBe("/home");
    // 拦截浏览器跨文档跳转，核验默认动作未被驾驶舱的内部路由接管。
    let defaultTarget: string | undefined;
    host.addEventListener("click", (event) => {
      if (!event.defaultPrevented && event.target === custTopBack) defaultTarget = custTopBack.pathname;
      event.preventDefault();
    }, { once: true });
    await act(async () => { custTopBack.click(); });
    expect(defaultTarget).toBe("/home");
    expect(custNavCalls).toEqual([]);
    await act(async () => {
      (host.querySelector('[data-testid="cockpit-user-menu-btn"]') as HTMLButtonElement).click();
    });
    const custDropdown = host.querySelector('[data-testid="cockpit-user-dropdown"]');
    expect(custDropdown).not.toBeNull();
    expect(custDropdown?.textContent ?? "").not.toContain("返回项目列表");
    expect(custDropdown?.textContent ?? "").not.toContain("返回项目大屏列表");
  });

  it("切换到项目账号时不复用旧企业权限，直接打开的 2D 大屏仍回主站", async () => {
    await act(async () => {
      root.render(createElement(CockpitBigScreenHud, {
        role: "customer", authority: "CUSTOMER_USER", is2dHmi: true,
        roleProfile: { energyRole: "tenant", allowEnergyControl: true, restricted: false, visibleSiteIds: null },
      }));
    });
    expect(host.querySelector('[data-testid="cockpit-top-back-btn"]')?.getAttribute("href")).toBe("/home");
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-testid="cockpit-user-menu-btn"]')!.click();
    });
    expect(host.querySelector('[data-testid="cockpit-user-dropdown"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="cockpit-back-customers"]')).toBeNull();
    expect(host.querySelector('[data-testid="cockpit-back-customer-scenes"]')).toBeNull();
  });

  it("项目角色从 2D 联动页先返回 3D，下钻的 3D 场景先回上级", async () => {
    const onSceneCommand = vi.fn();
    const onExit2d = vi.fn();
    const onNavigate = vi.fn();
    for (const is2dHmi of [true, false]) {
      await act(async () => {
        root.render(createElement(CockpitBigScreenHud, {
          role: "customer", authority: "CUSTOMER_USER", is2dHmi,
          sceneMeta: { sceneId: "scene", title: "实景", hasBackNav: true },
          onSceneCommand, onExit2d, onNavigate,
        }));
      });
      const back = host.querySelectorAll<HTMLButtonElement>('[data-testid="cockpit-top-back-btn"]');
      expect(back).toHaveLength(1);
      expect(back.item(0).title).toBe(is2dHmi ? "返回三维孪生实景" : "返回上级场景");
      await act(async () => { back.item(0).click(); });
      expect(onExit2d).toHaveBeenCalledTimes(1);
      expect(onSceneCommand).toHaveBeenCalledTimes(is2dHmi ? 0 : 1);
      expect(onNavigate).not.toHaveBeenCalled();
    }
    expect(onSceneCommand).toHaveBeenCalledWith("back-nav");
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
