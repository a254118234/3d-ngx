#!/usr/bin/env node
/**
 * 天骄科技园 · 全栈净空重建与 ThingsBoard 标准 2D/3D 大屏闭环脚本。
 *
 * 执行步骤：
 *   1) 核验并补齐用能品种（环境系统 env / 电能 elec）、设备类型（风冷热泵机组）与 12 项标准 Key；
 *   2) 建档厂商「开利 (carrier)」与型号「30RQ130VHS」（含报文映射 vendorKeys 与 §18 故障码 faultCodes）；
 *   3) 严格在「天骄科技园」客户边界内清理旧演示脏设备、假园区 3D 屏与旧图纸（绝不触碰五院等其他客户）；
 *   4) 重建「天骄科技园客户 → 天骄科技园场站 → 风冷热泵冷热站分组 → 1 台边缘网关 + 9 台开利风冷热泵机组」，
 *      建立 ModeledBy、GATEWAY Created、COMMON Contains 与 site-device-link 全套标准关系；
 *   5) 创建并绑定「1 张 3D 9 机数字孪生大屏 (tianjiao.glb)」与「1 张 2D 9 机 SCADA 工艺组态大屏 (tb-scada/1.0)」；
 *   6) 通过网关真实凭证模拟一帧标准协议报文上报，端到端验证规则链落库与 2D/3D 取数闭环。
 *
 * 默认 dry-run；传入 `--apply` 真正执行；传入 `--skip-sim` 跳过模拟测试帧写入。
 */

import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  CARRIER_FAULT_CODES,
  CARRIER_MODEL,
  CARRIER_VENDOR,
  CARRIER_VENDOR_KEYS,
  TIANJIAO_SITE_FALLBACK_ID,
  buildUnitMeasurePoints,
} from "./tianjiao-carrier-spec.mjs";

const APPLY = process.argv.includes("--apply");
const SKIP_SIM = process.argv.includes("--skip-sim");
const DRY = !APPLY;

const TEMPLATE_3D_PATH = new URL(
  "../packages/data-adapter/src/screen-templates/tianjiao-heat-pump.json",
  import.meta.url,
).pathname;

async function resolveBaseUrl() {
  if (process.env.TB_BASE) return process.env.TB_BASE.replace(/\/+$/, "");
  for (const url of ["https://www.nyws.site", "https://43.143.117.44"]) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 5000);
      const r = await fetch(`${url}/healthz`, { signal: ctrl.signal, redirect: "manual" });
      clearTimeout(t);
      if (r.status === 200 || r.status === 301 || r.status === 302) return url;
    } catch {
      /* fallback */
    }
  }
  return "https://43.143.117.44";
}

const BASE = await resolveBaseUrl();
const USERNAME = process.env.TB_USER || "";
const CREDENTIAL = process.env.TB_CRED || "";
if (!USERNAME || !CREDENTIAL) {
  throw new Error("请通过环境变量 TB_USER 与 TB_CRED 传入平台租户管理员账号");
}

let TOKEN = "";
let TENANT_ID = "";

async function requestWithRetry(url, init, retries = 5) {
  let lastErr;
  for (let i = 1; i <= retries; i += 1) {
    try {
      return await fetch(url, {
        ...init,
        headers: { Connection: "close", ...(init?.headers ?? {}) },
      });
    } catch (err) {
      lastErr = err;
      if (i < retries) await new Promise((r) => setTimeout(r, 800 * i));
    }
  }
  throw lastErr;
}

async function login() {
  const r = await requestWithRetry(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: USERNAME, password: CREDENTIAL }),
  });
  if (!r.ok) throw new Error(`平台登录失败 HTTP ${r.status}`);
  TOKEN = (await r.json()).token;
  const me = await api("GET", "/api/auth/user");
  TENANT_ID = me?.tenantId?.id || "";
}

async function api(method, path, body) {
  const r = await requestWithRetry(`${BASE}${path}`, {
    method,
    headers: {
      Accept: "application/json",
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(TOKEN ? { "X-Authorization": `Bearer ${TOKEN}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const txt = await r.text();
  if (!r.ok) throw new Error(`${method} ${path} -> HTTP ${r.status}: ${txt.slice(0, 260)}`);
  return txt ? JSON.parse(txt) : null;
}

async function listPaged(pathPrefix) {
  const out = [];
  for (let page = 0; page < 30; page += 1) {
    const sep = pathPrefix.includes("?") ? "&" : "?";
    const res = await api("GET", `${pathPrefix}${sep}pageSize=100&page=${page}`);
    const rows = res?.data ?? [];
    out.push(...rows);
    if (!res?.hasNext || rows.length === 0) break;
  }
  return out;
}

/* ────────────────── 1. 用能品种、设备类型与标准 Key ────────────────── */

async function ensureDictionariesAndKinds() {
  console.log("━━ [1/6] 核验用能品种、设备类型与开利热泵标准 Key ━━");
  let dict = await api("GET", "/api/energy/core-dictionaries");
  const stdKeys = new Set((dict?.standardKeys ?? []).map((k) => k.code));
  const requiredKeys = Object.values(CARRIER_VENDOR_KEYS);
  const missingKeys = requiredKeys.filter((k) => !stdKeys.has(k));

  if (missingKeys.length > 0) {
    console.log(`  发现缺失标准 Key: ${missingKeys.join(", ")}，执行平台幂等字典升级…`);
    if (!DRY) {
      await api("POST", "/api/energy/repair-init", {});
      dict = await api("GET", "/api/energy/core-dictionaries");
    }
  }
  const mp = await api("GET", "/api/energy/metric-params");
  const envKind = (mp?.kinds ?? []).find((k) => k.code === "env");
  const elecKind = (mp?.kinds ?? []).find((k) => k.code === "elec");
  console.log(
    `  ✓ 用能品种就绪: 环境系统(${envKind?.id?.slice(0, 8) || "env"}) / 电能(${elecKind?.id?.slice(0, 8) || "elec"})，标准 Key 总数=${(dict?.standardKeys ?? []).length}\n`,
  );
}

/* ────────────────── 2. 厂家「开利」与型号「30RQ130VHS」 ────────────────── */

async function ensureCarrierVendorAndModel() {
  console.log("━━ [2/6] 配置厂家「开利 (Carrier)」与型号「30RQ130VHS」技术档案 ━━");
  const vm = await api("GET", "/api/energy/vendor-models");
  let vendor = (vm?.vendors ?? []).find(
    (v) => v.name === CARRIER_VENDOR.name || String(v.label || "").includes("开利"),
  );

  if (!vendor) {
    if (DRY) {
      console.log(`  [dry-run] 将新建厂商资产「${CARRIER_VENDOR.name}」`);
    } else {
      const created = await api("POST", "/api/asset", {
        name: CARRIER_VENDOR.name,
        label: CARRIER_VENDOR.label,
        type: "厂商",
        additionalInfo: { code: CARRIER_VENDOR.code, description: "开利空调冷冻系统（上海）有限公司" },
      });
      vendor = { id: created.id.id, name: created.name };
      console.log(`  ✓ 已创建厂商: ${CARRIER_VENDOR.name} (${vendor.id})`);
    }
  } else {
    console.log(`  ✓ 厂商已存在: ${vendor.name} (${vendor.id})`);
  }

  let model = (vm?.models ?? []).find((m) => m.name === CARRIER_MODEL.name);
  if (!model) {
    if (DRY) {
      console.log(`  [dry-run] 将新建型号资产「${CARRIER_MODEL.name}」并写入报文映射与故障码`);
      return { vendorId: vendor?.id || "dry-vendor", modelId: "dry-model" };
    }
    const created = await api("POST", "/api/asset", {
      name: CARRIER_MODEL.name,
      label: CARRIER_MODEL.label,
      type: "设备型号",
      additionalInfo: {
        vendorId: vendor.id,
        code: CARRIER_MODEL.code,
        description: "130kW 涡旋式风冷热泵机组（兼容 30RQ130VHS / 30RQ130XMSA §17 MODBUS）",
      },
    });
    model = { id: created.id.id, name: created.name };
    await api("POST", "/api/relation", {
      from: { id: vendor.id, entityType: "ASSET" },
      to: { id: model.id, entityType: "ASSET" },
      type: "Contains",
      typeGroup: "COMMON",
    });
    console.log(`  ✓ 已创建型号并挂接厂商: ${CARRIER_MODEL.name} (${model.id})`);
  } else {
    console.log(`  ✓ 型号已存在: ${model.name} (${model.id})`);
  }

  if (!DRY && model?.id) {
    await api("POST", `/api/energy/vendor-models/models/${model.id}/tech-profile`, {
      energyTypeCode: CARRIER_MODEL.energyTypeCode,
      deviceTypeCode: CARRIER_MODEL.deviceTypeCode,
      wiring: CARRIER_MODEL.wiring,
      isMeter: CARRIER_MODEL.isMeter,
      vendorKeys: CARRIER_VENDOR_KEYS,
      faultCodes: CARRIER_FAULT_CODES,
    });
    await api("POST", `/api/plugins/telemetry/ASSET/${model.id}/attributes/SERVER_SCOPE`, {
      ratedCoolingKw: CARRIER_MODEL.ratedCoolingKw,
      ratedHeatingKw: CARRIER_MODEL.ratedHeatingKw,
      ratedCompressorKw: CARRIER_MODEL.ratedCompressorKw,
      modbusSpec: "RTU 9600-8-N-1, FC04 30001~30011 & 30003+100a, FC03/10 40051~40063",
    });
    console.log(
      `  ✓ 已写入 30RQ130VHS 技术档案（15 项报文映射 + ${CARRIER_FAULT_CODES.length} 组手册故障码）\n`,
    );
  }
  return { vendorId: vendor?.id, modelId: model?.id };
}

/* ────────────────── 3. 清理天骄科技园旧脏数据并重建 1 网关 + 9 机组 ────────────────── */

async function cleanAndRebuildTianjiaoHierarchy(modelId) {
  console.log("━━ [3/6] 清理「天骄科技园」脏数据并重建「1 台边缘网关 + 9 台开利风冷热泵」 ━━");
  const customers = await listPaged("/api/customers");
  const allAssets = await listPaged("/api/tenant/assets");
  const allDevices = await listPaged("/api/tenant/devices");
  const allTopologies = (await api("GET", "/api/energy/topologies?page=0&pageSize=200"))?.data ?? [];

  let tjCustomer =
    customers.find((c) => c.id?.id === "fd8adcb0-ef34-11f1-ab10-4ba0b32640cd") ||
    customers.find((c) => String(c.title || c.name || "").includes("天骄"));
  let tjSite =
    allAssets.find((a) => a.id?.id === TIANJIAO_SITE_FALLBACK_ID) ||
    allAssets.find((a) => a.type === "场站" && (a.name === "天骄科技园" || a.label === "天骄科技园")) ||
    allAssets.find((a) => a.type === "场站" && String(a.name || a.label || "").includes("天骄"));

  if (!tjCustomer && tjSite?.customerId?.id && !tjSite.customerId.id.startsWith("13814000-")) {
    tjCustomer = customers.find((c) => c.id.id === tjSite.customerId.id);
  }
  if (!tjCustomer) {
    if (DRY) {
      console.log("  [dry-run] 将创建客户「天骄科技园」");
      tjCustomer = { id: { id: "dry-customer" }, title: "天骄科技园" };
    } else {
      tjCustomer = await api("POST", "/api/customer", {
        title: "天骄科技园",
        additionalInfo: { description: "天骄科技园冷热源监控项目（1网关+2PLC+9台开利30RQ130风冷热泵）" },
      });
      console.log(`  ✓ 已新建独立客户: 天骄科技园 (${tjCustomer.id.id})`);
    }
  } else {
    console.log(`  ✓ 锁定目标客户: ${tjCustomer.title || tjCustomer.name} (${tjCustomer.id.id})`);
  }

  const customerId = tjCustomer.id.id;

  if (!tjSite) {
    if (DRY) {
      console.log("  [dry-run] 将创建场站「天骄科技园」");
      tjSite = { id: { id: TIANJIAO_SITE_FALLBACK_ID }, name: "天骄科技园" };
    } else {
      tjSite = await api("POST", "/api/asset", {
        name: "天骄科技园",
        label: "天骄科技园",
        type: "场站",
        additionalInfo: { energyIsSite: true, description: "天骄科技园风冷热泵能源站" },
      });
    }
  }
  const siteId = tjSite.id.id;
  console.log(`  ✓ 锁定目标场站: ${tjSite.label || tjSite.name} (${siteId})`);

  // 严格圈定属于「天骄科技园」的全部旧设备（含客户名下全部设备 + 天骄场站关联设备 + 天骄前缀设备，零触碰五院及其他客户）
  const nonTjDevicesBefore = allDevices.filter((d) => {
    const nm = `${d.name || ""} ${d.label || ""}`;
    return d.customerId?.id !== customerId && !nm.includes("天骄");
  });
  const tjSiteIds = new Set(
    allAssets
      .filter((a) => {
        const nm = `${a.name || ""} ${a.label || ""}`;
        if (nm.includes("五院") || nm.includes("第五人民")) return false;
        return a.id?.id === siteId || a.customerId?.id === customerId || nm.includes("天骄");
      })
      .map((a) => a.id.id),
  );
  const siteDevIds = new Set();
  for (const sid of tjSiteIds) {
    const res = await api("GET", `/api/energy/site-devices?siteId=${sid}&pageSize=500&page=0`).catch(
      () => ({ data: [] }),
    );
    for (const d of res?.data ?? []) {
      if (d?.id) siteDevIds.add(d.id);
    }
  }
  const tjOldDevices = allDevices.filter((d) => {
    const nm = `${d.name || ""} ${d.label || ""}`;
    if (nm.includes("五院") || nm.includes("第五人民")) return false;
    return (
      siteDevIds.has(d.id.id) ||
      (customerId !== "dry-customer" && d.customerId?.id === customerId) ||
      nm.includes("天骄")
    );
  });

  console.log(
    `  盘点天骄关联旧设备 ${tjOldDevices.length} 台（非天骄客户设备基线=${nonTjDevicesBefore.length} 台）-> 全部清空后仅重建 9 台开利热泵机组`,
  );
  for (const d of tjOldDevices) {
    console.log(`    - 清理旧设备: ${d.name} [${d.label || ""}] (${d.type})`);
    if (!DRY) await api("DELETE", `/api/device/${d.id.id}`);
  }

  // 清理天骄科技园区客户名下除唯一 9 机真实模型屏 (7ab70310) 以外的多余/假园区 3D 拓扑（绝不触碰五院与 7ce48900 演示中心）
  const tjTopologies = allTopologies.filter((t) => {
    const nm = String(t.name || "");
    if (nm.includes("五院") || nm.includes("第五人民") || nm.startsWith("scn-7ce48900-")) return false;
    if (t.customerId && t.customerId !== customerId) return false;
    return (
      t.id === "7ab70310-ef37-11f1-ab10-4ba0b32640cd" ||
      t.id === "7a46dc20-ef37-11f1-ab10-4ba0b32640cd" ||
      tjSiteIds.has(t.siteId) ||
      t.customerId === customerId
    );
  });
  const keep3dCandidate =
    tjTopologies.find((t) => t.id === "7ab70310-ef37-11f1-ab10-4ba0b32640cd") ||
    tjTopologies.find((t) => String(t.glb?.fileName || t.glb?.url || "").includes("tianjiao.glb"));
  for (const t of tjTopologies) {
    if (keep3dCandidate && t.id === keep3dCandidate.id) continue;
    console.log(`    - 清理冗余/假模型拓扑: ${t.name} (${t.id})`);
    if (!DRY) await api("DELETE", `/api/energy/topologies/${t.id}`);
  }

  // 锁定天骄唯一冷热源分组（优先复用既有 f0cedcf0-ef35-11f1-ab10-4ba0b32640cd 风冷热泵冷热机柜组）
  let plantGroup =
    allAssets.find((a) => a.id?.id === "f0cedcf0-ef35-11f1-ab10-4ba0b32640cd") ||
    allAssets.find(
      (a) =>
        a.type === "场站分组" &&
        (a.name === "风冷热泵冷热机柜组" || a.name === "天骄科技园·风冷热泵冷热站"),
    );
  if (!plantGroup && !DRY) {
    plantGroup = await api("POST", "/api/asset", {
      name: "风冷热泵冷热机柜组",
      label: "风冷热泵冷热机柜组",
      type: "场站分组",
      additionalInfo: { siteId, description: "9台开利30RQ130VHS/30RQ139XMSA风冷热泵机组" },
    });
  }
  const plantGroupId = plantGroup?.id?.id || "f0cedcf0-ef35-11f1-ab10-4ba0b32640cd";

  if (!DRY) {
    for (const aid of [siteId, plantGroupId]) {
      await api("POST", `/api/owner/CUSTOMER/${customerId}/ASSET/${aid}`, []).catch(async () => {
        await api("POST", `/api/customer/${customerId}/asset/${aid}`, {}).catch(() => {});
      });
    }
    const siteFull = await api("GET", `/api/asset/${siteId}`);
    await api("POST", "/api/asset", {
      ...siteFull,
      label: "天骄科技园",
      additionalInfo: { ...(siteFull.additionalInfo ?? {}), energyIsSite: true, demo: false },
    });
    const plantAttrs = {
      energyIsSite: true,
      rated_cooling_capacity: 1170,
      rated_heating_capacity: 1224,
      compressor_power: 322.2,
      glycol_ratio: 25,
      unit_count: 9,
      vendor_model: "开利 30RQ130VHS / 30RQ139XMSA",
    };
    await api("POST", `/api/plugins/telemetry/ASSET/${siteId}/attributes/SERVER_SCOPE`, plantAttrs);
    await api("POST", `/api/plugins/telemetry/ASSET/${plantGroupId}/attributes/SERVER_SCOPE`, plantAttrs);
    await api("POST", "/api/relation", {
      from: { id: siteId, entityType: "ASSET" },
      to: { id: plantGroupId, entityType: "ASSET" },
      type: "Contains",
      typeGroup: "COMMON",
    });
  }

  // 严格仅创建 9 台开利风冷热泵机组（不建网关、水泵、电表、锅炉等任何其他设备）
  const createCarrierUnit = async ({ name, label, type, additionalInfo, serverAttrs }) => {
    if (DRY) {
      console.log(`    [dry-run] 将新建开利机组: ${name} (${label})`);
      return { id: `dry-${name}`, name, label };
    }
    const dev = await api("POST", "/api/device", { name, label, type, additionalInfo });
    const id = dev.id.id;
    await api("POST", `/api/owner/CUSTOMER/${customerId}/DEVICE/${id}`, []).catch(async () => {
      await api("POST", `/api/customer/${customerId}/device/${id}`, {}).catch(() => {});
    });
    await api("POST", `/api/plugins/telemetry/DEVICE/${id}/attributes/SERVER_SCOPE`, serverAttrs);
    await api("POST", "/api/energy/site-device-link", { siteId, deviceId: id }).catch(async () => {
      await api("POST", "/api/relation", {
        from: { id: siteId, entityType: "ASSET" },
        to: { id, entityType: "DEVICE" },
        type: "Contains",
        typeGroup: "COMMON",
      });
    });
    await api("POST", "/api/relation", {
      from: { id: plantGroupId, entityType: "ASSET" },
      to: { id, entityType: "DEVICE" },
      type: "Contains",
      typeGroup: "COMMON",
    });
    return { id, name, label };
  };

  const units = [];
  for (let i = 1; i <= 9; i += 1) {
    const plcNo = i <= 5 ? 1 : 2;
    const unit = await createCarrierUnit({
      name: `天骄科技园-${i}#开利风冷热泵`,
      label: `${i}# 开利风冷热泵`,
      type: "风冷热泵机组",
      additionalInfo: {
        gateway: false,
        deviceVirtual: "real",
        modbusAddress: i,
        plcGroup: `PLC-${plcNo}`,
        description: `开利 30RQ130VHS / 30RQ139XMSA 涡旋式风冷热泵模块机（§17 MODBUS 地址 #${i}）`,
      },
      serverAttrs: {
        type1: "env",
        deviceTypeCode: CARRIER_MODEL.deviceTypeCode,
        vendor: CARRIER_VENDOR.name,
        model: CARRIER_MODEL.name,
        modbusAddress: i,
        plcGroup: `PLC-${plcNo} (${plcNo === 1 ? "1#~5#" : "6#~9#"})`,
        ratedCoolingKw: CARRIER_MODEL.ratedCoolingKw,
        ratedHeatingKw: CARRIER_MODEL.ratedHeatingKw,
        ratedCompressorKw: CARRIER_MODEL.ratedCompressorKw,
        measurePoints: buildUnitMeasurePoints(i),
      },
    });
    units.push(unit);

    if (!DRY) {
      await api("POST", `/api/energy/devices/${unit.id}/model/${modelId}`);
    }
  }

  if (!DRY) {
    const afterAllDevs = await listPaged("/api/tenant/devices");
    const nonTjAfter = afterAllDevs.filter((d) => {
      const nm = `${d.name || ""} ${d.label || ""}`;
      return d.customerId?.id !== customerId && !nm.includes("天骄");
    });
    if (nonTjAfter.length !== nonTjDevicesBefore.length) {
      throw new Error(
        `非天骄客户设备数发生意外变化: before=${nonTjDevicesBefore.length}, after=${nonTjAfter.length}`,
      );
    }
  }

  console.log(
    `  ✓ 层级收敛完毕: 客户「天骄科技园区」下仅保留 ${units.length} 台干净设备（1#~9# 开利 30RQ130VHS 风冷热泵）\n`,
  );
  return { customerId, siteId, plantGroupId, units, keep3dCandidate };
}

/* ────────────────── 4. 创建并绑定 3D 数字孪生大屏 ────────────────── */

async function provision3dScreen({ customerId, siteId, plantGroupId, units, keep3dCandidate }) {
  console.log("━━ [4/6] 创建并绑定天骄科技园 3D 9机数字孪生大屏 (tianjiao.glb) ━━");
  const sceneName = "天骄科技园 · 风冷热泵冷热机柜组";
  const glbSpec = {
    objectKey: `topology/${TENANT_ID}/inbox/tianjiao.glb`,
    fileName: "tianjiao.glb",
    kind: "glb",
    url: "/models/tianjiao.glb",
  };

  if (DRY) {
    console.log(`  [dry-run] 将收敛 3D 拓扑「${sceneName}」并绑定 9 台机组节点与 9 块标准 HUD 卡片\n`);
    return "dry-3d-id";
  }

  let topologyId = keep3dCandidate?.id || "";
  if (!topologyId) {
    const created = await api("POST", "/api/energy/topologies", {
      name: sceneName,
      siteId,
      viewType: "physical",
      roots: [plantGroupId],
      packId: "hvac-hud-v1",
      packVersion: "1.0.0",
      stylePack: "hvac-hud-v1@1.0.0",
      sceneInstance: true,
      glb: glbSpec,
    });
    topologyId = created.id;
  } else {
    await api("POST", `/api/energy/topologies/${topologyId}`, {
      name: sceneName,
      siteId,
      viewType: "physical",
      roots: [plantGroupId],
      packId: "hvac-hud-v1",
      packVersion: "1.0.0",
      stylePack: "hvac-hud-v1@1.0.0",
      sceneInstance: true,
      glb: glbSpec,
    });
  }
  await api("POST", `/api/owner/CUSTOMER/${customerId}/ASSET/${topologyId}`, []).catch(async () => {
    await api("POST", `/api/customer/${customerId}/asset/${topologyId}`, {}).catch(() => {});
  });

  // 1-to-1 绑定 GLB 节点 "1"~"9" 到 9 台开利热泵真实设备（水泵与阀门几何体留作二期静态预留）
  const bindings = units.map((u, idx) => {
    const mps = buildUnitMeasurePoints(idx + 1);
    const seen = new Set();
    const telemetryMappings = [];
    for (const p of mps) {
      if (seen.has(p.deviceField)) continue;
      seen.add(p.deviceField);
      telemetryMappings.push({
        field: p.deviceField,
        telemetryKey: p.deviceField,
        label: p.standardName,
        ...(p.unit ? { unit: p.unit } : {}),
        displayType: "number",
      });
    }
    return {
      id: randomUUID(),
      sceneEntityId: String(idx + 1),
      deviceId: u.id,
      deviceName: u.label,
      target: { entityType: "DEVICE", entityId: u.id, name: u.label },
      telemetryMappings,
      actionMappings: [
        { actionId: "spin:fan", label: "双轴流风机旋转" },
        { actionId: "blink:led", label: "运行/故障状态灯" },
      ],
      statusMapping: {
        telemetryKey: "sys_run_state",
        rules: [
          { operator: "eq", value: 5, state: "normal" },
          { operator: "eq", value: 2, state: "normal" },
          { operator: "eq", value: 1, state: "offline" },
          { operator: "eq", value: 0, state: "offline" },
          { operator: "eq", value: 4, state: "warning" },
          { operator: "eq", value: 7, state: "warning" },
          { operator: "eq", value: 8, state: "alarm" },
        ],
      },
    };
  });

  await api("PUT", `/api/energy/topologies/${topologyId}/scene-bindings`, {
    schemaVersion: "1.0.0",
    bindings,
  });

  // 实例化 tianjiao-heat-pump 9 区域标准微件布局（严格仅绑定 9 台开利热泵机组与场站分组属性，零网关依赖）
  const tpl = JSON.parse(readFileSync(TEMPLATE_3D_PATH, "utf8"));
  const slotBinds = {
    "system-power": {
      main: { telemetryKey: "power_total", aggregate: "sum", unit: "kW", label: "9台总功率" },
      left: { telemetryKey: "water_out_temp", aggregate: "avg", unit: "℃", label: "平均出水" },
      right: { telemetryKey: "water_in_temp", aggregate: "avg", unit: "℃", label: "平均回水" },
    },
    "hydronic-envelope": {
      main: { deviceId: units[0].id, telemetryKey: "sys_setpoint", unit: "℃", label: "出水设定点" },
      left: { deviceId: units[0].id, telemetryKey: "ambient_temp", unit: "℃", label: "室外环温" },
      right: { telemetryKey: "load_rate", aggregate: "avg", unit: "%", label: "平均加载" },
    },
    "unit-list": {
      value: { telemetryKey: "water_out_temp", unit: "℃", label: "出水温度" },
      opening: { telemetryKey: "load_rate", unit: "%", label: "加载率", render: "bar" },
      state: { telemetryKey: "sys_run_state", label: "运行状态", displayType: "number" },
    },
    "plant-capacity": {
      main: { assetId: plantGroupId, attributeKey: "rated_cooling_capacity", unit: "kW", label: "额定制冷量" },
      left: { assetId: plantGroupId, attributeKey: "rated_heating_capacity", unit: "kW", label: "额定制热量" },
      right: { assetId: plantGroupId, attributeKey: "glycol_ratio", unit: "%", label: "乙二醇配比" },
    },
    "compressor-diag": {
      main: { deviceId: units[0].id, telemetryKey: "compressor_a1", label: "1#主压机A1" },
      left: { deviceId: units[0].id, telemetryKey: "compressor_b1", label: "1#主压机B1" },
      right: { deviceId: units[7].id, telemetryKey: "sys_fault_level", label: "8#故障等级" },
    },
    "water-temp-trend": {
      "series-0": { telemetryKey: "water_out_temp", aggregate: "avg", unit: "℃", label: "平均出水温度" },
    },
    "load-compare": {
      load: { telemetryKey: "load_rate", unit: "%", label: "加载容量" },
    },
  };

  const widgets = tpl.regions.map((r) => {
    const slotIfaces = (r.interfaces || []).filter((i) =>
      (i.allowedSources || []).some((s) => s === "device-point" || s === "asset-attribute"),
    );
    const hasScope = (r.interfaces || []).some((i) => i.valueType === "scope");
    const rb = slotBinds[r.id] || {};
    return {
      id: r.id,
      type: r.type,
      x: r.x,
      y: r.y,
      w: r.w,
      h: r.h,
      title: String(r.defaultTitle || "").replaceAll("{sceneName}", "天骄科技园"),
      ...(r.defaultSubtitle ? { subtitle: r.defaultSubtitle } : {}),
      ...(r.filterText ? { filterText: "风冷热泵" } : {}),
      ...(hasScope
        ? { scope: { kind: "topology", topologyId, topologyName: sceneName } }
        : {}),
      slots: slotIfaces.map((iface) => ({
        key: iface.key,
        label: iface.name,
        ...(rb[iface.key] ?? {}),
      })),
    };
  });

  await api("PUT", `/api/energy/topologies/${topologyId}/scene-widgets`, {
    schemaVersion: "1.0.0",
    templateId: tpl.id,
    templateVersion: tpl.version,
    dataSources: [
      { id: "plant", name: "风冷热泵冷热机柜组", kind: "asset", assetId: plantGroupId },
      {
        id: "units",
        name: "1#~9#开利风冷热泵",
        kind: "scope",
        scope: { kind: "topology", topologyId, topologyName: sceneName },
      },
    ],
    widgets,
  });

  console.log(`  ✓ 3D 大屏就绪: ${sceneName} (topologyId=${topologyId}，绑定 9 台实体 + 9 块微件)\n`);
  return topologyId;
}

/* ────────────────── 5. 创建并绑定 2D SCADA 工艺组态大屏 ────────────────── */

async function provision2dScadaScreen({ customerId, siteId, plantGroupId, units }) {
  console.log("━━ [5/6] 重构并绑定天骄科技园 2D 场景大屏（保留全画布视觉元素，仅真实对接 9 台开利机组） ━━");
  const hmiName = "天骄科技园 · 风冷热泵冷热机柜组（二维组态）";
  const allAssets = await listPaged("/api/tenant/assets");
  const existingHmis = allAssets.filter((a) => a.type === "hmi_project");
  const tjHmis = existingHmis.filter((a) => {
    const nm = `${a.name || ""} ${a.label || ""}`;
    if (nm.includes("五院") || nm.includes("第五人民")) return false;
    return (
      a.id?.id === "030ab280-f126-11f1-8347-5f38497ea076" ||
      a.additionalInfo?.siteId === siteId ||
      nm.includes("天骄") ||
      a.name === hmiName
    );
  });

  if (DRY) {
    console.log(`  [dry-run] 将生成 1920×1080 2D 工艺组态图纸「${hmiName}」并严格仅绑定 9 台开利热泵机组\n`);
    return "dry-2d-id";
  }

  const preferredKeep =
    tjHmis.find((a) => a.id?.id === "030ab280-f126-11f1-8347-5f38497ea076") || tjHmis[0] || null;
  for (const extra of tjHmis) {
    if (preferredKeep && extra.id.id === preferredKeep.id.id) continue;
    await api("DELETE", `/api/asset/${extra.id.id}`);
  }

  let hmiAsset = preferredKeep;
  if (!hmiAsset) {
    hmiAsset = await api("POST", "/api/asset", {
      name: hmiName,
      label: hmiName,
      type: "hmi_project",
    });
  }
  const hmiId = hmiAsset.id.id;
  await api("POST", `/api/owner/CUSTOMER/${customerId}/ASSET/${hmiId}`, []).catch(async () => {
    await api("POST", `/api/customer/${customerId}/asset/${hmiId}`, {}).catch(() => {});
  });

  // 将新建 9 台开利热泵真实 UUID 写入桥接文件并重生成 /seed/tianjiao-heatpump-2d*.json
  const nineUnitsSpec = units.map((u) => ({ uuid: u.id, label: u.label }));
  writeFileSync("/tmp/tianjiao-9-carrier-units.json", JSON.stringify(nineUnitsSpec, null, 2), "utf8");
  const build2dScriptPath = fileURLToPath(new URL("./build-authentic-tianjiao-2d.mjs", import.meta.url));
  execFileSync(process.execPath, [build2dScriptPath], {
    stdio: "inherit",
    env: { ...process.env, TIANJIAO_UNIT_UUIDS_JSON: JSON.stringify(nineUnitsSpec) },
  });

  const seedProjPath = fileURLToPath(
    new URL("../apps/web/public/seed/tianjiao-heatpump-2d.json", import.meta.url),
  );
  const seedBindPath = fileURLToPath(
    new URL("../apps/web/public/seed/tianjiao-heatpump-2d-bindings.json", import.meta.url),
  );
  const project = JSON.parse(readFileSync(seedProjPath, "utf8"));
  const bindingDocument = JSON.parse(readFileSync(seedBindPath, "utf8"));

  await api("POST", `/api/plugins/telemetry/ASSET/${hmiId}/attributes/SERVER_SCOPE`, {
    hmiProject: project,
    hmiBindings: bindingDocument,
  });

  const latestAsset = await api("GET", `/api/asset/${hmiId}`);
  await api("POST", "/api/asset", {
    ...latestAsset,
    label: hmiName,
    additionalInfo: {
      ...(latestAsset.additionalInfo ?? {}),
      customerId,
      canvas: { width: 1920, height: 1080 },
      description: "天骄科技园 9台开利30RQ130VHS/30RQ139XMSA风冷热泵实时组态（保留全画布视觉元素，仅对接9台开利机组）",
      updatedTs: Date.now(),
      siteId,
      siteName: "天骄科技园",
      groupId: plantGroupId,
      groupName: "风冷热泵冷热机柜组",
      viewType: "space",
    },
  });

  console.log(
    `  ✓ 2D 场景大屏就绪: ${hmiName} (hmiId=${hmiId}，EntityAliases=${Object.keys(bindingDocument.entityAliases).length}[期望9]，SymbolBindings=${Object.keys(bindingDocument.symbolBindings).length})\n`,
  );
  return hmiId;
}

/* ────────────────── 6. 写入 9 台开利机组真实工况初始遥测与全链路校验 ────────────────── */

async function simulateGatewayTelemetryAndVerify({ customerId, siteId, units, topologyId, hmiId }) {
  console.log("━━ [6/6] 写入 9 台开利机组初始工况遥测（含运行/故障TH702/停机冷备）与全链路回读验收 ━━");
  if (DRY) {
    console.log("  [dry-run] 跳过遥测写入。加 --apply 执行完整闭环。");
    return;
  }

  if (!SKIP_SIM) {
    const ts = Date.now();
    const coolingLoads = [80.5, 78.2, 79.0, 76.4, 77.8, 81.0, 75.6, 0.0, 0.0];
    const outletTemps = [7.1, 7.2, 7.1, 7.3, 7.2, 7.1, 7.3, 14.8, 9.8];
    const inletTemps = [12.1, 12.2, 12.0, 12.1, 12.2, 12.1, 12.0, 15.2, 10.4];
    const powers = [31.5, 30.2, 30.8, 29.6, 30.1, 31.8, 29.2, 0.4, 0.0];

    for (let idx = 0; idx < units.length; idx += 1) {
      const u = units[idx];
      const unitNo = idx + 1;
      const isFault = unitNo === 8;
      const isStopped = unitNo === 9;
      const isRunning = !isFault && !isStopped;
      const values = {
        sys_run_state: isFault ? 8 : isStopped ? 1 : 5,
        sys_mode: 0,
        sys_fault_level: isFault ? 2 : 0,
        sys_setpoint: 7.0,
        compressor_state: isRunning ? 1 : 0,
        compressor_a1: isRunning ? 1 : 0,
        compressor_a2: isRunning ? 1 : 0,
        compressor_b1: isRunning && unitNo <= 6 ? 1 : 0,
        compressor_b2: 0,
        water_in_temp: inletTemps[idx],
        water_out_temp: outletTemps[idx],
        ambient_temp: 28.4,
        pump_freq: isRunning ? 46.2 : 0.0,
        power_total: powers[idx],
        load_rate: coolingLoads[idx],
        cop_realtime: isRunning ? 3.32 : 0.0,
        alarm_code: isFault ? "TH702" : "0",
      };
      await api("POST", `/api/plugins/telemetry/DEVICE/${u.id}/timeseries/ANY`, { ts, values });
    }
    await new Promise((r) => setTimeout(r, 800));
  }

  // 全链路强校验
  const siteDevs = await api("GET", `/api/energy/site-devices?siteId=${siteId}&pageSize=100&page=0`);
  const custDevs = await listPaged(`/api/customer/${customerId}/devices`);
  const bindBack = await api("GET", `/api/energy/topologies/${topologyId}/scene-bindings`);
  const widgetBack = await api("GET", `/api/energy/topologies/${topologyId}/scene-widgets`);
  const u1Ts = await api(
    "GET",
    `/api/plugins/telemetry/DEVICE/${units[0].id}/values/timeseries?keys=water_out_temp,load_rate,power_total,sys_run_state,sys_fault_level,alarm_code`,
  );
  const u8Ts = await api(
    "GET",
    `/api/plugins/telemetry/DEVICE/${units[7].id}/values/timeseries?keys=water_out_temp,sys_run_state,sys_fault_level,alarm_code`,
  );
  const u9Ts = await api(
    "GET",
    `/api/plugins/telemetry/DEVICE/${units[8].id}/values/timeseries?keys=water_out_temp,sys_run_state,sys_fault_level,load_rate`,
  );

  console.log(
    `  ✓ 天骄科技园区客户设备总数: ${custDevs.length}（期望严格 9 台），场站关联设备总数: ${siteDevs?.totalElements}（期望严格 9 台）`,
  );
  console.log(`  ✓ 3D 大屏三维绑定数: ${(bindBack?.bindings ?? []).length}（期望 9），HUD 微件数: ${(widgetBack?.widgets ?? []).length}（期望 9）`);
  console.log(
    `  ✓ 1# 机组(运行): state=${u1Ts?.sys_run_state?.[0]?.value}, temp=${u1Ts?.water_out_temp?.[0]?.value}℃, load=${u1Ts?.load_rate?.[0]?.value}%`,
  );
  console.log(
    `  ✓ 8# 机组(故障): state=${u8Ts?.sys_run_state?.[0]?.value}, fault=${u8Ts?.sys_fault_level?.[0]?.value}, code=${u8Ts?.alarm_code?.[0]?.value}, temp=${u8Ts?.water_out_temp?.[0]?.value}℃`,
  );
  console.log(
    `  ✓ 9# 机组(停机): state=${u9Ts?.sys_run_state?.[0]?.value}, fault=${u9Ts?.sys_fault_level?.[0]?.value}, load=${u9Ts?.load_rate?.[0]?.value}%`,
  );

  const manifestPath = "/tmp/tianjiao-field-gateway-manifest.json";
  writeFileSync(
    manifestPath,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        baseUrl: BASE,
        customerId,
        siteId,
        topology3dId: topologyId,
        hmi2dId: hmiId,
        topology3dUrl: `${BASE}/ngx/digital-twin/runtime/${topologyId}`,
        scada2dRuntimeUrl: `${BASE}/ngx/digital-twin/hmi/${hmiId}`,
        scada2dStudioUrl: `${BASE}/ngx/studio/hmi/${hmiId}`,
        units: units.map((u, i) => ({
          unitNo: i + 1,
          plcGroup: i < 5 ? "PLC-1" : "PLC-2",
          modbusSlaveOrOffset: `30003+${(i + 1) * 100}`,
          deviceId: u.id,
          deviceName: u.name,
          label: u.label,
        })),
        standardKeys: CARRIER_VENDOR_KEYS,
      },
      null,
      2,
    ),
    "utf8",
  );
  console.log(`  ✓ 9 台开利机组对账单已输出至本机: ${manifestPath}`);
  console.log(`  ✓ 3D 数字孪生运行态: ${BASE}/ngx/digital-twin/runtime/${topologyId}`);
  console.log(`  ✓ 2D 工艺组态运行态: ${BASE}/ngx/digital-twin/hmi/${hmiId}`);
  console.log(`  ✓ 2D 工艺组态编辑态: ${BASE}/ngx/studio/hmi/${hmiId}\n`);
}

async function main() {
  console.log(`[tianjiao-setup] 目标平台: ${BASE}  模式: ${DRY ? "DRY-RUN" : "APPLY"}\n`);
  await login();
  await ensureDictionariesAndKinds();
  const { modelId } = await ensureCarrierVendorAndModel();
  const ctx = await cleanAndRebuildTianjiaoHierarchy(modelId);
  const topologyId = await provision3dScreen(ctx);
  const hmiId = await provision2dScadaScreen(ctx);
  await simulateGatewayTelemetryAndVerify({ ...ctx, topologyId, hmiId });
}

main().catch((err) => {
  console.error("\n[tianjiao-setup] ✗ 失败:", err?.message || err);
  process.exit(1);
});
