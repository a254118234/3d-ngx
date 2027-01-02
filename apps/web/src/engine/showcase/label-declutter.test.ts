import { describe, expect, it } from "vitest";
import { declutterLabels } from "./label-declutter";

describe("declutterLabels", () => {
  it("重叠时保留故障标签，隐藏普通标签", () => {
    const kept = declutterLabels([
      { x: 100, y: 100, shortLbl: "模块机 1#" },
      { x: 110, y: 104, shortLbl: "模块机 2#", isFault: true },
      { x: 400, y: 100, shortLbl: "冷却塔 1#" },
    ]);
    expect(kept.map((item) => item.shortLbl)).toEqual(["模块机 2#", "冷却塔 1#"]);
  });

  it("不重叠时全部保留", () => {
    const kept = declutterLabels([
      { x: 100, y: 100, shortLbl: "A" },
      { x: 100, y: 140, shortLbl: "B" },
    ]);
    expect(kept).toHaveLength(2);
  });
});
