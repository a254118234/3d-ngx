"use client";

/**
 * 对齐 ThingsBoard 4.4 `ScadaSymbolBasicConfigComponent` 的图元绑定检查器：
 *   1) Target Device：支持「指定设备 (`device`)」与「实体别名 (`entity` / EntityAlias)」双模式切换，
 *      并支持一键将当前设备注册为图纸级 `EntityAlias`（换场站/换设备只改别名池）；
 *   2) DataKeys：自动从目标实体的服务端 `measurePoints` 快照 + 实时 `timeseries/keys` 动态拉取可选测点，
 *      无需前端硬编码字段；
 *   3) Behavior：遵循 TB `GetValueSettings`（`GET_TIME_SERIES` 运行态与故障态判定）与 `SetValueSettings`（`EXECUTE_RPC` 远程控车）。
 */

import {
  EgLink as Link2,
  EgLiveSignal as Radio,
  EgPlay as Play,
  EgPlus as Plus,
  EgUnlink as Unlink,
} from "@/icons/energy-glyph";
import { useEffect, useMemo, useState } from "react";
import {
  resolveTbTargetEntity,
  type CandidatePlatformEntity,
  type TbDataKey,
  type TbScadaSymbolBinding,
  type TbTargetDeviceType,
} from "@idt/data-adapter";
import type { SgueObject } from "@idt/hmi-core/model";
import type { AuthHeadersConfig } from "@/core/vfsClient";
import { useStudioBusStore } from "@/stores/useStudioBusStore";
import {
  executeTbDeviceRpc,
  fetchAllPlatformDevices,
  fetchEntityAvailableDataKeys,
  type TbSiteDevice,
} from "../api/platform";
import { useHmiBindingStore } from "../stores/binding.store";

const FALLBACK_STANDARD_KEYS: Array<{
  name: string;
  label: string;
  units?: string;
  type: "timeseries" | "attribute";
}> = [
  { name: "water_out_temp", label: "出水温度", units: "℃", type: "timeseries" },
  { name: "water_in_temp", label: "进水温度", units: "℃", type: "timeseries" },
  { name: "power_total", label: "总有功功率", units: "kW", type: "timeseries" },
  { name: "load_rate", label: "加载容量", units: "%", type: "timeseries" },
  { name: "sys_run_state", label: "运行状态", type: "timeseries" },
  { name: "sys_mode", label: "运行模式", type: "timeseries" },
  { name: "sys_setpoint", label: "系统设定点", units: "℃", type: "timeseries" },
  { name: "ambient_temp", label: "环境温度", units: "℃", type: "timeseries" },
  { name: "pump_freq", label: "水泵频率", units: "Hz", type: "timeseries" },
  { name: "sys_fault_level", label: "系统故障等级", type: "timeseries" },
  { name: "alarm_code", label: "报警代码", type: "timeseries" },
];

const FIELD_CLS = "mb-2.5 flex flex-col gap-1 text-xs text-[#98adca]";
const SELECT_CLS =
  "h-8 w-full rounded-[4px] border border-[#30425b] bg-[#0e1928] px-2 text-xs text-[#d6e3f4] outline-none";

export function PlatformDataBindingSection({ object }: { object: SgueObject }) {
  const auth = useStudioBusStore((s) => s.auth as AuthHeadersConfig);
  const siteId = useHmiBindingStore((s) => s.binding.siteId);
  const entityAliases = useHmiBindingStore((s) => s.entityAliases);
  const current = useHmiBindingStore((s) => s.symbolBindings[object.id]);
  const liveValues = useHmiBindingStore((s) => s.liveValues);
  const wsStatus = useHmiBindingStore((s) => s.wsStatus);
  const upsertSymbol = useHmiBindingStore((s) => s.upsertSymbolBinding);
  const removeSymbol = useHmiBindingStore((s) => s.removeSymbolBinding);
  const upsertAlias = useHmiBindingStore((s) => s.upsertEntityAlias);

  const [devices, setDevices] = useState<TbSiteDevice[]>([]);
  const [availableKeys, setAvailableKeys] = useState(FALLBACK_STANDARD_KEYS);
  const [rpcNotice, setRpcNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!auth.token || !siteId) {
      setDevices([]);
      return;
    }
    let cancelled = false;
    void fetchAllPlatformDevices(auth, siteId)
      .then((res) => {
        if (!cancelled) setDevices(res.data);
      })
      .catch(() => {
        if (!cancelled) setDevices([]);
      });
    return () => {
      cancelled = true;
    };
  }, [auth, siteId]);

  const candidates = useMemo<CandidatePlatformEntity[]>(
    () =>
      devices.map((d) => ({
        id: d.id,
        entityType: "DEVICE",
        name: d.name,
        label: d.label || d.name,
        type: d.type,
      })),
    [devices],
  );

  const resolvedTarget = useMemo(
    () => resolveTbTargetEntity(current?.targetDevice, entityAliases, candidates),
    [current?.targetDevice, entityAliases, candidates],
  );

  useEffect(() => {
    if (!auth.token || !resolvedTarget?.id) {
      setAvailableKeys(FALLBACK_STANDARD_KEYS);
      return;
    }
    let cancelled = false;
    const entityType = resolvedTarget.entityType === "ASSET" ? "ASSET" : "DEVICE";
    void fetchEntityAvailableDataKeys(auth, entityType, resolvedTarget.id).then((discovered) => {
      if (cancelled) return;
      if (discovered.length === 0) {
        setAvailableKeys(FALLBACK_STANDARD_KEYS);
        return;
      }
      const merged = new Map(discovered.map((k) => [k.name, k]));
      for (const fb of FALLBACK_STANDARD_KEYS) {
        if (!merged.has(fb.name)) merged.set(fb.name, fb);
      }
      setAvailableKeys(Array.from(merged.values()));
    });
    return () => {
      cancelled = true;
    };
  }, [auth, resolvedTarget?.id, resolvedTarget?.entityType]);

  if (!auth.token) return null;
  if (object.kind !== "device" && object.kind !== "text" && object.kind !== "ui") return null;

  const targetMode: TbTargetDeviceType = current?.targetDevice.type ?? "device";
  const aliasList = Object.values(entityAliases);
  const liveEntity = resolvedTarget ? liveValues[resolvedTarget.id] : undefined;

  const buildDefaultBinding = (
    targetDevice: TbScadaSymbolBinding["targetDevice"],
    displayName: string,
  ): TbScadaSymbolBinding => {
    const isGw = /网关|gateway/i.test(displayName);
    const dk0: TbDataKey = isGw
      ? { name: "power_total", type: "timeseries", label: "总功率", units: "kW", decimals: 1 }
      : { name: "water_out_temp", type: "timeseries", label: "出水", units: "℃", decimals: 1 };
    const dk1: TbDataKey | null =
      object.kind === "device"
        ? isGw
          ? { name: "load_rate", type: "timeseries", label: "加载", units: "%", decimals: 1 }
          : { name: "water_in_temp", type: "timeseries", label: "进水", units: "℃", decimals: 1 }
        : null;
    return {
      targetDevice,
      dataKeys: current?.dataKeys?.length ? current.dataKeys : dk1 ? [dk0, dk1] : [dk0],
      behavior: current?.behavior ?? {
        runningState: { action: "GET_TIME_SERIES", getTimeSeries: { key: "sys_run_state" } },
        warningState: {
          action: "GET_TIME_SERIES",
          getTimeSeries: { key: "sys_fault_level" },
          operator: "eq",
          compareValue: 1,
        },
        criticalState: {
          action: "GET_TIME_SERIES",
          getTimeSeries: { key: "sys_fault_level" },
          operator: "gte",
          compareValue: 2,
        },
      },
    };
  };

  const handleModeSwitch = (mode: TbTargetDeviceType) => {
    if (mode === "entity") {
      const firstAlias = aliasList[0];
      if (!firstAlias) return;
      upsertSymbol(
        object.id,
        buildDefaultBinding(
          { type: "entity", entityAliasId: firstAlias.id, label: firstAlias.alias },
          firstAlias.alias,
        ),
      );
    } else {
      const devId = resolvedTarget?.id || devices[0]?.id || "";
      if (!devId) return;
      const devLabel =
        devices.find((d) => d.id === devId)?.label || resolvedTarget?.label || devId;
      upsertSymbol(
        object.id,
        buildDefaultBinding({ type: "device", deviceId: devId, label: devLabel }, devLabel),
      );
    }
  };

  const handlePromoteToAlias = () => {
    if (!resolvedTarget?.id) return;
    const aliasName = resolvedTarget.label || resolvedTarget.name;
    const aliasId = `alias_${resolvedTarget.id.slice(0, 8)}`;
    upsertAlias({
      id: aliasId,
      alias: aliasName,
      filter: {
        type: "singleEntity",
        resolveMultiple: false,
        singleEntity: {
          entityType: resolvedTarget.entityType === "ASSET" ? "ASSET" : "DEVICE",
          id: resolvedTarget.id,
        },
      },
    });
    upsertSymbol(
      object.id,
      buildDefaultBinding({ type: "entity", entityAliasId: aliasId, label: aliasName }, aliasName),
    );
  };

  const handleDataKeyChange = (slotIdx: number, keyName: string) => {
    if (!current) return;
    const nextKeys = [...current.dataKeys];
    if (!keyName) {
      nextKeys.splice(slotIdx, 1);
    } else {
      const meta = availableKeys.find((k) => k.name === keyName);
      nextKeys[slotIdx] = {
        name: keyName,
        type: meta?.type ?? "timeseries",
        label:
          object.kind === "text"
            ? current.dataKeys[slotIdx]?.label ?? ""
            : (meta?.label ?? keyName).replace(/温度|有功|容量|系统/g, ""),
        ...(meta?.units ? { units: meta.units } : {}),
        decimals: 1,
      };
    }
    upsertSymbol(object.id, { ...current, dataKeys: nextKeys });
  };

  const handleTestRpc = async () => {
    const rpc = current?.behavior?.controlAction?.executeRpc;
    if (!rpc?.method || !resolvedTarget?.id) return;
    setRpcNotice("下发中…");
    try {
      await executeTbDeviceRpc(auth, resolvedTarget.id, rpc.method, rpc.params ?? {});
      setRpcNotice(`✓ RPC ${rpc.method} 已送达平台`);
    } catch (err) {
      setRpcNotice(err instanceof Error ? err.message : "RPC 失败");
    }
  };

  return (
    <section className="border-b border-[#2a394d] py-3.5" data-testid="tb-scada-binding-panel">
      <div className="mb-2.5 flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-xs font-medium text-[#7dd3fc]">
          <Link2 size={13} />
          Target Device &amp; DataKeys
        </span>
        <div className="flex items-center gap-1.5">
          {wsStatus === "open" ? (
            <span className="inline-flex items-center gap-1 text-[10px] text-[#4ade80]" title="ThingsBoard /api/ws 实时流已连接">
              <Radio size={10} />
              WS
            </span>
          ) : null}
          {current ? (
            <button
              type="button"
              onClick={() => removeSymbol(object.id)}
              className="inline-flex items-center gap-1 rounded border border-[#3a4b63] bg-[#182333] px-1.5 py-0.5 text-[11px] text-[#fca5a5] hover:bg-[#2a1f2d]"
            >
              <Unlink size={10} />
              解绑
            </button>
          ) : null}
        </div>
      </div>

      {!siteId ? (
        <p className="text-[11px] leading-relaxed text-[#8299b8]">
          请先在左侧「平台」面板选择所属场站，即可按 ThingsBoard 标准绑定设备或实体别名（Entity Alias）。
        </p>
      ) : (
        <>
          {/* TargetDevice 模式切换：Device vs Entity Alias */}
          <div className="mb-2.5 grid grid-cols-2 gap-1 rounded bg-[#0b1523] p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => handleModeSwitch("device")}
              className={`rounded py-1 transition ${
                targetMode === "device"
                  ? "bg-[#1e3a5f] font-medium text-white"
                  : "text-[#8299b8] hover:text-[#d6e3f4]"
              }`}
            >
              Device 直连
            </button>
            <button
              type="button"
              onClick={() => handleModeSwitch("entity")}
              disabled={aliasList.length === 0 && !resolvedTarget}
              className={`rounded py-1 transition ${
                targetMode === "entity"
                  ? "bg-[#1e3a5f] font-medium text-white"
                  : "text-[#8299b8] hover:text-[#d6e3f4] disabled:opacity-40"
              }`}
            >
              Entity Alias ({aliasList.length})
            </button>
          </div>

          {targetMode === "entity" ? (
            <label className={FIELD_CLS}>
              <span>实体别名 (Entity Alias)</span>
              <select
                className={SELECT_CLS}
                value={current?.targetDevice.entityAliasId ?? ""}
                onChange={(e) => {
                  const id = e.target.value;
                  if (!id) {
                    removeSymbol(object.id);
                    return;
                  }
                  const hit = entityAliases[id];
                  const label = hit?.alias || id;
                  upsertSymbol(
                    object.id,
                    buildDefaultBinding({ type: "entity", entityAliasId: id, label }, label),
                  );
                }}
              >
                <option value="">（选择实体别名）</option>
                {aliasList.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.alias} ({a.filter.type})
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label className={FIELD_CLS}>
              <span className="flex items-center justify-between">
                <span>目标设备 (Target Device)</span>
                {resolvedTarget ? (
                  <button
                    type="button"
                    onClick={handlePromoteToAlias}
                    className="inline-flex items-center gap-0.5 text-[10px] text-[#38bdf8] hover:underline"
                    title="提取为图纸级 EntityAlias，便于模板跨场站复用"
                  >
                    <Plus size={10} />
                    转别名
                  </button>
                ) : null}
              </span>
              <select
                className={SELECT_CLS}
                value={current?.targetDevice.deviceId ?? ""}
                onChange={(e) => {
                  const id = e.target.value;
                  if (!id) {
                    removeSymbol(object.id);
                    return;
                  }
                  const dev = devices.find((d) => d.id === id);
                  const label = dev ? dev.label || dev.name : id;
                  upsertSymbol(
                    object.id,
                    buildDefaultBinding({ type: "device", deviceId: id, label }, label),
                  );
                }}
              >
                <option value="">（未绑定平台设备）</option>
                {current?.targetDevice.deviceId &&
                !devices.some((d) => d.id === current.targetDevice.deviceId) ? (
                  <option value={current.targetDevice.deviceId}>
                    {current.targetDevice.label || current.targetDevice.deviceId}
                  </option>
                ) : null}
                {devices.map((dev) => (
                  <option key={dev.id} value={dev.id}>
                    {dev.label || dev.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          {current ? (
            <>
              <label className={FIELD_CLS}>
                <span>主测点 (DataKey #1)</span>
                <select
                  className={SELECT_CLS}
                  value={current.dataKeys[0]?.name ?? ""}
                  onChange={(e) => handleDataKeyChange(0, e.target.value)}
                >
                  {availableKeys.map((item) => (
                    <option key={item.name} value={item.name}>
                      {item.label} ({item.name}){item.units ? ` [${item.units}]` : ""}
                    </option>
                  ))}
                </select>
              </label>

              {object.kind === "device" ? (
                <label className={FIELD_CLS}>
                  <span>副测点 (DataKey #2)</span>
                  <select
                    className={SELECT_CLS}
                    value={current.dataKeys[1]?.name ?? ""}
                    onChange={(e) => handleDataKeyChange(1, e.target.value)}
                  >
                    <option value="">（无副测点）</option>
                    {availableKeys.map((item) => (
                      <option key={item.name} value={item.name}>
                        {item.label} ({item.name}){item.units ? ` [${item.units}]` : ""}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}

              <div className="rounded border border-[#24364d] bg-[#0b1523] px-2.5 py-1.5 text-[11px] leading-relaxed text-[#9fb6d4]">
                <div>
                  实体：<span className="text-[#e2e8f0]">{resolvedTarget?.label || resolvedTarget?.name || "未解析"}</span>
                </div>
                <div>
                  状态源：
                  <code className="text-[#7dd3fc]">
                    {current.behavior?.runningState?.getTimeSeries?.key || "sys_run_state"}
                  </code>
                </div>
                <div>
                  实时值：
                  <span className="font-mono text-[#4ade80]">
                    {current.dataKeys[0]?.name &&
                    liveEntity &&
                    current.dataKeys[0].name in liveEntity
                      ? `${liveEntity[current.dataKeys[0].name]}${current.dataKeys[0].units ?? ""}`
                      : "等待网关上报"}
                  </span>
                </div>
                {current.behavior?.controlAction?.executeRpc?.method ? (
                  <div className="mt-1.5 flex items-center justify-between border-t border-[#1e2f45] pt-1.5">
                    <span>RPC: {current.behavior.controlAction.executeRpc.method}</span>
                    <button
                      type="button"
                      onClick={() => void handleTestRpc()}
                      className="inline-flex items-center gap-1 rounded bg-[#1d4ed8] px-2 py-0.5 text-[10px] text-white hover:bg-[#2563eb]"
                    >
                      <Play size={9} />
                      执行
                    </button>
                  </div>
                ) : null}
                {rpcNotice ? <div className="mt-1 text-[10px] text-[#93c5fd]">{rpcNotice}</div> : null}
              </div>
            </>
          ) : null}
        </>
      )}
    </section>
  );
}
