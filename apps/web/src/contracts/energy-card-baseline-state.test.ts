import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const engine = readFileSync(resolve(import.meta.dirname, "../..", "public/twin-visual-v3.html"), "utf8");

describe("能效节能卡基线状态", () => {
  it("当前电量存在而昨日同期缺失时显示待基线，不能用横线伪装成数值", () => {
    expect(engine).toContain('const savingPendingLabel = hasCurrentEnergy ? "待基线" : "待数据";');
    expect(engine).toContain('const savingHint = savingPct !== null');
    expect(engine).toContain('"等待昨日同期基线"');
    expect(engine).toContain('"本月节费待基线"');
    expect(engine).toContain('saving_baseline_date');
    expect(engine).toContain('使用最近可用实测基线');
  });
});
