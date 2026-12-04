#!/usr/bin/env node
/**
 * 给迁移过来的设备补 `additionalInfo.siteId`（2026-12-04）。
 *
 * <h2>为什么必须补</h2>
 * 平台的「按场站列设备」只用一条判据 —— `EnergyScopeService#siteIdOf`：
 * `additionalInfo.siteId` 优先，空则回落 SERVER_SCOPE 属性 `siteId`。
 * **它不看 `Contains` 关系。**
 *
 * <p>3d-api 迁移时只写了 `additionalInfo.migratedFrom`，没写 `siteId`，
 * 于是 `GET /api/energy/site-devices?siteId=…` 对天骄与五院一律返回
 * `totalElements: 0` —— 2D/3D 大屏的设备下拉、别名绑定、遥测订阅全部空，
 * 而页面上不会报错，只表现为「大屏没数据」。
 *
 * <h2>怎么找设备</h2>
 * 从场站资产出发，沿 `Contains` 关系递归（场站 → 子资产 → 设备）。
 * 不按 label 匹配 —— 库里存在三套同名「模块机 1#」，靠名字必然挂错。
 *
 * <h2>用法</h2>
 * ```
 * node scripts/backfill-device-site.mjs --dry-run     # 只打印，不写
 * node scripts/backfill-device-site.mjs --apply       # 真写
 * ```
 * 环境变量：`TB_BASE`（默认腾讯云交付环境）、`TB_USER`、`TB_PASS`。
 *
 * <h2>可逆</h2>
 * 只改 `additionalInfo.siteId` 一个键，原值写在输出里；
 * 回滚 = 把 `siteId` 删掉（或恢复原值）再 POST。
 */

const BASE = process.env.TB_BASE || "https://43.143.117.44";
const USER = process.env.TB_USER || "tenant@126.com";
const PASS = process.env.TB_PASS || "12345678";
const DRY = !process.argv.includes("--apply");

/** 场站资产 id → 期望归属的 siteId（就是它自己）。 */
const SITES = [
  { id: "ea4dfa00-ef35-11f1-ab10-4ba0b32640cd", name: "天骄科技园" },
  { id: "f272f000-ef35-11f1-ab10-4ba0b32640cd", name: "10号楼地下冷热源机房（山西省第五人民医院）" },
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

async function login() {
  const payload = await api("POST", "/api/auth/login", { username: USER, password: PASS });
  TOKEN = payload?.token || "";
  if (!TOKEN) throw new Error("登录失败：拿不到 token");
}

/**
 * 从某个资产递归收集设备 id。
 *
 * <p>用 `visited` 防环：库里历史上出现过资产自指关系，
 * 不防会无限递归（脚本挂死比报错更难查）。
 */
async function collectDevices(assetId, visited = new Set()) {
  if (visited.has(assetId)) return [];
  visited.add(assetId);
  const devices = [];
  const children = [];
  const rows = await api("GET", `/api/relations?fromId=${assetId}&fromType=ASSET`);
  for (const rel of rows || []) {
    const to = rel?.to;
    if (!to?.id) continue;
    if (to.entityType === "DEVICE") devices.push(to.id);
    else if (to.entityType === "ASSET") children.push(to.id);
  }
  for (const child of children) devices.push(...(await collectDevices(child, visited)));
  return devices;
}

async function main() {
  await login();
  console.log(`[backfill] ${DRY ? "DRY-RUN（不写入）" : "APPLY"} base=${BASE}`);

  let total = 0;
  let changed = 0;
  let already = 0;
  const report = [];

  for (const site of SITES) {
    const deviceIds = await collectDevices(site.id);
    const unique = [...new Set(deviceIds)];
    console.log(`\n=== ${site.name} (${site.id}) —— ${unique.length} 台设备 ===`);
    total += unique.length;

    for (const id of unique) {
      const dev = await api("GET", `/api/device/${id}`);
      const info = dev.additionalInfo && typeof dev.additionalInfo === "object" ? dev.additionalInfo : {};
      const current = typeof info.siteId === "string" ? info.siteId : "";
      const label = dev.label || dev.name || id;

      if (current === site.id) {
        already += 1;
        continue;
      }
      changed += 1;
      report.push({ id, label, siteId: site.id, siteName: site.name, previous: current || null });
      console.log(`  ${DRY ? "would set" : "set"} siteId  ${label}  (${id})  原值=${current || "无"}`);

      if (DRY) continue;

      /*
       * TB 的保存是**全量覆盖**：只回传改过的字段会把 name/type/profile
       * 一起抹掉。所以拿 GET 到的完整对象原地改一个键再 POST。
       */
      const next = {
        ...dev,
        additionalInfo: { ...info, siteId: site.id },
      };
      await api("POST", "/api/device", next);
    }
  }

  console.log(`\n[backfill] 合计 ${total} 台；已正确 ${already} 台；${DRY ? "待修改" : "已修改"} ${changed} 台`);
  if (DRY && changed > 0) {
    console.log("[backfill] 确认无误后加 --apply 执行。");
  }
  if (report.length) {
    console.log("\n[backfill] 变更清单：");
    console.log(JSON.stringify(report, null, 2));
  }
}

main().catch((err) => {
  console.error("[backfill] 失败:", err.message);
  process.exit(1);
});
