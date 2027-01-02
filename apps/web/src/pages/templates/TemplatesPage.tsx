import { Alert, Empty, Modal, Spin } from "antd";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  getConnectedGuardClient,
  getSceneTemplateApi,
  type SceneTemplateCard,
  type SceneTemplateFile,
} from "@idt/data-adapter";
import { readLastCustomerId } from "../../auth/customer-scope";
import { routes } from "../../constants/routes";
import { CreateSceneWizard } from "../../features/scene-editor/CreateSceneWizard";
import { EntryChrome } from "../entry/EntryChrome";
import styles from "../entry/AdminConsolePage.module.css";

type TemplateDraft = { name: string; description: string; version: string };

const EMPTY_DRAFT: TemplateDraft = { name: "", description: "", version: "1.0.0" };

function fileLabel(template: SceneTemplateCard): string {
  if (template.hasModel === true || template.glbObjectKey) return "含三维模型";
  return "仅布局模板";
}

function clientOrThrow() {
  const client = getConnectedGuardClient();
  if (!client) throw new Error("当前企业管理员会话尚未连接，请重新登录后重试");
  return client;
}

export function TemplatesPage() {
  const navigate = useNavigate();
  const fileInput = useRef<HTMLInputElement>(null);
  const zipInput = useRef<HTMLInputElement>(null);
  const [templates, setTemplates] = useState<SceneTemplateCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [draft, setDraft] = useState<TemplateDraft>(EMPTY_DRAFT);
  const [createOpen, setCreateOpen] = useState(false);
  const [wizardTemplate, setWizardTemplate] = useState<SceneTemplateCard | null>(null);
  const [resourceTemplate, setResourceTemplate] = useState<SceneTemplateCard | null>(null);
  const [previewTemplate, setPreviewTemplate] = useState<SceneTemplateCard | null>(null);
  const [resourceFiles, setResourceFiles] = useState<SceneTemplateFile[]>([]);
  const [resourceLoading, setResourceLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const api = getSceneTemplateApi();
      let rows: SceneTemplateCard[];
      try {
        rows = await api.list();
      } catch {
        // 旧服务只提供 options 接口时仍然展示模板，而不是让整个后台空白。
        rows = await api.options();
      }
      setTemplates(rows);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "读取场景模板失败");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const createTemplate = async () => {
    const name = draft.name.trim();
    if (!name) {
      setError("请输入模板名称");
      return;
    }
    setBusy("create");
    setError(null);
    try {
      await getSceneTemplateApi().create({
        name,
        description: draft.description.trim() || undefined,
        templateVersion: draft.version.trim() || "1.0.0",
      });
      setCreateOpen(false);
      setDraft(EMPTY_DRAFT);
      setNotice(`模板「${name}」已创建`);
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "创建模板失败");
    } finally {
      setBusy(null);
    }
  };

  const deleteTemplate = (template: SceneTemplateCard) => {
    Modal.confirm({
      title: "删除场景模板",
      content: `确定删除「${template.name}」吗？模板删除后不能恢复。`,
      okText: "删除",
      cancelText: "取消",
      okButtonProps: { danger: true },
      onOk: async () => {
        setBusy(`delete:${template.id}`);
        try {
          await getSceneTemplateApi().delete(template.id);
          setNotice(`模板「${template.name}」已删除`);
          await load();
        } catch (reason) {
          setError(reason instanceof Error ? reason.message : "删除模板失败");
        } finally {
          setBusy(null);
        }
      },
    });
  };

  const exportTemplate = async (template: SceneTemplateCard) => {
    setBusy(`export:${template.id}`);
    setError(null);
    try {
      const response = await clientOrThrow().request(
        "GET",
        `/api/energy/scene-templates/${encodeURIComponent(template.id)}/export-zip?includeModel=false`,
      );
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${template.name || template.id}-v${template.templateVersion || "1.0.0"}.zip`;
      anchor.click();
      URL.revokeObjectURL(url);
      setNotice(`模板「${template.name}」已导出`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "导出模板失败");
    } finally {
      setBusy(null);
    }
  };

  const openResources = async (template: SceneTemplateCard) => {
    setResourceTemplate(template);
    setResourceFiles([]);
    setResourceLoading(true);
    try {
      setResourceFiles(await getSceneTemplateApi().listFiles(template.id));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "读取模板资源失败");
    } finally {
      setResourceLoading(false);
    }
  };

  const syncDisk = async () => {
    setBusy("sync");
    setError(null);
    try {
      const result = await clientOrThrow().requestJson<{ conflictCount?: number }>(
        "POST",
        "/api/energy/scene-templates/disk-sync",
        { scope: "all", mode: "bidirectional", prefer: "safe" },
      );
      await load();
      const conflicts = Number(result?.conflictCount || 0);
      setNotice(conflicts ? `本地同步完成，发现 ${conflicts} 份冲突文件，已安全挂起` : "模板库已完成本地双向同步");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "本地同步失败");
    } finally {
      setBusy(null);
    }
  };

  const importZip = async (file: File | undefined) => {
    if (!file) return;
    if (!/\.zip$/i.test(file.name)) {
      setError("请选择 .zip 格式的标准模板包");
      return;
    }
    setBusy("import");
    setError(null);
    try {
      const form = new FormData();
      form.append("file", file, file.name);
      await clientOrThrow().requestForm("/api/energy/scene-templates/import-zip?mode=upsert", form);
      await load();
      setNotice(`模板包「${file.name}」已导入`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "导入模板包失败");
    } finally {
      setBusy(null);
      if (zipInput.current) zipInput.current.value = "";
    }
  };

  const uploadModel = async (file: File | undefined) => {
    if (!file) return;
    if (!/\.(glb|gltf|splat|ply)$/i.test(file.name)) {
      setError("请选择 GLB、GLTF 或高斯泼溅模型文件");
      return;
    }
    setBusy("upload");
    setError(null);
    try {
      const stem = file.name.replace(/\.[^.]+$/, "").trim() || "新建场景模板";
      const template = await getSceneTemplateApi().create({ name: stem, templateVersion: "1.0.0" });
      const uploaded = await getSceneTemplateApi().uploadAsset(file, { kind: "glb", templateId: template.id });
      await getSceneTemplateApi().update(template.id, { glb: uploaded });
      await load();
      setNotice(`模型已上传，模板「${stem}」已加入模板库`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "上传模型失败");
    } finally {
      setBusy(null);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  return (
    <EntryChrome crumbs={<Link to={routes.selectCustomer}>项目列表</Link>}>
      <div className={styles.shell} data-testid="react-template-console">
        <aside className={styles.nav}>
          <div className={styles.navLabel}>导航</div>
          <Link className={styles.navItem} to={routes.selectCustomer}>项目管理</Link>
          <Link className={styles.navItemActive} to={routes.templates}>场景管理</Link>
          <Link className={styles.navItem} to={routes.settings}>基础设置</Link>
          <div className={styles.navFoot}><strong>统一底座</strong>三维实景孪生与二维工艺组态同台纳管与别名绑定。</div>
        </aside>
        <main className={styles.main}>
          <div className={styles.head}>
            <div><h1>场景模板</h1><p>声明式区域槽位与角色契约，自动关联项目空间设备，支持模型入库与模板复用。</p></div>
            <div className={styles.headActions}>
              <button type="button" className={styles.ghost} disabled={busy !== null} onClick={() => void syncDisk()}>本地同步</button>
              <button type="button" className={styles.green} disabled={busy !== null} onClick={() => zipInput.current?.click()}>导入模板</button>
              <button type="button" className={styles.primary} disabled={busy !== null} onClick={() => fileInput.current?.click()}>上传模型</button>
              <button type="button" className={styles.primary} disabled={busy !== null} onClick={() => setCreateOpen(true)}>新建模板</button>
              <input ref={zipInput} hidden type="file" accept=".zip" onChange={(event) => void importZip(event.target.files?.[0])} />
              <input ref={fileInput} hidden type="file" accept=".glb,.gltf,.splat,.ply" onChange={(event) => void uploadModel(event.target.files?.[0])} />
            </div>
          </div>
          {notice ? <p className={styles.notice} role="status">{notice}</p> : null}
          {error ? <Alert type="error" showIcon message="模板库操作失败" description={error} closable onClose={() => setError(null)} /> : null}
          {loading ? <div className={styles.loading}><Spin />正在读取模板库…</div> : null}
          {!loading && templates.length === 0 ? <Empty description="暂无场景模板" /> : null}
          {!loading && templates.length > 0 ? <div className={styles.grid}>
            {templates.map((template) => (
              <article className={styles.card} key={template.id}>
                <div className={styles.cardTop}><span className={styles.badge}>{template.official ? "标准基线母本" : "自定义模板"}</span><span className={styles.state}>v{template.templateVersion || "1.0.0"}</span></div>
                <h2 title={template.name}>{template.name}</h2>
                <p className={styles.meta}>{template.description || "零设备 ID 耦合，按项目空间分区完成拓扑挂接。"}</p>
                <div className={styles.cardDetails}><span><strong>资源：</strong>{fileLabel(template)}</span><span><strong>槽位：</strong>{template.slotCount ?? "按场景配置"}</span><span><strong>套装：</strong>{template.stylePack || "平台默认"}</span></div>
                <div className={styles.actions}>
                  <button type="button" className={styles.ghost} onClick={() => setPreviewTemplate(template)}>预览</button>
                  <button type="button" className={styles.primary} onClick={() => setWizardTemplate(template)}>选用</button>
                </div>
                <div className={styles.actions}>
                  <button type="button" className={styles.ghost} onClick={() => void openResources(template)}>资源</button>
                  <button type="button" className={styles.ghost} disabled={busy === `export:${template.id}`} onClick={() => void exportTemplate(template)}>导出</button>
                  {!template.official ? <button type="button" className={styles.ghost} disabled={busy === `delete:${template.id}`} onClick={() => deleteTemplate(template)}>删除</button> : <span />}
                </div>
              </article>
            ))}
          </div> : null}
        </main>
      </div>
      <CreateSceneWizard
        open={Boolean(wizardTemplate)}
        customerId={readLastCustomerId() || undefined}
        defaultName={wizardTemplate ? `${wizardTemplate.name}实例` : ""}
        template={wizardTemplate}
        onCancel={() => setWizardTemplate(null)}
        onCreated={(doc) => {
          setWizardTemplate(null);
          navigate(routes.studioEditor(doc.platform?.topologyId || doc.scene.id));
        }}
      />
      <Modal open={createOpen} title="新建场景模板" okText="创建" cancelText="取消" confirmLoading={busy === "create"} onCancel={() => setCreateOpen(false)} onOk={() => void createTemplate()}>
        <div className={styles.modalBody}>
          <label>模板名称<input className={styles.input} value={draft.name} onChange={(event) => setDraft((old) => ({ ...old, name: event.target.value }))} placeholder="例如：冷热站标准版" /></label>
          <label>模板版本<input className={styles.input} value={draft.version} onChange={(event) => setDraft((old) => ({ ...old, version: event.target.value }))} /></label>
          <label>模板说明<textarea className={styles.input} rows={4} value={draft.description} onChange={(event) => setDraft((old) => ({ ...old, description: event.target.value }))} placeholder="说明适用的项目空间和设备槽位" /></label>
        </div>
      </Modal>
      <Modal open={Boolean(previewTemplate)} title={`模板预览 · ${previewTemplate?.name || ""}`} footer={null} onCancel={() => setPreviewTemplate(null)}>
        {previewTemplate ? <div className={styles.modalBody}><p className={styles.modalHint}>{previewTemplate.description || "零设备 ID 耦合，按项目空间分区完成拓扑挂接。"}</p><div className={styles.cardDetails}><span><strong>模板类型：</strong>{previewTemplate.official ? "标准基线母本" : "自定义模板"}</span><span><strong>版本：</strong>{previewTemplate.templateVersion || "1.0.0"}</span><span><strong>资源：</strong>{fileLabel(previewTemplate)}</span><span><strong>风格套装：</strong>{previewTemplate.stylePack || "平台默认"}</span><span><strong>预绑定槽位：</strong>{previewTemplate.slotCount ?? "按场景配置"}</span></div><button type="button" className={styles.primary} onClick={() => { setPreviewTemplate(null); setWizardTemplate(previewTemplate); }}>使用此模板创建大屏</button></div> : null}
      </Modal>
      <Modal open={Boolean(resourceTemplate)} title={`模板资源 · ${resourceTemplate?.name || ""}`} footer={null} onCancel={() => setResourceTemplate(null)}>
        {resourceLoading ? <div className={styles.loading}><Spin />正在读取资源…</div> : resourceFiles.length ? <ul className={styles.fileList}>{resourceFiles.map((file) => <li key={`${file.kind}:${file.name}`}>{file.name} · {file.editable ? "可编辑" : "只读"}</li>)}</ul> : <Empty description="模板暂无附加资源" />}
      </Modal>
    </EntryChrome>
  );
}
