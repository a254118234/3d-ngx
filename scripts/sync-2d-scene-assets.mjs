#!/usr/bin/env node
/**
 * 2D 工艺场景 JSON 素材自动提取、去重入库与协议对齐流水线 (`pnpm sync:2d-scene`)
 *
 * 解决痛点：
 *   上游 2d-ngx (`industrial-config-editor` v1) 导出的场景 JSON 往往把高清设备 PNG / 背景图全部以
 *   `data:image/png;base64,...` 内联进每个图元（例如 `冷却水.json` 单文件高达 73.3 MB，同款红水泵重复内联 12 次），
 *   既超出 ThingsBoard 单属性 10 MB 上限，又可能携带新增的管线样式 (`style`)、介质 (`kind`) 或特效 (`effects`)。
 *
 * 本工具提供可重复的一键对齐能力，每次有新的 2D 场景 JSON 交付过来时只需执行：
 *   pnpm sync:2d-scene <path/to/新场景.json> [--scene-out apps/web/public/seed/xxx-2d.json] [--dry-run]
 *
 * 自动完成五件事：
 *   1. 按原始二进制 SHA-256 扫描提取场景内全部唯一内联素材（设备图元 + 画布底图），自动去重并落盘到
 *      `apps/web/public/sites/equipment/` 或 `apps/web/public/sites/ui-assets/backgrounds/`；
 *   2. 计算与 `@idt/hmi-core/assets` 同构的 `dataUrlFingerprint`，幂等回写 `packages/hmi-core/src/assets.ts`
 *      （自动维护 `SGUE_ASSETS`、`SGUE_TOTAL_ASSETS` 与 `SGUE_CATEGORY_COUNTS`），使新设备素材直接出现在左侧「工艺设备」素材库；
 *   3. 反向校验场景内所有 `pipes[].kind`、`pipes[].style`、`effects[].kind` 是否已在 `@idt/hmi-core` 注册，
 *      若上游新增未知管线样式/特效则立即显式告警阻断，绝不静默降级为默认样式；
 *   4. 将 70MB+ 内联 JSON 瘦身重写为引用 `/sites/...` 标准可移植静态路径的轻量工程 JSON（通常 < 50 KB），
 *      并自动把 `ChatGPT 图像...` 等临时文件名规范化为带序号的工业设备名称；
 *   5. 自动触发 `@idt/hmi-core` `.d.ts` 类型声明重编，确保前端零手工对齐成本。
 */

import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const PUBLIC_DIR = path.join(ROOT, "apps/web/public");
const EQUIP_DIR = path.join(PUBLIC_DIR, "sites/equipment");
const BG_DIR = path.join(PUBLIC_DIR, "sites/ui-assets/backgrounds");
const ASSETS_TS_PATH = path.join(ROOT, "packages/hmi-core/src/assets.ts");
const MODEL_TS_PATH = path.join(ROOT, "packages/hmi-core/src/model.ts");
const ANIMS_TS_PATH = path.join(ROOT, "packages/hmi-core/src/animations.ts");
const ALIAS_MAP_PATH = path.join(__dirname, "2d-asset-aliases.json");

function computeSgueDataUrlFingerprint(dataUrl) {
  const len = dataUrl.length;
  if (len < 64) return `raw:${len}:${dataUrl}`;
  const commaIdx = dataUrl.indexOf(",");
  const bodyStart = commaIdx >= 0 ? commaIdx + 1 : 0;
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  const step = Math.max(1, Math.floor((len - bodyStart) / 4096));
  for (let i = bodyStart; i < len; i += step) {
    const c = dataUrl.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= (c + (i & 0xff)) & 0xff;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  const mid = bodyStart + ((len - bodyStart) >> 1);
  const sample =
    dataUrl.slice(bodyStart, bodyStart + 24) +
    dataUrl.slice(Math.max(bodyStart, mid - 12), mid + 12) +
    dataUrl.slice(Math.max(bodyStart, len - 24));
  let h3 = 0x811c9dc5;
  for (let j = 0; j < sample.length; j += 1) {
    h3 ^= sample.charCodeAt(j);
    h3 = Math.imul(h3, 0x01000193) >>> 0;
  }
  return `fp1:${len - bodyStart}:${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}${h3.toString(16).padStart(8, "0")}`;
}

function uiEscape(value) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[ch] ?? ch,
  );
}

function buildBackgroundWrapperSvgDataUrl(ui, width, height) {
  const strokeWidth = Math.max(0, Number(ui?.strokeWidth ?? 0));
  const opacity = Math.max(0, Math.min(1, Number(ui?.opacity ?? 1)));
  const src = uiEscape(ui?.src || "");
  const inner =
    `<defs><linearGradient id="ui-gradient" gradientTransform="rotate(90,0.5,0.5)">` +
    `<stop stop-color="#1683ff" stop-opacity="1"/><stop offset="1" stop-color="#35d5ff" stop-opacity="1"/>` +
    `</linearGradient><filter id="ui-shadow" x="-50%" y="-50%" width="200%" height="200%">` +
    `<feDropShadow dx="0" dy="2" stdDeviation="4" flood-color="#35d5ff" flood-opacity="1"/></filter></defs>` +
    `<g opacity="${opacity}"><image href="${src}" width="${width}" height="${height}" preserveAspectRatio="none"/></g>`;
  return (
    "data:image/svg+xml;charset=utf-8," +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${inner}</svg>`,
    )
  );
}

function parseDataUrl(durl) {
  if (typeof durl !== "string" || !/^data:image\/(?:png|jpe?g|webp|gif|avif);base64,/i.test(durl)) {
    return null;
  }
  const commaIdx = durl.indexOf(",");
  if (commaIdx < 0) return null;
  const header = durl.slice(0, commaIdx);
  const mime = header.slice(5).split(";")[0].toLowerCase();
  const extMap = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/jpg": "jpg",
    "image/webp": "webp",
    "image/gif": "gif",
    "image/avif": "avif",
  };
  const ext = extMap[mime] || "png";
  const raw = Buffer.from(durl.slice(commaIdx + 1), "base64");
  const sha256 = crypto.createHash("sha256").update(raw).digest("hex");
  let pxW = null;
  let pxH = null;
  if (ext === "png" && raw.length >= 24 && raw.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    pxW = raw.readUInt32BE(16);
    pxH = raw.readUInt32BE(20);
  }
  return {
    mime,
    ext,
    raw,
    sha256,
    shortSha: sha256.slice(0, 12),
    pxW,
    pxH,
    fingerprint: computeSgueDataUrlFingerprint(durl),
  };
}

function sanitizeSlug(text, fallback) {
  const ascii = String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return ascii.length >= 3 ? ascii.slice(0, 48) : fallback;
}

function isTempAiName(name) {
  const t = String(name || "").trim();
  return /^(?:ChatGPT\s*图像|未命名|设备|图层|素材|image[-_\s]*\d+|图层[-_\s]*\d+)$/i.test(t) || /^(?:ChatGPT\s*图像)/i.test(t);
}

function parseRegisteredModelEnums() {
  const modelSrc = fs.readFileSync(MODEL_TS_PATH, "utf8");
  const animSrc = fs.readFileSync(ANIMS_TS_PATH, "utf8");

  const presetMatches = [...modelSrc.matchAll(/\{\s*id:\s*"([^"]+)",\s*label:\s*"([^"]+)"/g)];
  const pipePresets = new Set(presetMatches.map((m) => m[1]));

  const styleBlock = modelSrc.match(/export const SGUE_PIPE_STYLE_IDS = \[([\s\S]*?)\] as const;/);
  const pipeStyles = new Set(
    styleBlock ? [...styleBlock[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]) : [],
  );

  const animMatches = [...animSrc.matchAll(/\{\s*key:\s*"([^"]+)",\s*name:\s*"([^"]+)"/g)];
  const animKeys = new Set(animMatches.map((m) => m[1]));

  return { pipePresets, pipeStyles, animKeys };
}

function parseExistingSgueAssets() {
  const src = fs.readFileSync(ASSETS_TS_PATH, "utf8");
  const startMarker = "export const SGUE_ASSETS: SgueAsset[] = ";
  const startIdx = src.indexOf(startMarker);
  if (startIdx < 0) throw new Error("Cannot locate SGUE_ASSETS in assets.ts");
  const arrStart = startIdx + startMarker.length;
  const endMarker = "\nexport function assetsForTab(";
  const endIdx = src.indexOf(endMarker, arrStart);
  if (endIdx < 0) throw new Error("Cannot locate assetsForTab after SGUE_ASSETS in assets.ts");
  const jsonText = src.slice(arrStart, endIdx).trim();
  const list = JSON.parse(jsonText);
  return { src, startIdx, endIdx, list };
}

function writeUpdatedSgueAssets(parsedInfo, nextList) {
  const counts = {};
  const orderedCats = ["工艺设备", "背景", "动画素材", "边框", "按钮", "标签", "图标", "文字", "SVG 图标"];
  for (const cat of orderedCats) {
    const cnt = nextList.filter((a) => a.category === cat).length;
    if (cnt > 0) counts[cat] = cnt;
  }

  let prefix = parsedInfo.src.slice(0, parsedInfo.startIdx);
  prefix = prefix.replace(
    /export const SGUE_TOTAL_ASSETS = \d+/,
    `export const SGUE_TOTAL_ASSETS = ${nextList.length}`,
  );
  prefix = prefix.replace(
    /export const SGUE_CATEGORY_COUNTS: Record<string, number> = \{[\s\S]*?\n\}/,
    `export const SGUE_CATEGORY_COUNTS: Record<string, number> = ${JSON.stringify(counts, null, 2)}`,
  );

  const suffix = parsedInfo.src.slice(parsedInfo.endIdx);
  const rebuilt = `${prefix}export const SGUE_ASSETS: SgueAsset[] = ${JSON.stringify(nextList, null, 2)}\n${suffix}`;
  fs.writeFileSync(ASSETS_TS_PATH, rebuilt, "utf8");
}

function main() {
  const args = process.argv.slice(2);
  if (args.length === 0 || args.includes("-h") || args.includes("--help")) {
    console.log("用法: node scripts/sync-2d-scene-assets.mjs <scene.json> [--scene-out apps/web/public/seed/xxx-2d.json] [--dry-run]");
    process.exit(args.length === 0 ? 1 : 0);
  }

  const inputPath = path.resolve(process.cwd(), args[0]);
  if (!fs.existsSync(inputPath)) {
    console.error(`✗ 找不到输入场景文件: ${inputPath}`);
    process.exit(1);
  }
  const dryRun = args.includes("--dry-run");
  const outIdx = args.indexOf("--scene-out");
  const sceneOutPath = outIdx >= 0 && args[outIdx + 1] ? path.resolve(process.cwd(), args[outIdx + 1]) : null;
  const prefixIdx = args.indexOf("--prefix");
  const namePrefix = prefixIdx >= 0 && args[prefixIdx + 1] ? String(args[prefixIdx + 1]).trim() : "";
  const subdirIdx = args.indexOf("--subdir");
  const equipSubdir = subdirIdx >= 0 && args[subdirIdx + 1] ? String(args[subdirIdx + 1]).trim().replace(/^\/+|\/+$/g, "") : "";

  const rawStat = fs.statSync(inputPath);
  const wire = JSON.parse(fs.readFileSync(inputPath, "utf8"));
  if (wire.app !== "industrial-config-editor") {
    console.error(`✗ 非法 2D 工程格式: app=${wire.app}（期望 industrial-config-editor）`);
    process.exit(1);
  }

  const aliasMap = fs.existsSync(ALIAS_MAP_PATH)
    ? JSON.parse(fs.readFileSync(ALIAS_MAP_PATH, "utf8"))
    : {};

  // 1. 协议枚举反向对齐检查（管线介质 / 管线样式 / 动态特效）
  const { pipePresets, pipeStyles, animKeys } = parseRegisteredModelEnums();
  const unknownPipeKinds = new Set();
  const unknownPipeStyles = new Set();
  const unknownEffects = new Set();

  for (const p of wire.pipes || []) {
    if (p?.kind && !pipePresets.has(p.kind)) unknownPipeKinds.add(p.kind);
    if (p?.style && !pipeStyles.has(p.style)) unknownPipeStyles.add(p.style);
  }
  for (const e of wire.effects || []) {
    if (e?.kind && !animKeys.has(e.kind)) unknownEffects.add(e.kind);
  }

  if (unknownPipeKinds.size > 0 || unknownPipeStyles.size > 0 || unknownEffects.size > 0) {
    console.error("✗ 检测到上游场景包含尚未在 @idt/hmi-core 对齐的新增枚举（严禁静默降级）：");
    if (unknownPipeKinds.size) console.error("  - 未注册管线介质 (pipes[].kind):", [...unknownPipeKinds].join(", "));
    if (unknownPipeStyles.size) console.error("  - 未注册管线样式 (pipes[].style):", [...unknownPipeStyles].join(", "));
    if (unknownEffects.size) console.error("  - 未注册动画特效 (effects[].kind):", [...unknownEffects].join(", "));
    process.exit(2);
  }

  // 2. 扫描既有 public/sites 磁盘文件建立 SHA-256 索引
  fs.mkdirSync(EQUIP_DIR, { recursive: true });
  fs.mkdirSync(BG_DIR, { recursive: true });

  const parsedAssetsInfo = parseExistingSgueAssets();
  const assetList = [...parsedAssetsInfo.list];
  const bySha = new Map();
  const byFingerprint = new Map();
  let maxNumericId = 190;
  for (const item of assetList) {
    const n = Number(item.id);
    if (Number.isFinite(n) && n > maxNumericId) maxNumericId = n;
    if (item.sha256) bySha.set(item.sha256, item);
    if (item.dataUrlFingerprint) byFingerprint.set(item.dataUrlFingerprint, item);
    if (item.diskDataUrlFingerprint) byFingerprint.set(item.diskDataUrlFingerprint, item);
  }

  const sceneBaseSlug = sanitizeSlug(path.basename(inputPath, path.extname(inputPath)), "scene");
  const discovered = new Map(); // sha256 -> metadata
  let autoEquipSeq = 0;

  function registerBitmapCandidate(durl, ctx) {
    const info = parseDataUrl(durl);
    if (!info || info.raw.length < 2048) return null;
    if (discovered.has(info.sha256)) {
      const existing = discovered.get(info.sha256);
      existing.occurrences += 1;
      return existing;
    }
    const existingCat = bySha.get(info.sha256) || byFingerprint.get(info.fingerprint) || null;
    const alias = aliasMap[info.shortSha] || aliasMap[info.sha256] || null;
    const isBg = ctx.isBackground || alias?.category === "背景" || existingCat?.category === "背景";
    const category = isBg ? "背景" : (alias?.category || existingCat?.category || "工艺设备");
    const baseSlug = alias?.slug || `${sanitizeSlug(ctx.rawName, isBg ? `${sceneBaseSlug}-bg` : "equip")}-${info.shortSha.slice(0, 8)}`;
    const fileName = `${baseSlug}.${info.ext}`;
    const equipFolder = equipSubdir ? `/sites/equipment/${equipSubdir}` : "/sites/equipment";
    const relUrl = existingCat?.src || (isBg
      ? `/sites/ui-assets/backgrounds/${fileName}`
      : `${equipFolder}/${fileName}`);
    const diskPath = path.join(PUBLIC_DIR, relUrl.replace(/^\/+/, ""));
    let fallbackLabel;
    if (isBg) {
      fallbackLabel = namePrefix ? `${namePrefix} · 工艺场景底图` : `场景底图_${info.shortSha.slice(0, 6)}`;
    } else {
      autoEquipSeq += 1;
      const seqStr = String(autoEquipSeq).padStart(2, "0");
      fallbackLabel = namePrefix ? `${namePrefix} · 暖通风柜设备 ${seqStr}` : `工艺设备_${info.shortSha.slice(0, 6)}`;
    }
    const cleanName = existingCat?.name
      || alias?.name
      || (!isTempAiName(ctx.rawName) && ctx.rawName ? String(ctx.rawName).trim() : fallbackLabel);

    const entry = {
      ...info,
      isBg,
      category,
      relUrl,
      diskPath,
      cleanName,
      alreadyOnDisk: Boolean(existingCat && fs.existsSync(diskPath)),
      boxW: Math.max(24, Math.round(Number(ctx.w) || info.pxW || 160)),
      boxH: Math.max(24, Math.round(Number(ctx.h) || info.pxH || 120)),
      contentBounds: ctx.contentBounds || { x: 0, y: 0, w: 1, h: 1 },
      occurrences: 1,
    };
    discovered.set(info.sha256, entry);
    return entry;
  }

  if (typeof wire.backgroundSrc === "string" && wire.backgroundSrc.startsWith("data:image/")) {
    registerBitmapCandidate(wire.backgroundSrc, {
      isBackground: true,
      rawName: "底层画布",
      w: wire.canvasSize?.width || 1920,
      h: wire.canvasSize?.height || 1080,
    });
  }

  for (const d of wire.devices || []) {
    if (!d || typeof d !== "object") continue;
    const isBg = d.id === "canvas-background" || d?.ui?.kind === "background";
    if (isBg && d?.ui?.src) {
      registerBitmapCandidate(d.ui.src, {
        isBackground: true,
        rawName: d.name,
        w: d.w,
        h: d.h,
      });
    } else if (!d.ui && typeof d.src === "string") {
      registerBitmapCandidate(d.src, {
        isBackground: false,
        rawName: d.name,
        w: d.w,
        h: d.h,
        contentBounds: d.contentBounds,
      });
    }
  }

  // 3. 落盘唯一图像素材（设备图元超 768px 自动等比优化体积并 100% 保留透明通道，背景保持 1920px）并更新 SGUE_ASSETS
  let newlyAddedAssets = 0;
  let updatedFingerprints = 0;
  for (const item of discovered.values()) {
    let diskFingerprint = item.fingerprint;
    if (!dryRun) {
      fs.mkdirSync(path.dirname(item.diskPath), { recursive: true });
      if (!item.alreadyOnDisk) {
        fs.writeFileSync(item.diskPath, item.raw);
        const maxDim = item.isBg ? 1920 : 768;
        if ((item.pxW && item.pxW > maxDim) || (item.pxH && item.pxH > maxDim)) {
          try {
            execFileSync("/usr/bin/sips", ["-Z", String(maxDim), item.diskPath, "--out", item.diskPath], {
              stdio: "ignore",
            });
          } catch {
            /* 非 macOS 环境保留原图 */
          }
        }
      }
      const diskBytes = fs.readFileSync(item.diskPath);
      diskFingerprint = computeSgueDataUrlFingerprint(`data:${item.mime};base64,${diskBytes.toString("base64")}`);
    }

    let catalogItem =
      bySha.get(item.sha256) ||
      byFingerprint.get(item.fingerprint) ||
      assetList.find((a) => a.src === item.relUrl);

    if (!catalogItem) {
      maxNumericId += 1;
      catalogItem = item.isBg
        ? {
            id: String(maxNumericId),
            name: item.cleanName,
            category: "背景",
            action: "background",
            src: item.relUrl,
            title: `切换为 ${item.cleanName}`,
            kind: "background",
            className: "asset-thumb",
            props: {
              fill: "#081225",
              src: item.relUrl,
            },
            sha256: item.sha256,
            dataUrlFingerprint: item.fingerprint,
            ...(diskFingerprint !== item.fingerprint ? { diskDataUrlFingerprint: diskFingerprint } : {}),
          }
        : {
            id: String(maxNumericId),
            name: item.cleanName,
            category: "工艺设备",
            action: "add",
            src: item.relUrl,
            title: `添加 ${item.cleanName}`,
            kind: "device",
            className: "asset-thumb",
            props: {
              w: item.boxW,
              h: item.boxH,
              src: item.relUrl,
            },
            sha256: item.sha256,
            dataUrlFingerprint: item.fingerprint,
            ...(diskFingerprint !== item.fingerprint ? { diskDataUrlFingerprint: diskFingerprint } : {}),
            contentBounds: item.contentBounds,
          };
      assetList.push(catalogItem);
      bySha.set(item.sha256, catalogItem);
      byFingerprint.set(item.fingerprint, catalogItem);
      newlyAddedAssets += 1;
    } else if (
      catalogItem.dataUrlFingerprint !== item.fingerprint ||
      catalogItem.sha256 !== item.sha256 ||
      (diskFingerprint !== item.fingerprint && catalogItem.diskDataUrlFingerprint !== diskFingerprint)
    ) {
      catalogItem.dataUrlFingerprint = item.fingerprint;
      catalogItem.sha256 = item.sha256;
      if (diskFingerprint !== item.fingerprint) {
        catalogItem.diskDataUrlFingerprint = diskFingerprint;
      }
      updatedFingerprints += 1;
    }
  }

  if (!dryRun && (newlyAddedAssets > 0 || updatedFingerprints > 0)) {
    writeUpdatedSgueAssets(parsedAssetsInfo, assetList);
    try {
      execFileSync("pnpm", ["--filter", "@idt/hmi-core", "build:types"], {
        cwd: ROOT,
        stdio: "ignore",
      });
    } catch {
      /* 若外层无 pnpm PATH，由后续 pnpm typecheck 统一编译 */
    }
  }

  // 4. 生成对齐瘦身后的场景 JSON（支持 --scene-out 输出到 seed 目录）
  const ordinalCounters = new Map();
  const totalByCleanName = new Map();
  for (const d of wire.devices || []) {
    if (!d || typeof d !== "object" || d.ui) continue;
    const info = parseDataUrl(d.src);
    const disc = info ? discovered.get(info.sha256) : null;
    if (disc) {
      totalByCleanName.set(disc.cleanName, (totalByCleanName.get(disc.cleanName) || 0) + 1);
    }
  }

  const alignedDevices = (wire.devices || []).map((d) => {
    if (!d || typeof d !== "object") return d;
    const isBg = d.id === "canvas-background" || d?.ui?.kind === "background";
    if (isBg && d?.ui?.src) {
      const info = parseDataUrl(d.ui.src);
      const disc = info ? discovered.get(info.sha256) : null;
      if (disc) {
        const nextUi = { ...d.ui, src: disc.relUrl };
        return {
          ...d,
          ui: nextUi,
          src: buildBackgroundWrapperSvgDataUrl(nextUi, Number(d.w) || 1920, Number(d.h) || 1080),
        };
      }
    }
    if (!d.ui && typeof d.src === "string") {
      const info = parseDataUrl(d.src);
      const disc = info ? discovered.get(info.sha256) : null;
      if (disc) {
        const idx = (ordinalCounters.get(disc.cleanName) || 0) + 1;
        ordinalCounters.set(disc.cleanName, idx);
        const total = totalByCleanName.get(disc.cleanName) || 1;
        const rawTrimmed = String(d.name || "").trim();
        const shouldRename =
          isTempAiName(rawTrimmed) ||
          rawTrimmed.includes("渲染瞿") ||
          /^传感器\s*\(\d+\)$/i.test(rawTrimmed) ||
          /-\d+$/.test(rawTrimmed);
        const nextName = shouldRename
          ? (total > 1 ? `${idx}# ${disc.cleanName}` : disc.cleanName)
          : d.name;
        return {
          ...d,
          name: nextName,
          src: disc.relUrl,
        };
      }
    }
    return d;
  });

  const validIds = new Set([
    ...alignedDevices.map((x) => x?.id).filter(Boolean),
    ...(wire.pipes || []).map((x) => x?.id).filter(Boolean),
    ...(wire.effects || []).map((x) => x?.id).filter(Boolean),
    ...(wire.texts || []).map((x) => x?.id).filter(Boolean),
  ]);
  const cleanedLayerOrder = Array.isArray(wire.layerOrder)
    ? wire.layerOrder
        .map((entry) => {
          if (!entry || typeof entry !== "object") return entry;
          if (entry.kind === "group" && Array.isArray(entry.members)) {
            const validMembers = entry.members.filter((m) => {
              const mid = typeof m === "string" ? m : m?.id;
              return Boolean(mid && validIds.has(mid));
            });
            if (validMembers.length === 0) return null;
            return { ...entry, members: validMembers };
          }
          return validIds.has(entry.id) ? entry : null;
        })
        .filter(Boolean)
    : wire.layerOrder;

  let alignedBackgroundSrc = wire.backgroundSrc;
  if (typeof wire.backgroundSrc === "string" && wire.backgroundSrc.startsWith("data:image/")) {
    const bgInfo = parseDataUrl(wire.backgroundSrc);
    const bgDisc = bgInfo ? discovered.get(bgInfo.sha256) : null;
    if (bgDisc) {
      alignedBackgroundSrc = bgDisc.relUrl;
    }
  }

  const alignedWire = {
    ...wire,
    backgroundSrc: alignedBackgroundSrc,
    devices: alignedDevices,
    layerOrder: cleanedLayerOrder,
  };
  const outJson = JSON.stringify(alignedWire, null, 2);

  if (sceneOutPath && !dryRun) {
    fs.mkdirSync(path.dirname(sceneOutPath), { recursive: true });
    fs.writeFileSync(sceneOutPath, outJson, "utf8");
  }

  console.log(`✓ 2D 场景素材对齐完成: ${path.basename(inputPath)}`);
  console.log(`  - 原始文件体积: ${(rawStat.size / 1024 / 1024).toFixed(2)} MB → 对齐后场景体积: ${(Buffer.byteLength(outJson) / 1024).toFixed(1)} KB`);
  console.log(`  - 识别唯一内联素材: ${discovered.size} 项（共覆盖 ${(wire.devices || []).length} 个画布对象），新增入库 ${newlyAddedAssets} 项，总素材库容量 ${assetList.length} 项`);
  console.log(`  - 协议枚举校验: 管线 ${(wire.pipes || []).length} 条、动态特效 ${(wire.effects || []).length} 个、图层序 ${(wire.layerOrder || []).length} 项 —— 100% 匹配 @idt/hmi-core`);
  if (sceneOutPath) {
    console.log(`  - 已输出标准种子场景: ${path.relative(ROOT, sceneOutPath)}`);
  }
}

main();
