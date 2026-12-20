import type { ComponentPropsWithRef, KeyboardEvent } from "react";

/** 保留原生表单事件、数字步长、文件选择和控件引用，复用工作台、HUD 与组态工具的状态规范。 */
export function TbInput({ className, ...input }: ComponentPropsWithRef<"input">) {
  return <input {...input} className={["tb-field", className].filter(Boolean).join(" ")} />;
}

export function TbSelect({ className, ...select }: ComponentPropsWithRef<"select">) {
  return <select {...select} className={["tb-field", className].filter(Boolean).join(" ")} />;
}

export function TbTextArea({ className, ...area }: ComponentPropsWithRef<"textarea">) {
  return <textarea {...area} className={["tb-field", className].filter(Boolean).join(" ")} />;
}

/** 页签组只留一个 Tab 停靠点，方向键、Home 与 End 切换页签。 */
export function moveTab(event: KeyboardEvent<HTMLElement>) {
  moveButtonFocus(event, true);
}

/** 横向操作栏仅移动焦点，需按回车或空格才会执行按钮动作。 */
export function moveRail(event: KeyboardEvent<HTMLElement>) {
  moveButtonFocus(event, false);
}

function moveButtonFocus(event: KeyboardEvent<HTMLElement>, activateTab: boolean) {
  const { key, currentTarget, target } = event;
  if (!(target instanceof HTMLButtonElement)) return;
  const selector = activateTab ? 'button[role="tab"]:not(:disabled)' : "button:not(:disabled)";
  const tabs = Array.from(currentTarget.querySelectorAll<HTMLButtonElement>(selector));
  const index = tabs.indexOf(target);
  if (index < 0) return;
  const next = key === "Home" ? 0 : key === "End" ? tabs.length - 1
    : key === "ArrowRight" ? (index + 1) % tabs.length
    : key === "ArrowLeft" ? (index + tabs.length - 1) % tabs.length : -1;
  if (next < 0) return;
  event.preventDefault();
  event.stopPropagation();
  tabs[next]?.focus();
  if (activateTab) tabs[next]?.click();
}
