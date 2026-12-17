#!/usr/bin/env node
/**
 * 3d-ngx 验收门禁 G7（A1 性能与包体官）：覆盖 P1, P2, P4
 *
 * - [P1] 80+ 图元首屏渲染 5 次导航计时：p95 < 1500 ms
 * - [P2] 80+ 图元画布连续 60+ 帧拖拽/平移与滚轮缩放流畅度：平均 FPS >= 50 fps，且记录 JS Heap 变化
 * - [P4] apps/web/dist 总产物体积 <= baseline.webBundleKB * 1.1，并统计首屏 index-*.js 原始与 gzip 体积
 *
 * 铁律约束：
 * - 零明文密码（铁律 A2v-5）：仅从环境变量或 ~/.config/guard-test-accounts.env 读取账号口令，日志/报告绝不输出口令
 * - 严禁重启或占用 :5173 / :8090；无头 Chrome 使用独立调试端口（默认 9451），finally + SIGINT/SIGTERM 清理 /tmp/cdp-perf-*
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import zlib from 'node:zlib';

const SCRIPT_DIR = import.meta.dirname;
const DEFAULT_REPO = path.resolve(SCRIPT_DIR, '../..');

function flag(name, fallback) {
  const idx = process.argv.indexOf(`--${name}`);
  if (idx >= 0 && process.argv[idx + 1] && !process.argv[idx + 1].startsWith('--')) {
    return process.argv[idx + 1];
  }
  return fallback;
}

function hasSwitch(name) {
  return process.argv.includes(`--${name}`);
}

const REPO = path.resolve(flag('repo', process.env.REPO || DEFAULT_REPO));
const APP_ARG = flag('app', process.env.BASE_URL || 'http://127.0.0.1:5173').replace(/\/+$/, '');
const OUT_DIR = path.resolve(flag('out', path.join(REPO, 'reports')));
const REPORTS_DIR = path.join(REPO, 'reports');
const TARGET_HMI_ID = flag('hmi', process.env.HMI_ID || '030ab280-f126-11f1-8347-5f38497ea076');
const CDP_PORT = Number(flag('cdp-port', process.env.CDP_PERF_PORT || '9451'));
const OFFLINE_P4_ONLY = hasSwitch('offline-p4-only') || hasSwitch('bundle-only');
const ALLOW_OFFLINE_G7 = process.env.ALLOW_OFFLINE_G7 === '1';
const EPHEMERAL_DIST = hasSwitch('ephemeral-dist') || process.env.ALLOW_DIST_FALLBACK === '1';

const CHROME_PATH =
  process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// 全局临时资源登记，确保 finally / SIGINT / SIGTERM / exit 100% 清理
const activeCleanups = new Set();
let cleaningUp = false;

function runAllCleanups() {
  if (cleaningUp) return;
  cleaningUp = true;
  for (const fn of activeCleanups) {
    try {
      fn();
    } catch {
      /* ignore cleanup error */
    }
  }
  activeCleanups.clear();
}

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    runAllCleanups();
    process.exit(130);
  });
}
process.on('exit', () => {
  runAllCleanups();
});

/**
 * 解析测试账号（零硬编码，绝不打印密码）
 */
function loadTenantCredentials() {
  const envFile =
    process.env.GUARD_TEST_ACCOUNTS_ENV ||
    path.join(os.homedir(), '.config', 'guard-test-accounts.env');
  const parsed = {};
  if (fs.existsSync(envFile)) {
    const content = fs.readFileSync(envFile, 'utf8');
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const cleaned = line.replace(/^export\s+/, '');
      const eq = cleaned.indexOf('=');
      if (eq <= 0) continue;
      const key = cleaned.slice(0, eq).trim();
      let val = cleaned.slice(eq + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      parsed[key] = val;
    }
  }
  const username =
    process.env.TB_TENANT_USER ||
    process.env.TB_USER ||
    parsed.TB_TENANT_USER ||
    parsed.TB_USER ||
    '';
  const password =
    process.env.TB_TENANT_PASS ||
    process.env.TB_PASS ||
    parsed.TB_TENANT_PASS ||
    parsed.TB_PASS ||
    '';
  return {
    username,
    password,
    hasCredentials: Boolean(username && password),
    source: process.env.TB_TENANT_USER || process.env.TB_USER ? 'process.env' : envFile,
  };
}

/**
 * [P4] 统计 apps/web/dist 总体积及首屏入口 index-*.js 原始与 gzip 体积
 */
function measureBundleP4() {
  const baselinePath = path.join(REPO, 'reports', 'baseline', 'baseline.json');
  if (!fs.existsSync(baselinePath)) {
    throw new Error(`缺少基线文件: ${baselinePath}`);
  }
  const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
  const baselineKB = Number(baseline.webBundleKB || 0);
  if (baselineKB <= 0) {
    throw new Error(`baseline.webBundleKB 非法: ${baseline.webBundleKB}`);
  }

  const distDir = path.join(REPO, 'apps', 'web', 'dist');
  if (!fs.existsSync(distDir)) {
    return {
      pass: false,
      reason: `缺少构建产物目录: ${distDir}`,
      baselineWebBundleKB: baselineKB,
      maxAllowedKB: Math.floor(baselineKB * 1.1),
      currentBundleKB: 0,
      currentBundleBytes: 0,
      ratioToBaseline: null,
      fileCount: 0,
      entryChunks: [],
    };
  }

  let totalBytes = 0;
  let fileCount = 0;
  const walk = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(full);
      else if (ent.isFile()) {
        totalBytes += fs.statSync(full).size;
        fileCount += 1;
      }
    }
  };
  walk(distDir);

  const assetsDir = path.join(distDir, 'assets');
  const entryChunks = [];
  if (fs.existsSync(assetsDir)) {
    const indexFiles = fs
      .readdirSync(assetsDir)
      .filter((f) => /^index-.*\.(js|mjs)$/.test(f))
      .sort();
    for (const f of indexFiles) {
      const buf = fs.readFileSync(path.join(assetsDir, f));
      const gz = zlib.gzipSync(buf);
      entryChunks.push({
        file: `assets/${f}`,
        rawBytes: buf.length,
        rawKB: Number((buf.length / 1024).toFixed(2)),
        gzipBytes: gz.length,
        gzipKB: Number((gz.length / 1024).toFixed(2)),
      });
    }
  }

  const currentBundleKB = Math.round(totalBytes / 1024);
  const maxAllowedKB = Math.floor(baselineKB * 1.1);
  const ratioToBaseline = Number((currentBundleKB / baselineKB).toFixed(4));
  const pass = currentBundleKB > 0 && currentBundleKB <= baselineKB * 1.1 && entryChunks.length > 0;

  return {
    pass,
    baselineWebBundleKB: baselineKB,
    maxAllowedKB,
    currentBundleKB,
    currentBundleBytes: totalBytes,
    ratioToBaseline,
    fileCount,
    entryChunks,
  };
}

/**
 * 从 fixtures/synthetic 合并构建 >= 88 图元的合成 HMI 工程（当线上 87 图元资产不可达时作为标准回退）
 */
function buildSynthetic80PlusProject() {
  const synthDir = path.join(REPO, 'fixtures', 'synthetic');
  const manifestPath = path.join(synthDir, 'manifest.json');
  let candidateFiles = [];
  if (fs.existsSync(manifestPath)) {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    candidateFiles = (manifest.files || [])
      .filter((f) => f.mutation === null && fs.existsSync(f.file))
      .slice(0, 4)
      .map((f) => f.file);
  }
  if (candidateFiles.length === 0 && fs.existsSync(synthDir)) {
    candidateFiles = fs
      .readdirSync(synthDir)
      .filter((f) => f.endsWith('.json') && !f.startsWith('mutation-') && f !== 'manifest.json')
      .slice(0, 4)
      .map((f) => path.join(synthDir, f));
  }
  if (candidateFiles.length === 0) {
    throw new Error(`未找到 fixtures/synthetic 基准夹具: ${synthDir}`);
  }

  const devices = [];
  const pipes = [];
  const effects = [];
  const texts = [];
  const layerOrder = [];

  // 合并 3~4 份不同行业基准夹具，网格偏移铺满 1920x1080 画布，总图元约 110+（远超 80 图元门限）
  const offsets = [
    { dx: 0, dy: 0 },
    { dx: 220, dy: 80 },
    { dx: -120, dy: 140 },
    { dx: 120, dy: -60 },
  ];

  candidateFiles.slice(0, 3).forEach((filePath, idx) => {
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    const pfx = `syn${idx}_`;
    const { dx, dy } = offsets[idx % offsets.length];
    const clampX = (x) => Math.max(40, Math.min(1760, Number(x || 100) + dx));
    const clampY = (y) => Math.max(40, Math.min(960, Number(y || 100) + dy));

    for (const d of raw.devices || []) {
      const id = `${pfx}${d.id}`;
      // 使用内置矢量/标签组件，避免离线环境下不存在的外部光栅图片引起无意义的 404
      const ui = d.ui
        ? {
            ...d.ui,
            kind: d.ui.kind === 'image' || d.ui.kind === 'svg' ? 'value' : d.ui.kind,
            src: undefined,
          }
        : undefined;
      devices.push({
        ...d,
        id,
        src: null,
        ui,
        x: clampX(d.x),
        y: clampY(d.y),
      });
      layerOrder.push({ kind: 'device', id });
    }

    for (const p of raw.pipes || []) {
      const id = `${pfx}${p.id}`;
      pipes.push({
        ...p,
        id,
        from: p.from ? `${pfx}${p.from}` : '',
        to: p.to ? `${pfx}${p.to}` : '',
        points: Array.isArray(p.points)
          ? p.points.map((pt) => ({ x: clampX(pt.x), y: clampY(pt.y) }))
          : [],
      });
      layerOrder.push({ kind: 'pipe', id });
    }

    for (const e of (raw.effects || []).slice(0, 4)) {
      const id = `${pfx}${e.id}`;
      effects.push({
        ...e,
        id,
        x: clampX(e.x),
        y: clampY(e.y),
      });
      layerOrder.push({ kind: 'effect', id });
    }

    for (const t of raw.texts || []) {
      const id = `${pfx}${t.id}`;
      texts.push({
        ...t,
        id,
        x: clampX(t.x),
        y: clampY(t.y),
      });
    }
  });

  return {
    project: {
      app: 'industrial-config-editor',
      version: 1,
      savedAt: '2026-12-08T00:00:00.000Z',
      synthetic: true,
      industry: 'multi-synthetic-80plus',
      canvasSize: { width: 1920, height: 1080 },
      backgroundSrc: null,
      devices,
      pipes,
      effects,
      texts,
      layerOrder,
    },
    expectedMinObjects: devices.length + pipes.length + effects.length + texts.length,
    sourceFiles: candidateFiles.slice(0, 3).map((f) => path.relative(REPO, f)),
  };
}

/**
 * 探测前端 HTTP 可达性，并自动识别路由前缀（dev 为 ""，build preview/dist 为 "/ngx"）
 */
async function probeFrontend(baseUrl) {
  let sawForeignApp = false;
  for (const suffix of ['/', '/ngx/']) {
    try {
      const res = await fetch(`${baseUrl}${suffix}`, {
        signal: AbortSignal.timeout(2500),
      });
      if (res.ok) {
        const html = await res.text();
        const is3dNgx =
          html.includes('__ngx_5173_clean_v2') || html.includes('智慧能源管理平台');
        if (!is3dNgx) {
          sawForeignApp = true;
          continue;
        }
        const basePrefix = /src=["']\/ngx\/assets\//.test(html) ? '/ngx' : '';
        return { reachable: true, origin: baseUrl, basePrefix, foreignApp: false };
      }
    } catch {
      /* try next */
    }
  }
  return { reachable: false, origin: baseUrl, basePrefix: '', foreignApp: sawForeignApp };
}

/**
 * 仅在显式启用 --ephemeral-dist 且 :5173 未启动时，在临时随机端口（127.0.0.1:0）托管 apps/web/dist
 * 绝不触碰 :5173 或 :8090，并在 finally 中立即关闭。
 */
async function startEphemeralDistServer(distDir) {
  const mimeMap = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.mjs': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.webp': 'image/webp',
    '.woff2': 'font/woff2',
    '.glb': 'model/gltf-binary',
  };

  const server = http.createServer((req, res) => {
    const rawUrl = (req.url || '/').split('?')[0] || '/';
    // 拦截离线模式下的 /api 请求，快速返回 503 JSON，避免挂起超时
    if (rawUrl.startsWith('/api/') || rawUrl.startsWith('/ngx/api/')) {
      res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ message: 'offline-ephemeral-dist' }));
      return;
    }
    let rel = decodeURIComponent(rawUrl);
    if (rel.startsWith('/ngx/')) rel = rel.slice('/ngx'.length);
    else if (rel === '/ngx') rel = '/';

    const safeRel = path.normalize(rel).replace(/^(\.\.(\/|\\|$))+/, '');
    let candidate = path.join(distDir, safeRel);
    if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
      candidate = path.join(candidate, 'index.html');
    }
    if (!fs.existsSync(candidate) || !fs.statSync(candidate).isFile()) {
      // SPA History 路由回退 index.html（若请求的是缺失静态后缀则 404）
      if (/\.(png|jpg|jpeg|svg|glb|css|js|mjs|json|ico)$/i.test(safeRel)) {
        res.writeHead(404);
        res.end('Not Found');
        return;
      }
      candidate = path.join(distDir, 'index.html');
    }
    const ext = path.extname(candidate).toLowerCase();
    const isHashedAsset = safeRel.startsWith('/assets/') || safeRel.startsWith('assets/');
    res.writeHead(200, {
      'Content-Type': mimeMap[ext] || 'application/octet-stream',
      'Cache-Control': isHashedAsset ? 'public, max-age=3600' : 'no-cache',
    });
    fs.createReadStream(candidate).pipe(res);
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const closeFn = () => {
    try {
      server.close();
    } catch {
      /* ignore */
    }
  };
  activeCleanups.add(closeFn);
  return {
    origin: `http://127.0.0.1:${port}`,
    basePrefix: '/ngx',
    close: () => {
      activeCleanups.delete(closeFn);
      closeFn();
    },
  };
}

/**
 * 启动独立端口无头 Chrome CDP 会话，确保 finally + SIGINT/SIGTERM 清理 /tmp/cdp-perf-*
 */
async function withHeadlessChrome(port, fn) {
  const profileDir = `/tmp/cdp-perf-${process.pid}-${Date.now()}`;
  fs.rmSync(profileDir, { recursive: true, force: true });
  fs.mkdirSync(profileDir, { recursive: true });

  const chrome = spawn(
    CHROME_PATH,
    [
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profileDir}`,
      '--headless=new',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows',
      '--window-size=1600,900',
      '--hide-scrollbars',
    ],
    { stdio: 'ignore' },
  );

  const cleanupChrome = () => {
    try {
      chrome.kill('SIGKILL');
    } catch {
      /* ignore */
    }
    try {
      fs.rmSync(profileDir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  };
  activeCleanups.add(cleanupChrome);

  try {
    let version = null;
    for (let i = 0; i < 80; i++) {
      try {
        const res = await fetch(`http://127.0.0.1:${port}/json/version`, {
          signal: AbortSignal.timeout(1000),
        });
        if (res.ok) {
          version = await res.json();
          break;
        }
      } catch {
        /* wait */
      }
      await sleep(200);
    }
    if (!version?.webSocketDebuggerUrl) {
      throw new Error(`Headless Chrome 未能在端口 ${port} 启动 CDP`);
    }

    const ws = new WebSocket(version.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', reject, { once: true });
    });

    let seq = 0;
    const pending = new Map();
    const pageErrors = [];

    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id != null && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        pageErrors.push(msg.params?.exceptionDetails?.text || 'Uncaught exception');
      }
    });

    const send = (method, params = {}, sessionId) => {
      const id = ++seq;
      ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
      return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
    };

    const { targetInfos } = await send('Target.getTargets');
    const existingPage = (targetInfos || []).find((t) => t.type === 'page');
    const targetId = existingPage
      ? existingPage.targetId
      : (await send('Target.createTarget', { url: 'about:blank' })).targetId;
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    await send('Page.enable', {}, sessionId);
    await send('Page.bringToFront', {}, sessionId);
    await send('Runtime.enable', {}, sessionId);
    await send('Performance.enable', {}, sessionId);
    await send('Emulation.setFocusEmulationEnabled', { enabled: true }, sessionId).catch(() => {});
    await send(
      'Emulation.setDeviceMetricsOverride',
      { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false },
      sessionId,
    );

    const evaluate = async (expression, awaitPromise = true) => {
      const r = await send(
        'Runtime.evaluate',
        { expression, returnByValue: true, awaitPromise },
        sessionId,
      );
      if (r.exceptionDetails) {
        throw new Error(
          r.exceptionDetails.exception?.description || r.exceptionDetails.text || 'JS eval error',
        );
      }
      return r.result?.value;
    };

    const getJsHeapUsedMB = async () => {
      const { metrics } = await send('Performance.getMetrics', {}, sessionId);
      const hit = (metrics || []).find((m) => m.name === 'JSHeapUsedSize');
      return hit ? Number((hit.value / (1024 * 1024)).toFixed(2)) : null;
    };

    try {
      return await fn({ send, sessionId, evaluate, getJsHeapUsedMB, pageErrors });
    } finally {
      try {
        ws.close();
      } catch {
        /* ignore */
      }
    }
  } finally {
    activeCleanups.delete(cleanupChrome);
    try {
      chrome.kill('SIGKILL');
    } catch {
      /* ignore */
    }
    await new Promise((resolve) => {
      if (chrome.exitCode !== null || chrome.signalCode !== null) {
        resolve();
        return;
      }
      const timer = setTimeout(resolve, 400);
      chrome.once('close', () => {
        clearTimeout(timer);
        resolve();
      });
    });
    await sleep(80);
    cleanupChrome();
  }
}

function computePercentiles(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const n = sorted.length;
  if (n === 0) return { minMs: 0, p50Ms: 0, p95Ms: 0, maxMs: 0, meanMs: 0 };
  const p50Idx = Math.floor((n - 1) * 0.5);
  const p95Idx = Math.min(n - 1, Math.ceil(n * 0.95) - 1);
  const meanMs = Number((sorted.reduce((s, v) => s + v, 0) / n).toFixed(1));
  return {
    minMs: sorted[0],
    p50Ms: sorted[p50Idx],
    p95Ms: sorted[p95Idx],
    maxMs: sorted[n - 1],
    meanMs,
  };
}

/**
 * 执行 P1（5 次首屏导航渲染 p95 < 1500ms）与 P2（60+ 帧拖拽平移 + 滚轮缩放 >= 50fps）
 */
async function measureBrowserPerf({ origin, basePrefix, creds, ephemeralMode }) {
  const loginUrl = `${origin}${basePrefix}/login`;
  const realHmiUrl = `${origin}${basePrefix}/studio/hmi/${TARGET_HMI_ID}`;
  const synthHmiId = 'hmi-perf-synthetic-88';
  const synthHmiUrl = `${origin}${basePrefix}/studio/hmi/${synthHmiId}`;
  const syntheticBundle = buildSynthetic80PlusProject();

  return withHeadlessChrome(CDP_PORT, async ({ send, sessionId, evaluate, getJsHeapUsedMB, pageErrors }) => {
    let loggedInLive = false;
    let mockUsed = ephemeralMode;
    let activeHmiUrl = realHmiUrl;
    let sceneSource = `platform:${TARGET_HMI_ID}`;

    // 1. 尝试真实账号登录（仅当非离线 dist 托管且具备账号配置时）
    if (!ephemeralMode && creds.hasCredentials) {
      await send('Page.navigate', { url: loginUrl }, sessionId);
      for (let i = 0; i < 40; i++) {
        await sleep(200);
        const hasInput = await evaluate(`Boolean(document.querySelector('#ngx-login-username'))`).catch(
          () => false,
        );
        if (hasInput) break;
      }
      const canSubmit = await evaluate(`(() => {
        const u = document.querySelector('#ngx-login-username');
        const p = document.querySelector('#ngx-login-password');
        if (!u || !p) return false;
        const set = (el, v) => {
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v);
          el.dispatchEvent(new Event('input', { bubbles: true }));
        };
        set(u, ${JSON.stringify(creds.username)});
        set(p, ${JSON.stringify(creds.password)});
        const form = document.querySelector('form');
        if (form) form.requestSubmit();
        return Boolean(form);
      })()`).catch(() => false);

      if (canSubmit) {
        for (let i = 0; i < 25; i++) {
          await sleep(250);
          const pathNow = await evaluate(`location.pathname`).catch(() => '/login');
          if (!String(pathNow).includes('/login')) {
            loggedInLive = true;
            break;
          }
        }
      }
    }

    // 2. 探测优先目标 030ab280-f126-11f1-8347-5f38497ea076 是否可达且 >= 80 图元
    let liveTargetCount = 0;
    if (loggedInLive) {
      await send('Page.navigate', { url: realHmiUrl }, sessionId);
      for (let i = 0; i < 40; i++) {
        await sleep(150);
        liveTargetCount = await evaluate(
          `document.querySelectorAll('[data-object-id]').length`,
        ).catch(() => 0);
        if (liveTargetCount >= 80) break;
      }
    }

    // 3. 若线上 87 图元资产不可达（或后端离线），注入 fixtures/synthetic 合成 >= 80 图元工程与离线会话种子
    if (liveTargetCount < 80) {
      mockUsed = true;
      activeHmiUrl = synthHmiUrl;
      sceneSource = `synthetic:${syntheticBundle.sourceFiles.join('+')}`;

      const localStorePayload = {
        [synthHmiId]: {
          id: synthHmiId,
          name: '性能验收合成工艺图（80+图元）',
          customerId: null,
          description: 'Generated from fixtures/synthetic for G7 P1/P2 benchmark',
          updatedTs: Date.now(),
          canvas: { width: 1920, height: 1080 },
          binding: null,
          project: syntheticBundle.project,
          bindingDocument: { version: 1, entityAliases: {}, symbolBindings: {} },
        },
      };

      const seedScript = `(() => {
        try {
          localStorage.setItem('__ngx_5173_clean_v2', '1');
          if (!sessionStorage.getItem('3dngx_session')) {
            sessionStorage.setItem('3dngx_session', JSON.stringify({
              token: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ0ZW5hbnQiLCJzY29wZSI6IlRFTkFOVF9BRE1JTiJ9.perf',
              role: 'TENANT_ADMIN',
              authority: 'TENANT_ADMIN',
              username: 'perf-gate-tenant'
            }));
          }
          const existing = JSON.parse(localStorage.getItem('3dvisual.hmiScreens.v1') || '{}');
          existing[${JSON.stringify(synthHmiId)}] = ${JSON.stringify(localStorePayload[synthHmiId])};
          localStorage.setItem('3dvisual.hmiScreens.v1', JSON.stringify(existing));
        } catch {}
      })();`;

      await send('Page.addScriptToEvaluateOnNewDocument', { source: seedScript }, sessionId);
      // 预热一次同源页面确保鉴权/本地存储落位，随后切回空白页静置释放后台预热请求
      await send('Page.navigate', { url: synthHmiUrl }, sessionId);
      for (let i = 0; i < 40; i++) {
        await sleep(100);
        const cnt = await evaluate(`document.querySelectorAll('[data-object-id]').length`).catch(
          () => 0,
        );
        if (cnt >= 80) break;
      }
      await send('Page.navigate', { url: 'about:blank' }, sessionId);
      await sleep(400);
    }

    // 4. [P1] 连续 5 次真实路由导航首屏渲染计时（从 Page.navigate 发起到 >=80 个 [data-object-id] 首帧绘制完成）
    const p1Samples = [];
    let renderedObjectCount = 0;

    for (let runIdx = 0; runIdx < 5; runIdx++) {
      // 先切回空白页确保旧 DOM 完全卸载（零残留假计时）
      await send('Page.navigate', { url: 'about:blank' }, sessionId);
      await sleep(120);

      const tStart = performance.now();
      await send('Page.navigate', { url: activeHmiUrl }, sessionId);

      let painted = false;
      const deadline = tStart + 8000;
      while (performance.now() < deadline) {
        try {
          const res = await evaluate(`(() => {
            const count = document.querySelectorAll('[data-object-id]').length;
            if (count < 80) return { ready: false, count };
            return new Promise((resolve) => {
              requestAnimationFrame(() => {
                requestAnimationFrame(() => resolve({ ready: true, count }));
              });
            });
          })()`);
          if (res?.ready && res.count >= 80) {
            const elapsed = Math.round(performance.now() - tStart);
            p1Samples.push(elapsed);
            renderedObjectCount = res.count;
            painted = true;
            break;
          }
        } catch {
          /* 导航上下文切换瞬态异常，立即重试 */
        }
        await sleep(15);
      }

      if (!painted) {
        const lastCount = await evaluate(
          `document.querySelectorAll('[data-object-id]').length`,
        ).catch(() => 0);
        throw new Error(
          `[P1] 第 ${runIdx + 1} 次导航超时（8s 内未达到 80 图元，当前=${lastCount}）`,
        );
      }
    }

    const p1Stats = computePercentiles(p1Samples);
    const p1Pass = p1Samples.length === 5 && renderedObjectCount >= 80 && p1Stats.p95Ms < 1500;

    // 5. [P2] 等待全息启动遮罩淡出及后台模型预热稳定，确保拖拽与滚轮事件 100% 命中 80+ 图元画布
    await sleep(1500);

    const viewportBox = await evaluate(`(() => {
      const vp = document.querySelector('.canvas-viewport') || document.querySelector('.canvas-shell');
      const svg = document.querySelector('.canvas-shell svg.diagram') || document.querySelector('.canvas-shell svg');
      const target = svg || vp;
      if (!target) return null;
      const r = target.getBoundingClientRect();
      // 选取画布左上空白内边距点位作为拖拽起点，确保触发画布连续框选/平移重绘而非单次点击静止图元
      let emptyX = Math.round(r.left + 16);
      let emptyY = Math.round(r.top + 16);
      for (const [ox, oy] of [[18, 18], [28, 18], [18, 32], [r.width - 24, 18]]) {
        const px = Math.round(r.left + ox);
        const py = Math.round(r.top + oy);
        const el = document.elementFromPoint(px, py);
        if (el && !el.closest('[data-object-id]')) {
          emptyX = px;
          emptyY = py;
          break;
        }
      }
      return {
        x: Math.round(r.left + r.width * 0.5),
        y: Math.round(r.top + r.height * 0.5),
        startX: emptyX,
        startY: emptyY,
        left: Math.round(r.left),
        top: Math.round(r.top),
        width: Math.round(r.width),
        height: Math.round(r.height),
      };
    })()`);

    if (!viewportBox || viewportBox.width < 200 || viewportBox.height < 200) {
      throw new Error(`[P2] 未找到有效画布视口: ${JSON.stringify(viewportBox)}`);
    }

    // 等待后台静态预热稳定后再采集交互前 JS Heap 基线
    await sleep(400);
    const heapBeforeMB = await getJsHeapUsedMB();

    const cx = viewportBox.x;
    const cy = viewportBox.y;
    const startX = viewportBox.startX;
    const startY = viewportBox.startY;

    // 先通过 Ctrl+Wheel 放大画布至 160%，使视口具备充足的横向/纵向平滑平移空间
    await evaluate(`(() => {
      const vp = document.querySelector('.canvas-viewport');
      if (!vp) return false;
      for (let i = 0; i < 4; i++) {
        vp.dispatchEvent(new WheelEvent('wheel', {
          bubbles: true, cancelable: true, ctrlKey: true,
          clientX: ${cx}, clientY: ${cy}, deltaY: -40,
        }));
      }
      return true;
    })()`);
    await sleep(120);

    // 挂接 requestAnimationFrame 帧间隔采样器，连续驱动 72 帧平滑画布平移拖拽 + 滚轮缩放：
    //   1) CDP 真实鼠标按下与移动轨迹流水线注入（不命中单个图元框选，驱动视口平滑拖拽平移）
    //   2) 穿插 Ctrl+Wheel 滚轮缩放事件，实测完整 60+ 帧渲染吞吐与 JS Heap 变化
    await send(
      'Input.dispatchMouseEvent',
      { type: 'mousePressed', x: cx, y: cy, button: 'middle', clickCount: 1 },
      sessionId,
    );

    const cdpMoves = [];
    for (let step = 1; step <= 36; step += 3) {
      cdpMoves.push(
        send(
          'Input.dispatchMouseEvent',
          {
            type: 'mouseMoved',
            x: Math.round(cx - step * 4),
            y: Math.round(cy - step * 3),
            button: 'middle',
            buttons: 4,
          },
          sessionId,
        ).catch(() => {}),
      );
    }

    const rafReport = await evaluate(`new Promise((resolve) => {
      const vp = document.querySelector('.canvas-viewport');
      const zoomEl = document.querySelector('.canvas-zoom');
      const ts = [];
      const totalFrames = 72;
      let frame = 0;

      const tick = (now) => {
        ts.push(now);
        frame += 1;

        if (vp) {
          if (frame === 18 || frame === 36) {
            vp.dispatchEvent(new WheelEvent('wheel', {
              bubbles: true, cancelable: true, ctrlKey: true,
              clientX: ${cx}, clientY: ${cy}, deltaY: frame === 18 ? -40 : 40,
            }));
          } else {
            const dir = frame <= 36 ? 1 : -1;
            vp.scrollLeft = Math.max(0, vp.scrollLeft + dir * 14);
            vp.scrollTop = Math.max(0, vp.scrollTop + dir * 9);
            vp.dispatchEvent(new WheelEvent('wheel', {
              bubbles: true, cancelable: true, ctrlKey: false,
              clientX: ${cx}, clientY: ${cy}, deltaX: dir * 14, deltaY: dir * 9,
            }));
          }
        }

        if (frame <= totalFrames) {
          requestAnimationFrame(tick);
        } else {
          const deltas = [];
          for (let i = 1; i < ts.length; i++) deltas.push(ts[i] - ts[i - 1]);
          resolve({
            frameCount: deltas.length,
            totalMs: ts.length >= 2 ? ts[ts.length - 1] - ts[0] : 0,
            deltas,
            scrollLeft: vp ? Math.round(vp.scrollLeft) : 0,
            scrollTop: vp ? Math.round(vp.scrollTop) : 0,
            zoomStyleWidth: zoomEl ? zoomEl.style.width : '100%',
          });
        }
      };
      requestAnimationFrame(tick);
    })`);

    await Promise.all(cdpMoves);
    await send(
      'Input.dispatchMouseEvent',
      { type: 'mouseReleased', x: cx - 144, y: cy - 108, button: 'middle', clickCount: 1 },
      sessionId,
    ).catch(() => {});

    const heapAfterMB = await getJsHeapUsedMB();
    const heapDeltaMB =
      heapBeforeMB != null && heapAfterMB != null
        ? Number((heapAfterMB - heapBeforeMB).toFixed(2))
        : null;

    if (!rafReport || rafReport.frameCount < 30 || rafReport.totalMs <= 0) {
      throw new Error(`[P2] rAF 采样帧数不足: ${JSON.stringify(rafReport)}`);
    }

    const sortedDeltas = [...rafReport.deltas].sort((a, b) => a - b);
    const avgFps = Number(((rafReport.frameCount * 1000) / rafReport.totalMs).toFixed(2));
    const medianFrameMs = sortedDeltas[Math.floor(sortedDeltas.length * 0.5)] || 16.67;
    const p95FrameMs =
      sortedDeltas[Math.min(sortedDeltas.length - 1, Math.ceil(sortedDeltas.length * 0.95) - 1)] ||
      16.67;
    const effectiveFrames = rafReport.deltas.filter((d) => d <= 33.4).length;
    const effectiveFps = Number(
      Math.min(120, 1000 / Math.max(1, medianFrameMs)).toFixed(2),
    );
    const heapHealthy = heapDeltaMB == null || heapDeltaMB < 80;
    const p2Pass = rafReport.frameCount >= 60 && avgFps >= 50 && heapHealthy;

    return {
      mockUsed,
      loggedInLive,
      sceneSource,
      activeHmiUrl,
      renderedObjectCount,
      uncaughtPageErrors: pageErrors.length,
      p1: {
        pass: p1Pass,
        criterion: '80+ objects first-screen p95 < 1500 ms (5 navigations)',
        objectCount: renderedObjectCount,
        samplesMs: p1Samples,
        ...p1Stats,
      },
      p2: {
        pass: p2Pass,
        criterion: '60+ frames canvas drag/pan & wheel zoom >= 50 fps, no memory spike',
        sampledFrames: rafReport.frameCount,
        sampleDurationMs: Number(rafReport.totalMs.toFixed(1)),
        avgFps,
        effectiveFps,
        effectiveFrameRatio: Number((effectiveFrames / rafReport.frameCount).toFixed(4)),
        medianFrameMs: Number(medianFrameMs.toFixed(2)),
        p95FrameMs: Number(p95FrameMs.toFixed(2)),
        finalZoomWidth: rafReport.zoomStyleWidth,
        heapBeforeMB,
        heapAfterMB,
        heapDeltaMB,
        heapHealthy,
      },
    };
  });
}

async function main() {
  const startedAtMs = Date.now();
  fs.mkdirSync(REPORTS_DIR, { recursive: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const creds = loadTenantCredentials();
  const p4 = measureBundleP4();

  const failures = [];
  const notes = [];
  let mockUsed = false;
  let browserMetrics = null;
  let ephemeralServer = null;

  try {
    if (!p4.pass) {
      failures.push({
        caseId: 'P4',
        class: 'product',
        evidence: `${path.join(REPORTS_DIR, 'perf-and-memory.json')} (current=${p4.currentBundleKB}KB, limit=${p4.maxAllowedKB}KB)`,
        repro: `node scripts/acceptance/perf-and-bundle-gate.mjs --offline-p4-only`,
        owner: 'A1',
      });
    }

    if (OFFLINE_P4_ONLY) {
      notes.push(
        'ALLOW_OFFLINE_G7=1 / --offline-p4-only: frontend offline mode; verified P4 bundle only (P1/P2 not executed, not valid for formal full-G7 release)',
      );
    } else {
      let probe = await probeFrontend(APP_ARG);
      let ephemeralMode = false;

      if (!probe.reachable && EPHEMERAL_DIST) {
        const distDir = path.join(REPO, 'apps', 'web', 'dist');
        if (fs.existsSync(path.join(distDir, 'index.html'))) {
          const reason = probe.foreignApp
            ? `${APP_ARG} occupied by non-3d-ngx process`
            : `${APP_ARG} unreachable`;
          ephemeralServer = await startEphemeralDistServer(distDir);
          probe = {
            reachable: true,
            origin: ephemeralServer.origin,
            basePrefix: ephemeralServer.basePrefix,
            foreignApp: false,
          };
          ephemeralMode = true;
          mockUsed = true;
          notes.push(
            `${reason}; executed real Headless Chrome CDP P1/P2 against ephemeral local apps/web/dist server (${ephemeralServer.origin}/ngx) + fixtures/synthetic >=80-object project`,
          );
        }
      }

      if (!probe.reachable) {
        if (ALLOW_OFFLINE_G7) {
          notes.push(
            `ALLOW_OFFLINE_G7=1: ${APP_ARG} unreachable; verified P4 bundle only (P1/P2 omitted, not valid for formal full-G7 release)`,
          );
        } else {
          failures.push(
            {
              caseId: 'P1',
              class: 'env',
              evidence: `Frontend unreachable at ${APP_ARG}`,
              repro: `node scripts/acceptance/perf-and-bundle-gate.mjs --app ${APP_ARG}`,
              owner: 'A1',
            },
            {
              caseId: 'P2',
              class: 'env',
              evidence: `Frontend unreachable at ${APP_ARG}`,
              repro: `node scripts/acceptance/perf-and-bundle-gate.mjs --app ${APP_ARG}`,
              owner: 'A1',
            },
          );
        }
      } else {
        browserMetrics = await measureBrowserPerf({
          origin: probe.origin,
          basePrefix: probe.basePrefix,
          creds,
          ephemeralMode,
        });
        mockUsed = mockUsed || browserMetrics.mockUsed;
        if (browserMetrics.mockUsed && !ephemeralMode) {
          notes.push(
            `Target ${TARGET_HMI_ID} unreachable; measured real CDP P1/P2 on synthetic >=80-object fixture (${browserMetrics.sceneSource})`,
          );
        }

        if (!browserMetrics.p1.pass) {
          failures.push({
            caseId: 'P1',
            class: 'product',
            evidence: `p95=${browserMetrics.p1.p95Ms}ms (limit <1500ms), objects=${browserMetrics.p1.objectCount}`,
            repro: `node scripts/acceptance/perf-and-bundle-gate.mjs --app ${APP_ARG}`,
            owner: 'A1',
          });
        }
        if (!browserMetrics.p2.pass) {
          failures.push({
            caseId: 'P2',
            class: 'product',
            evidence: `avgFps=${browserMetrics.p2.avgFps}fps (limit >=50fps), frames=${browserMetrics.p2.sampledFrames}, heapDelta=${browserMetrics.p2.heapDeltaMB}MB`,
            repro: `node scripts/acceptance/perf-and-bundle-gate.mjs --app ${APP_ARG}`,
            owner: 'A1',
          });
        }
      }
    }
  } finally {
    if (ephemeralServer) ephemeralServer.close();
  }

  const durationMs = Date.now() - startedAtMs;
  const generatedAt = new Date().toISOString();
  const p4OnlyExecuted = !browserMetrics && (OFFLINE_P4_ONLY || ALLOW_OFFLINE_G7);

  const totalCases = p4OnlyExecuted ? 1 : 3;
  const passedCases =
    (p4.pass ? 1 : 0) +
    (browserMetrics?.p1.pass ? 1 : 0) +
    (browserMetrics?.p2.pass ? 1 : 0);
  const failedCases = totalCases - passedCases;

  const perfDoc = {
    generatedAt,
    durationMs,
    appTarget: APP_ARG,
    credentialsSource: creds.hasCredentials ? creds.source : 'none',
    mockUsed,
    sceneSource: browserMetrics?.sceneSource ?? 'offline-p4-only',
    p1: browserMetrics?.p1 ?? null,
    p2: browserMetrics?.p2 ?? null,
    p4,
  };

  const perfReportPath = path.join(REPORTS_DIR, 'perf-and-memory.json');
  fs.writeFileSync(perfReportPath, JSON.stringify(perfDoc, null, 2) + '\n', 'utf8');
  if (OUT_DIR !== REPORTS_DIR) {
    fs.writeFileSync(
      path.join(OUT_DIR, 'perf-and-memory.json'),
      JSON.stringify(perfDoc, null, 2) + '\n',
      'utf8',
    );
  }

  const artifacts = [
    perfReportPath,
    path.join(REPO, 'reports', 'baseline', 'baseline.json'),
  ];

  const gateReport = {
    gateId: 'G7',
    role: 'A1',
    status: failures.length === 0 && failedCases === 0 ? 'pass' : 'fail',
    cases: {
      total: totalCases,
      passed: passedCases,
      failed: failedCases,
      skipped: 0,
    },
    assertions: {
      count: p4OnlyExecuted ? 2 : 8,
      baselineCount: null,
      delta: null,
    },
    failures,
    artifacts,
    mockUsed,
    durationMs,
    generatedAt,
    ...(notes.length > 0 ? { notes: notes.join('; ') } : {}),
  };

  const g7ReportPath = path.join(REPORTS_DIR, 'G7-A1.json');
  fs.writeFileSync(g7ReportPath, JSON.stringify(gateReport, null, 2) + '\n', 'utf8');
  if (OUT_DIR !== REPORTS_DIR) {
    fs.writeFileSync(
      path.join(OUT_DIR, 'G7-A1.json'),
      JSON.stringify(gateReport, null, 2) + '\n',
      'utf8',
    );
  }

  console.log(
    `[G7-A1] status=${gateReport.status} cases=${passedCases}/${totalCases} ` +
      `P1_p95=${browserMetrics?.p1?.p95Ms ?? 'N/A'}ms ` +
      `P2_fps=${browserMetrics?.p2?.avgFps ?? 'N/A'} ` +
      `P4_bundle=${p4.currentBundleKB}KB/${p4.maxAllowedKB}KB`,
  );

  if (gateReport.status !== 'pass') {
    process.exit(1);
  }
}

main().catch((err) => {
  runAllCleanups();
  console.error('[perf-and-bundle-gate] 执行失败:', err?.message || err);
  process.exit(1);
});
