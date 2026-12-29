import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "../..");
const engine = readFileSync(resolve(root, "public/twin-visual-v3.html"), "utf8");
const host = readFileSync(resolve(root, "src/features/scene-runtime/Original3dVisualHost.tsx"), "utf8");

describe("runtime telemetry, weather, and route recovery", () => {
  it("bounds ENTITY_DATA websocket subscription frames", () => {
    expect(engine).toContain("const maxPayloadBytes = 24 * 1024");
    expect(engine).toContain("for (const part of batches) ws.send(JSON.stringify({ cmds: part }))");
    expect(engine).toContain("state._wsHealthy = true");
  });

  it("keeps HTTP healing timestamp-aware and WS reconnect independent", () => {
    expect(engine).toContain("let freshestSampleTs = 0");
    expect(engine).toContain('markTelemetryFresh("http-heal", freshestSampleTs || Date.now())');
    expect(engine).toContain("canRun: () => !state._wsHealthy");
    expect(engine).toContain("weatherSceneSeq !== state._sceneLoadSeq");
  });

  it("refreshes weather consumers and clears scene-scoped weather state", () => {
    expect(engine).toContain("function resolveOutdoorTemperature()");
    expect(engine).toContain("setInterval(() => { pollLiveWeatherFeed(true); }, 60000)");
    expect(engine).toContain("if (typeof renderGlassColumns === \"function\") renderGlassColumns()");
    expect(engine).toContain("state.liveWeatherFeed = null");
    expect(engine).toContain("const outTemp = sum?.instant?.outdoorTempC?.value ?? resolveOutdoorTemperature()");
  });

  it("routes iframe changes through React Router", () => {
    expect(host).toContain('nav(msg.path, { replace: true });');
    expect(host).toContain("Keep React Router in sync with the iframe route");
  });

  it("cancels stale console loads when route sync or rapid clicks open another view", () => {
    expect(engine).toContain("_consoleLoadSeq: 0");
    expect(engine).toContain("const consoleSeq = ++state._consoleLoadSeq");
    expect(engine).toContain("await refreshTenantData(consoleSeq)");
    expect(engine).toContain("if (!isCurrentConsole()) return;");
    expect(engine).toContain("async function refreshTenantData(consoleSeq = null)");
    expect(engine).toContain("if (consoleSeq !== null && consoleSeq !== state._consoleLoadSeq) return false;");
    expect(engine).toContain("await loadAndRenderSettings(consoleSeq)");
    expect(engine).toContain('tenantState.selectedCustomerId = null;');
    expect(engine).toContain("function clearTenantCustomerSelection()");
    expect(engine).toContain('localStorage.removeItem("idt-3d-ngx-last-customer")');
    expect(engine).toContain('window.__NGX_INIT_CUSTOMER_ID = "";');
    expect(engine).toContain('type: "3d-visual-back-customers"');
    expect(host).toContain("setLiveCustomerId(undefined)");
    expect(host).toContain("LAST_CUSTOMER_STORAGE_KEY");
    expect(host).toContain("window.location.replace(target)");
  });
});
