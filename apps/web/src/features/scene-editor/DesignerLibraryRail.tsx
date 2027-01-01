import { Input, Tag } from "antd";
import type { SceneVisualType } from "@idt/shared-types";
import { SceneKitLibrary } from "./SceneKitLibrary";
import styles from "./DesignerLibraryRail.module.css";
import { COCKPIT_MENUS } from "../cockpit/cockpit-role";

export interface DesignerLibraryRailProps {
  visualType?: SceneVisualType;
  sceneName?: string;
  onRenameScene?: (name: string) => void;
  onAddKitWidget?: (kitId: string, widgetId: string) => void;
  snapEnabled?: boolean;
  onToggleSnap?: () => void;
}

export function DesignerLibraryRail({
  visualType,
  sceneName = "",
  onRenameScene,
  onAddKitWidget,
  snapEnabled = false,
  onToggleSnap,
}: DesignerLibraryRailProps) {
  return (
    <aside className={styles.rail} data-testid="designer-library-rail" aria-label="天骄科技园大屏设计器">
      <header className={styles.head}>
        <div>
          <div className={styles.title}>天骄科技园</div>
          <div className={styles.sub}>3D 模型、统计卡片和固定菜单</div>
        </div>
      </header>
      <section className={styles.menuSection} aria-label="固定菜单">
        <div className={styles.sectionHeading}>
          <div>
            <div className={styles.sectionTitle}>固定菜单</div>
            <div className={styles.sectionSub}>所有天骄场景共用，项目名称可单独修改</div>
          </div>
          <Tag color="cyan">共用</Tag>
        </div>
        <div className={styles.menuPreview}>
          {COCKPIT_MENUS.map((item) => (
            <span key={item.key} className={styles.menuItem}>{item.label}</span>
          ))}
        </div>
        {onRenameScene ? (
          <Input
            size="small"
            value={sceneName}
            maxLength={60}
            onChange={(event) => onRenameScene(event.target.value)}
            placeholder="输入项目名称"
            aria-label="项目名称"
          />
        ) : null}
      </section>
      <SceneKitLibrary onlyKitId="tianjiao-cockpit" visualType={visualType} onAddWidget={onAddKitWidget} />
      <div className={styles.toolHint}>
        拖动画布中的卡片调整位置。需要对齐时打开辅助吸附。
      </div>
      {onToggleSnap ? (
        <button
          type="button"
          className={`${styles.snapButton} ${snapEnabled ? styles.snapButtonActive : ""}`}
          onClick={onToggleSnap}
          aria-pressed={snapEnabled}
          data-testid="toggle-widget-snap"
        >
          {snapEnabled ? "辅助吸附：开" : "辅助吸附：关"}
          <span>靠近边缘或中心线时自动对齐</span>
        </button>
      ) : null}
    </aside>
  );
}
