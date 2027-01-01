import { describe, expect, it } from "vitest";
import { isTianjiaoScene } from "./SciFiSceneTransition";

describe("天骄科技园过场策略", () => {
  it("识别平台中的两个稳定拓扑并关闭过场", () => {
    expect(isTianjiaoScene("7ab70310-ef37-11f1-ab10-4ba0b32640cd")).toBe(true);
    expect(isTianjiaoScene("e0fa36b0-04db-11f2-995e-4f5ac42be4fb")).toBe(true);
    expect(isTianjiaoScene(undefined, "天骄科技园 · 风冷热泵冷热机柜组")).toBe(true);
  });

  it("不误伤其他项目场景", () => {
    expect(isTianjiaoScene("inst-sx5h-campus", "医院 · 全院区总览")).toBe(false);
    expect(isTianjiaoScene("scene-demo", "平台演示中心")).toBe(false);
  });
});
