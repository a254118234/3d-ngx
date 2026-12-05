import { describe, expect, it } from "vitest";
import {
  deviceBindingToTbScada,
  isTargetDeviceValid,
  parseTbHmiBindingDocument,
  resolveTbEntityAlias,
  resolveTbTargetEntity,
  sceneDataSourceToTbAlias,
  tbScadaToDeviceBinding,
  type CandidatePlatformEntity,
  type TbEntityAlias,
} from "./tb-scada-binding";

const CANDIDATES: CandidatePlatformEntity[] = [
  {
    id: "gw-001",
    entityType: "DEVICE",
    name: "天骄科技园-边缘网关",
    label: "边缘采集网关",
    type: "边缘采集网关",
  },
  {
    id: "hp-001",
    entityType: "DEVICE",
    name: "天骄科技园-1#风冷热泵",
    label: "1# 开利风冷热泵",
    type: "风冷热泵机组",
  },
  {
    id: "hp-002",
    entityType: "DEVICE",
    name: "天骄科技园-2#风冷热泵",
    label: "2# 开利风冷热泵",
    type: "风冷热泵机组",
  },
];

describe("ThingsBoard 4.4 标准 SCADA / 数字孪生统一绑定契约", () => {
  it("支持 singleEntity 与 deviceType 两类 EntityAlias 解析", () => {
    const singleAlias: TbEntityAlias = {
      id: "unit_1",
      alias: "1# 开利模块机",
      filter: {
        type: "singleEntity",
        singleEntity: { entityType: "DEVICE", id: "hp-001" },
      },
    };
    const typeAlias: TbEntityAlias = {
      id: "all_heat_pumps",
      alias: "全部风冷热泵",
      filter: {
        type: "deviceType",
        resolveMultiple: true,
        deviceTypes: ["风冷热泵机组"],
      },
    };

    expect(resolveTbEntityAlias(singleAlias, CANDIDATES).map((e) => e.id)).toEqual(["hp-001"]);
    expect(resolveTbEntityAlias(typeAlias, CANDIDATES).map((e) => e.id)).toEqual([
      "hp-001",
      "hp-002",
    ]);
  });

  it("TargetDevice 同时支持直指设备(device)与引用别名(entity)", () => {
    const aliases: Record<string, TbEntityAlias> = {
      unit_1: {
        id: "unit_1",
        alias: "1# 开利模块机",
        filter: {
          type: "singleEntity",
          singleEntity: { entityType: "DEVICE", id: "hp-001" },
        },
      },
    };

    expect(isTargetDeviceValid({ type: "device", deviceId: "gw-001" })).toBe(true);
    expect(isTargetDeviceValid({ type: "entity", entityAliasId: "unit_1" })).toBe(true);
    expect(isTargetDeviceValid({ type: "entity", entityAliasId: "" })).toBe(false);

    expect(resolveTbTargetEntity({ type: "device", deviceId: "gw-001" }, aliases, CANDIDATES)?.id).toBe("gw-001");
    expect(resolveTbTargetEntity({ type: "entity", entityAliasId: "unit_1" }, aliases, CANDIDATES)?.id).toBe("hp-001");
  });

  it("3D SceneDataSource 与 DeviceBinding 可无损往返转换为 TB 标准契约", () => {
    const alias = sceneDataSourceToTbAlias({
      id: "gw",
      name: "边缘网关",
      kind: "device",
      deviceId: "gw-001",
    });
    expect(alias.filter.type).toBe("singleEntity");

    const scada = deviceBindingToTbScada({
      id: "b-1",
      sceneEntityId: "1",
      deviceId: "hp-001",
      deviceName: "1# 开利风冷热泵",
      telemetryMappings: [
        { field: "water_out_temp", telemetryKey: "water_out_temp", label: "出水温度", unit: "℃", displayType: "number" },
      ],
      actionMappings: [{ actionId: "spin:fan", label: "风扇转动", commandId: "setSystemPower", commandParams: { on: true } }],
    });
    expect(scada.targetDevice).toEqual({ type: "device", deviceId: "hp-001", label: "1# 开利风冷热泵" });
    expect(scada.dataKeys[0]?.name).toBe("water_out_temp");
    expect(scada.behavior?.controlAction?.executeRpc?.method).toBe("setSystemPower");

    const back = tbScadaToDeviceBinding(
      "b-1",
      "1",
      {
        ...scada,
        targetDevice: { type: "entity", entityAliasId: "unit_1" },
      },
      {
        unit_1: {
          id: "unit_1",
          alias: "1# 开利风冷热泵",
          filter: { type: "singleEntity", singleEntity: { entityType: "DEVICE", id: "hp-001" } },
        },
      },
      CANDIDATES,
    );
    expect(back?.deviceId).toBe("hp-001");
    expect(back?.telemetryMappings[0]?.telemetryKey).toBe("water_out_temp");
  });

  it("parseTbHmiBindingDocument 兼容旧版扁平绑定并升级为 tb-scada/1.0", () => {
    const migrated = parseTbHmiBindingDocument({
      "device-1": {
        deviceId: "hp-001",
        deviceName: "1# 开利风冷热泵",
        telemetryKey: "water_out_temp",
        label: "出水",
        unit: "℃",
      },
    });
    expect(migrated.schemaVersion).toBe("tb-scada/1.0");
    expect(migrated.symbolBindings["device-1"]?.targetDevice.deviceId).toBe("hp-001");
    expect(migrated.symbolBindings["device-1"]?.dataKeys[0]?.name).toBe("water_out_temp");
  });
});
