export interface NgxConfirmOptions {
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
}

export function ngxConfirm(opts: NgxConfirmOptions): Promise<boolean> {
  if (typeof document === "undefined" || !document.body) {
    return Promise.resolve(typeof window !== "undefined" ? window.confirm(opts.message) : true);
  }
  return new Promise<boolean>((resolve) => {
    const overlay = document.createElement("div");
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.style.cssText =
      "position:fixed;inset:0;z-index:10060;display:flex;align-items:center;justify-content:center;background:rgba(2,6,23,0.68);backdrop-filter:blur(3px);padding:16px;";

    const card = document.createElement("div");
    card.style.cssText =
      "width:100%;max-width:380px;border-radius:12px;border:1px solid #243b5c;background:#0b1526;box-shadow:0 18px 48px rgba(0,0,0,0.55);padding:18px 20px;color:#e2e8f0;font-family:inherit;";

    const titleEl = document.createElement("div");
    titleEl.textContent = opts.title;
    titleEl.style.cssText = "font-size:15px;font-weight:700;color:#ffffff;margin-bottom:8px;";

    const msgEl = document.createElement("div");
    msgEl.textContent = opts.message;
    msgEl.style.cssText = "font-size:13px;line-height:1.6;color:#b8cae2;margin-bottom:18px;word-break:break-word;";

    const btnRow = document.createElement("div");
    btnRow.style.cssText = "display:flex;justify-content:flex-end;gap:8px;";

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.textContent = opts.cancelText || "取消";
    cancelBtn.style.cssText =
      "height:34px;padding:0 14px;border-radius:8px;border:1px solid #2a4364;background:#101d32;color:#cbd5e1;font-size:13px;font-weight:600;cursor:pointer;";

    const okBtn = document.createElement("button");
    okBtn.type = "button";
    okBtn.textContent = opts.confirmText || "确认";
    okBtn.style.cssText = opts.danger
      ? "height:34px;padding:0 14px;border-radius:8px;border:1px solid rgba(248,113,113,0.55);background:#dc2626;color:#ffffff;font-size:13px;font-weight:600;cursor:pointer;"
      : "height:34px;padding:0 14px;border-radius:8px;border:1px solid rgba(56,189,248,0.55);background:#0284c7;color:#ffffff;font-size:13px;font-weight:600;cursor:pointer;";

    let settled = false;
    const finish = (val: boolean) => {
      if (settled) return;
      settled = true;
      window.removeEventListener("keydown", onKeyDown, true);
      overlay.remove();
      resolve(val);
    };

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        ev.preventDefault();
        finish(false);
      } else if (ev.key === "Enter") {
        ev.preventDefault();
        finish(true);
      }
    };

    cancelBtn.onclick = () => finish(false);
    okBtn.onclick = () => finish(true);
    overlay.onclick = (ev) => {
      if (ev.target === overlay) finish(false);
    };

    btnRow.append(cancelBtn, okBtn);
    card.append(titleEl, msgEl, btnRow);
    overlay.appendChild(card);
    document.body.appendChild(overlay);
    window.addEventListener("keydown", onKeyDown, true);
    okBtn.focus();
  });
}
