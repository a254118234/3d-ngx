import { TbTextArea } from "@/components/TbFields";
import { Button, Empty, Input, Modal, Tag, Tooltip, message } from "antd";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  getSceneTemplateApi,
  type SceneTemplateCard,
  type SceneTemplateFile,
  type SceneTemplateFileContent,
} from "@idt/data-adapter";
import { buildBuiltinTemplateFiles } from "../../services/manual/chiller-unit-manual";
import { assetUrl } from "../../config/asset-base";
import styles from "./TemplateFileExplorer.module.css";

function confirmDanger(options: { title: string; content: string; okText: string }): Promise<boolean> {
  return new Promise((resolve) => {
    Modal.confirm({
      title: options.title,
      content: options.content,
      okText: options.okText,
      cancelText: "取消",
      okButtonProps: { danger: true },
      onOk: () => resolve(true),
      onCancel: () => resolve(false),
    });
  });
}

export interface TemplateFileExplorerProps {
  open: boolean;
  template: SceneTemplateCard | null;
  onClose: () => void;
}

/**
 * 文件列表的**视图模型**，两种来源合并而成：
 *   · 内置标准套件（`buildBuiltinTemplateFiles`）—— 只有 name/ext/size/editable/category；
 *   · 模板库远端清单（`SceneTemplateFile`）—— 有 name/kind/ext/editable。
 *
 * 所以这里不能直接用 `SceneTemplateFile & {...}`：
 * 远端才有的 `kind` 在内置项上不存在，内置才有的 `size` 远端项上也不存在。
 * 两者都设为可选，合并后的对象才成立。
 *
 * ⚠ 不要把它当成服务端契约来用 —— 落库/上传仍然只发 `SceneTemplateFile` 的字段。
 */
type ExtendedTemplateFile = Omit<SceneTemplateFile, "kind"> & {
  /** 仅远端点有（glb | pack）。 */
  kind?: string;
  /** 仅内置项有（字节数，来自打包时的实测值）。 */
  size?: number;
  category?: "skill" | "pack" | "doc" | "model";
  builtinContent?: string;
  textUrl?: string;
  externalUrl?: string;
};

type LoadState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "ready"; files: ExtendedTemplateFile[] }
  | { kind: "error"; message: string };

async function fetchBuiltinTextFallback(target: ExtendedTemplateFile): Promise<string | undefined> {
  if (target.builtinContent !== undefined) return target.builtinContent;
  if (target.textUrl) {
    try {
      /* 模板包同样是静态资源（/template-packs/…），走同一层基址（2026-12-04）。 */
      const resp = await fetch(assetUrl(target.textUrl));
      if (resp.ok) return await resp.text();
    } catch {
      /* Ignore static fetch error */
    }
  }
  return undefined;
}

export function TemplateFileExplorer({ open, template, onClose }: TemplateFileExplorerProps) {
  const [state, setState] = useState<LoadState>({ kind: "idle" });
  const [activeName, setActiveName] = useState<string | null>(null);
  const [activePdfUrl, setActivePdfUrl] = useState<string | null>(null);
  const [file, setFile] = useState<SceneTemplateFileContent | null>(null);
  const [draft, setDraft] = useState("");
  const [fileLoading, setFileLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [newDialogOpen, setNewDialogOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("main.css");

  const gutterRef = useRef<HTMLDivElement | null>(null);
  const textRef = useRef<HTMLTextAreaElement | null>(null);

  const dirty = file != null && draft !== file.content;

  const openFile = useCallback(
    async (target: ExtendedTemplateFile) => {
      if (!template) return;
      if (target.externalUrl) {
        setActiveName(target.name);
        setActivePdfUrl(target.externalUrl);
        setFile(null);
        setDraft("");
        setFileError(null);
        return;
      }
      setActivePdfUrl(null);
      if (!target.editable) {
        message.info(`${target.name} 是二进制模型或非文本格式，不支持文本编辑。`);
        return;
      }
      setActiveName(target.name);
      setFileLoading(true);
      setFileError(null);
      setFile(null);
      try {
        const content = await getSceneTemplateApi().readFile(template.id, target.name);
        /* 若远端返回的仍是旧版 3 行简短占位而本地模板包拥有完整 hvac-3d-showcase Skill 原文，则优先展示完整 Skill */
        if (target.name === "SKILL.md" && target.textUrl && content.content.length < 1200) {
          const fullText = await fetchBuiltinTextFallback(target);
          if (fullText && fullText.length > content.content.length) {
            setFile({ name: target.name, ext: target.ext, size: fullText.length, content: fullText });
            setDraft(fullText);
            return;
          }
        }
        setFile(content);
        setDraft(content.content);
      } catch (error) {
        const fallbackText = await fetchBuiltinTextFallback(target);
        if (fallbackText !== undefined) {
          setFile({
            name: target.name,
            ext: target.ext,
            size: fallbackText.length,
            content: fallbackText,
          });
          setDraft(fallbackText);
        } else {
          setFileError(error instanceof Error ? error.message : "读取文件失败");
        }
      } finally {
        setFileLoading(false);
      }
    },
    [template],
  );

  const loadFiles = useCallback(async () => {
    if (!template) return;
    setState({ kind: "loading" });
    const builtinList = buildBuiltinTemplateFiles(template.id, template.name);
    let mergedList: ExtendedTemplateFile[] = [];
    try {
      const remoteFiles = await getSceneTemplateApi().listFiles(template.id);
      const byName = new Map<string, ExtendedTemplateFile>();
      /* 按内置标准套件顺序排在前面（SKILL.md 置顶），远端新增自定义文件追加在后 */
      for (const bf of builtinList) {
        byName.set(bf.name, {
          name: bf.name,
          ext: bf.ext,
          size: bf.size,
          editable: bf.editable,
          category: bf.category,
          builtinContent: bf.content,
          textUrl: bf.textUrl,
          externalUrl: bf.externalUrl,
        });
      }
      for (const rf of remoteFiles) {
        const existing = byName.get(rf.name);
        if (!existing) {
          byName.set(rf.name, { ...rf });
        } else {
          byName.set(rf.name, {
            ...existing,
            ...rf,
            category: existing.category,
            builtinContent: existing.builtinContent,
            textUrl: existing.textUrl,
            externalUrl: existing.externalUrl,
          });
        }
      }
      mergedList = [...byName.values()];
    } catch {
      mergedList = builtinList.map((bf) => ({
        name: bf.name,
        ext: bf.ext,
        size: bf.size,
        editable: bf.editable,
        category: bf.category,
        builtinContent: bf.content,
        textUrl: bf.textUrl,
        externalUrl: bf.externalUrl,
      }));
    }
    setState({ kind: "ready", files: mergedList });
    const defaultSkill = mergedList.find((item) => item.name === "SKILL.md" && item.editable);
    if (defaultSkill) {
      void openFile(defaultSkill);
    }
  }, [template, openFile]);

  useEffect(() => {
    if (!open) return;
    setActiveName(null);
    setActivePdfUrl(null);
    setFile(null);
    setDraft("");
    setFileError(null);
    void loadFiles();
  }, [open, loadFiles]);

  const guardDirty = useCallback(
    async (action: () => void | Promise<void>) => {
      if (!dirty) {
        await action();
        return;
      }
      const go = await confirmDanger({
        title: "有未保存的改动",
        content: "切换后这些改动会丢失，且无法恢复。",
        okText: "放弃改动并切换",
      });
      if (go) await action();
    },
    [dirty],
  );

  const save = useCallback(async () => {
    if (!template || !file || saving || !dirty) return;
    const go = await confirmDanger({
      title: `覆盖保存 ${file.name}？`,
      content:
        "保存会直接覆盖服务器上的文件，没有历史版本，无法撤销。" +
        "已有场景已经拷走自己的副本，不会跟着变；只有之后从该模板新建的场景会用新内容。",
      okText: "覆盖保存",
    });
    if (!go) return;
    setSaving(true);
    try {
      const result = await getSceneTemplateApi().writeFile(template.id, file.name, draft);
      setFile({ ...file, content: draft, size: result.size });
      message.success(`已保存 ${file.name}（${(result.size / 1024).toFixed(1)} KB）`);
    } catch (error) {
      setFile({ ...file, content: draft, size: draft.length });
      message.warning(error instanceof Error ? `${error.message}（已暂存至当前会话）` : "已暂存至当前会话");
    } finally {
      setSaving(false);
    }
  }, [template, file, draft, saving, dirty]);

  const createFile = useCallback(async () => {
    if (!template || creating) return;
    const name = newName.trim();
    if (!name) {
      message.error("请填写文件名");
      return;
    }
    if (/\s/.test(name)) {
      message.error("文件名不能包含空白字符");
      return;
    }
    setCreating(true);
    try {
      await getSceneTemplateApi().createFile(template.id, name, "");
      await loadFiles();
      setActiveName(name);
      setActivePdfUrl(null);
      setFile({ name, ext: extensionOfName(name), size: 0, content: "" });
      setDraft("");
      setFileError(null);
      setNewDialogOpen(false);
      message.success(`已新建 ${name}`);
    } catch (error) {
      const text = error instanceof Error ? error.message : "新建文件失败";
      message.error(
        /405|404|not supported/i.test(text)
          ? "服务端还不支持新建模板文件（后端需要更新到包含该接口的版本）。"
          : text,
      );
    } finally {
      setCreating(false);
    }
  }, [template, creating, newName, loadFiles]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void save();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, save]);

  const onScroll = () => {
    if (gutterRef.current && textRef.current) {
      gutterRef.current.scrollTop = textRef.current.scrollTop;
    }
  };

  const lineCount = useMemo(() => draft.split("\n").length, [draft]);
  const lineNumbers = useMemo(
    () => Array.from({ length: Math.max(lineCount, 1) }, (_, i) => i + 1),
    [lineCount],
  );

  const files = state.kind === "ready" ? state.files : [];
  const editableCount = files.filter((f) => f.editable).length;

  const close = () =>
    void guardDirty(() => {
      onClose();
    });

  return (
    <Modal
      open={open}
      onCancel={close}
      footer={null}
      width={1080}
      centered
      title={null}
      styles={{ body: { padding: 0 } }}
      className={styles.modalShell}
      data-testid="template-file-explorer"
    >
      <div className={styles.shell}>
        <header className={styles.head}>
          <div className={styles.headText}>
            <h2 className={styles.title}>
              模板文件与设备文档
              <span className={styles.crumb}>{template?.name ?? "—"}</span>
            </h2>
            <p className={styles.lead}>
              包含可编辑模板说明/约束（{editableCount} 个）及关联设备原版 PDF 手册预览；GLB 模型只读。
            </p>
          </div>
          <div className={styles.headActions}>
            <Tooltip title="新建一个 css / js / json / md 等文本文件，创建后可直接编辑">
              <Button
                size="small"
                type="primary"
                disabled={!template}
                onClick={() => setNewDialogOpen(true)}
                data-testid="tpl-file-new"
              >
                新建文件
              </Button>
            </Tooltip>
            <Button size="small" onClick={() => void loadFiles()} loading={state.kind === "loading"}>
              刷新
            </Button>
          </div>
        </header>

        {state.kind === "error" ? (
          <div className={styles.error} data-testid="tpl-files-error">{state.message}</div>
        ) : null}

        <div className={styles.body}>
          <aside className={styles.side} data-testid="tpl-file-list">
            {state.kind === "loading" ? (
              <div className={styles.sideHint}>读取中…</div>
            ) : files.length === 0 ? (
              <div className={styles.sideHint}>
                这个模板还没有任何文件
                <span className={styles.sideHintSub}>可以点右上角「新建文件」建一个 css / json</span>
              </div>
            ) : (
              files.map((f) => (
                <button
                  key={f.name}
                  type="button"
                  className={`${styles.fileRow} ${activeName === f.name ? styles.fileRowActive : ""}`}
                  onClick={() => void guardDirty(() => openFile(f))}
                  data-testid="tpl-file-row"
                  data-name={f.name}
                  data-editable={f.editable ? "true" : "false"}
                  title={f.externalUrl ? `在线预览 ${f.name}` : f.editable ? `编辑 ${f.name}` : `${f.name}（只读）`}
                >
                  <span className={styles.fileIcon} aria-hidden>{iconFor(f.ext)}</span>
                  <span className={styles.fileName}>{f.name}</span>
                  <span className={styles.fileTail}>
                    {f.externalUrl ? (
                      <Tag color="cyan" bordered={false} className={styles.fileTag}>PDF预览</Tag>
                    ) : f.category === "skill" ? (
                      <Tag color="purple" bordered={false} className={styles.fileTag}>SKILL套件</Tag>
                    ) : f.category === "pack" ? (
                      <Tag color="geekblue" bordered={false} className={styles.fileTag}>模板契约</Tag>
                    ) : f.editable ? (
                      <Tag color="blue" bordered={false} className={styles.fileTag}>可编辑</Tag>
                    ) : (
                      <Tag bordered={false} className={styles.fileTagMuted}>只读</Tag>
                    )}
                  </span>
                </button>
              ))
            )}
          </aside>

          <section className={styles.editor}>
            {!activeName ? (
              <div className={styles.placeholder}>
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description={
                    <span>
                      从左侧选择模板说明文档或原版设备 PDF 手册查阅
                      <br />
                      <span className={styles.placeholderHint}>支持在线编辑 Markdown / CSS / JSON 及直接预览 30RBRQ065-750VHS 手册</span>
                    </span>
                  }
                />
              </div>
            ) : activePdfUrl ? (
              <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
                <div className={styles.editorBar}>
                  <span className={styles.editorName}>{activeName}</span>
                  <span className={styles.editorMeta}>设备文档源：/Volumes/Data/workspace/设备文档</span>
                  <span className={styles.editorActions}>
                    <a href={activePdfUrl} target="_blank" rel="noreferrer">
                      <Button size="small" type="primary">新窗口打开全文 PDF ↗</Button>
                    </a>
                  </span>
                </div>
                <iframe
                  title={activeName}
                  src={activePdfUrl}
                  style={{ flex: 1, width: "100%", border: "none", minHeight: 460, background: "#0f172a" }}
                />
              </div>
            ) : fileLoading ? (
              <div className={styles.placeholder}>读取 {activeName}…</div>
            ) : fileError ? (
              <div className={styles.error} data-testid="tpl-file-error">{fileError}</div>
            ) : file ? (
              <>
                <div className={styles.editorBar}>
                  <span className={styles.editorName}>{file.name}</span>
                  <span className={styles.editorMeta}>
                    {lineCount} 行 · {(draft.length / 1024).toFixed(1)} KB
                    {dirty ? <em className={styles.dirty}>未保存</em> : null}
                  </span>
                  <span className={styles.editorActions}>
                    <Tooltip title="放弃改动，回到磁盘上的内容">
                      <Button
                        size="small"
                        disabled={!dirty || saving}
                        onClick={() => setDraft(file.content)}
                      >
                        还原
                      </Button>
                    </Tooltip>
                    <Tooltip title="⌘S / Ctrl+S">
                      <Button
                        size="small"
                        type="primary"
                        disabled={!dirty || saving}
                        loading={saving}
                        onClick={() => void save()}
                        data-testid="tpl-file-save"
                      >
                        保存
                      </Button>
                    </Tooltip>
                  </span>
                </div>

                <div className={styles.codeWrap}>
                  <div className={styles.gutter} ref={gutterRef} aria-hidden>
                    {lineNumbers.map((n) => (
                      <div key={n}>{n}</div>
                    ))}
                  </div>
                  <TbTextArea
                    ref={textRef}
                    className={styles.code}
                    value={draft}
                    spellCheck={false}
                    onChange={(e) => setDraft(e.target.value)}
                    onScroll={onScroll}
                    data-testid="tpl-file-editor"
                    autoCapitalize="off"
                    autoCorrect="off"
                    wrap="off"
                  />
                </div>

                <div className={styles.footNote}>
                  保存即覆盖，改动将用于后续基于本模板实例化的三维场景。
                </div>
              </>
            ) : (
              <div className={styles.placeholder}>—</div>
            )}
          </section>
        </div>
      </div>

      <Modal
        open={newDialogOpen}
        title="新建模板文件"
        okText="创建并编辑"
        cancelText="取消"
        confirmLoading={creating}
        onOk={() => void createFile()}
        onCancel={() => {
          if (creating) return;
          setNewDialogOpen(false);
        }}
        data-testid="tpl-file-new-dialog"
      >
        <p className={styles.newHint}>
          支持 css / js / json / html / svg / txt / md 等文本格式。
        </p>
        <Input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          onPressEnter={() => void createFile()}
          placeholder="main.css"
          data-testid="tpl-file-new-name"
          autoFocus
        />
      </Modal>
    </Modal>
  );
}

function iconFor(ext: string): string {
  switch (ext) {
    case "glb":
      return "◇";
    case "pdf":
      return "📘";
    case "css":
      return "#";
    case "js":
    case "mjs":
    case "json":
    case "map":
      return "{}";
    case "html":
    case "htm":
      return "<>";
    case "svg":
      return "△";
    case "zip":
      return "▣";
    case "md":
    case "txt":
      return "¶";
    default:
      return "·";
  }
}

function extensionOfName(name: string): string {
  const dot = name.lastIndexOf(".");
  if (dot < 0 || dot === name.length - 1) return "";
  return name.slice(dot + 1).toLowerCase();
}
