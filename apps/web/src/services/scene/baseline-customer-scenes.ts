import {
  formatPlatformDeviceName,
  getConnectedGuardClient,
  listCustomerPlatformDevices,
  writeDefaultSceneDraft,
  writeSceneJumpDraft,
  writeSceneWidgetDraft,
  type SceneWidgetSlot,
  type SceneWidgetsDocument,
} from "@idt/data-adapter";
import { parseHmiGlb } from "@idt/engine-adapter";
import type { Device, SceneDocument } from "@idt/shared-types";
import { SCHEMA_VERSION } from "@idt/scene-schema";
import {
  BASELINE_GLB_ASSET_ID,
  BASELINE_GLB_SX5H_ASSET_ID,
  ensureBaselineModelAssets,
  readAssetBuffer,
} from "../asset/assetService";
import { attachHmiSnapshot } from "./sceneService";
import { autoBindHmiSchemaToDevices } from "./hmi-schema-binder";
import { uniqueEntitiesFromParsed } from "../../utils/hmi-entities";
import { db } from "../storage/db";

export const INDUSTRIAL_PARK_CAMPUS_TEMPLATE_ID = "tpl-industrial-park-campus";
export const SX5H_CAMPUS_TEMPLATE_ID = "tpl-sx5h-campus";
export const CHILLER_UNIT_TEMPLATE_ID = "tpl-chiller-unit";
export const SX5H_CAMPUS_INSTANCE_ID = "inst-sx5h-campus";
export const SX5H_CHILLER_INSTANCE_ID = "inst-sx5h-chiller";

export const KEPT_TEMPLATE_IDS = new Set([
  INDUSTRIAL_PARK_CAMPUS_TEMPLATE_ID,
  SX5H_CAMPUS_TEMPLATE_ID,
  CHILLER_UNIT_TEMPLATE_ID,
]);
export const KEPT_INSTANCE_IDS = new Set([SX5H_CAMPUS_INSTANCE_ID, SX5H_CHILLER_INSTANCE_ID]);

const SEEDED_STORAGE_PREFIX = "idt-3d-ngx-focused-2glb-v5:";
const PRUNED_STORAGE_KEY = "idt-3d-ngx-purged-2glb-v5";
const REMOTE_PURGED_STORAGE_KEY = "idt-3d-ngx-remote-purged-2glb-v5";

const LEGACY_TOPOLOGY_RE = /^(scene-inst-|dash-inst-|dash-tpl-|baseline-tpl-|mirror-)/i;
const GSPLAT_RE = /\.(splat|ply|sog|ksplat)$/i;

/**
 * 彻底清理遗留多余场景、高斯泼溅实例化场景与旧缓存，
 * 确保客户端与已连接服务端仅保留纯净 GLB 版的「第五人民医院 · 院区冷热源总览」与「风冷热泵冷热机柜组」。
 */
export async function pruneLegacyLocalScenes(): Promise<void> {
  if (typeof window === "undefined" || import.meta.env?.MODE === "test") return;
  try {
    const firstV4Purge = window.localStorage.getItem(PRUNED_STORAGE_KEY) !== "1";

    const allAssets = await db.assets.toArray();
    for (const asset of allAssets) {
      const metaName = typeof asset.metadata?.fileName === "string" ? asset.metadata.fileName : "";
      if (asset.type === "gsplat" || GSPLAT_RE.test(asset.url || "") || GSPLAT_RE.test(metaName)) {
        await db.assets.delete(asset.id);
      }
    }

    const allScenes = await db.scenes.toArray();
    for (const row of allScenes) {
      const tid = row.platform?.topologyId ?? "";
      const glbName = row.platform?.glb?.fileName ?? "";
      const glbUrl = row.platform?.glb?.url ?? "";
      const isGsplatScene =
        GSPLAT_RE.test(glbName) ||
        GSPLAT_RE.test(glbUrl) ||
        /高斯|泼溅|gsplat|3dgs/i.test(`${row.scene.name} ${row.scene.description ?? ""}`);
      const isObsoleteBaseline =
        LEGACY_TOPOLOGY_RE.test(tid) ||
        row.scene.id.startsWith("local-scene-inst-") ||
        (row.rootAssetId?.startsWith("baseline-asset-") &&
          row.rootAssetId !== BASELINE_GLB_SX5H_ASSET_ID &&
          row.rootAssetId !== BASELINE_GLB_ASSET_ID);
      /*
       * ⛔ 删掉了原来的 `isNonKeptOnMigration`（= 首次迁移时把本地草稿里
       * 「id 不在 KEPT_INSTANCE_IDS 中」的全部删掉）。理由同上：
       * 白名单是 `inst-sx5h-campus` 这类语义 id，而平台场景的 id 是 UUID，
       * 按它删等于「除两个不存在的 id，其余全清」——
       * 实测会把天骄/五院场景的本地草稿一并干掉，用户看到的是空列表。
       *
       * 现在只删两类真正确定的脏数据：
       *   • 高斯泼溅（gsplat）——业务已转向 GLB，不再用；
       *   • `isObsoleteBaseline` 里那几种旧前缀 / 旧 baseline 资产引用。
       * 这两类都是「旧版本遗留」，不是用户或迁移产生的新数据。
       */
      if (isGsplatScene || isObsoleteBaseline) {
        await db.scenes.delete(row.scene.id);
      }
    }

    if (firstV4Purge) {
      const keysToRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const k = window.localStorage.key(i);
        if (!k) continue;
        /*
         * 只清两个**确定过期的旧标记**。
         *
         * 原来这里还有一条：`idt-scene-widgets:` / `idt-scene-jumps:` 里
         * 不包含 `KEPT_INSTANCE_IDS` 的也删 —— 同样是按语义 id 白名单误杀
         * （平台场景 id 是 UUID），会把用户已摆好的微件/跳转草稿一并清掉。已移除。
         */
        if (
          k.startsWith("idt-3d-ngx-focused-2scenes-v2:") ||
          k.startsWith("idt-3d-ngx-seeded-baseline:")
        ) {
          keysToRemove.push(k);
        }
      }
      for (const k of keysToRemove) {
        window.localStorage.removeItem(k);
      }
      window.localStorage.setItem(PRUNED_STORAGE_KEY, "1");
    }

    const client = getConnectedGuardClient();
    if (client && window.localStorage.getItem(REMOTE_PURGED_STORAGE_KEY) !== "1") {
      window.localStorage.setItem(REMOTE_PURGED_STORAGE_KEY, "1");
      /*
       * ⛔ 这里原本有一段**破坏性**的远端清理，已于 2026-12-04 移除。
       *
       * 原实现（保留描述以便日后辨认，不要恢复）：
       *   const listed = await getTopologyApi().listAll({ sceneInstance: true });
       *   for (const item of listed.items)
       *     if (!KEPT_INSTANCE_IDS.has(item.id)) await getTopologyApi().delete(item.id);
       *   // 模板同理，只留 KEPT_TEMPLATE_IDS 两个
       *
       * 它干了什么：首次连上平台（localStorage 没标记）时，把**全租户**
       * 所有 `sceneInstance` 场景和模板里、id 不在那两个硬编码白名单中的
       * 全部删掉。`listAll` 还没带 customerId。
       *
       * 为什么必须移除：
       *   ① 它把「本地草稿迁移清理」错扩到了云端数据，是破坏性的；
       *   ② 白名单是 `inst-sx5h-campus` / `inst-sx5h-chiller` 这种**语义 id**，
       *      而平台上真实场景的 id 是 UUID —— 等于「除了两个不存在的 id，其余全删」；
       *   ③ 实测事故：刚为「天骄科技园区」「山西省第五人民医院」建好的 3 个三维场景，
       *      打开一次前端后全部消失（POST 返回 200、3 秒内回查还在，随后被本段删除）。
       *
       * 现在的业务也不需要「只留两套纯净 GLB」了：多客户、多场景、2D 工艺图并存。
       * 标记保留不删，避免老的浏览器重跑旧逻辑；但不再做任何远端删除。
       */
    }
  } catch {
    // Ignore storage errors
  }
}

/**
 * 为「第五人民医院 · 院区冷热源总览」与「风冷热泵冷热机柜组」构建最合理化的四周微部件布局。
 *
 * 100% 动态读取客户实有设备与资产属性，零硬编码具体设备 UUID。
 */
export function buildRationalizedSceneWidgets(
  kind: "campus" | "chiller",
  args: {
    siteId: string;
    siteName: string;
    topologyId: string;
    topologyName: string;
    devices: Device[];
  },
): SceneWidgetsDocument {
  const { siteId, siteName, devices } = args;
  const siteScope = { kind: "site" as const, siteId, siteName };

  const heatPumps = devices.filter((d) =>
    /heat_pump|chiller|模块机|热泵|冷水|主机/i.test(`${d.type} ${d.label ?? ""} ${d.name}`),
  );
  const pumps = devices.filter(
    (d) => /hvac_pump|pump|离心泵|循环泵|水泵/i.test(`${d.type} ${d.label ?? ""} ${d.name}`) && !heatPumps.includes(d),
  );
  const meters = devices.filter((d) => /meter|电表|进线/i.test(`${d.type} ${d.label ?? ""} ${d.name}`));
  const envs = devices.filter((d) => /env|气象|温湿度/i.test(`${d.type} ${d.label ?? ""} ${d.name}`));

  const leadHp = heatPumps[0] ?? devices[0];
  const standbyHp = heatPumps[heatPumps.length - 1] ?? leadHp;
  const leadPump = pumps[0] ?? leadHp;
  const leadMeter = meters[0] ?? leadHp;
  const leadEnv = envs[0] ?? leadHp;
  const unitFilter = heatPumps.some((d) => /模块机/.test(`${d.label ?? ""} ${d.name}`)) ? "模块机" : "热泵";

  if (kind === "campus") {
    return {
      schemaVersion: "1.0.0",
      templateId: SX5H_CAMPUS_TEMPLATE_ID,
      templateVersion: 1,
      glassOpacity: 0.28,
      widgets: [
        {
          id: "campus-title",
          type: "title",
          x: 22,
          y: 1.4,
          w: 56,
          h: 6.5,
          title: `${siteName} · 院区冷热源总览`,
          subtitle: "SHANXI NO.5 PEOPLE'S HOSPITAL · HVAC HYDRONIC NETWORK",
        },
        {
          id: "campus-summary",
          type: "summary-card",
          x: 2,
          y: 10.0,
          w: 20.2,
          h: 16.5,
          title: "全院冷热源设备运行态势",
          subtitle: "PLANT STATUS",
          scope: siteScope,
        },
        {
          id: "campus-hydronic-kpi",
          type: "metric-card",
          x: 2,
          y: 27.8,
          w: 20.2,
          h: 21.0,
          title: "院区冷热源总功率与干管水温",
          subtitle: "SUPPLY & RETURN",
          scope: siteScope,
          filterText: unitFilter,
          slots: [
            { key: "main", label: "热泵群总功率", telemetryKey: "power_total", unit: "kW", aggregate: "sum" },
            { key: "left", label: "供水均温", telemetryKey: "water_out_temp", unit: "℃", aggregate: "avg" },
            { key: "right", label: "回水均温", telemetryKey: "water_in_temp", unit: "℃", aggregate: "avg" },
          ],
        },
        {
          id: "campus-unit-queue",
          type: "device-list",
          x: 2,
          y: 50.0,
          w: 20.2,
          h: 46.5,
          title: "模块机群出力队列",
          subtitle: "MODULE DISPATCH",
          scope: siteScope,
          filterText: unitFilter,
          slots: [
            { key: "value", label: "出水", telemetryKey: "water_out_temp", unit: "℃" },
            { key: "opening", label: "负荷", telemetryKey: "load_rate", unit: "%", render: "bar", barMax: 100 },
            { key: "state", label: "状态", telemetryKey: "sys_run_state", displayType: "boolean" },
          ],
        },
        {
          id: "campus-load-gauge",
          type: "gauge-ring",
          x: 77.8,
          y: 10.0,
          w: 20.2,
          h: 20.5,
          title: "群控平均负荷率",
          subtitle: "LOAD RATIO",
          scope: siteScope,
          filterText: unitFilter,
          slots: [
            { key: "value", label: "平均加载率", telemetryKey: "load_rate", unit: "%", aggregate: "avg" },
            { key: "max", label: "额定满载", constant: 100, unit: "%" },
          ],
        },
        {
          id: "campus-energy-kpi",
          type: "metric-card",
          x: 77.8,
          y: 31.8,
          w: 20.2,
          h: 20.0,
          title: "院区总进线负荷与室外环境",
          subtitle: "INLET & AMBIENT",
          slots: [
            ...(leadMeter
              ? [{ key: "main", label: "总进线有功功率", telemetryKey: "active_power_kw", unit: "kW", deviceId: leadMeter.id }]
              : []),
            ...(leadEnv
              ? [{ key: "left", label: "室外干球温度", telemetryKey: "ambient_temp", unit: "℃", deviceId: leadEnv.id }]
              : []),
            {
              key: "right",
              label: "乙二醇防冻配比",
              assetId: siteId,
              attributeKey: "glycolConcentrationPct",
              attributeScope: "SERVER_SCOPE",
              unit: "%",
            },
          ],
        },
        {
          id: "campus-alarms",
          type: "alarm-ticker",
          x: 77.8,
          y: 53.0,
          w: 20.2,
          h: 43.5,
          title: "院区冷热源活跃告警",
          subtitle: "ACTIVE ALARMS",
        },
        {
          id: "campus-power-trend",
          type: "trend-chart",
          x: 23.6,
          y: 78.5,
          w: 25.6,
          h: 18.0,
          title: "热泵群控实时总功率趋势",
          subtitle: "POWER TREND",
          scope: siteScope,
          filterText: unitFilter,
          slots: [
            { key: "series-0", label: "群控总功率", telemetryKey: "power_total", unit: "kW", aggregate: "sum" },
          ],
        },
        {
          id: "campus-power-compare",
          type: "bar-compare",
          x: 50.6,
          y: 78.5,
          w: 25.8,
          h: 18.0,
          title: "模块机实时电功率均衡对比",
          subtitle: "UNIT POWER BALANCE",
          scope: siteScope,
          filterText: unitFilter,
          slots: [{ key: "load", label: "实时功率", telemetryKey: "power_total", unit: "kW" }],
        },
      ],
    };
  }

  // Scene 2: Chiller Cabinet Group (`inst-sx5h-chiller`) grounded in 30RBRQ065-750VHS Manual
  const leadHpLabel = leadHp ? formatPlatformDeviceName({ name: leadHp.name, label: leadHp.label }) : "1# 主模块";
  const standbyHpLabel = standbyHp ? formatPlatformDeviceName({ name: standbyHp.name, label: standbyHp.label }) : "备用模块";

  return {
    schemaVersion: "1.0.0",
    templateId: CHILLER_UNIT_TEMPLATE_ID,
    templateVersion: 24,
    glassOpacity: 0.28,
    widgets: [
      {
        id: "chiller-title",
        type: "title",
        x: 22,
        y: 1.4,
        w: 56,
        h: 6.5,
        title: "风冷热泵冷热机柜组 · 实景运行与手册诊断",
        subtitle: "30RQ(B)065-750VHS · HVAC-3D-SHOWCASE & HMI SCHEMA TWIN",
      },
      {
        id: "chiller-hydronic-card",
        type: "metric-card",
        x: 2,
        y: 10.0,
        w: 20.2,
        h: 20.5,
        title: "群控总功率与板换水力包络",
        subtitle: "SYSTEM POWER & ΔT",
        scope: siteScope,
        filterText: unitFilter,
        slots: [
          { key: "main", label: "9台群控总功率", telemetryKey: "power_total", unit: "kW", aggregate: "sum" },
          /*
           * 三元两支的字面量必须各自标成 `SceneWidgetSlot[]`：
           * 不标的话 TS 会把两支的数组合并推断，`aggregate` 从 "avg"
           * 宽化成 `string`，与 `SceneWidgetSlot.aggregate` 的联合类型不符。
           * 用类型标注而不是 `as` 断言 —— 标注会真的检查元素，断言不会。
           */
          ...(leadHp
            ? ([
                { key: "left", label: "换热温差 ΔT", telemetryKey: "water_delta_t_c", unit: "℃", deviceId: leadHp.id },
                { key: "right", label: "板换压降(40~85)", telemetryKey: "water_pressure_drop_kpa", unit: "kPa", deviceId: leadHp.id },
              ] satisfies SceneWidgetSlot[])
            : ([
                { key: "left", label: "出水均温", telemetryKey: "water_out_temp", unit: "℃", aggregate: "avg" },
                { key: "right", label: "回水均温", telemetryKey: "water_in_temp", unit: "℃", aggregate: "avg" },
              ] satisfies SceneWidgetSlot[])),
        ],
      },
      {
        id: "chiller-antifreeze-card",
        type: "metric-card",
        x: 2,
        y: 31.8,
        w: 20.2,
        h: 19.5,
        title: "冬季防冻裕度与水泵联锁",
        subtitle: "GLYCOL ANTIFREEZE §8.6",
        slots: [
          ...(leadHp
            ? [{ key: "main", label: "防冻安全裕度(≥10K)", telemetryKey: "antifreeze_margin_c", unit: "K", deviceId: leadHp.id }]
            : []),
          {
            key: "left",
            label: "乙二醇浓度",
            assetId: siteId,
            attributeKey: "glycolConcentrationPct",
            attributeScope: "SERVER_SCOPE",
            unit: "%",
          },
          ...(leadPump
            ? [{ key: "right", label: "循环泵频率", telemetryKey: "pump_freq", unit: "Hz", deviceId: leadPump.id }]
            : []),
        ],
      },
      {
        id: "chiller-module-list",
        type: "device-list",
        x: 2,
        y: 52.5,
        w: 20.2,
        h: 44.0,
        title: "1#~9# 模块机状态与开度",
        subtitle: "HMI DEVICES",
        scope: siteScope,
        filterText: unitFilter,
        slots: [
          { key: "value", label: "出水", telemetryKey: "water_out_temp", unit: "℃" },
          { key: "opening", label: "开度", telemetryKey: "load_rate", unit: "%", render: "bar", barMax: 100 },
          { key: "state", label: "运行", telemetryKey: "sys_run_state", displayType: "boolean" },
        ],
      },
      {
        id: "chiller-refrigerant-card",
        type: "metric-card",
        x: 77.8,
        y: 10.0,
        w: 20.2,
        h: 20.0,
        title: "R410A 涡旋压缩机冷媒回路",
        subtitle: "SCROLL COMPRESSOR",
        slots: leadHp
          ? [
              { key: "main", label: "排气温度(≤96℃)", telemetryKey: "discharge_temp_c", unit: "℃", deviceId: leadHp.id },
              { key: "left", label: "高压(≤4200)", telemetryKey: "discharge_pressure_kpa", unit: "kPa", deviceId: leadHp.id },
              { key: "right", label: "低压吸气", telemetryKey: "suction_pressure_kpa", unit: "kPa", deviceId: leadHp.id },
            ]
          : [],
      },
      {
        id: "chiller-vfd-card",
        type: "metric-card",
        x: 77.8,
        y: 31.2,
        w: 20.2,
        h: 19.5,
        title: "变频驱动 IPM 与电源对称度",
        subtitle: "VFD & POWER <2%",
        slots: leadHp
          ? [
              { key: "main", label: "变频器 IPM 温升(≤98℃)", telemetryKey: "ipm_temp_c", unit: "℃", deviceId: leadHp.id },
              { key: "left", label: "直流母线电压", telemetryKey: "dc_bus_voltage_v", unit: "V", deviceId: leadHp.id },
              { key: "right", label: "三相不平衡", telemetryKey: "voltage_unbalance_pct", unit: "%", deviceId: leadHp.id },
            ]
          : [],
      },
      {
        id: "chiller-modbus-ctrl",
        type: "control-bar",
        x: 77.8,
        y: 51.9,
        w: 20.2,
        h: 13.5,
        title: "Modbus §17 远程启停与复位",
        subtitle: "40051 / 40057 RPC",
        controls: leadHp
          ? [
              {
                key: "hp-lead-power",
                label: `${leadHpLabel} 启停`,
                deviceId: leadHp.id,
                commandId: "setSystemPower",
                kind: "toggle",
                stateKey: "sys_run_state",
                onParams: { running: true },
                offParams: { running: false },
                confirmText: `确认通过 Modbus 40051 切换「${leadHpLabel}」运行状态？`,
              },
              ...(standbyHp && standbyHp.id !== leadHp.id
                ? [
                    {
                      key: "hp-standby-power",
                      label: `${standbyHpLabel} 投切`,
                      deviceId: standbyHp.id,
                      commandId: "setSystemPower",
                      kind: "toggle" as const,
                      stateKey: "sys_run_state",
                      onParams: { running: true },
                      offParams: { running: false },
                    },
                  ]
                : []),
              {
                key: "hp-lead-reset",
                label: "40057 故障复位",
                deviceId: leadHp.id,
                commandId: "resetAlarm",
                kind: "button",
                params: { reset: true },
              },
            ]
          : [],
      },
      {
        id: "chiller-alarms",
        type: "alarm-ticker",
        x: 77.8,
        y: 66.6,
        w: 20.2,
        h: 29.9,
        title: "手册 §18 故障代码诊断窗",
        subtitle: "FAULT CODES",
      },
      {
        id: "chiller-water-trend",
        type: "trend-chart",
        x: 23.6,
        y: 78.5,
        w: 25.6,
        h: 18.0,
        title: "板换进出水温度实时曲线",
        subtitle: "30007 / 30008 TEMP",
        slots: leadHp
          ? [
              { key: "series-0", label: "出水温度 30008", telemetryKey: "water_out_temp", unit: "℃", deviceId: leadHp.id },
              { key: "series-1", label: "进水温度 30007", telemetryKey: "water_in_temp", unit: "℃", deviceId: leadHp.id },
            ]
          : [],
      },
      {
        id: "chiller-load-compare",
        type: "bar-compare",
        x: 50.6,
        y: 78.5,
        w: 25.8,
        h: 18.0,
        title: "1#~9# 模块机加载容量 (30010)",
        subtitle: "CAPACITY %",
        scope: siteScope,
        filterText: unitFilter,
        slots: [{ key: "load", label: "加载容量", telemetryKey: "load_rate", unit: "%" }],
      },
    ],
  };
}

/**
 * 当远端 ThingsBoard 尚未给该客户创建三维拓扑实例时，在前端自动初始化
 * 「第五人民医院 · 院区冷热源总览」与「风冷热泵冷热机柜组」两套标准实例，
 * 自动解析两份 GLB 的 `extras.hmi` Schema 完成设备状态/动作/属性绑定与双向场景跳转。
 */
export async function ensureBaselineCustomerScenes(customerId: string): Promise<SceneDocument[]> {
  if (!customerId || typeof window === "undefined") return [];
  await pruneLegacyLocalScenes();

  const markerKey = `${SEEDED_STORAGE_PREFIX}${customerId}`;
  try {
    if (window.localStorage.getItem(markerKey) === "1") {
      return [];
    }
  } catch {
    // Ignore storage read restrictions
  }

  await ensureBaselineModelAssets();

  const client = getConnectedGuardClient();
  let devices: Device[] = [];
  let siteId = "asset-park-001";
  let siteName = "山西省第五人民医院";
  let hvacRootId = "asset-hvac-001";
  let hvacRootName = "风冷热泵冷热机柜组";

  if (client) {
    const [devList, assetPage] = await Promise.all([
      listCustomerPlatformDevices(client, customerId).catch(() => [] as Device[]),
      client
        .requestJson<{
          data?: Array<{ id?: { id?: string } | string; name?: string; label?: string; type?: string }>;
        }>("GET", `/api/customer/${encodeURIComponent(customerId)}/assets?pageSize=50&page=0`)
        .catch(() => null),
    ]);
    devices = devList;
    const assets = assetPage?.data ?? [];
    const siteAsset =
      assets.find((a) => /医院|园区|场站|总站|site/i.test(`${a.type || ""} ${a.label || ""} ${a.name || ""}`)) ?? assets[0];
    if (siteAsset) {
      const aid = typeof siteAsset.id === "string" ? siteAsset.id : siteAsset.id?.id;
      if (aid) siteId = aid;
      siteName = (siteAsset.label || siteAsset.name || siteName).trim();
    }
    const roomAsset = assets.find((a) => /热泵|机房|机柜|冷热/i.test(`${a.type || ""} ${a.label || ""} ${a.name || ""}`));
    if (roomAsset) {
      const rid = typeof roomAsset.id === "string" ? roomAsset.id : roomAsset.id?.id;
      if (rid) hvacRootId = rid;
      hvacRootName = (roomAsset.label || roomAsset.name || hvacRootName).trim();
    }
  }

  const [campusBuf, chillerBuf] = await Promise.all([
    readAssetBuffer(BASELINE_GLB_SX5H_ASSET_ID).catch(() => null),
    readAssetBuffer(BASELINE_GLB_ASSET_ID).catch(() => null),
  ]);
  const campusHmi = campusBuf ? parseHmiGlb(campusBuf) : null;
  const chillerHmi = chillerBuf ? parseHmiGlb(chillerBuf) : null;

  const campusBindings = autoBindHmiSchemaToDevices({ hmi: campusHmi, devices, siteAssetId: siteId });
  const chillerBindings = autoBindHmiSchemaToDevices({ hmi: chillerHmi, devices, siteAssetId: siteId });

  const now = new Date().toISOString();
  const campusName = `${siteName} · 院区冷热源总览`;
  const chillerName = `${siteName} · 风冷热泵冷热机柜组`;

  let campusDoc: SceneDocument = {
    schemaVersion: SCHEMA_VERSION,
    rootAssetId: BASELINE_GLB_SX5H_ASSET_ID,
    scene: {
      id: `local-${SX5H_CAMPUS_INSTANCE_ID}`,
      name: campusName,
      description: "全院区建筑群与室外空调供回水管网监控大屏（点击冷热源机房可科技感转场下钻至冷热机柜组）。",
      createdAt: now,
      updatedAt: now,
      publishedAt: now,
      publishedVersion: 1,
    },
    settings: {
      background: "#071324",
      environment: null,
      gridEnabled: false,
      snapEnabled: false,
      snapSize: 0.1,
      coordinateSpace: "world",
      stylePack: "campus-daynight-v1@1.0.0",
      /*
       * 默认相机视角（2026-12-04）。
       *
       * <p>值来自 3d-api 的 `scene3d.scenes[scene-sx5h-campus].camera`，
       * 迁成 3d-ngx 的 look-at 形式。运行时的优先级见
       * `RuntimeShell` 的相机恢复注释：用户导航记录 > 这里的默认值 > 自动取景。
       *
       * <p>⛔ 只给**新环境首次播种**用；已有场景不会被它覆盖（见下方 bulkPut
       * 前的 `preserveUserCameraView`）。
       */
      cameraView: { position: [0, 28, 52], target: [0, 1, 0], fov: 45 },
    },
    entities: campusHmi
      ? uniqueEntitiesFromParsed(campusHmi).map((item) => ({
          id: item.node,
          name: item.name,
          nodeName: item.node,
          assetId: BASELINE_GLB_SX5H_ASSET_ID,
          transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
          visible: true,
        }))
      : [],
    bindings: campusBindings,
    platform: {
      customerId,
      siteId,
      siteName,
      topologyId: SX5H_CAMPUS_INSTANCE_ID,
      topologyName: campusName,
      viewType: "area",
      roots: [siteId],
      rootNames: [siteName],
      packId: "campus-daynight-v1",
      packVersion: "1.0.0",
      stylePack: "campus-daynight-v1@1.0.0",
      sceneInstance: true,
      publishState: "published",
      glb: {
        objectKey: `topology/${customerId}/${SX5H_CAMPUS_INSTANCE_ID}/shanxi_5th_hospital.glb`,
        fileName: "shanxi_5th_hospital.glb",
        url: "/models/shanxi_5th_hospital.glb",
      },
    },
  };
  if (campusHmi) campusDoc = attachHmiSnapshot(campusDoc, campusHmi);

  let chillerDoc: SceneDocument = {
    schemaVersion: SCHEMA_VERSION,
    rootAssetId: BASELINE_GLB_ASSET_ID,
    scene: {
      id: `local-${SX5H_CHILLER_INSTANCE_ID}`,
      name: chillerName,
      description: "基于 hvac-3d-showcase 标准构建：含 1#~9# 双轴流风冷模块机(130kW)、立式管道离心泵(200m³/h)、供回水红蓝分色、管道三态与单体隔离。",
      createdAt: now,
      updatedAt: now,
      publishedAt: now,
      publishedVersion: 24,
    },
    settings: {
      background: "#0b1728",
      environment: null,
      gridEnabled: true,
      snapEnabled: false,
      snapSize: 0.1,
      coordinateSpace: "world",
      stylePack: "hvac-hud-v1@1.0.0",
      /* 来源与语义同 campus：3d-api 的 `scene-sx5h-chiller` 机位。 */
      cameraView: { position: [0, 12, 24], target: [0, 1.2, 0], fov: 45 },
    },
    entities: chillerHmi
      ? uniqueEntitiesFromParsed(chillerHmi).map((item) => ({
          id: item.node,
          name: item.name,
          nodeName: item.node,
          assetId: BASELINE_GLB_ASSET_ID,
          transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
          visible: true,
        }))
      : [],
    bindings: chillerBindings,
    platform: {
      customerId,
      siteId,
      siteName,
      topologyId: SX5H_CHILLER_INSTANCE_ID,
      topologyName: chillerName,
      viewType: "space",
      roots: [hvacRootId],
      rootNames: [hvacRootName],
      packId: "hvac-hud-v1",
      packVersion: "1.0.0",
      stylePack: "hvac-hud-v1@1.0.0",
      sceneInstance: true,
      publishState: "published",
      glb: {
        objectKey: `topology/${customerId}/${SX5H_CHILLER_INSTANCE_ID}/tianjiao.glb`,
        fileName: "tianjiao.glb",
        url: "/models/tianjiao.glb",
      },
    },
  };
  if (chillerHmi) chillerDoc = attachHmiSnapshot(chillerDoc, chillerHmi);

  /*
   * 保留用户已调好的机位（2026-12-04）。
   *
   * <p>`bulkPut` 按固定的 `scene.id` 覆盖。正常路径有 localStorage marker
   * 守着不会重跑，但 marker 一被清（换浏览器 / 换 profile / 隐私模式）
   * 而 IndexedDB 还在时就会重播 —— 那会把用户拖好的视角打回种子的默认值。
   * 视角是「他们的选择」，不该因为清了一次 localStorage 就丢。
   *
   * <p>只保留 `cameraView`：其余 settings（背景、网格、风格套装）仍以种子为准，
   * 那些是产品配置，不是用户偏好。
   */
  const previous = await db.scenes.bulkGet([campusDoc.scene.id, chillerDoc.scene.id]);
  const [prevCampus, prevChiller] = previous;
  if (prevCampus?.settings?.cameraView) {
    campusDoc = {
      ...campusDoc,
      settings: { ...campusDoc.settings, cameraView: prevCampus.settings.cameraView },
    };
  }
  if (prevChiller?.settings?.cameraView) {
    chillerDoc = {
      ...chillerDoc,
      settings: { ...chillerDoc.settings, cameraView: prevChiller.settings.cameraView },
    };
  }

  await db.scenes.bulkPut([campusDoc, chillerDoc]);

  const campusWidgets = buildRationalizedSceneWidgets("campus", {
    siteId,
    siteName,
    topologyId: SX5H_CAMPUS_INSTANCE_ID,
    topologyName: campusName,
    devices,
  });
  const chillerWidgets = buildRationalizedSceneWidgets("chiller", {
    siteId,
    siteName,
    topologyId: SX5H_CHILLER_INSTANCE_ID,
    topologyName: chillerName,
    devices,
  });

  writeSceneWidgetDraft({ topologyId: SX5H_CAMPUS_INSTANCE_ID, sceneId: campusDoc.scene.id, document: campusWidgets });
  writeSceneWidgetDraft({ topologyId: SX5H_CHILLER_INSTANCE_ID, sceneId: chillerDoc.scene.id, document: chillerWidgets });
  writeDefaultSceneDraft(customerId, SX5H_CAMPUS_INSTANCE_ID);

  writeSceneJumpDraft({
    customerId,
    fromTopologyId: SX5H_CAMPUS_INSTANCE_ID,
    links: [
      {
        objectId: "Bldg_HVAC_冷热源风冷热泵机房",
        targets: [{ topologyId: SX5H_CHILLER_INSTANCE_ID, label: chillerName }],
      },
      {
        objectId: "Bldg_HYD_板式换热与水力输配站",
        targets: [{ topologyId: SX5H_CHILLER_INSTANCE_ID, label: chillerName }],
      },
    ],
  });
  writeSceneJumpDraft({
    customerId,
    fromTopologyId: SX5H_CHILLER_INSTANCE_ID,
    links: [
      {
        objectId: "Portal_Campus_Overview",
        targets: [{ topologyId: SX5H_CAMPUS_INSTANCE_ID, label: campusName }],
      },
    ],
  });

  try {
    window.localStorage.setItem(markerKey, "1");
  } catch {
    // Ignore storage write errors
  }

  return [campusDoc, chillerDoc];
}
