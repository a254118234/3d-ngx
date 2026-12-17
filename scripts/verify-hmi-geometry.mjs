#!/usr/bin/env node
/*
 * 2D 工艺组态：合并后 vs 原版 2d-ngx 的像素级几何对比。
 *
 * 为什么需要它：2D 界面是逐像素复刻的，而 3d-ngx 的根字号是 13px（原版 16px），
 * Tailwind 的 rem 类会整体缩水 18.75%。这种偏差**不报错、不影响功能**，
 * 只能靠同视口下量 getBoundingClientRect() 才能发现。详见
 * docs/2d-hmi-editor.md 第 2.3 节与第 4.3 节。
 *
 * 用法：
 *   1) 起两个 dev server（原版 2d-ngx 在 3000；合并后 apps/web 在 5288）
 *   2) 起 Chrome 并开 CDP（登录态由你自己先在浏览器里完成，脚本不代办）：
 *        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
 *          --remote-debugging-port=9888 --user-data-dir=/tmp/hmi-geo about:blank
 *   3) node scripts/verify-hmi-geometry.mjs \
 *        --a http://127.0.0.1:5288/studio/hmi \
 *        --b http://127.0.0.1:3000/workbench
 *
 * 退出码 0 = 全部一致；1 = 有差异（逐项打印）。
 * 视口固定 1440×900 —— 换视口请两边同时改，否则对比无意义。
 */

const CDP = process.env.CDP_ENDPOINT || "http://127.0.0.1:9888";

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const URL_A = arg("a", "http://127.0.0.1:5288/studio/hmi");
const URL_B = arg("b", "http://127.0.0.1:3000/workbench");
const VIEWPORT = { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false };

/* 每个选择器取「尺寸」，不取坐标 —— 坐标受滚动和折叠影响，不稳定。 */
const TARGETS = {
  main: "main.studio",
  shell: "main.studio .canvas-shell",
  canvas: "main.studio .diagram",
  toolbar: "main.studio .studio-toolbar",
  panel: "main.studio aside.resource-panel",
};

async function connect() {
  const res = await fetch(`${CDP}/json`);
  const page = (await res.json()).find((t) => t.type === "page");
  if (!page) throw new Error(`没有可用页面，先在 Chrome 里打开一个标签页（CDP: ${CDP}）`);
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0;
  const pending = new Map();
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = () => reject(new Error(`连不上 CDP: ${CDP}`));
  });
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg.result);
      pending.delete(msg.id);
    }
  };
  const send = (method, params = {}) =>
    new Promise((resolve) => {
      id += 1;
      pending.set(id, resolve);
      ws.send(JSON.stringify({ id, method, params }));
    });
  return { ws, send };
}

function makeEval(send) {
  return async (expression) => {
    const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) {
      throw new Error(r.exceptionDetails.exception?.description?.slice(0, 300) || "evaluate failed");
    }
    return r.result.value;
  };
}

async function measure(send, evaluate, url) {
  await send("Page.navigate", { url });

  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (await evaluate("!!document.querySelector('main.studio')")) break;
    await new Promise((r) => setTimeout(r, 400));
  }
  if (!(await evaluate("!!document.querySelector('main.studio')"))) {
    throw new Error(`${url} 30 秒内没有出现 main.studio（多半是没登录，或 dev server 没起）`);
  }
  // 字体和懒加载的 CSS 到位得晚一点，等一拍再量
  await new Promise((r) => setTimeout(r, 2000));

  return evaluate(`(function(){
    var out = {};
    var targets = ${JSON.stringify(TARGETS)};
    for (var name in targets) {
      var el = document.querySelector(targets[name]);
      if (!el) { out[name] = 'MISSING'; continue; }
      var r = el.getBoundingClientRect();
      out[name] = Math.round(r.width) + 'x' + Math.round(r.height);
    }
    out.rootFont = getComputedStyle(document.documentElement).fontSize;
    out.spacing = getComputedStyle(document.documentElement).getPropertyValue('--spacing').trim();
    /* 面板按钮：零尺寸说明某个工具类没生成，是 @source 漏配的典型症状 */
    var panel = document.querySelector('main.studio aside.resource-panel');
    if (panel) {
      var btns = [].slice.call(panel.querySelectorAll('button')).filter(function(b){ return b.offsetParent !== null; });
      out.panelButtons = btns.length;
      out.zeroSizedButtons = btns.filter(function(b){ var q = b.getBoundingClientRect(); return q.width === 0 || q.height === 0; }).length;
    }
    return out;
  })()`);
}

const { ws, send } = await connect();
await send("Runtime.enable");
await send("Page.enable");
await send("Emulation.setDeviceMetricsOverride", VIEWPORT);

let failed = false;
try {
  console.log(`A = ${URL_A}`);
  const a = await measure(send, makeEval(send), URL_A);
  console.log(`B = ${URL_B}`);
  const b = await measure(send, makeEval(send), URL_B);

  /*
   * 这两项**必然不同**，不是缺陷：
   *   rootFont —— 3d 的设计系统就是 13px，2D 靠 @theme 固化绕开它（2.3）
   *   spacing  —— 一边是 px 常量、一边是 rem，等价表达
   * 所以只展示、不参与判定。
   */
  const REFERENCE = new Set(["rootFont", "spacing"]);

  console.log("\n项目              合并后(A)        原版(B)");
  for (const key of Object.keys(a)) {
    const same = a[key] === b[key];
    let mark;
    if (same) mark = "✓";
    else if (REFERENCE.has(key)) mark = "· 预期不同";
    else { mark = "✗ 不一致"; failed = true; }
    console.log(
      `${key.padEnd(18)}${String(a[key]).padEnd(17)}${String(b[key]).padEnd(12)}${mark}`,
    );
  }
  if (failed) {
    console.log("\n不一致的排查顺序：");
    console.log("  1. --spacing / --text-* 是否被固化成 px（docs/2d-hmi-editor.md 2.3）");
    console.log("  2. @theme 是否还在产物里原样输出（说明位置不对，没被 Tailwind 处理）");
    console.log("  3. main.studio 的 line-height 是否被 3d 的继承链带偏（同上 2.3）");
    console.log("  4. 面板按钮零尺寸 → 某目录没加 @source");
  } else {
    console.log("\n全部一致。");
  }
} catch (error) {
  console.error(`\n失败：${error.message}`);
  failed = true;
} finally {
  ws.close();
}

process.exit(failed ? 1 : 0);
