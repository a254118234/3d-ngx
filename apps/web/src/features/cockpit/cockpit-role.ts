import type { EnergyBusinessRole } from "@/auth/adopt-session-from-url";

export type CockpitMenuKey =
  | "home"
  | "monitor"
  | "ai"
  | "energy"
  | "alarm"
  | "emc"
  | "config"
  | "log"
  | "user";

export type CockpitAccessLevel = "full" | "readonly" | "hidden";

export interface CockpitMenuSpec {
  key: CockpitMenuKey;
  label: string;
  enLabel: string;
  side: "left" | "right";
}

export interface CockpitL2TabSpec {
  key: string;
  label: string;
}

export const COCKPIT_MENUS: readonly CockpitMenuSpec[] = [
  { key: "home", label: "首页", enLabel: "Home", side: "left" },
  { key: "monitor", label: "运行监控", enLabel: "Monitor", side: "left" },
  { key: "ai", label: "AI智控", enLabel: "AI Control", side: "left" },
  { key: "energy", label: "能耗能效", enLabel: "Energy", side: "left" },
  { key: "alarm", label: "报警管理", enLabel: "Alarm", side: "left" },
  { key: "emc", label: "EMC节能", enLabel: "EMC", side: "right" },
  { key: "config", label: "参数配置", enLabel: "Config", side: "right" },
  { key: "log", label: "日志", enLabel: "Log", side: "right" },
  { key: "user", label: "账号管理", enLabel: "Users", side: "right" },
] as const;

export const COCKPIT_L2_TABS: Record<CockpitMenuKey, readonly CockpitL2TabSpec[]> = {
  home: [
    { key: "scene", label: "全域三维实景" },
    { key: "kpi", label: "运行与能效速览" },
  ],
  monitor: [
    { key: "hvac", label: "冷热源与暖通" },
    { key: "steam_air", label: "空压与蒸汽热力" },
    { key: "power", label: "变配电与表计" },
    { key: "production", label: "产线与工艺动力" },
    { key: "env", label: "环境与传感" },
    { key: "all", label: "全部设备" },
  ],
  ai: [
    { key: "prescriptions", label: "AI巡检与处方工单" },
    { key: "harness", label: "DeepSeek 智控对话" },
    { key: "authority", label: "四态控制权与急停" },
    { key: "sandbox", label: "24h分时电价沙箱" },
    { key: "shadow", label: "Shadow影子账本" },
  ],
  energy: [
    { key: "overview", label: "能耗总览" },
    { key: "subitem", label: "分项与区域能耗" },
    { key: "tou", label: "峰谷与需量分析" },
    { key: "efficiency", label: "能效与15min体检" },
    { key: "boards", label: "主站专业看板" },
  ],
  alarm: [
    { key: "active", label: "实时未闭环告警" },
    { key: "history", label: "历史与已恢复告警" },
    { key: "rules", label: "告警越限规则" },
  ],
  emc: [
    { key: "ledger", label: "基线与Shadow核验" },
    { key: "saving", label: "IPMVP节能量测算" },
    { key: "demand", label: "需量优化(容改需)" },
    { key: "billing", label: "用能账单与结算" },
  ],
  config: [
    { key: "whitelist", label: "控制白名单(7项)" },
    { key: "policy", label: "项目空间策略与电价" },
    { key: "push", label: "报表自动推送" },
    { key: "main", label: "主站物模型与档案" },
  ],
  log: [
    { key: "control", label: "受控指令与护栏轨迹" },
    { key: "events", label: "工况与链路事件" },
    { key: "audit", label: "平台操作审计日志" },
    { key: "alarm", label: "告警处置日志" },
    { key: "push", label: "报表推送日志" },
  ],
  user: [
    { key: "members", label: "成员与远控授权" },
    { key: "matrix", label: "四角色权限矩阵" },
    { key: "sites", label: "可见项目空间范围" },
  ],
};

export function isValidCockpitMenuKey(val: string | undefined | null): val is CockpitMenuKey {
  if (!val) return false;
  return COCKPIT_MENUS.some((m) => m.key === val);
}

/**
 * 四角色 × 九大菜单访问矩阵（严格对齐前后端 RBAC 定案）：
 * - tenant（租户管理员）：9 项全开 + 唯一可驳回/核验 AI 处方 + 可改白名单/场站策略
 * - manager（企业能源主管）：参数配置只读，其余可见可用（远程控制受 allowEnergyControl 约束）
 * - operator（场站值班员）：隐藏用户管理，EMC节能与参数配置只读（远程控制受 allowEnergyControl 约束）
 * - viewer（只读观察员）：隐藏参数配置与用户管理；运行监控/AI智控/报警管理/EMC节能/日志均为只读
 */
export function getCockpitMenuAccess(
  role: EnergyBusinessRole,
  menuKey: CockpitMenuKey,
  allowEnergyControl = true,
): CockpitAccessLevel {
  if (role === "tenant") return "full";

  if (role === "manager") {
    if (menuKey === "config") return "readonly";
    if ((menuKey === "monitor" || menuKey === "ai") && !allowEnergyControl) return "readonly";
    return "full";
  }

  if (role === "operator") {
    if (menuKey === "user") return "hidden";
    if (menuKey === "config" || menuKey === "emc") return "readonly";
    if ((menuKey === "monitor" || menuKey === "ai") && !allowEnergyControl) return "readonly";
    return "full";
  }

  // viewer
  if (menuKey === "config" || menuKey === "user") return "hidden";
  if (menuKey === "home" || menuKey === "energy") return "full";
  return "readonly";
}

/** Decision #2：AI 处方「驳回 / M&V 核验」严格仅允许租户/系统管理员。 */
export function canDismissOrVerifyPrescription(role: EnergyBusinessRole): boolean {
  return role === "tenant";
}

export function canControlEquipment(role: EnergyBusinessRole, allowEnergyControl: boolean): boolean {
  if (role === "tenant") return true;
  if (role === "viewer") return false;
  return Boolean(allowEnergyControl);
}

export function canManageAlarmRules(role: EnergyBusinessRole): boolean {
  return role === "tenant" || role === "manager";
}

export function canEditSiteParameters(role: EnergyBusinessRole): boolean {
  return role === "tenant";
}

export function canManageTeamMembers(role: EnergyBusinessRole): boolean {
  return role === "tenant" || role === "manager";
}

export function formatCockpitRoleLabel(role: EnergyBusinessRole): string {
  switch (role) {
    case "tenant":
      return "企业管理员";
    case "manager":
      return "项目能源主管";
    case "operator":
      return "项目空间值班员";
    default:
      return "只读观察员";
  }
}
