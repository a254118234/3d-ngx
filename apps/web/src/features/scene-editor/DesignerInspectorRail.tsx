import { Input, Select, Slider } from "antd";
import { useMemo, useState } from "react";
import type { SceneWidget } from "@idt/data-adapter";
import type { Device } from "@idt/shared-types";
import { widgetDefinitionOf, widgetLabelOf } from "../scene-widgets/widget-definition-registry";
import { WidgetThumbnail } from "../scene-widgets/WidgetThumbnail";
import styles from "./DesignerInspectorRail.module.css";

type InspectorTab = "style" | "data";

export interface InspectorMetricOption {
  value: string;
  label: string;
  unit: string;
}

const STANDARD_BUSINESS_METRICS: InspectorMetricOption[] = [
  { value: "power_total", label: "系统总功率 (kW)", unit: "kW" },
  { value: "active_power_kw", label: "实时有功功率 (kW)", unit: "kW" },
  { value: "load_rate", label: "运行负荷率 (%)", unit: "%" },
  { value: "cop_realtime", label: "综合能效 COP", unit: "" },
  { value: "water_out_temp", label: "供水 / 出水温度 (℃)", unit: "℃" },
  { value: "water_in_temp", label: "回水温度 (℃)", unit: "℃" },
  { value: "outdoor_temp", label: "室外环境温度 (℃)", unit: "℃" },
  { value: "outdoor_humidity", label: "室外相对湿度 (%)", unit: "%" },
  { value: "pump_freq", label: "水泵运行频率 (Hz)", unit: "Hz" },
  { value: "current_a", label: "运行电流 (A)", unit: "A" },
  { value: "active_energy_kwh", label: "累计用电量 (kWh)", unit: "kWh" },
  { value: "heat_energy_total", label: "累计供热量 (MWh)", unit: "MWh" },
];

const ENERGY_KIND_OPTIONS = [
  { value: "elec", label: "用电（电力）" },
  { value: "heat", label: "供热（热力）" },
  { value: "water", label: "用水" },
  { value: "gas", label: "天然气" },
  { value: "steam", label: "蒸汽" },
];

const ENERGY_METRIC_OPTIONS = [
  { value: "usage", label: "当期能源用量" },
  { value: "trend", label: "分时能耗趋势" },
  { value: "tce", label: "综合能耗（折标煤）" },
  { value: "carbon", label: "碳排放估算" },
  { value: "cost", label: "用能费用" },
];

export function buildInspectorTelemetryOptions(
  devices: readonly Device[] = [],
  extraKeys: readonly (string | undefined)[] = [],
): InspectorMetricOption[] {
  const byKey = new Map<string, InspectorMetricOption>();
  for (const preset of STANDARD_BUSINESS_METRICS) {
    byKey.set(preset.value, preset);
  }
  for (const device of devices) {
    for (const point of device.points ?? []) {
      const key = point.key?.trim();
      if (!key || byKey.has(key)) continue;
      const unit = point.unit?.trim() ?? "";
      const baseLabel = point.label?.trim() || key;
      byKey.set(key, {
        value: key,
        label: unit ? `${baseLabel} (${unit})` : baseLabel,
        unit,
      });
    }
  }
  for (const raw of extraKeys) {
    const key = raw?.trim();
    if (!key || byKey.has(key)) continue;
    byKey.set(key, { value: key, label: `当前指标（${key}）`, unit: "" });
  }
  return [...byKey.values()];
}

export function DesignerInspectorRail({
  widget,
  devices = [],
  siteName,
  onChange,
  onApplyRecommendation,
  onDuplicate,
  onDelete,
  onClose,
}: {
  widget?: SceneWidget;
  devices?: readonly Device[];
  siteName?: string;
  onChange: (patch: Partial<SceneWidget>) => void;
  onApplyRecommendation: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<InspectorTab>("style");
  const definition = widget ? widgetDefinitionOf(widget.type) : undefined;
  const slotKeys = useMemo(() => (widget?.slots ?? []).map((s) => s.telemetryKey), [widget?.slots]);
  const metricOptions = useMemo(
    () => buildInspectorTelemetryOptions(devices, slotKeys),
    [devices, slotKeys],
  );
  const deviceOptions = useMemo(
    () => [
      { value: "", label: "跟随项目空间自动汇总" },
      ...devices.map((item) => ({
        value: item.id,
        label: item.label || item.name || item.id,
      })),
    ],
    [devices],
  );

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
              <span>指标槽位</span><b>{widget.dataSource === "energy" ? "按项目空间自动统计" : `${widget.slots?.length ?? 0} 个`}</b>
              <span>项目范围</span><b>{widget.scope?.siteName || siteName || "当前项目空间"}</b>
            </div>
            <label className={styles.field}>数据类型<Select value={widget.dataSource ?? "telemetry"} options={[{ value: "telemetry", label: "实时设备数据" }, { value: "energy", label: "项目能耗统计" }]} onChange={(value) => onChange({ dataSource: value })} /></label>
            {widget.dataSource === "energy" ? (
              <div className={styles.slot} data-testid="inspector-energy-settings">
                <div className={styles.slotHead}><span>能耗统计口径</span></div>
                <div className={styles.twoCols}>
                  <label className={styles.field}>
                    能源品种
                    <Select
                      aria-label="能源品种"
                      value={widget.energyKind || "elec"}
                      options={ENERGY_KIND_OPTIONS}
                      onChange={(value) => onChange({ energyKind: value })}
                    />
                  </label>
                  <label className={styles.field}>
                    统计方式
                    <Select
                      aria-label="统计方式"
                      value={widget.energyMetric || (widget.type === "trend-chart" ? "trend" : "usage")}
                      options={ENERGY_METRIC_OPTIONS}
                      onChange={(value) => onChange({ energyMetric: value as SceneWidget["energyMetric"] })}
                    />
                  </label>
                </div>
              </div>
            ) : widget.slots?.length ? widget.slots.map((slot, index) => (
              <div key={`${slot.key}-${index}`} className={styles.slot}>
                <div className={styles.slotHead}><span>{slot.label || `指标 ${index + 1}`}</span></div>
                {!slot.aggregate && devices.length > 0 ? (
                  <label className={styles.field}>
                    指定设备
                    <Select
                      showSearch
                      optionFilterProp="label"
                      value={slot.deviceId ?? ""}
                      options={deviceOptions}
                      onChange={(deviceId) =>
                        onChange({
                          slots: widget.slots?.map((item, i) =>
                            i === index ? { ...item, deviceId: deviceId || undefined } : item,
                          ),
                        })
                      }
                    />
                  </label>
                ) : null}
                <div className={styles.twoCols}>
                  <label className={styles.field}>
                    展示指标
                    <Select
                      showSearch
                      optionFilterProp="label"
                      value={slot.telemetryKey || undefined}
                      placeholder="选择要显示的业务指标"
                      options={metricOptions}
                      onChange={(nextKey) => {
                        const picked = metricOptions.find((opt) => opt.value === nextKey);
                        onChange({
                          slots: widget.slots?.map((item, i) =>
                            i === index
                              ? { ...item, telemetryKey: nextKey, unit: picked?.unit ?? item.unit }
                              : item,
                          ),
                        });
                      }}
                    />
                  </label>
                  <label className={styles.field}>单位<Input value={slot.unit ?? ""} placeholder="自动带出" onChange={(event) => onChange({ slots: widget.slots?.map((item, i) => i === index ? { ...item, unit: event.target.value } : item) })} /></label>
                </div>
              </div>
            )) : <p className={styles.emptyText}>当前卡片由项目空间自动汇总数据，无需单独选择测点。</p>}
          </section>
        </div>
      ) : null}

    </aside>
  );
}
