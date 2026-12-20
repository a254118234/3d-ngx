import type { CockpitApiResult, CockpitTeamMemberRow } from "./cockpit-api";

export const validAdminId = (id?: string | null): id is string =>
  Boolean(id && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id) && !/^0{8}-0{4}-0{4}-0{4}-0{12}$/.test(id));

export type AdminData = Record<string, unknown>;

export function siteResponse(res: CockpitApiResult, siteId: string) {
  return res.ok && res.data?.ok !== false && res.data?.siteId === siteId ? res.data : null;
}

export const policyLabels = {
  contractDemandKw: "合同最大需量 (kW)",
  dewpointCeilingC: "防结露温度上限 (°C)",
  workStartHour: "供能开始 (时)",
  workEndHour: "供能结束 (时)",
  coastLeadMinutes: "提前停机上限 (分钟)",
};
export type PolicyField = keyof typeof policyLabels;
export const policyFields = Object.keys(policyLabels) as PolicyField[];
export const scheduleKeys = new Set<PolicyField>(["workStartHour", "workEndHour", "coastLeadMinutes"]);
export const profiles: Record<string, string> = {
  park_peak_shaving: "园区削峰", hospital_steady: "医院稳态", PARK: "园区", HOSPITAL: "医院",
  COMMERCIAL: "商业综合体", FACTORY: "工业厂房",
};

export function policyDiff(policy: AdminData, draft: Record<string, string>) {
  const patch: AdminData = {};
  const changes: string[] = [];
  const values = {} as Record<PolicyField, number>;
  let issue = "";
  for (const key of policyFields) {
    if (policy.continuous24hOperation === true && scheduleKeys.has(key)) continue;
    const raw = draft[key] ?? policy[key];
    const number = Number(raw);
    if (raw == null || String(raw).trim() === "" || !Number.isFinite(number) || number < 0) {
      issue ||= "请检查" + policyLabels[key] + "，请填入非负数";
      continue;
    }
    values[key] = number;
    if (policy[key] != null && number === Number(policy[key])) continue;
    patch[key] = number;
    changes.push(policyLabels[key] + "  " + (policy[key] ?? "未设置") + " → " + number);
  }
  const profile = draft.profileArchetype;
  if (profile && profile !== policy.profileArchetype && Object.hasOwn(profiles, profile)) {
    patch.profileArchetype = profile;
    changes.push("业态  " + (profiles[String(policy.profileArchetype)] ?? policy.profileArchetype) + " → " + profiles[profile]);
  }
  const { workStartHour: start, workEndHour: end, coastLeadMinutes: lead, dewpointCeilingC: dew } = values;
  if (!issue && values.contractDemandKw <= 0) issue = "合同最大需量应大于 0 kW";
  if (!issue && policy.hospitalDewpointGuard === true && (dew < 5.8 || dew > 8.5)) issue = "医疗防结露上限须在 5.8 至 8.5 °C 之间";
  if (!issue && policy.continuous24hOperation !== true) {
    if (!Number.isInteger(start) || !Number.isInteger(end) || start >= end || end > 24) {
      issue = "供能时间应为 0 至 24 的整点，结束须晚于开始";
    } else if (!Number.isInteger(lead) || lead > (end - start) * 60) {
      issue = "提前停机分钟数应是整数，且不能超过供能时长";
    }
  }
  return { changes, patch, issue };
}

const tariffSources: Record<string, string> = {
  SITE_CUSTOM: "项目空间自定义", ORGANIZATION: "继承组织费率", PROJECT: "继承项目费率",
};
const rateNames: Record<string, string> = {
  flat: "单一制", tou: "分时电价", tier: "阶梯电价", tier_tou: "阶梯分时电价",
};
const periodNames: Record<string, string> = {
  sharp: "尖峰", peak: "高峰", flat: "平段", valley: "低谷", deep: "深谷",
};

export function periodLabel(tier: unknown) {
  return typeof tier === "string" && Object.hasOwn(periodNames, tier) ? periodNames[tier] : "—";
}

export function priceText(price: unknown) {
  return typeof price === "number" && Number.isFinite(price) && price >= 0
    ? price.toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 8 }) : "—";
}

/** The server selects the actual tariff and time band, including holidays and seasonal switches. */
export function effectiveTariff(policy: AdminData | null) {
  const type = String(policy?.electricityRateType ?? "");
  const source = String(policy?.tariffSource ?? "");
  const valid = Object.hasOwn(tariffSources, source) && Object.hasOwn(rateNames, type);
  const tier = valid && periodLabel(policy?.touPeriod) !== "—" ? String(policy?.touPeriod) : "unknown";
  const price = policy?.currentTouPrice;
  const current = tier !== "unknown" && typeof price === "number" && Number.isFinite(price) && price >= 0 ? price : null;
  const bands = policy?.touPrices as AdminData | undefined;
  const configured = valid && (type === "tou" || type === "tier_tou")
    ? Object.entries(periodNames).flatMap(([key, label]) => {
        const value = priceText(bands?.[key]);
        return value === "—" ? [] : [label + " " + value];
      }) : [];
  return {
    source: valid ? tariffSources[source]! : "待核对",
    type: valid ? rateNames[type]! : "未取得费率",
    period: type === "flat" ? "固定价" : periodLabel(tier),
    tier, current, configured,
    message: current == null ? String(policy?.electricityRateMessage || "未取得生效电价，暂不估算电费") : "",
  };
}

const receipts: Record<string, string> = {
  timeout: "回读超时", planned_offline: "现场调优单，未实发",
  confirmed: "回执已确认", transitioning: "等待回读", accepted: "已受理", simulated: "预演",
  timeout_unchanged: "超时未达目标", unverifiable: "无法核实", rejected: "已拦截",
  rejected_fault: "工况拦截", rejected_cooldown: "冷却期拦截", failed: "执行失败", blocked: "已拦截",
};
export function receiptOf(row: AdminData) {
  const state = row.dryRun === true ? "simulated" : String(row.receiptState ?? row.decision ?? row.status ?? "").toLowerCase();
  const flag = state === "confirmed" ? "confirmed" : /^(rejected|blocked|failed|timeout|unverifiable|error)/.test(state)
    ? "issue" : state === "simulated" ? "simulation" : "pending";
  return { flag, label: Object.hasOwn(receipts, state) ? receipts[state]! : "回执待核" };
}

export type CustomerRole = CockpitTeamMemberRow["energyRole"];

// sync-role-control computes the highest assigned site role before considering roleKey.
export function assignedRole(row: CockpitTeamMemberRow): CustomerRole | null {
  const roles = Object.values(row.siteRoles).map(r => String(r).toLowerCase());
  if (!roles.length) return null;
  if (roles.some(r => r === "manager" || r.includes("管理"))) return "manager";
  if (roles.some(r => r === "operator" || r.includes("值班"))) return "operator";
  return "viewer";
}

export function sameMember(a: CockpitTeamMemberRow, b?: CockpitTeamMemberRow) {
  return b && a.userId === b.userId && a.energyRole === b.energyRole &&
    a.allowEnergyControl === b.allowEnergyControl && a.email === b.email &&
    Object.keys(a.siteRoles).length === Object.keys(b.siteRoles).length &&
    Object.entries(a.siteRoles).every(([k, v]) => b.siteRoles[k] === v);
}
