// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { act, createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { rowAction } from "../components/TbListRow";

describe("全平台列表布局与交互", () => {
  it("主应用和引擎文档加载同一张淡蓝表头样式表", () => {
    const read = (name: string) => readFileSync(name, "utf8");
    for (const page of ["index.html", "public/twin-visual-v3.html"]) {
      expect(read(page)).toContain("/vendor/ngx-tb-lists.css");
    }
    const shared = read("public/vendor/ngx-tb-lists.css");
    expect(shared).toContain("--tb-table-head-bg: #eef4fb");
    expect(shared).toContain("background-color: var(--tb-table-head-bg)");
    for (const component of [
      "cockpit/CockpitBigScreenHud", "cockpit/ShiftBar", "cockpit/CockpitAiHarnessWorkbench",
      "cockpit/AdminPanels", "cockpit/EnergyEvidence", "scene-runtime/UnitManualDrawer",
    ]) {
      expect(read("src/features/" + component + ".module.css"))
        .not.toMatch(/\b(?:thead|th)\s*\{[^}]*\bbackground(?:-color)?\s*:/);
    }
  });

  it("控制台独占焦点，后台编辑栏退出布局，返回编辑模式后恢复交互", () => {
    const source = readFileSync("public/twin-visual-v3.html", "utf8");
    const start = source.indexOf("function setTenantConsoleVisible(");
    const end = source.indexOf("async function openTenantConsole(", start);
    const cssStart = source.indexOf("#mainTopHeader[inert]");
    const cssEnd = source.indexOf("/* Tenant Management Console Layout", cssStart);
    const shellMarkup = source.slice(source.indexOf('<div id="tenantConsole"'), source.indexOf('<!-- Scene Legend & Pipe Medium'));
    const template = document.createElement("template");
    template.innerHTML = shellMarkup;
    const overlay = template.content.querySelector("#sciFiPortalOverlay");
    expect(overlay).not.toBeNull();
    expect(overlay?.closest("#mainWorkspace")).toBeNull();
    expect(start).toBeGreaterThan(0);
    expect(end).toBeGreaterThan(start);
    expect(cssStart).toBeGreaterThan(0);
    expect(cssEnd).toBeGreaterThan(cssStart);
    const shell = document.createElement("div");
    shell.innerHTML = '<style>header { display:flex } ' + source.slice(cssStart, cssEnd) + '</style>' +
      '<div id="tenantConsole"></div><div id="projectConfigModal"></div>' +
      '<header id="mainTopHeader"><button>编辑</button></header><div id="mainWorkspace"></div>' +
      '<aside id="twinEmcCockpitDrawer"></aside><div id="twinEmcDiagFloatingBanner"></div>';
    document.body.appendChild(shell);
    try {
      const show = runInNewContext(source.slice(start, end) + "; setTenantConsoleVisible", {document});
      const header = shell.querySelector("header")!;
      const workspace = shell.querySelector("#mainWorkspace")!;
      show(true);
      expect(shell.querySelectorAll("[inert]")).toHaveLength(4);
      expect(getComputedStyle(header).display).toBe("none");
      expect(getComputedStyle(workspace).visibility).toBe("hidden");
      expect(shell.querySelector("#projectConfigModal")!.closest("[inert]")).toBeNull();
      show(false);
      expect(shell.querySelectorAll("[inert]")).toHaveLength(0);
      expect(getComputedStyle(header).display).toBe("flex");
      expect(getComputedStyle(workspace).visibility).toBe("visible");
    } finally {
      shell.remove();
    }
  });

  it("行点击和回车各触发一次，内联按钮、复选框和选择器事件不触发行操作或外层事件", async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    const open = vi.fn(), outer = vi.fn(), nested = vi.fn();
    try {
      await act(async () => root.render(
        h("table", {onClick: outer, onKeyDown: outer},
          h("tbody", null, h("tr", rowAction(open),
            h("td", null, h("strong", null, "设备")),
            h("td", null,
              h("button", {onClick: nested}, h("span", null, "操作")),
              h("input", {type: "checkbox"}),
              h("select", null, h("option", null, "筛选"))),
            h("td", {"data-row-control": ""}, h("em", null, "选择器"))))),
      ));
      const row = container.querySelector("tr")!;
      expect(row.tabIndex).toBe(0);
      const press = (target: Element, key = "Enter", repeat = false) =>
        target.dispatchEvent(new KeyboardEvent("keydown", {key, repeat, bubbles: true, cancelable: true}));
      row.querySelector("strong")!.click();
      expect(open).toHaveBeenCalledTimes(1);
      expect(press(row)).toBe(false);
      expect(open).toHaveBeenCalledTimes(2);
      press(row, "Enter", true);
      for (const child of row.querySelectorAll<HTMLElement>("span,input,select,em")) {
        child.click();
        press(child);
      }
      expect(open).toHaveBeenCalledTimes(2);
      expect(outer).not.toHaveBeenCalled();
      expect(nested).toHaveBeenCalledTimes(1);
      expect(row.querySelector("input")!.checked).toBe(true);
    } finally {
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  });
});
