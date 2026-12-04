#!/usr/bin/env node
/**
 * 修正「山西省第五人民医院」的资产类型：组织 → 场站（2026-12-04）。
 *
 * <h2>这是迁移 bug，不是需求变更</h2>
 *
 * <p>3d-api 源数据里两个客户是**同一种类型**：
 *
 * ```
 * asset-park-001 | 天骄科技园        | 综合能源园区
 * asset-park-002 | 山西省第五人民医院 | 综合能源园区
 * ```
 *
 * <p>迁移结果却不一样：
 *
 * ```
 * ea4dfa00 天骄科技园        type=场站  profile=76d839d0（场站）  ✓
 * f25be590 山西省第五人民医院  type=组织  profile=76d41b20（组织）  ✗
 * ```
 *
 * <p>`f25be590.additionalInfo.originalType` 也明明白白写着
 * `综合能源园区` —— 说明迁移时知道它的源类型，只是判错了。
 *
 * <h2>后果</h2>
 *
 * <p>「场站」是能量归集的单元。判成组织后：
 * <ul>
 *   <li>客户侧的场站下拉里没有五院园区这一项；</li>
 *   <li>它直属的 2 台设备（屋顶气象站、1 号开闭所总进线电表）
 *       没有 `siteId`，任何按场站取设备的接口都拿不到它们 ——
 *       大屏上「室外环温」「总进线负荷」永远是「—」。</li>
 * </ul>
 *
 * <h2>改什么 / 不改什么</h2>
 *
 * <p>只改两处，都是「把错的改成对的」：
 * <ol>
 *   <li>`f25be590` 的 `type` 与 `assetProfileId` 对齐天骄；
 *   <li>它**直属**的 2 台设备补 `additionalInfo.siteId`。</li>
 * </ol>
 *
 * <p><b>不动</b> `10号楼地下冷热源机房`（`f272f000`，仍是场站）与它下面
 * 34 台设备的 `siteId` —— 机房要独立上大屏，改它会把现有大屏的数据口径打乱。
 * 园区与机房是**包含关系**，不是替代关系。
 *
 * <h2>用法</h2>
 * ```
 * node scripts/fix-sx5h-campus-asset.mjs            # dry-run
 * node scripts/fix-sx5h-campus-asset.mjs --apply
 * ```
 * 自签证书环境需 `NODE_TLS_REJECT_UNAUTHORIZED=0`。
 */

const BASE = process.env.TB_BASE || "https://43.143.117.44";
const USER = process.env.TB_USER || "tenant@126.com";
const PASS = process.env.TB_PASS || "12345678";
const APPLY = process.argv.includes("--apply");

/** 五院（源 `asset-park-002`，综合能源园区）。 */
const SX5H_CAMPUS_ID = "f25be590-ef35-11f1-ab10-4ba0b32640cd";
/** 天骄科技园 —— 正确迁移的样本，用来取值对齐。 */
const TIANJIAO_ID = "ea4dfa00-ef35-11f1-ab10-4ba0b32640cd";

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
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}: ${text.slice(0, 400)}`);
  return text ? JSON.parse(text) : null;
}

/** 平台的实体引用有时是 `{entityType,id}`，有时是裸字符串。 */
function idOf(ref) {
  return typeof ref === "string" ? ref : String(ref?.id ?? "");
}

async function main() {
  TOKEN = (await api("POST", "/api/auth/login", { username: USER, password: PASS }))?.token || "";
  if (!TOKEN) throw new Error("登录失败");

  const campus = await api("GET", `/api/asset/${SX5H_CAMPUS_ID}`);
  const tianjiao = await api("GET", `/api/asset/${TIANJIAO_ID}`);

  const targetType = tianjiao.type;
  const targetProfileId = idOf(tianjiao.assetProfileId);
  console.log(`[fix] 对齐样本（天骄）：type=${targetType} profile=${targetProfileId}`);
  console.log(
    `[fix] 五院现状：type=${campus.type} profile=${idOf(campus.assetProfileId)}`,
  );

  const needTypeFix = campus.type !== targetType;
  const needProfileFix = idOf(campus.assetProfileId) !== targetProfileId;

  if (!needTypeFix && !needProfileFix) {
    console.log("[fix] 五院的类型与档案已正确，跳过资产改写。");
  } else if (!APPLY) {
    console.log(`[fix] would set 五院 type=${targetType} profile=${targetProfileId}`);
  } else {
    /*
     * TB 保存是**全量覆盖**：拿 GET 到的完整对象改两个字段再 POST，
     * 否则 name/customerId/ownerId 会被抹掉。
     */
    await api("POST", "/api/asset", {
      ...campus,
      type: targetType,
      assetProfileId: { entityType: "ASSET_PROFILE", id: targetProfileId },
    });
    const after = await api("GET", `/api/asset/${SX5H_CAMPUS_ID}`);
    console.log(
      `[fix] ✓ 五院已改为 type=${after.type} profile=${idOf(after.assetProfileId)}`,
    );
  }

  /* ── 直属设备补 siteId ── */
  const relations = await api("GET", `/api/relations?fromId=${SX5H_CAMPUS_ID}&fromType=ASSET`);
  const devices = (relations ?? [])
    .filter((r) => r?.to?.entityType === "DEVICE")
    .map((r) => r.to.id);
  console.log(`\n[fix] 五院直属设备 ${devices.length} 台`);

  let changed = 0;
  for (const deviceId of devices) {
    const device = await api("GET", `/api/device/${deviceId}`);
    const info = device.additionalInfo && typeof device.additionalInfo === "object" ? device.additionalInfo : {};
    const current = typeof info.siteId === "string" ? info.siteId : "";
    const label = device.label || device.name || deviceId;

    if (current === SX5H_CAMPUS_ID) {
      console.log(`  ✓ 已有 siteId：${label}`);
      continue;
    }
    changed += 1;
    console.log(`  ${APPLY ? "set" : "would set"} siteId  ${label}  原值=${current || "无"}`);
    if (!APPLY) continue;

    await api("POST", "/api/device", {
      ...device,
      additionalInfo: { ...info, siteId: SX5H_CAMPUS_ID },
    });
  }

  if (!APPLY) {
    console.log(
      `\n[fix] dry-run 完成：资产${needTypeFix || needProfileFix ? "需改" : "无需改"}，` +
        `${changed} 台设备待补 siteId。加 --apply 执行。`,
    );
    return;
  }

  /* ── 回读自检 ── */
  const verify = await api("GET", `/api/asset/${SX5H_CAMPUS_ID}`);
  const payload = await api(
    "GET",
    `/api/energy/site-devices?siteId=${SX5H_CAMPUS_ID}&pageSize=5&page=0`,
  );
  console.log(
    `\n[fix] ✓ 自检：type=${verify.type}；` +
      `site-devices 返回 totalElements=${payload?.totalElements}`,
  );
  if ((payload?.totalElements ?? 0) === 0) {
    throw new Error("园区场站仍查不到设备 —— siteId 没写进去");
  }
}

main().catch((err) => {
  console.error("[fix] 失败:", err.message);
  process.exit(1);
});
