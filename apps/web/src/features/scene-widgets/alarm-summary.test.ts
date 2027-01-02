import { describe, expect, it } from "vitest";
import { summarizeAlarmText } from "./alarm-summary";

describe("summarizeAlarmText", () => {
  it("去掉技术括号说明", () => {
    expect(summarizeAlarmText("设备超过设定时间未上报数据（平台 inactivity 检测）")).toBe("设备超过设定时间未上报数据");
  });

  it("把测点清单和最新帧铺垫换成业务话", () => {
    expect(
      summarizeAlarmText("设备仍在刷新（最新帧 2027-01-02 18:11:55），但测点 [current_a, power_total] 已滞后 39 分钟 未更新，请检查对应 PLC/Modbus 寄存器读取状态。"),
    ).toBe("部分测点 已滞后 39 分钟 未更新");
  });

  it("普通中文告警原样保留", () => {
    expect(summarizeAlarmText("冷冻水出水温度过高")).toBe("冷冻水出水温度过高");
  });
});
