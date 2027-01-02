import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { WidgetThumbnail } from "./WidgetThumbnail";

describe("WidgetThumbnail", () => {
  it("renders Tianjiao variants instead of the generic component skeleton", () => {
    const markup = renderToStaticMarkup(
      createElement(WidgetThumbnail, { type: "summary-card", variant: "tianjiao-ai", "aria-label": "AI智控缩略图" }),
    );
    expect(markup).toContain('data-variant="tianjiao-ai"');
    expect(markup).toContain(">AI</text>");
    expect(markup).not.toContain('width="36" height="22"');
  });

  it("keeps generic previews available when no variant is declared", () => {
    const markup = renderToStaticMarkup(createElement(WidgetThumbnail, { type: "summary-card", "aria-label": "通用卡片" }));
    expect(markup).not.toContain("data-variant=");
    expect(markup).toContain('aria-label="通用卡片"');
  });
});
