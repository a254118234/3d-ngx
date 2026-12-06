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
  it("支持 singleEntity、entityList 与 deviceType 三类 EntityAlias 解析", () => {
    const singleAlias: TbEntityAlias = {
      id: "unit_1",
      alias: "1# 开利模块机",
      filter: {
        type: "singleEntity",
        singleEntity: { entityType: "DEVICE", id: "hp-001" },
      },
    };
    const listAlias: TbEntityAlias = {
      id: "pair_units",
      alias: "1-2# 模块机",
      filter: {
        type: "entityList",
        entityType: "DEVICE",
        resolveMultiple: true,
        entityList: ["hp-001", "hp-002"],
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
    expect(resolveTbEntityAlias(listAlias, CANDIDATES).map((e) => e.id)).toEqual(["hp-001", "hp-002"]);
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

  it("parseTbHmiBindingDocument 无损保留 styleConfig、thresholds、valueMap 与单击/双击交互动作", () => {
    const doc = parseTbHmiBindingDocument({
      schemaVersion: "tb-scada/1.0",
      entityAliases: {
        alias_1: {
          id: "alias_1",
          alias: "1# 循环泵",
          filter: { type: "singleEntity", singleEntity: { entityType: "DEVICE", id: "hp-001" } },
        },
      },
      symbolBindings: {
        "pipe-0": {
          targetDevice: { type: "entity", entityAliasId: "alias_1" },
          dataKeys: [
            {
              name: "flow_rate",
              type: "timeseries",
              label: "流量",
              units: "m³/h",
              valueMap: { "0": "零流量" },
              thresholds: [{ operator: "gt", value: 80, color: "#ef4444", blink: true }],
            },
          ],
          styleConfig: { displayMode: "pipe_flow", stopFlowWhenIdle: true },
          interactions: {
            onClick: { type: "EXECUTE_RPC", rpcMethod: "setPumpPower", paramMode: "toggle", toggleKey: "sys_run_state" },
            onDoubleClick: { type: "NAVIGATE_SCREEN", targetScreenId: "7ab70310-ef37-11f1-ab10-4ba0b32640cd", targetScreenKind: "3d" },
          },
        },
      },
    });
    expect(doc.entityAliases.alias_1?.alias).toBe("1# 循环泵");
    expect(doc.symbolBindings["pipe-0"]?.styleConfig?.stopFlowWhenIdle).toBe(true);
    expect(doc.symbolBindings["pipe-0"]?.interactions?.onClick?.type).toBe("EXECUTE_RPC");
    expect(doc.symbolBindings["pipe-0"]?.interactions?.onDoubleClick?.targetScreenKind).toBe("3d");
  });

  it("支持 tb-scada/2.0 解析及种子语义设备 ID 到云端真实设备 UUID 的精准回显对齐", () => {
    const v2Doc = parseTbHmiBindingDocument({
      schemaVersion: "tb-scada/2.0",
      entityAliases: {
        alias_sx5h_hp_1: {
          id: "alias_sx5h_hp_1",
          alias: "1# 风冷涡旋热泵模块机",
          filter: {
            type: "singleEntity",
            resolveMultiple: false,
            singleEntity: { entityType: "DEVICE", id: "dev-sx5h-mod-001" },
          },
        },
      },
      symbolBindings: {},
    });
    expect(v2Doc.entityAliases.alias_sx5h_hp_1?.filter.type).toBe("singleEntity");

    const cloudCandidates: CandidatePlatformEntity[] = [
      {
        id: "f2800001-ef35-11f1-ab10-4ba0b32640cd",
        entityType: "DEVICE",
        name: "风冷涡旋热泵模块机 1#",
        label: "1# 风冷涡旋热泵模块机",
        type: "HVAC_HEAT_PUMP",
      },
      {
        id: "f2800002-ef35-11f1-ab10-4ba0b32640cd",
        entityType: "DEVICE",
        name: "风冷涡旋热泵模块机 2#",
        label: "2# 风冷涡旋热泵模块机",
        type: "HVAC_HEAT_PUMP",
      },
    ];
    const resolved = resolveTbEntityAlias(
      v2Doc.entityAliases.alias_sx5h_hp_1,
      cloudCandidates,
    );
    expect(resolved).toHaveLength(1);
    expect(resolved[0]?.id).toBe("f2800001-ef35-11f1-ab10-4ba0b32640cd");
  });
});
