import { useEffect, useMemo, useRef, useState } from "react";
import type { DashboardRuntimeContext } from "../core/vfsClient";
import type { TelemetryValueMap } from "../stores/useStudioBusStore";

interface SandboxedWidgetFrameProps {
  frameKey: string;
  title: string;
  badge?: string;
  sourceCode: string;
  runtimeCtx: DashboardRuntimeContext | null;
  telemetry: TelemetryValueMap;
  onAction?: (action: { action: string; role?: string | null; index?: number; deviceId?: string | null; sceneId?: string | null }) => void;
}

function buildSandboxHtml(sourceCode: string, frameKey: string): string {
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif; color: #f8fafc; }
  body { background: transparent; overflow: hidden; }
  #root { width: 100%; }
</style>
</head>
<body>
<div id="root"><div style="font-size:11px;color:#94a3b8;">微件沙箱准备中...</div></div>
<script type="module">
  const FRAME_KEY = ${JSON.stringify(frameKey)};
  const SOURCE = ${JSON.stringify(sourceCode)};
  const root = document.getElementById("root");
  let mod = null;
  let mounted = false;
  let lastHtml = "";

  function makeCtx(payload) {
    const roles = (payload && payload.roles) || {};
    const siteAttrs = (payload && payload.siteAttrs) || {};
    const telemetry = (payload && payload.telemetry) || {};
    const standardKeys = (payload && payload.standardKeys) || [];
    const alarmCatalog = (payload && payload.alarmCatalog) || {};
    const diagByCode = {};
    for (const sk of standardKeys) {
      if (sk && sk.code && sk.diagnosis) diagByCode[sk.code] = sk.diagnosis;
    }

    const roleList = (r) => roles[r] || [];
    const roleFirst = (r) => roleList(r)[0] || {};
    const roleSum = (r, k) => roleList(r).reduce((a, x) => a + (Number(x[k]) || 0), 0);
    const roleAvg = (r, k, onlyRun = true) => {
      const arr = roleList(r).filter((x) => (!onlyRun || x.running !== false) && Number.isFinite(Number(x[k])) && Number(x[k]) > 0);
      return arr.length ? arr.reduce((a, x) => a + Number(x[k]), 0) / arr.length : 0;
    };
    const formatNum = (v, d = 1) => Number.isFinite(Number(v)) ? Number(v).toFixed(d) : "--";

    // ThingsBoard standardKeys[].diagnosis mode-aware evaluator (metric-diagnosis.ts parity)
    const diagnose = (key, rawVal, sysMode = 0) => {
      const diag = diagByCode[key];
      const v = Number(rawVal);
      if (!diag || !Array.isArray(diag.normalRange) || !diag.normalRange.length || !Number.isFinite(v)) {
        return { verdict: "unknown", reason: "暂无判据或数值缺失" };
      }
      const isHeat = Number(sysMode) === 1 || /热|heat/i.test(String(sysMode));
      const matched = diag.normalRange.filter((r) => !r.when || (isHeat ? /热|heat/i.test(r.when) : /冷|cool/i.test(r.when)));
      const cands = matched.length ? matched : diag.normalRange;
      for (const r of cands) {
        const lowFail = typeof r.min === "number" && v < r.min;
        const highFail = typeof r.max === "number" && v > r.max;
        if (!lowFail && !highFail) return { verdict: "ok", range: r, reason: "正常" };
      }
      const p = cands[0];
      const verdict = typeof p.min === "number" && v < p.min ? "low" : "high";
      return { verdict, range: p, reason: diag.faultMeaning || "超出正常范围" };
    };

    const lookupFault = (code) => {
      const k = String(code || "").trim().toUpperCase();
      return alarmCatalog[k] || null;
    };

    return { roles, siteAttrs, telemetry, standardKeys, alarmCatalog, roleList, roleFirst, roleSum, roleAvg, formatNum, diagnose, lookupFault };
  }

  function notifyHeight() {
    parent.postMessage({ type: "NGX_SANDBOX_RESIZE", frameKey: FRAME_KEY, height: Math.max(48, Math.ceil(root.scrollHeight) + 2) }, "*");
  }

  root.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-action],[data-open-drawer]");
    if (!btn) return;
    parent.postMessage({
      type: "NGX_SANDBOX_ACTION",
      frameKey: FRAME_KEY,
      action: btn.dataset.action || "open_drawer",
      role: btn.dataset.role || null,
      index: Number(btn.dataset.index || 0),
      deviceId: btn.dataset.openDrawer || null,
      sceneId: btn.dataset.sceneId || null,
    }, "*");
  });

  async function boot() {
    try {
      const blob = new Blob([SOURCE], { type: "text/javascript" });
      const url = URL.createObjectURL(blob);
      try { mod = await import(url); } finally { URL.revokeObjectURL(url); }
      parent.postMessage({ type: "NGX_SANDBOX_READY", frameKey: FRAME_KEY }, "*");
    } catch (err) {
      root.innerHTML = '<div style="color:#fca5a5;font-size:11px;">⚠ 沙箱编译熔断：' + String(err.message || err) + '</div>';
      notifyHeight();
    }
  }

  window.addEventListener("message", (ev) => {
    // sandbox="allow-scripts" 产生 opaque origin，source 校验是这里的主边界。
    if (ev.source !== parent) return;
    if (!ev.data || ev.data.type !== "NGX_CTX_UPDATE" || !mod) return;
    try {
      const ctx = makeCtx(ev.data.payload);
      if (typeof mod.mount === "function") {
        if (!mounted) { mod.mount(root, ctx); mounted = true; }
        else if (typeof mod.update === "function") { mod.update(root, ctx); }
      } else if (typeof mod.render === "function") {
        const html = String(mod.render(ctx) || "");
        if (html !== lastHtml) { root.innerHTML = html; lastHtml = html; }
      }
      notifyHeight();
    } catch (err) {
      root.innerHTML = '<div style="color:#fca5a5;font-size:11px;">⚠ 运行时沙箱拦截：' + String(err.message || err) + '</div>';
      notifyHeight();
    }
  });

  new ResizeObserver(notifyHeight).observe(root);
  boot();
<\/script>
</body>
</html>`;
}

export function SandboxedWidgetFrame({
  frameKey,
  title,
  badge = "TB·微件",
  sourceCode,
  runtimeCtx,
  telemetry,
  onAction,
}: SandboxedWidgetFrameProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [height, setHeight] = useState<number>(68);

  const srcDoc = useMemo(() => buildSandboxHtml(sourceCode, frameKey), [sourceCode, frameKey]);

  const snapshotPayload = useMemo(() => {
    const flatTelemetry: Record<string, Record<string, unknown>> = {};
    for (const [eid, kv] of Object.entries(telemetry)) {
      flatTelemetry[eid] = {};
      for (const [k, pt] of Object.entries(kv)) {
        flatTelemetry[eid][k] = pt?.value;
      }
    }
    const roles: Record<string, Array<Record<string, unknown>>> = {};
    for (const [rKey, list] of Object.entries(runtimeCtx?.roles ?? {})) {
      roles[rKey] = list.map((d) => ({
        id: d.id,
        displayName: d.displayName,
        type: d.type,
        ...(flatTelemetry[d.id] ?? {}),
      }));
    }
    return {
      roles,
      siteAttrs: runtimeCtx?.siteAttrs ?? {},
      telemetry: flatTelemetry,
      standardKeys: runtimeCtx?.standardKeys ?? [],
      alarmCatalog: runtimeCtx?.alarmCatalog ?? {},
    };
  }, [runtimeCtx, telemetry]);

  useEffect(() => {
    const onMsg = (ev: MessageEvent) => {
      if (!iframeRef.current || ev.source !== iframeRef.current.contentWindow) return;
      const data = ev.data;
      if (!data || data.frameKey !== frameKey) return;
      if (data.type === "NGX_SANDBOX_READY") {
        iframeRef.current.contentWindow?.postMessage({ type: "NGX_CTX_UPDATE", payload: snapshotPayload }, "*");
      } else if (data.type === "NGX_SANDBOX_RESIZE") {
        setHeight(Math.min(260, Math.max(48, Number(data.height) || 68)));
      } else if (data.type === "NGX_SANDBOX_ACTION" && onAction) {
        if (typeof data.action !== "string" || data.action.length > 80) return;
        onAction({
          action: data.action,
          role: typeof data.role === "string" ? data.role.slice(0, 80) : null,
          index: Number.isInteger(data.index) ? data.index : 0,
          deviceId: typeof data.deviceId === "string" ? data.deviceId.slice(0, 128) : null,
          sceneId: typeof data.sceneId === "string" ? data.sceneId.slice(0, 128) : null,
        });
      }
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, [frameKey, onAction, snapshotPayload]);

  useEffect(() => {
    iframeRef.current?.contentWindow?.postMessage({ type: "NGX_CTX_UPDATE", payload: snapshotPayload }, "*");
  }, [snapshotPayload]);

  return (
    <div style={{ padding: 12, borderRadius: 10, background: "rgba(15,23,42,0.72)", border: "1px solid rgba(168,85,247,0.45)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: "#e2e8f0" }}>✨ {title}</span>
        <span style={{ fontSize: 10, color: "#c084fc" }}>{badge}</span>
      </div>
      <iframe
        ref={iframeRef}
        title={title}
        sandbox="allow-scripts"
        srcDoc={srcDoc}
        style={{ width: "100%", height, border: "none", background: "transparent", display: "block" }}
      />
    </div>
  );
}
