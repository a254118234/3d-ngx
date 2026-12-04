#!/usr/bin/env node
/**
 * 把「大屏之间的层级跳转」写进 guard-server 的 `scene-jumps`（2026-12-04）。
 *
 * <h2>为什么需要这个脚本</h2>
 *
 * <p>代码里原本有一段硬编码兜底（`RuntimeShell` 的 `topologyId === SX5H_CAMPUS_INSTANCE_ID`），
 * 用的是语义 id `inst-sx5h-campus`。而平台上真实拓扑 id 是 UUID
 * （`7a46dc20-…`），那段兜底**永远不会命中** —— 它是一段看起来在工作、
 * 实际早已失效的死代码。天骄两个场景之间因此没有跳转。
 *
 * <p>正确的位置是平台侧的 `scene-jumps`：它是数据，换环境跟着走，
 * 不用改代码重新发版。
 *
 * <h2>objectId 从哪来（不是猜的）</h2>
 *
 * <p>`objectId` 必须是 **GLB 内部节点名**。两个模型的节点来自
 * 3d-api 的 `asset-manifest.json` 的 `interactiveNodes`：
 *
 * ```
 * shanxi_5th_hospital.glb (8 个):
 *   Bldg_NW_11F住院主楼 / Bldg_NE_北翼综合楼 / … / Bldg_HVAC_冷热源风冷热泵机房
 *   / Bldg_HYD_板式换热与水力输配站
 * tianjiao.glb (3 个):
 *   天骄科技园 / 设备 / 管线
 * ```
 *
 * <p>天骄「园区总览」绑的其实是 `shanxi_5th_hospital.glb`（源数据 `inst-sx5h-campus`
 * 的 `scene3d.scenes[0].modelUrl` 就是它，迁移是忠实的）。所以从总览下钻，
 * 要点的是**医院模型的机房楼节点**，不是 `tianjiao.glb` 的节点。
 *
 * <h2>用法</h2>
 * ```
 * node scripts/migrate-scene-jumps.mjs           # dry-run
 * node scripts/migrate-scene-jumps.mjs --apply
 * ```
 */

const BASE = process.env.TB_BASE || "https://43.143.117.44";
const USER = process.env.TB_USER || "tenant@126.com";
const PASS = process.env.TB_PASS || "12345678";
const APPLY = process.argv.includes("--apply");

const CAMPUS = "7a46dc20-ef37-11f1-ab10-4ba0b32640cd";
const CHILLER = "7ab70310-ef37-11f1-ab10-4ba0b32640cd";

/**
 * 跳转定义：`from -> [{ toId, targets }]`。
 *
 * <h3>为什么只有单向（下钻），没有反向</h3>
 *
 * <p>后端会拒绝环形：`PUT …/scene-jumps` 返回
 * `400 跳转不能形成环`。这是**正确的设计** —— 跳转表达的是「下钻到下级」，
 * 下级属于上级的层级树；返回到上级靠导航栈（`returnToSceneNav`）
 * 与界面上的返回按钮，不是另一条 jump。
 *
 * <p>五院目前只有一个场景，没有跳转目标（空 targets 没意义）。
 */
const JUMPS = [
  {
    from: CAMPUS,
    fromName: "天骄科技园 · 园区冷热源总览",
    to: CHILLER,
    toName: "天骄科技园 · 风冷热泵冷热机柜组",
    targets: [
      { objectId: "Bldg_HVAC_冷热源风冷热泵机房", label: "下钻冷热源机房" },
      { objectId: "Bldg_HYD_板式换热与水力输配站", label: "下钻水力输配站" },
    ],
  },
];

let TOKEN = "";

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
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

async function main() {
  TOKEN = (await api("POST", "/api/auth/login", { username: USER, password: PASS }))?.token || "";
  if (!TOKEN) throw new Error("登录失败");

  /* 按 from 归组，一个 from 一个 PUT */
  const byFrom = new Map();
  for (const jump of JUMPS) {
    const list = byFrom.get(jump.from) ?? [];
    list.push({ toId: jump.to, targets: jump.targets });
    byFrom.set(jump.from, list);
  }

  for (const [from, jumps] of byFrom) {
    const name = JUMPS.find((j) => j.from === from)?.fromName ?? from;
    console.log(`\n=== ${name} (${from}) ===`);
    for (const jump of jumps) {
      const toName = JUMPS.find((j) => j.from === from && j.to === jump.toId)?.toName ?? jump.toId;
      console.log(`  → ${toName}`);
      for (const target of jump.targets) {
        console.log(`      点击「${target.objectId}」→ ${target.label}`);
      }
    }
    if (!APPLY) continue;

    await api("PUT", `/api/energy/topologies/${from}/scene-jumps`, { jumps });

    const saved = await api("GET", `/api/energy/topologies/${from}/scene-jumps`);
    const rows = Array.isArray(saved?.jumps) ? saved.jumps : [];
    const targetCount = rows.reduce((sum, row) => sum + (row.targets?.length ?? 0), 0);
    console.log(`  ✓ 写入并回读：${rows.length} 条跳转 / ${targetCount} 个可点对象`);
  }

  if (!APPLY) console.log("\n[jumps] dry-run 完成。确认无误后加 --apply。");
}

main().catch((err) => {
  console.error("[jumps] 失败:", err.message);
  process.exit(1);
});
