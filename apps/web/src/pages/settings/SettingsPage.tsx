import { Alert, Modal, Spin } from "antd";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  decodeJwtPayload,
  getConnectedGuardClient,
} from "@idt/data-adapter";
import { routes } from "../../constants/routes";
import { EntryChrome } from "../entry/EntryChrome";
import styles from "../entry/AdminConsolePage.module.css";
import {
  getAllTransitionAnimations,
  normalizeSceneTransitionConfig,
  readCachedTransitionConfig,
  writeCachedTransitionConfig,
  type SceneTransitionConfig,
  type TransitionAnimationSpec,
} from "../../services/transition/transition-registry";

type SettingsForm = {
  llmProvider: string;
  llmModel: string;
  llmBaseUrl: string;
  llmApiKey: string;
  weatherProvider: string;
  weatherBaseUrl: string;
  weatherApiKey: string;
  weatherEnabled: boolean;
  twoDDesignEnabled: boolean;
};

const DEFAULT_FORM: SettingsForm = {
  llmProvider: "deepseek",
  llmModel: "deepseek-chat",
  llmBaseUrl: "https://api.deepseek.com/v1",
  llmApiKey: "",
  weatherProvider: "qweather",
  weatherBaseUrl: "https://devapi.qweather.com",
  weatherApiKey: "",
  weatherEnabled: true,
  twoDDesignEnabled: false,
};

const SETTINGS_KEYS = [
  "llm_provider", "provider", "default_text_model", "llm_base_url", "llm_api_key", "llm_model",
  "weather_provider", "qweather_enabled", "qweather_api_host", "qweather_base_url", "qweather_api_key",
  "sceneTransitionConfig", "enable_2d_canvas_design",
].join(",");

function tenantIdFromClient(): string {
  const token = getConnectedGuardClient()?.getState().token;
  const tenantId = decodeJwtPayload(token)?.tenantId;
  if (typeof tenantId !== "string" || !tenantId) throw new Error("登录凭据中没有企业标识，请重新登录");
  return tenantId;
}

function attrMap(rows: unknown): Record<string, unknown> {
  if (!Array.isArray(rows)) return {};
  return Object.fromEntries(rows.filter((row) => row && typeof row === "object").map((row) => {
    const item = row as { key?: unknown; value?: unknown };
    return [String(item.key || ""), item.value];
  }).filter(([key]) => key));
}

function boolValue(value: unknown, fallback: boolean): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") return value.trim().toLowerCase() === "true";
  return value == null ? fallback : Boolean(value);
}

function parseTransition(value: unknown): SceneTransitionConfig {
  if (typeof value === "string") {
    try { return normalizeSceneTransitionConfig(JSON.parse(value) as Partial<SceneTransitionConfig>); } catch { return readCachedTransitionConfig(); }
  }
  return normalizeSceneTransitionConfig(value && typeof value === "object" ? value as Partial<SceneTransitionConfig> : null);
}

function customAnimation(name: string): TransitionAnimationSpec {
  const id = `custom-${Date.now().toString(36)}`;
  return {
    id,
    builtin: false,
    domain: "custom",
    name,
    badge: "企业自定义过场",
    subtitle: "按企业品牌与项目空间交互风格定制",
    description: "企业管理员创建的过场动画配置，可在固定过场或场景映射策略中使用。",
    palette: { bg: "#020c14", primary: "#38bdf8", secondary: "#818cf8", accent: "#34d399", glow: "#bae6fd" },
    actors: { roboticArms: 0, engineers: 0, agvCarts: 0, forklifts: 0, conveyorLines: 0, axialFans: 0, drones: 0, aiNeuralHub: true },
    stages: ["01 · 企业过场准备", "02 · 场景空间装配", "03 · 进入能源管理平台"],
    iotTags: ["企业配置", "项目空间", "场景切换"],
  };
}

export function SettingsPage() {
  const [form, setForm] = useState<SettingsForm>(DEFAULT_FORM);
  const [transition, setTransition] = useState<SceneTransitionConfig>(() => readCachedTransitionConfig());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [addAnimationOpen, setAddAnimationOpen] = useState(false);
  const [animationName, setAnimationName] = useState("");
  const animations = useMemo(() => getAllTransitionAnimations(transition), [transition]);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const current = getConnectedGuardClient();
      if (!current) throw new Error("当前企业管理员会话尚未连接，请重新登录后重试");
      const tenantId = tenantIdFromClient();
      const rows = await current.requestJson<unknown>(
        "GET",
        `/api/plugins/telemetry/TENANT/${encodeURIComponent(tenantId)}/values/attributes/SERVER_SCOPE?keys=${SETTINGS_KEYS}`,
      );
      const kv = attrMap(rows);
      setForm({
        llmProvider: String(kv.llm_provider || kv.provider || DEFAULT_FORM.llmProvider),
        llmModel: String(kv.default_text_model || kv.llm_model || DEFAULT_FORM.llmModel),
        llmBaseUrl: String(kv.llm_base_url || DEFAULT_FORM.llmBaseUrl),
        llmApiKey: String(kv.llm_api_key || ""),
        weatherProvider: String(kv.weather_provider || DEFAULT_FORM.weatherProvider),
        weatherBaseUrl: String(kv.qweather_api_host || kv.qweather_base_url || DEFAULT_FORM.weatherBaseUrl),
        weatherApiKey: String(kv.qweather_api_key || ""),
        weatherEnabled: boolValue(kv.qweather_enabled, true),
        twoDDesignEnabled: boolValue(kv.enable_2d_canvas_design, false),
      });
      setTransition(parseTransition(kv.sceneTransitionConfig));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "读取系统设置失败");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);

  const saveAttributes = async (key: string, body: Record<string, unknown>, message: string) => {
    setSaving(key);
    setError(null);
    try {
      const current = getConnectedGuardClient();
      if (!current) throw new Error("当前企业管理员会话已断开");
      const tenantId = tenantIdFromClient();
      await current.requestJson("POST", `/api/plugins/telemetry/TENANT/${encodeURIComponent(tenantId)}/attributes/SERVER_SCOPE`, body);
      setNotice(message);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "保存设置失败");
    } finally {
      setSaving(null);
    }
  };

  const saveLlm = () => void saveAttributes("llm", {
    llm_provider: form.llmProvider,
    provider: form.llmProvider,
    llm_model: form.llmModel,
    default_text_model: form.llmModel,
    llm_base_url: form.llmBaseUrl,
    llm_api_key: form.llmApiKey,
  }, "模型配置已保存");

  const saveWeather = () => void saveAttributes("weather", {
    weather_provider: form.weatherProvider,
    qweather_enabled: form.weatherEnabled,
    qweather_api_host: form.weatherBaseUrl,
    qweather_base_url: form.weatherBaseUrl,
    qweather_api_key: form.weatherApiKey,
  }, "气象配置已保存");

  const savePolicy = () => void saveAttributes("policy", { enable_2d_canvas_design: form.twoDDesignEnabled }, form.twoDDesignEnabled ? "已开启 2D 画布自由设计" : "已关闭 2D 画布自由设计");

  const saveTransition = async () => {
    const normalized = normalizeSceneTransitionConfig(transition);
    setTransition(normalized);
    writeCachedTransitionConfig(normalized);
    await saveAttributes("transition", { sceneTransitionConfig: normalized }, "过场动画配置已保存");
  };

  const testEndpoint = async (kind: "模型" | "气象", endpoint: string) => {
    const url = endpoint.trim();
    if (!url) { setError(`请先填写${kind}接口地址`); return; }
    setSaving(`test:${kind}`);
    setError(null);
    try {
      const response = await fetch(url, { method: "GET", headers: { Accept: "application/json" }, mode: "cors" });
      setNotice(`${kind}接口测试完成，HTTP ${response.status}`);
    } catch {
      setError(`${kind}接口无法从当前浏览器访问，请检查地址、跨域策略与网络连接`);
    } finally {
      setSaving(null);
    }
  };

  const addAnimation = () => {
    const name = animationName.trim();
    if (!name) return;
    const next = normalizeSceneTransitionConfig({ ...transition, customAnimations: [...transition.customAnimations, customAnimation(name)] });
    setTransition(next);
    setAnimationName("");
    setAddAnimationOpen(false);
    setNotice(`已添加过场动画「${name}」，点击保存后对所有项目空间生效`);
  };

  const update = <K extends keyof SettingsForm>(key: K, value: SettingsForm[K]) => setForm((old) => ({ ...old, [key]: value }));

  return (
    <EntryChrome crumbs={<Link to={routes.selectCustomer}>项目列表</Link>}>
      <div className={styles.shell} data-testid="react-settings-console">
        <aside className={styles.nav}>
          <div className={styles.navLabel}>导航</div>
          <Link className={styles.navItem} to={routes.selectCustomer}>项目管理</Link>
          <Link className={styles.navItem} to={routes.templates}>场景管理</Link>
          <Link className={styles.navItemActive} to={routes.settings}>基础设置</Link>
          <div className={styles.navFoot}><strong>统一底座</strong>三维实景孪生与二维工艺组态同台纳管与别名绑定。</div>
        </aside>
        <main className={styles.main}>
          <div className={styles.head}>
            <div><h1>系统设置</h1><p>统一管理过场动画、模型服务、气象接口与组态设计权限。</p></div>
            <div className={styles.headActions}><button type="button" className={styles.ghost} disabled={loading} onClick={() => void load()}>重新读取</button><button type="button" className={styles.primary} onClick={() => setAddAnimationOpen(true)}>新增动画</button></div>
          </div>
          {notice ? <p className={styles.notice} role="status">{notice}</p> : null}
          {error ? <Alert type="error" showIcon message="系统设置操作失败" description={error} closable onClose={() => setError(null)} /> : null}
          {loading ? <div className={styles.loading}><Spin />正在读取企业配置…</div> : null}
          {!loading ? <>
            <section className={styles.panel}>
              <div className={styles.panelTitle}><span>过场动画</span><div className={styles.headActions}><label className={styles.checkRow}><input type="checkbox" checked={transition.enabled} onChange={(event) => setTransition((old) => ({ ...old, enabled: event.target.checked }))} />启用</label><label className={styles.formRow}>时长<input className={styles.input} style={{ width: 100 }} type="number" min={1500} max={8000} step={250} value={transition.durationMs} onChange={(event) => setTransition((old) => ({ ...old, durationMs: Number(event.target.value) || 3000 }))} /></label><select className={styles.select} style={{ width: 170 }} value={transition.selectionMode} onChange={(event) => setTransition((old) => ({ ...old, selectionMode: event.target.value as SceneTransitionConfig["selectionMode"] }))}><option value="fixed">固定过场</option><option value="cycle">轮播全部过场</option><option value="scene-map">按场景自动匹配</option></select><button type="button" className={styles.green} disabled={saving === "transition"} onClick={() => void saveTransition()}>保存</button></div></div>
              <div className={styles.transitionGrid}>{animations.map((animation) => <div className={styles.transitionCard} key={animation.id}><strong>{animation.name}</strong><small>{animation.badge}<br />{animation.subtitle}</small></div>)}</div>
            </section>
            <section className={styles.panel}>
              <div className={styles.panelTitle}><span>模型配置</span></div>
              <div className={styles.formGrid}><label className={styles.formRow}>服务商<select className={styles.select} value={form.llmProvider} onChange={(event) => update("llmProvider", event.target.value)}><option value="deepseek">深度求索网关</option><option value="qwen">通义百炼网关</option><option value="openai">通用兼容网关</option><option value="custom">自定义网关</option></select></label><label className={styles.formRow}>默认模型<input className={styles.input} value={form.llmModel} onChange={(event) => update("llmModel", event.target.value)} placeholder="deepseek-chat" /></label><label className={styles.formRow}>接口地址<input className={styles.input} value={form.llmBaseUrl} onChange={(event) => update("llmBaseUrl", event.target.value)} placeholder="https://api.deepseek.com/v1" /></label><label className={styles.formRow}>访问密钥<input className={styles.input} type="password" value={form.llmApiKey} onChange={(event) => update("llmApiKey", event.target.value)} placeholder="sk-..." /></label></div>
              <div className={styles.panelActions}><button type="button" className={styles.green} disabled={saving === "llm"} onClick={saveLlm}>保存</button><button type="button" className={styles.primary} disabled={saving === "test:模型"} onClick={() => void testEndpoint("模型", form.llmBaseUrl)}>测试</button></div>
            </section>
            <section className={styles.panel}>
              <div className={styles.panelTitle}><span>气象配置</span></div>
              <div className={styles.formGrid}><label className={styles.formRow}>气象源<select className={styles.select} value={form.weatherProvider} onChange={(event) => update("weatherProvider", event.target.value)}><option value="qweather">和风实时气象</option><option value="open_meteo">公共在线气象</option><option value="sensor_only">项目空间传感与天文日照</option></select></label><label className={styles.formRow}>接口地址<input className={styles.input} value={form.weatherBaseUrl} onChange={(event) => update("weatherBaseUrl", event.target.value)} placeholder="https://devapi.qweather.com" /></label><label className={styles.formRow}>访问密钥<input className={styles.input} type="password" value={form.weatherApiKey} onChange={(event) => update("weatherApiKey", event.target.value)} placeholder="请输入气象密钥" /></label><label className={styles.checkRow}><input type="checkbox" checked={form.weatherEnabled} onChange={(event) => update("weatherEnabled", event.target.checked)} />启用实时气象同步</label></div>
              <div className={styles.panelActions}><button type="button" className={styles.green} disabled={saving === "weather"} onClick={saveWeather}>保存</button><button type="button" className={styles.primary} disabled={saving === "test:气象"} onClick={() => void testEndpoint("气象", form.weatherBaseUrl)}>测试</button></div>
            </section>
            <section className={styles.panel}>
              <div className={styles.panelTitle}><span>组态权限</span><span className={styles.badge}>{form.twoDDesignEnabled ? "已开启" : "已关闭"}</span></div>
              <p className={styles.meta}>默认关闭自由设计，仅开放导入组态文件与样式、数据、动作绑定。开启后显示 2D 画布的组件库与管线绘制栏。</p>
              <label className={styles.checkRow}><input type="checkbox" checked={form.twoDDesignEnabled} onChange={(event) => update("twoDDesignEnabled", event.target.checked)} />开放 2D 画布自由设计</label>
              <div className={styles.panelActions}><button type="button" className={styles.green} disabled={saving === "policy"} onClick={savePolicy}>保存权限策略</button></div>
            </section>
          </> : null}
        </main>
      </div>
      <Modal open={addAnimationOpen} title="新增过场动画" okText="添加" cancelText="取消" onCancel={() => setAddAnimationOpen(false)} onOk={addAnimation}>
        <div className={styles.modalBody}><p className={styles.modalHint}>新增后会出现在过场动画卡片中。保存系统设置后，所有项目空间都可以使用这套企业过场。</p><input className={styles.input} value={animationName} onChange={(event) => setAnimationName(event.target.value)} placeholder="例如：天骄科技园专属过场" /></div>
      </Modal>
    </EntryChrome>
  );
}
