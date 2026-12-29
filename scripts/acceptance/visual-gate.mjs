#!/usr/bin/env node
/**
 * Item 3 runtime matrix and four-breakpoint visual gate.
 *
 * The gate is intentionally independent from product code. It reads the matrix,
 * logs in with three role accounts, captures key pages at 1600x900/1280x800/1024x768/768x1024,
 * and writes machine-auditable PASS/FAIL evidence. Missing blueprint, refactor
 * nodes, preview, browser, or credentials are blockers. Dry-run reports those
 * blockers and never turns an unavailable runtime into a pass.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const SCRIPT_DIR = path.dirname(__filename);
const REPO_ROOT = path.resolve(SCRIPT_DIR, '../..');
const DEFAULT_CONFIG = path.join(SCRIPT_DIR, 'runtime-matrix.json');
const DEFAULT_CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const DEFAULT_HMI_ID = '030ab280-f126-11f1-8347-5f38497ea076';

function flag(name, fallback = '') {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--')
    ? process.argv[i + 1]
    : fallback;
}
function hasFlag(name) { return process.argv.includes(`--${name}`); }
function now() { return new Date().toISOString(); }
function sha256(file) { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'); }
function redact(value, secrets = []) {
  let text = typeof value === 'string' ? value : JSON.stringify(value ?? '');
  for (const secret of secrets) if (secret && secret.length >= 3) text = text.split(secret).join('[REDACTED]');
  return text;
}
function loadEnvFile(file) {
  const result = {};
  if (!file || !fs.existsSync(file)) return result;
  for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim().replace(/^export\s+/, '');
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    result[line.slice(0, eq).trim()] = value;
  }
  return result;
}
function mergeEnv() {
  return {
    ...loadEnvFile(process.env.GUARD_TEST_ACCOUNTS_ENV || path.join(os.homedir(), '.config', 'guard-test-accounts.env')),
    ...process.env,
  };
}
function pick(env, names) {
  for (const name of names || []) if (env[name]) return { value: env[name], source: name };
  return { value: '', source: '' };
}
function resolveInput(raw, label) {
  if (!raw) return { ok: false, value: '', detail: `${label} 未配置` };
  if (/^https?:\/\//i.test(raw)) return { ok: true, value: raw, detail: `${label}=${raw}` };
  const absolute = path.resolve(raw);
  return fs.existsSync(absolute)
    ? { ok: true, value: absolute, detail: `${label}=${absolute}` }
    : { ok: false, value: absolute, detail: `${label} 不可读: ${absolute}` };
}
function makeCheck(id, label, pass, detail, evidence = null, blocking = false) {
  return { id, label, status: pass ? 'PASS' : 'FAIL', pass: Boolean(pass), blocking: Boolean(blocking), detail, evidence };
}
function routeFor(page, hmiId) {
  return page.path.replaceAll('${HMI_ID}', encodeURIComponent(hmiId));
}
function safeRel(file) {
  return path.relative(REPO_ROOT, file).split(path.sep).join('/');
}

function preflight(config, env, options) {
  const checks = [];
  const blockers = [];
  const inputValue = (id, cli, envName, fallback = '') => cli || env[envName] || fallback || '';
  for (const item of Object.values(config.preconditions || {})) {
    const cli = item.id === 'architectureBlueprint' ? options.blueprint : item.id === 'frontendRefactorNodes' ? options.refactorNodes : item.id === 'previewAddress' ? options.app : '';
    const envValue = inputValue(item.id, cli, item.env, item.default || (item.id === 'previewAddress' ? config.target?.url : ''));
    if (item.id === 'dependencies') continue;
    if (item.id === 'previewAddress') {
      const local = Boolean(envValue && /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:|\/|$)/i.test(envValue));
      const has = Boolean(envValue && /^https?:\/\//i.test(envValue) && !local);
      const check = makeCheck(item.id, item.label, has, has ? `预览地址=${envValue}` : local ? `禁止本地 fallback: ${envValue}` : `${item.label} 缺失，请设置 ${item.env}`, envValue || null, true);
      checks.push(check); if (!has) blockers.push({ ...check, restore: item.restore });
      continue;
    }
    if (item.id === 'browser') continue;
    const resolved = resolveInput(envValue, item.label);
    const check = makeCheck(item.id, item.label, resolved.ok, resolved.detail, resolved.ok && !/^https?:/.test(resolved.value) ? safeRel(resolved.value) : resolved.value, true);
    checks.push(check); if (!check.pass) blockers.push({ ...check, restore: item.restore });
  }

  const browser = options.chrome || env.CHROME_PATH || DEFAULT_CHROME;
  const browserOk = fs.existsSync(browser);
  const browserCheck = makeCheck('browser', 'Chrome 浏览器', browserOk, browserOk ? `可执行文件=${browser}` : `浏览器不可用: ${browser}`, browserOk ? browser : null, true);
  checks.push(browserCheck); if (!browserOk) blockers.push({ ...browserCheck, restore: config.preconditions?.browser?.restore });

  const nodeOk = Number(process.versions.node.split('.')[0]) >= 20;
  checks.push(makeCheck('node', 'Node.js 运行时', nodeOk, `Node.js ${process.versions.node}`, null, true));
  if (!nodeOk) blockers.push({ id: 'node', label: 'Node.js 运行时', detail: `需要 Node.js >=20，当前 ${process.versions.node}`, restore: '升级 Node.js 后重新运行。' });
  const depsOk = typeof fetch === 'function' && typeof WebSocket === 'function';
  const depsCheck = makeCheck('dependencies', '验收运行依赖', depsOk, depsOk ? 'fetch/WebSocket 可用' : '缺少 fetch 或 WebSocket 运行依赖', null, true);
  checks.push(depsCheck); if (!depsOk) blockers.push({ ...depsCheck, restore: config.preconditions?.dependencies?.restore });

  const roles = config.roles || [];
  for (const role of roles) {
    const user = pick(env, role.userEnv);
    const pass = pick(env, role.passEnv);
    const ok = Boolean(user.value && pass.value);
    const check = makeCheck(`account-${role.id}`, `${role.label}账号`, ok, ok ? `账号来源=${user.source}/${pass.source}` : `${role.label}账号缺失 (${role.userEnv.join('/')}, ${role.passEnv.join('/')})`, null, true);
    checks.push(check); if (!ok) blockers.push({ ...check, restore: '在 ~/.config/guard-test-accounts.env 或环境变量中提供对应账号与口令，口令不会写入报告。' });
  }
  for (const contract of config.security?.staticContracts || []) {
    const files = (contract.paths || []).map((file) => path.resolve(REPO_ROOT, file));
    const existing = files.filter((file) => fs.existsSync(file));
    const source = existing.map((file) => fs.readFileSync(file, 'utf8')).join('\n');
    const missingPatterns = (contract.patterns || []).filter((pattern) => !source.includes(pattern));
    const ok = existing.length === files.length && missingPatterns.length === 0;
    const check = makeCheck(`security-${contract.id}`, contract.label, ok, ok ? `静态契约文件=${existing.map(safeRel).join(',')}` : `缺少文件或断言模式: ${missingPatterns.join(',') || files.filter((file) => !fs.existsSync(file)).map(safeRel).join(',')}`, existing.map(safeRel));
    checks.push(check); if (!ok) blockers.push({ ...check, restore: '补齐对应安全契约/测试夹具后重新运行。' });
  }
  const hmiId = options.hmi || env.HMI_ID || DEFAULT_HMI_ID;
  checks.push(makeCheck('hmi-id', 'HMI 标识', Boolean(hmiId), `HMI_ID=${hmiId}`));
  return { checks, blockers, browser, hmiId };
}

function request(url, timeoutMs = 4000) {
  return new Promise((resolve) => {
    let parsed;
    try { parsed = new URL(url); } catch { resolve({ ok: false, status: 0, detail: 'URL 非法' }); return; }
    const client = parsed.protocol === 'https:' ? https : http;
    const req = client.request(parsed, { method: 'GET', timeout: timeoutMs, rejectUnauthorized: false, headers: { 'User-Agent': 'item3-visual-gate' } }, (res) => {
      res.resume();
      resolve({ ok: res.statusCode >= 200 && res.statusCode < 500, status: res.statusCode || 0, detail: `HTTP ${res.statusCode}` });
    });
    req.on('timeout', () => { req.destroy(); resolve({ ok: false, status: 0, detail: '预览地址连接超时' }); });
    req.on('error', (err) => resolve({ ok: false, status: 0, detail: `预览地址不可达: ${err.message}` }));
    req.end();
  });
}

const children = new Set();
const profiles = new Set();
function cleanup() {
  for (const child of children) { try { child.kill('SIGKILL'); } catch {} }
  children.clear();
  for (const profile of profiles) { try { fs.rmSync(profile, { recursive: true, force: true }); } catch {} }
  profiles.clear();
}
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { cleanup(); process.exit(130); });
process.on('exit', cleanup);

async function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }
function browserTlsArgs(app) {
  // The Tencent deployment currently serves HTTPS with an IP-address certificate
  // that Chrome cannot validate. Keep HTTP/plaintext deployments unchanged while
  // allowing the read-only acceptance browser to load that HTTPS endpoint.
  try {
    return new URL(app).protocol === 'https:' ? ['--ignore-certificate-errors'] : [];
  } catch {
    return [];
  }
}
async function openCdp(browser, port, tag, viewport, app) {
  const profile = `/tmp/item3-visual-${tag}-${process.pid}-${Date.now()}`;
  profiles.add(profile); fs.mkdirSync(profile, { recursive: true });
  const child = spawn(browser, [`--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--headless=new', '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--disable-gpu', ...browserTlsArgs(app), `--window-size=${viewport.width},${viewport.height}`], { stdio: 'ignore' });
  children.add(child);
  let version;
  for (let i = 0; i < 80; i++) {
    try { const response = await fetch(`http://127.0.0.1:${port}/json/version`); if (response.ok) { version = await response.json(); break; } } catch {}
    await sleep(250);
  }
  if (!version) throw new Error(`Chrome CDP 端口 ${port} 启动超时`);
  const ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', reject, { once: true }); });
  let id = 0; const pending = new Map();
  ws.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id); pending.delete(message.id);
      if (message.error) reject(new Error(message.error.message || 'CDP error')); else resolve(message.result || {});
    }
  });
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const messageId = ++id; pending.set(messageId, { resolve, reject });
    ws.send(JSON.stringify({ id: messageId, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
  const target = await send('Target.createTarget', { url: 'about:blank' });
  const attached = await send('Target.attachToTarget', { targetId: target.targetId, flatten: true });
  const sessionId = attached.sessionId;
  await send('Page.enable', {}, sessionId); await send('Runtime.enable', {}, sessionId); await send('DOM.enable', {}, sessionId);
  await send('Emulation.setDeviceMetricsOverride', { width: viewport.width, height: viewport.height, deviceScaleFactor: 1, mobile: viewport.width <= 768 }, sessionId);
  const evaluate = async (expression) => {
    const response = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, sessionId);
    if (response.exceptionDetails) throw new Error(response.exceptionDetails.text || '页面脚本执行失败');
    return response.result?.value;
  };
  const navigate = async (url) => { await send('Page.navigate', { url }, sessionId); };
  const screenshot = async () => { const result = await send('Page.captureScreenshot', { format: 'png' }, sessionId); return Buffer.from(result.data, 'base64'); };
  const setViewport = async (nextViewport) => send('Emulation.setDeviceMetricsOverride', { width: nextViewport.width, height: nextViewport.height, deviceScaleFactor: 1, mobile: nextViewport.width <= 768 }, sessionId);
  return { evaluate, navigate, screenshot, setViewport, close: () => { try { ws.close(); } catch {} try { child.kill('SIGKILL'); } catch {} children.delete(child); profiles.delete(profile); try { fs.rmSync(profile, { recursive: true, force: true }); } catch {} } };
}

async function login(cdp, app, username, password) {
  const loginUrl = `${app.replace(/\/+$/, '')}/login`;
  const userSelectors = ['#username-input', '#ngx-login-username', '#loginUser', 'input[formcontrolname="username"]', 'input[type="email"]', 'input[type="text"]', 'input:not([type="password"])'];
  const passSelectors = ['#password-input', '#ngx-login-password', '#loginPass', 'input[formcontrolname="password"]', 'input[type="password"]'];
  const selectorJson = JSON.stringify({ userSelectors, passSelectors });
  await cdp.navigate(loginUrl);

  // Angular renders <tb-root> first and inserts the Material inputs only after
  // its no-auth bootstrap requests complete. Waiting for both concrete controls
  // avoids filling the loading shell or racing hydration on slow deployments.
  let hydrated = null;
  const hydrationDeadline = Date.now() + 60_000;
  while (Date.now() < hydrationDeadline) {
    await sleep(300);
    const state = await cdp.evaluate(`((selectors) => {
      const visible = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
      const first = (list, root = document) => list.map((selector) => root.querySelector(selector)).find(visible) || null;
      const user = first(selectors.userSelectors); const pass = first(selectors.passSelectors);
      const form = user?.form || pass?.form || document.querySelector('form');
      const submit = form?.querySelector('button[type="submit"], input[type="submit"]');
      const iframe = document.querySelector('iframe'); const frameDoc = iframe?.contentDocument;
      const frameUser = frameDoc?.querySelector('#loginUser'); const framePass = frameDoc?.querySelector('#loginPass');
      const frameSubmit = frameDoc?.querySelector('#btnDoLogin, button[type="submit"], input[type="submit"]');
      return { href: location.href, readyState: document.readyState, user: Boolean(user || frameUser), pass: Boolean(pass || framePass), submit: Boolean((submit && !submit.disabled) || (frameSubmit && !frameSubmit.disabled)), bodyText: (document.body?.innerText || '').slice(0, 120) };
    })(${selectorJson})`);
    if (state?.href?.startsWith('chrome-error://')) throw new Error(`Chrome 页面加载失败，检查 HTTPS TLS 证书或部署协议 (${state.href})`);
    if (state?.readyState !== 'loading' && state?.user && state?.pass && state?.submit) { hydrated = state; break; }
  }
  if (!hydrated) throw new Error(`登录表单 hydration 超时（${loginUrl}）`);

  const submitted = await cdp.evaluate(`((userVal, passVal, selectors) => {
    const setValue = (win, el, value) => { const proto = win.HTMLInputElement?.prototype || HTMLInputElement.prototype; const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set; if (setter) setter.call(el, value); else el.value = value; el.dispatchEvent(new win.Event('input', { bubbles: true })); el.dispatchEvent(new win.Event('change', { bubbles: true })); };
    const first = (list, root = document) => list.map((selector) => root.querySelector(selector)).find((el) => el) || null;
    const iframe = document.querySelector('iframe'); const doc = iframe?.contentDocument; const win = iframe?.contentWindow;
    if (doc && win && doc.querySelector('#loginUser') && doc.querySelector('#loginPass')) {
      const u = doc.querySelector('#loginUser'); const p = doc.querySelector('#loginPass'); setValue(win, u, userVal); setValue(win, p, passVal); (doc.querySelector('#btnDoLogin') || p.form)?.click(); return { user: true, pass: true, submitted: true, target: 'iframe' };
    }
    const u = first(selectors.userSelectors); const p = first(selectors.passSelectors); if (!u || !p) throw new Error('登录输入框缺失');
    setValue(window, u, userVal); setValue(window, p, passVal);
    const form = u.form || p.form || document.querySelector('form');
    const submit = form?.querySelector('button[type="submit"], input[type="submit"]');
    if (submit) submit.click(); else if (form?.requestSubmit) form.requestSubmit(); else form?.submit();
    return { user: Boolean(u.value), pass: Boolean(p.value), submitted: Boolean(form), target: 'document' };
  })(${JSON.stringify(username)}, ${JSON.stringify(password)}, ${selectorJson})`);
  if (!submitted?.submitted || !submitted.user || !submitted.pass) throw new Error('登录表单提交失败：输入值未就绪');

  // The login API and the first authenticated bootstrap calls can take several
  // seconds. Wait for a real route transition instead of a fixed post-submit
  // delay, while retaining a clear diagnostic when the API leaves us on /login.
  let lastPath = '/login';
  const loginDeadline = Date.now() + 60_000;
  while (Date.now() < loginDeadline) {
    await sleep(400);
    const state = await cdp.evaluate(`(() => {
      const storage = [...Array.from({ length: sessionStorage.length }, (_, i) => sessionStorage.getItem(sessionStorage.key(i)) || ''), ...Array.from({ length: localStorage.length }, (_, i) => localStorage.getItem(localStorage.key(i)) || '')].join(' ');
      const auth = Boolean(window.data?.auth) || /access_token|refresh_token|jwt|auth_token/i.test(storage);
      return { href: location.href, path: location.pathname, auth, bodyText: (document.body?.innerText || '').slice(0, 160) };
    })()`);
    if (state?.href?.startsWith('chrome-error://')) throw new Error(`登录后页面加载失败，检查 HTTPS TLS 证书或部署协议 (${state.href})`);
    lastPath = state?.path || lastPath;
    if (state?.path && !/^\/login(?:\/|$)/.test(state.path)) return state.path;
    if (state?.auth) return state.path || '/login';
  }
  throw new Error(`登录超时，仍停留在 ${lastPath}`);
}

function buildVisualExpression(config, roleId = '') {
  const visual = config.visual || {};
  const tableHeaderConfig = visual.tableHeaders || {};
  const terminologyConfig = visual.terminologyRedline || {};
  const configuredMainlineConfig = visual.mainlineMenus || (visual.roleMainMenus ? { scopes: visual.roleMainMenus, roleScopes: visual.menuRoleScopes || {} } : {});
  const sidebarRootDefaults = ['tb-side-menu', 'mat-sidenav', '.tb-site-sidenav', '[role="navigation"]', 'mat-nav-list'];
  const sidebarItemDefaults = ['tb-menu-link', 'tb-menu-toggle', 'a.mat-mdc-list-item', 'a[mat-list-item]', 'mat-list-item', '[role="menuitem"]', '[role="navigation"] a'];
  const sidebarTopDefaults = [':scope > tb-menu-link', ':scope > tb-menu-toggle', ':scope > a.mat-mdc-list-item', ':scope > a[mat-list-item]', ':scope > mat-list-item', ':scope > [role="menuitem"]', ':scope > mat-nav-list > tb-menu-link', ':scope > mat-nav-list > tb-menu-toggle'];
  const mainlineConfig = { ...configuredMainlineConfig, scopes: Object.fromEntries(Object.entries(configuredMainlineConfig.scopes || {}).map(([name, scope]) => [name, {
    ...scope,
    rootSelectors: [...new Set([...(scope.rootSelectors || scope.selectors || []), ...sidebarRootDefaults])],
    itemSelectors: [...new Set([...(scope.itemSelectors || scope.menuSelectors || []), ...sidebarItemDefaults])],
    menuSelectors: [...new Set([...(scope.menuSelectors || scope.itemSelectors || []), ...sidebarItemDefaults])],
    topLevelSelectors: [...new Set([...(scope.topLevelSelectors || []), ...sidebarTopDefaults])]
  }])) };
  const listRowConfig = visual.listRows || {};
  const tableHeaderSelectors = tableHeaderConfig.selectors || visual.tableHeaderSelectors || [];
  const forbiddenTerms = terminologyConfig.terms || visual.forbiddenTerms || [];
  const rowSelectors = listRowConfig.selectors || visual.rowSelectors || [];
  const scrollConfig = visual.scrollContainers || {};
  const menuRoleScope = mainlineConfig.roleScopes?.[roleId] || '';
  return `((cfg) => {
    const visible = (el) => { if (!el || !el.getBoundingClientRect) return false; const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0'; };
    const all = (selectors) => [...new Set((selectors || []).flatMap((s) => { try { return [...document.querySelectorAll(s)]; } catch { return []; } }))].filter(visible);
    const descriptor = (el) => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\\s+/).slice(0, 2).join('.') : '');
    const rectOf = (el) => { const r = el.getBoundingClientRect(); return { left: Number(r.left.toFixed(2)), top: Number(r.top.toFixed(2)), right: Number(r.right.toFixed(2)), bottom: Number(r.bottom.toFixed(2)), width: Number(r.width.toFixed(2)), height: Number(r.height.toFixed(2)) }; };
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    const required = (cfg.requiredSelectors || []).map((selector) => ({ selector, found: Boolean(document.querySelector(selector)) }));
    const root = document.documentElement; const body = document.body;
    const overflow = { htmlScrollWidth: root.scrollWidth, bodyScrollWidth: body?.scrollWidth || 0, clientWidth: root.clientWidth, horizontal: root.scrollWidth > root.clientWidth + cfg.edgeTolerancePx || (body?.scrollWidth || 0) > root.clientWidth + cfg.edgeTolerancePx, scrollbarWidth: Math.max(0, root.scrollWidth - root.clientWidth) };
    const scrollEvidence = (el, region) => { const style = getComputedStyle(el); return { region, selector: descriptor(el), scrollHeight: el.scrollHeight, clientHeight: el.clientHeight, overflowY: style.overflowY, rect: rectOf(el) }; };
    const sidebarRoots = all(cfg.sidebarScrollSelectors || ['tb-side-menu', 'mat-sidenav', '.tb-site-sidenav', '.tb-side-menu-container', '[role=\"navigation\"]']);
    const isInSidebar = (el) => sidebarRoots.some((rootEl) => rootEl === el || rootEl.contains(el));
    const scrollCandidate = (el) => { const style = getComputedStyle(el); return visible(el) && /(auto|scroll)/.test(style.overflowY) && el.scrollHeight > el.clientHeight + cfg.edgeTolerancePx; };
    const allScrollContainers = [...document.querySelectorAll('body *')].filter(scrollCandidate);
    const sidebarContainers = allScrollContainers.filter(isInSidebar).map((el) => scrollEvidence(el, 'sidebar')).slice(0, 20);
    const contentRoots = all(cfg.contentScrollSelectors || ['main', '[role=\"main\"]', 'mat-sidenav-content', '.tb-layout-content', '.tb-content', '.layout-content', '.content']).filter((el) => !isInSidebar(el));
    const contentCandidates = contentRoots.length
      ? allScrollContainers.filter((el) => !isInSidebar(el) && contentRoots.some((rootEl) => rootEl === el || rootEl.contains(el)))
      : allScrollContainers.filter((el) => !isInSidebar(el));
    const contentContainers = contentCandidates.map((el) => scrollEvidence(el, 'content')).slice(0, 20);
    const scrollContainers = contentContainers;
    const edgeOverflow = [];
    for (const el of [...document.querySelectorAll('body *')]) { if (!visible(el)) continue; const r = el.getBoundingClientRect(); if (r.left < -cfg.edgeTolerancePx || r.right > viewport.width + cfg.edgeTolerancePx) edgeOverflow.push({ selector: descriptor(el), rect: rectOf(el), text: (el.innerText || '').trim().slice(0, 80) }); if (edgeOverflow.length >= 20) break; }
    const truncated = [];
    for (const el of all(cfg.textSelectors)) { const text = (el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim(); if (text.length < 2) continue; const s = getComputedStyle(el); if (el.scrollWidth > el.clientWidth + 2 && (s.overflowX !== 'visible' || s.textOverflow === 'ellipsis' || s.whiteSpace === 'nowrap')) truncated.push({ selector: descriptor(el), text: text.slice(0, 100), scrollWidth: el.scrollWidth, clientWidth: el.clientWidth }); }
    const obstructed = []; for (const el of all(cfg.textSelectors)) { const r = el.getBoundingClientRect(); const x = Math.max(0, Math.min(viewport.width - 1, r.left + r.width / 2)); const y = Math.max(0, Math.min(viewport.height - 1, r.top + r.height / 2)); const hit = document.elementFromPoint(x, y); if (hit && !el.contains(hit) && !hit.contains(el)) obstructed.push({ selector: descriptor(el), text: (el.innerText || '').trim().slice(0, 80), hit: hit.tagName.toLowerCase() }); if (obstructed.length >= 20) break; }

    // Table headers are checked from computed CSS on visible header nodes. The
    // expression accepts rgb()/rgba() values because getComputedStyle does not
    // preserve the source hex notation.
    const colorToHex = (value) => {
      const raw = String(value || '').trim().toLowerCase();
      if (/^#[0-9a-f]{6}$/.test(raw)) return raw;
      if (/^#[0-9a-f]{3}$/.test(raw)) return '#' + raw.slice(1).split('').map((x) => x + x).join('');
      const match = raw.match(/^rgba?\\(\\s*(\\d+)\\s*,\\s*(\\d+)\\s*,\\s*(\\d+)(?:\\s*,\\s*([\\d.]+))?\\s*\\)$/);
      if (!match || (match[4] !== undefined && Number(match[4]) < 1)) return '';
      return '#' + [match[1], match[2], match[3]].map((x) => Number(x).toString(16).padStart(2, '0')).join('');
    };
    const tableHeaderNodes = cfg.tableHeaderEnabled === false ? [] : all(cfg.tableHeaderSelectors);
    const allowedHeaderColors = (cfg.tableHeaderAllowedColors || []).map(colorToHex).filter(Boolean);
    const tableHeaders = tableHeaderNodes.map((el) => {
      const style = getComputedStyle(el);
      const sourceColor = style.backgroundColor || style.background;
      return { selector: descriptor(el), text: (el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 120), backgroundColor: sourceColor, normalizedColor: colorToHex(sourceColor), rect: rectOf(el) };
    });
    const invalidTableHeaders = tableHeaders.filter((item) => !allowedHeaderColors.includes(item.normalizedColor));
    const tableHeaderCheck = { enabled: cfg.tableHeaderEnabled !== false, allowedColors: allowedHeaderColors, visibleCount: tableHeaders.length, invalid: invalidTableHeaders, pass: cfg.tableHeaderEnabled === false || invalidTableHeaders.length === 0 };

    // Walk visible text nodes so hidden templates, aria-hidden icons and CSS
    // off-screen copies cannot satisfy or fail the terminology red-line check.
    const ignoreSelectors = cfg.ignoreSelectors || [];
    const ignored = (el) => ignoreSelectors.some((selector) => { try { return Boolean(el.closest(selector)); } catch { return false; } });
    const visibleTextNodes = [];
    if (cfg.terminologyEnabled !== false && document.body) {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        const parent = node.parentElement; const text = (node.nodeValue || '').replace(/\\s+/g, ' ').trim();
        if (!parent || !text || ignored(parent) || parent.closest('[aria-hidden="true"]') || !visible(parent)) continue;
        visibleTextNodes.push({ parent, text });
      }
    }
    const escapeRegExp = (value) => String(value).replace(/[.*+?^\${}()|[\\]\\\\]/g, '\\\\$&');
    const terminologyHits = [];
    for (const item of (cfg.terminologyTerms || [])) {
      const term = typeof item === 'string' ? item : item?.term;
      if (!term) continue;
      let pattern;
      try { pattern = new RegExp(typeof item === 'object' && item.pattern ? item.pattern : escapeRegExp(term), typeof item === 'object' && item.flags ? item.flags : 'iu'); } catch { continue; }
      for (const node of visibleTextNodes) {
        const match = node.text.match(pattern);
        if (match) terminologyHits.push({ term: typeof item === 'object' && item.id ? item.id : term, matched: match[0], selector: descriptor(node.parent), text: node.text.slice(0, 160) });
      }
    }
    const terminologyCheck = { enabled: cfg.terminologyEnabled !== false, terms: (cfg.terminologyTerms || []).map((item) => typeof item === 'string' ? item : item?.id || item?.term).filter(Boolean), hits: terminologyHits.slice(0, 80), pass: cfg.terminologyEnabled === false || terminologyHits.length === 0 };

    const visibleLabel = (el) => {
      const parts = [];
      if (el && document.createTreeWalker) {
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        let node;
        while ((node = walker.nextNode())) {
          const parent = node.parentElement;
          const text = (node.nodeValue || '').replace(/\\s+/g, ' ').trim();
          if (!parent || !text || ignored(parent) || parent.closest('[aria-hidden="true"]') || !visible(parent)) continue;
          parts.push(text);
        }
      }
      const text = parts.join(' ').replace(/\\s+/g, ' ').trim();
      return text || el?.getAttribute?.('aria-label') || el?.getAttribute?.('title') || '';
    };
    const normalizeLabel = (text) => String(text || '').replace(/\\s+/g, '').trim();
    const matchesSelector = (el, selector) => { try { return el.matches(selector); } catch { return false; } };
    const menuItems = (scope) => {
      const roots = all(scope.rootSelectors || scope.selectors || []);
      const itemSelectors = scope.itemSelectors || scope.menuSelectors || ['[role="menuitem"]', '[data-mainline-menu]', 'a', 'button'];
      const topLevelSelectors = scope.topLevelSelectors || [];
      const result = [];
      const collect = (rootEl, selectors) => {
        for (const selector of selectors) {
          if (matchesSelector(rootEl, selector)) result.push(rootEl);
          try { result.push(...rootEl.querySelectorAll(selector)); } catch {}
        }
      };
      for (const rootEl of roots) collect(rootEl, topLevelSelectors.length ? topLevelSelectors : itemSelectors);
      // Real ThingsBoard rails may wrap tb-menu-link/tb-menu-toggle in a
      // layout div, so an explicit :scope top-level query can be empty even
      // while visible menu nodes exist. Fall back to the item selectors and
      // keep the outermost visible candidates in that case.
      if (!result.length && topLevelSelectors.length) for (const rootEl of roots) collect(rootEl, itemSelectors);
      const visibleCandidates = [...new Set(result)].filter(visible).filter((el) => !ignored(el)).filter((el) => visibleLabel(el).length > 0);
      // A nested mat-list-item belongs to the expanded submenu. Keep only the
      // outermost visible candidate so collapsed and expanded rails report the
      // actual top-level labels once each.
      return visibleCandidates.filter((el) => !visibleCandidates.some((parent) => parent !== el && parent.contains(el)));
    };
    const runMenuScope = (name, scope) => {
      if (!scope || scope.enabled === false) return { scope: name, enabled: false, expectedCount: 0, visibleCount: 0, labels: [], missingLabels: [], pass: true };
      const items = menuItems(scope);
      const labels = [...new Set(items.map(visibleLabel))];
      const expectedCount = Number(scope.expectedCount ?? ((scope.labels || []).length || 5));
      const expectedLabels = scope.labels || [];
      const matchesExpected = (actual, expected) => normalizeLabel(actual) === normalizeLabel(expected) || normalizeLabel(actual).includes(normalizeLabel(expected));
      const missingLabels = expectedLabels.filter((label) => !labels.some((actual) => matchesExpected(actual, label)));
      const extraLabels = labels.filter((actual) => !expectedLabels.some((expected) => matchesExpected(actual, expected)));
      return { scope: name, enabled: true, expectedCount, actualCount: items.length, visibleCount: items.length, labels: labels.slice(0, 40), actualLabels: labels.slice(0, 40), missingLabels, extraLabels, pass: items.length === expectedCount && missingLabels.length === 0 };
    };
    const menuScopes = cfg.mainlineMenus?.scopes || {};
    const selectedScopes = cfg.menuRoleScope ? [cfg.menuRoleScope] : Object.keys(menuScopes);
    const menuResults = Object.fromEntries(selectedScopes.map((name) => [name, runMenuScope(name, menuScopes[name])]));
    const mainlineMenus = { roleId: cfg.roleId || '', roleScope: cfg.menuRoleScope || null, results: menuResults, pass: Object.values(menuResults).every((result) => result.pass) };

    const rowClickable = (el, rowRect) => {
      const role = (el.getAttribute('role') || '').toLowerCase();
      const direct = typeof el.onclick === 'function' || el.hasAttribute('onclick') || ['a', 'button'].includes(el.tagName.toLowerCase()) || ['button', 'link', 'menuitem'].includes(role) || el.hasAttribute('data-row-clickable') || el.getAttribute('data-clickable') === 'true' || el.tabIndex >= 0;
      const framework = Object.keys(el).some((key) => /^__reactProps/.test(key) && typeof el[key]?.onClick === 'function');
      const descendants = [...el.querySelectorAll('a[href],button,[role="button"],[data-row-clickable],[data-clickable="true"]')].filter(visible);
      const fullRowControl = descendants.some((child) => { const r = child.getBoundingClientRect(); return r.left <= rowRect.left + 1 && r.right >= rowRect.right - 1 && r.top <= rowRect.top + 1 && r.bottom >= rowRect.bottom - 1; });
      return direct || framework || fullRowControl;
    };
    const rows = all(cfg.listRowSelectors).map((el) => ({ el, rect: rectOf(el) }));
    const rowEvidence = rows.map(({ el, rect }) => { const style = getComputedStyle(el); return { selector: descriptor(el), text: visibleLabel(el).slice(0, 160), cursor: style.cursor, cursorPointer: style.cursor === 'pointer', rowClickable: rowClickable(el, rect), rect }; });
    const listRows = { enabled: cfg.listRowsEnabled !== false, visibleCount: rowEvidence.length, invalidCursor: rowEvidence.filter((item) => !item.cursorPointer), invalidClickable: rowEvidence.filter((item) => !item.rowClickable), rows: rowEvidence.slice(0, 80), pass: cfg.listRowsEnabled === false || rowEvidence.every((item) => item.cursorPointer && item.rowClickable) };

    const headers = all(cfg.headerSelectors).map(rectOf); const sidebars = all(cfg.sidebarSelectors).map(rectOf); const cards = all(cfg.cardSelectors).map((el) => ({ el, rect: rectOf(el) }));
    const gaps = []; for (let i = 1; i < cards.length; i++) { const a = cards[i - 1].rect; const b = cards[i].rect; const gap = b.top >= a.bottom ? b.top - a.bottom : b.left >= a.right ? b.left - a.right : 0; if (gap >= 0 && gap < 1000) gaps.push(Number(gap.toFixed(2))); }
    const gapSpread = gaps.length > 1 ? Math.max(...gaps) - Math.min(...gaps) : 0;
    const spacing = { headers, sidebars, cardCount: cards.length, cardGapsPx: gaps, gapSpreadPx: Number(gapSpread.toFixed(2)), consistent: gaps.length === 0 || gapSpread <= cfg.spacingTolerancePx, headerAtTop: headers.length === 0 || headers.some((r) => r.top <= cfg.edgeTolerancePx), sidebarInViewport: sidebars.every((r) => r.right <= viewport.width + cfg.edgeTolerancePx) };
    return { viewport, required, overflow, scrollContainers, allScrollContainers: allScrollContainers.map((el) => scrollEvidence(el, isInSidebar(el) ? 'sidebar' : 'content')).slice(0, 40), sidebarContainers, contentContainers, edgeOverflow: edgeOverflow.slice(0, 20), truncated: truncated.slice(0, 20), obstructed: obstructed.slice(0, 20), spacing, tableHeaders: tableHeaderCheck, terminology: terminologyCheck, mainlineMenus, listRows, bodyText: (document.body.innerText || '').slice(0, 200) };
  })(${JSON.stringify({
    requiredSelectors: config.requiredSelectors || [],
    edgeTolerancePx: visual.edgeTolerancePx ?? 2,
    spacingTolerancePx: visual.spacingTolerancePx ?? 12,
    textSelectors: visual.textSelectors || [],
    headerSelectors: visual.headerSelectors || [],
    sidebarSelectors: visual.sidebarSelectors || [],
    cardSelectors: visual.cardSelectors || [],
    ignoreSelectors: visual.ignoreSelectors || [],
    tableHeaderEnabled: tableHeaderConfig.enabled !== false,
    tableHeaderSelectors,
    tableHeaderAllowedColors: tableHeaderConfig.allowedColors || visual.tableHeaderAllowedColors || ['#F0F5FF', '#EEF4FB'],
    terminologyEnabled: terminologyConfig.enabled !== false,
    terminologyTerms: forbiddenTerms,
    mainlineMenus: mainlineConfig,
    menuRoleScope,
    roleId,
    listRowsEnabled: listRowConfig.enabled !== false,
    listRowSelectors: rowSelectors,
    sidebarScrollSelectors: scrollConfig.sidebarSelectors || [],
    contentScrollSelectors: scrollConfig.contentSelectors || []
  })})`;
}
function buildSecurityExpression(role, config) {
  const readonly = (config.security?.readonlyRoleIds || []).includes(role.id);
  return `(() => {
    const storage = [...Array.from({ length: sessionStorage.length }, (_, i) => sessionStorage.getItem(sessionStorage.key(i)) || ''), ...Array.from({ length: localStorage.length }, (_, i) => localStorage.getItem(localStorage.key(i)) || '')].join(' ');
    const source = storage + ' ' + (document.documentElement?.outerHTML || '');
    const dataAuth = Boolean(window.data?.auth || document.querySelector('[data-auth]')) || /3dngx_session|access_token|customer[_-]?id|site[_-]?id/i.test(storage);
    const scopeObserved = /customer[_-]?id|site[_-]?id/i.test(source);
    const visible = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
    const writes = [...document.querySelectorAll('button,[role="button"],input[type="submit"]')].filter(visible).filter((el) => /(保存|删除|新建|创建|编辑|写入|下发|控制|微调|发布|导入)/.test((el.innerText || el.textContent || el.getAttribute('aria-label') || '').trim())).map((el) => ({ text: (el.innerText || el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 60), disabled: Boolean(el.disabled || el.getAttribute('aria-disabled') === 'true') }));
    return { dataAuth, scopeObserved, readonlyWriteBlocked: ${readonly} ? writes.every((item) => item.disabled) : true, visibleWriteControls: writes };
  })()`;
}

function evaluateTableHeaderBackground(measured) {
  const check = measured.tableHeaders || { pass: true, invalid: [], visibleCount: 0 };
  return makeCheck('table-header-background', '表格表头背景色', check.pass !== false, JSON.stringify({ allowedColors: check.allowedColors || [], visibleCount: check.visibleCount || 0, invalid: check.invalid || [] }));
}
function evaluateForbiddenTerms(measured) {
  const check = measured.terminology || { pass: true, terms: [], hits: [] };
  return makeCheck('forbidden-terms', '页面可见文本术语红线', check.pass !== false, JSON.stringify({ terms: check.terms || [], hits: check.hits || [] }));
}
function evaluateRoleMainMenus(measured) {
  const check = measured.mainlineMenus || { pass: true, results: {} };
  const results = check.results || {};
  const menuChecks = Object.entries(results).map(([scope, result]) => makeCheck(scope + '-mainline-menus', (scope === 'enterprise' ? '企业侧' : scope === 'project' ? '项目侧' : scope) + '主线菜单', result.pass !== false, JSON.stringify(result)));
  return menuChecks.length ? menuChecks : [makeCheck('role-mainline-menus', '角色主线菜单', check.pass !== false, JSON.stringify(check))];
}
function evaluateListRows(measured) {
  const check = measured.listRows || { pass: true, visibleCount: 0, invalidCursor: [], invalidClickable: [] };
  return makeCheck('list-row-clickable', '列表行指针与整行点击', check.pass !== false, JSON.stringify({ visibleCount: check.visibleCount || 0, invalidCursor: check.invalidCursor || [], invalidClickable: check.invalidClickable || [] }));
}
function evaluateRuntimeChecks(measured) {
  return [evaluateTableHeaderBackground(measured), evaluateForbiddenTerms(measured), ...evaluateRoleMainMenus(measured), evaluateListRows(measured)];
}
function evaluateVisual(measured) {
  const requiredOk = measured.required.every((x) => x.found);
  const spacingOk = measured.spacing.consistent && measured.spacing.headerAtTop && measured.spacing.sidebarInViewport;
  const singleScrollOk = (measured.scrollContainers || []).length <= 1;
  const runtimeChecks = evaluateRuntimeChecks(measured);
  const pass = requiredOk && !measured.overflow.horizontal && measured.edgeOverflow.length === 0 && singleScrollOk && measured.truncated.length === 0 && measured.obstructed.length === 0 && spacingOk && runtimeChecks.every((check) => check.pass);
  const checks = [
    makeCheck('required-selectors', '关键结构存在', requiredOk, JSON.stringify(measured.required)),
    makeCheck('overflow', '布局溢出与水平滚动条', !measured.overflow.horizontal && measured.edgeOverflow.length === 0, JSON.stringify({ overflow: measured.overflow, edgeOverflow: measured.edgeOverflow })),
    makeCheck('single-scroll', '单滚动容器', singleScrollOk, JSON.stringify(measured.scrollContainers || [])),
    makeCheck('text-truncation', '文字截断', measured.truncated.length === 0, JSON.stringify(measured.truncated)),
    makeCheck('occlusion', '文字遮挡', measured.obstructed.length === 0, JSON.stringify(measured.obstructed)),
    makeCheck('spacing', '页头/侧栏/卡片间距一致性', spacingOk, JSON.stringify(measured.spacing)),
    ...runtimeChecks,
  ];
  return { pass, checks };
}

function evaluateTrendProductionReject({ httpStatus = 0, trendRoute = '', trendBody = '', trendPath = '/trend', httpDetail = '' } = {}) {
  const bodyReject = /(拒绝|禁止|只读|无权|not found|404)/i.test(trendBody);
  const routeReject = !trendRoute.startsWith(trendPath);
  const pass = httpStatus === 404 || routeReject || bodyReject;
  return { pass, httpStatus, route: trendRoute, bodyReject, httpDetail, detail: `httpStatus=${httpStatus}, route=${trendRoute}, bodyReject=${bodyReject}, httpDetail=${httpDetail}` };
}

async function run(options, config, env, preflightResult, report) {
  if (preflightResult.blockers.length) return;
  const preview = options.app || env.PREVIEW_URL || config.preconditions?.previewAddress?.default || config.target?.url || 'https://43.143.117.44';
  const reach = await request(preview);
  const reachCheck = makeCheck('preview-reachable', '预览地址可达', reach.ok, reach.detail, preview, true);
  report.preflight.checks.push(reachCheck);
  if (!reach.ok) { report.preflight.blockers.push({ ...reachCheck, restore: config.preconditions?.previewAddress?.restore }); return; }

  const beforeRoot = options.beforeDir ? path.resolve(options.beforeDir) : path.join(REPO_ROOT, 'reports', 'visual-baseline');
  const afterRoot = options.afterDir ? path.resolve(options.afterDir) : path.join(options.out, 'after');
  fs.mkdirSync(afterRoot, { recursive: true });
  const secrets = [];
  const hmiId = preflightResult.hmiId;
  let port = Number(options.cdpPort || 9490);
  for (const role of config.roles || []) {
    const user = pick(env, role.userEnv); const pass = pick(env, role.passEnv); secrets.push(pass.value);
    const roleReport = { roleId: role.id, label: role.label, pages: [] };
    report.roles.push(roleReport);
    let cdp;
    try {
      cdp = await openCdp(preflightResult.browser, port++, role.id, config.viewports[0], preview);
      const loginPath = await login(cdp, preview, user.value, pass.value);
      roleReport.login = makeCheck(`login-${role.id}`, `${role.label}登录`, Boolean(loginPath && loginPath !== '/login'), `登录后路由=${loginPath}`);
    } catch (error) {
      roleReport.login = makeCheck(`login-${role.id}`, `${role.label}登录`, false, redact(error.message, secrets), null, true);
      report.preflight.blockers.push({ ...roleReport.login, restore: '检查预览地址、账号权限和登录态后重新运行。' });
      if (cdp) cdp.close();
      continue;
    }
    for (const page of config.pages || []) {
      const expected = role.pages?.[page.id] || 'allow';
      const pageReport = { pageId: page.id, label: page.label, expected, viewports: [] };
      roleReport.pages.push(pageReport);
      for (const viewport of config.viewports || []) {
        await cdp.setViewport(viewport);
        await cdp.evaluate(`window.scrollTo(0, 0)`).catch(() => {});
        await cdp.navigate(`${preview.replace(/\/+$/, '')}${routeFor(page, hmiId)}`);
        await sleep(900);
        const pathNow = await cdp.evaluate('location.pathname').catch(() => '');
        const routeAllowed = !pathNow.includes('/login') && (expected === 'allow' ? pathNow.includes(page.path.split('${HMI_ID}')[0]) || page.id === 'overview' : !pathNow.startsWith('/studio/hmi'));
        await cdp.evaluate(`window.scrollTo(0, 0)`).catch(() => {});
        await sleep(250);
        await cdp.evaluate(`document.body.dataset.item3Viewport = ${JSON.stringify(`${viewport.width}x${viewport.height}`)}`).catch(() => {});
        const measured = await cdp.evaluate(buildVisualExpression({ ...config, requiredSelectors: page.requiredSelectors || [] }, role.id)).catch((error) => ({ error: error.message, required: [], overflow: { horizontal: true }, edgeOverflow: [{ error: error.message }], scrollContainers: [{ error: error.message }], allScrollContainers: [{ error: error.message }], sidebarContainers: [{ error: error.message }], contentContainers: [{ error: error.message }], truncated: [], obstructed: [], spacing: { consistent: false, headerAtTop: false, sidebarInViewport: false }, tableHeaders: { pass: false, invalid: [{ error: error.message }] }, terminology: { pass: false, hits: [{ error: error.message }] }, mainlineMenus: { pass: false, results: { runtime: { pass: false, error: error.message } } }, listRows: { pass: false, invalidCursor: [{ error: error.message }], invalidClickable: [{ error: error.message }] } }));
        const visual = evaluateVisual(measured);
        const securityMeasured = await cdp.evaluate(buildSecurityExpression(role, config)).catch((error) => ({ dataAuth: false, scopeObserved: false, readonlyWriteBlocked: false, error: error.message }));
        const routeCheck = makeCheck('permission-route', '路由权限', routeAllowed, `期望=${expected}, 实测路由=${pathNow}`);
        const securityChecks = [
          makeCheck('data-auth', 'data.auth 会话存在', securityMeasured.dataAuth, JSON.stringify({ dataAuth: securityMeasured.dataAuth })),
          makeCheck('scope-isolation', 'customerId/siteId 范围隔离上下文', securityMeasured.scopeObserved, JSON.stringify({ scopeObserved: securityMeasured.scopeObserved })),
          makeCheck('readonly-write-reject', '只读写拒绝', securityMeasured.readonlyWriteBlocked, JSON.stringify({ visibleWriteControls: securityMeasured.visibleWriteControls || [] }))
        ];
        const allChecks = [routeCheck, ...visual.checks, ...securityChecks];
        let pass = routeAllowed && visual.pass;
        const outFile = path.join(afterRoot, role.id, page.id, `${viewport.width}x${viewport.height}.png`);
        fs.mkdirSync(path.dirname(outFile), { recursive: true });
        let afterSha = null;
        try { fs.writeFileSync(outFile, await cdp.screenshot()); afterSha = sha256(outFile); } catch (error) { allChecks.push(makeCheck('screenshot', '截图归档', false, error.message)); }
        const beforeFile = path.join(beforeRoot, role.id, page.id, `${viewport.width}x${viewport.height}.png`);
        const beforeExists = fs.existsSync(beforeFile);
        const beforeSha = beforeExists ? sha256(beforeFile) : null;
        const archiveCheck = makeCheck('before-after-archive', '改前/改后截图归档', beforeExists && Boolean(afterSha), beforeExists ? `before=${safeRel(beforeFile)}, after=${safeRel(outFile)}` : `缺少改前基线 ${safeRel(beforeFile)}，恢复条件：提供 --before-dir 基线目录后重跑`, beforeExists ? { before: safeRel(beforeFile), after: safeRel(outFile), beforeSha256: beforeSha, afterSha256: afterSha } : null);
        allChecks.push(archiveCheck);
        pass = pass && allChecks.every((check) => check.pass);
        pageReport.viewports.push({ viewport, path: pathNow, pass, checks: allChecks, measured, evidence: { before: beforeExists ? safeRel(beforeFile) : null, after: safeRel(outFile), beforeSha256: beforeSha, afterSha256: afterSha } });
      }
    }
    const trendPath = config.security?.trendPath;
    if (trendPath && (config.security?.readonlyRoleIds || []).includes(role.id)) {
      const trendRequestPath = trendPath.endsWith('/') ? trendPath : `${trendPath}/`;
      const trendUrl = `${preview.replace(/\/+$/, '')}${trendRequestPath}`;
      // Probe the production route before browser navigation. A real HTTP 404
      // is an explicit production rejection. Transport failures stay evidence
      // only, then the existing browser route/body check decides the result.
      const trendHttp = await request(trendUrl);
      const httpStatus = trendHttp.status || 0;
      await cdp.navigate(trendUrl);
      await sleep(700);
      const trendRoute = await cdp.evaluate('location.pathname').catch(() => '');
      const trendBody = await cdp.evaluate('document.body.innerText || ""').catch(() => '');
      const trendResult = evaluateTrendProductionReject({ httpStatus, trendRoute, trendBody, trendPath, httpDetail: trendHttp.detail });
      roleReport.security = roleReport.security || [];
      roleReport.security.push(makeCheck('trend-production-reject', 'Trend 生产拒绝', trendResult.pass, trendResult.detail, { url: trendUrl, ...trendResult }));
    }
    cdp.close();
  }
  report.secretsRedacted = true;
}

function summarize(report) {
  const runtime = [];
  for (const role of report.roles) for (const page of role.pages || []) for (const item of page.viewports || []) runtime.push(item);
  const allChecks = [...report.preflight.checks, ...report.roles.flatMap((r) => [r.login, ...(r.security || []), ...(r.pages || []).flatMap((p) => (p.viewports || []).flatMap((v) => v.checks || []))])].filter(Boolean);
  const failures = allChecks.filter((c) => c.status === 'FAIL');
  const blocked = report.preflight.blockers.length > 0;
  report.summary = { total: allChecks.length, passed: allChecks.length - failures.length, failed: failures.length, runtimeCases: runtime.length, runtimePassed: runtime.filter((x) => x.pass).length, blockers: report.preflight.blockers.length };
  report.status = blocked ? 'blocked' : failures.length ? 'fail' : 'pass';
  report.failures = failures.map((failure) => ({ id: failure.id, label: failure.label, detail: failure.detail, evidence: failure.evidence || null }));
  return report;
}

function writeReport(report, out, secrets) {
  fs.mkdirSync(out, { recursive: true });
  const jsonPath = path.join(out, 'item3-visual-gate.json');
  fs.writeFileSync(jsonPath, redact(JSON.stringify(report, null, 2), secrets) + '\n', 'utf8');
  const lines = [
    '# Item 3 视觉门禁结果', '',
    `- 状态：**${report.status.toUpperCase()}**`,
    `- 目标 URL：${report.target?.url || 'missing'}（allowLocalFallback=${report.target?.allowLocalFallback === true ? 'true' : 'false'}）`,
    `- 运行时用例：${report.summary.runtimePassed}/${report.summary.runtimeCases} PASS`,
    `- 预检阻塞：${report.summary.blockers}`,
    `- 安全断言：${(report.securityAssertions || []).join('、')}`,
    '', '## DOM/CSS 四类断言',
  ];
  const runtimeChecks = report.roles.flatMap((role) => (role.pages || []).flatMap((page) => (page.viewports || []).flatMap((item) => item.checks || [])));
  const assertionGroups = [
    ['table-header-background', '表格表头背景色'],
    ['forbidden-terms', '页面可见文本术语红线'],
    ['mainline-menus', '企业侧/项目侧 5+5 主线菜单与白话命名'],
    ['list-row-clickable', '列表行 cursor:pointer 与整行可点击'],
  ];
  for (const [suffix, label] of assertionGroups) {
    const matches = runtimeChecks.filter((item) => suffix === 'mainline-menus' ? item.id.endsWith('-mainline-menus') || item.id === 'role-mainline-menus' : item.id === suffix);
    const passed = matches.filter((item) => item.pass).length;
    lines.push(`- ${label}：${matches.length ? `${passed}/${matches.length} PASS` : '未采集'}`);
  }
  const trendChecks = report.roles.flatMap((role) => role.security || []).filter((item) => item.id === 'trend-production-reject');
  const studioRouteChecks = report.roles.flatMap((role) => (role.pages || []).filter((page) => page.pageId === 'studio').flatMap((page) => (page.viewports || []).flatMap((item) => (item.checks || []).filter((check) => check.id === 'permission-route'))));
  const overflowChecks = runtimeChecks.filter((item) => item.id === 'overflow');
  const scrollChecks = runtimeChecks.filter((item) => item.id === 'single-scroll');
  lines.push('', '## 运行护栏与残留问题');
  lines.push(`- Trend 生产拒绝：${trendChecks.length ? `${trendChecks.filter((item) => item.pass).length}/${trendChecks.length} PASS` : '未采集'}`);
  lines.push(`- studio 拦截路由：${studioRouteChecks.length ? `${studioRouteChecks.filter((item) => item.pass).length}/${studioRouteChecks.length} PASS` : '未采集'}`);
  lines.push(`- overflow：${overflowChecks.length ? `${overflowChecks.filter((item) => item.pass).length}/${overflowChecks.length} PASS` : '未采集'}`);
  lines.push(`- single-scroll：${scrollChecks.length ? `${scrollChecks.filter((item) => item.pass).length}/${scrollChecks.length} PASS` : '未采集'}`);
  const residual = (report.failures || []).map((failure) => `${failure.id}: ${failure.detail || ''}`);
  lines.push(`- 残留失败样本：${residual.length ? residual.join('、') : '无'}`);
  lines.push('', '## 顶层菜单实测');
  for (const role of report.roles) for (const page of role.pages || []) for (const item of page.viewports || []) {
    const menuResults = item.measured?.mainlineMenus?.results || {};
    for (const [scope, result] of Object.entries(menuResults)) lines.push(`- ${role.roleId}/${page.pageId}/${item.viewport.width} ${scope} expected=${result.expectedCount ?? 5} actual=${result.actualCount ?? result.visibleCount ?? 0} labels=${JSON.stringify(result.actualLabels || result.labels || [])} missing=${JSON.stringify(result.missingLabels || [])} extra=${JSON.stringify(result.extraLabels || [])}`);
  }
  lines.push('', '## 单滚动证据');
  for (const role of report.roles) for (const page of role.pages || []) for (const item of page.viewports || []) {
    const measured = item.measured || {};
    lines.push(`- ${role.roleId}/${page.pageId}/${item.viewport.width} sidebarContainers=${JSON.stringify(measured.sidebarContainers || [])} contentContainers=${JSON.stringify(measured.contentContainers || [])}`);
  }
  lines.push('', '## 证据路径');
  for (const role of report.roles) for (const page of role.pages || []) for (const item of page.viewports || []) lines.push(`- ${role.roleId}/${page.pageId}/${item.viewport.width}px viewport=${item.viewport.width}x${item.viewport.height} after=${item.evidence?.after || 'missing'} before=${item.evidence?.before || 'missing'}`);
  if (report.preflight.blockers.length) { lines.push('', '## 阻塞原因与恢复条件'); for (const blocker of report.preflight.blockers) lines.push(`- ${blocker.label}: ${blocker.detail}。恢复条件：${blocker.restore || '补齐输入后重跑。'}`); }
  fs.writeFileSync(path.join(out, 'item3-visual-gate.md'), redact(lines.join('\n') + '\n', secrets), 'utf8');
  return jsonPath;
}

async function main() {
  const configPath = path.resolve(flag('config', DEFAULT_CONFIG));
  const out = path.resolve(flag('out', path.join(REPO_ROOT, 'reports', `item3-visual-${Date.now()}`)));
  const options = { app: flag('app', ''), out, beforeDir: flag('before-dir', ''), afterDir: flag('after-dir', ''), blueprint: flag('blueprint', ''), refactorNodes: flag('refactor-nodes', ''), chrome: flag('chrome', ''), hmi: flag('hmi', ''), cdpPort: flag('cdp-port', '9490'), dryRun: hasFlag('dry-run'), contract: hasFlag('contract') };
  if (!fs.existsSync(configPath)) throw new Error(`缺少运行时矩阵配置: ${configPath}`);
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  const env = mergeEnv();
  const secrets = (config.roles || []).flatMap((r) => [pick(env, r.passEnv).value]).filter(Boolean);
  const report = { generatedAt: now(), securityAssertions: config.security?.requiredAssertions || [], target: { url: options.app || env.PREVIEW_URL || config.preconditions?.previewAddress?.default || config.target?.url || 'https://43.143.117.44', allowLocalFallback: false }, config: safeRel(configPath), mode: options.contract ? 'contract' : options.dryRun ? 'dry-run' : 'runtime', status: 'blocked', preflight: { checks: [], blockers: [] }, roles: [] };
  if (!Array.isArray(config.viewports) || config.viewports.map((v) => v.width).join(',') !== '1600,1280,1024,768') {
    report.preflight.blockers.push({ id: 'viewports', label: '四断点配置', detail: '必须包含 1600x900/1280x800/1024x768/768x1024', restore: '修正 runtime-matrix.json 后重跑。' });
  }
  const preflightResult = preflight(config, env, options);
  report.preflight.checks.push(...preflightResult.checks);
  report.preflight.blockers.push(...preflightResult.blockers);
  if (!options.contract && !options.dryRun) await run(options, config, env, preflightResult, report);
  summarize(report);
  const jsonPath = writeReport(report, out, secrets);
  console.log(JSON.stringify({ status: report.status, report: safeRel(jsonPath), blockers: report.preflight.blockers.map((b) => b.detail), summary: report.summary }, null, 2));
  if (options.contract || options.dryRun) process.exit(0);
  process.exit(report.status === 'pass' ? 0 : report.status === 'blocked' ? 2 : 1);
}
main().catch((error) => { console.error(`[item3-visual-gate] ${error.stack || error.message}`); cleanup(); process.exit(2); });
