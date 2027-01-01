#!/usr/bin/env node
/**
 * 把 3d-ngx 部署到 `https://<host>/ngx/`（2026-12-04）。
 *
 * <h2>最终链路</h2>
 *
 * ```
 * 浏览器 ──► gateway (nginx, 容器)
 *              ├── /ngx/           → energy-static 容器（静态直出）
 *              ├── /models/ 等     → energy-static 容器（原有，不受影响）
 *              ├── /               → guard-server（Angular ui-ngx）
 *              └── /api/           → guard-server
 * ```
 *
 * <h2>为什么静态不放 guard-server</h2>
 *
 * <p>3d-ngx 是纯前端 SPA，静态文件和应用服务没有关系。放进 jar 的代价：
 * 交付包大一倍、每次换模型要重打整包、静态请求占用 Java 线程。
 * 客户明确要求走 nginx 代理，guard-server 只提供 `/api`。
 *
 * <h2>为什么 dist 挂在 /srv/ngx 而不是 html/ngx</h2>
 *
 * <p>energy-static 的 `public` 是只读挂载（`html:ro`），
 * docker 不能在只读挂载的子路径上创建挂载点，报
 * `read-only file system: unknown`。挂到容器内独立路径 `/srv/ngx`
 * 再让 `root /srv` 对齐，绕开这个限制。
 *
 * <h2>这里为什么用「行级插入 + 行数校验」</h2>
 *
 * <p>上一版脚本用 python 读全文、拼接、写回，把 279 行的生产配置写成了 132 行
 * （读取环节出问题时 `write(src)` 就是截断）。本版按行插入，并在前后断言
 * 行数差额，任何偏差都中止且**不写文件**。
 *
 * <h2>用法</h2>
 * ```
 * node scripts/deploy-ngx.mjs              # dry-run
 * node scripts/deploy-ngx.mjs --apply
 * ```
 */

import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import https from "node:https";

const SSH_KEY = process.env.GUARD_SSH_KEY || `${process.env.HOME}/.ssh/guard-ops`;
const SSH_TARGET = process.env.GUARD_SSH_TARGET || "ubuntu@43.143.117.44";

/** dist 产物落地位置（宿主机）。 */
const REMOTE_DIST = "/opt/demo-app/3d-ngx/dist";
/** energy-static 的自定义配置（宿主机）。 */
const REMOTE_CONF = "/opt/demo-app/3d-ngx/nginx/default.conf";
/** gateway 的主配置。 */
// energy-gateway 当前实际挂载的是 energy.conf。http.d/energy.conf 是历史模板，
// 修改它不会影响正在运行的容器，所以默认必须指向生效挂载文件。
const GATEWAY_CONF =
  process.env.GUARD_GATEWAY_CONF || "/opt/energy-app/nginx/energy.conf";

const DIST = new URL("../apps/web/dist/", import.meta.url).pathname;

const APPLY = process.argv.includes("--apply");
const CONFIG_ONLY = process.argv.includes("--config-only");
const DRY = !APPLY;


const SSH_OPTS = [
  "-F", "/dev/null",
  ...(existsSync(SSH_KEY) ? ["-i", SSH_KEY, "-o", "IdentitiesOnly=yes"] : []),
  "-o", "IPQoS=none",
  "-o", "UserKnownHostsFile=/tmp/guard_known_hosts",
  "-o", "ControlMaster=auto",
  "-o", "ControlPath=/tmp/guard-cm-%C",
  "-o", "ControlPersist=300",
  "-o", "ConnectTimeout=20",
  "-o", "StrictHostKeyChecking=no",
  "-o", "ServerAliveInterval=15",
];

/** 交付环境 sshd 在高负载下会间歇拒连（实测），重试是必须的。 */
function ssh(script, { retries = 8, label = "ssh" } = {}) {
  let last;
  for (let i = 1; i <= retries; i++) {
    try {
      return execFileSync("ssh", [...SSH_OPTS, SSH_TARGET, "bash -s"], {
        input: script, encoding: "utf8", maxBuffer: 32 * 1024 * 1024,
      });
    } catch (err) {
      last = err;
      if (i < retries) {
        process.stderr.write(`[deploy] ${label} 第 ${i} 次失败，重试…\n`);
        execFileSync("sleep", [String(Math.min(2 + i * 2, 10))]);
      }
    }
  }
  throw last;
}

/**
 * 分片断点续传（48KB/片 + 远端 SHA256 完整性校验）：
 * 跨境链路对单次 MB 级突发 SSH 流会触发 QoS/PMTU RST（Connection closed by remote host），
 * 而 48KB 小包 100% 稳定通过。即便某一片偶发闪断也只重传该分片，进度永不归零。
 */
function scp(local, remote, { retries = 8 } = {}) {
  const payload = readFileSync(local);
  const expectedSha = createHash("sha256").update(payload).digest("hex");
  const CHUNK = 48 * 1024;
  const total = Math.max(1, Math.ceil(payload.length / CHUNK));
  const partPrefix = `${remote}.part`;

  console.log(`[deploy] 分片上传 ${(payload.length / 1024).toFixed(0)} KB（共 ${total} 片 × 48KB）…`);
  for (let idx = 0; idx < total; idx++) {
    const slice = payload.subarray(idx * CHUNK, Math.min((idx + 1) * CHUNK, payload.length));
    const partPath = `${partPrefix}.${String(idx).padStart(4, "0")}`;
    let last;
    let ok = false;
    for (let attempt = 1; attempt <= retries; attempt++) {
      try {
        execFileSync("ssh", [...SSH_OPTS, SSH_TARGET, `cat > '${partPath}'`], {
          input: slice,
          maxBuffer: 16 * 1024 * 1024,
          stdio: ["pipe", "pipe", "pipe"],
        });
        ok = true;
        break;
      } catch (err) {
        last = err;
        if (attempt < retries) {
          process.stderr.write(`\n[deploy] 分片 ${idx + 1}/${total} 第 ${attempt} 次闪断，续传该片…\n`);
          execFileSync("sleep", [String(Math.min(1 + attempt * 2, 8))]);
        }
      }
    }
    if (!ok) throw last;
    if ((idx + 1) % 6 === 0 || idx + 1 === total) {
      process.stdout.write(`  进度: ${idx + 1}/${total}\n`);
    }
  }

  const remoteSha = ssh(
    `set -e; cat '${partPrefix}'.* > '${remote}'; rm -f '${partPrefix}'.*; sha256sum '${remote}' | awk '{print $1}'`,
    { label: "合并校验" },
  ).trim().split(/\s+/).pop();

  if (remoteSha !== expectedSha) {
    throw new Error(`远端 SHA256 校验不一致: 期望 ${expectedSha}，实际 ${remoteSha}`);
  }
  console.log(`[deploy] ✓ 分片合并与 SHA256 校验通过 (${expectedSha.slice(0, 12)}…)`);
}

/* ────────────────── 1. 本地产物 ────────────────── */

function headHttpStatus(url) {
  return new Promise((resolve, reject) => {
    const req = https.request(url, { method: "HEAD", timeout: 10000 }, (res) => {
      res.resume();
      resolve(res.statusCode || 0);
    });
    req.on("timeout", () => req.destroy(new Error(`HEAD 请求超时: ${url}`)));
    req.on("error", reject);
    req.end();
  });
}

function ensureFreshBuildIfNeeded() {
  const rootDir = new URL("..", import.meta.url).pathname;
  const indexHtml = `${DIST}index.html`;
  const distTwin = `${DIST}twin-visual-v3.html`;
  const pubTwin = `${rootDir}apps/web/public/twin-visual-v3.html`;
  const pubBridge = `${rootDir}apps/web/public/twin-api-bridge-v3.js`;
  const hostTsx = `${rootDir}apps/web/src/features/scene-runtime/Original3dVisualHost.tsx`;

  let needBuild = !existsSync(indexHtml) || !existsSync(distTwin);
  let reason = needBuild ? "dist 产物尚未构建" : "";

  if (!needBuild && existsSync(hostTsx)) {
    const revMatch = /const\s+engineRev\s*=\s*"([^"]+)"/.exec(readFileSync(hostTsx, "utf8"));
    const expectedRev = revMatch?.[1] || "";
    const distTwinTxt = readFileSync(distTwin, "utf8");
    if (expectedRev && !distTwinTxt.includes(expectedRev)) {
      needBuild = true;
      reason = `dist/twin-visual-v3.html 版本未同步至 ${expectedRev}`;
    }
  }
  if (!needBuild) {
    const distMtime = Math.min(statSync(indexHtml).mtimeMs, statSync(distTwin).mtimeMs);
    for (const srcFile of [pubTwin, pubBridge, hostTsx]) {
      if (existsSync(srcFile) && statSync(srcFile).mtimeMs > distMtime + 500) {
        needBuild = true;
        reason = `${path.basename(srcFile)} 比当前 dist 更新`;
        break;
      }
    }
  }
  if (!needBuild) return;

  console.log(`[deploy] 检测到 ${reason}，自动执行生产构建刷新 dist…`);
  const cosEnvFile = process.env.GUARD_COS_ENV_FILE || path.join(os.homedir(), ".config", "guard-cos.env");
  const prevWasCos = existsSync(indexHtml) && /\.cos\.[^"'\s]+\.myqcloud\.com\/ngx\/assets\//i.test(readFileSync(indexHtml, "utf8"));
  const useCos = Boolean(process.env.COS_PUBLIC_BASE || process.env.VITE_ASSET_BASE || prevWasCos || existsSync(cosEnvFile));
  const nodeBinDir = path.dirname(process.execPath);
  const childEnv = {
    ...process.env,
    PATH: `${nodeBinDir}:/opt/homebrew/bin:/usr/local/bin:${os.homedir()}/.local/node/bin:/tmp/pnpm-standalone/node_modules/.bin:${process.env.PATH || ""}`,
  };
  if (useCos) {
    execFileSync("pnpm", ["build:cos"], { cwd: rootDir, stdio: "inherit", env: childEnv });
    if (!DRY) {
      execFileSync("pnpm", ["sync:cos:apply"], { cwd: rootDir, stdio: "inherit", env: childEnv });
    }
  } else {
    execFileSync("pnpm", ["build"], { cwd: rootDir, stdio: "inherit", env: childEnv });
  }
}

async function checkLocal() {
  ensureFreshBuildIfNeeded();
  const indexHtml = `${DIST}index.html`;
  if (!existsSync(indexHtml)) {
    throw new Error(`产物不存在：${indexHtml}\n先跑：pnpm build`);
  }
  const html = readFileSync(indexHtml, "utf8");
  /*
   * base 必须是 /ngx/（或 COS 加速模式下的 https://<bucket>.cos.<region>.myqcloud.com/ngx/assets/）
   * —— 这是唯一能从构建侧毁掉整个部署的错误。
   *
   * 忘了加 base 时，产物引用的是 `/assets/index-xxx.js`；部署后浏览器会去
   * 根路径找，那里是 Angular 的 assets，结果是 404 或加载到错的 JS，
   * 页面只表现成白屏，日志里什么都没有。
   */
  const cosEntryMatch =
    html.match(/"(https:\/\/[^"'\s]+\.cos\.[^"'\s]+\.myqcloud\.com\/ngx\/assets\/index-[^"'\s]+\.js)"/i) ||
    html.match(/"(https:\/\/[^"'\s]+\.cos\.[^"'\s]+\.myqcloud\.com\/ngx\/assets\/[^"'\s]+\.js)"/i);
  const hasLocalAssets = html.includes('"/ngx/assets/');

  if (!hasLocalAssets && !cosEntryMatch) {
    throw new Error(
      "产物里的资源路径既不是 /ngx/assets/ 也不是 COS /ngx/assets/ —— 构建时 base 没生效。\n" +
        `检查 apps/web/vite.config.ts 的 base。index.html 开头：\n${html.slice(0, 400)}`,
    );
  }

  if (cosEntryMatch) {
    const entryUrl = cosEntryMatch[1];
    const status = await headHttpStatus(entryUrl).catch(() => 0);
    if (status !== 200) {
      console.warn(`[deploy] ! COS 桶未开放匿名公共读（HEAD ${entryUrl} -> HTTP ${status}），自动回退为服务器同源 /ngx/ 构建以防白屏…`);
      const rootDir = new URL("..", import.meta.url).pathname;
      const nodeBinDir = path.dirname(process.execPath);
      const cleanEnv = {
        ...process.env,
        COS_PUBLIC_BASE: "",
        VITE_ASSET_BASE: "",
        PATH: `${nodeBinDir}:/opt/homebrew/bin:/usr/local/bin:${os.homedir()}/.local/node/bin:/tmp/pnpm-standalone/node_modules/.bin:${process.env.PATH || ""}`,
      };
      execFileSync("pnpm", ["build"], { cwd: rootDir, stdio: "inherit", env: cleanEnv });
      const rebuiltHtml = readFileSync(indexHtml, "utf8");
      if (!rebuiltHtml.includes('"/ngx/assets/')) {
        throw new Error("回退同源 /ngx/ 构建后 index.html 仍未指向 /ngx/assets/");
      }
      console.log("[deploy] ✓ 已自动回退为同源直出模式（base = /ngx/）");
    } else {
      console.log(`[deploy] ✓ 本地产物检查通过（COS 加速模式，HEAD ${entryUrl} -> 200）`);
    }
  } else {
    console.log("[deploy] ✓ 本地产物检查通过（base = /ngx/）");
  }
}

/* ────────────────── 2. 上传 dist ────────────────── */

function uploadDist() {
  const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
  const pack = `/tmp/ngx-dist-${stamp}.tgz`;

  console.log(`[deploy] 打包产物 → ${pack}`);
  /*
   * COPYFILE_DISABLE=1：macOS 的 bsdtar 会为每个文件生成 `._*` 伴生文件，
   * 服务器上表现为一堆垃圾（上一轮静态同步清出过 244 个）。
   */
  execFileSync(
    "tar",
    [
      "--exclude=models",
      "--exclude=sites",
      "--exclude=docs",
      "--exclude=template-packs",
      "--exclude=.DS_Store",
      "-czf",
      pack,
      "-C",
      DIST,
      ".",
    ],
    {
      env: { ...process.env, COPYFILE_DISABLE: "1" },
      stdio: "pipe",
    },
  );
  scp(pack, pack);

  if (DRY) {
    console.log(`[deploy] dry-run：已上传 ${pack}，不落盘。`);
    execFileSync("rm", ["-f", pack]);
    return;
  }

  console.log(`[deploy] 解压到 ${REMOTE_DIST}`);
  const out = ssh(
    `
set -e
TARGET="${REMOTE_DIST}"
PUBLIC_DIR="/opt/demo-app/3d-ngx/apps/web/public"
mkdir -p "$TARGET"
rm -rf "\${TARGET:?}"/*
tar xzf "${pack}" -C "$TARGET"
chmod -R u+rwX,go+rX "$TARGET"
rm -f "${pack}"
# 清理已下线的双份副本与废弃图标目录（防止宿主机 public 或历史 dist 残留）
rm -rf "$TARGET/twin-engine.html" "$TARGET/twin-engine.html.gz" \\
       "$TARGET/twin-api-bridge.js" "$TARGET/twin-api-bridge.js.gz" \\
       "$TARGET/energy-glyph" \\
       "$PUBLIC_DIR/twin-engine.html" "$PUBLIC_DIR/twin-engine.html.gz" \\
       "$PUBLIC_DIR/twin-api-bridge.js" "$PUBLIC_DIR/twin-api-bridge.js.gz" \\
       "$PUBLIC_DIR/energy-glyph"
for sub in models sites docs template-packs; do
  if [ -d "$PUBLIC_DIR/$sub" ]; then
    cp -al "$PUBLIC_DIR/$sub" "$TARGET/$sub"
  fi
done
sudo chmod -R a+rX "$TARGET" "$PUBLIC_DIR" 2>/dev/null || chmod -R u+rwX,go+rX "$TARGET" "$PUBLIC_DIR"
echo "  文件数: $(find "$TARGET" -type f | wc -l)"
echo "  大小: $(du -sh "$TARGET" | cut -f1)"
test -f "$TARGET/index.html" && echo "  ✓ index.html 就位"
`,
    { label: "解压" },
  );
  console.log(out.trim());
  execFileSync("rm", ["-f", pack]);
}

/* ────────────────── 3. energy-static 的配置 ────────────────── */

const STATIC_CONF = `# energy-static 的配置（由 deploy-ngx.mjs 生成，勿手工改）
#
# 所有场景静态资源（天骄科技园 / 医院 / 平台演示中心：models / sites / docs / template-packs / seed / dictionaries）
# 统一托管在腾讯云 COS 桶（nygl-1319210296）。
# 本容器优先经 energy-server 的腾讯云 COS SigV4 流式网关拉取并在 Nginx 边缘落盘缓存（cos_static），
# 当 energy-server 滚动重启瞬间自动回退本地兜底目录，实现零 403、零 404、零白屏。

proxy_cache_path /var/cache/nginx/cos_static levels=1:2 keys_zone=cos_static:16m max_size=3g inactive=7d use_temp_path=off;

server {
    listen       80;
    listen  [::]:80;
    server_name  localhost;

    gzip on;
    gzip_static on;
    gzip_vary on;
    gzip_proxied any;
    gzip_min_length 1024;
    gzip_comp_level 5;
    gzip_types
        text/plain text/css text/xml text/javascript
        application/json application/javascript application/xml
        image/svg+xml model/gltf-binary application/octet-stream;

    # ── 腾讯云 COS 统一静态资源网关（含 /ngx/ 前缀与根路径双入口，Nginx 边缘缓存加速） ──
    location ~ ^/ngx/(models|sites|docs|template-packs|seed|dictionaries)/(.+)$ {
        rewrite ^/ngx/(models|sites|docs|template-packs|seed|dictionaries)/(.+)$ /api/noauth/energy/cos-static/$1/$2 break;
        proxy_pass http://energy-server:8090;
        proxy_http_version 1.1;
        proxy_set_header Host $http_host;
        proxy_cache cos_static;
        proxy_cache_key "$scheme$proxy_host$uri";
        proxy_cache_valid 200 206 7d;
        proxy_cache_use_stale error timeout updating http_500 http_502 http_503 http_504;
        proxy_cache_lock on;
        proxy_cache_lock_timeout 60s;
        proxy_read_timeout 300s;
        proxy_buffering on;
        add_header X-Guard-Cos-Cache $upstream_cache_status always;
        proxy_intercept_errors on;
        error_page 301 302 307 = @follow_cos_redirect;
        error_page 404 500 502 503 504 = @local_ngx_static_fallback;
    }

    location ~ ^/(models|sites|docs|template-packs|seed|dictionaries)/(.+)$ {
        rewrite ^/(models|sites|docs|template-packs|seed|dictionaries)/(.+)$ /api/noauth/energy/cos-static/$1/$2 break;
        proxy_pass http://energy-server:8090;
        proxy_http_version 1.1;
        proxy_set_header Host $http_host;
        proxy_cache cos_static;
        proxy_cache_key "$scheme$proxy_host$uri";
        proxy_cache_valid 200 206 7d;
        proxy_cache_use_stale error timeout updating http_500 http_502 http_503 http_504;
        proxy_cache_lock on;
        proxy_cache_lock_timeout 60s;
        proxy_read_timeout 300s;
        proxy_buffering on;
        add_header X-Guard-Cos-Cache $upstream_cache_status always;
        proxy_intercept_errors on;
        error_page 301 302 307 = @follow_cos_redirect;
        error_page 404 500 502 503 504 = @local_root_static_fallback;
    }

    location @follow_cos_redirect {
        resolver 127.0.0.11 valid=300s ipv6=off;
        set $saved_redirect_location "$upstream_http_location";
        proxy_pass $saved_redirect_location;
        proxy_ssl_server_name on;
        proxy_set_header Host nygl-1319210296.cos.ap-shanghai.myqcloud.com;
        proxy_hide_header x-cos-request-id;
        proxy_cache cos_static;
        proxy_cache_key "$scheme$request_uri";
        proxy_cache_valid 200 206 7d;
        proxy_cache_use_stale error timeout updating http_500 http_502 http_503 http_504;
        proxy_buffering on;
        add_header X-Guard-Cos-Cache $upstream_cache_status always;
    }

    location = /ngx/seed/tb-visual-seed.json {
        root /srv;
        etag on;
        gzip_static on;
        add_header Cache-Control "public, max-age=60";
    }

    location @local_ngx_static_fallback {
        root /srv;
        gzip_static on;
        try_files $uri =404;
    }

    location @local_root_static_fallback {
        root /usr/share/nginx/html;
        gzip_static on;
        try_files $uri =404;
    }

    location / {
        root   /usr/share/nginx/html;
        gzip_static on;
        index  index.html index.htm;
    }

    # 构建产物文件名带内容哈希，可长缓存
    location ^~ /ngx/assets/ {
        root /srv;
        gzip_static on;
        expires 1y;
        add_header Cache-Control "public, immutable";
    }

    # 3D 运行时主引擎与 API 桥接：URL 均携带 ?_v= 版本戳，开启 ETag + 1 小时缓存与 .gz 预压缩直出
    location = /ngx/twin-visual-v3.html {
        root /srv;
        etag on;
        gzip_static on;
        add_header Cache-Control "public, max-age=3600";
    }

    location = /ngx/twin-api-bridge-v3.js {
        root /srv;
        etag on;
        gzip_static on;
        add_header Cache-Control "public, max-age=3600";
    }

    # 兼容旧分享链接：重定向 twin-engine.html -> twin-visual-v3.html
    location = /ngx/twin-engine.html {
        return 301 /ngx/twin-visual-v3.html$is_args$args;
    }

    # 3d-ngx：createBrowserRouter（history 模式），深链接必须回退到 index.html
    # 注意：此处不能加 ^~，否则会屏蔽上方 location ~ ^/ngx/(models|sites|...)/ COS 网关正则
    location /ngx/ {
        root /srv;
        try_files $uri $uri/index.html /ngx/index.html;
    }

    error_page   500 502 503 504  /50x.html;
    location = /50x.html {
        root   /usr/share/nginx/html;
    }
}
`;

function ensurePrecompressedAssets() {
  if (DRY) {
    console.log("[deploy] dry-run：将在服务端预压缩 GLB 与 JS/CSS 资产（未执行）");
    return;
  }
  const out = ssh(
    `
set -e
PUBLIC_DIR="/opt/demo-app/3d-ngx/apps/web/public"
TARGET="${REMOTE_DIST}"
count=0
for f in "$PUBLIC_DIR"/models/*.glb "$PUBLIC_DIR"/models/*.ply \\
         "$TARGET"/twin-visual-v3.html "$TARGET"/twin-api-bridge-v3.js \\
         "$TARGET"/seed/*.json "$TARGET"/assets/*.js "$TARGET"/assets/*.css; do
  [ -f "$f" ] || continue
  size=$(wc -c < "$f")
  [ "$size" -ge 4096 ] || continue
  if [ ! -f "$f.gz" ] || [ "$f" -nt "$f.gz" ]; then
    gzip -c -6 "$f" > "$f.gz"
    touch -r "$f" "$f.gz"
    count=$((count + 1))
  fi
done
mkdir -p "$TARGET/models"
for gz in "$PUBLIC_DIR"/models/*.gz; do
  [ -f "$gz" ] || continue
  cp -alf "$gz" "$TARGET/models/$(basename "$gz")"
done
if [ -f "$TARGET/models/sx5h_basement_plant.glb.gz" ]; then
  raw_sz=$(du -h "$TARGET/models/sx5h_basement_plant.glb" 2>/dev/null | cut -f1)
  raw_sz="\${raw_sz:-远端已有源文件}"
  gz_sz=$(du -h "$TARGET/models/sx5h_basement_plant.glb.gz" | cut -f1)
  echo "  ✓ 预压缩就绪（新增/更新 \${count} 个 .gz，医院地下机房模型 \${raw_sz} -> \${gz_sz}）"
else
  echo "  ✓ 预压缩就绪（新增/更新 \${count} 个 .gz）"
fi
`,
    { label: "预压缩静态资产" },
  );
  console.log(out.trim());
}

function ensureStaticConfig() {
  if (DRY) {
    console.log("[deploy] dry-run：将写入 energy-static 配置（未写入）");
    return;
  }
  // 用 base64 传输，避免 heredoc 里的 $uri / 引号 / 反引号被 shell 解释
  const b64 = Buffer.from(STATIC_CONF, "utf8").toString("base64");
  const out = ssh(
    `
set -e
mkdir -p "$(dirname "${REMOTE_CONF}")"
echo '${b64}' | base64 -d > "${REMOTE_CONF}"
echo "  已写入 ${REMOTE_CONF}（$(wc -l < "${REMOTE_CONF}") 行）"
`,
    { label: "写配置" },
  );
  console.log(out.trim());
}

/* ────────────────── 4. 重建 energy-static（需要时） ────────────────── */

function ensureStaticContainer() {
  /* 挂载齐全就不动 —— 重建会中断 /models/ /sites/ 几百毫秒，能省则省。 */
  const check = ssh(
    `sudo docker inspect energy-static --format '{{range .Mounts}}{{.Source}} {{end}}' 2>/dev/null || echo "__MISSING__"`,
    { label: "检查容器" },
  ).trim();

  if (check === "__MISSING__") {
    throw new Error("energy-static 容器不存在 —— 这台机器的静态服务不是标准部署，人工确认后再跑");
  }

  const hasDist = check.includes(REMOTE_DIST);
  const hasConf = check.includes(REMOTE_CONF);

  let confSynced = true;
  if (hasDist && hasConf && !DRY) {
    const inContainer = ssh(
      `sudo docker exec energy-static grep -c "cos_static" /etc/nginx/conf.d/default.conf 2>/dev/null || echo 0`,
      { label: "核对容器内配置" },
    ).trim();
    confSynced = Number(inContainer) > 0;
  }

  if (hasDist && hasConf && confSynced) {
    if (!DRY) {
      ssh(`sudo docker exec energy-static nginx -t && sudo docker exec energy-static nginx -s reload`, { label: "重载配置" });
      console.log("[deploy] ✓ energy-static 挂载已齐全并已热重载 gzip_static 配置");
    } else {
      console.log("[deploy] ✓ energy-static 挂载已齐全，跳过重建");
    }
    return;
  }
  console.log(`[deploy] energy-static 缺少挂载：dist=${hasDist} conf=${hasConf}`);

  if (DRY) {
    console.log("[deploy] dry-run：将重建 energy-static（未执行）");
    return;
  }

  /*
   * 参数照原容器 inspect 出来，**不要改**：
   *   无宿主端口映射（只经 energy_default 网络被 gateway 反代）
   *   restart=unless-stopped
   */
  const out = ssh(
    `
set -e
sudo docker rm -f energy-static >/dev/null 2>&1 || true
sudo docker run -d --name energy-static --restart unless-stopped --network energy_default \\
  -v /opt/demo-app/3d-ngx/apps/web/public:/usr/share/nginx/html:ro \\
  -v ${REMOTE_DIST}:/srv/ngx:ro \\
  -v ${REMOTE_CONF}:/etc/nginx/conf.d/default.conf:ro \\
  nginx:1.27-alpine >/dev/null
sleep 5
sudo docker ps --filter name=energy-static --format '  {{.Names}} {{.Status}}'
sudo docker exec energy-static sh -c 'curl -s -o /dev/null -w "  容器内 /ngx/ -> %{http_code}\\n" http://127.0.0.1/ngx/'
`,
    { label: "重建容器" },
  );
  console.log(out.trim());
}

/* ────────────────── 5. gateway 的 /ngx/ 反代 ────────────────── */

function ensureGatewayLocation() {
  if (!DRY) {
    const legacySites = ssh(
      `count=$(sudo grep -F -c 'location ^~ /sites/' ${GATEWAY_CONF} 2>/dev/null || true); printf '%s' "\${count:-0}"`,
      { label: "检查 /sites/ 冲突规则" },
    ).trim();
    if (legacySites !== "0") {
      console.log("[deploy] 检测到 gateway 旧版 'location ^~ /sites/' 刷新 403 隐患，自动收敛为静态后缀匹配…");
      ssh(
        String.raw`
set -e
F="${GATEWAY_CONF}"
STAMP=$(date +%H%M%S)
sudo cp "$F" "$F.bak.sitesfix-$STAMP"
sudo python3 - "$F" <<'PY_FIX_SITES'
import re, sys
p = sys.argv[1]
src = open(p, encoding="utf-8").read()
pattern = r'    location \^~ /sites/ \{[^}]*\}(?:\s*location \^~ /docs/ \{[^}]*\})?'
repl = r"""    location ~ ^/(?:sites|docs)/.+\.(?:glb|gltf|bin|splat|ply|ktx2|hdr|exr|jpg|jpeg|png|webp|gif|svg|ico|json|pdf|mp4|woff2?)$ {
        proxy_pass http://energy_static;
        proxy_http_version 1.1;
        proxy_set_header Host              $http_host;
        proxy_set_header X-Real-IP         $remote_addr;
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_max_temp_file_size 0;
        proxy_read_timeout 3600s;
        expires 7d;
    }"""
src = re.sub(pattern, lambda _m: repl, src, count=1)
ngx_redirect = """    location = /ngx {
        return 301 /ngx/$is_args$args;
    }

    location ^~ /ngx/ {"""
if "location = /ngx {" not in src and "location ^~ /ngx/ {" in src:
    src = src.replace("    location ^~ /ngx/ {", ngx_redirect, 1)
open(p, "w", encoding="utf-8").write(src)
PY_FIX_SITES
sudo docker exec energy-gateway nginx -t 2>&1 | tail -2
sudo docker exec energy-gateway nginx -s reload 2>&1
`,
        { label: "修复 /sites/ 路由冲突" },
      );
      console.log("[deploy] ✓ 已修复 gateway /sites/ 与 /ngx 刷新路由规则并热重载");
    }
  }

  const exists = ssh(
    `count=$(sudo grep -F -c 'location ^~ /ngx/' ${GATEWAY_CONF} 2>/dev/null || true); printf '%s' "\${count:-0}"`,
    { label: "检查配置" },
  ).trim();

  if (exists !== "0") {
    console.log("[deploy] ✓ gateway 已有 /ngx/ location，跳过");
    return;
  }

  if (DRY) {
    console.log("[deploy] dry-run：将插入 /ngx/ location（未写入）");
    return;
  }

  const out = ssh(
    `
set -e
F="${GATEWAY_CONF}"
STAMP=$(date +%H%M%S)
sudo cp "$F" "$F.bak.ngx-$STAMP"
echo "  已备份 $F.bak.ngx-$STAMP"

sudo python3 - "$F" <<'PY'
import sys
path = sys.argv[1]
lines = open(path, encoding="utf-8").read().splitlines(keepends=True)
before = len(lines)

added = 0
if not any(line.strip() == "upstream energy_static {" for line in lines):
    backend = next((i for i, line in enumerate(lines)
                    if line.strip() == "upstream energy_backend {"), None)
    if backend is None:
        raise SystemExit("找不到 upstream energy_backend，拒绝写入网关配置")
    depth = 0
    backend_end = None
    for i in range(backend, len(lines)):
        depth += lines[i].count("{") - lines[i].count("}")
        if depth == 0:
            backend_end = i + 1
            break
    if backend_end is None:
        raise SystemExit("upstream energy_backend 结构不完整，拒绝写入网关配置")
    upstream = """\nupstream energy_static {
    server energy-static:80;
    keepalive 8;
}
\n"""
    lines[backend_end:backend_end] = [upstream]
    added += upstream.count("\\n")

ssl = next((i for i, l in enumerate(lines) if "listen 8443 ssl" in l or "listen 443 ssl" in l), None)
if ssl is None:
    raise SystemExit("找不到 HTTPS server 块，配置结构与预期不符")
idx = next((i for i in range(ssl, len(lines)) if lines[i].rstrip() == "    location / {"), None)
if idx is None:
    raise SystemExit("HTTPS server 块里找不到 'location / {'")

snippet = """    # ── 3d-ngx 静态站点（deploy-ngx.mjs 生成）──────────────────────
    #
    # 静态文件由 energy-static 直出，不经过 guard-server。
    # proxy_pass 不带尾部斜杠：保留 /ngx/ 前缀，energy-static 才找得到
    # /srv/ngx 下的文件。加了斜杠会改写成 /assets/x.js → 404。
    location ^~ /ngx/ {
        proxy_pass http://energy_static;
        proxy_http_version 1.1;
        proxy_set_header Host              $http_host;
        proxy_set_header X-Real-IP         $remote_addr;
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 60s;
    }

"""

lines[idx:idx] = [snippet]
added += snippet.count("\\n")
text = "".join(lines)
after = len(text.splitlines())

if "upstream energy_static" not in text or "location ^~ /ngx/" not in text:
    raise SystemExit("网关静态上游或 /ngx/ 路由未完整生成，拒绝写入")

expected = before + added
if after != expected:
    raise SystemExit(f"行数校验失败：预期 {expected}，实际 {after}，已中止且未写文件")

open(path, "w", encoding="utf-8").write(text)
print(f"  行数 {before} -> {after}（+{after - before}）")
PY

sudo docker exec energy-gateway nginx -t 2>&1 | tail -2
sudo docker exec energy-gateway nginx -s reload 2>&1
`,
    { label: "插配置" },
  );
  console.log(out.trim());
}

/* ────────────────── 6. 验证 ────────────────── */

function verify() {
  if (DRY) return;
  const js = ssh(
    `ls ${REMOTE_DIST}/assets/*.js 2>/dev/null | head -1 | xargs -n1 basename`,
    { label: "查资源" },
  ).trim();

  const out = ssh(
    `
for p in "/ngx/" "/ngx/assets/${js}" "/ngx/customers" "/ngx/studio/hmi" "/models/tianjiao.glb" "/models/sx5h_basement_plant.glb" "/ngx/models/demo_portalcam_exterior_gsplat.splat" "/"; do
  printf "  %-48s %s\n" "$p" "$(curl -skI -o /dev/null -w '%{http_code}' --max-time 15 -H 'Host: 43.143.117.44' https://127.0.0.1$p)"
done
echo "--- 内容判据 ---"
H=$(curl -sk --max-time 12 -H 'Host: 43.143.117.44' https://127.0.0.1/ngx/)
echo "  含 /ngx/assets/: $(echo "$H" | grep -Ec '"(https://[^" ]+\.cos\.[^" ]+\.myqcloud\.com)?/ngx/assets/')"
echo "  COS 资源引用数:  $(echo "$H" | grep -Ec '"https://[^" ]+\.cos\.[^" ]+\.myqcloud\.com/ngx/assets/')"
echo "  含 app-root:     $(echo "$H" | grep -c 'app-root')  （应为 0，否则是 Angular 兜底）"
`,
    { label: "验证" },
  );
  console.log(out.trim());
}

/* ────────────────── main ────────────────── */

try {
  console.log(`[deploy] 3d-ngx → ${SSH_TARGET}:${REMOTE_DIST}  ${DRY ? "(dry-run)" : CONFIG_ONLY ? "(APPLY · config-only)" : "(APPLY)"}\n`);
  const managedProduction =
    SSH_TARGET.endsWith("@43.143.117.44") || SSH_TARGET === "43.143.117.44";

  // 生产已有受管静态发布流程。资源发布由 ngx_release.py 独占，后续只做
  // 配置维护，不能再走通用 uploadDist，避免重复上传或覆盖受管发布目录。
  if (managedProduction) {
    if (SSH_TARGET !== "ubuntu@43.143.117.44") {
      throw new Error("生产静态发布使用标准 ubuntu 部署账户");
    }
    // --config-only 只维护远端 nginx 配置，不触碰静态资源发布锁。
    if (!CONFIG_ONLY) {
      const published = spawnSync("python3", [
        new URL("./ngx_release.py", import.meta.url).pathname, APPLY ? "apply" : "check",
      ], { stdio: "inherit" });
      if (published.error) throw published.error;
      if (published.status !== 0) throw new Error("受管静态资源发布未完成");
    } else {
      console.log("[deploy] ✓ --config-only：跳过受管静态资源发布");
    }
  } else if (!CONFIG_ONLY) {
    await checkLocal();
    uploadDist();
  } else {
    console.log("[deploy] ✓ --config-only：跳过重复上传 dist，仅同步压缩配置与 .gz 资产");
  }
  ensurePrecompressedAssets();
  ensureStaticConfig();
  ensureStaticContainer();
  ensureGatewayLocation();
  verify();
  console.log(DRY ? "\n[deploy] dry-run 完成。加 --apply 执行。" : "\n[deploy] ✓ 完成。");
} catch (err) {
  console.error("[deploy] 失败:", err?.message || err);
  if (err?.stderr) console.error(String(err.stderr).slice(0, 800));
  process.exit(1);
}
