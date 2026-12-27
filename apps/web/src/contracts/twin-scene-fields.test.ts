// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";

const html = readFileSync(resolve(__dirname, "../../public/twin-visual-v3.html"), "utf8");

function fragment(start: string, end: string) {
  const from = html.indexOf(start);
  const to = html.indexOf(end, from);
  if (from < 0 || to < 0) throw Error("Missing scene fragment " + start);
  return html.slice(from, to);
}

function press(key: string) {
  document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
}

describe("3D iframe 表单", () => {
  it("清空目标值触发原有无效数字校验，有效的零值不受影响", () => {
    // 仅加载纯校验函数，不启动场景、API 桥接或任何控制。
    const validate = new Function("raw", fragment("function parseTuneTarget3d", "function recommendTuningSpecs3d") +
      "return evaluateTuneGuardrail3d({safeMin: 0, safeMax: 100}, parseTuneTarget3d(raw), null);");
    for (const raw of ["", " ", undefined, "NaN"]) {
      expect(validate(raw)).toMatchObject({ allowed: false, code: "invalid_number" });
    }
    expect(validate("0").allowed).toBe(true);
    expect(validate("101").allowed).toBe(false);
    expect(html).not.toMatch(/Number\(_(?:tjHoloState\.tuneTargetStr|tuneUiState3d\.targetStr)\)/);
  });

  it("构件面板的方向键、首尾键和焦点跟随选中页签", () => {
    document.body.innerHTML = fragment('<div class="ngx-3d-tabs-bar"', "<!-- Main Inspector Scroll Content -->");
    new Function(fragment("function syncSceneTab", "function syncObjBindSourceUi"))();
    const tabs = [...document.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    const selected = () => tabs.filter(b => b.tabIndex === 0 && b.getAttribute("aria-selected") === "true");
    expect(selected()).toEqual([tabs[1]]);
    tabs[1]!.focus();
    press("ArrowRight");
    expect(selected()).toEqual([tabs[2]]);
    expect(document.activeElement).toBe(tabs[2]);
    press("Home");
    expect(selected()).toEqual([tabs[0]]);
    press("ArrowLeft");
    expect(selected()).toEqual([tabs[2]]);
  });

  it("动态下拉支持键盘选择、搜索、关闭和禁用，原始 change 只发送一次", async () => {
    document.body.innerHTML = '<select aria-label="设定参数"><option>温度</option><option disabled>压力</option><option>频率</option></select>';
    new Function("escapeHtml", fragment("(function initGlobalNgxSelectEnhancer()", "</script>"))(String);
    const sel = document.querySelector("select")!;
    const trigger = document.querySelector<HTMLButtonElement>(".ngx-select-trigger")!;
    const change = vi.fn();
    sel.addEventListener("change", change);
    expect(sel.tabIndex).toBe(-1);
    expect(trigger.getAttribute("aria-label")).toContain("设定参数");
    trigger.focus();
    press("ArrowDown");
    expect(document.activeElement?.getAttribute("role")).toBe("listbox");
    press("ArrowDown");
    press("Enter");
    expect(sel.value).toBe("频率");
    expect(change).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(trigger);
    trigger.click();
    press("Escape");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(trigger);
    for (const text of ["压差", "风速", "电压", "电流"]) sel.add(new Option(text));
    await Promise.resolve();
    trigger.click();
    const search = document.querySelector<HTMLInputElement>(".ngx-select-search-inp")!;
    expect(document.activeElement).toBe(search);
    search.value = "电";
    search.dispatchEvent(new Event("input"));
    expect(document.querySelectorAll('[role="option"]')).toHaveLength(2);
    sel.disabled = true;
    press("Enter");
    await Promise.resolve();
    expect(sel.value).toBe("频率");
    expect(change).toHaveBeenCalledTimes(1);
    expect(trigger.disabled).toBe(true);
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
  });

  it("实时 WebSocket 断开立即清零遥测状态并保留重连入口", () => {
    expect(html).toContain("function markTelemetryUnavailable(ws, reason = \"closed\", event = null)");
    expect(html).toContain("state.telemetryReady = false;");
    expect(html).toContain("state.telemetry = {};");
    expect(html).toContain("state._liveWsDevices = new Set();");
    expect(html).toContain('ws.onerror = () => markTelemetryUnavailable(ws, "error");');
    expect(html).toContain('ws.onclose = (event) => markTelemetryUnavailable(ws, "closed", event);');
    expect(html).toContain("let failureCount = 0;");
    expect(html).toContain('markTelemetryUnavailable(null, "poll");');
    expect(html).toContain("function scheduleTelemetryReconnect(reason = \"closed\")");
    expect(html).toContain("TELEMETRY_RECONNECT_BASE_MS");
    expect(html).toContain("_timer = setTimeout(async () => {");
    expect(html).toContain('window.addEventListener("offline"');
    expect(html).toContain('window.addEventListener("online"');
    expect(html).toContain('cancelTelemetryReconnect({ resetAttempt: true });');
    expect(html).toContain('scheduleTelemetryReconnect("online");');
    expect(html).toContain('connectDataBus({ source: "auto" })');
    expect(html).toContain("function resolveTelemetryIssue(reason = \"closed\", event = null)");
    expect(html).toContain("function markTelemetryFresh(source = \"ws\")");
    expect(html).toContain("function createTelemetryReconnectCoordinator()");
    expect(html).toContain("const TELEMETRY_COORDINATOR_KEY = \"__NGX_TELEMETRY_RECONNECT_COORDINATOR__\"");
    expect(html).toContain("telemetryReconnectCoordinator.schedule({");
    expect(html).toContain('document.addEventListener("visibilitychange"');
    expect(html).toContain('window.addEventListener("pagehide"');
    expect(html).toContain('window.addEventListener("pageshow"');
    expect(html).toContain("runtimeFreshnessBadge");
    expect(html).toContain("runtimeReconnectProgress");
    expect(html).toContain("TELEMETRY_FRESH_MS");
    expect(html).toContain("数据已过期");
    expect(html).toContain("自动重连 ${remaining}s");
    expect(html).toContain("登录已过期");
    expect(html).toContain("服务异常");
    expect(html).toContain("const live = state.telemetryReady && Boolean(state.telemetry?.[id]");
    expect(html).toContain("syncRuntimeUxStatus();");
  });
});
