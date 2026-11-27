import { Input, Modal, Button } from "antd";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  GuardHttpError,
  getGuardStatus,
  getProviderKind,
  getSceneTemplateApi,
  type SceneTemplateCard,
} from "@idt/data-adapter";
import {
  builtinLayoutCards,
  builtinLayoutId,
  filterSceneTemplates,
  isBuiltinLayoutCard,
  previewRegions,
  resolveLayoutForSceneTemplate,
  templateHasModel,
} from "./template-picker";
import styles from "./TemplatePickerDialog.module.css";

export interface TemplatePickerDialogProps {
  open: boolean;
  /** 当前已选中的卡片 id（平台模板 id 或 `builtin:xxx`） */
  selectedId?: string | null;
  onClose: () => void;
  onPick: (template: SceneTemplateCard, layoutId: string) => void;
}

type LoadState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "ready"; templates: SceneTemplateCard[]; degradedNote?: string }
  | { kind: "error"; message: string };

export function TemplatePickerDialog({ open, selectedId, onClose, onPick }: TemplatePickerDialogProps) {
  const [state, setState] = useState<LoadState>({ kind: "idle" });
  const [query, setQuery] = useState("");

  const connected = getProviderKind() === "guard" && getGuardStatus().connected;

  const load = useCallback(async () => {
    if (!connected) {
      setState({
        kind: "ready",
        templates: [],
        degradedNote: "未连接平台：只显示内置布局。连上平台后这里会列出公共场景模板。",
      });
      return;
    }
    setState({ kind: "loading" });
    try {
      const templates = await getSceneTemplateApi().options();
      setState({ kind: "ready", templates });
    } catch (error) {
      const status = error instanceof GuardHttpError ? error.status : undefined;
      if (status === 404) {
        setState({
          kind: "ready",
          templates: [],
          degradedNote:
            "平台尚未提供模板清单接口（/api/energy/scene-template-options 返回 404）。" +
            "后端升级后点「刷新」即可看到公共模板；现在只能用内置布局。",
        });
        return;
      }
      const message = error instanceof Error ? error.message : "网络异常";
      setState({ kind: "error", message });
    }
  }, [connected]);

  useEffect(() => {
    if (!open) return;
    if (state.kind === "idle") void load();
  }, [open, state.kind, load]);

  const platformTemplates = useMemo(() => {
    const raw = state.kind === "ready" ? state.templates : [];
    return raw.filter(
      (t) =>
        !/^(dash-tpl-|baseline-tpl-|mirror-)/i.test(t.id) &&
        !/\.(splat|ply|sog|ksplat)$/i.test(t.glbObjectKey ?? "") &&
        !/高斯|泼溅|3dgs|gsplat/i.test(`${t.name} ${t.description ?? ""}`),
    );
  }, [state]);
  const builtins = useMemo(() => builtinLayoutCards(), []);

  /*
   * 当平台已返回标准 GLB 模板（第五人民医院院区 + 风冷热泵冷热机柜组）时，
   * 仅展示这两套纯净模板，不再叠加多余的内置空骨架卡片；仅离线/无模板时回退内置布局。
   */
  const visible = useMemo(() => {
    const filteredPlatform = filterSceneTemplates(platformTemplates, query);
    if (platformTemplates.length > 0) {
      return filteredPlatform;
    }
    return filterSceneTemplates(builtins, query);
  }, [platformTemplates, builtins, query]);

  const counts = {
    platform: platformTemplates.length,
    builtin: platformTemplates.length > 0 ? 0 : builtins.length,
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={null}
      width={1180}
      centered
      destroyOnClose={false}
      className={styles.modalShell}
      styles={{ body: { padding: 0 } }}
      title={null}
    >
      <div className={styles.shell} data-testid="template-picker-dialog">
        <header className={styles.head}>
          <div>
            <h2 className={styles.title}>
              模板中心
              <span className={styles.titleMark} aria-hidden>⌜</span>
            </h2>
            <p className={styles.lead}>
              选择可复用的 GLB 三维场景模板（山西省第五人民医院院区 / 风冷热泵冷热机柜组）。
            </p>
          </div>
          <div className={styles.headRight}>
            <Input.Search
              allowClear
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索模板名称、风格套装"
              className={styles.search}
            />
            <Button size="small" onClick={() => void load()} loading={state.kind === "loading"}>
              刷新
            </Button>
          </div>
        </header>

        {state.kind === "ready" && state.degradedNote ? (
          <div className={styles.notice} data-testid="template-picker-degraded">
            {state.degradedNote}
          </div>
        ) : null}
        {state.kind === "error" ? (
          <div className={`${styles.notice} ${styles.noticeError}`} data-testid="template-picker-error">
            模板库读取失败：{state.message}。下面只列出内置布局，仍可继续创建场景。
          </div>
        ) : null}

        {state.kind === "loading" ? (
          <div className={styles.skeletonGrid} aria-busy="true">
            {[0, 1].map((key) => (
              <div key={key} className={styles.skeletonCard} />
            ))}
          </div>
        ) : visible.length === 0 ? (
          <div className={styles.empty}>
            <div className={styles.emptyIcon} aria-hidden>▦</div>
            <b>没有匹配「{query}」的模板</b>
            <span className={styles.emptyHint}>换个关键词，或清空搜索框查看全部。</span>
          </div>
        ) : (
          <div className={styles.grid} data-testid="template-picker-grid">
            {visible.map((template) => {
              const layout = isBuiltinLayoutCard(template)
                ? { layoutId: builtinLayoutId(template), note: "内置布局", matchedBy: "keyword" as const }
                : resolveLayoutForSceneTemplate(template);
              const regions = previewRegions(layout.layoutId);
              const active = template.id === selectedId;
              return (
                <article
                  key={template.id}
                  className={`${styles.card} ${active ? styles.cardActive : ""}`}
                  data-testid="template-picker-card"
                  data-template-id={template.id}
                  data-active={active ? "true" : "false"}
                >
                  <div className={styles.cardTop}>
                    {isBuiltinLayoutCard(template) ? (
                      <span className={`${styles.tag} ${styles.tagMuted}`}>内置布局</span>
                    ) : (
                      <span className={`${styles.tag} ${templateHasModel(template) ? styles.tagGreen : styles.tagGold}`}>
                        {templateHasModel(template) ? "GLB 含模型" : "仅布局"}
                      </span>
                    )}
                    {template.templateVersion ? (
                      <span className={styles.cardVersion}>{template.templateVersion}</span>
                    ) : null}
                  </div>

                  <div
                    className={styles.preview}
                    data-layout={layout.layoutId}
                    role="img"
                    aria-label={`${template.name} 布局预览`}
                  >
                    <div className={styles.previewBar}>
                      <span>{layout.layoutId.toUpperCase().replace(/-/g, " ")}</span>
                      <span className={styles.previewDots} aria-hidden>●●●</span>
                    </div>
                    <div className={styles.previewStage}>
                      {regions.map((region) => (
                        <span
                          key={region.id}
                          className={`${styles.previewRegion} ${region.isTitle ? styles.previewTitle : ""}`}
                          style={{
                            left: `${region.x}%`,
                            top: `${region.y}%`,
                            width: `${region.w}%`,
                            height: `${region.h}%`,
                          }}
                          title={region.title}
                        />
                      ))}
                      {regions.length === 0 ? (
                        <span className={styles.previewEmpty}>无布局信息</span>
                      ) : null}
                    </div>
                  </div>

                  <h3 className={styles.cardName}>{template.name}</h3>
                  <p className={styles.cardDesc}>
                    {template.description || (isBuiltinLayoutCard(template) ? "内置大屏布局，可直接使用。" : "这个模板还没有填写描述。")}
                  </p>

                  <div className={styles.cardMeta}>
                    <span className={styles.layoutNote}>{layout.note}</span>
                    {!isBuiltinLayoutCard(template) && template.stylePack ? (
                      <span className={styles.packNote} title="风格套装会一并带到新场景">
                        {template.stylePack}
                      </span>
                    ) : null}
                  </div>

                  <div className={styles.cardFoot}>
                    <span className={styles.cardCount}>{counts.platform > 0 ? "平台 GLB 模板" : ""}</span>
                    <Button
                      type="primary"
                      size="small"
                      className={styles.pickButton}
                      onClick={() => onPick(template, layout.layoutId)}
                      data-testid="template-picker-use"
                    >
                      {active ? "已选择" : "使用模板"}
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        <footer className={styles.foot}>
          <span>
            模型与风格套装存放在平台对象存储，新建场景时由服务端复制一份到该场景名下，之后改模型不会影响模板本身。
          </span>
          <span className={styles.footCount}>
            平台模板 {counts.platform}{counts.builtin > 0 ? ` · 内置布局 ${counts.builtin}` : ""}
          </span>
        </footer>
      </div>
    </Modal>
  );
}
