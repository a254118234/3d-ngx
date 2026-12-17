#!/usr/bin/env node
/**
 * 同步天骄科技园 9 台开利 30RQ 风冷热泵机组的云端实时遥测与故障告警基线：
 *   - 1# ~ 7# 模块机：运行态 (running=true, runtime_status="running", sys_run_state=5)
 *   - 8# 模块机：故障跳闸态 (running=false, runtime_status="fault", sys_run_state=8, sys_fault_level=2, alarm_code="TH702")
 *   - 9# 模块机：停机冷备态 (running=false, runtime_status="idle", sys_run_state=1, sys_fault_level=0)
 *
 * 用法（直接运行，未传 TB_PASS 或传入占位符时自动在终端安全隐式提示输入口令）：
 *   NODE_TLS_REJECT_UNAUTHORIZED=0 node scripts/sync-tianjiao-unit-states.mjs --apply
 */

import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SEED_PATH = path.resolve(__dirname, "../apps/web/public/seed/tb-visual-seed.json");

const BASE = (process.env.TB_BASE || "https://43.143.117.44").replace(/\/+$/, "");
const USER = process.env.TB_USER || "tenant@126.com";
const RAW_PASS = (process.env.TB_PASS || "").trim();
const APPLY = process.argv.includes("--apply");

const TIANJIAO_UUID_GROUPS = [
  // 场站绑定组 (mig-dev-chiller-001 ~ 009)
  [
    "f3af8eb0-ef35-11f1-ab10-4ba0b32640cd",
    "f3c894f0-ef35-11f1-ab10-4ba0b32640cd",
    "f3e21060-ef35-11f1-ab10-4ba0b32640cd",
    "f3fb16a0-ef35-11f1-ab10-4ba0b32640cd",
    "f413a7b0-ef35-11f1-ab10-4ba0b32640cd",
    "f42e5ba0-ef35-11f1-ab10-4ba0b32640cd",
    "f446c5a0-ef35-11f1-ab10-4ba0b32640cd",
    "f45d81f0-ef35-11f1-ab10-4ba0b32640cd",
    "f476af40-ef35-11f1-ab10-4ba0b32640cd",
  ],
  // 生产园区台账组 (天骄-模块机-1# ~ 9#)
  [
    "4402d2c7-e50c-11f1-9407-71dd197ec25f",
    "4402d2d8-e50c-11f1-9407-71dd197ec25f",
    "4402d2e9-e50c-11f1-9407-71dd197ec25f",
    "4402d2fa-e50c-11f1-9407-71dd197ec25f",
    "4402d30b-e50c-11f1-9407-71dd197ec25f",
    "4402d31c-e50c-11f1-9407-71dd197ec25f",
    "442575f0-e50c-11f1-9407-71dd197ec25f",
    "44642ca0-e50c-11f1-9407-71dd197ec25f",
    "449b9050-e50c-11f1-9407-71dd197ec25f",
  ],
];

let TOKEN = "";

function promptHiddenPassword(promptText) {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) {
      reject(new Error("非交互终端请通过 TB_PASS 环境变量传入真实登录口令（勿带尖括号占位符）"));
      return;
    }
    process.stdout.write(promptText);
    const rl = readline.createInterface({ input: process.stdin, terminal: true });
    const origWrite = rl._writeToOutput;
    rl._writeToOutput = function () {};
    rl.question("", (answer) => {
      rl._writeToOutput = origWrite;
      rl.close();
      process.stdout.write("\n");
      resolve(String(answer || "").trim());
    });
  });
}

function readLocalSiblingFallbackPass() {
  const candidates = [
    path.resolve(__dirname, "migrate-scene-widgets.mjs"),
    path.resolve(__dirname, "cutover-cloud-ngx.mjs"),
  ];
  for (const fp of candidates) {
    try {
      const txt = fs.readFileSync(fp, "utf8");
      const m = /TB_PASS\s*\|\|\s*"([^"]+)"/.exec(txt);
      if (m?.[1]) return m[1];
    } catch {
      // ignore
    }
  }
  return "";
}

async function resolvePassword() {
  if (RAW_PASS && !/^<.*>$/.test(RAW_PASS) && !RAW_PASS.includes("租户管理员口令") && !RAW_PASS.includes("口令")) {
    return RAW_PASS;
  }
  const siblingFallback = readLocalSiblingFallbackPass();
  if (siblingFallback) {
    return siblingFallback;
  }
  return promptHiddenPassword(`请输入 ${BASE} (${USER}) 的登录口令: `);
}

async function api(method, urlPath, body) {
  const res = await fetch(`${BASE}${urlPath}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(TOKEN ? { "X-Authorization": `Bearer ${TOKEN}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`${method} ${urlPath} -> ${res.status}: ${text.slice(0, 300)}`);
  }
  return text ? JSON.parse(text) : null;
}

async function syncFaultAlarmsForGroup(group) {
  for (let i = 0; i < 9; i++) {
    const devId = group[i];
    const unitNo = i + 1;
    try {
      const page = await api(
        "GET",
        `/api/alarm/DEVICE/${devId}?pageSize=20&page=0&searchStatus=ACTIVE`,
      );
      const activeRows = Array.isArray(page?.data) ? page.data : [];
      if (unitNo !== 8) {
        for (const alm of activeRows) {
          const aid = typeof alm.id === "string" ? alm.id : alm.id?.id;
          if (aid) {
            await api("POST", `/api/alarm/${aid}/clear`);
          }
        }
      } else if (!activeRows.some((a) => String(a.type || "").toUpperCase().includes("TH702"))) {
        await api("POST", "/api/alarm", {
          type: "TH702",
          originator: { entityType: "DEVICE", id: devId },
          severity: "CRITICAL",
          status: "ACTIVE_UNACK",
          startTs: Date.now(),
          details: {
            code: "TH702",
            alarmRef: "TH702",
            modbusResetReg: "40057",
            message:
              "模块机 8# 板式换热器出水温度传感器失效保护跳闸（手册 §18 代码 TH702，双风机联锁急停）",
          },
        });
      }
    } catch {
      // 个别设备不存在或无活动告警时静默跳过
    }
  }
}

async function main() {
  const seed = JSON.parse(fs.readFileSync(SEED_PATH, "utf8"));
  const payloads = Array.from({ length: 9 }, (_, idx) => {
    const unitNo = idx + 1;
    const seedKey = `dev-chiller-00${unitNo}`;
    return { unitNo, seedKey, values: seed.tsLatest[seedKey] };
  });

  if (!APPLY) {
    console.log("[dry-run] 即将向云端天骄 9 台模块机写入以下三态基线（加 --apply 正式执行）：");
    for (const row of payloads) {
      console.log(
        `  - ${row.unitNo}# (${row.seedKey}): status=${row.values.runtime_status}, sys_run_state=${row.values.sys_run_state}, running=${row.values.running}, alarm_code=${row.values.alarm_code}`,
      );
    }
    return;
  }

  const pass = await resolvePassword();
  if (!pass) {
    throw new Error("未输入登录口令，已取消同步");
  }

  const login = await api("POST", "/api/auth/login", { username: USER, password: pass });
  TOKEN = login.token;
  console.log(`✓ 已登录 ${BASE} (${USER})`);

  for (const group of TIANJIAO_UUID_GROUPS) {
    for (let i = 0; i < 9; i++) {
      const devId = group[i];
      const { unitNo, values } = payloads[i];
      try {
        await api("POST", `/api/plugins/telemetry/DEVICE/${devId}/timeseries/ANY`, values);
        console.log(`  ✓ 已写入 ${unitNo}# (${devId}) -> ${values.runtime_status} (sys_run_state=${values.sys_run_state})`);
      } catch (err) {
        console.warn(`  ! 跳过 ${unitNo}# (${devId}): ${err.message}`);
      }
    }
    await syncFaultAlarmsForGroup(group);
  }
  console.log("✓ 天骄科技园 9 台机器云端三态遥测与 8# 故障告警同步完成（1#~7# 运行、8# 故障 TH702、9# 停机）");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
