import { Drawer } from "antd";
import { useState, type HTMLAttributes, type ReactNode } from "react";

/** Keep the table's row/cell semantics. Nested controls, including portalled selects, own their events. */
const controlSelector = [
  "a", "button", "input", "label", "textarea", "select", "summary", "[contenteditable=true]",
  "[role=button]", "[role=checkbox]", "[role=combobox]", "[role=switch]", "[data-row-control]",
].join(",");

export function rowAction<T extends HTMLElement = HTMLTableRowElement>(open: (row: T) => void, revealDetail = false): HTMLAttributes<T> & { "data-row-action": string } {
  const activate = (row: T) => {
    open(row);
    if (revealDetail) {
      // On narrow screens the detail panel is stacked below the list.
      const detail = row.closest("section")?.nextElementSibling;
      if (detail?.matches("section")) {
        requestAnimationFrame(() => {
          if (!detail.isConnected) return;
          const { top, bottom } = detail.getBoundingClientRect();
          if (top < 0 || top > window.innerHeight - 80 || bottom < 80) {
            detail.scrollIntoView({ block: "start", inline: "nearest" });
          }
        });
      }
    }
  };
  return {
    "data-row-action": "",
    tabIndex: 0,
    onClick(event) {
      event.stopPropagation();
      const target = event.target;
      const selection = window.getSelection();
      if (event.defaultPrevented || !(target instanceof Element) || !event.currentTarget.contains(target) ||
          target.closest(controlSelector) || (selection && !selection.isCollapsed && selection.containsNode(event.currentTarget, true))) return;
      activate(event.currentTarget);
    },
    onKeyDown(event) {
      if (event.key !== "Enter") return;
      event.stopPropagation();
      if (event.target !== event.currentTarget || event.defaultPrevented || event.repeat || event.nativeEvent.isComposing) return;
      event.preventDefault();
      activate(event.currentTarget);
    },
  };
}

/** For records without an existing drill-down view, expose only the fields already authorized for this list. */
export function TbDetailRow({ title, children, className, onOpen }: {
  title: string;
  children: ReactNode;
  className?: string;
  onOpen?: () => void;
}) {
  const [fields, setFields] = useState<[string, string][]>();
  // Reuse displayed labels, units and values, never the underlying API object.
  const inspect = (row: HTMLTableRowElement) => {
    const headers = row.closest("table")?.tHead?.rows[0]?.cells;
    const entries: [string, string][] = [];
    for (const cell of Array.from(row.cells)) {
      const label = headers?.[cell.cellIndex]?.textContent?.trim();
      if (!label || label === "操作") continue;
      const selected = cell.querySelector("select")?.selectedOptions[0]?.textContent;
      entries.push([label, selected || (cell.innerText ?? cell.textContent)?.trim() || "—"]);
    }
    setFields(entries);
  };
  return (
    <>
      <tr className={className} aria-haspopup={onOpen ? undefined : "dialog"} {...rowAction(onOpen ?? inspect)}>{children}</tr>
      {fields && (
        <Drawer open title={title} onClose={() => setFields(undefined)} size="min(480px, 100vw)">
          <dl className="tb-record-fields">
            {fields.map(([label, value]) => (
              <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
            ))}
          </dl>
        </Drawer>
      )}
    </>
  );
}
