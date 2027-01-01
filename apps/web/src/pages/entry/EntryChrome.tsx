import { useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuthSession } from "../../auth/AuthSession";
import { brandPath, workbenchChrome } from "../../auth/access";
import { readLastCustomerId } from "../../auth/customer-scope";
import { redirectToPlatformEntry } from "../../auth/PlatformEntryRedirect";
import { EnergyGlyph } from "../../components/EnergyGlyph";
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
          智慧能源管理平台 · 组态大屏
        </Link>
        <div className={styles.crumb}>{props.crumbs}</div>
        <div className={styles.spacer} />
        {chrome.showPlatformSettings ? (
          <a
            className={styles.ghost}
            href="/ops-overview"
            style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }}
          >
            <EnergyGlyph name="campus" size={18} style={{ color: "#34d399" }} />
            返回运营后台
          </a>
        ) : (
          <a
            className={styles.ghost}
            href="/home"
            style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }}
          >
            <EnergyGlyph name="campus" size={18} style={{ color: "#38bdf8" }} />
            返回能耗工作台
          </a>
        )}
        {chrome.showPlatformSettings ? (
          <button
            type="button"
            className={styles.ghost}
            data-testid="open-tenant-widget-library"
            onClick={() => setWidgetLibOpen(true)}
          >
            <EnergyGlyph name="kpi-card" size={18} style={{ color: "#38bdf8" }} />
            微件库
          </button>
        ) : null}
        {chrome.showPlatformSettings ? (
          <Link className={styles.ghost} to={routes.templates} style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }}>
            <EnergyGlyph name="asset-model" size={18} style={{ color: "#818cf8" }} />
            模板库
          </Link>
        ) : null}
        {chrome.showPlatformSettings ? (
          <Link className={styles.ghost} to={routes.studioAssets} style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }}>
            <EnergyGlyph name="layers" size={18} style={{ color: "#22d3ee" }} />
            模型库
          </Link>
        ) : null}
        {chrome.showPlatformSettings ? (
          <Link className={styles.ghost} to={routes.settings} style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }}>
            <EnergyGlyph name="sliders" size={18} style={{ color: "#94a3b8" }} />
            设置
          </Link>
        ) : null}
        <ThemeToggle />
        <button
          type="button"
          className={styles.ghost}
          onClick={() => void logout().then(() => redirectToPlatformEntry())}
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
