import { describe, expect, it } from "vitest";
import {
  SX5H_BASEMENT_PLANT_SCENE_SPEC,
  SX5H_REAL_CAMPUS_SCENE_SPEC,
  TIANJIAO_CHILLER_SCENE_SPEC,
  buildEntitiesFromShowcaseSpec,
  buildSyntheticHmiFromShowcaseSpec,
  isShowcaseBuiltinScene,
  resolveDeclarativeShowcaseScene,
} from "./declarative-scenes";
import { GeoAtmosphereController, WEATHER_BY_ID } from "./geo-atmosphere";
import { mergeCustomerSceneRows } from "../../services/scene/customer-scenes";
import { uniqueEntitiesFromParsed } from "../../utils/hmi-entities";

describe("3d-visual authentic showcase scene resolution & Studio HMI synthesis", () => {
  it("resolves Shanxi 5th Hospital campus to sx5h_real_campus.glb with 20 selectable buildings in Studio", () => {
    const spec = resolveDeclarativeShowcaseScene({
      topologyId: "7eb44bf0-ef85-11f1-ab10-4ba0b32640cd",
      sceneName: "医院 · 园区总览",
      glbFileName: "shanxi_5th_hospital.glb",
    });
    expect(spec).toBe(SX5H_REAL_CAMPUS_SCENE_SPEC);
    expect(isShowcaseBuiltinScene(spec)).toBe(true);
    expect(spec.modelUrl).toBe("/models/sx5h_real_campus.glb");
    expect(spec.camera.space).toBe("model");
    expect(spec.campusEnv?.geoSkyEnabled).toBe(true);
    expect(spec.objectBindings.length).toBe(20);

    const hmi = buildSyntheticHmiFromShowcaseSpec(spec);
    const entities = buildEntitiesFromShowcaseSpec(spec);
    expect(uniqueEntitiesFromParsed(hmi).length).toBe(20);
    expect(entities.length).toBe(20);
    expect(hmi.bindables.length).toBeGreaterThanOrEqual(40);
  });

  it("resolves Shanxi 5th Hospital Building #10 underground plant to sx5h_basement_plant.glb with 33 Studio objects", () => {
    const spec = resolveDeclarativeShowcaseScene({
      topologyId: "7b24b900-ef37-11f1-ab10-4ba0b32640cd",
      sceneName: "医院 · 10号楼地下冷热源机房",
    });
    expect(spec).toBe(SX5H_BASEMENT_PLANT_SCENE_SPEC);
    expect(isShowcaseBuiltinScene(spec)).toBe(true);
    expect(spec.modelUrl).toBe("/models/sx5h_basement_plant.glb");
    expect(spec.camera.space).toBe("model");
    expect(spec.equipmentCatalog.length).toBe(32);

    const hmi = buildSyntheticHmiFromShowcaseSpec(spec);
    const entities = buildEntitiesFromShowcaseSpec(spec);
    expect(entities.length).toBe(33);
    expect(uniqueEntitiesFromParsed(hmi).length).toBeGreaterThanOrEqual(33);
    expect(hmi.pipes.length).toBeGreaterThan(20);
  });

  it("resolves Tianjiao strictly to the 9-Carrier-unit chiller scene with normalized camera framing", () => {
    const spec = resolveDeclarativeShowcaseScene({
      topologyId: "7ab70310-ef37-11f1-ab10-4ba0b32640cd",
      sceneName: "天骄科技园 · 风冷热泵冷热机柜组",
      siteName: "天骄科技园",
    });
    expect(spec).toBe(TIANJIAO_CHILLER_SCENE_SPEC);
    expect(isShowcaseBuiltinScene(spec)).toBe(true);
    expect(spec.modelUrl).toBe("/models/tianjiao.glb");
    expect(spec.camera.space).toBe("norm");
    expect(spec.campusEnv).toBeNull();
    const supplyRule = spec.plantEnv?.pipeColorRules?.find((rule: { medium?: string }) => rule.medium === "supply_water");
    expect(supplyRule?.hex).toBe("#3E7CA6");
    expect(spec.plantEnv?.flowLoops?.[0]?.color).toBe("#3E7CA6");
    const heatPumps = spec.equipmentCatalog.filter((e) => e.role === "heat_pump_units");
    expect(heatPumps.length).toBe(9);

    const hmi = buildSyntheticHmiFromShowcaseSpec(spec);
    expect(hmi.devices.length).toBe(13);
  });

  it("keeps Tianjiao visual rules while loading a copied model from COS", () => {
    const spec = resolveDeclarativeShowcaseScene({
      topologyId: "topology-new-tianjiao-copy",
      sceneName: "天骄科技园 · 新架构复刻样板",
      siteName: "天骄科技园",
      glbObjectKey: "topology/site-1/topology-new-tianjiao-copy/tianjiao.glb",
      glbFileName: "tianjiao.glb",
    });
    expect(isShowcaseBuiltinScene(spec)).toBe(true);
    expect(spec.kind).toBe("tianjiao-chiller");
    expect(spec.modelUrl).toBe("/api/energy/topology-assets?objectKey=topology%2Fsite-1%2Ftopology-new-tianjiao-copy%2Ftianjiao.glb");
    expect(spec.plantEnv?.pipeColorRules?.find((rule: { medium?: string }) => rule.medium === "supply_water")?.hex).toBe("#3E7CA6");
  });

  it("uses the external object key for the real Tianjiao topology instead of the static model", () => {
    const spec = resolveDeclarativeShowcaseScene({
      topologyId: "e0fa36b0-04db-11f2-995e-4f5ac42be4fb",
      sceneName: "天骄科技园 · 风冷热泵冷热机柜组",
      glbObjectKey: "topology/site-1/e0fa36b0/model.glb",
      glbFileName: "model.glb",
    });
    expect(spec.kind).toBe("tianjiao-chiller");
    expect(spec.modelUrl).toBe("/api/energy/topology-assets?objectKey=topology%2Fsite-1%2Fe0fa36b0%2Fmodel.glb");
  });

  it("filters out any obsolete Tianjiao campus card from customer scene lists", () => {
    const rows = mergeCustomerSceneRows(
      [
        {
          id: "7a46dc20-ef37-11f1-ab10-4ba0b32640cd",
          name: "天骄科技园 · 园区冷热源总览",
          customerId: "cust-tj",
          siteName: "天骄科技园",
          sceneInstance: true,
        },
        {
          id: "7ab70310-ef37-11f1-ab10-4ba0b32640cd",
          name: "天骄科技园 · 风冷热泵冷热机柜组",
          customerId: "cust-tj",
          siteName: "天骄科技园",
          sceneInstance: true,
        },
      ],
      [],
      "cust-tj",
      true,
    );
    expect(rows.map((r) => r.topologyId)).toEqual(["7ab70310-ef37-11f1-ab10-4ba0b32640cd"]);
  });
});

describe("GeoAtmosphereController day/noon/night & snow/strong-wind presets", () => {
  it("computes distinct daytime, solar noon, and night lighting states", () => {
    const ctrl = new GeoAtmosphereController();
    const day = ctrl.compute({ manualPeriod: "白天", manualWeatherId: "clear", instantSnap: true });
    const noon = ctrl.compute({ manualPeriod: "中午", manualWeatherId: "clear", instantSnap: true });
    const night = ctrl.compute({ manualPeriod: "夜晚", manualWeatherId: "clear", instantSnap: true });

    expect(day.period).toBe("白天");
    expect(noon.period).toBe("中午");
    expect(noon.elDeg).toBeGreaterThanOrEqual(day.elDeg);
    expect(noon.kelvin).toBeGreaterThanOrEqual(5750);
    expect(night.period).toBe("夜晚");
    expect(night.streetLights).toBe(1);
    expect(night.windowLit).toBeGreaterThan(0.5);
  });

  it("supports snowflakes (light_snow / heavy_snow / blizzard) and strong wind streamlines", () => {
    expect(WEATHER_BY_ID.heavy_snow).toBeDefined();
    expect(WEATHER_BY_ID.strong_wind).toBeDefined();
    expect(WEATHER_BY_ID.blizzard).toBeDefined();

    const ctrl = new GeoAtmosphereController();
    const snow = ctrl.compute({ manualPeriod: "白天", manualWeatherId: "heavy_snow", instantSnap: true });
    expect(snow.snow).toBeGreaterThan(0.75);
    expect(snow.snowCover).toBeGreaterThan(0.7);

    const wind = ctrl.compute({ manualPeriod: "白天", manualWeatherId: "strong_wind", instantSnap: true });
    expect(wind.wind).toBeGreaterThan(0.9);
    expect(wind.windStreak).toBeGreaterThan(0.8);
  });
});
