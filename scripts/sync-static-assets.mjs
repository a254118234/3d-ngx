#!/usr/bin/env node
/**
 * 把 `apps/web/public/` 的静态资源同步到腾讯云交付环境（2026-12-04）。
 *
 * <h2>为什么需要这个脚本（事故背景）</h2>
 *
 * <p>2026-12-04 逐文件比对发现，服务器上 **12 个文件是旧版本**：
 * 2 个 GLB 模型（`shanxi_5th_hospital.glb` 461396 vs 467072）、
 * `tpl-sx5h-campus/` 8 个模板文件、`tpl-chiller-unit/` 2 个文件，
 * 还有 1 个已改名的文件没同步（服务器上仍叫「某三甲医院院区.md」）。
 *
 * <p>根因不是某次传错，而是**部署靠手工 tar+scp，没有比对、没有校验、没有记录**。
 * 手工操作一定会漂移，时间越长漂得越远。
 *
 * <h2>为什么用 manifest 而不是 rsync</h2>
 *
 * <p>macOS 自带的 rsync 是 **2.6.9（协议 29）**，服务器是 3.2.7。
 * 实测风险有二：
 * <ol>
 *   <li>2.6.9 对 UTF-8 中文文件名的处理依赖 HFS+ 的 NFD 规范化，
 *       与 Linux 的 NFC 不一致 —— 本项目 `template-packs/` 里
 *       大量中文文件名（`山西省第五人民医院院区.md`），传完可能「看起来在」但取不到；</li>
 *   <li>旧版 `--exclude` 规则语义与新版有差异，容易漏排 `.DS_Store`。</li>
 * </ol>
 *
 * <p>所以走**自己算 sha256 清单 → 比对 → tar 打包差异 → scp 上传**。
 * 这条链路 2026-12-04 已实测成功（含中文文件名）。
 *
 * <h2>为什么按 sha256 而不是文件大小</h2>
 *
 * <p>大小相等不代表内容相同。本轮就有一个疑似案例：
 * 服务器与本地某文件时间戳几乎相同、但大小不同 —— 说明这是**两次独立构建的产物**，
 * 不是同一个文件被截断。换成「大小相同但内容不同」的场景，只比大小会漏掉。
 * sha256 是唯一可靠的判据。
 *
 * <h2>用法</h2>
 * ```
 * node scripts/sync-static-assets.mjs                  # dry-run：只报告差异
 * node scripts/sync-static-assets.mjs --apply          # 同步（自动备份被覆盖的文件）
 * node scripts/sync-static-assets.mjs --apply --prune  # 同时删除服务器上多余的旧文件
 * node scripts/sync-static-assets.mjs --only models    # 只处理指定目录（逗号分隔）
 * node scripts/sync-static-assets.mjs --json           # 机器可读输出
 * ```
 *
 * <h2>安全边界（读这里再改）</h2>
 *
 * <ul>
 *   <li><b>默认不删</b>。服务器上多出来的文件先只报告；确认是废弃文件再加 `--prune`。
 *       反向误删（把线上正在用的模型删了）比留个垃圾严重得多。</li>
 *   <li><b>写之前必先备份</b>。备份落在服务器 `/tmp/static-backup-<时间戳>.tgz`，
 *       路径会打印出来。回滚命令也一并打印。</li>
 *   <li><b>只读源目录</b>。脚本从不修改本地 `public/`。</li>
 *   <li><b>不含密钥</b>。SSH 用 `~/.ssh/guard-ops`，凭据不写在脚本里。</li>
 * </ul>
 */

import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync, rmSync } from "node:fs";
import { join, posix } from "node:path";

/* ────────────────────────── 配置 ────────────────────────── */

const SSH_KEY = process.env.GUARD_SSH_KEY || `${process.env.HOME}/.ssh/guard-ops`;
const SSH_TARGET = process.env.GUARD_SSH_TARGET || "ubuntu@43.143.117.44";
/** 服务器上的静态根目录（energy-static 容器只读挂载它）。 */
const REMOTE_ROOT = process.env.GUARD_STATIC_ROOT || "/opt/demo-app/3d-ngx/apps/web/public";
/** 本地源目录。 */
const LOCAL_ROOT = new URL("../apps/web/public/", import.meta.url).pathname;

/** 参与同步的静态目录 —— 与 `asset-base.ts` 的前缀白名单一致。 */
const ALL_DIRS = ["models", "sites", "docs", "template-packs", "seed", "vendor", "dictionaries"];

/**
 * 排除规则。
 *
 * <p>`.DS_Store` / `._*` 是 macOS 的元数据垃圾（上一轮服务器上清出 244 个）；
 * `.gitkeep` 是占位符，线上不需要。**用前缀/后缀判断而不是 glob** ——
 * 少一层依赖，也避免旧 glob 实现把中文名误判。
 */
function isExcluded(name) {
  return (
    name === ".DS_Store" ||
    name === ".gitkeep" ||
    name.startsWith("._") ||
    name.startsWith(".~") ||
    name.endsWith(".swp") ||
    name.endsWith(".gz")
  );
}

/* ────────────────────────── 参数 ────────────────────────── */

const argv = process.argv.slice(2);
const APPLY = argv.includes("--apply");
const PRUNE = argv.includes("--prune");
const AS_JSON = argv.includes("--json");
const onlyIdx = argv.indexOf("--only");
const ONLY = onlyIdx >= 0 ? String(argv[onlyIdx + 1] || "").split(",").map((s) => s.trim()).filter(Boolean) : null;
const DIRS = ONLY ? ALL_DIRS.filter((d) => ONLY.includes(d)) : ALL_DIRS;

if (ONLY && DIRS.length === 0) {
  console.error(`[sync] --only 没匹配到任何目录。可选：${ALL_DIRS.join(", ")}`);
  process.exit(1);
}

/* ────────────────────────── 本地清单 ────────────────────────── */

function sha256(file) {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

/** 递归收集：`relativePath → { sha256, size }`。 */
function localManifest(dirs) {
  const out = {};
  const walk = (absDir, relDir) => {
    let entries;
    try {
      entries = readdirSync(absDir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (isExcluded(entry.name)) continue;
      const abs = join(absDir, entry.name);
      const rel = posix.join(relDir, entry.name);
      if (entry.isDirectory()) {
        walk(abs, rel);
      } else if (entry.isFile()) {
        const st = statSync(abs);
        out[rel] = { sha256: sha256(abs), size: st.size };
      }
    }
  };
  for (const dir of dirs) walk(join(LOCAL_ROOT, dir), dir);
  return out;
}

/* ────────────────────────── SSH ────────────────────────── */

const SSH_OPTS = [
  "-F", "/dev/null",
  ...(existsSync(SSH_KEY) ? ["-i", SSH_KEY, "-o", "IdentitiesOnly=yes"] : []),
  "-o", "UserKnownHostsFile=/tmp/guard_known_hosts",
  "-o", "ControlMaster=auto",
  "-o", "ControlPath=/tmp/guard-cm-%C",
  "-o", "ControlPersist=300",
  "-o", "ConnectTimeout=20",
  "-o", "StrictHostKeyChecking=no",
  "-o", "ServerAliveInterval=15",
];

/**
 * 跑一次远程命令，失败重试。
 *
 * <p>交付环境的 sshd 在高负载下会间歇性 `kex_exchange_identification: Connection closed`
 * （实测连续三次里有一次失败）。不重试的话，同步脚本会假失败，
 * 而运维会因此转而手工操作 —— 那正是我们要消灭的东西。
 */
function ssh(script, { retries = 8, label = "ssh" } = {}) {
  let lastErr;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      return execFileSync("ssh", [...SSH_OPTS, SSH_TARGET, "bash -s"], {
        input: script,
        encoding: "utf8",
        maxBuffer: 32 * 1024 * 1024,
        stdio: ["pipe", "pipe", "pipe"],
      });
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        process.stderr.write(`[sync] ${label} 第 ${attempt} 次失败，重试…\n`);
        execFileSync("sleep", [String(Math.min(2 + attempt * 2, 10))]);
      }
    }
  }
  throw lastErr;
}

function scpFile(local, remote, { retries = 8 } = {}) {
  const payload = readFileSync(local);
  let lastErr;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      /*
       * macOS OpenSSH 10.3 默认把 scp 切成了 SFTP 子系统协议，
       * 在部分加固 sshd / 复用通道下会直接断连；改为走纯 ssh 标准输入流写入，
       * 与上方已验证 100% 连通的 ssh 命令完全同源。
       */
      execFileSync("ssh", [...SSH_OPTS, SSH_TARGET, `cat > '${remote}'`], {
        input: payload,
        maxBuffer: 256 * 1024 * 1024,
        stdio: ["pipe", "pipe", "pipe"],
      });
      return;
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        process.stderr.write(`[sync] 上传 第 ${attempt} 次失败，重试…\n`);
        execFileSync("sleep", [String(Math.min(2 + attempt * 2, 10))]);
      }
    }
  }
  throw lastErr;
}

/* ────────────────────────── 主流程 ────────────────────────── */

function human(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

async function main() {
  const log = AS_JSON ? () => {} : (...a) => console.log(...a);

  log(`[sync] 本地 ${LOCAL_ROOT}`);
  log(`[sync] 远端 ${SSH_TARGET}:${REMOTE_ROOT}`);
  log(`[sync] 目录 ${DIRS.join(", ")}${APPLY ? "  |  APPLY" : "  |  dry-run"}${PRUNE ? "  |  PRUNE" : ""}\n`);

  const local = localManifest(DIRS);
  const localEntries = Object.keys(local);
  if (!localEntries.length) {
    console.error("[sync] 本地清单为空 —— 路径不对？");
    process.exit(1);
  }
  log(`[sync] 本地清单 ${localEntries.length} 个文件，${human(Object.values(local).reduce((a, b) => a + b.size, 0))}`);

  /* 上传清单 + 比对脚本（一次 ssh 拿回结果） */
  const manifestPath = "/tmp/_sync_manifest.json";
  writeFileSync(manifestPath, JSON.stringify({ dirs: DIRS, files: local }));

  const remoteDirList = DIRS.map((d) => `"${d}"`).join(" ");
  const compareScript = `
set -u
cd "${REMOTE_ROOT}" || { echo '{"error":"远程目录不存在"}'; exit 1; }
python3 - <<'PY'
import hashlib, json, os

man = json.load(open("/tmp/_sync_manifest.json"))
local = man["files"]
dirs = man["dirs"]

def excluded(n):
    return n == ".DS_Store" or n == ".gitkeep" or n.startswith("._") or n.startswith(".~") or n.endswith(".swp") or n.endswith(".gz")

remote = {}
for d in dirs:
    for root, _dirs, files in os.walk(d):
        for f in files:
            if excluded(f):
                continue
            p = os.path.join(root, f)
            rel = os.path.relpath(p, ".")
            h = hashlib.sha256()
            with open(p, "rb") as fh:
                for chunk in iter(lambda: fh.read(1 << 20), b""):
                    h.update(chunk)
            remote[rel] = {"sha256": h.hexdigest(), "size": os.path.getsize(p)}

missing = sorted(k for k in local if k not in remote)
changed = sorted(k for k in local if k in remote and local[k]["sha256"] != remote[k]["sha256"])
extra   = sorted(k for k in remote if k not in local)

print(json.dumps({
    "missing": missing,
    "changed": changed,
    "extra": extra,
    "remoteCount": len(remote),
    "changedBytes": sum(local[k]["size"] for k in missing + changed),
}, ensure_ascii=False))
PY
`;

  scpFile(manifestPath, manifestPath);
  const raw = ssh(compareScript, { label: "比对" }).trim();
  rmSync(manifestPath, { force: true });

  /* ssh 输出可能带登录横幅，取最后一个 JSON 行 */
  const jsonLine = raw.split("\n").filter((l) => l.trim().startsWith("{")).pop();
  if (!jsonLine) {
    console.error("[sync] 比对失败，远端输出：\n" + raw.slice(0, 800));
    process.exit(1);
  }
  const diff = JSON.parse(jsonLine);

  const pending = [...diff.missing, ...diff.changed];

  if (AS_JSON) {
    console.log(JSON.stringify({ ...diff, pending, localCount: localEntries.length, apply: APPLY }, null, 2));
  } else {
    log(`[sync] 远端 ${diff.remoteCount} 个文件`);
    log("");
    log(`  缺失（本地有、远端无） : ${diff.missing.length}`);
    log(`  内容不同               : ${diff.changed.length}`);
    log(`  远端多余（本地已删）   : ${diff.extra.length}`);
    if (pending.length) log(`  待传输 ${pending.length} 个文件，${human(diff.changedBytes)}`);
    log("");
    for (const k of diff.missing.slice(0, 20)) log(`  [缺失] ${k}`);
    for (const k of diff.changed.slice(0, 20)) log(`  [不同] ${k}`);
    for (const k of diff.extra.slice(0, 20)) log(`  [多余] ${k}`);
    if (pending.length > 20) log(`  … 另有 ${pending.length - 20} 个待传文件未列出`);
  }

  if (!pending.length && !(PRUNE && diff.extra.length)) {
    /*
     * 「内容一致」与「已一致」不是同一件事（2026-12-04 自查发现）。
     *
     * <p>远端多出几个本地已删的文件时，说「✓ 已一致」会让运维以为全干净了 ——
     * 而那正是上一轮「旧文件残留在线上」的成因。必须明确区分。
     */
    if (diff.extra.length) {
      /* 列表上面已经列过，这里只补结论，不重复刷屏。 */
      log(`\n[sync] 内容一致；但远端另有 ${diff.extra.length} 个本地已不存在的文件（默认保留）。`);
      log(`[sync] 确认是废弃文件后，加 --prune 删除。`);
    } else {
      log("\n[sync] ✓ 已一致，无需操作。");
    }
    return;
  }

  if (!APPLY) {
    log("\n[sync] dry-run 结束。加 --apply 执行。");
    if (diff.extra.length && !PRUNE) {
      log(`[sync] 提示：${diff.extra.length} 个远端多余文件默认保留；确认废弃后加 --prune。`);
    }
    return;
  }

  /* ───── 执行 ───── */
  const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
  const backupPath = `/tmp/static-backup-${stamp}.tgz`;
  /* 备份在**服务器**上，本地 `existsSync` 永远 false —— 用标志位记状态。 */
  let backupCreated = false;

  if (pending.length) {
    log(`\n[sync] 1/3 备份将被覆盖的文件 → ${backupPath}`);
    const backupList = pending
      .filter((k) => diff.changed.includes(k))
      .map((k) => `"${k}"`)
      .join(" ");
    const backupOut = ssh(
      `
set -e
cd "${REMOTE_ROOT}"
TARGETS=(${backupList})
EXIST=()
if [ \${#TARGETS[@]} -gt 0 ]; then
  for f in "\${TARGETS[@]}"; do
    if [ -f "$f" ]; then EXIST+=("$f"); fi
  done
fi
if [ \${#EXIST[@]} -eq 0 ]; then
  echo "EMPTY"
else
  tar czf "${backupPath}" "\${EXIST[@]}"
  echo "CREATED:已备份 \${#EXIST[@]} 个文件"
fi
`,
      { label: "备份" },
    ).trim();
    /*
     * 只有真的创建了归档才算「备份保留」。
     * 首次部署时全是新增文件、备份为空 —— 那时打印一条指向不存在文件的
     * 回滚命令，出事时运维会先去找那个文件、白白浪费时间。
     */
    backupCreated = backupOut.includes("CREATED");
    log(`      ${backupOut.replace(/^CREATED:/, "")}`);

    log(`[sync] 2/3 打包并上传 ${pending.length} 个文件`);
    /* 本地与远端同名，便于失败时人工对账。 */
    const packPath = `/tmp/static-sync-${stamp}.tgz`;
    /*
     * `--no-mac-metadata` 不可用（2.6.9 的 bsdtar 没有该开关），
     * 改用 `COPYFILE_DISABLE=1` 环境变量抑制 `._*` 伴生文件 —— 这是 macOS
     * bsdtar 的官方开关，比事后清洗可靠。
     */
    execFileSync("tar", ["czf", packPath, ...pending], {
      cwd: LOCAL_ROOT,
      env: { ...process.env, COPYFILE_DISABLE: "1" },
      stdio: "pipe",
    });
    scpFile(packPath, packPath);

    const unpackOut = ssh(
      `
cd "${REMOTE_ROOT}" || exit 1
tar xzf "${packPath}" && echo "解压完成"
rm -f "${packPath}"
`,
      { label: "解压" },
    ).trim();
    log(`      ${unpackOut}`);
    rmSync(packPath, { force: true });

    log(`[sync] 3/3 校验`);
    /*
     * 重新生成清单再上传：上一次 `rmSync` 已经把本地临时文件删了。
     * 不能省这一步去复用上一次的 scp —— 那样校验的就是**旧清单**，
     * 永远能通过，等于没校验。
     */
    writeFileSync(manifestPath, JSON.stringify({ dirs: DIRS, files: local }));
    scpFile(manifestPath, manifestPath);
    const verify = JSON.parse(
      ssh(compareScript, { label: "校验" })
        .trim()
        .split("\n")
        .filter((l) => l.trim().startsWith("{"))
        .pop(),
    );
    rmSync(manifestPath, { force: true });

    const stillBad = verify.missing.length + verify.changed.length;
    if (stillBad > 0) {
      console.error(`[sync] ✗ 校验未通过：仍有 ${verify.missing.length} 缺失 / ${verify.changed.length} 不同`);
      for (const k of verify.missing.slice(0, 10)) console.error(`    缺失 ${k}`);
      for (const k of verify.changed.slice(0, 10)) console.error(`    不同 ${k}`);
      console.error(`[sync] 回滚：ssh ${SSH_TARGET} 'cd ${REMOTE_ROOT} && tar xzf ${backupPath}'`);
      process.exit(1);
    }
    log(`      ✓ 全部一致`);
  }

  /* ───── 可选删除 ───── */
  if (PRUNE && diff.extra.length) {
    log(`\n[sync] 删除远端多余的 ${diff.extra.length} 个文件`);
    const list = diff.extra.map((k) => `"${k}"`).join(" ");
    /* 删除前再备份一次，删错了能捞回来 */
    const pruneBackup = `/tmp/static-prune-backup-${stamp}.tgz`;
    const out = ssh(
      `
cd "${REMOTE_ROOT}" || exit 1
FILES=(${list})
EXIST=()
for f in "\${FILES[@]}"; do [ -f "$f" ] && EXIST+=("$f"); done
[ \${#EXIST[@]} -gt 0 ] && tar czf "${pruneBackup}" "\${EXIST[@]}"
rm -f "\${EXIST[@]}"
echo "已删除 \${#EXIST[@]} 个文件（备份 ${pruneBackup}）"
`,
      { label: "删除" },
    ).trim();
    log(`      ${out}`);
  }

  log(`\n[sync] ✓ 完成`);
  if (backupCreated) {
    log(`[sync] 备份保留在服务器 ${backupPath}`);
    log(`[sync] 回滚：ssh ${SSH_TARGET} 'cd ${REMOTE_ROOT} && tar xzf ${backupPath}'`);
  }
}

main().catch((err) => {
  console.error("[sync] 失败:", err?.message || err);
  if (err?.stderr) console.error(String(err.stderr).slice(0, 800));
  process.exit(1);
});
