import type { PatrolItem } from "./patrol-matching";

const labels = { alert: "有未解除告警", advice: "有建议", unknown: "待核实", clear: "无待办" };
const detailLabels = { alert: "告警", advice: "待确认建议", unknown: "待核实", clear: "无待办" };
const followUp = {
  alert: "请核对告警时间与现场状态，处理后复测。",
  offline: "先查最后上报时间和网关通信，恢复后核对缺失时段。",
  unknown: "请核对采集周期和记录完整性，再判断设备工况。",
  advice: "请结合现场实测值和运行要求复核建议。",
  clear: "",
};
type Group = keyof typeof followUp;

function singleLine(value: string) {
  return value.replace(/\s+/g, " ").trim().replace(/。+$/, "");
}

function deviceNames(names: string[]) {
  const parts = names.map(name => /^(\d+)\s*号\s*(.+)$/.exec(name));
  const suffix = parts[0]?.[2];
  if (names.length > 1 && suffix && parts.every(part => part?.[2] === suffix)) {
    return parts.map(part => part?.[1]).join("、") + " 号" + suffix;
  }
  return names.join("、");
}

// Missing data alone doesn't establish a loss of connectivity.
function groupFor(kind: PatrolItem["kind"], reason: string): Group {
  if (kind === "clear") return kind;
  if (/离线(?!回放|演练|计划|分析|模式)|掉线|失联|断流|通[信讯]中断|\b(?:offline|disconnected)\b|(?:device|gateway)_offline\b/i.test(reason)) {
    return "offline";
  }
  return kind;
}

// matchPatrolItems provides one row per device. A live stage has no per-device
// results until the next snapshot, so the existing rows are reference data only.
export function diagnosisLines(items: PatrolItem[], live: boolean): string[] {
  const lines = live ? ["实时巡检 · 正在诊断，本轮结果待返回。"] : [];
  if (!items.length) {
    return live ? lines : ["巡检记录回放 · 暂无可核对的设备记录。", "请核对项目空间选择和记录加载情况。"];
  }
  lines.push(live ? `已加载 ${items.length} 台设备的记录，仅供对照。` : `巡检记录回放 · 核对 ${items.length} 台设备。`);

  const counts = { alert: 0, advice: 0, unknown: 0, clear: 0 };
  const groups = new Map<Group, Map<string, string[]>>();
  for (const item of items) {
    counts[item.kind]++;
    const reason = singleLine(item.reason);
    const group = groupFor(item.kind, reason);
    const entries = groups.get(group) ?? new Map<string, string[]>();
    const generic = (item.kind === "clear" && reason === "本批未匹配到待办") ||
      (item.kind === "advice" && reason === "有巡检建议待确认") ||
      (item.kind === "unknown" && reason === "记录不完整，请核对");
    const key = detailLabels[item.kind] + (reason && !generic ? " · " + reason : "");
    const names = entries.get(key) ?? [];
    names.push(singleLine(item.name) || "未命名设备");
    entries.set(key, names);
    groups.set(group, entries);
  }
  lines.push((Object.keys(counts) as PatrolItem["kind"][]).filter(k => counts[k])
    .map(k => counts[k] + " 台" + labels[k]).join("，") + "。");

  for (const group of Object.keys(followUp) as Group[]) {
    const entries = groups.get(group);
    if (!entries) continue;
    for (const [detail, names] of entries) {
      for (let i = 0; i < names.length; i += 3) {
        lines.push(deviceNames(names.slice(i, i + 3)) + " · " + detail + "。");
      }
    }
    if (followUp[group]) lines.push(followUp[group]);
  }
  return lines;
}
