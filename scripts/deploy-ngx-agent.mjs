#!/usr/bin/env node
/**
 * 3d-ngx Agent 标准腾讯云发布入口。
 *
 * 先完成检查和明文构建，可选同步 COS，再把受管静态包交给云端发布入口。
 * 默认不上传，明确传 --apply 才会发布。
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";

const ROOT = new URL("../", import.meta.url).pathname;
const RELEASE_PY = path.join(ROOT, "scripts", "ngx_release.py");
const APPLY = process.argv.includes("--apply");
const NO_COS = process.argv.includes("--no-cos");
const BROWSER_VERIFY = process.argv.includes("--browser-verify");
const SSH_KEY = process.env.GUARD_SSH_KEY || path.join(os.homedir(), ".ssh", "ngxdev_ed25519");
const SSH_TARGET = process.env.GUARD_SSH_TARGET || "ngxdev@43.143.117.44";
const REMOTE_UPLOAD = "/home/ngxdev/3d-ngx-upload.zip";
const DOMAIN = (process.env.GUARD_DOMAIN || "https://emc.guotai.work").replace(/\/+$/, "");
const COS_ENV = process.env.GUARD_COS_ENV_FILE || path.join(os.homedir(), ".config", "guard-agent-cos.env");

function run(command, args, options = {}) {
  return execFileSync(command, args, {
    cwd: ROOT,
    stdio: "inherit",
    env: process.env,
    ...options,
  });
}

function runPnpm(args, options = {}) {
  try {
    execFileSync("pnpm", ["--version"], { stdio: "ignore" });
    return run("pnpm", args, options);
  } catch {
    return run("npm", ["exec", "--yes", "pnpm@10.32.1", "--", ...args], options);
  }
}

function sshOptions() {
  if (!fs.existsSync(SSH_KEY)) {
    throw new Error(`未找到本机发布配置文件：${SSH_KEY}\n请先完成管理员提供的本机发布配置，不要在聊天中发送密钥内容。`);
  }
  return [
    "-i", SSH_KEY,
    "-o", "IdentitiesOnly=yes",
    "-o", "BatchMode=yes",
    "-o", "ConnectTimeout=20",
    "-o", "ServerAliveInterval=15",
    "-o", "IPQoS=none",
    "-o", "StrictHostKeyChecking=accept-new",
  ];
}

function buildArchive() {
  const archive = path.join(os.tmpdir(), `3d-ngx-upload-${Date.now()}.zip`);
  run("python3", [RELEASE_PY, "package", archive]);
  return archive;
}

function syncCosIfConfigured() {
  if (NO_COS) {
    console.log("[deploy-agent] 已跳过平台静态资源同步（--no-cos）");
    return;
  }
  if (!fs.existsSync(COS_ENV)) {
    console.log(`[deploy-agent] 未找到 ${COS_ENV}，跳过平台静态资源同步`);
    return;
  }
  console.log("[deploy-agent] 同步平台静态资源");
  run(process.execPath, [path.join(ROOT, "scripts", "sync-cos-assets.mjs"), "--apply"], {
    env: { ...process.env, GUARD_COS_ENV_FILE: COS_ENV },
  });
}

function deployArchive(archive) {
  const opts = sshOptions();
  console.log(`[deploy-agent] 上传发布包到 ${SSH_TARGET}`);
  run("scp", [...opts, archive, `${SSH_TARGET}:${REMOTE_UPLOAD}`]);
  console.log("[deploy-agent] 触发平台发布入口");
  run("ssh", [...opts, SSH_TARGET, `chmod 600 ${REMOTE_UPLOAD} && sudo -n /usr/local/sbin/ngx-deploy`]);
}

function verifyPublicEntry() {
  for (const endpoint of ["/healthz", "/ngx/"]) {
    run("curl", ["--fail", "--silent", "--show-error", "--location", "--max-time", "20", "-o", "/dev/null", "-w", `[deploy-agent] ${DOMAIN}${endpoint} HTTP %{http_code}\\n`, `${DOMAIN}${endpoint}`]);
  }
}

try {
  console.log(`[deploy-agent] 目标 ${DOMAIN}，服务器 ${SSH_TARGET}，${APPLY ? "正式发布" : "预演"}`);
  console.log("[deploy-agent] 运行类型检查");
  runPnpm(["typecheck"]);
  console.log("[deploy-agent] 运行测试");
  runPnpm(["test"]);
  console.log("[deploy-agent] 明文构建");
  runPnpm(fs.existsSync(COS_ENV) && !NO_COS ? ["build:cos"] : ["build"]);
  const archive = buildArchive();
  try {
    if (!APPLY) {
      console.log(`[deploy-agent] 预演完成，发布包已生成：${archive}`);
      console.log(`[deploy-agent] 确认无误后执行 node scripts/deploy-ngx-agent.mjs --apply`);
      process.exit(0);
    }
    syncCosIfConfigured();
    deployArchive(archive);
    verifyPublicEntry();
    if (BROWSER_VERIFY) {
      console.log("[deploy-agent] 运行浏览器验收");
      runPnpm(["verify:cloud"], { env: { ...process.env, TB_BASE: DOMAIN } });
    }
    console.log("[deploy-agent] 发布完成");
  } finally {
    fs.rmSync(archive, { force: true });
  }
} catch (error) {
  console.error(`[deploy-agent] 失败：${error?.message || String(error)}`);
  process.exit(1);
}
