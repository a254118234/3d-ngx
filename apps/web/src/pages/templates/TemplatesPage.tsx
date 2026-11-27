import { Button, Form, Input, Modal, Select, Space, Typography, Upload, message } from "antd";
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { UploadFile } from "antd/es/upload/interface";
import {
  STYLE_PACK_FALLBACK,
  getGuardStatus,
  getProviderKind,
  getSceneTemplateApi,
  getTopologyApi,
  isSceneStorageUnmounted,
  type SceneTemplateCard,
  type TopologyStylePack,
} from "@idt/data-adapter";
import { useAuthSession } from "../../auth/AuthSession";
import { brandPath } from "../../auth/access";
import { routes } from "../../constants/routes";
import { EntryChrome, entryStyles as styles } from "../entry/EntryChrome";
import { TemplateFileExplorer } from "../../features/scene-editor/TemplateFileExplorer";
import { UnitManualDrawer } from "../../features/scene-runtime/UnitManualDrawer";
import { CHILLER_UNIT_TEMPLATE_ID, SX5H_CAMPUS_TEMPLATE_ID } from "../../services/scene/baseline-customer-scenes";
import { isGsplatPathOrName } from "../../utils/gsplat-converter";

const MAX_BYTES = 48 * 1024 * 1024;

const FOCUSED_SCENE_TEMPLATES: SceneTemplateCard[] = [
  {
    id: SX5H_CAMPUS_TEMPLATE_ID,
    name: "山西省第五人民医院 · 院区冷热源可视化模板",
    description: "全院区建筑群与室外空调供回水管网三维可视化模板（shanxi_5th_hospital.glb），支持楼宇冷热供需监测与一键科技感转场进入冷热机柜组。",
    templateVersion: "1.0.0",
    glbObjectKey: "builtin-model:/models/shanxi_5th_hospital.glb",
    stylePack: "campus-daynight-v1@1.0.0",
    hasModel: true,
  },
  {
    id: CHILLER_UNIT_TEMPLATE_ID,
    name: "风冷热泵冷热机柜组 · 可视化模板",
    description: "内置 hvac-3d-showcase SKILL 套件（17 份模板资源包）与 hmi-scene/1 标准 Schema：支持供回水红蓝分色、管道三态（实体/透明/剖面）、6 态指示灯、单体设备隔离及 30RBRQ065-750VHS 手册工况诊断。",
    templateVersion: "1.0.24",
    glbObjectKey: "builtin-model:/models/tianjiao.glb",
    stylePack: "hvac-hud-v1@1.0.0",
    hasModel: true,
  },
];

const OBSOLETE_TEMPLATE_ID_RE = /^(dash-tpl-|baseline-tpl-|mirror-)/i;

function mergeFocusedTemplates(platformRows: SceneTemplateCard[]): SceneTemplateCard[] {
  const cleaned = platformRows.filter(
    (r) =>
      !OBSOLETE_TEMPLATE_ID_RE.test(r.id) &&
      !isGsplatPathOrName(r.glbObjectKey) &&
      !/高斯|泼溅|3dgs|gsplat/i.test(`${r.name} ${r.description ?? ""}`),
  );
  const merged = [...cleaned];
  for (const base of FOCUSED_SCENE_TEMPLATES) {
    if (!merged.some((r) => r.id === base.id)) {
      merged.push(base);
    }
  }
  return merged;
}

interface TemplateFormValues {
  name: string;
  description?: string;
  templateVersion?: string;
  stylePack?: string;
}

export function TemplatesPage() {
  const { role, customerId } = useAuthSession();
  const nav = useNavigate();
  const [rows, setRows] = useState<SceneTemplateCard[]>([]);
  const [packs, setPacks] = useState<TopologyStylePack[]>(STYLE_PACK_FALLBACK.packs);
  const [packsFallback, setPacksFallback] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<SceneTemplateCard | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [filesOf, setFilesOf] = useState<SceneTemplateCard | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [form] = Form.useForm<TemplateFormValues>();

  const connected = getProviderKind() === "guard" && getGuardStatus().connected;

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const listed = await getSceneTemplateApi().list();
      setRows(mergeFocusedTemplates(listed));
      setError(null);
    } catch (err) {
      if (isSceneStorageUnmounted(err)) {
        try {
          const opts = await getSceneTemplateApi().options();
          setRows(mergeFocusedTemplates(opts));
          setError(null);
          return;
        } catch (optErr) {
          if (isSceneStorageUnmounted(optErr)) {
            setRows(FOCUSED_SCENE_TEMPLATES);
            setError(null);
            return;
          }
        }
      }
      setRows(FOCUSED_SCENE_TEMPLATES);
      setError(err instanceof Error && err.message ? err.message : "读取模板库失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!connected) {
      setRows(FOCUSED_SCENE_TEMPLATES);
      setLoading(false);
      setError(null);
      return;
    }
    void refresh();
    void getTopologyApi()
      .stylePacks()
      .then((catalog) => {
        setPacks(catalog.packs.length ? catalog.packs : STYLE_PACK_FALLBACK.packs);
        setPacksFallback(Boolean(catalog.usedFallback));
      })
      .catch(() => setPacksFallback(true));
  }, [connected, refresh]);

  const openCreate = () => {
    setEditing(null);
    setFile(null);
    form.resetFields();
    form.setFieldsValue({ templateVersion: "1.0.0", stylePack: packs[0]?.stylePack });
    setEditorOpen(true);
  };

  const openEdit = (row: SceneTemplateCard) => {
    setEditing(row);
    setFile(null);
    form.setFieldsValue({
      name: row.name,
      description: row.description,
      templateVersion: row.templateVersion,
      stylePack: row.stylePack,
    });
    setEditorOpen(true);
  };

  const takeFile = (next: File): boolean => {
    if (!/\.(glb|gltf)$/i.test(next.name)) {
      message.error("模板模型需为标准 .glb / .gltf 三维网格模型");
      return false;
    }
    if (next.size > MAX_BYTES) {
      message.error("文件不能超过 48MB");
      return false;
    }
    return true;
  };

  const submit = async () => {
    const values = await form.validateFields();
    setBusy(true);
    try {
      const api = getSceneTemplateApi();
      const [packId, packVersion] = (values.stylePack || "").includes("@")
        ? (values.stylePack!.split("@") as [string, string])
        : [values.stylePack || "", "1.0.0"];

      let templateId: string;
      if (editing) {
        templateId = editing.id;
        await api.update(templateId, {
          name: values.name.trim(),
          description: values.description || "",
          templateVersion: values.templateVersion,
          ...(values.stylePack ? { stylePack: values.stylePack, packId, packVersion } : {}),
        });
      } else {
        const created = await api.create({
          name: values.name.trim(),
          description: values.description || "",
          templateVersion: values.templateVersion,
          ...(values.stylePack ? { stylePack: values.stylePack, packId, packVersion } : {}),
        });
        templateId = created.id;
      }

      if (file) {
        const uploaded = await api.uploadAsset(file, { kind: "glb", templateId });
        if (!uploaded?.objectKey) throw new Error("模型上传后没有返回 objectKey");
        await api.update(templateId, {
          glb: { objectKey: uploaded.objectKey, fileName: uploaded.fileName || file.name },
        });
      }

      message.success(editing ? "模板已更新" : "模板已创建");
      setEditorOpen(false);
      setFile(null);
      await refresh();
    } catch (err) {
      message.error(err instanceof Error && err.message ? err.message : "保存模板失败");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (row: SceneTemplateCard) => {
    Modal.confirm({
      title: `删除模板「${row.name}」？`,
      content: "已有已发布场景引用这个模板时，平台会拒绝删除。",
      okText: "删除",
      okButtonProps: { danger: true },
      cancelText: "取消",
      onOk: async () => {
        try {
          await getSceneTemplateApi().delete(row.id);
          message.success("已删除");
          await refresh();
        } catch (err) {
          message.error(err instanceof Error && err.message ? err.message : "删除失败（可能仍被已发布场景引用）");
        }
      },
    });
  };

  const createSceneFrom = (row: SceneTemplateCard) => {
    const base = customerId ? routes.customerScenes(customerId) : routes.selectCustomer;
    nav(`${base}?templateId=${encodeURIComponent(row.id)}`);
  };

  return (
    <EntryChrome crumbs={<b>模板库</b>} brandTo={brandPath(role)}>
      <div className={styles.main}>
        <div className={styles.pageHead}>
          <div>
            <h1>模板库</h1>
            <p className={styles.sub}>
              纯净保留「山西省第五人民医院 · 院区冷热源」与「风冷热泵冷热机柜组（含 HMI Schema 状态与动作绑定）」两套 GLB 三维可视化模板。
            </p>
          </div>
          <Space>
            <Button onClick={() => setManualOpen(true)}>📘 30RBRQ065-750VHS 机组手册</Button>
            <button type="button" className={styles.primary} disabled={!connected} onClick={openCreate}>
              新建模板
            </button>
          </Space>
        </div>

        {error ? <div className={styles.error}>{error}</div> : null}
        {packsFallback ? (
          <div className={styles.draft}>套装接口不可用，已用内置列表兜底（hvac-hud-v1 / campus-daynight-v1）。</div>
        ) : null}

        <div className={styles.grid}>
          {rows.map((row) => {
            const hasBoundModel = Boolean(row.glbObjectKey || row.hasModel);
            const isChillerTpl = row.id === CHILLER_UNIT_TEMPLATE_ID || (/机柜|机组|热泵/i.test(row.name) && !/医院|院区/i.test(row.name));
            return (
              <article key={row.id} className={styles.tile}>
                <div className={styles.thumb}>
                  {hasBoundModel
                    ? isChillerTpl
                      ? "GLB 三维机理模型 · 含 hmi-scene/1 状态动作 Schema"
                      : "GLB 全院区建筑与供回水管网模型"
                    : "未上传模型"}
                </div>
                <div className={styles.titleRow}>
                  <h2 className={styles.tileTitle}>{row.name}</h2>
                  {row.templateVersion ? <span className={styles.tag}>v{row.templateVersion}</span> : null}
                  {hasBoundModel ? <span className={styles.tag}>{isChillerTpl ? "HMI-GLB" : "GLB"}</span> : <span className={styles.tag}>缺模型</span>}
                </div>
                <div className={styles.tileMeta}>
                  <span>套装 {row.stylePack || "—"}</span>
                  <span>模型 {hasBoundModel ? (isChillerTpl ? "已绑定（9模块机+泵阀水流）" : "已绑定（院区+管网）") : "未绑定"}</span>
                </div>
                {row.description ? (
                  <p className={styles.sub} style={{ margin: "8px 0 0" }}>{row.description}</p>
                ) : null}
                <div className={styles.tileActions}>
                  <button type="button" className={styles.link} disabled={!hasBoundModel} onClick={() => createSceneFrom(row)}>
                    用它建场景
                  </button>
                  {isChillerTpl ? (
                    <button type="button" className={styles.link} onClick={() => setManualOpen(true)}>
                      📘 机组手册
                    </button>
                  ) : null}
                  <button type="button" className={styles.link} onClick={() => openEdit(row)}>
                    编辑
                  </button>
                  <button
                    type="button"
                    className={styles.link}
                    onClick={() => setFilesOf(row)}
                    data-testid="open-template-files"
                    data-template-id={row.id}
                  >
                    文件
                  </button>
                  <button type="button" className={styles.link} onClick={() => void remove(row)}>
                    删除
                  </button>
                </div>
              </article>
            );
          })}
          {!loading && rows.length === 0 && !error ? (
            <div className={styles.emptyPane}>
              还没有模板。新建一个模板并上传 GLB，之后就能一键生成新场景。
            </div>
          ) : null}
          {loading ? <div className={styles.emptyPane}>加载中…</div> : null}
        </div>
      </div>

      <Modal
        title={editing ? "编辑模板" : "新建模板"}
        open={editorOpen}
        onCancel={() => setEditorOpen(false)}
        footer={
          <Space>
            <Button onClick={() => setEditorOpen(false)}>取消</Button>
            <Button type="primary" loading={busy} onClick={() => void submit()}>
              {editing ? "保存" : "创建"}
            </Button>
          </Space>
        }
        width={620}
        centered
      >
        <Form form={form} layout="vertical" style={{ marginTop: 8 }}>
          <Form.Item label="模板名称" name="name" rules={[{ required: true, message: "请填写模板名称" }]}>
            <Input placeholder="例如：冷热站标准版" maxLength={80} />
          </Form.Item>
          <Form.Item label="说明" name="description">
            <Input.TextArea rows={2} placeholder="这个模板适合什么场景" maxLength={200} />
          </Form.Item>
          <Form.Item label="版本" name="templateVersion" rules={[{ required: true, message: "请填写版本" }]}>
            <Input placeholder="1.0.0" maxLength={24} />
          </Form.Item>
          <Form.Item
            label="风格套装"
            name="stylePack"
            extra={packsFallback ? "套装接口不可用，已用内置列表兜底" : "实例化时会沿用到场景 settings"}
          >
            <Select
              allowClear
              placeholder="选择风格套装"
              options={packs.map((item) => ({
                value: item.stylePack,
                label: `${item.label}（${item.stylePack}）`,
              }))}
            />
          </Form.Item>
          <Form.Item
            label={editing?.glbObjectKey ? "替换模型（可选）" : "模型文件"}
            extra={
              editing?.glbObjectKey
                ? "已绑定模型，选择新文件会替换。不选则保持原模型。"
                : "支持上传标准 .glb / .gltf 三维网格模型（可内嵌 hmi-scene/1 Schema），最大 48MB。"
            }
          >
            <Upload
              accept=".glb,.gltf"
              maxCount={1}
              fileList={file ? ([{ uid: "glb", name: file.name, status: "done" }] as UploadFile[]) : []}
              beforeUpload={(next) => {
                if (takeFile(next)) setFile(next);
                return false;
              }}
              onRemove={() => setFile(null)}
            >
              <Button>选择或拖入 GLB 模型文件</Button>
            </Upload>
            {file ? (
              <Typography.Text type="secondary">
                {file.name} · {(file.size / 1024 / 1024).toFixed(2)} MB
              </Typography.Text>
            ) : null}
          </Form.Item>
        </Form>
      </Modal>

      <TemplateFileExplorer
        open={filesOf != null}
        template={filesOf}
        onClose={() => setFilesOf(null)}
      />

      <UnitManualDrawer
        open={manualOpen}
        onClose={() => setManualOpen(false)}
      />
    </EntryChrome>
  );
}
