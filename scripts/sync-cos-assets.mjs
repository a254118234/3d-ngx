#!/usr/bin/env node
/**
 * 同步 `apps/web/public/{models,sites,docs,template-packs,seed,dictionaries}`、
 * `apps/web/dist/assets/*`（-> `/ngx/assets/*`）与 `twin-api-bridge-v3.js`（-> `/ngx/twin-api-bridge-v3.js`）
 * 全量静态资源至腾讯云 COS，
 * 并幂等配置 Bucket CORS 与按前缀收敛的公共读 Bucket Policy（保持 /topology/* 与 /waveform/* 私有）。
 *
 * 环境变量（从 process.env 或 ~/.config/guard-cos.env 读取，绝不打印任何密钥）：
 *   COS_BUCKET, COS_REGION, COS_ENDPOINT, COS_PUBLIC_BASE, COS_SECRET_ID, COS_SECRET_KEY
 *
 * 用法：
 *   node scripts/sync-cos-assets.mjs            # dry-run（仅统计本地文件清单）
 *   node scripts/sync-cos-assets.mjs --apply    # 配置 CORS + Policy + 增量并发上传
 *   node scripts/sync-cos-assets.mjs --apply --force  # 强制全量覆盖上传
 */

import crypto from "node:crypto";
import fs from "node:fs";
import https from "node:https";
import os from "node:os";
import path from "node:path";

const PUBLIC_ROOT = new URL("../apps/web/public/", import.meta.url).pathname;
const DIST_ASSETS_DIR = new URL("../apps/web/dist/assets/", import.meta.url).pathname;
const BRIDGE_FILE = path.join(PUBLIC_ROOT, "twin-api-bridge-v3.js");
const STATIC_PREFIXES = ["models", "sites", "docs", "template-packs", "seed", "dictionaries"];
const POLICY_RESOURCE_SUFFIXES = [
  ...STATIC_PREFIXES.map((p) => `${p}/*`),
  "ngx/assets/*",
  "ngx/twin-api-bridge-v3.js",
];
const CACHE_CONTROL_STATIC = "public, max-age=2592000";
const CACHE_CONTROL_IMMUTABLE = "public, max-age=31536000, immutable";
const CACHE_CONTROL_BRIDGE = "public, max-age=3600";

const argv = process.argv.slice(2);
const APPLY = argv.includes("--apply");
const FORCE = argv.includes("--force");
const ONLY_STATIC = argv.includes("--only-static");

function loadCosEnv() {
  const envCandidates = [
    process.env.GUARD_COS_ENV_FILE,
    path.join(os.homedir(), ".config", "guard-cos.env"),
    "/Users/cuijinlong/.config/guard-cos.env",
  ].filter(Boolean);
  const envFile = envCandidates.find((p) => fs.existsSync(p)) || envCandidates[0];
  const vars = {};
  let rawEnvContent = "";
  try {
    if (envFile && fs.existsSync(envFile)) {
      rawEnvContent = fs.readFileSync(envFile, "utf8");
    }
  } catch {
    rawEnvContent = "";
  }
  if (rawEnvContent) {
    const lines = rawEnvContent.split(/\r?\n/);
    for (const raw of lines) {
      const line = raw.trim();
      if (!line || line.startsWith("#")) continue;
      const cleaned = line.replace(/^export\s+/, "");
      const eq = cleaned.indexOf("=");
      if (eq <= 0) continue;
      const k = cleaned.slice(0, eq).trim();
      let v = cleaned.slice(eq + 1).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
        v = v.slice(1, -1);
      }
      vars[k] = v;
    }
  }
  const get = (k, fallback = "") => (process.env[k] || vars[k] || fallback).trim();
  const bucket = get("COS_BUCKET");
  const region = get("COS_REGION", "ap-shanghai");
  const secretId = get("COS_SECRET_ID");
  const secretKey = get("COS_SECRET_KEY");
  const host = `${bucket}.cos.${region}.myqcloud.com`;
  const publicBase = get("COS_PUBLIC_BASE", `https://${host}`).replace(/\/+$/, "");

  if (APPLY && (!bucket || !region || !secretId || !secretKey)) {
    throw new Error("缺少 COS 必填配置（请检查 ~/.config/guard-cos.env 中的 COS_BUCKET / COS_REGION / COS_SECRET_ID / COS_SECRET_KEY）");
  }
  const appIdMatch = /-(\d+)$/.exec(bucket);
  const appId = appIdMatch ? appIdMatch[1] : "";
  return { bucket, region, host, publicBase, appId, secretId, secretKey };
}

function cosUrlEncode(str) {
  return encodeURIComponent(str)
    .replace(/!/g, "%21")
    .replace(/'/g, "%27")
    .replace(/\(/g, "%28")
    .replace(/\)/g, "%29")
    .replace(/\*/g, "%2A");
}

function signCosRequest({ secretId, secretKey, method, rawPathname, queryParams = {}, headersToSign = {} }) {
  const now = Math.floor(Date.now() / 1000);
  const keyTime = `${now - 60};${now + 3600}`;
  const signKey = crypto.createHmac("sha1", secretKey).update(keyTime).digest("hex");

  const paramEntries = Object.entries(queryParams).map(([k, v]) => [k.toLowerCase(), String(v ?? "")]);
  paramEntries.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const urlParamList = paramEntries.map(([k]) => cosUrlEncode(k)).join(";");
  const httpParameters = paramEntries.map(([k, v]) => `${cosUrlEncode(k)}=${cosUrlEncode(v)}`).join("&");

  const headerEntries = Object.entries(headersToSign).map(([k, v]) => [k.toLowerCase(), String(v ?? "").trim()]);
  headerEntries.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const headerList = headerEntries.map(([k]) => cosUrlEncode(k)).join(";");
  const httpHeaders = headerEntries.map(([k, v]) => `${cosUrlEncode(k)}=${cosUrlEncode(v)}`).join("&");

  const httpString = `${method.toLowerCase()}\n${rawPathname}\n${httpParameters}\n${httpHeaders}\n`;
  const sha1Http = crypto.createHash("sha1").update(httpString, "utf8").digest("hex");
  const stringToSign = `sha1\n${keyTime}\n${sha1Http}\n`;
  const signature = crypto.createHmac("sha1", signKey).update(stringToSign, "utf8").digest("hex");

  return [
    "q-sign-algorithm=sha1",
    `q-ak=${secretId}`,
    `q-sign-time=${keyTime}`,
    `q-key-time=${keyTime}`,
    `q-header-list=${headerList}`,
    `q-url-param-list=${urlParamList}`,
    `q-signature=${signature}`,
  ].join("&");
}

const keepAliveAgent = new https.Agent({ keepAlive: true, maxSockets: 16 });

function cosRequest(cfg, { method, rawPathname = "/", queryParams = {}, headers = {}, body = null }) {
  return new Promise((resolve, reject) => {
    const encodedPath =
      rawPathname === "/"
        ? "/"
        : "/" +
          rawPathname
            .replace(/^\/+/, "")
            .split("/")
            .map((seg) => cosUrlEncode(seg))
            .join("/");

    const qsParts = Object.entries(queryParams).map(([k, v]) =>
      v === "" || v === null || v === undefined ? encodeURIComponent(k) : `${encodeURIComponent(k)}=${encodeURIComponent(v)}`,
    );
    const reqPath = qsParts.length > 0 ? `${encodedPath}?${qsParts.join("&")}` : encodedPath;

    const reqHeaders = { Host: cfg.host, ...headers };
    if (body !== null) {
      reqHeaders["Content-Length"] = String(Buffer.byteLength(body));
    }

    const headersToSign = { Host: cfg.host };
    for (const k of ["Content-Type", "Content-MD5", "Cache-Control"]) {
      if (reqHeaders[k] !== undefined) headersToSign[k] = reqHeaders[k];
    }

    reqHeaders.Authorization = signCosRequest({
      secretId: cfg.secretId,
      secretKey: cfg.secretKey,
      method,
      rawPathname,
      queryParams,
      headersToSign,
    });

    const req = https.request(
      {
        hostname: cfg.host,
        port: 443,
        method,
        path: reqPath,
        headers: reqHeaders,
        agent: keepAliveAgent,
        timeout: 300000,
      },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          resolve({
            status: res.statusCode || 0,
            headers: res.headers,
            body: Buffer.concat(chunks).toString("utf8"),
          });
        });
      },
    );
    req.on("timeout", () => req.destroy(new Error(`COS 请求超时: ${method} ${rawPathname}`)));
    req.on("error", reject);
    if (body !== null) req.write(body);
    req.end();
  });
}

function contentTypeFor(relPath) {
  const ext = path.extname(relPath).toLowerCase();
  switch (ext) {
    case ".glb":
      return "model/gltf-binary";
    case ".gltf":
      return "model/gltf+json";
    case ".splat":
    case ".ksplat":
    case ".sog":
    case ".ply":
      return "application/octet-stream";
    case ".webp":
      return "image/webp";
    case ".png":
      return "image/png";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".gif":
      return "image/gif";
    case ".svg":
      return "image/svg+xml";
    case ".ico":
      return "image/x-icon";
    case ".lcc2":
    case ".json":
    case ".map":
      return "application/json; charset=utf-8";
    case ".pdf":
      return "application/pdf";
    case ".md":
    case ".txt":
      return "text/plain; charset=utf-8";
    case ".html":
      return "text/html; charset=utf-8";
    case ".js":
    case ".mjs":
      return "application/javascript; charset=utf-8";
    case ".css":
      return "text/css; charset=utf-8";
    case ".woff2":
      return "font/woff2";
    case ".woff":
      return "font/woff";
    case ".ttf":
      return "font/ttf";
    case ".otf":
      return "font/otf";
    case ".wasm":
      return "application/wasm";
    default:
      return "application/octet-stream";
  }
}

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

function collectLocalFiles() {
  const items = [];
  const pushFile = (abs, relKey, cacheControl, group) => {
    const buf = fs.readFileSync(abs);
    const md5Hex = crypto.createHash("md5").update(buf).digest("hex");
    items.push({
      relKey,
      absPath: abs,
      size: buf.length,
      md5Hex,
      contentType: contentTypeFor(relKey),
      cacheControl,
      group,
    });
  };
  const walk = (absDir, relPrefix, cacheControl, group) => {
    if (!fs.existsSync(absDir)) return;
    for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
      if (isExcluded(entry.name)) continue;
      const abs = path.join(absDir, entry.name);
      const rel = `${relPrefix}/${entry.name}`;
      if (entry.isDirectory()) {
        walk(abs, rel, cacheControl, group);
      } else if (entry.isFile()) {
        pushFile(abs, rel, cacheControl, group);
      }
    }
  };
  for (const prefix of STATIC_PREFIXES) {
    walk(path.join(PUBLIC_ROOT, prefix), prefix, CACHE_CONTROL_STATIC, `/${prefix}/*`);
  }
  if (!ONLY_STATIC && fs.existsSync(DIST_ASSETS_DIR)) {
    walk(DIST_ASSETS_DIR, "ngx/assets", CACHE_CONTROL_IMMUTABLE, "/ngx/assets/*");
  }
  if (!ONLY_STATIC && fs.existsSync(BRIDGE_FILE)) {
    pushFile(BRIDGE_FILE, "ngx/twin-api-bridge-v3.js", CACHE_CONTROL_BRIDGE, "/ngx/twin-api-bridge-v3.js");
  }
  return items;
}

async function configureCors(cfg) {
  const xml = [
    "<CORSConfiguration>",
    "  <CORSRule>",
    "    <ID>ngx-static-cors</ID>",
    "    <AllowedOrigin>*</AllowedOrigin>",
    "    <AllowedMethod>GET</AllowedMethod>",
    "    <AllowedMethod>HEAD</AllowedMethod>",
    "    <AllowedHeader>*</AllowedHeader>",
    "    <ExposeHeader>ETag</ExposeHeader>",
    "    <ExposeHeader>Content-Length</ExposeHeader>",
    "    <ExposeHeader>Accept-Ranges</ExposeHeader>",
    "    <ExposeHeader>Content-Type</ExposeHeader>",
    "    <MaxAgeSeconds>86400</MaxAgeSeconds>",
    "  </CORSRule>",
    "</CORSConfiguration>",
  ].join("\n");
  const bodyBuf = Buffer.from(xml, "utf8");
  const md5B64 = crypto.createHash("md5").update(bodyBuf).digest("base64");
  const res = await cosRequest(cfg, {
    method: "PUT",
    rawPathname: "/",
    queryParams: { cors: "" },
    headers: {
      "Content-Type": "application/xml",
      "Content-MD5": md5B64,
    },
    body: bodyBuf,
  });
  if (res.status === 403) {
    console.warn(
      "[cos] ! 存储桶为角色权限模式或当前子账号无 PutBucketCORS 权限 (HTTP 403)，跳过 API 自动写 CORS（请在腾讯云 COS 控制台确认已添加 AllowedOrigin=* 的 GET/HEAD 跨域规则）",
    );
    return;
  }
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`配置 COS CORS 失败 (HTTP ${res.status}): ${res.body.slice(0, 400)}`);
  }
  console.log(`[cos] ✓ Bucket CORS 已配置 (HTTP ${res.status})`);
}

async function configureScopedPolicy(cfg) {
  if (!cfg.appId) {
    throw new Error(`无法从 COS_BUCKET (${cfg.bucket}) 提取 APPID`);
  }
  const targetResources = POLICY_RESOURCE_SUFFIXES.map(
    (suffix) => `qcs::cos:${cfg.region}:uid/${cfg.appId}:${cfg.bucket}/${suffix}`,
  );

  // 先读取已有策略，保留任何非静态公共读的自定义授权语句
  let preservedStatements = [];
  const existing = await cosRequest(cfg, {
    method: "GET",
    rawPathname: "/",
    queryParams: { policy: "" },
  });
  if (existing.status === 200 && existing.body) {
    try {
      const parsed = JSON.parse(existing.body);
      const stmts = Array.isArray(parsed?.Statement) ? parsed.Statement : [];
      preservedStatements = stmts.filter((st) => {
        const resList = Array.isArray(st?.Resource) ? st.Resource : [];
        const isAnyoneAllow =
          Array.isArray(st?.Principal?.qcs) &&
          st.Principal.qcs.includes("qcs::cam::anyone:anyone") &&
          String(st?.Effect || "").toLowerCase() === "allow";
        const isOurStmt =
          isAnyoneAllow && resList.length > 0 && resList.every((r) => targetResources.includes(r));
        return !isOurStmt;
      });
    } catch {
      preservedStatements = [];
    }
  }

  const policyDoc = {
    version: "2.0",
    Statement: [
      ...preservedStatements,
      {
        Principal: { qcs: ["qcs::cam::anyone:anyone"] },
        Effect: "allow",
        Action: ["name/cos:GetObject", "name/cos:HeadObject"],
        Resource: targetResources,
      },
    ],
  };

  const bodyBuf = Buffer.from(JSON.stringify(policyDoc), "utf8");
  const md5B64 = crypto.createHash("md5").update(bodyBuf).digest("base64");
  const res = await cosRequest(cfg, {
    method: "PUT",
    rawPathname: "/",
    queryParams: { policy: "" },
    headers: {
      "Content-Type": "application/json",
      "Content-MD5": md5B64,
    },
    body: bodyBuf,
  });
  if (res.status === 403) {
    console.warn(
      `[cos] ! 存储桶为角色权限模式或当前子账号无 PutBucketPolicy 权限 (HTTP 403)，跳过 API 自动写策略（请在腾讯云 COS 控制台为静态目录 ${POLICY_RESOURCE_SUFFIXES.map((s) => `/${s}`).join(", ")} 开启匿名只读，保持 /topology/* 与 /waveform/* 私有）`,
    );
    return;
  }
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`配置 COS Bucket Policy 失败 (HTTP ${res.status}): ${res.body.slice(0, 400)}`);
  }
  console.log(
    `[cos] ✓ Scoped Public-Read Policy 已生效（仅限 ${POLICY_RESOURCE_SUFFIXES.map((s) => `/${s}`).join(", ")}；/topology/* 与 /waveform/* 保持私有）`,
  );
}

function normalizeCacheControl(val) {
  return String(val || "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

async function syncOneFile(cfg, item) {
  const rawPathname = `/${item.relKey}`;
  if (!FORCE) {
    try {
      const head = await cosRequest(cfg, { method: "HEAD", rawPathname });
      const remoteEtag = String(head.headers?.etag || "").replace(/"/g, "").toLowerCase();
      const remoteCt = String(head.headers?.["content-type"] || "").toLowerCase();
      const remoteCc = normalizeCacheControl(head.headers?.["cache-control"]);
      const expectCtPrefix = item.contentType.split(";")[0].trim().toLowerCase();
      if (
        head.status === 200 &&
        remoteEtag === item.md5Hex.toLowerCase() &&
        remoteCt.startsWith(expectCtPrefix) &&
        remoteCc === normalizeCacheControl(item.cacheControl)
      ) {
        return "skipped";
      }
    } catch {
      // fall through to upload
    }
  }

  const buf = fs.readFileSync(item.absPath);
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const md5B64 = crypto.createHash("md5").update(buf).digest("base64");
      const put = await cosRequest(cfg, {
        method: "PUT",
        rawPathname,
        headers: {
          "Content-Type": item.contentType,
          "Cache-Control": item.cacheControl,
          "Content-MD5": md5B64,
        },
        body: buf,
      });
      if (put.status >= 200 && put.status < 300) {
        return "uploaded";
      }
      lastErr = new Error(`PUT ${rawPathname} HTTP ${put.status}: ${put.body.slice(0, 200)}`);
    } catch (err) {
      lastErr = err;
    }
    await new Promise((r) => setTimeout(r, attempt * 600));
  }
  throw lastErr;
}

async function main() {
  const cfg = loadCosEnv();
  const files = collectLocalFiles();
  const totalBytes = files.reduce((acc, f) => acc + f.size, 0);

  console.log(
    `[cos] 目标 Bucket: ${cfg.bucket} (${cfg.region}) | 基址: ${cfg.publicBase} | 本地文件: ${files.length} 个 (${(totalBytes / 1048576).toFixed(2)} MB) ${APPLY ? "[APPLY]" : "[DRY-RUN]"}`,
  );

  const groups = POLICY_RESOURCE_SUFFIXES.map((s) => `/${s}`);
  for (const g of groups) {
    const sub = files.filter((f) => f.group === g);
    const sz = sub.reduce((a, b) => a + b.size, 0);
    console.log(`  ${g.padEnd(28)} : ${String(sub.length).padStart(4)} 个文件 (${(sz / 1048576).toFixed(2)} MB)`);
  }

  if (!APPLY) {
    console.log("[cos] dry-run 完成。添加 --apply 执行配置与上传。");
    return;
  }

  await configureCors(cfg);
  await configureScopedPolicy(cfg);

  let uploaded = 0;
  let skipped = 0;
  let cursor = 0;
  const CONCURRENCY = 8;

  const workers = Array.from({ length: CONCURRENCY }, async () => {
    while (cursor < files.length) {
      const idx = cursor++;
      const item = files[idx];
      const status = await syncOneFile(cfg, item);
      if (status === "uploaded") uploaded++;
      else skipped++;
      const done = uploaded + skipped;
      if (done % 40 === 0 || done === files.length) {
        console.log(`  进度: ${done}/${files.length} (新增/更新: ${uploaded}, 命中跳过: ${skipped})`);
      }
    }
  });

  await Promise.all(workers);
  console.log(`[cos] ✓ 同步完成：共 ${files.length} 个文件（上传 ${uploaded}，未变跳过 ${skipped}）`);
}

main().catch((err) => {
  console.error("[cos] 失败:", err?.message || String(err));
  process.exit(1);
});
