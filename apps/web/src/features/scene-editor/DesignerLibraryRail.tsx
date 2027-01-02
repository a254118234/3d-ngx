import type { SceneVisualType } from "@idt/shared-types";
import { SceneKitLibrary } from "./SceneKitLibrary";
import styles from "./DesignerLibraryRail.module.css";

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
  onAddKitWidget,
}: DesignerLibraryRailProps) {
  return (
    <aside className={styles.rail} data-testid="designer-library-rail" aria-label="天骄科技园大屏设计器">
      <SceneKitLibrary onlyKitId="tianjiao-cockpit" visualType={visualType} onAddWidget={onAddKitWidget} />
    </aside>
  );
}
