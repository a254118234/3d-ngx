import { describe, expect, it } from "vitest";
import { validateDeclarativeDashboard, type DashboardConfig } from "./schema";

describe("v2 zero-hardcoding semantic-role dashboard schema", () => {
  const baseTemplate: DashboardConfig = {
    schemaVersion: "2.0.0",
    meta: {
      id: "dash-tpl-v2",
      name: "零硬编码测试基线模板",
      kind: "template",
      readonly: true,
      revision: 1,
    },
    scope: {
      siteId: null,
      siteName: null,
      rootAssetId: null,
      regionLabel: "全区总览",
    },
    interfaces: [
      {
        role: "inlet_meter",
        name: "总进线电能表",
        deviceTypes: ["POWER_QUALITY_ANALYZER", "SMART_METER"],
        multi: false,
        required: true,
        blocksCard: true,
      },
      {
        role: "heat_pump_units",
        name: "冷热源主机群",
        deviceTypes: ["HVAC_HEAT_PUMP"],
        multi: true,
        required: false,
        blocksCard: false,
      },
    ],
    runtime: {
      layout: { mode: "grid", cols: 24, rowHeight: 32, width: 1920, height: 1080 },
      dataMode: "real",
      activeSceneId: "scene-park-001",
    },
    dataSources: {
      realBindings: [],
      roleBindings: {},
      demoSnapshotRef: "data/demo_snapshot.json",
      historyWindowMs: 7200000,
      timeOffsetMs: 0,
    },
    scene3d: {
      activeSceneId: "scene-park-001",
      lruMaxScenes: 3,
      scenes: [
        {
          id: "scene-park-001",
          assetId: "template-root",
          name: "园区全景",
          modelType: "glb",
          splatUrl: "",
          modelUrl: "/assets/models/tianjiao_park.glb",
          camera: { position: [0, 28, 48], target: [0, 1.5, 0], fov: 45 },
          spatialProxies: [],
          overlays: [],
        },
      ],
    },
    widgets: [
      {
        id: "w-pq",
        type: "power-quality-overview",
        title: "电能质量与用电总览",
        slot: "left",
        layout: { x: 0, y: 0, w: 6, h: 7, zIndex: 2 },
        dataSourceIds: [],
        roleBindings: ["inlet_meter", "heat_pump_units"],
        props: { showUnbalance: true },
      },
    ],
  };

  it("validates a pure semantic-role template with zero concrete device IDs", () => {
    const res = validateDeclarativeDashboard(baseTemplate);
    expect(res.valid).toBe(true);
    expect(res.errors).toEqual([]);
  });

  it("rejects templates marked writable or containing embedded script fields", () => {
    const broken: DashboardConfig = {
      ...baseTemplate,
      meta: { ...baseTemplate.meta, readonly: false },
      widgets: [
        {
          ...baseTemplate.widgets[0]!,
          props: { onClickJs: "alert(1)" },
        },
      ],
    };
    const res = validateDeclarativeDashboard(broken);
    expect(res.valid).toBe(false);
    expect(res.errors.length).toBeGreaterThanOrEqual(2);
  });
});
