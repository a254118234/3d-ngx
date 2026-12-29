// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const publicDir = path.resolve(__dirname, "../../public");
const bridgePath = path.join(publicDir, "twin-api-bridge-v3.js");
const seedPath = path.join(publicDir, "seed/tb-visual-seed.json");

function makeTestJwt(payload: Record<string, unknown>): string {
  const b64 = (obj: unknown) =>
    Buffer.from(JSON.stringify(obj))
      .toString("base64")
      .replace(/=/g, "")
      .replace(/\+/g, "-")
      .replace(/\//g, "_");
  return `${b64({ alg: "HS256", typ: "JWT" })}.${b64({
    exp: Math.floor(Date.now() / 1000) + 3600,
    ...payload,
  })}.sig`;
}

describe("医院总览和风天气专属域名兜底与服务端 SERVER_SCOPE 跨终端密钥同步契约", () => {
  const TENANT_UUID = "91a8b7c0-ef35-11f1-ab10-4ba0b32640cd";
  const CUSTOMER_SX5H_UUID = "c2b4d6e0-ef35-11f1-ab10-4ba0b32640cd";
  const DEDICATED_QW_HOST = "https://nk4nmwmf8g.yun.qweatherapi.com";

  let origFetch: typeof window.fetch;
  let minimalSeedJson: string;

  beforeEach(() => {
    origFetch = window.fetch;
    localStorage.clear();
    sessionStorage.clear();
    const rawSeed = JSON.parse(fs.readFileSync(seedPath, "utf8"));
    // Keep only fields needed by weather & tenant/customer sync so test runs in <80ms
    minimalSeedJson = JSON.stringify({
      version: rawSeed.version,
      tenant: rawSeed.tenant,
      tenantAttrs: rawSeed.tenantAttrs,
      customers: rawSeed.customers,
      assets: (rawSeed.assets || []).filter((a: { id?: string }) => a.id === "asset-park-002" || a.id === "asset-park-001"),
      assetAttrs: {
        "asset-park-002": rawSeed.assetAttrs?.["asset-park-002"],
        "asset-park-001": rawSeed.assetAttrs?.["asset-park-001"],
      },
      dashboards: {
        "7eb44bf0-ef85-11f1-ab10-4ba0b32640cd": rawSeed.dashboards?.["7eb44bf0-ef85-11f1-ab10-4ba0b32640cd"],
      },
    });
  });

  afterEach(() => {
    window.fetch = origFetch;
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  function installBridgeWithMockUpstream(upstream: (url: string, init?: RequestInit) => Promise<Response>) {
    window.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes("/seed/tb-visual-seed.json")) {
        return new Response(minimalSeedJson, {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return upstream(url, init);
    }) as unknown as typeof window.fetch;

    const code = fs.readFileSync(bridgePath, "utf8");
    // Execute IIFE in jsdom window context so window.fetch interceptor installs cleanly
    new Function(code)();
  }

  it("空 localStorage 离线/未配 Key 时，自动合并 seed.tenantAttrs 专属和风域名并优雅降级至 Open-Meteo", async () => {
    const upstreamCalls: string[] = [];
    installBridgeWithMockUpstream(async (url) => {
      upstreamCalls.push(url);
      if (url.startsWith("https://api.open-meteo.com/v1/forecast")) {
        return new Response(
          JSON.stringify({
            current: {
              temperature_2m: 4.6,
              relative_humidity_2m: 38,
              weather_code: 2,
              wind_speed_10m: 3.1,
              wind_direction_10m: 215,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", { status: 404 });
    });

    const resp = await window.fetch("/api/energy/env/weather?topologyId=7eb44bf0-ef85-11f1-ab10-4ba0b32640cd");
    const data = await resp.json();

    expect(data.city).toBe("太原");
    expect(data.source).toBe("open_meteo_live");
    expect(data.weather.label).toBe("多云");
    expect(data.weather.tempC).toBe(4.6);
    expect(data.weatherConfig.provider).toBe("qweather");
    expect(data.weatherConfig.apiHost).toBe(DEDICATED_QW_HOST);
    expect(data.weatherConfig.qweatherConfigured).toBe(false);
    expect(data.weatherConfig.siteDefaultQweather).toBe(true);
  });

  it("企业管理员在新浏览器（空 localStorage）自动从服务端 TENANT/SERVER_SCOPE 同步和风密钥并直连专属域名", async () => {
    const token = makeTestJwt({
      sub: "fixture-user@example.invalid",
      scopes: ["TENANT_ADMIN"],
      tenantId: TENANT_UUID,
    });
    sessionStorage.setItem(
      "3dngx_session",
      JSON.stringify({
        token,
        role: "TENANT_ADMIN",
        authority: "TENANT_ADMIN",
        tenant_id: "tenant-001",
      }),
    );

    const upstreamRequests: Array<{ url: string; headers: Record<string, string>; method: string; body?: string }> = [];
    installBridgeWithMockUpstream(async (url, init) => {
      const hdrs = (init?.headers || {}) as Record<string, string>;
      const method = String(init?.method || "GET").toUpperCase();
      upstreamRequests.push({
        url,
        headers: hdrs,
        method,
        body: typeof init?.body === "string" ? init.body : undefined,
      });

      if (url.includes(`/api/plugins/telemetry/TENANT/${TENANT_UUID}/values/attributes/SERVER_SCOPE`) && method === "GET") {
        return new Response(
          JSON.stringify([
            { key: "weather_provider", value: "qweather" },
            { key: "qweather_enabled", value: "true" },
            { key: "qweather_api_host", value: DEDICATED_QW_HOST },
            { key: "qweather_api_key", value: "qw-live-secret-key-8899" },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (url.startsWith(`${DEDICATED_QW_HOST}/v7/weather/now`)) {
        expect(url).toContain("location=112.56%2C37.81");
        expect(hdrs["X-QW-Api-Key"]).toBe("qw-live-secret-key-8899");
        return new Response(
          JSON.stringify({
            code: "200",
            now: {
              temp: "3.8",
              humidity: "41",
              text: "晴",
              windSpeed: "12",
              windScale: "3",
              wind360: "240",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (url.includes("/api/customers")) {
        return new Response(
          JSON.stringify({
            data: [{ id: { id: CUSTOMER_SX5H_UUID }, tenantId: { id: TENANT_UUID }, title: "医院" }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/api/energy/topologies") || url.includes("/api/tenant/assets")) {
        return new Response(JSON.stringify({ data: [] }), { status: 200 });
      }
      if (url.includes("/attributes/SERVER_SCOPE") && method === "POST") {
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response("{}", { status: 404 });
    });

    const resp = await window.fetch("/api/energy/env/weather?topologyId=7eb44bf0-ef85-11f1-ab10-4ba0b32640cd");
    const data = await resp.json();

    expect(data.source).toBe("qweather_live");
    expect(data.weather.tempC).toBe(3.8);
    expect(data.weather.windScale).toBe(3);
    expect(data.weatherConfig.apiHost).toBe(DEDICATED_QW_HOST);
    expect(data.weatherConfig.qweatherConfigured).toBe(true);
    expect(data.weatherConfig.keySource).toBe("server_scope");

    // 本地缓存也已被远端 SERVER_SCOPE 自动预热
    const cachedLocal = JSON.parse(localStorage.getItem("3dvisual.tenantAttrs.v1") || "{}");
    expect(cachedLocal.qweather_api_key).toBe("qw-live-secret-key-8899");
    expect(cachedLocal.qweather_api_host).toBe(DEDICATED_QW_HOST);

    // 验证保存气象配置时同时持久化到真实 TENANT UUID 与客户 CUSTOMER SERVER_SCOPE
    const saveRes = await window.fetch("/api/plugins/telemetry/TENANT/tenant-001/attributes/SERVER_SCOPE", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        weather_provider: "qweather",
        qweather_enabled: true,
        qweather_api_host: DEDICATED_QW_HOST,
        qweather_api_key: "qw-updated-key-2026",
      }),
    });
    expect(saveRes.ok).toBe(true);

    const tenantPost = upstreamRequests.find(
      (r) => r.method === "POST" && r.url.includes(`/api/plugins/telemetry/TENANT/${TENANT_UUID}/attributes/SERVER_SCOPE`),
    );
    expect(tenantPost).toBeDefined();
    expect(JSON.parse(tenantPost?.body || "{}").qweather_api_key).toBe("qw-updated-key-2026");

    const customerMirrorPost = upstreamRequests.find(
      (r) =>
        r.method === "POST" &&
        r.url.includes(`/api/plugins/telemetry/CUSTOMER/${CUSTOMER_SX5H_UUID}/attributes/SERVER_SCOPE`),
    );
    expect(customerMirrorPost).toBeDefined();
    expect(JSON.parse(customerMirrorPost?.body || "{}").qweather_api_key).toBe("qw-updated-key-2026");
  });

  it("支持和风天气 v1 实时接口并使用 Bearer 认证", async () => {
    const token = makeTestJwt({
      sub: "fixture-user@example.invalid",
      scopes: ["TENANT_ADMIN"],
      tenantId: TENANT_UUID,
    });
    sessionStorage.setItem(
      "3dngx_session",
      JSON.stringify({ token, role: "TENANT_ADMIN", authority: "TENANT_ADMIN", tenant_id: TENANT_UUID }),
    );

    installBridgeWithMockUpstream(async (url, init) => {
      const headers = (init?.headers || {}) as Record<string, string>;
      if (url.includes(`/api/plugins/telemetry/TENANT/${TENANT_UUID}/values/attributes/SERVER_SCOPE`)) {
        return new Response(JSON.stringify([
          { key: "weather_provider", value: "qweather" },
          { key: "qweather_enabled", value: true },
          { key: "qweather_api_host", value: DEDICATED_QW_HOST },
          { key: "qweather_api_key", value: "header.payload.signature" },
        ]), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      if (url.startsWith(`${DEDICATED_QW_HOST}/weather/v1/current/37.81/112.56`)) {
        expect(headers.Authorization).toBe("Bearer header.payload.signature");
        expect(url).toContain("localTime=true");
        return new Response(JSON.stringify({
          validTime: "2026-12-28T11:15+08:00",
          condition: { text: "少云", code: "102" },
          temperature: { value: 6.7, unit: "°C" },
          humidity: 0.43,
          wind: { direction: { degree: 210 }, speed: { value: 2.6 }, scale: 2 },
          cloudCover: 0.22,
        }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      return new Response("{}", { status: 404 });
    });

    const resp = await window.fetch("/api/energy/env/weather?topologyId=7eb44bf0-ef85-11f1-ab10-4ba0b32640cd");
    const data = await resp.json();
    expect(data.source).toBe("qweather_live");
    expect(data.weather.label).toBe("少云");
    expect(data.weather.tempC).toBe(6.7);
    expect(data.weather.humidity).toBe(43);
    expect(data.weather.windSpeedMs).toBe(2.6);
    expect(data.weatherConfig.qweatherConfigured).toBe(true);
  });

  it("项目账号（院领导/值班员 CUSTOMER_USER）零 403 越权请求 TENANT，自动从 CUSTOMER/SERVER_SCOPE 同步和风密钥", async () => {
    const custToken = makeTestJwt({
      sub: "sx5h_leader@126.com",
      scopes: ["CUSTOMER_USER"],
      tenantId: TENANT_UUID,
      customerId: CUSTOMER_SX5H_UUID,
    });
    sessionStorage.setItem(
      "3dngx_session",
      JSON.stringify({
        token: custToken,
        role: "CUSTOMER_USER",
        authority: "CUSTOMER_USER",
        tenant_id: "tenant-001",
        customer_id: CUSTOMER_SX5H_UUID,
      }),
    );

    const upstreamUrls: string[] = [];
    installBridgeWithMockUpstream(async (url, init) => {
      upstreamUrls.push(url);
      const hdrs = (init?.headers || {}) as Record<string, string>;
      if (url.includes(`/api/plugins/telemetry/CUSTOMER/${CUSTOMER_SX5H_UUID}/values/attributes/SERVER_SCOPE`)) {
        return new Response(
          JSON.stringify([
            { key: "weather_provider", value: "qweather" },
            { key: "qweather_enabled", value: true },
            { key: "qweather_api_host", value: DEDICATED_QW_HOST },
            { key: "qweather_api_key", value: "qw-shared-hospital-key" },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.startsWith(`${DEDICATED_QW_HOST}/v7/weather/now`)) {
        expect(hdrs["X-QW-Api-Key"]).toBe("qw-shared-hospital-key");
        return new Response(
          JSON.stringify({
            code: "200",
            now: { temp: "2.4", humidity: "55", text: "小雪", windSpeed: "9", windScale: "2", wind360: "15" },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", { status: 404 });
    });

    const resp = await window.fetch("/api/energy/env/weather?topologyId=7eb44bf0-ef85-11f1-ab10-4ba0b32640cd");
    const data = await resp.json();

    // 严禁客户角色访问 TENANT 级属性接口（避免 403 报错）
    expect(upstreamUrls.some((u) => u.includes("/api/plugins/telemetry/TENANT/"))).toBe(false);
    expect(data.source).toBe("qweather_live");
    expect(data.weather.id).toBe("light_snow");
    expect(data.weather.label).toBe("小雪");
    expect(data.weather.tempC).toBe(2.4);
    expect(data.weatherConfig.apiHost).toBe(DEDICATED_QW_HOST);
    expect(data.weatherConfig.qweatherConfigured).toBe(true);
  });
});
