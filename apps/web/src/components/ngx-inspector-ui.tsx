"use client";

import { TbInput, moveTab } from "@/components/TbFields";
import {
  EgCheck as Check,
  EgChevronDown as ChevronDown,
  EgSearch as Search,
} from "@/icons/energy-glyph";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

export interface NgxSelectOption {
  value: string;
  label: string;
  hint?: string;
  badge?: string;
  disabled?: boolean;
}

export interface NgxSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: readonly NgxSelectOption[];
  placeholder?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  size?: "sm" | "md";
  disabled?: boolean;
  className?: string;
  ariaLabel?: string;
  "data-testid"?: string;
}

export const NGX_LABEL_CLS =
  "ngx-insp-label mb-2.5 flex flex-col gap-1.5 text-[13.5px] font-medium text-[#c5d6ec]";

export const NGX_INPUT_CLS =
  "ngx-insp-input h-[38px] w-full rounded-[9px] border border-[#2d4666] bg-gradient-to-b from-[#101f35] to-[#0b1526] px-3 text-[13.5px] font-medium text-[#f1f5f9] shadow-[inset_0_1px_2px_rgba(2,6,23,0.45)] outline-none transition-all duration-150 placeholder:text-[#647d9e] hover:border-[#4c73a3] focus:border-[#38bdf8] focus:ring-2 focus:ring-[#38bdf8]/24";

export const NGX_INPUT_SM_CLS =
  "ngx-insp-input-sm h-[38px] w-full rounded-[9px] border border-[#2d4666] bg-[#0c1728] px-3 text-[13.5px] font-medium text-[#f1f5f9] outline-none transition-all duration-150 placeholder:text-[#647d9e] hover:border-[#4c73a3] focus:border-[#38bdf8] focus:ring-2 focus:ring-[#38bdf8]/24";

export const NGX_CARD_CLS =
  "ngx-insp-card mb-3 rounded-[12px] border border-[#243b59] bg-gradient-to-b from-[#122238]/96 to-[#0c1829]/96 p-3.5 shadow-[0_8px_22px_rgba(2,6,23,0.36)]";

export const NGX_COLOR_CLS =
  "ngx-insp-color h-[38px] w-full cursor-pointer rounded-[9px] border border-[#2d4666] bg-[#0b1525] p-1";

export interface NgxInspectorTabItem<T extends string = string> {
  key: T;
  label: string;
  icon?: ReactNode;
}

export function NgxInspectorTabs<T extends string>({
  value,
  onChange,
  items,
  className = "",
}: {
  value: T;
  onChange: (next: T) => void;
  items: readonly NgxInspectorTabItem<T>[];
  className?: string;
}) {
  return (
    <div
      className={`ngx-insp-tabs ${className}`}
      role="tablist" aria-label="检查器" onKeyDown={moveTab}
      style={{ gridTemplateColumns: `repeat(${Math.max(1, items.length)}, minmax(0, 1fr))` }}
    >
      {items.map((item) => {
        const active = item.key === value;
        return (
          <button
            key={item.key}
            type="button"
            onClick={() => onChange(item.key)}
            className={active ? "ngx-insp-tab is-active" : "ngx-insp-tab"}
            role="tab" tabIndex={active ? 0 : -1} aria-selected={active}
          >
            {item.icon}
            {item.label}
          </button>
        );
      })}
    </div>
  );
}

interface MenuPosition {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  placeAbove: boolean;
}

export function NgxSelect({
  value,
  onChange,
  options,
  placeholder = "请选择...",
  searchable,
  searchPlaceholder = "搜索...",
  size = "md",
  disabled = false,
  className = "",
  ariaLabel,
  "data-testid": testId,
}: NgxSelectProps) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlight, setHighlight] = useState<string | null>(null);
  const [pos, setPos] = useState<MenuPosition | null>(null);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value),
    [options, value],
  );

  const showSearch = searchable ?? options.length >= 7;

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((opt) =>
      `${opt.label} ${opt.value} ${opt.hint ?? ""} ${opt.badge ?? ""}`
        .toLowerCase()
        .includes(q),
    );
  }, [options, query]);

  // 上游实时刷新会重建选项数组。按值保持高亮，避免方向键跳回选中项。
  const highlightedIndex = filteredOptions.findIndex((item) => !item.disabled && item.value === (highlight ?? value));
  const activeIndex = highlightedIndex < 0 ? filteredOptions.findIndex((item) => !item.disabled) : highlightedIndex;

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el || typeof window === "undefined") return;
    const rect = el.getBoundingClientRect();
    const viewportH = window.innerHeight || 800;
    const viewportW = window.innerWidth || 1280;
    const spaceBelow = viewportH - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const placeAbove = spaceBelow < 230 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(0, Math.min(340, placeAbove ? spaceAbove : spaceBelow));
    const width = Math.min(Math.max(rect.width, 210), Math.max(0, viewportW - 16));
    const left = Math.max(8, Math.min(rect.left, viewportW - width - 8));
    const top = placeAbove ? rect.top - 6 : rect.bottom + 6;
    setPos({ top, left, width, maxHeight, placeAbove });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition, filteredOptions.length]);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setHighlight(null);
      return;
    }
    if (disabled) { setOpen(false); return; }

    if (showSearch) {
      const id = window.requestAnimationFrame(() => searchRef.current?.focus());
      return () => window.cancelAnimationFrame(id);
    }
    return undefined;
  }, [open, disabled, showSearch]);

  useLayoutEffect(() => {
    if (open && activeIndex >= 0) document.getElementById(listId + "-" + activeIndex)?.scrollIntoView?.({ block: "nearest" });
  }, [open, activeIndex, listId, query]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (ev: MouseEvent) => {
      const t = ev.target as Node | null;
      if (!t) return;
      if (triggerRef.current?.contains(t) || menuRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onScrollOrResize = (ev: Event) => {
      if (menuRef.current && ev.target instanceof Node && menuRef.current.contains(ev.target)) {
        return;
      }
      updatePosition();
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("resize", onScrollOrResize);
    window.addEventListener("scroll", onScrollOrResize, true);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("resize", onScrollOrResize);
      window.removeEventListener("scroll", onScrollOrResize, true);
    };
  }, [open, updatePosition]);

  const handleSelect = (opt: NgxSelectOption) => {
    if (disabled || opt.disabled) return;
    if (opt.value !== value) onChange(opt.value);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleKeyDown = (ev: KeyboardEvent<HTMLElement>) => {
    // 画布也监听方向键、删除与 Tab。保留浏览器原生焦点顺序和输入法组合。
    if (open || ev.key !== "Escape") ev.stopPropagation();
    if (disabled || ev.nativeEvent.isComposing) return;
    if (!open) {
      if (ev.key === "Enter" || ev.key === " " || ev.key === "ArrowDown" || ev.key === "ArrowUp") {
        ev.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (ev.key === "Escape") {
      ev.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
      return;
    }
    if (ev.key === "Tab") {
      setOpen(false);
      if (searchRef.current === document.activeElement) triggerRef.current?.focus();
      return;
    }
    if (["ArrowDown", "ArrowUp", "Home", "End"].includes(ev.key)) {
      ev.preventDefault();
      const enabled = filteredOptions.flatMap((option, index) => option.disabled ? [] : [index]);
      if (!enabled.length) return;
      const current = enabled.indexOf(activeIndex);
      const next = ev.key === "Home" ? 0 : ev.key === "End" ? enabled.length - 1 :
        (current + (ev.key === "ArrowDown" ? 1 : -1) + enabled.length) % enabled.length;
      setHighlight(filteredOptions[enabled[next] ?? -1]?.value ?? null);
      return;
    }
    if (ev.key === "Enter" || (ev.key === " " && !showSearch)) {
      ev.preventDefault();
      const option = filteredOptions[activeIndex];
      if (option) handleSelect(option);
    }
  };

  const heightCls =
    size === "sm"
      ? "is-sm h-[38px] px-3 text-[13.5px] rounded-[9px]"
      : "h-[38px] px-3 text-[13.5px] rounded-[9px]";

  return (
    <div className={`ngx-ui-select-wrap relative w-full min-w-0 ${className}`}>
      <button
        ref={triggerRef}
        data-testid={testId}
        type="button"
        disabled={disabled}
        role="combobox"
        aria-label={ariaLabel}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && activeIndex >= 0 ? listId + "-" + activeIndex : undefined}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => !disabled && setOpen((v) => !v)}
        onKeyDown={handleKeyDown}
        className={`ngx-ui-select-trigger group flex w-full cursor-pointer items-center justify-between gap-2.5 border bg-gradient-to-b from-[#112036] to-[#0b1526] text-left shadow-[inset_0_1px_1px_rgba(255,255,255,0.05),0_2px_8px_rgba(2,6,23,0.32)] outline-none transition-all duration-150 disabled:cursor-not-allowed disabled:opacity-50 ${heightCls} ${
          open
            ? "is-open border-[#38bdf8] ring-2 ring-[#38bdf8]/24"
            : "border-[#2d4666] hover:border-[#4c73a3] hover:from-[#152742] hover:to-[#0e1b30]"
        }`}
      >
        <span
          className={`min-w-0 flex-1 truncate font-medium ${
            selectedOption && selectedOption.value !== ""
              ? "text-[#f1f5f9]"
              : selectedOption
                ? "text-[#94accb]"
                : "text-[#7891b2]"
          }`}
        >
          {selectedOption ? selectedOption.label : placeholder}
        </span>

        {selectedOption?.badge ? (
          <span className="ngx-insp-badge shrink-0 rounded-md border border-sky-400/30 bg-sky-500/15 px-2 py-0.5 text-[11.5px] font-semibold text-sky-200">
            {selectedOption.badge}
          </span>
        ) : null}

        <span
          className={`grid h-6 w-6 shrink-0 place-items-center rounded-md transition-colors ${
            open ? "bg-sky-500/20 text-sky-300" : "text-[#8ea8cb] group-hover:text-sky-300"
          }`}
        >
          <ChevronDown
            size={18}
            className={`transition-transform duration-150 ${open ? "rotate-180" : ""}`}
          />
        </span>
      </button>

      {open && pos && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={menuRef}
              onKeyDown={handleKeyDown}
              style={{
                position: "fixed",
                top: pos.placeAbove ? undefined : pos.top,
                bottom: pos.placeAbove ? window.innerHeight - pos.top : undefined,
                left: pos.left,
                width: pos.width,
                maxHeight: pos.maxHeight,
                boxSizing: "border-box",
                zIndex: 10080,
              }}
              className="ngx-ui-select-menu overflow-hidden rounded-[9px] border border-[#34537a] bg-[#0b1628]/98 p-2 text-[#f1f5f9] shadow-[0_24px_56px_rgba(2,6,23,0.88),0_0_0_1px_rgba(56,189,248,0.14)] backdrop-blur-xl"
            >
              {showSearch ? (
                <div className="ngx-ui-select-search mb-2 flex items-center gap-2 rounded-[9px] border border-[#294262] bg-[#07101e] px-3 py-2">
                  <Search size={17} className="shrink-0 text-[#7c97ba]" />
                  <TbInput
                    ref={searchRef}
                    role="combobox"
                    aria-label={searchPlaceholder}
                    aria-expanded={open}
                    aria-controls={listId}
                    aria-activedescendant={activeIndex >= 0 ? listId + "-" + activeIndex : undefined}
                    type="text"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setHighlight(null);
                    }}
                    placeholder={searchPlaceholder}
                    className="w-full bg-transparent text-[14px] text-[#f1f5f9] outline-none placeholder:text-[#647d9e]"
                  />
                </div>
              ) : null}

              <div
                role="listbox" id={listId} aria-label={ariaLabel || placeholder}
                className="sgue-scroll space-y-1 overflow-y-auto pr-0.5"
              >
                {filteredOptions.length === 0 ? (
                  <div className="px-3 py-5 text-center text-[13.5px] text-[#7891b2]">
                    无匹配项
                  </div>
                ) : (
                  filteredOptions.map((opt, idx) => {
                    const isSelected = opt.value === value;
                    const isActive = idx === activeIndex;
                    return (
                      <button
                        key={`${opt.value}-${idx}`}
                        type="button"
                        role="option"
                        tabIndex={-1}
                        id={listId + "-" + idx}
                        aria-selected={isSelected}
                        disabled={opt.disabled}
                        onMouseMove={() => { if (!opt.disabled) setHighlight(opt.value); }}
                        onClick={() => handleSelect(opt)}
                        className={`${isActive ? "is-active " : ""}flex min-h-[40px] w-full cursor-pointer items-center justify-between gap-2.5 rounded-[9px] px-3 py-2 text-left text-[14px] transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                          isSelected
                            ? "bg-gradient-to-r from-sky-500/28 to-blue-600/18 font-semibold text-white"
                            : isActive
                              ? "bg-[#172b47] text-white"
                              : "text-[#dce7f7] hover:bg-[#162843] hover:text-white"
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="leading-snug">{opt.label}</div>
                          {opt.hint ? (
                            <div className="mt-0.5 truncate text-[12px] font-normal text-[#89a3c4]">
                              {opt.hint}
                            </div>
                          ) : null}
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          {opt.badge ? (
                            <span
                              className={`rounded-md px-2 py-0.5 text-[11.5px] font-medium ${
                                isSelected
                                  ? "bg-sky-400/28 text-sky-100"
                                  : "bg-[#1a2e49] text-[#9ec0e8]"
                              }`}
                            >
                              {opt.badge}
                            </span>
                          ) : null}
                          {isSelected ? (
                            <Check size={17} className="shrink-0 text-sky-300" />
                          ) : null}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

export default NgxSelect;
