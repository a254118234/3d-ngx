import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  SGUE_ASSETS,
  SGUE_CATEGORY_COUNTS,
  SGUE_TOTAL_ASSETS,
  computeSgueDataUrlFingerprint,
  resolveSyncedSgueAssetByDataUrl,
} from "@idt/hmi-core/assets";
import { assetObject } from "@idt/hmi-core/asset-object";
import {
  SGUE_PIPE_STYLE_IDS,
  SGUE_PIPE_STYLES,
  type SgueDeviceObject,
  type SgueGroupObject,
  type SguePipeObject,
} from "@idt/hmi-core/model";
import { buildPipeVisual, pipeObjectPathD } from "@idt/hmi-core/pipeline";
import { parseProjectDetailed, serializeProject } from "@idt/hmi-core/project-json";
import { normalizeSgueAssetUrl } from "@idt/hmi-core/ui-render";

describe("2D scene material alignment & cooling-water-2d contract", () => {
  const publicDir = path.resolve(__dirname, "../../public");
  const syncedSeedPath = path.resolve(publicDir, "seed/cooling-water-2d.json");
  const rawCoolingJsonPath = path.resolve(__dirname, "../../../../冷却水.json");

  it("registers all 180 SGUE_ASSETS (including 13 工艺设备 + 1 workshop background) with zero missing static files", () => {
    expect(SGUE_ASSETS.length).toBeGreaterThanOrEqual(180);
    expect(SGUE_TOTAL_ASSETS).toBe(SGUE_ASSETS.length);
    expect(SGUE_CATEGORY_COUNTS["工艺设备"]).toBeGreaterThanOrEqual(13);

    for (const asset of SGUE_ASSETS) {
      const normalized = normalizeSgueAssetUrl(asset.src);
      expect(normalized.startsWith("/sites/")).toBe(true);
      const diskFile = path.join(publicDir, normalized.replace(/^\/+/, ""));
      expect(fs.existsSync(diskFile)).toBe(true);
    }

    const coolingTower = SGUE_ASSETS.find((a) => a.src === "/sites/equipment/five-fan-cooling-tower.png");
    expect(coolingTower).toBeDefined();
    expect(coolingTower?.category).toBe("工艺设备");
    expect(coolingTower?.kind).toBe("device");

    // Dragging/clicking an equipment asset instantiates a bindable, pipe-snappable SgueDeviceObject
    const placed = assetObject({
      asset: coolingTower!,
      id: "dev-tower-1",
      x: 320,
      y: 180,
      width: 348,
      height: 228,
    });
    expect(placed.kind).toBe("device");
    expect((placed as SgueDeviceObject).role).toBe("process");
    expect((placed as SgueDeviceObject).src).toBe("/sites/equipment/five-fan-cooling-tower.png");
    expect((placed as SgueDeviceObject).contentBounds).toBeDefined();
  });

  it("supports all 4 new upstream 2d-ngx pipe visual styles, {kind,id} group members, and lossless round-trip", async () => {
    for (const [styleId, styleLabel] of [
      ["fresnelArrow", "菲涅尔流光箭头"],
      ["frostedArrow", "磨砂玻璃箭头"],
      ["glassBlock", "玻璃流光块"],
      ["fresnelChevron", "菲涅尔双折箭头"],
    ] as const) {
      expect(SGUE_PIPE_STYLE_IDS).toContain(styleId);
      expect(SGUE_PIPE_STYLES).toContain(styleLabel);
    }

    const rawSeed = JSON.parse(fs.readFileSync(syncedSeedPath, "utf8"));
    const stat = fs.statSync(syncedSeedPath);
    expect(stat.size).toBeLessThan(200 * 1024); // ~60 KB vs 73 MB raw inline JSON

    const parsed = parseProjectDetailed(rawSeed);
    expect(parsed.repairs).toEqual([]);

    const devices = parsed.project.objects.filter((o): o is SgueDeviceObject => o.kind === "device");
    const uiNodes = parsed.project.objects.filter((o): o is SgueDeviceObject => o.kind === "ui");
    const groups = parsed.project.objects.filter((o): o is SgueGroupObject => o.kind === "group");
    const pipes = parsed.project.objects.filter((o): o is SguePipeObject => o.kind === "pipe");
    const animations = parsed.project.objects.filter((o) => o.kind === "animation");

    expect(devices.length).toBe(36);
    expect(uiNodes.length).toBe(1);
    expect(uiNodes[0]?.id).toBe("canvas-background");
    expect(uiNodes[0]?.ui?.src).toBe("/sites/ui-assets/backgrounds/cooling-water-workshop-bg.png");
    expect(groups.length).toBe(1);
    expect(groups[0]?.children.length).toBe(4);
    expect(pipes.length).toBe(37);
    expect(animations.length).toBe(5);
    expect(parsed.project.objects.length).toBe(80);

    // Every single process device references static /sites/... instead of oversized Base64
    for (const dev of devices) {
      expect(dev.src.startsWith("/sites/")).toBe(true);
      expect(dev.name.includes("ChatGPT 图像")).toBe(false);
    }

    // Zero pipe style silent degradation
    const styleCounts = pipes.reduce<Record<string, number>>((acc, p) => {
      const sid = p.style.styleId ?? "classic";
      acc[sid] = (acc[sid] ?? 0) + 1;
      return acc;
    }, {});
    expect(styleCounts).toEqual({
      glassBlock: 16,
      frostedArrow: 10,
      fresnelArrow: 9,
      fresnelChevron: 2,
    });

    // Exact parity with sgue.net (`Nc` & `Kc` in index-CqO-tucS.js): all 37 pipes
    // render crisp solid-color capsule-flow dashes with zero flying chevron arrows,
    // and `buildRenderList` places `group-1796811688341-bk6n` (4 bottom-right red
    // pumps) ABOVE `canvas-background` (index 0) at its exact layerOrder slot.
    for (const pipe of pipes) {
      const d = pipeObjectPathD(pipe, devices);
      expect(d.startsWith("M")).toBe(true);
      const vis = buildPipeVisual(pipe, d);
      expect(vis.arrows.length).toBe(0);
      expect(vis.hasFlow).toBe(true);
      expect(vis.base[0]?.strokeWidth).toBe(pipe.style.width);
      expect(vis.overlay[0]?.strokeWidth).toBeCloseTo(pipe.style.width * 0.55, 5);
    }

    const { buildRenderList } = await import(
      "@/features/hmi-editor/components/useCanvasEditing"
    );
    const renderList = buildRenderList(parsed.project.objects, parsed.project.canvas);
    expect(renderList[0]?.object?.id).toBe("canvas-background");
    const groupIdx = renderList.findIndex((entry) => entry.group?.id === "group-1796811688341-bk6n");
    expect(groupIdx).toBeGreaterThan(0);
    expect(renderList[groupIdx]?.members.map((m) => m.id)).toEqual([
      "8f52854c-fe2b-456a-b7dc-9dce5badf69b",
      "9667fb6e-63c0-411e-a2f1-78074909434d",
      "d2a3a12d-925f-4de9-a225-714870eb7b8f",
      "0c250d98-6990-4def-9a9b-29e741d29a03",
    ]);

    // Round-trip serialization preserves all 80 objects (76 wire entries + 4 expanded group members) and stays compact
    const roundTripped = serializeProject(parsed.project) as { layerOrder?: unknown[] };
    expect(roundTripped.layerOrder?.length).toBe(80);
    expect(JSON.stringify(roundTripped).length).toBeLessThan(200 * 1024);
  });

  it("auto-aligns raw inline Base64 bitmaps on direct browser JSON import via dataUrlFingerprint with zero repairs", () => {
    const sampleDiskFile = path.join(publicDir, "sites/equipment/red-vertical-inline-pump.png");
    const rawBase64 = `data:image/png;base64,${fs.readFileSync(sampleDiskFile).toString("base64")}`;
    const fp = computeSgueDataUrlFingerprint(rawBase64);
    expect(fp).toBeTruthy();

    const matched = resolveSyncedSgueAssetByDataUrl(rawBase64);
    expect(matched?.src).toBe("/sites/equipment/red-vertical-inline-pump.png");

    if (fs.existsSync(rawCoolingJsonPath)) {
      const rawInlineJson = JSON.parse(fs.readFileSync(rawCoolingJsonPath, "utf8"));
      const parsedInline = parseProjectDetailed(rawInlineJson);
      expect(parsedInline.repairs).toEqual([]);
      const inlineDevices = parsedInline.project.objects.filter(
        (o): o is SgueDeviceObject => o.kind === "device",
      );
      const inlineBgs = parsedInline.project.objects.filter(
        (o): o is SgueDeviceObject => o.kind === "ui",
      );
      expect(inlineDevices.length).toBe(36);
      expect(inlineDevices.every((d) => d.src.startsWith("/sites/"))).toBe(true);
      expect(inlineBgs[0]?.ui?.src).toBe("/sites/ui-assets/backgrounds/cooling-water-workshop-bg.png");
    }
  });

  it("binds 100% of the 36 process equipment nodes and 5 cooling-tower fan effects using tb-scada/1.0 EntityAlias + ScadaSymbolBinding", async () => {
    const { parseTbHmiBindingDocument } = await import("@idt/data-adapter");
    const { isUnboundPendingObject } = await import(
      "@/features/hmi-editor/components/lightweightBindingHelper"
    );

    const bindingsPath = path.resolve(publicDir, "seed/cooling-water-2d-bindings.json");
    expect(fs.existsSync(bindingsPath)).toBe(true);

    const rawBindings = JSON.parse(fs.readFileSync(bindingsPath, "utf8"));
    const doc = parseTbHmiBindingDocument(rawBindings);
    expect(doc.schemaVersion).toBe("tb-scada/1.0");
    expect(Object.keys(doc.entityAliases).length).toBe(36);
    expect(Object.keys(doc.symbolBindings).length).toBe(42);

    const parsedScene = parseProjectDetailed(JSON.parse(fs.readFileSync(syncedSeedPath, "utf8")));
    const unbound = parsedScene.project.objects.filter((obj) =>
      isUnboundPendingObject(obj, doc.symbolBindings),
    );
    expect(unbound).toEqual([]);
  });

  it("integrates the 247 curated 2D asset pack items + hvac-light-2d scene (436 total assets) with zero repairs and zero unbound objects", async () => {
    const { parseTbHmiBindingDocument } = await import("@idt/data-adapter");
    const { isUnboundPendingObject } = await import(
      "@/features/hmi-editor/components/lightweightBindingHelper"
    );

    expect(SGUE_TOTAL_ASSETS).toBeGreaterThanOrEqual(436);
    expect(SGUE_CATEGORY_COUNTS["工艺设备"]).toBeGreaterThanOrEqual(248);
    expect(SGUE_CATEGORY_COUNTS["背景"]).toBeGreaterThanOrEqual(36);
    expect(SGUE_CATEGORY_COUNTS["动画素材"]).toBeGreaterThanOrEqual(12);

    const hvacSeedPath = path.resolve(publicDir, "seed/hvac-light-2d.json");
    const hvacBindingsPath = path.resolve(publicDir, "seed/hvac-light-2d-bindings.json");
    expect(fs.existsSync(hvacSeedPath)).toBe(true);
    expect(fs.existsSync(hvacBindingsPath)).toBe(true);
    expect(fs.statSync(hvacSeedPath).size).toBeLessThan(60 * 1024);

    const parsedHvac = parseProjectDetailed(JSON.parse(fs.readFileSync(hvacSeedPath, "utf8")));
    expect(parsedHvac.repairs).toEqual([]);
    const hvacDevices = parsedHvac.project.objects.filter(
      (o): o is SgueDeviceObject => o.kind === "device",
    );
    const hvacAnims = parsedHvac.project.objects.filter((o) => o.kind === "animation");
    expect(hvacDevices.length).toBe(18);
    expect(hvacDevices.every((d) => d.src.startsWith("/sites/"))).toBe(true);
    expect(hvacAnims.length).toBe(16);

    const hvacDoc = parseTbHmiBindingDocument(JSON.parse(fs.readFileSync(hvacBindingsPath, "utf8")));
    expect(Object.keys(hvacDoc.entityAliases).length).toBe(18);
    const unboundHvac = parsedHvac.project.objects.filter((obj) =>
      isUnboundPendingObject(obj, hvacDoc.symbolBindings),
    );
    expect(unboundHvac).toEqual([]);
  });
});
