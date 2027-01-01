import { Tag } from "antd";
import { listSceneKits, sceneKitSupportsVisual, type SceneKit } from "@idt/data-adapter";
import type { SceneVisualType } from "@idt/shared-types";
import styles from "./SceneKitLibrary.module.css";

export interface SceneKitLibraryProps {
  /** Restrict the visible kit family for a delivery-specific designer. */
  onlyKitId?: string;
  visualType?: SceneVisualType;
  /** Add one card to the canvas without requiring a drag gesture. */
  onAddWidget?: (kitId: string, widgetId: string) => void;
}

function visualLabel(kit: SceneKit): string {
  const labels = kit.supportedVisualTypes.map((type) => {
    if (type === "3d") return "3D";
    if ((type as string) === "2d") return "2D";
    return "高斯泼溅";
  });
  return labels.join(" / ");
}

function zoneLabel(kit: SceneKit): string {
  const zones = new Set(kit.widgets.map((widget) => widget.zone));
  return [
    zones.has("top") ? "顶部标题" : "",
    zones.has("left") || zones.has("right") ? "左右卡片" : "",
    zones.has("bottom") ? "底部趋势" : "",
  ].filter(Boolean).join(" · ");
}

/**
 * The library preview mirrors the approved Tianjiao canvas composition so the
 * user can recognise the actual left and right cards before applying the kit.
 */
function TianjiaoCardThumbnail({ widget }: { widget: SceneKit["widgets"][number] }) {
  const variant = widget.variant ?? widget.type;
  return (
    <span className={styles.cardThumb} data-variant={variant}>
      <span className={styles.cardThumbHead}>
        <i aria-hidden="true">⌜</i>
        <b>{widget.title}</b>
        <small>{widget.subtitle}</small>
      </span>
      <span className={styles.cardThumbBody}>
        {variant === "tianjiao-efficiency" ? (
          <span className={styles.thumbRings}>
            <span><i /><b>2.53</b><small>综合能效</small></span>
            <span><i /><b>-15.0%</b><small>参考节能率</small></span>
          </span>
        ) : null}
        {variant === "tianjiao-running" ? (
          <span className={styles.thumbRunning}>
            <span className={styles.thumbMeters}><span><i /><b>360.7 kW</b><small>总功率</small></span><span><i /><b>—%</b><small>负荷率</small></span></span>
            <span className={styles.thumbCells}><i><b>供 / 回水温</b><small>39.4 / 35.8°C</small></i><i><b>室外环境</b><small>2.6°C</small></i><i><b>在运设备</b><small>24 / 25 台</small></i><i><b>智控状态</b><small>只监测</small></i></span>
          </span>
        ) : null}
        {variant === "tianjiao-energy-trend" ? (
          <span className={styles.thumbBars}><i /><i /><i /><i /><i /><i /><i /></span>
        ) : null}
        {variant === "tianjiao-usage" ? (
          <span className={styles.thumbUsage}>
            <i><b>今日　2428.8度</b><small>昨日同期　2079.0度</small><em>多用 349.8度</em></i>
            <i><b>本月　2.23万度</b><small>上月同期　—</small><em>待对比</em></i>
            <i><b>本年　2.23万度</b><small>去年同期　—</small><em>待对比</em></i>
          </span>
        ) : null}
        {variant === "tianjiao-ai" ? (
          <span className={styles.thumbAi}><i /><i /><i /><i /><b /><small className={styles.thumbAiLabel}>AI智控</small><em className={styles.thumbAiTopLeft}>未解除 0</em><em className={styles.thumbAiTopRight}>有建议 1</em><em className={styles.thumbAiBottomLeft}>待核实 8</em><em className={styles.thumbAiBottomRight}>无待办 0</em></span>
        ) : null}
      </span>
    </span>
  );
}

function KitThumbnail({ cards }: { cards: ReadonlyArray<SceneKit["widgets"][number]> }) {
  const left = cards.filter((item) => item.zone === "left");
  const right = cards.filter((item) => item.zone === "right");
  return (
    <span className={styles.previewBoard} aria-label="天骄科技园左右卡片缩略图">
      <span className={styles.previewBoardTitle}>天骄科技园 · 风冷热源</span>
      <span className={styles.previewBoardMenu}>首页　运行监控　AI智控　能耗能效　告警管理</span>
      <span className={`${styles.previewColumn} ${styles.previewColumnLeft}`}>
        {left.map((widget) => <TianjiaoCardThumbnail key={widget.id} widget={widget} />)}
      </span>
      <span className={styles.previewStage}>
        <span className={styles.previewPipe} />
        <span className={styles.previewMachines}><i /><i /><i /><i /></span>
      </span>
      <span className={`${styles.previewColumn} ${styles.previewColumnRight}`}>
        {right.map((widget) => <TianjiaoCardThumbnail key={widget.id} widget={widget} />)}
      </span>
    </span>
  );
}

export function SceneKitLibrary({ onlyKitId = "tianjiao-cockpit", visualType, onAddWidget }: SceneKitLibraryProps) {
  // The current 3D designer is the Tianjiao delivery workbench. Keep the
  // registry extensible for future scene families, while exposing only the
  // approved Tianjiao cockpit here. This prevents hospital / generic plant
  // kits from leaking into the user's scene-building flow.
  const kits = listSceneKits().filter((kit) => kit.id === onlyKitId);
  return (
    <section className={styles.section} data-testid="scene-kit-library" aria-label="场景套件">
      <div className={styles.heading}>
        <div>
          <div className={styles.title}>天骄场景套件</div>
          <div className={styles.sub}>中央 3D、统计卡片和固定菜单</div>
        </div>
        <Tag color="cyan">专用</Tag>
      </div>
      <div className={styles.list}>
        {kits.map((kit) => (
          (() => {
            const supported = sceneKitSupportsVisual(kit, visualType);
            const cardWidgets = kit.widgets.filter((widget) => widget.type !== "title" && widget.variant?.startsWith("tianjiao-"));
            return (
          <div
            key={kit.id}
            className={styles.item}
            data-testid={`scene-kit-${kit.id}`}
            title={kit.description}
          >
            <KitThumbnail cards={kit.widgets.filter((widget) => widget.variant?.startsWith("tianjiao-") || widget.type === "summary-card")} />
            <span className={styles.body}>
              <span className={styles.name}>{kit.name}</span>
              <span className={styles.meta}>
                <Tag color={kit.id === "tianjiao-cockpit" ? "gold" : "blue"}>
                  {kit.id === "tianjiao-cockpit" ? "推荐" : visualLabel(kit)}
                </Tag>
                {kit.id === "tianjiao-cockpit" ? <Tag color="blue">天骄 3D 模型</Tag> : null}
                <span>{kit.widgets.filter((widget) => widget.type !== "title").length} 个统计卡片</span>
              </span>
              <span className={styles.zone}>{kit.id === "tianjiao-cockpit" ? "固定九项菜单 · 五张核心卡片" : zoneLabel(kit)}</span>
            </span>
            <div className={styles.dragHeading}>也可以逐张拖入画布</div>
            <div className={styles.dragList} data-testid={`scene-kit-drag-list-${kit.id}`}>
              {cardWidgets.map((widget) => (
                <div
                  key={widget.id}
                  className={styles.dragCard}
                  draggable={supported}
                  data-testid={`scene-kit-drag-${widget.id}`}
                  role={supported ? "button" : undefined}
                  tabIndex={supported ? 0 : undefined}
                  aria-label={supported ? `添加${widget.title || widget.id}到画布` : undefined}
                  onClick={() => {
                    if (supported) onAddWidget?.(kit.id, widget.id);
                  }}
                  onKeyDown={(event) => {
                    if (supported && (event.key === "Enter" || event.key === " ")) {
                      event.preventDefault();
                      onAddWidget?.(kit.id, widget.id);
                    }
                  }}
                  onDragStart={(event) => {
                    event.dataTransfer.effectAllowed = "copy";
                    event.dataTransfer.setData("application/x-ngx-scene-kit-widget", JSON.stringify({ kitId: kit.id, widgetId: widget.id }));
                    event.dataTransfer.setData("text/plain", widget.title || widget.id);
                  }}
                  title={supported ? `点击添加或拖拽「${widget.title || widget.id}」到中央画布` : `「${widget.title || widget.id}」不支持当前画面类型`}
                >
                  <TianjiaoCardThumbnail widget={widget} />
                  <span className={styles.dragCardName}>{widget.title || widget.id}</span>
                </div>
              ))}
            </div>
          </div>
            );
          })()
        ))}
      </div>
    </section>
  );
}
