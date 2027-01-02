// @vitest-environment jsdom
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CockpitBigScreenHud } from "./CockpitBigScreenHud";
import { COCKPIT_MENUS } from "./cockpit-role";
import { EnergyIcon, energyIconNames, type EnergyIconProps } from "./EnergyIcon";

function render(props: EnergyIconProps) {
  const host = document.createElement("div");
  host.innerHTML = renderToStaticMarkup(createElement(EnergyIcon, props));
  return host.querySelector("svg")!;
}

describe("智控与暖通图标", () => {
  it("图标共用描边、视窗和语义色，每种设备和动作都有独立矢量路径", () => {
    expect(energyIconNames).toEqual(expect.arrayContaining([
      "running", "inspect", "analyze", "think", "tune", "ai", "chat", "power", "alarm", "energy",
      "pump", "heatPump", "fan", "meter", "temperature", "valve", "saving", "home", "users", "user",
      "settings", "log", "monitor", "close", "expand", "back",
    ]));
    const artwork = new Set<string>();
    for (const name of energyIconNames) {
      const svg = render({ name });
      expect(svg.getAttribute("data-energy-icon")).toBe(name);
      expect(svg.getAttribute("stroke")).toBe("currentColor");
      expect(svg.getAttribute("viewBox")).toBe("0 0 24 24");
      expect(svg.getAttribute("aria-hidden")).toBe("true");
      expect(svg.getAttribute("width")).toBe("18");
      expect(svg.querySelector("path[d]")).toBeTruthy();
      expect(svg.querySelector("text,image,use,foreignObject,script,[id]")).toBeNull();
      expect(svg.innerHTML).not.toMatch(/#[0-9a-f]{3,8}|url\(|NaN|undefined/i);
      artwork.add(svg.innerHTML);
    }
    expect(artwork.size).toBe(energyIconNames.length);
  });

  it("独立图标可命名，尺寸和样式可按宿主设定", () => {
    const svg = render({ name: "pump", title: "循环泵", size: 24, className: "active", color: "cyan" });
    expect(svg.getAttribute("height")).toBe("24");
    expect(svg.getAttribute("width")).toBe("24");
    expect(svg.getAttribute("color")).toBe("cyan");
    expect(svg.getAttribute("class")).toBe("active");
    expect(svg.querySelector("title")?.textContent).toBe("循环泵");
    expect(svg.getAttribute("role")).toBe("img");
    expect(svg.hasAttribute("aria-hidden")).toBe(false);
    expect(render({ name: "chat", "aria-label": "对话" }).getAttribute("role")).toBe("img");
  });

  it("单顶栏保留九个中文菜单，AI 对话入口使用可继承前景色的图标", () => {
    const host = document.createElement("div");
    host.innerHTML = renderToStaticMarkup(createElement(CockpitBigScreenHud, { authority: "TENANT_ADMIN" }));
    for (const m of COCKPIT_MENUS) {
      const btn = host.querySelector(`[data-testid="cockpit-menu-${m.key}"]`)!;
      expect(btn.textContent).toContain(m.label);
      expect(btn.textContent?.trim()).toBe(m.label);
      expect(btn.querySelectorAll("svg[data-energy-icon]")).toHaveLength(1);
    }
    const chat = host.querySelector('[data-testid="cockpit-ai-harness-drawer-toggle"]')!;
    expect(chat.textContent).toBe("AI对话");
    expect(chat.querySelector('[data-energy-icon="chat"]')).toBeTruthy();
    expect(host.querySelector('[data-testid="cockpit-top-back-btn"] [data-energy-icon="back"]')).toBeTruthy();
  });
});

