"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  resolveTbTargetEntity,
  type CandidatePlatformEntity,
  type TbElementInteraction,
  type TbEntityAlias,
  type TbScadaSymbolBinding,
} from "@idt/data-adapter";
import {
  EgAlarm,
  EgClose as X,
  EgExternalLink as ExternalLink,
  EgPlay as Play,
  EgPowerSwitch as Power,
  EgSliders as Sliders,
  EgUndo as RotateCcw,
  EnergyGlyph,
  resolveEquipmentGlyphName,
} from "@/components/EnergyGlyph";
import type { AuthHeadersConfig } from "@/core/vfsClient";
import { routes } from "@/constants/routes";
import { classifyRunStateFromTelemetry } from "@/services/stats-bus/statsBus";
import { useStudioBusStore } from "@/stores/useStudioBusStore";
import {
  appendScreenTrail,
  parseScreenTrail,
  serializeScreenTrail,
} from "@/utils/screenTrail";
import {
  ALARM_SEVERITY_CN,
  executeControlledSwitch,
  executeTbDeviceRpc,
  fetchControlReceipt,
  fetchScopedPlatformAlarms,
  fetchScopedPlatformAssets,
  fetchScopedPlatformDevices,
  writeTbEntityAttributes,
  type TbPlatformAlarm,
} from "../api/platform";
import { useHmiBindingStore } from "../stores/binding.store";

export interface ActivePromptModalState {
  title: string;
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  value: string;
  confirmText?: string;
  onConfirm: (inputVal: string) => Promise<void>;
}

export interface ActiveDrawerState {
  objectId: string;
  objectLabel: string;
  binding: TbScadaSymbolBinding;
  entityId: string;
  entityLabel: string;
  entityType: "DEVICE" | "ASSET";
}

export interface ActiveUrlModalState {
  title: string;
  url: string;
}

export interface ActiveReceiptStatus {
  commandId: string;
  deviceId: string;
  targetState: "START" | "STOP";
  receiptState: "accepted" | "transitioning" | "confirmed" | "timeout_unchanged" | "unverifiable" | "rejected";
  message: string;
  elapsedSec?: number;
  transitionWindowSec?: number;
}

const RECEIPT_BADGE_CN: Record<
  ActiveReceiptStatus["receiptState"],
  { label: string; cls: string }
> = {
  accepted: {
    label: "已受理",
    cls: "border-sky-400/50 bg-sky-950/60 text-sky-200",
  },
  transitioning: {
    label: "状态切换中",
    cls: "border-amber-400/50 bg-amber-950/60 text-amber-200",
  },
  confirmed: {
    label: "已物理确认",
    cls: "border-emerald-400/55 bg-emerald-950/60 text-emerald-200",
  },
  timeout_unchanged: {
    label: "超时未切换",
    cls: "border-rose-400/55 bg-rose-950/60 text-rose-200",
  },
  unverifiable: {
    label: "仅监测禁远控",
    cls: "border-slate-500/60 bg-slate-900/80 text-slate-300",
  },
  rejected: {
    label: "联锁已拦截",
    cls: "border-rose-400/60 bg-rose-950/65 text-rose-200",
  },
};

let externalTriggerListener:
  | ((objectId: string, objectName: string, mode: "onClick" | "onDoubleClick") => void)
  | null = null;

export function dispatchHmiElementInteraction(
  objectId: string,
  objectName: string,
  mode: "onClick" | "onDoubleClick",
): boolean {
  if (!externalTriggerListener) return false;
  externalTriggerListener(objectId, objectName, mode);
  return true;
}

export function HmiRuntimeActionHost() {
  const nav = useNavigate();
  const { hmiId } = useParams<{ hmiId?: string }>();
  const [searchParams] = useSearchParams();
  const auth = useStudioBusStore((s) => s.auth as AuthHeadersConfig);
  const siteId = useHmiBindingStore((s) => s.binding.siteId);
  const groupId = useHmiBindingStore((s) => s.binding.groupId);
  const viewType = useHmiBindingStore((s) => s.binding.viewType);
  const screenMeta = useHmiBindingStore((s) => s.screenMeta);
  const entityAliases = useHmiBindingStore((s) => s.entityAliases);
  const symbolBindings = useHmiBindingStore((s) => s.symbolBindings);
  const liveValues = useHmiBindingStore((s) => s.liveValues);
  const patchLiveValue = useHmiBindingStore((s) => s.patchLiveValue);

  const isReadonlyProfile =
    searchParams.get("readonly") === "1" ||
    searchParams.get("viewProfile") === "leader";

  const [candidates, setCandidates] = useState<CandidatePlatformEntity[]>([]);
  const [scopedAlarms, setScopedAlarms] = useState<TbPlatformAlarm[]>([]);
  const [drawer, setDrawer] = useState<ActiveDrawerState | null>(null);
  const [promptModal, setPromptModal] = useState<ActivePromptModalState | null>(null);
  const [urlModal, setUrlModal] = useState<ActiveUrlModalState | null>(null);
  const [toast, setToast] = useState<{ text: string; isErr?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [receiptStatus, setReceiptStatus] = useState<ActiveReceiptStatus | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const clearReceiptPoll = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearReceiptPoll, [clearReceiptPoll]);

  const showToast = useCallback((text: string, isErr = false) => {
    setToast({ text, isErr });
    window.setTimeout(() => {
      setToast((cur) => (cur?.text === text ? null : cur));
    }, 3400);
  }, []);

  /**
   * WP3.3 · 执行带工控联锁前置校验的受控启停，并轮询四态物理回执（绝不盲改本地状态为成功）。
   */
  const runGuardedSwitch = useCallback(
    async (deviceId: string, deviceLabel: string, targetState: "START" | "STOP") => {
      if (isReadonlyProfile) {
        showToast("当前为领导只读视图，已禁用远程启停操作", true);
        return;
      }
      clearReceiptPoll();
      setBusy(true);
      try {
        const res = await executeControlledSwitch(auth, {
          deviceId,
          targetState,
          reason: `2D工艺图受控${targetState === "START" ? "启动" : "停机"}`,
        });
        if (!res.ok) {
          const msg = res.blockedReason || "未通过现场远程允许位或水路联锁前置校验";
          setReceiptStatus({
            commandId: res.commandId,
            deviceId,
            targetState,
            receiptState: res.receiptState,
            message: msg,
          });
          showToast(msg, true);
          return;
        }
        const winSec = res.transitionWindowSec ?? 60;
        setReceiptStatus({
          commandId: res.commandId,
          deviceId,
          targetState,
          receiptState: res.receiptState,
          transitionWindowSec: winSec,
          elapsedSec: 0,
          message: `命令已受理，等待 PLC 状态反馈（过渡窗口 ${winSec}s）…`,
        });
        showToast(`已受理「${deviceLabel}」${targetState === "START" ? "开机" : "停机"}指令，正在核验物理状态切换…`);

        pollTimerRef.current = window.setInterval(() => {
          void fetchControlReceipt(auth, res.commandId)
            .then((rec) => {
              if (rec.receiptState === "confirmed") {
                clearReceiptPoll();
                patchLiveValue(deviceId, "sys_run_state", targetState === "START" ? 2 : 1);
                patchLiveValue(deviceId, "running", targetState === "START");
                setReceiptStatus({
                  commandId: rec.commandId,
                  deviceId,
                  targetState,
                  receiptState: "confirmed",
                  elapsedSec: rec.elapsedSec,
                  transitionWindowSec: rec.transitionWindowSec,
                  message: `物理遥测已确认为「${targetState === "START" ? "运行" : "停机"}」（用时 ${rec.elapsedSec}s）`,
                });
                showToast(`✓ 物理确认：「${deviceLabel}」已切换至${targetState === "START" ? "运行" : "停机"}态`);
              } else if (
                rec.receiptState === "timeout_unchanged" ||
                rec.receiptState === "unverifiable" ||
                rec.receiptState === "rejected"
              ) {
                clearReceiptPoll();
                const failMsg =
                  rec.receiptState === "timeout_unchanged"
                    ? `超过 ${rec.transitionWindowSec}s 过渡窗口设备状态仍未切换，请核查现场控制柜与水路联锁`
                    : "现场未回传有效运行态测点，保持仅监测状态";
                setReceiptStatus({
                  commandId: rec.commandId,
                  deviceId,
                  targetState,
                  receiptState: rec.receiptState,
                  elapsedSec: rec.elapsedSec,
                  transitionWindowSec: rec.transitionWindowSec,
                  message: failMsg,
                });
                showToast(failMsg, true);
              } else {
                setReceiptStatus({
                  commandId: rec.commandId,
                  deviceId,
                  targetState,
                  receiptState: rec.receiptState,
                  elapsedSec: rec.elapsedSec,
                  transitionWindowSec: rec.transitionWindowSec,
                  message: `等待设备物理切换反馈（${rec.elapsedSec}s / ${rec.transitionWindowSec}s）…`,
                });
              }
            })
            .catch(() => {
              clearReceiptPoll();
            });
        }, 3_000);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        showToast(msg, true);
      } finally {
        setBusy(false);
      }
    },
    [auth, clearReceiptPoll, isReadonlyProfile, patchLiveValue, showToast],
  );

  useEffect(() => {
    if (!auth.token || !siteId) return;
    let cancelled = false;
    void Promise.all([
      fetchScopedPlatformDevices(auth, siteId, groupId),
      fetchScopedPlatformAssets(auth, siteId, groupId, viewType || "space"),
    ])
      .then(async ([devList, assetList]) => {
        if (cancelled) return;
        const nextCandidates: CandidatePlatformEntity[] = [
          ...devList.map((d) => ({
            id: d.id,
            entityType: "DEVICE" as const,
            name: d.name,
            label: d.label || d.name,
            type: d.type,
          })),
          ...assetList.map((a) => ({
            id: a.id,
            entityType: "ASSET" as const,
            name: a.name,
            label: a.label || a.name,
            type: a.type,
          })),
        ];
        setCandidates(nextCandidates);
        const allowIds = new Set(nextCandidates.map((c) => c.id));
        const alms = await fetchScopedPlatformAlarms(
          auth,
          siteId,
          groupId,
          viewType || "space",
          allowIds,
        );
        if (!cancelled) setScopedAlarms(alms);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [auth, siteId, groupId, viewType]);

  const executeInteraction = useCallback(
    async (
      objectId: string,
      objectName: string,
      sym: TbScadaSymbolBinding,
      act: TbElementInteraction,
      aliases: Record<string, TbEntityAlias>,
    ) => {
      if (!act || act.type === "NONE") return;

      if (act.type === "NAVIGATE_SCREEN") {
        const targetId = (act.targetScreenId || "").trim();
        if (!targetId) {
          showToast("该动作尚未配置跳转目标大屏", true);
          return;
        }
        const curHmiId = hmiId || screenMeta.id || "";
        const curTrail = parseScreenTrail(searchParams.get("trail"));
        const nextTrail = curHmiId
          ? appendScreenTrail(curTrail, {
              kind: "2d",
              id: curHmiId,
              title: screenMeta.title || "二维工艺组态",
            })
          : curTrail;
        const trailParam = serializeScreenTrail(nextTrail);
        const path =
          act.targetScreenKind === "2d"
            ? `${routes.twinHmiRuntime(targetId)}${trailParam ? `?trail=${trailParam}` : ""}`
            : `${routes.runtime}?sceneId=${encodeURIComponent(targetId)}${trailParam ? `&trail=${trailParam}` : ""}`;
        if (act.openInNewTab) {
          window.open(path, "_blank", "noopener");
        } else {
          nav(path);
        }
        return;
      }

      if (act.type === "OPEN_URL") {
        const u = (act.url || "/docs/30RBRQ065-750VHS-manual.pdf").trim();
        if (act.openUrlMode === "new_tab") {
          window.open(u, "_blank", "noopener");
        } else {
          setUrlModal({ title: objectName || "关联技术资料", url: u });
        }
        return;
      }

      const effTarget = act.targetDevice || sym.targetDevice;
      const resolved = resolveTbTargetEntity(effTarget, aliases, candidates);
      if (!resolved?.id) {
        showToast("未找到绑定的目标设备别名，请先在「数据」或「动作」选项卡配置实体别名", true);
        return;
      }

      if (act.type === "OPEN_DEVICE_DRAWER") {
        setDrawer({
          objectId,
          objectLabel: objectName || resolved.label || resolved.name,
          binding: sym,
          entityId: resolved.id,
          entityLabel: resolved.label || resolved.name,
          entityType: resolved.entityType === "ASSET" ? "ASSET" : "DEVICE",
        });
        return;
      }

      if (isReadonlyProfile) {
        showToast("当前为领导只读视图，禁止下发设备控制或参数修改指令", true);
        return;
      }

      if (act.type === "EXECUTE_RPC") {
        const method = (act.rpcMethod || "setSystemPower").trim();
        const mode = act.paramMode || "fixed";
        if (mode === "prompt_input") {
          const curVal =
            act.toggleKey && liveValues[resolved.id]?.[act.toggleKey] !== undefined
              ? String(liveValues[resolved.id]?.[act.toggleKey])
              : String(act.defaultValue ?? 7);
          setPromptModal({
            title: act.promptLabel || `${resolved.label || resolved.name} · 下发设定参数`,
            ...(act.promptUnit ? { unit: act.promptUnit } : {}),
            ...(act.promptMin !== undefined ? { min: act.promptMin } : {}),
            ...(act.promptMax !== undefined ? { max: act.promptMax } : {}),
            ...(act.promptStep !== undefined ? { step: act.promptStep } : {}),
            ...(act.confirmText ? { confirmText: act.confirmText } : {}),
            value: curVal,
            onConfirm: async (valStr) => {
              const num = Number(valStr);
              const val = Number.isFinite(num) && valStr.trim() !== "" ? num : valStr;
              await executeTbDeviceRpc(auth, resolved.id, method, { value: val });
              if (act.toggleKey) patchLiveValue(resolved.id, act.toggleKey, val);
              showToast(`✓ 已向「${resolved.label || resolved.name}」下发 ${method} = ${val}${act.promptUnit || ""}`);
            },
          });
          return;
        }

        if (act.confirmText && !window.confirm(act.confirmText)) return;

        // 启停类动作统一收敛走受控启停通道 POST /api/energy/control/switch（D5）
        if (mode === "toggle" || method === "setSystemPower" || method === "start" || method === "stop") {
          const curState = classifyRunStateFromTelemetry(liveValues[resolved.id]);
          const targetState: "START" | "STOP" =
            method === "start"
              ? "START"
              : method === "stop"
                ? "STOP"
                : curState === "RUNNING"
                  ? "STOP"
                  : "START";
          await runGuardedSwitch(resolved.id, resolved.label || resolved.name, targetState);
          return;
        }

        let params: Record<string, unknown> = {};
        if (act.rpcParamsJson) {
          try {
            params = JSON.parse(act.rpcParamsJson) as Record<string, unknown>;
          } catch {
            params = { value: act.rpcParamsJson };
          }
        }
        await executeTbDeviceRpc(auth, resolved.id, method, params);
        showToast(`✓ 已向「${resolved.label || resolved.name}」下发指令 ${method}`);
        return;
      }

      if (act.type === "WRITE_ATTRIBUTE") {
        const attrKey = (act.attributeKey || "target_setpoint").trim();
        const scope = act.attributeScope || "SHARED_SCOPE";
        const entType = resolved.entityType === "ASSET" ? "ASSET" : "DEVICE";
        if (act.paramMode === "prompt_input") {
          const curVal =
            liveValues[resolved.id]?.[attrKey] !== undefined
              ? String(liveValues[resolved.id]?.[attrKey])
              : String(act.attributeValue ?? "");
          setPromptModal({
            title: act.promptLabel || `写入属性 ${attrKey}（${resolved.label || resolved.name}）`,
            ...(act.promptUnit ? { unit: act.promptUnit } : {}),
            ...(act.promptMin !== undefined ? { min: act.promptMin } : {}),
            ...(act.promptMax !== undefined ? { max: act.promptMax } : {}),
            ...(act.promptStep !== undefined ? { step: act.promptStep } : {}),
            value: curVal,
            onConfirm: async (valStr) => {
              const num = Number(valStr);
              const val = Number.isFinite(num) && valStr.trim() !== "" ? num : valStr;
              await writeTbEntityAttributes(auth, entType, resolved.id, scope, { [attrKey]: val });
              patchLiveValue(resolved.id, attrKey, val);
              showToast(`✓ 已写入属性 ${attrKey} = ${val}`);
            },
          });
          return;
        }
        if (act.confirmText && !window.confirm(act.confirmText)) return;
        const raw = act.attributeValue ?? "";
        const num = Number(raw);
        const val = Number.isFinite(num) && String(raw).trim() !== "" ? num : raw;
        await writeTbEntityAttributes(auth, entType, resolved.id, scope, { [attrKey]: val });
        patchLiveValue(resolved.id, attrKey, val);
        showToast(`已写入属性 ${attrKey} = ${val}`);
      }
    },
    [
      auth,
      candidates,
      hmiId,
      isReadonlyProfile,
      liveValues,
      nav,
      patchLiveValue,
      runGuardedSwitch,
      screenMeta.id,
      screenMeta.title,
      searchParams,
      showToast,
    ],
  );

  useEffect(() => {
    externalTriggerListener = (objectId, objectName, mode) => {
      const sym = symbolBindings[objectId];
      if (!sym) return;
      const act =
        mode === "onDoubleClick"
          ? sym.interactions?.onDoubleClick
          : sym.interactions?.onClick ??
            (sym.behavior?.controlAction?.executeRpc?.method
              ? {
                  type: "EXECUTE_RPC",
                  rpcMethod: sym.behavior.controlAction.executeRpc.method,
                  paramMode: "fixed",
                  rpcParamsJson: JSON.stringify(
                    sym.behavior.controlAction.executeRpc.params ?? {},
                  ),
                }
              : undefined);
      if (!act || act.type === "NONE") return;
      void executeInteraction(objectId, objectName, sym, act, entityAliases).catch((err) => {
        showToast(err instanceof Error ? err.message : String(err), true);
      });
    };
    return () => {
      externalTriggerListener = null;
    };
  }, [symbolBindings, entityAliases, executeInteraction, showToast]);

  const drawerBucket = drawer ? liveValues[drawer.entityId] ?? {} : {};
  const drawerHasTelemetry = Object.keys(drawerBucket).length > 0;
  const drawerRemoteMode = drawerBucket.remote_mode;
  const isRemoteAllowed =
    drawerRemoteMode === 1 ||
    drawerRemoteMode === "1" ||
    drawerRemoteMode === true ||
    drawerRemoteMode === "REMOTE";

  return (
    <>
      {toast ? (
        <div
          className={`fixed top-18 left-1/2 z-[10050] -translate-x-1/2 rounded-full border px-4 py-1.5 text-xs font-semibold shadow-xl ${
            toast.isErr
              ? "border-[#ef4444] bg-[#3b1219]/95 text-[#fca5a5]"
              : "border-[#38bdf8] bg-[#0b1d33]/95 text-[#7dd3fc]"
          }`}
        >
          {toast.text}
        </div>
      ) : null}

      {promptModal ? (
        <div
          className="fixed inset-0 z-[10040] flex items-center justify-center bg-black/70 p-4"
          onClick={() => setPromptModal(null)}
        >
          <div
            className="w-[380px] max-w-[94vw] rounded-[12px] border border-[#38bdf8]/60 bg-[#0c1829] p-5 text-[#e2ecf9] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <strong className="flex items-center gap-2 text-sm font-semibold text-white">
                <Sliders size={18} className="text-[#38bdf8]" />
                {promptModal.title}
              </strong>
              <button
                type="button"
                onClick={() => setPromptModal(null)}
                className="cursor-pointer text-[#94a3b8] hover:text-white"
              >
                <X size={17} />
              </button>
            </div>

            {promptModal.min !== undefined && promptModal.max !== undefined ? (
              <input
                type="range"
                min={promptModal.min}
                max={promptModal.max}
                step={promptModal.step ?? 0.5}
                value={Number(promptModal.value) || promptModal.min}
                onChange={(e) => setPromptModal({ ...promptModal, value: e.target.value })}
                className="mb-3 w-full accent-[#38bdf8]"
              />
            ) : null}

            <div className="mb-3 flex items-center gap-2">
              <input
                type="text"
                value={promptModal.value}
                onChange={(e) => setPromptModal({ ...promptModal, value: e.target.value })}
                className="h-9 flex-1 rounded border border-[#30425b] bg-[#07101c] px-3 text-sm font-semibold text-white outline-none focus:border-[#38bdf8]"
              />
              {promptModal.unit ? (
                <span className="text-xs font-semibold text-[#7dd3fc]">{promptModal.unit}</span>
              ) : null}
            </div>

            {promptModal.confirmText ? (
              <p className="mb-3 text-[11px] text-[#fbbf24]">{promptModal.confirmText}</p>
            ) : null}

            <div className="flex gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setBusy(true);
                  void promptModal
                    .onConfirm(promptModal.value)
                    .then(() => setPromptModal(null))
                    .catch((err) => showToast(err instanceof Error ? err.message : String(err), true))
                    .finally(() => setBusy(false));
                }}
                className="h-8 flex-1 cursor-pointer rounded bg-[#0284c7] text-xs font-semibold text-white hover:bg-[#0369a1]"
              >
                {busy ? "下发中..." : "确认下发"}
              </button>
              <button
                type="button"
                onClick={() => setPromptModal(null)}
                className="h-8 cursor-pointer rounded border border-[#30425b] bg-[#162336] px-4 text-xs text-[#cbd5e1]"
              >
                取消
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {drawer ? (
        <aside className="fixed top-[62px] right-0 bottom-0 z-[10030] flex w-[352px] max-w-[92vw] flex-col border-l border-[#2a4365] bg-[#0b1524]/96 p-4 text-[#e2ecf9] shadow-2xl backdrop-blur-md">
          <div className="mb-3 flex items-start justify-between gap-2 border-b border-[#1e3148] pb-3">
            <div className="flex items-center gap-2.5">
              <EnergyGlyph
                name={resolveEquipmentGlyphName(drawer.entityLabel)}
                size={24}
                className="text-[#38bdf8]"
              />
              <div>
                <strong className="block text-sm font-semibold text-white">
                  {drawer.objectLabel}
                </strong>
                <span className="text-[11px] text-[#7dd3fc]">
                  {drawer.entityType === "ASSET" ? "资产" : "设备"}：{drawer.entityLabel}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDrawer(null)}
              className="grid h-7 w-7 cursor-pointer place-items-center rounded border border-[#30425b] bg-[#162336] text-[#98adca] hover:text-white"
            >
              <X size={16} />
            </button>
          </div>

          <div className="mb-2 flex items-center justify-between text-xs font-semibold text-[#98adca]">
            <span>实时测点</span>
            {!drawerHasTelemetry ? (
              <span className="rounded bg-slate-800 px-2 py-0.5 text-[10.5px] text-slate-300">
                待接网关
              </span>
            ) : null}
          </div>
          <div className="mb-4 flex-1 space-y-1.5 overflow-y-auto pr-1">
            {(drawer.binding.dataKeys.length > 0
              ? drawer.binding.dataKeys
              : Object.keys(drawerBucket).map(
                  (k): import("@idt/data-adapter").TbDataKey => ({
                    name: k,
                    label: k,
                    type: "timeseries",
                  }),
                )
            ).map((dk) => {
              const raw = drawerBucket[dk.name];
              const mapped =
                raw !== undefined && dk.valueMap && dk.valueMap[String(raw)] !== undefined
                  ? dk.valueMap[String(raw)]
                  : raw !== undefined
                    ? typeof raw === "number" && dk.decimals !== undefined
                      ? raw.toFixed(dk.decimals)
                      : String(raw)
                    : !drawerHasTelemetry
                      ? "待接网关"
                      : "--";
              return (
                <div
                  key={`${dk.type}-${dk.name}`}
                  className="flex items-center justify-between rounded border border-[#1f3249] bg-[#111e30] px-3 py-2 text-xs"
                >
                  <span className="text-[#98adca]">{dk.label || dk.name}</span>
                  <strong className="font-mono text-[#7dd3fc]">
                    {mapped}
                    {raw !== undefined && dk.units ? ` ${dk.units}` : ""}
                  </strong>
                </div>
              );
            })}
          </div>

          {(() => {
            const entityAlarms =
              drawer.entityType === "ASSET"
                ? scopedAlarms
                : scopedAlarms.filter((a) => a.originatorId === drawer.entityId);
            return (
              <div className="mb-3 border-t border-[#1e3148] pt-3">
                <div className="mb-2 flex items-center justify-between text-xs font-semibold text-[#98adca]">
                  <span className="flex items-center gap-1">
                    <EgAlarm size={15} className="text-rose-400" />
                    范围告警
                  </span>
                  <span className="text-[11px] text-rose-300">{entityAlarms.length} 条</span>
                </div>
                {entityAlarms.length === 0 ? (
                  <div className="rounded border border-[#1f3249] bg-[#0e1a2b] px-2.5 py-1.5 text-[11px] text-[#7c95b6]">
                    当前无活动告警
                  </div>
                ) : (
                  <div className="max-h-28 space-y-1.5 overflow-y-auto pr-0.5">
                    {entityAlarms.slice(0, 4).map((alm) => (
                      <div
                        key={alm.id}
                        className="rounded border border-rose-500/35 bg-rose-950/30 px-2.5 py-1.5 text-[11px]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <strong className="truncate text-rose-200">{alm.type}</strong>
                          <span className="shrink-0 text-[10px] text-rose-300">
                            {ALARM_SEVERITY_CN[alm.severity] || "告警"}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

          {drawer.entityType === "DEVICE" && !isReadonlyProfile ? (
            <div className="border-t border-[#1e3148] pt-3">
              <div className="mb-2 flex items-center justify-between text-xs font-semibold text-[#98adca]">
                <span>受控启停（联锁保护）</span>
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] ${
                    isRemoteAllowed
                      ? "bg-emerald-500/15 text-emerald-300"
                      : "bg-slate-800 text-slate-300"
                  }`}
                >
                  {isRemoteAllowed ? "远程允许位已就绪" : "仅监测 · 需现场远程位"}
                </span>
              </div>

              {receiptStatus && receiptStatus.deviceId === drawer.entityId ? (
                <div
                  className={`mb-2.5 rounded-[8px] border px-2.5 py-2 text-[11px] leading-relaxed ${
                    RECEIPT_BADGE_CN[receiptStatus.receiptState].cls
                  }`}
                >
                  <div className="flex items-center justify-between font-semibold">
                    <span>回执状态：{RECEIPT_BADGE_CN[receiptStatus.receiptState].label}</span>
                    {receiptStatus.elapsedSec !== undefined ? (
                      <span className="font-mono">{receiptStatus.elapsedSec}s</span>
                    ) : null}
                  </div>
                  <div className="mt-0.5 opacity-90">{receiptStatus.message}</div>
                </div>
              ) : null}

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (!window.confirm(`确认受控启动「${drawer.entityLabel}」？系统将自动核验远程允许位与水路水流联锁。`)) {
                      return;
                    }
                    void runGuardedSwitch(drawer.entityId, drawer.entityLabel, "START");
                  }}
                  className="inline-flex h-8.5 cursor-pointer items-center justify-center gap-1 rounded bg-[#16a34a] text-xs font-semibold text-white hover:bg-[#15803d] disabled:opacity-50"
                >
                  <Play size={16} /> 启动
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (!window.confirm(`确认受控停机「${drawer.entityLabel}」？`)) {
                      return;
                    }
                    void runGuardedSwitch(drawer.entityId, drawer.entityLabel, "STOP");
                  }}
                  className="inline-flex h-8.5 cursor-pointer items-center justify-center gap-1 rounded bg-[#dc2626] text-xs font-semibold text-white hover:bg-[#b91c1c] disabled:opacity-50"
                >
                  <Power size={16} /> 停机
                </button>
                <button
                  type="button"
                  disabled={busy || !drawerHasTelemetry}
                  onClick={() => {
                    void executeTbDeviceRpc(auth, drawer.entityId, "resetFault", { reset: 1 })
                      .then(() => {
                        showToast(`已下发故障复位请求至「${drawer.entityLabel}」，等待设备上报清除`);
                      })
                      .catch((e) => showToast(String(e.message || e), true));
                  }}
                  className="inline-flex h-8.5 cursor-pointer items-center justify-center gap-1 rounded border border-[#f59e0b] bg-[#78350f]/50 text-xs font-semibold text-[#fde68a] disabled:opacity-45"
                >
                  <RotateCcw size={16} /> 复位
                </button>
              </div>
            </div>
          ) : null}
        </aside>
      ) : null}

      {urlModal ? (
        <div
          className="fixed inset-0 z-[10045] flex items-center justify-center bg-black/75 p-5"
          onClick={() => setUrlModal(null)}
        >
          <div
            className="flex h-[84vh] w-[980px] max-w-[96vw] flex-col overflow-hidden rounded-[12px] border border-[#38bdf8]/50 bg-[#0b1524]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#1e3148] px-4 py-2.5 text-xs">
              <strong className="text-sm text-white">{urlModal.title}</strong>
              <div className="flex items-center gap-2">
                <a
                  href={urlModal.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[#7dd3fc] hover:underline"
                >
                  新窗口打开 <ExternalLink size={15} />
                </a>
                <button
                  type="button"
                  onClick={() => setUrlModal(null)}
                  className="grid h-7 w-7 cursor-pointer place-items-center rounded bg-[#162336] text-[#cbd5e1]"
                >
                  <X size={16} />
                </button>
              </div>
            </div>
            <iframe title={urlModal.title} src={urlModal.url} className="h-full w-full border-0 bg-white" />
          </div>
        </div>
      ) : null}
    </>
  );
}
