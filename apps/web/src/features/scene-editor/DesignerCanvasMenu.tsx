import { COCKPIT_MENUS } from "../cockpit/cockpit-role";
import styles from "./DesignerCanvasMenu.module.css";

export interface DesignerCanvasMenuProps {
  sceneName: string;
}

/**
 * 设计画布上的固定菜单预览。
 *
 * 菜单属于大屏壳层，不属于某张业务卡片。设计页打开时就把它放到画布
 * 顶部并占据自己的区域，用户可以直接按最终效果摆放外围卡片。
 */
export function DesignerCanvasMenu({ sceneName }: DesignerCanvasMenuProps) {
  const left = COCKPIT_MENUS.filter((item) => item.side === "left");
  const right = COCKPIT_MENUS.filter((item) => item.side === "right");

  return (
    <div className={styles.root} data-testid="designer-canvas-fixed-menu" aria-label="固定场景菜单预览">
      <div className={styles.corner}>返回　·　实时在线</div>
      <nav className={styles.menu} aria-label="固定场景菜单">
        {[...left, ...right].map((item) => (
          <span className={styles.item} key={item.key}>
            <strong>{item.label}</strong>
            <small>{item.enLabel}</small>
          </span>
        ))}
      </nav>
      <div className={styles.crest}>
        <strong>{sceneName || "智慧冷热源数字孪生总控平台"}</strong>
        <small>SMART ENERGY DIGITAL TWIN PLATFORM</small>
      </div>
      <div className={styles.meta}>AI对话　12:19:11　企业管理员⌄</div>
    </div>
  );
}
