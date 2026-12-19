import { getConnectedGuardClient, readDefaultSceneDraft } from "@idt/data-adapter";
import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { useAuthSession } from "../../auth/AuthSession";
import { isUsableCustomerId, readLastCustomerId, usableCustomerId } from "../../auth/customer-scope";
import { routes } from "../../constants/routes";
import { Original3dVisualHost } from "../../features/scene-runtime/Original3dVisualHost";
import styles from "./EmptyDefaultScene.module.css";
import { EntryChrome, entryStyles } from "./EntryChrome";

export interface RuntimeScreenItem {
  id: string;
  kind: "3d" | "2d";
  title: string;
  description: string;
  isCampus: boolean;
  siteId?: string;
}

interface RawAssetRow {
  id?: { id?: string } | string;
  name?: string;
  label?: string;
  type?: string;
  additionalInfo?: Record<string, unknown> | null;
}

export function extractAuthorizedRuntimeScreens(rows: RawAssetRow[]): RuntimeScreenItem[] {
  const out: RuntimeScreenItem[] = [];
  for (const row of rows) {
    const rawId = typeof row?.id === "string" ? row.id : row?.id?.id;
    if (!rawId) continue;
    const type = (row.type ?? "").trim();
    const info = (row.additionalInfo ?? {}) as Record<string, unknown>;
    const publishState = typeof info.publishState === "string" ? info.publishState : "";
    if (publishState === "archived") continue;

    if (type === "topology" && info.sceneInstance === true) {
      const title = String(row.label || row.name || "三维数字孪生大屏").trim();
      const baseType = typeof info.baseType === "string" ? info.baseType : "";
      const isCampus = baseType === "campus" || /园区|总览|全院/.test(title);
      out.push({
        id: rawId,
        kind: "3d",
        title,
        description: typeof info.description === "string" && info.description.trim()
          ? info.description.trim()
          : isCampus
            ? "园区级三维数字孪生综合态势总览"
            : "站房级三维数字孪生设备运行监控",
        isCampus,
        siteId: typeof info.siteId === "string" ? info.siteId : undefined,
      });
    } else if (type === "hmi_project") {
      const title = String(row.label || row.name || "二维工艺组态大屏").trim();
      out.push({
        id: rawId,
        kind: "2d",
        title,
        description: typeof info.description === "string" && info.description.trim()
          ? info.description.trim()
          : "二维 SCADA 工艺流程图与实时测点监控",
        isCampus: false,
        siteId: typeof info.siteId === "string" ? info.siteId : undefined,
      });
    }
  }

  return out.sort((a, b) => {
    if (a.isCampus !== b.isCampus) return a.isCampus ? -1 : 1;
    if (a.kind !== b.kind) return a.kind === "3d" ? -1 : 1;
    return a.title.localeCompare(b.title, "zh-CN");
  });
}

export function extractSiteLabels(rows: RawAssetRow[]): string[] {
  const names: string[] = [];
  for (const row of rows) {
    if ((row.type ?? "").trim() !== "项目空间") continue;
    const display = String(row.label || row.name || "").trim();
    if (display && !names.includes(display)) {
      names.push(display);
    }
  }
  return names;
}

export function DefaultRuntimePage() {
  const { role, customerId: sessionCustomerId } = useAuthSession();
  const [searchParams] = useSearchParams();
  const explicitSceneId = searchParams.get("sceneId")?.trim() || "";
  const explicitHmiId = searchParams.get("hmiId")?.trim() || "";

  const effectiveCustomerId = useMemo(
    () => usableCustomerId(sessionCustomerId) ?? usableCustomerId(readLastCustomerId()) ?? "",
    [sessionCustomerId],
  );

  const [loading, setLoading] = useState<boolean>(() => !explicitSceneId && !explicitHmiId);
  const [screens, setScreens] = useState<RuntimeScreenItem[]>([]);
  const [siteNames, setSiteNames] = useState<string[]>([]);
  const [customerTitle, setCustomerTitle] = useState<string>("");
  const [preferredId, setPreferredId] = useState<string>("");

  useEffect(() => {
    if (explicitSceneId || explicitHmiId) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    let retryTimer = 0;
    let attempts = 0;

    const load = async () => {
      const client = getConnectedGuardClient();
      if (!client) {
        attempts += 1;
        if (attempts <= 24 && !cancelled) {
          retryTimer = window.setTimeout(() => void load(), 250);
        } else if (!cancelled) {
          setLoading(false);
        }
        return;
      }

      try {
        const state = client.getState();
        const cid =
          usableCustomerId(effectiveCustomerId) ??
          usableCustomerId(state.customerId) ??
          "";

        let assetRows: RawAssetRow[] = [];
        let custDefaultId = "";
        if (isUsableCustomerId(cid)) {
          const [assetsResp, custResp, defaultSceneResp] = await Promise.all([
            client
              .requestJson<{ data?: RawAssetRow[] }>(
                "GET",
                `/api/customer/${cid}/assets?pageSize=200&page=0`,
              )
              .catch(() => ({ data: [] as RawAssetRow[] })),
            client
              .requestJson<{ title?: string; name?: string; additionalInfo?: Record<string, unknown> }>(
                "GET",
                `/api/customer/${cid}`,
              )
              .catch(() => null),
            client
              .requestJson<{ topologyId?: string; defaultSceneId?: string }>(
                "GET",
                `/api/energy/customers/${cid}/default-scene`,
              )
              .catch(() => null),
          ]);
          assetRows = Array.isArray(assetsResp?.data) ? assetsResp.data : [];
          if (defaultSceneResp) {
            const rawDef = String(
              defaultSceneResp.topologyId || defaultSceneResp.defaultSceneId || "",
            ).trim();
            if (rawDef) custDefaultId = rawDef;
          }
          if (custResp) {
            setCustomerTitle(String(custResp.title || custResp.name || "").trim());
            const ai = custResp.additionalInfo ?? {};
            if (!custDefaultId && typeof ai.defaultSceneId === "string") {
              custDefaultId = ai.defaultSceneId.trim();
            }
          }
          if (!custDefaultId) {
            const localDraft = readDefaultSceneDraft(cid);
            if (localDraft?.topologyId) {
              custDefaultId = localDraft.topologyId;
            }
          }
        } else {
          // CUSTOMER_USER 的 customerId 可能因旧会话缺失。此时仍必须使用
          // ThingsBoard 的用户范围资产接口，不能退回 tenant/assets，否则会被
          // 正确的租户权限拦截为 403。
          const userScopedAssets = role === "customer";
          const assetEndpoint = userScopedAssets ? "/api/user/assets" : "/api/tenant/assets";
          const [topoResp, hmiResp] = await Promise.all([
            client
              .requestJson<{ data?: RawAssetRow[] }>(
                "GET",
                `${assetEndpoint}?pageSize=100&page=0&type=topology`,
              )
              .catch(() => ({ data: [] as RawAssetRow[] })),
            client
              .requestJson<{ data?: RawAssetRow[] }>(
                "GET",
                `${assetEndpoint}?pageSize=100&page=0&type=hmi_project`,
              )
              .catch(() => ({ data: [] as RawAssetRow[] })),
          ]);
          assetRows = [
            ...(Array.isArray(topoResp?.data) ? topoResp.data : []),
            ...(Array.isArray(hmiResp?.data) ? hmiResp.data : []),
          ];
        }

        if (cancelled) return;
        const parsedScreens = extractAuthorizedRuntimeScreens(assetRows);
        const parsedSites = extractSiteLabels(assetRows);
        setScreens(parsedScreens);
        setSiteNames(parsedSites);
        if (custDefaultId && parsedScreens.some((s) => s.id === custDefaultId)) {
          setPreferredId(custDefaultId);
        } else if (custDefaultId && parsedScreens.length === 0) {
          setPreferredId(custDefaultId);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void load();
    return () => {
      cancelled = true;
      window.clearTimeout(retryTimer);
    };
  }, [effectiveCustomerId, explicitHmiId, explicitSceneId, role]);

  if (explicitHmiId) {
    return <Navigate to={routes.twinHmiRuntime(explicitHmiId)} replace />;
  }

  if (explicitSceneId) {
    return <Original3dVisualHost mode="runtime" sceneId={explicitSceneId} />;
  }

  if (loading) {
    return (
      <EntryChrome crumbs={<b>项目空间组态大屏</b>} brandTo={routes.runtime}>
        <div className={styles.empty}>
          <div className={styles.card}>
            <h1>正在加载项目空间组态大屏…</h1>
            <p>正在同步所属企业的三维数字孪生与二维工艺组态授权资源，请稍候。</p>
          </div>
        </div>
      </EntryChrome>
    );
  }

  // 废弃旧选屏画廊页（含 ?pick=1）：始终优先进入项目配置的默认大屏，否则自动进入首个可用大屏。
  const autoTarget =
    (preferredId ? screens.find((s) => s.id === preferredId) : undefined) ?? screens[0];

  if (autoTarget) {
    if (autoTarget.kind === "2d") {
      return <Navigate to={routes.twinHmiRuntime(autoTarget.id)} replace />;
    }
    return <Original3dVisualHost mode="runtime" sceneId={autoTarget.id} />;
  }

  if (preferredId) {
    return <Original3dVisualHost mode="runtime" sceneId={preferredId} />;
  }

  return (
    <EntryChrome
      crumbs={
        <span>
          {customerTitle ? `${customerTitle} · ` : ""}
          <b>项目空间组态大屏</b>
        </span>
      }
      brandTo={routes.runtime}
    >
      <div className={styles.empty}>
        <div className={styles.card} style={{ width: "min(500px, calc(100% - 48px))" }}>
          <h1>当前项目暂未发布组态监控大屏</h1>
          <p style={{ lineHeight: 1.65 }}>
            {siteNames.length > 0
              ? `已关联项目空间「${siteNames.join("、")}」，但尚未发布对应的 3D 数字孪生或 2D 工艺组态画面。`
              : "当前账号名下尚未发布 3D 数字孪生或 2D 工艺组态画面。"}
            请联系平台运维管理员在《组态大屏工坊》完成场景模型与设备测点绑定发布后，即可在此实时查看。
          </p>
          <div className={styles.actions}>
            <a
              className={entryStyles.ghost}
              href="/home"
              style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }}
            >
              返回能耗工作台
            </a>
            {role === "tenant" ? (
              <Link
                className={entryStyles.ghost}
                to={routes.selectCustomer}
                style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }}
              >
                前往组态大屏工坊
              </Link>
            ) : null}
          </div>
        </div>
      </div>
    </EntryChrome>
  );
}
