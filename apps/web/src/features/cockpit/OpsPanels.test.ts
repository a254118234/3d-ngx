// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CockpitFlowProvider, type CockpitFlow } from "./CockpitFlow";
import { CockpitAiPanel, CockpitAlarmPanel, CockpitHomeKpiCard, CockpitMonitorPanel, type CockpitSharedPanelProps } from "./CockpitPanelsOps";
import { deviceEvidence, type OpsRow } from "./OpsEvidence";

const siteId = "ea4dfa00-ef35-11f1-ab10-4ba0b32640cd";
const other = "f272f000-ef35-11f1-ab10-4ba0b32640cd";
const first = "347d7780-f2bb-11f1-bfd6-d7a5a824d1bc";
const second = "11111111-1111-4111-8111-111111111111";
const carrierSecond = "355d5030-f2bb-11f1-bfd6-d7a5a824d1bc";
const alarmId = "22222222-2222-4222-8222-222222222222";
const prescriptionId = "44444444-4444-4444-8444-444444444444";

describe("按授权设备贯通运行、建议、告警和控制反馈", () => {
  let root: Root;
  let node: HTMLDivElement;
  let flow: CockpitFlow;
  let calls: { path: string; qs: URLSearchParams; body?: OpsRow }[];
  let read: (path: string, body?: OpsRow, qs?: URLSearchParams) => unknown;
  let devices: OpsRow[];
  let alarm: OpsRow;
  let mode: OpsRow;
  let providerSite: string;
  let ack = false;
  const button = (text: string) => [...node.querySelectorAll("button")].find(b => b.textContent === text)!;
  const click = (text: string) => act(async () => button(text).click());
  const render = async (component: typeof CockpitMonitorPanel, overrides: Partial<CockpitSharedPanelProps> = {}) =>
    act(async () => root.render(createElement(CockpitFlowProvider, { value: flow }, createElement(component, {
      role: "tenant", allowEnergyControl: true, siteId, sceneId: other, l2Key: "all", ...overrides,
    }))));
  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("confirm", () => true);
    node = document.createElement("div");
    document.body.appendChild(node);
    root = createRoot(node);
    flow = { scopeType: "site", focus: {}, go: vi.fn(), clearFocus: vi.fn(), canVisit: () => true };
    calls = [];
    ack = false;
    providerSite = siteId;
    mode = { ok: true, siteId, canSwitch: true, allowRemoteSwitch: true, eStopActive: false, effectiveMode: "ADVISORY" };
    devices = [{ id: first, siteId, label: "开利 1 号" }, { id: second, siteId, label: "开利 2 号" }];
    alarm = { id: alarmId, originatorId: second, deviceName: "开利 2 号", siteId, type: "出水异常",
      cleared: false, acknowledged: false, actions: { canAck: true, canAssign: true, canClear: true } };
    read = () => undefined;
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      const { pathname: path, searchParams: qs } = new URL(url, "https://example.invalid");
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ path, qs, body });
      const custom = read(path, body, qs);
      if (custom instanceof Response) return custom;
      if (custom !== undefined) return Response.json(custom);
      if (path.endsWith("site-devices")) return Response.json({ siteId: providerSite, includeDescendants: true,
        data: devices, totalElements: devices.length, hasNext: false, truncated: false });
      if (path.endsWith("mode/site")) return Response.json(mode);
      if (path.endsWith("tuning-specs")) return Response.json({ deviceId: qs.get("deviceId"), allowRemoteControl: true,
        contractSource: "LEGACY_INFERRED", specs: [{ key: "water", safeMin: 5, safeMax: 12, label: "供水目标" }] });
      if (path.endsWith("entitiesQuery/find")) return Response.json({ data: devices.map(({ id }) => ({
        entityId: { entityType: "DEVICE", id }, latest: { TIME_SERIES: id === first ? {
          sys_run_state: { ts: Date.now(), value: "5" }, power_total: { ts: Date.now(), value: "0" },
        } : {} },
      })) });
      if (path.endsWith("alarm-events")) return Response.json({ tab: "all", page: 0, totalElements: 1, data: [{ ...alarm, acknowledged: ack }] });
      if (path.endsWith(alarmId)) return Response.json({ ...alarm, acknowledged: ack });
      if (path.endsWith("/ack")) return Response.json({ acknowledged: 1 });
      return Response.json({});
    });
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    node.remove();
    vi.unstubAllGlobals();
  });

  it("空值、旧值、错误与停机分开，过期故障不能覆盖新读数", () => {
    const now = Date.now();
    const evidence = (points?: OpsRow) => deviceEvidence({}, points, now);
    expect(evidence().state).toBe("待核实");
    expect(evidence({}).state).toBe("测点缺报");
    expect(evidence({ running: { ts: now - 91000, value: true } }).state).toBe("已过期");
    expect(evidence({ sys_run_state: { ts: now, value: 1 }, alarm_active: { ts: now - 91000, value: true },
      water_out_temp: { ts: now, value: 0 } })).toMatchObject({ state: "已停机", supply: 0 });
    expect(evidence({ sys_run_state: { ts: now + 6000, value: 5 } }).fresh).toBe(false);
  });

  it("调优白名单按设备读取，空白名单保持为空并与读取错误分开", async () => {
    devices = [
      { id: first, siteId, label: "循环水泵 A", type: "pump" },
      { id: carrierSecond, siteId, label: "循环水泵 B", type: "pump" },
    ];
    read = (path, _body, qs) => {
      if (!path.endsWith("tuning-specs")) return undefined;
      if (qs?.get("deviceId") === first) return { deviceId: first, allowRemoteControl: false, contractSource: "DEVICE_CONTRACT",
        blockedReason: "该设备档案已关闭远程控制", specs: [] };
      if (qs?.get("deviceId") === carrierSecond) return { deviceId: carrierSecond, allowRemoteControl: true, contractSource: "DEVICE_CONTRACT",
        specs: [{ key: "pump_freq_setpoint", safeMin: 35, safeMax: 44, label: "泵频", unit: "Hz" }] };
      return new Response("unavailable", { status: 503 });
    };
    await render(CockpitMonitorPanel, { l2Key: "hvac" });
    expect(node.textContent).toContain("该设备档案已关闭远程控制");
    expect(button("受控实发微调").disabled).toBe(true);
    expect(calls.some(c => c.path.endsWith("tuning-specs") && c.qs.get("deviceId") === first)).toBe(true);

    flow = { ...flow, focus: { deviceId: carrierSecond } };
    await render(CockpitMonitorPanel, { l2Key: "hvac" });
    expect(node.textContent).toContain("泵频");
    expect(node.textContent).not.toContain("未开放连续参数调节能力");
    expect(calls.some(c => c.path.endsWith("tuning-specs") && c.qs.get("deviceId") === carrierSecond)).toBe(true);

    devices = [{ id: first, siteId, label: "循环水泵 A", type: "pump" }];
    flow = { ...flow, focus: { deviceId: first } };
    read = (path, _body, qs) => path.endsWith("tuning-specs") && qs?.get("deviceId") === first
      ? new Response("unavailable", { status: 503 })
      : undefined;
    await render(CockpitMonitorPanel, { l2Key: "hvac" });
    expect(node.textContent).toContain("无法读取该设备调优白名单");
    expect(node.textContent).not.toContain("该设备未开放连续参数调节能力");
  });

  it("天骄暖通仅认 9 台绑定机组，测点缺一个不求和，精准跳转其他档案仍然只读", async () => {
    const carrier = ["347d7780", "355d5030", "360e77c0", "36bbf5d0", "375e2940", "38095d60",
      "38b70280", "395872a0", "3a024730"].map((prefix, i) => ({
        id: prefix + "-f2bb-11f1-bfd6-d7a5a824d1bc", siteId, label: "模块 " + (i + 1),
      }));
      devices = [{ id: second, label: "开利机房电表", siteId }, ...carrier];
    let stale = false;
    read = path => path.endsWith("/find") ? { data: devices.map(({ id }) => ({
      entityId: { entityType: "DEVICE", id }, latest: { TIME_SERIES: {
        sys_run_state: { ts: Date.now(), value: "5" },
        power_total: { ts: Date.now() - (id === first && stale ? 91000 : 0), value: id === first ? 0 : 10 },
      } },
    })) } : undefined;
    await render(CockpitMonitorPanel, { l2Key: "hvac" });
    expect(node.querySelectorAll("tbody tr")).toHaveLength(9);
    expect(node.textContent).not.toContain("开利机房电表");
    expect(node.textContent).toContain("80.0 kW");
    expect(node.textContent).toContain("非关口功率");
    stale = true;
    await click("刷新工况");
    expect(node.textContent).not.toContain("80.0 kW");
    expect(node.textContent).toContain("有效 8 / 9");
    flow = { ...flow, focus: { deviceId: second } };
    await render(CockpitMonitorPanel, { l2Key: "hvac" });
    expect(node.textContent).toContain("开利机房电表");
    expect(button("预演启机")).toBeUndefined();
  });

  it("天骄默认只回放绑定机组，全站切换与精准查看均禁止其他档案处方操作", async () => {
    const rx = { id: prescriptionId, deviceId: second, siteId, status: "pending", title: "未绑定机组建议",
      paramKey: "water", recommendedVal: 8, remoteControllable: true };
    read = path => path.endsWith("/read-only") ? { readOnly: true, snapshotComplete: true,
      foundationIssues: [], prescriptions: [rx] } : undefined;
    await render(CockpitAiPanel, { l2Key: "prescriptions" });
    expect(node.querySelector("progress")?.max).toBe(1);
    expect(node.textContent).not.toContain(rx.title);
    await click("全站档案");
    expect(node.querySelector("progress")?.max).toBe(2);
    expect(node.textContent).toContain(rx.title);
    expect(button("预演").disabled).toBe(true);
    expect(button("驳回").disabled).toBe(true);
    await click("开利机组");
    expect(node.textContent).not.toContain(rx.title);
    flow = { ...flow, focus: { prescriptionId } };
    await render(CockpitAiPanel, { l2Key: "prescriptions" });
    expect(node.textContent).toContain(rx.title);
    expect(button("受控执行").disabled).toBe(true);
    expect(node.textContent).toContain("联调数据，非实测节费");
  });

  it("监控表保留四列，状态独立成签，功率和水温各自携带单位，日期与时间可分行", async () => {
    const now = Date.now();
    read = path => path.endsWith("/find") ? { data: devices.map(({ id }) => ({
      entityId: { entityType: "DEVICE", id }, latest: { TIME_SERIES: {
        sys_run_state: { ts: now, value: "5" },
        power_total: { ts: now, value: "27.7" },
        outlet_water_temp_c: { ts: now, value: "37.1" },
      } },
    })) } : undefined;
    await render(CockpitMonitorPanel, { role: "viewer" });
    const row = node.querySelector<HTMLTableRowElement>("tbody tr[data-row-action]")!;
    expect(row.cells).toHaveLength(4);
    expect(row.cells[1]?.querySelector("span")?.textContent).toBe("运行中");
    const readings = row.cells[2]!.querySelectorAll("span:not([aria-hidden])");
    expect([...readings].map(item => item.textContent)).toEqual(["27.7 kW", "37.1 °C"]);
    const time = row.cells[3]!.querySelector("time")!;
    expect(time.dateTime).toBe(new Date(now).toISOString());
    expect(time.querySelectorAll("span")).toHaveLength(2);
  });

  it("告警与缺报可重叠，设备筛选精确联动，空分类不回退到全站", async () => {
    await render(CockpitMonitorPanel);
    expect(node.textContent).toContain("0.0 kW");
    expect(node.textContent).not.toContain("实时在线");
    await click("异常");
    expect(node.textContent).toContain("测点缺报");
    expect(node.textContent).not.toContain("开利 1 号");
    await click("设备告警");
    expect(flow.go).toHaveBeenCalledWith("alarm", "active", { deviceId: second });
    await click("AI 建议");
    expect(flow.go).toHaveBeenCalledWith("ai", "prescriptions", { deviceId: second });
    await render(CockpitMonitorPanel, { l2Key: "power" });
    expect(node.textContent).toContain("当前分类与筛选下没有设备");
    expect(node.textContent).not.toContain("开利 1 号");
  });

  it("项目空间错配时不发遥测查询，资产按 asset 取汇总，观察员和只读总览无法操作", async () => {
    providerSite = other;
    await render(CockpitMonitorPanel);
    expect(calls.some(c => c.path.endsWith("/find"))).toBe(false);
    expect(node.textContent).toContain("无法核实");
    providerSite = siteId;
    flow = { ...flow, scopeType: "asset", focus: { deviceId: first } };
    await render(CockpitMonitorPanel);
    expect(calls.filter(c => c.path.endsWith("scope-summary")).at(-1)?.qs.get("scopeType")).toBe("asset");
    expect(button("预演启机")).toBeUndefined();
    await click("清除筛选");
    expect(flow.clearFocus).toHaveBeenCalled();
    flow = { ...flow, scopeType: "site" };
    for (const props of [{ sceneReadonly: true }, { role: "viewer" as const }, { role: "operator" as const, allowEnergyControl: false }]) {
      await render(CockpitMonitorPanel, props);
      expect(node.textContent).toContain("当前范围只读");
      expect(node.querySelector("tbody tr[data-row-action]")?.getAttribute("tabindex")).toBe("0");
      for (const action of ["启机", "停机", "微调"]) {
        expect(button("预演" + action)).toBeUndefined();
        expect(button("受控实发" + action)).toBeUndefined();
      }
    }
    expect(calls.some(c => c.body && !c.path.endsWith("/find"))).toBe(false);
  });

  it.each([false, undefined, "true"])("远控授权为 %s 时，禁止启停、设定值调整和预演", async permission => {
    mode.allowRemoteSwitch = permission;
    await render(CockpitMonitorPanel);
    for (const label of ["启机", "停机", "微调"]) {
      expect(button("预演" + label).disabled).toBe(true);
      expect(button("受控实发" + label).disabled).toBe(true);
    }
    expect(calls.some(c => c.path.endsWith("/tune") || c.path.endsWith("/switch"))).toBe(false);
  });

  it("设备预演须检查业务回执和设备身份，实发重新读权限，等待反馈时可按命令号查轨迹", async () => {
    const submit = "/api/energy/control/switch";
    let allowed = false;
    read = (path, body) => path === submit ? {
      ...body, commandId: "cmd-work", ok: allowed, blockedReason: allowed ? undefined : "设备保护锁定",
      receiptState: body?.dryRun ? "simulated" : "transitioning", executedLive: !body?.dryRun,
    } : undefined;
    await render(CockpitMonitorPanel);
    const field = node.querySelector<HTMLInputElement>("input[placeholder*=现场依据]")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, "专项验证");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await click("预演启机");
    expect(node.textContent).toContain("设备保护锁定");
    expect(button("受控实发启机").disabled).toBe(true);
    allowed = true;
    await click("预演启机");
    expect(button("受控实发停机").disabled).toBe(true);
    mode.canSwitch = false;
    await click("受控实发启机");
    expect(calls.some(c => c.path === submit && c.body?.dryRun === false)).toBe(false);
    mode.canSwitch = true;
    await click("预演启机");
    await click("受控实发启机");
    expect(node.textContent).toContain("等待设备反馈");
    expect(calls.filter(c => c.path === submit).at(-1)?.body).toMatchObject({ sceneId: other, deviceId: first, dryRun: false });
    await click("查看本次轨迹");
    expect(flow.go).toHaveBeenCalledWith("log", "control", { deviceId: first, commandId: "cmd-work" });
    expect(calls.some(c => c.path.endsWith("/receipt") || c.path.includes("/rpc/"))).toBe(false);
  });

  it("按当前授权设备精确查下级机房告警，不借用其它设备，也不把 HTTP 成功当作确认", async () => {
    flow = { ...flow, focus: { deviceId: second } };
    await render(CockpitAlarmPanel, { l2Key: "active" });
    const query = calls.find(c => c.path.endsWith("alarm-events"))!.qs;
    expect(query.get("deviceId")).toBe(second);
    expect(query.has("siteId")).toBe(false);
    await click("确认告警");
    expect(node.textContent).toContain("未确认处置结果");
    expect(calls.find(c => c.path.endsWith("/ack"))?.body).toEqual({ ids: [alarmId] });
    alarm.originatorId = first;
    await click("刷新");
    expect(node.textContent).toContain("无法核实当前项目空间");
    expect(button("确认告警")).toBeUndefined();
    flow = { ...flow, focus: { deviceId: other } };
    const count = calls.length;
    await render(CockpitAlarmPanel, { l2Key: "active" });
    expect(calls.slice(count).some(c => c.path.includes("alarm-events"))).toBe(false);
  });

  it("告警详情能力与只读状态均会拦住处置", async () => {
    alarm.actions = { canAck: false, canClear: false, canAssign: false };
    await render(CockpitAlarmPanel, { l2Key: "active" });
    expect(button("确认告警").disabled).toBe(true);
    alarm.actions = { canAck: true, canClear: true, canAssign: true };
    await render(CockpitAlarmPanel, { l2Key: "active", sceneReadonly: true });
    expect(node.textContent).toContain("只读查阅");
    expect(node.textContent).not.toContain("快速处置");
    expect(button("确认告警")).toBeUndefined();
    expect(button("手动清除")).toBeUndefined();
    expect(button("派单指派")).toBeUndefined();
    expect(node.querySelector("tbody tr[data-row-action]")?.getAttribute("tabindex")).toBe("0");
    expect(calls.some(c => c.body)).toBe(false);
  });

  it("AI 仅展示本机建议，缺预演回执不放行，项目建议不会跨站", async () => {
    const rx = { id: prescriptionId, deviceId: first, siteId, status: "pending", title: "本机建议",
      paramKey: "water", recommendedVal: 8, remoteControllable: true };
    flow = { ...flow, focus: { deviceId: first } };
    read = path => path.endsWith("/read-only") ? { readOnly: true, snapshotComplete: true, foundationIssues: [],
      prescriptions: [rx, { ...rx, id: "2", siteId: other, title: "其他项目空间" },
        { ...rx, id: "3", deviceId: second, title: "另一台设备" }] } :
      path.endsWith("/execute") ? { ok: true, prescriptionId, dryRun: true } : undefined;
    await render(CockpitAiPanel, { l2Key: "prescriptions" });
    expect(node.textContent).toContain("本机建议");
    expect(node.textContent).not.toContain("其他项目空间");
    expect(node.textContent).not.toContain("另一台设备");
    await click("预演");
    expect(node.textContent).toContain("未收到匹配的设备预演回执");
    expect(button("受控执行").disabled).toBe(true);
  });

  it("总览不自动生成影子账本，不拿错误项目空间的沙箱结果或默认能效值", async () => {
    read = path => path.endsWith("sandbox") ? { ok: true, siteId: other, summary: { savingKwh: 1234 } } : undefined;
    await render(CockpitAiPanel, { l2Key: "shadow", sceneReadonly: true });
    await render(CockpitAiPanel, { l2Key: "sandbox", sceneReadonly: true });
    expect(node.textContent).not.toContain("1234");
    await act(async () => root.render(createElement(CockpitHomeKpiCard, { siteId, onClose: vi.fn() })));
    expect(node.textContent).toContain("关口电表待核实");
    expect(calls.some(c => c.path.endsWith("/comprehensive"))).toBe(false);
    expect(node.textContent).not.toContain("4.18");
    expect(node.textContent).not.toContain("92%");
    expect(calls.some(c => c.body || c.path.endsWith("shadow-ledger"))).toBe(false);
  });

  it("资产、未绑定、跨站、无当前项目空间授权时均不加载会自动创建频道的会话列表", async () => {
    await render(CockpitAiPanel, { l2Key: "harness", siteId: undefined });
    flow = { ...flow, scopeType: "asset" };
    await render(CockpitAiPanel, { l2Key: "harness" });
    flow = { ...flow, scopeType: "site", sceneMatches: false };
    await render(CockpitAiPanel, { l2Key: "harness" });
    expect(calls).toHaveLength(0);
    mode.canSwitch = false;
    flow = { ...flow, sceneMatches: true };
    await render(CockpitAiPanel, { l2Key: "harness" });
    expect(calls.map(c => c.path)).toEqual(["/api/energy/control/mode/site"]);
    await click("查看巡检建议");
    expect(flow.go).toHaveBeenCalledWith("ai", "prescriptions");
  });
});
