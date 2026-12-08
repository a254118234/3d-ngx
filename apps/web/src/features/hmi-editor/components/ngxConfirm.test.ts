// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { ngxConfirm } from "./ngxConfirm";

describe("ngxConfirm", () => {
  it("renders confirmation dialog and resolves false on cancel, true on confirm", async () => {
    const p1 = ngxConfirm({ title: "删除别名", message: "确认删除「1#热泵」？", confirmText: "删除", danger: true });
    const dialog1 = document.body.querySelector('[role="dialog"]');
    expect(dialog1).not.toBeNull();
    expect(dialog1?.textContent).toContain("删除别名");
    const buttons1 = dialog1?.querySelectorAll("button") ?? [];
    (buttons1[0] as HTMLButtonElement).click();
    expect(await p1).toBe(false);
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();

    const p2 = ngxConfirm({ title: "清空绑定", message: "确认清空？", confirmText: "清空", danger: true });
    const buttons2 = document.body.querySelector('[role="dialog"]')?.querySelectorAll("button") ?? [];
    (buttons2[1] as HTMLButtonElement).click();
    expect(await p2).toBe(true);
  });
});
