import { Alert, Input, message } from "antd";
import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { emptyProject } from "@idt/hmi-core/model";
import { EntryChrome } from "./EntryChrome";
import { routes } from "../../constants/routes";
import { useAuthSession } from "../../auth/AuthSession";
import { readActivePlatformToken } from "../../auth/platform-token-refresh";
import { useStudioBusStore } from "../../stores/useStudioBusStore";
import { saveHmiProject } from "../../features/hmi-editor/api/projects";
import styles from "./CustomerScenesPage.module.css";

export function CreateHmiPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const customerId = searchParams.get("customerId")?.trim() || "";
  const { role, customerId: sessionCustomerId } = useAuthSession();
  const auth = useStudioBusStore((state) => state.auth);
  const setRole = useStudioBusStore((state) => state.setRole);
  const [name, setName] = useState("新建二维工艺组态");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (role === "anonymous") return;
    setRole(role === "customer" ? "CUSTOMER_USER" : "TENANT_ADMIN", sessionCustomerId, readActivePlatformToken());
  }, [role, sessionCustomerId, setRole]);

  const create = async () => {
    const title = name.trim();
    if (!title) {
      setError("请填写大屏名称");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const project = emptyProject({ width: 1920, height: 1080, presetId: "1920x1080" });
      const result = await saveHmiProject(auth, {
        name: title,
        customerId: customerId || sessionCustomerId || undefined,
        project,
        canvas: project.canvas,
      });
      message.success(`已新建「${title}」`);
      navigate(routes.studioHmiProject(result.id));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "新建二维大屏失败");
    } finally {
      setBusy(false);
    }
  };

  return (
    <EntryChrome crumbs={<Link to={customerId ? routes.customerScenes(customerId) : routes.selectCustomer}>项目大屏</Link>}>
      <div className={styles.shell}>
        <aside className={styles.nav}>
          <div className={styles.navLabel}>导航</div>
          <Link className={styles.navItemActive} to={customerId ? routes.customerScenes(customerId) : routes.selectCustomer}>项目管理</Link>
          <Link className={styles.navItem} to={routes.templates}>场景管理</Link>
          <Link className={styles.navItem} to={routes.settings}>基础设置</Link>
        </aside>
        <main className={styles.main}>
          <div className={styles.head}>
            <div>
              <div className={styles.titleLine}>
                <Link className={styles.backButton} to={customerId ? routes.customerScenes(customerId) : routes.selectCustomer}>返回项目大屏</Link>
                <h1>新建二维大屏</h1>
              </div>
              <p>创建后进入二维工艺组态设计器，保存和绑定流程与旧版保持一致。</p>
            </div>
          </div>
          <section className={styles.formCard}>
            <label htmlFor="new-hmi-name">大屏名称</label>
            <Input id="new-hmi-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={80} />
            <p className={styles.formHint}>画布默认使用 1920×1080，可在设计器的工程设置中调整。</p>
            {error ? <Alert type="error" showIcon message={error} /> : null}
            <div className={styles.formActions}>
              <button type="button" className={styles.secondary} onClick={() => navigate(customerId ? routes.customerScenes(customerId) : routes.selectCustomer)}>取消</button>
              <button type="button" className={styles.primary} disabled={busy} onClick={() => void create()}>{busy ? "创建中…" : "创建并进入设计"}</button>
            </div>
          </section>
        </main>
      </div>
    </EntryChrome>
  );
}

