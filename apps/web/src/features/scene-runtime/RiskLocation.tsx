import { useEffect, useState, type RefObject } from "react";
import { LOAD_TIMEOUT_MS } from "../../constants/load-timeout";
import { cockpitRequest, isCockpitScopeUuid } from "../cockpit/cockpit-api";
import { RiskCalendarLink } from "../diagnosis/RiskCalendarLink";
import styles from "../cockpit/CockpitBigScreenHud.module.css";
import layout from "./RiskLocation.module.css";

export type Focus = { sceneId: string; deviceId: string; siteId?: string; date?: string };
type Outcome = Focus & { message: string };

export function parseRiskFocus(sceneId: string | undefined, params: URLSearchParams): Focus | null {
  const deviceId = params.get("focusDeviceId");
  const siteId = params.get("siteId");
  if (!isCockpitScopeUuid(sceneId) || !isCockpitScopeUuid(deviceId) ||
      params.getAll("focusDeviceId").length !== 1 || params.getAll("siteId").length > 1 ||
      (siteId !== null && !isCockpitScopeUuid(siteId))) return null;
  return { sceneId, deviceId: deviceId.toLowerCase(), siteId: siteId?.toLowerCase(), date: params.get("date") || undefined };
}

interface Props {
  focus: Focus | null;
  consume: () => void;
  frame: RefObject<HTMLIFrameElement | null>;
  sceneId?: string;
  ready?: string;
  activeScene?: string;
  activeSite?: string;
  active: boolean;
}

export function RiskLocation({ focus, consume, frame, sceneId, ready, activeScene, activeSite, active }: Props) {
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [timedOut, setTimedOut] = useState(false);

  useEffect(() => {
    setTimedOut(false);
    if (!focus) return;
    setOutcome(null);
    const timer = window.setTimeout(() => setTimedOut(true), LOAD_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [focus]);

  useEffect(() => {
    if (!focus) return;
    const siteId = focus.siteId || activeSite;
    const finish = (message: string) => {
      setOutcome({ ...focus, siteId, message });
      consume();
    };
    if (!active || focus.sceneId !== sceneId ||
        (ready && ready !== sceneId) || (activeScene && activeScene !== sceneId) ||
        (activeSite && siteId !== activeSite)) {
      consume();
      return;
    }
    if (timedOut) {
      finish("定位超时，可返回诊断详情查看设备");
      return;
    }
    if (!ready || !activeScene || !isCockpitScopeUuid(activeSite)) return;
    const target = frame.current?.contentWindow;
    if (!target) return;
    let cancelled = false;
    const requestId = crypto.randomUUID();
    const acknowledge = (event: MessageEvent) => {
      const msg = event.data;
      if (cancelled || event.source !== target || event.origin !== window.location.origin ||
          msg?.type !== "3d-visual-focus-result" || msg.requestId !== requestId ||
          msg.deviceId !== focus.deviceId || msg.sceneId !== sceneId || msg.siteId !== activeSite) return;
      cancelled = true;
      finish(msg.status === "focused" ? "已定位设备" : msg.status === "detail"
        ? "模型节点未就绪，已打开设备详情" : "当前模型无法定位设备，请返回诊断详情");
    };

    const query = new URLSearchParams({ siteId: activeSite, deviceId: focus.deviceId });
    void cockpitRequest<{items: {id: string}[]}>("GET", "/api/energy/ai-expert/scenes?" + query).then(res => {
      if (cancelled || frame.current?.contentWindow !== target) return;
      if (!res.ok || !Array.isArray(res.data?.items) || !res.data.items.some(item => item?.id === sceneId)) {
        finish("无法核实设备的场景绑定，请返回诊断详情");
        return;
      }
      window.addEventListener("message", acknowledge);
      target.postMessage({
        type: "3d-visual-scene-cmd", cmd: "focus-device", requestId,
        sceneId, siteId: activeSite, deviceId: focus.deviceId,
      }, window.location.origin);
    });
    return () => {
      cancelled = true;
      window.removeEventListener("message", acknowledge);
    };
  }, [focus, consume, active, activeScene, activeSite, ready, sceneId, frame, timedOut]);

  useEffect(() => {
    if (outcome && (!active || sceneId !== outcome.sceneId || (activeScene && outcome.sceneId !== activeScene) ||
        (activeSite && activeSite !== outcome.siteId))) setOutcome(null);
  }, [active, activeScene, activeSite, outcome, sceneId]);

  if (!active || (!outcome && !focus)) return null;
  return (
    <aside role="status" className={layout.banner} data-testid="risk-location">
      {outcome?.message || "正在核对场景和设备…"}
      {outcome && <>
        <RiskCalendarLink {...outcome} />
        <button type="button" className={`${styles.btn} ${styles.btnSm}`} aria-label="关闭定位提示"
          onClick={() => setOutcome(null)}>关闭</button>
      </>}
    </aside>
  );
}
