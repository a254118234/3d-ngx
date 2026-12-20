import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import ts from "typescript";

const source = (path: string) => readFileSync(resolve(__dirname, "..", path), "utf8");

describe("组态与小部件检查器的下拉控件", () => {
  it.each([
    "features/hmi-editor/components/ElementDataAndActionTabs.tsx",
    "features/hmi-editor/components/InspectorControls.tsx",
    "features/hmi-editor/components/LayerLibrary.tsx",
    "features/hmi-editor/components/PlatformDataBindingSection.tsx",
    "features/hmi-editor/components/ProjectLibrary.tsx",
    "features/scene-widgets/WidgetBinders.tsx",
  ])("%s 使用共享 Portal 下拉", (path) => {
    const tree = ts.createSourceFile(path, source(path), ts.ScriptTarget.Latest);
    const tags: string[] = [];
    function visit(node: ts.Node) {
      if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) tags.push(node.tagName.getText(tree));
      ts.forEachChild(node, visit);
    }
    visit(tree);
    expect(tags).toContain("NgxSelect");
    expect(tags).not.toContain("select");
    expect(tags).not.toContain("TbSelect");
  });

  it("触发器尺寸在 2D 编辑器与独立加载的 3D 页面一致", () => {
    const css = source("styles/ngx-inspector.css");
    for (const selector of [".ngx-ui-select-trigger", ".ngx-ui-select-trigger.is-sm"]) {
      const block = css.split(selector + " {")[1]?.split("}")[0];
      expect(block).toContain("height: 38px");
      expect(block).toContain("border-radius: 9px");
    }
  });

  it("绑定配置器不保留直接下发 RPC 的入口", () => {
    expect(source("features/hmi-editor/components/PlatformDataBindingSection.tsx")).not.toContain("handleTestRpc");
    expect(source("features/hmi-editor/api/platform.ts")).not.toContain("/api/plugins/rpc/");
  });
});
