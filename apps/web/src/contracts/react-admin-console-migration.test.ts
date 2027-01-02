import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const pages = [
  path.resolve(__dirname, "../pages/templates/TemplatesPage.tsx"),
  path.resolve(__dirname, "../pages/settings/SettingsPage.tsx"),
];

describe("企业管理员 React 控制台迁移", () => {
  it("模板库和系统设置不再把管理视图交给旧 iframe 控制台", () => {
    for (const file of pages) {
      const source = fs.readFileSync(file, "utf8");
      expect(source).not.toContain("Original3dVisualHost");
      expect(source).toContain("EntryChrome");
      expect(source).toContain("data-testid=\"react-");
    }
  });

  it("迁移页面保留旧控制台的管理能力入口", () => {
    const templates = fs.readFileSync(pages[0]!, "utf8");
    expect(templates).toContain("scene-templates/disk-sync");
    expect(templates).toContain("import-zip?mode=upsert");
    expect(templates).toContain("export-zip?includeModel=false");
    expect(templates).toContain("getSceneTemplateApi().uploadAsset");
    expect(templates).toContain("CreateSceneWizard");

    const settings = fs.readFileSync(pages[1]!, "utf8");
    expect(settings).toContain("sceneTransitionConfig");
    expect(settings).toContain("enable_2d_canvas_design");
    expect(settings).toContain("llm_provider");
    expect(settings).toContain("qweather_api_key");
    expect(settings).toContain("新增过场动画");
  });
});
