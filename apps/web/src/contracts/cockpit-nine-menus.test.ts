// @vitest-environment jsdom
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CockpitBigScreenHud } from "../features/cockpit/CockpitBigScreenHud";
import {
  canDismissOrVerifyPrescription,
  COCKPIT_L2_TABS,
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
    let acknowledged = false;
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
      const siteId = "11111111-1111-1111-1111-111111111111";
      const deviceId = "22222222-2222-2222-2222-222222222222";
      if (url.includes("/api/energy/control/mode/site")) {
        return Response.json({ siteId, ok:true, canSwitch:true, allowRemoteSwitch:true, effectiveMode:"ADVISORY", eStopActive:false });
      }
      if (url.includes("/api/entitiesQuery/find")) {
        return Response.json({data:[{entityId:{id:deviceId,entityType:"DEVICE"},
          latest:{TIME_SERIES:{sys_run_state:{ts:Date.now(),value:"5"}}}}]});
      }
      if (url.includes("/api/energy/site-devices")) {
        return Response.json({ siteId, includeDescendants: true, totalElements: 1, hasNext: false,
          data: [{ id: deviceId, label: "1# 风冷热泵", siteId, type: "heat_pump" }] });
      }
      if (url.includes("/api/energy/ai-patrol/overview")) {
        return new Response(
          JSON.stringify({
            readOnly: true, snapshotComplete: true, foundationIssues: [], generatedAt: Date.now(),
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
                id: "33333333-3333-3333-3333-333333333333",
                title: "热泵供水温度动态重设",
                deviceId, siteId, paramKey:"sys_setpoint", recommendedVal: 12,
                remoteControllable: true,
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
        const params = new URL(url, "http://localhost").searchParams;
        return new Response(
          JSON.stringify({
            from: Number(params.get("from")), to: Number(params.get("to")), granularity: params.get("gran"),
            includeDescendants: true, breakdown: [{ assetId: siteId }],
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
            devices: [{ id: "m-01", counted: true, site: siteId, kind:"elec", unit:"kW·h", virtual:false, label: "总进线多功能表", usage: 41200, tce: 42.6, cost: 31850 }],
          }),
          { status: 200 },
        );
      }
      if (url.includes("/api/energy/alarm-events/ack")) {
        acknowledged = true;
        return Response.json({ ok: true, acknowledged: 1 });
      }
      if (url.includes("/api/energy/alarm-events/44444444-4444-4444-4444-444444444444")) {
        return Response.json({id:"44444444-4444-4444-4444-444444444444", originatorId:deviceId, siteId, acknowledged, cleared:false,
          actions: {canAck:!acknowledged, canClear:true, canAssign:true}});

      }
      if (url.includes("/api/energy/alarm-events")) {
        return new Response(
          JSON.stringify({
            tab: "all", totalElements: 1, hasNext: false, data: [
              {
                id: "44444444-4444-4444-4444-444444444444",
                severity: "MAJOR",
                severityText: "重要",
                type: "回水温度越上限",
                originatorId: deviceId, siteId,
                deviceName: "1# 风冷热泵",
                acknowledged,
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
      "告警管理",
      "EMC节能",
      "参数配置",
      "日志",
      "账号管理",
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

  it("窄屏单排导航支持左右键跨过原左右分组，并保留项目只读权限", async () => {
    vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: true })));
    const changed = vi.fn();
    await mount(createElement(CockpitBigScreenHud, {
      role: "customer", authority: "CUSTOMER_USER",
      roleProfile: { energyRole: "viewer", allowEnergyControl: false, restricted: false, visibleSiteIds: null },
      activeMenu: "monitor", onActiveMenuChange: changed,
    }));
    const buttons = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-testid^="cockpit-menu-"]'));
    expect(buttons.map(b => b.dataset.testid?.slice(13))).toEqual(["home", "monitor", "ai", "energy", "alarm", "emc", "log"]);
    expect(new Set(buttons.map(b => b.parentElement)).size).toBe(1);
    expect(buttons[1]?.getAttribute("aria-current")).toBe("page");
    const press = (index: number, key: string) => {
      buttons[index]!.focus();
      buttons[index]!.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
    };
    press(4, "ArrowRight");
    expect(document.activeElement).toBe(buttons[5]);
    press(5, "End");
    expect(document.activeElement).toBe(buttons[6]);
    press(6, "Home");
    expect(document.activeElement).toBe(buttons[0]);
    expect(changed).not.toHaveBeenCalled();
    await act(async () => { buttons[5]!.click(); });
    expect(changed).toHaveBeenCalledWith("emc");
  });

  it("单顶栏标题下方零项目空间下拉框，底部场景实例胶囊坞与右上角工作台菜单联动正常", async () => {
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

    // 2. 底部不再渲染悬浮胶囊控制坞，顶栏统一提供单一「返回」按钮
    expect(container.querySelector("[data-testid=\"cockpit-scene-dock\"]")).toBeNull();
    const topBackBtn = container.querySelector("[data-testid=\"cockpit-top-back-btn\"]");
    expect(topBackBtn).not.toBeNull();
    expect(topBackBtn?.textContent).toContain("返回");

    // 3. 右上角账户菜单整合返回列表、模板母本库、下钻与2D联动及实例组态编辑
    await act(async () => {
      (container.querySelector("[data-testid=\"cockpit-user-menu-btn\"]") as HTMLButtonElement).click();
    });
    const dropdown = container.querySelector("[data-testid=\"cockpit-user-dropdown\"]");
    expect(dropdown).not.toBeNull();
    expect(dropdown?.textContent).toContain("返回项目大屏列表");
    expect(dropdown?.textContent).toContain("场景模板母本库");
    expect(dropdown?.textContent).toContain("编辑当前3D场景实例");
    expect(dropdown?.textContent).toContain("下钻冷热源机房");
    expect(dropdown?.textContent).toContain("2D 工艺组态");
  });

  it("企业管理员可切换全部九大深度菜单（含 SVG 图表、零 JSON 裸吐 <pre>、精确 ids[] 告警确认）", async () => {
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

    // 报警管理点击「确认」发送精确 { ids: ["44444444-4444-4444-4444-444444444444"] } 契约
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
    expect(ackBody.ids).toEqual(["44444444-4444-4444-4444-444444444444"]);

    for (const key of ["monitor", "emc", "config", "log", "user"] as const) {
      await act(async () => {
        (container.querySelector(`[data-testid="cockpit-menu-${key}"]`) as HTMLButtonElement).click();
      });
      expect(container.querySelector(`[data-testid="cockpit-stage-${key}"]`)).not.toBeNull();
      expect(container.querySelector("pre")).toBeNull();
    }
  });

  it("项目观察员隐藏参数配置与用户管理，直达受限菜单渲染 403 拦截，且项目主管不显示 AI 处方驳回/核验", async () => {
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
        sceneTitle: "医院 · 全院区三维总览",
        role: "tenant",
        authority: "TENANT_ADMIN",
        onSceneCommand,
        sceneMeta: {
          sceneId: "7eb44bf0-ef85-11f1-ab10-4ba0b32640cd",
          title: "医院 · 全院区三维总览",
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
    expect(popover?.textContent).toContain("园区边界光幕与周边压暗");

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

    // 验证园区边界光幕档位切换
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

  it("跨行业适配：支持自定义平台总抬头（跨 2D/3D 统一冠名）、工业厂区运行监控六大分类及未配经纬度时不伪造太原坐标", async () => {
    localStorage.removeItem("ngx.cockpit.platformTitles.v1");
    expect(COCKPIT_L2_TABS.monitor.map((t) => t.label)).toEqual([
      "冷热源与暖通",
      "空压与蒸汽热力",
      "变配电与表计",
      "产线与工艺动力",
      "环境与传感",
      "全部设备",
    ]);

    await mount(
      createElement(CockpitBigScreenHud, {
        sceneTitle: "12号楼车间冷却水工艺系统",
        role: "tenant",
        authority: "TENANT_ADMIN",
        sceneMeta: {
          sceneId: "scene-jinnuo-01",
          title: "金诺电缆 1# 拉丝车间三维监控",
          siteId: "11111111-1111-1111-1111-111111111111",
          weatherState: {
            city: "芜湖无为厂区",
            latitude: null,
            longitude: null,
            isPlantScene: true,
            geoSkyEnabled: false,
            activePeriod: "白天",
            activeWeatherLabel: "多云",
          },
          wsOnline: true,
        },
      }),
    );

    // 未配置平台总抬头时动态显示当前画面真实名称
    const crest = container.querySelector("[data-testid=\"cockpit-center-crest\"]");
    expect(crest?.textContent).toContain("金诺电缆 1# 拉丝车间三维监控");

    // 展开天气弹窗：未配置经纬度时仅显示城市/厂区名，绝不伪造太原 37.81°N 坐标，且文案中性化
    await act(async () => {
      (container.querySelector("[data-testid=\"cockpit-weather-btn\"]") as HTMLButtonElement).click();
    });
    const popover = container.querySelector("[data-testid=\"cockpit-weather-popover\"]");
    expect(popover?.textContent).toContain("芜湖无为厂区");
    expect(popover?.textContent).not.toContain("37.81");
    expect(popover?.textContent).toContain("当前为室内站房场景，室外天空粒子在园区总览生效");
    expect(popover?.textContent).toContain("园区边界光幕与周边压暗");

    // 进入「参数配置 -> 场站策略与电价」写入客户自定义平台总抬头，顶栏中央棱台立即实时切换
    await act(async () => {
      (container.querySelector("[data-testid=\"cockpit-menu-config\"]") as HTMLButtonElement).click();
    });
    const policyTabBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent?.includes("项目空间策略与电价"),
    );
    expect(policyTabBtn).toBeDefined();
    await act(async () => {
      policyTabBtn?.click();
    });

    const titleInput = container.querySelector(
      "[data-testid=\"cockpit-platform-title-input\"]",
    ) as HTMLInputElement;
    expect(titleInput).not.toBeNull();
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      setter?.call(titleInput, "金诺集团智慧能源可视化管理平台");
      titleInput.dispatchEvent(new Event("input", { bubbles: true }));
      titleInput.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await act(async () => {
      (container.querySelector("[data-testid=\"cockpit-save-platform-title-btn\"]") as HTMLButtonElement).click();
    });

    expect(crest?.textContent).toContain("金诺集团智慧能源可视化管理平台");
    localStorage.removeItem("ngx.cockpit.platformTitles.v1");
  });
  it("从单台工况跟踪到 AI 建议并返回，切换资产清空定位", async () => {
    const siteId = "11111111-1111-1111-1111-111111111111";
    const renderSite = (id: string, asset = false) => mount(createElement(CockpitBigScreenHud, {
      role: "tenant", authority: "TENANT_ADMIN",
      sceneMeta: { sceneId: "scene", title: "园区", siteId: id, scopeType: asset ? "asset" : "site" },
    }));
    const click = async (selector: string) => {
      const button = container.querySelector<HTMLButtonElement>(selector);
      expect(button).not.toBeNull();
      await act(async () => { button!.click(); });
    };
    await renderSite(siteId);
    await click('[data-testid="cockpit-menu-monitor"]');
    const advice = Array.from(container.querySelectorAll("button")).find(b => b.textContent === "AI 建议");
    expect(advice).toBeDefined();
    await act(async () => { advice!.click(); });
    expect(container.querySelector('[data-testid="cockpit-stage-ai"]')).not.toBeNull();
    expect(container.textContent).toContain("返回运行监控");
    expect(container.querySelector('[title="清除定位"]')?.textContent).toContain("1# 风冷热泵");
    const back = Array.from(container.querySelectorAll("button")).find(b => b.textContent?.includes("返回运行监控"));
    await act(async () => { back!.click(); });
    expect(container.querySelector('[data-testid="cockpit-stage-monitor"]')).not.toBeNull();
    const other = "55555555-5555-5555-5555-555555555555";
    await renderSite(other, true);
    expect(container.querySelector('[title="清除定位"]')).toBeNull();
    expect(container.textContent).not.toContain("1# 风冷热泵");
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes("scopeType=asset&scopeId=" + other))).toBe(true);
  });

  it("未绑定楼栋不能使用首个可见项目空间的记录", async () => {
    fetchMock.mockClear();
    await mount(createElement(CockpitBigScreenHud, {
      role:"tenant", authority:"TENANT_ADMIN", activeMenu:"alarm",
      sceneMeta: {sceneId:"campus",scopeType:"asset",scopeLabel:"待绑楼栋",siteId:"",title:"园区"},
    }));
    expect(container.textContent).toContain("未绑定有效项目空间");
    expect(fetchMock.mock.calls.some(([u]) => /alarm-events|site-devices|scope-summary|patrol/.test(String(u)))).toBe(false);
  });

  it("模板预览明确要求选择项目空间，不把首个可见项目空间当成已绑定范围", async () => {
    fetchMock.mockClear();
    await mount(createElement(CockpitBigScreenHud, {
      role: "tenant", authority: "TENANT_ADMIN",
      sceneMeta: { sceneId: "tpl-industrial-park-campus", title: "工业园区模板", siteId: "" },
    }));
    await act(async () => {
      container.querySelector<HTMLButtonElement>('[data-testid="cockpit-menu-energy"]')?.click();
    });
    expect(container.querySelector('[data-testid="cockpit-unbound-scene-notice"]')?.textContent)
      .toContain("模板预览，尚未绑定项目空间");
    expect(container.textContent).toContain("选择项目空间查看数据");
    expect(fetchMock.mock.calls.some(([u]) => /alarm-events|site-devices|scope-summary|comprehensive/.test(String(u)))).toBe(false);
  });

  it("只读总览逐页访问不触发写入、主动补算或创建会话", async () => {
    fetchMock.mockClear();
    await mount(createElement(CockpitBigScreenHud, {
      role:"tenant",authority:"TENANT_ADMIN",
      sceneMeta:{ sceneId:"campus", sceneReadonly:true, title:"全院总览", siteId:"11111111-1111-1111-1111-111111111111" },
    }));
    for (const menu of COCKPIT_MENUS.slice(1)) {
      await act(async () => { container.querySelector<HTMLButtonElement>('[data-testid="cockpit-menu-' + menu.key + '"]')!.click(); });
      expect(container.querySelector('[data-testid="cockpit-stage-' + menu.key + '"]')).not.toBeNull();
    }
    const disallowed = fetchMock.mock.calls.filter(([u, init]) => {
      if (/shadow-ledger|health-audit|control\/receipt|ai-harness\/sessions/.test(String(u))) return true;
      return (init?.method || "GET") !== "GET" && !String(u).endsWith("/api/entitiesQuery/find");
    });
    expect(disallowed.map(([u]) => u)).toEqual([]);
  });

});
