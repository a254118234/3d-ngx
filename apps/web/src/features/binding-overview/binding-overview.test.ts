import { describe, expect, it } from "vitest";
import { modelLabel, summarizeBindingOverview } from "./binding-overview";

const row = {
  topologyId: "t1",
  name: "天骄 · 风冷热泵",
  screenKind: "3d" as const,
  siteName: "天骄科技园",
  rootNames: ["1号机房"],
  hasLocalDraft: false,
  fromPlatform: true,
  modelObjectKey: "builtin-model:/models/tianjiao.glb",
  modelFileName: "tianjiao.glb",
} as never;

describe("binding overview", () => {
  it("按设备去重统计绑定，并汇总卡片与空间映射", () => {
    const summary = summarizeBindingOverview(
      row,
      [
        { id: "b1", sceneEntityId: "n1", deviceId: "d1", deviceName: "1#", telemetryMappings: [], actionMappings: [] },
        { id: "b2", sceneEntityId: "n2", deviceId: "d1", deviceName: "1#", telemetryMappings: [], actionMappings: [] },
      ],
      { widgets: [], spatialMappings: [{}, {}] },
    );
    expect(summary).toMatchObject({ boundDevices: 1, boundObjects: 2, cards: 0, pending: 0, spatialMappings: 2, scope: "1号机房" });
  });

  it("区分原版模型和上传模型", () => {
    expect(modelLabel({ modelObjectKey: "builtin-model:/models/tianjiao.glb", modelFileName: "tianjiao.glb" })).toBe("原版 · tianjiao.glb");
    expect(modelLabel({ modelObjectKey: "topology/a/b/model.glb" })).toBe("已上传 · model.glb");
    expect(modelLabel({})).toBe("未绑定模型");
  });
});
