/**
 * @vitest-environment jsdom
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { SceneEditorMenuBar } from "./SceneEditorMenuBar";

const normalizeText = (value: string | null | undefined) => (value ?? "").replace(/\s+/g, "");

const scope = {
  org: "企业",
  orgFull: "示例企业",
  site: "项目空间",
  siteFull: "示例项目空间",
  group: "冷源机房",
  groupFull: "冷源机房",
};

function renderToolbar(overrides: Partial<React.ComponentProps<typeof SceneEditorMenuBar>> = {}) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => {
    root.render(
      createElement(SceneEditorMenuBar, {
        sceneName: "示例大屏",
        scope,
        visualMode: "3D",
        settingsOpen: false,
        dirty: true,
        draftLabel: "有未保存修改",
        username: "tenant@example.com",
        onBack: vi.fn(),
        onRename: vi.fn(),
        onPublishAsTemplate: vi.fn(),
        onToggleSettings: vi.fn(),
        onSaveOrBuild: vi.fn(),
        onPreview: vi.fn(),
        ...overrides,
      }),
    );
  });
  return {
    host,
    cleanup: () => {
      act(() => root.unmount());
      host.remove();
    },
  };
}

describe("SceneEditorMenuBar", () => {
  it("keeps delivery actions and identity avatar while removing legacy utility actions", () => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    const view = renderToolbar();
    try {
      expect(view.host.querySelector('[data-testid="publish-as-template"]')).not.toBeNull();
      expect(view.host.querySelector('[data-testid="open-scene-settings"]')).not.toBeNull();
      expect(view.host.querySelector('[data-testid="build-save-toggle"]')?.textContent).toContain("保存草稿");
      expect(view.host.querySelector('[data-testid="enter-preview"]')?.textContent).toContain("预览大屏");
      expect(view.host.querySelector('[data-testid="current-user-avatar"] [data-energy-icon="user"]')).not.toBeNull();
      expect(view.host.querySelector('[data-testid="current-user-avatar"]')?.textContent).toBe("");
      expect(view.host.querySelector('[data-testid="current-user-avatar"]')?.getAttribute("aria-label")).toContain("tenant@example.com");
      for (const testId of ["open-model-library", "open-ai-build", "update-thumbnail", "export-project"]) {
        expect(view.host.querySelector(`[data-testid="${testId}"]`)).toBeNull();
      }
    } finally {
      view.cleanup();
    }
  });

  it("keeps save and design-to-preview switching in project design mode", () => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    const onBrowse = vi.fn();
    const view = renderToolbar({ projectDesignMode: true, onBrowse });
    try {
      expect(normalizeText(view.host.querySelector('[data-testid="project-save-scene"]')?.textContent)).toContain("保存");
      expect(view.host.querySelector('[data-testid="project-publish-scene"]')).toBeNull();
      expect(normalizeText(view.host.querySelector('[data-testid="project-browse-scene"]')?.textContent)).toContain("预览模式");
      expect(view.host.querySelector('[data-testid="open-scene-settings"]')).toBeNull();
      (view.host.querySelector('[data-testid="project-browse-scene"]') as HTMLButtonElement).click();
      expect(onBrowse).toHaveBeenCalledTimes(1);
    } finally {
      view.cleanup();
    }
  });
});
