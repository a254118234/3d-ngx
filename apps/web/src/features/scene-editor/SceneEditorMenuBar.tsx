import { Button, Input } from "antd";
import type { ReactNode } from "react";
import styles from "./SceneEditorMenuBar.module.css";

export interface SceneScopeLabels {
  org: string;
  orgFull: string;
  site: string;
  siteFull: string;
  group: string;
  groupFull: string;
  dimension?: "physical" | "logical";
}

export interface SceneEditorMenuBarProps {
  sceneName: string;
  scope: SceneScopeLabels;
  visualMode: string;
  settingsOpen: boolean;
  dirty: boolean;
  draftLabel: string;
  username?: string;
  onBack: () => void;
  onRename: (name: string) => void;
  onPublishAsTemplate: () => void;
  onToggleSettings: () => void;
  onSaveOrBuild: () => void;
  onPreview: () => void;
  projectDesignMode?: boolean;
  onBrowse?: () => void;
  leading?: ReactNode;
}

/**
 * Every scene uses this same fixed menu bar. Scene content stays data-driven
 * below it, while navigation and delivery actions keep one predictable place.
 */
export function SceneEditorMenuBar({
  sceneName,
  scope,
  visualMode,
  settingsOpen,
  dirty,
  draftLabel,
  username,
  onBack,
  onRename,
  onPublishAsTemplate,
  onToggleSettings,
  onSaveOrBuild,
  onPreview,
  projectDesignMode = false,
  onBrowse,
  leading,
}: SceneEditorMenuBarProps) {
  return (
    <header className={styles.bar} data-testid="editor-toolbar" aria-label="固定场景菜单栏">
      <div className={styles.identity}>
        <button type="button" className={styles.back} data-testid="back-to-scenes" onClick={onBack} title={projectDesignMode ? "返回当前大屏浏览模式" : "返回场景管理"}>
          返回
        </button>
        {projectDesignMode ? (
          <span className={styles.name} data-testid="scene-title" title="项目用户只能编辑当前大屏布局和绑定">
            {sceneName}
          </span>
        ) : (
          <Input
            className={styles.name}
            data-testid="scene-title"
            value={sceneName}
            aria-label="场景名称"
            onChange={(event) => onRename(event.target.value)}
          />
        )}
        <nav className={styles.scope} data-testid="scene-scope" aria-label="当前作用域">
          <span className={styles.scopeCrumb} title={`组织 — ${scope.orgFull}`}>{scope.org}</span>
          <span className={styles.scopeSep} aria-hidden="true">›</span>
          <span className={styles.scopeCrumb} title={`项目空间 — ${scope.siteFull}`}>{scope.site}</span>
          <span className={styles.scopeSep} aria-hidden="true">›</span>
          <span className={`${styles.scopeCrumb} ${styles.scopeCurrent}`} title={`分组 — ${scope.groupFull}`}>
            {scope.group}
          </span>
          {scope.dimension ? <span className={styles.scopeDimension}>{scope.dimension === "logical" ? "逻辑区域" : "物理区域"}</span> : null}
        </nav>
      </div>

      <div className={styles.fixedMenu} role="menubar" aria-label="场景操作">
        <span className={styles.menuGroupLabel}>{projectDesignMode ? "当前大屏设计" : "场景"}</span>
        <span className={styles.modeBadge} title="当前场景的中央画面类型">{visualMode}</span>
        {leading}
        {projectDesignMode ? (
          <>
            <Button
              data-testid="project-save-scene"
              type={dirty ? "primary" : "default"}
              onClick={onSaveOrBuild}
              title={dirty ? `当前状态：${draftLabel} · 点此保存` : `当前状态：${draftLabel}`}
            >
              {dirty ? "保存" : "已保存"}
            </Button>
            <Button data-testid="project-browse-scene" type="primary" onClick={onBrowse}>预览模式</Button>
          </>
        ) : null}
        {!projectDesignMode ? (
          <>
            <Button data-testid="publish-as-template" onClick={onPublishAsTemplate}>发布大屏</Button>
            <Button data-testid="open-scene-settings" type={settingsOpen ? "primary" : "default"} onClick={onToggleSettings}>
              场景设置
            </Button>
            <Button
              data-testid="build-save-toggle"
              type={dirty ? "primary" : "default"}
              onClick={onSaveOrBuild}
              title={dirty ? `当前状态：${draftLabel} · 点此保存` : `当前状态：${draftLabel} · 已在编辑态`}
            >
              {dirty ? "保存草稿" : "继续编辑"}
            </Button>
            <Button data-testid="enter-preview" type="primary" onClick={onPreview}>预览大屏</Button>
          </>
        ) : null}
        <button
          type="button"
          className={styles.avatar}
          data-testid="current-user-avatar"
          aria-label={username ? `当前登录人 ${username}` : "当前登录人"}
          title={username || "当前登录人"}
        >
          {(username || "管").trim().slice(0, 1).toUpperCase()}
        </button>
      </div>
    </header>
  );
}
