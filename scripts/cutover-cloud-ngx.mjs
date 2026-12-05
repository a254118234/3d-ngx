#!/usr/bin/env node
/**
 * 腾讯云切换总控脚本（2026-12-04）：
 *   1) 前置门禁：确认 `/ngx/`、深层路由与静态 GLB 已就绪且未被 Angular 兜底接管；
 *   2) 平台场景校准：将「山西省第五人民医院 · 冷热源机房」（7b24b900）绑定为真实地下机房模型
 *      `builtin-model:/models/sx5h_basement_plant.glb`（直走 energy-static，不依赖 SeaweedFS S3 变量），
 *      并核对园区→机房 `scene-jumps` 下钻关系；
 *   3) 平台主站菜单切换：备份并更新租户自定义菜单（`7b82d620-d2bd-11f1-b794-31725d9e3862`），
 *      「组态」切至 `https://<host>/ngx/`（`setAccessToken: true` 免密同源），
 *      并幂等补齐「工艺组态」→ `https://<host>/ngx/studio/hmi`（`setAccessToken: true`）；
 *   4) 网关与旧服务下线：备份 `energy.conf`，将 `/scene/` 改为 `301 /ngx/`、移除裸奔的 `/api/ai-studio/`，
 *      校验行数与 `docker exec energy-gateway nginx -t` 后 reload，最后 `systemctl disable --now demo-scene.service`；
 *   5) 切换后全链路复验。
 *
 * 默认 dry-run（只读检查与打印变更预览，不写库、不改 nginx、不停服务）；
 * 确认无误后加 `--apply` 真正执行。
 *
 * 用法：
 *   NODE_TLS_REJECT_UNAUTHORIZED=0 node scripts/cutover-cloud-ngx.mjs
 *   NODE_TLS_REJECT_UNAUTHORIZED=0 node scripts/cutover-cloud-ngx.mjs --apply
 */

import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const HOST_IP = process.env.GUARD_HOST || "43.143.117.44";
const PRIMARY_DOMAIN = process.env.GUARD_DOMAIN || "www.nyws.site";
let BASE = process.env.TB_BASE || "";
const USER = process.env.TB_USER || "tenant@126.com";
const PASS = process.env.TB_PASS || "12345678";
const SSH_KEY = process.env.GUARD_SSH_KEY || `${process.env.HOME}/.ssh/guard-ops`;
const SSH_TARGET = process.env.GUARD_SSH_TARGET || `ubuntu@${HOST_IP}`;
const GATEWAY_CONF = "/opt/energy-app/nginx/http.d/energy.conf";

async function resolveCloudBase() {
  if (BASE) return BASE;
  for (const candidate of [`https://${PRIMARY_DOMAIN}`, `https://${HOST_IP}`]) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 5000);
      const r = await fetch(`${candidate}/healthz`, { signal: ctrl.signal, redirect: "manual" });
      clearTimeout(timer);
      if (r.status === 200 || r.status === 301 || r.status === 302) {
        BASE = candidate;
        return BASE;
      }
    } catch {
      /* 域名未通时自动回退 IP */
    }
  }
  BASE = `https://${HOST_IP}`;
  return BASE;
}

const APPLY = process.argv.includes("--apply");
const DRY = !APPLY;

const SX5H_CAMPUS_SCENE = "7eb44bf0-ef85-11f1-ab10-4ba0b32640cd";
const SX5H_HVAC_SCENE = "7b24b900-ef37-11f1-ab10-4ba0b32640cd";
const TIANJIAO_CAMPUS_SCENE = "7a46dc20-ef37-11f1-ab10-4ba0b32640cd";
const TIANJIAO_CHILLER_SCENE = "7ab70310-ef37-11f1-ab10-4ba0b32640cd";
const TENANT_MENU_ID = "7b82d620-d2bd-11f1-b794-31725d9e3862";

const SSH_OPTS = [
  "-F", "/dev/null",
  "-i", SSH_KEY,
  "-o", "IdentitiesOnly=yes",
  "-o", "IPQoS=none",
  "-o", "UserKnownHostsFile=/tmp/guard_known_hosts",
  "-o", "ControlMaster=auto",
  "-o", "ControlPath=/tmp/guard-cm-%C",
  "-o", "ControlPersist=300",
  "-o", "ConnectTimeout=20",
  "-o", "StrictHostKeyChecking=no",
  "-o", "ServerAliveInterval=15",
];

function ssh(script, { retries = 8, label = "ssh" } = {}) {
  let last;
  for (let i = 1; i <= retries; i += 1) {
    try {
      return execFileSync("ssh", [...SSH_OPTS, SSH_TARGET, "bash -s"], {
        input: script,
        encoding: "utf8",
        maxBuffer: 32 * 1024 * 1024,
      });
    } catch (err) {
      last = err;
      if (i < retries) {
        process.stderr.write(`[cutover] ${label} 第 ${i} 次失败，重试…\n`);
        execFileSync("sleep", [String(Math.min(2 + i * 2, 10))]);
      }
    }
  }
  throw last;
}

let TOKEN = "";

async function fetchWithRetry(url, init, retries = 6) {
  let lastErr;
  for (let i = 1; i <= retries; i += 1) {
    try {
      return await fetch(url, {
        ...init,
        headers: {
          Connection: "close",
          ...(init?.headers ?? {}),
        },
      });
    } catch (err) {
      lastErr = err;
      if (i < retries) {
        process.stderr.write(`  [http] 请求第 ${i} 次连接抖动 (${url})，重试…\n`);
        await new Promise((r) => setTimeout(r, 1000 * i));
      }
    }
  }
  throw lastErr;
}

async function api(method, path, body) {
  const res = await fetchWithRetry(`${BASE}${path}`, {
    method,
    redirect: "manual",
    headers: {
      Accept: "application/json",
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(TOKEN ? { "X-Authorization": `Bearer ${TOKEN}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`${method} ${path} -> HTTP ${res.status}: ${text.slice(0, 300)}`);
  }
  return text ? JSON.parse(text) : null;
}

async function headOrGetStatus(path, method = "GET") {
  const res = await fetchWithRetry(`${BASE}${path}`, { method, redirect: "manual" });
  const text = method === "HEAD" ? "" : await res.text();
  return { status: res.status, location: res.headers.get("location") || "", text };
}

/* ────────────────── 1. 前置安全门禁 ────────────────── */

async function preflightGate() {
  console.log("━━ 1/5 前置安全门禁：检查 /ngx/ 与静态实景模型是否就绪 ━━");
  const required = [
    ["/ngx/", "GET"],
    ["/ngx/customers", "GET"],
    ["/ngx/studio/hmi", "GET"],
    ["/models/sx5h_real_campus.glb", "HEAD"],
    ["/models/sx5h_campus_lines.json", "HEAD"],
    ["/models/sx5h_basement_plant.glb", "HEAD"],
    ["/models/tianjiao.glb", "HEAD"],
  ];

  for (const [p, m] of required) {
    const r = await headOrGetStatus(p, m);
    console.log(`  ${m.padEnd(4)} ${p.padEnd(36)} -> ${r.status}`);
    if (r.status !== 200) {
      throw new Error(
        `前置门禁未通过：${p} 返回 ${r.status}（必须为 200）。\n` +
          "请先执行：pnpm sync:static:apply && pnpm build && node scripts/deploy-ngx.mjs --apply",
      );
    }
    if (p.startsWith("/ngx/")) {
      if (!r.text.includes("/ngx/assets/")) {
        throw new Error(`前置门禁未通过：${p} 返回体不含 /ngx/assets/，疑似未部署最新构建产物`);
      }
      if (r.text.includes("app-root")) {
        throw new Error(`前置门禁未通过：${p} 返回体含 app-root，说明仍落到了 Angular 兜底`);
      }
    }
  }
  console.log("  ✓ /ngx/ 静态入口、深链接回退与三套实景 GLB/路网线框全部就绪\n");
}

/* ────────────────── 2. 五院实景院区+10号楼地下机房升级 & 清理天骄多余园区 ────────────────── */

async function calibratePlatformScenes() {
  console.log("━━ 2/5 平台场景校准：五院真实院区 + 10号楼地下机房模型校准 & 移除天骄多余园区 ━━");
  TOKEN = (await api("POST", "/api/auth/login", { username: USER, password: PASS }))?.token || "";
  if (!TOKEN) throw new Error("平台登录未拿到 token");

  const hvacBefore = await api("GET", `/api/energy/topologies/${SX5H_HVAC_SCENE}`);
  const prevKey = String(hvacBefore?.glb?.objectKey || "");
  const tenantPrefixMatch = prevKey.match(/^topology\/[0-9a-f-]+\//i);
  const ownedPrefix = tenantPrefixMatch
    ? `${tenantPrefixMatch[0]}inbox/`
    : "topology/709215f0-d2bd-11f1-b794-31725d9e3862/inbox/";

  // 2.1 升级五院全院区总览 -> sx5h_real_campus.glb（20栋实景医院楼群 + 天文日照天气系统）
  const campusPatch = {
    name: "山西省第五人民医院 · 全院区总览",
    packId: "campus-daynight-v1",
    packVersion: "1.0.0",
    stylePack: "campus-daynight-v1@1.0.0",
    publishState: "published",
    glb: {
      objectKey: `${ownedPrefix}sx5h_real_campus.glb`,
      fileName: "sx5h_real_campus.glb",
      kind: "glb",
      url: "/models/sx5h_real_campus.glb",
    },
  };

  // 2.2 升级五院 10 号楼地下冷热源机房 -> sx5h_basement_plant.glb（二层格栅平台 + 112路6色管网 + 32台设备）
  const hvacPatch = {
    name: "山西省第五人民医院 · 10号楼地下冷热源机房",
    packId: "hvac-hud-v1",
    packVersion: "1.0.0",
    stylePack: "hvac-hud-v1@1.0.0",
    publishState: "published",
    glb: {
      objectKey: `${ownedPrefix}sx5h_basement_plant.glb`,
      fileName: "sx5h_basement_plant.glb",
      kind: "glb",
      url: "/models/sx5h_basement_plant.glb",
    },
  };

  if (DRY) {
    console.log("  [dry-run] 将更新五院院区屏(7eb44bf0)为 sx5h_real_campus.glb，10号楼地下机房屏(7b24b900)为 sx5h_basement_plant.glb");
  } else {
    await api("POST", `/api/energy/topologies/${SX5H_CAMPUS_SCENE}`, campusPatch);
    await api("POST", `/api/energy/topologies/${SX5H_HVAC_SCENE}`, hvacPatch);
    console.log("  ✓ 五院「全院区总览 (sx5h_real_campus.glb)」与「10号楼地下冷热源机房 (sx5h_basement_plant.glb)」已校准更新");

    // 同步 10号住院楼 -> 10号楼地下冷热源机房 下钻跳转
    await api("PUT", `/api/energy/topologies/${SX5H_CAMPUS_SCENE}/scene-jumps`, {
      jumps: [
        {
          toId: SX5H_HVAC_SCENE,
          targets: [
            { objectId: "10号住院楼", label: "山西省第五人民医院 · 10号楼地下冷热源机房" },
          ],
        },
      ],
    });
    console.log("  ✓ 已更新五院「10号住院楼(B1)」->「10号楼地下冷热源机房」下钻跳转");

    // 确保 10号楼地下机房屏 (7b24b900) 拥有完整的平台微件布局（避免运行态微件为空）
    try {
      const hvacWidgets = await api("GET", `/api/energy/topologies/${SX5H_HVAC_SCENE}/scene-widgets`);
      if (!Array.isArray(hvacWidgets?.widgets) || hvacWidgets.widgets.length === 0) {
        const campusWidgets = await api("GET", `/api/energy/topologies/${SX5H_CAMPUS_SCENE}/scene-widgets`).catch(() => null);
        if (campusWidgets && Array.isArray(campusWidgets.widgets) && campusWidgets.widgets.length > 0) {
          await api("PUT", `/api/energy/topologies/${SX5H_HVAC_SCENE}/scene-widgets`, {
            ...campusWidgets,
            topologyId: SX5H_HVAC_SCENE,
          });
          console.log(`  ✓ 已为五院 10号楼地下冷热源机房补齐 ${campusWidgets.widgets.length} 个标准监控微件`);
        }
      }
    } catch (err) {
      console.warn("  ! 检查五院地下机房微件布局时跳过:", err?.message || err);
    }

    // 2.3 彻底移除天骄科技园多余园区屏（天骄只保留风冷热泵空调机组大屏 + 2D工艺组态）
    try {
      const allTopos = (await api("GET", "/api/energy/topologies?page=0&pageSize=100"))?.data ?? [];
      for (const t of allTopos) {
        const nm = `${t?.name || ""} ${t?.siteName || ""}`;
        const isFakeTianjiaoCampus =
          t.id === TIANJIAO_CAMPUS_SCENE ||
          (/天骄/.test(nm) &&
            (/园区/.test(t?.name || "") ||
              t?.packId === "campus-daynight-v1" ||
              /shanxi_5th_hospital/i.test(t?.glb?.fileName || "")));
        if (isFakeTianjiaoCampus) {
          await api("PUT", `/api/energy/topologies/${t.id}/scene-jumps`, { jumps: [] }).catch(() => {});
          await api("DELETE", `/api/energy/topologies/${t.id}`);
          console.log(`  ✓ 已删除天骄科技园多余园区场景: ${t.name} (${t.id})`);
        }
      }
    } catch (err) {
      console.warn("  ! 清理天骄多余园区场景提示:", err?.message || err);
    }
  }

  console.log("");
}

/* ────────────────── 3. 平台主站侧栏菜单切换 ────────────────── */

async function cutoverPlatformMenu() {
  console.log("━━ 3/5 平台主站自定义菜单切换（/scene/ -> /ngx/ 免密同源） ━━");
  let menuId = TENANT_MENU_ID;
  let cfg;
  try {
    cfg = await api("GET", `/api/customMenu/${menuId}/config`);
  } catch {
    const infos = await api("GET", "/api/customMenu/infos?pageSize=20&page=0&scope=TENANT");
    const first = (infos?.data ?? []).find((m) => m.assigneeType === "ALL") || infos?.data?.[0];
    if (!first?.id?.id) throw new Error("未找到租户级自定义菜单");
    menuId = first.id.id;
    cfg = await api("GET", `/api/customMenu/${menuId}/config`);
  }

  const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
  const backupPath = `/tmp/custom-menu-backup-${stamp}.json`;
  writeFileSync(backupPath, JSON.stringify(cfg, null, 2), "utf8");
  console.log(`  ✓ 原菜单配置已备份至本机 ${backupPath}`);

  const items = Array.isArray(cfg?.items) ? structuredClone(cfg.items) : [];
  const ngx3dUrl = `${BASE}/ngx/`;
  const ngxHmiUrl = `${BASE}/ngx/studio/hmi`;

  let updated3d = false;
  let existingHmiIdx = -1;
  let sceneIdx = -1;

  items.forEach((item, idx) => {
    const u = String(item?.url || "");
    const n = String(item?.name || "").trim();
    if (
      n === "组态" ||
      u.includes("/scene/") ||
      u === ngx3dUrl ||
      (u.includes("/ngx/") && !u.includes("/studio/hmi"))
    ) {
      item.name = "组态";
      item.icon = item.icon || "view_in_ar";
      item.menuItemType = "LINK";
      item.linkType = "URL";
      item.url = ngx3dUrl;
      item.openInNewTab = true;
      item.setAccessToken = true;
      item.visible = true;
      item.type = item.type || "CUSTOM";
      updated3d = true;
      sceneIdx = idx;
    } else if (n === "工艺组态" || u.includes("/ngx/studio/hmi") || u.includes("/workbench")) {
      existingHmiIdx = idx;
    }
  });

  const hmiItem = {
    name: "工艺组态",
    icon: "account_tree",
    menuItemType: "LINK",
    linkType: "URL",
    url: ngxHmiUrl,
    openInNewTab: true,
    setAccessToken: true,
    visible: true,
    type: "CUSTOM",
  };

  if (!updated3d) {
    items.push({
      name: "组态",
      icon: "view_in_ar",
      menuItemType: "LINK",
      linkType: "URL",
      url: ngx3dUrl,
      openInNewTab: true,
      setAccessToken: true,
      visible: true,
      type: "CUSTOM",
    });
    sceneIdx = items.length - 1;
  }

  if (existingHmiIdx >= 0) {
    items[existingHmiIdx] = { ...items[existingHmiIdx], ...hmiItem };
  } else {
    items.splice(sceneIdx + 1, 0, hmiItem);
  }

  for (const it of items) {
    if (it?.menuItemType === "LINK") {
      console.log(`  菜单项: [${it.name}] -> ${it.url} (setAccessToken=${it.setAccessToken})`);
    }
  }

  if (DRY) {
    console.log("  [dry-run] 未写入平台菜单。\n");
    return;
  }

  const nextCfg = { ...cfg, items };
  await api("PUT", `/api/customMenu/${menuId}/config`, nextCfg);
  const verifyCfg = await api("GET", `/api/customMenu/${menuId}/config`);
  const ok3d = (verifyCfg?.items ?? []).some(
    (i) => i.url === ngx3dUrl && i.setAccessToken === true,
  );
  const okHmi = (verifyCfg?.items ?? []).some(
    (i) => i.url === ngxHmiUrl && i.setAccessToken === true,
  );
  if (!ok3d || !okHmi) {
    throw new Error(`菜单回读校验失败：ok3d=${ok3d} okHmi=${okHmi}`);
  }
  console.log("  ✓ 平台自定义菜单已更新并回读确认\n");
}

/* ────────────────── 4. 网关 Nginx 下线 /scene/ + /api/ai-studio/ 并停用 demo-scene ────────────────── */

function retireLegacy3dApi() {
  console.log("━━ 4/5 下线网关 /api/ai-studio/、重定向 /scene/ -> /ngx/ 并关停 demo-scene.service ━━");

  if (DRY) {
    const preview = ssh(
      `
echo "  当前 demo-scene 状态: $(systemctl is-active demo-scene.service || true)"
echo "  当前 demo-trend 状态: $(systemctl is-active demo-trend.service || true)"
echo "  energy.conf 行数: $(sudo wc -l < ${GATEWAY_CONF})"
sudo grep -n "location.*scene\\|location.*ai-studio\\|upstream demo_scene" ${GATEWAY_CONF} || true
`,
      { label: "预览网关与服务" },
    );
    console.log(preview.trim());
    console.log("  [dry-run] 未修改网关配置、未停止 demo-scene.service。\n");
    return;
  }

  const out = ssh(
    `
set -e
F="${GATEWAY_CONF}"
STAMP=$(date +%H%M%S)
BAK="$F.bak.retire3dapi-$STAMP"
sudo cp "$F" "$BAK"
echo "  已备份 $BAK"

sudo python3 - "$F" "$BAK" <<'PY'
import re, sys

path, bak = sys.argv[1], sys.argv[2]
src = open(path, encoding="utf-8").read()
before_lines = len(src.splitlines())
if before_lines < 150:
    raise SystemExit(f"安全拦截：{path} 当前只有 {before_lines} 行，疑似异常，中止修改")

def remove_block(text, header_regex, replacement=""):
    m = re.search(header_regex, text, flags=re.MULTILINE)
    if not m:
        return text, False
    start = m.start()
    brace_open = text.find("{", m.end() - 1)
    if brace_open < 0:
        raise SystemExit(f"找不到块左花括号: {header_regex}")
    depth = 0
    end = -1
    for idx in range(brace_open, len(text)):
        ch = text[idx]
        if ch == "{":
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0:
                end = idx + 1
                break
    if end < 0:
        raise SystemExit(f"花括号未闭合: {header_regex}")
    while end < len(text) and text[end] in " \\t":
        end += 1
    if end < len(text) and text[end] == "\\n":
        end += 1
    return text[:start] + replacement + text[end:], True

redirect_scene = """    # 旧 3d-api 入口已下线，永久重定向至 3d-ngx（显式 https://$host 防止带出容器内部 :8443）
    location ^~ /scene/ {
        return 301 https://$host/ngx/;
    }
"""

next_text, changed_scene = remove_block(src, r"^[ \\t]*location\\s+\\^~\\s+/scene/\\s*\\{", redirect_scene)
next_text, changed_ai = remove_block(next_text, r"^[ \\t]*location\\s+\\^~\\s+/api/ai-studio/\\s*\\{", "")

# 仅当不再有任何 proxy_pass 引用 demo_scene 时移除 upstream demo_scene
if "demo_scene" in next_text and "http://demo_scene" not in next_text:
    next_text, _ = remove_block(next_text, r"^[ \\t]*upstream\\s+demo_scene\\s*\\{", "")

after_lines = len(next_text.splitlines())
if after_lines < 140 or (before_lines - after_lines) > 60:
    raise SystemExit(f"行数保护拦截：修改前 {before_lines} 行 -> 修改后 {after_lines} 行，差额超出预期，未写盘")

open(path, "w", encoding="utf-8").write(next_text)
print(f"  energy.conf 行数: {before_lines} -> {after_lines} (scene={changed_scene}, ai_studio={changed_ai})")
PY

if ! sudo docker exec energy-gateway nginx -t; then
  echo "  ✗ nginx -t 失败，立即自动回滚 $BAK"
  sudo cp "$BAK" "$F"
  exit 1
fi
sudo docker exec energy-gateway nginx -s reload
echo "  ✓ energy-gateway 配置校验通过并已 reload"

sudo systemctl disable --now demo-scene.service || true
echo "  ✓ demo-scene.service 当前状态: $(systemctl is-active demo-scene.service || true) / $(systemctl is-enabled demo-scene.service || true)"
echo "  ✓ demo-trend.service 当前状态: $(systemctl is-active demo-trend.service || true)（保持不动）"
`,
    { label: "网关切换与停服" },
  );
  console.log(out.trim());
  console.log("");
}

/* ────────────────── 5. 最终复验 ────────────────── */

async function verifyAfterCutover() {
  console.log("━━ 5/5 全链路状态复验 ━━");
  if (DRY) {
    console.log("  [dry-run] 跳过切换后断言。确认上方预览无误后执行：node scripts/cutover-cloud-ngx.mjs --apply");
    return;
  }

  const rootRes = await headOrGetStatus("/", "GET");
  const ngxRes = await headOrGetStatus("/ngx/", "GET");
  const hmiRes = await headOrGetStatus("/ngx/studio/hmi", "GET");
  const sceneRes = await headOrGetStatus("/scene/", "GET");
  const aiRes = await headOrGetStatus("/api/ai-studio/widget-library", "GET");

  console.log(`  GET /                           -> ${rootRes.status} (期望 200)`);
  console.log(`  GET /ngx/                       -> ${ngxRes.status} (期望 200, app-root=${ngxRes.text.includes("app-root")})`);
  console.log(`  GET /ngx/studio/hmi             -> ${hmiRes.status} (期望 200, app-root=${hmiRes.text.includes("app-root")})`);
  console.log(`  GET /scene/                     -> ${sceneRes.status} Location=${sceneRes.location} (期望 301 -> /ngx/)`);
  console.log(`  GET /api/ai-studio/widget-library -> ${aiRes.status} (期望 401，未登录裸奔漏洞已关闭)`);

  const containers = ssh(
    `sudo docker ps --format '  容器 {{.Names}}: {{.Status}}'`,
    { label: "查容器状态" },
  );
  console.log(containers.trim());

  if (
    rootRes.status !== 200 ||
    ngxRes.status !== 200 ||
    hmiRes.status !== 200 ||
    ngxRes.text.includes("app-root") ||
    sceneRes.status !== 301 ||
    aiRes.status === 200
  ) {
    throw new Error("切换后复验存在未达标项，请检查上方输出！");
  }
  console.log("\n✓ 腾讯云 /ngx/ 切换与 3d-api 下线全部验收通过！");
}

async function main() {
  await resolveCloudBase();
  console.log(`[cutover] 目标环境: ${BASE} (${SSH_TARGET})  模式: ${DRY ? "DRY-RUN" : "APPLY"}\n`);
  await preflightGate();
  await calibratePlatformScenes();
  await cutoverPlatformMenu();
  retireLegacy3dApi();
  await verifyAfterCutover();
}

main().catch((err) => {
  console.error("\n[cutover] ✗ 中止:", err?.message || err);
  process.exit(1);
});
