#!/usr/bin/env node
/**
 * 把 3d-api 大屏 `scene3d.scenes[].camera` 迁成 3d-ngx 的 `settings.cameraView`（2026-12-04）。
 *
 * <h2>为什么相机迁移和微件迁移不是一回事</h2>
 *
 * <p>`migrate-scene-widgets.mjs` 能直接 `PUT /api/energy/topologies/{id}/scene-widgets`，
 * 因为平台侧确实有这个端点。**相机没有对应的平台端点** —— 已逐条核对过 3d-ngx 的
 * 场景读写链路（`packages/data-adapter/src/scene-storage.ts`、
 * `apps/web/src/services/scene/open-scene.ts`、`publish-scene-to-platform.ts`）：
 *
 * <ul>
 *   <li>`GET/PUT /api/energy/topologies/{id}/scene-bindings` —— 只存 bindings；</li>
 *   <li>`GET/PUT /api/energy/topologies/{id}/scene-widgets` —— 只存 widgets/dataSources；</li>
 *   <li>`GET/PUT /api/energy/topologies/{id}/scene-jumps` —— 只存跳转；</li>
 *   <li>整份 `SceneDocument`（含 `settings`）由 `sceneService.saveScene()` 写进
 *       浏览器 IndexedDB（`db.scenes`），平台侧<b>没有</b>存 settings 的端点。</li>
 * </ul>
 *
 * <p>所以本脚本<b>不写平台</b>，也不造假端点。它做两件真实的事：
 * <ol>
 *   <li>从 3d-ngx 的模板包（`apps/web/public/template-packs/<id>/template.json`）
 *       读出每个场景的 camera，换算成 `settings.cameraView` 的形状；</li>
 *   <li>按拓扑列出 JSON，供场景编辑器写入（编辑器保存后才会进 IndexedDB，
 *       运行时才能读到）。`--apply` 只做<b>只读</b>校验：登录并确认拓扑存在，
 *       然后再次声明无法直写。</li>
 * </ol>
 *
 * <h2>相机值从哪来</h2>
 *
 * <p>3d-api 的 `scene3d` 已随模板包进了 3d-ngx 仓库（`template.json`）。实测：
 * <pre>
 *   tpl-sx5h-campus / scene-sx5h-campus:
 *     position [0,28,52]  target [0,1,0]  fov 45
 *   tpl-chiller-unit / scene-chiller-unit:
 *     position [0,12,24]  target [0,1.2,0] fov 45
 * </pre>
 *
 * <h2>用法</h2>
 * ```
 * node scripts/migrate-scene-camera.mjs            # dry-run：只读模板，打印 JSON
 * node scripts/migrate-scene-camera.mjs --apply    # 只读校验拓扑存在，并打印 JSON（仍不写平台）
 * ```
 *
 * <p>`TB_BASE` / `TB_USER` / `TB_PASS` 可用环境变量覆盖。
 * 自签证书环境需要 `NODE_TLS_REJECT_UNAUTHORIZED=0`（与其它 migrate 脚本一致）。
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const BASE = process.env.TB_BASE || "https://43.143.117.44";
const USER = process.env.TB_USER || "tenant@126.com";
const PASS = process.env.TB_PASS || "12345678";
const APPLY = process.argv.includes("--apply");

let TOKEN = "";

/**
 * 从实体引用里取 UUID。
 *
 * <p>平台序列化不统一：`/api/tenant/assets` 的 `id` 是对象，`/api/energy/*`
 * 有时是裸字符串。直接拼 URL 会得到 `[object Object]` → 400。
 */
function idOf(entity) {
  const value = entity?.id;
  return typeof value === "string" ? value : String(value?.id ?? "");
}

async function api(method, path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(TOKEN ? { "X-Authorization": `Bearer ${TOKEN}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}: ${text.slice(0, 400)}`);
  return text ? JSON.parse(text) : null;
}

/* ── 模板包 → 拓扑。拓扑 id 与 migrate-scene-widgets.mjs 保持同一组。 ── */
const TARGETS = [
  {
    topologyId: "7a46dc20-ef37-11f1-ab10-4ba0b32640cd",
    templateId: "tpl-sx5h-campus",
    name: "天骄科技园 · 园区冷热源总览",
  },
  {
    topologyId: "7ab70310-ef37-11f1-ab10-4ba0b32640cd",
    templateId: "tpl-chiller-unit",
    name: "天骄科技园 · 风冷热泵冷热机柜组",
  },
  {
    topologyId: "7b24b900-ef37-11f1-ab10-4ba0b32640cd",
    templateId: "tpl-sx5h-campus",
    name: "山西省第五人民医院 · 院区冷热源总览",
  },
];

/** 读模板包并取出活动场景的 camera，转成 `settings.cameraView` 的形状。 */
function readCameraView(templateId) {
  const file = join(ROOT, "apps/web/public/template-packs", templateId, "template.json");
  const template = JSON.parse(readFileSync(file, "utf8"));
  const scene3d = template?.scene3d ?? {};
  const scenes = Array.isArray(scene3d.scenes) ? scene3d.scenes : [];
  const active = scenes.find((s) => s.id === scene3d.activeSceneId) ?? scenes[0];
  if (!active?.camera) {
    throw new Error(`${templateId} 的 scene3d 里没有 camera`);
  }
  const { position, target, fov } = active.camera;
  const okVec = (v) => Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === "number");
  if (!okVec(position) || !okVec(target)) {
    throw new Error(`${templateId} 的 camera.position/target 不是三元数组`);
  }
  return {
    sceneId: active.id,
    modelUrl: active.modelUrl,
    cameraView: {
      position: [position[0], position[1], position[2]],
      target: [target[0], target[1], target[2]],
      ...(typeof fov === "number" ? { fov } : {}),
    },
  };
}

async function main() {
  /** 先把所有目标算出来（纯本地，不依赖网络）。 */
  const plans = TARGETS.map((target) => {
    const { sceneId, modelUrl, cameraView } = readCameraView(target.templateId);
    return { ...target, sceneId, modelUrl, cameraView };
  });

  console.log("[migrate-camera] 从模板包读到的默认视角：\n");
  for (const plan of plans) {
    const { position, target, fov } = plan.cameraView;
    console.log(
      `=== ${plan.name} ===\n` +
        `  topology : ${plan.topologyId}\n` +
        `  template : ${plan.templateId} / ${plan.sceneId}\n` +
        `  model    : ${plan.modelUrl}\n` +
        `  camera   : position [${position.join(", ")}] target [${target.join(", ")}]` +
        (fov !== undefined ? ` fov ${fov}` : "") +
        "\n",
    );
  }

  /** 可直接粘贴进场景文档的 settings.cameraView。 */
  const payload = Object.fromEntries(
    plans.map((plan) => [
      plan.topologyId,
      { name: plan.name, settings: { cameraView: plan.cameraView } },
    ]),
  );
  console.log("[migrate-camera] settings.cameraView JSON（按拓扑）：\n");
  console.log(JSON.stringify(payload, null, 2));

  if (!APPLY) {
    console.log(
      "\n[migrate-camera] dry-run 完成。\n" +
        "  注意：平台侧没有存 SceneDocument.settings 的端点，本脚本不会写入。\n" +
        "  需要落库时，在场景编辑器里打开对应场景、把这组 cameraView 写入 settings 后保存。\n" +
        "  详见 docs/scene-camera-migration.md。\n" +
        "  加 --apply 可只读校验拓扑是否存在（仍不写平台）。",
    );
    return;
  }

  /* --apply：只做只读校验。写入路径不存在，这里绝不假装成功。 */
  TOKEN = (await api("POST", "/api/auth/login", { username: USER, password: PASS }))?.token || "";
  if (!TOKEN) throw new Error("登录失败");

  console.log("\n[migrate-camera] --apply：只读校验拓扑（不写平台）\n");
  for (const plan of plans) {
    const card = await api("GET", `/api/energy/topologies/${encodeURIComponent(plan.topologyId)}`);
    const graph = card?.graph ?? card?.data ?? card ?? {};
    const glb =
      graph?.glb?.objectKey ||
      card?.glb?.objectKey ||
      "(拓扑未返回 glb)";
    console.log(`  ✓ ${plan.topologyId} 存在；glb.objectKey = ${glb}`);
  }

  console.log(
    "\n[migrate-camera] 校验完成：拓扑都在，但平台没有存 settings 的端点，\n" +
      "  因此 cameraView 仍未写入。请在场景编辑器保存，或把它并入模板/初始场景种子。\n" +
      "  端点清单与原因见 docs/scene-camera-migration.md。",
  );
}

main().catch((err) => {
  console.error("[migrate-camera] 失败:", err.message);
  process.exit(1);
});
