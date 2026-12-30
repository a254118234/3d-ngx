
import { APP_ERROR_BODY, APP_ERROR_TITLE } from "../constants/load-timeout";
import { routes, withBasePath } from "../constants/routes";
import { platformEntryHref } from "../auth/PlatformEntryRedirect";
import { ThemeToggle } from "../theme/ThemeToggle";
import entryStyles from "../pages/entry/EntryChrome.module.css";
import styles from "../pages/entry/EmptyDefaultScene.module.css";

/** 中文全局失败页。不用路由钩子，因为错误边界在 RouterProvider 之外。不展示英文堆栈。 */
export function AppErrorPage() {
  const customersHref = withBasePath(routes.selectCustomer);
  const settingsHref = withBasePath(routes.settings);
  const platformHref = platformEntryHref();

  return (
    <div className={entryStyles.stage} style={{ minHeight: "100vh" }}>
      <div className={entryStyles.top}>
        <a className={entryStyles.brand} href={customersHref} data-testid="app-logo">
          智慧能源管理平台 · 数据分析可视化大屏
        </a>
        <div className={entryStyles.crumb}>
          <a href={customersHref} className={entryStyles.link} style={{ marginRight: 0 }}>
            选择项目
          </a>
        </div>
        <div className={entryStyles.spacer} />
        <a className={entryStyles.ghost} href={settingsHref} style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }}>
          设置
        </a>
        <ThemeToggle />
        <a className={entryStyles.ghost} href={platformHref} style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }}>
          返回平台
        </a>
      </div>
      <div className={`${styles.empty} ${styles.fill}`}>
        <div className={styles.card} role="alert">
          <h1>{APP_ERROR_TITLE}</h1>
          <p>{APP_ERROR_BODY}</p>
          <div className={styles.actions}>
            <button type="button" className={entryStyles.primary} onClick={() => window.location.reload()}>
              刷新
            </button>
            <a
              href={platformHref}
              className={entryStyles.ghost}
              style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }}
            >
              返回平台
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
