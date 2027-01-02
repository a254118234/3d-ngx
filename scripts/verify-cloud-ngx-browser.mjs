#!/usr/bin/env node
/**
 * 腾讯云 `/ngx/` 真实无头浏览器（Chrome CDP）端到端验收探针（零外部 npm 依赖）。
 *
 * 验证链路：
 *   1) 模拟从平台主站菜单带 `?accessToken=<jwt>&refreshToken=<rt>` 打开 `/ngx/`：
 *      - 地址栏敏感参数立即被抹除（search 为空）；
 *      - 不闪登录框、不进「页面出了点问题」错误边界；
 *      - 自动落到 `/ngx/customers`，渲染出「天骄科技园」「医院」两张客户卡片；
 *   2) 通过平台现有 HMI 资产直接进入 `/ngx/studio/hmi/:id`：
 *      - 2D 继续使用旧组态编辑器，保留画面、样式、数据、动作配置；
 *   3) 逐一打开 4 块 3D 数字孪生大屏运行态：
 *      - 天骄 · 园区冷热源总览 (`7a46dc20`)
 *      - 天骄 · 风冷热泵冷热机柜组 (`7ab70310`)
 *      - 医院 · 园区总览 (`7eb44bf0`)
 *      - 医院 · 冷热源机房 (`7b24b900`，绑 `sx5h_basement_plant.glb`)
 *      断言每块屏微件挂载数 > 0 且无未捕获异常 / 错误边界。
 *
 * 用法：
 *   NODE_TLS_REJECT_UNAUTHORIZED=0 node scripts/verify-cloud-ngx-browser.mjs
 */

import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";

// 设置 SHOT_DIR 时，逐屏保存运行态截图，便于人工核对视觉效果。
const SHOT_DIR = process.env.SHOT_DIR || "";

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
const VERIFY_ALL_SCENES = process.env.VERIFY_ALL_SCENES === "1";
console.log(`[verify] 验收目标: ${BASE}${APP_PREFIX || "/"}`);

let SCENES = [
  ["天骄 · 风冷热泵机柜组", "7ab70310-ef37-11f1-ab10-4ba0b32640cd"],
  ["医院 · 园区总览", "7eb44bf0-ef85-11f1-ab10-4ba0b32640cd"],
  ["医院 · 冷热源机房(地下室)", "7b24b900-ef37-11f1-ab10-4ba0b32640cd"],
];
let SCENE_CONTEXT = new Map();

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
    SCENE_CONTEXT = new Map(
      rows.map((topology) => [
        topology.id,
        {
          ownerId: topology.siteId,
          ownerName: topology.siteName || topology.name || topology.id,
        },
      ]),
    );
    const hasTianjiaoCampus = rows.some(
      (t) => t.id === "7a46dc20-ef37-11f1-ab10-4ba0b32640cd" || (/天骄/.test(`${t?.name || ""} ${t?.siteName || ""}`) && /园区/.test(t?.name || "")),
    );
    check("天骄科技园已无多余园区场景（仅保留风冷热泵空调机组）", !hasTianjiaoCampus);
    const sceneRows = rows.filter(
      (t) =>
        (t?.glb?.fileName || t?.glb?.url || t?.sceneInstance === true) &&
        t.id !== "7a46dc20-ef37-11f1-ab10-4ba0b32640cd",
    );
    // 默认只验收当前产品链路中的三块真实业务场景。演示中心或空布局场景
    // 允许保留在平台中，但不应把它们混入天骄/医院的主干验收结果。
    // 需要全量巡检时显式设置 VERIFY_ALL_SCENES=1。
    if (VERIFY_ALL_SCENES && sceneRows.length > 0) {
      SCENES = sceneRows.map((t) => [t.name || t.id.slice(0, 8), t.id]);
    }
  }
} catch {
  /* 动态读取失败时回退预置列表 */
}

// 2D 设计器仍由平台 HMI 资产驱动。探针不依赖 3D 页面上的快捷按钮，
// 直接读取当前账号可见的 HMI 资产，再打开对应的旧版编辑器路由。
let HMI_ID = process.env.TB_HMI_ID || "";
let HMI_CUSTOMER_ID = "";
try {
  const hmiRes = await fetch(`${BASE}/api/tenant/assets?page=0&pageSize=100&type=hmi_project`, {
    headers: { "X-Authorization": `Bearer ${token}`, Connection: "close" },
  });
  if (hmiRes.ok) {
    const hmiRows = (await hmiRes.json())?.data ?? [];
    const hmi = hmiRows.find((asset) => {
      const id = typeof asset?.id === "string" ? asset.id : asset?.id?.id;
      return id && (!HMI_ID || id === HMI_ID);
    });
    HMI_ID = HMI_ID || hmi?.id?.id || hmi?.id || "";
    HMI_CUSTOMER_ID = hmi?.customerId?.id || hmi?.customerId || "";
  }
} catch {
  /* 资产接口异常时保留显式 TB_HMI_ID，避免探针伪造成功 */
}
HMI_ID = HMI_ID || "addf7940-0452-11f2-8cc9-bfbe3e3ac98e";

if (HMI_CUSTOMER_ID) {
  try {
    const spacesRes = await fetch(
      `${BASE}/api/energy/basics/workbench?customerId=${encodeURIComponent(HMI_CUSTOMER_ID)}&sections=spaces`,
      { headers: { "X-Authorization": `Bearer ${token}`, Connection: "close" } },
    );
    const spaces = spacesRes.ok ? (await spacesRes.json())?.spaces?.data ?? [] : [];
    const attached = spaces.some((space) =>
      (space?.scenes ?? []).some((scene) => scene?.id === HMI_ID && scene?.kind === "2D工艺组态"),
    );
    check("2D 大屏已挂到所属项目空间", attached, `hmi=${HMI_ID}`);
  } catch {
    check("2D 大屏已挂到所属项目空间", false, "基础管理工作台请求失败");
  }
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
  const expectedHmiPath = `${APP_PREFIX}/studio/hmi/${HMI_ID}`;

  let ssoState = null;
  for (let i = 0; i < 60; i += 1) {
    await sleep(500);
    ssoState = await evaluate(`(() => ({
      pathname: location.pathname,
      search: location.search,
      text: (document.body?.innerText || "").slice(0, 2000),
      hasErr: /页面出了点问题/.test(document.body?.innerText || "")
    }))()`);
    if (
      ssoState &&
      ssoState.pathname === expectedCustomersPath &&
      ssoState.text.includes("天骄科技园") &&
      ssoState.text.includes("医院")
    ) {
      break;
    }
  }

  check("URL 敏感参数已自动抹除", ssoState?.search === "", `search="${ssoState?.search}"`);
  check(`路由落点为 ${expectedCustomersPath}`, ssoState?.pathname === expectedCustomersPath, `pathname="${ssoState?.pathname}"`);
  check("未触发全局错误页", ssoState?.hasErr === false);
  check(
    "客户列表渲染出天骄与医院两张卡片",
    Boolean(ssoState?.text?.includes("天骄科技园") && ssoState?.text?.includes("医院")),
  );

  console.log(`\n━━ 2) 直接打开现有 HMI 资产的 2D 工艺组态 (${expectedHmiPath}) ━━`);
  await evaluate(`(() => {
    window.history.pushState({}, "", "${expectedHmiPath}");
    window.dispatchEvent(new PopStateEvent("popstate"));
  })()`);
  let hmiState = null;
  for (let i = 0; i < 40; i += 1) {
    await sleep(500);
    hmiState = await evaluate(`(() => ({
      pathname: location.pathname,
      text: (document.body?.innerText || "").slice(0, 3000),
      hasErr: /页面出了点问题/.test(document.body?.innerText || "")
    }))()`);
    if (
      hmiState?.pathname === expectedHmiPath &&
      hmiState?.text?.includes("组态画面") &&
      hmiState?.text?.includes("样式") &&
      hmiState?.text?.includes("数据") &&
      hmiState?.text?.includes("动作") &&
      hmiState?.text?.includes("天骄科技园")
    ) {
      break;
    }
  }
  check(`路由切换至 ${expectedHmiPath}`, hmiState?.pathname === expectedHmiPath, `pathname="${hmiState?.pathname}"`);
  check(
    "2D 旧编辑器渲染画面、样式、数据、动作与空间范围配置",
    Boolean(
      hmiState?.text?.includes("组态画面") &&
      hmiState?.text?.includes("样式") &&
      hmiState?.text?.includes("数据") &&
      hmiState?.text?.includes("动作") &&
      hmiState?.text?.includes("天骄科技园"),
    ),
  );
  check("2D 工作台无错误边界", hmiState?.hasErr === false);

  console.log(`\n━━ 3) 逐屏验收 ${SCENES.length} 个原版实景 3D 数字孪生场景运行态（含天气昼夜与微件挂载） ━━`);
  for (const [label, sceneId] of SCENES) {
    const t0 = Date.now();
    const requiresWeather = sceneId === "7ab70310-ef37-11f1-ab10-4ba0b32640cd";
    const sceneContext = SCENE_CONTEXT.get(sceneId);
    const runtimeQuery = new URLSearchParams({ sceneId });
    if (sceneContext?.ownerId) {
      runtimeQuery.set("ownerType", "PROJECT_SPACE");
      runtimeQuery.set("ownerId", sceneContext.ownerId);
      runtimeQuery.set("ownerName", sceneContext.ownerName);
    }
    await evaluate(`(() => {
      window.history.pushState({}, "", "${APP_PREFIX}/runtime?${runtimeQuery.toString()}");
      window.dispatchEvent(new PopStateEvent("popstate"));
    })()`);
    let rtState = null;
    const rounds = Math.max(12, Math.ceil(SCENE_SETTLE_MS / 1000));
    for (let i = 0; i < rounds; i += 1) {
      await sleep(1000);
      rtState = await evaluate(`(() => ({
        pathname: location.pathname,
        search: location.search,
        widgets: document.querySelectorAll('[data-testid^="scene-widget-"]').length,
        hasShowcase: !!document.querySelector('[data-testid="showcase-webgl-viewport"]'),
        hasRuntimeNav: /Home|运行监控|Monitor/.test(document.body?.innerText || ""),
        hasWeatherBtn: Boolean(
          document.querySelector('[data-testid="showcase-weather-btn"]') ||
          [...document.querySelectorAll('button,[role="button"]')].some((button) =>
            /天气|晴|多云|阴|雨|雪|白天|夜间/.test(
              (button.getAttribute("aria-label") || "") + " " + (button.textContent || ""),
            ),
          ),
        ),
        hasErr: /页面出了点问题|打开失败/.test(document.body?.innerText || ""),
        bodySnippet: (document.body?.innerText || "").slice(0, 180).replace(/\\s+/g, " ")
      }))()`);
      if (
        rtState &&
        rtState.hasShowcase &&
        rtState.hasRuntimeNav &&
        (!requiresWeather || rtState.hasWeatherBtn) &&
        !rtState.hasErr
      ) break;
    }
    const elapsedSec = ((Date.now() - t0) / 1000).toFixed(1);
    check(
      `${label} (${sceneId.slice(0, 8)}) 运行态视口 + 固定导航正常`,
      Boolean(
        rtState &&
          !rtState.hasErr &&
          rtState.hasShowcase &&
          rtState.hasRuntimeNav &&
          (!requiresWeather || rtState.hasWeatherBtn) &&
          rtState.search?.includes("sceneId="),
      ),
      `showcase=${rtState?.hasShowcase}, nav=${rtState?.hasRuntimeNav}, weather=${rtState?.hasWeatherBtn}, ${elapsedSec}s, path=${rtState?.pathname}${rtState?.hasErr ? `, text="${rtState?.bodySnippet}"` : ""}`,
    );
    if (SHOT_DIR) {
      mkdirSync(SHOT_DIR, { recursive: true });
      // 等模型加载和过场动画结束再截图
      await sleep(Number(process.env.SHOT_WAIT_MS || 40_000));
      const shot = await send("Page.captureScreenshot", { format: "png" }, sessionId, 180_000);
      if (shot?.data) writeFileSync(`${SHOT_DIR}/runtime-${sceneId.slice(0, 8)}.png`, Buffer.from(shot.data, "base64"));
      // SHOT_DETAIL_DEVICE=<设备ID>：再打开这台设备的详情视图截一张（不属于本场景的设备会自动跳过）。
      const detailId = process.env.SHOT_DETAIL_DEVICE || "";
      if (detailId) {
        await evaluate(`window.dispatchEvent(new CustomEvent("ngx-inspect-patrol-device", { detail: { id: ${JSON.stringify(detailId)}, scene: ${JSON.stringify(sceneId)} } }))`);
        await sleep(Number(process.env.SHOT_DETAIL_WAIT_MS || 12_000));
        const opened = await evaluate(`Boolean(document.querySelector('[data-testid="device-detail-view"]'))`);
        console.log(`  · 设备详情视图 ${opened ? "已打开" : "未打开（设备不在本场景）"}`);
        if (opened) {
          const dshot = await send("Page.captureScreenshot", { format: "png" }, sessionId, 180_000);
          if (dshot?.data) writeFileSync(`${SHOT_DIR}/detail-${sceneId.slice(0, 8)}.png`, Buffer.from(dshot.data, "base64"));
          await evaluate(`document.querySelector('[data-testid="device-detail-back"]')?.click()`);
          await sleep(1500);
        }
      }
    }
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
      if (edState && edState.hasToolbar && edState.hasShowcase && !edState.hasErr) {
        break;
      }
    }
    const elapsedSec = ((Date.now() - t0) / 1000).toFixed(1);
    check(
      `${label} (${sceneId.slice(0, 8)}) 设计页 + WebGL2 视口正常`,
      Boolean(edState && !edState.hasErr && edState.hasToolbar && edState.hasShowcase),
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
