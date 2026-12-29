import { describe, expect, it } from "vitest";
import {
  extractAuthorizedRuntimeScreens,
  extractSiteLabels,
  resolveDefaultRuntimeSelection,
  RUNTIME_SELECTION_MISSING,
} from "./DefaultRuntimePage";

describe("DefaultRuntimePage scene & site extraction", () => {
  it("filters out non-scene physical topology assets and keeps published 3D sceneInstance & 2D hmi_project sorted campus-first", () => {
    const assets = [
      {
        id: { id: "topo-phys-1" },
        type: "topology",
        name: "物理结构·三相园区·平台演示中心",
        label: "物理结构·生产园区",
        additionalInfo: { demo: true, viewType: "physical" },
      },
      {
        id: { id: "scn-plant-1" },
        type: "topology",
        name: "医院 · 冷热源机房",
        label: "医院 · 冷热源机房",
        additionalInfo: { sceneInstance: true, baseType: "room" },
      },
      {
        id: { id: "hmi-2d-1" },
        type: "hmi_project",
        name: "hmi-sx5h",
        label: "地下冷热源工艺流程图",
        additionalInfo: { description: "冷冻水与冷却水一次系统" },
      },
      {
        id: { id: "scn-campus-1" },
        type: "topology",
        name: "scn-deec4500-医院 · 园区总览",
        label: "医院 · 园区总览",
        additionalInfo: { sceneInstance: true, baseType: "campus" },
      },
      {
        id: { id: "scn-archived" },
        type: "topology",
        name: "旧归档场景",
        additionalInfo: { sceneInstance: true, publishState: "archived" },
      },
      {
        id: { id: "site-1" },
        type: "项目空间",
        name: "三相园区·平台演示中心",
        label: "生产园区",
      },
      {
        id: { id: "site-2" },
        type: "项目空间",
        name: "办公园区·平台演示中心",
        label: "办公园区",
      },
    ];

    const screens = extractAuthorizedRuntimeScreens(assets);
    expect(screens.map((s) => s.id)).toEqual(["scn-campus-1", "scn-plant-1", "hmi-2d-1"]);
    expect(screens[0]?.isCampus).toBe(true);
    expect(screens[0]?.kind).toBe("3d");
    expect(screens[2]?.kind).toBe("2d");

    const sites = extractSiteLabels(assets);
    expect(sites).toEqual(["生产园区", "办公园区"]);
  });

  it("returns empty array when customer only has physical topology and no published 3D/2D scenes (zero hardcoded cross-customer UUID)", () => {
    const demoAssets = [
      {
        id: { id: "8a1bb2e0-f11e-11f1-9546-5545522c0b38" },
        type: "topology",
        name: "物理结构·办公园区·平台演示中心",
        label: "物理结构·办公园区",
        additionalInfo: { demo: true, viewType: "physical" },
      },
    ];
    expect(extractAuthorizedRuntimeScreens(demoAssets)).toEqual([]);
  });

  it("returns missing_selection when the server has no default instead of choosing the first authorized screen", () => {
    const screens = extractAuthorizedRuntimeScreens([
      {
        id: { id: "scene-first" },
        type: "topology",
        label: "第一个场景",
        additionalInfo: { sceneInstance: true },
      },
      {
        id: { id: "scene-second" },
        type: "topology",
        label: "第二个场景",
        additionalInfo: { sceneInstance: true },
      },
    ]);

    expect(resolveDefaultRuntimeSelection(screens, "")).toEqual({
      status: RUNTIME_SELECTION_MISSING,
    });
  });

  it("returns missing_selection when the configured default is no longer authorized", () => {
    const screens = extractAuthorizedRuntimeScreens([
      {
        id: { id: "scene-authorized" },
        type: "topology",
        label: "已授权场景",
        additionalInfo: { sceneInstance: true },
      },
    ]);

    expect(resolveDefaultRuntimeSelection(screens, "scene-removed")).toEqual({
      status: RUNTIME_SELECTION_MISSING,
    });
  });
});
