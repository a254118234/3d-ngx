import { COCKPIT_MENUS } from "../cockpit/cockpit-role";
import styles from "./DesignerCanvasMenu.module.css";

export interface DesignerCanvasMenuProps {
  sceneName: string;
  username?: string;
}

/**
 * 设计画布上的固定菜单预览。
 *
 * 菜单属于大屏壳层，不属于某张业务卡片。设计页打开时就把它放到画布
 * 顶部并占据自己的区域，用户可以直接按最终效果摆放外围卡片。
 */
export function DesignerCanvasMenu({ sceneName, username }: DesignerCanvasMenuProps) {
  const left = COCKPIT_MENUS.filter((item) => item.side === "left");
  const right = COCKPIT_MENUS.filter((item) => item.side === "right");

  return (
    <div className={styles.root} data-testid="designer-canvas-fixed-menu" aria-label="浏览模式导航预览">
      <div className={styles.masthead}>
        <div className={styles.leftWing}>
          <div className={styles.leftCorner}>
            <span className={styles.cornerPill}>返回</span>
            <span className={styles.cornerPill}><span className={styles.liveDot} />实时在线</span>
          </div>
          <nav className={styles.menuGroup} aria-label="左侧功能导航">
            {left.map((item, index) => (
              <span className={`${styles.menuBtn} ${index === 0 ? styles.menuBtnActive : ""}`} key={item.key}>
                <strong>{item.label}</strong>
                <small>{item.enLabel}</small>
              </span>
            ))}
          </nav>
        </div>
        <div className={styles.centerCrest}>
          <strong>{sceneName || "智慧冷热源数字孪生总控平台"}</strong>
          <small>SMART ENERGY DIGITAL TWIN PLATFORM</small>
        </div>
        <div className={styles.rightWing}>
          <nav className={styles.menuGroup} aria-label="右侧功能导航">
            {right.map((item) => (
                <span className={`${styles.menuBtn} ${styles.menuBtnRight}`} key={item.key}>
                <strong>{item.label}</strong>
                <small>{item.enLabel}</small>
              </span>
            ))}
          </nav>
          <div className={styles.metaCluster}>
            <span>AI对话</span>
            <span>12:19:11</span>
            <span className={styles.accountAvatar} title={username || "当前登录人"} aria-label={username || "当前登录人"}>
              {(username || "管").trim().slice(0, 1).toUpperCase()}
            </span>
            <span aria-hidden="true">⌄</span>
          </div>
        </div>
      </div>
    </div>
  );
}
