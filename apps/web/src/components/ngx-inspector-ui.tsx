"use client";

import {
  EgCheck as Check,
  EgChevronDown as ChevronDown,
  EgSearch as Search,
} from "@/icons/energy-glyph";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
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
}

export const NGX_LABEL_CLS =
  "ngx-insp-label mb-2.5 flex flex-col gap-1.5 text-[12px] font-medium text-[#9fb5d1]";

export const NGX_INPUT_CLS =
  "ngx-insp-input h-[38px] w-full rounded-[9px] border border-[#283d59] bg-gradient-to-b from-[#0e1a2c] to-[#0a1322] px-3 text-[12.5px] text-[#e6f0fc] shadow-[inset_0_1px_2px_rgba(2,6,23,0.45)] outline-none transition-all duration-150 placeholder:text-[#5c7494] hover:border-[#3b5a82] focus:border-[#38bdf8] focus:ring-2 focus:ring-[#38bdf8]/20";

export const NGX_INPUT_SM_CLS =
  "ngx-insp-input-sm h-[32px] w-full rounded-[7px] border border-[#283d59] bg-[#0b1525] px-2.5 text-[12px] text-[#e6f0fc] outline-none transition-all duration-150 placeholder:text-[#5c7494] hover:border-[#3b5a82] focus:border-[#38bdf8] focus:ring-2 focus:ring-[#38bdf8]/20";

export const NGX_CARD_CLS =
  "ngx-insp-card mb-3.5 rounded-[11px] border border-[#21354f] bg-gradient-to-b from-[#111f33]/95 to-[#0c1727]/95 p-3.5 shadow-[0_6px_18px_rgba(2,6,23,0.32)]";

export const NGX_COLOR_CLS =
  "ngx-insp-color h-[38px] w-full cursor-pointer rounded-[9px] border border-[#283d59] bg-[#0b1525] p-1";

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
      className={`ngx-insp-tabs grid grid-cols-3 gap-1 rounded-[10px] border border-[#233752] bg-[#0a1424] p-1 ${className}`}
      style={{ gridTemplateColumns: `repeat(${Math.max(1, items.length)}, minmax(0, 1fr))` }}
    >
      {items.map((item) => {
        const active = item.key === value;
        return (
          <button
            key={item.key}
            type="button"
            onClick={() => onChange(item.key)}
            className={`ngx-insp-tab flex h-[34px] cursor-pointer items-center justify-center gap-1.5 rounded-[7px] text-[12.5px] font-semibold transition-all ${
              active
                ? "is-active bg-gradient-to-b from-sky-500 to-sky-600 text-white shadow-[0_2px_8px_rgba(14,165,233,0.3)]"
                : "text-[#98adca] hover:bg-[#132238] hover:text-white"
            }`}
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
  searchPlaceholder = "输入关键字筛选...",
  size = "md",
  disabled = false,
  className = "",
  ariaLabel,
}: NgxSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState<number>(-1);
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

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el || typeof window === "undefined") return;
    const rect = el.getBoundingClientRect();
    const viewportH = window.innerHeight || 800;
    const viewportW = window.innerWidth || 1280;
    const spaceBelow = viewportH - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const placeAbove = spaceBelow < 210 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(150, Math.min(300, placeAbove ? spaceAbove : spaceBelow));
    const width = Math.max(rect.width, 168);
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
      return;
    }
    const idx = filteredOptions.findIndex((o) => o.value === value);
    setActiveIndex(idx >= 0 ? idx : 0);

    if (showSearch) {
      const id = window.requestAnimationFrame(() => searchRef.current?.focus());
      return () => window.cancelAnimationFrame(id);
    }
    return undefined;
  }, [open, showSearch, value, filteredOptions.length]);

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
    if (opt.disabled) return;
    onChange(opt.value);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleKeyDown = (ev: KeyboardEvent<HTMLElement>) => {
    if (disabled) return;
    if (!open) {
      if (ev.key === "Enter" || ev.key === " " || ev.key === "ArrowDown") {
        ev.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (ev.key === "Escape") {
      ev.preventDefault();
      ev.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
      return;
    }
    if (ev.key === "ArrowDown") {
      ev.preventDefault();
      setActiveIndex((prev) =>
        filteredOptions.length === 0 ? -1 : (prev + 1) % filteredOptions.length,
      );
      return;
    }
    if (ev.key === "ArrowUp") {
      ev.preventDefault();
      setActiveIndex((prev) =>
        filteredOptions.length === 0
          ? -1
          : (prev - 1 + filteredOptions.length) % filteredOptions.length,
      );
      return;
    }
    if (ev.key === "Enter" && activeIndex >= 0 && filteredOptions[activeIndex]) {
      ev.preventDefault();
      handleSelect(filteredOptions[activeIndex]!);
    }
  };

  const heightCls =
    size === "sm"
      ? "is-sm h-[32px] px-2.5 text-[12px] rounded-[7px]"
      : "h-[38px] px-3 text-[12.5px] rounded-[9px]";

  return (
    <div className={`ngx-ui-select-wrap relative w-full min-w-0 ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => !disabled && setOpen((v) => !v)}
        onKeyDown={handleKeyDown}
        className={`ngx-ui-select-trigger group flex w-full cursor-pointer items-center justify-between gap-2 border bg-gradient-to-b from-[#101e33] to-[#0a1424] text-left shadow-[inset_0_1px_1px_rgba(255,255,255,0.04),0_2px_6px_rgba(2,6,23,0.3)] outline-none transition-all duration-150 disabled:cursor-not-allowed disabled:opacity-50 ${heightCls} ${
          open
            ? "is-open border-[#38bdf8] ring-2 ring-[#38bdf8]/22"
            : "border-[#2a405e] hover:border-[#476b99] hover:from-[#13243d] hover:to-[#0d192d]"
        }`}
      >
        <span
          className={`min-w-0 flex-1 truncate font-medium ${
            selectedOption && selectedOption.value !== ""
              ? "text-[#e8f1fd]"
              : selectedOption
                ? "text-[#8ea5c4]"
                : "text-[#6f87a8]"
          }`}
        >
          {selectedOption ? selectedOption.label : placeholder}
        </span>

        {selectedOption?.badge ? (
          <span className="ngx-insp-badge shrink-0 rounded-md border border-sky-400/25 bg-sky-500/12 px-1.5 py-0.5 text-[10.5px] font-semibold text-sky-300">
            {selectedOption.badge}
          </span>
        ) : null}

        <span
          className={`grid h-5 w-5 shrink-0 place-items-center rounded-md transition-colors ${
            open ? "bg-sky-500/20 text-sky-300" : "text-[#7e98ba] group-hover:text-sky-300"
          }`}
        >
          <ChevronDown
            size={16}
            className={`transition-transform duration-150 ${open ? "rotate-180" : ""}`}
          />
        </span>
      </button>

      {open && pos && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={menuRef}
              role="listbox"
              onKeyDown={handleKeyDown}
              style={{
                position: "fixed",
                top: pos.placeAbove ? undefined : pos.top,
                bottom: pos.placeAbove ? window.innerHeight - pos.top : undefined,
                left: pos.left,
                width: pos.width,
                zIndex: 10080,
              }}
              className="ngx-ui-select-menu overflow-hidden rounded-[11px] border border-[#2f4b6e] bg-[#0b1628]/98 p-1.5 text-[#e6f0fc] shadow-[0_20px_50px_rgba(2,6,23,0.85),0_0_0_1px_rgba(56,189,248,0.12)] backdrop-blur-xl"
            >
              {showSearch ? (
                <div className="mb-1.5 flex items-center gap-2 rounded-[8px] border border-[#253b57] bg-[#07101e] px-2.5 py-1.5">
                  <Search size={15} className="shrink-0 text-[#6d87a8]" />
                  <input
                    ref={searchRef}
                    type="text"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setActiveIndex(0);
                    }}
                    placeholder={searchPlaceholder}
                    className="w-full bg-transparent text-[12px] text-[#e6f0fc] outline-none placeholder:text-[#5c7494]"
                  />
                </div>
              ) : null}

              <div
                className="sgue-scroll space-y-0.5 overflow-y-auto pr-0.5"
                style={{ maxHeight: showSearch ? Math.max(120, pos.maxHeight - 44) : pos.maxHeight }}
              >
                {filteredOptions.length === 0 ? (
                  <div className="px-3 py-4 text-center text-[12px] text-[#6d87a8]">
                    无匹配选项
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
                        aria-selected={isSelected}
                        disabled={opt.disabled}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => handleSelect(opt)}
                        className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-[8px] px-2.5 py-2 text-left text-[12.5px] transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                          isSelected
                            ? "bg-gradient-to-r from-sky-500/25 to-blue-600/15 font-semibold text-sky-100"
                            : isActive
                              ? "bg-[#162843] text-white"
                              : "text-[#cbd9ec] hover:bg-[#152640] hover:text-white"
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate leading-snug">{opt.label}</div>
                          {opt.hint ? (
                            <div className="mt-0.5 truncate text-[11px] font-normal text-[#7892b5]">
                              {opt.hint}
                            </div>
                          ) : null}
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          {opt.badge ? (
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10.5px] font-medium ${
                                isSelected
                                  ? "bg-sky-400/25 text-sky-200"
                                  : "bg-[#192b44] text-[#8fb0d8]"
                              }`}
                            >
                              {opt.badge}
                            </span>
                          ) : null}
                          {isSelected ? (
                            <Check size={16} className="shrink-0 text-sky-300" />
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
