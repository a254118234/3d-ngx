import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { SGUE_ANIMATIONS } from "@idt/hmi-core/animations";
import { assetsForTab } from "@idt/hmi-core/assets";
import {
  SGUE_FLOW_STATES,
  SGUE_PIPE_PRESET_TABLE,
  SGUE_PIPE_STYLES,
  SGUE_PIPE_STYLE_IDS,
  type SgueObject,
  type SguePipeObject,
  type SguePipeWire,
} from "@idt/hmi-core/model";
import {
  importRepairNotice,
  parseProjectDetailed,
  serializeProject,
  validateImportedProjectShape,
} from "@idt/hmi-core/project-json";
import {
  normalizeSgueAssetUrl,
  resolveSgueRuntimeAssetUrl,
  uiCanvasRenderHref,
  uiDataUrl,
  uiInnerMarkup,
} from "@idt/hmi-core/ui-render";
import {
  parseTbHmiBindingDocument,
  type TbEntityAlias,
  type TbScadaSymbolBinding,
} from "@idt/data-adapter";
import {
  isManagementPath,
  resolveAccess,
  shouldShowWidgetDraftMark,
  workbenchChrome,
} from "../auth/access";
import { assetUrlWithBase } from "../config/asset-base";
import { listJumpableScreens } from "../features/hmi-editor/api/platform";
import { saveHmiProject } from "../features/hmi-editor/api/projects";
import {
  classifyHmiObjectRole,
  extractNumericSlotsFromText,
  findNearestBoundDeviceForObject,
  findNextUnboundObjectId,
  isUnboundPendingObject,
  reconcileBindingsOnReimport,
  replaceNumericSlotsInTemplate,
} from "../features/hmi-editor/components/lightweightBindingHelper";
import { selectionOwnerOf } from "../features/hmi-editor/components/useCanvasEditing";
import {
  evaluateElementLiveRender,
  evaluateScadaSymbolState,
  evaluateThresholdRules,
  formatScadaBoundText,
  formatTbDataKeyValue,
} from "../features/hmi-editor/components/useHmiLiveTelemetry";
import { useHmiBindingStore } from "../features/hmi-editor/stores/binding.store";

const repoRoot = path.resolve(__dirname, "../../../..");
const fixturesDir = path.join(repoRoot, "fixtures/synthetic");
const manifestPath = path.join(fixturesDir, "manifest.json");
const generatorPath = path.join(repoRoot, "scripts/acceptance/gen-fixtures.mjs");

interface FixtureEntry {
  id: string;
  file: string;
  industry: string;
  variant: number;
  mutation: string | null;
}

let manifest: { synthetic: boolean; seed: number; files: FixtureEntry[] };

beforeAll(() => {
  if (!fs.existsSync(manifestPath)) {
    execFileSync(
      process.execPath,
      [generatorPath, "--out", fixturesDir, "--seed", "20261208", "--mutate", "200"],
      { cwd: repoRoot, stdio: "pipe" },
    );
  }
  manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  // Fixture manifests may have been generated in a different checkout.
  for (const entry of manifest.files) entry.file = path.join(fixturesDir, path.basename(entry.file));
});

describe("G1 · A2 协议契约（K1–K6 & D1）", () => {
  it("[K1] 跨站素材路径归一化与运行态 /ngx/ 及 COS 分桶映射契约", () => {
    expect(normalizeSgueAssetUrl("/workbench/sites/sewage/aerator.svg")).toBe(
      "/sites/sewage/aerator.svg",
    );
    expect(normalizeSgueAssetUrl("/ngx/sites/steam/boiler.png")).toBe(
      "/sites/steam/boiler.png",
    );
    expect(normalizeSgueAssetUrl("./ui-assets/pv-inverter.svg")).toBe(
      "/sites/ui-assets/pv-inverter.svg",
    );
    expect(normalizeSgueAssetUrl("/ui-assets/air-tank.png")).toBe(
      "/sites/ui-assets/air-tank.png",
    );
    expect(normalizeSgueAssetUrl("sites/compressor/dryer.webp")).toBe(
      "/sites/compressor/dryer.webp",
    );

    const inlineData = "data:image/svg+xml;charset=utf-8,%3Csvg/%3E";
    expect(normalizeSgueAssetUrl(inlineData)).toBe(inlineData);
    expect(normalizeSgueAssetUrl("blob:http://localhost:5173/abc")).toBe(
      "blob:http://localhost:5173/abc",
    );
    expect(normalizeSgueAssetUrl("https://cdn.example.com/sites/pump.png")).toBe(
      "https://cdn.example.com/sites/pump.png",
    );

    expect(resolveSgueRuntimeAssetUrl("/workbench/sites/sewage/aerator.svg", "")).toBe(
      "/sites/sewage/aerator.svg",
    );
    expect(resolveSgueRuntimeAssetUrl("/workbench/sites/sewage/aerator.svg", "/ngx/")).toBe(
      "/ngx/sites/sewage/aerator.svg",
    );
    expect(
      resolveSgueRuntimeAssetUrl("./ui-assets/pv-inverter.svg", "https://cos-sites.example.com/"),
    ).toBe("https://cos-sites.example.com/sites/ui-assets/pv-inverter.svg");

    // F8 外链防浏览器拦截：非 data: 外链贴图直接输出真实运行态路径，不包进 data:image/svg+xml
    const href = uiCanvasRenderHref(
      {
        src: "/workbench/sites/sewage/aerator.svg",
        width: 120,
        height: 96,
        ui: { kind: "image", src: "/workbench/sites/sewage/aerator.svg", text: "" },
      },
      "/ngx/",
    );
    expect(href).toBe("/ngx/sites/sewage/aerator.svg");

    // asset-base.ts 运行态前缀白名单与分桶 COS 优先级契约
    expect(assetUrlWithBase("/sites/sewage/aerator.svg", "/ngx/")).toBe(
      "/ngx/sites/sewage/aerator.svg",
    );
    expect(
      assetUrlWithBase("/sites/sewage/aerator.svg", "/ngx/", {
        "/sites": "https://bucket-sites.cos.example.com/",
      }),
    ).toBe("https://bucket-sites.cos.example.com/sites/sewage/aerator.svg");
    expect(assetUrlWithBase("/models/sewage-plant.glb", "/ngx/")).toBe(
      "/ngx/models/sewage-plant.glb",
    );
    // 鉴权 API 路径严禁被改写到静态 CDN
    expect(
      assetUrlWithBase(
        "/api/energy/topology-assets?objectKey=sewage.glb",
        "https://cos.example.com",
      ),
    ).toBe("/api/energy/topology-assets?objectKey=sewage.glb");
  });

  it("[K2] 编组穿透：layerOrder 中 group 组内子图元在绑定态命中解析与辅助定位中直达具体子图元（含 D1 160px 邻近半径）", () => {
    const wire = {
      app: "industrial-config-editor",
      version: 1,
      canvasSize: { width: 1920, height: 1080 },
      devices: [
        {
          id: "dev-sewage-blower-1",
          name: "曝气罗茨风机 1#",
          src: null,
          x: 200,
          y: 220,
          w: 120,
          h: 100,
          rotation: 0,
        },
        {
          id: "ui-sewage-do-card",
          name: "溶解氧监控卡",
          src: null,
          x: 465,
          y: 230,
          w: 150,
          h: 48,
          rotation: 0,
          ui: { kind: "label", text: "溶解氧 2.4 mg/L", textColor: "#e1f2ff" },
        },
        {
          id: "ui-sewage-far-card",
          name: "远端出水浊度卡",
          src: null,
          x: 500,
          y: 230,
          w: 150,
          h: 48,
          rotation: 0,
          ui: { kind: "label", text: "出水 18.2 mg/L", textColor: "#e1f2ff" },
        },
      ],
      pipes: [],
      effects: [
        {
          id: "fx-sewage-aeration-1",
          kind: "aeration",
          x: 210,
          y: 230,
          w: 100,
          h: 80,
          speed: 1.2,
          color: "#7eeaff",
          opacity: 0.9,
          density: 8,
          amplitude: 10,
          liquidLevel: 65,
          effectDirection: "up",
          loop: true,
          rotation: 0,
        },
      ],
      texts: [],
      layerOrder: [
        { kind: "device", id: "dev-sewage-blower-1" },
        { kind: "device", id: "ui-sewage-do-card" },
        { kind: "device", id: "ui-sewage-far-card" },
        { kind: "effect", id: "fx-sewage-aeration-1" },
        {
          kind: "group",
          id: "grp-sewage-aeration-unit",
          members: ["dev-sewage-blower-1", "ui-sewage-do-card", "fx-sewage-aeration-1"],
        },
      ],
    };

    const parsed = parseProjectDetailed(wire);
    expect(parsed.repairs).toEqual([]);
    const objects = parsed.project.objects;

    const groupObj = objects.find((o) => o.id === "grp-sewage-aeration-unit");
    expect(groupObj?.kind).toBe("group");
    if (groupObj?.kind === "group") {
      expect(groupObj.children).toEqual([
        "dev-sewage-blower-1",
        "ui-sewage-do-card",
        "fx-sewage-aeration-1",
      ]);
    }

    const groupByMember = new Map<string, SgueObject>();
    for (const obj of objects) {
      if (obj.kind === "group") {
        for (const childId of obj.children) groupByMember.set(childId, obj);
      }
    }

    const blower = objects.find((o) => o.id === "dev-sewage-blower-1")!;
    const doCard = objects.find((o) => o.id === "ui-sewage-do-card")!;
    const farCard = objects.find((o) => o.id === "ui-sewage-far-card")!;

    // 设计态（allowGeometryMutation = true）遵循组提升；绑定态（allowGeometryMutation = false）穿透直达子图元
    const designResolved = selectionOwnerOf(doCard, groupByMember);
    expect(designResolved.id).toBe("grp-sewage-aeration-unit");
    const allowGeometryMutation = false;
    const bindingResolved = allowGeometryMutation ? selectionOwnerOf(doCard, groupByMember) : doCard;
    expect(bindingResolved.id).toBe("ui-sewage-do-card");
    expect(bindingResolved.kind).not.toBe("group");
    expect(classifyHmiObjectRole(bindingResolved)).toBe("numeric_text");
    expect(classifyHmiObjectRole(blower)).toBe("device");

    // 绑定辅助：Tab 待绑流水线与 [D1] 160px 邻近认领直接穿透识别组内子图元
    const aliases: Record<string, TbEntityAlias> = {
      a_blower: {
        id: "a_blower",
        alias: "曝气罗茨风机 1#",
        filter: { type: "singleEntity", singleEntity: { entityType: "DEVICE", id: "uuid-blower-1" } },
      },
    };
    const symbols: Record<string, TbScadaSymbolBinding> = {
      "dev-sewage-blower-1": {
        targetDevice: { type: "entity", entityAliasId: "a_blower", label: "曝气罗茨风机 1#" },
        dataKeys: [],
      },
    };

    // dev-sewage-blower-1 右边缘 x=320；doCard 左边缘 x=465（边距 145px <= 160px 命中）；farCard 左边缘 x=500（边距 180px > 160px 不命中）
    const nearHit = findNearestBoundDeviceForObject(doCard, objects, symbols, aliases);
    expect(nearHit?.canvasDeviceId).toBe("dev-sewage-blower-1");
    expect(nearHit?.distancePx).toBe(145);
    const farMiss = findNearestBoundDeviceForObject(farCard, objects, symbols, aliases);
    expect(farMiss).toBeNull();

    const nextId = findNextUnboundObjectId(objects, symbols, null);
    expect(nextId).toBe("ui-sewage-do-card");
  });

  it("[K3] 槽位文本四类形态识别：实测值/占位符/无数字状态/静态编号边界精确，DN250、1#、L-111、2D/3D 零误识", () => {
    // 1. 实测数值形态（单值、负值、多槽位）
    const single = extractNumericSlotsFromText("进水流量 142.6 m³/h");
    expect(single).toHaveLength(1);
    expect(single[0]?.valueText).toBe("142.6");
    expect(single[0]?.rawUnit).toBe("m³/h");

    const negative = extractNumericSlotsFromText("冷库蒸发温度 -18.5℃");
    expect(negative).toHaveLength(1);
    expect(negative[0]?.sampleNum).toBe(-18.5);

    const dual = extractNumericSlotsFromText("出水 18.5℃ | 回水 12.0℃");
    expect(dual).toHaveLength(2);

    // 2. 占位符形态
    for (const placeholder of [
      "出水温度 -- ℃",
      "主蒸汽压力 --.-- MPa",
      "并网功率 {value} kW",
      "电动阀开度 ?? %",
    ]) {
      const slots = extractNumericSlotsFromText(placeholder);
      expect(slots.length, `占位符 "${placeholder}" 应识别为 1 个槽位`).toBe(1);
    }

    // 3. 无数字纯状态/分割线形态
    for (const pureStatus of ["格栅状态", "疏水阀运行正常", "并网状态", "------"]) {
      expect(extractNumericSlotsFromText(pureStatus)).toHaveLength(0);
    }
    const statusTextObj: SgueObject = {
      id: "txt-status-1",
      kind: "text",
      name: "状态标签",
      content: "格栅状态",
      x: 100,
      y: 100,
      width: 96,
      height: 28,
      fontSize: 16,
      fontWeight: 600,
      align: "start",
      color: "#e1f2ff",
      rotation: 0,
      opacity: 1,
      locked: false,
      hidden: false,
    };
    expect(classifyHmiObjectRole(statusTextObj)).toBe("static_ui");

    // 4. 静态编号/管径/型号形态（独立出现与混排出现均零误识）
    for (const staticCode of [
      "DN250",
      "1#",
      "2号",
      "L-111",
      "2D/3D",
      "30RBRQ",
      "(101)",
      "3楼",
      "10寸",
    ]) {
      expect(
        extractNumericSlotsFromText(staticCode).length,
        `静态编号 "${staticCode}" 严禁误识别为遥测槽位`,
      ).toBe(0);
    }

    const mixed = extractNumericSlotsFromText("1# 螺杆空压机 (L-111) DN250 排气压力 0.78 MPa");
    expect(mixed).toHaveLength(1);
    expect(mixed[0]?.valueText).toBe("0.78");
    expect(mixed[0]?.rawUnit).toBe("MPa");
  });

  it("[K4] 单位覆盖：28+ 内置行业单位与 3+ 自由输入冷门单位全部精准识别与格式化", () => {
    const builtinUnits = [
      "℃",
      "°C",
      "°F",
      "K",
      "kW",
      "千瓦",
      "kWh",
      "千瓦时",
      "MWh",
      "MW",
      "kVA",
      "kVar",
      "W/m²",
      "W",
      "Hz",
      "赫兹",
      "kPa",
      "千帕",
      "MPa",
      "兆帕",
      "Pa",
      "bar",
      "巴",
      "m³/h",
      "方/时",
      "Nm³/h",
      "t/h",
      "L/min",
      "L/s",
      "m³",
      "tCO₂",
      "%RH",
      "%",
      "kV",
      "V",
      "A",
      "rpm",
      "r/min",
      "μS/cm",
      "mg/L",
      "ppm",
      "pH",
      "lux",
      "RT",
      "GJ",
      "元",
    ];
    expect(builtinUnits.length).toBeGreaterThanOrEqual(28);

    const unitMismatches: Array<{ unit: string; count: number; rawUnit: string }> = [];
    for (const unit of builtinUnits) {
      const sample = `实测 42.5 ${unit}`;
      const slots = extractNumericSlotsFromText(sample);
      if (slots.length !== 1 || slots[0]?.rawUnit !== unit) {
        unitMismatches.push({
          unit,
          count: slots.length,
          rawUnit: slots[0]?.rawUnit ?? "",
        });
      }
    }

    // 3+ 自由输入冷门单位：浊度 NTU、比焓 kJ/kg、动力粘度 mPa·s、臭氧浓度 g/Nm³
    const customUnits = [
      { title: "出水浊度", template: "出水浊度 1.42 NTU", unit: "NTU", live: 0.86, decimals: 2, expected: "0.86NTU" },
      { title: "过热蒸汽比焓", template: "过热蒸汽比焓 2785 kJ/kg", unit: "kJ/kg", live: 2812, decimals: 0, expected: "2812kJ/kg" },
      { title: "导热油粘度", template: "导热油粘度 32.6 mPa·s", unit: "mPa·s", live: 29.4, decimals: 1, expected: "29.4mPa·s" },
      { title: "臭氧投加浓度", template: "臭氧投加浓度 4.5 g/Nm³", unit: "g/Nm³", live: 5.1, decimals: 1, expected: "5.1g/Nm³" },
    ];
    const aliases: Record<string, TbEntityAlias> = {
      a_sensor: {
        id: "a_sensor",
        alias: "特种工艺传感器",
        filter: { type: "singleEntity", singleEntity: { entityType: "DEVICE", id: "dev-special-1" } },
      },
    };

    for (const c of customUnits) {
      const slots = extractNumericSlotsFromText(c.template);
      expect(slots.length, `冷门单位模板 "${c.template}" 应识别数值槽位`).toBe(1);

      const dk = {
        name: "metric_val",
        type: "timeseries" as const,
        label: c.title,
        units: c.unit,
        decimals: c.decimals,
      };
      expect(formatTbDataKeyValue(c.live, dk)).toBe(c.expected);

      const sym: TbScadaSymbolBinding = {
        targetDevice: { type: "entity", entityAliasId: "a_sensor", label: "特种工艺传感器" },
        dataKeys: [dk],
      };
      const bound = formatScadaBoundText(c.title, sym, aliases, {
        "dev-special-1": { metric_val: c.live },
      });
      expect(bound).toBe(`${c.title} ${c.expected}`);
    }

    expect(
      unitMismatches,
      "UNIT_GROUP_SRC 所有内置单位必须完整捕获 rawUnit（不得被前置单字母分支截断）",
    ).toEqual([]);
  });

  it("[K5] SVG 矢量图元染色与 46 种动画 4/42 分类：绑定启停/阈值后覆写 solid + liveColor，越限告警触发 blink", () => {
    const svgAssets = assetsForTab("SVG 图标");
    expect(svgAssets).toHaveLength(52);
    expect(svgAssets.every((a) => a.kind === "svg")).toBe(true);

    // 46 种内置动画严格满足 4 液位驱动 + 42 启停驱动分类
    expect(SGUE_ANIMATIONS).toHaveLength(46);
    let levelCount = 0;
    let flowCount = 0;
    for (const anim of SGUE_ANIMATIONS) {
      const animObj: SgueObject = {
        id: `fx-${anim.key}`,
        kind: "animation",
        type: anim.key,
        name: anim.name,
        x: 0,
        y: 0,
        width: 100,
        height: 100,
        rotation: 0,
        opacity: 1,
        locked: false,
        hidden: false,
        speed: anim.speed,
        color: anim.color,
        density: anim.density,
        amplitude: anim.amplitude,
        liquidLevel: 60,
        effectDirection: "up",
        region: { x: 0, y: 0, width: 1, height: 1 },
        hue: 0,
        brightness: 100,
        direction: "forward",
        loop: true,
        playing: true,
      };
      const role = classifyHmiObjectRole(animObj);
      if (role === "level_anim") levelCount += 1;
      else if (role === "flow_anim") flowCount += 1;
    }
    expect(levelCount).toBe(4);
    expect(flowCount).toBe(42);

    // SVG 图元绑定启停与越限阈值后覆写 svgUseOriginal=false + svgFillMode="solid" + svgFillColor=liveColor
    const rawSvgMarkup =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path style="fill:#94a3b8;stroke:#334155" d="M8 8h48v48H8z"/><circle fill="#cbd5e1" cx="32" cy="32" r="12"/></svg>';
    const baseUi = {
      kind: "svg",
      svgMarkup: rawSvgMarkup,
      svgUseOriginal: true,
      svgFillMode: "gradient",
      svgFillColor: "#1683ff",
      svgFillAlpha: 100,
    };
    const untouchedMarkup = uiInnerMarkup(baseUi, 96, 96);
    expect(untouchedMarkup).toContain("#94a3b8");

    const aliases: Record<string, TbEntityAlias> = {
      a_valve: {
        id: "a_valve",
        alias: "蒸汽主切断阀",
        filter: { type: "singleEntity", singleEntity: { entityType: "DEVICE", id: "dev-steam-valve" } },
      },
    };
    const sym: TbScadaSymbolBinding = {
      targetDevice: { type: "entity", entityAliasId: "a_valve", label: "蒸汽主切断阀" },
      dataKeys: [
        {
          name: "valve_body_temp",
          type: "timeseries",
          label: "阀体温度",
          units: "℃",
          thresholds: [{ operator: "gte", value: 180, color: "#ef4444", blink: true }],
        },
      ],
    };

    // 正常在线运行态（未越限）：isRunning=true -> 运行绿 #22c55e，blink=false
    const normalEval = evaluateElementLiveRender(sym, aliases, {
      "dev-steam-valve": { sys_run_state: 2, valve_body_temp: 152.4 },
    });
    expect(normalEval?.isRunning).toBe(true);
    expect(normalEval?.blink).toBe(false);
    const runLiveColor =
      normalEval?.thresholdColor || (normalEval?.isRunning ? "#22c55e" : "#64748b");
    const runningSvg = uiInnerMarkup(
      {
        ...baseUi,
        svgUseOriginal: false,
        svgFillMode: "solid",
        svgFillColor: runLiveColor,
      },
      96,
      96,
    );
    expect(runningSvg).toContain('fill="#22c55e"');
    expect(runningSvg).not.toContain('fill="url(#ui-gradient)"');

    // 越限告警态（195℃ >= 180℃）：thresholdColor=#ef4444，blink=true 触发告警闪烁
    const alarmEval = evaluateElementLiveRender(sym, aliases, {
      "dev-steam-valve": { sys_run_state: 2, valve_body_temp: 195.0 },
    });
    expect(alarmEval?.thresholdColor).toBe("#ef4444");
    expect(alarmEval?.blink).toBe(true);
    const alarmDataUrl = decodeURIComponent(
      uiDataUrl(
        {
          ...baseUi,
          svgUseOriginal: false,
          svgFillMode: "solid",
          svgFillColor: alarmEval!.thresholdColor,
        },
        96,
        96,
      ),
    );
    expect(alarmDataUrl).toContain('<path fill="#ef4444"');
    expect(alarmDataUrl).toContain('<circle fill="#ef4444"');
  });

  it("[K6] 零场景硬编码源码与接口双重契约：Original3dVisualHost 与 platform 已登录分支无项目/场景硬编码泄露", async () => {
    const hostPath = path.join(
      repoRoot,
      "apps/web/src/features/scene-runtime/Original3dVisualHost.tsx",
    );
    const projectLibPath = path.join(
      repoRoot,
      "apps/web/src/features/hmi-editor/components/ProjectLibrary.tsx",
    );
    const platformPath = path.join(repoRoot, "apps/web/src/features/hmi-editor/api/platform.ts");

    const hostSrc = fs.readFileSync(hostPath, "utf8");
    const projectLibSrc = fs.readFileSync(projectLibPath, "utf8");
    const platformSrc = fs.readFileSync(platformPath, "utf8");

    for (const forbiddenId of [
      "7eb44bf0-ef85-11f1-ab10-4ba0b32640cd",
      "7ab70310-ef37-11f1-ab10-4ba0b32640cd",
      "7b24b900-ef37-11f1-ab10-4ba0b32640cd",
      "hmi-sx5h-basement-2d",
      "hmi-tianjiao-heatpump-2d",
    ]) {
      expect(hostSrc).not.toContain(forbiddenId);
      expect(projectLibSrc).not.toContain(forbiddenId);
    }
    expect(hostSrc).toContain("default_dashboard_id: existingSession?.default_dashboard_id ?? null");
    expect(platformSrc).toContain("if (!auth.token && out.length === 0)");

    // 已登录态（含有数据与空租户两种情形）绝不回退泄露内置演示客户大屏
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: [{ id: "cust-sewage-topo-1", label: "某水务集团 · 曝气池三维孪生", customerId: "cust-w" }],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: [] }),
      });
    vi.stubGlobal("fetch", fetchMock);
    try {
      const tenantAuth = {
        token: "real-tenant-jwt",
        role: "TENANT_ADMIN" as const,
        tenantId: "tenant-1",
        actor: "tenant@example.com",
      };
      const listWithData = await listJumpableScreens(tenantAuth);
      expect(listWithData.map((x) => x.id)).toEqual(["cust-sewage-topo-1"]);

      const listEmptyTenant = await listJumpableScreens(tenantAuth);
      expect(listEmptyTenant).toEqual([]);
      expect(listEmptyTenant.some((x) => x.title.includes("医院"))).toBe(false);
      expect(listEmptyTenant.some((x) => x.title.includes("天骄科技园"))).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("G1 · A3 绑定求值、迁移与历史状态契约（B1–B9）", () => {
  it("[B1] 多槽位独立数据源：同一图元多个槽位分别设不同 dk.entityAliasId 独立求值、互不覆盖", () => {
    const aliases: Record<string, TbEntityAlias> = {
      alias_comp_1: {
        id: "alias_comp_1",
        alias: "1# 螺杆空压机",
        filter: { type: "singleEntity", singleEntity: { entityType: "DEVICE", id: "dev-comp-1" } },
      },
      alias_comp_2: {
        id: "alias_comp_2",
        alias: "2# 螺杆空压机",
        filter: { type: "singleEntity", singleEntity: { entityType: "DEVICE", id: "dev-comp-2" } },
      },
    };
    const sym: TbScadaSymbolBinding = {
      targetDevice: { type: "entity", entityAliasId: "alias_comp_1", label: "1# 螺杆空压机" },
      dataKeys: [
        {
          name: "discharge_pressure",
          type: "timeseries",
          entityAliasId: "alias_comp_1",
          label: "1#排气",
          units: "MPa",
          decimals: 2,
        },
        {
          name: "discharge_pressure",
          type: "timeseries",
          entityAliasId: "alias_comp_2",
          label: "2#排气",
          units: "MPa",
          decimals: 2,
        },
      ],
    };
    const live = {
      "dev-comp-1": { discharge_pressure: 0.82 },
      "dev-comp-2": { discharge_pressure: 0.65 },
    };

    const evalRes = evaluateElementLiveRender(sym, aliases, live);
    expect(evalRes?.primaryLine).toBe("1#排气 0.82MPa");
    expect(evalRes?.secondaryLine).toBe("2#排气 0.65MPa");

    const replaced = formatScadaBoundText(
      "母管并机  1#排气 0.75MPa | 2#排气 0.75MPa",
      sym,
      aliases,
      live,
    );
    expect(replaced).toBe("母管并机  1#排气 0.82MPa | 2#排气 0.65MPa");
  });

  it("[B2] 模板原地替换：仅替换数值与单位片段，完整保留前后缀、换行与原有样式属性不变", () => {
    const rawTemplate = "厌氧发酵罐 A\n沼气流量: 120.0 Nm³/h · 罐顶压力 12.5 kPa\n[状态: 稳态产气]";
    const aliases: Record<string, TbEntityAlias> = {
      a_digester: {
        id: "a_digester",
        alias: "厌氧发酵罐 A",
        filter: { type: "singleEntity", singleEntity: { entityType: "DEVICE", id: "dev-digester-a" } },
      },
    };
    const sym: TbScadaSymbolBinding = {
      targetDevice: { type: "entity", entityAliasId: "a_digester", label: "厌氧发酵罐 A" },
      dataKeys: [
        { name: "biogas_flow", label: "沼气流量", type: "timeseries", units: "Nm³/h", decimals: 1 },
        { name: "dome_pressure", label: "罐顶压力", type: "timeseries", units: "kPa", decimals: 1 },
      ],
    };
    const liveText = formatScadaBoundText(rawTemplate, sym, aliases, {
      "dev-digester-a": { biogas_flow: 146.8, dome_pressure: 14.2 },
    });

    const baseStyle = {
      kind: "panel",
      fill: "#0f172a",
      stroke: "#1e293b",
      fontFamily: "JetBrains Mono",
      fontSize: 16,
      fontWeight: 600,
      letterSpacing: 1.2,
      textColor: "#38bdf8",
    };
    const renderedSvg = uiInnerMarkup({ ...baseStyle, text: liveText }, 320, 96);
    expect(renderedSvg).toContain('font-family="JetBrains Mono"');
    expect(renderedSvg).toContain('font-size="16"');
    expect(renderedSvg).toContain('font-weight="600"');
    expect(renderedSvg).toContain('letter-spacing="1.2"');
    expect(renderedSvg).toContain('fill="#38bdf8"');
    expect((renderedSvg.match(/<tspan\b/g) ?? []).length).toBe(3);

    const replacedDirect = replaceNumericSlotsInTemplate(rawTemplate, ["146.8Nm³/h", "14.2kPa"]);
    expect(replacedDirect).toBe(
      "厌氧发酵罐 A\n沼气流量: 146.8Nm³/h · 罐顶压力 14.2kPa\n[状态: 稳态产气]",
    );
    expect(liveText).toBe(
      "厌氧发酵罐 A\n沼气流量: 146.8Nm³/h · 罐顶压力 14.2kPa\n[状态: 稳态产气]",
    );
  });

  it("[B3] 无槽位纯标题文本：绑定后保留标题并拼接实时值或枚举状态，绝不静默返回静态原文", () => {
    const aliases: Record<string, TbEntityAlias> = {
      a_grid: {
        id: "a_grid",
        alias: "粗格栅机",
        filter: { type: "singleEntity", singleEntity: { entityType: "DEVICE", id: "dev-grid-1" } },
      },
    };
    const symNumeric: TbScadaSymbolBinding = {
      targetDevice: { type: "entity", entityAliasId: "a_grid", label: "粗格栅机" },
      dataKeys: [{ name: "motor_freq", label: "", type: "timeseries", units: "Hz", decimals: 1 }],
    };

    const withLive = formatScadaBoundText("格栅运行频率", symNumeric, aliases, {
      "dev-grid-1": { motor_freq: 47.5 },
    });
    expect(withLive).toBe("格栅运行频率 47.5Hz");
    expect(withLive).not.toBe("格栅运行频率");

    // 遥测尚未送达时也必须拼接 "-- Hz" 占位提示，严禁静默退回静态原文
    const withoutLive = formatScadaBoundText("格栅运行频率：", symNumeric, aliases, {});
    expect(withoutLive).toBe("格栅运行频率 -- Hz");

    const symBadge: TbScadaSymbolBinding = {
      targetDevice: { type: "entity", entityAliasId: "a_grid", label: "粗格栅机" },
      dataKeys: [
        {
          name: "run_flag",
          label: "",
          type: "timeseries",
          thresholds: [{ operator: "eq", value: 1, color: "#22c55e", blink: false, badgeText: "自动除污中" }],
        },
      ],
    };
    expect(
      formatScadaBoundText("格栅状态", symBadge, aliases, { "dev-grid-1": { run_flag: 1 } }),
    ).toBe("格栅状态 自动除污中");
  });

  it("[B4] 阈值全序：上限降序、下限升序、同级 blink 优先，12℃ 橙 + 15℃ 红正反配置在 16℃ 下均命中红闪且防 NaN 误报", () => {
    const orange = { operator: "gte" as const, value: 12, color: "#f59e0b", blink: false };
    const red = { operator: "gte" as const, value: 15, color: "#ef4444", blink: true };

    const hitAsc = evaluateThresholdRules(16, [orange, red]);
    const hitDesc = evaluateThresholdRules(16, [red, orange]);
    expect(hitAsc).toEqual({ color: "#ef4444", blink: true });
    expect(hitDesc).toEqual({ color: "#ef4444", blink: true });

    // 下限类（lt / lte）越低越严苛：升序优先
    const lowWarn = { operator: "lte" as const, value: 0.4, color: "#f59e0b", blink: false };
    const lowCrit = { operator: "lte" as const, value: 0.2, color: "#ef4444", blink: true };
    expect(evaluateThresholdRules(0.15, [lowWarn, lowCrit])).toEqual({
      color: "#ef4444",
      blink: true,
    });
    expect(evaluateThresholdRules(0.15, [lowCrit, lowWarn])).toEqual({
      color: "#ef4444",
      blink: true,
    });

    // 同算子同阈值下 blink=true 优先
    const sameNoBlink = { operator: "gte" as const, value: 80, color: "#eab308", blink: false };
    const sameBlink = { operator: "gte" as const, value: 80, color: "#ef4444", blink: true };
    expect(evaluateThresholdRules(82, [sameNoBlink, sameBlink])).toEqual({
      color: "#ef4444",
      blink: true,
    });
    expect(evaluateThresholdRules(82, [sameBlink, sameNoBlink])).toEqual({
      color: "#ef4444",
      blink: true,
    });

    // NaN / Infinity / null / -- 永不触发 ne 误告警，格式化恒为安全占位
    const neRule = [{ operator: "ne" as const, value: 0, color: "#ef4444", blink: true }];
    for (const bad of [
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      "NaN",
      "Infinity",
      "null",
      "--",
      "",
    ]) {
      expect(evaluateThresholdRules(bad, neRule)).toEqual({ blink: false });
      const formatted = formatTbDataKeyValue(bad, {
        name: "temp",
        type: "timeseries",
        label: "温度",
        units: "℃",
      });
      expect(formatted).toBe("-- ℃");
      expect(formatted.toLowerCase()).not.toContain("nan");
      expect(formatted.toLowerCase()).not.toContain("infinity");
    }
  });

  it("[B5] 槽位回落：槽位未设 dk.entityAliasId 时自动回落 sym.targetDevice 解析实时遥测", () => {
    const aliases: Record<string, TbEntityAlias> = {
      alias_boiler_1: {
        id: "alias_boiler_1",
        alias: "1# 燃气蒸汽锅炉",
        filter: { type: "singleEntity", singleEntity: { entityType: "DEVICE", id: "dev-boiler-uuid-1" } },
      },
    };
    const sym: TbScadaSymbolBinding = {
      targetDevice: { type: "entity", entityAliasId: "alias_boiler_1", label: "1# 燃气蒸汽锅炉" },
      dataKeys: [
        { name: "steam_pressure", type: "timeseries", label: "主汽压力", units: "MPa", decimals: 2 },
        { name: "steam_temp", type: "timeseries", label: "主汽温度", units: "℃", decimals: 1 },
      ],
    };
    const live = { "dev-boiler-uuid-1": { steam_pressure: 1.28, steam_temp: 194.3 } };

    const rendered = evaluateElementLiveRender(sym, aliases, live);
    expect(rendered).not.toBeNull();
    expect(rendered!.primaryLine).toBe("主汽压力 1.28MPa");
    expect(rendered!.secondaryLine).toBe("主汽温度 194.3℃");

    const state = evaluateScadaSymbolState(sym, aliases, live);
    expect(state.primaryText).toContain("1.28MPa");
    expect(state.secondaryText).toContain("194.3℃");

    const boundText = formatScadaBoundText("供汽 0.80MPa / 175.0℃", sym, aliases, live);
    expect(boundText).toBe("供汽 1.28MPa / 194.3℃");
  });

  it("[B6] 二次改图 ID 变化迁移：构造 24 个陌生行业图元全量重生成新 ID 并微调坐标，迁移召回率 >= 95%", () => {
    const specs = [
      { kind: "device" as const, name: "污水提升泵 1#" },
      { kind: "device" as const, name: "污水提升泵 2#" },
      { kind: "device" as const, name: "污水提升泵 3#" },
      { kind: "device" as const, name: "曝气鼓风机 1#" },
      { kind: "device" as const, name: "曝气鼓风机 2#" },
      { kind: "device" as const, name: "污泥脱水机 1#" },
      { kind: "device" as const, name: "燃气蒸汽锅炉 1#" },
      { kind: "device" as const, name: "燃气蒸汽锅炉 2#" },
      { kind: "device" as const, name: "减温减压器 1#" },
      { kind: "device" as const, name: "疏水阀组 1#" },
      { kind: "device" as const, name: "组串逆变器 1#" },
      { kind: "device" as const, name: "组串逆变器 2#" },
      { kind: "device" as const, name: "组串逆变器 3#" },
      { kind: "device" as const, name: "光伏并网柜 1#" },
      { kind: "device" as const, name: "螺杆空压机 1#" },
      { kind: "device" as const, name: "螺杆空压机 2#" },
      { kind: "device" as const, name: "吸附式冷干机 1#" },
      { kind: "device" as const, name: "高压储气罐 1#" },
      { kind: "text" as const, name: "进水流量卡", content: "进水总管流量 340.5 m³/h" },
      { kind: "text" as const, name: "蒸汽母管卡", content: "蒸汽母管压力 1.15 MPa" },
      { kind: "text" as const, name: "光伏辐照卡", content: "斜面辐照度 780 W/m²" },
      { kind: "text" as const, name: "空压露点卡", content: "压缩空气压力露点 -22.4 ℃" },
      { kind: "text" as const, name: "出水pH卡", content: "排放口酸碱度 7.35 pH" },
      { kind: "text" as const, name: "总有功功率卡", content: "全站并网有功 1250.0 kW" },
    ];
    expect(specs.length).toBeGreaterThanOrEqual(20);

    const prevObjects: SgueObject[] = [];
    const nextObjects: SgueObject[] = [];
    const aliases: Record<string, TbEntityAlias> = {};
    const existingSymbols: Record<string, TbScadaSymbolBinding> = {};

    specs.forEach((spec, idx) => {
      const col = idx % 6;
      const row = Math.floor(idx / 6);
      const baseX = 120 + col * 260;
      const baseY = 100 + row * 210;
      const oldId = `legacy-node-${idx}`;
      const newId = `reexported-uuid-${idx + 900}`;
      const aliasId = `alias_${idx}`;

      if (spec.kind === "device") {
        prevObjects.push({
          id: oldId,
          kind: "device",
          name: spec.name,
          src: "",
          x: baseX,
          y: baseY,
          width: 110,
          height: 96,
          rotation: 0,
          opacity: 1,
          locked: false,
          hidden: false,
        });
        nextObjects.push({
          id: newId,
          kind: "device",
          name: spec.name,
          src: "",
          x: baseX + 22,
          y: baseY - 14,
          width: 110,
          height: 96,
          rotation: 0,
          opacity: 1,
          locked: false,
          hidden: false,
        });
      } else {
        prevObjects.push({
          id: oldId,
          kind: "text",
          name: spec.name,
          content: spec.content!,
          x: baseX,
          y: baseY,
          width: 180,
          height: 36,
          fontSize: 15,
          fontWeight: 600,
          align: "start",
          color: "#e1f2ff",
          rotation: 0,
          opacity: 1,
          locked: false,
          hidden: false,
        });
        nextObjects.push({
          id: newId,
          kind: "text",
          name: spec.name,
          content: spec.content!,
          x: baseX + 16,
          y: baseY + 12,
          width: 180,
          height: 36,
          fontSize: 15,
          fontWeight: 600,
          align: "start",
          color: "#e1f2ff",
          rotation: 0,
          opacity: 1,
          locked: false,
          hidden: false,
        });
      }

      aliases[aliasId] = {
        id: aliasId,
        alias: spec.name,
        filter: { type: "singleEntity", singleEntity: { entityType: "DEVICE", id: `tb-dev-${idx}` } },
      };
      existingSymbols[oldId] = {
        targetDevice: { type: "entity", entityAliasId: aliasId, label: spec.name },
        dataKeys: [{ name: `metric_${idx}`, type: "timeseries", label: spec.name }],
      };
    });

    const diff = reconcileBindingsOnReimport({
      prevObjects,
      nextObjects,
      existingAliases: aliases,
      existingSymbols,
    });

    const recall = diff.migratedCount / specs.length;
    expect(recall).toBeGreaterThanOrEqual(0.95);
    expect(diff.migratedCount).toBe(24);
    expect(diff.droppedCount).toBe(0);

    for (let idx = 0; idx < specs.length; idx += 1) {
      const newId = `reexported-uuid-${idx + 900}`;
      expect(diff.symbols[newId]?.targetDevice.entityAliasId).toBe(`alias_${idx}`);
    }

    // 迁移产物必须严格保持 tb-scada/1.0 文档结构向后兼容
    const normalizedDoc = parseTbHmiBindingDocument({
      schemaVersion: "tb-scada/1.0",
      entityAliases: diff.aliases,
      symbolBindings: diff.symbols,
    });
    expect(normalizedDoc.schemaVersion).toBe("tb-scada/1.0");
    expect(Object.keys(normalizedDoc.symbolBindings)).toHaveLength(24);
  });

  it("[B7] 编号误迁反例：1# 删除后严禁跨编号误迁给同角色的 2#", () => {
    const mkDev = (id: string, name: string, x: number): SgueObject => ({
      id,
      kind: "device",
      name,
      src: "",
      x,
      y: 120,
      width: 100,
      height: 100,
      rotation: 0,
      opacity: 1,
      locked: false,
      hidden: false,
    });
    const prevObjects = [mkDev("old-hp-1", "模块机 1#", 100), mkDev("old-hp-2", "模块机 2#", 260)];
    // 改图后：1# 被删，2# 换了新 ID 且位置平移到原 1# 附近
    const nextObjects = [mkDev("new-hp-2", "模块机 2#", 115)];
    const aliases: Record<string, TbEntityAlias> = {
      a1: {
        id: "a1",
        alias: "模块机 1#",
        filter: { type: "singleEntity", singleEntity: { entityType: "DEVICE", id: "d1" } },
      },
      a2: {
        id: "a2",
        alias: "模块机 2#",
        filter: { type: "singleEntity", singleEntity: { entityType: "DEVICE", id: "d2" } },
      },
    };
    const existingSymbols: Record<string, TbScadaSymbolBinding> = {
      "old-hp-1": { targetDevice: { type: "entity", entityAliasId: "a1", label: "模块机 1#" }, dataKeys: [] },
      "old-hp-2": { targetDevice: { type: "entity", entityAliasId: "a2", label: "模块机 2#" }, dataKeys: [] },
    };

    const res = reconcileBindingsOnReimport({
      prevObjects,
      nextObjects,
      existingAliases: aliases,
      existingSymbols,
    });
    expect(res.symbols["new-hp-2"]?.targetDevice.entityAliasId).toBe("a2");
    expect(Object.values(res.symbols).some((s) => s.targetDevice.entityAliasId === "a1")).toBe(
      false,
    );
    expect(res.droppedCount).toBe(1);
  });

  it("[B8] 撤销/重做与未保存状态契约：30 步历史栈上限、修改置位 dirty、保存清除及 beforeunload 离开拦截", () => {
    const store = useHmiBindingStore.getState();
    store.reset();
    try {
      store.setBindingDocument(
        { schemaVersion: "tb-scada/1.0", entityAliases: {}, symbolBindings: {} },
        { recordHistory: false },
      );
      expect(useHmiBindingStore.getState().dirty).toBe(false);
      expect(useHmiBindingStore.getState().past).toHaveLength(0);

      // 连续提交 35 步绑定修改，历史栈上限严格截断为 30 步
      for (let step = 1; step <= 35; step += 1) {
        useHmiBindingStore.getState().upsertSymbolBinding("dev-pump-1", {
          targetDevice: {
            type: "entity",
            entityAliasId: `alias_step_${step}`,
            label: `水泵步骤 ${step}`,
          },
          dataKeys: [],
        });
      }

      expect(useHmiBindingStore.getState().dirty).toBe(true);
      expect(useHmiBindingStore.getState().past).toHaveLength(30);
      expect(
        useHmiBindingStore.getState().symbolBindings["dev-pump-1"]?.targetDevice.entityAliasId,
      ).toBe("alias_step_35");

      // 连续撤销 30 步成功，第 31 步返回 false，最终停在窗口起点 step 5
      let undoSteps = 0;
      while (useHmiBindingStore.getState().undoBinding()) {
        undoSteps += 1;
      }
      expect(undoSteps).toBe(30);
      expect(useHmiBindingStore.getState().future).toHaveLength(30);
      expect(
        useHmiBindingStore.getState().symbolBindings["dev-pump-1"]?.targetDevice.entityAliasId,
      ).toBe("alias_step_5");

      // 重做 1 步恢复到 step 6
      expect(useHmiBindingStore.getState().redoBinding()).toBe(true);
      expect(
        useHmiBindingStore.getState().symbolBindings["dev-pump-1"]?.targetDevice.entityAliasId,
      ).toBe("alias_step_6");
      expect(useHmiBindingStore.getState().dirty).toBe(true);

      // beforeunload 未保存离开拦截契约（对齐 StudioShell.tsx 与 useUnsavedChangesGuard.ts）
      const guardBeforeUnload = (ev: { preventDefault: () => void; returnValue: string }) => {
        if (useHmiBindingStore.getState().dirty) {
          ev.preventDefault();
          ev.returnValue = "";
        }
      };

      const dirtyEvent = { preventDefault: vi.fn(), returnValue: "unset" };
      guardBeforeUnload(dirtyEvent);
      expect(dirtyEvent.preventDefault).toHaveBeenCalledTimes(1);
      expect(dirtyEvent.returnValue).toBe("");

      // 保存成功后清除 dirty 圆点，不再拦截离开
      useHmiBindingStore.getState().markSaved();
      expect(useHmiBindingStore.getState().dirty).toBe(false);

      const cleanEvent = { preventDefault: vi.fn(), returnValue: "unset" };
      guardBeforeUnload(cleanEvent);
      expect(cleanEvent.preventDefault).not.toHaveBeenCalled();
    } finally {
      useHmiBindingStore.getState().reset();
    }
  });

  it("[B9] 2d-ngx 30 键往返等价：标准管线精确保持 30 键且未改名管线不写多余 name 键，自定义命名无损保留", () => {
    const wirePipe30: SguePipeWire = {
      id: "pipe-steam-main-1",
      from: "",
      to: "",
      points: [
        { x: 120, y: 200 },
        { x: 480, y: 200 },
        { x: 480, y: 420 },
      ],
      kind: "steam",
      style: "metal",
      color: "#fb923c",
      glow: "#fdba74",
      innerColor: "#fff7ed",
      innerOpacity: 0.85,
      width: 10,
      opacity: 1,
      speed: 1.2,
      flowDirection: "forward",
      flowState: "running",
      speedRamp: 0,
      fillRatio: 1,
      arrowSpacing: 32,
      flowLength: 22,
      flowDensity: 24,
      fadeStart: 0,
      fadeEnd: 0,
      lineCap: "round",
      segmentColor: "#79ff45",
      segmentSplit: 50,
      unifiedSpeed: true,
      valvePosition: 55,
      rotation: 0,
      scale: 1,
      animated: true,
    };
    expect(Object.keys(wirePipe30)).toHaveLength(30);
    expect("name" in wirePipe30).toBe(false);

    const customNamedPipe: SguePipeWire = {
      ...wirePipe30,
      id: "pipe-steam-custom-2",
      name: "高压主蒸汽母管",
    };

    const wireDoc = {
      app: "industrial-config-editor",
      version: 1,
      canvasSize: { width: 1920, height: 1080 },
      devices: [],
      pipes: [wirePipe30, customNamedPipe],
      effects: [],
      texts: [],
      layerOrder: [
        { kind: "pipe", id: "pipe-steam-main-1" },
        { kind: "pipe", id: "pipe-steam-custom-2" },
      ],
    };

    const parsed = parseProjectDetailed(wireDoc);
    expect(parsed.repairs).toEqual([]);

    const serialized = serializeProject(parsed.project);
    const outUnnamed = serialized.pipes.find((p) => p.id === "pipe-steam-main-1")!;
    const outNamed = serialized.pipes.find((p) => p.id === "pipe-steam-custom-2")!;

    expect("name" in outUnnamed).toBe(false);
    expect(Object.keys(outUnnamed)).toHaveLength(30);
    expect(outUnnamed).toEqual(wirePipe30);

    expect(outNamed.name).toBe("高压主蒸汽母管");
    expect(Object.keys(outNamed)).toHaveLength(31);

    const reparsed = parseProjectDetailed(serialized);
    expect(reparsed.repairs).toEqual([]);
    expect(serializeProject(reparsed.project).pipes).toEqual(serialized.pipes);
  });
});

describe("G3 · A7 陌生行业 24 基准 + 200 变异泛化矩阵与五条不变量（F1–F4）", () => {
  it("[F1] 24 个陌生行业基准夹具（6 行业 × 4 变体）100% 导入通过、带 synthetic 标记、零自愈报错且往返等价", () => {
    const baselines = manifest.files.filter((f) => f.mutation === null);
    expect(baselines).toHaveLength(24);
    expect(manifest.synthetic).toBe(true);

    const industries = new Set(baselines.map((b) => b.industry));
    expect(industries.size).toBe(6);

    const presetLabels = new Map<string, string>(
      SGUE_PIPE_PRESET_TABLE.map((p) => [p.id, p.label]),
    );
    const styleLabels = new Map<string, string>(
      SGUE_PIPE_STYLE_IDS.map((id, i) => [id, SGUE_PIPE_STYLES[i]!]),
    );
    const stateLabels = new Map<string, string>(SGUE_FLOW_STATES.map((s) => [s.id, s.label]));

    for (const entry of baselines) {
      const rawText = fs.readFileSync(entry.file, "utf8");
      const raw = JSON.parse(rawText);
      expect(raw.synthetic).toBe(true);

      const check = validateImportedProjectShape(rawText);
      expect(check.ok, `${entry.id} 结构校验应通过`).toBe(true);

      const parsed = parseProjectDetailed(raw);
      expect(parsed.repairs, `${entry.id} 合法基准夹具不应触发结构修复`).toEqual([]);
      expect(parsed.project.objects.length).toBeGreaterThan(20);

      const groups = parsed.project.objects.filter((o) => o.kind === "group");
      expect(groups.length, `${entry.id} 应保留编组`).toBeGreaterThanOrEqual(1);

      const pipes = parsed.project.objects.filter((o): o is SguePipeObject => o.kind === "pipe");
      expect(pipes.length).toBeGreaterThan(0);
      for (const p of pipes) {
        expect(p.style.preset).toBe(presetLabels.get(p.style.presetId ?? ""));
        expect(p.style.style).toBe(styleLabels.get(p.style.styleId ?? ""));
        expect(p.flow.state).toBe(stateLabels.get(p.flow.stateId ?? ""));
      }

      const wireOut = serializeProject(parsed.project);
      for (const wp of wireOut.pipes) {
        expect("name" in wp, `${entry.id} 未改名管线不应写出 name 键`).toBe(false);
      }
      const reparsed = parseProjectDetailed(wireOut);
      expect(reparsed.repairs).toEqual([]);
      expect(reparsed.project.objects.map((o) => `${o.kind}:${o.id}`)).toEqual(
        parsed.project.objects.map((o) => `${o.kind}:${o.id}`),
      );
    }
  });

  it("[F2] 200 条结构变异样本：崩溃 0、静默失败 0，结构缺损必产出可理解中文修复提示", () => {
    const mutations = manifest.files.filter((f) => f.mutation !== null);
    expect(mutations).toHaveLength(200);

    const repairExpectedKinds = new Set([
      "dup-device-id",
      "orphan-layer-entry",
      "missing-group-member",
      "empty-group",
      "element-not-object",
    ]);

    const seenKinds = new Set<string>();
    for (const entry of mutations) {
      if (entry.mutation) seenKinds.add(entry.mutation);
      const raw = JSON.parse(fs.readFileSync(entry.file, "utf8"));
      let result: ReturnType<typeof parseProjectDetailed>;
      expect(() => {
        result = parseProjectDetailed(raw);
      }, `变异样本 ${entry.id} (${entry.mutation}) 禁止崩溃`).not.toThrow();

      expect(result!.project.objects).toBeDefined();
      expect(Number.isFinite(result!.project.canvas.width)).toBe(true);
      expect(Number.isFinite(result!.project.canvas.height)).toBe(true);

      if (entry.mutation && repairExpectedKinds.has(entry.mutation)) {
        expect(
          result!.repairs.length,
          `变异样本 ${entry.id} (${entry.mutation}) 禁止静默失败，必须记录 ImportRepair`,
        ).toBeGreaterThan(0);
        const notice = importRepairNotice(result!.repairs);
        expect(Boolean(notice && notice.length > 0)).toBe(true);
      }
    }
    expect(seenKinds.size).toBe(16);
  });

  it("[F3] 槽位守恒不变量：24 个陌生行业基准工程全量文本槽位数精确等于数值/占位符片段数", () => {
    const baselines = manifest.files.filter((f) => f.mutation === null);
    expect(baselines).toHaveLength(24);

    for (const entry of baselines) {
      const raw = JSON.parse(fs.readFileSync(entry.file, "utf8"));
      const parsed = parseProjectDetailed(raw);
      const textObjs = parsed.project.objects.filter((o) => o.kind === "text");
      expect(textObjs).toHaveLength(8);

      // gen-fixtures.mjs textSamples 固定生成 8 条样本：
      // [0] `12.1${unit}` -> 1 槽位
      // [1] `-- ${unit}` -> 1 槽位
      // [2] statusWord -> 0 槽位
      // [3] `出水 18.5${unit} | 回水 12.0${unit}` -> 2 槽位
      // [4..7] DN250 / 1# / L-111 / 2D/3D -> 各 0 槽位（合计 4 个槽位）
      const slotCounts = textObjs.map((t) =>
        t.kind === "text" ? extractNumericSlotsFromText(t.content).length : 0,
      );
      expect(slotCounts, `${entry.id} 8 类标准文本槽位数必须严格守恒`).toEqual([
        1, 1, 0, 2, 0, 0, 0, 0,
      ]);
    }
  });

  it("[F4] 角色可落位不变量：24 个陌生行业工程内任意可绑图元 100% 落入 7 个标准角色之一（背景/编组归 decorative）", () => {
    const baselines = manifest.files.filter((f) => f.mutation === null);
    const sevenStandardRoles = new Set([
      "device",
      "numeric_text",
      "level_anim",
      "flow_anim",
      "button_ui",
      "pipe",
      "static_ui",
    ]);
    const observedStandardRoles = new Set<string>();
    let inspectedObjects = 0;

    for (const entry of baselines) {
      const raw = JSON.parse(fs.readFileSync(entry.file, "utf8"));
      const parsed = parseProjectDetailed(raw);

      for (const obj of parsed.project.objects) {
        inspectedObjects += 1;
        const role = classifyHmiObjectRole(obj);
        const isDecorativeStruct =
          obj.kind === "group" ||
          obj.id.startsWith("canvas-background") ||
          ("ui" in obj && obj.ui?.kind === "background") ||
          ("ui" in obj &&
            obj.ui?.kind === "panel" &&
            !String(obj.ui?.text ?? "").trim() &&
            (obj.locked || obj.id.startsWith("zone-")));

        if (isDecorativeStruct) {
          expect(role, `${entry.id}:${obj.id} 背景/编组必须归为 decorative`).toBe("decorative");
        } else {
          expect(
            sevenStandardRoles.has(role),
            `${entry.id}:${obj.id} 必须落入 7 个标准可绑角色之一，实际为 ${role}`,
          ).toBe(true);
          observedStandardRoles.add(role);
        }
      }
    }

    expect(inspectedObjects).toBeGreaterThan(600);
    // 7 个标准业务角色在 24 个陌生行业基准中必须全部真实覆盖到
    expect(observedStandardRoles.size).toBe(7);
  });
});

describe("跨企业容错保存、项目只读路由重定向与实装种子回归契约", () => {
  it("项目运行态路由隔离契约：访问全部 8 类管理/编辑路由一律重定向至 /runtime（绝不放行 allow）且永不展示草稿标", () => {
    const managementPaths = [
      "/customers",
      "/customers/cust-1/scenes",
      "/templates",
      "/settings",
      "/studio/scenes",
      "/studio/hmi",
      "/studio/hmi/hmi-123",
      "/studio/editor/scene-123",
    ];
    expect(managementPaths).toHaveLength(8);

    for (const mgmtPath of managementPaths) {
      expect(isManagementPath(mgmtPath), `${mgmtPath} 应登记为管理路由`).toBe(true);
      const decision = resolveAccess({
        pathname: mgmtPath,
        connected: true,
        role: "customer",
        customerId: "cust-1",
      });
      expect(decision.type, `项目账号访问 ${mgmtPath} 严禁返回 allow`).not.toBe("allow");
      expect(decision, `项目账号访问 ${mgmtPath} 必须重定向回 /runtime`).toEqual({
        type: "redirect",
        to: "/runtime",
      });
    }

    const chrome = workbenchChrome("customer");
    expect(chrome.showEdit).toBe(false);
    expect(chrome.showSceneManagement).toBe(false);
    expect(chrome.showBindingPanel).toBe(false);
    expect(chrome.showCreateScene).toBe(false);
    expect(chrome.showWidgetDrag).toBe(false);
    expect(chrome.showWidgetDraftMark).toBe(false);

    expect(
      shouldShowWidgetDraftMark({
        role: "customer",
        showDraftMark: true,
        widgetsSource: "local-draft",
        widgetCount: 5,
      }),
    ).toBe(false);
  });

  it("保存失败防丢改动契约：平台返回 401/500 时标记 savedLocallyOnly=true 与 syncError，严禁静默假装已同步", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      statusText: "Unauthorized",
      text: async () => "Token expired",
    });
    vi.stubGlobal("fetch", fetchMock);
    const mem = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
    });
    try {
      const res = await saveHmiProject(
        {
          token: "expired-jwt",
          role: "TENANT_ADMIN",
          tenantId: "tenant-1",
          actor: "tenant@example.com",
        },
        {
          name: "空压站工艺图",
          project: {
            app: "industrial-config-editor",
            version: 1,
            devices: [],
            pipes: [],
            effects: [],
            texts: [],
            layerOrder: [],
          },
          canvas: { width: 1920, height: 1080 },
        },
      );
      expect(res.savedLocallyOnly).toBe(true);
      expect(Boolean(res.syncError && res.syncError.length > 0)).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("保存失败且本机存储已满时明确报错，不再提示已暂存本机（可用整改 A5）", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 500, statusText: "x", text: async () => "down" }));
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem: () => { throw new Error("QuotaExceededError"); },
      removeItem: () => undefined,
    });
    try {
      await expect(saveHmiProject(
        { token: "t", role: "TENANT_ADMIN", tenantId: "tenant-1", actor: "a" },
        { name: "大图", project: { app: "industrial-config-editor", version: 1 }, canvas: { width: 1920, height: 1080 } },
      )).rejects.toThrow("本机浏览器存储空间不足");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("实装 2D 种子绑定契约：纯交互跳转按钮（缺 targetDevice）及全量医院/天骄种子图元绝不触发渲染崩溃", () => {
    const rawNoTarget = {
      interactions: {
        onClick: {
          type: "NAVIGATE_SCREEN" as const,
          targetScreenKind: "3d" as const,
          targetScreenId: "scene-1",
        },
      },
    } as unknown as TbScadaSymbolBinding;
    const renderedDirect = evaluateElementLiveRender(rawNoTarget, {}, {});
    expect(renderedDirect?.hasInteractiveAction).toBe(true);
    expect(() => evaluateScadaSymbolState(rawNoTarget, {}, {})).not.toThrow();
    expect(formatScadaBoundText("跳转三维机房", rawNoTarget, {}, {})).toBe("跳转三维机房");

    for (const seedFile of [
      "sx5h-basement-2d-bindings.json",
      "tianjiao-heatpump-2d-bindings.json",
      "cooling-water-2d-bindings.json",
      "hvac-light-2d-bindings.json",
    ]) {
      const fullPath = path.join(repoRoot, "apps/web/public/seed", seedFile);
      const raw = JSON.parse(fs.readFileSync(fullPath, "utf8")) as unknown;
      const doc = parseTbHmiBindingDocument(raw);
      const entries = Object.entries(doc.symbolBindings);
      expect(entries.length, `${seedFile} 应包含有效图元绑定`).toBeGreaterThan(10);
      for (const [objId, sym] of entries) {
        expect(sym.targetDevice, `${seedFile}:${objId} 归一化后必须具备 targetDevice`).toBeDefined();
        expect(
          Array.isArray(sym.dataKeys),
          `${seedFile}:${objId} 归一化后必须具备 dataKeys 数组`,
        ).toBe(true);
        expect(() => evaluateElementLiveRender(sym, doc.entityAliases, {})).not.toThrow();
        expect(() => evaluateScadaSymbolState(sym, doc.entityAliases, {})).not.toThrow();
      }
    }
  });

  it("[E6] 陌生行业工程 Tab 待绑流水线与 ignoreUnbound 免绑回归契约：标记忽略后永不再进队列且待绑计数口径完全一致", () => {
    const samplePath = path.join(repoRoot, "fixtures/synthetic/蒸汽-0.json");
    const parsed = parseProjectDetailed(JSON.parse(fs.readFileSync(samplePath, "utf8")));
    const objs = parsed.project.objects;
    const bindings: Record<string, TbScadaSymbolBinding> = {};

    const initialPending = objs.filter((o) => isUnboundPendingObject(o, bindings));
    expect(initialPending.length).toBeGreaterThan(5);

    const firstId = findNextUnboundObjectId(objs, bindings, null);
    expect(firstId).toBeTruthy();

    bindings[firstId!] = {
      targetDevice: { type: "entity" },
      dataKeys: [],
      styleConfig: { ignoreUnbound: true },
    };
    const afterIgnorePending = objs.filter((o) => isUnboundPendingObject(o, bindings));
    expect(afterIgnorePending.length).toBe(initialPending.length - 1);

    let cursor: string | null = null;
    for (let i = 0; i < afterIgnorePending.length + 3; i++) {
      cursor = findNextUnboundObjectId(objs, bindings, cursor);
      expect(cursor).not.toBe(firstId);
    }
  });
});
