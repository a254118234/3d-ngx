import { describe, expect, it } from "vitest";
import {
  compareTianjiaoUsage,
  formatTianjiaoUsage,
  prioritizeTianjiaoPatrolItems,
  resolveTianjiaoControlLabel,
  resolveTianjiaoPatrolModeState,
  resolveTianjiaoSettlement,
} from "./tianjiao-card-model";

describe("天骄外围卡片视图模型", () => {
  it("按原版口径格式化同期用能比较", () => {
    expect(formatTianjiaoUsage(12000)).toBe("1.20万度");
    expect(compareTianjiaoUsage(90, 100)).toMatchObject({ text: "少用 10度", tone: "good", delta: -10 });
    expect(compareTianjiaoUsage(120, 100)).toMatchObject({ text: "多用 20度", tone: "bad", delta: 20 });
    expect(compareTianjiaoUsage(0, 0)).toMatchObject({ text: "持平", delta: 0 });
    expect(compareTianjiaoUsage(20, null)).toMatchObject({ text: "待对比", delta: null });
  });

  it("只把同一项目空间、当月已签认的结算显示成节费", () => {
    const now = new Date(2026, 11, 15);
    const input = { source: "FIELD", scopeId: "site-1", settlement: { period: "2026-12", scopeId: "site-1", status: "SIGNED", receiptId: "R1", savedYuan: -15 } };
    expect(resolveTianjiaoSettlement(input, "site-1", now)).toMatchObject({ signed: true, label: "累计节电", costLabel: "本月多支出 15 元" });
    expect(resolveTianjiaoSettlement(input, "site-2", now)).toMatchObject({ signed: false, label: "参考节电", costLabel: "本月节费待核验" });
  });

  it("沿用原版智控模式文案", () => {
    expect(resolveTianjiaoControlLabel("AUTO")).toBe("自动智控");
    expect(resolveTianjiaoControlLabel("MONITOR_ONLY")).toBe("只监测");
    expect(resolveTianjiaoControlLabel("AUTO", true)).toBe("只读查看");
  });

  it("按后台巡检配置解析自动巡检激活态、定时计划与急停闭锁", () => {
    expect(
      resolveTianjiaoPatrolModeState(
        { ok: true, autoEnabled: true, scheduleType: "DAILY_TIMES", dailyTimes: ["08:00", "20:00"], canManualPatrol: true },
        { configuredMode: "AUTO", eStopActive: false },
      ),
    ).toEqual({
      known: true,
      autoEnabled: true,
      isTimedTask: true,
      scheduleLabel: "定时 08:00 / 20:00",
      canManualPatrol: true,
    });

    expect(
      resolveTianjiaoPatrolModeState(
        { ok: true, autoEnabled: false, canManualPatrol: true },
        { configuredMode: "MONITOR_ONLY", eStopActive: true },
      ),
    ).toEqual({
      known: true,
      autoEnabled: false,
      isTimedTask: false,
      scheduleLabel: "",
      canManualPatrol: false,
    });
  });

  it("巡检机组列表优先置顶未解除告警与优化建议并保持机组编号自然序", () => {
    const ordered = prioritizeTianjiaoPatrolItems([
      { id: "2", name: "2# 开利热泵", kind: "clear" },
      { id: "10", name: "10# 开利热泵", kind: "advice" },
      { id: "3", name: "3# 开利热泵", kind: "alert" },
      { id: "2b", name: "2# 辅助热泵", kind: "advice" },
    ]);
    expect(ordered.map((item) => item.id)).toEqual(["3", "2b", "10", "2"]);
  });
});
