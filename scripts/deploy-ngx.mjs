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
 *              ├── /api/ai-studio/ → 3d-api 容器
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

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

const SSH_KEY = process.env.GUARD_SSH_KEY || `${process.env.HOME}/.ssh/guard-ops`;
const SSH_TARGET = process.env.GUARD_SSH_TARGET || "ubuntu@43.143.117.44";

/** dist 产物落地位置（宿主机）。 */
const REMOTE_DIST = "/opt/demo-app/3d-ngx/dist";
/** energy-static 的自定义配置（宿主机）。 */
const REMOTE_CONF = "/opt/demo-app/3d-ngx/nginx/default.conf";
/** gateway 的主配置。 */
const GATEWAY_CONF = "/opt/energy-app/nginx/http.d/energy.conf";

const DIST = new URL("../apps/web/dist/", import.meta.url).pathname;

const APPLY = process.argv.includes("--apply");
const DRY = !APPLY;

const SSH_OPTS = [
  "-i", SSH_KEY,
  "-o", "ConnectTimeout=20",
  "-o", "StrictHostKeyChecking=no",
  "-o", "ServerAliveInterval=15",
];

/** 交付环境 sshd 在高负载下会间歇拒连（实测），重试是必须的。 */
function ssh(script, { retries = 3, label = "ssh" } = {}) {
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
        execFileSync("sleep", ["4"]);
      }
    }
  }
  throw last;
}

function scp(local, remote, { retries = 3 } = {}) {
  let last;
  for (let i = 1; i <= retries; i++) {
    try {
      execFileSync("scp", [...SSH_OPTS, local, `${SSH_TARGET}:${remote}`], { stdio: "pipe" });
      return;
    } catch (err) {
      last = err;
      if (i < retries) {
        process.stderr.write(`[deploy] scp 第 ${i} 次失败，重试…\n`);
        execFileSync("sleep", ["4"]);
      }
    }
  }
  throw last;
}

/* ────────────────── 1. 本地产物 ────────────────── */

function checkLocal() {
  const indexHtml = `${DIST}index.html`;
  if (!existsSync(indexHtml)) {
    throw new Error(`产物不存在：${indexHtml}\n先跑：cd 3d-visual/3d-ngx && pnpm build`);
  }
  const html = readFileSync(indexHtml, "utf8");
  /*
   * base 必须是 /ngx/ —— 这是唯一能从构建侧毁掉整个部署的错误。
   *
   * 忘了加 base 时，产物引用的是 `/assets/index-xxx.js`；部署后浏览器会去
   * 根路径找，那里是 Angular 的 assets，结果是 404 或加载到错的 JS，
   * 页面只表现成白屏，日志里什么都没有。
   */
  if (!html.includes('"/ngx/assets/')) {
    throw new Error(
      "产物里的资源路径不是 /ngx/assets/ —— 构建时 base 没生效。\n" +
        `检查 apps/web/vite.config.ts 的 base。index.html 开头：\n${html.slice(0, 400)}`,
    );
  }
  console.log("[deploy] ✓ 本地产物检查通过（base = /ngx/）");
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
  execFileSync("tar", ["czf", pack, "-C", DIST, "."], {
    env: { ...process.env, COPYFILE_DISABLE: "1" },
    stdio: "pipe",
  });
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
mkdir -p "$TARGET"
rm -rf "\${TARGET:?}"/*
tar xzf "${pack}" -C "$TARGET"
rm -f "${pack}"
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
#   /       → /usr/share/nginx/html（public：models / sites / docs / template-packs）
#   /ngx/   → /srv/ngx（3d-ngx 构建产物）
#
# dist 挂在 /srv/ngx 而不是 html/ngx：public 是 :ro 挂载，
# docker 不能在只读挂载的子路径上建挂载点（read-only file system）。
server {
    listen       80;
    listen  [::]:80;
    server_name  localhost;

    location / {
        root   /usr/share/nginx/html;
        index  index.html index.htm;
    }

    # 3d-ngx：createBrowserRouter（history 模式），深链接必须回退到 index.html
    #
    # try_files 三段：真实文件 → 目录下的 index.html → /ngx/index.html
    # 第三段不能省，否则刷新 /ngx/closed-loop 直接 404。
    location ^~ /ngx/ {
        root /srv;
        try_files $uri $uri/index.html /ngx/index.html;
    }

    # 构建产物文件名带内容哈希，可长缓存
    location ^~ /ngx/assets/ {
        root /srv;
        expires 1y;
        add_header Cache-Control "public, immutable";
    }

    error_page   500 502 503 504  /50x.html;
    location = /50x.html {
        root   /usr/share/nginx/html;
    }
}
`;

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

  if (hasDist && hasConf) {
    console.log("[deploy] ✓ energy-static 挂载已齐全，跳过重建");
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
  const exists = ssh(
    `sudo grep -c "location \\^~ /ngx/" ${GATEWAY_CONF} 2>/dev/null || echo 0`,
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

ssl = next((i for i, l in enumerate(lines) if "listen 8443 ssl" in l), None)
if ssl is None:
    raise SystemExit("找不到 'listen 8443 ssl'，配置结构与预期不符")
idx = next((i for i in range(ssl, len(lines)) if lines[i].rstrip() == "    location / {"), None)
if idx is None:
    raise SystemExit("8443 server 块里找不到 'location / {'")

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
text = "".join(lines)
after = len(text.splitlines())

expected = before + snippet.count("\\n")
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
for p in "/ngx/" "/ngx/assets/${js}" "/ngx/closed-loop" "/models/tianjiao.glb" "/"; do
  printf "  %-40s %s\\n" "$p" "$(curl -sk -o /dev/null -w '%{http_code}' --max-time 12 -H 'Host: 43.143.117.44' https://127.0.0.1$p)"
done
echo "--- 内容判据 ---"
H=$(curl -sk --max-time 12 -H 'Host: 43.143.117.44' https://127.0.0.1/ngx/)
echo "  含 /ngx/assets:  $(echo "$H" | grep -c '/ngx/assets')"
echo "  含 app-root:     $(echo "$H" | grep -c 'app-root')  （应为 0，否则是 Angular 兜底）"
`,
    { label: "验证" },
  );
  console.log(out.trim());
}

/* ────────────────── main ────────────────── */

try {
  console.log(`[deploy] 3d-ngx → ${SSH_TARGET}:${REMOTE_DIST}  ${DRY ? "(dry-run)" : "(APPLY)"}\n`);
  checkLocal();
  uploadDist();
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
