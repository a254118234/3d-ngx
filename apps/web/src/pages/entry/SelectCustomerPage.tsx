import { Alert, Empty, Spin } from "antd";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { getConnectedGuardClient, getSceneStorageApi, listCustomerPlatformDevices, listPlatformCustomers, type PlatformCustomer } from "@idt/data-adapter";
import { EntryChrome } from "./EntryChrome";
import { routes } from "../../constants/routes";
import { listCustomerScenes } from "../../services/scene/customer-scenes";
import styles from "./CustomerScenesPage.module.css";

export function SelectCustomerPage() {
  const navigate = useNavigate();
  const [customers, setCustomers] = useState<PlatformCustomer[] | null>(null);
  const [customerMeta, setCustomerMeta] = useState<Record<string, { sceneCount: number; twoDCount: number; defaultName?: string; deviceCount: number }>>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void import("./DefaultRuntimePage").then(({ preloadTwinRuntime }) => {
      preloadTwinRuntime();
    }).catch(() => {});
  }, []);

  useEffect(() => {
    let cancelled = false;
    let retryTimer = 0;
    const load = () => {
      if (cancelled) return;
      const client = getConnectedGuardClient();
      if (!client) {
        retryTimer = window.setTimeout(load, 250);
        return;
      }
      void listPlatformCustomers(client)
        .then((rows) => {
          if (!cancelled) {
            setCustomers(rows);
            void Promise.all(rows.map(async (customer) => {
              const [scenes, pointer, devices] = await Promise.all([
                listCustomerScenes(customer.id).catch(() => ({ rows: [], stats: { customerTotal: 0, sceneTotal: 0, twoDTotal: 0, otherSceneTotal: 0 } })),
                getSceneStorageApi()?.getDefaultScene(customer.id).catch(() => ({ customerId: customer.id, topologyId: null })),
                listCustomerPlatformDevices(client, customer.id).catch(() => []),
              ]);
              const defaultRow = pointer?.topologyId ? scenes.rows.find((row) => row.topologyId === pointer.topologyId) : undefined;
              return [customer.id, {
                sceneCount: scenes.stats.sceneTotal,
                twoDCount: scenes.stats.twoDTotal,
                defaultName: defaultRow?.name,
                deviceCount: devices.length,
              }] as const;
            })).then((entries) => {
              if (!cancelled) setCustomerMeta(Object.fromEntries(entries));
            });
          }
        })
        .catch((reason) => {
          if (!cancelled) setError(reason instanceof Error ? reason.message : "项目列表读取失败");
        });
    };
    load();
    return () => {
      cancelled = true;
      window.clearTimeout(retryTimer);
    };
  }, []);

  return (
    <EntryChrome crumbs={<Link to={routes.selectCustomer}>项目列表</Link>}>
      <div className={styles.shell}>
        <aside className={styles.nav}>
          <div className={styles.navLabel}>导航</div>
          <Link className={styles.navItemActive} to={routes.selectCustomer}>项目管理</Link>
          <Link className={styles.navItem} to={routes.templates}>场景管理</Link>
          <Link className={styles.navItem} to={routes.settings}>基础设置</Link>
          <div className={styles.navFoot}>
            <strong>统一底座</strong>
            <span>企业项目与项目空间使用同一套组态工作台。</span>
          </div>
        </aside>
        <main className={styles.main}>
          <div className={styles.head}>
            <div>
              <h1>项目列表</h1>
              <p>选择项目进入场景管理、模型配置和大屏运行设计。</p>
            </div>
          </div>
          {error ? <Alert type="error" showIcon message="项目列表读取失败" description={error} /> : null}
          {!customers && !error ? <div className={styles.loading}><Spin /> 正在读取项目列表…</div> : null}
          {customers && customers.length === 0 ? <Empty description="暂无可管理项目" /> : null}
          {customers && customers.length > 0 ? (
            <div className={styles.grid}>
              {customers.map((customer) => (
                <article className={styles.card} key={customer.id}>
                  <div className={styles.cardTop}>
                    <span className={styles.type}>项目空间</span>
                    <span className={styles.state}>可管理</span>
                  </div>
                  <h2>{customer.name}</h2>
                  <p className={styles.meta}>默认首页：{customerMeta[customer.id]?.defaultName || "未设定"}</p>
                  <p className={styles.cardStats}>三维大屏 {customerMeta[customer.id]?.sceneCount ?? "读取中"} 个 · 二维组态 {customerMeta[customer.id]?.twoDCount ?? "读取中"} 个 · 设备 {customerMeta[customer.id]?.deviceCount ?? "读取中"} 台</p>
                  <div className={styles.actions}>
                    <button type="button" className={styles.run} onClick={() => navigate(routes.customerScenes(customer.id))}>进入项目</button>
                  </div>
                </article>
              ))}
            </div>
          ) : null}
        </main>
      </div>
    </EntryChrome>
  );
}
