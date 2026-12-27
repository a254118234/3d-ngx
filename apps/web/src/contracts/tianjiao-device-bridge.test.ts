import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, expect, it, vi } from "vitest";

const bridge = fs.readFileSync(path.resolve(__dirname, "../../public/twin-api-bridge-v3.js"), "utf8");
const section = (from: string, to: string) => {
  const start = bridge.indexOf(from);
  const end = bridge.indexOf(to, start + 1);
  if (start < 0 || end < 0) throw new Error(from);
  return bridge.slice(start, end);
};
const uuid = section("const UUID_STRICT_RE =", ";") + ";";
const dashboard = "7ab70310-ef37-11f1-ab10-4ba0b32640cd";
const basement = "7b24b900-ef37-11f1-ab10-4ba0b32640cd";
const plantId = "f272f000-ef35-11f1-ab10-4ba0b32640cd";
const source = uuid + section("function extractUnitIndexNumber(", "function roleToDeviceType(")
  + section("function classifyGuardDeviceRole(", "function collectSeedSubtreeDeviceIds(")
  + section("async function fetchSceneSiteDevices(", "window.__TB_GET_SEED_TELEMETRY =")
  + "\nbuildRuntimeContextForDashboard";
const id = (n: number) => "00000000-1111-2222-3333-" + String(n).padStart(12, "0");
const unit = (n: number) => ({ id: id(n), label: n + "# 开利风冷热泵", name: "dev-chiller-" + String(n).padStart(3, "0") });
type Binding = { nodeName: string; entityId?: string; hmiRole?: string; hmiIndex?: number; label?: string };

const siteId = "ea4dfa00-ef35-11f1-ab10-4ba0b32640cd";
async function load(numbers: number[], bindings: Binding[] = [], extra: ReturnType<typeof unit>[] = [],
  pageOverride: Record<string, unknown> = {}) {
  const scoped = [...numbers.map(unit), ...extra];
  const cfg = {
    objectBindings: bindings,
    scene3d: { scenes: [{ overlays: [
      { entityId: "dev-chiller-002" }, { entityId: "dev-chiller-009" },
      { entityId: id(52), entityType: "ASSET" }, { entityId: id(55) },
    ] }] },
  };
  const row = { configuration: cfg, customer_id: "c", kind: "instance" };
  const window = {
    __TB_TIANJIAO_CHILLER_MAP: { "dev-chiller-002": id(999) },
    __TB_SEED_TELEMETRY_BY_DASH: {} as Record<string, Record<string, unknown>>,
  };
  const build = vm.runInNewContext(source, {
    window, TIANJIAO_CHILLER_ID: dashboard, SX5H_BASEMENT_ID: basement, DEMO_MULTI_ENERGY_PARK_ID: "other", DEMO_PORTALCAM_GSPLAT_ID: "demo-portal",
    canonicalDashId: String, displayNameOf: String, ensureLivePlatformTopologySynced: async () => {},
    isSameCustomerBridge: () => false, computeSiteGeoWeatherSync: () => ({}),
    resolveScopedDevicesForScope: async () => [], resolveScopedAssetsForScope: async () => [],
    liveCache: { customerIdMap: {}, customerDevices: { c: [...scoped, unit(2)] } },
    DEVICE_CAPABILITIES_BY_TYPE: {},
    tryGuardJson: async (url: string) => url === "/api/energy/site-devices?siteId=" + siteId + "&includeDescendants=true&pageSize=200"
      ? { siteId, includeDescendants: true, totalElements: scoped.length, data: scoped, ...pageOverride } : null,
  });
  const template = { attributes: { techSpec: { modelSpec: "样板机" }, modbus_slave_addr: 73 } };
  const ctx = await build({
    dashboards: { [dashboard]: row },
    devices: { "dev-chiller-003": template, "dev-chiller-001": template },
    tsLatest: { "dev-chiller-003": { water_out_temp: 43 }, [id(3)]: { running: true } },
  }, dashboard);
  return { cfg: row.configuration, map: window.__TB_TIANJIAO_CHILLER_MAP, ctx,
    telemetry: window.__TB_SEED_TELEMETRY_BY_DASH[dashboard] };
}

describe("医院 B1 三维设备映射", () => {
  async function loadPlant(data: ReturnType<typeof unit>[], forbidden = false) {
    const seed = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../../public/seed/tb-visual-seed.json"), "utf8"));
    seed.tsLatest[id(1)] = { power_total: 123 };
    const window = { __TB_SEED_TELEMETRY_BY_DASH: {} as Record<string, unknown> };
    const build = vm.runInNewContext(source, {
      window, TIANJIAO_CHILLER_ID: dashboard, SX5H_BASEMENT_ID: basement, DEMO_MULTI_ENERGY_PARK_ID: "other", DEMO_PORTALCAM_GSPLAT_ID: "demo-portal",
      canonicalDashId: String, displayNameOf: String, ensureLivePlatformTopologySynced: async () => {},
      isSameCustomerBridge: () => false, computeSiteGeoWeatherSync: () => ({}),
      resolveScopedAssetsForScope: async () => [], liveCache: { customerIdMap: {}, customerDevices: { "customer-002": data } },
      DEVICE_CAPABILITIES_BY_TYPE: {}, tryGuardJson: async (url: string) =>
        url === "/api/energy/site-devices?siteId=" + plantId + "&includeDescendants=true&pageSize=200"
          ? { siteId: plantId, includeDescendants: true, forbidden, data, totalElements: data.length } : null,
    });
    const ctx = await build(seed, basement);
    expect(window.__TB_SEED_TELEMETRY_BY_DASH[basement]).toEqual({});
    return ctx;
  }
  it("通过迁移设备名精确解析 32 个机房模型节点，拒绝借用全院电表和环境设备", async () => {
    const seed = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../../public/seed/tb-visual-seed.json"), "utf8"));
    const names = Object.keys(seed.devices).filter(k => k.startsWith("dev-sx5h-") && !/meter|env/.test(k));
    const rows = names.map((name, i) => ({ id: id(i + 1), label: "相同名字", name: "mig-" + name }));
    const ctx = await loadPlant(rows.reverse());
    expect(Object.keys(ctx.devices)).toHaveLength(34);
    expect(ctx.roles.inlet_meter).toHaveLength(0);
    const objects = seed.dashboards[basement].configuration.objectBindings.filter((o: {deviceId?: string}) => o.deviceId);
    expect(objects).toHaveLength(32);
    for (const { deviceId } of objects) {
      const real = ctx.devices[ctx.legacyDeviceIds[deviceId]];
      expect(real.name).toBe("mig-" + deviceId);
      expect(real.controllable).toBe(false);
    }
  });
  it("权限不足、重复名称或只有标签相似时不绑定", async () => {
    const rows = [1, 2].map(n => ({ id: id(n), name: "mig-dev-sx5h-mod-001", label: "模块机 2#" }));
    expect((await loadPlant(rows)).legacyDeviceIds).toEqual({});
    const denied = await loadPlant(rows, true);
    expect(denied.devices).toEqual({});
    expect(denied.legacyDeviceIds).toEqual({});
  });
});

describe("天骄设备点击映射", () => {
  it("PlayCanvas GLB 场景切换丢弃迟到加载，并只给设备根节点建拾取框", () => {
    const engine = fs.readFileSync(path.resolve(__dirname, "../engines/playcanvas3dgsEngine.ts"), "utf8");
    expect(engine).toContain("generation !== this.loadGeneration");
    expect(engine).toContain("asset.unload()");
    expect(engine).toContain("GLB_PICK_ROOT_RE");
    expect(engine).not.toContain('name.startsWith("立式管道离心泵")');
    expect(engine).not.toContain('name.startsWith("PLC控制柜")');
  });

  it("模型编号只定位机组，缺报时不借用模板遥测、铭牌和总线站号", async () => {
    const { ctx, telemetry } = await load([3]);
    const attrs = ctx.devices[id(3)].attributes;
    expect(ctx.devices[id(3)].controllable).toBe(false);
    expect(attrs.nodeName).toBe("3");
    expect(attrs.techSpec?.modelSpec).toBeUndefined();
    expect(attrs.modbus_slave_addr).toBeUndefined();
    expect(telemetry?.[id(3)] ?? {}).toEqual({});
  });
  it("从含下级的项目空间清单恢复九台机组，舍弃失效的机组 UUID", async () => {
    const rows = Array.from({ length: 10 }, (_, i) => ({ id: id(20 + i), label: "冷冻水泵" + i, name: "pump" + i }));
    const { cfg, ctx } = await load([1, 2, 3, 4, 5, 6, 7, 8, 9], [{ nodeName: "3", entityId: id(47) }], rows);
    expect(ctx.roles.heat_pump_units).toHaveLength(9);
    expect(cfg.objectBindings.find(b => b.nodeName === "3")?.entityId).toBe(id(3));
  });
  it.each([{ forbidden: true }, { siteId: "other" }, { hasNext: true }, { truncated: true }])(
    "无权限、项目空间不符或清单不完整时不回退项目设备和模板 %j", async (override) => {
      const { ctx, cfg } = await load([1, 2, 3], [{ nodeName: "1", entityId: id(1) }], [], override);
      expect(ctx.devices).toEqual({});
      expect(cfg.objectBindings).toEqual([]);
    });
  it("乱序九台按机号映射到模型节点，保留自定义设备与项目空间绑定", async () => {
    const manual = { nodeName: "4", entityId: id(4), label: "现场四号" };
    const pump = { nodeName: "水泵", entityId: id(51) };
    const { cfg, ctx } = await load([9, 1, 8, 2, 7, 3, 6, 4, 5], [manual, pump]);
    expect(cfg.objectBindings).toContainEqual(expect.objectContaining(manual));
    expect(cfg.objectBindings).toContainEqual(expect.objectContaining(pump));
    for (let n = 1; n <= 9; n++) {
      const hit = cfg.objectBindings.filter(b => b.nodeName === String(n));
      expect(hit).toHaveLength(1);
      expect(hit[0]?.entityId).toBe(id(n));
      expect(ctx.devices[id(n)].attributes.nodeName).toBe(String(n));
    }
    expect(cfg.scene3d.scenes[0]!.overlays.map(o => o.entityId)).toEqual([id(2), id(9), id(52), id(55)]);
  });
  it("缺号不补项目下其他设备，重复号不自动指定，旧别名不顺延", async () => {
    const other = { ...unit(3), id: id(33) };
    const { cfg, map } = await load([1, 3, 9], [{ nodeName: "9", entityId: "dev-chiller-009" }], [other]);
    expect(map).toEqual({ "dev-chiller-001": id(1), "dev-chiller-009": id(9) });
    expect(cfg.objectBindings.map(b => b.nodeName).sort()).toEqual(["1", "9"]);
    expect(cfg.objectBindings.find(b => b.nodeName === "9")?.entityId).toBe(id(9));
    expect(cfg.scene3d.scenes[0]!.overlays.map(o => o.entityId)).toEqual([id(9), id(52), id(55)]);
  });
  it("同号时只保留明确指定的项目空间设备，不自动选择另一个", async () => {
    const existing = { nodeName: "3", hmiRole: "heat_pump_units", entityId: id(33) };
    const { cfg, ctx } = await load([3], [existing], [{ ...unit(3), id: id(33) }]);
    expect(cfg.objectBindings).toEqual([expect.objectContaining(existing)]);
    expect(ctx.devices[id(33)].id).toBe(id(33));
    expect(ctx.devices[id(3)]).toBeUndefined();
  });
  it("单机查询只接收该设备的未解除记录，错误或无权限时不代入样例", async () => {
    const handler = section('if (p === "/api/energy/alarm-events" && u.searchParams.has("deviceId"))', "await ensureLivePlatformTopologySynced(seed)");
    const fetchPage = vi.fn();
    const query = vm.runInNewContext(uuid + "(async u => {" + handler + "})", {
      p: "/api/energy/alarm-events", tryGuardJson: fetchPage, jsonResponse: (v: unknown) => v,
    });
    const run = (device: string) => query(new URL("https://example.invalid/?deviceId=" + device));
    expect(await run("dev-chiller-002")).toBeNull();
    expect(fetchPage).not.toHaveBeenCalled();
    const page = { tab: "all", data: [{ originatorId: id(1), cleared: false }], totalElements: 1 };
    fetchPage.mockResolvedValue(page);
    expect(await run(id(1))).toEqual(page);
    expect(fetchPage).toHaveBeenCalledWith("/api/energy/alarm-events?tab=all&statusList=ACTIVE&deviceId=" + id(1) + "&page=0&pageSize=5");
    expect(await run(id(2))).toBeNull();
    fetchPage.mockResolvedValue(null);
    expect(await run(id(1))).toBeNull();
  });
  it("tianjiao.glb 1942 节点仅收敛出 13 个根设备标签（9热泵+2循环泵+2电控配电柜），杜绝子构件重复叠标", () => {
    const glbBuf = fs.readFileSync(path.resolve(__dirname, "../../public/models/tianjiao.glb"));
    const jsonLen = glbBuf.readUInt32LE(12);
    const gltf = JSON.parse(glbBuf.subarray(20, 20 + jsonLen).toString("utf8")) as {
      scene?: number;
      scenes: { nodes: number[] }[];
      nodes: { name?: string; mesh?: number; children?: number[] }[];
    };
    const equipSet = new Set<string>();
    const visit = (idx: number, ancEquip: string | null) => {
      const node = gltf.nodes[idx]!;
      const nm = node.name || "";
      let equipKey = ancEquip;
      if ((!equipKey && (/^[1-9]$/.test(nm) || /^立式管道离心泵(?:_\d+)?$/.test(nm) || /^PLC控制柜(?:_\d+)?$/.test(nm))) || nm.startsWith("Bldg_")) {
        equipKey = nm;
      }
      if (node.mesh !== undefined && equipKey) {
        if (equipKey.startsWith("Bldg_") || /^[1-9]$/.test(equipKey) || /^立式管道离心泵(?:_\d+)?$/.test(equipKey) || /^PLC控制柜(?:_\d+)?$/.test(equipKey)) {
          equipSet.add(equipKey);
        }
      }
      for (const c of node.children || []) visit(c, equipKey);
    };
    for (const r of gltf.scenes[gltf.scene ?? 0]!.nodes) visit(r, null);
    expect(Array.from(equipSet).sort()).toEqual([
      "1", "2", "3", "4", "5", "6", "7", "8", "9",
      "PLC控制柜", "PLC控制柜_2", "立式管道离心泵", "立式管道离心泵_2",
    ]);
  });
  it("天骄全站 25 台现场设备（9热泵+2循环泵+8电动蝶阀+2电表+1热量表+2温压/室外传感+1边缘网关）全量注册并接入三维全息双联管控面板", async () => {
    const aux = [
      { id: id(101), name: "天骄科技园-1#变频循环水泵", label: "1#变频循环水泵", controllable: true },
      { id: id(102), name: "天骄科技园-2#变频循环水泵", label: "2#变频循环水泵", controllable: true },
      ...Array.from({ length: 8 }, (_, i) => ({
        id: id(110 + i),
        name: `天骄科技园-${i + 1}#支路电动蝶阀`,
        label: `${i + 1}#支路电动蝶阀`,
        controllable: true,
      })),
      { id: id(121), name: "天骄科技园-1#进线柜多功能电表", label: "1#进线柜多功能电表", controllable: false },
      { id: id(122), name: "天骄科技园-2#进线柜多功能电表", label: "2#进线柜多功能电表", controllable: false },
      { id: id(123), name: "天骄科技园-供暖总管超声波热量表", label: "供暖总管超声波热量表", controllable: false },
      { id: id(131), name: "天骄科技园-供回水总管温压传感器", label: "供回水总管温压传感器", controllable: true },
      { id: id(132), name: "天骄科技园-室外环境温度传感器", label: "室外环境温度传感器", controllable: false },
      { id: id(141), name: "天骄科技园-PLC自控与边缘网关", label: "天骄科技园-PLC自控与边缘网关", controllable: true },
    ];
    const { cfg, ctx } = await load([1, 2, 3, 4, 5, 6, 7, 8, 9], [], aux as ReturnType<typeof unit>[]);
    expect(Object.keys(ctx.devices)).toHaveLength(25);
    expect((cfg as { dataSources?: { realBindings?: unknown[] } }).dataSources?.realBindings).toHaveLength(25);
    expect(ctx.devices[id(131)]?.controllable).toBe(true);
    expect(ctx.devices[id(110)]?.controllable).toBe(true);
    expect(ctx.devices[id(121)]?.controllable).toBe(false);
    expect(ctx.devices[id(132)]?.controllable).toBe(false);

    const html = fs.readFileSync(path.resolve(__dirname, "../../public/twin-visual-v3.html"), "utf8");
    expect(html).toContain('id="tjHoloEquipHud" data-testid="tianjiao-holo-device-hud"');
    expect(html).toContain("function openTianjiaoHoloHud(");
    expect(html).toContain("valve_setpoint_pct");
    expect(html).toContain("/api/energy/control/reset-alarm");
    expect(html).toContain("原厂说明书与故障码");
  });
});
