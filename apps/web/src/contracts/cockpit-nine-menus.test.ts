// @vitest-environment jsdom
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CockpitBigScreenHud } from "../features/cockpit/CockpitBigScreenHud";
import {
  canDismissOrVerifyPrescription,
  COCKPIT_MENUS,
  getCockpitMenuAccess,
} from "../features/cockpit/cockpit-role";

describe("可视化大屏单顶栏、底部场景实例胶囊坞与九大深度菜单契约", () => {
  const fetchMock = vi.fn();
  let container: HTMLDivElement;
  let root: Root | null = null;

  const mount = async (el: ReactElement) => {
    await act(async () => {
      if (!root) {
        root = createRoot(container);
      }
      root.render(el);
    });
    await act(async () => {
      await Promise.resolve();
    });
  };

  beforeEach(() => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement("div");
    document.body.appendChild(container);
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/energy/visible-sites")) {
        return new Response(
          JSON.stringify({
            restricted: false,
            assets: [
              { id: "11111111-1111-1111-1111-111111111111", label: "天骄智慧能源站", energyIsSite: true },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.includes("/api/energy/ai-patrol/overview")) {
        return new Response(
          JSON.stringify({
            stages: {
              acquisition: { gatewayOnline: 4, gatewayTotal: 4, freshRatePct: 99 },
              metering: { trustedMeters: 18, accuracyScorePct: 97 },
              alarm: { unackAlarms: 1, criticalAlarms: 0 },
              remoteControl: { remoteReadyDevices: 6, tunableDevices: 6, monitoredEquipments: 18 },
              aiPatrol: { pendingTuneCount: 1, estSavingYuanMonth: 3860 },
              scientificSaving: { verifiedCount: 5, verifiedYuanTotal: 12680, verifiedKwhTotal: 15800 },
            },
            prescriptions: [
              {
                id: "rx-01",
                title: "热泵供水温度动态重设",
                deviceId: "dev-hp-01",
                deviceName: "1# 风冷热泵",
                expectedSavingKwh: 82.5,
                expectedSavingYuan: 68.4,
                status: "pending",
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.includes("/api/energy/comprehensive")) {
        return new Response(
          JSON.stringify({
            kpi: { tce: 42.6, cost: 31850, co2: 96400, deviceCount: 12 },
            byKind: [{ code: "elec", name: "电力", unit: "kWh", color: "#38bdf8", usage: 41200, tce: 42.6, cost: 31850, pct: 100 }],
            series: [
              { bucket: "12-08", tce: 5.8, byKind: { elec: 1420 } },
              { bucket: "12-09", tce: 6.1, byKind: { elec: 1510 } },
            ],
            byDimension: {
              item: [{ name: "暖通空调", tce: 28.4, pct: 66.7 }],
              area: [{ name: "地下冷热源机房", tce: 31.2, pct: 73.2 }],
            },
            devices: [{ id: "m-01", label: "总进线多功能表", usage: 41200, tce: 42.6, cost: 31850 }],
          }),
          { status: 200 },
        );
      }
      if (url.includes("/api/energy/alarm-events/ack")) {
        return new Response(JSON.stringify({ ok: true, updated: 1 }), { status: 200 });
      }
      if (url.includes("/api/energy/alarm-events")) {
        return new Response(
          JSON.stringify({
            data: [
              {
                id: "alm-01",
                severity: "MAJOR",
                severityText: "重要",
                type: "回水温度越上限",
                originatorId: "dev-hp-01",
                deviceName: "1# 风冷热泵",
                acknowledged: false,
                cleared: false,
                startTs: 1765200000000,
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ ok: true, data: [], items: [], specs: [] }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root?.unmount();
      });
      root = null;
    }
    container.remove();
    vi.unstubAllGlobals();
  });

  it("完整定义九大一级菜单且四角色访问矩阵与 Decision #2 严格对齐", () => {
    expect(COCKPIT_MENUS.map((m) => m.label)).toEqual([
      "首页",
      "运行监控",
      "AI智控",
      "能耗能效",
      "报警管理",
      "EMC节能",
      "参数配置",
      "日志",
      "用户管理",
    ]);

    for (const m of COCKPIT_MENUS) {
      expect(getCockpitMenuAccess("tenant", m.key, true)).toBe("full");
    }
    expect(canDismissOrVerifyPrescription("tenant")).toBe(true);

    expect(getCockpitMenuAccess("manager", "config", true)).toBe("readonly");
    expect(getCockpitMenuAccess("manager", "user", true)).toBe("full");
    expect(canDismissOrVerifyPrescription("manager")).toBe(false);

    expect(getCockpitMenuAccess("operator", "user", true)).toBe("hidden");
    expect(getCockpitMenuAccess("operator", "emc", true)).toBe("readonly");
    expect(getCockpitMenuAccess("operator", "config", true)).toBe("readonly");
    expect(canDismissOrVerifyPrescription("operator")).toBe(false);

    expect(getCockpitMenuAccess("viewer", "config", false)).toBe("hidden");
    expect(getCockpitMenuAccess("viewer", "user", false)).toBe("hidden");
    expect(getCockpitMenuAccess("viewer", "monitor", false)).toBe("readonly");
    expect(getCockpitMenuAccess("viewer", "ai", false)).toBe("readonly");
    expect(getCockpitMenuAccess("viewer", "alarm", false)).toBe("readonly");
    expect(getCockpitMenuAccess("viewer", "emc", false)).toBe("readonly");
    expect(getCockpitMenuAccess("viewer", "log", false)).toBe("readonly");
  });

  it("单顶栏标题下方零场站下拉框，底部场景实例胶囊坞与右上角工作台菜单联动正常", async () => {
    const onSceneCommand = vi.fn();
    const onNavigate = vi.fn();
    await mount(
      createElement(CockpitBigScreenHud, {
        sceneTitle: "测试智慧能源大屏",
        role: "tenant",
        authority: "TENANT_ADMIN",
        onSceneCommand,
        onNavigate,
        onLogout: vi.fn(),
        sceneMeta: {
          sceneId: "scene-park-01",
          title: "天骄园区全景数字孪生",
          siteId: "11111111-1111-1111-1111-111111111111",
          dashboards: [
            { id: "scene-park-01", title: "天骄园区全景数字孪生" },
            { id: "scene-plant-02", title: "地下冷热源机房实景" },
          ],
          warpLabel: "下钻冷热源机房",
          hasCompanion2d: true,
          pureScene: false,
          weatherText: "上海 18°C 晴",
          wsOnline: true,
        },
      }),
    );

    // 1. 中央棱台标题区严禁出现场站 <select> 下拉框
    const crest = container.querySelector("[data-testid=\"cockpit-center-crest\"]");
    expect(crest).not.toBeNull();
    expect(crest?.querySelector("select")).toBeNull();
    expect(crest?.textContent).toContain("天骄园区全景数字孪生");
    expect(crest?.textContent).toContain("SMART ENERGY DIGITAL TWIN PLATFORM");

    // 2. 底部场景实例胶囊控制坞承载实例切换、机房下钻、2D组态与纯净实景
    const dock = container.querySelector("[data-testid=\"cockpit-scene-dock\"]");
    expect(dock).not.toBeNull();
    expect(dock?.textContent).toContain("下钻冷热源机房");
    expect(dock?.textContent).toContain("2D 工艺组态");

    // 3. 右上角账户菜单整合返回列表、模板母本库与实例组态编辑
    await act(async () => {
      (container.querySelector("[data-testid=\"cockpit-user-menu-btn\"]") as HTMLButtonElement).click();
    });
    const dropdown = container.querySelector("[data-testid=\"cockpit-user-dropdown\"]");
    expect(dropdown).not.toBeNull();
    expect(dropdown?.textContent).toContain("返回客户大屏列表");
    expect(dropdown?.textContent).toContain("场景模板母本库");
    expect(dropdown?.textContent).toContain("编辑当前3D场景实例");
  });

  it("租户管理员可切换全部九大深度菜单（含 SVG 图表、零 JSON 裸吐 <pre>、精确 ids[] 告警确认）", async () => {
    await mount(
      createElement(CockpitBigScreenHud, {
        sceneTitle: "测试智慧能源大屏",
        role: "tenant",
        authority: "TENANT_ADMIN",
      }),
    );

    for (const key of ["home", "monitor", "ai", "energy", "alarm", "emc", "config", "log", "user"]) {
      expect(container.querySelector(`[data-testid="cockpit-menu-${key}"]`)).not.toBeNull();
    }

    await act(async () => {
      (container.querySelector("[data-testid=\"cockpit-menu-ai\"]") as HTMLButtonElement).click();
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(container.querySelector("[data-testid=\"cockpit-stage-ai\"]")).not.toBeNull();
    expect(container.textContent).toContain("① 采集感知底座");
    expect(container.textContent).toContain("M&V核验");
    expect(container.textContent).toContain("驳回");
    expect(container.querySelector("pre")).toBeNull();

    // 能耗能效渲染 SVG 环形图与趋势柱图
    await act(async () => {
      (container.querySelector("[data-testid=\"cockpit-menu-energy\"]") as HTMLButtonElement).click();
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(container.querySelectorAll("svg").length).toBeGreaterThanOrEqual(2);
    expect(container.textContent).toContain("42.60");
    expect(container.querySelector("pre")).toBeNull();

    // 报警管理点击「确认」发送精确 { ids: ["alm-01"] } 契约
    await act(async () => {
      (container.querySelector("[data-testid=\"cockpit-menu-alarm\"]") as HTMLButtonElement).click();
    });
    await act(async () => {
      await Promise.resolve();
    });
    const ackBtn = Array.from(container.querySelectorAll("button")).find((b) => b.textContent === "确认");
    expect(ackBtn).toBeDefined();
    await act(async () => {
      ackBtn?.click();
    });
    const ackCall = fetchMock.mock.calls.find(([u]) => String(u).includes("/api/energy/alarm-events/ack"));
    expect(ackCall).toBeDefined();
    const ackBody = JSON.parse(String((ackCall?.[1] as RequestInit)?.body ?? "{}"));
    expect(ackBody.ids).toEqual(["alm-01"]);

    for (const key of ["monitor", "emc", "config", "log", "user"] as const) {
      await act(async () => {
        (container.querySelector(`[data-testid="cockpit-menu-${key}"]`) as HTMLButtonElement).click();
      });
      expect(container.querySelector(`[data-testid="cockpit-stage-${key}"]`)).not.toBeNull();
      expect(container.querySelector("pre")).toBeNull();
    }
  });

  it("客户观察员隐藏参数配置与用户管理，直达受限菜单渲染 403 拦截，且客户主管不显示 AI 处方驳回/核验", async () => {
    await mount(
      createElement(CockpitBigScreenHud, {
        role: "customer",
        authority: "CUSTOMER_USER",
        roleProfile: {
          energyRole: "viewer",
          allowEnergyControl: false,
          restricted: false,
          visibleSiteIds: null,
        },
        activeMenu: "config",
      }),
    );

    expect(container.querySelector("[data-testid=\"cockpit-menu-config\"]")).toBeNull();
    expect(container.querySelector("[data-testid=\"cockpit-menu-user\"]")).toBeNull();
    expect(container.querySelector("[data-testid=\"cockpit-403-denied\"]")).not.toBeNull();

    await mount(
      createElement(CockpitBigScreenHud, {
        role: "customer",
        authority: "CUSTOMER_USER",
        roleProfile: {
          energyRole: "manager",
          allowEnergyControl: true,
          restricted: false,
          visibleSiteIds: null,
        },
        activeMenu: "ai",
      }),
    );

    expect(container.textContent).toContain("受控执行");
    expect(container.textContent).not.toContain("M&V核验");
    expect(container.textContent).not.toContain("驳回");
  });

  it("左上角天气与环境粒子按钮可交互展开16种天气特效、6档光照时段、24h日照滑杆与4档红线光幕指令", async () => {
    const onSceneCommand = vi.fn();
    await mount(
      createElement(CockpitBigScreenHud, {
        sceneTitle: "山西省第五人民医院 · 全院区三维总览",
        role: "tenant",
        authority: "TENANT_ADMIN",
        onSceneCommand,
        sceneMeta: {
          sceneId: "7eb44bf0-ef85-11f1-ab10-4ba0b32640cd",
          title: "山西省第五人民医院 · 全院区三维总览",
          weatherText: "晴 · 16.5℃",
          weatherState: {
            geoSkyEnabled: true,
            isPlantScene: false,
            city: "太原",
            latitude: 37.81,
            longitude: 112.56,
            sunrise: "06:15",
            sunset: "18:40",
            tempC: 16.5,
            windScale: 3,
            sourceKind: "online",
            sourceLabel: "在线气象实况 · 3级风",
            autoPeriod: "白天",
            activePeriod: "白天",
            manualGeoPeriod: null,
            manualSolarMinutes: null,
            sliderMinutes: 840,
            elDeg: 46.2,
            autoWord: "晴",
            activeWeatherId: "clear",
            activeWeatherLabel: "晴",
            manualWeatherId: null,
            boundaryGlowLevel: "strong",
          },
          wsOnline: true,
        },
      }),
    );

    const wxBtn = container.querySelector("[data-testid=\"cockpit-weather-btn\"]") as HTMLButtonElement;
    expect(wxBtn).not.toBeNull();
    expect(wxBtn.textContent).toContain("晴");
    expect(wxBtn.textContent).toContain("16.5℃");

    // 点击左上角胶囊展开完整天气与环境控制面板
    await act(async () => {
      wxBtn.click();
    });
    const popover = container.querySelector("[data-testid=\"cockpit-weather-popover\"]");
    expect(popover).not.toBeNull();
    expect(popover?.textContent).toContain("太原 (37.81°N, 112.56°E)");
    expect(popover?.textContent).toContain("24h 连续日照轨迹滑杆");
    expect(popover?.textContent).toContain("天气与环境粒子效果");
    expect(popover?.textContent).toContain("院区红线光幕与周边压暗");

    // 验证晴/阴/大雨/暴风骤雨/雷阵雨/小雪/暴雪/浓雾/狂风全部渲染且点击即下发 set-weather
    for (const wid of [
      "clear",
      "overcast",
      "light_rain",
      "heavy_rain",
      "storm_rain",
      "thunderstorm",
      "light_snow",
      "blizzard",
      "dense_fog",
      "gale",
    ]) {
      expect(container.querySelector(`[data-testid="cockpit-wx-${wid}"]`)).not.toBeNull();
    }

    await act(async () => {
      (container.querySelector("[data-testid=\"cockpit-wx-overcast\"]") as HTMLButtonElement).click();
    });
    expect(onSceneCommand).toHaveBeenCalledWith("set-weather", { weatherId: "overcast" });
    expect(wxBtn.textContent).toContain("阴");

    await act(async () => {
      (container.querySelector("[data-testid=\"cockpit-wx-heavy_rain\"]") as HTMLButtonElement).click();
    });
    expect(onSceneCommand).toHaveBeenCalledWith("set-weather", { weatherId: "heavy_rain" });
    expect(wxBtn.textContent).toContain("大雨");

    // 验证光照时段切换 (黄昏)
    await act(async () => {
      (container.querySelector("[data-testid=\"cockpit-period-黄昏\"]") as HTMLButtonElement).click();
    });
    expect(onSceneCommand).toHaveBeenCalledWith("set-geo-period", { period: "黄昏" });

    // 验证红线光幕档位切换
    await act(async () => {
      (container.querySelector("[data-testid=\"cockpit-glow-mid\"]") as HTMLButtonElement).click();
    });
    expect(onSceneCommand).toHaveBeenCalledWith("set-boundary-glow", { level: "mid" });

    // 验证实况气象立即同步指令
    await act(async () => {
      (container.querySelector("[data-testid=\"cockpit-weather-refresh\"]") as HTMLButtonElement).click();
    });
    expect(onSceneCommand).toHaveBeenCalledWith("refresh-live-weather");
  });
});
