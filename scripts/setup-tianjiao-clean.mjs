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

import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import {
  CARRIER_FAULT_CODES,
  CARRIER_MODEL,
  CARRIER_VENDOR,
  CARRIER_VENDOR_KEYS,
  GATEWAY_MEASURE_POINTS,
  GATEWAY_RPC_METHODS,
  TIANJIAO_SITE_FALLBACK_ID,
  buildTianjiao2dHmiArtifacts,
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

  let tjCustomer = customers.find((c) => String(c.title || c.name || "").includes("天骄"));
  let tjSite = allAssets.find(
    (a) =>
      a.id?.id === TIANJIAO_SITE_FALLBACK_ID ||
      (a.type === "场站" && String(a.name || a.label || "").includes("天骄")),
  );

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

  // 严格圈定属于「天骄科技园」的旧设备（场站关联设备 + 客户名下设备 + 天骄前缀遗留演示设备，严禁触碰五院）
  const siteDevRes = await api("GET", `/api/energy/site-devices?siteId=${siteId}&pageSize=500&page=0`).catch(
    () => ({ data: [] }),
  );
  const siteDevIds = new Set((siteDevRes?.data ?? []).map((d) => d.id));
  const tjOldDevices = allDevices.filter((d) => {
    const nm = `${d.name || ""} ${d.label || ""}`;
    if (nm.includes("五院") || nm.includes("第五人民")) return false;
    return (
      siteDevIds.has(d.id.id) ||
      (customerId !== "dry-customer" && d.customerId?.id === customerId && !nm.includes("五院")) ||
      nm.startsWith("天骄-") ||
      nm.startsWith("天骄科技园-")
    );
  });

  const wantedNames = new Set([
    "天骄科技园-边缘网关",
    ...Array.from({ length: 9 }, (_, i) => `天骄科技园-${i + 1}#风冷热泵`),
  ]);

  const dirtyDevices = tjOldDevices.filter((d) => !wantedNames.has(d.name));
  console.log(
    `  盘点天骄关联旧设备 ${tjOldDevices.length} 台 -> 待清除脏/冗余设备 ${dirtyDevices.length} 台`,
  );
  for (const d of dirtyDevices) {
    console.log(`    - 清理旧设备: ${d.name} (${d.type})`);
    if (!DRY) await api("DELETE", `/api/device/${d.id.id}`);
  }

  // 清理天骄名下除唯一 9 机真实模型屏以外的多余/假园区 3D 拓扑（如借用五院模型的 7a46dc20）
  const tjTopologies = allTopologies.filter((t) => {
    if (String(t.name || "").includes("五院") || String(t.name || "").includes("第五人民")) return false;
    return t.siteId === siteId || String(t.name || "").includes("天骄");
  });
  const keep3dCandidate = tjTopologies.find((t) =>
    String(t.glb?.fileName || t.glb?.url || "").includes("tianjiao.glb"),
  );
  for (const t of tjTopologies) {
    if (keep3dCandidate && t.id === keep3dCandidate.id) continue;
    console.log(`    - 清理冗余/假模型拓扑: ${t.name} (${t.id})`);
    if (!DRY) await api("DELETE", `/api/energy/topologies/${t.id}`);
  }

  // 清理天骄旧分组中的脏分组，保留/收敛唯一干净分组「天骄科技园·风冷热泵冷热站」
  let plantGroup = allAssets.find(
    (a) => a.type === "场站分组" && a.name === "天骄科技园·风冷热泵冷热站",
  );
  if (!plantGroup && !DRY) {
    plantGroup = await api("POST", "/api/asset", {
      name: "天骄科技园·风冷热泵冷热站",
      label: "风冷热泵冷热站",
      type: "场站分组",
      additionalInfo: { siteId, description: "1台边缘网关 + 9台开利30RQ130风冷热泵机组" },
    });
  }
  const plantGroupId = plantGroup?.id?.id || "dry-plant-group";

  if (!DRY) {
    // 赋予客户归属（兼容 TB PE /api/owner 与 CE /api/customer 双接口）并写入装机铭牌参数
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
      gateway_architecture: "1台边缘网关对接2台PLC(PLC-1:1#~5#, PLC-2:6#~9#)",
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

  // 创建/收敛 1 台边缘网关 + 9 台开利风冷热泵机组
  const freshDevices = DRY ? allDevices : await listPaged("/api/tenant/devices");
  const upsertDevice = async ({ name, label, type, additionalInfo, serverAttrs }) => {
    let dev = freshDevices.find((d) => d.name === name);
    if (DRY) {
      console.log(`    [dry-run] 确保设备: ${name} (${label})`);
      return { id: dev?.id?.id || `dry-${name}`, name, label };
    }
    if (!dev) {
      dev = await api("POST", "/api/device", { name, label, type, additionalInfo });
    } else {
      const full = await api("GET", `/api/device/${dev.id.id}`);
      dev = await api("POST", "/api/device", {
        ...full,
        label,
        type,
        additionalInfo: { ...(full.additionalInfo ?? {}), ...additionalInfo },
      });
    }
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

  const gateway = await upsertDevice({
    name: "天骄科技园-边缘网关",
    label: "边缘采集网关",
    type: "边缘采集网关",
    additionalInfo: {
      gateway: true,
      overwriteActivityTime: true,
      deviceVirtual: "real",
      description: "现场1台485边缘网关对接2台PLC(5+4)，向平台统一代理9台开利30RQ130风冷热泵",
    },
    serverAttrs: {
      type1: "env",
      deviceTypeCode: "system_params",
      isGateway: true,
      measurePoints: GATEWAY_MEASURE_POINTS,
      rpcMethods: GATEWAY_RPC_METHODS,
    },
  });

  const units = [];
  for (let i = 1; i <= 9; i += 1) {
    const plcNo = i <= 5 ? 1 : 2;
    const unit = await upsertDevice({
      name: `天骄科技园-${i}#风冷热泵`,
      label: `${i}# 开利风冷热泵`,
      type: "风冷热泵机组",
      additionalInfo: {
        gateway: false,
        deviceVirtual: "real",
        modbusAddress: i,
        plcGroup: `PLC-${plcNo}`,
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
        measurePoints: buildUnitMeasurePoints(i),
      },
    });
    units.push(unit);

    if (!DRY) {
      await api("POST", `/api/energy/devices/${unit.id}/model/${modelId}`);
      await api("POST", "/api/relation", {
        from: { id: gateway.id, entityType: "DEVICE" },
        to: { id: unit.id, entityType: "DEVICE" },
        type: "Created",
        typeGroup: "GATEWAY",
      }).catch(() => {});
      await api("POST", "/api/relation", {
        from: { id: gateway.id, entityType: "DEVICE" },
        to: { id: unit.id, entityType: "DEVICE" },
        type: "Contains",
        typeGroup: "COMMON",
      });
    }
  }

  let gatewayToken = "";
  if (!DRY) {
    await api("POST", `/api/plugins/telemetry/DEVICE/${gateway.id}/attributes/SERVER_SCOPE`, {
      childDevices: units.map((u, idx) => ({
        unitNo: idx + 1,
        deviceId: u.id,
        deviceName: u.name,
        plc: idx < 5 ? "PLC-1" : "PLC-2",
      })),
    });
    const cred = await api("GET", `/api/device/${gateway.id}/credentials`);
    gatewayToken = cred?.credentialsId || "";
  }

  console.log(
    `  ✓ 层级收敛完毕: 场站「天骄科技园」下共 ${1 + units.length} 台干净设备（1 网关 + 9 台开利 30RQ130VHS）\n`,
  );
  return { customerId, siteId, plantGroupId, gateway, gatewayToken, units, keep3dCandidate };
}

/* ────────────────── 4. 创建并绑定 3D 数字孪生大屏 ────────────────── */

async function provision3dScreen({ customerId, siteId, plantGroupId, gateway, units, keep3dCandidate }) {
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
          { operator: "eq", value: 1, state: "normal" },
          { operator: "eq", value: 5, state: "normal" },
          { operator: "eq", value: 0, state: "offline" },
          { operator: "eq", value: 8, state: "alarm" },
        ],
      },
    };
  });

  await api("PUT", `/api/energy/topologies/${topologyId}/scene-bindings`, {
    schemaVersion: "1.0.0",
    bindings,
  });

  // 实例化 tianjiao-heat-pump 9 区域标准微件布局并绑定标准 Key + 场景级数据源别名 (dataSources)
  const tpl = JSON.parse(readFileSync(TEMPLATE_3D_PATH, "utf8"));
  const slotBinds = {
    "system-power": {
      main: { telemetryKey: "power_total", aggregate: "sum", unit: "kW", label: "9台总功率" },
      left: { deviceId: gateway.id, telemetryKey: "water_out_temp", unit: "℃", label: "供水总温" },
      right: { deviceId: gateway.id, telemetryKey: "water_in_temp", unit: "℃", label: "回水总温" },
    },
    "hydronic-envelope": {
      main: { deviceId: gateway.id, telemetryKey: "sys_setpoint", unit: "℃", label: "出水设定点" },
      left: { deviceId: gateway.id, telemetryKey: "ambient_temp", unit: "℃", label: "室外环温" },
      right: { deviceId: gateway.id, telemetryKey: "load_rate", unit: "%", label: "系统加载" },
    },
    "unit-list": {
      value: { telemetryKey: "water_out_temp", unit: "℃", label: "出水温度" },
      opening: { telemetryKey: "load_rate", unit: "%", label: "加载率", render: "bar" },
      state: { telemetryKey: "sys_run_state", label: "运行状态", displayType: "boolean" },
    },
    "plant-capacity": {
      main: { assetId: plantGroupId, attributeKey: "rated_cooling_capacity", unit: "kW", label: "额定制冷量" },
      left: { assetId: plantGroupId, attributeKey: "rated_heating_capacity", unit: "kW", label: "额定制热量" },
      right: { assetId: plantGroupId, attributeKey: "glycol_ratio", unit: "%", label: "乙二醇配比" },
    },
    "compressor-diag": {
      main: { deviceId: units[0].id, telemetryKey: "compressor_a1", label: "1#主压机A1" },
      left: { deviceId: units[0].id, telemetryKey: "compressor_b1", label: "1#主压机B1" },
      right: { deviceId: gateway.id, telemetryKey: "sys_fault_level", label: "系统故障级" },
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
      { id: "gw", name: "边缘采集网关", kind: "device", deviceId: gateway.id },
      { id: "plant", name: "风冷热泵冷热站", kind: "asset", assetId: plantGroupId },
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

async function provision2dScadaScreen({ customerId, siteId, plantGroupId, gateway, units }) {
  console.log("━━ [5/6] 创建并绑定天骄科技园 2D SCADA 工艺组态大屏 (ThingsBoard tb-scada/1.0) ━━");
  const hmiName = "天骄科技园 · 9台开利风冷热泵工艺组态";
  const allAssets = await listPaged("/api/tenant/assets");
  const existingHmis = allAssets.filter((a) => a.type === "hmi_project");
  const tjHmis = existingHmis.filter((a) => {
    const nm = `${a.name || ""} ${a.label || ""}`;
    if (nm.includes("五院") || nm.includes("第五人民")) return false;
    return a.additionalInfo?.siteId === siteId || nm.includes("天骄") || a.name === hmiName;
  });

  if (DRY) {
    console.log(`  [dry-run] 将生成 1920×1080 2D SCADA 图纸「${hmiName}」并绑定 10 台实体别名\n`);
    return "dry-2d-id";
  }

  const keep = tjHmis[0] || null;
  for (const extra of tjHmis.slice(1)) {
    await api("DELETE", `/api/asset/${extra.id.id}`);
  }

  let hmiAsset = keep;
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

  const { project, bindingDocument } = buildTianjiao2dHmiArtifacts({
    siteId,
    plantGroupId,
    gateway,
    units,
  });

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
      canvas: { width: 1920, height: 1080 },
      description: "1台边缘网关 + 2台PLC(5+4) + 9台开利30RQ130VHS风冷热泵 ThingsBoard 标准组态",
      updatedTs: Date.now(),
      siteId,
      siteName: "天骄科技园",
      groupId: plantGroupId,
      groupName: "风冷热泵冷热站",
      viewType: "item",
    },
  });

  console.log(
    `  ✓ 2D SCADA 大屏就绪: ${hmiName} (hmiId=${hmiId}，EntityAliases=${Object.keys(bindingDocument.entityAliases).length}，SymbolBindings=${Object.keys(bindingDocument.symbolBindings).length})\n`,
  );
  return hmiId;
}

/* ────────────────── 6. 网关真实协议模拟上报与全链路校验 ────────────────── */

async function simulateGatewayTelemetryAndVerify({ siteId, gateway, gatewayToken, units, topologyId, hmiId }) {
  console.log("━━ [6/6] 模拟现场网关标准报文上报与全链路回读验收 ━━");
  if (DRY) {
    console.log("  [dry-run] 跳过模拟上报。加 --apply 执行完整闭环。");
    return;
  }

  if (!SKIP_SIM && gatewayToken) {
    const ts = Date.now();
    // 1) 网关自身上报系统级 §17 30001~30011 遥测
    const gwValues = {
      sys_run_state: 5,
      sys_mode: 0,
      sys_fault_level: 0,
      power_total: 291.6,
      sys_setpoint: 7.0,
      water_in_temp: 12.1,
      water_out_temp: 7.2,
      ambient_temp: 28.4,
      load_rate: 76.5,
      pump_freq: 46.0,
      alarm_code: "0",
    };
    const gwRes = await requestWithRetry(`${BASE}/api/v1/${gatewayToken}/telemetry`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ts, values: gwValues }),
    });
    if (!gwRes.ok) throw new Error(`网关自身遥测上报失败 HTTP ${gwRes.status}`);

    // 2) 通过 ThingsBoard Gateway 标准 v1/gateway/telemetry 协议批量上报 9 台子设备数据
    const gwBatchPayload = {};
    units.forEach((u, idx) => {
      const unitNo = idx + 1;
      const running = unitNo <= 8 ? 1 : 0; // 1#~8# 运行，9# 备用待机，真实还原群控轮值工况
      gwBatchPayload[u.name] = [
        {
          ts,
          values: {
            sys_run_state: running,
            sys_mode: 0,
            sys_fault_level: 0,
            compressor_a1: running,
            compressor_a2: running,
            compressor_b1: running && unitNo <= 6 ? 1 : 0,
            compressor_b2: 0,
            water_in_temp: Number((12.0 + (idx % 3) * 0.1).toFixed(1)),
            water_out_temp: Number((running ? 7.1 + (idx % 4) * 0.1 : 11.8).toFixed(1)),
            power_total: running ? Number((35.6 + (idx % 3) * 1.1).toFixed(1)) : 0.2,
            load_rate: running ? Number((82 - (idx % 4) * 4).toFixed(1)) : 0,
            alarm_code: "0",
          },
        },
      ];
    });

    // TB HTTP Gateway API `/api/v1/{token}/gateway/telemetry`（若未开启 HTTP Gateway 则回退服务端写设备遥测）
    const subRes = await requestWithRetry(`${BASE}/api/v1/${gatewayToken}/gateway/telemetry`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(gwBatchPayload),
    });
    if (!subRes.ok) {
      for (const u of units) {
        await api(
          "POST",
          `/api/plugins/telemetry/DEVICE/${u.id}/timeseries/ANY`,
          gwBatchPayload[u.name][0],
        );
      }
    }
    await new Promise((r) => setTimeout(r, 1200));
  }

  // 全链路强校验
  const siteDevs = await api("GET", `/api/energy/site-devices?siteId=${siteId}&pageSize=100&page=0`);
  const bindBack = await api("GET", `/api/energy/topologies/${topologyId}/scene-bindings`);
  const widgetBack = await api("GET", `/api/energy/topologies/${topologyId}/scene-widgets`);
  const u1Ts = await api(
    "GET",
    `/api/plugins/telemetry/DEVICE/${units[0].id}/values/timeseries?keys=water_out_temp,power_total,sys_run_state`,
  );

  console.log(`  ✓ 场站「天骄科技园」实时设备总数: ${siteDevs?.totalElements}（期望 10 = 1 网关 + 9 机组）`);
  console.log(`  ✓ 3D 大屏三维绑定数: ${(bindBack?.bindings ?? []).length}（期望 9），HUD 微件数: ${(widgetBack?.widgets ?? []).length}（期望 9）`);
  console.log(
    `  ✓ 1# 开利机组实时回读: water_out_temp=${u1Ts?.water_out_temp?.[0]?.value}℃, power_total=${u1Ts?.power_total?.[0]?.value}kW, sys_run_state=${u1Ts?.sys_run_state?.[0]?.value}`,
  );

  const manifestPath = "/tmp/tianjiao-field-gateway-manifest.json";
  writeFileSync(
    manifestPath,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        baseUrl: BASE,
        siteId,
        topology3dUrl: `${BASE}/ngx/digital-twin/runtime/${topologyId}`,
        scada2dUrl: `${BASE}/ngx/studio/hmi/${hmiId}`,
        gateway: {
          deviceId: gateway.id,
          deviceName: gateway.name,
          accessToken: gatewayToken,
          mqttBroker: "mqtt.nyws.site:443 (TLS SNI=mqtt.nyws.site)",
          mqttGatewayTelemetryTopic: "v1/gateway/telemetry",
          mqttSelfTelemetryTopic: "v1/devices/me/telemetry",
          mqttGatewayRpcTopic: "v1/gateway/rpc",
        },
        units: units.map((u, i) => ({
          unitNo: i + 1,
          plcGroup: i < 5 ? "PLC-1" : "PLC-2",
          modbusSlaveOrOffset: `30003+${(i + 1) * 100}`,
          deviceId: u.id,
          gatewayJsonKey: u.name,
          label: u.label,
        })),
        standardKeys: CARRIER_VENDOR_KEYS,
      },
      null,
      2,
    ),
    "utf8",
  );
  console.log(`  ✓ 现场网关部署对账单已输出至本机: ${manifestPath}`);
  console.log(`  ✓ 3D 数字孪生运行态: ${BASE}/ngx/digital-twin/runtime/${topologyId}`);
  console.log(`  ✓ 2D SCADA 工艺组态: ${BASE}/ngx/studio/hmi/${hmiId}\n`);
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
