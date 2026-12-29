import { TbInput, TbSelect } from "@/components/TbFields";
import { useEffect, useRef, useState } from "react";
import { fetchSiteMode, fetchTuningSpecs, sendControlledSwitch, sendControlledTune } from "./cockpit-api";
import { useCockpitFlow } from "./CockpitFlow";
import { isUuid, siteCapability, type OpsRow } from "./OpsEvidence";
import { isCarrierUnit } from "./plant-inventory";
import styles from "./CockpitBigScreenHud.module.css";
import ops from "./OpsPanels.module.css";

type Action = "START" | "STOP" | "TUNE";

export function OpsControls({ deviceId, siteId, sceneId, name, mode, enabled, recent }: {
  deviceId: string; siteId: string; sceneId?: string; name: string;
  mode: OpsRow | null; enabled: boolean; recent: boolean;
}) {
  const { go, canVisit } = useCockpitFlow();
  const [key, setKey] = useState("");
  const [target, setTarget] = useState("");
  const [reason, setReason] = useState("");
  const [result, setResult] = useState<{ text: string; preview?: string; commandId?: string }>();
  const [busy, setBusy] = useState(false);
  const [tuningRead, setTuningRead] = useState<{
    deviceId: string; state: "loading" | "error" | "empty" | "ready"; specs: OpsRow[]; blockedReason?: string; error?: string;
  }>();
  const pending = useRef(false);
  const generation = useRef(0);
  useEffect(() => {
    if (!enabled || !isUuid(deviceId)) return;
    let cancelled = false;
    setTuningRead({ deviceId, state: "loading", specs: [] });
    void fetchTuningSpecs(deviceId).then(res => {
      if (cancelled) return;
      const raw = res.data?.specs;
      if (!res.ok || !Array.isArray(raw) || String(res.data?.deviceId || "").toLowerCase() !== deviceId.toLowerCase() ||
          typeof res.data?.allowRemoteControl !== "boolean" || typeof res.data?.contractSource !== "string") {
        setTuningRead({ deviceId, state: "error", specs: [], error: res.error || "平台未返回有效的设备调优规格" });
        return;
      }
      const specs = res.data?.allowRemoteControl === false ? [] : raw.filter(s => typeof s?.key === "string" && s.key &&
        Number.isFinite(s.safeMin) && Number.isFinite(s.safeMax));
      const disabledReasons = Array.isArray(res.data?.disabledSpecs)
        ? (res.data?.disabledSpecs as OpsRow[]).map(s => s.reason).filter((s): s is string => typeof s === "string")
        : [];
      setTuningRead({ deviceId, state: specs.length ? "ready" : "empty", specs,
        blockedReason: typeof res.data?.blockedReason === "string" ? res.data.blockedReason : disabledReasons.join("；") || undefined });
    });
    return () => { cancelled = true; };
  }, [deviceId, enabled]);
  const specs = tuningRead?.deviceId === deviceId && tuningRead.state === "ready" ? tuningRead.specs : [];
  useEffect(() => {
    setResult(undefined);
    return () => { generation.current++; };
  }, [enabled, recent, deviceId, siteId, sceneId, mode?.allowRemoteSwitch, mode?.canSwitch, mode?.eStopActive, mode?.effectiveMode]);
  const spec = specs.find(item => item.key === key);
  const value = Number(target);
  const inRange = Boolean(spec && target.trim() && Number.isFinite(value) && value >= Number(spec.safeMin) &&
    value <= Number(spec.safeMax) && Math.abs(value - Math.round(value * 100) / 100) < 1e-8);
  const capability = siteCapability(mode, siteId);
  const remoteSwitchAllowed = mode?.allowRemoteSwitch === true;
  const preview = enabled && isUuid(deviceId) && remoteSwitchAllowed && capability.preview;
  const send = preview && recent && capability.send;
  const token = (action: Action) => JSON.stringify([siteId, sceneId, deviceId, action, key, target, reason.trim()]);
  const allowed = (action: Action, dryRun: boolean) => !busy && preview &&
    (action !== "TUNE" || inRange) &&
    (dryRun || (send && !!reason.trim() && result?.preview === token(action)));

  const run = async (action: Action, dryRun: boolean) => {
    if (pending.current || !allowed(action, dryRun)) return;
    const label = action === "TUNE" ? String(spec?.label || key) + " → " + value + String(spec?.unit || "") :
      action === "START" ? "启机" : "停机";
    if (!dryRun && !window.confirm(`确认对「${name}」执行${label}？\n原因：${reason.trim()}`)) return;
    pending.current = true;
    const seq = generation.current;
    setBusy(true);
    setResult(undefined);
    try {
      const check = await fetchSiteMode(siteId);
      if (generation.current !== seq) return;
      const gate = siteCapability(check.data, siteId);
      if (check.data?.allowRemoteSwitch !== true) {
        setResult({ text: "远控授权已关闭或无法核实，启停和微调均已锁定。" });
        return;
      }
      if (!check.ok || !gate.preview || (!dryRun && !gate.send)) {
        setResult({ text: "项目空间权限或模式已变化，未提交指令。请刷新工况后重试。" });
        return;
      }
      const common = { deviceId, sceneId, dryRun, reason: reason.trim() || "运行监控预演" };
      const res = action === "TUNE" ? await sendControlledTune({ ...common, paramKey: key, targetValue: value }) :
        await sendControlledSwitch({ ...common, targetState: action });
      const r = res.data;
      if (!r || r.deviceId !== deviceId || (action === "TUNE" ? r.paramKey !== key || r.targetValue !== value :
          r.targetState !== action)) {
        setResult({ text: res.error || (r?.ok === false && String(r.blockedReason || "")) || "无法核实指令回执，请查看控制轨迹" });
        return;
      }
      const commandId = !dryRun && typeof r.commandId === "string" ? r.commandId : undefined;
      if (!res.ok || r.ok !== true) {
        setResult({ text: String(r.blockedReason || res.error || "指令未通过，请核对护栏反馈"), commandId });
      } else if (dryRun && r.dryRun === true && r.executedLive === false && r.receiptState === "simulated") {
        setResult({ text: label + "预演通过，未下发。实发时将重新校验安全条件。", preview: token(action) });
      } else {
        const issued = commandId && r.dryRun !== true && r.receiptState === "transitioning" &&
          (action === "TUNE" ? r.executedLive === true : r.executedLive !== false);
        setResult({ text: issued ? label + "指令已受理，等待设备反馈" : "未确认设备下发，请核对轨迹", commandId });
      }
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  const buttons = (action: Action, label: string) => (
    <div className={ops.actions}>
      <button type="button" className={styles.btn} disabled={!allowed(action, true)}
        onClick={() => void run(action, true)}>预演{label}</button>
      <button type="button" className={`${styles.btn} ${action === "STOP" ? styles.btnWarn : styles.btnPrimary}`}
        disabled={!allowed(action, false)} onClick={() => void run(action, false)}>受控实发{label}</button>
    </div>
  );

  return <div className={ops.stack}>
    <div className={ops.note}>{!enabled ? "当前范围只读。仅在设备直属项目空间且获授权后可操作。" :
      !capability.valid ? "未核实项目空间权限，操作已锁定" : mode?.eStopActive ? "急停锁定" :
      !remoteSwitchAllowed ? "远控授权已关闭或无法核实，启停和微调均已锁定。" : !preview ? "当前项目空间未授予控制权" : !recent ? "缺少近期测点，仅可预演" :
      !send ? "当前模式仅可预演" : "填写操作原因并预演，核对目标后再实发。"}</div>
    {enabled && tuningRead?.deviceId === deviceId && tuningRead.state !== "ready" &&
      <div className={ops.note} role="status">
        {tuningRead.state === "loading" ? "正在读取该设备的调优白名单…" :
          tuningRead.state === "error" ? "无法读取该设备调优白名单，调节已禁用。 " + (tuningRead.error || "") :
            (tuningRead.blockedReason || "该设备未开放连续参数调节能力。")}
      </div>}
    {isCarrierUnit(deviceId) && <div className={ops.note}>天骄 1#~5#（一系统）与 6#~9#（二系统）开利热泵采用主从群控，单台备机随目标供水温自动加减载（无单机独立 PLC 启停位）。</div>}
    {result && <div className={styles.noticeBanner} role="status">{result.text}
      {result.commandId && <div className={ops.actions}>
        <span>指令号 {result.commandId}</span>
        {canVisit("log") && <button type="button" className={styles.btn}
          onClick={() => go("log", "control", { deviceId, commandId: result.commandId })}>查看本次轨迹</button>}
      </div>}
    </div>}
    {enabled && <>
      <label className={styles.fieldLabel}>操作原因
        <TbInput className={styles.inputField} disabled={!preview || busy} value={reason}
          placeholder="填写本次调整的现场依据" onChange={e => { setReason(e.target.value); setResult(undefined); }} />
      </label>
      <div className={ops.actions}>{buttons("START", "启机")}{buttons("STOP", "停机")}</div>
      <div className={styles.formGrid}>
        <label className={styles.fieldLabel}>受控参数
          <TbSelect className={styles.inputField} disabled={!preview || busy || !specs.length} value={key}
            onChange={e => { setKey(e.target.value); setTarget(""); setResult(undefined); }}>
            <option value="">{specs.length ? "选择参数" : "暂无可调参数"}</option>
            {specs.map(s => <option key={String(s.key)} value={String(s.key)}>{String(s.label || s.key)}</option>)}
          </TbSelect>
        </label>
        <label className={styles.fieldLabel}>目标值 {String(spec?.unit || "")}
          <TbInput type="number" step="0.01" className={styles.inputField} disabled={busy || !preview || !spec}
            min={Number(spec?.safeMin ?? 0)} max={Number(spec?.safeMax ?? 0)}
            value={target} onChange={e => { setTarget(e.target.value); setResult(undefined); }} />
        </label>
      </div>
      {spec && <div className={ops.note}>范围 {String(spec.safeMin)} ~ {String(spec.safeMax)} {String(spec.unit || "")}
        {spec.maxStepDelta != null && " · 最大单步 " + String(spec.maxStepDelta)}
        {target && !inRange && " · 请核对范围，最多保留两位小数"}</div>}
      {buttons("TUNE", "微调")}
    </>}
  </div>;
}
