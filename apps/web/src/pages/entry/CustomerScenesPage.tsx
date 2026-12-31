import { Alert, Empty, Spin } from "antd";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { EntryChrome } from "./EntryChrome";
import { listCustomerScenes, type CustomerSceneListResult } from "../../services/scene/customer-scenes";
import { routes } from "../../constants/routes";
import { CreateSceneWizard } from "../../features/scene-editor/CreateSceneWizard";
import styles from "./CustomerScenesPage.module.css";

export function CustomerScenesPage() {
  const { customerId } = useParams();
  const navigate = useNavigate();
  const [result, setResult] = useState<CustomerSceneListResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [wizardOpen, setWizardOpen] = useState(false);

  useEffect(() => {
    if (!customerId) return;
    let cancelled = false;
    void listCustomerScenes(customerId).then((next) => {
      if (!cancelled) setResult(next);
    }).catch((reason) => {
      if (!cancelled) setError(reason instanceof Error ? reason.message : "读取场景列表失败");
    });
    return () => { cancelled = true; };
  }, [customerId]);

  return (
    <EntryChrome crumbs={<Link to={routes.selectCustomer}>项目列表</Link>}>
      <div className={styles.shell}>
        <aside className={styles.nav}>
          <div className={styles.navLabel}>导航</div>
          <Link className={styles.navItemActive} to={routes.customerScenes(customerId || "")}>项目管理</Link>
          <Link className={styles.navItem} to={routes.templates}>场景管理</Link>
          <Link className={styles.navItem} to={routes.settings}>基础设置</Link>
          <div className={styles.navFoot}>
            <strong>统一底座</strong>
            <span>三维实景孪生与二维工艺组态同台纳管。</span>
          </div>
        </aside>
        <main className={styles.main}>
          <div className={styles.head}>
            <div>
              <h1>项目大屏管理</h1>
              <p>选择一个项目空间大屏进行运行查看或设计编辑。卡片本身只展示状态，操作请使用按钮。</p>
            </div>
            <button type="button" className={styles.primary} onClick={() => setWizardOpen(true)}>新建大屏</button>
          </div>
          {error ? <Alert type="error" showIcon message="场景列表读取失败" description={error} /> : null}
          {!result && !error ? <div className={styles.loading}><Spin /> 正在读取项目空间场景…</div> : null}
          {result && result.rows.length === 0 ? <Empty description={result.sourceError || "该项目还没有可管理的三维场景"} /> : null}
          {result && result.rows.length > 0 ? (
            <div className={styles.grid}>
              {result.rows.map((row) => (
                <article className={styles.card} key={row.topologyId}>
                  <div className={styles.cardTop}>
                    <span className={styles.type}>三维孪生</span>
                    {row.publishState ? <span className={styles.state}>{row.publishState === "published" ? "已发布" : row.publishState}</span> : null}
                  </div>
                  <h2>{row.name}</h2>
                  <p className={styles.meta}>{row.siteName || "未绑定项目空间"} · {row.rootNames?.join(" / ") || "机房范围"}</p>
                  <div className={styles.assetLine}>
                    <span className={row.modelObjectKey && !row.modelObjectKey.startsWith("builtin-model:") ? styles.cosOk : styles.assetMuted}>
                      {row.modelObjectKey && !row.modelObjectKey.startsWith("builtin-model:") ? "COS 模型已绑定" : row.modelObjectKey ? "内置模型" : "未绑定模型"}
                    </span>
                    <span>{row.modelFileName || "模型由场景配置决定"}</span>
                  </div>
                  <div className={styles.actions}>
                    <button type="button" className={styles.run} onClick={() => navigate(routes.twinRuntime(row.topologyId))}>运行查看</button>
                    <button type="button" className={styles.design} onClick={() => navigate(routes.studioEditor(row.topologyId))}>设计编辑</button>
                  </div>
                </article>
              ))}
            </div>
          ) : null}
          <CreateSceneWizard
            open={wizardOpen}
            customerId={customerId}
            defaultName="天骄科技园大屏"
            onCancel={() => setWizardOpen(false)}
            onCreated={(doc) => {
              setWizardOpen(false);
              navigate(routes.studioEditor(doc.platform?.topologyId || doc.scene.id));
            }}
          />
        </main>
      </div>
    </EntryChrome>
  );
}
