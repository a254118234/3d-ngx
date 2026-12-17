import { describe, expect, it } from "vitest";
import { diagnosisLines } from "./patrol-diagnosis";
import { matchPatrolItems, type PatrolItem } from "./patrol-matching";

function row(name: string, kind: PatrolItem["kind"], reason: string): PatrolItem {
  return { id: name, name, kind, reason };
}

describe("智控诊断逐行输出", () => {
  it("使用回放匹配结果，未解除告警优先，同一设备按一台计", () => {
    const devices = [{ id: "d1", label: "1号机" }, { id: "d2", label: "2号机" }];
    const items = matchPatrolItems(devices, [
      { id: "a", originatorId: "d2", type: "流量开关故障", cleared: false },
      { id: "b", originatorId: "d2", type: "水温异常", cleared: false },
    ], [], true);
    const lines = diagnosisLines(items, false);
    expect(lines[0]).toContain("巡检记录回放 · 核对 2 台");
    expect(lines[1]).toContain("1 台有未解除告警，1 台无待办");
    expect(lines[2]).toContain("2号机 · 告警 · 2 条未解除 · 流量开关故障");
    expect(lines.at(-1)).toContain("1号机 · 无待办");
    expect(lines.join("")).not.toMatch(/运行正常|已执行|已调节/);
  });

  it("实时阶段仅展示已有记录供对照，空数据不推断结果", () => {
    const items = [row("1号机", "unknown", "待核实")];
    const lines = diagnosisLines(items, true);
    expect(lines[0]).toContain("实时巡检");
    expect(lines[0]).toContain("本轮结果待返回");
    expect(lines[1]).toContain("仅供对照");
    expect(diagnosisLines([], true)).toEqual([lines[0]]);
    expect(diagnosisLines([], false).join("")).toContain("暂无可核对的设备记录");
  });

  it("明确区分离线与缺报，不把离线演练或数据缺失当成通信中断", () => {
    const records = [row("9号机", "unknown", "本轮缺报"), row("1号机", "advice", "离线演练待确认")];
    const lines = diagnosisLines([ ...records, row("网关A", "advice", "边缘采集网关离线超过 15 分钟") ], false);
    const signal = lines.findIndex(line => line.includes("网关A"));
    expect(lines[signal]).toContain("离线超过 15 分钟");
    expect(lines[signal + 1]).toContain("网关通信");
    expect(lines.find(line => line.includes("9号机"))).toContain("本轮缺报");
    expect(diagnosisLines(records, false).join("")).not.toContain("网关通信");
  });

  it("归并相同建议，保留设备、观察值、建议值，不合并不同目标", () => {
    const reason = "冷却塔逼近度达 6.3°C 偏高，建议调优冷却水设定至 30.0°C";
    const lines = diagnosisLines([
      row("塔1", "advice", reason),
      row("塔2", "advice", reason + "。"),
      row("塔3", "advice", reason.replace("30.0", "31.0")),
      row("塔4\n东区", "unknown", "记录不全\r\n请核对"),
    ], false);
    expect(lines.some(line => line.includes("塔1、塔2") && line.includes(reason))).toBe(true);
    expect(lines.find(line => line.includes("塔3"))).toContain("31.0°C");
    expect(lines.every(line => !/[\r\n]/.test(line))).toBe(true);
  });

  it("只简写编号不同且名称后缀一致的设备", () => {
    const names = ["1号开利风冷热泵", "2 号开利风冷热泵", "3号开利风冷热泵", "4号循环泵", "5号热泵"];
    const lines = diagnosisLines(names.map(name => row(name, "advice", "复核温差")), false);
    expect(lines[2]).toBe("1、2、3 号开利风冷热泵 · 待确认建议 · 复核温差。");
    expect(lines[3]).toContain("4号循环泵、5号热泵");
  });

  it("生成完整记录，由显示层控制行数", () => {
    const rows = Array.from({ length: 510 }, (_, n) => row(n + "号机", "advice", "建议核查支路 " + n));
    const lines = diagnosisLines([...rows, row("总表", "alert", "表底回退")], false);
    expect(lines.length).toBeGreaterThan(500);
    expect(lines[2]).toContain("总表");
    expect(lines.at(-2)).toContain("建议核查支路 509");
  });
});
