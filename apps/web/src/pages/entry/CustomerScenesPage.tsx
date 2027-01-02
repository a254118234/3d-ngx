import { Alert, Empty, Modal, Select, Spin, message } from "antd";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  getConnectedGuardClient,
  getSceneStorageApi,
  getTopologyApi,
  listPlatformCustomers,
  type PlatformCustomer,
} from "@idt/data-adapter";
import { EntryChrome } from "./EntryChrome";
import { listCustomerScenes, type CustomerSceneListResult } from "../../services/scene/customer-scenes";
import { routes } from "../../constants/routes";
import { CreateSceneWizard } from "../../features/scene-editor/CreateSceneWizard";
import { fetchProjectRemoteSwitchConfig, saveProjectRemoteSwitchConfig } from "../../features/cockpit/cockpit-api";
import { BindingOverviewDialog } from "../../features/binding-overview/BindingOverviewDialog";
import styles from "./CustomerScenesPage.module.css";

export function CustomerScenesPage() {
  const { customerId } = useParams();
  const navigate = useNavigate();
  const [result, setResult] = useState<CustomerSceneListResult | null>(null);
  const [customer, setCustomer] = useState<PlatformCustomer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [overviewOpen, setOverviewOpen] = useState(false);
  const [projectConfigOpen, setProjectConfigOpen] = useState(false);
  const [remoteSwitch, setRemoteSwitch] = useState<Awaited<ReturnType<typeof fetchProjectRemoteSwitchConfig>>>(null);
  const [remoteSwitchValue, setRemoteSwitchValue] = useState("");
  const [configLoading, setConfigLoading] = useState(false);
  const [defaultSceneId, setDefaultSceneId] = useState<string | null>(null);
  const [busySceneId, setBusySceneId] = useState<string | null>(null);
  const [promoteRow, setPromoteRow] = useState<NonNullable<CustomerSceneListResult["rows"]>[number] | null>(null);
  const [promoteName, setPromoteName] = useState("");
  const [promoteDescription, setPromoteDescription] = useState("");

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

  useEffect(() => {
    // 项目场景库展示“运行 / 设计”入口时，后台预取三维运行态与设计器代码模块。
    // 这样首次打开运行页或设计页不需要再经历两层串行懒加载。
    void import("./DefaultRuntimePage").then(({ preloadTwinRuntime }) => {
      preloadTwinRuntime();
    }).catch(() => {});
    void import("../studio/StudioEditorPage").then(({ preloadStudioEditor }) => {
      preloadStudioEditor();
    }).catch(() => {
      // 预取失败不阻断当前项目场景库，点击设计时仍会按正常路由加载。
    });
  }, []);

  useEffect(() => {
    if (!customerId) return;
    const client = getConnectedGuardClient();
    if (!client) return;
    let cancelled = false;
    void Promise.all([
      listPlatformCustomers(client),
      getSceneStorageApi()?.getDefaultScene(customerId).catch(() => ({ customerId, topologyId: null })),
    ]).then(([customers, pointer]) => {
      if (cancelled) return;
      setCustomer(customers.find((item) => item.id === customerId) ?? null);
      setDefaultSceneId(pointer?.topologyId ?? null);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [customerId]);

  const openProjectConfig = async () => {
    if (!customerId) return;
    setProjectConfigOpen(true);
    setConfigLoading(true);
    const current = await fetchProjectRemoteSwitchConfig({ customerId }).catch(() => null);
    setRemoteSwitch(current);
    setRemoteSwitchValue(current ? (current.allowRemoteSwitch ? "ON" : "OFF") : "");
    setConfigLoading(false);
  };

  const saveProjectConfig = async () => {
    if (!remoteSwitch || !["ON", "OFF"].includes(remoteSwitchValue)) return;
    setConfigLoading(true);
    const saved = await saveProjectRemoteSwitchConfig(remoteSwitch, remoteSwitchValue === "ON").catch(() => null);
    setConfigLoading(false);
    if (!saved) {
      message.error("无法确认项目配置保存结果，请重新打开核实");
      return;
    }
    setRemoteSwitch(saved);
    setRemoteSwitchValue(saved.allowRemoteSwitch ? "ON" : "OFF");
    message.success(saved.allowRemoteSwitch ? "项目远程操作已开启" : "项目远程操作已关闭");
    setProjectConfigOpen(false);
  };

  const refreshScenes = async () => {
    if (!customerId) return;
    const next = await listCustomerScenes(customerId);
    setResult(next);
  };

  const setDefault = async (row: NonNullable<CustomerSceneListResult["rows"]>[number]) => {
    if (!customerId || busySceneId) return;
    const storage = getSceneStorageApi();
    if (!storage) {
      message.error("平台连接尚未就绪");
      return;
    }
    setBusySceneId(row.topologyId);
    try {
      await storage.putDefaultScene(customerId, row.topologyId, row.screenKind);
      setDefaultSceneId(row.topologyId);
      message.success("已设为该项目登录后的默认首页大屏");
    } catch (reason) {
      message.error(reason instanceof Error ? reason.message : "默认首页保存失败");
    } finally {
      setBusySceneId(null);
    }
  };

  const deleteScene = async (row: NonNullable<CustomerSceneListResult["rows"]>[number]) => {
    if (busySceneId || !window.confirm(`确认删除大屏「${row.name}」？此操作不可撤销。`)) return;
    setBusySceneId(row.topologyId);
    try {
      await getTopologyApi().delete(row.topologyId);
      if (defaultSceneId === row.topologyId) setDefaultSceneId(null);
      message.success(`已删除大屏「${row.name}」`);
      await refreshScenes();
    } catch (reason) {
      message.error(reason instanceof Error ? reason.message : "删除大屏失败");
    } finally {
      setBusySceneId(null);
    }
  };

  const syncTemplate = async (row: NonNullable<CustomerSceneListResult["rows"]>[number]) => {
    if (row.screenKind === "2d" || busySceneId) return;
    const client = getConnectedGuardClient();
    if (!client) return message.error("平台连接尚未就绪");
    setBusySceneId(row.topologyId);
    try {
      const result = await client.requestJson<{ summary?: string }>(
        "POST",
        `/api/energy/topologies/${encodeURIComponent(row.topologyId)}/sync-template`,
        { dryRun: false },
      );
      message.success(result.summary || "已完成母本无损升版同步");
      await refreshScenes();
    } catch (reason) {
      message.error(reason instanceof Error ? reason.message : "母本同步失败");
    } finally {
      setBusySceneId(null);
    }
  };

  const promoteTemplate = async () => {
    if (!promoteRow || !promoteName.trim()) return;
    const client = getConnectedGuardClient();
    if (!client) return message.error("平台连接尚未就绪");
    setBusySceneId(promoteRow.topologyId);
    try {
      const result = await client.requestJson<{ title?: string }>(
        "POST",
        `/api/ai-studio/topologies/${encodeURIComponent(promoteRow.topologyId)}/promote-template`,
        { title: promoteName.trim(), description: promoteDescription.trim() },
      );
      setPromoteRow(null);
      message.success(`已保存新母本「${result.title || promoteName.trim()}」`);
    } catch (reason) {
      message.error(reason instanceof Error ? reason.message : "保存母本失败");
    } finally {
      setBusySceneId(null);
    }
  };

  const title = customer?.name || "项目空间";

  return (
    <EntryChrome crumbs={<Link to={routes.selectCustomer}>项目列表</Link>}>
      <BindingOverviewDialog open={overviewOpen} rows={result?.rows ?? []} onClose={() => setOverviewOpen(false)} />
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
              <div className={styles.titleLine}>
                <Link className={styles.backButton} to={routes.selectCustomer}>返回项目列表</Link>
                <h1>{title}</h1>
              </div>
              <p>项目大屏管理 · 运行查看、设计编辑和默认首页设置</p>
            </div>
            <div className={styles.headActions}>
              <button type="button" className={styles.secondary} data-testid="open-binding-overview" disabled={!result?.rows.length} onClick={() => setOverviewOpen(true)}>绑定总览</button>
              <button type="button" className={styles.secondary} onClick={() => void openProjectConfig()}>项目配置</button>
              <button type="button" className={styles.primary} onClick={() => setWizardOpen(true)}>新建 3D 大屏</button>
              <button type="button" className={styles.secondary} onClick={() => navigate(`/studio/hmi/create?customerId=${encodeURIComponent(customerId || "")}`)}>新建 2D 大屏</button>
            </div>
          </div>
          {error ? <Alert type="error" showIcon message="场景列表读取失败" description={error} /> : null}
          {!result && !error ? <div className={styles.loading}><Spin /> 正在读取项目空间场景…</div> : null}
          {result && result.rows.length === 0 ? <Empty description={result.sourceError || "该项目还没有可管理的大屏"} /> : null}
          {result && result.rows.length > 0 ? (
            <div className={styles.grid}>
              {result.rows.map((row) => (
                <article className={styles.card} key={row.topologyId}>
                  <div className={styles.cardTop}>
                    <span className={row.screenKind === "2d" ? styles.type2d : styles.type}>{row.screenKind === "2d" ? "二维组态" : "三维孪生"}</span>
                    {defaultSceneId === row.topologyId ? <span className={styles.defaultBadge}>默认首页</span> : null}
                    {row.publishState ? <span className={styles.state}>{row.publishState === "published" ? "已发布" : row.publishState}</span> : null}
                  </div>
                  <h2>{row.name}</h2>
                  <p className={styles.meta}>{row.siteName || "未绑定项目空间"} · {row.rootNames?.join(" / ") || "机房范围"}</p>
                  <div className={styles.assetLine}>
                    {row.screenKind === "2d" ? (
                      <><span className={styles.cosOk}>画布已归档</span><span>{row.viewType || "工艺组态"}</span></>
                    ) : (
                      <><span className={row.modelObjectKey && !row.modelObjectKey.startsWith("builtin-model:") ? styles.cosOk : styles.assetMuted}>
                        {row.modelObjectKey && !row.modelObjectKey.startsWith("builtin-model:") ? "COS 模型已绑定" : row.modelObjectKey ? "内置模型" : "未绑定模型"}
                      </span><span>{row.modelFileName || "模型由场景配置决定"}</span></>
                    )}
                  </div>
                  <div className={styles.actions}>
                    <button type="button" className={styles.run} onClick={() => navigate(row.screenKind === "2d" ? routes.twinHmiRuntime(row.topologyId) : routes.twinRuntime(row.topologyId))}>运行查看</button>
                    <button type="button" className={styles.design} onClick={() => navigate(row.screenKind === "2d" ? routes.studioHmiProject(row.topologyId) : routes.studioEditor(row.topologyId))}>设计编辑</button>
                  </div>
                  <div className={styles.cardFooter}>
                    <button type="button" className={styles.linkButton} disabled={busySceneId === row.topologyId} onClick={() => void setDefault(row)}>
                      {defaultSceneId === row.topologyId ? "已设默认" : "设为默认"}
                    </button>
                    {row.screenKind === "3d" ? <button type="button" className={styles.linkButton} disabled={busySceneId === row.topologyId} onClick={() => void syncTemplate(row)}>同步母本</button> : null}
                    {row.screenKind === "3d" ? <button type="button" className={styles.linkButton} onClick={() => { setPromoteRow(row); setPromoteName(`${row.name}（演进母本）`); setPromoteDescription(""); }}>存为模板</button> : null}
                    <button type="button" className={styles.moreButton} disabled={busySceneId === row.topologyId} onClick={() => void deleteScene(row)}>删除</button>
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
          <Modal
            title={`项目配置 · ${title}`}
            open={projectConfigOpen}
            onCancel={() => setProjectConfigOpen(false)}
            onOk={() => void saveProjectConfig()}
            okText="保存项目配置"
            cancelText="取消"
            confirmLoading={configLoading}
            okButtonProps={{ disabled: !remoteSwitch || !["ON", "OFF"].includes(remoteSwitchValue) }}
          >
            <div className={styles.configBody}>
              <label htmlFor="project-remote-switch">远程操作总开关</label>
              <Select
                id="project-remote-switch"
                value={remoteSwitchValue || undefined}
                loading={configLoading}
                placeholder="授权待核实"
                disabled={!remoteSwitch || configLoading}
                style={{ width: "100%" }}
                options={[{ value: "ON", label: "开启远程操作" }, { value: "OFF", label: "关闭远程操作" }]}
                onChange={setRemoteSwitchValue}
              />
              <p>{remoteSwitch ? "项目空间仍可继续设置独立限制。" : "未核实平台授权或版本，暂不可编辑。"}</p>
            </div>
          </Modal>
          <Modal
            title="保存为场景模板"
            open={Boolean(promoteRow)}
            onCancel={() => setPromoteRow(null)}
            onOk={() => void promoteTemplate()}
            okText="保存母本"
            cancelText="取消"
            confirmLoading={Boolean(promoteRow && busySceneId === promoteRow.topologyId)}
          >
            <div className={styles.configBody}>
              <label htmlFor="promote-template-name">模板名称</label>
              <input id="promote-template-name" className={styles.modalInput} value={promoteName} onChange={(event) => setPromoteName(event.target.value)} />
              <label htmlFor="promote-template-description">模板说明</label>
              <textarea id="promote-template-description" className={styles.modalInput} rows={4} value={promoteDescription} onChange={(event) => setPromoteDescription(event.target.value)} />
            </div>
          </Modal>
        </main>
      </div>
    </EntryChrome>
  );
}
