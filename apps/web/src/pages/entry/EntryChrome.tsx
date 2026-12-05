import { useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuthSession } from "../../auth/AuthSession";
import { brandPath, workbenchChrome } from "../../auth/access";
import { readLastCustomerId } from "../../auth/customer-scope";
import { routes } from "../../constants/routes";
import { PresetWidgetLibraryDrawer } from "../../features/scene-widgets/PresetWidgetLibraryDrawer";
import { ThemeToggle } from "../../theme/ThemeToggle";
import styles from "./EntryChrome.module.css";

export function EntryChrome(props: {
  crumbs: ReactNode;
  children: ReactNode;
  brandTo?: string;
}) {
  const { logout, role, customerId } = useAuthSession();
  const chrome = workbenchChrome(role);
  const nav = useNavigate();
  const brandTo = props.brandTo ?? brandPath(role);
  const [widgetLibOpen, setWidgetLibOpen] = useState(false);

  return (
    <div className={styles.stage}>
      <div className={styles.top}>
        <Link className={styles.brand} to={brandTo} data-testid="app-logo">
          3D-NGX
        </Link>
        <div className={styles.crumb}>{props.crumbs}</div>
        <div className={styles.spacer} />
        {chrome.showPlatformSettings ? (
          <Link
            className={styles.ghost}
            to={routes.studioHmi}
            data-testid="open-hmi-studio"
            style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }}
          >
            工艺组态
          </Link>
        ) : null}
        {chrome.showPlatformSettings ? (
          <button
            type="button"
            className={styles.ghost}
            data-testid="open-tenant-widget-library"
            onClick={() => setWidgetLibOpen(true)}
          >
            📚 微件库
          </button>
        ) : null}
        {chrome.showPlatformSettings ? (
          <Link className={styles.ghost} to={routes.templates} style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }}>
            模板库
          </Link>
        ) : null}
        {chrome.showPlatformSettings ? (
          <Link className={styles.ghost} to={routes.settings} style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }}>
            设置
          </Link>
        ) : null}
        <ThemeToggle />
        <button
          type="button"
          className={styles.ghost}
          onClick={() => void logout().then(() => nav(routes.login, { replace: true }))}
        >
          退出
        </button>
      </div>
      {props.children}
      <PresetWidgetLibraryDrawer
        open={widgetLibOpen}
        onClose={() => setWidgetLibOpen(false)}
        browseOnly
        onJumpToDesign={() => {
          setWidgetLibOpen(false);
          const cid = customerId || readLastCustomerId();
          if (cid) {
            nav(routes.customerScenes(cid));
          } else {
            nav(routes.selectCustomer);
          }
        }}
      />
    </div>
  );
}

export { styles as entryStyles };
