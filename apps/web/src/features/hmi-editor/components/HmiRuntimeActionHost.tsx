"use client";

import { TbInput } from "@/components/TbFields";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  EgAlertNotification,
  EgCheck,
  EgClose as X,
  EgExternalLink as ExternalLink,
  EgPlay as Play,
  EgPowerSwitch as Power,
  EgSliders as Sliders,
  EgUndo as RotateCcw,
  EgZap,
  EnergyGlyph,
  resolveEquipmentGlyphName,
} from "@/components/EnergyGlyph";
import {
  NGX_CARD_CLS,
  NGX_INPUT_SM_CLS,
  NgxSelect,
  type NgxSelectOption,
} from "@/components/ngx-inspector-ui";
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
  SITE_CONTROL_MODE_META,
  deriveLocalHvacSequencePlant,
  evaluateClientTuningGuardrail,
  executeControlledSwitch,
  executeControlledTune,
  fetchControlReceipt,
  fetchControlTrajectories,
  fetchControlTuningSpecs,
  fetchHvacSandboxPreview,
  fetchHvacSequenceOverview,
  fetchFeature15mHealthAudit,
  fetchPowerDemandWindow,
  type Feature15mHealthAuditResponse,
  fetchScopedPlatformAlarms,
  fetchScopedPlatformAssets,
  fetchScopedPlatformDevices,
  fetchShadowLedger,
  fetchSiteControlMode,
  matchSequenceUnitForEntity,
  parseSweetSpotBounds,
  recommendTuningSpecsForDevice,
  resolveLiveValueForTuningSpec,
  triggerSiteEmergencyStop,
  updateSiteControlMode,
  writeTbEntityAttributes,
  type ControlReceiptState,
  type ControlTrajectoryRecord,
  type DemandWindowApiResponse,
  type HvacSandboxPreviewResponse,
  type HvacSequencePlantDetail,
  type ShadowLedgerApiResponse,
  type SiteControlAuthorityModeApi,
  type SiteControlModeApiResponse,
  type TbPlatformAlarm,
  type TuningParameterSpec,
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
  deviceType?: string;
}

export interface ActiveUrlModalState {
  title: string;
  url: string;
}

export interface ActiveReceiptStatus {
  kind: "switch" | "tune";
  commandId: string;
  deviceId: string;
  targetState?: "START" | "STOP";
  paramKey?: string;
  paramLabel?: string;
  targetValue?: number;
  unit?: string;
  receiptState: ControlReceiptState;
  message: string;
  elapsedSec?: number;
  transitionWindowSec?: number;
}

type DiagnosticLayerKey = "none" | "cop_heatmap" | "low_delta_t" | "bypass_valve_leak";

const RECEIPT_BADGE_CN: Record<
  ControlReceiptState,
  { label: string; cls: string }
> = {
  accepted: {
    label: "已受理",
    cls: "border-sky-400/50 bg-sky-950/60 text-sky-200",
  },
  transitioning: {
    label: "物理切换中",
    cls: "border-amber-400/50 bg-amber-950/60 text-amber-200",
  },
  confirmed: {
    label: "已物理确认",
    cls: "border-emerald-400/55 bg-emerald-950/60 text-emerald-200",
  },
  planned_offline: {
    label: "已归档调优单",
    cls: "border-sky-400/55 bg-sky-950/60 text-sky-200",
  },
  simulated: {
    label: "演练预检通过",
    cls: "border-cyan-400/55 bg-cyan-950/60 text-cyan-200",
  },
  timeout_unchanged: {
    label: "超时未到位",
    cls: "border-rose-400/55 bg-rose-950/60 text-rose-200",
  },
  unverifiable: {
    label: "仅监测禁远控",
    cls: "border-slate-500/60 bg-slate-900/80 text-slate-300",
  },
  rejected: {
    label: "护栏/联锁拦截",
    cls: "border-rose-400/60 bg-rose-950/65 text-rose-200",
  },
  rejected_fault: {
    label: "重故障联锁拦截",
    cls: "border-rose-400/60 bg-rose-950/65 text-rose-200",
  },
};

const RPC_METHOD_TO_TUNING_KEY: Record<string, string> = {
  setChilledWaterSetpoint: "chilled_water_setpoint",
  setHeatingWaterSetpoint: "heating_water_setpoint",
  setCondenserWaterSetpoint: "condenser_water_setpoint",
  setPumpFrequency: "pump_freq_setpoint",
  setDifferentialPressureSetpoint: "dp_setpoint",
  setAcTemperature: "ac_temp_setpoint",
  setValveOpening: "valve_setpoint_pct",
  setStandbyEcoMode: "standby_eco_mode",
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

export function HmiRuntimeActionHost({ runtimeOnly = false }: { runtimeOnly?: boolean } = {}) {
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

  const [accountCanControl, setAccountCanControl] = useState<boolean>(() => {
    return auth?.role === "TENANT_ADMIN" && !!auth?.token;
  });

  useEffect(() => {
    let cancelled = false;
    if (auth?.role === "TENANT_ADMIN" && auth?.token) {
      setAccountCanControl(true);
      return;
    }
    setAccountCanControl(false);
    const tok = auth?.token || "";
    if (auth?.role !== "CUSTOMER_USER" || !tok || tok === "local-preview-session") {
      return;
    }
    fetch("/api/auth/user", {
      headers: { "X-Authorization": `Bearer ${tok}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((me) => {
        if (cancelled || !me) return;
        setAccountCanControl(me?.additionalInfo?.allowEnergyControl === true && me?.additionalInfo?.energyRole !== "viewer");
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [auth?.role, auth?.token]);

  const urlForcedReadonly =
    searchParams.get("readonly") === "1" ||
    searchParams.get("viewProfile") === "leader";
  const isReadonlyProfile = urlForcedReadonly || !accountCanControl;

  const [candidates, setCandidates] = useState<CandidatePlatformEntity[]>([]);
  const [scopedAlarms, setScopedAlarms] = useState<TbPlatformAlarm[]>([]);
  const quickTuneRequest = useRef(0);
  const [deviceTuningRead, setDeviceTuningRead] = useState<{
    deviceId: string;
    state: "loading" | "error" | "empty" | "ready";
    specs: TuningParameterSpec[];
    explicit?: boolean;
    supportsSwitch?: boolean;
    blockedReason?: string;
    error?: string;
  }>();
  const [drawer, setDrawer] = useState<ActiveDrawerState | null>(null);
  const [promptModal, setPromptModal] = useState<ActivePromptModalState | null>(null);
  const [urlModal, setUrlModal] = useState<ActiveUrlModalState | null>(null);
  const [toast, setToast] = useState<{ text: string; isErr?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [receiptStatus, setReceiptStatus] = useState<ActiveReceiptStatus | null>(null);
  const [pendingSwitchConfirm, setPendingSwitchConfirm] = useState<"START" | "STOP" | null>(null);

  // 五道护栏受控参数微调面板状态
  const [selectedTuneKey, setSelectedTuneKey] = useState<string>("");
  const [tuneTargetStr, setTuneTargetStr] = useState<string>("");
  const [tuneReason, setTuneReason] = useState<string>("2D工艺大屏原位节能微调");
  const [pendingTuneConfirm, setPendingTuneConfirm] = useState(false);

  // 冷热源序列群控、GB 50189 机房能效、四态控制权、需量滑窗、省电图层与影子账本状态
  const [remoteSequencePlant, setRemoteSequencePlant] = useState<HvacSequencePlantDetail | null>(null);
  const [interlockModalOpen, setInterlockModalOpen] = useState(false);
  const [drawerInterlockExpanded, setDrawerInterlockExpanded] = useState(false);
  const [controlModeState, setControlModeState] = useState<SiteControlModeApiResponse>({
    ok: false, siteId: "", mode: "MONITOR_ONLY", estopActive: false, allowRemoteSwitch: false,
  });
  const remoteEnabled = !isReadonlyProfile && controlModeState.ok === true &&
    controlModeState.canSwitch === true && controlModeState.allowRemoteSwitch === true && !controlModeState.estopActive;
  const remoteLive = remoteEnabled && (controlModeState.mode === "ADVISORY" ||
    (controlModeState.mode === "AUTO" && controlModeState.edgeHeartbeatFresh === true));
  const controlEpoch = useRef(0);
  const [pendingEstopConfirm, setPendingEstopConfirm] = useState(false);
  const [demandWindow, setDemandWindow] = useState<DemandWindowApiResponse | null>(null);
  const [diagnosticLayer, setDiagnosticLayer] = useState<DiagnosticLayerKey>("none");
  const [emcDrawerOpen, setEmcDrawerOpen] = useState(false);
  const [emcDrawerTab, setEmcDrawerTab] = useState<
    "control" | "demand" | "shadow" | "sandbox" | "health" | "trajectory"
  >("shadow");
  const [shadowLedger, setShadowLedger] = useState<ShadowLedgerApiResponse | null>(null);
  const [effectiveSandbox, setRemoteSandbox] = useState<HvacSandboxPreviewResponse | null>(null);
  const [trajectories, setTrajectories] = useState<ControlTrajectoryRecord[]>([]);
  const [healthAudit, setHealthAudit] = useState<Feature15mHealthAuditResponse | null>(null);

  useEffect(() => {
    const onOpenCockpit = (ev: Event) => {
      const custom = ev as CustomEvent<{
        tab?: "control" | "demand" | "shadow" | "sandbox" | "health" | "trajectory";
      }>;
      setEmcDrawerTab(custom.detail?.tab || "control");
      setEmcDrawerOpen(true);
    };
    window.addEventListener("ngx-open-emc-cockpit", onOpenCockpit);
    return () => window.removeEventListener("ngx-open-emc-cockpit", onOpenCockpit);
  }, []);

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
    }, 3600);
  }, []);

  // 单机调优白名单按设备读取，避免同类设备间共享型号限幅。
  useEffect(() => {
    const deviceId = drawer?.entityType === "DEVICE" ? drawer.entityId : "";
    if (!deviceId) return;
    let cancelled = false;
    setDeviceTuningRead({ deviceId, state: "loading", specs: [] });
    void fetchControlTuningSpecs(auth, deviceId).then((result) => {
      if (cancelled) return;
      if (!result.ok || result.deviceId !== deviceId) {
        setDeviceTuningRead({
          deviceId,
          state: "error",
          specs: [],
          error: result.error || "平台未返回匹配的设备调优规格",
        });
        return;
      }
      setDeviceTuningRead({
        deviceId,
        state: result.specs.length ? "ready" : "empty",
        specs: result.specs,
        explicit: result.explicit,
        supportsSwitch: result.supportsSwitch,
        blockedReason: result.blockedReason,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [auth, drawer?.entityId, drawer?.entityType]);

  // 需量与推演只使用当前空间的在线费率，打开抽屉或切回窗口后重新取价。
  useEffect(() => {
    const space = siteId || hmiId;
    setDemandWindow(null);
    setRemoteSandbox(null);
    if (!auth.token || !space) return;
    let sequence = 0;
    const refresh = async () => {
      if (document.hidden) return;
      const seq = ++sequence;
      const [demand, sandbox] = await Promise.all([
        fetchPowerDemandWindow(auth, space),
        emcDrawerOpen && emcDrawerTab === "sandbox" ? fetchHvacSandboxPreview(auth, space) : null,
      ]);
      if (sequence !== seq) return;
      setDemandWindow(demand);
      setRemoteSandbox(sandbox);
    };
    void refresh();
    const timer = emcDrawerOpen ? window.setInterval(refresh, 60_000) : undefined;
    window.addEventListener("focus", refresh);
    return () => {
      sequence++;
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [auth, siteId, hmiId, emcDrawerOpen, emcDrawerTab]);

  // 加载项目空间四态控制权与影子节电账本
  useEffect(() => {
    const effSiteId = siteId || hmiId || "";
    setControlModeState({ ok: false, siteId: "", mode: "MONITOR_ONLY", estopActive: false, allowRemoteSwitch: false });
    setPendingSwitchConfirm(null);
    setPendingTuneConfirm(false);
    setShadowLedger(null);
    if (!auth.token || !effSiteId) return;
    let cancelled = false;
    void Promise.all([
      fetchSiteControlMode(auth, effSiteId),
      fetchShadowLedger(auth, effSiteId, 168),
      fetchControlTrajectories(auth, effSiteId, 20),
      fetchFeature15mHealthAudit(auth, effSiteId),
    ]).then(([modeRes, ledgerRes, trajRes, healthRes]) => {
      if (cancelled) return;
      setControlModeState(modeRes);
      setShadowLedger(ledgerRes);
      setTrajectories(trajRes);
      setHealthAudit(healthRes);
    });
    return () => {
      cancelled = true;
    };
  }, [auth, hmiId, siteId]);

  useEffect(() => () => { controlEpoch.current++; quickTuneRequest.current++; }, [auth, siteId, hmiId, isReadonlyProfile]);

  const verifyRemoteAccess = useCallback(async (preview: boolean) => {
    if (!remoteEnabled || (!preview && !remoteLive)) {
      showToast("远控授权已关闭、模式不支持或状态未核实。", true);
      return false;
    }
    const epoch = controlEpoch.current;
    const fresh = await fetchSiteControlMode(auth, siteId || hmiId || "");
    if (controlEpoch.current !== epoch) return false;
    setControlModeState(fresh);
    if (fresh.ok !== true || fresh.siteId !== controlModeState.siteId || fresh.estopActive !== false ||
        fresh.allowRemoteSwitch !== true || fresh.canSwitch !== true || (!preview && fresh.mode !== "ADVISORY" &&
        !(fresh.mode === "AUTO" && fresh.edgeHeartbeatFresh === true))) {
      showToast("远控授权或控制模式发生变化，已取消操作。", true);
      return false;
    }
    return true;
  }, [auth, siteId, hmiId, remoteEnabled, remoteLive, controlModeState.siteId, showToast]);

  const handleSwitchControlMode = useCallback(
    async (nextMode: SiteControlAuthorityModeApi) => {
      if (isReadonlyProfile) return;
      if (controlModeState.estopActive) {
        showToast("当前处于 E_STOP 硬急停锁死态，请先解除急停再切换模式", true);
        return;
      }
      const effSite = siteId || effectiveSequencePlantRef.current?.siteId || hmiId || "local-plant";
      try {
        const updated = await updateSiteControlMode(auth, {
          siteId: effSite,
          mode: nextMode,
        });
        if (updated?.ok !== true) throw new Error("平台未确认操作");
        setControlModeState(await fetchSiteControlMode(auth, effSite));
        showToast(`项目空间控制权已切换为「${SITE_CONTROL_MODE_META[nextMode].label}」`);
      } catch {
        setControlModeState(prev => ({ ...prev, ok: false, allowRemoteSwitch: false }));
        showToast("平台未确认模式变更，已暂停远程操作，请刷新核实。", true);
      }
    },
    [auth, controlModeState.estopActive, hmiId, isReadonlyProfile, showToast, siteId],
  );

  const handleToggleEmergencyStop = useCallback(
    async (nextActive: boolean) => {
      if (isReadonlyProfile) return;
      setPendingEstopConfirm(false);
      const effSite = siteId || effectiveSequencePlantRef.current?.siteId || hmiId || "local-plant";
      try {
        const updated = await triggerSiteEmergencyStop(auth, {
          siteId: effSite,
          active: nextActive,
        });
        if (updated?.ok !== true) throw new Error("平台未确认操作");
        setControlModeState(await fetchSiteControlMode(auth, effSite));
        showToast(
          nextActive
            ? "已触发项目空间一键硬急停 (E_STOP)，全部自动与远程控制已硬锁死！"
            : "已解除硬急停并退回「只监测」安全态",
          nextActive,
        );
      } catch {
        setControlModeState(prev => ({ ...prev, ok: false, allowRemoteSwitch: false }));
        showToast("未收到平台急停状态确认，请立即核实现场状态。", true);
      }
    },
    [auth, hmiId, isReadonlyProfile, showToast, siteId],
  );

  /**
   * WP3.3 · 执行带工控联锁前置校验的受控启停，并轮询四态物理回执。
   */
  const runGuardedSwitch = useCallback(
    async (deviceId: string, deviceLabel: string, targetState: "START" | "STOP") => {
      if (isReadonlyProfile) {
        showToast(
          !accountCanControl
            ? "当前账号为只读观察权限，禁止下发设备启停指令"
            : "当前处于只读汇报锁模式，禁止下发设备启停指令",
          true,
        );
        return;
      }
      if (controlModeState.estopActive) {
        showToast("项目空间处于 E_STOP 硬急停锁定态，已阻断远程启停下发", true);
        return;
      }
      setPendingSwitchConfirm(null);
      clearReceiptPoll();
      setBusy(true);
      try {
        if (!(await verifyRemoteAccess(false))) return;
        const res = await executeControlledSwitch(auth, {
          deviceId,
          targetState,
          reason: `2D工艺图受控${targetState === "START" ? "启动" : "停机"}`,
        });
        if (!res.ok) {
          const msg = res.blockedReason || "未通过现场远程允许位或水路联锁前置校验";
          setReceiptStatus({
            kind: "switch",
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
          kind: "switch",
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
                patchLiveValue(deviceId, "sys_run_state", targetState === "START" ? 3 : 1);
                patchLiveValue(deviceId, "running", targetState === "START");
                setReceiptStatus({
                  kind: "switch",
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
                rec.receiptState === "rejected" ||
                rec.receiptState === "rejected_fault"
              ) {
                clearReceiptPoll();
                const failMsg =
                  rec.receiptState === "timeout_unchanged"
                    ? `超过 ${rec.transitionWindowSec}s 过渡窗口设备状态仍未切换，请核查现场控制柜与水路联锁`
                    : "现场未回传有效运行态测点，保持仅监测状态";
                setReceiptStatus({
                  kind: "switch",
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
                  kind: "switch",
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
    [
      accountCanControl,
      auth,
      clearReceiptPoll,
      verifyRemoteAccess,
      controlModeState.estopActive,
      controlModeState.mode,
      isReadonlyProfile,
      patchLiveValue,
      showToast,
    ],
  );

  /**
   * 五道工控护栏 · 受控连续参数微调（支持演练预检 dryRun 与实发物理回读跟踪）。
   */
  const runGuardedTune = useCallback(
    async (opts: {
      deviceId: string;
      deviceLabel: string;
      spec: TuningParameterSpec;
      targetValue: number;
      currentValue: number | null;
      dryRun: boolean;
      allowOfflinePlan: boolean;
      reason: string;
    }) => {
      if (isReadonlyProfile) {
        showToast(
          !accountCanControl
            ? "当前账号为只读观察权限，禁止执行远程参数微调"
            : "当前处于只读汇报锁模式，禁止执行远程参数微调",
          true,
        );
        return;
      }
      if (!opts.dryRun && controlModeState.estopActive) {
        showToast("项目空间处于 E_STOP 硬急停锁定态，已阻断远程参数微调下发", true);
        return;
      }
      if (
        !opts.dryRun &&
        (controlModeState.mode === "MONITOR_ONLY" || controlModeState.mode === "SHADOW")
      ) {
        showToast(
          `当前控制权为「${SITE_CONTROL_MODE_META[controlModeState.mode].label}」，仅允许「演练预检」，实发请切至「人工确认」`,
          true,
        );
        return;
      }
      setPendingTuneConfirm(false);
      const clientCheck = evaluateClientTuningGuardrail(
        opts.spec,
        opts.targetValue,
        opts.currentValue,
      );
      if (!clientCheck.allowed) {
        setReceiptStatus({
          kind: "tune",
          commandId: `local-guard-${Date.now()}`,
          deviceId: opts.deviceId,
          paramKey: opts.spec.key,
          paramLabel: opts.spec.label,
          targetValue: opts.targetValue,
          unit: opts.spec.unit,
          receiptState: "rejected",
          message: clientCheck.message,
        });
        showToast(clientCheck.message, true);
        return;
      }

      if (!opts.dryRun) {
        clearReceiptPoll();
      }
      setBusy(true);
      try {
        if (!(await verifyRemoteAccess(opts.dryRun))) return;
        const res = await executeControlledTune(auth, {
          deviceId: opts.deviceId,
          paramKey: opts.spec.key,
          targetValue: opts.targetValue,
          currentValue: opts.currentValue,
          dryRun: opts.dryRun,
          allowOfflinePlan: opts.allowOfflinePlan,
          reason: opts.reason || `2D大屏微调 ${opts.spec.label}`,
        });

        if (!res.ok) {
          const msg = res.blockedReason || "未通过五道工控护栏或设备联锁校验";
          setReceiptStatus({
            kind: "tune",
            commandId: res.commandId,
            deviceId: opts.deviceId,
            paramKey: opts.spec.key,
            paramLabel: opts.spec.label,
            targetValue: opts.targetValue,
            unit: opts.spec.unit,
            receiptState: res.receiptState || "rejected",
            message: msg,
          });
          showToast(msg, true);
          return;
        }

        if (opts.dryRun || res.receiptState === "simulated") {
          setReceiptStatus({
            kind: "tune",
            commandId: res.commandId,
            deviceId: opts.deviceId,
            paramKey: opts.spec.key,
            paramLabel: opts.spec.label,
            targetValue: res.targetValue,
            unit: opts.spec.unit,
            receiptState: "simulated",
            message: `演练预检通过：目标 ${res.targetValue}${opts.spec.unit} 符合安全边界 [${opts.spec.safeMin}, ${opts.spec.safeMax}]${opts.spec.unit} 与单步防冲击护栏`,
          });
          showToast(`✓ 演练预检通过：可安全微调至 ${res.targetValue}${opts.spec.unit}`);
          return;
        }

        if (!res.executedLive || res.receiptState === "planned_offline") {
          const offlineNote =
            res.note ||
            `设备当前未开放远程位或处于离线监测，已归档受控调优单（目标 ${res.targetValue}${opts.spec.unit}）并记录控制审计`;
          setReceiptStatus({
            kind: "tune",
            commandId: res.commandId,
            deviceId: opts.deviceId,
            paramKey: opts.spec.key,
            paramLabel: opts.spec.label,
            targetValue: res.targetValue,
            unit: opts.spec.unit,
            receiptState: "planned_offline",
            message: offlineNote,
          });
          showToast(`已生成受控调优单：${opts.spec.label} → ${res.targetValue}${opts.spec.unit}`);
          return;
        }

        const winSec = res.transitionWindowSec ?? 45;
        setReceiptStatus({
          kind: "tune",
          commandId: res.commandId,
          deviceId: opts.deviceId,
          paramKey: opts.spec.key,
          paramLabel: opts.spec.label,
          targetValue: res.targetValue,
          unit: opts.spec.unit,
          receiptState: "transitioning",
          transitionWindowSec: winSec,
          elapsedSec: 0,
          message: `微调指令已下发（目标 ${res.targetValue}${opts.spec.unit}），等待遥测物理回读确认（窗口 ${winSec}s）…`,
        });
        showToast(`已下发「${opts.deviceLabel}」${opts.spec.label} → ${res.targetValue}${opts.spec.unit}`);

        pollTimerRef.current = window.setInterval(() => {
          void fetchControlReceipt(auth, res.commandId)
            .then((rec) => {
              if (rec.receiptState === "confirmed") {
                clearReceiptPoll();
                const confirmedVal = rec.currentValue ?? opts.targetValue;
                for (const alias of opts.spec.telemetryAliases ?? [opts.spec.key]) {
                  patchLiveValue(opts.deviceId, alias, confirmedVal);
                }
                setReceiptStatus({
                  kind: "tune",
                  commandId: rec.commandId,
                  deviceId: opts.deviceId,
                  paramKey: opts.spec.key,
                  paramLabel: opts.spec.label,
                  targetValue: opts.targetValue,
                  unit: opts.spec.unit,
                  receiptState: "confirmed",
                  elapsedSec: rec.elapsedSec,
                  transitionWindowSec: rec.transitionWindowSec,
                  message: `物理回读已确认达标：当前 ${confirmedVal}${opts.spec.unit}（用时 ${rec.elapsedSec}s）`,
                });
                showToast(`✓ 物理回读确认：「${opts.deviceLabel}」已稳定在 ${confirmedVal}${opts.spec.unit}`);
              } else if (
                rec.receiptState === "timeout_unchanged" ||
                rec.receiptState === "unverifiable" ||
                rec.receiptState === "rejected" ||
                rec.receiptState === "rejected_fault"
              ) {
                clearReceiptPoll();
                const warnMsg =
                  rec.receiptState === "timeout_unchanged"
                    ? `超过 ${rec.transitionWindowSec}s 尚未观测到参数到位（当前 ${rec.currentValue ?? "--"}${opts.spec.unit}），请核查现场 PLC 闭环控制回路`
                    : "设备尚未回传该设定点遥测，请核查网关采集映射";
                setReceiptStatus({
                  kind: "tune",
                  commandId: rec.commandId,
                  deviceId: opts.deviceId,
                  paramKey: opts.spec.key,
                  paramLabel: opts.spec.label,
                  targetValue: opts.targetValue,
                  unit: opts.spec.unit,
                  receiptState: rec.receiptState,
                  elapsedSec: rec.elapsedSec,
                  transitionWindowSec: rec.transitionWindowSec,
                  message: warnMsg,
                });
                showToast(warnMsg, true);
              } else {
                setReceiptStatus({
                  kind: "tune",
                  commandId: rec.commandId,
                  deviceId: opts.deviceId,
                  paramKey: opts.spec.key,
                  paramLabel: opts.spec.label,
                  targetValue: opts.targetValue,
                  unit: opts.spec.unit,
                  receiptState: rec.receiptState,
                  elapsedSec: rec.elapsedSec,
                  transitionWindowSec: rec.transitionWindowSec,
                  message: `等待设备设定值回读到位（${rec.elapsedSec}s / ${rec.transitionWindowSec}s）…`,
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
    [
      accountCanControl,
      auth,
      clearReceiptPoll,
      verifyRemoteAccess,
      controlModeState.estopActive,
      controlModeState.mode,
      isReadonlyProfile,
      patchLiveValue,
      showToast,
    ],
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

  useEffect(() => {
    if (!auth.token) return;
    let cancelled = false;
    void fetchHvacSequenceOverview(auth, { siteId: siteId || undefined, includeDemo: true })
      .then((res) => {
        if (cancelled) return;
        if (res?.hasPlant && res.activePlant) {
          setRemoteSequencePlant(res.activePlant);
        } else {
          setRemoteSequencePlant(null);
        }
      })
      .catch(() => {
        if (!cancelled) setRemoteSequencePlant(null);
      });
    return () => {
      cancelled = true;
    };
  }, [auth, siteId]);

  const openInspectorDrawer = useCallback(
    (
      objectId: string,
      objectName: string,
      sym: TbScadaSymbolBinding,
      resolved: { id: string; name: string; label?: string; entityType?: string; type?: string },
    ) => {
      quickTuneRequest.current++;
      const entLabel = resolved.label || resolved.name;
      setPendingSwitchConfirm(null);
      setPendingTuneConfirm(false);
      setSelectedTuneKey("");
      setTuneTargetStr("");
      setDrawer({
        objectId,
        objectLabel: objectName || entLabel,
        binding: sym,
        entityId: resolved.id,
        entityLabel: entLabel,
        entityType: resolved.entityType === "ASSET" ? "ASSET" : "DEVICE",
        ...(resolved.type ? { deviceType: resolved.type } : {}),
      });
    },
    [],
  );

  const executeInteraction = useCallback(
    async (
      objectId: string,
      objectName: string,
      sym: TbScadaSymbolBinding,
      act: TbElementInteraction,
      aliases: Record<string, TbEntityAlias>,
    ) => {
      if (!act || act.type === "NONE") return;
      const request = ++quickTuneRequest.current;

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
        const cand = candidates.find((c) => c.id === resolved.id);
        openInspectorDrawer(objectId, objectName, sym, {
          ...resolved,
          ...(cand?.type ? { type: cand.type } : {}),
        });
        return;
      }

      if (isReadonlyProfile) {
        showToast(
          !accountCanControl
            ? "当前账号为只读观察权限，禁止下发设备控制或参数修改指令"
            : "当前处于只读汇报锁模式，禁止下发设备控制或参数修改指令",
          true,
        );
        return;
      }

      if (act.type === "EXECUTE_RPC") {
        const method = (act.rpcMethod || "setSystemPower").trim();
        const mode = act.paramMode || "fixed";

        // 全部 7 项连续微调方法统一收敛走 /api/energy/control/tune，禁止直穿 /api/plugins/rpc/oneway/
        const mappedTuneKey = RPC_METHOD_TO_TUNING_KEY[method];
        let mappedSpec: TuningParameterSpec | undefined;
        if (mappedTuneKey) {
          const contract = await fetchControlTuningSpecs(auth, resolved.id);
          if (request !== quickTuneRequest.current) return;
          mappedSpec = contract.specs.find(s => s.key === mappedTuneKey);
          if (!contract.ok || !mappedSpec) {
            showToast(contract.ok ? "该设备未开放此调节参数" : "无法核实该设备调优白名单", true);
            return;
          }
        }

        if (mode === "prompt_input" && mappedSpec) {
          const curVal = String(
            resolveLiveValueForTuningSpec(liveValues[resolved.id], mappedSpec) ??
              act.defaultValue ??
              mappedSpec.safeMin,
          );
          setPromptModal({
            title:
              act.promptLabel ||
              `${resolved.label || resolved.name} · ${mappedSpec.label}`,
            ...(mappedSpec.unit || act.promptUnit
              ? { unit: mappedSpec.unit || act.promptUnit }
              : {}),
            min: mappedSpec.safeMin,
            max: mappedSpec.safeMax,
            step: act.promptStep ?? 0.5,
            ...(act.confirmText ? { confirmText: act.confirmText } : {}),
            value: curVal,
            onConfirm: async (valStr) => {
              const num = Number(valStr);
              const curLive = resolveLiveValueForTuningSpec(
                liveValues[resolved.id],
                mappedSpec,
              );
              await runGuardedTune({
                deviceId: resolved.id,
                deviceLabel: resolved.label || resolved.name,
                spec: mappedSpec,
                targetValue: num,
                currentValue: curLive,
                dryRun: false,
                allowOfflinePlan: false,
                reason: `2D大屏快捷微调 ${mappedSpec.label}`,
              });
            },
          });
          return;
        }

        // 启停类动作统一收敛走受控启停通道 POST /api/energy/control/switch（D5）
        if (mode === "toggle" || method === "setSwitch" || method === "setSystemPower" || method === "start" || method === "stop") {
          const contract = await fetchControlTuningSpecs(auth, resolved.id);
          if (request !== quickTuneRequest.current) return;
          if (!contract.ok || !contract.supportsSwitch) {
            showToast(contract.blockedReason || contract.error || "该设备未开放远程启停", true);
            return;
          }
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
        const rawTargetNum = Number(params.targetValue ?? params.value ?? NaN);
        if (mappedSpec && Number.isFinite(rawTargetNum)) {
          await runGuardedTune({
            deviceId: resolved.id,
            deviceLabel: resolved.label || resolved.name,
            spec: mappedSpec,
            targetValue: rawTargetNum,
            currentValue: resolveLiveValueForTuningSpec(liveValues[resolved.id], mappedSpec),
            dryRun: false,
            allowOfflinePlan: false,
            reason: `2D大屏定值微调 ${mappedSpec.label}`,
          });
          return;
        }

        // O1 工控安全边界：非白名单裸 RPC 已由后端 EnergyRpcControlGuardConfig 全局封堵 (HTTP 403)
        showToast(
          `工控护栏已拦截未登记裸 RPC (${method})，请通过受控启停或 7 项白名单参数微调下发`,
          true,
        );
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
        const raw = act.attributeValue ?? "";
        const num = Number(raw);
        const val = Number.isFinite(num) && String(raw).trim() !== "" ? num : raw;
        await writeTbEntityAttributes(auth, entType, resolved.id, scope, { [attrKey]: val });
        patchLiveValue(resolved.id, attrKey, val);
        showToast(`已写入属性 ${attrKey} = ${val}`);
      }
    },
    [
      accountCanControl,
      auth,
      candidates,
      hmiId,
      isReadonlyProfile,
      liveValues,
      nav,
      openInspectorDrawer,
      patchLiveValue,
      runGuardedSwitch,
      runGuardedTune,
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
              : sym.targetDevice
                ? { type: "OPEN_DEVICE_DRAWER" }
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

  const effectiveSequencePlant = useMemo<HvacSequencePlantDetail | null>(() => {
    const localDerived = deriveLocalHvacSequencePlant({
      siteId: siteId || hmiId || "local-plant",
      siteTitle: screenMeta.title || "冷热源机房",
      tariffPriceCnyPerKwh: demandWindow?.tariffPriceCnyPerKwh ?? undefined,
      candidates,
      liveValues,
    });
    if (
      remoteSequencePlant &&
      Array.isArray(remoteSequencePlant.units) &&
      remoteSequencePlant.units.length > 0 &&
      siteId && remoteSequencePlant.siteId === siteId
    ) {
      return remoteSequencePlant;
    }
    return localDerived;
  }, [candidates, hmiId, liveValues, remoteSequencePlant, screenMeta.title, siteId, demandWindow]);

  const effectiveSequencePlantRef = useRef<HvacSequencePlantDetail | null>(null);
  effectiveSequencePlantRef.current = effectiveSequencePlant;

  const currentPrice = demandWindow?.tariffPriceCnyPerKwh;
  const priceLabel = (price: number | undefined | null) => typeof price === "number" && Number.isFinite(price) && price >= 0
    ? "¥" + price.toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 8 }) + "/kWh" : "—";

  const drawerSequenceUnit = useMemo(() => {
    if (!drawer || drawer.entityType !== "DEVICE") return null;
    return matchSequenceUnitForEntity(
      effectiveSequencePlant,
      drawer.entityId,
      `${drawer.entityLabel} ${drawer.objectLabel}`,
      drawer.deviceType || "",
    );
  }, [drawer, effectiveSequencePlant]);

  // 启停与连续调节相互独立。仅有启停的设备也会返回空的调节列表。
  const drawerSupportsPowerSwitch = drawer?.entityType === "DEVICE" &&
    deviceTuningRead?.deviceId === drawer.entityId && deviceTuningRead.supportsSwitch === true;

  const drawerRecommendation = useMemo(() => {
    if (!drawer || drawer.entityType !== "DEVICE") {
      return { applicable: [] as TuningParameterSpec[], primaryKey: null };
    }
    const deviceSpecs = deviceTuningRead?.deviceId === drawer.entityId && deviceTuningRead.state === "ready"
      ? deviceTuningRead.specs
      : [];
    if (deviceTuningRead?.explicit) return { applicable: deviceSpecs, primaryKey: deviceSpecs[0]?.key ?? null };
    return recommendTuningSpecsForDevice(
      deviceSpecs,
      `${drawer.entityLabel} ${drawer.objectLabel} ${drawer.deviceType || ""}`,
      drawerBucket,
    );
  }, [drawer, drawerBucket, deviceTuningRead]);

  const activeTuneSpec = useMemo(
    () =>
      drawerRecommendation.applicable.find((s) => s.key === selectedTuneKey) ??
      drawerRecommendation.applicable[0],
    [drawerRecommendation.applicable, selectedTuneKey],
  );

  const activeTuneCurrentVal = useMemo(
    () => resolveLiveValueForTuningSpec(drawerBucket, activeTuneSpec),
    [drawerBucket, activeTuneSpec],
  );

  const parsedTuneTarget = tuneTargetStr.trim() ? Number(tuneTargetStr) : NaN;
  const activeGuardrailCheck = useMemo(
    () =>
      evaluateClientTuningGuardrail(
        activeTuneSpec,
        parsedTuneTarget,
        activeTuneCurrentVal,
      ),
    [activeTuneCurrentVal, activeTuneSpec, parsedTuneTarget],
  );

  const tuneSelectOptions = useMemo<NgxSelectOption[]>(
    () =>
      drawerRecommendation.applicable.map((spec) => ({
        value: spec.key,
        label: spec.unit ? `${spec.label} (${spec.unit})` : spec.label,
        ...(spec.key === drawerRecommendation.primaryKey ? { badge: "推荐" } : {}),
        hint: `安全区间 [${spec.safeMin}, ${spec.safeMax}]${spec.unit}`,
      })),
    [drawerRecommendation],
  );

  const handleSelectTuneParam = useCallback(
    (nextKey: string) => {
      setSelectedTuneKey(nextKey);
      setPendingTuneConfirm(false);
      const spec = drawerRecommendation.applicable.find((s) => s.key === nextKey);
      if (!spec) return;
      const liveCur = resolveLiveValueForTuningSpec(drawerBucket, spec);
      if (liveCur !== null) {
        setTuneTargetStr(String(liveCur));
      } else {
        const mid = Math.round(((spec.safeMin + spec.safeMax) / 2) * 2) / 2;
        setTuneTargetStr(String(spec.key === "standby_eco_mode" ? 1 : mid));
      }
    },
    [drawerBucket, drawerRecommendation.applicable],
  );

  useEffect(() => {
    if (activeTuneSpec && activeTuneSpec.key !== selectedTuneKey) handleSelectTuneParam(activeTuneSpec.key);
  }, [activeTuneSpec, selectedTuneKey, handleSelectTuneParam]);

  const applyStepDelta = useCallback(
    (delta: number) => {
      if (!activeTuneSpec) return;
      setPendingTuneConfirm(false);
      const base = Number.isFinite(parsedTuneTarget)
        ? parsedTuneTarget
        : (activeTuneCurrentVal ?? activeTuneSpec.safeMin);
      const clamped = Math.min(
        activeTuneSpec.safeMax,
        Math.max(activeTuneSpec.safeMin, Math.round((base + delta) * 10) / 10),
      );
      setTuneTargetStr(String(clamped));
    },
    [activeTuneCurrentVal, activeTuneSpec, parsedTuneTarget],
  );

  const eerBadgeClass = (level?: string): string => {
    switch (level) {
      case "excellent":
        return "border-emerald-400/45 bg-emerald-500/18 text-emerald-200";
      case "good":
        return "border-sky-400/45 bg-sky-500/18 text-sky-200";
      case "qualified":
        return "border-amber-400/45 bg-amber-500/18 text-amber-200";
      case "suboptimal":
        return "border-rose-400/45 bg-rose-500/18 text-rose-200";
      default:
        return "border-slate-500/45 bg-slate-800/80 text-slate-300";
    }
  };

  return (
    <>
      {/* 2D 运行态冷热源机房 GB 50189 能效、四态控制权 + E_STOP、省电诊断图层与影子节电账本总览栏 */}
      {runtimeOnly && effectiveSequencePlant ? (
        <div
          data-testid="hmi-plant-sequence-hud"
          className="pointer-events-auto fixed top-[54px] left-4 z-40 flex max-w-[calc(100vw-32px)] flex-col gap-1.5 rounded-[12px] border border-[#1f324d] bg-[#081120]/94 px-3.5 py-2 text-[12px] text-[#e6f0fc] shadow-[0_8px_24px_rgba(2,6,23,0.62)] backdrop-blur"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 font-semibold text-white">
              <EnergyGlyph
                name={effectiveSequencePlant.heatingMode ? "air-source-heat-pump" : "centrifugal-chiller"}
                size={17}
                className="shrink-0 text-[#38bdf8]"
              />
              <span>{effectiveSequencePlant.heatingMode ? "COPs" : "EERs"}</span>
              <strong className="font-mono text-[13.5px] text-[#7dd3fc]">
                {effectiveSequencePlant.plantEer > 0 ? effectiveSequencePlant.plantEer.toFixed(2) : "未装表"}
              </strong>
            </span>
            <span
              className={`rounded-[6px] border px-2 py-0.5 text-[11px] font-semibold ${eerBadgeClass(
                effectiveSequencePlant.eerGradeLevel,
              )}`}
            >
              GB 50189 · {effectiveSequencePlant.eerGradeLabel}
            </span>
            <span className="text-[#9fb5d1]">
              负荷{" "}
              <strong className="font-mono text-amber-300">
                {effectiveSequencePlant.effectiveThermalLoadKw.toFixed(0)} kW
              </strong>{" "}
              · ΔT{" "}
              <strong
                className={`font-mono ${
                  effectiveSequencePlant.lowDeltaTSyndrome ? "text-rose-300" : "text-slate-100"
                }`}
              >
                {effectiveSequencePlant.waterDeltaTC.toFixed(1)}℃
              </strong>
            </span>
            <span className="rounded-[6px] border border-[#283d59] bg-[#0e1a2c] px-2 py-0.5 text-[11.5px] text-[#cbd5e1]">
              序列：{effectiveSequencePlant.currentRunningCount}→{effectiveSequencePlant.optimalRunningCount}台 ·{" "}
              <strong className="text-[#7dd3fc]">{effectiveSequencePlant.decision.actionLabel}</strong>
            </span>

            {demandWindow ? (
              <span
                data-testid="hmi-demand-window-pill"
                className={`rounded-[6px] border px-2 py-0.5 font-mono text-[11px] font-semibold ${
                  demandWindow.overrunRisk
                    ? "border-rose-400/55 bg-rose-500/20 text-rose-200"
                    : "border-emerald-400/35 bg-emerald-500/12 text-emerald-200"
                }`}
                title={demandWindow.recommendedAction}
              >
                需量 {demandWindow.projected15mDemandKw.toFixed(0)}/{demandWindow.contractDemandKw.toFixed(0)} kW
              </span>
            ) : null}

            <button
              type="button"
              onClick={() => setInterlockModalOpen(true)}
              className="inline-flex h-[28px] cursor-pointer items-center gap-1.5 rounded-[7px] border border-[#38bdf8]/45 bg-[#0ea5e9]/16 px-2.5 text-[11.5px] font-semibold text-[#7dd3fc] transition-colors hover:bg-[#0ea5e9]/28 hover:text-white"
            >
              <EnergyGlyph name="butterfly-valve" size={16} className="shrink-0" />
              七步联锁票
            </button>

            <button
              type="button"
              data-testid="hmi-open-emc-drawer-btn"
              onClick={() => setEmcDrawerOpen(true)}
              className="inline-flex h-[28px] cursor-pointer items-center gap-1.5 rounded-[7px] border border-emerald-400/45 bg-emerald-500/16 px-2.5 text-[11.5px] font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/28 hover:text-white"
            >
              <EnergyGlyph name="dashboard-kpi" size={16} className="shrink-0" />
              影子账本 & 24h沙箱
            </button>
          </div>

          {/* 第二行：省电诊断叠加图层 + 四态控制权与 E_STOP（领导只读视图严格隐藏控制权切换与急停按钮） */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#182940] pt-1.5">
            <div
              data-testid="hmi-diagnostic-layer-toggle"
              className="flex flex-wrap items-center gap-1"
            >
              <span className="mr-1 text-[11px] font-medium text-[#8ba4c7]">省电诊断图层：</span>
              {(
                [
                  ["none", "标准工况"],
                  ["cop_heatmap", "COP甜点热力"],
                  ["low_delta_t", "ΔT小温差"],
                  ["bypass_valve_leak", "停机未关阀旁通"],
                ] as const
              ).map(([layerKey, label]) => (
                <button
                  key={layerKey}
                  type="button"
                  onClick={() => setDiagnosticLayer(layerKey)}
                  className={`h-[25px] cursor-pointer rounded-[6px] border px-2 text-[11px] font-semibold transition ${
                    diagnosticLayer === layerKey
                      ? "border-[#38bdf8] bg-[#0ea5e9]/26 text-white"
                      : "border-[#21354f] bg-[#0d192b] text-[#9ab0cd] hover:text-white"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {!isReadonlyProfile ? (
              <div
                data-testid="hmi-control-mode-bar"
                className="flex flex-wrap items-center gap-1"
              >
                {(["MONITOR_ONLY", "SHADOW", "ADVISORY", "AUTO"] as const).map((mKey) => (
                  <button
                    key={mKey}
                    type="button"
                    disabled={controlModeState.estopActive}
                    onClick={() => void handleSwitchControlMode(mKey)}
                    title={SITE_CONTROL_MODE_META[mKey].desc}
                    className={`h-[25px] cursor-pointer rounded-[6px] border px-2 text-[11px] font-semibold transition disabled:opacity-45 ${
                      controlModeState.mode === mKey && !controlModeState.estopActive
                        ? mKey === "AUTO"
                          ? "border-emerald-400 bg-emerald-500/28 text-white"
                          : "border-sky-400 bg-sky-500/26 text-white"
                        : "border-[#223752] bg-[#0d192b] text-[#9ab0cd] hover:text-white"
                    }`}
                  >
                    {SITE_CONTROL_MODE_META[mKey].shortLabel}
                  </button>
                ))}

                {controlModeState.estopActive ? (
                  <button
                    type="button"
                    data-testid="hmi-estop-btn"
                    onClick={() => void handleToggleEmergencyStop(false)}
                    className="ml-1 inline-flex h-[26px] cursor-pointer items-center gap-1 rounded-[6px] border border-amber-300 bg-rose-600 px-2.5 text-[11px] font-bold text-white shadow"
                  >
                    <Power size={15} className="shrink-0" />
                    解除急停 (E_STOP已锁)
                  </button>
                ) : pendingEstopConfirm ? (
                  <span className="ml-1 inline-flex items-center gap-1 rounded-[6px] border border-rose-400 bg-rose-950/90 px-2 py-0.5 text-[11px] text-rose-100">
                    确认硬急停？
                    <button
                      type="button"
                      onClick={() => void handleToggleEmergencyStop(true)}
                      className="cursor-pointer rounded bg-rose-600 px-1.5 py-0.5 font-bold text-white"
                    >
                      立即锁死
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingEstopConfirm(false)}
                      className="cursor-pointer px-1 text-slate-300"
                    >
                      取消
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    data-testid="hmi-estop-btn"
                    onClick={() => setPendingEstopConfirm(true)}
                    className="ml-1 inline-flex h-[26px] cursor-pointer items-center gap-1 rounded-[6px] border border-rose-400/70 bg-rose-600/28 px-2.5 text-[11px] font-bold text-rose-200 transition hover:bg-rose-600 hover:text-white"
                  >
                    <Power size={15} className="shrink-0" />
                    一键急停
                  </button>
                )}
              </div>
            ) : null}
          </div>

          {/* 省电诊断图层即时高亮结论条 */}
          {diagnosticLayer !== "none" ? (
            <div
              data-testid="hmi-diagnostic-layer-summary"
              className="flex flex-wrap items-center gap-2 rounded-[8px] border border-[#274264] bg-[#0c1a2e] px-2.5 py-1.5 text-[11.5px]"
            >
              {diagnosticLayer === "cop_heatmap" ? (
                <>
                  <strong className="text-sky-300">COP 甜点热力诊断：</strong>
                  {effectiveSequencePlant.units.map((u) => {
                    const b = parseSweetSpotBounds(u.sweetSpotRange);
                    const sweet = u.currentlyRunning && u.currentPlrPct >= b.min && u.currentPlrPct <= b.max;
                    return (
                      <span
                        key={u.deviceId}
                        className={`rounded px-2 py-0.5 font-mono text-[11px] ${
                          u.faulted
                            ? "bg-rose-500/25 text-rose-200"
                            : !u.currentlyRunning
                              ? "bg-slate-800 text-slate-400"
                              : sweet
                                ? "bg-emerald-500/22 text-emerald-200"
                                : "bg-amber-500/22 text-amber-200"
                        }`}
                      >
                        {u.deviceName}: {u.currentlyRunning ? `${u.currentPlrPct.toFixed(0)}%` : "待命"} (COP{" "}
                        {u.currentCop > 0 ? u.currentCop.toFixed(2) : u.copDisplay || "未装表"})
                      </span>
                    );
                  })}
                </>
              ) : diagnosticLayer === "low_delta_t" ? (
                <span className={effectiveSequencePlant.lowDeltaTSyndrome ? "text-rose-200" : "text-emerald-200"}>
                  <strong>供回水温差诊断：</strong>
                  供水 {effectiveSequencePlant.supplyWaterTempC.toFixed(1)}℃ / 回水{" "}
                  {effectiveSequencePlant.returnWaterTempC.toFixed(1)}℃（ΔT ={" "}
                  {effectiveSequencePlant.waterDeltaTC.toFixed(2)}℃）·{" "}
                  {effectiveSequencePlant.hydraulicHealthNote}
                </span>
              ) : (
                <span
                  className={
                    (effectiveSequencePlant.bypassValveLeakCount ?? 0) > 0
                      ? "text-rose-200"
                      : "text-emerald-200"
                  }
                >
                  <strong>停机支路电动阀严密性诊断：</strong>
                  {(effectiveSequencePlant.bypassValveLeakCount ?? 0) > 0
                    ? `检出 ${effectiveSequencePlant.bypassValveLeakCount} 台停机主机支路蝶阀开度大于 5%（${(
                        effectiveSequencePlant.bypassLeakUnitNames ?? []
                      ).join("、")}），请立即关阀阻断冷冻水短路混水！`
                    : "全部停机热备支路蝶阀均已关严（开度 ≤ 5%），无旁通串水损耗"}
                </span>
              )}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* 影子节电账本、24h RC+TOU 沙箱预演与控制轨迹回放抽屉 */}
      {emcDrawerOpen ? (
        <div
          className="fixed inset-0 z-[10042] flex justify-end bg-black/65 backdrop-blur-[2px]"
          onClick={() => setEmcDrawerOpen(false)}
        >
          <aside
            data-testid="hmi-shadow-and-sandbox-drawer"
            data-allow-text-select="true"
            className="flex h-full w-[min(94vw,640px)] flex-col overflow-hidden border-l border-[#233956] bg-[#0c1626] text-[#e6f0fc] shadow-2xl select-text"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex h-[56px] shrink-0 items-center justify-between border-b border-[#1f324d] px-5">
              <div className="flex items-center gap-2.5">
                <EnergyGlyph name="dashboard-kpi" size={20} className="shrink-0 text-emerald-300" />
                <div>
                  <strong className="text-[15px] font-semibold text-white">
                    EMC 省电诊断账本 · 24h 沙箱与控制轨迹
                  </strong>
                  <span className="ml-2 text-[11.5px] text-[#8ea8cb]">
                    {effectiveSequencePlant?.siteName || siteId || "当前项目空间"}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEmcDrawerOpen(false)}
                className="grid h-[34px] w-[34px] cursor-pointer place-items-center rounded-[8px] border border-[#283d59] bg-[#162336] text-[#98adca] hover:text-white"
              >
                <X size={18} className="shrink-0" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5 border-b border-[#1f324d] bg-[#0a1424] p-2.5">
              {(
                [
                  ["control", "四态控制与图层"],
                  ["demand", "15min 需量守门"],
                  ["shadow", "Shadow 影子账本"],
                  ["sandbox", "24h 电费推演"],
                  ["health", "15min 数据体检"],
                  ["trajectory", "控制审计轨迹"],
                ] as const
              ).map(([tKey, tLabel]) => (
                <button
                  key={tKey}
                  type="button"
                  onClick={() => setEmcDrawerTab(tKey)}
                  className={`h-[34px] cursor-pointer rounded-[7px] text-[12.5px] font-semibold transition ${
                    emcDrawerTab === tKey
                      ? "bg-gradient-to-b from-[#0ea5e9] to-[#0284c7] text-white"
                      : "text-[#98adca] hover:bg-[#132238] hover:text-white"
                  }`}
                >
                  {tLabel}
                </button>
              ))}
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-5">
              {emcDrawerTab === "control" ? (
                <div className="space-y-3">
                  <div className={NGX_CARD_CLS}>
                    <div className="mb-2.5 flex items-center justify-between">
                      <strong className="text-[13px] text-white">项目空间四态控制权与一键硬急停 (E_STOP)</strong>
                      <span className="rounded-[6px] bg-sky-500/15 px-2 py-0.5 text-[11px] font-semibold text-sky-300">
                        {controlModeState.estopActive
                          ? "E_STOP 硬急停已锁"
                          : SITE_CONTROL_MODE_META[controlModeState.mode]?.label || controlModeState.mode}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {(["MONITOR_ONLY", "SHADOW", "ADVISORY", "AUTO"] as const).map((mKey) => (
                        <button
                          key={mKey}
                          type="button"
                          disabled={isReadonlyProfile || controlModeState.estopActive}
                          onClick={() => void handleSwitchControlMode(mKey)}
                          className={`cursor-pointer rounded-[9px] border px-3 py-2 text-left transition disabled:cursor-not-allowed disabled:opacity-50 ${
                            !controlModeState.estopActive && controlModeState.mode === mKey
                              ? "border-sky-400 bg-sky-500/20 text-white"
                              : "border-[#243a56] bg-[#0a1322] text-[#cbd9ec] hover:border-sky-400/50"
                          }`}
                        >
                          <div className="text-[12.5px] font-semibold">
                            {SITE_CONTROL_MODE_META[mKey].label}
                          </div>
                          <div className="mt-0.5 text-[11px] text-[#8ea8cb]">
                            {SITE_CONTROL_MODE_META[mKey].desc}
                          </div>
                        </button>
                      ))}
                    </div>
                    {!isReadonlyProfile ? (
                      <div className="mt-3">
                        <button
                          type="button"
                          onClick={() => void handleToggleEmergencyStop(!controlModeState.estopActive)}
                          className={`h-[38px] w-full cursor-pointer rounded-[9px] border text-[12.5px] font-bold transition ${
                            controlModeState.estopActive
                              ? "border-amber-300 bg-rose-600 text-white"
                              : "border-rose-400/75 bg-rose-600/25 text-rose-100 hover:bg-rose-600/40"
                          }`}
                        >
                          {controlModeState.estopActive
                            ? "解除硬急停锁 (退回只监测安全态)"
                            : "一键硬急停 (E_STOP · 切断远程闭环回退本地 PLC)"}
                        </button>
                      </div>
                    ) : null}
                  </div>
                  <div className={NGX_CARD_CLS}>
                    <div className="mb-2.5 text-[13px] font-semibold text-white">省电诊断叠加图层</div>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          ["none", "标准工况"],
                          ["cop_heatmap", "COP 甜点热力"],
                          ["low_delta_t", "ΔT 小温差大流量"],
                          ["bypass_valve_leak", "停机支路未关阀旁通"],
                        ] as const
                      ).map(([lKey, lLabel]) => (
                        <button
                          key={lKey}
                          type="button"
                          onClick={() => setDiagnosticLayer(lKey)}
                          className={`h-[36px] cursor-pointer rounded-[8px] border px-3 text-[12px] font-semibold transition ${
                            diagnosticLayer === lKey
                              ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                              : "border-[#243a56] bg-[#0a1322] text-[#cbd9ec] hover:border-emerald-400/50"
                          }`}
                        >
                          {lLabel}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : emcDrawerTab === "demand" ? (
                <div className={NGX_CARD_CLS}>
                  <div className="mb-2.5 flex items-center justify-between">
                    <strong className="text-[13px] text-white">15 分钟最大需量滑窗守门员</strong>
                    <span className="rounded-[6px] bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
                      {demandWindow?.shedStage || "NORMAL"}
                    </span>
                  </div>
                  {demandWindow ? (
                    <div className="space-y-3">
                      <div className="grid grid-cols-3 gap-2.5">
                        <div className="rounded-[8px] border border-[#1e324c] bg-[#0a1322] p-2.5">
                          <div className="text-[11px] text-[#8ea8cb]">15min 外推预测</div>
                          <div className="mt-1 font-mono text-[16px] font-bold text-amber-300">
                            {demandWindow.projected15mDemandKw.toFixed(1)} kW
                          </div>
                        </div>
                        <div className="rounded-[8px] border border-[#1e324c] bg-[#0a1322] p-2.5">
                          <div className="text-[11px] text-[#8ea8cb]">合同最大需量</div>
                          <div className="mt-1 font-mono text-[16px] font-bold text-white">
                            {demandWindow.contractDemandKw.toFixed(0)} kW
                          </div>
                        </div>
                        <div className="rounded-[8px] border border-[#1e324c] bg-[#0a1322] p-2.5">
                          <div className="text-[11px] text-[#8ea8cb]">占用率</div>
                          <div className="mt-1 font-mono text-[16px] font-bold text-sky-300">
                            {((demandWindow.projected15mDemandKw / Math.max(1, demandWindow.contractDemandKw)) * 100).toFixed(1)}%
                          </div>
                        </div>
                      </div>
                      <div className="rounded-[8px] border border-[#1e324c] bg-[#0a1322] p-3 text-[12px] text-[#cbd9ec]">
                        警戒阈值 {demandWindow.demandAlertThresholdKw.toFixed(0)} kW · {demandWindow.recommendedAction}
                      </div>
                    </div>
                  ) : (
                    <div className="text-[12px] text-[#8ea8cb]">正在同步当前项目空间 15min 滑窗需量数据…</div>
                  )}
                </div>
              ) : emcDrawerTab === "health" ? (
                <div className={NGX_CARD_CLS}>
                  <div className="mb-2.5 flex items-center justify-between">
                    <strong className="text-[13px] text-white">15min 整点特征与传感器健康体检</strong>
                    <span className="rounded-[6px] bg-teal-500/15 px-2 py-0.5 text-[11px] font-semibold text-teal-300">
                      {healthAudit?.healthyForClosedLoop ? "满足闭环准入" : "监测保护"}
                    </span>
                  </div>
                  {healthAudit ? (
                    <div className="grid grid-cols-3 gap-2.5">
                      <div className="rounded-[8px] border border-[#1e324c] bg-[#0a1322] p-2.5">
                        <div className="text-[11px] text-[#8ea8cb]">遥测完整率</div>
                        <div className="mt-1 font-mono text-[16px] font-bold text-emerald-300">
                          {healthAudit.completenessPct.toFixed(1)}%
                        </div>
                      </div>
                      <div className="rounded-[8px] border border-[#1e324c] bg-[#0a1322] p-2.5">
                        <div className="text-[11px] text-[#8ea8cb]">卡死测点数</div>
                        <div className="mt-1 font-mono text-[16px] font-bold text-sky-300">
                          {healthAudit.frozenSensorCount}
                        </div>
                      </div>
                      <div className="rounded-[8px] border border-[#1e324c] bg-[#0a1322] p-2.5">
                        <div className="text-[11px] text-[#8ea8cb]">温差倒挂数</div>
                        <div className="mt-1 font-mono text-[16px] font-bold text-amber-300">
                          {healthAudit.thermalDriftCount}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="text-[12px] text-[#8ea8cb]">正在拉取 15min 数据健康体检快照…</div>
                  )}
                </div>
              ) : emcDrawerTab === "shadow" ? (
                <>
                  <div className="grid grid-cols-3 gap-3">
                    <div className={NGX_CARD_CLS}>
                      <div className="text-[11.5px] text-[#8ea8cb]">影子节电量</div>
                      <div className="mt-1 font-mono text-[18px] font-bold text-emerald-300">
                        {shadowLedger ? `${shadowLedger.totalEstSavingKwh.toFixed(1)} kWh` : "待实测累积"}
                      </div>
                    </div>
                    <div className={NGX_CARD_CLS}>
                      <div className="text-[11.5px] text-[#8ea8cb]">影子节费（历史单价）</div>
                      <div className="mt-1 font-mono text-[18px] font-bold text-amber-300">
                        {shadowLedger ? `¥${shadowLedger.totalEstSavingYuan.toFixed(2)}` : "—"}
                      </div>
                    </div>
                    <div className={NGX_CARD_CLS}>
                      <div className="text-[11.5px] text-[#8ea8cb]">当前生效电价</div>
                      <div className="mt-1 font-mono text-[18px] font-bold text-sky-300">
                        {priceLabel(currentPrice)}
                      </div>
                    </div>
                  </div>

                  <div className={NGX_CARD_CLS}>
                    <div className="mb-2 text-[13px] font-semibold text-white">
                      当前 15 分钟影子陪跑处方（只算不控 · 零伪造口径）
                    </div>
                    <div className="text-[12.5px] leading-relaxed text-[#cbd9ec]">
                      {effectiveSequencePlant?.decision.reason || "后台每 15 分钟静默对比策略理论电费与现场实际电费并累计可审计账本"}
                    </div>
                    <div className="mt-2 text-[11.5px] text-[#8ea8cb]">
                      负荷口径：{effectiveSequencePlant?.loadSourceLabel || "项目空间实测功率/软表"}（严禁按 0.92 固定比例虚构节电量）
                    </div>
                  </div>

                  {shadowLedger && shadowLedger.items.length > 0 ? (
                    <div className="space-y-2">
                      {shadowLedger.items.slice(0, 8).map((item) => (
                        <div
                          key={item.id ?? item.bucketTsMs ?? item.tsBucketMs}
                          className="rounded-[9px] border border-[#21354f] bg-[#0e1a2c] px-3.5 py-2.5 text-[12px]"
                        >
                          <div className="flex items-center justify-between">
                            <strong className="text-sky-300">{item.actionSummary}</strong>
                            <span className="font-mono text-emerald-300">
                              省 {(item.expectedDeltaKw ?? item.deltaSavingKw)?.toFixed(1) ?? "—"} kW · ¥{item.estSavingYuan15m?.toFixed(2) ?? "—"}/15m
                            </span>
                          </div>
                          <div className="mt-1 text-[11px] text-[#8ea8cb]">
                            基线 {item.baselineKw?.toFixed(1) ?? "—"} kW → 推荐 {item.recommendedKw?.toFixed(1) ?? "—"} kW · 当时电价 {priceLabel(item.touPrice ?? item.tariffPriceCnyPerKwh)}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </>
              ) : emcDrawerTab === "sandbox" ? (
                effectiveSandbox ? (
                  <>
                    <div className="grid grid-cols-3 gap-3">
                      <div className={NGX_CARD_CLS}>
                        <div className="text-[11.5px] text-[#8ea8cb]">24h 基线预估电费</div>
                        <div className="mt-1 font-mono text-[17px] font-bold text-slate-200">
                          ¥{effectiveSandbox.baselineTotalYuan.toFixed(0)}
                        </div>
                      </div>
                      <div className={NGX_CARD_CLS}>
                        <div className="text-[11.5px] text-[#8ea8cb]">24h 智控寻优电费</div>
                        <div className="mt-1 font-mono text-[17px] font-bold text-sky-300">
                          ¥{effectiveSandbox.optimizedTotalYuan.toFixed(0)}
                        </div>
                      </div>
                      <div className={NGX_CARD_CLS}>
                        <div className="text-[11.5px] text-[#8ea8cb]">24h 预计降电费</div>
                        <div className="mt-1 font-mono text-[17px] font-bold text-emerald-300">
                          ¥{effectiveSandbox.savingYuan.toFixed(0)} ({effectiveSandbox.savingPct.toFixed(1)}%)
                        </div>
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      {effectiveSandbox.points
                        .filter((_, idx) => idx % 2 === 0)
                        .map((pt) => (
                          <div
                            key={pt.hourIndex}
                            className="flex items-center justify-between rounded-[8px] border border-[#1f3249] bg-[#0e1a2c] px-3 py-2 text-[12px]"
                          >
                            <span className="font-mono text-[#9fb5d1]">
                              {pt.label} · 环温 {pt.outdoorTempC}℃ · 电价 {priceLabel(pt.tariffPriceCny)}
                            </span>
                            <span className="font-mono text-emerald-300">
                              {pt.baselineElecKw.toFixed(0)}→{pt.optimizedElecKw.toFixed(0)} kW ({pt.recommendedUnits}台)
                            </span>
                          </div>
                        ))}
                    </div>
                  </>
                ) : (
                  <div className="rounded-[10px] border border-[#21354f] bg-[#0e1a2c] p-4 text-[12.5px] text-[#9fb5d1]">
                    暂无完整的 24 小时电费推演，请核对当前项目空间的费率和负荷数据。
                  </div>
                )
              ) : trajectories.length > 0 ? (
                <div className="space-y-2">
                  {trajectories.map((tr) => (
                    <div
                      key={tr.id}
                      className="rounded-[9px] border border-[#21354f] bg-[#0e1a2c] px-3.5 py-2.5 text-[12px]"
                    >
                      <div className="flex items-center justify-between">
                        <strong className="text-white">
                          {tr.deviceLabel || tr.deviceId} · {tr.paramKey || tr.actionKind}
                        </strong>
                        <span className="rounded bg-[#13243b] px-2 py-0.5 font-mono text-[11px] text-sky-300">
                          {tr.receiptState}
                        </span>
                      </div>
                      <div className="mt-1 font-mono text-[11.5px] text-[#9fb5d1]">
                        {tr.beforeValue ?? "--"} → {tr.targetValue ?? "--"} (回读: {tr.afterValue ?? "待确认"})
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-[10px] border border-[#21354f] bg-[#0e1a2c] p-4 text-[12.5px] text-[#9fb5d1]">
                  当前场站暂无历史受控下发轨迹记录。执行受控启停或五道护栏参数微调后，系统将自动在此记录指令前态、目标值、回读结果与电费奖励差分。
                </div>
              )}
            </div>
          </aside>
        </div>
      ) : null}

      {/* 2D 阀 -> 泵 -> 机七步硬件时序联锁标准票弹窗 */}
      {interlockModalOpen && effectiveSequencePlant ? (
        <div
          className="fixed inset-0 z-[10045] flex items-center justify-center bg-black/70 p-4"
          onClick={() => setInterlockModalOpen(false)}
        >
          <div
            data-testid="hmi-interlock-modal"
            className="max-h-[86vh] w-[520px] max-w-[95vw] overflow-y-auto rounded-[12px] border border-[#38bdf8]/55 bg-[#0c1626] p-5 text-[#e6f0fc] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between gap-2 border-b border-[#1f324d] pb-3">
              <div className="flex items-center gap-2">
                <EnergyGlyph name="butterfly-valve" size={19} className="shrink-0 text-[#38bdf8]" />
                <div>
                  <strong className="block text-[14.5px] font-semibold text-white">
                    阀 → 泵 → 机七步硬件时序联锁标准操作票
                  </strong>
                  <span className="text-[11.5px] text-[#8ea8cb]">
                    {effectiveSequencePlant.siteName} · {effectiveSequencePlant.decision.reason}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInterlockModalOpen(false)}
                className="grid h-[32px] w-[32px] cursor-pointer place-items-center rounded-[8px] border border-[#283d59] bg-[#162336] text-[#98adca] hover:text-white"
              >
                <X size={18} className="shrink-0" />
              </button>
            </div>
            <div className="space-y-2">
              {effectiveSequencePlant.interlockSteps.map((st) => (
                <div
                  key={st.stepNo}
                  className="rounded-[9px] border border-[#21354f] bg-[#0e1a2c] px-3.5 py-2.5"
                >
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="rounded-[6px] border border-[#38bdf8]/30 bg-[#0ea5e9]/15 px-2 py-0.5 text-[11px] font-semibold text-[#7dd3fc]">
                      Step {st.stepNo} · {st.timeOffset}
                    </span>
                    <code className="rounded bg-[#081120] px-2 py-0.5 font-mono text-[11px] text-amber-300">
                      {st.guardCondition}
                    </code>
                  </div>
                  <div className="text-[12.5px] font-semibold text-white">{st.title}</div>
                  <div className="mt-0.5 text-[11.5px] leading-relaxed text-[#9fb5d1]">{st.detail}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}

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
            className="w-[392px] max-w-[94vw] rounded-[12px] border border-[#38bdf8]/60 bg-[#0c1829] p-5 text-[#e2ecf9] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <strong className="flex items-center gap-2 text-sm font-semibold text-white">
                <Sliders size={18} className="shrink-0 text-[#38bdf8]" />
                {promptModal.title}
              </strong>
              <button
                type="button"
                onClick={() => setPromptModal(null)}
                className="cursor-pointer text-[#94a3b8] hover:text-white"
              >
                <X size={18} className="shrink-0" />
              </button>
            </div>

            {promptModal.min !== undefined && promptModal.max !== undefined ? (
              <div className="mb-3">
                <div className="mb-1 flex items-center justify-between text-[11.5px] text-[#9fb5d1]">
                  <span>安全设定范围</span>
                  <span className="font-mono text-sky-300">
                    [{promptModal.min}, {promptModal.max}] {promptModal.unit || ""}
                  </span>
                </div>
                <TbInput
                  type="range"
                  min={promptModal.min}
                  max={promptModal.max}
                  step={promptModal.step ?? 0.5}
                  value={Number(promptModal.value) || promptModal.min}
                  onChange={(e) => setPromptModal({ ...promptModal, value: e.target.value })}
                  className="w-full accent-[#38bdf8]"
                />
              </div>
            ) : null}

            <div className="mb-3 flex items-center gap-2">
              <TbInput
                type="text"
                value={promptModal.value}
                onChange={(e) => setPromptModal({ ...promptModal, value: e.target.value })}
                className={NGX_INPUT_SM_CLS}
              />
              {promptModal.unit ? (
                <span className="shrink-0 text-xs font-semibold text-[#7dd3fc]">
                  {promptModal.unit}
                </span>
              ) : null}
            </div>

            {promptModal.confirmText ? (
              <p className="mb-3 text-[12px] text-[#fbbf24]">{promptModal.confirmText}</p>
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
                className="h-[38px] flex-1 cursor-pointer rounded-[9px] bg-gradient-to-b from-[#0ea5e9] to-[#0284c7] text-[13px] font-semibold text-white hover:brightness-105"
              >
                {busy ? "安全校验与下发中..." : "确认受控下发"}
              </button>
              <button
                type="button"
                onClick={() => setPromptModal(null)}
                className="h-[38px] cursor-pointer rounded-[9px] border border-[#283d59] bg-[#162336] px-4 text-[13px] text-[#cbd5e1]"
              >
                取消
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {drawer ? (
        <aside
          data-testid="hmi-runtime-device-inspector"
          data-allow-text-select="true"
          className="fixed top-[48px] right-0 bottom-0 z-[10030] flex w-[384px] max-w-[92vw] flex-col overflow-y-auto border-l border-[#1f324d] bg-[#0c1626] px-3.5 pb-6 text-[#e6f0fc] shadow-[-16px_0_42px_rgba(2,6,23,0.72)] select-text"
        >
          {/* Sticky 52px Standard Inspector Header (ngx-inspector-ui-standard) */}
          <div className="sticky top-0 z-10 mb-3.5 flex h-[52px] shrink-0 items-center justify-between gap-2.5 border-b border-[#1f324d] bg-[#0c1626]">
            <div className="flex min-w-0 items-center gap-2">
              <EnergyGlyph
                name={resolveEquipmentGlyphName(drawer.entityLabel)}
                size={20}
                className="shrink-0 text-[#38bdf8]"
              />
              <div className="min-w-0">
                <strong className="block truncate text-[14px] font-semibold text-white">
                  {drawer.objectLabel}
                </strong>
                <span className="block truncate text-[11.5px] text-[#8ea8cb]">
                  {drawer.entityLabel}
                </span>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span className="rounded-[6px] border border-[#38bdf8]/25 bg-[#0ea5e9]/12 px-2 py-0.5 text-[11px] font-semibold text-[#7dd3fc]">
                {drawer.entityType === "ASSET" ? "空间资产" : "运行态设备"}
              </span>
              <button
                type="button"
                aria-label="收起设备检查器"
                onClick={() => { quickTuneRequest.current++; setDrawer(null); }}
                className="grid h-[32px] w-[32px] cursor-pointer place-items-center rounded-[8px] border border-[#283d59] bg-[#162336] text-[#98adca] transition-colors hover:border-[#38bdf8]/55 hover:text-white"
              >
                <X size={18} className="shrink-0" />
              </button>
            </div>
          </div>

          {/* 1. 实时运行测点卡片 */}
          <div className={NGX_CARD_CLS}>
            <div className="mb-2.5 flex items-center justify-between">
              <span className="text-[13px] font-semibold text-[#eaf2fd]">实时运行测点</span>
              <span
                className={`rounded-[6px] px-2 py-0.5 text-[11px] font-medium ${
                  drawerHasTelemetry
                    ? "border border-emerald-400/25 bg-emerald-500/12 text-emerald-300"
                    : "border border-slate-600/40 bg-slate-800/80 text-slate-300"
                }`}
              >
                {drawerHasTelemetry ? "遥测在线" : "未接入"}
              </span>
            </div>
            <div className="max-h-52 space-y-1.5 overflow-y-auto pr-0.5">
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
                        ? "未接入"
                        : "未装表";
                return (
                  <div
                    key={`${dk.type}-${dk.name}`}
                    className="flex items-center justify-between rounded-[8px] border border-[#1f3249] bg-[#0e1a2c] px-3 py-2 text-[12.5px]"
                  >
                    <span className="text-[#9fb5d1]">{dk.label || dk.name}</span>
                    <strong className="font-mono text-[#7dd3fc]">
                      {mapped}
                      {raw !== undefined && dk.units ? ` ${dk.units}` : ""}
                    </strong>
                  </div>
                );
              })}
              {drawer.binding.dataKeys.length === 0 && !drawerHasTelemetry ? (
                <div className="rounded-[8px] border border-[#1f3249] bg-[#0e1a2c] px-3 py-2.5 text-[12px] text-[#7c95b6]">
                  当前设备未接入实时遥测，严禁以 0 兜底展示。
                </div>
              ) : null}
            </div>
          </div>

          {/* 2. 范围告警监测卡片 */}
          {(() => {
            const entityAlarms =
              drawer.entityType === "ASSET"
                ? scopedAlarms
                : scopedAlarms.filter((a) => a.originatorId === drawer.entityId);
            return (
              <div className={NGX_CARD_CLS}>
                <div className="mb-2.5 flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-[13px] font-semibold text-[#eaf2fd]">
                    <EgAlarm size={17} className="shrink-0 text-rose-400" />
                    范围告警监测
                  </span>
                  <span className="rounded-[6px] border border-rose-400/25 bg-rose-500/12 px-2 py-0.5 text-[11px] font-semibold text-rose-300">
                    {entityAlarms.length} 条活动
                  </span>
                </div>
                {entityAlarms.length === 0 ? (
                  <div className="rounded-[8px] border border-[#1f3249] bg-[#0e1a2b] px-3 py-2 text-[12px] text-[#89a2c4]">
                    当前设备运行平稳，无未恢复告警
                  </div>
                ) : (
                  <div className="max-h-28 space-y-1.5 overflow-y-auto pr-0.5">
                    {entityAlarms.slice(0, 4).map((alm) => (
                      <div
                        key={alm.id}
                        className="rounded-[8px] border border-rose-500/35 bg-rose-950/35 px-3 py-2 text-[12px]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <strong className="truncate text-rose-200">{alm.type}</strong>
                          <span className="shrink-0 text-[11px] text-rose-300">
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

          {/* 2.5 冷热源序列群控、GB 50189 机房能效与单机甜点诊断卡片 */}
          {drawerSequenceUnit && effectiveSequencePlant ? (() => {
            const bounds = parseSweetSpotBounds(drawerSequenceUnit.sweetSpotRange);
            const livePlr = drawerSequenceUnit.currentlyRunning ? drawerSequenceUnit.currentPlrPct : 0;
            const inSweetSpot =
              drawerSequenceUnit.currentlyRunning &&
              livePlr >= bounds.min &&
              livePlr <= bounds.max;
            const honestCopText = drawerSequenceUnit.currentlyRunning
              ? drawerSequenceUnit.currentCop > 0
                ? drawerSequenceUnit.currentCop.toFixed(2)
                : drawerSequenceUnit.copDisplay || "未装表"
              : `额定 ${drawerSequenceUnit.nominalCop.toFixed(2)}`;
            return (
              <div className={NGX_CARD_CLS} data-testid="hmi-unit-sequence-card">
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-[13px] font-semibold text-[#eaf2fd]">
                    <EnergyGlyph
                      name={effectiveSequencePlant.heatingMode ? "air-source-heat-pump" : "centrifugal-chiller"}
                      size={17}
                      className="shrink-0 text-[#38bdf8]"
                    />
                    冷热源序列与甜点诊断
                  </span>
                  <span
                    className={`rounded-[6px] px-2 py-0.5 text-[11px] font-semibold ${
                      drawerSequenceUnit.faulted
                        ? "border border-rose-400/40 bg-rose-500/18 text-rose-200"
                        : drawerSequenceUnit.bypassValveLeaking
                          ? "border border-amber-400/45 bg-amber-500/18 text-amber-200"
                          : drawerSequenceUnit.recommendedInOptimal
                            ? "border border-emerald-400/35 bg-emerald-500/16 text-emerald-200"
                            : "border border-[#38bdf8]/30 bg-[#0ea5e9]/12 text-[#7dd3fc]"
                    }`}
                  >
                    {drawerSequenceUnit.faulted
                      ? `故障隔离 (${drawerSequenceUnit.faultCode || "FAULT"})`
                      : drawerSequenceUnit.bypassValveLeaking
                        ? `旁通未关阀 (${drawerSequenceUnit.bypassValveOpenPct}%)`
                        : drawerSequenceUnit.recommendedInOptimal
                          ? `#${drawerSequenceUnit.sequenceRank} 主力顺位`
                          : `#${drawerSequenceUnit.sequenceRank} 热备顺位`}
                  </span>
                </div>

                <div className="mb-2.5 grid grid-cols-3 gap-2">
                  <div className="rounded-[8px] border border-[#223752] bg-[#0b1525] px-2.5 py-2">
                    <div className="text-[11px] text-[#86a0c2]">部分负荷率 PLR</div>
                    <div className="mt-0.5 font-mono text-[13.5px] font-semibold text-white">
                      {drawerSequenceUnit.currentlyRunning
                        ? `${drawerSequenceUnit.currentPlrPct.toFixed(1)}%`
                        : "待命 0%"}
                    </div>
                  </div>
                  <div className="rounded-[8px] border border-[#223752] bg-[#0b1525] px-2.5 py-2">
                    <div className="text-[11px] text-[#86a0c2]">实测/额定 COP</div>
                    <div className="mt-0.5 font-mono text-[13.5px] font-semibold text-[#7dd3fc]">
                      {honestCopText}
                    </div>
                  </div>
                  <div className="rounded-[8px] border border-[#223752] bg-[#0b1525] px-2.5 py-2">
                    <div className="text-[11px] text-[#86a0c2]">累计运行工时</div>
                    <div className="mt-0.5 font-mono text-[13px] font-semibold text-amber-300">
                      {Math.round(drawerSequenceUnit.runHours)}h
                    </div>
                  </div>
                </div>

                {/* 甜点负荷区间可视化进度轨 */}
                <div className="mb-2.5 rounded-[8px] border border-[#1f3249] bg-[#0b1525] px-3 py-2">
                  <div className="mb-1.5 flex items-center justify-between text-[11.5px]">
                    <span className="text-[#9fb5d1]">
                      高效甜点带 <strong className="font-mono text-sky-300">{drawerSequenceUnit.sweetSpotRange}</strong>
                    </span>
                    <span
                      className={`font-semibold ${
                        drawerSequenceUnit.faulted
                          ? "text-rose-300"
                          : !drawerSequenceUnit.currentlyRunning
                            ? "text-slate-400"
                            : inSweetSpot
                              ? "text-emerald-300"
                              : "text-amber-300"
                      }`}
                    >
                      {drawerSequenceUnit.faulted
                        ? "故障锁定剔除"
                        : !drawerSequenceUnit.currentlyRunning
                          ? "轮换热备待命"
                          : inSweetSpot
                            ? "已处于高 COP 甜点区"
                            : livePlr < bounds.min
                              ? "低于甜点 · 关注卸载/减机"
                              : "高于甜点 · 关注加机分担"}
                    </span>
                  </div>
                  <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-[#132238]">
                    <div
                      className="absolute top-0 bottom-0 border-x border-emerald-400/60 bg-emerald-500/28"
                      style={{ left: `${bounds.min}%`, width: `${Math.max(5, bounds.max - bounds.min)}%` }}
                    />
                    {drawerSequenceUnit.currentlyRunning ? (
                      <div
                        className={`absolute top-0 bottom-0 w-2 rounded-full ${
                          inSweetSpot ? "bg-emerald-400" : "bg-amber-400"
                        }`}
                        style={{ left: `calc(${Math.min(98, Math.max(2, livePlr))}% - 4px)` }}
                      />
                    ) : null}
                  </div>
                </div>

                {/* 机房综合能效与电费最优 DP 序列寻优指令 */}
                <div className="space-y-1.5 rounded-[8px] border border-[#1f3249] bg-[#0e1a2c] px-3 py-2.5 text-[12px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#9fb5d1]">电费最优群控指令</span>
                    <strong className="text-right text-[#7dd3fc]">{drawerSequenceUnit.recommendedAction}</strong>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#9fb5d1]">GB 50189 机房能效</span>
                    <span className="font-mono text-emerald-300">
                      {effectiveSequencePlant.eerGradeLabel}
                      {effectiveSequencePlant.plantEer > 0 ? ` (${effectiveSequencePlant.plantEer.toFixed(2)})` : ""}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#9fb5d1]">负荷 / 气候补偿供水</span>
                    <span className="font-mono text-slate-200">
                      {effectiveSequencePlant.effectiveThermalLoadKw.toFixed(0)} kW · {effectiveSequencePlant.climateCompensatedSetpointC.toFixed(1)}℃
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setDrawerInterlockExpanded((v) => !v)}
                  className="mt-2.5 flex h-[34px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-[#283d59] bg-[#132238] text-[12px] font-semibold text-[#9fb5d1] transition-colors hover:border-[#38bdf8]/55 hover:text-white"
                >
                  <EnergyGlyph name="butterfly-valve" size={16} className="shrink-0 text-[#38bdf8]" />
                  {drawerInterlockExpanded ? "收起阀→泵→机七步联锁票" : "展开阀→泵→机七步硬件联锁票"}
                </button>

                {drawerInterlockExpanded ? (
                  <div className="mt-2 max-h-48 space-y-1.5 overflow-y-auto pr-0.5">
                    {effectiveSequencePlant.interlockSteps.map((st) => (
                      <div
                        key={st.stepNo}
                        className="rounded-[7px] border border-[#1f3249] bg-[#0b1525] px-2.5 py-1.5 text-[11.5px]"
                      >
                        <div className="flex items-center justify-between font-semibold text-[#7dd3fc]">
                          <span>Step {st.stepNo} ({st.timeOffset}) · {st.title}</span>
                        </div>
                        <div className="mt-0.5 font-mono text-[10.5px] text-amber-300">{st.guardCondition}</div>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            );
          })() : null}

          {drawer.entityType === "DEVICE" &&
          !isReadonlyProfile &&
          deviceTuningRead?.deviceId === drawer.entityId &&
          deviceTuningRead.state !== "ready" && (!drawerSupportsPowerSwitch || deviceTuningRead.blockedReason) ? (
            <div className="mb-3 rounded-lg border border-amber-400/25 bg-amber-500/5 px-3 py-2 text-[11.5px] text-amber-100" role="status">
              {deviceTuningRead.state === "loading" ? "正在读取设备远控能力…" :
                deviceTuningRead.state === "empty" ? (deviceTuningRead.blockedReason || "该设备未开放连续参数调节能力。") :
                  "无法读取设备远控能力，已暂停远程操作。 " + (deviceTuningRead.error || "")}
            </div>
          ) : null}

          {/* 3. 五道护栏 · 设备级受控参数微调卡片 */}
          {drawer.entityType === "DEVICE" &&
          !isReadonlyProfile &&
          drawerRecommendation.applicable.length > 0 &&
          activeTuneSpec ? (
            <div className={NGX_CARD_CLS}>
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[13px] font-semibold text-[#eaf2fd]">
                  <Sliders size={17} className="shrink-0 text-[#38bdf8]" />
                  受控参数微调
                </span>
                <span className="rounded-[6px] border border-[#38bdf8]/30 bg-[#0ea5e9]/14 px-2 py-0.5 text-[11px] font-semibold text-[#7dd3fc]">
                  五道工控护栏
                </span>
              </div>

              {/* 参数下拉选择（统一复用暗色玻璃 38px NgxSelect，绝不降级原生 select） */}
              <div className="mb-3 flex flex-col gap-1.5">
                <span className="text-[12px] font-medium text-[#9fb5d1]">选择调节参数</span>
                <NgxSelect
                  value={activeTuneSpec.key}
                  onChange={handleSelectTuneParam}
                  options={tuneSelectOptions}
                  ariaLabel="选择受控微调参数"
                />
              </div>

              {/* 护栏三要素回显栅格 */}
              <div className="mb-3 grid grid-cols-3 gap-2">
                <div className="rounded-[8px] border border-[#223752] bg-[#0b1525] px-2.5 py-2">
                  <div className="text-[11px] text-[#86a0c2]">当前实测</div>
                  <div className="mt-0.5 font-mono text-[13.5px] font-semibold text-white">
                    {activeTuneCurrentVal !== null
                      ? `${activeTuneCurrentVal}${activeTuneSpec.unit}`
                      : drawerHasTelemetry
                        ? "未装表"
                        : "未接入"}
                  </div>
                </div>
                <div className="rounded-[8px] border border-[#223752] bg-[#0b1525] px-2.5 py-2">
                  <div className="text-[11px] text-[#86a0c2]">安全边界</div>
                  <div className="mt-0.5 font-mono text-[13px] font-semibold text-[#7dd3fc]">
                    {activeTuneSpec.safeMin}~{activeTuneSpec.safeMax}
                    {activeTuneSpec.unit}
                  </div>
                </div>
                <div className="rounded-[8px] border border-[#223752] bg-[#0b1525] px-2.5 py-2">
                  <div className="text-[11px] text-[#86a0c2]">单步防冲击</div>
                  <div className="mt-0.5 font-mono text-[13px] font-semibold text-amber-300">
                    ±{activeTuneSpec.maxStepDelta}
                    {activeTuneSpec.unit}
                  </div>
                </div>
              </div>

              {/* 渐进微调快捷步进与滑杆 */}
              {activeTuneSpec.key === "standby_eco_mode" ? (
                <div className="mb-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPendingTuneConfirm(false);
                      setTuneTargetStr("1");
                    }}
                    className={`h-[38px] cursor-pointer rounded-[9px] border text-[12.5px] font-semibold transition-all ${
                      parsedTuneTarget === 1
                        ? "border-[#38bdf8] bg-[#0ea5e9]/24 text-white"
                        : "border-[#283d59] bg-[#0d1829] text-[#9fb5d1] hover:text-white"
                    }`}
                  >
                    启用闲时节能休眠 (1)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPendingTuneConfirm(false);
                      setTuneTargetStr("0");
                    }}
                    className={`h-[38px] cursor-pointer rounded-[9px] border text-[12.5px] font-semibold transition-all ${
                      parsedTuneTarget === 0
                        ? "border-[#38bdf8] bg-[#0ea5e9]/24 text-white"
                        : "border-[#283d59] bg-[#0d1829] text-[#9fb5d1] hover:text-white"
                    }`}
                  >
                    恢复常规运行基荷 (0)
                  </button>
                </div>
              ) : (
                <>
                  <div className="mb-2 flex items-center justify-between text-[12px] text-[#9fb5d1]">
                    <span>目标设定值</span>
                    <span className="font-mono font-semibold text-sky-300">
                      {Number.isFinite(parsedTuneTarget) ? parsedTuneTarget : "--"}
                      {activeTuneSpec.unit}
                    </span>
                  </div>
                  <TbInput
                    type="range"
                    min={activeTuneSpec.safeMin}
                    max={activeTuneSpec.safeMax}
                    step={activeTuneSpec.unit === "kPa" ? 5 : 0.5}
                    value={
                      Number.isFinite(parsedTuneTarget)
                        ? Math.min(
                            activeTuneSpec.safeMax,
                            Math.max(activeTuneSpec.safeMin, parsedTuneTarget),
                          )
                        : activeTuneSpec.safeMin
                    }
                    onChange={(e) => {
                      setPendingTuneConfirm(false);
                      setTuneTargetStr(e.target.value);
                    }}
                    className="mb-2.5 w-full accent-[#38bdf8]"
                  />
                  <div className="mb-3 grid grid-cols-4 gap-1.5">
                    {(activeTuneSpec.unit === "kPa"
                      ? [-10, -5, 5, 10]
                      : activeTuneSpec.unit === "Hz"
                        ? [-2, -1, 1, 2]
                        : [-1, -0.5, 0.5, 1]
                    ).map((step) => (
                      <button
                        key={step}
                        type="button"
                        onClick={() => applyStepDelta(step)}
                        className="h-[32px] cursor-pointer rounded-[7px] border border-[#283d59] bg-[#0d1829] font-mono text-[12px] font-semibold text-[#cbd9ec] hover:border-[#38bdf8]/60 hover:bg-[#13243c] hover:text-white"
                      >
                        {step > 0 ? `+${step}` : step}
                        {activeTuneSpec.unit}
                      </button>
                    ))}
                  </div>
                </>
              )}

              {/* 精确数值与审计原因输入 */}
              <div className="mb-2.5 grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1 text-[11.5px] text-[#9fb5d1]">
                  <span>设定数值 ({activeTuneSpec.unit || "状态"})</span>
                  <TbInput
                    type="number"
                    step={activeTuneSpec.unit === "kPa" ? "5" : "0.5"}
                    aria-label="微调目标设定数值"
                    value={tuneTargetStr}
                    onChange={(e) => {
                      setPendingTuneConfirm(false);
                      setTuneTargetStr(e.target.value);
                    }}
                    className={NGX_INPUT_SM_CLS}
                  />
                </label>
                <label className="flex flex-col gap-1 text-[11.5px] text-[#9fb5d1]">
                  <span>控制审计备注</span>
                  <TbInput
                    type="text"
                    aria-label="控制审计备注"
                    value={tuneReason}
                    onChange={(e) => setTuneReason(e.target.value)}
                    placeholder="记录调优原因"
                    className={NGX_INPUT_SM_CLS}
                  />
                </label>
              </div>

              {/* 五道护栏实时预检与节能物理机理提示 */}
              <div
                className={`mb-3 rounded-[9px] border px-3 py-2 text-[11.5px] leading-relaxed ${
                  activeGuardrailCheck.allowed
                    ? "border-emerald-400/30 bg-emerald-950/35 text-emerald-200"
                    : "border-rose-400/45 bg-rose-950/45 text-rose-200"
                }`}
              >
                <div className="flex items-start gap-1.5 font-medium">
                  {activeGuardrailCheck.allowed ? (
                    <EgCheck size={16} className="mt-0.5 shrink-0 text-emerald-300" />
                  ) : (
                    <EgAlertNotification size={16} className="mt-0.5 shrink-0 text-rose-300" />
                  )}
                  <span>{activeGuardrailCheck.message}</span>
                </div>
                {activeTuneSpec.physicsNote ? (
                  <div className="mt-1 text-[11px] text-[#8eb4db]">
                    机理：{activeTuneSpec.physicsNote}
                  </div>
                ) : null}
              </div>

              {/* 微调物理回读回执条 */}
              {receiptStatus &&
              receiptStatus.deviceId === drawer.entityId &&
              receiptStatus.kind === "tune" ? (
                <div
                  className={`mb-3 rounded-[9px] border px-3 py-2 text-[11.5px] leading-relaxed ${
                    (RECEIPT_BADGE_CN[receiptStatus.receiptState] ?? RECEIPT_BADGE_CN.rejected).cls
                  }`}
                >
                  <div className="flex items-center justify-between font-semibold">
                    <span>
                      微调回执：{(RECEIPT_BADGE_CN[receiptStatus.receiptState] ?? RECEIPT_BADGE_CN.rejected).label}
                    </span>
                    {receiptStatus.elapsedSec !== undefined ? (
                      <span className="font-mono">{receiptStatus.elapsedSec}s</span>
                    ) : null}
                  </div>
                  <div className="mt-0.5 opacity-95">{receiptStatus.message}</div>
                </div>
              ) : null}

              {/* 内联二次确认防误触条（零浏览器原生确认弹窗） */}
              {pendingTuneConfirm ? (
                <div className="rounded-[9px] border border-amber-400/50 bg-amber-950/45 p-2.5">
                  <div className="mb-2 text-[12px] leading-snug text-amber-100">
                    确认将「{drawer.entityLabel}」的{" "}
                    <b>
                      {activeTuneSpec.label} 调至 {parsedTuneTarget}
                      {activeTuneSpec.unit}
                    </b>
                    {!isRemoteAllowed ? "（当前未接远程位，将归档为受控调优单）" : ""}？
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={busy || !remoteLive}
                      onClick={() =>
                        void runGuardedTune({
                          deviceId: drawer.entityId,
                          deviceLabel: drawer.entityLabel,
                          spec: activeTuneSpec,
                          targetValue: parsedTuneTarget,
                          currentValue: activeTuneCurrentVal,
                          dryRun: false,
                          allowOfflinePlan: !isRemoteAllowed,
                          reason: tuneReason,
                        })
                      }
                      className="inline-flex h-[36px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-[8px] bg-gradient-to-b from-[#0ea5e9] to-[#0284c7] text-[12.5px] font-semibold text-white"
                    >
                      <EgZap size={16} className="shrink-0" />
                      确认执行微调
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingTuneConfirm(false)}
                      className="h-[36px] cursor-pointer rounded-[8px] border border-[#304663] bg-[#152338] px-3 text-[12.5px] text-[#cbd5e1]"
                    >
                      取消
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={busy || !remoteEnabled || !activeGuardrailCheck.allowed}
                    onClick={() =>
                      void runGuardedTune({
                        deviceId: drawer.entityId,
                        deviceLabel: drawer.entityLabel,
                        spec: activeTuneSpec,
                        targetValue: parsedTuneTarget,
                        currentValue: activeTuneCurrentVal,
                        dryRun: true,
                        allowOfflinePlan: false,
                        reason: tuneReason,
                      })
                    }
                    className="inline-flex h-[38px] cursor-pointer items-center justify-center gap-1.5 rounded-[9px] border border-[#2d4868] bg-[#132338] text-[12.5px] font-semibold text-[#d7e8fb] transition-colors hover:border-[#38bdf8]/60 hover:text-white disabled:opacity-45"
                  >
                    <EgCheck size={17} className="shrink-0 text-[#38bdf8]" />
                    演练预检
                  </button>
                  <button
                    type="button"
                    disabled={busy || !remoteLive || !activeGuardrailCheck.allowed}
                    onClick={() => setPendingTuneConfirm(true)}
                    className="inline-flex h-[38px] cursor-pointer items-center justify-center gap-1.5 rounded-[9px] bg-gradient-to-b from-[#0ea5e9] to-[#0284c7] text-[12.5px] font-semibold text-white shadow-[0_2px_10px_rgba(14,165,233,0.3)] hover:brightness-105 disabled:opacity-45"
                  >
                    <EgZap size={17} className="shrink-0" />
                    受控微调下发
                  </button>
                </div>
              )}
            </div>
          ) : null}

          {/* 4. 受控联锁启停卡片 */}
          {drawer.entityType === "DEVICE" && drawerSupportsPowerSwitch && !isReadonlyProfile ? (
            <div className={NGX_CARD_CLS}>
              <div className="mb-2.5 flex items-center justify-between">
                <span className="text-[13px] font-semibold text-[#eaf2fd]">
                  受控启停（联锁保护）
                </span>
                <span
                  className={`rounded-[6px] px-2 py-0.5 text-[11px] font-medium ${
                    isRemoteAllowed
                      ? "border border-emerald-400/25 bg-emerald-500/15 text-emerald-300"
                      : "border border-slate-600/40 bg-slate-800 text-slate-300"
                  }`}
                >
                  {isRemoteAllowed ? "远程允许位已就绪" : "仅监测 · 需现场远程位"}
                </span>
              </div>

              {receiptStatus &&
              receiptStatus.deviceId === drawer.entityId &&
              receiptStatus.kind === "switch" ? (
                <div
                  className={`mb-2.5 rounded-[8px] border px-3 py-2 text-[11.5px] leading-relaxed ${
                    (RECEIPT_BADGE_CN[receiptStatus.receiptState] ?? RECEIPT_BADGE_CN.rejected).cls
                  }`}
                >
                  <div className="flex items-center justify-between font-semibold">
                    <span>
                      启停回执：{(RECEIPT_BADGE_CN[receiptStatus.receiptState] ?? RECEIPT_BADGE_CN.rejected).label}
                    </span>
                    {receiptStatus.elapsedSec !== undefined ? (
                      <span className="font-mono">{receiptStatus.elapsedSec}s</span>
                    ) : null}
                  </div>
                  <div className="mt-0.5 opacity-90">{receiptStatus.message}</div>
                </div>
              ) : null}

              {pendingSwitchConfirm ? (
                <div className="rounded-[9px] border border-amber-400/50 bg-amber-950/45 p-2.5">
                  <div className="mb-2 text-[12px] text-amber-100">
                    确认受控{pendingSwitchConfirm === "START" ? "启动" : "停机"}「
                    {drawer.entityLabel}」？系统将核验 120s 遥测新鲜度、远程位及水流联锁开关。
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={busy || !remoteLive}
                      onClick={() =>
                        void runGuardedSwitch(
                          drawer.entityId,
                          drawer.entityLabel,
                          pendingSwitchConfirm,
                        )
                      }
                      className={`h-[36px] flex-1 cursor-pointer rounded-[8px] text-[12.5px] font-semibold text-white ${
                        pendingSwitchConfirm === "START" ? "bg-[#16a34a]" : "bg-[#dc2626]"
                      }`}
                    >
                      确认{pendingSwitchConfirm === "START" ? "启动" : "停机"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingSwitchConfirm(null)}
                      className="h-[36px] cursor-pointer rounded-[8px] border border-[#304663] bg-[#152338] px-3 text-[12.5px] text-[#cbd5e1]"
                    >
                      取消
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    disabled={busy || !remoteLive}
                    title={!remoteLive ? "未取得有效的远控授权或当前模式禁止实发" : undefined}
                    onClick={() => setPendingSwitchConfirm("START")}
                    className="inline-flex h-[38px] cursor-pointer items-center justify-center gap-1.5 rounded-[9px] bg-[#16a34a] text-[12.5px] font-semibold text-white hover:bg-[#15803d] disabled:opacity-50"
                  >
                    <Play size={17} className="shrink-0" /> 启动
                  </button>
                  <button
                    type="button"
                    disabled={busy || !remoteLive}
                    title={!remoteLive ? "未取得有效的远控授权或当前模式禁止实发" : undefined}
                    onClick={() => setPendingSwitchConfirm("STOP")}
                    className="inline-flex h-[38px] cursor-pointer items-center justify-center gap-1.5 rounded-[9px] bg-[#dc2626] text-[12.5px] font-semibold text-white hover:bg-[#b91c1c] disabled:opacity-50"
                  >
                    <Power size={17} className="shrink-0" /> 停机
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      showToast(
                        `故障硬件复位须在现场群控柜确认解除机械保护后执行（已封堵远程直穿 resetFault 裸 RPC）`,
                        true,
                      );
                    }}
                    className="inline-flex h-[38px] cursor-pointer items-center justify-center gap-1.5 rounded-[9px] border border-[#f59e0b]/70 bg-[#78350f]/50 text-[12.5px] font-semibold text-[#fde68a] disabled:opacity-45"
                  >
                    <RotateCcw size={17} className="shrink-0" /> 现场复位
                  </button>
                </div>
              )}
            </div>
          ) : null}

          {drawer.entityType === "DEVICE" && isReadonlyProfile ? (
            <div className="rounded-[10px] border border-[#243b59] bg-[#0e1a2c] px-3.5 py-3 text-[12px] leading-relaxed text-[#94a3b8]">
              {!accountCanControl
                ? "当前账号为「只读观察」权限，仅展示实时监测与告警台账；如需受控启停或参数微调，请由项目能源主管授予「运行值班 / 项目空间管理」角色。"
                : "当前处于只读汇报保护模式，仅展示实时监测与告警台账。"}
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
                  新窗口打开 <ExternalLink size={16} className="shrink-0" />
                </a>
                <button
                  type="button"
                  onClick={() => setUrlModal(null)}
                  className="grid h-7 w-7 cursor-pointer place-items-center rounded bg-[#162336] text-[#cbd5e1]"
                >
                  <X size={17} className="shrink-0" />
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
