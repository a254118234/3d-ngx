import { useEffect } from "react";
import { useLocation, useSearchParams } from "react-router-dom";

import { useAuthSession } from "@/auth/AuthSession";
import {
  isJwtExpiringSoon,
  readActivePlatformToken,
  refreshPlatformAccessToken,
} from "@/auth/platform-token-refresh";
import { useStudioBusStore } from "@/stores/useStudioBusStore";
import "./hmi.css";
import { StudioShell } from "./components/StudioShell";

export function HmiEditorPage({
  forceRuntime = false,
  hideRuntimeHud = false,
  projectId,
}: {
  forceRuntime?: boolean;
  hideRuntimeHud?: boolean;
  projectId?: string;
}) {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const { role, customerId } = useAuthSession();
  const setRole = useStudioBusStore((s) => s.setRole);
  const isRuntimeMode = forceRuntime || searchParams.get("mode") === "runtime";

  useEffect(() => {
    if (role === "anonymous") return;
    const targetRole = role === "customer" ? "CUSTOMER_USER" : "TENANT_ADMIN";
    const syncToken = () => {
      const token = readActivePlatformToken();
      setRole(targetRole, customerId ?? null, token);
      if (isJwtExpiringSoon(token)) {
        void refreshPlatformAccessToken();
      }
    };
    syncToken();
    window.addEventListener("idt-provider-changed", syncToken);
    window.addEventListener("3dngx-token-refreshed", syncToken);
    return () => {
      window.removeEventListener("idt-provider-changed", syncToken);
      window.removeEventListener("3dngx-token-refreshed", syncToken);
    };
  }, [role, customerId, setRole]);

  useEffect(() => {
    if (!import.meta.env.DEV || import.meta.env.MODE === "test" || typeof window === "undefined") return;
    let disposed = false;
    let probeInflight = false;
    let lastSeq = Number(sessionStorage.getItem("__ngx_last_seq") || 0);
    const snap2d = () => {
      const canvasEl = document.querySelector(".canvas-shell");
      const svgEl = document.querySelector(".canvas-shell svg.diagram") ?? document.querySelector(".canvas-shell svg");
      const inspEl = document.querySelector(".inspector-panel");
      const railEl = document.querySelector(".studio-rail");
      const objNodes = document.querySelectorAll(".canvas-shell svg [data-object-id]");
      const rectOf = (el: Element | null) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
      };
      return {
        surface: "2d-hmi",
        topUrl: window.location.href,
        pathname: window.location.pathname,
        isRuntimeMode,
        canvasRect: rectOf(canvasEl),
        svgRect: rectOf(svgEl),
        inspectorRect: rectOf(inspEl),
        railRect: rectOf(railEl),
        svgObjectCount: objNodes.length,
        hasLaunchpad: Boolean(document.querySelector(".canvas-shell button")),
      };
    };
    const timer = window.setInterval(async () => {
      if (disposed || probeInflight) return;
      probeInflight = true;
      try {
        await fetch("/__ngx_dev/heartbeat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(snap2d()),
          signal: AbortSignal.timeout(1200),
        }).catch(() => {});
        const r = await fetch(`/__ngx_dev/cmd?t=${Date.now()}`, {
          signal: AbortSignal.timeout(1200),
        });
        if (!r.ok) return;
        const cmd = (await r.json()) as { seq?: number; action?: string; code?: string; shotName?: string };
        if (!cmd?.seq || cmd.seq <= lastSeq) return;
        lastSeq = cmd.seq;
        sessionStorage.setItem("__ngx_last_seq", String(cmd.seq));
        let actionResult: unknown = null;
        if (cmd.action === "eval" && cmd.code) {
          const fn = new Function(`return (async () => { ${cmd.code} })()`) as () => Promise<unknown>;
          actionResult = await fn();
        }
        await fetch("/__ngx_dev/report", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            seq: cmd.seq,
            shotName: cmd.shotName || `hmi_${cmd.seq}`,
            action: cmd.action,
            actionResult,
            diag: snap2d(),
          }),
        });
      } catch {
        /* ignore dev probe errors */
      } finally {
        probeInflight = false;
      }
    }, 1500);
    return () => {
      disposed = true;
      window.clearInterval(timer);
    };
  }, [isRuntimeMode, location.pathname]);

  return (
    <div style={{ position: "relative", width: "100%", height: "100%", minHeight: 0, minWidth: 0, overflow: "hidden" }}>
      <StudioShell runtimeOnly={isRuntimeMode} hideRuntimeHud={hideRuntimeHud} projectId={projectId} />
    </div>
  );
}

export default HmiEditorPage;
