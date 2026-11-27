import { Modal, message } from "antd";
import {
  getSceneTemplateApi,
  getTopologyApi,
  type SceneTemplateCard,
  SCENE_ROOT_ISSUE_LABELS,
  getConnectedGuardClient,
  listPlatformCustomers,
  resolveDefaultScene,
  saveDefaultScene,
} from "@idt/data-adapter";
import { useEffect, useState } from "react";
import { Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { isUsableCustomerId, writeLastCustomerId } from "../../auth/customer-scope";
import { routes } from "../../constants/routes";
import { CreateSceneWizard } from "../../features/scene-editor/CreateSceneWizard";
import { clearVisitedSceneMark, writePendingSciFiWarp } from "../../features/scene-runtime/SciFiSceneTransition";
import { SX5H_CAMPUS_INSTANCE_ID, SX5H_CHILLER_INSTANCE_ID } from "../../services/scene/baseline-customer-scenes";
import { fetchRemoteTransitionConfig, readCachedTransitionConfig } from "../../services/transition/transition-registry";
import {
  defaultSceneBanner,
  emptySceneListMessage,
  listCustomerScenes,
  type CustomerSceneListResult,
  type CustomerSceneRow,
} from "../../services/scene/customer-scenes";
import { listLocalScenesForCustomer, openSceneKey, resolveTopologyIdFromLegacyScene } from "../../services/scene/sceneService";
import { visibleSceneLabel } from "../../services/scene/scene-label";
import { db } from "../../services/storage/db";
import { CustomerTrail } from "./CustomerTrail";
import { EntryChrome, entryStyles as styles } from "./EntryChrome";
import { LoadingTimeout, useLoadTimeout } from "./LoadingTimeout";

export function CustomerScenesPage() {
  const { customerId = "" } = useParams();
  const nav = useNavigate();
  const [customerName, setCustomerName] = useState("");
  const [unknownCustomer, setUnknownCustomer] = useState(false);
  const [rows, setRows] = useState<CustomerSceneRow[]>([]);
  const [listResult, setListResult] = useState<CustomerSceneListResult | null>(null);
  const [defaultId, setDefaultId] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const templateIdParam = searchParams.get("templateId");
  const [sourceTemplate, setSourceTemplate] = useState<SceneTemplateCard | null>(null);
  const [loading, setLoading] = useState(true);

  const usable = isUsableCustomerId(customerId);
  const timedOut = useLoadTimeout(usable && loading);

  const refresh = async () => {
    if (!isUsableCustomerId(customerId)) return;
    setLoading(true);
    let nextRows: CustomerSceneRow[] = [];
    try {
      const list = await listCustomerScenes(customerId);
      nextRows = list.rows;
      setRows(list.rows);
      setListResult(list);
      setError(null);
    } catch (err) {
      setRows([]);
      setListResult(null);
      setError(err instanceof Error && err.message ? err.message : "无法读取该客户的场景");
    }
    const docs = await listLocalScenesForCustomer(customerId);
    const pointer = await resolveDefaultScene(
      getConnectedGuardClient(),
      customerId,
      (sceneId) => resolveTopologyIdFromLegacyScene(docs, sceneId),
    );
    let resolvedDefault = pointer.topologyId || undefined;
    if (nextRows.length > 0 && (!resolvedDefault || !nextRows.some((r) => r.topologyId === resolvedDefault))) {
      const preferred =
        nextRows.find((r) => r.topologyId === SX5H_CAMPUS_INSTANCE_ID)?.topologyId ?? nextRows[0]!.topologyId;
      resolvedDefault = preferred;
      await saveDefaultScene(getConnectedGuardClient(), customerId, preferred).catch(() => undefined);
    }
    setDefaultId(resolvedDefault);
    setLoading(false);
  };

  useEffect(() => {
    if (!templateIdParam || !isUsableCustomerId(customerId)) return;
    let cancelled = false;
    void (async () => {
      try {
        const card = await getSceneTemplateApi().get(templateIdParam);
        if (cancelled) return;
        setSourceTemplate(card);
        setWizardOpen(true);
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error && err.message ? err.message : "模板不存在或已被删除");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [templateIdParam, customerId]);

  useEffect(() => {
    void fetchRemoteTransitionConfig();
    if (!isUsableCustomerId(customerId)) return;
    void refresh();
    const client = getConnectedGuardClient();
    if (!client) return;
    void listPlatformCustomers(client)
      .then((list) => {
        const hit = list.find((row) => row.id === customerId);
        if (hit) {
          setCustomerName(hit.name);
          setUnknownCustomer(false);
          writeLastCustomerId(customerId);
        } else {
          setCustomerName("");
          setUnknownCustomer(true);
        }
      })
      .catch(() => undefined);
  }, [customerId]);

  const setDefault = async (topologyId: string) => {
    try {
      const pointer = await saveDefaultScene(getConnectedGuardClient(), customerId, topologyId);
      setDefaultId(pointer.topologyId || topologyId);
      setError(null);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "无法指定默认场景");
    }
  };

  const removeScene = (row: CustomerSceneRow) => {
    const label = visibleSceneLabel(row.name, row.rootNames, row.topologyId);
    Modal.confirm({
      title: `删除场景「${label}」？`,
      content: "删除后将同步清理平台三维拓扑实例与浏览器本地缓存。",
      okText: "删除",
      okButtonProps: { danger: true },
      cancelText: "取消",
      onOk: async () => {
        try {
          if (getConnectedGuardClient()) {
            await getTopologyApi().delete(row.topologyId).catch(() => undefined);
          }
          const allLocal = await db.scenes.toArray();
          for (const doc of allLocal) {
            if (doc.platform?.topologyId === row.topologyId || doc.scene.id === row.topologyId) {
              await db.scenes.delete(doc.scene.id);
            }
          }
          message.success(`已删除场景「${label}」`);
          await refresh();
        } catch (err) {
          message.error(err instanceof Error && err.message ? err.message : "删除场景失败");
        }
      },
    });
  };

  if (!usable) {
    return <Navigate to={routes.selectCustomer} replace />;
  }

  if (timedOut && loading) {
    return <LoadingTimeout backTo={routes.selectCustomer} customerName={customerName} />;
  }

  const emptyText = unknownCustomer
    ? "名单里没有这个客户，或还没有挂靠到你可见的客户。"
    : emptySceneListMessage(listResult ?? { rows, stats: { customerTotal: 0, sceneTotal: 0, twoDTotal: 0, otherSceneTotal: 0 } });
  const defaultRow = rows.find((row) => row.topologyId === defaultId);
  const defaultNote = defaultSceneBanner({
    defaultId,
    defaultName: defaultId ? visibleSceneLabel(defaultRow?.name, defaultRow?.rootNames, defaultId) : undefined,
  });

  return (
    <EntryChrome
      crumbs={<CustomerTrail customerName={customerName} current="场景管理" />}
      brandTo={routes.selectCustomer}
    >
      <div className={styles.main}>
        <div className={styles.pageHead}>
          <div>
            <h1>场景管理</h1>
            <p className={styles.sub}>
              纯净保留「第五人民医院 · 院区冷热源总览」与「风冷热泵冷热机柜组」两套 GLB 三维孪生大屏，支持科技感转场下钻与删除管理。
            </p>
            <div className={styles.draft}>{defaultNote}</div>
          </div>
          <button type="button" className={styles.primary} onClick={() => setWizardOpen(true)}>
            新建场景
          </button>
        </div>
        {error ? <div className={styles.error}>{error}</div> : null}
        {listResult?.sourceError && !error ? <div className={styles.error}>{listResult.sourceError}</div> : null}
        <div className={styles.grid}>
          {rows.map((row) => {
            const isDefault = row.topologyId === defaultId;
            const localDraft = row.mark.kind === "local-draft";
            const label = visibleSceneLabel(row.name, row.rootNames, row.topologyId);
            const isChiller =
              row.topologyId === SX5H_CHILLER_INSTANCE_ID ||
              (/机柜|机组|热泵/i.test(label) && !/院区总览/i.test(label));
            return (
              <article key={row.topologyId} className={styles.tile}>
                <div className={styles.thumb}>
                  {isChiller
                    ? "GLB 三维机理场景 · 9模块冷热机柜组 (hmi-scene/1)"
                    : "GLB 全院区建筑与供回水管网三维场景"}
                </div>
                <div className={styles.titleRow}>
                  <h2 className={styles.tileTitle}>{label}</h2>
                  <span className={styles.tag}>{isChiller ? "HMI-GLB" : "GLB"}</span>
                  {isDefault ? <span className={styles.tag}>默认</span> : null}
                  {localDraft ? <span className={styles.tag}>{row.mark.label}</span> : null}
                  {row.rootIssue !== "none" ? (
                    <span className={styles.tag} title="一个场景应绑定且仅绑定一个资产；存量场景需要进入设计重新选择">
                      {SCENE_ROOT_ISSUE_LABELS[row.rootIssue]}
                    </span>
                  ) : null}
                </div>
                <div className={styles.tileMeta}>
                  <span>场站 {row.siteName || "—"}</span>
                  <span>分组 {row.rootNames?.filter((item) => item && item !== row.topologyId).join("、") || "—"}</span>
                  <span>模板 {row.packVersion || "—"}</span>
                </div>
                <div className={styles.tileActions}>
                  <button
                    type="button"
                    className={styles.link}
                    onClick={() => {
                      const cfg = readCachedTransitionConfig();
                      if (cfg.enabled && cfg.triggerOnInitialEnter) {
                        clearVisitedSceneMark(row.topologyId);
                        writePendingSciFiWarp({
                          fromTopologyId: "",
                          toTopologyId: row.topologyId,
                          targetName: label,
                          direction: "drilldown",
                        });
                      }
                      nav(routes.twinRuntime(row.topologyId));
                    }}
                  >
                    打开
                  </button>
                  <button
                    type="button"
                    className={styles.link}
                    onClick={() => {
                      const cfg = readCachedTransitionConfig();
                      if (cfg.enabled && cfg.triggerOnInitialEnter) {
                        clearVisitedSceneMark(row.topologyId);
                        writePendingSciFiWarp({
                          fromTopologyId: "",
                          toTopologyId: row.topologyId,
                          targetName: `${label} · 三维设计态`,
                          direction: "drilldown",
                        });
                      }
                      nav(routes.studioEditor(row.topologyId));
                    }}
                  >
                    进入设计
                  </button>
                  {!isDefault ? (
                    <button type="button" className={styles.link} onClick={() => void setDefault(row.topologyId)}>
                      设为默认
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className={styles.link}
                    data-testid={`delete-scene-${row.topologyId}`}
                    onClick={() => removeScene(row)}
                  >
                    删除
                  </button>
                </div>
              </article>
            );
          })}
          {rows.length === 0 && !loading ? <div className={styles.emptyPane}>{emptyText}</div> : null}
        </div>
        <CreateSceneWizard
          open={wizardOpen}
          customerId={customerId}
          template={sourceTemplate}
          onCancel={() => {
            setWizardOpen(false);
            setSourceTemplate(null);
            if (templateIdParam) {
              const next = new URLSearchParams(searchParams);
              next.delete("templateId");
              setSearchParams(next, { replace: true });
            }
          }}
          onCreated={(doc) => {
            setWizardOpen(false);
            setSourceTemplate(null);
            if (templateIdParam) {
              const next = new URLSearchParams(searchParams);
              next.delete("templateId");
              setSearchParams(next, { replace: true });
            }
            void refresh();
            const id = openSceneKey(doc);
            if (id) nav(routes.studioEditor(id));
          }}
        />
      </div>
    </EntryChrome>
  );
}
