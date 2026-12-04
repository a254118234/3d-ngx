import { useCallback, useEffect, useState } from "react";
import {
  studioApi,
  type AuthHeadersConfig,
  type DashboardSummary,
  type LoginSession,
  type SceneCatalogItem,
  type TenantCustomerCard,
  type TenantSettings,
} from "../core/vfsClient";
import { SceneTransitionSettingsPanel } from "../features/settings/SceneTransitionSettingsPanel";

interface StudioLoginGateProps {
  onAuthenticated: (session: LoginSession) => void;
}

export function StudioLoginGate({ onAuthenticated }: StudioLoginGateProps) {
  const [username, setUsername] = useState("zh");
  const [password, setPassword] = useState("123456");
  const [busy, setBusy] = useState(false);
  const [errMsg, setErrMsg] = useState("");

  const submitLogin = async (u: string, p: string) => {
    setBusy(true);
    setErrMsg("");
    try {
      const session = await studioApi.login(u.trim(), p);
      onAuthenticated(session);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 999,
        background: "radial-gradient(circle at 30% 20%, #0f2547 0%, #020617 70%)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 20,
      }}
    >
      <div
        style={{
          width: 452,
          maxWidth: "100%",
          background: "rgba(15, 23, 42, 0.92)",
          border: "1px solid rgba(56, 189, 248, 0.3)",
          borderRadius: 14,
          padding: 28,
          boxShadow: "0 24px 64px rgba(0, 0, 0, 0.55)",
          display: "flex",
          flexDirection: "column",
          gap: 14,
          color: "#f8fafc",
        }}
      >
        <div>
          <div style={{ fontSize: 20, fontWeight: 700 }}>3D-NGX 数字孪生大屏平台</div>
          <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 4, lineHeight: 1.5 }}>
            声明式基线模板 + 语义角色拓扑绑定 + AI 双轨构建（L1 JSON Patch &amp; L2 隔离沙箱微件）。
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="用户名（zh / kh）"
            style={{ padding: "10px 12px", background: "#020617", border: "1px solid #334155", borderRadius: 8, color: "#f8fafc" }}
          />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void submitLogin(username, password);
            }}
            placeholder="密码（123456）"
            style={{ padding: "10px 12px", background: "#020617", border: "1px solid #334155", borderRadius: 8, color: "#f8fafc" }}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => void submitLogin(username, password)}
            style={{
              padding: 10,
              background: "linear-gradient(90deg, #0284c7, #2563eb)",
              color: "#fff",
              fontWeight: 600,
              fontSize: 14,
              border: "none",
              borderRadius: 8,
              cursor: "pointer",
            }}
          >
            {busy ? "登录中..." : "登录"}
          </button>
          {errMsg && <div style={{ fontSize: 12, color: "#f87171" }}>{errMsg}</div>}
        </div>

        <div style={{ borderTop: "1px solid #1e293b", paddingTop: 12, display: "flex", flexDirection: "column", gap: 8 }}>
          {[
            { u: "zh", p: "123456", title: "租户管理员（双 GLB 模板库 · 22 款微件库 · AI 双轨构建）", sub: "管理山西省第五人民医院院区总览与风冷热泵冷热机柜组", color: "#4ade80" },
            { u: "kh", p: "123456", title: "客户账号：山西省第五人民医院（院区冷热源 + 冷热机柜组）", sub: "纯 GLB 科技感转场 · HMI Schema 状态动作绑定", color: "#38bdf8" },
          ].map((acct) => (
            <button
              key={acct.u}
              type="button"
              onClick={() => {
                setUsername(acct.u);
                setPassword(acct.p);
                void submitLogin(acct.u, acct.p);
              }}
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                padding: "9px 12px",
                borderRadius: 8,
                background: "rgba(30, 41, 59, 0.7)",
                border: "1px solid #334155",
                cursor: "pointer",
                textAlign: "left",
                color: "#f8fafc",
              }}
            >
              <div>
                <div style={{ fontWeight: 600, color: acct.color, fontSize: 12 }}>{acct.title}</div>
                <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 2 }}>{acct.sub}</div>
              </div>
              <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 4, background: "#0f172a", border: "1px solid #334155", color: "#cbd5e1" }}>
                {acct.u} / {acct.p}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

type ConsoleTab = "customers" | "customer-dashboards" | "templates" | "settings";

/*
 * 「运营配置」子页共用的样式。
 * 写成常量而不是在 JSX 里重复内联对象：三块表单字段多，
 * 重复内联很容易改一处漏两处（比如输入框背景不一致）。
 */
const CONFIG_CARD: React.CSSProperties = {
  maxWidth: 560,
  background: "#0f172a",
  border: "1px solid #1e293b",
  borderRadius: 12,
  padding: 20,
  display: "flex",
  flexDirection: "column",
  gap: 12,
};
const CONFIG_HINT: React.CSSProperties = {
  fontSize: 11,
  color: "#94a3b8",
  margin: 0,
  lineHeight: 1.6,
};
const CONFIG_FIELD: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 4 };
const CONFIG_LABEL: React.CSSProperties = { fontSize: 11, color: "#94a3b8" };
const CONFIG_INPUT: React.CSSProperties = {
  width: "100%",
  padding: "8px 10px",
  background: "#020617",
  border: "1px solid #334155",
  borderRadius: 6,
  color: "#f8fafc",
  fontSize: 13,
};
const CONFIG_SAVE: React.CSSProperties = {
  alignSelf: "flex-start",
  marginTop: 4,
  background: "#16a34a",
  color: "#fff",
  border: "none",
  borderRadius: 6,
  padding: "8px 20px",
  fontWeight: 600,
  cursor: "pointer",
};

interface TenantConsolePanelProps {
  auth: AuthHeadersConfig;
  displayName: string;
  initialCustomerId?: string | null;
  onEnterDashboard: (dashboardId: string, openAiDrawer?: boolean) => void;
  onLogout: () => void;
}

export function TenantConsolePanel({
  auth,
  displayName,
  initialCustomerId = null,
  onEnterDashboard,
  onLogout,
}: TenantConsolePanelProps) {
  const [tab, setTab] = useState<ConsoleTab>(initialCustomerId ? "customer-dashboards" : "customers");
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(initialCustomerId);
  const [customers, setCustomers] = useState<TenantCustomerCard[]>([]);
  const [dashboards, setDashboards] = useState<DashboardSummary[]>([]);
  const [sceneCatalog, setSceneCatalog] = useState<SceneCatalogItem[]>([]);
  const [settings, setSettings] = useState<TenantSettings>({
    llm_provider: "deepseek",
    llm_base_url: "https://api.deepseek.com/v1",
    llm_api_key: "",
    llm_model: "deepseek-chat",
    weather_provider: "qweather",
    qweather_enabled: true,
    qweather_api_host: "https://devapi.qweather.com",
    qweather_api_key: "",
  });
  /*
   * 「运营配置」内部的子菜单。
   * 原来是一整页堆在一起（过场动画 + 大模型），加上气象就是三块，
   * 全铺开太长且容易漏改，所以拆成三个子页。
   */
  const [configTab, setConfigTab] = useState<"transition" | "llm" | "weather">("transition");
  const [notice, setNotice] = useState<string>("");

  // Create Wizard modal state
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizTitle, setWizTitle] = useState("");
  const [wizCustomerId, setWizCustomerId] = useState("customer-001");
  const [wizTemplateId, setWizTemplateId] = useState("tpl-sx5h-campus");
  const [wizSiteId, setWizSiteId] = useState("");
  const [wizRegionId, setWizRegionId] = useState("");
  const [wizSceneId, setWizSceneId] = useState("");

  const refreshAll = useCallback(async () => {
    const [custRes, dashRes, sceneRes, cfgRes] = await Promise.allSettled([
      studioApi.listTenantCustomers(auth),
      studioApi.listDashboards(auth),
      studioApi.listSceneCatalog(auth),
      studioApi.getTenantSettings(auth),
    ]);
    if (custRes.status === "fulfilled") setCustomers(custRes.value);
    if (dashRes.status === "fulfilled") setDashboards(dashRes.value);
    if (sceneRes.status === "fulfilled") setSceneCatalog(sceneRes.value);
    if (cfgRes.status === "fulfilled") setSettings(cfgRes.value);
    if (custRes.status === "rejected" && dashRes.status === "rejected") {
      const reason = custRes.reason instanceof Error ? custRes.reason.message : String(custRes.reason);
      setNotice(`加载失败：${reason}`);
    } else {
      setNotice("");
    }
  }, [auth]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const templates = dashboards.filter((d) => d.kind === "template" || d.readonly);
  const activeCustomer = customers.find((c) => c.id === selectedCustomerId) ?? customers[0];

  const openWizard = (prefillCustomerId?: string, prefillTemplateId?: string) => {
    const cid = prefillCustomerId ?? activeCustomer?.id ?? customers[0]?.id ?? "customer-001";
    const cust = customers.find((c) => c.id === cid) ?? customers[0];
    const firstSite = cust?.sites[0];
    const firstReg = firstSite?.regions[0];
    const tplId = prefillTemplateId ?? templates[0]?.id ?? "tpl-sx5h-campus";
    setWizCustomerId(cid);
    setWizTemplateId(tplId);
    setWizSiteId(firstSite?.id ?? "");
    setWizRegionId(firstReg?.id ?? firstSite?.id ?? "");
    setWizSceneId(firstReg?.defaultSceneId ?? sceneCatalog[0]?.id ?? "scene-sx5h-campus");
    setWizTitle("");
    setWizardOpen(true);
  };

  const wizCustomer = customers.find((c) => c.id === wizCustomerId);
  const wizSites = wizCustomer?.sites ?? [];
  const wizSite = wizSites.find((s) => s.id === wizSiteId) ?? wizSites[0];
  const wizRegions = wizSite?.regions ?? [];

  const handleConfirmCreate = async () => {
    if (!wizTitle.trim()) {
      setNotice("请输入大屏名称");
      return;
    }
    const chosenReg = wizRegions.find((r) => r.id === wizRegionId) ?? wizRegions[0];
    const created = await studioApi.createCustomerDashboard(
      {
        customer_id: wizCustomerId,
        template_id: wizTemplateId,
        title: wizTitle.trim(),
        site_id: wizSite?.id ?? "",
        site_name: wizSite?.name ?? "默认场站",
        root_asset_id: chosenReg?.id ?? wizSite?.id ?? "",
        region: chosenReg?.regionLabel ?? "全区总览",
        active_scene_id: wizSceneId || sceneCatalog[0]?.id || "scene-sx5h-campus",
      },
      auth,
    );
    setWizardOpen(false);
    onEnterDashboard(created.id, true);
  };

  const handleSaveSettings = async () => {
    /*
     * 必须捕获：`updateTenantSettings` 现在会因「拿不到真实租户 id」而抛错，
     * 不捕获就是 unhandled rejection —— 用户点了保存，界面没任何反馈。
     */
    try {
      await studioApi.updateTenantSettings(settings, auth);
      setNotice("✓ 运营配置已保存到平台（TENANT / SERVER_SCOPE）");
    } catch (error) {
      setNotice(`✗ 保存失败：${error instanceof Error ? error.message : String(error)}`);
    }
  };

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 60, background: "#020617", display: "flex", color: "#f8fafc" }}>
      {/* Left 3-Menu Sidebar */}
      <aside
        style={{
          width: 220,
          background: "#0b1324",
          borderRight: "1px solid #1e293b",
          padding: "20px 14px",
          display: "flex",
          flexDirection: "column",
          gap: 6,
        }}
      >
        <div style={{ fontSize: 16, fontWeight: 700, color: "#38bdf8", marginBottom: 14 }}>3D-NGX 租户控制台</div>
        {[
          { key: "customers" as const, label: "🏢 客户管理", active: tab === "customers" || tab === "customer-dashboards" },
          { key: "templates" as const, label: "📦 模板库", active: tab === "templates" },
          { key: "settings" as const, label: "⚙ 运营配置", active: tab === "settings" },
        ].map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key)}
            style={{
              width: "100%",
              textAlign: "left",
              padding: "10px 12px",
              borderRadius: 8,
              background: item.active ? "rgba(2, 132, 199, 0.25)" : "transparent",
              color: item.active ? "#38bdf8" : "#cbd5e1",
              border: item.active ? "1px solid rgba(56, 189, 248, 0.35)" : "1px solid transparent",
              fontSize: 13,
              fontWeight: 500,
              cursor: "pointer",
            }}
          >
            {item.label}
          </button>
        ))}

        <div style={{ marginTop: "auto", borderTop: "1px solid #1e293b", paddingTop: 12, display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ fontSize: 12, color: "#94a3b8" }}>{displayName}</div>
          <button
            type="button"
            onClick={onLogout}
            style={{ background: "#334155", color: "#f8fafc", border: "none", borderRadius: 6, padding: "6px 10px", cursor: "pointer" }}
          >
            退出登录
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main style={{ flex: 1, padding: "26px 32px", overflowY: "auto" }}>
        {notice && (
          <div style={{ marginBottom: 14, padding: "8px 14px", borderRadius: 8, background: "rgba(14,165,233,0.14)", border: "1px solid rgba(56,189,248,0.3)", color: "#7dd3fc", fontSize: 12 }}>
            {notice}
          </div>
        )}

        {tab === "customers" && (
          <section>
            <div style={{ marginBottom: 20 }}>
              <h2 style={{ fontSize: 20, margin: 0 }}>客户列表</h2>
              <p style={{ fontSize: 12, color: "#94a3b8", marginTop: 4 }}>
                点击任意客户进入其可视化大屏管理；新建大屏时自动按该客户场站与子资产拓扑匹配语义角色。
              </p>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(290px, 1fr))", gap: 16 }}>
              {customers.map((c) => {
                const totalDevs = c.sites.reduce((acc, s) => acc + s.deviceCount, 0);
                return (
                  <div
                    key={c.id}
                    onClick={() => {
                      setSelectedCustomerId(c.id);
                      setTab("customer-dashboards");
                    }}
                    style={{
                      background: "#0f172a",
                      border: "1px solid #1e293b",
                      borderRadius: 12,
                      padding: 16,
                      cursor: "pointer",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 4, border: "1px solid #0284c7", color: "#38bdf8" }}>
                        🏢 {c.industry}
                      </span>
                      <span style={{ fontSize: 12, color: "#94a3b8" }}>{c.dashboard_count} 个大屏</span>
                    </div>
                    <div style={{ fontSize: 16, fontWeight: 700, margin: "10px 0 6px" }}>{c.title}</div>
                    <div style={{ fontSize: 12, color: "#94a3b8" }}>
                      默认首页：<strong style={{ color: "#cbd5e1" }}>{c.default_dashboard_title ?? "未设定"}</strong>
                    </div>
                    <div style={{ fontSize: 11, color: "#64748b", marginTop: 6 }}>
                      场站 {c.sites.length} 个 · 纳管设备 {totalDevs} 台 · 点击管理大屏 →
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {tab === "customer-dashboards" && activeCustomer && (
          <section>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <button
                  type="button"
                  onClick={() => setTab("customers")}
                  style={{ background: "#1e293b", color: "#f8fafc", border: "1px solid #334155", borderRadius: 6, padding: "6px 12px", cursor: "pointer" }}
                >
                  ← 返回客户列表
                </button>
                <h2 style={{ fontSize: 20, margin: 0 }}>{activeCustomer.title} · 可视化大屏管理</h2>
              </div>
              <button
                type="button"
                onClick={() => openWizard(activeCustomer.id)}
                style={{ background: "#7c3aed", color: "#fff", border: "none", borderRadius: 8, padding: "8px 16px", fontWeight: 600, cursor: "pointer" }}
              >
                + 新建大屏
              </button>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(290px, 1fr))", gap: 16 }}>
              {dashboards
                .filter((d) => d.kind === "instance" && d.customer_id === activeCustomer.id)
                .map((d) => {
                  const isDef = activeCustomer.default_dashboard_id === d.id;
                  return (
                    <div
                      key={d.id}
                      style={{
                        background: "#0f172a",
                        border: `1px solid ${isDef ? "#0284c7" : "#1e293b"}`,
                        borderRadius: 12,
                        padding: 16,
                        display: "flex",
                        flexDirection: "column",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <span
                          style={{
                            fontSize: 11,
                            padding: "2px 8px",
                            borderRadius: 4,
                            border: `1px solid ${isDef ? "#d97706" : "#334155"}`,
                            color: isDef ? "#fbbf24" : "#94a3b8",
                          }}
                        >
                          {isDef ? "⭐ 客户默认首页" : "实例大屏"}
                        </span>
                        <span style={{ fontSize: 11, color: "#64748b" }}>v{d.revision}</span>
                      </div>
                      <div style={{ fontSize: 15, fontWeight: 700, margin: "10px 0 6px" }}>{d.title}</div>
                      <div style={{ fontSize: 11, color: "#94a3b8", flex: 1 }}>来源模板：{d.source_template_id ?? "--"}</div>
                      <div style={{ display: "flex", gap: 6, marginTop: 12 }}>
                        <button
                          type="button"
                          onClick={() => onEnterDashboard(d.id, false)}
                          style={{ flex: 1, background: "#7c3aed", color: "#fff", border: "none", borderRadius: 6, padding: "6px 10px", cursor: "pointer" }}
                        >
                          ✨ 进入设计
                        </button>
                        {!isDef && (
                          <button
                            type="button"
                            onClick={() =>
                              void studioApi.setCustomerDefaultDashboard(activeCustomer.id, d.id, auth).then(() => refreshAll())
                            }
                            style={{ background: "#1e293b", color: "#e2e8f0", border: "1px solid #334155", borderRadius: 6, padding: "6px 10px", cursor: "pointer" }}
                          >
                            设为默认
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void studioApi.deleteDashboard(d.id, auth).then(() => refreshAll())}
                          style={{ background: "#dc2626", color: "#fff", border: "none", borderRadius: 6, padding: "6px 10px", cursor: "pointer" }}
                        >
                          删除
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
          </section>
        )}

        {tab === "templates" && (
          <section>
            <div style={{ marginBottom: 20 }}>
              <h2 style={{ fontSize: 20, margin: 0 }}>声明式基线模板库</h2>
              <p style={{ fontSize: 12, color: "#94a3b8", marginTop: 4 }}>
                所有模板仅声明区域槽位与语义角色契约，不含任何具体设备 ID；支持从成熟实例一键脱敏沉淀。
              </p>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(290px, 1fr))", gap: 16 }}>
              {templates.map((t) => (
                <div key={t.id} style={{ background: "#0f172a", border: "1px solid #1e293b", borderRadius: 12, padding: 16, display: "flex", flexDirection: "column" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 4, border: "1px solid #16a34a", color: "#4ade80" }}>
                      {t.source_template_id ? "🌟 实例沉淀模板 · 只读" : "基线模板 · 只读"}
                    </span>
                    <span style={{ fontSize: 11, color: "#64748b" }}>v{t.revision}</span>
                  </div>
                  <div style={{ fontSize: 15, fontWeight: 700, margin: "10px 0 6px" }}>{t.title}</div>
                  <div style={{ fontSize: 12, color: "#94a3b8", lineHeight: 1.5, flex: 1 }}>
                    基于此模板新建客户大屏时，将自动按所选场站与分区匹配真实设备并绑定 3D 视口。
                  </div>
                  <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
                    <button
                      type="button"
                      onClick={() => openWizard(customers[0]?.id, t.id)}
                      style={{ flex: 1, background: "#0284c7", color: "#fff", border: "none", borderRadius: 6, padding: "6px 10px", cursor: "pointer" }}
                    >
                      基于此模板新建大屏
                    </button>
                    <button
                      type="button"
                      onClick={() => onEnterDashboard(t.id, false)}
                      style={{ background: "#1e293b", color: "#e2e8f0", border: "1px solid #334155", borderRadius: 6, padding: "6px 12px", cursor: "pointer" }}
                    >
                      预览
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {tab === "settings" && (
          <section>
            <div style={{ marginBottom: 18 }}>
              <h2 style={{ fontSize: 20, margin: 0 }}>运营配置</h2>
              <p style={{ fontSize: 12, color: "#94a3b8", marginTop: 4 }}>
                租户级运营参数：入场/切换场景的过场动画、AI 大模型网关、实时气象接口。
                全部存在平台的 <code>TENANT / SERVER_SCOPE</code> 属性里，不依赖任何外部后端。
              </p>
            </div>

            {/* 子菜单：三块配置分页展示，避免一整页堆到底 */}
            <div style={{ display: "flex", gap: 8, marginBottom: 20, flexWrap: "wrap" }}>
              {([
                { key: "transition" as const, icon: "🎬", label: "加载动画" },
                { key: "llm" as const, icon: "🤖", label: "AI 模型" },
                { key: "weather" as const, icon: "🌤", label: "和风天气" },
              ]).map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setConfigTab(item.key)}
                  style={{
                    border: `1px solid ${configTab === item.key ? "#38bdf8" : "#334155"}`,
                    background: configTab === item.key ? "rgba(2,132,199,0.22)" : "#0f172a",
                    color: configTab === item.key ? "#7dd3fc" : "#cbd5e1",
                    borderRadius: 8,
                    padding: "8px 14px",
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  {item.icon} {item.label}
                </button>
              ))}
            </div>

            {configTab === "transition" && (
              <SceneTransitionSettingsPanel
                darkMode
                extraAuthHeaders={auth.token ? { "X-Authorization": `Bearer ${auth.token}` } : undefined}
              />
            )}

            {configTab === "llm" && (
              <div style={CONFIG_CARD}>
                <div style={{ fontWeight: 700, color: "#c084fc", marginBottom: 4 }}>AI 大模型网关</div>
                <p style={CONFIG_HINT}>
                  兼容 DeepSeek / OpenAI 接口。支持 <code>测试连通性</code> 需要在后端提供代理端点，
                  当前 guard-server 未提供 —— 保存本身不受影响。
                </p>

                <div style={CONFIG_FIELD}>
                  <div style={CONFIG_LABEL}>服务商（provider）</div>
                  <select
                    value={settings.llm_provider}
                    onChange={(e) => setSettings({ ...settings, llm_provider: e.target.value })}
                    style={CONFIG_INPUT}
                  >
                    <option value="deepseek">deepseek · DeepSeek 官方网关</option>
                    <option value="qwen">qwen · 阿里百炼 DashScope</option>
                    <option value="openai">openai · OpenAI 官方</option>
                    <option value="custom">custom · 自定义兼容网关</option>
                  </select>
                </div>

                <div style={CONFIG_FIELD}>
                  <div style={CONFIG_LABEL}>API Base URL</div>
                  <input
                    value={settings.llm_base_url}
                    onChange={(e) => setSettings({ ...settings, llm_base_url: e.target.value })}
                    placeholder="https://api.deepseek.com/v1"
                    style={CONFIG_INPUT}
                  />
                </div>

                <div style={CONFIG_FIELD}>
                  <div style={CONFIG_LABEL}>API Key</div>
                  <input
                    type="password"
                    value={settings.llm_api_key}
                    onChange={(e) => setSettings({ ...settings, llm_api_key: e.target.value })}
                    placeholder="sk-..."
                    style={CONFIG_INPUT}
                  />
                </div>

                <div style={CONFIG_FIELD}>
                  <div style={CONFIG_LABEL}>模型名称（Model）</div>
                  <input
                    value={settings.llm_model}
                    onChange={(e) => setSettings({ ...settings, llm_model: e.target.value })}
                    placeholder="deepseek-chat"
                    style={CONFIG_INPUT}
                  />
                </div>

                <button type="button" onClick={() => void handleSaveSettings()} style={CONFIG_SAVE}>
                  保存大模型设置
                </button>
              </div>
            )}

            {configTab === "weather" && (
              <div style={CONFIG_CARD}>
                <div style={{ fontWeight: 700, color: "#38bdf8", marginBottom: 4 }}>实时气象接口</div>
                <p style={CONFIG_HINT}>
                  对接和风天气 QWeather v7。各场站可通过资产属性 <code>weatherProvider</code> 单独覆盖。
                </p>

                <div style={CONFIG_FIELD}>
                  <div style={CONFIG_LABEL}>气象数据源（weather_provider）</div>
                  <select
                    value={settings.weather_provider}
                    onChange={(e) => setSettings({ ...settings, weather_provider: e.target.value })}
                    style={CONFIG_INPUT}
                  >
                    <option value="qweather">qweather · 和风天气</option>
                    <option value="open_meteo">open_meteo · Open-Meteo（免 Key 兜底）</option>
                    <option value="sensor_only">sensor_only · 仅场站气象站 + 本地天文</option>
                  </select>
                </div>

                <div style={CONFIG_FIELD}>
                  <div style={CONFIG_LABEL}>接口地址 / API Host</div>
                  <input
                    value={settings.qweather_api_host}
                    onChange={(e) => setSettings({ ...settings, qweather_api_host: e.target.value })}
                    placeholder="https://devapi.qweather.com"
                    style={CONFIG_INPUT}
                  />
                </div>

                <div style={CONFIG_FIELD}>
                  <div style={CONFIG_LABEL}>和风天气 API Key</div>
                  <input
                    type="password"
                    value={settings.qweather_api_key}
                    onChange={(e) => setSettings({ ...settings, qweather_api_key: e.target.value })}
                    placeholder="输入和风天气 API Key..."
                    style={CONFIG_INPUT}
                  />
                </div>

                <label
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 8,
                    fontSize: 12,
                    color: "#cbd5e1",
                    marginBottom: 14,
                    cursor: "pointer",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={settings.qweather_enabled}
                    onChange={(e) => setSettings({ ...settings, qweather_enabled: e.target.checked })}
                  />
                  启用在线实时气象同步
                </label>

                <button type="button" onClick={() => void handleSaveSettings()} style={CONFIG_SAVE}>
                  保存气象设置
                </button>
              </div>
            )}
          </section>
        )}
      </main>

      {/* Dynamic Topology Create Wizard Modal */}
      {wizardOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 90,
            background: "rgba(2,6,23,0.78)",
            backdropFilter: "blur(6px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 20,
          }}
        >
          <div style={{ width: 450, maxWidth: "100%", background: "#0f172a", border: "1px solid #7c3aed", borderRadius: 14, padding: 22, display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ fontSize: 16, fontWeight: 700 }}>新建客户可视化大屏（动态拓扑自动绑定）</div>
            <div>
              <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 4 }}>大屏名称</div>
              <input
                value={wizTitle}
                onChange={(e) => setWizTitle(e.target.value)}
                placeholder="例如：集中冷热源与供配电运行大屏"
                style={{ width: "100%", padding: "7px 10px", background: "#020617", border: "1px solid #334155", borderRadius: 6, color: "#f8fafc" }}
              />
            </div>
            <div>
              <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 4 }}>所属客户</div>
              <select
                value={wizCustomerId}
                onChange={(e) => {
                  const nextCid = e.target.value;
                  setWizCustomerId(nextCid);
                  const nextCust = customers.find((c) => c.id === nextCid);
                  const nextSite = nextCust?.sites[0];
                  setWizSiteId(nextSite?.id ?? "");
                  setWizRegionId(nextSite?.regions[0]?.id ?? "");
                }}
                style={{ width: "100%", padding: "7px 10px", background: "#1e293b", border: "1px solid #334155", borderRadius: 6, color: "#f8fafc" }}
              >
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>{c.title}</option>
                ))}
              </select>
            </div>
            <div>
              <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 4 }}>选择基线模板</div>
              <select
                value={wizTemplateId}
                onChange={(e) => setWizTemplateId(e.target.value)}
                style={{ width: "100%", padding: "7px 10px", background: "#1e293b", border: "1px solid #334155", borderRadius: 6, color: "#f8fafc" }}
              >
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>{t.title}</option>
                ))}
              </select>
            </div>
            <div>
              <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 4 }}>选择场站（来自平台根资产）</div>
              <select
                value={wizSite?.id ?? ""}
                onChange={(e) => {
                  const sid = e.target.value;
                  setWizSiteId(sid);
                  const sObj = wizSites.find((s) => s.id === sid);
                  setWizRegionId(sObj?.regions[0]?.id ?? sid);
                }}
                style={{ width: "100%", padding: "7px 10px", background: "#1e293b", border: "1px solid #334155", borderRadius: 6, color: "#f8fafc" }}
              >
                {wizSites.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}（{s.type}）</option>
                ))}
              </select>
            </div>
            <div>
              <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 4 }}>选择分区域（来自场站 Contains 子资产树）</div>
              <select
                value={wizRegionId}
                onChange={(e) => {
                  const rid = e.target.value;
                  setWizRegionId(rid);
                  const rObj = wizRegions.find((r) => r.id === rid);
                  if (rObj?.defaultSceneId) setWizSceneId(rObj.defaultSceneId);
                }}
                style={{ width: "100%", padding: "7px 10px", background: "#1e293b", border: "1px solid #334155", borderRadius: 6, color: "#f8fafc" }}
              >
                {wizRegions.map((r) => (
                  <option key={r.id} value={r.id}>{r.name}</option>
                ))}
              </select>
            </div>
            <div>
              <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 4 }}>初始 3D 实景模型（来自平台模型目录）</div>
              <select
                value={wizSceneId}
                onChange={(e) => setWizSceneId(e.target.value)}
                style={{ width: "100%", padding: "7px 10px", background: "#1e293b", border: "1px solid #334155", borderRadius: 6, color: "#f8fafc" }}
              >
                {sceneCatalog.map((sc) => (
                  <option key={sc.id} value={sc.id}>{sc.name}</option>
                ))}
              </select>
            </div>
            <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
              <button
                type="button"
                onClick={() => void handleConfirmCreate()}
                style={{ flex: 1, background: "#7c3aed", color: "#fff", border: "none", borderRadius: 6, padding: "8px 12px", fontWeight: 600, cursor: "pointer" }}
              >
                创建并进入设计
              </button>
              <button
                type="button"
                onClick={() => setWizardOpen(false)}
                style={{ background: "#334155", color: "#fff", border: "none", borderRadius: 6, padding: "8px 14px", cursor: "pointer" }}
              >
                取消
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
