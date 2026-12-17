import { describe, expect, it } from "vitest";
import { ngxThemePalettes } from "@idt/config";
import { DEFAULT_ENGINE_CONFIG } from "../core/EngineConfig";
import { viewportClearColor } from "./viewport-clear-color";

describe("viewport clearColor follows the UI theme", () => {
  it("uses the light viewport token, not the hardcoded engine paper color", () => {
    expect(viewportClearColor("light")).toBe(ngxThemePalettes.light.colorViewport);
    expect(viewportClearColor("light")).toBe("#dce3ed");
    /*
     * 这个字面量记录的是 `DEFAULT_ENGINE_CONFIG` 当前的**硬编码纸色**，
     * 用来保证「light 主题确实用了主题 token 而不是它」。它随硬编码值调整
     * （2026-11-28 由 #eef2f6 微调为 #eef2f7），但**下面那行不等式才是真正的契约**。
     */
    expect(DEFAULT_ENGINE_CONFIG.clearColor).toBe("#eef2f7");
    expect(viewportClearColor("light")).not.toBe(DEFAULT_ENGINE_CONFIG.clearColor);
  });

  it("uses the dark viewport token when the theme is dark", () => {
    expect(viewportClearColor("dark")).toBe(ngxThemePalettes.dark.colorViewport);
    expect(viewportClearColor("dark")).toBe("#0e1218");
    expect(viewportClearColor("dark")).not.toBe("#eef2f7");
    expect(viewportClearColor("dark")).not.toBe(DEFAULT_ENGINE_CONFIG.clearColor);
  });

  it("prefers the live --ngx-color-viewport value when present", () => {
    expect(viewportClearColor("light", { cssVariable: "  #0e1218  " })).toBe("#0e1218");
    expect(viewportClearColor("dark", { cssVariable: "" })).toBe("#0e1218");
  });
});
