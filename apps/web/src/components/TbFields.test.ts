// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NgxInspectorTabs, NgxSelect } from "./ngx-inspector-ui";
import { TbInput } from "./TbFields";

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

function press(target: HTMLElement, key: string) {
  act(() => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  });
}

it("keeps the popup inside a narrow viewport, skips disabled options and restores focus", () => {
  vi.stubGlobal("innerWidth", 180);
  const onChange = vi.fn();
  act(() => root.render(createElement(NgxSelect, {
    value: "first", onChange, ariaLabel: "数据源", searchable: false,
    options: [
      { value: "first", label: "设备" },
      { value: "disabled", label: "项目空间", disabled: true },
      { value: "last", label: "网关" },
    ],
  })));
  const trigger = host.querySelector<HTMLButtonElement>('[role="combobox"]')!;
  act(() => trigger.click());
  const menu = document.querySelector<HTMLElement>(".ngx-ui-select-menu")!;
  expect(menu.style.width).toBe("164px");
  expect(menu.style.left).toBe("8px");
  press(trigger, "ArrowDown");
  press(trigger, "Enter");
  expect(onChange).toHaveBeenCalledWith("last");
  expect(trigger.getAttribute("aria-expanded")).toBe("false");
  expect(document.activeElement).toBe(trigger);
});

it("uses one tab stop and wraps keyboard navigation", () => {
  const onChange = vi.fn();
  act(() => root.render(createElement(NgxInspectorTabs<string>, {
    value: "a", onChange, items: [{ key: "a", label: "设备" }, { key: "b", label: "网关" }],
  })));
  const tabs = host.querySelectorAll<HTMLButtonElement>('[role="tab"]');
  expect(Array.from(tabs, tab => tab.tabIndex)).toEqual([0, -1]);
  press(tabs[0]!, "ArrowLeft");
  expect(document.activeElement).toBe(tabs[1]);
  press(tabs[1]!, "Home");
  press(tabs[0]!, "End");
  press(tabs[1]!, "ArrowRight");
  expect(onChange.mock.calls).toEqual([["b"], ["a"], ["b"], ["a"]]);
});

it("keeps native validation, units and readonly state on numeric controls", () => {
  act(() => root.render(createElement(TbInput, {
    type: "number", "aria-label": "温度 (℃)", readOnly: true, step: 0.5, value: 22.5,
  })));
  const field = host.querySelector("input")!;
  expect(field.readOnly).toBe(true);
  expect(field.valueAsNumber).toBe(22.5);
  expect(field.step).toBe("0.5");
  expect(field.getAttribute("aria-label")).toBe("温度 (℃)");
});

it("keeps keyboard highlight through telemetry refresh and isolates canvas shortcuts", () => {
  const onChange = vi.fn();
  const canvasKey = vi.fn();
  const render = (disabled = false) => act(() => root.render(createElement("div", { onKeyDown: canvasKey },
    createElement(NgxSelect, {
      value: "a", onChange, disabled, ariaLabel: "目标设备", searchable: true,
      options: [{ value: "a", label: "机组" }, { value: "b", label: "水泵" }],
    }))));
  render();
  const trigger = host.querySelector<HTMLButtonElement>('[role="combobox"]')!;
  press(trigger, "ArrowDown");
  const list = document.getElementById(trigger.getAttribute("aria-controls")!)!;
  expect(host.contains(list)).toBe(false);
  expect(list.closest(".ngx-ui-select-menu")!.parentElement).toBe(document.body);
  const search = document.querySelector<HTMLInputElement>(".ngx-ui-select-menu input")!;
  act(() => search.focus());
  press(search, "End");
  render();
  expect(document.getElementById(search.getAttribute("aria-activedescendant")!)!.textContent).toContain("水泵");
  press(search, "Escape");
  expect(document.activeElement).toBe(trigger);
  expect(onChange).not.toHaveBeenCalled();
  press(trigger, "Tab");
  expect(canvasKey).not.toHaveBeenCalled();
  press(trigger, " ");
  render(true);
  expect(trigger.disabled).toBe(true);
  expect(document.querySelector('[role="listbox"]')).toBeNull();
});

it("does not clear existing bindings when the selected item is clicked again", () => {
  const onChange = vi.fn();
  act(() => root.render(createElement(NgxSelect, {
    value: "a", onChange, options: [{ value: "a", label: "水泵" }],
  })));
  const trigger = host.querySelector<HTMLButtonElement>('[role="combobox"]')!;
  act(() => trigger.click());
  act(() => document.querySelector<HTMLButtonElement>('[role="option"]')!.click());
  expect(onChange).not.toHaveBeenCalled();
  expect(trigger.getAttribute("aria-expanded")).toBe("false");
});
