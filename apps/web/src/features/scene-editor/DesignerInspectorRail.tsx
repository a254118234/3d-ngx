import { Input, Select, Slider } from "antd";
import { useState } from "react";
import type { SceneWidget } from "@idt/data-adapter";
import { widgetDefinitionOf, widgetLabelOf } from "../scene-widgets/widget-definition-registry";
import { WidgetThumbnail } from "../scene-widgets/WidgetThumbnail";
import styles from "./DesignerInspectorRail.module.css";

type InspectorTab = "style" | "data";

export function DesignerInspectorRail({
  widget,
  onChange,
  onApplyRecommendation,
  onDuplicate,
  onDelete,
  onClose,
}: {
  widget?: SceneWidget;
  onChange: (patch: Partial<SceneWidget>) => void;
  onApplyRecommendation: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<InspectorTab>("style");
  const definition = widget ? widgetDefinitionOf(widget.type) : undefined;

  if (!widget) {
    return (
      <aside className={styles.rail} data-testid="designer-inspector-rail">
        <div className={styles.emptyTitle}>未选择卡片</div>
        <p className={styles.emptyText}>从左侧拖入业务卡片，或点击画布中的卡片开始配置。</p>
      </aside>
    );
  }

  return (
    <aside className={styles.rail} data-testid="designer-inspector-rail">
      <header className={styles.header}>
        <div className={styles.headerText}>
          <strong>{widget.title || "卡片配置"}</strong>
          <span>{definition?.categoryLabel || "业务组件"} · {widgetLabelOf(widget.type)}</span>
        </div>
        <div className={styles.headerActions}>
          <button type="button" className={styles.headerAction} data-testid="duplicate-selected-widget" onClick={onDuplicate}>
            复制
          </button>
          <button type="button" className={`${styles.headerAction} ${styles.headerActionDanger}`} data-testid="delete-selected-widget" onClick={onDelete}>
            删除
          </button>
        </div>
        <button type="button" className={styles.close} onClick={onClose} aria-label="关闭检查器">×</button>
      </header>
      <div className={styles.tabs} role="tablist" aria-label="卡片配置分类">
        {(["style", "data"] as InspectorTab[]).map((key) => (
          <button
            type="button"
            key={key}
            className={tab === key ? styles.tabActive : styles.tab}
            onClick={() => setTab(key)}
          >
            {key === "style" ? "样式" : "数据"}
          </button>
        ))}
      </div>

      {tab === "style" ? (
        <div className={styles.body}>
          <section className={styles.card}>
            <div className={styles.cardTitle}>基础信息</div>
            <label className={styles.field}>标题<Input value={widget.title ?? ""} onChange={(event) => onChange({ title: event.target.value })} /></label>
            <label className={styles.field}>副标题<Input value={widget.subtitle ?? ""} onChange={(event) => onChange({ subtitle: event.target.value })} placeholder="例如：PLANT STATUS" /></label>
          </section>
          <section className={styles.card}>
            <div className={styles.cardTitle}>布局与透明度</div>
            <div className={styles.twoCols}>
              <label className={styles.field}>X (%)<Input type="number" value={widget.x} onChange={(event) => onChange({ x: Number(event.target.value) || 0 })} /></label>
              <label className={styles.field}>Y (%)<Input type="number" value={widget.y} onChange={(event) => onChange({ y: Number(event.target.value) || 0 })} /></label>
              <label className={styles.field}>宽度 (%)<Input type="number" value={widget.w} onChange={(event) => onChange({ w: Number(event.target.value) || 1 })} /></label>
              <label className={styles.field}>高度 (%)<Input type="number" value={widget.h} onChange={(event) => onChange({ h: Number(event.target.value) || 1 })} /></label>
            </div>
            <label className={styles.field}>
              <span className={styles.rangeLabel}><span>玻璃透明度</span><b>{Math.round((widget.style?.opacity ?? 0.28) * 100)}%</b></span>
              <Slider min={0.25} max={0.75} step={0.01} value={widget.style?.opacity ?? 0.28} onChange={(value) => onChange({ style: { ...widget.style, opacity: Number(value) } })} />
            </label>
          </section>
        </div>
      ) : null}

      {tab === "data" ? (
        <div className={styles.body}>
          <section className={styles.definitionCard}>
            <div className={styles.definitionThumb}>
              <WidgetThumbnail
                type={widget.type}
                variant={widget.variant}
                aria-label={`${widget.title || widgetLabelOf(widget.type)} 缩略图`}
              />
            </div>
            <div className={styles.definitionText}>
              <strong>{widgetLabelOf(widget.type)}</strong>
              <span>{definition?.categoryLabel || "业务组件"}</span>
              <small>拖入画布后，数据配置会立即作用于这张卡片。</small>
            </div>
          </section>
          <section className={styles.card}>
            <div className={styles.cardTitle}>数据设置</div>
            <p className={styles.helper}>常用业务卡片已经带有推荐指标。只有需要自定义数据时，才修改下面的高级设置。</p>
            <button type="button" className={styles.recommendButton} data-testid="apply-recommended-widget-data" onClick={onApplyRecommendation}>
              使用推荐指标
            </button>
            <div className={styles.dataSummary}>
              <span>当前来源</span><b>{widget.dataSource === "energy" ? "能耗统计" : "实时设备"}</b>
              <span>指标槽位</span><b>{widget.slots?.length ?? 0} 个</b>
              <span>项目范围</span><b>{widget.scope?.siteName || "未指定"}</b>
            </div>
            <label className={styles.field}>数据类型<Select value={widget.dataSource ?? "telemetry"} options={[{ value: "telemetry", label: "实时数据" }, { value: "energy", label: "能耗统计" }]} onChange={(value) => onChange({ dataSource: value })} /></label>
            {widget.slots?.length ? widget.slots.map((slot, index) => (
              <div key={`${slot.key}-${index}`} className={styles.slot}>
                <div className={styles.slotHead}><span>{slot.label || `指标 ${index + 1}`}</span></div>
                <div className={styles.twoCols}>
                  <label className={styles.field}>指标名称<Input value={slot.telemetryKey ?? ""} placeholder="例如：冷冻水出水温度" onChange={(event) => onChange({ slots: widget.slots?.map((item, i) => i === index ? { ...item, telemetryKey: event.target.value } : item) })} /></label>
                  <label className={styles.field}>单位<Input value={slot.unit ?? ""} onChange={(event) => onChange({ slots: widget.slots?.map((item, i) => i === index ? { ...item, unit: event.target.value } : item) })} /></label>
                </div>
              </div>
            )) : <p className={styles.emptyText}>这类卡片暂无测点槽位，可在模板或业务卡片中添加。</p>}
          </section>
        </div>
      ) : null}

    </aside>
  );
}
