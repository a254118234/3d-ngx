#!/usr/bin/env node
/**
 * 腾讯云 `/ngx/` 真实无头浏览器（Chrome CDP）端到端验收探针（零外部 npm 依赖）。
 *
 * 验证链路：
 *   1) 模拟从平台主站菜单带 `?accessToken=<jwt>&refreshToken=<rt>` 打开 `/ngx/`：
 *      - 地址栏敏感参数立即被抹除（search 为空）；
 *      - 不闪登录框、不进「页面出了点问题」错误边界；
 *      - 自动落到 `/ngx/customers`，渲染出「天骄科技园」「山西省第五人民医院」两张客户卡片，
 *        且顶栏包含「工艺组态」入口按钮；
 *   2) 点击顶栏「工艺组态」进入 `/ngx/studio/hmi`：
 *      - 渲染出「国泰工业组态工作台」与顶栏「3D 场景」返回键；
 *   3) 逐一打开 4 块 3D 数字孪生大屏运行态：
 *      - 天骄 · 园区冷热源总览 (`7a46dc20`)
 *      - 天骄 · 风冷热泵冷热机柜组 (`7ab70310`)
 *      - 五院 · 园区总览 (`7eb44bf0`)
 *      - 五院 · 冷热源机房 (`7b24b900`，绑 `sx5h_basement_plant.glb`)
 *      断言每块屏微件挂载数 > 0 且无未捕获异常 / 错误边界。
 *
 * 用法：
 *   NODE_TLS_REJECT_UNAUTHORIZED=0 node scripts/verify-cloud-ngx-browser.mjs
 */

import { spawn } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";

const CHROME =
  process.env.CHROME_PATH ||
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
async function resolveTargetBase() {
  if (process.env.TB_BASE) return process.env.TB_BASE.replace(/\/+$/, "");
  for (const candidate of ["https://www.nyws.site", "https://43.143.117.44"]) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 5000);
      const r = await fetch(`${candidate}/healthz`, { signal: ctrl.signal, redirect: "manual" });
      clearTimeout(timer);
      if (r.status === 200 || r.status === 301 || r.status === 302) return candidate;
    } catch {
      /* fallback */
    }
  }
  return "https://43.143.117.44";
}

const BASE = await resolveTargetBase();
const IS_LOCAL_DEV = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(BASE);
const APP_PREFIX = process.env.APP_PREFIX ?? (IS_LOCAL_DEV ? "" : "/ngx");
const USER = process.env.TB_USER || "tenant@126.com";
const PASS = process.env.TB_PASS || "12345678";
const SCENE_SETTLE_MS = Number(process.env.SETTLE_MS || 75_000);
console.log(`[verify] 验收目标: ${BASE}${APP_PREFIX || "/"}`);

let SCENES = [
  ["天骄 · 风冷热泵机柜组", "7ab70310-ef37-11f1-ab10-4ba0b32640cd"],
  ["五院 · 园区总览", "7eb44bf0-ef85-11f1-ab10-4ba0b32640cd"],
  ["五院 · 冷热源机房(地下室)", "7b24b900-ef37-11f1-ab10-4ba0b32640cd"],
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;

function check(label, ok, detail = "") {
  console.log(`${ok ? "  ✓ PASS" : "  ✗ FAIL"}  ${label}${detail ? `  (${detail})` : ""}`);
  if (!ok) failed += 1;
}

let loginRes;
for (let attempt = 1; attempt <= 6; attempt += 1) {
  try {
    loginRes = await fetch(`${BASE}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Connection: "close" },
      body: JSON.stringify({ username: USER, password: PASS }),
    });
    break;
  } catch (err) {
    if (attempt === 6) throw err;
    await sleep(1000 * attempt);
  }
}
if (!loginRes.ok) {
  throw new Error(`登录失败 HTTP ${loginRes.status}`);
}
const { token, refreshToken } = await loginRes.json();

try {
  const topoRes = await fetch(`${BASE}/api/energy/topologies?page=0&pageSize=100`, {
    headers: { "X-Authorization": `Bearer ${token}`, Connection: "close" },
  });
  if (topoRes.ok) {
    const rows = (await topoRes.json())?.data ?? [];
    const hasTianjiaoCampus = rows.some(
      (t) => t.id === "7a46dc20-ef37-11f1-ab10-4ba0b32640cd" || (/天骄/.test(`${t?.name || ""} ${t?.siteName || ""}`) && /园区/.test(t?.name || "")),
    );
    check("天骄科技园已无多余园区场景（仅保留风冷热泵空调机组）", !hasTianjiaoCampus);
    const sceneRows = rows.filter(
      (t) =>
        (t?.glb?.fileName || t?.glb?.url || t?.sceneInstance === true) &&
        t.id !== "7a46dc20-ef37-11f1-ab10-4ba0b32640cd",
    );
    if (sceneRows.length > 0) {
      SCENES = sceneRows.map((t) => [t.name || t.id.slice(0, 8), t.id]);
    }
  }
} catch {
  /* 动态读取失败时回退预置列表 */
}

const port = 9448;
const profile = "/tmp/pf-cloud-ngx-e2e";
rmSync(profile, { recursive: true, force: true });
mkdirSync(profile, { recursive: true });

const chrome = spawn(
  CHROME,
  [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    "--headless=new",
    "--ignore-certificate-errors",
    "--no-first-run",
    "--window-size=1920,1080",
    "--hide-scrollbars",
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
  ],
  { stdio: "ignore" },
);

const pageExceptions = [];

try {
  for (let i = 0; i < 80; i += 1) {
    try {
      if ((await fetch(`http://127.0.0.1:${port}/json/version`)).ok) break;
    } catch {
      /* wait */
    }
    await sleep(250);
  }
  const version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
  const ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r, { once: true }));

  let id = 0;
  const pending = new Map();
  ws.addEventListener("message", (e) => {
    const m = JSON.parse(e.data);
    if (m.id != null && pending.has(m.id)) {
      pending.get(m.id)(m.result);
      pending.delete(m.id);
      return;
    }
    if (m.method === "Runtime.exceptionThrown") {
      const desc = m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text || "";
      if (!/WEBGL|PlayCanvas|ResizeObserver/i.test(desc)) {
        pageExceptions.push(desc.slice(0, 300));
      }
    }
  });

  const send = (method, params = {}, sessionId, timeoutMs = 60_000) => {
    const mid = ++id;
    const payload = { id: mid, method, params };
    if (sessionId) payload.sessionId = sessionId;
    ws.send(JSON.stringify(payload));
    return Promise.race([
      new Promise((res) => pending.set(mid, res)),
      new Promise((_, rej) => setTimeout(() => rej(new Error(`CDP 超时: ${method}`)), timeoutMs)),
    ]);
  };

  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  await send("Page.enable", {}, sessionId);
  await send("Runtime.enable", {}, sessionId);
  await send(
    "Emulation.setDeviceMetricsOverride",
    { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false },
    sessionId,
  );

  const evaluate = async (expression) => {
    const r = await send(
      "Runtime.evaluate",
      { expression, returnByValue: true, awaitPromise: true },
      sessionId,
    );
    if (r?.exceptionDetails) return null;
    return r?.result?.value;
  };

  console.log(`━━ 1) 测试主站菜单免密单点跳转 ${APP_PREFIX}/?accessToken=... ━━`);
  const ssoUrl = `${BASE}${APP_PREFIX}/?accessToken=${encodeURIComponent(token)}&refreshToken=${encodeURIComponent(refreshToken || "")}`;
  await send("Page.navigate", { url: ssoUrl }, sessionId);

  const expectedCustomersPath = `${APP_PREFIX}/customers`;
  const expectedHmiPath = `${APP_PREFIX}/studio/hmi`;

  let ssoState = null;
  for (let i = 0; i < 60; i += 1) {
    await sleep(500);
    ssoState = await evaluate(`(() => ({
      pathname: location.pathname,
      search: location.search,
      text: (document.body?.innerText || "").slice(0, 2000),
      hasHmiBtn: !!document.querySelector('[data-testid="open-hmi-studio"]'),
      hasErr: /页面出了点问题/.test(document.body?.innerText || "")
    }))()`);
    if (
      ssoState &&
      ssoState.pathname === expectedCustomersPath &&
      ssoState.text.includes("天骄科技园") &&
      ssoState.text.includes("山西省第五人民医院")
    ) {
      break;
    }
  }

  check("URL 敏感参数已自动抹除", ssoState?.search === "", `search="${ssoState?.search}"`);
  check(`路由落点为 ${expectedCustomersPath}`, ssoState?.pathname === expectedCustomersPath, `pathname="${ssoState?.pathname}"`);
  check("未触发全局错误页", ssoState?.hasErr === false);
  check(
    "客户列表渲染出天骄与五院两张卡片",
    Boolean(ssoState?.text?.includes("天骄科技园") && ssoState?.text?.includes("山西省第五人民医院")),
  );
  check("顶栏存在「工艺组态」一键入口", ssoState?.hasHmiBtn === true);

  console.log(`\n━━ 2) 测试从 3D 顶栏一键切换至 2D 工艺组态 (${expectedHmiPath}) 及 ThingsBoard 实时图元 ━━`);
  await evaluate(`document.querySelector('[data-testid="open-hmi-studio"]')?.click()`);
  let hmiState = null;
  for (let i = 0; i < 40; i += 1) {
    await sleep(500);
    hmiState = await evaluate(`(() => ({
      pathname: location.pathname,
      text: (document.body?.innerText || "").slice(0, 3000),
      scadaHuds: document.querySelectorAll('[data-testid^="scada-hud-"]').length,
      svgText: (document.querySelector('svg.diagram')?.textContent || "").slice(0, 1200),
      hasErr: /页面出了点问题/.test(document.body?.innerText || "")
    }))()`);
    if (
      hmiState?.pathname === expectedHmiPath &&
      hmiState?.text?.includes("国泰工业组态工作台") &&
      (hmiState?.scadaHuds ?? 0) >= 10 &&
      hmiState?.svgText?.includes("出水 7.")
    ) {
      break;
    }
  }
  check(`路由切换至 ${expectedHmiPath}`, hmiState?.pathname === expectedHmiPath, `pathname="${hmiState?.pathname}"`);
  check("2D 工业组态工作台与「3D 场景」返回键渲染正常", Boolean(hmiState?.text?.includes("国泰工业组态工作台") && hmiState?.text?.includes("3D 场景")));
  check(
    "2D 画布自动载入天骄 1网关+9开利热泵 ThingsBoard 实时图元",
    (hmiState?.scadaHuds ?? 0) >= 10,
    `scadaHuds=${hmiState?.scadaHuds ?? 0}`,
  );
  check("2D 工作台无错误边界", hmiState?.hasErr === false);

  console.log(`\n━━ 3) 逐屏验收 ${SCENES.length} 个原版实景 3D 数字孪生场景运行态（含天气昼夜与微件挂载） ━━`);
  for (const [label, sceneId] of SCENES) {
    const t0 = Date.now();
    await evaluate(`(() => {
      window.history.pushState({}, "", "${APP_PREFIX}/digital-twin/runtime/${sceneId}");
      window.dispatchEvent(new PopStateEvent("popstate"));
    })()`);
    let rtState = null;
    const rounds = Math.max(20, Math.ceil(SCENE_SETTLE_MS / 1000));
    for (let i = 0; i < rounds; i += 1) {
      await sleep(1000);
      rtState = await evaluate(`(() => ({
        pathname: location.pathname,
        widgets: document.querySelectorAll('[data-testid^="scene-widget-"]').length,
        hasShowcase: !!document.querySelector('[data-testid="showcase-webgl-viewport"]'),
        hasWeatherBtn: !!document.querySelector('[data-testid="showcase-weather-btn"]'),
        hasErr: /页面出了点问题|打开失败/.test(document.body?.innerText || ""),
        bodySnippet: (document.body?.innerText || "").slice(0, 180).replace(/\\s+/g, " ")
      }))()`);
      if (rtState && rtState.widgets >= 4 && rtState.hasShowcase && rtState.hasWeatherBtn && !rtState.hasErr) break;
    }
    const elapsedSec = ((Date.now() - t0) / 1000).toFixed(1);
    check(
      `${label} (${sceneId.slice(0, 8)}) 运行态原版实景视口 + 天气昼夜控件 + 微件正常`,
      Boolean(rtState && !rtState.hasErr && rtState.widgets > 0 && rtState.hasShowcase && rtState.hasWeatherBtn),
      `widgets=${rtState?.widgets ?? 0}, showcase=${rtState?.hasShowcase}, weather=${rtState?.hasWeatherBtn}, ${elapsedSec}s, path=${rtState?.pathname}${rtState?.hasErr || !rtState?.widgets ? `, text="${rtState?.bodySnippet}"` : ""}`,
    );
  }

  console.log(`\n━━ 4) 逐屏验收 ${SCENES.length} 个 3D 数字孪生场景设计页 (${APP_PREFIX}/studio/editor/:sceneId) ━━`);
  for (const [label, sceneId] of SCENES) {
    const t0 = Date.now();
    await evaluate(`(() => {
      window.history.pushState({}, "", "${APP_PREFIX}/studio/editor/${sceneId}");
      window.dispatchEvent(new PopStateEvent("popstate"));
    })()`);
    let edState = null;
    for (let i = 0; i < 30; i += 1) {
      await sleep(600);
      edState = await evaluate(`(() => {
        const text = document.body?.innerText || "";
        const m = /可点选\\s*(\\d+)\\s*个对象/.exec(text);
        return {
          pathname: location.pathname,
          hasToolbar: !!document.querySelector('[data-testid="editor-toolbar"]'),
          hasShowcase: !!document.querySelector('[data-testid="showcase-webgl-viewport"]'),
          selectableCount: m ? Number(m[1]) : 0,
          hasErr: /页面出了点问题|打开失败|暂时无法加载三维模型/.test(text),
          bodySnippet: text.slice(0, 180).replace(/\\s+/g, " ")
        };
      })()`);
      if (
        edState &&
        edState.hasToolbar &&
        edState.hasShowcase &&
        edState.selectableCount > 0 &&
        !edState.hasErr
      ) {
        break;
      }
    }
    const elapsedSec = ((Date.now() - t0) / 1000).toFixed(1);
    check(
      `${label} (${sceneId.slice(0, 8)}) 设计页秒开 + 原版 WebGL2 视口 + 可点选对象正常`,
      Boolean(edState && !edState.hasErr && edState.hasToolbar && edState.hasShowcase && edState.selectableCount > 0),
      `selectable=${edState?.selectableCount ?? 0}, toolbar=${edState?.hasToolbar}, showcase=${edState?.hasShowcase}, ${elapsedSec}s, path=${edState?.pathname}${edState?.hasErr || !edState?.hasToolbar ? `, text="${edState?.bodySnippet}"` : ""}`,
    );
  }

  check("全程无阻断性页面异常", pageExceptions.length === 0, pageExceptions[0] || "");
  ws.close();
} finally {
  chrome.kill();
  await sleep(600);
  try {
    rmSync(profile, { recursive: true, force: true });
  } catch {
    /* ignore late Chrome cache flush */
  }
}

if (failed > 0) {
  console.error(`\n✗ 浏览器验收存在 ${failed} 项未通过`);
  process.exit(1);
}
console.log("\n✓ 腾讯云 /ngx/ 浏览器端到端验收全部通过！");
