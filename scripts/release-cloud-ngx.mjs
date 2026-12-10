#!/usr/bin/env node
/**
 * 3d-ngx 一键全量发布至腾讯云（COS 静态加速桶 + 43.143.117.44 energy-static /ngx/ 双端同构同步）
 *
 * 自动串联完整四步闭环（解决 deploy-ngx.mjs 默认 --exclude=sites 时新增 2D 素材未同步的问题）：
 *   1. 若本机存在 ~/.config/guard-cos.env（或环境变量 COS_PUBLIC_BASE），自动执行 `pnpm build:cos` + `pnpm sync:cos:apply`；
 *      否则自动回退为同源直出模式 `pnpm build`；
 *   2. 执行 `node scripts/sync-static-assets.mjs --apply --only sites,seed`，将新增的 2D 设备素材与种子绑定 JSON 增量同步至云端 public 目录；
 *   3. 执行 `node scripts/deploy-ngx.mjs --apply`，上传最新前端 dist、刷新硬链接与 .gz 预压缩并平滑重载 energy-static；
 *   4. 对云端 `/ngx/`、冷却水场景 JSON、遥测绑定 JSON 与新增设备 PNG 执行 HTTPS 200 冒烟核验。
 */

import { execFileSync, execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const NODE_BIN_DIR = path.dirname(process.execPath);
const CHILD_ENV = {
  ...process.env,
  PATH: `${NODE_BIN_DIR}:/opt/homebrew/bin:/usr/local/bin:${process.env.PATH || ""}`,
};
const HOST_IP = process.env.GUARD_HOST || "43.143.117.44";
const cosEnvFile = process.env.GUARD_COS_ENV_FILE || path.join(os.homedir(), ".config", "guard-cos.env");
const hasCosConfig = Boolean(process.env.COS_PUBLIC_BASE || process.env.VITE_ASSET_BASE || fs.existsSync(cosEnvFile));

function step(title) {
  console.log(`\n\x1b[1;36m━━ ${title}\x1b[0m`);
}

function run(cmd) {
  execSync(cmd, { cwd: ROOT, stdio: "inherit", env: CHILD_ENV });
}

step("1/4 类型检查与契约单测门禁 (typecheck + vitest)");
run("pnpm typecheck && pnpm test");

if (hasCosConfig) {
  step("2/4 构建 COS 加速生产包并增量同步静态资源至腾讯云 COS (sites + seed + ngx/assets)");
  run("pnpm build:cos && pnpm sync:cos:apply");
} else {
  step("2/4 构建同源 /ngx/ 生产包（未检测到 guard-cos.env，采用 energy-static 直出模式）");
  run("pnpm build");
}

step("3/4 增量同步新增 2D 设备素材与种子绑定文件至腾讯云宿主机 public 目录 (sites, seed)");
run("node scripts/sync-static-assets.mjs --apply --only sites,seed");

step("4/4 发布前端 dist 至腾讯云 /ngx/ 并执行线上 HTTPS 冒烟核验");
run("node scripts/deploy-ngx.mjs --apply");

const verifyUrls = [
  `https://${HOST_IP}/ngx/studio/hmi/hmi-cooling-water-2d`,
  `https://${HOST_IP}/ngx/studio/hmi/hmi-hvac-light-2d`,
  `https://${HOST_IP}/ngx/seed/cooling-water-2d.json`,
  `https://${HOST_IP}/ngx/seed/cooling-water-2d-bindings.json`,
  `https://${HOST_IP}/ngx/seed/hvac-light-2d.json`,
  `https://${HOST_IP}/ngx/seed/hvac-light-2d-bindings.json`,
  `https://${HOST_IP}/ngx/sites/equipment/five-fan-cooling-tower.png`,
  `https://${HOST_IP}/ngx/sites/ui-assets/backgrounds/cooling-water-workshop-bg.png`,
];

console.log("\n\x1b[1;32m✓ 线上新增冷却水二维组态与素材可达性核验：\x1b[0m");
for (const url of verifyUrls) {
  const code = execFileSync(
    "curl",
    ["-sk", "-o", "/dev/null", "-w", "%{http_code}", "--max-time", "12", "-H", `Host: ${HOST_IP}`, url],
    { encoding: "utf8", env: CHILD_ENV },
  ).trim();
  console.log(`  [${code === "200" ? "PASS" : "FAIL"}] HTTP ${code}  ${url}`);
  if (code !== "200") {
    process.exit(1);
  }
}
console.log("\n\x1b[1;32m✓ 3d-ngx 全量发布与冷却水二维组态上线验证全部通过！\x1b[0m");
